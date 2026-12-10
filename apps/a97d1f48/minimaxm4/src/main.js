import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PALETTE } from './palette.js';
import { createField, FIELD_SEED, RIBBON_COUNT } from './field.js';
import {
  buildGlowGeometry,
  buildRibbonGeometry,
  buildTubeGeometry,
  computeFrames,
} from './ribbon-geometry.js';
import { createUI } from './ui.js';

const BACKGROUND = 0x070a12;
const FOV_DEG = 38;
const UP = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color(0xffffff);
const CLICK_SLOP = 6;
const RESET_DURATION = 520;
const BOTTOM_BAND = 46;
const IDLE_EMISSIVE = 0.42;
const HOVER_EMISSIVE = 0.55;
const SELECTED_EMISSIVE = 0.7;
// Glow shell radius as a multiple of half the ribbon width.
const GLOW_RADIUS_HOVER = 1.8;
const GLOW_RADIUS_SELECTED = 2.4;
const { clamp, degToRad, lerp } = THREE.MathUtils;

const ui = createUI(RIBBON_COUNT);
ui.setFieldInfo(RIBBON_COUNT, FIELD_SEED.toString(16).toUpperCase());

const state = { selectedId: null, hoveredId: null, hoverFromPointer: true, inspect: false };

const field = createField();
const allPoints = field.flatMap((ribbon) => ribbon.points);
const fieldCenter = new THREE.Box3().setFromPoints(allPoints).getCenter(new THREE.Vector3());

const isCompact = () => window.matchMedia('(max-width: 820px)').matches;
const orbitHint = () =>
  isCompact()
    ? 'Tap a ribbon · drag to orbit · pinch to zoom'
    : 'Drag to orbit · scroll to zoom · right-drag to pan · click a ribbon to select';
const lockedHint = () =>
  isCompact() ? 'Orbit locked · press I to exit' : 'Orbit locked · press I or use the switch to exit';

// ---------------------------------------------------------------------------
// Renderer, scene, cameras
// ---------------------------------------------------------------------------

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({
    canvas: ui.el.canvas,
    antialias: true,
    stencil: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setClearColor(BACKGROUND, 1);
} catch (error) {
  console.warn('Ribbon Field Inspector: WebGL could not be initialized.', error);
  ui.showFallback();
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(BACKGROUND);
scene.fog = new THREE.Fog(BACKGROUND, 30, 90);

const camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 0.1, 600);
const orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);

const controls = new OrbitControls(camera, ui.el.canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.85;
controls.zoomSpeed = 0.9;
controls.panSpeed = 0.8;
controls.minDistance = 4;
controls.maxDistance = 180;
controls.maxPolarAngle = degToRad(88);

// The emissive floor keeps every ribbon close to its palette color from
// any angle; the lights add shape on top of it.
scene.add(new THREE.HemisphereLight(0xe4ecff, 0x5a6a8c, 1.05));
const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
keyLight.position.set(8, 14, 10);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x9fb9ff, 0.6);
fillLight.position.set(-10, 6, -8);
scene.add(fillLight);

// ---------------------------------------------------------------------------
// Ground, ribbons, inspect helpers
// ---------------------------------------------------------------------------

function makeDotTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.75, 'rgba(255,255,255,0.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeGroundGlowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(58, 100, 178, 0.42)');
  gradient.addColorStop(0.45, 'rgba(40, 72, 136, 0.2)');
  gradient.addColorStop(1, 'rgba(20, 40, 90, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const dotTexture = makeDotTexture();

const ground = new THREE.Group();
{
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(26, 72),
    new THREE.MeshBasicMaterial({ map: makeGroundGlowTexture(), transparent: true, depthWrite: false }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = -0.04;
  glow.renderOrder = 0;
  ground.add(glow);

  const grid = new THREE.GridHelper(96, 96, 0x3b4f78, 0x1d2944);
  grid.material.transparent = true;
  grid.material.opacity = 0.6;
  grid.material.depthWrite = false;
  grid.renderOrder = 1;
  ground.add(grid);
}
scene.add(ground);

const anchorPositions = new Float32Array(RIBBON_COUNT * 6);
field.forEach((def, index) => {
  const first = def.points[0];
  const last = def.points[def.points.length - 1];
  anchorPositions.set([first.x, 0.02, first.z, last.x, 0.02, last.z], index * 6);
});
const anchorGeometry = new THREE.BufferGeometry();
anchorGeometry.setAttribute('position', new THREE.BufferAttribute(anchorPositions, 3));
const anchorColor = new THREE.BufferAttribute(new Float32Array(RIBBON_COUNT * 6), 3);
anchorGeometry.setAttribute('color', anchorColor);
ground.add(
  new THREE.Points(
    anchorGeometry,
    new THREE.PointsMaterial({
      map: dotTexture,
      size: 0.42,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  ),
);

const inspectGrid = (() => {
  const half = 40;
  const positions = [];
  for (let i = -half; i <= half; i++) {
    positions.push(i, -half, 0, i, half, 0, -half, i, 0, half, i, 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const grid = new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({ color: 0x263552, transparent: true, opacity: 0.6, depthWrite: false, fog: false }),
  );
  grid.visible = false;
  grid.renderOrder = -1;
  scene.add(grid);
  return grid;
})();

// Soft "outer glow" around a highlighted ribbon: a round shell drawn with
// screen blending, brightest where it faces the camera and fading to
// nothing at its silhouette. The ribbon marks its own visible pixels in the stencil
// buffer, and the glow is skipped there, so the ribbon keeps its exact
// color and the glow only appears around it.
const glowVertexShader = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalMatrix * normal;
    vViewDir = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;
const glowFragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uPower;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    float facing = abs(dot(normalize(vNormal), normalize(vViewDir)));
    gl_FragColor = vec4(uColor * (pow(facing, uPower) * uOpacity), 1.0);
    #include <colorspace_fragment>
  }
`;

function makeGlowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffffff) },
      uOpacity: { value: 0 },
      uPower: { value: 2.0 },
    },
    vertexShader: glowVertexShader,
    fragmentShader: glowFragmentShader,
    transparent: true,
    // Screen blending: as strong as additive over the dark background but
    // it never blows out ribbons that sit behind the glow.
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneMinusDstColorFactor,
    blendDst: THREE.OneFactor,
    depthWrite: false,
    side: THREE.FrontSide,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.NotEqualStencilFunc,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: THREE.KeepStencilOp,
  });
}

const pickScale = window.matchMedia('(pointer: coarse)').matches ? 1.5 : 1;
const pickMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const spineMaterial = new THREE.LineBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.55,
  depthTest: false,
  depthWrite: false,
  fog: false,
});
const dotMaterial = new THREE.PointsMaterial({
  map: dotTexture,
  color: 0xffffff,
  size: 4,
  sizeAttenuation: false,
  transparent: true,
  depthTest: false,
  depthWrite: false,
  fog: false,
});

const ribbons = field.map((def) => {
  const frames = computeFrames(def.points, def.perp);
  const color = new THREE.Color(PALETTE[def.defaultColorIdx].hex);

  const material = new THREE.MeshStandardMaterial({
    color: color.clone(),
    emissive: color.clone(),
    emissiveIntensity: IDLE_EMISSIVE,
    roughness: 0.48,
    metalness: 0,
    side: THREE.DoubleSide,
    vertexColors: true,
    // Stencil marking is switched on only while the ribbon is highlighted.
    stencilWrite: false,
    stencilRef: 1,
    stencilFunc: THREE.AlwaysStencilFunc,
    stencilZPass: THREE.ReplaceStencilOp,
  });
  const mesh = new THREE.Mesh(buildRibbonGeometry(def.points, frames, def), material);

  const glowMaterial = makeGlowMaterial();
  const glowHover = buildGlowGeometry(def.points, frames, def.width * 0.5 * GLOW_RADIUS_HOVER);
  const glowSelected = buildGlowGeometry(def.points, frames, def.width * 0.5 * GLOW_RADIUS_SELECTED);
  const glow = new THREE.Mesh(glowHover, glowMaterial);
  glow.visible = false;

  // Never rendered: a fat tube that makes picking forgiving.
  const pick = new THREE.Mesh(
    buildTubeGeometry(def.points, frames, def.width * 0.5 * 1.3 * pickScale),
    pickMaterial,
  );
  pick.visible = false;
  pick.userData.ribbonId = def.id;

  // Polyline overlay, only shown for the inspected ribbon.
  const spineGeometry = new THREE.BufferGeometry().setFromPoints(def.points);
  const spine = new THREE.Line(spineGeometry, spineMaterial);
  const dots = new THREE.Points(spineGeometry, dotMaterial);
  spine.visible = false;
  dots.visible = false;
  spine.renderOrder = 10;
  dots.renderOrder = 11;

  const group = new THREE.Group();
  group.add(mesh, glow, pick, spine, dots);
  scene.add(group);

  return {
    ...def,
    colorIdx: def.defaultColorIdx,
    color,
    material,
    glowMaterial,
    glow,
    glowHover,
    glowSelected,
    pick,
    spine,
    dots,
    group,
  };
});
const pickMeshes = ribbons.map((ribbon) => ribbon.pick);

function applyColor(ribbon) {
  ribbon.color.set(PALETTE[ribbon.colorIdx].hex);
  ribbon.material.color.copy(ribbon.color);
  ribbon.material.emissive.copy(ribbon.color);
  const index = (ribbon.id - 1) * 2;
  for (let k = 0; k < 2; k++) {
    anchorColor.setXYZ(index + k, ribbon.color.r, ribbon.color.g, ribbon.color.b);
  }
  anchorColor.needsUpdate = true;
}
ribbons.forEach(applyColor);

// ---------------------------------------------------------------------------
// View state: layout, default oblique view, inspect framing
// ---------------------------------------------------------------------------

let viewW = 1;
let viewH = 1;
let free = { left: 0, top: 0, right: 1, bottom: 1, w: 1, h: 1, cx: 0.5, cy: 0.5 };
let viewShift = { x: 0, y: 0 };
let viewIsDefault = true;
let defaultView = null;
let tween = null;
let hoverDirty = false;

function measureLayout() {
  const viewportRect = ui.el.viewport.getBoundingClientRect();
  const panelRect = ui.el.panel.getBoundingClientRect();
  const headerRect = ui.el.titleBlock.getBoundingClientRect();
  viewW = Math.max(1, Math.round(viewportRect.width));
  viewH = Math.max(1, Math.round(viewportRect.height));
  const headerBottom = headerRect.bottom - viewportRect.top;
  const docked = panelRect.top >= viewportRect.bottom - 2 && panelRect.width >= viewportRect.width * 0.8;

  let left;
  let right;
  let top;
  if (docked) {
    left = 6;
    right = viewW - 6;
    top = headerBottom + 2;
  } else {
    left = 12;
    right = panelRect.left - viewportRect.left - 12;
    top = headerBottom - 2;
  }
  right = Math.max(left + 60, right);
  const bottom = Math.max(top + 60, viewH - BOTTOM_BAND);
  free = {
    left,
    top,
    right,
    bottom,
    w: right - left,
    h: bottom - top,
    cx: (left + right) / 2,
    cy: (top + bottom) / 2,
  };
  ui.setBadgeTop(headerBottom + 6);
  ui.el.viewport.style.setProperty('--fx', `${free.cx}px`);
  ui.el.viewport.style.setProperty('--fy', `${free.cy}px`);
}

// Default oblique view. A small fixed set of oblique directions is
// evaluated; for each one the camera is pulled back (binary search) until
// the projected field exactly fits the free area, and the direction that
// fills the area best wins. A mild pull toward a classic three-quarter
// angle keeps the result stable and pleasant. The outcome is deterministic
// for a given window size, which is what "Reset Camera" returns to.
const VIEW_AZIMUTHS = [];
const VIEW_ELEVATIONS = [];
for (let value = 24; value <= 76; value += 4) VIEW_AZIMUTHS.push(value);
for (let value = 20; value <= 40; value += 4) VIEW_ELEVATIONS.push(value);
const FIT_WIDTH = 0.95;
const FIT_HEIGHT = 0.92;
const DIRECTION_PREFERENCE = 0.0004;

function evaluateView(azimuthDeg, elevationDeg) {
  const azimuth = degToRad(azimuthDeg);
  const elevation = degToRad(elevationDeg);
  const dir = new THREE.Vector3(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
  );
  const forward = dir.clone().negate();
  const right = new THREE.Vector3().crossVectors(forward, UP).normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();
  const focal = viewH / 2 / Math.tan(degToRad(FOV_DEG) / 2);
  const halfW = (free.w * FIT_WIDTH) / 2;
  const halfH = (free.h * FIT_HEIGHT) / 2;

  const count = allPoints.length;
  const cam = new Float32Array(count * 3);
  const rel = new THREE.Vector3();
  let nearest = 0;
  for (let i = 0; i < count; i++) {
    rel.subVectors(allPoints[i], fieldCenter);
    cam[i * 3] = rel.dot(right);
    cam[i * 3 + 1] = rel.dot(up);
    cam[i * 3 + 2] = rel.dot(dir);
    nearest = Math.max(nearest, cam[i * 3 + 2]);
  }

  const bounds = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  const project = (distance) => {
    let { minX, maxX, minY, maxY } = bounds;
    minX = Infinity;
    maxX = -Infinity;
    minY = Infinity;
    maxY = -Infinity;
    for (let i = 0; i < count; i++) {
      const k = focal / (distance - cam[i * 3 + 2]);
      const x = cam[i * 3] * k;
      const y = cam[i * 3 + 1] * k;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    bounds.minX = minX;
    bounds.maxX = maxX;
    bounds.minY = minY;
    bounds.maxY = maxY;
    return Math.max((maxX - minX) / (2 * halfW), (maxY - minY) / (2 * halfH));
  };

  let lo = Math.max(nearest + 0.5, 1);
  let hi = 600;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (project(mid) > 1) lo = mid;
    else hi = mid;
  }
  const distance = hi;
  project(distance);

  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  return {
    azimuthDeg,
    elevationDeg,
    distance,
    fill: Math.min(width / (free.w * FIT_WIDTH), height / (free.h * FIT_HEIGHT)),
    position: fieldCenter.clone().addScaledVector(dir, distance),
    target: fieldCenter.clone(),
    shift: {
      x: free.cx - viewW / 2 - (bounds.minX + bounds.maxX) / 2,
      y: viewH / 2 - free.cy - (bounds.minY + bounds.maxY) / 2,
    },
  };
}

function computeDefaultView() {
  const k = clamp((1.3 - free.w / free.h) / 0.5, 0, 1);
  const preferredAzimuth = lerp(32, 76, k);
  const preferredElevation = lerp(25, 37, k);
  let best = null;
  let bestScore = -Infinity;
  for (const azimuth of VIEW_AZIMUTHS) {
    for (const elevation of VIEW_ELEVATIONS) {
      const view = evaluateView(azimuth, elevation);
      const da = azimuth - preferredAzimuth;
      const de = elevation - preferredElevation;
      const score = view.fill - DIRECTION_PREFERENCE * (da * da + de * de);
      if (score > bestScore) {
        bestScore = score;
        best = view;
      }
    }
  }
  return best;
}

function applyShift() {
  camera.aspect = viewW / viewH;
  camera.setViewOffset(viewW, viewH, -viewShift.x, viewShift.y, viewW, viewH);
}

function updateFog() {
  const distance = camera.position.distanceTo(controls.target);
  scene.fog.near = distance * 0.85;
  scene.fog.far = distance * 2.8;
}

function applyView(view) {
  camera.position.copy(view.position);
  controls.target.copy(view.target);
  viewShift = { x: view.shift.x, y: view.shift.y };
  applyShift();
  camera.lookAt(view.target);
  controls.update();
  updateFog();
}

// Side orthographic view of one ribbon: the camera looks horizontally at
// the ribbon's flank and the frustum is sized so the ribbon fills the free
// area with a comfortable margin.
function frameInspect() {
  const ribbon = currentRibbon();
  if (!ribbon) return;
  const side = ribbon.sideDir;
  const forward = side.clone().negate();
  const right = new THREE.Vector3().crossVectors(forward, UP).normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();

  let minR = Infinity;
  let maxR = -Infinity;
  let minU = Infinity;
  let maxU = -Infinity;
  let minD = Infinity;
  let maxD = -Infinity;
  const rel = new THREE.Vector3();
  for (const point of ribbon.points) {
    rel.subVectors(point, ribbon.center);
    const x = rel.dot(right);
    const y = rel.dot(up);
    const z = rel.dot(side);
    minR = Math.min(minR, x);
    maxR = Math.max(maxR, x);
    minU = Math.min(minU, y);
    maxU = Math.max(maxU, y);
    minD = Math.min(minD, z);
    maxD = Math.max(maxD, z);
  }

  // The polyline is the centre line; pad by half a ribbon width per side.
  const width = maxR - minR + ribbon.width;
  const height = maxU - minU + ribbon.width;
  const unitsPerPixel = Math.max(width / (free.w * 0.9), height / (free.h * 0.8));
  const centerR = (minR + maxR) / 2;
  const centerU = (minU + maxU) / 2;

  orthoCamera.position
    .copy(ribbon.center)
    .addScaledVector(right, centerR)
    .addScaledVector(up, centerU)
    .addScaledVector(side, maxD + 24);
  orthoCamera.up.copy(UP);
  orthoCamera.lookAt(orthoCamera.position.clone().sub(side));
  orthoCamera.left = -free.cx * unitsPerPixel;
  orthoCamera.right = (viewW - free.cx) * unitsPerPixel;
  orthoCamera.top = free.cy * unitsPerPixel;
  orthoCamera.bottom = -(viewH - free.cy) * unitsPerPixel;
  orthoCamera.near = 0.1;
  orthoCamera.far = 160;
  orthoCamera.updateProjectionMatrix();
  orthoCamera.updateMatrixWorld(true);

  inspectGrid.position
    .copy(ribbon.center)
    .addScaledVector(right, centerR)
    .addScaledVector(up, centerU)
    .addScaledVector(side, minD - 4);
  inspectGrid.rotation.set(0, Math.atan2(side.x, side.z), 0);

  let barLength = 0.5;
  for (const candidate of [0.5, 1, 2, 5, 10, 20]) {
    if (candidate / unitsPerPixel >= 44) barLength = candidate;
  }
  ui.setScaleBar(barLength / unitsPerPixel, `${barLength} unit${barLength === 1 ? '' : 's'}`);
}

function stepTween(now) {
  const k = tween.duration <= 0 ? 1 : clamp((now - tween.start) / tween.duration, 0, 1);
  const e = 1 - Math.pow(1 - k, 3);
  const target = tween.from.target.clone().lerp(tween.to.target, e);
  const spherical = new THREE.Spherical(
    lerp(tween.fromSpherical.radius, tween.toSpherical.radius, e),
    lerp(tween.fromSpherical.phi, tween.toSpherical.phi, e),
    tween.fromSpherical.theta + tween.deltaTheta * e,
  );
  camera.position.setFromSpherical(spherical).add(target);
  camera.lookAt(target);
  controls.target.copy(target);
  viewShift = {
    x: lerp(tween.from.shift.x, tween.to.shift.x, e),
    y: lerp(tween.from.shift.y, tween.to.shift.y, e),
  };
  applyShift();
  updateFog();
  if (k >= 1) {
    tween = null;
    controls.update();
  }
  render();
}

function resetCamera() {
  if (state.inspect) exitInspect();
  // Flush any leftover damping so it cannot fight the reset.
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = true;

  const from = {
    position: camera.position.clone(),
    target: controls.target.clone(),
    shift: { x: viewShift.x, y: viewShift.y },
  };
  defaultView = computeDefaultView();
  const to = defaultView;
  const fromSpherical = new THREE.Spherical().setFromVector3(from.position.clone().sub(from.target));
  const toSpherical = new THREE.Spherical().setFromVector3(to.position.clone().sub(to.target));
  const rawDelta = toSpherical.theta - fromSpherical.theta;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  tween = {
    start: performance.now(),
    duration: reducedMotion ? 0 : RESET_DURATION,
    from,
    to,
    fromSpherical,
    toSpherical,
    deltaTheta: Math.atan2(Math.sin(rawDelta), Math.cos(rawDelta)),
  };
  viewIsDefault = true;
  render();
}

let lastWidth = 0;
let lastHeight = 0;
let lastPixelRatio = 0;

function resize() {
  const width = ui.el.viewport.clientWidth;
  const height = ui.el.viewport.clientHeight;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  if (width < 1 || height < 1) return;
  // ResizeObserver and the window event both fire; only react to real changes.
  if (width === lastWidth && height === lastHeight && pixelRatio === lastPixelRatio) return;
  lastWidth = width;
  lastHeight = height;
  lastPixelRatio = pixelRatio;
  if (renderer) {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
  }
  measureLayout();
  if (state.inspect) {
    frameInspect();
  } else {
    tween = null;
    if (viewIsDefault || !defaultView) {
      defaultView = computeDefaultView();
      applyView(defaultView);
    } else {
      applyShift();
    }
  }
  render();
}

// ---------------------------------------------------------------------------
// Selection, hover, recolor, inspect mode
// ---------------------------------------------------------------------------

const currentRibbon = () => (state.selectedId == null ? null : ribbons[state.selectedId - 1]);

function refreshHighlights() {
  for (const ribbon of ribbons) {
    const selected = ribbon.id === state.selectedId;
    const hovered = ribbon.id === state.hoveredId;
    let emissive = IDLE_EMISSIVE;
    let glowOpacity = 0;
    if (selected) {
      emissive = SELECTED_EMISSIVE;
      glowOpacity = 0.95;
    } else if (hovered) {
      emissive = HOVER_EMISSIVE;
      glowOpacity = 0.7;
    }
    // In Inspect Mode the ribbon is shown on its own, in its true color.
    if (state.inspect) {
      emissive = IDLE_EMISSIVE;
      glowOpacity = 0;
    }
    const highlighted = glowOpacity > 0;
    ribbon.material.emissiveIntensity = emissive;
    ribbon.material.stencilWrite = highlighted;
    ribbon.glow.visible = highlighted;
    if (highlighted) {
      const geometry = selected ? ribbon.glowSelected : ribbon.glowHover;
      if (ribbon.glow.geometry !== geometry) ribbon.glow.geometry = geometry;
      ribbon.glowMaterial.uniforms.uOpacity.value = glowOpacity;
      ribbon.glowMaterial.uniforms.uColor.value.copy(ribbon.color).lerp(WHITE, selected ? 0.5 : 0.15);
    }
    const showPolyline = state.inspect && selected;
    ribbon.spine.visible = showPolyline;
    ribbon.dots.visible = showPolyline;
  }
}

function syncUI() {
  const ribbon = currentRibbon();
  const color = ribbon ? PALETTE[ribbon.colorIdx] : null;
  ui.setSelection(ribbon, color, ribbon ? PALETTE[ribbon.defaultColorIdx] : null);
  ui.setHover(state.hoveredId, state.hoverFromPointer);
  ui.setRibbonList(ribbons, state.selectedId);
  ui.setPalette(color ? color.name : null, Boolean(ribbon));
  ui.setInspect(state.inspect, Boolean(ribbon), ribbon ? ribbon.id : null, orbitHint(), lockedHint());
  document.body.dataset.selected = ribbon ? String(ribbon.id) : '';
  document.body.dataset.inspect = String(state.inspect);
}

function viewChanged() {
  refreshHighlights();
  syncUI();
  render();
}

function select(id) {
  const next = Number.isInteger(id) && id >= 1 && id <= RIBBON_COUNT ? id : null;
  const changed = next !== state.selectedId;
  state.selectedId = next;
  // The field always wins over whatever is in the box: a click on a ribbon
  // (even the selected one) re-syncs the input and drops any error.
  ui.setIdValue(next == null ? '' : String(next));
  ui.setIdError(null);
  if (!changed) return;
  if (state.inspect) {
    if (next == null) {
      exitInspect();
      return;
    }
    frameInspect();
  }
  viewChanged();
}

function setHover(id, fromPointer = true) {
  if (id === state.hoveredId && fromPointer === state.hoverFromPointer) return;
  state.hoveredId = id;
  state.hoverFromPointer = fromPointer;
  ui.setHover(id, fromPointer);
  ui.el.canvas.style.cursor = id == null || !fromPointer ? '' : 'pointer';
  refreshHighlights();
  render();
}

function recolor(colorIdx) {
  const ribbon = currentRibbon();
  if (!ribbon) {
    ui.flashStatus('Select a ribbon first to recolor it.');
    return;
  }
  ribbon.colorIdx = colorIdx;
  applyColor(ribbon);
  viewChanged();
}

function clearColors() {
  for (const ribbon of ribbons) {
    ribbon.colorIdx = ribbon.defaultColorIdx;
    applyColor(ribbon);
  }
  ui.flashStatus(`Default palette restored for all ${RIBBON_COUNT} ribbons.`);
  viewChanged();
}

function enterInspect() {
  const ribbon = currentRibbon();
  state.inspect = true;
  tween = null;
  controls.enabled = false;
  for (const other of ribbons) other.group.visible = other === ribbon;
  ground.visible = false;
  inspectGrid.visible = true;
  scene.fog.near = 5000;
  scene.fog.far = 6000;
  frameInspect();
  viewChanged();
}

function exitInspect() {
  state.inspect = false;
  for (const ribbon of ribbons) ribbon.group.visible = true;
  ground.visible = true;
  inspectGrid.visible = false;
  controls.enabled = true;
  updateFog();
  viewChanged();
}

function setInspect(on) {
  if (on && state.selectedId == null) {
    ui.flashStatus('Select a ribbon first to inspect it.');
    return;
  }
  if (on === state.inspect) return;
  if (on) enterInspect();
  else exitInspect();
}

// ---------------------------------------------------------------------------
// Picking and pointer input
// ---------------------------------------------------------------------------

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const pointer = { x: 0, y: 0, inside: false, down: false };
const activePointers = new Set();
let press = null;

function pick(clientX, clientY) {
  const rect = ui.el.canvas.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  ndc.set(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  const activeCamera = state.inspect ? orthoCamera : camera;
  activeCamera.updateMatrixWorld();
  raycaster.setFromCamera(ndc, activeCamera);
  const targets = state.inspect ? [currentRibbon().pick] : pickMeshes;
  const hits = raycaster.intersectObjects(targets, false);
  return hits.length > 0 ? hits[0].object.userData.ribbonId : null;
}

function handleCanvasClick(clientX, clientY) {
  const id = pick(clientX, clientY);
  if (id == null) {
    if (state.selectedId != null) select(null);
  } else {
    select(id);
  }
}

const canvas = ui.el.canvas;

canvas.addEventListener('pointerdown', (event) => {
  activePointers.add(event.pointerId);
  pointer.down = true;
  if (activePointers.size > 1 || (event.pointerType === 'mouse' && event.button !== 0)) {
    press = null; // multi-touch gestures and non-primary buttons never select
    return;
  }
  press = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
});

canvas.addEventListener('pointermove', (event) => {
  if (press && event.pointerId === press.id) {
    const dx = event.clientX - press.x;
    const dy = event.clientY - press.y;
    if (dx * dx + dy * dy > CLICK_SLOP * CLICK_SLOP) press.moved = true;
  }
  if (event.pointerType === 'touch') return;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  pointer.inside = true;
  if (!pointer.down) setHover(pick(event.clientX, event.clientY));
  if (state.hoveredId != null) ui.moveHoverChip(event.clientX, event.clientY, free);
});

canvas.addEventListener('pointerup', (event) => {
  activePointers.delete(event.pointerId);
  const wasPress = press !== null && event.pointerId === press.id;
  const wasClick = wasPress && !press.moved && (event.pointerType !== 'mouse' || event.button === 0);
  press = null;
  pointer.down = activePointers.size > 0;
  if (wasClick) handleCanvasClick(event.clientX, event.clientY);
  if (event.pointerType !== 'touch') hoverDirty = true;
});

canvas.addEventListener('pointercancel', (event) => {
  activePointers.delete(event.pointerId);
  press = null;
  pointer.down = activePointers.size > 0;
});

canvas.addEventListener('pointerleave', () => {
  pointer.inside = false;
  setHover(null);
});

// ---------------------------------------------------------------------------
// Controls wiring
// ---------------------------------------------------------------------------

function clip(text, max = 10) {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function submitId() {
  const raw = ui.el.idInput.value.trim();
  const last = RIBBON_COUNT;
  if (raw === '') {
    ui.setIdError(`Enter an ID from 1 to ${last}.`);
    return;
  }
  if (!/^[+-]?\d+$/.test(raw)) {
    ui.setIdError(`“${clip(raw)}” is not a whole number. Use 1–${last}.`);
    return;
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > last) {
    ui.setIdError(`ID ${clip(raw, 14)} is out of range. Use 1–${last}.`);
    return;
  }
  select(value);
}

ui.el.idForm.addEventListener('submit', (event) => {
  event.preventDefault();
  submitId();
});
ui.el.idInput.addEventListener('input', () => ui.setIdError(null));
// Focusing the box selects its content, so after clicking a ribbon the
// next ID can be typed straight over the synced value.
ui.el.idInput.addEventListener('focus', () => ui.el.idInput.select());
ui.el.idInput.addEventListener('click', () => ui.el.idInput.select());

ui.el.palette.addEventListener('click', (event) => {
  const button = event.target.closest('[data-color]');
  if (!button) return;
  const index = PALETTE.findIndex((color) => color.name === button.dataset.color);
  if (index >= 0) recolor(index);
});
ui.el.clearColors.addEventListener('click', clearColors);
ui.el.ribbonList.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-ribbon-id]');
  if (chip) select(Number(chip.dataset.ribbonId));
});
ui.el.ribbonList.addEventListener('pointermove', (event) => {
  if (event.pointerType === 'touch') return;
  const chip = event.target.closest('[data-ribbon-id]');
  setHover(chip ? Number(chip.dataset.ribbonId) : null, false);
});
ui.el.ribbonList.addEventListener('pointerleave', () => setHover(null, false));
ui.el.inspectToggle.addEventListener('click', () => setInspect(!state.inspect));
ui.el.resetCamera.addEventListener('click', resetCamera);

window.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key !== 'i' && event.key !== 'I' && event.code !== 'KeyI') return;
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  ) {
    return;
  }
  event.preventDefault();
  setInspect(!state.inspect);
});

controls.addEventListener('start', () => {
  tween = null;
  viewIsDefault = false;
});
controls.addEventListener('change', () => {
  updateFog();
  render();
  if (pointer.inside && !pointer.down) hoverDirty = true;
});

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(resize).observe(ui.el.viewport);
}
window.addEventListener('resize', resize);

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

// The scene is static between interactions, so there is no continuous
// render loop: every state change renders immediately, and the animation
// frame callback only drives camera damping, the reset tween and re-picking.
let frameCount = 0;

function render() {
  if (!renderer) return;
  renderer.render(scene, state.inspect ? orthoCamera : camera);
  frameCount += 1;
}

function tick(now) {
  requestAnimationFrame(tick);
  if (tween) stepTween(now);
  else if (!state.inspect) controls.update();
  // The pointer can also end up over a different ribbon because the camera
  // moved under it (wheel zoom), so re-pick after camera changes too.
  if (hoverDirty && pointer.inside && !pointer.down) {
    hoverDirty = false;
    setHover(pick(pointer.x, pointer.y));
  }
}

resize();
syncUI();
render();
requestAnimationFrame(tick);

// Small read-only hook for automated checks and console debugging.
window.ribbonInspector = {
  seed: FIELD_SEED,
  count: RIBBON_COUNT,
  palette: PALETTE.map((color) => color.name),
  select: (id) => select(id),
  pickAt: (clientX, clientY) => pick(clientX, clientY),
  setInspect,
  resetCamera,
  getState: () => ({
    selectedId: state.selectedId,
    hoveredId: state.hoveredId,
    inspect: state.inspect,
    activeCamera: state.inspect ? 'orthographic' : 'perspective',
    orbitEnabled: controls.enabled,
    orbitPosition: camera.position.toArray(),
    orbitTarget: controls.target.toArray(),
    visibleRibbons: ribbons.filter((ribbon) => ribbon.group.visible).length,
    colors: ribbons.map((ribbon) => PALETTE[ribbon.colorIdx].name),
    defaultColors: ribbons.map((ribbon) => PALETTE[ribbon.defaultColorIdx].name),
    lengths: ribbons.map((ribbon) => ribbon.length),
    viewIsDefault,
    defaultView: { azimuth: defaultView.azimuthDeg, elevation: defaultView.elevationDeg, distance: defaultView.distance },
    frames: frameCount,
    freeRect: { ...free },
  }),
  // Client coordinates of a point on a ribbon's polyline (t in 0..1).
  screenPoint: (id, t = 0.5) => {
    const ribbon = ribbons[id - 1];
    const point = ribbon.points[Math.round(clamp(t, 0, 1) * (ribbon.points.length - 1))];
    const activeCamera = state.inspect ? orthoCamera : camera;
    activeCamera.updateMatrixWorld();
    const projected = point.clone().project(activeCamera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + ((projected.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - projected.y) / 2) * rect.height,
    };
  },
  projectPoints: (id) => {
    const activeCamera = state.inspect ? orthoCamera : camera;
    activeCamera.updateMatrixWorld();
    const rect = canvas.getBoundingClientRect();
    return ribbons[id - 1].points.map((point) => {
      const projected = point.clone().project(activeCamera);
      return {
        x: rect.left + ((projected.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - projected.y) / 2) * rect.height,
      };
    });
  },
};
