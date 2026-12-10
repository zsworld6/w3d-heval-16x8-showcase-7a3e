import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/* ------------------------------------------------------------------ *
 *  Constants & small helpers
 * ------------------------------------------------------------------ */

const ARENA_HALF = 5;
const ROBOT_RADIUS = 0.7;
const POSITION_LIMIT = ARENA_HALF - ROBOT_RADIUS;
const MAX_STEPS = 64;
const SNAPSHOT_VERSION = 1;
const STORAGE_KEY = 'robot-queue-studio:snapshot:v1';
const START_POSE = Object.freeze({ x: 0, z: 0, heading: 0 });

const STEP_RANGES = {
  move: { field: 'distance', min: 0.1, max: 10, step: 0.1, unit: 'm', def: 2 },
  turn: { field: 'degrees', min: -360, max: 360, step: 15, unit: '\u00B0', def: 90 },
  jump: { field: 'distance', min: 0.1, max: 6, step: 0.1, unit: 'm', def: 1 },
};

const STEP_META = {
  move: { label: 'Move', glyph: '\u2192', sub: 'forward' },
  turn: { label: 'Turn', glyph: '\u21BB', sub: 'rotate' },
  jump: { label: 'Jump', glyph: '\u2934', sub: 'arc forward' },
};

const DEFAULT_QUEUE = [
  { type: 'move', distance: 2 },
  { type: 'turn', degrees: 90 },
  { type: 'jump', distance: 1 },
  { type: 'move', distance: 3 },
];

const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round2 = (v) => Math.round(v * 100) / 100;
const clone = (value) => JSON.parse(JSON.stringify(value));

function normDeg(deg) {
  let v = ((deg + 180) % 360 + 360) % 360 - 180;
  if (Object.is(v, -0)) v = 0;
  return v;
}
function fmt2(v) {
  const r = round2(v);
  return (Math.abs(r) < 0.005 ? 0 : r).toFixed(2);
}
function degToRad(deg) { return (deg * Math.PI) / 180; }
function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

function stepValue(step) {
  return step.type === 'turn' ? step.degrees : step.distance;
}

function describeStep(step) {
  if (step.type === 'turn') return `turn ${step.degrees}\u00B0`;
  return `${step.type} ${step.distance} m`;
}

function predictStep(from, step) {
  if (step.type === 'turn') {
    return {
      ok: true,
      pose: { x: from.x, z: from.z, heading: normDeg(from.heading + step.degrees) },
    };
  }
  const rad = degToRad(from.heading);
  const x = from.x + Math.sin(rad) * step.distance;
  const z = from.z + Math.cos(rad) * step.distance;
  const ok = Math.abs(x) <= POSITION_LIMIT + 1e-6 && Math.abs(z) <= POSITION_LIMIT + 1e-6;
  return { ok, pose: { x, z, heading: from.heading } };
}

/* ------------------------------------------------------------------ *
 *  DOM references
 * ------------------------------------------------------------------ */

const els = {
  stage: $('stage'),
  canvasWrap: $('canvas-wrap'),
  queueList: $('queue-list'),
  queueEmpty: $('queue-empty'),
  queueMeta: $('queue-meta'),
  clearBtn: $('clear-btn'),
  errorBanner: $('error-banner'),
  errorTitle: $('error-title'),
  errorMessage: $('error-message'),
  errorDismiss: $('error-dismiss'),
  appendValue: $('append-value'),
  appendUnit: $('append-unit'),
  appendBtn: $('append-btn'),
  appendHelp: $('append-help'),
  appendCount: $('append-count'),
  typeTabs: Array.from(document.querySelectorAll('.type-tab')),
  playBtn: $('play-btn'),
  playLabel: document.querySelector('.play-label'),
  sampleBtn: $('sample-btn'),
  saveBtn: $('save-btn'),
  loadLabel: $('load-label'),
  fileInput: $('file-input'),
  resetBtn: $('reset-btn'),
  poseX: $('pose-x'),
  poseZ: $('pose-z'),
  poseH: $('pose-h'),
  poseStatusText: $('pose-status-text'),
  poseDot: document.querySelector('#pose-status .status-dot'),
  footerStatusText: $('footer-status-text'),
  footerDot: $('footer-dot'),
  toast: $('toast'),
  stageFlash: $('stage-flash'),
};

/* ------------------------------------------------------------------ *
 *  Application state
 * ------------------------------------------------------------------ */

let queue = clone(DEFAULT_QUEUE);
let pose = { ...START_POSE };
let appendType = 'move';

let playing = false;
let activeTween = null;
let stepIndex = -1;
let holdUntil = 0;
let errorState = null;
let userOrbited = false;

/* ------------------------------------------------------------------ *
 *  Three.js scene
 * ------------------------------------------------------------------ */

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
els.canvasWrap.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x07111c, 18, 40);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 90);
const CAMERA_TARGET = new THREE.Vector3(0, 0.65, 0);
const CAMERA_DIR = new THREE.Vector3(0.58, 0.47, 0.7).normalize();
camera.position.copy(CAMERA_TARGET).addScaledVector(CAMERA_DIR, 17.0);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(CAMERA_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.enablePan = false;
controls.minDistance = 5.5;
controls.maxDistance = 26;
controls.minPolarAngle = 0.18;
controls.maxPolarAngle = 1.42;
controls.rotateSpeed = 0.7;
controls.zoomSpeed = 0.8;
controls.addEventListener('start', () => { userOrbited = true; });
controls.update();

/* ---- Lights ---- */

scene.add(new THREE.HemisphereLight(0x7fb5ff, 0x081018, 0.85));

const keyLight = new THREE.DirectionalLight(0xfff0dd, 2.35);
keyLight.position.set(7.5, 11, 6.5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -8;
keyLight.shadow.camera.right = 8;
keyLight.shadow.camera.top = 8;
keyLight.shadow.camera.bottom = -8;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 32;
keyLight.shadow.bias = -0.0006;
keyLight.shadow.normalBias = 0.02;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x5ea8ff, 0.95);
rimLight.position.set(-7, 5.5, -8);
scene.add(rimLight);

const cyanLight = new THREE.PointLight(0x35d6ff, 26, 15, 2);
cyanLight.position.set(-4.6, 3.1, -4.4);
scene.add(cyanLight);

const amberLight = new THREE.PointLight(0xff924d, 16, 13, 2);
amberLight.position.set(4.4, 2.3, 4.2);
scene.add(amberLight);

/* ---- Procedural textures ---- */

function makeFloorTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  const base = ctx.createLinearGradient(0, 0, size, size);
  base.addColorStop(0, '#091826');
  base.addColorStop(0.5, '#07131f');
  base.addColorStop(1, '#060f19');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  const glow = ctx.createRadialGradient(size * 0.5, size * 0.5, 30, size * 0.5, size * 0.5, size * 0.62);
  glow.addColorStop(0, 'rgba(45, 150, 190, 0.30)');
  glow.addColorStop(0.5, 'rgba(25, 95, 130, 0.12)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  const cells = 20;
  const cell = size / cells;

  ctx.lineWidth = 1;
  for (let i = 0; i <= cells; i++) {
    const p = i * cell;
    const major = i % 5 === 0;
    ctx.strokeStyle = major ? 'rgba(96, 205, 240, 0.24)' : 'rgba(80, 165, 200, 0.10)';
    ctx.beginPath();
    ctx.moveTo(p + 0.5, 0);
    ctx.lineTo(p + 0.5, size);
    ctx.moveTo(0, p + 0.5);
    ctx.lineTo(size, p + 0.5);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(130, 230, 255, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(63, 216, 255, 0.30)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function makeRadialTexture(inner, outer) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---- Arena floor ---- */

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(ARENA_HALF * 2, ARENA_HALF * 2),
  new THREE.MeshStandardMaterial({
    map: makeFloorTexture(),
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.22,
  })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const fineGrid = new THREE.GridHelper(ARENA_HALF * 2, 40, 0x1d526d, 0x143b50);
fineGrid.position.y = 0.004;
fineGrid.material.transparent = true;
fineGrid.material.opacity = 0.34;
fineGrid.material.depthWrite = false;
scene.add(fineGrid);

const arenaEdge = new THREE.LineLoop(
  new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-ARENA_HALF + 0.02, 0.02, -ARENA_HALF + 0.02),
    new THREE.Vector3(ARENA_HALF - 0.02, 0.02, -ARENA_HALF + 0.02),
    new THREE.Vector3(ARENA_HALF - 0.02, 0.02, ARENA_HALF - 0.02),
    new THREE.Vector3(-ARENA_HALF + 0.02, 0.02, ARENA_HALF - 0.02),
  ]),
  new THREE.LineBasicMaterial({ color: 0x46d7ff, transparent: true, opacity: 0.55 })
);
scene.add(arenaEdge);

/* ---- Walled arena ---- */

const wallHeight = 0.82;
const wallMat = new THREE.MeshStandardMaterial({
  color: 0x0b2537,
  metalness: 0.42,
  roughness: 0.24,
  transparent: true,
  opacity: 0.6,
  emissive: 0x0a3244,
  emissiveIntensity: 0.9,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const railMat = new THREE.MeshStandardMaterial({
  color: 0x67d8f0,
  emissive: 0x1fb5da,
  emissiveIntensity: 1.25,
  metalness: 0.35,
  roughness: 0.28,
});
const postMat = new THREE.MeshStandardMaterial({ color: 0x101d2b, metalness: 0.7, roughness: 0.32 });
const postGlowMat = new THREE.MeshStandardMaterial({
  color: 0x9aeeff,
  emissive: 0x33d6ff,
  emissiveIntensity: 2.2,
  metalness: 0.2,
  roughness: 0.25,
});

function addWall(width, depth, x, z) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(width, wallHeight, depth), wallMat);
  wall.position.set(x, wallHeight / 2, z);
  wall.receiveShadow = true;
  scene.add(wall);
}

const wallSpan = ARENA_HALF * 2 + 0.14;
addWall(wallSpan, 0.12, 0, ARENA_HALF + 0.06);
addWall(wallSpan, 0.12, 0, -ARENA_HALF - 0.06);
addWall(0.12, wallSpan, ARENA_HALF + 0.06, 0);
addWall(0.12, wallSpan, -ARENA_HALF - 0.06, 0);

function addRail(width, depth, x, z) {
  const rail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.045, depth), railMat);
  rail.position.set(x, wallHeight + 0.03, z);
  scene.add(rail);
}
addRail(wallSpan + 0.08, 0.07, 0, ARENA_HALF + 0.06);
addRail(wallSpan + 0.08, 0.07, 0, -ARENA_HALF - 0.06);
addRail(0.07, wallSpan + 0.08, ARENA_HALF + 0.06, 0);
addRail(0.07, wallSpan + 0.08, -ARENA_HALF - 0.06, 0);

const wallStripMat = new THREE.MeshBasicMaterial({ color: 0x3fd8ff, transparent: true, opacity: 0.42, depthWrite: false });
function addWallStrip(width, depth, x, z) {
  const strip = new THREE.Mesh(new THREE.BoxGeometry(width, 0.022, depth), wallStripMat);
  strip.position.set(x, 0.075, z);
  scene.add(strip);
}
addWallStrip(wallSpan - 0.12, 0.022, 0, ARENA_HALF - 0.005);
addWallStrip(wallSpan - 0.12, 0.022, 0, -ARENA_HALF + 0.005);
addWallStrip(0.022, wallSpan - 0.12, ARENA_HALF - 0.005, 0);
addWallStrip(0.022, wallSpan - 0.12, -ARENA_HALF + 0.005, 0);

for (const sx of [-1, 1]) {
  for (const sz of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, wallHeight + 0.24, 0.16), postMat);
    post.position.set(sx * (ARENA_HALF + 0.06), (wallHeight + 0.24) / 2, sz * (ARENA_HALF + 0.06));
    post.castShadow = true;
    scene.add(post);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.045, 0.19), postGlowMat);
    cap.position.set(sx * (ARENA_HALF + 0.06), wallHeight + 0.26, sz * (ARENA_HALF + 0.06));
    scene.add(cap);
  }
}

/* ---- Start pad ---- */

const startPad = new THREE.Group();
const startRing = new THREE.Mesh(
  new THREE.RingGeometry(0.58, 0.64, 64),
  new THREE.MeshBasicMaterial({ color: 0x53dcff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })
);
startRing.rotation.x = -Math.PI / 2;
startRing.position.y = 0.012;
startPad.add(startRing);

const startDashMat = new THREE.MeshBasicMaterial({ color: 0xffa24f, transparent: true, opacity: 0.7, depthWrite: false });
for (let i = 0; i < 4; i++) {
  const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.035), startDashMat);
  dash.rotation.x = -Math.PI / 2;
  dash.rotation.z = (i * Math.PI) / 2;
  dash.position.set(Math.sin((i * Math.PI) / 2) * 0.87, 0.012, Math.cos((i * Math.PI) / 2) * 0.87);
  startPad.add(dash);
}
scene.add(startPad);

/* ---- Floating dust ---- */

const dustCount = 170;
const dustPositions = new Float32Array(dustCount * 3);
for (let i = 0; i < dustCount; i++) {
  const angle = Math.random() * Math.PI * 2;
  const radius = 2 + Math.random() * 8;
  dustPositions[i * 3] = Math.cos(angle) * radius;
  dustPositions[i * 3 + 1] = 0.25 + Math.random() * 5.2;
  dustPositions[i * 3 + 2] = Math.sin(angle) * radius;
}
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
const dust = new THREE.Points(
  dustGeo,
  new THREE.PointsMaterial({
    color: 0x8fe7ff,
    size: 0.036,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  })
);
scene.add(dust);

/* ------------------------------------------------------------------ *
 *  Robot
 * ------------------------------------------------------------------ */

const robot = new THREE.Group();
robot.scale.setScalar(1.42);
robot.position.set(0, 0, 0);
scene.add(robot);

const robotBody = new THREE.Group();
robot.add(robotBody);

const shellMat = new THREE.MeshStandardMaterial({ color: 0x2c3b50, metalness: 0.55, roughness: 0.34 });
const shellDarkMat = new THREE.MeshStandardMaterial({ color: 0x131d2b, metalness: 0.62, roughness: 0.4 });
const trimMat = new THREE.MeshStandardMaterial({
  color: 0x7fe9ff,
  emissive: 0x21c8ff,
  emissiveIntensity: 1.9,
  metalness: 0.25,
  roughness: 0.3,
});
const visorMat = new THREE.MeshStandardMaterial({ color: 0x03070c, metalness: 0.75, roughness: 0.16, emissive: 0x061824, emissiveIntensity: 0.65 });
const noseMat = new THREE.MeshStandardMaterial({
  color: 0xffa14d,
  emissive: 0xff5c00,
  emissiveIntensity: 1.7,
  metalness: 0.2,
  roughness: 0.32,
});
const antennaTipMat = new THREE.MeshStandardMaterial({
  color: 0xffb26b,
  emissive: 0xff6a00,
  emissiveIntensity: 1.8,
  metalness: 0.2,
  roughness: 0.3,
});

function mesh(geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  robotBody.add(m);
  return m;
}

// Hover base
mesh(new THREE.CylinderGeometry(0.4, 0.47, 0.16, 40), shellDarkMat, 0, 0.22, 0);
mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 40), shellMat, 0, 0.315, 0);
const underGlow = new THREE.Mesh(
  new THREE.TorusGeometry(0.42, 0.022, 10, 64),
  new THREE.MeshBasicMaterial({ color: 0x54e0ff, transparent: true, opacity: 0.8 })
);
underGlow.rotation.x = Math.PI / 2;
underGlow.position.y = 0.145;
robotBody.add(underGlow);

// Torso
mesh(new RoundedBoxGeometry(0.72, 0.54, 0.54, 5, 0.15), shellMat, 0, 0.66, 0);
const chest = mesh(new RoundedBoxGeometry(0.34, 0.23, 0.06, 3, 0.03), visorMat, 0, 0.665, 0.285);
chest.castShadow = false;
const chestLine = mesh(new THREE.BoxGeometry(0.19, 0.035, 0.018), trimMat, 0, 0.69, 0.315);
chestLine.castShadow = false;
mesh(new THREE.BoxGeometry(0.1, 0.018, 0.018), trimMat, 0, 0.63, 0.315).castShadow = false;

// Shoulders + arms
for (const side of [-1, 1]) {
  mesh(new THREE.SphereGeometry(0.115, 20, 16), shellDarkMat, side * 0.42, 0.8, 0);
  const arm = mesh(new THREE.CapsuleGeometry(0.068, 0.18, 6, 12), shellDarkMat, side * 0.465, 0.6, 0.015);
  arm.rotation.z = side * 0.12;
  const cuff = mesh(new THREE.TorusGeometry(0.072, 0.016, 8, 20), trimMat, side * 0.482, 0.5, 0.015);
  cuff.rotation.x = Math.PI / 2;
  cuff.castShadow = false;
}

// Neck + head
mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.1, 24), shellDarkMat, 0, 0.925, 0);
mesh(new RoundedBoxGeometry(0.58, 0.4, 0.48, 5, 0.13), shellMat, 0, 1.1, 0);
const visor = mesh(new RoundedBoxGeometry(0.46, 0.2, 0.07, 4, 0.05), visorMat, 0, 1.105, 0.23);
visor.castShadow = false;

for (const side of [-1, 1]) {
  const eye = mesh(new THREE.SphereGeometry(0.034, 16, 12), trimMat, side * 0.1, 1.11, 0.272);
  eye.castShadow = false;
}

// Ear discs
for (const side of [-1, 1]) {
  const ear = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.045, 24), shellDarkMat, side * 0.305, 1.1, 0);
  ear.rotation.z = Math.PI / 2;
  const ring = mesh(new THREE.TorusGeometry(0.045, 0.011, 8, 24), trimMat, side * 0.33, 1.1, 0);
  ring.rotation.y = Math.PI / 2;
  ring.castShadow = false;
}

// Antenna
mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.24, 10), shellDarkMat, 0.17, 1.37, -0.02);
const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), antennaTipMat);
antennaTip.position.set(0.17, 1.5, -0.02);
antennaTip.castShadow = false;
robotBody.add(antennaTip);

// Forward nose marker (bright orange cone + point light)
const noseGroup = new THREE.Group();
noseGroup.position.set(0, 0.78, 0.27);
const noseStem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 12), shellDarkMat);
noseStem.rotation.x = Math.PI / 2;
noseStem.position.z = 0.06;
noseStem.castShadow = true;
noseGroup.add(noseStem);

const noseCone = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.26, 24), noseMat);
noseCone.rotation.x = Math.PI / 2;
noseCone.position.z = 0.25;
noseCone.castShadow = false;
noseGroup.add(noseCone);

const noseRing = new THREE.Mesh(
  new THREE.TorusGeometry(0.1, 0.014, 8, 32),
  new THREE.MeshBasicMaterial({ color: 0xffa24f, transparent: true, opacity: 0.9 })
);
noseRing.position.z = 0.1;
noseGroup.add(noseRing);
robotBody.add(noseGroup);

const noseLight = new THREE.PointLight(0xff7a2a, 2.2, 2.4, 2);
noseLight.position.set(0, 0.78, 0.6);
robotBody.add(noseLight);

// Small nav lights on the base
for (const side of [-1, 1]) {
  const nav = new THREE.Mesh(
    new THREE.SphereGeometry(0.028, 12, 10),
    new THREE.MeshBasicMaterial({ color: side > 0 ? 0x5fe6ff : 0xff8a4f })
  );
  nav.position.set(side * 0.38, 0.25, 0.3);
  robotBody.add(nav);
}

/* ---- Footprint: contact shadow + forward arrow ---- */

const footprint = new THREE.Group();
scene.add(footprint);

const contactShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(1.5, 1.5),
  new THREE.MeshBasicMaterial({
    map: makeRadialTexture('rgba(0,0,0,0.62)', 'rgba(0,0,0,0)'),
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  })
);
contactShadow.rotation.x = -Math.PI / 2;
contactShadow.position.y = 0.008;
footprint.add(contactShadow);

function makeArrowShape() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.045, 0.52);
  shape.lineTo(0.045, 0.52);
  shape.lineTo(0.045, 0.82);
  shape.lineTo(0.15, 0.82);
  shape.lineTo(0, 1.03);
  shape.lineTo(-0.15, 0.82);
  shape.lineTo(-0.045, 0.82);
  shape.closePath();
  return shape;
}
const arrow = new THREE.Mesh(
  new THREE.ShapeGeometry(makeArrowShape()),
  new THREE.MeshBasicMaterial({ color: 0xff9a4d, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false })
);
arrow.rotation.x = Math.PI / 2;
arrow.position.y = 0.016;
footprint.add(arrow);

const baseGlow = new THREE.Mesh(
  new THREE.RingGeometry(0.48, 0.54, 48),
  new THREE.MeshBasicMaterial({ color: 0x39d6ff, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })
);
baseGlow.rotation.x = -Math.PI / 2;
baseGlow.position.y = 0.014;
footprint.add(baseGlow);

/* ------------------------------------------------------------------ *
 *  Planned path preview & travel trail
 * ------------------------------------------------------------------ */

const previewGroup = new THREE.Group();
scene.add(previewGroup);

const trailGroup = new THREE.Group();
scene.add(trailGroup);

const PREVIEW_COLORS = {
  move: 0x46dcff,
  turn: 0xb693ff,
  jump: 0xffa24f,
  blocked: 0xff5d6c,
};

function disposeGroup(group) {
  while (group.children.length) {
    const child = group.children.pop();
    if (child.geometry && !child.userData.sharedGeometry) child.geometry.dispose();
    if (child.material) {
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material.dispose();
    }
  }
}

const dotGeo = new THREE.SphereGeometry(0.062, 12, 9);

function previewMaterial(color) {
  return new THREE.LineDashedMaterial({
    color,
    dashSize: 0.16,
    gapSize: 0.11,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
}

function addPathLine(points, color, dashed = true) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.Line(geometry, dashed ? previewMaterial(color) : new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.55 }));
  if (dashed) line.computeLineDistances();
  previewGroup.add(line);
}

function addDot(x, y, z, color) {
  const dot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 }));
  dot.userData.sharedGeometry = true;
  dot.position.set(x, y, z);
  previewGroup.add(dot);
}

function addBlockedMarker(from, attempted, color = PREVIEW_COLORS.blocked) {
  const x = clamp(attempted.x, -POSITION_LIMIT, POSITION_LIMIT);
  const z = clamp(attempted.z, -POSITION_LIMIT, POSITION_LIMIT);
  addPathLine(
    [new THREE.Vector3(from.x, 0.06, from.z), new THREE.Vector3(attempted.x, 0.06, attempted.z)],
    color
  );
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.19, 0.024, 8, 36),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, 0.045, z);
  previewGroup.add(ring);
  addDot(x, 0.09, z, color);
}

function rebuildPreview() {
  disposeGroup(previewGroup);
  if (playing) {
    previewGroup.visible = false;
    return;
  }
  previewGroup.visible = true;

  let p = { ...pose };
  for (const step of queue) {
    const prediction = predictStep(p, step);
    if (!prediction.ok) {
      addBlockedMarker(p, prediction.pose);
      break;
    }
    const to = prediction.pose;

    if (step.type === 'turn') {
      const radius = 0.62;
      const start = degToRad(p.heading);
      const delta = degToRad(step.degrees);
      const segments = Math.max(8, Math.min(56, Math.round(Math.abs(step.degrees) / 6)));
      const pts = [];
      for (let i = 0; i <= segments; i++) {
        const a = start + (delta * i) / segments;
        pts.push(new THREE.Vector3(p.x + Math.sin(a) * radius, 0.055, p.z + Math.cos(a) * radius));
      }
      addPathLine(pts, PREVIEW_COLORS.turn);
      addDot(p.x + Math.sin(start + delta) * radius, 0.08, p.z + Math.cos(start + delta) * radius, PREVIEW_COLORS.turn);
    } else if (step.type === 'jump') {
      const height = 1.0 + step.distance * 0.3;
      const segments = 20;
      const pts = [];
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        pts.push(new THREE.Vector3(
          p.x + (to.x - p.x) * t,
          0.045 + Math.sin(Math.PI * t) * height,
          p.z + (to.z - p.z) * t
        ));
      }
      addPathLine(pts, PREVIEW_COLORS.jump);
      addDot(to.x, 0.08, to.z, PREVIEW_COLORS.jump);
    } else {
      addPathLine(
        [new THREE.Vector3(p.x, 0.05, p.z), new THREE.Vector3(to.x, 0.05, to.z)],
        PREVIEW_COLORS.move
      );
      addDot(to.x, 0.08, to.z, PREVIEW_COLORS.move);
    }
    p = to;
  }
}

function addTrailForStep(from, to, step, height) {
  const color = PREVIEW_COLORS[step.type] || 0x46dcff;
  let points;
  if (step.type === 'jump') {
    points = [];
    const segments = 24;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      points.push(new THREE.Vector3(
        from.x + (to.x - from.x) * t,
        0.05 + Math.sin(Math.PI * t) * height,
        from.z + (to.z - from.z) * t
      ));
    }
  } else if (step.type === 'turn') {
    points = [];
    const radius = 0.62;
    const start = degToRad(from.heading);
    const delta = degToRad(to.heading - from.heading);
    const segments = 28;
    for (let i = 0; i <= segments; i++) {
      const a = start + (delta * i) / segments;
      points.push(new THREE.Vector3(from.x + Math.sin(a) * radius, 0.05, from.z + Math.cos(a) * radius));
    }
  } else {
    points = [new THREE.Vector3(from.x, 0.05, from.z), new THREE.Vector3(to.x, 0.05, to.z)];
  }
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false })
  );
  trailGroup.add(line);
}

function clearTrail() {
  disposeGroup(trailGroup);
}

/* ------------------------------------------------------------------ *
 *  Visual pose updates
 * ------------------------------------------------------------------ */

const visual = { x: 0, z: 0, heading: 0, y: 0 };

function setVisualPose(p) {
  visual.x = p.x;
  visual.z = p.z;
  visual.heading = p.heading;
  visual.y = 0;
}

function applyVisualToScene() {
  robot.position.set(visual.x, visual.y, visual.z);
  robot.rotation.y = degToRad(visual.heading);
  footprint.position.set(visual.x, 0, visual.z);
  footprint.rotation.y = degToRad(visual.heading);
  const lift = visual.y;
  contactShadow.material.opacity = 0.72 * Math.max(0.22, 1 - lift * 0.55);
  contactShadow.scale.setScalar(1 + lift * 0.32);
  arrow.material.opacity = 0.62 * Math.max(0.25, 1 - lift * 0.5);
  baseGlow.material.opacity = 0.32 * Math.max(0.2, 1 - lift * 0.5);
}

function updateHudPose(p) {
  const x = fmt2(p.x);
  const z = fmt2(p.z);
  let h = Math.round(normDeg(p.heading));
  if (h === -180) h = 180;
  const hs = `${h}\u00B0`;
  if (els.poseX.textContent !== x) els.poseX.textContent = x;
  if (els.poseZ.textContent !== z) els.poseZ.textContent = z;
  if (els.poseH.textContent !== hs) els.poseH.textContent = hs;
}

/* ------------------------------------------------------------------ *
 *  Status & error UI
 * ------------------------------------------------------------------ */

const STATUS_DOT_CLASSES = ['idle', 'running', 'error', 'done'];

function setDot(dot, kind) {
  if (!dot) return;
  dot.classList.remove(...STATUS_DOT_CLASSES);
  dot.classList.add(kind);
}

function setStatus(kind, poseText, footerText) {
  setDot(els.poseDot, kind);
  setDot(els.footerDot, kind);
  els.poseStatusText.textContent = poseText;
  els.footerStatusText.textContent = footerText;
}

function idleFooter() {
  const count = queue.length;
  const atStart = Math.abs(pose.x) < 0.005 && Math.abs(pose.z) < 0.005 && Math.abs(normDeg(pose.heading)) < 0.005;
  const place = atStart ? 'Robot at start pose' : `Robot at x ${fmt2(pose.x)}, z ${fmt2(pose.z)}`;
  const queueText = count === 0 ? 'queue empty' : `${count} step${count === 1 ? '' : 's'} queued`;
  return `${place} \u00B7 ${queueText}`;
}

function refreshIdleStatus() {
  if (playing) return;
  if (errorState) return;
  setStatus('idle', 'Idle \u00B7 ready', idleFooter());
}

const stageFlashTimers = new WeakMap();
function flashStage(text) {
  els.stageFlash.textContent = text;
  els.stageFlash.classList.add('show');
  clearTimeout(stageFlashTimers.get(els.stageFlash));
  stageFlashTimers.set(els.stageFlash, setTimeout(() => els.stageFlash.classList.remove('show'), 2800));
}

function showError(title, message, index = null, flash = true) {
  errorState = { title, message, index };
  els.errorBanner.hidden = false;
  els.errorTitle.textContent = title;
  els.errorMessage.textContent = message;
  if (index !== null) {
    setStatus('error', `Blocked at step ${index + 1}`, `Step ${index + 1} blocked \u00B7 held at last valid pose`);
    if (flash) flashStage(`Step ${index + 1} blocked \u00B7 arena bounds`);
  } else {
    setStatus('error', 'Snapshot rejected', 'Snapshot rejected \u00B7 state unchanged');
    if (flash) flashStage('Snapshot rejected \u00B7 state unchanged');
  }
  if (flash) {
    setDot(els.poseDot, 'error');
    setDot(els.footerDot, 'error');
  }
  renderQueue();
}

function clearError(options = {}) {
  const hadError = Boolean(errorState);
  errorState = null;
  els.errorBanner.hidden = true;
  els.errorTitle.textContent = '';
  els.errorMessage.textContent = '';
  if (hadError && options.refresh !== false) refreshIdleStatus();
}

let toastTimer = null;
function toast(message, warn = false) {
  els.toast.textContent = message;
  els.toast.classList.toggle('warn', warn);
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 3200);
}

/* ------------------------------------------------------------------ *
 *  Queue rendering & editing
 * ------------------------------------------------------------------ */

function stepSubLabel(step) {
  return STEP_META[step.type].sub;
}

function renderQueue() {
  els.queueList.innerHTML = '';

  queue.forEach((step, index) => {
    const meta = STEP_META[step.type];
    const range = STEP_RANGES[step.type];
    const li = document.createElement('li');
    li.className = 'instruction';
    li.dataset.type = step.type;
    li.dataset.index = String(index);
    if (errorState && errorState.index === index) li.classList.add('invalid');
    if (playing && stepIndex === index) li.classList.add('running');

    const indexEl = document.createElement('span');
    indexEl.className = 'step-index';
    indexEl.textContent = String(index + 1).padStart(2, '0');

    const main = document.createElement('div');
    main.className = 'step-main';
    const badge = document.createElement('span');
    badge.className = 'kind-badge';
    badge.textContent = meta.glyph;
    const labelWrap = document.createElement('span');
    const label = document.createElement('span');
    label.className = 'step-label';
    label.textContent = meta.label;
    const sub = document.createElement('span');
    sub.className = 'step-kind-sub';
    sub.textContent = stepSubLabel(step);
    labelWrap.appendChild(label);
    labelWrap.appendChild(sub);
    main.appendChild(badge);
    main.appendChild(labelWrap);

    const field = document.createElement('label');
    field.className = 'step-field';
    const input = document.createElement('input');
    input.type = 'number';
    input.value = String(stepValue(step));
    input.min = String(range.min);
    input.max = String(range.max);
    input.step = String(range.step);
    input.inputMode = 'decimal';
    input.disabled = playing;
    input.setAttribute('aria-label', `${meta.label} ${range.field} for step ${index + 1}`);
    const unit = document.createElement('span');
    unit.textContent = range.unit;
    field.appendChild(input);
    field.appendChild(unit);

    input.addEventListener('change', () => {
      if (playing) return;
      const parsed = Number(input.value);
      if (!Number.isFinite(parsed)) {
        renderQueue();
        return;
      }
      const clamped = round2(clamp(parsed, range.min, range.max));
      step[range.field] = clamped;
      clearError();
      renderQueue();
      updateQueueMeta();
      rebuildPreview();
      refreshIdleStatus();
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        input.blur();
      }
    });

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove-btn';
    remove.textContent = '\u00D7';
    remove.disabled = playing;
    remove.setAttribute('aria-label', `Remove step ${index + 1}`);
    remove.title = `Remove step ${index + 1}`;
    remove.addEventListener('click', () => {
      if (playing) return;
      queue.splice(index, 1);
      clearError();
      renderQueue();
      updateQueueMeta();
      rebuildPreview();
      updateControls();
      refreshIdleStatus();
    });

    li.appendChild(indexEl);
    li.appendChild(main);
    li.appendChild(field);
    li.appendChild(remove);
    els.queueList.appendChild(li);
  });

  els.queueEmpty.hidden = queue.length > 0;
  updateQueueMeta();
  updateControls();
}

function updateQueueMeta() {
  const count = queue.length;
  let distance = 0;
  for (const step of queue) {
    if (step.type === 'move' || step.type === 'jump') distance += step.distance;
  }
  els.queueMeta.textContent = `${count} step${count === 1 ? '' : 's'} \u00B7 ${distance.toFixed(1)} m planned`;
  els.appendCount.textContent = `${count} / ${MAX_STEPS}`;
}

/* ------------------------------------------------------------------ *
 *  Append controls
 * ------------------------------------------------------------------ */

function setAppendType(type, { keepValue = false } = {}) {
  appendType = type;
  const range = STEP_RANGES[type];
  for (const tab of els.typeTabs) tab.classList.toggle('active', tab.dataset.type === type);
  els.appendValue.min = String(range.min);
  els.appendValue.max = String(range.max);
  els.appendValue.step = String(range.step);
  els.appendUnit.textContent = range.unit;
  if (!keepValue) els.appendValue.value = String(range.def);
  const help = {
    move: 'Move 0.1\u201310 m forward along the current heading.',
    turn: 'Rotate in place, \u2212360\u00B0 to 360\u00B0.',
    jump: 'Arc forward 0.1\u20136 m. The robot leaves the floor.',
  };
  els.appendHelp.textContent = help[type];
}

function readAppendValue() {
  const range = STEP_RANGES[appendType];
  const parsed = Number(els.appendValue.value);
  if (!Number.isFinite(parsed)) return range.def;
  return round2(clamp(parsed, range.min, range.max));
}

function addStep() {
  if (playing) return;
  if (queue.length >= MAX_STEPS) {
    toast(`Queue limit reached (${MAX_STEPS} steps).`, true);
    return;
  }
  const value = readAppendValue();
  const step = appendType === 'turn' ? { type: 'turn', degrees: value } : { type: appendType, distance: value };
  queue.push(step);
  els.appendValue.value = String(value);
  clearError();
  renderQueue();
  rebuildPreview();
  updateControls();
  refreshIdleStatus();

  const list = els.queueList;
  list.scrollTop = list.scrollHeight;
  const row = els.queueList.lastElementChild;
  if (row) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  toast(`${STEP_META[step.type].label} ${value}${STEP_RANGES[step.type].unit} appended.`);
}

/* ------------------------------------------------------------------ *
 *  Snapshot validation / save / load
 * ------------------------------------------------------------------ */

function rejectSnapshot(message) {
  return { ok: false, error: message };
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function validateSnapshot(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return rejectSnapshot('Snapshot must be a JSON object.');
  }
  if (data.version !== SNAPSHOT_VERSION) {
    return rejectSnapshot(`Unsupported snapshot version: expected ${SNAPSHOT_VERSION}.`);
  }
  if (!Array.isArray(data.queue)) {
    return rejectSnapshot('Snapshot field "queue" must be an array.');
  }
  if (data.queue.length > MAX_STEPS) {
    return rejectSnapshot(`Queue has ${data.queue.length} steps; the maximum is ${MAX_STEPS}.`);
  }

  const cleanQueue = [];
  for (let i = 0; i < data.queue.length; i++) {
    const step = data.queue[i];
    const where = `Step ${i + 1} (step index ${i})`;
    if (step === null || typeof step !== 'object' || Array.isArray(step)) {
      return rejectSnapshot(`${where} must be an object.`);
    }
    if (step.type !== 'move' && step.type !== 'turn' && step.type !== 'jump') {
      return rejectSnapshot(`${where} has unknown type ${JSON.stringify(step.type)}.`);
    }
    const range = STEP_RANGES[step.type];
    const raw = step[range.field];
    if (!finiteNumber(raw)) {
      return rejectSnapshot(`${where} field "${range.field}" must be a finite number.`);
    }
    if (raw < range.min - 1e-9 || raw > range.max + 1e-9) {
      return rejectSnapshot(`${where} ${range.field} ${raw} is out of range (${range.min}\u2013${range.max}).`);
    }
    if (step.type === 'turn') cleanQueue.push({ type: 'turn', degrees: round2(raw) });
    else cleanQueue.push({ type: step.type, distance: round2(raw) });
  }

  let cleanRobot = { ...START_POSE };
  if (data.robot !== undefined) {
    const robotData = data.robot;
    if (robotData === null || typeof robotData !== 'object' || Array.isArray(robotData)) {
      return rejectSnapshot('Snapshot field "robot" must be an object.');
    }
    for (const key of ['x', 'z', 'heading']) {
      if (!finiteNumber(robotData[key])) {
        return rejectSnapshot(`robot.${key} must be a finite number.`);
      }
    }
    if (Math.abs(robotData.x) > POSITION_LIMIT + 1e-9 || Math.abs(robotData.z) > POSITION_LIMIT + 1e-9) {
      return rejectSnapshot(`robot position (${robotData.x}, ${robotData.z}) is outside the arena (limit \u00B1${POSITION_LIMIT.toFixed(2)}).`);
    }
    if (robotData.heading < -360 || robotData.heading > 360) {
      return rejectSnapshot('robot.heading must be between -360 and 360 degrees.');
    }
    cleanRobot = {
      x: round2(robotData.x),
      z: round2(robotData.z),
      heading: normDeg(robotData.heading),
    };
  }

  return { ok: true, snapshot: { version: SNAPSHOT_VERSION, queue: cleanQueue, robot: cleanRobot } };
}

function buildSnapshot() {
  return {
    version: SNAPSHOT_VERSION,
    queue: queue.map((step) => ({ ...step })),
    robot: { x: round2(pose.x), z: round2(pose.z), heading: round2(normDeg(pose.heading)) },
  };
}

function haltPlayback() {
  playing = false;
  activeTween = null;
  stepIndex = -1;
  previewGroup.visible = true;
  robotBody.rotation.x = 0;
}

function applySnapshot(snapshot, toastMessage) {
  haltPlayback();
  queue = snapshot.queue.map((step) => ({ ...step }));
  pose = { ...snapshot.robot };
  setVisualPose(pose);
  visual.y = 0;
  applyVisualToScene();
  updateHudPose(pose);
  clearTrail();
  clearError({ refresh: false });
  renderQueue();
  updateControls();
  rebuildPreview();
  refreshIdleStatus();
  if (toastMessage) toast(toastMessage);
}

async function loadSample() {
  if (playing) return;
  try {
    const response = await fetch('./fixtures/iq-sample.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error('The sample file is not valid JSON.');
    }
    const result = validateSnapshot(data);
    if (!result.ok) throw new Error(result.error);
    applySnapshot(result.snapshot, 'Sample queue loaded from fixtures.');
  } catch (error) {
    showError(
      'Sample load failed',
      `Could not load ./fixtures/iq-sample.json. ${error.message} Existing state was left unchanged.`
    );
  }
}

function saveSnapshot() {
  if (playing) return;
  const snapshot = buildSnapshot();
  const json = JSON.stringify(snapshot, null, 2);
  let stored = false;
  try {
    localStorage.setItem(STORAGE_KEY, json);
    stored = true;
  } catch {
    stored = false;
  }

  try {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'robot-queue-studio.json';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast(stored ? 'Saved to localStorage and downloaded JSON.' : 'Downloaded JSON. localStorage was unavailable.');
  } catch {
    toast(stored ? 'Saved to localStorage (download unavailable in this browser).' : 'Save failed: storage unavailable.', !stored);
  }
}

async function loadJsonFile(file) {
  if (playing || !file) return;
  try {
    const text = await file.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('File is not valid JSON.');
    }
    const result = validateSnapshot(data);
    if (!result.ok) throw new Error(result.error);
    applySnapshot(result.snapshot, `Loaded snapshot from ${file.name}.`);
  } catch (error) {
    showError('Snapshot rejected', `${error.message} Existing queue and pose were left unchanged.`);
    toast('Load rejected \u00B7 state unchanged', true);
  }
}

/* ------------------------------------------------------------------ *
 *  Playback
 * ------------------------------------------------------------------ */

function updateControls() {
  const empty = queue.length === 0;
  els.playBtn.disabled = !playing && empty;
  els.playBtn.classList.toggle('running', playing);
  if (els.playLabel) els.playLabel.textContent = playing ? 'Stop' : 'Play';
  const playIcon = els.playBtn.querySelector('.play-icon');
  if (playIcon) playIcon.textContent = playing ? '' : '\u25B6';

  const lock = playing;
  for (const el of [els.clearBtn, els.sampleBtn, els.saveBtn, els.loadLabel, els.appendBtn]) {
    if (el) el.disabled = lock;
  }
  if (els.loadLabel) els.loadLabel.setAttribute('aria-disabled', String(lock));
  els.appendValue.disabled = lock;
  for (const tab of els.typeTabs) tab.disabled = lock;
  els.clearBtn.disabled = lock || empty;
  els.appendBtn.disabled = lock || queue.length >= MAX_STEPS;
  els.resetBtn.disabled = false;
  els.fileInput.disabled = lock;
}

function tweenDuration(step) {
  if (step.type === 'turn') return 0.38 + (Math.abs(step.degrees) / 360) * 0.85;
  if (step.type === 'jump') return 0.52 + step.distance * 0.07;
  return 0.34 + Math.min(step.distance, 6) * 0.075;
}

function beginStep(now) {
  if (!playing) return;
  if (stepIndex >= queue.length) {
    finishPlayback();
    return;
  }
  const step = queue[stepIndex];
  const prediction = predictStep(pose, step);
  if (!prediction.ok) {
    playing = false;
    activeTween = null;
    previewGroup.visible = true;
    renderQueue();
    updateControls();
    const attempted = `x ${fmt2(prediction.pose.x)}, z ${fmt2(prediction.pose.z)}`;
    showError(
      `Step ${stepIndex + 1} blocked`,
      `Step ${stepIndex + 1} (step index ${stepIndex}) ${describeStep(step)} would exit the arena bounds (attempted ${attempted}; limit \u00B1${POSITION_LIMIT.toFixed(2)}). Stopped at the last valid pose.`,
      stepIndex,
      true
    );
    rebuildPreview();
    return;
  }

  const to = prediction.pose;
  const duration = tweenDuration(step);
  activeTween = {
    step,
    from: { ...pose },
    to: { ...to },
    endHeading: step.type === 'turn' ? pose.heading + step.degrees : to.heading,
    height: step.type === 'jump' ? 1.15 + step.distance * 0.34 : 0,
    start: now + 0.02,
    duration,
    index: stepIndex,
  };
  setStatus(
    'running',
    `Running step ${stepIndex + 1} of ${queue.length}`,
    `Executing ${describeStep(step)} \u00B7 step ${stepIndex + 1} of ${queue.length}`
  );
  renderQueue();
}

function completeStep(now) {
  const tween = activeTween;
  if (!tween) return;
  const committed = {
    x: tween.to.x,
    z: tween.to.z,
    heading: tween.step.type === 'turn' ? normDeg(tween.endHeading) : tween.to.heading,
  };
  addTrailForStep(tween.from, committed, tween.step, tween.height);
  pose = committed;
  setVisualPose(pose);
  visual.y = 0;
  applyVisualToScene();
  updateHudPose(pose);
  stepIndex += 1;
  activeTween = null;
  robotBody.rotation.x = 0;
  holdUntil = now + 0.09;
  renderQueue();
  if (stepIndex >= queue.length) {
    setStatus('done', 'Queue complete', `Queue complete \u00B7 x ${fmt2(pose.x)}, z ${fmt2(pose.z)}`);
  }
}

function finishPlayback() {
  playing = false;
  activeTween = null;
  robotBody.rotation.x = 0;
  setVisualPose(pose);
  visual.y = 0;
  applyVisualToScene();
  updateHudPose(pose);
  updateControls();
  rebuildPreview();
  renderQueue();
  setStatus('done', 'Queue complete', `Queue complete \u00B7 ${queue.length} step${queue.length === 1 ? '' : 's'} \u00B7 x ${fmt2(pose.x)}, z ${fmt2(pose.z)}`);
  toast('Queue complete.');
}

function startPlayback() {
  if (playing) return;
  if (queue.length === 0) {
    toast('Append a step before pressing Play.', true);
    return;
  }
  clearError({ refresh: false });
  clearTrail();
  setVisualPose(pose);
  visual.y = 0;
  applyVisualToScene();
  playing = true;
  activeTween = null;
  stepIndex = 0;
  holdUntil = performance.now() / 1000 + 0.08;
  previewGroup.visible = false;
  updateControls();
  renderQueue();
  setStatus('running', 'Preparing queue\u2026', `Starting ${queue.length} step${queue.length === 1 ? '' : 's'}\u2026`);
}

function stopPlayback() {
  if (!playing) return;
  if (activeTween) {
    const p = { x: visual.x, z: visual.z, heading: normDeg(visual.heading) };
    pose = p;
  }
  playing = false;
  activeTween = null;
  stepIndex = -1;
  robotBody.rotation.x = 0;
  setVisualPose(pose);
  visual.y = 0;
  applyVisualToScene();
  updateHudPose(pose);
  updateControls();
  rebuildPreview();
  renderQueue();
  setStatus('idle', 'Stopped', `Stopped \u00B7 ${idleFooter()}`);
  toast('Playback stopped.');
}

function resetRobot() {
  if (playing) {
    haltPlayback();
    updateControls();
  }
  clearError({ refresh: false });
  pose = { ...START_POSE };
  setVisualPose(pose);
  visual.y = 0;
  applyVisualToScene();
  updateHudPose(pose);
  clearTrail();
  renderQueue();
  rebuildPreview();
  refreshIdleStatus();
  toast('Robot returned to the start pose.');
}

/* ------------------------------------------------------------------ *
 *  Camera framing & resize
 * ------------------------------------------------------------------ */

function frameCamera() {
  const aspect = camera.aspect || 1;
  let distance = 17.0;
  if (aspect < 0.85) distance = 20.4;
  else if (aspect < 1.05) distance = 19.2;
  else if (aspect < 1.3) distance = 17.8;
  if (aspect > 1.55) distance = 16.0;
  camera.position.copy(CAMERA_TARGET).addScaledVector(CAMERA_DIR, distance);
  controls.target.copy(CAMERA_TARGET);
  controls.update();
}

function resize() {
  const width = els.stage.clientWidth;
  const height = els.stage.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  if (!userOrbited) frameCamera();
}

const resizeObserver = new ResizeObserver(resize);
resizeObserver.observe(els.stage);
window.addEventListener('resize', resize);

/* ------------------------------------------------------------------ *
 *  Event wiring
 * ------------------------------------------------------------------ */

for (const tab of els.typeTabs) {
  tab.addEventListener('click', () => {
    if (playing) return;
    setAppendType(tab.dataset.type);
    els.appendValue.focus();
    els.appendValue.select();
  });
}

els.appendBtn.addEventListener('click', addStep);
els.appendValue.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    addStep();
  }
});

els.clearBtn.addEventListener('click', () => {
  if (playing || queue.length === 0) return;
  queue = [];
  clearError();
  renderQueue();
  rebuildPreview();
  updateControls();
  refreshIdleStatus();
  toast('Queue cleared.');
});

els.playBtn.addEventListener('click', () => {
  if (playing) stopPlayback();
  else startPlayback();
});

els.sampleBtn.addEventListener('click', loadSample);
els.saveBtn.addEventListener('click', saveSnapshot);

els.loadLabel.addEventListener('click', (event) => {
  if (playing) {
    event.preventDefault();
    toast('Stop playback before loading a snapshot.', true);
  }
});
els.loadLabel.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    if (!playing) els.fileInput.click();
  }
});
els.fileInput.addEventListener('change', async () => {
  const file = els.fileInput.files && els.fileInput.files[0];
  els.fileInput.value = '';
  if (file) await loadJsonFile(file);
});

els.resetBtn.addEventListener('click', resetRobot);

els.errorDismiss.addEventListener('click', () => {
  clearError();
  renderQueue();
  rebuildPreview();
  setStatus('idle', 'Idle \u00B7 ready', idleFooter());
});

window.addEventListener('dragover', (event) => {
  if (event.dataTransfer && Array.from(event.dataTransfer.types || []).includes('Files')) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }
});
window.addEventListener('drop', async (event) => {
  const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
  if (!file) return;
  event.preventDefault();
  if (playing) {
    toast('Stop playback before loading a snapshot.', true);
    return;
  }
  if (!/\.json$/i.test(file.name) && file.type !== 'application/json') {
    toast('Drop a .json snapshot file.', true);
    return;
  }
  await loadJsonFile(file);
});

// Prevent page scroll while pinching/zooming over the canvas.
renderer.domElement.addEventListener('wheel', (event) => event.preventDefault(), { passive: false });

/* ------------------------------------------------------------------ *
 *  Animation loop
 * ------------------------------------------------------------------ */

const clock = { last: performance.now() / 1000 };

function tick(nowMs) {
  const now = nowMs / 1000;
  const dt = Math.min(0.05, Math.max(0, now - clock.last));
  clock.last = now;

  if (playing && activeTween) {
    const tween = activeTween;
    const raw = (now - tween.start) / tween.duration;
    const t = clamp(raw, 0, 1);
    const eased = easeInOut(t);
    const step = tween.step;

    if (step.type === 'turn') {
      visual.x = tween.from.x;
      visual.z = tween.from.z;
      visual.heading = tween.from.heading + (tween.endHeading - tween.from.heading) * eased;
      visual.y = 0;
    } else {
      visual.x = tween.from.x + (tween.to.x - tween.from.x) * eased;
      visual.z = tween.from.z + (tween.to.z - tween.from.z) * eased;
      visual.heading = tween.from.heading;
      visual.y = step.type === 'jump' ? Math.sin(Math.PI * t) * tween.height : 0;
      robotBody.rotation.x = step.type === 'jump' ? -0.16 * Math.sin(Math.PI * t) : 0;
    }
    updateHudPose(visual);

    if (raw >= 1) completeStep(now);
  } else if (playing && now >= holdUntil) {
    if (stepIndex >= queue.length) finishPlayback();
    else beginStep(now);
  }

  if (!playing) {
    visual.x = pose.x;
    visual.z = pose.z;
    visual.heading = pose.heading;
    visual.y = 0;
  }

  applyVisualToScene();

  // Idle life
  const bob = playing && activeTween && activeTween.step.type === 'jump' ? 0 : Math.sin(now * 2.15) * 0.014;
  robotBody.position.y = bob + 0.012;
  const idleTurn = playing ? 0 : Math.sin(now * 0.9) * 0.025;
  robotBody.rotation.y = idleTurn;
  underGlow.material.opacity = 0.65 + Math.sin(now * 2.6) * 0.15;
  antennaTipMat.emissiveIntensity = 1.5 + Math.sin(now * 3.4) * 0.55;
  noseMat.emissiveIntensity = 1.55 + Math.sin(now * 3.1) * 0.35;
  noseLight.intensity = 1.9 + Math.sin(now * 3.1) * 0.5;
  noseRing.material.opacity = 0.7 + Math.sin(now * 2.4) * 0.2;

  startRing.material.opacity = 0.52 + Math.sin(now * 1.8) * 0.15;
  dust.rotation.y = now * 0.008;
  dust.position.y = Math.sin(now * 0.12) * 0.06;

  cyanLight.intensity = 24 + Math.sin(now * 1.4) * 2.4;
  amberLight.intensity = 15 + Math.cos(now * 1.1) * 1.8;

  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

/* ------------------------------------------------------------------ *
 *  Boot
 * ------------------------------------------------------------------ */

setAppendType('move');
renderQueue();
updateQueueMeta();
updateControls();
setVisualPose(pose);
applyVisualToScene();
updateHudPose(pose);
rebuildPreview();
refreshIdleStatus();
resize();
requestAnimationFrame(tick);

// A tiny read-only hook for tooling / automated inspection.
const legendLimit = document.getElementById('legend-limit');
if (legendLimit) legendLimit.textContent = `SAFE ZONE \u00B1${POSITION_LIMIT.toFixed(2)} m`;

window.__robotQueueStudio = {
  getState() {
    return {
      queue: clone(queue),
      pose: { x: pose.x, z: pose.z, heading: pose.heading },
      playing,
      error: errorState ? { ...errorState } : null,
      bounds: { arenaHalf: ARENA_HALF, positionLimit: POSITION_LIMIT },
    };
  },
};
