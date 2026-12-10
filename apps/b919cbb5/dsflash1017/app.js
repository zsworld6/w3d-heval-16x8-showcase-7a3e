import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const DURATION = 12;
const START_TIME = 0;
const WING_IDS = ['wing-left', 'wing-right'];

const WING_META = {
  'wing-left': {
    side: -1,
    role: 'port / cryo array',
    accent: '#58d6ff',
    accentRgb: '88, 214, 255',
    panel: 0x0a527d,
    glow: 0x24b9ef,
    frame: 0xb5d3de,
    frameEmissive: 0x1b7ea2,
    grid: 0x03131d,
    tip: 0x7ce9ff,
  },
  'wing-right': {
    side: 1,
    role: 'starboard / solar array',
    accent: '#ffad5b',
    accentRgb: '255, 173, 91',
    panel: 0x9b4a19,
    glow: 0xff9137,
    frame: 0xcaaa72,
    frameEmissive: 0xa76123,
    grid: 0x1b0b04,
    tip: 0xffc17a,
  },
};

const FIELD_LIMITS = {
  position: {
    x: { min: -9, max: 9 },
    y: { min: 0, max: 9 },
    z: { min: -9, max: 9 },
  },
  rotation: { min: -180, max: 180 },
  scale: { min: 0.1, max: 3 },
};

const els = {
  canvas: document.getElementById('scene-canvas'),
  form: document.getElementById('transform-form'),
  formError: document.getElementById('form-error'),
  editStatus: document.getElementById('edit-status'),
  selectedWingLabel: document.getElementById('selected-wing-label'),
  selectedWingRole: document.getElementById('selected-wing-role'),
  wingTabs: Array.from(document.querySelectorAll('.wing-tab')),
  positionInputs: [
    document.getElementById('position-x'),
    document.getElementById('position-y'),
    document.getElementById('position-z'),
  ],
  rotationInputs: [
    document.getElementById('rotation-x'),
    document.getElementById('rotation-y'),
    document.getElementById('rotation-z'),
  ],
  scaleInput: document.getElementById('uniform-scale'),
  applyButton: document.getElementById('apply-transform'),
  resetButton: document.getElementById('reset-scene'),
  sequenceStatus: document.getElementById('sequence-status'),
  currentTime: document.getElementById('current-time'),
  durationTime: document.getElementById('duration-time'),
  playPause: document.getElementById('play-pause'),
  playIcon: document.getElementById('play-icon'),
  playLabel: document.getElementById('play-label'),
  restart: document.getElementById('restart'),
  exportJson: document.getElementById('export-json'),
  importJson: document.getElementById('import-json'),
  importFile: document.getElementById('import-file'),
  timeline: document.getElementById('timeline'),
  timelineFill: document.getElementById('timeline-fill'),
  timelineCursor: document.getElementById('timeline-cursor'),
  timelineTicks: document.getElementById('timeline-ticks'),
  keyMarkers: document.getElementById('key-markers'),
  rangeShell: document.getElementById('range-shell'),
  toast: document.getElementById('toast'),
};

const positionFieldDefs = els.positionInputs.map((input, index) => ({
  input,
  axis: ['x', 'y', 'z'][index],
  label: `Position ${['X', 'Y', 'Z'][index]}`,
  min: FIELD_LIMITS.position[['x', 'y', 'z'][index]].min,
  max: FIELD_LIMITS.position[['x', 'y', 'z'][index]].max,
}));

const rotationFieldDefs = els.rotationInputs.map((input, index) => ({
  input,
  axis: ['x', 'y', 'z'][index],
  label: `Rotation ${['X', 'Y', 'Z'][index]}`,
  min: FIELD_LIMITS.rotation.min,
  max: FIELD_LIMITS.rotation.max,
}));

const allFieldDefs = [
  ...positionFieldDefs,
  ...rotationFieldDefs,
  {
    input: els.scaleInput,
    label: 'Uniform scale',
    min: FIELD_LIMITS.scale.min,
    max: FIELD_LIMITS.scale.max,
  },
];

let keyframes = makeInitialKeyframes();
let selectedWing = 'wing-left';
let currentTime = START_TIME;
let startTime = START_TIME;
let isPlaying = false;
let lastFrameTimestamp = performance.now();
let toastTimer = 0;
let lastMobileLayout = window.innerWidth <= 760;

const roundTo = (value, decimals = 2) => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function mulberry32(seed) {
  let value = seed >>> 0;
  return function random() {
    value += 0x6d2b79f5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function makeInitialKeyframes() {
  const left = [
    {
      time: 0,
      position: [-1.24, 3.05, 0.16],
      rotation: [0, -24, -48],
      scale: 0.54,
    },
    {
      time: 4,
      position: [-1.33, 3.05, 0.07],
      rotation: [0, -10, -19],
      scale: 0.75,
    },
    {
      time: 8,
      position: [-1.42, 3.05, 0],
      rotation: [0, 0, 0],
      scale: 1,
    },
    {
      time: 12,
      position: [-1.42, 3.05, 0],
      rotation: [0, 0, 0],
      scale: 1,
    },
  ];

  const right = left.map((frame) => ({
    time: frame.time,
    position: [-frame.position[0], frame.position[1], frame.position[2]],
    rotation: [frame.rotation[0], -frame.rotation[1], -frame.rotation[2]],
    scale: frame.scale,
  }));

  return {
    'wing-left': cloneFrames(left),
    'wing-right': cloneFrames(right),
  };
}

function cloneFrames(frames) {
  return frames.map((frame) => ({
    time: frame.time,
    position: [...frame.position],
    rotation: [...frame.rotation],
    scale: frame.scale,
  }));
}

function cloneKeyframes(source) {
  return Object.fromEntries(WING_IDS.map((id) => [id, cloneFrames(source[id])]));
}

function formatTime(seconds) {
  const totalHundredths = Math.round(seconds * 100);
  const minutes = Math.floor(totalHundredths / 6000);
  const wholeSeconds = Math.floor((totalHundredths % 6000) / 100);
  const hundredths = totalHundredths % 100;
  return `${String(minutes).padStart(2, '0')}:${String(wholeSeconds).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function sampleWing(id, time) {
  const frames = keyframes[id];

  if (time <= frames[0].time) {
    return transformFromFrame(frames[0]);
  }

  const finalFrame = frames[frames.length - 1];
  if (time >= finalFrame.time) {
    return transformFromFrame(finalFrame);
  }

  for (let index = 0; index < frames.length - 1; index += 1) {
    const first = frames[index];
    const second = frames[index + 1];
    if (time >= first.time && time <= second.time) {
      const span = second.time - first.time;
      const mix = span === 0 ? 0 : (time - first.time) / span;
      return {
        position: first.position.map((value, axis) => value + (second.position[axis] - value) * mix),
        rotation: first.rotation.map((value, axis) => value + (second.rotation[axis] - value) * mix),
        scale: first.scale + (second.scale - first.scale) * mix,
      };
    }
  }

  return transformFromFrame(finalFrame);
}

function transformFromFrame(frame) {
  return {
    position: [...frame.position],
    rotation: [...frame.rotation],
    scale: frame.scale,
  };
}

function applyTransformToWing(id, transform) {
  const wing = wings[id];
  wing.position.set(transform.position[0], transform.position[1], transform.position[2]);
  wing.rotation.set(
    THREE.MathUtils.degToRad(transform.rotation[0]),
    THREE.MathUtils.degToRad(transform.rotation[1]),
    THREE.MathUtils.degToRad(transform.rotation[2]),
  );
  wing.scale.setScalar(transform.scale);
}

function evaluateTimeline({ updateFields = true } = {}) {
  WING_IDS.forEach((id) => {
    applyTransformToWing(id, sampleWing(id, currentTime));
  });

  if (updateFields) {
    updateFieldsFromSelectedWing();
  }

  updateTimelineUI();
}

function updateFieldsFromSelectedWing() {
  const transform = sampleWing(selectedWing, currentTime);
  els.positionInputs.forEach((input, index) => {
    input.value = transform.position[index].toFixed(2);
  });
  els.rotationInputs.forEach((input, index) => {
    input.value = transform.rotation[index].toFixed(1);
  });
  els.scaleInput.value = transform.scale.toFixed(3);
}

function updateTimelineUI() {
  const progress = clamp(currentTime / DURATION, 0, 1) * 100;
  els.currentTime.textContent = formatTime(currentTime);
  els.timeline.value = currentTime.toFixed(2);
  els.timeline.setAttribute('aria-valuetext', `${currentTime.toFixed(2)} seconds`);
  els.timelineFill.style.width = `${progress}%`;
  els.timelineCursor.style.left = `${progress}%`;
}

function renderKeyMarkers() {
  const fragment = document.createDocumentFragment();

  WING_IDS.forEach((id) => {
    const lane = id === 'wing-left' ? 'left' : 'right';
    keyframes[id].forEach((frame) => {
      const marker = document.createElement('span');
      marker.className = `key-marker marker-${lane}`;
      marker.style.left = `${(frame.time / DURATION) * 100}%`;
      marker.title = `${id} keyframe at ${formatTime(frame.time)}`;
      fragment.appendChild(marker);
    });
  });

  els.keyMarkers.replaceChildren(fragment);
}

function buildTimelineTicks() {
  const fragment = document.createDocumentFragment();
  for (let time = 0; time <= DURATION; time += 2) {
    const tick = document.createElement('span');
    tick.className = 'timeline-tick';
    tick.style.left = `${(time / DURATION) * 100}%`;
    tick.textContent = `${time}s`;
    fragment.appendChild(tick);
  }
  els.timelineTicks.replaceChildren(fragment);
}

function selectWing(id, { announce = true } = {}) {
  if (!WING_IDS.includes(id)) return;

  selectedWing = id;
  const meta = WING_META[id];
  document.documentElement.style.setProperty('--accent', meta.accent);
  document.documentElement.style.setProperty('--accent-rgb', meta.accentRgb);
  els.selectedWingLabel.textContent = id;
  els.selectedWingRole.textContent = meta.role;

  els.wingTabs.forEach((tab) => {
    const isActive = tab.dataset.wing === id;
    tab.classList.toggle('is-active', isActive);
    tab.setAttribute('aria-pressed', String(isActive));
  });

  updateWingSelectionVisuals();
  updateFieldsFromSelectedWing();

  if (announce) {
    setSequenceStatus('WING SELECT');
  }
}

function updateWingSelectionVisuals() {
  WING_IDS.forEach((id) => {
    const isActive = id === selectedWing;
    const data = wings[id].userData;
    data.frameMaterial.emissiveIntensity = isActive ? 0.24 : 0.035;
    data.panelMaterial.emissiveIntensity = isActive ? 0.48 : 0.2;
    data.selectionRings.forEach((ring) => {
      ring.visible = isActive;
    });
  });
}

function setSequenceStatus(label) {
  els.sequenceStatus.textContent = label;
}

function setPlaying(nextPlaying) {
  if (nextPlaying && currentTime >= DURATION - 0.0001) {
    currentTime = startTime;
  }

  isPlaying = nextPlaying;
  els.playPause.setAttribute('aria-pressed', String(isPlaying));
  els.playIcon.textContent = isPlaying ? '❚❚' : '▶';
  els.playLabel.textContent = isPlaying ? 'Pause' : 'Play';
  lastFrameTimestamp = performance.now();

  if (isPlaying) {
    setSequenceStatus('REHEARSING');
  } else {
    setSequenceStatus('PAUSED');
  }

  evaluateTimeline();
}

function showToast(message, { error = false } = {}) {
  window.clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.toggle('is-error', error);
  els.toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => {
    els.toast.classList.remove('is-visible');
  }, 2600);
}

function clearFieldErrors() {
  allFieldDefs.forEach(({ input }) => input.classList.remove('is-invalid'));
}

function showFormError(message, field = null) {
  clearFieldErrors();
  els.formError.textContent = message;
  els.formError.hidden = false;
  setSequenceStatus('INPUT HOLD');

  if (field) {
    field.classList.add('is-invalid');
    field.focus();
    if (typeof field.select === 'function') field.select();
  }
}

function clearFormError() {
  clearFieldErrors();
  els.formError.textContent = '';
  els.formError.hidden = true;
}

function readTransformFromFields() {
  const values = [];

  for (const definition of allFieldDefs) {
    const { input, label, min, max } = definition;
    const rawValue = input.value.trim();

    if (rawValue === '' || input.validity.badInput) {
      showFormError(`${label} is required and must be a valid number.`, input);
      return null;
    }

    const value = Number(rawValue);
    if (!Number.isFinite(value)) {
      showFormError(`${label} must be a finite number.`, input);
      return null;
    }

    if (value < min || value > max) {
      showFormError(`${label} must be between ${min} and ${max}.`, input);
      return null;
    }

    values.push(value);
  }

  return {
    position: values.slice(0, 3),
    rotation: values.slice(3, 6),
    scale: values[6],
  };
}

function handleApplyTransform(event) {
  event.preventDefault();
  const transform = readTransformFromFields();
  if (!transform) return;

  setPlaying(false);
  currentTime = roundTo(currentTime, 2);

  const frame = {
    time: currentTime,
    position: transform.position.map((value) => roundTo(value, 4)),
    rotation: transform.rotation.map((value) => roundTo(value, 4)),
    scale: roundTo(transform.scale, 4),
  };

  const frames = keyframes[selectedWing];
  const existingIndex = frames.findIndex((candidate) => Math.abs(candidate.time - frame.time) < 0.0001);

  if (existingIndex >= 0) {
    frames[existingIndex] = frame;
  } else {
    frames.push(frame);
    frames.sort((first, second) => first.time - second.time);
  }

  clearFormError();
  evaluateTimeline();
  renderKeyMarkers();
  setSequenceStatus('KEY CAPTURED');
  showToast(`${selectedWing} keyframe captured at ${formatTime(currentTime)}.`);
}

function handleScrub() {
  currentTime = Number(els.timeline.value);
  if (isPlaying) {
    isPlaying = false;
    els.playPause.setAttribute('aria-pressed', 'false');
    els.playIcon.textContent = '▶';
    els.playLabel.textContent = 'Play';
  }

  evaluateTimeline();
  setSequenceStatus('TIMELINE SCRUB');
}

function handleRestart() {
  if (isPlaying) {
    setPlaying(false);
  }

  currentTime = startTime;
  clearFormError();
  evaluateTimeline();
  setSequenceStatus('RESTARTED');
  showToast(`Restarted at ${formatTime(startTime)}. Keyframe edits were preserved.`);
}

function handleResetScene() {
  if (isPlaying) {
    isPlaying = false;
  }

  keyframes = makeInitialKeyframes();
  selectedWing = 'wing-left';
  startTime = START_TIME;
  currentTime = startTime;
  els.playPause.setAttribute('aria-pressed', 'false');
  els.playIcon.textContent = '▶';
  els.playLabel.textContent = 'Play';
  clearFormError();
  selectWing('wing-left', { announce: false });
  evaluateTimeline();
  renderKeyMarkers();
  frameCamera({ reset: true });
  setSequenceStatus('SCENE RESET');
  showToast('Scene, keyframes, selection, and start time restored.');
}

function serializeTimeline() {
  return {
    format: 'array-deployment-choreographer',
    version: 1,
    duration: DURATION,
    startTime,
    currentTime: roundTo(currentTime, 2),
    selectedWing,
    wings: Object.fromEntries(
      WING_IDS.map((id) => [
        id,
        keyframes[id].map((frame) => ({
          time: roundTo(frame.time, 2),
          position: frame.position.map((value) => roundTo(value, 3)),
          rotation: frame.rotation.map((value) => roundTo(value, 3)),
          scale: roundTo(frame.scale, 4),
        })),
      ]),
    ),
  };
}

function handleExportJson() {
  const payload = serializeTimeline();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'array-deployment-choreographer.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  setSequenceStatus('TIMELINE EXPORTED');
  showToast(`Exported ${WING_IDS.reduce((total, id) => total + keyframes[id].length, 0)} keyframes as JSON.`);
}

function assertFiniteRange(value, min, max, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
  if (value < min || value > max) {
    throw new Error(`${label} must be between ${min} and ${max}.`);
  }
}

function parseImportedTimeline(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('The JSON root must be an object.');
  }

  if (data.format !== 'array-deployment-choreographer') {
    throw new Error('This file is not an Array Deployment Choreographer timeline.');
  }

  if (data.duration !== undefined && data.duration !== DURATION) {
    throw new Error(`Timeline duration must be ${DURATION} seconds.`);
  }

  if (!data.wings || typeof data.wings !== 'object' || Array.isArray(data.wings)) {
    throw new Error('The imported timeline is missing its wings object.');
  }

  const importedWings = {};

  WING_IDS.forEach((id) => {
    const frames = data.wings[id];
    if (!Array.isArray(frames) || frames.length === 0) {
      throw new Error(`${id} must contain at least one keyframe.`);
    }

    const seenTimes = new Set();
    importedWings[id] = frames.map((frame, index) => {
      if (!frame || typeof frame !== 'object' || Array.isArray(frame)) {
        throw new Error(`${id} keyframe ${index + 1} must be an object.`);
      }

      assertFiniteRange(frame.time, 0, DURATION, `${id} keyframe ${index + 1} time`);
      const time = roundTo(frame.time, 2);
      if (seenTimes.has(time)) {
        throw new Error(`${id} has more than one keyframe at ${time.toFixed(2)} seconds.`);
      }
      seenTimes.add(time);

      if (!Array.isArray(frame.position) || frame.position.length !== 3) {
        throw new Error(`${id} keyframe ${index + 1} position must contain three numbers.`);
      }
      if (!Array.isArray(frame.rotation) || frame.rotation.length !== 3) {
        throw new Error(`${id} keyframe ${index + 1} rotation must contain three numbers.`);
      }

      frame.position.forEach((value, axis) => {
        const axisName = ['x', 'y', 'z'][axis];
        const limits = FIELD_LIMITS.position[axisName];
        assertFiniteRange(value, limits.min, limits.max, `${id} keyframe ${index + 1} position ${axisName.toUpperCase()}`);
      });
      frame.rotation.forEach((value, axis) => {
        assertFiniteRange(
          value,
          FIELD_LIMITS.rotation.min,
          FIELD_LIMITS.rotation.max,
          `${id} keyframe ${index + 1} rotation ${['X', 'Y', 'Z'][axis]}`,
        );
      });
      assertFiniteRange(
        frame.scale,
        FIELD_LIMITS.scale.min,
        FIELD_LIMITS.scale.max,
        `${id} keyframe ${index + 1} scale`,
      );

      return {
        time,
        position: frame.position.map((value) => roundTo(value, 4)),
        rotation: frame.rotation.map((value) => roundTo(value, 4)),
        scale: roundTo(frame.scale, 4),
      };
    });

    importedWings[id].sort((first, second) => first.time - second.time);
  });

  const importedSelection = WING_IDS.includes(data.selectedWing) ? data.selectedWing : selectedWing;
  const importedStart = data.startTime === undefined ? START_TIME : data.startTime;
  assertFiniteRange(importedStart, 0, DURATION, 'Start time');
  const importedCurrent = data.currentTime === undefined ? importedStart : data.currentTime;
  assertFiniteRange(importedCurrent, 0, DURATION, 'Current time');

  return {
    wings: importedWings,
    selectedWing: importedSelection,
    startTime: roundTo(importedStart, 2),
    currentTime: roundTo(importedCurrent, 2),
  };
}

async function handleImportFile(event) {
  const [file] = event.target.files ?? [];
  if (!file) return;

  try {
    const text = await file.text();
    const imported = parseImportedTimeline(text);

    keyframes = imported.wings;
    selectedWing = imported.selectedWing;
    startTime = imported.startTime;
    currentTime = imported.currentTime;
    isPlaying = false;
    els.playPause.setAttribute('aria-pressed', 'false');
    els.playIcon.textContent = '▶';
    els.playLabel.textContent = 'Play';
    clearFormError();
    selectWing(selectedWing, { announce: false });
    evaluateTimeline();
    renderKeyMarkers();
    setSequenceStatus('TIMELINE IMPORTED');
    showToast(`Imported ${WING_IDS.reduce((total, id) => total + keyframes[id].length, 0)} keyframes from ${file.name}.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown import error.';
    showFormError(`Import failed: ${message}`, null);
    setSequenceStatus('IMPORT HELD');
    showToast('Import rejected. Current timeline was not changed.', { error: true });
  } finally {
    els.importFile.value = '';
  }
}

function handleGlobalKeydown(event) {
  const target = event.target;
  const isInteractiveTarget =
    target instanceof HTMLElement &&
    (target.matches('input, button, select, textarea, a') || target.isContentEditable);

  if (isInteractiveTarget) return;

  if (event.code === 'Space') {
    event.preventDefault();
    setPlaying(!isPlaying);
    return;
  }

  if (event.altKey && event.key.toLowerCase() === 'r') {
    event.preventDefault();
    handleResetScene();
    return;
  }

  if (!event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'r') {
    event.preventDefault();
    handleRestart();
    return;
  }

  if (event.key === '1') {
    selectWing('wing-left');
  } else if (event.key === '2') {
    selectWing('wing-right');
  }
}

const renderer = new THREE.WebGLRenderer({
  canvas: els.canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050810);
scene.fog = new THREE.FogExp2(0x050810, 0.018);

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 140);

const controls = new OrbitControls(camera, els.canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.rotateSpeed = 0.55;
controls.zoomSpeed = 0.75;
controls.panSpeed = 0.65;
controls.minDistance = 7;
controls.maxDistance = 48;
controls.minPolarAngle = 0.16;
controls.maxPolarAngle = Math.PI * 0.485;
controls.screenSpacePanning = false;

const pmremGenerator = new THREE.PMREMGenerator(renderer);
const environmentTarget = pmremGenerator.fromScene(new RoomEnvironment(renderer), 0.04);
scene.environment = environmentTarget.texture;
pmremGenerator.dispose();

const hemisphereLight = new THREE.HemisphereLight(0x9bd7ff, 0x050a10, 1.55);
scene.add(hemisphereLight);

const ambientLight = new THREE.AmbientLight(0x33516a, 0.45);
scene.add(ambientLight);

const keyLight = new THREE.DirectionalLight(0xc7edff, 3.15);
keyLight.position.set(8, 13, 7);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -13;
keyLight.shadow.camera.right = 13;
keyLight.shadow.camera.top = 13;
keyLight.shadow.camera.bottom = -3;
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 40;
keyLight.shadow.bias = -0.0004;
keyLight.shadow.normalBias = 0.02;
scene.add(keyLight);

const rimLight = new THREE.PointLight(0xff8e43, 58, 28, 2);
rimLight.position.set(-8, 6.2, -7);
scene.add(rimLight);

const fillLight = new THREE.PointLight(0x2c9bd4, 52, 30, 2);
fillLight.position.set(8, 4.5, 6);
scene.add(fillLight);

const topLight = new THREE.SpotLight(0xa8dcff, 105, 34, 0.52, 0.62, 1.35);
topLight.position.set(0.5, 16, 3);
topLight.target.position.set(0, 2.5, 0);
scene.add(topLight);
scene.add(topLight.target);

function makeStandardMaterial(parameters) {
  return new THREE.MeshStandardMaterial({
    envMapIntensity: 0.8,
    ...parameters,
  });
}

function markShadows(object) {
  object.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return object;
}

function createGround() {
  const groundMaterial = makeStandardMaterial({
    color: 0x050a10,
    roughness: 0.9,
    metalness: 0.12,
    envMapIntensity: 0.25,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.018;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(90, 90, 0x1a4053, 0x0a1a24);
  grid.position.y = 0.001;
  grid.material.transparent = true;
  grid.material.opacity = 0.17;
  grid.material.depthWrite = false;
  scene.add(grid);

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0x2c7894,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  [
    [2.92, 2.95, 0.28],
    [3.2, 3.21, 0.18],
    [4.55, 4.57, 0.14],
    [7.2, 7.22, 0.09],
  ].forEach(([inner, outer, opacity]) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 160), ringMaterial.clone());
    ring.material.opacity = opacity;
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.006;
    scene.add(ring);
  });

  const tickMaterial = new THREE.MeshBasicMaterial({
    color: 0x57a9c5,
    transparent: true,
    opacity: 0.42,
  });
  const tickGeometry = new THREE.BoxGeometry(0.018, 0.008, 0.22);
  const ticks = new THREE.Group();
  for (let index = 0; index < 48; index += 1) {
    const angle = (index / 48) * Math.PI * 2;
    const radius = index % 4 === 0 ? 4.34 : 4.58;
    const tick = new THREE.Mesh(tickGeometry, tickMaterial);
    tick.position.set(Math.cos(angle) * radius, 0.01, Math.sin(angle) * radius);
    tick.rotation.y = -angle;
    ticks.add(tick);
  }
  scene.add(ticks);

  const starRandom = mulberry32(918273);
  const starPositions = [];
  for (let index = 0; index < 380; index += 1) {
    const angle = starRandom() * Math.PI * 2;
    const radius = 30 + starRandom() * 35;
    const height = 2 + starRandom() * 35;
    starPositions.push(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  const starMaterial = new THREE.PointsMaterial({
    color: 0x91c8df,
    size: 0.075,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    fog: false,
    sizeAttenuation: true,
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  scene.add(stars);
}

function createPedestal() {
  const pedestal = new THREE.Group();
  pedestal.name = 'fixed-pedestal';

  const darkMetal = makeStandardMaterial({ color: 0x101a24, metalness: 0.92, roughness: 0.28 });
  const midMetal = makeStandardMaterial({ color: 0x263642, metalness: 0.86, roughness: 0.22 });
  const rimMaterial = makeStandardMaterial({
    color: 0x0b2230,
    emissive: 0x32bce4,
    emissiveIntensity: 1.3,
    metalness: 0.58,
    roughness: 0.3,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.12, 2.46, 0.42, 72), darkMetal);
  base.position.y = 0.21;
  pedestal.add(base);

  const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(1.78, 1.95, 0.13, 72), midMetal);
  baseRing.position.y = 0.48;
  pedestal.add(baseRing);

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 1.18, 48), darkMetal);
  column.position.y = 1.11;
  pedestal.add(column);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.94, 0.72, 0.18, 48), midMetal);
  collar.position.y = 1.77;
  pedestal.add(collar);

  const adapter = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.7, 0.34, 36), darkMetal);
  adapter.position.y = 2.02;
  pedestal.add(adapter);

  const lightRing = new THREE.Mesh(new THREE.TorusGeometry(1.84, 0.025, 8, 96), rimMaterial);
  lightRing.rotation.x = Math.PI / 2;
  lightRing.position.y = 0.56;
  pedestal.add(lightRing);

  const lowerRing = new THREE.Mesh(new THREE.TorusGeometry(2.31, 0.018, 8, 96), rimMaterial.clone());
  lowerRing.material.emissiveIntensity = 0.55;
  lowerRing.rotation.x = Math.PI / 2;
  lowerRing.position.y = 0.02;
  pedestal.add(lowerRing);

  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.08, 0.05), midMetal);
    rib.position.set(Math.cos(angle) * 0.665, 1.12, Math.sin(angle) * 0.665);
    rib.rotation.y = -angle;
    pedestal.add(rib);
  }

  markShadows(pedestal);
  scene.add(pedestal);
}

function createCylinderBetween(start, end, radius, material, radialSegments = 8) {
  const direction = new THREE.Vector3().subVectors(end, start);
  const length = direction.length();
  const geometry = new THREE.CylinderGeometry(radius, radius, length, radialSegments);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return mesh;
}

function createSatellite() {
  const satellite = new THREE.Group();
  satellite.name = 'satellite-bus';
  satellite.position.y = 3.05;

  const bodyMaterial = makeStandardMaterial({ color: 0x182633, metalness: 0.82, roughness: 0.26 });
  const panelMaterial = makeStandardMaterial({ color: 0x263744, metalness: 0.78, roughness: 0.32 });
  const goldMaterial = makeStandardMaterial({
    color: 0xb27c3c,
    emissive: 0x2a1706,
    emissiveIntensity: 0.18,
    metalness: 0.94,
    roughness: 0.23,
  });
  const silverMaterial = makeStandardMaterial({ color: 0xb8d4de, metalness: 0.96, roughness: 0.18 });
  const darkMaterial = makeStandardMaterial({ color: 0x080f15, metalness: 0.7, roughness: 0.4 });
  const cyanMaterial = makeStandardMaterial({
    color: 0x0e8fb7,
    emissive: 0x42d9ff,
    emissiveIntensity: 2.2,
    metalness: 0.35,
    roughness: 0.22,
  });
  const amberMaterial = makeStandardMaterial({
    color: 0xb96324,
    emissive: 0xff9b42,
    emissiveIntensity: 1.8,
    metalness: 0.35,
    roughness: 0.24,
  });

  const bodyGeometry = new THREE.BoxGeometry(2.26, 1.55, 1.44);
  const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
  satellite.add(body);

  const bodyEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(bodyGeometry),
    new THREE.LineBasicMaterial({ color: 0x78a9bd, transparent: true, opacity: 0.28 }),
  );
  body.add(bodyEdges);

  const sideFoilGeometry = new THREE.BoxGeometry(0.055, 1.2, 0.94);
  const leftFoil = new THREE.Mesh(sideFoilGeometry, goldMaterial);
  leftFoil.position.set(-1.155, 0.02, 0);
  satellite.add(leftFoil);
  const rightFoil = leftFoil.clone();
  rightFoil.position.x = 1.155;
  satellite.add(rightFoil);

  const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.82, 0.035), panelMaterial);
  frontPanel.position.set(0, 0.06, 0.737);
  satellite.add(frontPanel);

  const frontStrip = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.035, 0.022), cyanMaterial);
  frontStrip.position.set(0, 0.36, 0.762);
  satellite.add(frontStrip);

  const goldStrip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.27, 0.03), goldMaterial);
  goldStrip.position.set(-0.24, -0.22, 0.76);
  satellite.add(goldStrip);

  const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.53, 0.66, 0.18, 32), silverMaterial);
  topCap.position.y = 0.86;
  satellite.add(topCap);

  const topPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.055, 40), darkMaterial);
  topPlate.position.y = 0.975;
  satellite.add(topPlate);

  const bottomAdapter = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.5, 0.28, 28), darkMaterial);
  bottomAdapter.position.y = -0.88;
  satellite.add(bottomAdapter);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.58, 12), silverMaterial);
  mast.position.y = 1.28;
  satellite.add(mast);

  const dishPoints = [];
  for (let index = 0; index <= 10; index += 1) {
    const t = index / 10;
    dishPoints.push(new THREE.Vector2(0.045 + t * 0.47, Math.pow(t, 1.7) * 0.18));
  }
  const dish = new THREE.Mesh(
    new THREE.LatheGeometry(dishPoints, 42),
    new THREE.MeshStandardMaterial({
      color: 0xb7d0d9,
      metalness: 0.97,
      roughness: 0.16,
      side: THREE.DoubleSide,
      envMapIntensity: 1,
    }),
  );
  dish.position.y = 1.47;
  satellite.add(dish);

  const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.32, 8), silverMaterial);
  feed.position.y = 1.63;
  satellite.add(feed);
  const feedTip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), amberMaterial);
  feedTip.position.y = 1.8;
  satellite.add(feedTip);

  const antennaStartLeft = new THREE.Vector3(-0.75, 0.92, -0.42);
  const antennaEndLeft = new THREE.Vector3(-0.28, 1.45, -0.1);
  const antennaStartRight = new THREE.Vector3(0.75, 0.92, -0.42);
  const antennaEndRight = new THREE.Vector3(0.28, 1.45, -0.1);
  satellite.add(createCylinderBetween(antennaStartLeft, antennaEndLeft, 0.013, silverMaterial, 6));
  satellite.add(createCylinderBetween(antennaStartRight, antennaEndRight, 0.013, silverMaterial, 6));

  for (const x of [-0.83, 0.83]) {
    for (const z of [-0.47, 0.47]) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.145, 0.2, 14), darkMaterial);
      nozzle.position.set(x, -0.86, z);
      satellite.add(nozzle);
    }
  }

  const lensHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 24), darkMaterial);
  lensHousing.rotation.x = Math.PI / 2;
  lensHousing.position.set(0.25, -0.1, 0.78);
  satellite.add(lensHousing);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.015, 24), cyanMaterial);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0.25, -0.1, 0.847);
  satellite.add(lens);

  const statusLightGeometry = new THREE.SphereGeometry(0.028, 10, 8);
  [
    [-0.82, 0.26, 0.754, amberMaterial],
    [-0.72, 0.26, 0.754, cyanMaterial],
    [0.82, -0.42, 0.754, cyanMaterial],
  ].forEach(([x, y, z, material]) => {
    const light = new THREE.Mesh(statusLightGeometry, material);
    light.position.set(x, y, z);
    satellite.add(light);
  });

  markShadows(satellite);
  scene.add(satellite);
}

function makePanelGridGeometry(width, height, columns, rows) {
  const positions = [];
  const halfWidth = width / 2;
  const halfHeight = height / 2;

  for (let column = 0; column <= columns; column += 1) {
    const x = -halfWidth + (width * column) / columns;
    positions.push(x, -halfHeight, 0, x, halfHeight, 0);
  }

  for (let row = 0; row <= rows; row += 1) {
    const y = -halfHeight + (height * row) / rows;
    positions.push(-halfWidth, y, 0, halfWidth, y, 0);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

function createWing(id) {
  const meta = WING_META[id];
  const side = meta.side;
  const wing = new THREE.Group();
  wing.name = id;

  const frameMaterial = makeStandardMaterial({
    color: meta.frame,
    emissive: meta.frameEmissive,
    emissiveIntensity: 0.035,
    metalness: 0.86,
    roughness: 0.27,
  });
  const panelMaterial = makeStandardMaterial({
    color: meta.panel,
    emissive: meta.glow,
    emissiveIntensity: 0.2,
    metalness: 0.52,
    roughness: 0.25,
    envMapIntensity: 1.05,
  });
  const darkMaterial = makeStandardMaterial({ color: 0x0a1118, metalness: 0.72, roughness: 0.36 });
  const gridMaterial = new THREE.LineBasicMaterial({
    color: meta.grid,
    transparent: true,
    opacity: 0.72,
  });
  const edgeMaterial = new THREE.LineBasicMaterial({
    color: 0xd4f3ff,
    transparent: true,
    opacity: 0.14,
  });
  const tipMaterial = makeStandardMaterial({
    color: meta.tip,
    emissive: meta.glow,
    emissiveIntensity: 2.1,
    metalness: 0.36,
    roughness: 0.2,
  });

  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.64, 24), frameMaterial);
  wing.add(hinge);

  const hingeCapGeometry = new THREE.CylinderGeometry(0.215, 0.215, 0.07, 24);
  for (const y of [-0.32, 0.32]) {
    const cap = new THREE.Mesh(hingeCapGeometry, darkMaterial);
    cap.position.y = y;
    wing.add(cap);
  }

  const hingeBandGeometry = new THREE.TorusGeometry(0.195, 0.018, 7, 32);
  for (const y of [-0.18, 0.18]) {
    const band = new THREE.Mesh(hingeBandGeometry, frameMaterial);
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    wing.add(band);
  }

  const moduleCount = 4;
  const moduleWidth = 0.83;
  const moduleGap = 0.06;
  const moduleHeight = 1.18;
  const moduleStart = 0.72;
  const arrayLength = moduleCount * moduleWidth + (moduleCount - 1) * moduleGap;
  const arrayCenter = moduleStart + arrayLength / 2;

  const boom = new THREE.Mesh(new THREE.BoxGeometry(arrayLength + 0.42, 0.075, 0.11), frameMaterial);
  boom.position.x = side * (moduleStart + arrayLength / 2 - 0.15);
  wing.add(boom);

  for (let index = 0; index < moduleCount; index += 1) {
    const centerX = side * (moduleStart + index * (moduleWidth + moduleGap) + moduleWidth / 2);

    const frameGeometry = new THREE.BoxGeometry(moduleWidth, moduleHeight, 0.075);
    const frame = new THREE.Mesh(frameGeometry, frameMaterial);
    frame.position.x = centerX;
    wing.add(frame);

    const frameEdges = new THREE.LineSegments(new THREE.EdgesGeometry(frameGeometry), edgeMaterial);
    frame.add(frameEdges);

    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(moduleWidth - 0.075, moduleHeight - 0.09, 0.052),
      panelMaterial,
    );
    panel.position.set(centerX, 0, 0.055);
    wing.add(panel);

    const grid = new THREE.LineSegments(makePanelGridGeometry(moduleWidth - 0.13, moduleHeight - 0.14, 4, 3), gridMaterial);
    grid.position.set(centerX, 0, 0.087);
    wing.add(grid);
  }

  const railLength = arrayLength + 0.28;
  for (const y of [-0.665, 0.665]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(railLength, 0.035, 0.095), frameMaterial);
    rail.position.set(side * arrayCenter, y, 0);
    wing.add(rail);
  }

  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.08, moduleHeight + 0.08, 0.11), tipMaterial);
  tip.position.x = side * (moduleStart + arrayLength + 0.045);
  wing.add(tip);

  const wingRoot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.27, 0.18), darkMaterial);
  wingRoot.position.x = side * 0.29;
  wing.add(wingRoot);

  const selectionRings = [];
  const ringGeometry = new THREE.TorusGeometry(0.36, 0.018, 8, 48);
  for (const y of [-0.42, 0.42]) {
    const ring = new THREE.Mesh(
      ringGeometry,
      new THREE.MeshBasicMaterial({
        color: meta.accent,
        transparent: true,
        opacity: 0.95,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    ring.visible = false;
    selectionRings.push(ring);
    wing.add(ring);
  }

  wing.userData = {
    id,
    frameMaterial,
    panelMaterial,
    selectionRings,
  };

  markShadows(wing);
  selectionRings.forEach((ring) => {
    ring.castShadow = false;
    ring.receiveShadow = false;
  });
  scene.add(wing);
  return wing;
}

createGround();
createPedestal();
createSatellite();
const wings = {
  'wing-left': createWing('wing-left'),
  'wing-right': createWing('wing-right'),
};

function frameCamera({ reset = true } = {}) {
  const isMobile = window.innerWidth <= 760;
  camera.fov = isMobile ? 55 : 40;
  camera.aspect = window.innerWidth / window.innerHeight;

  const target = isMobile ? new THREE.Vector3(0, 4.3, 0) : new THREE.Vector3(-0.35, 3.15, 0);
  const distance = isMobile ? 27.5 : 17.5;
  const direction = new THREE.Vector3(0.56, 0.35, 0.75).normalize();

  if (reset) {
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(direction, distance);
  }

  camera.updateProjectionMatrix();
  controls.update();
}

function handleResize() {
  const isMobile = window.innerWidth <= 760;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;

  if (isMobile !== lastMobileLayout) {
    lastMobileLayout = isMobile;
    frameCamera({ reset: true });
  } else {
    camera.updateProjectionMatrix();
  }
}

function animate(timestamp) {
  if (isPlaying) {
    const delta = Math.min((timestamp - lastFrameTimestamp) / 1000, 0.5);
    lastFrameTimestamp = timestamp;
    currentTime = Math.min(DURATION, currentTime + delta);
    evaluateTimeline();

    if (currentTime >= DURATION) {
      isPlaying = false;
      els.playPause.setAttribute('aria-pressed', 'false');
      els.playIcon.textContent = '▶';
      els.playLabel.textContent = 'Play';
      setSequenceStatus('DEPLOYED');
      showToast('Deployment sequence complete.');
    }
  }

  controls.update();
  renderer.render(scene, camera);
}

els.form.addEventListener('submit', handleApplyTransform);
els.form.addEventListener('input', (event) => {
  if (event.target instanceof HTMLInputElement) {
    event.target.classList.remove('is-invalid');
  }
  if (!els.formError.hidden) clearFormError();
});

els.wingTabs.forEach((tab) => {
  tab.addEventListener('click', () => selectWing(tab.dataset.wing));
});

els.playPause.addEventListener('click', () => setPlaying(!isPlaying));
els.restart.addEventListener('click', handleRestart);
els.resetButton.addEventListener('click', handleResetScene);
els.exportJson.addEventListener('click', handleExportJson);
els.importJson.addEventListener('click', () => els.importFile.click());
els.importFile.addEventListener('change', handleImportFile);
els.timeline.addEventListener('input', handleScrub);
window.addEventListener('resize', handleResize);
document.addEventListener('keydown', handleGlobalKeydown);

els.timeline.max = String(DURATION);
els.durationTime.textContent = formatTime(DURATION);
buildTimelineTicks();
renderKeyMarkers();
selectWing('wing-left', { announce: false });
evaluateTimeline();
frameCamera({ reset: true });
setSequenceStatus('STANDBY');
renderer.setAnimationLoop(animate);
