import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const DURATION = 12;
const WING_IDS = ['wing-left', 'wing-right'];
const LIMITS = {
  position: { x: [-12, 12], y: [-8, 8], z: [-12, 12] },
  rotation: { x: [-180, 180], y: [-180, 180], z: [-180, 180] },
  scale: [0.25, 3],
};

const dom = {
  canvas: document.querySelector('#scene-canvas'),
  container: document.querySelector('#scene-container'),
  loading: document.querySelector('#scene-loading'),
  apply: document.querySelector('#apply-button'),
  error: document.querySelector('#form-error'),
  scale: document.querySelector('#scale'),
  currentTime: document.querySelector('#current-time'),
  keyframeTime: document.querySelector('#keyframe-time'),
  keyframeStatus: document.querySelector('#keyframe-status'),
  selectedName: document.querySelector('#scene-selected-name'),
  selectedId: document.querySelector('#scene-selected-id'),
  objectColor: document.querySelector('.object-color'),
  timeline: document.querySelector('#timeline-tracks'),
  ruler: document.querySelector('#time-ruler'),
  playhead: document.querySelector('#playhead'),
  play: document.querySelector('#play-button'),
  playLabel: document.querySelector('#play-label'),
  playIcon: document.querySelector('#play-icon'),
  restart: document.querySelector('#restart-button'),
  reset: document.querySelector('#reset-button'),
  export: document.querySelector('#export-button'),
  import: document.querySelector('#import-button'),
  importFile: document.querySelector('#import-file'),
  fit: document.querySelector('#fit-button'),
  perspective: document.querySelector('#perspective-button'),
  leftKeyframes: document.querySelector('#left-keyframes'),
  rightKeyframes: document.querySelector('#right-keyframes'),
  sessionStatus: document.querySelector('#session-status'),
  toast: document.querySelector('#toast'),
  toastMessage: document.querySelector('#toast-message'),
  help: document.querySelector('#help-dialog'),
  helpButton: document.querySelector('#help-button'),
};

const inputs = {
  position: Object.fromEntries(['x', 'y', 'z'].map((axis) => [axis, document.querySelector(`#position-${axis}`)])),
  rotation: Object.fromEntries(['x', 'y', 'z'].map((axis) => [axis, document.querySelector(`#rotation-${axis}`)])),
};

function transform(position, rotation, scale = 1) {
  return {
    position: { x: position[0], y: position[1], z: position[2] },
    rotation: { x: rotation[0], y: rotation[1], z: rotation[2] },
    scale,
  };
}

function keyframe(time, value) {
  return { time, ...value };
}

function createInitialKeyframes() {
  return {
    'wing-left': [
      keyframe(0, transform([-1.45, 3.15, 0], [0, 0, -72])),
      keyframe(6, transform([-1.45, 3.15, 0], [0, 0, -30])),
      keyframe(12, transform([-1.45, 3.15, 0], [0, 0, 0])),
    ],
    'wing-right': [
      keyframe(0, transform([1.45, 3.15, 0], [0, 0, 72])),
      keyframe(6, transform([1.45, 3.15, 0], [0, 0, 30])),
      keyframe(12, transform([1.45, 3.15, 0], [0, 0, 0])),
    ],
  };
}

const state = {
  currentTime: 0,
  selectedWing: 'wing-left',
  keyframes: createInitialKeyframes(),
  playing: false,
  poses: {},
};

let renderer;
let scene;
let camera;
let controls;
let modelRoot;
let lastFrameTime = performance.now();
let toastTimeout;
let scrubbing = false;
const wings = {};
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function cloneTransform(value) {
  return transform(
    [value.position.x, value.position.y, value.position.z],
    [value.rotation.x, value.rotation.y, value.rotation.z],
    value.scale,
  );
}

function lerp(start, end, amount) {
  return start + (end - start) * amount;
}

function evaluateTransform(wingId, time) {
  const frames = state.keyframes[wingId];
  if (time <= frames[0].time) return cloneTransform(frames[0]);
  if (time >= frames[frames.length - 1].time) return cloneTransform(frames[frames.length - 1]);

  let upperIndex = 1;
  while (upperIndex < frames.length && frames[upperIndex].time < time) upperIndex += 1;
  const lower = frames[upperIndex - 1];
  const upper = frames[upperIndex];
  const span = upper.time - lower.time;
  const amount = span === 0 ? 0 : (time - lower.time) / span;
  const result = transform([0, 0, 0], [0, 0, 0], 1);

  for (const axis of ['x', 'y', 'z']) {
    result.position[axis] = lerp(lower.position[axis], upper.position[axis], amount);
    result.rotation[axis] = lerp(lower.rotation[axis], upper.rotation[axis], amount);
  }
  result.scale = lerp(lower.scale, upper.scale, amount);
  return result;
}

function applyPose(wingId, value) {
  const wing = wings[wingId].group;
  wing.position.set(value.position.x, value.position.y, value.position.z);
  wing.rotation.set(
    THREE.MathUtils.degToRad(value.rotation.x),
    THREE.MathUtils.degToRad(value.rotation.y),
    THREE.MathUtils.degToRad(value.rotation.z),
  );
  wing.scale.setScalar(value.scale);
  wing.updateMatrixWorld(true);
}

function formatTime(time) {
  const safeTime = Math.max(0, Math.min(DURATION, time));
  const minutes = Math.floor(safeTime / 60);
  const seconds = Math.floor(safeTime % 60);
  const tenths = Math.floor((safeTime - Math.floor(safeTime)) * 10 + 0.0001);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

function hasKeyframeAt(wingId, time) {
  return state.keyframes[wingId].some((frame) => Math.abs(frame.time - time) < 0.0001);
}

function updateKeyframeStatus() {
  dom.keyframeStatus.textContent = hasKeyframeAt(state.selectedWing, state.currentTime) ? 'EXISTING' : 'NEW KEYFRAME';
}

function updateInspectorFields() {
  const pose = state.poses[state.selectedWing];
  if (!pose) return;
  for (const axis of ['x', 'y', 'z']) {
    inputs.position[axis].value = pose.position[axis].toFixed(2);
    inputs.rotation[axis].value = pose.rotation[axis].toFixed(1);
  }
  dom.scale.value = pose.scale.toFixed(2);
  updateKeyframeStatus();
}

function updateTimelineUI() {
  const percentage = (state.currentTime / DURATION) * 100;
  const formatted = formatTime(state.currentTime);
  dom.playhead.style.left = `${percentage}%`;
  dom.currentTime.textContent = formatted;
  dom.keyframeTime.textContent = formatted;
  dom.timeline.setAttribute('aria-valuenow', state.currentTime.toFixed(2));
  dom.timeline.setAttribute('aria-valuetext', `${state.currentTime.toFixed(2)} seconds`);
  document.querySelectorAll('.keyframe').forEach((marker) => {
    marker.classList.toggle('current', Math.abs(Number(marker.dataset.time) - state.currentTime) < 0.0001);
  });
}

function setCurrentTime(time, { updateFields = true } = {}) {
  state.currentTime = Math.round(Math.max(0, Math.min(DURATION, time)) * 100) / 100;
  for (const wingId of WING_IDS) {
    state.poses[wingId] = evaluateTransform(wingId, state.currentTime);
    applyPose(wingId, state.poses[wingId]);
  }
  updateTimelineUI();
  if (updateFields) updateInspectorFields();
}

function setPlaying(playing) {
  state.playing = playing;
  dom.play.classList.toggle('playing', playing);
  dom.playLabel.textContent = playing ? 'Pause' : 'Play';
  dom.play.setAttribute('aria-label', playing ? 'Pause timeline' : 'Play timeline');
  dom.currentTime.parentElement.classList.toggle('is-playing', playing);
  dom.playIcon.innerHTML = playing
    ? '<path d="M5 4h3v10H5zM10 4h3v10h-3z" fill="currentColor"/>'
    : '<path d="m6 4 8 5-8 5V4Z" fill="currentColor"/>';
  lastFrameTime = performance.now();
}

function togglePlayback() {
  if (!state.playing && state.currentTime >= DURATION) setCurrentTime(0);
  setPlaying(!state.playing);
}

function restartTimeline() {
  setPlaying(false);
  setCurrentTime(0);
  clearError();
  dom.sessionStatus.textContent = 'Restarted · all keyframes preserved';
}

function setSelectedWing(wingId) {
  if (!WING_IDS.includes(wingId)) return;
  state.selectedWing = wingId;
  document.querySelectorAll('.wing-option').forEach((button) => {
    const selected = button.dataset.wing === wingId;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  document.querySelectorAll('.track-label').forEach((button) => {
    button.classList.toggle('selected', button.dataset.wing === wingId);
  });
  const isLeft = wingId === 'wing-left';
  dom.selectedName.textContent = isLeft ? 'Wing / Left' : 'Wing / Right';
  dom.selectedId.textContent = isLeft ? 'WL–01' : 'WR–02';
  dom.objectColor.classList.toggle('right', !isLeft);
  for (const id of WING_IDS) {
    wings[id].accentMaterial.emissiveIntensity = id === wingId ? 0.32 : 0.06;
  }
  clearError();
  updateInspectorFields();
}

function showToast(message, isError = false) {
  window.clearTimeout(toastTimeout);
  dom.toastMessage.textContent = message;
  dom.toast.classList.toggle('error', isError);
  dom.toast.querySelector('.toast-icon').textContent = isError ? '!' : '✓';
  dom.toast.classList.add('visible');
  toastTimeout = window.setTimeout(() => dom.toast.classList.remove('visible'), isError ? 5200 : 2800);
}

function showError(message) {
  dom.error.textContent = message;
  dom.error.classList.add('visible');
}

function clearError() {
  dom.error.textContent = '';
  dom.error.classList.remove('visible');
}

function readTransformInputs() {
  const allInputs = [
    ...Object.values(inputs.position),
    ...Object.values(inputs.rotation),
    dom.scale,
  ];
  const incomplete = allInputs.some((input) => input.value.trim() === '' || input.validity.badInput);
  if (incomplete) {
    return { error: 'Complete every transform field with a valid numeric value. No changes were applied.' };
  }

  const value = transform([0, 0, 0], [0, 0, 0], 1);
  for (const property of ['position', 'rotation']) {
    for (const axis of ['x', 'y', 'z']) {
      const rawValue = inputs[property][axis].value.trim();
      const numericValue = Number(rawValue);
      if (!Number.isFinite(numericValue)) {
        return { error: `${property} ${axis.toUpperCase()} must be numeric. No changes were applied.` };
      }
      const [minimum, maximum] = LIMITS[property][axis];
      if (numericValue < minimum || numericValue > maximum) {
        return { error: `${property} ${axis.toUpperCase()} must be between ${minimum} and ${maximum}. No changes were applied.` };
      }
      value[property][axis] = numericValue;
    }
  }

  const scale = Number(dom.scale.value.trim());
  if (!Number.isFinite(scale)) return { error: 'Uniform scale must be numeric. No changes were applied.' };
  if (scale < LIMITS.scale[0] || scale > LIMITS.scale[1]) {
    return { error: `Uniform scale must be between ${LIMITS.scale[0]} and ${LIMITS.scale[1]}. No changes were applied.` };
  }
  value.scale = scale;
  return { value };
}

function applyTransform() {
  const result = readTransformInputs();
  if (result.error) {
    showError(result.error);
    return false;
  }

  setPlaying(false);
  const wingId = state.selectedWing;
  const existingIndex = state.keyframes[wingId].findIndex((frame) => Math.abs(frame.time - state.currentTime) < 0.0001);
  const replaced = existingIndex !== -1;
  const nextFrame = keyframe(state.currentTime, cloneTransform(result.value));
  if (replaced) state.keyframes[wingId].splice(existingIndex, 1, nextFrame);
  else state.keyframes[wingId].push(nextFrame);
  state.keyframes[wingId].sort((a, b) => a.time - b.time);

  setCurrentTime(state.currentTime);
  renderKeyframeMarkers();
  updateTimelineUI();
  clearError();
  const wingName = wingId === 'wing-left' ? 'Wing left' : 'Wing right';
  const action = replaced ? 'replaced' : 'added';
  dom.sessionStatus.textContent = `Keyframe ${action} · local session`;
  showToast(`${wingName} keyframe ${action} at ${formatTime(state.currentTime)}`);
  return true;
}

function renderKeyframeMarkers() {
  for (const wingId of WING_IDS) {
    const layer = wingId === 'wing-left' ? dom.leftKeyframes : dom.rightKeyframes;
    layer.replaceChildren();
    state.keyframes[wingId].forEach((frame) => {
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.className = 'keyframe';
      marker.dataset.time = String(frame.time);
      marker.dataset.wing = wingId;
      marker.style.left = `${(frame.time / DURATION) * 100}%`;
      marker.setAttribute('aria-label', `${wingId} keyframe at ${frame.time.toFixed(2)} seconds`);
      marker.title = `${wingId} · ${frame.time.toFixed(2)}s`;
      marker.addEventListener('click', (event) => {
        event.stopPropagation();
        setPlaying(false);
        setSelectedWing(wingId);
        setCurrentTime(frame.time);
        clearError();
      });
      layer.append(marker);
    });
  }
  updateTimelineUI();
}

function buildRuler() {
  const fragment = document.createDocumentFragment();
  for (let second = 0; second <= DURATION; second += 1) {
    const tick = document.createElement('span');
    tick.className = `ruler-tick${second % 2 === 0 ? ' major' : ''}`;
    tick.style.left = `${(second / DURATION) * 100}%`;
    if (second % 2 === 0) {
      const label = document.createElement('span');
      label.textContent = second === 0 ? '0s' : second === DURATION ? '12s' : String(second);
      tick.append(label);
    }
    fragment.append(tick);
  }
  dom.ruler.append(fragment);
}

function scrubFromPointer(event) {
  const bounds = dom.timeline.getBoundingClientRect();
  const ratio = (event.clientX - bounds.left) / bounds.width;
  setCurrentTime(ratio * DURATION);
  clearError();
}

function exportTimeline() {
  const payload = {
    application: 'Array Deployment Choreographer',
    version: 1,
    duration: DURATION,
    currentTime: state.currentTime,
    selectedWing: state.selectedWing,
    keyframes: Object.fromEntries(WING_IDS.map((wingId) => [
      wingId,
      state.keyframes[wingId].map((frame) => ({ time: frame.time, ...cloneTransform(frame) })),
    ])),
  };
  const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'array-deployment.json';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  dom.sessionStatus.textContent = 'Timeline exported · local file';
  showToast('Timeline exported as array-deployment.json');
}

function validateImport(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('The JSON root must be an object.');
  if (data.duration !== DURATION) throw new Error(`Timeline duration must be ${DURATION} seconds.`);
  if (!data.keyframes || typeof data.keyframes !== 'object' || Array.isArray(data.keyframes)) {
    throw new Error('Both wing keyframe tracks are required.');
  }

  const candidate = {};
  for (const wingId of WING_IDS) {
    const frames = data.keyframes[wingId];
    if (!Array.isArray(frames) || frames.length === 0 || frames.length > 200) {
      throw new Error(`${wingId} must contain between 1 and 200 keyframes.`);
    }
    const seenTimes = new Set();
    candidate[wingId] = frames.map((frame, index) => {
      const label = `${wingId} keyframe ${index + 1}`;
      if (!frame || typeof frame !== 'object' || Array.isArray(frame)) throw new Error(`${label} must be an object.`);
      if (!Number.isFinite(frame.time) || frame.time < 0 || frame.time > DURATION) {
        throw new Error(`${label} has a time outside 0–${DURATION} seconds.`);
      }
      const roundedTime = Math.round(frame.time * 100) / 100;
      if (seenTimes.has(roundedTime)) throw new Error(`${wingId} contains duplicate keyframe times.`);
      seenTimes.add(roundedTime);
      if (!frame.position || !frame.rotation) throw new Error(`${label} needs position and rotation components.`);
      const value = transform([0, 0, 0], [0, 0, 0], 1);
      for (const property of ['position', 'rotation']) {
        for (const axis of ['x', 'y', 'z']) {
          const component = frame[property][axis];
          const [minimum, maximum] = LIMITS[property][axis];
          if (typeof component !== 'number' || !Number.isFinite(component) || component < minimum || component > maximum) {
            throw new Error(`${label} has an invalid ${property} ${axis.toUpperCase()} value.`);
          }
          value[property][axis] = component;
        }
      }
      if (typeof frame.scale !== 'number' || !Number.isFinite(frame.scale) || frame.scale < LIMITS.scale[0] || frame.scale > LIMITS.scale[1]) {
        throw new Error(`${label} has an invalid uniform scale.`);
      }
      value.scale = frame.scale;
      return keyframe(roundedTime, value);
    });
    candidate[wingId].sort((a, b) => a.time - b.time);
  }

  if (data.selectedWing !== undefined && !WING_IDS.includes(data.selectedWing)) throw new Error('Selected wing must be wing-left or wing-right.');
  if (data.currentTime !== undefined && (!Number.isFinite(data.currentTime) || data.currentTime < 0 || data.currentTime > DURATION)) {
    throw new Error('Current time is outside the timeline.');
  }
  return {
    keyframes: candidate,
    selectedWing: data.selectedWing ?? 'wing-left',
    currentTime: data.currentTime ?? 0,
  };
}

async function importTimeline(file) {
  if (!file) return;
  try {
    if (file.size > 2_000_000) throw new Error('The selected file is too large.');
    const text = await file.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('The file is not valid JSON.');
    }
    const restored = validateImport(parsed);
    setPlaying(false);
    state.keyframes = restored.keyframes;
    state.selectedWing = restored.selectedWing;
    setSelectedWing(state.selectedWing);
    setCurrentTime(restored.currentTime);
    renderKeyframeMarkers();
    clearError();
    fitAssembly();
    dom.sessionStatus.textContent = 'Timeline imported · local session';
    showToast(`Imported ${restored.keyframes['wing-left'].length + restored.keyframes['wing-right'].length} keyframes successfully`);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'The selected file could not be read.';
    showError(`Import rejected: ${reason} Your current work is unchanged.`);
    showToast('Import rejected — current work is unchanged', true);
    dom.sessionStatus.textContent = 'Import rejected · edits preserved';
  } finally {
    dom.importFile.value = '';
  }
}

function resetScene() {
  setPlaying(false);
  state.keyframes = createInitialKeyframes();
  state.selectedWing = 'wing-left';
  setSelectedWing('wing-left');
  setCurrentTime(0);
  renderKeyframeMarkers();
  clearError();
  fitAssembly(true);
  dom.sessionStatus.textContent = 'Scene reset · initial keyframes restored';
  showToast('Scene restored to its initial deployment sequence');
}

function makeMaterial(color, metalness = 0.5, roughness = 0.45) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness });
}

function addMesh(parent, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function buildPedestal() {
  const group = new THREE.Group();
  group.name = 'fixed-pedestal';
  const darkMetal = makeMaterial(0x293032, 0.8, 0.33);
  const edgeMetal = makeMaterial(0x495252, 0.85, 0.27);
  const blackMetal = makeMaterial(0x161c1e, 0.72, 0.42);
  addMesh(group, new THREE.CylinderGeometry(1.55, 1.72, 0.22, 64), blackMetal, [0, 0.11, 0]);
  addMesh(group, new THREE.CylinderGeometry(1.46, 1.54, 0.11, 64), edgeMetal, [0, 0.275, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.83, 1.25, 1.22, 64), darkMetal, [0, 0.94, 0]);
  addMesh(group, new THREE.CylinderGeometry(1.02, 0.91, 0.16, 64), blackMetal, [0, 1.61, 0]);
  addMesh(group, new THREE.CylinderGeometry(1.06, 1.06, 0.075, 64), edgeMetal, [0, 1.72, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.36, 0.42, 0.39, 32), darkMetal, [0, 1.92, 0]);
  addMesh(group, new THREE.TorusGeometry(1.29, 0.018, 8, 64), makeMaterial(0x718078, 0.75, 0.35), [0, 0.35, 0], [Math.PI / 2, 0, 0]);
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2;
    addMesh(
      group,
      new THREE.CylinderGeometry(0.035, 0.035, 0.035, 10),
      edgeMetal,
      [Math.cos(angle) * 0.89, 1.775, Math.sin(angle) * 0.89],
    );
  }
  return group;
}

function buildDish() {
  const group = new THREE.Group();
  const metal = makeMaterial(0xb7beb5, 0.75, 0.32);
  const dark = makeMaterial(0x313a3a, 0.75, 0.35);
  const gold = makeMaterial(0xb99b58, 0.75, 0.3);
  addMesh(group, new THREE.CylinderGeometry(0.17, 0.22, 0.15, 24), dark, [0, 4.31, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.045, 0.065, 0.56, 16), metal, [0, 4.63, 0]);
  const profile = [];
  for (let index = 0; index <= 16; index += 1) {
    const radius = (index / 16) * 0.57;
    profile.push(new THREE.Vector2(radius, 0.24 * (radius / 0.57) ** 2));
  }
  const dishMaterial = metal.clone();
  dishMaterial.side = THREE.DoubleSide;
  addMesh(group, new THREE.LatheGeometry(profile, 48), dishMaterial, [0, 4.85, 0]);
  addMesh(group, new THREE.TorusGeometry(0.57, 0.016, 8, 48), gold, [0, 5.09, 0], [Math.PI / 2, 0, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.018, 0.018, 0.35, 10), dark, [0, 5.08, 0]);
  addMesh(group, new THREE.SphereGeometry(0.055, 16, 12), gold, [0, 5.27, 0]);
  return group;
}

function buildBus() {
  const group = new THREE.Group();
  group.name = 'central-satellite-bus';
  const body = makeMaterial(0xaeb3a8, 0.62, 0.43);
  const lightMetal = makeMaterial(0xc7cbc0, 0.72, 0.34);
  const dark = makeMaterial(0x222b2c, 0.68, 0.42);
  const black = makeMaterial(0x11191b, 0.45, 0.52);
  const gold = makeMaterial(0xac8d50, 0.77, 0.34);
  const accent = new THREE.MeshStandardMaterial({ color: 0x8de5c6, emissive: 0x4a9d82, emissiveIntensity: 0.8, metalness: 0.25, roughness: 0.3 });

  addMesh(group, new RoundedBoxGeometry(2.22, 2.14, 1.86, 3, 0.09), body, [0, 3.15, 0]);
  addMesh(group, new RoundedBoxGeometry(1.86, 1.72, 0.07, 2, 0.035), dark, [0, 3.14, 0.952]);
  addMesh(group, new THREE.BoxGeometry(1.66, 0.57, 0.035), black, [0, 3.39, 1.002]);

  for (let index = 0; index < 6; index += 1) {
    addMesh(group, new THREE.BoxGeometry(1.48, 0.026, 0.028), lightMetal, [0, 3.18 + index * 0.083, 1.032]);
  }
  addMesh(group, new THREE.BoxGeometry(1.64, 0.44, 0.035), black, [0, 2.69, 1.003]);
  for (let index = 0; index < 5; index += 1) {
    addMesh(group, new THREE.BoxGeometry(0.035, 0.29, 0.026), gold, [-0.64 + index * 0.32, 2.69, 1.032]);
  }
  for (const x of [-0.85, 0.85]) {
    addMesh(group, new THREE.BoxGeometry(0.035, 1.67, 0.04), gold, [x, 3.14, 1.005]);
  }
  for (const y of [2.31, 3.97]) {
    addMesh(group, new THREE.BoxGeometry(1.74, 0.035, 0.04), gold, [0, y, 1.005]);
  }
  for (const x of [-0.79, 0.79]) {
    for (const y of [2.39, 3.89]) {
      addMesh(group, new THREE.CylinderGeometry(0.038, 0.038, 0.026, 12), lightMetal, [x, y, 1.04], [Math.PI / 2, 0, 0]);
    }
  }
  for (let index = 0; index < 3; index += 1) {
    addMesh(group, new THREE.SphereGeometry(0.028, 12, 8), index === 0 ? accent : lightMetal, [-0.68 + index * 0.12, 2.47, 1.045]);
  }

  for (const side of [-1, 1]) {
    addMesh(group, new THREE.BoxGeometry(0.055, 1.55, 1.38), dark, [side * 1.125, 3.15, 0]);
    for (let index = 0; index < 6; index += 1) {
      addMesh(group, new THREE.BoxGeometry(0.035, 0.045, 1.14), gold, [side * 1.16, 2.7 + index * 0.18, 0]);
    }
    addMesh(group, new THREE.CylinderGeometry(0.23, 0.23, 0.37, 24), lightMetal, [side * 1.28, 3.15, 0], [0, 0, Math.PI / 2]);
    addMesh(group, new THREE.CylinderGeometry(0.16, 0.16, 0.41, 24), dark, [side * 1.38, 3.15, 0], [0, 0, Math.PI / 2]);
  }
  addMesh(group, new RoundedBoxGeometry(1.72, 0.08, 1.46, 2, 0.025), lightMetal, [0, 4.25, 0]);
  addMesh(group, new THREE.BoxGeometry(0.62, 0.04, 0.85), dark, [0.52, 4.31, 0]);
  group.add(buildDish());
  return group;
}

function buildWing(wingId) {
  const isLeft = wingId === 'wing-left';
  const direction = isLeft ? -1 : 1;
  const group = new THREE.Group();
  group.name = wingId;
  group.userData.wingId = wingId;
  const baseMaterial = makeMaterial(isLeft ? 0x173c40 : 0x493324, 0.68, 0.4);
  const frameMaterial = makeMaterial(isLeft ? 0x5d8582 : 0x947252, 0.82, 0.3);
  const railMaterial = makeMaterial(0x7c8983, 0.85, 0.29);
  const accentMaterial = new THREE.MeshStandardMaterial({
    color: isLeft ? 0x71d7c9 : 0xe6a264,
    emissive: isLeft ? 0x2a7b70 : 0x9b5c2c,
    emissiveIntensity: isLeft ? 0.32 : 0.06,
    metalness: 0.55,
    roughness: 0.34,
  });
  const cellMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.52,
    roughness: 0.32,
  });
  const segmentLength = 1.4;
  const segmentStep = 1.46;
  const panelDepth = 2.08;
  const columns = 6;
  const rows = 8;
  const cellWidth = 0.196;
  const cellDepth = 0.218;
  const cellGeometry = new THREE.BoxGeometry(cellWidth, 0.018, cellDepth);
  const cells = new THREE.InstancedMesh(cellGeometry, cellMaterial, columns * rows * 3 * 2);
  const matrix = new THREE.Matrix4();
  const cellColor = new THREE.Color();
  let cellIndex = 0;

  for (let segment = 0; segment < 3; segment += 1) {
    const center = direction * (0.28 + segment * segmentStep + segmentLength / 2);
    addMesh(group, new THREE.BoxGeometry(segmentLength, 0.07, panelDepth), baseMaterial, [center, 0, 0]);
    for (const z of [-panelDepth / 2, panelDepth / 2]) {
      addMesh(group, new THREE.BoxGeometry(segmentLength + 0.035, 0.105, 0.035), frameMaterial, [center, 0, z]);
    }
    for (const edge of [-1, 1]) {
      addMesh(group, new THREE.BoxGeometry(0.035, 0.105, panelDepth), frameMaterial, [center + edge * segmentLength / 2, 0, 0]);
    }
    for (let column = 0; column < columns; column += 1) {
      for (let row = 0; row < rows; row += 1) {
        const localX = center + (column - (columns - 1) / 2) * 0.217;
        const localZ = (row - (rows - 1) / 2) * 0.244;
        for (const face of [-1, 1]) {
          matrix.makeTranslation(localX, face * 0.046, localZ);
          cells.setMatrixAt(cellIndex, matrix);
          const variation = ((segment * 17 + column * 7 + row * 3) % 9) / 100;
          if (isLeft) cellColor.setHSL(0.505 + variation * 0.12, 0.44, 0.27 + variation);
          else cellColor.setHSL(0.078 + variation * 0.08, 0.43, 0.31 + variation);
          cells.setColorAt(cellIndex, cellColor);
          cellIndex += 1;
        }
      }
    }
    const seamX = direction * (0.28 + segment * segmentStep);
    addMesh(group, new THREE.CylinderGeometry(0.075, 0.075, panelDepth + 0.11, 16), railMaterial, [seamX, 0, 0], [Math.PI / 2, 0, 0]);
    addMesh(group, new THREE.BoxGeometry(0.055, 0.125, 0.26), accentMaterial, [center + direction * 0.54, 0, -panelDepth / 2 - 0.025]);
  }
  cells.instanceMatrix.needsUpdate = true;
  if (cells.instanceColor) cells.instanceColor.needsUpdate = true;
  cells.castShadow = true;
  cells.receiveShadow = true;
  cells.userData.wingId = wingId;
  group.add(cells);

  addMesh(group, new THREE.BoxGeometry(0.4, 0.26, 0.38), frameMaterial, [direction * 0.14, 0, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.13, 0.13, 0.54, 20), accentMaterial, [0, 0, 0], [Math.PI / 2, 0, 0]);
  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.12, -0.19),
    new THREE.Vector3(direction * 0.22, -0.24, -0.24),
    new THREE.Vector3(direction * 0.48, -0.11, -0.24),
  ]);
  addMesh(group, new THREE.TubeGeometry(cableCurve, 16, 0.022, 8, false), railMaterial);

  group.traverse((object) => {
    object.userData.wingId = wingId;
  });
  return { group, accentMaterial };
}

function buildGround() {
  const groundMaterial = new THREE.MeshStandardMaterial({ color: 0x111719, roughness: 0.94, metalness: 0.08 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(80, 80, 0x46524e, 0x303b38);
  grid.position.y = 0.012;
  grid.material.transparent = true;
  grid.material.opacity = 0.25;
  grid.material.depthWrite = false;
  scene.add(grid);

  for (const radius of [2.25, 3.75, 5.75]) {
    const curve = new THREE.EllipseCurve(0, 0, radius, radius, 0, Math.PI * 2);
    const points = curve.getPoints(128).map((point) => new THREE.Vector3(point.x, 0.019, point.y));
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineBasicMaterial({ color: 0x3b4843, transparent: true, opacity: radius === 2.25 ? 0.34 : 0.17 });
    scene.add(new THREE.LineLoop(geometry, material));
  }
}

function setupScene() {
  renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x151b1d);
  scene.fog = new THREE.Fog(0x151b1d, 21, 48);
  camera = new THREE.PerspectiveCamera(38, 1, 0.1, 160);
  camera.position.set(8.5, 8.8, 12);

  controls = new OrbitControls(camera, dom.canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.minDistance = 6;
  controls.maxDistance = 34;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.target.set(0, 3.25, 0);
  controls.update();

  const hemisphere = new THREE.HemisphereLight(0xc4d8d5, 0x25251f, 1.45);
  scene.add(hemisphere);
  const keyLight = new THREE.DirectionalLight(0xffedcf, 3.1);
  keyLight.position.set(7, 12, 9);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -11;
  keyLight.shadow.camera.right = 11;
  keyLight.shadow.camera.top = 12;
  keyLight.shadow.camera.bottom = -8;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 35;
  keyLight.shadow.bias = -0.00025;
  keyLight.shadow.normalBias = 0.025;
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0x7fcac7, 1.25);
  fillLight.position.set(-8, 5, 5);
  scene.add(fillLight);
  const rimLight = new THREE.DirectionalLight(0xe9b779, 1.7);
  rimLight.position.set(2, 8, -9);
  scene.add(rimLight);

  buildGround();
  modelRoot = new THREE.Group();
  modelRoot.name = 'satellite-assembly';
  modelRoot.add(buildPedestal());
  modelRoot.add(buildBus());
  for (const wingId of WING_IDS) {
    const wing = buildWing(wingId);
    wings[wingId] = wing;
    modelRoot.add(wing.group);
  }
  scene.add(modelRoot);

  resizeRenderer();
  setCurrentTime(0);
  setSelectedWing('wing-left');
  fitAssembly(true);
  controls.saveState();

  const resizeObserver = new ResizeObserver(() => resizeRenderer());
  resizeObserver.observe(dom.container);

  let pointerStart = null;
  dom.canvas.addEventListener('pointerdown', (event) => {
    pointerStart = { x: event.clientX, y: event.clientY };
  });
  dom.canvas.addEventListener('pointerup', (event) => {
    if (!pointerStart || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) return;
    const bounds = dom.canvas.getBoundingClientRect();
    pointer.set(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const intersections = raycaster.intersectObjects(WING_IDS.map((wingId) => wings[wingId].group), true);
    if (intersections.length > 0) {
      const wingId = intersections[0].object.userData.wingId;
      if (wingId) setSelectedWing(wingId);
    }
    pointerStart = null;
  });

  renderer.setAnimationLoop(animate);
  window.setTimeout(() => dom.loading.classList.add('loaded'), 120);
}

function resizeRenderer() {
  if (!renderer || !camera) return;
  const width = Math.max(1, dom.container.clientWidth);
  const height = Math.max(1, dom.container.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function fitAssembly(useDefaultDirection = false) {
  if (!camera || !controls || !modelRoot) return;
  modelRoot.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(modelRoot);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  center.y = Math.max(3.1, center.y - 0.15);
  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
  const verticalDistance = size.y / (2 * Math.tan(verticalFov / 2));
  const horizontalDistance = size.x / (2 * Math.tan(horizontalFov / 2));
  const depthAllowance = size.z * 0.65;
  const distance = (Math.max(verticalDistance, horizontalDistance) + depthAllowance) * 1.18;
  const direction = useDefaultDirection
    ? new THREE.Vector3(8.5, 6.3, 12).normalize()
    : camera.position.clone().sub(controls.target).normalize();
  if (direction.lengthSq() < 0.1) direction.set(8.5, 6.3, 12).normalize();
  controls.target.copy(center);
  camera.position.copy(center).addScaledVector(direction, Math.max(8, distance));
  camera.near = Math.max(0.05, distance / 100);
  camera.far = 160;
  camera.updateProjectionMatrix();
  controls.update();
}

function animate(now) {
  const delta = Math.min((now - lastFrameTime) / 1000, 0.1);
  lastFrameTime = now;
  if (state.playing) {
    const nextTime = state.currentTime + delta;
    if (nextTime >= DURATION) {
      setCurrentTime(DURATION);
      setPlaying(false);
      dom.sessionStatus.textContent = 'Deployment complete · local session';
    } else {
      setCurrentTime(nextTime);
    }
  }
  controls.update();
  renderer.render(scene, camera);
}

function isTypingTarget(target) {
  return target instanceof HTMLElement && (target.matches('input, textarea, select') || target.isContentEditable);
}

function bindEvents() {
  document.querySelectorAll('[data-wing]').forEach((button) => {
    if (button.classList.contains('wing-option') || button.classList.contains('track-label')) {
      button.addEventListener('click', () => setSelectedWing(button.dataset.wing));
    }
  });
  dom.apply.addEventListener('click', applyTransform);
  dom.play.addEventListener('click', togglePlayback);
  dom.restart.addEventListener('click', restartTimeline);
  dom.reset.addEventListener('click', resetScene);
  dom.export.addEventListener('click', exportTimeline);
  dom.import.addEventListener('click', () => dom.importFile.click());
  dom.importFile.addEventListener('change', () => importTimeline(dom.importFile.files?.[0]));
  dom.fit.addEventListener('click', () => fitAssembly(true));
  dom.perspective.addEventListener('click', () => fitAssembly(true));
  dom.helpButton.addEventListener('click', () => dom.help.showModal());

  for (const input of [...Object.values(inputs.position), ...Object.values(inputs.rotation), dom.scale]) {
    input.addEventListener('input', () => {
      clearError();
      dom.keyframeStatus.textContent = 'MODIFIED';
      dom.sessionStatus.textContent = 'Unapplied transform edits';
    });
  }

  dom.timeline.addEventListener('pointerdown', (event) => {
    if (event.target.closest('.keyframe')) return;
    event.preventDefault();
    dom.timeline.focus({ preventScroll: true });
    setPlaying(false);
    scrubbing = true;
    dom.timeline.setPointerCapture(event.pointerId);
    scrubFromPointer(event);
  });
  dom.timeline.addEventListener('pointermove', (event) => {
    if (scrubbing) scrubFromPointer(event);
  });
  const stopScrubbing = (event) => {
    if (!scrubbing) return;
    scrubbing = false;
    if (dom.timeline.hasPointerCapture(event.pointerId)) dom.timeline.releasePointerCapture(event.pointerId);
  };
  dom.timeline.addEventListener('pointerup', stopScrubbing);
  dom.timeline.addEventListener('pointercancel', stopScrubbing);
  dom.timeline.addEventListener('keydown', (event) => {
    let nextTime = null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') nextTime = state.currentTime - (event.shiftKey ? 1 : 0.1);
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') nextTime = state.currentTime + (event.shiftKey ? 1 : 0.1);
    if (event.key === 'Home') nextTime = 0;
    if (event.key === 'End') nextTime = DURATION;
    if (nextTime !== null) {
      event.preventDefault();
      setPlaying(false);
      setCurrentTime(nextTime);
      clearError();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (dom.help.open || event.ctrlKey || event.metaKey || event.altKey) return;
    const typing = isTypingTarget(event.target);
    if (typing && event.key === 'Enter') {
      event.preventDefault();
      applyTransform();
      return;
    }
    if (typing) return;
    const onButton = event.target instanceof HTMLElement && event.target.closest('button');
    if (event.code === 'Space' && !onButton) {
      event.preventDefault();
      togglePlayback();
    } else if (event.key.toLowerCase() === 'r') {
      restartTimeline();
    } else if (event.key.toLowerCase() === 'f') {
      fitAssembly(true);
    } else if (event.key === '1') {
      setSelectedWing('wing-left');
    } else if (event.key === '2') {
      setSelectedWing('wing-right');
    } else if (event.key === 'Enter' && !onButton) {
      applyTransform();
    }
  });
}

buildRuler();
renderKeyframeMarkers();
bindEvents();
setupScene();
