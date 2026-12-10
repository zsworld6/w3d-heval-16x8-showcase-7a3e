import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const WINGS = ['wing-left', 'wing-right'];
const DURATION = 12;
const START_TIME = 0;
const TIME_EPSILON = 0.005;
const LIMITS = {
  position: { min: -6, max: 6 },
  rotation: { min: -180, max: 180 },
  scale: { min: 0.25, max: 2 },
};
const FIELD_DEFS = [
  { id: 'pos-x', label: 'Position X', group: 'position', index: 0 },
  { id: 'pos-y', label: 'Position Y', group: 'position', index: 1 },
  { id: 'pos-z', label: 'Position Z', group: 'position', index: 2 },
  { id: 'rot-x', label: 'Rotation X', group: 'rotation', index: 0 },
  { id: 'rot-y', label: 'Rotation Y', group: 'rotation', index: 1 },
  { id: 'rot-z', label: 'Rotation Z', group: 'rotation', index: 2 },
  { id: 'scale', label: 'Uniform scale', group: 'scale', index: null },
];

const queryElement = (selector) => document.querySelector(selector);
const dom = {
  wingSelect: queryElement('#wing-select'),
  wingSwatch: queryElement('#wing-swatch'),
  form: queryElement('#transform-form'),
  error: queryElement('#form-error'),
  status: queryElement('#form-status'),
  interpolation: queryElement('#interpolation-state'),
  timeDisplay: queryElement('#time-display'),
  headerTime: queryElement('#header-time'),
  scrub: queryElement('#timeline-scrub'),
  ticks: queryElement('.ticks'),
  markersLeft: queryElement('#keyframe-markers-left'),
  markersRight: queryElement('#keyframe-markers-right'),
  keyframeCount: queryElement('#keyframe-count'),
  playButton: queryElement('#play-button'),
  playIcon: queryElement('#play-icon'),
  playLabel: queryElement('#play-label'),
  restartButton: queryElement('#restart-button'),
  exportButton: queryElement('#export-json'),
  importButton: queryElement('#import-json'),
  importFile: queryElement('#import-file'),
  resetButton: queryElement('#reset-scene'),
  leftAngle: queryElement('#left-angle'),
  rightAngle: queryElement('#right-angle'),
  canvasHost: queryElement('#canvas-host'),
};

function createInitialKeyframes() {
  const makeFrames = () => [
    { time: 0, position: [0, 0, 0], rotation: [0, 0, 62], scale: 1 },
    { time: 3, position: [0, 0, 0], rotation: [0, 0, 41], scale: 1 },
    { time: 6, position: [0, 0, 0], rotation: [0, 0, 19], scale: 1 },
    { time: 9, position: [0, 0, 0], rotation: [0, 0, 3], scale: 1 },
    { time: 12, position: [0, 0, 0], rotation: [0, 0, -4], scale: 1 },
  ];
  return {
    'wing-left': makeFrames(),
    'wing-right': makeFrames(),
  };
}

function cloneKeyframes(keyframes) {
  return Object.fromEntries(
    WINGS.map((wingId) => [
      wingId,
      keyframes[wingId].map((frame) => ({
        time: frame.time,
        position: [...frame.position],
        rotation: [...frame.rotation],
        scale: frame.scale,
      })),
    ]),
  );
}

const initialKeyframes = createInitialKeyframes();
const state = {
  keyframes: cloneKeyframes(initialKeyframes),
  currentTime: START_TIME,
  startTime: START_TIME,
  duration: DURATION,
  selectedWing: 'wing-left',
  playing: false,
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050a12);
scene.fog = new THREE.FogExp2(0x050a12, 0.011);

const HOME_CAMERA = new THREE.Vector3(12, 8.4, 15.5);
const HOME_TARGET = new THREE.Vector3(0, 3.1, 0);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 220);
camera.position.copy(HOME_CAMERA);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.tabIndex = 0;
renderer.domElement.setAttribute('aria-label', 'Satellite assembly 3D view. Drag to orbit, scroll to zoom.');
dom.canvasHost.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(HOME_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 7;
controls.maxDistance = 38;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = Math.PI * 0.49;
controls.update();

function addMesh(parent, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0]) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(...position);
  object.rotation.set(...rotation);
  object.castShadow = true;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function buildLighting() {
  scene.add(new THREE.HemisphereLight(0x9dc6ff, 0x0b1119, 0.85));

  const keyLight = new THREE.DirectionalLight(0xfff1d3, 2.15);
  keyLight.position.set(7, 13, 9);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -13;
  keyLight.shadow.camera.right = 13;
  keyLight.shadow.camera.top = 14;
  keyLight.shadow.camera.bottom = -8;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 45;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);

  const coolFill = new THREE.PointLight(0x4bd8ff, 24, 25, 2);
  coolFill.position.set(-8, 6.5, -5);
  scene.add(coolFill);

  const warmFill = new THREE.PointLight(0xffad5c, 18, 22, 2);
  warmFill.position.set(8, 4.5, 6);
  scene.add(warmFill);
}

function buildGround() {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100),
    new THREE.MeshStandardMaterial({ color: 0x08111a, metalness: 0.12, roughness: 0.94 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.04;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(100, 50, 0x23536b, 0x112433);
  grid.position.y = -0.02;
  grid.material.transparent = true;
  grid.material.opacity = 0.42;
  scene.add(grid);

  let seed = 918273;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const starPositions = new Float32Array(260 * 3);
  for (let index = 0; index < 260; index += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 30 + random() * 50;
    starPositions[index * 3] = Math.cos(angle) * radius;
    starPositions[index * 3 + 1] = 8 + random() * 34;
    starPositions[index * 3 + 2] = Math.sin(angle) * radius;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  scene.add(
    new THREE.Points(
      starGeometry,
      new THREE.PointsMaterial({
        color: 0x9ec9e8,
        size: 0.11,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    ),
  );
}

const materials = {
  darkMetal: new THREE.MeshStandardMaterial({ color: 0x223244, metalness: 0.82, roughness: 0.38 }),
  midMetal: new THREE.MeshStandardMaterial({ color: 0x597187, metalness: 0.86, roughness: 0.28 }),
  brightMetal: new THREE.MeshStandardMaterial({ color: 0xc9d7e2, metalness: 0.9, roughness: 0.22 }),
  gold: new THREE.MeshStandardMaterial({
    color: 0xd8b46a,
    metalness: 0.84,
    roughness: 0.29,
    emissive: 0x2d1b06,
    emissiveIntensity: 0.45,
  }),
  viewport: new THREE.MeshStandardMaterial({
    color: 0x0b273b,
    metalness: 0.55,
    roughness: 0.18,
    emissive: 0x0a5578,
    emissiveIntensity: 0.6,
  }),
  cyanGlow: new THREE.MeshBasicMaterial({ color: 0x4bd8ff, transparent: true, opacity: 0.86 }),
  amberGlow: new THREE.MeshBasicMaterial({ color: 0xffb35c, transparent: true, opacity: 0.86 }),
};

function buildPedestalAndBus() {
  const pedestal = new THREE.Group();
  scene.add(pedestal);

  addMesh(pedestal, new THREE.CylinderGeometry(1.58, 1.82, 0.5, 48), materials.darkMetal, [0, 0.25, 0]);
  addMesh(pedestal, new THREE.CylinderGeometry(1.37, 1.5, 0.18, 48), materials.midMetal, [0, 0.59, 0]);
  addMesh(pedestal, new THREE.CylinderGeometry(0.3, 0.44, 1.58, 28), materials.midMetal, [0, 1.46, 0]);
  addMesh(pedestal, new THREE.CylinderGeometry(0.62, 0.72, 0.2, 32), materials.darkMetal, [0, 2.27, 0]);
  addMesh(pedestal, new THREE.CylinderGeometry(0.24, 0.3, 0.35, 24), materials.brightMetal, [0, 2.52, 0]);

  const baseRing = addMesh(
    pedestal,
    new THREE.TorusGeometry(1.2, 0.035, 8, 72),
    materials.cyanGlow,
    [0, 0.71, 0],
    [Math.PI / 2, 0, 0],
  );
  baseRing.castShadow = false;
  const collarRing = addMesh(
    pedestal,
    new THREE.TorusGeometry(0.53, 0.025, 8, 48),
    materials.amberGlow,
    [0, 2.38, 0],
    [Math.PI / 2, 0, 0],
  );
  collarRing.castShadow = false;

  const bus = new THREE.Group();
  bus.position.set(0, 3.25, 0);
  scene.add(bus);

  addMesh(bus, new THREE.BoxGeometry(1.82, 1.42, 1.52), materials.gold);
  addMesh(bus, new THREE.BoxGeometry(1.9, 0.28, 1.6), materials.midMetal, [0, -0.12, 0]);
  addMesh(bus, new THREE.BoxGeometry(1.46, 0.12, 1.18), materials.brightMetal, [0, 0.77, 0]);
  addMesh(bus, new THREE.BoxGeometry(1.22, 0.72, 0.06), materials.viewport, [0, 0.06, 0.79]);

  for (const offset of [-0.38, 0, 0.38]) {
    addMesh(bus, new THREE.BoxGeometry(0.035, 0.62, 0.02), materials.brightMetal, [offset, 0.06, 0.83]);
  }
  addMesh(bus, new THREE.BoxGeometry(1.12, 0.025, 0.02), materials.brightMetal, [0, 0.06, 0.83]);

  addMesh(bus, new THREE.CylinderGeometry(0.26, 0.26, 0.07, 28), materials.brightMetal, [0, 0.42, 0.85], [Math.PI / 2, 0, 0]);
  addMesh(bus, new THREE.SphereGeometry(0.1, 16, 12), materials.cyanGlow, [0, 0.42, 0.91]);

  for (const antennaX of [-0.57, 0.57]) {
    addMesh(bus, new THREE.CylinderGeometry(0.018, 0.018, 0.72, 8), materials.brightMetal, [antennaX, 1.16, -0.42]);
    addMesh(bus, new THREE.SphereGeometry(0.055, 10, 8), materials.amberGlow, [antennaX, 1.53, -0.42]);
  }

  for (const railZ of [-0.54, 0.54]) {
    addMesh(bus, new THREE.BoxGeometry(1.86, 0.07, 0.07), materials.darkMetal, [0, -0.52, railZ]);
  }
}

const wingObjects = {};

function createWing(wingId, mountX, mountYaw, palette) {
  const mount = new THREE.Group();
  mount.position.set(mountX, 3.25, 0);
  mount.rotation.y = mountYaw;
  scene.add(mount);

  addMesh(mount, new THREE.CylinderGeometry(0.19, 0.19, 0.52, 24), materials.midMetal, [0, 0, 0], [Math.PI / 2, 0, 0]);
  addMesh(mount, new THREE.BoxGeometry(0.16, 0.22, 0.5), materials.darkMetal, [0.13, 0, 0]);

  const selectionMaterial = new THREE.MeshBasicMaterial({
    color: palette.accent,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const selectionRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.022, 8, 40), selectionMaterial);
  selectionRing.rotation.x = Math.PI / 2;
  selectionRing.position.set(0, 0, 0.28);
  mount.add(selectionRing);

  const editable = new THREE.Group();
  mount.add(editable);

  addMesh(editable, new THREE.CylinderGeometry(0.05, 0.05, 0.92, 12), palette.frame, [0.47, 0, 0], [0, 0, -Math.PI / 2]);
  addMesh(editable, new THREE.BoxGeometry(0.18, 0.16, 0.42), palette.frame, [0.13, 0, 0]);

  for (let moduleIndex = 0; moduleIndex < 3; moduleIndex += 1) {
    const centerX = 1.26 + moduleIndex * 1.18;
    addMesh(editable, new THREE.BoxGeometry(1.08, 0.06, 2.24), palette.panel, [centerX, 0, 0]);
    for (const railZ of [-1.14, 1.14]) {
      addMesh(editable, new THREE.BoxGeometry(1.13, 0.09, 0.06), palette.frame, [centerX, 0, railZ]);
    }
    for (const railX of [centerX - 0.55, centerX + 0.55]) {
      addMesh(editable, new THREE.BoxGeometry(0.06, 0.09, 2.28), palette.frame, [railX, 0, 0]);
    }
    for (const cellX of [centerX - 0.19, centerX + 0.19]) {
      addMesh(editable, new THREE.BoxGeometry(0.018, 0.014, 2.08), palette.cellLine, [cellX, 0.045, 0]);
    }
    for (const cellZ of [-0.56, 0, 0.56]) {
      addMesh(editable, new THREE.BoxGeometry(0.98, 0.014, 0.018), palette.cellLine, [centerX, 0.045, cellZ]);
    }
  }

  addMesh(editable, new THREE.BoxGeometry(0.12, 0.16, 0.52), palette.frame, [4.17, 0, 0]);
  addMesh(editable, new THREE.SphereGeometry(0.07, 12, 10), palette.beacon, [4.22, 0.11, 0]);

  wingObjects[wingId] = { mount, editable, selectionRing, selectionMaterial };
}

function buildScene() {
  buildLighting();
  buildGround();
  buildPedestalAndBus();

  createWing('wing-left', -1.02, Math.PI, {
    accent: 0x4bd8ff,
    panel: new THREE.MeshStandardMaterial({
      color: 0x216fc4,
      metalness: 0.42,
      roughness: 0.32,
      emissive: 0x073763,
      emissiveIntensity: 0.52,
    }),
    frame: new THREE.MeshStandardMaterial({ color: 0x183a56, metalness: 0.82, roughness: 0.3 }),
    cellLine: new THREE.MeshBasicMaterial({ color: 0x7bdcff }),
    beacon: new THREE.MeshBasicMaterial({ color: 0x8cecff }),
  });

  createWing('wing-right', 1.02, 0, {
    accent: 0xffb35c,
    panel: new THREE.MeshStandardMaterial({
      color: 0x7956c9,
      metalness: 0.44,
      roughness: 0.32,
      emissive: 0x31165f,
      emissiveIntensity: 0.55,
    }),
    frame: new THREE.MeshStandardMaterial({ color: 0x503b68, metalness: 0.8, roughness: 0.31 }),
    cellLine: new THREE.MeshBasicMaterial({ color: 0xffc987 }),
    beacon: new THREE.MeshBasicMaterial({ color: 0xffc987 }),
  });
}

function roundTime(value) {
  return Math.round(value * 100) / 100;
}

function formatNumber(value) {
  return String(Math.round(value * 100) / 100);
}

function evaluateWing(wingId, time) {
  const frames = state.keyframes[wingId];
  if (frames.length === 0) {
    return { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 };
  }
  if (time <= frames[0].time) return cloneValues(frames[0]);
  const last = frames[frames.length - 1];
  if (time >= last.time) return cloneValues(last);

  for (let index = 0; index < frames.length - 1; index += 1) {
    const start = frames[index];
    const end = frames[index + 1];
    if (time >= start.time && time <= end.time) {
      const span = end.time - start.time;
      const alpha = span > 0 ? (time - start.time) / span : 0;
      return {
        position: start.position.map((value, axis) => THREE.MathUtils.lerp(value, end.position[axis], alpha)),
        rotation: start.rotation.map((value, axis) => THREE.MathUtils.lerp(value, end.rotation[axis], alpha)),
        scale: THREE.MathUtils.lerp(start.scale, end.scale, alpha),
      };
    }
  }
  return cloneValues(last);
}

function cloneValues(frame) {
  return {
    position: [...frame.position],
    rotation: [...frame.rotation],
    scale: frame.scale,
  };
}

function setWingTransform(wingId, values) {
  const { editable } = wingObjects[wingId];
  editable.position.set(...values.position);
  editable.rotation.set(
    THREE.MathUtils.degToRad(values.rotation[0]),
    THREE.MathUtils.degToRad(values.rotation[1]),
    THREE.MathUtils.degToRad(values.rotation[2]),
  );
  editable.scale.setScalar(values.scale);
}

function syncFields() {
  const values = evaluateWing(state.selectedWing, state.currentTime);
  const assignments = {
    'pos-x': values.position[0],
    'pos-y': values.position[1],
    'pos-z': values.position[2],
    'rot-x': values.rotation[0],
    'rot-y': values.rotation[1],
    'rot-z': values.rotation[2],
    scale: values.scale,
  };
  for (const [id, value] of Object.entries(assignments)) {
    queryElement(`#${id}`).value = formatNumber(value);
  }
}

function updateSelectionVisuals() {
  for (const wingId of WINGS) {
    wingObjects[wingId].selectionRing.visible = wingId === state.selectedWing;
  }
  dom.wingSwatch.className = `wing-swatch is-${state.selectedWing === 'wing-left' ? 'left' : 'right'}`;
}

function updateReadouts() {
  const values = evaluateWing(state.selectedWing, state.currentTime);
  const onKeyframe = state.keyframes[state.selectedWing].some(
    (frame) => Math.abs(frame.time - state.currentTime) < TIME_EPSILON,
  );
  dom.interpolation.textContent = `${onKeyframe ? 'Keyframe' : 'Interpolating'} · ${formatNumber(values.rotation[2])}°`;
  dom.leftAngle.textContent = `${formatNumber(evaluateWing('wing-left', state.currentTime).rotation[2])}°`;
  dom.rightAngle.textContent = `${formatNumber(evaluateWing('wing-right', state.currentTime).rotation[2])}°`;
}

function updateTimeUI() {
  const rounded = roundTime(state.currentTime);
  dom.timeDisplay.textContent = `T + ${state.currentTime.toFixed(1)} s`;
  dom.headerTime.textContent = state.currentTime.toFixed(1);
  dom.scrub.value = String(rounded);
}

function updatePlayButton() {
  dom.playLabel.textContent = state.playing ? 'Pause' : 'Play';
  dom.playIcon.textContent = state.playing ? '❚❚' : '▶';
  dom.playButton.setAttribute('aria-pressed', String(state.playing));
}

function updateMarkers() {
  const lanes = {
    'wing-left': dom.markersLeft,
    'wing-right': dom.markersRight,
  };
  for (const wingId of WINGS) {
    const lane = lanes[wingId];
    lane.replaceChildren();
    for (const frame of state.keyframes[wingId]) {
      const marker = document.createElement('span');
      marker.className = `marker ${wingId === 'wing-left' ? 'left' : 'right'}`;
      marker.style.left = `${(frame.time / state.duration) * 100}%`;
      lane.appendChild(marker);
    }
  }

  const tickValues = [0, 0.25, 0.5, 0.75, 1].map((ratio) => roundTime(ratio * state.duration));
  dom.ticks.replaceChildren(
    ...tickValues.map((value) => {
      const tick = document.createElement('span');
      tick.textContent = `${formatNumber(value)}s`;
      return tick;
    }),
  );

  const total = state.keyframes['wing-left'].length + state.keyframes['wing-right'].length;
  dom.keyframeCount.textContent = String(total);
  dom.scrub.max = String(state.duration);
}

function evaluateScene(time) {
  for (const wingId of WINGS) {
    setWingTransform(wingId, evaluateWing(wingId, time));
  }
  syncFields();
  updateReadouts();
}

function setError(message) {
  dom.error.textContent = message;
  dom.error.hidden = false;
  dom.status.textContent = '';
}

function clearError() {
  dom.error.hidden = true;
  dom.error.textContent = '';
}

function setStatus(message) {
  clearError();
  dom.status.textContent = message;
}

function markInvalid(invalidIds) {
  for (const def of FIELD_DEFS) {
    const input = queryElement(`#${def.id}`);
    if (invalidIds.has(def.id)) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}

function readTransformForm() {
  const values = { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 };
  const invalidIds = new Set();
  let failure = null;

  for (const def of FIELD_DEFS) {
    if (failure) {
      continue;
    }
    const input = queryElement(`#${def.id}`);
    const raw = input.value.trim();
    const limits = LIMITS[def.group];
    if (raw === '') {
      failure = { message: `${def.label} is required. Enter a number before applying.` };
      invalidIds.add(def.id);
      continue;
    }
    const number = Number(raw);
    if (!Number.isFinite(number)) {
      failure = { message: `${def.label} must be a finite number.` };
      invalidIds.add(def.id);
      continue;
    }
    if (number < limits.min || number > limits.max) {
      failure = { message: `${def.label} must be between ${limits.min} and ${limits.max}.` };
      invalidIds.add(def.id);
      continue;
    }
    if (def.group === 'scale') values.scale = number;
    else values[def.group][def.index] = number;
  }

  markInvalid(invalidIds);
  return failure ? { ok: false, message: failure.message } : { ok: true, values };
}

function writeKeyframe(wingId, time, values) {
  const frames = state.keyframes[wingId];
  const frame = {
    time,
    position: [...values.position],
    rotation: [...values.rotation],
    scale: values.scale,
  };
  const existingIndex = frames.findIndex((candidate) => Math.abs(candidate.time - time) < TIME_EPSILON);
  if (existingIndex >= 0) frames[existingIndex] = frame;
  else {
    frames.push(frame);
    frames.sort((left, right) => left.time - right.time);
  }
}

function setPlaying(playing) {
  state.playing = playing;
  updatePlayButton();
}

function togglePlay() {
  if (!state.playing && state.currentTime >= state.duration - TIME_EPSILON) {
    state.currentTime = state.startTime;
    evaluateScene(state.currentTime);
    updateTimeUI();
  }
  setPlaying(!state.playing);
  setStatus(state.playing ? 'Playback running.' : 'Playback paused.');
}

function handleApply(event) {
  event.preventDefault();
  const result = readTransformForm();
  if (!result.ok) {
    setError(result.message);
    return;
  }

  const time = roundTime(state.currentTime);
  state.currentTime = time;
  setWingTransform(state.selectedWing, result.values);
  writeKeyframe(state.selectedWing, time, result.values);
  setPlaying(false);
  updateMarkers();
  updateTimeUI();
  syncFields();
  updateReadouts();
  setStatus(`${state.selectedWing} keyframe saved at T+${time.toFixed(2)}s.`);
}

function handleScrub() {
  setPlaying(false);
  state.currentTime = roundTime(Number(dom.scrub.value));
  evaluateScene(state.currentTime);
  updateTimeUI();
}

function restart() {
  state.currentTime = state.startTime;
  evaluateScene(state.currentTime);
  updateTimeUI();
  setStatus(`Restarted at T+${state.startTime.toFixed(2)}s. Keyframes preserved.`);
}

function resetCamera() {
  camera.position.copy(HOME_CAMERA);
  controls.target.copy(HOME_TARGET);
  controls.update();
}

function resetScene() {
  state.keyframes = cloneKeyframes(initialKeyframes);
  state.currentTime = START_TIME;
  state.startTime = START_TIME;
  state.duration = DURATION;
  state.selectedWing = 'wing-left';
  dom.wingSelect.value = state.selectedWing;
  setPlaying(false);
  updateSelectionVisuals();
  evaluateScene(state.currentTime);
  updateMarkers();
  updateTimeUI();
  resetCamera();
  markInvalid(new Set());
  setStatus('Scene reset to initial geometry, keyframes, and start time.');
}

function exportJSON() {
  const payload = {
    format: 'array-deployment-choreographer',
    version: 1,
    duration: state.duration,
    startTime: state.startTime,
    keyframes: cloneKeyframes(state.keyframes),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'array-deployment-keyframes.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus('Timeline exported as JSON.');
}

function validateNumber(value, label, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
  if (value < min || value > max) {
    throw new Error(`${label} must be between ${min} and ${max}.`);
  }
  return value;
}

function validateVector(value, label, limits) {
  if (!Array.isArray(value) || value.length !== 3) {
    throw new Error(`${label} must contain exactly three numbers.`);
  }
  return value.map((component, index) =>
    validateNumber(component, `${label} component ${index + 1}`, limits.min, limits.max),
  );
}

function validateImportedTimeline(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('JSON must describe a timeline object.');
  }
  if (!data.keyframes || typeof data.keyframes !== 'object' || Array.isArray(data.keyframes)) {
    throw new Error('JSON is missing a keyframes object.');
  }

  const duration =
    data.duration === undefined
      ? DURATION
      : validateNumber(data.duration, 'Duration', 1, 60);
  const startTime =
    data.startTime === undefined
      ? START_TIME
      : validateNumber(data.startTime, 'Start time', 0, duration);

  const keyframes = {};
  for (const wingId of WINGS) {
    const frames = data.keyframes[wingId];
    if (!Array.isArray(frames) || frames.length === 0) {
      throw new Error(`Keyframes for ${wingId} are missing or empty.`);
    }

    const normalized = frames.map((frame, index) => {
      if (!frame || typeof frame !== 'object' || Array.isArray(frame)) {
        throw new Error(`${wingId} keyframe ${index + 1} is not an object.`);
      }
      return {
        time: roundTime(validateNumber(frame.time, `${wingId} keyframe ${index + 1} time`, 0, duration)),
        position: validateVector(frame.position, `${wingId} keyframe ${index + 1} position`, LIMITS.position),
        rotation: validateVector(frame.rotation, `${wingId} keyframe ${index + 1} rotation`, LIMITS.rotation),
        scale: validateNumber(frame.scale, `${wingId} keyframe ${index + 1} scale`, LIMITS.scale.min, LIMITS.scale.max),
      };
    });

    normalized.sort((left, right) => left.time - right.time);
    const deduplicated = [];
    for (const frame of normalized) {
      const previous = deduplicated[deduplicated.length - 1];
      if (previous && Math.abs(previous.time - frame.time) < TIME_EPSILON) {
        deduplicated[deduplicated.length - 1] = frame;
      } else {
        deduplicated.push(frame);
      }
    }
    keyframes[wingId] = deduplicated;
  }

  return { duration, startTime, keyframes };
}

async function handleImportFile(event) {
  const input = event.currentTarget;
  const file = input.files && input.files[0];
  if (!file) return;

  try {
    if (file.size > 2_000_000) throw new Error('File is too large.');
    const text = await file.text();
    const parsed = JSON.parse(text);
    const validated = validateImportedTimeline(parsed);

    state.keyframes = validated.keyframes;
    state.duration = validated.duration;
    state.startTime = validated.startTime;
    state.currentTime = validated.startTime;
    setPlaying(false);
    evaluateScene(state.currentTime);
    updateMarkers();
    updateTimeUI();
    const count =
      state.keyframes['wing-left'].length + state.keyframes['wing-right'].length;
    setStatus(`Imported ${count} keyframes from ${file.name}.`);
  } catch (error) {
    setError(`Import failed: ${error instanceof Error ? error.message : 'invalid JSON file'}`);
  } finally {
    input.value = '';
  }
}

function handleWingChange() {
  state.selectedWing = dom.wingSelect.value;
  updateSelectionVisuals();
  syncFields();
  updateReadouts();
  markInvalid(new Set());
  setStatus(`Editing ${state.selectedWing}.`);
}

function handleResize() {
  const width = dom.canvasHost.clientWidth;
  const height = dom.canvasHost.clientHeight;
  if (width === 0 || height === 0) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

buildScene();
updateSelectionVisuals();
evaluateScene(state.currentTime);
updateMarkers();
updateTimeUI();
updatePlayButton();
handleResize();

const resizeObserver = new ResizeObserver(handleResize);
resizeObserver.observe(dom.canvasHost);
window.addEventListener('resize', handleResize);

dom.wingSelect.addEventListener('change', handleWingChange);
dom.form.addEventListener('submit', handleApply);
dom.scrub.addEventListener('input', handleScrub);
dom.scrub.addEventListener('change', handleScrub);
dom.playButton.addEventListener('click', togglePlay);
dom.restartButton.addEventListener('click', restart);
dom.exportButton.addEventListener('click', exportJSON);
dom.importButton.addEventListener('click', () => dom.importFile.click());
dom.importFile.addEventListener('change', handleImportFile);
dom.resetButton.addEventListener('click', resetScene);

for (const def of FIELD_DEFS) {
  const input = queryElement(`#${def.id}`);
  input.addEventListener('input', () => {
    clearError();
    input.removeAttribute('aria-invalid');
  });
  input.addEventListener('focus', () => {
    if (state.playing) setPlaying(false);
  });
}

let lastFrameTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const delta = Math.min((now - lastFrameTime) / 1000, 0.05);
  lastFrameTime = now;

  if (state.playing) {
    const next = state.currentTime + delta;
    if (next >= state.duration) {
      state.currentTime = state.duration;
      setPlaying(false);
    } else {
      state.currentTime = next;
    }
    evaluateScene(state.currentTime);
    updateTimeUI();
  }

  const pulse = 0.62 + Math.sin(now * 0.003) * 0.24;
  for (const wingId of WINGS) {
    wingObjects[wingId].selectionMaterial.opacity = pulse;
  }

  controls.update();
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
