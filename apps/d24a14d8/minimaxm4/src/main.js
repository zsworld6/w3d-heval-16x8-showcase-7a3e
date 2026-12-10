/**
 * Isosurface Laboratory
 *
 * A dynamic implicit metaball surface: orbital centres drive a bounded 3D
 * density field, marching cubes (with linear edge interpolation) extracts the
 * isosurface, and every rebuild swaps in a fresh BufferGeometry while the one
 * it supersedes is disposed.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CENTER_COUNT,
  CENTER_INFO,
  DOMAIN_HALF,
  LOOP_SECONDS,
  centerPosition,
  createCenters,
  updateCenters,
} from './field.js';
import { IsosurfaceExtractor } from './marchingCubes.js';

/* ------------------------------------------------------------------ */
/* configuration                                                       */
/* ------------------------------------------------------------------ */

const GRID_RESOLUTION = window.matchMedia('(pointer: coarse)').matches ? 48 : 64;
const SPEEDS = Object.freeze([0.25, 0.5, 1, 2, 4]);
const ISO_MIN = 0.05;
const ISO_MAX = 0.95;
const STEP_SECONDS = 0.1;
const MAX_FRAME_SECONDS = 0.25;
// The simulation starts running, unless the visitor asked for reduced motion.
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEFAULTS = Object.freeze({ time: 0, isolevel: 0.5, speed: 1, paused: REDUCED_MOTION });

const CAMERA_FOV = 36;
const CAMERA_HOME = Object.freeze([2.89, 1.44, 5.0]);
const REFERENCE_ASPECT = 1.1;
const VIEW_SHIFT = 0.04; // fraction of the stage height the picture is nudged up, clearing the title

/* ------------------------------------------------------------------ */
/* simulation state                                                    */
/* ------------------------------------------------------------------ */

const state = { ...DEFAULTS, scrubbing: false };
const stats = { triangles: 0, vertices: 0, rebuildMs: 0, rebuilds: 0, disposed: 0 };
let needsRebuild = false;

const wrapTime = (time) => ((time % LOOP_SECONDS) + LOOP_SECONDS) % LOOP_SECONDS;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const formatIso = (value) => value.toFixed(2);

function advance(seconds) {
  state.time = wrapTime(state.time + seconds);
  needsRebuild = true;
}

function setPaused(paused) {
  state.paused = paused;
  updateTransportUI();
}

function setSpeed(speed) {
  if (!SPEEDS.includes(speed)) return;
  state.speed = speed;
  updateSpeedUI();
}

function stepSimulation() {
  setPaused(true);
  advance(STEP_SECONDS);
  flush();
}

/* ------------------------------------------------------------------ */
/* DOM                                                                 */
/* ------------------------------------------------------------------ */

const $ = (id) => document.getElementById(id);

const ui = {
  stage: $('stage'),
  canvas: $('view'),
  fatal: $('fatal'),
  status: $('status'),
  statusText: $('statusText'),
  guides: $('btnGuides'),
  wireframe: $('btnWireframe'),
  triangles: $('statTriangles'),
  time: $('statTime'),
  vertices: $('statVertices'),
  rebuild: $('statRebuild'),
  playPause: $('btnPlayPause'),
  playPauseLabel: $('btnPlayPauseLabel'),
  step: $('btnStep'),
  reset: $('btnReset'),
  speedInputs: Array.from(document.querySelectorAll('input[name="speed"]')),
  timeline: $('timeline'),
  timelineValue: $('timelineValue'),
  isoControl: $('isolevel').closest('.control'),
  iso: $('isolevel'),
  isoApply: $('btnApplyIso'),
  isoRange: $('isoRange'),
  isoMessage: $('isoMessage'),
  footField: $('footField'),
  footGeometry: $('footGeometry'),
  legend: $('legend'),
};

const lastText = new WeakMap();
function setText(element, text) {
  if (lastText.get(element) === text) return;
  lastText.set(element, text);
  element.textContent = text;
}

function buildLegend() {
  for (const center of CENTER_INFO) {
    const item = document.createElement('li');
    const swatch = document.createElement('span');
    swatch.className = 'legend-swatch';
    swatch.style.background = center.color;
    const name = document.createElement('span');
    name.className = 'legend-name';
    name.textContent = center.name;
    const data = document.createElement('span');
    data.className = 'legend-data';
    data.textContent = `r ${center.radius.toFixed(2)} · ${center.turns} turn${center.turns === 1 ? '' : 's'}`;
    item.append(swatch, name, data);
    ui.legend.append(item);
  }
}

function updateTransportUI() {
  const { paused } = state;
  ui.playPause.dataset.state = paused ? 'paused' : 'playing';
  setText(ui.playPauseLabel, paused ? 'Play' : 'Pause');
  ui.status.dataset.state = paused ? 'paused' : 'live';
  setText(ui.statusText, paused ? 'Paused' : 'Live');
}

function updateSpeedUI() {
  for (const input of ui.speedInputs) input.checked = Number(input.value) === state.speed;
}

function syncReadouts() {
  setText(ui.triangles, stats.triangles.toLocaleString('en-US'));
  setText(ui.vertices, stats.vertices.toLocaleString('en-US'));
  setText(ui.time, `${state.time.toFixed(2)} s`);
  setText(ui.rebuild, `${stats.rebuildMs.toFixed(1)} ms`);
  setText(ui.timelineValue, `${state.time.toFixed(2)} / ${LOOP_SECONDS.toFixed(2)} s`);
  setText(ui.footGeometry, `Rebuilds ${stats.rebuilds} · ${stats.disposed} superseded geometries disposed`);

  if (!state.scrubbing) {
    const value = state.time.toFixed(2);
    if (ui.timeline.value !== value) ui.timeline.value = value;
  }
  ui.timeline.style.setProperty('--progress', `${((state.time / LOOP_SECONDS) * 100).toFixed(2)}%`);
}

/* ------------------------------------------------------------------ */
/* renderer, scene, camera                                             */
/* ------------------------------------------------------------------ */

function showFatal(message) {
  ui.fatal.hidden = false;
  ui.fatal.textContent = message;
}

let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas: ui.canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
} catch (error) {
  showFatal('This laboratory needs WebGL, which is not available in this browser.');
  throw error;
}

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 60);
camera.position.fromArray(CAMERA_HOME);

const controls = new OrbitControls(camera, ui.canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 1.8;
controls.maxDistance = 16;
controls.update();
controls.saveState(); // the default view that Reset restores

/**
 * Software rasterisers (SwiftShader, llvmpipe, WARP...) spend seconds compiling
 * the image-based lighting shaders on their first frame, so they get the
 * lights-only setup; hardware GPUs additionally get reflections from a
 * procedural studio room.
 */
function isSoftwareRenderer() {
  const gl = renderer.getContext();
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

const softwareRenderer = isSoftwareRenderer();
const query = new URLSearchParams(window.location.search);
const override = (name, fallback) => {
  const value = query.get(name);
  return value === '1' ? true : value === '0' ? false : fallback;
};

// ?ibl=1 / ?ibl=0 in the address overrides the detection.
const imageBasedLighting = override('ibl', !softwareRenderer);
if (imageBasedLighting) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment(renderer);
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
}

// sky/ground fill, a warm key, a cool rim and a soft violet fill from below
scene.add(new THREE.HemisphereLight(0xdbeafe, 0x3b2a5a, imageBasedLighting ? 0.3 : 1.15));

const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.3);
keyLight.position.set(4.5, 6, 5);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x7dd3fc, 1.8);
rimLight.position.set(-5, 3, -4.5);
scene.add(rimLight);

const fillLight = new THREE.DirectionalLight(0xc4b5fd, 0.8);
fillLight.position.set(-4, -2.5, 4.5);
scene.add(fillLight);

/* ------------------------------------------------------------------ */
/* stage dressing: sampling bounds, floor grid, orbit guides           */
/* ------------------------------------------------------------------ */

/** Corner brackets marking the cube the density field is sampled on. */
function createBounds() {
  const arm = 0.28;
  const thickness = 0.013;
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshBasicMaterial({
    color: 0xa5dcff,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
    toneMapped: false,
  });
  const brackets = new THREE.InstancedMesh(geometry, material, 24);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  let index = 0;
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      for (const z of [-1, 1]) {
        const corner = [x, y, z];
        for (let axis = 0; axis < 3; axis++) {
          position.set(x, y, z).multiplyScalar(DOMAIN_HALF);
          position.setComponent(axis, position.getComponent(axis) - (corner[axis] * arm) / 2);
          scale.set(thickness, thickness, thickness).setComponent(axis, arm);
          matrix.compose(position, rotation, scale);
          brackets.setMatrixAt(index++, matrix);
        }
      }
    }
  }
  brackets.instanceMatrix.needsUpdate = true;
  return brackets;
}

/** A polar floor grid under the bounds whose lines fade out with radius. */
function createFloorGrid() {
  const y = -DOMAIN_HALF - 0.04;
  const inner = 0.55;
  const outer = 3.5;
  const rings = 6;
  const spokes = 24;
  const segments = 96;
  const positions = [];
  const colors = [];
  const push = (x, z, alpha) => {
    positions.push(x, y, z);
    colors.push(0.62, 0.72, 0.9, alpha);
  };
  const fade = (radius) => 0.42 * Math.pow(1 - (radius - inner) / (outer - inner), 1.5);

  for (let ring = 0; ring < rings; ring++) {
    const radius = inner + ((outer - inner) * ring) / (rings - 1);
    for (let s = 0; s < segments; s++) {
      const a0 = (s / segments) * Math.PI * 2;
      const a1 = ((s + 1) / segments) * Math.PI * 2;
      push(Math.cos(a0) * radius, Math.sin(a0) * radius, fade(radius));
      push(Math.cos(a1) * radius, Math.sin(a1) * radius, fade(radius));
    }
  }
  const steps = 12;
  for (let spoke = 0; spoke < spokes; spoke++) {
    const angle = (spoke / spokes) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (let i = 0; i < steps; i++) {
      const r0 = inner + ((outer - inner) * i) / steps;
      const r1 = inner + ((outer - inner) * (i + 1)) / steps;
      push(cos * r0, sin * r0, fade(r0));
      push(cos * r1, sin * r1, fade(r1));
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  const material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  return new THREE.LineSegments(geometry, material);
}

const { centers, palette } = createCenters();
const scratch = [0, 0, 0];
const markers = [];

/** Closed orbit paths of the centres, plus a marker dot riding on each of them. */
function createGuides() {
  const group = new THREE.Group();
  const dotGeometry = new THREE.SphereGeometry(0.022, 16, 10);
  const samples = 240;
  for (let i = 0; i < CENTER_COUNT; i++) {
    const color = new THREE.Color().setRGB(palette[i * 3], palette[i * 3 + 1], palette[i * 3 + 2]);
    const points = [];
    for (let s = 0; s < samples; s++) {
      centerPosition(i, (s / samples) * LOOP_SECONDS, scratch);
      points.push(new THREE.Vector3(scratch[0], scratch[1], scratch[2]));
    }
    const trail = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false }),
    );
    group.add(trail);

    const dot = new THREE.Mesh(
      dotGeometry,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthTest: false, toneMapped: false }),
    );
    dot.renderOrder = 10;
    group.add(dot);
    markers.push(dot);
  }
  return group;
}

scene.add(createFloorGrid());
scene.add(createBounds());
const guides = createGuides();
scene.add(guides);

/* ------------------------------------------------------------------ */
/* isosurface: sample the field, extract, swap geometry, dispose       */
/* ------------------------------------------------------------------ */

const extractor = new IsosurfaceExtractor(GRID_RESOLUTION, DOMAIN_HALF);

// Lit, double-sided material: the inside of the surface is visible wherever the
// field is cut off by the sampling bounds, or when the camera flies inside.
const surfaceMaterial = new THREE.MeshPhysicalMaterial({
  vertexColors: true,
  side: THREE.DoubleSide,
  roughness: 0.34,
  metalness: 0.22,
  clearcoat: 0.55,
  clearcoatRoughness: 0.25,
  envMapIntensity: 0.35,
});
surfaceMaterial.onBeforeCompile = (shader) => {
  shader.uniforms.uInterior = { value: new THREE.Color(0x2a1747) };
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uInterior;')
    .replace(
      '#include <color_fragment>',
      '#include <color_fragment>\nif ( ! gl_FrontFacing ) diffuseColor.rgb = mix( diffuseColor.rgb, uInterior, 0.7 );',
    );
};

/**
 * Samples the density field at the current simulation time and extracts the
 * isosurface into a brand-new BufferGeometry.
 */
function buildSurfaceGeometry() {
  const started = performance.now();

  updateCenters(centers, state.time);
  extractor.sample(centers);
  const surface = extractor.extract(state.isolevel, centers, palette);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(surface.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(surface.normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(surface.colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(surface.indices, 1));
  // the surface can never leave the sampled cube, so the bounds are known analytically
  geometry.boundingBox = new THREE.Box3(
    new THREE.Vector3(-DOMAIN_HALF, -DOMAIN_HALF, -DOMAIN_HALF),
    new THREE.Vector3(DOMAIN_HALF, DOMAIN_HALF, DOMAIN_HALF),
  );
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), DOMAIN_HALF * Math.sqrt(3));

  return { geometry, triangleCount: surface.triangleCount, vertexCount: surface.vertexCount, elapsed: performance.now() - started };
}

const first = buildSurfaceGeometry();
const isosurface = new THREE.Mesh(first.geometry, surfaceMaterial);
scene.add(isosurface);
stats.triangles = first.triangleCount;
stats.vertices = first.vertexCount;
stats.rebuildMs = first.elapsed;
stats.rebuilds = 1;

function placeMarkers() {
  for (let i = 0; i < CENTER_COUNT; i++) {
    centerPosition(i, state.time, scratch);
    markers[i].position.fromArray(scratch);
  }
}
placeMarkers();

/** Rebuilds the surface and releases the geometry that the new one supersedes. */
function rebuildSurface() {
  needsRebuild = false;
  const next = buildSurfaceGeometry();

  const superseded = isosurface.geometry;
  isosurface.geometry = next.geometry;
  superseded.dispose(); // frees the GPU buffers of the old mesh

  stats.rebuilds++;
  stats.disposed++;
  stats.triangles = next.triangleCount;
  stats.vertices = next.vertexCount;
  stats.rebuildMs += (next.elapsed - stats.rebuildMs) * 0.15;

  placeMarkers();
}

/** Applies any pending rebuild right away, so the readouts never lag an input. */
function flush() {
  if (needsRebuild) rebuildSurface();
  syncReadouts();
}

/* ------------------------------------------------------------------ */
/* isolevel input                                                      */
/* ------------------------------------------------------------------ */

/** Parses the text field; only plain numbers inside [ISO_MIN, ISO_MAX] are accepted. */
function parseIsolevel(raw) {
  const text = String(raw).trim().replace(',', '.');
  if (text === '') return { ok: false, reason: 'empty' };
  const value = Number(text);
  if (!Number.isFinite(value)) return { ok: false, reason: 'nan' };
  if (value < ISO_MIN || value > ISO_MAX) return { ok: false, reason: 'range' };
  return { ok: true, value: clamp(Math.round(value * 100) / 100, ISO_MIN, ISO_MAX) };
}

function clearIsoError() {
  ui.isoControl.classList.remove('is-rejected');
  ui.isoMessage.textContent = '';
}

function applyIsolevel(value) {
  state.isolevel = value;
  needsRebuild = true;
  clearIsoError();
}

function rejectIsolevel(reason) {
  // The scene keeps its current isolevel; only the text field snaps back.
  const entered = ui.iso.value.trim();
  ui.iso.value = formatIso(state.isolevel);
  const range = `${formatIso(ISO_MIN)} – ${formatIso(ISO_MAX)}`;
  const kept = `Still using ${formatIso(state.isolevel)}.`;
  ui.isoMessage.textContent =
    reason === 'empty'
      ? `Enter a number from ${range}. ${kept}`
      : reason === 'range'
        ? `“${entered}” is outside ${range}. ${kept}`
        : `“${entered}” is not a number. ${kept}`;
  ui.isoControl.classList.add('is-rejected');
  ui.iso.classList.remove('is-rejected');
  void ui.iso.offsetWidth; // restart the flash animation
  ui.iso.classList.add('is-rejected');
}

/** Commit path (Enter, blur or Apply): accept a valid entry or reject it. */
function commitIsolevel() {
  const result = parseIsolevel(ui.iso.value);
  if (!result.ok) {
    rejectIsolevel(result.reason);
    return;
  }
  if (result.value === state.isolevel && ui.iso.value === formatIso(state.isolevel)) return; // already in effect
  ui.iso.value = formatIso(result.value);
  applyIsolevel(result.value);
  flush();
}

ui.iso.addEventListener('input', () => {
  const result = parseIsolevel(ui.iso.value);
  if (result.ok) {
    // a complete, in-range value takes effect as it is typed
    applyIsolevel(result.value);
    flush();
  }
  // anything else is left alone until the entry is committed
});

ui.iso.addEventListener('change', commitIsolevel);
ui.iso.addEventListener('focus', () => ui.iso.select());
ui.iso.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    commitIsolevel();
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    const parsed = parseIsolevel(ui.iso.value);
    const base = parsed.ok ? parsed.value : state.isolevel;
    const next = clamp(Math.round((base + (event.key === 'ArrowUp' ? 0.01 : -0.01)) * 100) / 100, ISO_MIN, ISO_MAX);
    ui.iso.value = formatIso(next);
    applyIsolevel(next);
    flush();
  }
});
ui.isoApply.addEventListener('click', commitIsolevel);

/* ------------------------------------------------------------------ */
/* transport, speed, timeline, reset                                   */
/* ------------------------------------------------------------------ */

ui.playPause.addEventListener('click', () => setPaused(!state.paused));
ui.step.addEventListener('click', stepSimulation);

for (const input of ui.speedInputs) {
  input.addEventListener('change', () => {
    if (input.checked) setSpeed(Number(input.value));
  });
}

// Timeline: dragging scrubs the simulation; the far end is the same instant as
// the start, so releasing there wraps back to 0.
ui.timeline.addEventListener('pointerdown', () => {
  state.scrubbing = true;
});
ui.timeline.addEventListener('input', () => {
  state.scrubbing = true;
  state.time = clamp(Number(ui.timeline.value), 0, LOOP_SECONDS);
  needsRebuild = true;
  flush();
});
function endScrub() {
  if (!state.scrubbing) return;
  state.scrubbing = false;
  state.time = wrapTime(state.time);
  needsRebuild = true;
  flush();
}
ui.timeline.addEventListener('change', endScrub);
ui.timeline.addEventListener('blur', endScrub);
window.addEventListener('pointerup', endScrub);
window.addEventListener('pointercancel', endScrub);

function resetCamera() {
  // flush any leftover damping inertia, then restore the saved position, target and zoom
  const damping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  controls.reset();
  controls.enableDamping = damping;
}

function resetAll() {
  state.time = DEFAULTS.time;
  state.isolevel = DEFAULTS.isolevel;
  state.speed = DEFAULTS.speed;
  state.paused = DEFAULTS.paused;
  state.scrubbing = false;

  ui.iso.value = formatIso(state.isolevel);
  clearIsoError();
  updateSpeedUI();
  updateTransportUI();
  resetCamera();

  needsRebuild = true;
  flush();
}
ui.reset.addEventListener('click', resetAll);

ui.guides.addEventListener('click', () => {
  guides.visible = !guides.visible;
  ui.guides.setAttribute('aria-pressed', String(guides.visible));
});

ui.wireframe.addEventListener('click', () => {
  surfaceMaterial.wireframe = !surfaceMaterial.wireframe;
  ui.wireframe.setAttribute('aria-pressed', String(surfaceMaterial.wireframe));
});

window.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName))) return;
  const key = event.key.toLowerCase();
  if (key === ' ') {
    event.preventDefault();
    setPaused(!state.paused);
  } else if (key === 's') {
    stepSimulation();
  } else if (key === 'r') {
    resetAll();
  } else if (key === 'g') {
    ui.guides.click();
  } else if (key === 'w') {
    ui.wireframe.click();
  }
});

/* ------------------------------------------------------------------ */
/* sizing and the frame loop                                           */
/* ------------------------------------------------------------------ */

function resize() {
  const width = Math.max(1, ui.stage.clientWidth);
  const height = Math.max(1, ui.stage.clientHeight);
  renderer.setSize(width, height, false);

  const aspect = width / height;
  camera.aspect = aspect;
  // on narrow viewports widen the lens so the whole sampling cube stays in frame
  const lens = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV) / 2) * Math.max(1, REFERENCE_ASPECT / aspect);
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(lens));
  // The camera orbits the centre of the field; the picture is nudged a little
  // so the sampling cube sits below the title instead of behind it.
  camera.setViewOffset(width, height, 0, Math.round(height * VIEW_SHIFT), width, height);
}

new ResizeObserver(resize).observe(ui.stage);
resize();

// A software rasteriser can be far slower than the display refresh, and a
// browser will happily queue dozens of frames behind one that is still being
// drawn. On those renderers a GPU fence paces the loop: the next frame is only
// submitted once the previous one has actually been drawn.
const gl = renderer.getContext();
const FENCE_TIMEOUT_MS = 2000;
let paceFrames = override('pace', softwareRenderer);
let gpuFence = null;
let fenceStarted = 0;

function gpuIsBusy(now) {
  if (!gpuFence) return false;
  if (gl.clientWaitSync(gpuFence, 0, 0) === gl.TIMEOUT_EXPIRED) {
    if (now - fenceStarted < FENCE_TIMEOUT_MS) return true;
    paceFrames = false; // the fence never arrived: stop pacing rather than stall
  }
  gl.deleteSync(gpuFence);
  gpuFence = null;
  return false;
}

function markGpuBusy(now) {
  if (!paceFrames || gpuFence || gl.isContextLost()) return;
  gpuFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  fenceStarted = now;
  gl.flush();
}

let lastFrame = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (gpuIsBusy(now)) return;

  const elapsed = clamp((now - lastFrame) / 1000, 0, MAX_FRAME_SECONDS);
  lastFrame = now;

  if (!state.paused && !state.scrubbing) advance(elapsed * state.speed);
  if (needsRebuild) rebuildSurface();

  controls.update();
  renderer.render(scene, camera);
  markGpuBusy(now);
  syncReadouts();
}

buildLegend();
setText(ui.footField, `${GRID_RESOLUTION}³ cells · ${CENTER_COUNT} orbital centers · ${LOOP_SECONDS} s loop`);
setText(ui.isoRange, `${formatIso(ISO_MIN)} – ${formatIso(ISO_MAX)}`);
updateTransportUI();
updateSpeedUI();
renderer.render(scene, camera); // first frame before the loop starts
markGpuBusy(performance.now());
syncReadouts();
requestAnimationFrame(frame);

// Handle for debugging and automated checks.
window.isoLab = {
  state,
  stats,
  DEFAULTS,
  SPEEDS,
  ISO_MIN,
  ISO_MAX,
  GRID_RESOLUTION,
  imageBasedLighting,
  softwareRenderer,
  renderer,
  scene,
  camera,
  controls,
  isosurface,
  resetAll,
};
