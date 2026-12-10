import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const ARENA_HALF = 6;
const MAX_DISTANCE = 12;
const MAX_DEGREES = 360;
const MAX_QUEUE = 32;
const STORAGE_KEY = 'robot-queue-studio.snapshot.v1';

const DEFAULT_SNAPSHOT = {
  version: 1,
  queue: [
    { type: 'move', distance: 2 },
    { type: 'turn', degrees: 90 },
    { type: 'jump', distance: 1 },
    { type: 'move', distance: 3 }
  ],
  robot: { x: 0, z: 0, heading: 0 }
};

const elements = {
  stepType: document.getElementById('step-type'),
  stepValue: document.getElementById('step-value'),
  stepValueLabel: document.getElementById('step-value-label'),
  appendBtn: document.getElementById('append-btn'),
  removeLastBtn: document.getElementById('remove-last-btn'),
  clearQueueBtn: document.getElementById('clear-queue-btn'),
  queueList: document.getElementById('queue-list'),
  queueCount: document.getElementById('queue-count'),
  playBtn: document.getElementById('play-btn'),
  resetBtn: document.getElementById('reset-btn'),
  loadSampleBtn: document.getElementById('load-sample-btn'),
  saveBtn: document.getElementById('save-btn'),
  loadJsonBtn: document.getElementById('load-json-btn'),
  restoreSavedBtn: document.getElementById('restore-saved-btn'),
  jsonInput: document.getElementById('json-input'),
  startX: document.getElementById('start-x'),
  startZ: document.getElementById('start-z'),
  startHeading: document.getElementById('start-heading'),
  statusPanel: document.getElementById('status-panel'),
  statusMessage: document.getElementById('status-message'),
  runState: document.getElementById('run-state'),
  livePose: document.getElementById('live-pose'),
  progressFill: document.getElementById('progress-fill'),
  sceneHost: document.getElementById('scene')
};

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function normalizeHeading(degrees) {
  return ((degrees % 360) + 360) % 360;
}

function insideBounds(pose) {
  const epsilon = 1e-9;
  return Math.abs(pose.x) <= ARENA_HALF + epsilon && Math.abs(pose.z) <= ARENA_HALF + epsilon;
}

function formatAmount(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function formatPose(pose) {
  return `x ${pose.x.toFixed(2)}, z ${pose.z.toFixed(2)}, ${Math.round(normalizeHeading(pose.heading))}°`;
}

function validateSnapshot(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('snapshot must be a JSON object');
  }
  if (raw.version !== 1) {
    throw new Error('version must be 1');
  }
  if (!Array.isArray(raw.queue)) {
    throw new Error('queue must be an array');
  }
  if (raw.queue.length > MAX_QUEUE) {
    throw new Error(`queue may contain at most ${MAX_QUEUE} steps`);
  }

  const queue = raw.queue.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`queue[${index}] must be an object`);
    }
    if (!['move', 'turn', 'jump'].includes(entry.type)) {
      throw new Error(`queue[${index}].type must be move, turn, or jump`);
    }
    if (entry.type === 'turn') {
      if (!isFiniteNumber(entry.degrees) || Math.abs(entry.degrees) > MAX_DEGREES) {
        throw new Error(`queue[${index}].degrees must be finite and within ±${MAX_DEGREES}`);
      }
      return { type: 'turn', degrees: entry.degrees };
    }
    if (!isFiniteNumber(entry.distance) || entry.distance < 0 || entry.distance > MAX_DISTANCE) {
      throw new Error(`queue[${index}].distance must be finite and within 0–${MAX_DISTANCE}`);
    }
    return { type: entry.type, distance: entry.distance };
  });

  const robot = raw.robot;
  if (!robot || typeof robot !== 'object' || Array.isArray(robot)) {
    throw new Error('robot must be an object');
  }
  if (!isFiniteNumber(robot.x) || !isFiniteNumber(robot.z) || !insideBounds(robot)) {
    throw new Error(`robot start must be finite and within ±${ARENA_HALF} on both axes`);
  }
  if (!isFiniteNumber(robot.heading) || Math.abs(robot.heading) > MAX_DEGREES) {
    throw new Error(`robot heading must be finite and within ±${MAX_DEGREES}`);
  }

  return {
    version: 1,
    queue,
    robot: { x: robot.x, z: robot.z, heading: normalizeHeading(robot.heading) }
  };
}

function parseSnapshot(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`JSON syntax error (${error.message})`);
  }
  return validateSnapshot(parsed);
}

const initialSnapshot = validateSnapshot(DEFAULT_SNAPSHOT);

const state = {
  queue: initialSnapshot.queue.map((entry) => ({ ...entry })),
  start: { ...initialSnapshot.robot },
  pose: { ...initialSnapshot.robot },
  visual: { ...initialSnapshot.robot, lift: 0 },
  running: false,
  runToken: 0,
  activeStep: -1,
  errorIndex: null,
  completed: 0
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080e19);
scene.fog = new THREE.Fog(0x080e19, 22, 46);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
elements.sceneHost.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.enablePan = false;
controls.minDistance = 10;
controls.maxDistance = 34;
controls.minPolarAngle = 0.18;
controls.maxPolarAngle = Math.PI * 0.47;
controls.target.set(0, 0.4, 0);

scene.add(new THREE.HemisphereLight(0x9ed5ff, 0x0a101b, 1.25));

const keyLight = new THREE.DirectionalLight(0xf2f8ff, 2.5);
keyLight.position.set(7, 13, 8);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -10;
keyLight.shadow.camera.right = 10;
keyLight.shadow.camera.top = 10;
keyLight.shadow.camera.bottom = -10;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 32;
keyLight.shadow.bias = -0.0004;
scene.add(keyLight);

const rimLight = new THREE.PointLight(0x2bb8ff, 22, 24, 2);
rimLight.position.set(-7, 5, -6);
scene.add(rimLight);

const warmLight = new THREE.PointLight(0xff9c4a, 10, 18, 2);
warmLight.position.set(6, 4, 5);
scene.add(warmLight);

const surround = new THREE.Mesh(
  new THREE.PlaneGeometry(44, 44),
  new THREE.MeshStandardMaterial({ color: 0x070d17, roughness: 1, metalness: 0 })
);
surround.rotation.x = -Math.PI / 2;
surround.position.y = -0.07;
surround.receiveShadow = true;
scene.add(surround);

const arena = new THREE.Group();
scene.add(arena);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(ARENA_HALF * 2, ARENA_HALF * 2),
  new THREE.MeshStandardMaterial({ color: 0x122238, roughness: 0.86, metalness: 0.18 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
arena.add(floor);

const majorGrid = new THREE.GridHelper(ARENA_HALF * 2, ARENA_HALF * 2, 0x3f80ab, 0x27445f);
majorGrid.position.y = 0.014;
majorGrid.material.transparent = true;
majorGrid.material.opacity = 0.62;
arena.add(majorGrid);

const minorGrid = new THREE.GridHelper(ARENA_HALF * 2, ARENA_HALF * 4, 0x1e3850, 0x1e3850);
minorGrid.position.y = 0.012;
minorGrid.material.transparent = true;
minorGrid.material.opacity = 0.28;
arena.add(minorGrid);

const centerRing = new THREE.Mesh(
  new THREE.RingGeometry(0.66, 0.7, 64),
  new THREE.MeshBasicMaterial({ color: 0x36d9ff, transparent: true, opacity: 0.24, side: THREE.DoubleSide })
);
centerRing.rotation.x = -Math.PI / 2;
centerRing.position.y = 0.026;
arena.add(centerRing);

const wallMaterial = new THREE.MeshStandardMaterial({
  color: 0x1a3b5c,
  metalness: 0.55,
  roughness: 0.34,
  transparent: true,
  opacity: 0.94
});
const railMaterial = new THREE.MeshStandardMaterial({
  color: 0x36d9ff,
  emissive: 0x36d9ff,
  emissiveIntensity: 1.1,
  roughness: 0.25,
  metalness: 0.25
});
const beaconMaterials = [];

function addWall(centerX, centerZ, width, depth) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(width, 0.46, depth), wallMaterial);
  wall.position.set(centerX, 0.23, centerZ);
  wall.castShadow = true;
  wall.receiveShadow = true;
  arena.add(wall);

  const cap = new THREE.Mesh(new THREE.BoxGeometry(width, 0.055, depth), railMaterial);
  cap.position.set(centerX, 0.49, centerZ);
  arena.add(cap);
}

addWall(0, -ARENA_HALF, ARENA_HALF * 2 + 0.18, 0.18);
addWall(0, ARENA_HALF, ARENA_HALF * 2 + 0.18, 0.18);
addWall(-ARENA_HALF, 0, 0.18, ARENA_HALF * 2 + 0.18);
addWall(ARENA_HALF, 0, 0.18, ARENA_HALF * 2 + 0.18);

for (const cornerX of [-ARENA_HALF, ARENA_HALF]) {
  for (const cornerZ of [-ARENA_HALF, ARENA_HALF]) {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.19, 0.72, 12),
      wallMaterial
    );
    post.position.set(cornerX, 0.36, cornerZ);
    post.castShadow = true;
    arena.add(post);

    const beaconMaterial = new THREE.MeshStandardMaterial({
      color: 0xffb26b,
      emissive: 0xff8b3d,
      emissiveIntensity: 1.3,
      roughness: 0.3
    });
    beaconMaterials.push(beaconMaterial);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), beaconMaterial);
    beacon.position.set(cornerX, 0.79, cornerZ);
    arena.add(beacon);
  }
}

const tickMaterial = new THREE.MeshBasicMaterial({ color: 0x6ba8cf, transparent: true, opacity: 0.45 });
for (let position = -ARENA_HALF + 1; position < ARENA_HALF; position += 1) {
  const northTick = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.32), tickMaterial);
  northTick.position.set(position, 0.03, -ARENA_HALF + 0.18);
  arena.add(northTick);

  const westTick = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.012, 0.05), tickMaterial);
  westTick.position.set(-ARENA_HALF + 0.18, 0.03, position);
  arena.add(westTick);
}

const robot = new THREE.Group();
scene.add(robot);

const robotMaterials = {
  shell: new THREE.MeshStandardMaterial({ color: 0x2f5679, metalness: 0.68, roughness: 0.3 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x172a40, metalness: 0.6, roughness: 0.42 }),
  trim: new THREE.MeshStandardMaterial({ color: 0x8db8d8, metalness: 0.8, roughness: 0.22 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x0b111b, metalness: 0.2, roughness: 0.85 }),
  cyan: new THREE.MeshStandardMaterial({
    color: 0x7eeaff,
    emissive: 0x1fbbe8,
    emissiveIntensity: 1.6,
    metalness: 0.1,
    roughness: 0.25
  }),
  orange: new THREE.MeshStandardMaterial({
    color: 0xffb066,
    emissive: 0xff812f,
    emissiveIntensity: 1.45,
    metalness: 0.1,
    roughness: 0.28
  })
};

function addRobotMesh(geometry, material, position, rotation) {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(position[0], position[1], position[2]);
  if (rotation) {
    part.rotation.set(rotation[0], rotation[1], rotation[2]);
  }
  part.castShadow = true;
  part.receiveShadow = true;
  robot.add(part);
  return part;
}

addRobotMesh(new RoundedBoxGeometry(1.18, 0.44, 0.92, 4, 0.13), robotMaterials.dark, [0, 0.34, 0]);
addRobotMesh(new RoundedBoxGeometry(0.92, 0.3, 0.74, 4, 0.1), robotMaterials.shell, [0, 0.66, 0.02]);
addRobotMesh(new RoundedBoxGeometry(0.62, 0.48, 0.54, 4, 0.12), robotMaterials.shell, [0, 1.02, -0.04]);
addRobotMesh(new THREE.BoxGeometry(0.48, 0.15, 0.045), robotMaterials.cyan, [0, 1.07, -0.32]);
addRobotMesh(new THREE.SphereGeometry(0.045, 12, 10), robotMaterials.trim, [-0.14, 1.08, -0.35]);
addRobotMesh(new THREE.SphereGeometry(0.045, 12, 10), robotMaterials.trim, [0.14, 1.08, -0.35]);

const nose = addRobotMesh(
  new THREE.ConeGeometry(0.18, 0.42, 3),
  robotMaterials.orange,
  [0, 0.47, -0.63],
  [-Math.PI / 2, 0, Math.PI / 2]
);
nose.castShadow = true;
addRobotMesh(new THREE.BoxGeometry(0.32, 0.13, 0.2), robotMaterials.orange, [0, 0.43, -0.48]);
addRobotMesh(new THREE.SphereGeometry(0.075, 12, 10), robotMaterials.orange, [-0.37, 0.44, -0.48]);
addRobotMesh(new THREE.SphereGeometry(0.075, 12, 10), robotMaterials.orange, [0.37, 0.44, -0.48]);

for (const side of [-1, 1]) {
  addRobotMesh(
    new THREE.CylinderGeometry(0.23, 0.23, 0.16, 20),
    robotMaterials.tire,
    [side * 0.61, 0.27, -0.29],
    [0, 0, Math.PI / 2]
  );
  addRobotMesh(
    new THREE.CylinderGeometry(0.23, 0.23, 0.16, 20),
    robotMaterials.tire,
    [side * 0.61, 0.27, 0.3],
    [0, 0, Math.PI / 2]
  );
  addRobotMesh(
    new THREE.CylinderGeometry(0.095, 0.095, 0.175, 16),
    robotMaterials.trim,
    [side * 0.7, 0.27, -0.29],
    [0, 0, Math.PI / 2]
  );
  addRobotMesh(
    new THREE.CylinderGeometry(0.095, 0.095, 0.175, 16),
    robotMaterials.trim,
    [side * 0.7, 0.27, 0.3],
    [0, 0, Math.PI / 2]
  );
  addRobotMesh(
    new RoundedBoxGeometry(0.17, 0.3, 0.24, 3, 0.06),
    robotMaterials.dark,
    [side * 0.68, 0.58, 0.05]
  );
}

const antennaMaterial = new THREE.MeshStandardMaterial({
  color: 0xffd6a6,
  emissive: 0xff9c4a,
  emissiveIntensity: 1.8,
  roughness: 0.3
});
addRobotMesh(new THREE.CylinderGeometry(0.025, 0.03, 0.3, 10), robotMaterials.trim, [0, 1.39, -0.02]);
addRobotMesh(new THREE.SphereGeometry(0.075, 14, 12), antennaMaterial, [0, 1.58, -0.02]);

const underglow = addRobotMesh(
  new THREE.TorusGeometry(0.68, 0.018, 8, 48),
  robotMaterials.cyan,
  [0, 0.075, 0],
  [Math.PI / 2, 0, 0]
);
underglow.castShadow = false;

const groundArrow = addRobotMesh(
  new THREE.ConeGeometry(0.14, 0.34, 3),
  new THREE.MeshBasicMaterial({ color: 0xff9c4a, transparent: true, opacity: 0.8, depthWrite: false }),
  [0, 0.05, -1.05],
  [-Math.PI / 2, 0, Math.PI / 2]
);
groundArrow.castShadow = false;

const robotShadow = new THREE.Mesh(
  new THREE.CircleGeometry(0.78, 32),
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false })
);
robotShadow.rotation.x = -Math.PI / 2;
robotShadow.position.y = 0.035;
scene.add(robotShadow);

function setStatus(message, kind = 'info') {
  elements.statusMessage.textContent = message;
  elements.statusPanel.dataset.kind = kind;
  elements.statusPanel.className = `status status--${kind}`;
}

function setRunState(label, kind = 'ready') {
  elements.runState.textContent = label;
  elements.runState.className = `chip chip--${kind}`;
}

function setProgress(fraction) {
  elements.progressFill.style.width = `${Math.max(0, Math.min(1, fraction)) * 100}%`;
}

function updatePoseReadout() {
  elements.livePose.textContent = formatPose(state.visual);
}

function updateStartInputs() {
  elements.startX.value = formatAmount(state.start.x);
  elements.startZ.value = formatAmount(state.start.z);
  elements.startHeading.value = formatAmount(state.start.heading);
}

function syncComposerHint() {
  const isTurn = elements.stepType.value === 'turn';
  elements.stepValueLabel.textContent = isTurn ? 'Degrees' : 'Distance';
  elements.stepValue.min = isTurn ? String(-MAX_DEGREES) : '0';
  elements.stepValue.max = isTurn ? String(MAX_DEGREES) : String(MAX_DISTANCE);
  elements.stepValue.step = isTurn ? '15' : '0.25';
  elements.stepValue.value = isTurn ? '90' : '2';
}

function setButtons() {
  const running = state.running;
  const empty = state.queue.length === 0;
  elements.playBtn.disabled = running || empty;
  elements.appendBtn.disabled = running;
  elements.removeLastBtn.disabled = running || empty;
  elements.clearQueueBtn.disabled = running || empty;
  elements.stepType.disabled = running;
  elements.stepValue.disabled = running;
  elements.startX.disabled = running;
  elements.startZ.disabled = running;
  elements.startHeading.disabled = running;
  elements.loadSampleBtn.disabled = running;
  elements.restoreSavedBtn.disabled = running;
  if (running) {
    elements.queueList.querySelectorAll('select, input, button').forEach((control) => {
      control.disabled = true;
    });
  }
}

function createStepOption(value, label, selected) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  option.selected = selected;
  return option;
}

function renderQueue() {
  elements.queueList.replaceChildren();
  elements.queueCount.textContent = `${state.queue.length} step${state.queue.length === 1 ? '' : 's'}`;

  if (state.queue.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'queue__empty';
    empty.textContent = 'Queue is empty. Append a step to begin.';
    elements.queueList.appendChild(empty);
    setButtons();
    return;
  }

  state.queue.forEach((step, index) => {
    const row = document.createElement('li');
    row.className = 'step-row';
    row.dataset.index = String(index);
    if (index === state.activeStep) {
      row.classList.add('step-row--active');
    }
    if (index === state.errorIndex) {
      row.classList.add('step-row--error');
    }

    const badge = document.createElement('span');
    badge.className = 'step-row__index';
    badge.textContent = String(index);

    const typeSelect = document.createElement('select');
    typeSelect.dataset.field = 'type';
    typeSelect.setAttribute('aria-label', `Step ${index} type`);
    typeSelect.append(
      createStepOption('move', 'Move', step.type === 'move'),
      createStepOption('turn', 'Turn', step.type === 'turn'),
      createStepOption('jump', 'Jump', step.type === 'jump')
    );

    const valueInput = document.createElement('input');
    valueInput.type = 'number';
    valueInput.dataset.field = 'value';
    valueInput.setAttribute('aria-label', `Step ${index} value`);
    valueInput.min = step.type === 'turn' ? String(-MAX_DEGREES) : '0';
    valueInput.max = step.type === 'turn' ? String(MAX_DEGREES) : String(MAX_DISTANCE);
    valueInput.step = step.type === 'turn' ? '15' : '0.25';
    valueInput.value = formatAmount(step.type === 'turn' ? step.degrees : step.distance);

    const actions = document.createElement('div');
    actions.className = 'step-row__actions';
    const actionSpecs = [
      { action: 'up', label: '↑', title: `Move step ${index} up`, disabled: index === 0 },
      { action: 'down', label: '↓', title: `Move step ${index} down`, disabled: index === state.queue.length - 1 },
      { action: 'remove', label: '×', title: `Remove step ${index}`, disabled: false }
    ];
    for (const spec of actionSpecs) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `icon-button${spec.action === 'remove' ? ' icon-button--danger' : ''}`;
      button.dataset.action = spec.action;
      button.textContent = spec.label;
      button.title = spec.title;
      button.setAttribute('aria-label', spec.title);
      button.disabled = spec.disabled || state.running;
      actions.appendChild(button);
    }

    row.append(badge, typeSelect, valueInput, actions);
    elements.queueList.appendChild(row);
  });

  setButtons();
}

function clearError() {
  state.errorIndex = null;
}

function appendStep() {
  if (state.running) {
    return;
  }
  if (state.queue.length >= MAX_QUEUE) {
    setStatus(`Queue is full (${MAX_QUEUE} steps). Nothing was appended.`, 'error');
    return;
  }
  const rawValue = elements.stepValue.value.trim();
  const amount = Number(rawValue);
  const type = elements.stepType.value;
  if (rawValue === '' || !Number.isFinite(amount)) {
    setStatus('Step value must be a finite number. Nothing was appended.', 'error');
    return;
  }
  if ((type === 'turn' && Math.abs(amount) > MAX_DEGREES) || (type !== 'turn' && (amount < 0 || amount > MAX_DISTANCE))) {
    setStatus(`Step value is out of range. Nothing was appended.`, 'error');
    return;
  }

  const step = type === 'turn' ? { type, degrees: amount } : { type, distance: amount };
  state.queue.push(step);
  clearError();
  setProgress(0);
  renderQueue();
  setStatus(`Appended step index ${state.queue.length - 1}: ${describeStep(step)}.`, 'success');
}

function describeStep(step) {
  return step.type === 'turn'
    ? `turn ${formatAmount(step.degrees)}°`
    : `${step.type} ${formatAmount(step.distance)} units`;
}

function stopPlayback(resetVisual = true) {
  state.runToken += 1;
  state.running = false;
  state.activeStep = -1;
  if (resetVisual) {
    state.visual = { ...state.pose, lift: 0 };
    updatePoseReadout();
  }
  setButtons();
}

function applySnapshot(snapshot, message, syncJson = false) {
  stopPlayback();
  state.queue = snapshot.queue.map((entry) => ({ ...entry }));
  state.start = { ...snapshot.robot };
  state.pose = { ...snapshot.robot };
  state.visual = { ...snapshot.robot, lift: 0 };
  state.completed = 0;
  clearError();
  setProgress(0);
  updateStartInputs();
  updatePoseReadout();
  if (syncJson) {
    elements.jsonInput.value = JSON.stringify(snapshot, null, 2);
  }
  renderQueue();
  setRunState('Ready', 'ready');
  setStatus(message, 'success');
}

function makeSnapshot() {
  return validateSnapshot({
    version: 1,
    queue: state.queue.map((entry) => ({ ...entry })),
    robot: { ...state.start }
  });
}

function downloadSnapshot(snapshot) {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'robot-queue-studio.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function easeInOutCubic(progress) {
  return progress < 0.5 ? 4 * progress * progress * progress : 1 - Math.pow(-2 * progress + 2, 3) / 2;
}

function computeStep(pose, step, index) {
  if (step.type === 'turn') {
    if (!isFiniteNumber(step.degrees) || Math.abs(step.degrees) > MAX_DEGREES) {
      return { error: `Step index ${index} has an invalid turn angle.` };
    }
    return {
      kind: 'turn',
      step,
      next: { x: pose.x, z: pose.z, heading: normalizeHeading(pose.heading + step.degrees) }
    };
  }

  if (!isFiniteNumber(step.distance) || step.distance < 0 || step.distance > MAX_DISTANCE) {
    return { error: `Step index ${index} has an invalid distance.` };
  }

  const headingRadians = THREE.MathUtils.degToRad(pose.heading);
  const next = {
    x: pose.x + Math.sin(headingRadians) * step.distance,
    z: pose.z - Math.cos(headingRadians) * step.distance,
    heading: normalizeHeading(pose.heading)
  };
  if (!insideBounds(next)) {
    return {
      error:
        `Step index ${index} (step ${index + 1}) would exit the arena: ` +
        `destination (${next.x.toFixed(2)}, ${next.z.toFixed(2)}) is outside ±${ARENA_HALF}.`
    };
  }
  return { kind: step.type, step, next };
}

function animateStep(result, token) {
  const startPose = { ...state.pose };
  const endPose = result.next;
  const amount = result.step.type === 'turn' ? Math.abs(result.step.degrees) : result.step.distance;
  const duration = result.kind === 'turn'
    ? Math.min(1500, Math.max(480, amount * 7))
    : Math.min(1600, Math.max(620, amount * 520));
  const jumpHeight = result.kind === 'jump' ? 1.1 + Math.min(amount * 0.16, 0.8) : 0;

  return new Promise((resolve) => {
    const startTime = performance.now();
    function frame(now) {
      if (token !== state.runToken) {
        resolve();
        return;
      }
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = easeInOutCubic(progress);

      if (result.kind === 'turn') {
        state.visual.x = startPose.x;
        state.visual.z = startPose.z;
        state.visual.heading = startPose.heading + result.step.degrees * eased;
        state.visual.lift = 0;
      } else {
        state.visual.x = THREE.MathUtils.lerp(startPose.x, endPose.x, eased);
        state.visual.z = THREE.MathUtils.lerp(startPose.z, endPose.z, eased);
        state.visual.heading = startPose.heading;
        state.visual.lift = result.kind === 'jump'
          ? Math.sin(Math.PI * progress) * jumpHeight
          : Math.sin(Math.PI * progress * 3) * 0.025;
      }

      updatePoseReadout();
      setProgress((state.completed + progress) / state.queue.length);
      if (progress < 1) {
        requestAnimationFrame(frame);
      } else {
        resolve();
      }
    }
    requestAnimationFrame(frame);
  });
}

async function playQueue() {
  if (state.running) {
    return;
  }
  if (state.queue.length === 0) {
    setStatus('Queue is empty. Append a step or load the sample first.', 'error');
    return;
  }

  clearError();
  state.running = true;
  state.completed = 0;
  state.activeStep = -1;
  const token = ++state.runToken;
  setProgress(0);
  setRunState('Running', 'running');
  setButtons();

  for (let index = 0; index < state.queue.length; index += 1) {
    if (token !== state.runToken) {
      return;
    }
    state.activeStep = index;
    renderQueue();

    const result = computeStep(state.pose, state.queue[index], index);
    if (result.error) {
      state.running = false;
      state.activeStep = -1;
      state.errorIndex = index;
      state.visual = { ...state.pose, lift: 0 };
      setProgress(state.completed / state.queue.length);
      renderQueue();
      setButtons();
      setRunState('Error', 'error');
      setStatus(`${result.error} Stopped at last valid pose (${formatPose(state.pose)}).`, 'error');
      updatePoseReadout();
      return;
    }

    setStatus(`Running step index ${index}: ${describeStep(state.queue[index])}.`, 'info');
    await animateStep(result, token);
    if (token !== state.runToken) {
      return;
    }

    state.pose = { ...result.next };
    state.visual = { ...result.next, lift: 0 };
    state.completed = index + 1;
    setProgress(state.completed / state.queue.length);
    updatePoseReadout();
  }

  state.running = false;
  state.activeStep = -1;
  setRunState('Complete', 'success');
  setStatus(`Program complete: ${state.queue.length} steps executed. Final pose (${formatPose(state.pose)}).`, 'success');
  setButtons();
  renderQueue();
}

elements.stepType.addEventListener('change', syncComposerHint);
elements.appendBtn.addEventListener('click', appendStep);
elements.stepValue.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    appendStep();
  }
});

elements.queueList.addEventListener('change', (event) => {
  if (state.running) {
    return;
  }
  const target = event.target;
  const row = target.closest('.step-row');
  if (!row || !target.dataset.field) {
    return;
  }
  const index = Number(row.dataset.index);
  const step = state.queue[index];
  if (!step) {
    return;
  }

  if (target.dataset.field === 'type') {
    const previousType = step.type;
    const nextType = target.value;
    if (!['move', 'turn', 'jump'].includes(nextType)) {
      renderQueue();
      return;
    }
    const nextStep = nextType === 'turn'
      ? { type: 'turn', degrees: previousType === 'turn' ? step.degrees : 90 }
      : { type: nextType, distance: previousType === 'turn' ? 2 : step.distance };
    state.queue[index] = nextStep;
    clearError();
    renderQueue();
    setStatus(`Step index ${index} changed to ${describeStep(nextStep)}.`, 'info');
    return;
  }

  const rawValue = target.value.trim();
  const amount = Number(rawValue);
  if (rawValue === '' || !Number.isFinite(amount)) {
    setStatus(`Step index ${index} needs a finite number. Edit rejected.`, 'error');
    renderQueue();
    return;
  }
  if ((step.type === 'turn' && Math.abs(amount) > MAX_DEGREES) || (step.type !== 'turn' && (amount < 0 || amount > MAX_DISTANCE))) {
    setStatus(`Step index ${index} value is out of range. Edit rejected.`, 'error');
    renderQueue();
    return;
  }

  const updatedStep = step.type === 'turn' ? { type: 'turn', degrees: amount } : { type: step.type, distance: amount };
  state.queue[index] = updatedStep;
  clearError();
  setProgress(0);
  renderQueue();
  setStatus(`Step index ${index} updated to ${describeStep(updatedStep)}.`, 'info');
});

elements.queueList.addEventListener('click', (event) => {
  if (state.running) {
    return;
  }
  const button = event.target.closest('button[data-action]');
  if (!button) {
    return;
  }
  const index = Number(button.closest('.step-row').dataset.index);
  const action = button.dataset.action;
  if (action === 'remove') {
    state.queue.splice(index, 1);
  } else if (action === 'up' && index > 0) {
    [state.queue[index - 1], state.queue[index]] = [state.queue[index], state.queue[index - 1]];
  } else if (action === 'down' && index < state.queue.length - 1) {
    [state.queue[index + 1], state.queue[index]] = [state.queue[index], state.queue[index + 1]];
  } else {
    return;
  }
  clearError();
  setProgress(0);
  renderQueue();
  setStatus(`Queue updated; ${state.queue.length} step${state.queue.length === 1 ? '' : 's'} remain.`, 'info');
});

elements.removeLastBtn.addEventListener('click', () => {
  if (state.running || state.queue.length === 0) {
    return;
  }
  state.queue.pop();
  clearError();
  setProgress(0);
  renderQueue();
  setStatus('Removed the last step.', 'info');
});

elements.clearQueueBtn.addEventListener('click', () => {
  if (state.running || state.queue.length === 0) {
    return;
  }
  state.queue = [];
  clearError();
  setProgress(0);
  renderQueue();
  setStatus('Queue cleared.', 'info');
});

for (const input of [elements.startX, elements.startZ, elements.startHeading]) {
  input.addEventListener('change', () => {
    if (state.running) {
      return;
    }
    const rawX = elements.startX.value.trim();
    const rawZ = elements.startZ.value.trim();
    const rawHeading = elements.startHeading.value.trim();
    const nextX = Number(rawX);
    const nextZ = Number(rawZ);
    const nextHeading = Number(rawHeading);

    if (
      rawX === '' || rawZ === '' || rawHeading === '' ||
      !Number.isFinite(nextX) || !Number.isFinite(nextZ) || !Number.isFinite(nextHeading) ||
      !insideBounds({ x: nextX, z: nextZ }) ||
      Math.abs(nextHeading) > MAX_DEGREES
    ) {
      updateStartInputs();
      setStatus('Start pose is out of range. It must stay inside ±6 with heading within ±360°.', 'error');
      return;
    }

    state.start = { x: nextX, z: nextZ, heading: normalizeHeading(nextHeading) };
    state.pose = { ...state.start };
    state.visual = { ...state.start, lift: 0 };
    clearError();
    setProgress(0);
    updateStartInputs();
    updatePoseReadout();
    setStatus(`Start pose set to ${formatPose(state.start)}.`, 'success');
  });
}

elements.playBtn.addEventListener('click', playQueue);

elements.resetBtn.addEventListener('click', () => {
  stopPlayback();
  state.pose = { ...state.start };
  state.visual = { ...state.start, lift: 0 };
  state.completed = 0;
  clearError();
  setProgress(0);
  renderQueue();
  updatePoseReadout();
  setRunState('Ready', 'ready');
  setStatus(`Reset to start pose (${formatPose(state.start)}).`, 'info');
});

elements.loadSampleBtn.addEventListener('click', async () => {
  if (state.running) {
    return;
  }
  try {
    const response = await fetch('./fixtures/iq-sample.json', { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const snapshot = parseSnapshot(await response.text());
    applySnapshot(snapshot, 'Sample loaded from ./fixtures/iq-sample.json.', true);
  } catch (error) {
    setStatus(`Load Sample rejected: ${error.message}. State unchanged.`, 'error');
  }
});

elements.saveBtn.addEventListener('click', () => {
  let snapshot;
  try {
    snapshot = makeSnapshot();
  } catch (error) {
    setStatus(`Save rejected: ${error.message}.`, 'error');
    return;
  }

  const text = JSON.stringify(snapshot, null, 2);
  elements.jsonInput.value = text;
  let storageMessage = 'Saved to localStorage';
  try {
    window.localStorage.setItem(STORAGE_KEY, text);
  } catch (error) {
    storageMessage = `localStorage unavailable (${error.message})`;
  }
  downloadSnapshot(snapshot);
  setStatus(`${storageMessage} and downloaded robot-queue-studio.json.`, 'success');
});

elements.loadJsonBtn.addEventListener('click', () => {
  let snapshot;
  try {
    snapshot = parseSnapshot(elements.jsonInput.value);
  } catch (error) {
    setStatus(`Load JSON rejected: ${error.message}. State unchanged.`, 'error');
    return;
  }
  applySnapshot(snapshot, `JSON snapshot loaded with ${snapshot.queue.length} step${snapshot.queue.length === 1 ? '' : 's'}.`);
});

elements.restoreSavedBtn.addEventListener('click', () => {
  if (state.running) {
    return;
  }
  let stored;
  try {
    stored = window.localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    setStatus(`Restore Saved failed: ${error.message}. State unchanged.`, 'error');
    return;
  }
  if (!stored) {
    setStatus('No saved snapshot found in localStorage.', 'error');
    return;
  }
  let snapshot;
  try {
    snapshot = parseSnapshot(stored);
  } catch (error) {
    setStatus(`Restore Saved rejected corrupted data: ${error.message}. State unchanged.`, 'error');
    return;
  }
  applySnapshot(snapshot, 'Saved snapshot restored from localStorage.', true);
});

function applyVisual() {
  robot.position.set(state.visual.x, state.visual.lift, state.visual.z);
  robot.rotation.y = -THREE.MathUtils.degToRad(state.visual.heading);
  const lift = Math.max(0, state.visual.lift);
  robotShadow.position.x = state.visual.x;
  robotShadow.position.z = state.visual.z;
  robotShadow.scale.setScalar(1 - Math.min(lift * 0.18, 0.34));
  robotShadow.material.opacity = 0.32 - Math.min(lift * 0.09, 0.16);
}

let cameraFramed = false;
function resizeRenderer() {
  const width = Math.max(1, elements.sceneHost.clientWidth);
  const height = Math.max(1, elements.sceneHost.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  if (!cameraFramed) {
    const aspect = camera.aspect;
    const distance = aspect < 1 ? 22 : 18.5;
    camera.position.copy(new THREE.Vector3(10, 13, 16).normalize().multiplyScalar(distance));
    camera.lookAt(controls.target);
    controls.update();
    cameraFramed = true;
  }
}

if ('ResizeObserver' in window) {
  new ResizeObserver(resizeRenderer).observe(elements.sceneHost);
}
window.addEventListener('resize', resizeRenderer);
resizeRenderer();

function renderFrame(now) {
  requestAnimationFrame(renderFrame);
  controls.update();
  applyVisual();
  const seconds = now * 0.001;
  beaconMaterials.forEach((material, index) => {
    material.emissiveIntensity = 1.15 + Math.sin(seconds * 2.2 + index) * 0.4;
  });
  antennaMaterial.emissiveIntensity = 1.6 + Math.sin(seconds * 3.4) * 0.5;
  renderer.render(scene, camera);
}

syncComposerHint();
updateStartInputs();
updatePoseReadout();
renderQueue();
setRunState('Ready', 'ready');
setStatus('Ready. Sample routine staged.');
requestAnimationFrame(renderFrame);
