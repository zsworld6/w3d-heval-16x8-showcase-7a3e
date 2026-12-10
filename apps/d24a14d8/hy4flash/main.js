import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { extractSurface, sampleDensityField } from './isosurface.js';

const DEFAULTS = Object.freeze({
  time: 0,
  isolevel: 1.12,
  speed: 1,
  paused: false
});

const PERIOD_SECONDS = 12;
const STEP_SECONDS = 0.25;
const ISO_MIN = 0.6;
const ISO_MAX = 1.55;
const FIELD_HALF_EXTENT = 2.5;
const REBUILD_INTERVAL_MS = 45;
const MOBILE_LAYOUT = window.matchMedia('(max-width: 700px)').matches;
const GRID_SIZE = MOBILE_LAYOUT ? 34 : 44;
const CAMERA_POSITION = MOBILE_LAYOUT
  ? new THREE.Vector3(7.2, 4.7, 9.9)
  : new THREE.Vector3(4.8, 3.15, 6.6);
const CAMERA_TARGET = new THREE.Vector3(0, 0, 0);
const ALLOWED_SPEEDS = new Set([0.25, 0.5, 1, 2]);
const NUMERIC_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

const elements = {
  canvas: document.getElementById('scene'),
  triangles: document.getElementById('triangle-count'),
  simTime: document.getElementById('sim-time'),
  rebuildTime: document.getElementById('rebuild-time'),
  timeReadout: document.getElementById('time-readout'),
  timeline: document.getElementById('timeline'),
  playPause: document.getElementById('play-pause'),
  playIcon: document.getElementById('play-icon'),
  playLabel: document.getElementById('play-label'),
  step: document.getElementById('step'),
  reset: document.getElementById('reset'),
  isolevel: document.getElementById('isolevel'),
  speed: document.getElementById('speed'),
  feedback: document.getElementById('iso-feedback'),
  stateBadge: document.getElementById('state-badge'),
  gridReadout: document.getElementById('grid-readout'),
  webglError: document.getElementById('webgl-error'),
  form: document.getElementById('control-form')
};

const state = {
  time: DEFAULTS.time,
  isolevel: DEFAULTS.isolevel,
  speed: DEFAULTS.speed,
  paused: DEFAULTS.paused
};

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({
    canvas: elements.canvas,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MOBILE_LAYOUT ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
} catch {
  elements.webglError.hidden = false;
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060a18);
scene.fog = new THREE.FogExp2(0x060a18, 0.038);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
camera.position.copy(CAMERA_POSITION);
camera.lookAt(CAMERA_TARGET);

const controls = new OrbitControls(camera, elements.canvas);
controls.target.copy(CAMERA_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 3.4;
controls.maxDistance = MOBILE_LAYOUT ? 18 : 13;
controls.enablePan = false;
controls.update();
controls.saveState();

scene.add(new THREE.HemisphereLight(0x9ddcff, 0x1a1234, 1.45));

const keyLight = new THREE.DirectionalLight(0xf2f7ff, 2.5);
keyLight.position.set(4.5, 6, 5.5);
scene.add(keyLight);

const fillLight = new THREE.PointLight(0x62dfff, 44, 14);
fillLight.position.set(-4.2, 1.4, -3.4);
scene.add(fillLight);

const rimLight = new THREE.PointLight(0xb179ff, 34, 13);
rimLight.position.set(4, -3, 2.6);
scene.add(rimLight);

const boundaryBox = new THREE.BoxGeometry(FIELD_HALF_EXTENT * 2, FIELD_HALF_EXTENT * 2, FIELD_HALF_EXTENT * 2);
const boundaryEdges = new THREE.EdgesGeometry(boundaryBox);
boundaryBox.dispose();
const boundaryFrame = new THREE.LineSegments(
  boundaryEdges,
  new THREE.LineBasicMaterial({ color: 0x568fb8, transparent: true, opacity: 0.14 })
);
scene.add(boundaryFrame);

const floorGrid = new THREE.GridHelper(9, 18, 0x3e6c9b, 0x1a2c49);
floorGrid.position.y = -FIELD_HALF_EXTENT - 0.08;
floorGrid.material.transparent = true;
floorGrid.material.opacity = 0.3;
scene.add(floorGrid);

const surfaceMaterial = new THREE.MeshPhysicalMaterial({
  vertexColors: true,
  side: THREE.DoubleSide,
  roughness: 0.28,
  metalness: 0.17,
  clearcoat: 0.55,
  clearcoatRoughness: 0.34,
  emissive: 0x081324,
  emissiveIntensity: 0.24
});

const surface = new THREE.Mesh(new THREE.BufferGeometry(), surfaceMaterial);
scene.add(surface);

function wrapTime(value) {
  return ((value % PERIOD_SECONDS) + PERIOD_SECONDS) % PERIOD_SECONDS;
}

function formatSeconds(value) {
  return value.toFixed(2);
}

function rebuildSurface() {
  const startedAt = performance.now();
  const field = sampleDensityField(GRID_SIZE, FIELD_HALF_EXTENT, state.time / PERIOD_SECONDS);
  const extracted = extractSurface({
    field,
    gridSize: GRID_SIZE,
    halfExtent: FIELD_HALF_EXTENT,
    isolevel: state.isolevel
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(extracted.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(extracted.normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(extracted.colors, 3));
  geometry.computeBoundingSphere();

  const supersededGeometry = surface.geometry;
  surface.geometry = geometry;
  supersededGeometry.dispose();

  elements.triangles.textContent = extracted.triangleCount.toLocaleString('en-US');
  elements.rebuildTime.textContent = `${(performance.now() - startedAt).toFixed(1)} ms`;
}

function syncTimeDisplay() {
  const progress = (state.time / PERIOD_SECONDS) * 100;
  elements.timeline.value = state.time.toFixed(3);
  elements.timeline.style.setProperty('--progress', `${progress}%`);
  elements.timeReadout.textContent = `${formatSeconds(state.time)} / ${formatSeconds(PERIOD_SECONDS)} s`;
  elements.simTime.textContent = `${formatSeconds(state.time)} s`;
}

function syncIsoDisplay() {
  elements.isolevel.value = state.isolevel.toFixed(2);
}

function clearIsoFeedback() {
  elements.isolevel.removeAttribute('aria-invalid');
  if (elements.feedback.dataset.tone !== 'success') {
    elements.feedback.textContent = '';
    delete elements.feedback.dataset.tone;
  }
}

function showIsoError(message) {
  elements.isolevel.setAttribute('aria-invalid', 'true');
  elements.feedback.dataset.tone = 'error';
  elements.feedback.textContent = `${message} Scene unchanged.`;
}

let feedbackTimer = 0;
function flashFeedback(message) {
  window.clearTimeout(feedbackTimer);
  elements.feedback.dataset.tone = 'success';
  elements.feedback.textContent = message;
  feedbackTimer = window.setTimeout(() => {
    elements.feedback.textContent = '';
    delete elements.feedback.dataset.tone;
  }, 2200);
}

function setPaused(paused) {
  state.paused = paused;
  elements.playLabel.textContent = paused ? 'Play' : 'Pause';
  elements.playIcon.textContent = paused ? '▶' : 'Ⅱ';
  elements.stateBadge.textContent = paused ? 'Paused' : 'Running';
  elements.stateBadge.classList.toggle('is-paused', paused);
  elements.playPause.setAttribute(
    'aria-label',
    paused ? 'Play / Pause simulation, currently paused' : 'Play / Pause simulation, currently running'
  );
}

function validateIsolevel(rawValue) {
  const text = String(rawValue).trim();
  if (!NUMERIC_PATTERN.test(text)) {
    return { valid: false, message: 'Enter a numeric isolevel.' };
  }

  const value = Number(text);
  if (!Number.isFinite(value)) {
    return { valid: false, message: 'Enter a finite isolevel.' };
  }

  if (value < ISO_MIN || value > ISO_MAX) {
    return {
      valid: false,
      message: `Isolevel must be between ${ISO_MIN.toFixed(2)} and ${ISO_MAX.toFixed(2)}.`
    };
  }

  return { valid: true, value: Math.round(value * 100) / 100 };
}

function commitIsolevel(value) {
  clearIsoFeedback();
  if (Math.abs(value - state.isolevel) < 1e-6) {
    syncIsoDisplay();
    return;
  }
  state.isolevel = value;
  syncIsoDisplay();
  rebuildSurface();
}

function togglePlayback() {
  setPaused(!state.paused);
  flashFeedback(state.paused ? 'Simulation paused.' : 'Simulation playing.');
}

function stepForward() {
  setPaused(true);
  state.time = wrapTime(state.time + STEP_SECONDS);
  syncTimeDisplay();
  rebuildSurface();
  lastBuildTime = performance.now();
  flashFeedback(`Stepped ${STEP_SECONDS.toFixed(2)} s forward.`);
}

function resetAll() {
  state.time = DEFAULTS.time;
  state.isolevel = DEFAULTS.isolevel;
  state.speed = DEFAULTS.speed;
  setPaused(DEFAULTS.paused);

  elements.speed.value = String(DEFAULTS.speed);
  syncIsoDisplay();
  syncTimeDisplay();
  clearIsoFeedback();

  controls.reset();
  camera.position.copy(CAMERA_POSITION);
  controls.target.copy(CAMERA_TARGET);
  controls.update();

  rebuildSurface();
  lastBuildTime = performance.now();
  flashFeedback('Defaults restored.');
}

elements.playPause.addEventListener('click', togglePlayback);
elements.step.addEventListener('click', stepForward);
elements.reset.addEventListener('click', resetAll);

elements.timeline.addEventListener('input', () => {
  const value = Number(elements.timeline.value);
  if (!Number.isFinite(value)) {
    syncTimeDisplay();
    return;
  }
  state.time = wrapTime(value);
  syncTimeDisplay();
  rebuildSurface();
  lastBuildTime = performance.now();
});

elements.speed.addEventListener('change', () => {
  const value = Number(elements.speed.value);
  if (!ALLOWED_SPEEDS.has(value)) {
    elements.speed.value = String(state.speed);
    return;
  }
  state.speed = value;
  flashFeedback(`Speed set to ${value}×.`);
});

elements.isolevel.addEventListener('input', () => {
  const result = validateIsolevel(elements.isolevel.value);
  if (result.valid) {
    commitIsolevel(result.value);
  } else {
    showIsoError(result.message);
  }
});

elements.isolevel.addEventListener('change', () => {
  const result = validateIsolevel(elements.isolevel.value);
  if (result.valid) {
    commitIsolevel(result.value);
    return;
  }
  showIsoError(result.message);
  syncIsoDisplay();
});

elements.form.addEventListener('submit', (event) => {
  event.preventDefault();
  const result = validateIsolevel(elements.isolevel.value);
  if (result.valid) {
    commitIsolevel(result.value);
    return;
  }
  showIsoError(result.message);
  syncIsoDisplay();
});

window.addEventListener('keydown', (event) => {
  if (
    event.target instanceof HTMLInputElement ||
    event.target instanceof HTMLSelectElement ||
    event.target instanceof HTMLButtonElement
  ) {
    return;
  }

  if (event.code === 'Space') {
    event.preventDefault();
    togglePlayback();
  } else if (event.key === 'ArrowRight' || event.key === '.') {
    event.preventDefault();
    stepForward();
  } else if (event.key.toLowerCase() === 'r') {
    resetAll();
  }
});

function resizeRenderer() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  if (renderer) renderer.setSize(width, height, false);
}

window.addEventListener('resize', resizeRenderer);

elements.gridReadout.textContent = `${GRID_SIZE}³ lattice`;
elements.timeline.max = String(PERIOD_SECONDS);
elements.isolevel.min = ISO_MIN.toFixed(2);
elements.isolevel.max = ISO_MAX.toFixed(2);
setPaused(DEFAULTS.paused);
syncIsoDisplay();
syncTimeDisplay();
resizeRenderer();

let lastFrameTime = performance.now();
let lastBuildTime = lastFrameTime;
rebuildSurface();

function animate(now) {
  requestAnimationFrame(animate);
  const deltaSeconds = Math.min((now - lastFrameTime) / 1000, 0.05);
  lastFrameTime = now;

  if (!state.paused) {
    state.time = wrapTime(state.time + deltaSeconds * state.speed);
    syncTimeDisplay();
    if (now - lastBuildTime >= REBUILD_INTERVAL_MS) {
      rebuildSurface();
      lastBuildTime = now;
    }
  }

  controls.update();
  if (renderer) renderer.render(scene, camera);
}

requestAnimationFrame(animate);
