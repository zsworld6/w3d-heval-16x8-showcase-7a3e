import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const WING_IDS = ['wing-left', 'wing-right'];
const DEFAULT_DURATION = 12;
const START_TIME = 0;
const TIME_STEP = 0.01;
const EPSILON = 0.000001;
const KEYFRAME_EPSILON = 0.005;
const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

const LIMITS = {
  position: { min: -10, max: 10, label: 'Position' },
  rotation: { min: -180, max: 180, label: 'Rotation' },
  scale: { min: 0.1, max: 3, label: 'Uniform scale' }
};

const DEPLOYMENT_STAGES = [
  { time: 0, fold: 72, yaw: 10, spread: 1.3, scale: 0.78 },
  { time: 3, fold: 40, yaw: 6, spread: 1.36, scale: 0.88 },
  { time: 6, fold: 7, yaw: 2, spread: 1.42, scale: 1 },
  { time: 9, fold: 40, yaw: 6, spread: 1.36, scale: 0.88 },
  { time: 12, fold: 72, yaw: 10, spread: 1.3, scale: 0.78 }
];

function round(value, places = 6) {
  const factor = 10 ** places;
  return Math.round(Number(value) * factor) / factor;
}

function formatNumber(value) {
  const rounded = Math.round(Number(value) * 1000) / 1000;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function formatTime(value) {
  return Number(value).toFixed(2);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function lerp(first, second, amount) {
  return first + (second - first) * amount;
}

function pureTransform(source) {
  return {
    position: {
      x: Number(source.position.x),
      y: Number(source.position.y),
      z: Number(source.position.z)
    },
    rotation: {
      x: Number(source.rotation.x),
      y: Number(source.rotation.y),
      z: Number(source.rotation.z)
    },
    scale: Number(source.scale)
  };
}

function transformWithTime(time, source) {
  return { time: round(time, 2), ...pureTransform(source) };
}

function cloneKeyframes(source) {
  const output = {};
  for (const id of WING_IDS) {
    output[id] = (source[id] || []).map((frame) => transformWithTime(frame.time, frame));
  }
  return output;
}

function makeDefaultKeyframes() {
  const output = { 'wing-left': [], 'wing-right': [] };
  for (const stage of DEPLOYMENT_STAGES) {
    output['wing-left'].push(transformWithTime(stage.time, {
      position: { x: -stage.spread, y: 2.25, z: 0 },
      rotation: { x: 0, y: -stage.yaw, z: -stage.fold },
      scale: stage.scale
    }));
    output['wing-right'].push(transformWithTime(stage.time, {
      position: { x: stage.spread, y: 2.25, z: 0 },
      rotation: { x: 0, y: stage.yaw, z: stage.fold },
      scale: stage.scale
    }));
  }
  return output;
}

function lerpTransform(first, second, amount) {
  return {
    position: {
      x: round(lerp(first.position.x, second.position.x, amount), 9),
      y: round(lerp(first.position.y, second.position.y, amount), 9),
      z: round(lerp(first.position.z, second.position.z, amount), 9)
    },
    rotation: {
      x: round(lerp(first.rotation.x, second.rotation.x, amount), 9),
      y: round(lerp(first.rotation.y, second.rotation.y, amount), 9),
      z: round(lerp(first.rotation.z, second.rotation.z, amount), 9)
    },
    scale: round(lerp(first.scale, second.scale, amount), 9)
  };
}

const state = {
  duration: DEFAULT_DURATION,
  startTime: START_TIME,
  time: START_TIME,
  playing: false,
  selectedWing: 'wing-left',
  keyframes: makeDefaultKeyframes(),
  transforms: {},
  lastFrameTime: 0,
  lastExport: null
};

const byId = (id) => document.getElementById(id);

const dom = {
  viewport: byId('viewport'),
  webglError: byId('webgl-error'),
  wingSelect: byId('wing-select'),
  applyButton: byId('apply-transform'),
  errorMessage: byId('error-message'),
  statusMessage: byId('status-message'),
  timeDisplay: byId('time-display'),
  durationDisplay: byId('duration-display'),
  headerTime: byId('header-time'),
  playbackState: byId('playback-state'),
  livePill: byId('live-pill'),
  timeline: byId('timeline'),
  timelineLabels: byId('timeline-labels'),
  timelineHelp: byId('timeline-help'),
  keyframeMarkers: byId('keyframe-markers'),
  keyframeCount: byId('keyframe-count'),
  playButton: byId('play'),
  pauseButton: byId('pause'),
  restartButton: byId('restart'),
  exportButton: byId('export-json'),
  importButton: byId('import-json'),
  importFile: byId('import-json-file'),
  resetButton: byId('reset-scene'),
  jsonText: byId('json-text')
};

const fieldDefs = [...document.querySelectorAll('.transform-input')].map((element) => ({
  element,
  group: element.dataset.group,
  axis: element.dataset.axis,
  label: element.dataset.label,
  min: Number(element.dataset.min),
  max: Number(element.dataset.max),
  step: Number(element.dataset.step),
  unit: element.dataset.group === 'rotation' ? ' degrees' : ''
}));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070d16);
scene.fog = new THREE.FogExp2(0x070d16, 0.022);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 140);
const DEFAULT_CAMERA_POSITION = new THREE.Vector3(9.4, 7.1, 13.2);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0, 2.1, 0);
camera.position.copy(DEFAULT_CAMERA_POSITION);
camera.lookAt(DEFAULT_CAMERA_TARGET);

let renderer = null;
let controls = null;

try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.domElement.id = 'scene-canvas';
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', 'Editable satellite solar-wing assembly');
  renderer.domElement.tabIndex = 0;
  dom.viewport.prepend(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(DEFAULT_CAMERA_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 7;
  controls.maxDistance = 34;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.update();
} catch (error) {
  dom.webglError.hidden = false;
  dom.webglError.textContent = 'WebGL could not initialize in this browser. Transform and timeline controls remain available.';
  console.error(error);
}

function makeStandard(color, metalness = 0.45, roughness = 0.45, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
}

function makeMesh(geometry, material, name) {
  const item = new THREE.Mesh(geometry, material);
  item.name = name;
  item.castShadow = true;
  item.receiveShadow = true;
  return item;
}

const assembly = new THREE.Group();
assembly.name = 'satellite-assembly';
scene.add(assembly);

const groundMaterial = makeStandard(0x09111c, 0.08, 0.96);
const ground = makeMesh(new THREE.PlaneGeometry(60, 60), groundMaterial, 'dark-ground-plane');
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.03;
ground.castShadow = false;
scene.add(ground);

const grid = new THREE.GridHelper(48, 48, 0x2a4b69, 0x172b40);
grid.name = 'ground-grid';
grid.position.y = 0.006;
grid.material.transparent = true;
grid.material.opacity = 0.45;
scene.add(grid);

const ringMaterial = new THREE.MeshBasicMaterial({ color: 0x315b7e, transparent: true, opacity: 0.5 });
for (const [index, radius] of [3.1, 4.2].entries()) {
  const ring = makeMesh(new THREE.TorusGeometry(radius, 0.012, 6, 120), ringMaterial, `ground-ring-${index}`);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.012;
  ring.castShadow = false;
  scene.add(ring);
}

const pedestal = new THREE.Group();
pedestal.name = 'fixed-pedestal';
scene.add(pedestal);

const pedestalBase = makeMesh(
  new THREE.CylinderGeometry(2.15, 2.35, 0.48, 64),
  makeStandard(0x24354a, 0.75, 0.42),
  'pedestal-base'
);
pedestalBase.position.y = 0.24;
pedestal.add(pedestalBase);

const pedestalTop = makeMesh(
  new THREE.CylinderGeometry(2.05, 2.05, 0.06, 64),
  makeStandard(0x354f68, 0.8, 0.35),
  'pedestal-top'
);
pedestalTop.position.y = 0.5;
pedestal.add(pedestalTop);

const pedestalRing = makeMesh(
  new THREE.TorusGeometry(2.02, 0.045, 12, 64),
  makeStandard(0x4bd6ff, 0.6, 0.3, { emissive: 0x0b4964, emissiveIntensity: 0.65 }),
  'pedestal-accent-ring'
);
pedestalRing.rotation.x = Math.PI / 2;
pedestalRing.position.y = 0.54;
pedestal.add(pedestalRing);

const pedestalStem = makeMesh(
  new THREE.CylinderGeometry(0.42, 0.58, 1.0, 32),
  makeStandard(0x3d5269, 0.8, 0.35),
  'pedestal-stem'
);
pedestalStem.position.y = 0.98;
pedestal.add(pedestalStem);

const stemCollar = makeMesh(
  new THREE.TorusGeometry(0.48, 0.06, 10, 32),
  makeStandard(0xffb866, 0.7, 0.3, { emissive: 0x60360d, emissiveIntensity: 0.3 }),
  'pedestal-collar'
);
stemCollar.rotation.x = Math.PI / 2;
stemCollar.position.y = 1.43;
pedestal.add(stemCollar);

const boltGeometry = new THREE.CylinderGeometry(0.055, 0.055, 0.025, 12);
const boltMaterial = makeStandard(0xa8c1d8, 0.85, 0.28);
for (let index = 0; index < 8; index += 1) {
  const angle = (index / 8) * Math.PI * 2;
  const bolt = makeMesh(boltGeometry, boltMaterial, `pedestal-bolt-${index}`);
  bolt.position.set(Math.cos(angle) * 1.82, 0.545, Math.sin(angle) * 1.82);
  pedestal.add(bolt);
}

const bus = new THREE.Group();
bus.name = 'satellite-bus';
bus.position.set(0, 2.25, 0);
assembly.add(bus);

const busBodyGeometry = new THREE.BoxGeometry(2.45, 1.8, 1.8);
const busBody = makeMesh(busBodyGeometry, makeStandard(0x8395aa, 0.75, 0.36), 'bus-body');
bus.add(busBody);

const busEdges = new THREE.LineSegments(
  new THREE.EdgesGeometry(busBodyGeometry),
  new THREE.LineBasicMaterial({ color: 0xd8ecff, transparent: true, opacity: 0.62 })
);
busEdges.name = 'bus-edges';
bus.add(busEdges);

const busStripe = makeMesh(
  new THREE.BoxGeometry(2.48, 0.24, 1.83),
  makeStandard(0x14283d, 0.6, 0.42),
  'bus-equipment-stripe'
);
busStripe.position.y = 0.18;
bus.add(busStripe);

const busRailMaterial = makeStandard(0xc8d7e5, 0.85, 0.25);
for (const x of [-1.22, 1.22]) {
  const rail = makeMesh(new THREE.BoxGeometry(0.08, 1.72, 1.84), busRailMaterial, `bus-rail-${x}`);
  rail.position.x = x;
  bus.add(rail);
}

const goldMaterial = makeStandard(0xffc879, 0.8, 0.3, { emissive: 0x5a350c, emissiveIntensity: 0.2 });
for (const [index, x] of [-0.68, 0.68].entries()) {
  const sensor = makeMesh(new THREE.BoxGeometry(0.34, 0.34, 0.09), goldMaterial, `bus-sensor-${index}`);
  sensor.position.set(x, 0.48, 0.94);
  bus.add(sensor);
}

const indicatorMaterial = makeStandard(0x4bd6ff, 0.3, 0.3, { emissive: 0x0c6d91, emissiveIntensity: 1.1 });
for (let index = 0; index < 4; index += 1) {
  const indicator = makeMesh(new THREE.BoxGeometry(0.12, 0.12, 0.07), indicatorMaterial, `bus-indicator-${index}`);
  indicator.position.set(-0.6 + index * 0.4, -0.54, 0.93);
  bus.add(indicator);
}

const antennaMast = makeMesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 12), busRailMaterial, 'antenna-mast');
antennaMast.position.y = 1.36;
bus.add(antennaMast);

const antennaTip = makeMesh(new THREE.ConeGeometry(0.22, 0.32, 20), goldMaterial, 'antenna-tip');
antennaTip.position.y = 1.94;
bus.add(antennaTip);

const WING_MATERIALS = {
  'wing-left': {
    frame: makeStandard(0x16466b, 0.7, 0.35, { emissive: 0x061d30, emissiveIntensity: 0.35 }),
    backing: makeStandard(0x0b2c49, 0.55, 0.42, { emissive: 0x041827, emissiveIntensity: 0.4 }),
    cellA: makeStandard(0x21b9ff, 0.25, 0.3, { emissive: 0x075b83, emissiveIntensity: 0.75 }),
    cellB: makeStandard(0x4bd6ff, 0.3, 0.3, { emissive: 0x0a6a91, emissiveIntensity: 0.55 }),
    rail: makeStandard(0x9fd8f5, 0.8, 0.25, { emissive: 0x0b3f57, emissiveIntensity: 0.2 }),
    hinge: makeStandard(0xb9d7e8, 0.85, 0.28)
  },
  'wing-right': {
    frame: makeStandard(0x794218, 0.7, 0.35, { emissive: 0x351807, emissiveIntensity: 0.35 }),
    backing: makeStandard(0x4a2a10, 0.55, 0.42, { emissive: 0x261205, emissiveIntensity: 0.4 }),
    cellA: makeStandard(0xffa438, 0.25, 0.3, { emissive: 0x8a4308, emissiveIntensity: 0.7 }),
    cellB: makeStandard(0xffc873, 0.3, 0.3, { emissive: 0x96500d, emissiveIntensity: 0.55 }),
    rail: makeStandard(0xffdca8, 0.8, 0.25, { emissive: 0x5d350d, emissiveIntensity: 0.2 }),
    hinge: makeStandard(0xe3d2bd, 0.85, 0.28)
  }
};

for (const [id, set] of Object.entries(WING_MATERIALS)) {
  for (const [key, material] of Object.entries(set)) {
    material.name = `${id}-${key}-material`;
  }
}

const wings = {};
const selectionRings = {};

function createWing(id) {
  const direction = id === 'wing-left' ? -1 : 1;
  const set = WING_MATERIALS[id];
  const group = new THREE.Group();
  group.name = id;
  group.userData = { id, part: 'editable-solar-wing', materialTheme: id === 'wing-left' ? 'cyan' : 'amber' };

  const backing = makeMesh(new THREE.BoxGeometry(3.65, 0.12, 1.65), set.backing, `${id}-panel`);
  backing.position.set(direction * 2.05, 0, 0);
  group.add(backing);

  const cellGeometry = new THREE.BoxGeometry(0.51, 0.035, 0.45);
  for (let column = 0; column < 6; column += 1) {
    for (let row = 0; row < 3; row += 1) {
      const cell = makeMesh(cellGeometry, (column + row) % 2 === 0 ? set.cellA : set.cellB, `${id}-cell-${column}-${row}`);
      cell.position.set(direction * (0.52 + column * 0.59), 0.078, -0.5 + row * 0.5);
      group.add(cell);
    }
  }

  const longRailGeometry = new THREE.BoxGeometry(3.82, 0.11, 0.09);
  for (const z of [-0.85, 0.85]) {
    const rail = makeMesh(longRailGeometry, set.rail, `${id}-long-rail-${z}`);
    rail.position.set(direction * 2.05, 0.07, z);
    group.add(rail);
  }

  const endRailGeometry = new THREE.BoxGeometry(0.09, 0.11, 1.79);
  for (const [index, distance] of [0.16, 3.94].entries()) {
    const rail = makeMesh(endRailGeometry, set.rail, `${id}-end-rail-${index}`);
    rail.position.set(direction * distance, 0.07, 0);
    group.add(rail);
  }

  const hinge = makeMesh(new THREE.CylinderGeometry(0.16, 0.16, 1.9, 20), set.hinge, `${id}-hinge`);
  hinge.rotation.x = Math.PI / 2;
  group.add(hinge);

  const boom = makeMesh(new THREE.CylinderGeometry(0.055, 0.055, 0.55, 12), set.rail, `${id}-boom`);
  boom.rotation.z = Math.PI / 2;
  boom.position.set(direction * 0.28, 0, 0);
  group.add(boom);

  const tip = makeMesh(new THREE.CylinderGeometry(0.1, 0.1, 1.7, 16), set.frame, `${id}-tip-spar`);
  tip.rotation.x = Math.PI / 2;
  tip.position.set(direction * 3.96, 0, 0);
  group.add(tip);

  const selectionRing = makeMesh(
    new THREE.TorusGeometry(0.27, 0.025, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 }),
    `${id}-selection-ring`
  );
  selectionRing.position.z = 1.02;
  selectionRing.castShadow = false;
  selectionRing.visible = false;
  group.add(selectionRing);

  selectionRings[id] = selectionRing;
  wings[id] = group;
  assembly.add(group);
  return group;
}

for (const id of WING_IDS) createWing(id);

scene.add(new THREE.HemisphereLight(0x9ac7f5, 0x080d16, 1.25));

const keyLight = new THREE.DirectionalLight(0xf2f8ff, 2.5);
keyLight.position.set(8, 12, 9);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -15;
keyLight.shadow.camera.right = 15;
keyLight.shadow.camera.top = 15;
keyLight.shadow.camera.bottom = -15;
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 45;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x4bd6ff, 0.85);
fillLight.position.set(-10, 5, -7);
scene.add(fillLight);

const rimLight = new THREE.PointLight(0xffb866, 32, 26, 2);
rimLight.position.set(3, 5, -7);
scene.add(rimLight);

function resizeRenderer() {
  const width = Math.max(1, dom.viewport.clientWidth);
  const height = Math.max(1, dom.viewport.clientHeight);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  if (renderer) renderer.setSize(width, height, false);
}

if ('ResizeObserver' in window) {
  new ResizeObserver(resizeRenderer).observe(dom.viewport);
}
window.addEventListener('resize', resizeRenderer);

function resetCamera() {
  camera.position.copy(DEFAULT_CAMERA_POSITION);
  if (controls) {
    controls.target.copy(DEFAULT_CAMERA_TARGET);
    controls.update();
  } else {
    camera.lookAt(DEFAULT_CAMERA_TARGET);
  }
}

function clearInvalidFields() {
  for (const field of fieldDefs) {
    field.element.removeAttribute('aria-invalid');
    field.element.classList.remove('invalid');
  }
}

function clearError() {
  dom.errorMessage.textContent = '';
  dom.statusMessage.dataset.level = 'info';
  clearInvalidFields();
}

function showError(message, invalidFields = []) {
  clearInvalidFields();
  for (const element of invalidFields) {
    element.setAttribute('aria-invalid', 'true');
    element.classList.add('invalid');
  }
  dom.errorMessage.textContent = message;
  dom.statusMessage.textContent = message;
  dom.statusMessage.dataset.level = 'error';
}

function showStatus(message) {
  dom.statusMessage.textContent = message;
  dom.statusMessage.dataset.level = 'info';
}

function setFieldValue(field, value) {
  const text = formatNumber(value);
  field.element.value = text;
  field.element.setAttribute('aria-valuenow', text);
  field.element.setAttribute('aria-valuetext', `${text}${field.unit}`);
}

function syncFields(transform) {
  for (const field of fieldDefs) {
    const value = field.group === 'scale' ? transform.scale : transform[field.group][field.axis];
    setFieldValue(field, value);
  }
  clearInvalidFields();
}

function readTransformFields() {
  const transform = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: 0 };
  const errors = [];
  const invalidFields = [];

  for (const field of fieldDefs) {
    const raw = field.element.value.trim();
    let value;
    let error = '';

    if (raw === '') {
      error = `${field.label} is incomplete; enter a number from ${formatNumber(field.min)} to ${formatNumber(field.max)}.`;
    } else if (!NUMBER_PATTERN.test(raw)) {
      error = `${field.label} must be a finite number (received "${raw.slice(0, 24)}").`;
    } else {
      value = Number(raw);
      if (!Number.isFinite(value)) {
        error = `${field.label} must be a finite number.`;
      } else if (value < field.min || value > field.max) {
        error = `${field.label} is out of range; use ${formatNumber(field.min)} to ${formatNumber(field.max)}${field.unit}.`;
      }
    }

    if (error) {
      errors.push(error);
      invalidFields.push(field.element);
      continue;
    }

    if (field.group === 'scale') transform.scale = value;
    else transform[field.group][field.axis] = value;
  }

  return { transform, errors, invalidFields };
}

function applyTransformToWing(id, transform) {
  const wing = wings[id];
  if (!wing) return;
  wing.position.set(transform.position.x, transform.position.y, transform.position.z);
  wing.rotation.set(
    THREE.MathUtils.degToRad(transform.rotation.x),
    THREE.MathUtils.degToRad(transform.rotation.y),
    THREE.MathUtils.degToRad(transform.rotation.z)
  );
  wing.scale.setScalar(transform.scale);
  wing.updateMatrixWorld(true);
}

function applyAllTransforms() {
  for (const id of WING_IDS) applyTransformToWing(id, state.transforms[id]);
}

function trackTransformAt(id, time) {
  const frames = state.keyframes[id];
  if (!frames || frames.length === 0) {
    return { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: 1 };
  }

  const target = clamp(time, state.startTime, state.duration);
  const first = frames[0];
  const last = frames[frames.length - 1];

  if (target <= first.time + EPSILON) return pureTransform(first);
  if (target >= last.time - EPSILON) return pureTransform(last);

  let lower = 0;
  while (lower < frames.length - 1 && frames[lower + 1].time <= target + EPSILON) lower += 1;

  const before = frames[lower];
  const after = frames[lower + 1];
  if (!after || Math.abs(before.time - target) <= EPSILON) return pureTransform(before);

  const amount = clamp((target - before.time) / (after.time - before.time), 0, 1);
  return lerpTransform(before, after, amount);
}

function evaluateKeyframes(time) {
  const output = {};
  for (const id of WING_IDS) output[id] = trackTransformAt(id, time);
  return output;
}

function updatePlaybackIndicators() {
  dom.playbackState.textContent = state.playing ? 'Playing' : 'Paused';
  dom.livePill.classList.toggle('is-playing', state.playing);
  dom.playButton.classList.toggle('is-active', state.playing);
  dom.pauseButton.classList.toggle('is-active', !state.playing);
  dom.playButton.setAttribute('aria-pressed', String(state.playing));
  dom.pauseButton.setAttribute('aria-pressed', String(!state.playing));
}

function setTime(time) {
  const nextTime = clamp(Number.isFinite(Number(time)) ? Number(time) : state.startTime, state.startTime, state.duration);
  state.time = nextTime;
  state.transforms = evaluateKeyframes(nextTime);
  applyAllTransforms();
  dom.timeline.value = formatTime(nextTime);
  dom.timeline.setAttribute('aria-valuetext', `${formatTime(nextTime)} seconds of ${formatTime(state.duration)} seconds`);
  dom.timeDisplay.textContent = `${formatTime(nextTime)} s`;
  dom.timeDisplay.dataset.time = formatTime(nextTime);
  dom.headerTime.textContent = `T+${formatTime(nextTime)} s`;
  syncFields(state.transforms[state.selectedWing]);
  updatePlaybackIndicators();
}

function setPlaying(value, announce = true) {
  const next = Boolean(value) && state.time < state.duration - EPSILON;
  if (next === state.playing) {
    if (announce) showStatus(state.playing ? 'Playback is already running.' : 'Playback is already paused.');
    return;
  }
  state.playing = next;
  state.lastFrameTime = performance.now();
  updatePlaybackIndicators();
  if (announce) showStatus(next ? 'Playback started.' : 'Playback paused.');
}

function play() {
  if (state.playing) {
    showStatus('Playback is already running.');
    return;
  }
  if (state.time >= state.duration - EPSILON) setTime(state.startTime);
  setPlaying(true);
}

function pause() {
  setPlaying(false);
}

function restart() {
  setPlaying(false, false);
  setTime(state.startTime);
  clearError();
  showStatus(`Restarted at ${formatTime(state.startTime)} s; keyframe edits preserved.`);
}

function hasKeyframe(id, time) {
  return state.keyframes[id].some((frame) => Math.abs(frame.time - time) < KEYFRAME_EPSILON);
}

function updateKeyframeMarkers() {
  const rawTimes = WING_IDS.flatMap((id) => state.keyframes[id].map((frame) => round(frame.time, 2)));
  const times = [...new Set(rawTimes)].sort((first, second) => first - second);
  const markers = [];
  const span = state.duration - state.startTime;

  for (const time of times) {
    const marker = document.createElement('span');
    marker.className = 'keyframe-marker';
    marker.style.left = `${((time - state.startTime) / span) * 100}%`;
    marker.title = `Keyframe at ${formatTime(time)} s`;
    for (const id of WING_IDS) {
      if (!hasKeyframe(id, time)) continue;
      const pip = document.createElement('i');
      pip.className = id === 'wing-left' ? 'left' : 'right';
      marker.appendChild(pip);
    }
    markers.push(marker);
  }

  dom.keyframeMarkers.replaceChildren(...markers);
  const total = WING_IDS.reduce((count, id) => count + state.keyframes[id].length, 0);
  dom.keyframeCount.textContent = `${total} keyframes`;
}

function updateTimelineBounds() {
  dom.timeline.min = formatNumber(state.startTime);
  dom.timeline.max = formatNumber(state.duration);
  dom.timeline.step = String(TIME_STEP);
  dom.durationDisplay.textContent = `/ ${formatTime(state.duration)} s`;
  dom.timelineHelp.textContent = `Scrub from ${formatTime(state.startTime)} to ${formatTime(state.duration)} seconds. Left and right arrow keys move through the timeline.`;

  const labels = [];
  for (let index = 0; index < 5; index += 1) {
    const label = document.createElement('span');
    label.textContent = `${formatNumber(round(state.startTime + ((state.duration - state.startTime) * index) / 4, 2))}s`;
    labels.push(label);
  }
  dom.timelineLabels.replaceChildren(...labels);
  updateKeyframeMarkers();
}

function updateSelectionVisuals() {
  dom.wingSelect.value = state.selectedWing;
  for (const id of WING_IDS) selectionRings[id].visible = id === state.selectedWing;
}

function selectWing(id, announce = true) {
  if (!WING_IDS.includes(id)) return false;
  state.selectedWing = id;
  updateSelectionVisuals();
  syncFields(state.transforms[id]);
  if (announce) {
    clearError();
    showStatus(`Selected ${id}.`);
  }
  return true;
}

function replaceKeyframe(id, time, transform) {
  const frame = transformWithTime(time, transform);
  const frames = state.keyframes[id];
  const index = frames.findIndex((item) => Math.abs(item.time - frame.time) < KEYFRAME_EPSILON);
  if (index >= 0) {
    frames[index] = frame;
    return true;
  }
  frames.push(frame);
  frames.sort((first, second) => first.time - second.time);
  return false;
}

function applyFromFields() {
  const { transform, errors, invalidFields } = readTransformFields();
  if (errors.length > 0) {
    showError(`Transform not applied. ${errors.join(' ')}`, invalidFields);
    return false;
  }

  const keyTime = round(state.time, 2);
  const replaced = replaceKeyframe(state.selectedWing, keyTime, transform);
  setTime(keyTime);
  applyTransformToWing(state.selectedWing, state.transforms[state.selectedWing]);
  updateKeyframeMarkers();
  clearError();
  showStatus(`${replaced ? 'Replaced' : 'Created'} ${state.selectedWing} keyframe at ${formatTime(keyTime)} s; transform applied immediately.`);
  return true;
}

function buildExportPayload() {
  const frames = [];
  for (const id of WING_IDS) {
    for (const frame of state.keyframes[id]) {
      frames.push({
        time: round(frame.time, 2),
        wing: id,
        position: {
          x: round(frame.position.x, 6),
          y: round(frame.position.y, 6),
          z: round(frame.position.z, 6)
        },
        rotation: {
          x: round(frame.rotation.x, 6),
          y: round(frame.rotation.y, 6),
          z: round(frame.rotation.z, 6)
        },
        scale: round(frame.scale, 6)
      });
    }
  }
  frames.sort((first, second) => first.time - second.time || WING_IDS.indexOf(first.wing) - WING_IDS.indexOf(second.wing));
  return {
    format: 'array-deployment-choreographer',
    version: 1,
    title: 'Array Deployment Choreographer',
    duration: round(state.duration, 2),
    startTime: round(state.startTime, 2),
    rotationUnits: 'degrees',
    interpolation: 'component-wise-linear',
    keyframes: frames
  };
}

function exportJSON() {
  const payload = buildExportPayload();
  const text = JSON.stringify(payload, null, 2);
  state.lastExport = payload;
  dom.jsonText.value = text;

  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'array-deployment-keyframes.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  clearError();
  showStatus(`Exported ${payload.keyframes.length} keyframes as JSON.`);
  return payload;
}

function normalizeWingId(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (WING_IDS.includes(normalized)) return normalized;
  if (normalized === 'left' || normalized === 'left-wing' || normalized === 'leftwing') return 'wing-left';
  if (normalized === 'right' || normalized === 'right-wing' || normalized === 'rightwing') return 'wing-right';
  return null;
}

function numericValue(value, label) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && NUMBER_PATTERN.test(value.trim())) return Number(value);
  throw new Error(`${label} must be a finite number.`);
}

function vectorFrom(value, label, limit) {
  let source = value;
  if (Array.isArray(value)) {
    if (value.length !== 3) throw new Error(`${label} must have three components.`);
    source = { x: value[0], y: value[1], z: value[2] };
  }
  if (!source || typeof source !== 'object') throw new Error(`${label} must contain x, y, and z numbers.`);

  const output = {};
  for (const axis of ['x', 'y', 'z']) {
    const number = numericValue(source[axis], `${label} ${axis.toUpperCase()}`);
    if (number < limit.min || number > limit.max) {
      throw new Error(`${label} ${axis.toUpperCase()} is out of range (${formatNumber(limit.min)} to ${formatNumber(limit.max)}).`);
    }
    output[axis] = round(number, 6);
  }
  return output;
}

function flattenKeyedTracks(source) {
  const frames = [];
  for (const [key, value] of Object.entries(source)) {
    const id = normalizeWingId(key);
    if (!id) continue;
    let list = null;
    if (Array.isArray(value)) list = value;
    else if (value && typeof value === 'object' && Array.isArray(value.keyframes)) list = value.keyframes;
    else if (value && typeof value === 'object' && Array.isArray(value.frames)) list = value.frames;
    if (!list) continue;
    for (const frame of list) {
      frames.push(frame && typeof frame === 'object' ? { ...frame, wing: id } : frame);
    }
  }
  return frames;
}

function extractImportFrames(payload) {
  let duration = DEFAULT_DURATION;
  let startTime = START_TIME;
  let frames = null;

  if (Array.isArray(payload)) {
    frames = payload;
  } else if (payload && typeof payload === 'object') {
    if (payload.duration !== undefined) duration = numericValue(payload.duration, 'duration');
    if (payload.startTime !== undefined) startTime = numericValue(payload.startTime, 'startTime');
    if (Array.isArray(payload.keyframes)) frames = payload.keyframes;
    else if (Array.isArray(payload.frames)) frames = payload.frames;
    else if (payload.keyframes && typeof payload.keyframes === 'object') frames = flattenKeyedTracks(payload.keyframes);
    else if (payload.tracks && typeof payload.tracks === 'object') frames = flattenKeyedTracks(payload.tracks);
    else if (payload.wings && typeof payload.wings === 'object') frames = flattenKeyedTracks(payload.wings);
    else if (payload['wing-left'] || payload['wing-right']) frames = flattenKeyedTracks(payload);
  }

  if (!frames) throw new Error('JSON must contain a keyframes array for both wings.');
  if (!Number.isFinite(duration) || duration <= 0 || duration > 120) throw new Error('duration must be a positive number no greater than 120.');
  if (!Number.isFinite(startTime) || startTime < 0 || startTime >= duration) throw new Error('startTime must be at least 0 and less than duration.');
  return { duration: round(duration, 2), startTime: round(startTime, 2), frames };
}

function parseImportPayload(payload) {
  const extracted = extractImportFrames(payload);
  const keyframes = cloneKeyframes({ 'wing-left': [], 'wing-right': [] });

  for (const [index, raw] of extracted.frames.entries()) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Keyframe ${index + 1} must be an object.`);
    const id = normalizeWingId(raw.wing ?? raw.id ?? raw.target ?? raw.name ?? raw.object);
    if (!id) throw new Error(`Keyframe ${index + 1} is missing a valid wing identifier.`);

    const time = round(numericValue(raw.time ?? raw.t, `Keyframe ${index + 1} time`), 2);
    if (time < extracted.startTime || time > extracted.duration) {
      throw new Error(`Keyframe ${index + 1} time is outside the timeline.`);
    }

    const position = vectorFrom(raw.position ?? raw.pos, 'position', LIMITS.position);
    const rotation = vectorFrom(raw.rotation ?? raw.rot, 'rotation', LIMITS.rotation);
    const scale = numericValue(raw.scale ?? raw.uniformScale ?? raw.s, `Keyframe ${index + 1} scale`);
    if (scale < LIMITS.scale.min || scale > LIMITS.scale.max) {
      throw new Error(`Keyframe ${index + 1} scale is out of range (0.1 to 3).`);
    }

    const frame = transformWithTime(time, { position, rotation, scale: round(scale, 6) });
    const list = keyframes[id];
    const existing = list.findIndex((item) => Math.abs(item.time - frame.time) < KEYFRAME_EPSILON);
    if (existing >= 0) list[existing] = frame;
    else list.push(frame);
  }

  for (const id of WING_IDS) {
    const list = keyframes[id];
    if (list.length === 0) throw new Error(`Import needs at least one ${id} keyframe.`);
    list.sort((first, second) => first.time - second.time);
    if (list[0].time > extracted.startTime + EPSILON) {
      list.unshift(transformWithTime(extracted.startTime, list[0]));
    }
    const last = list[list.length - 1];
    if (last.time < extracted.duration - EPSILON) {
      list.push(transformWithTime(extracted.duration, last));
    }
  }

  return { duration: extracted.duration, startTime: extracted.startTime, keyframes };
}

function importFromText(text, source = 'pasted JSON') {
  let payload;
  try {
    payload = JSON.parse(text);
  } catch (error) {
    showError(`Import failed: ${error.message}. Current keyframes and transforms were left unchanged.`);
    return false;
  }

  let candidate;
  try {
    candidate = parseImportPayload(payload);
  } catch (error) {
    showError(`Import failed: ${error.message} Current keyframes and transforms were left unchanged.`);
    return false;
  }

  state.duration = candidate.duration;
  state.startTime = candidate.startTime;
  state.keyframes = candidate.keyframes;
  setPlaying(false, false);
  updateTimelineBounds();
  setTime(clamp(state.time, state.startTime, state.duration));
  updateSelectionVisuals();
  dom.importFile.value = '';
  clearError();
  const count = WING_IDS.reduce((total, id) => total + state.keyframes[id].length, 0);
  showStatus(`Imported ${count} keyframes from ${source}; timeline restored.`);
  return true;
}

function importJSON() {
  const text = dom.jsonText.value.trim();
  if (!text) {
    showError('Import failed: paste keyframe JSON into the Timeline JSON field or choose a .json file. Current work was left unchanged.');
    return false;
  }
  return importFromText(text);
}

function resetScene() {
  setPlaying(false, false);
  state.duration = DEFAULT_DURATION;
  state.startTime = START_TIME;
  state.keyframes = makeDefaultKeyframes();
  state.selectedWing = 'wing-left';
  state.lastExport = null;
  dom.jsonText.value = '';
  dom.importFile.value = '';
  updateSelectionVisuals();
  updateTimelineBounds();
  setTime(START_TIME);
  resetCamera();
  clearError();
  showStatus('Scene reset: initial geometry, keyframes, selection, and start time restored.');
}

dom.wingSelect.addEventListener('change', () => selectWing(dom.wingSelect.value));
dom.applyButton.addEventListener('click', applyFromFields);

for (const field of fieldDefs) {
  field.element.addEventListener('input', () => {
    field.element.removeAttribute('aria-invalid');
    field.element.classList.remove('invalid');
    const raw = field.element.value.trim();
    field.element.setAttribute('aria-valuenow', NUMBER_PATTERN.test(raw) ? String(Number(raw)) : '0');
    field.element.setAttribute('aria-valuetext', raw ? `${raw}${field.unit}` : 'empty');
    if (dom.errorMessage.textContent) dom.errorMessage.textContent = '';
  });

  field.element.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const raw = field.element.value.trim();
    const current = NUMBER_PATTERN.test(raw) ? Number(raw) : 0;
    const delta = (event.key === 'ArrowUp' ? 1 : -1) * field.step * (event.shiftKey ? 10 : 1);
    field.element.value = formatNumber(round(clamp(current + delta, field.min, field.max), 3));
    field.element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function scrubTimeline() {
  setPlaying(false, false);
  setTime(Number(dom.timeline.value));
  clearError();
  showStatus(`Scrubbed to ${formatTime(state.time)} s.`);
}

dom.timeline.addEventListener('input', scrubTimeline);
dom.timeline.addEventListener('change', () => {
  if (dom.timeline.value !== formatTime(state.time)) scrubTimeline();
});

dom.playButton.addEventListener('click', play);
dom.pauseButton.addEventListener('click', pause);
dom.restartButton.addEventListener('click', restart);
dom.exportButton.addEventListener('click', exportJSON);
dom.importButton.addEventListener('click', importJSON);
dom.resetButton.addEventListener('click', resetScene);

dom.importFile.addEventListener('change', () => {
  const file = dom.importFile.files && dom.importFile.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    dom.jsonText.value = String(reader.result);
    showStatus(`Loaded ${file.name}; click Import JSON to apply.`);
  };
  reader.onerror = () => showError(`Could not read ${file.name}. Current work was left unchanged.`);
  reader.readAsText(file);
});

document.addEventListener('keydown', (event) => {
  const target = event.target;
  if (target instanceof HTMLElement && target.closest('input, textarea, select, button, [contenteditable="true"]')) return;

  if (event.code === 'Space') {
    event.preventDefault();
    setPlaying(!state.playing);
  } else if (event.key === 'Home') {
    event.preventDefault();
    restart();
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    setPlaying(false, false);
    setTime(state.time + (event.key === 'ArrowRight' ? 0.1 : -0.1));
    showStatus(`Timeline moved to ${formatTime(state.time)} s.`);
  }
});

const api = {
  THREE,
  scene,
  camera,
  renderer,
  controls,
  assembly,
  wings,
  state,
  getState: () => ({
    time: state.time,
    startTime: state.startTime,
    duration: state.duration,
    playing: state.playing,
    selectedWing: state.selectedWing,
    keyframes: cloneKeyframes(state.keyframes),
    transforms: evaluateKeyframes(state.time),
    lastExport: state.lastExport ? JSON.parse(JSON.stringify(state.lastExport)) : null
  }),
  getKeyframes: () => cloneKeyframes(state.keyframes),
  getTransform: (id) => (state.transforms[id] ? pureTransform(state.transforms[id]) : null),
  evaluateAt: (time) => evaluateKeyframes(time),
  setTime: (time) => {
    setPlaying(false, false);
    setTime(time);
    return state.time;
  },
  selectWing,
  play,
  pause,
  restart,
  reset: resetScene,
  exportJSON,
  importJSON: (input) => importFromText(typeof input === 'string' ? input : JSON.stringify(input), 'API input'),
  applyTransform: (values, id = state.selectedWing) => {
    if (id) selectWing(id, false);
    const source = values && typeof values === 'object' ? values : {};
    for (const field of fieldDefs) {
      const value = field.group === 'scale'
        ? (source.scale ?? source.uniformScale)
        : (source[field.group] || {})[field.axis];
      if (value !== undefined) field.element.value = String(value);
    }
    return applyFromFields();
  }
};

window.__choreographer = api;
window.__ARRAY_CHOREOGRAPHER__ = api;
window.arrayDeploymentChoreographer = api;
window.choreographer = api;
window.scene = scene;
window.wings = wings;
window.state = state;
window.THREE = THREE;
Object.defineProperty(window, 'appState', { configurable: true, get: () => api.getState() });
Object.defineProperty(window, 'keyframes', { configurable: true, get: () => api.getKeyframes() });

function animate(now) {
  requestAnimationFrame(animate);
  const delta = state.lastFrameTime ? Math.min((now - state.lastFrameTime) / 1000, 0.25) : 0;
  state.lastFrameTime = now;

  if (state.playing) {
    const nextTime = state.time + delta;
    if (nextTime >= state.duration) {
      setTime(state.duration);
      setPlaying(false, false);
      showStatus('Playback reached the end of the timeline.');
    } else {
      setTime(nextTime);
    }
  }

  if (controls) controls.update();
  if (renderer) renderer.render(scene, camera);
}

updateSelectionVisuals();
updateTimelineBounds();
resizeRenderer();
setTime(START_TIME);
requestAnimationFrame(animate);
