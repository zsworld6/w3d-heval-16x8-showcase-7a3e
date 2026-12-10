import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const ARENA_HALF = 5;
const ROBOT_RADIUS = 0.38;
const CENTER_LIMIT = ARENA_HALF - ROBOT_RADIUS;
const MAX_QUEUE = 24;
const STORAGE_KEY = 'robot-queue-studio:snapshot:v1';
const SAMPLE_URL = './fixtures/iq-sample.json';

const COMMAND_CONFIG = {
  move: {
    key: 'distance',
    label: 'Distance',
    unit: 'units',
    min: 0.5,
    max: 6,
    step: 0.5,
    defaultValue: 1
  },
  turn: {
    key: 'degrees',
    label: 'Degrees',
    unit: 'deg',
    min: -360,
    max: 360,
    step: 15,
    defaultValue: 90
  },
  jump: {
    key: 'distance',
    label: 'Distance',
    unit: 'units',
    min: 0.5,
    max: 6,
    step: 0.5,
    defaultValue: 1
  }
};

const DEFAULT_QUEUE = [
  { type: 'move', distance: 1 },
  { type: 'turn', degrees: 90 },
  { type: 'jump', distance: 1 },
  { type: 'move', distance: 2 }
];

const DEFAULT_ROBOT = { x: 0, z: 0, heading: 0 };

const ui = {
  scene: document.getElementById('scene'),
  statusLabel: document.getElementById('status-label'),
  statePill: document.getElementById('state-pill'),
  status: document.getElementById('status'),
  error: document.getElementById('error'),
  poseX: document.getElementById('pose-x'),
  poseZ: document.getElementById('pose-z'),
  poseHeading: document.getElementById('pose-heading'),
  activeStep: document.getElementById('active-step'),
  appendForm: document.getElementById('append-form'),
  commandType: document.getElementById('command-type'),
  commandValue: document.getElementById('command-value'),
  commandValueLabel: document.getElementById('command-value-label'),
  commandUnit: document.getElementById('command-unit'),
  appendBtn: document.getElementById('append-btn'),
  removeLast: document.getElementById('remove-last'),
  queueList: document.getElementById('queue-list'),
  queueCount: document.getElementById('queue-count'),
  queueEmpty: document.getElementById('queue-empty'),
  playBtn: document.getElementById('play-btn'),
  loadSampleBtn: document.getElementById('load-sample-btn'),
  saveBtn: document.getElementById('save-btn'),
  loadJsonBtn: document.getElementById('load-json-btn'),
  resetBtn: document.getElementById('reset-btn'),
  jsonFile: document.getElementById('json-file'),
  jsonInput: document.getElementById('json-input')
};

let state = {
  version: 1,
  queue: copyQueue(DEFAULT_QUEUE),
  robot: { ...DEFAULT_ROBOT }
};

const runtime = {
  playing: false,
  token: 0,
  activeIndex: -1,
  rejectedIndex: -1
};

const visualState = {
  lift: 0,
  tilt: 0,
  wheelSpin: 0
};

let visualPose = { ...DEFAULT_ROBOT };
let lastWrittenJson = '';
let scene;
let camera;
let renderer;
let controls;
let robot;
let trailGroup = null;
const animationClock = new THREE.Clock();

function copyQueue(queue) {
  return queue.map((step) => ({ ...step }));
}

function cloneSnapshot(snapshot) {
  return {
    version: 1,
    queue: copyQueue(snapshot.queue),
    robot: { ...snapshot.robot }
  };
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function round(value) {
  return Math.round(value * 1000000) / 1000000;
}

function normalizeHeading(degrees) {
  let result = degrees % 360;
  if (result < 0) result += 360;
  return result === -0 ? 0 : result;
}

function configFor(type) {
  return COMMAND_CONFIG[type];
}

function stepValue(step) {
  return step[configFor(step.type).key];
}

function validateStep(rawStep, index) {
  if (!isObject(rawStep)) {
    throw new Error(`queue[${index}] must be an object`);
  }
  if (!Object.hasOwn(COMMAND_CONFIG, rawStep.type)) {
    throw new Error(`queue[${index}].type must be move, turn or jump`);
  }
  const config = configFor(rawStep.type);
  const value = rawStep[config.key];
  if (!isFiniteNumber(value)) {
    throw new Error(`queue[${index}].${config.key} must be a finite number`);
  }
  if (value < config.min || value > config.max) {
    throw new Error(
      `queue[${index}].${config.key} out of range (${config.min} to ${config.max})`
    );
  }
  return { type: rawStep.type, [config.key]: value };
}

function validateSnapshot(raw) {
  if (!isObject(raw)) {
    throw new Error('root must be a JSON object');
  }
  if (raw.version !== 1) {
    throw new Error('version out of range (expected 1)');
  }
  if (!Array.isArray(raw.queue)) {
    throw new Error('queue must be an array');
  }
  if (raw.queue.length > MAX_QUEUE) {
    throw new Error(`queue length out of range (0 to ${MAX_QUEUE})`);
  }
  const queue = raw.queue.map(validateStep);
  if (!isObject(raw.robot)) {
    throw new Error('robot must be an object');
  }
  const { x, z, heading } = raw.robot;
  if (!isFiniteNumber(x) || !isFiniteNumber(z) || !isFiniteNumber(heading)) {
    throw new Error('robot.x, robot.z and robot.heading must be finite numbers');
  }
  if (Math.abs(x) > CENTER_LIMIT) {
    throw new Error(`robot.x out of range (${-CENTER_LIMIT} to ${CENTER_LIMIT})`);
  }
  if (Math.abs(z) > CENTER_LIMIT) {
    throw new Error(`robot.z out of range (${-CENTER_LIMIT} to ${CENTER_LIMIT})`);
  }
  if (heading < -360 || heading > 360) {
    throw new Error('robot.heading out of range (-360 to 360)');
  }
  return {
    version: 1,
    queue,
    robot: { x, z, heading: normalizeHeading(heading) }
  };
}

function snapshotText() {
  return JSON.stringify(
    {
      version: 1,
      queue: state.queue,
      robot: state.robot
    },
    null,
    2
  );
}

function writeJsonWorkspace(text) {
  ui.jsonInput.value = text;
  lastWrittenJson = text;
}

function jsonWorkspaceEdited() {
  return ui.jsonInput.value !== lastWrittenJson;
}

function setStatus(message, mode = 'ready') {
  const labels = {
    ready: 'READY',
    running: 'RUNNING',
    success: 'DONE',
    error: 'ERROR'
  };
  ui.status.textContent = message;
  ui.statusLabel.textContent = labels[mode] || 'READY';
  ui.statePill.className = 'state-pill';
  if (mode === 'running') ui.statePill.classList.add('is-running');
  if (mode === 'success') ui.statePill.classList.add('is-success');
  if (mode === 'error') ui.statePill.classList.add('is-error');
}

function clearError() {
  ui.error.textContent = '';
  ui.error.classList.remove('is-visible');
}

function showError(message) {
  ui.error.textContent = message;
  ui.error.classList.add('is-visible');
  console.error(message);
}

function rejectSnapshot(message) {
  const text = `Snapshot rejected: ${message}. Queue and pose were not changed.`;
  setStatus(text, 'error');
  showError(text);
  console.warn('Robot Queue Studio:', message);
  return false;
}

function makeMaterial(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.45,
    metalness: 0.35,
    ...options
  });
}

function addMesh(parent, geometry, material, position, rotation) {
  const mesh = new THREE.Mesh(geometry, material);
  if (position) mesh.position.set(...position);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function createArena(targetScene) {
  const outer = addMesh(
    targetScene,
    new THREE.PlaneGeometry(60, 60),
    makeMaterial(0x07111c, { roughness: 1, metalness: 0 }),
    [0, -0.09, 0],
    [-Math.PI / 2, 0, 0]
  );
  outer.castShadow = false;

  const outerGrid = new THREE.GridHelper(30, 30, 0x214356, 0x122a3b);
  outerGrid.position.y = -0.075;
  outerGrid.material.transparent = true;
  outerGrid.material.opacity = 0.35;
  targetScene.add(outerGrid);

  const floor = addMesh(
    targetScene,
    new THREE.PlaneGeometry(10, 10),
    makeMaterial(0x142a3c, { roughness: 0.88, metalness: 0.08 }),
    [0, 0, 0],
    [-Math.PI / 2, 0, 0]
  );
  floor.castShadow = false;

  const tileMaterial = new THREE.MeshBasicMaterial({
    color: 0x68d8e4,
    transparent: true,
    opacity: 0.022,
    depthWrite: false
  });
  const tileGeometry = new THREE.PlaneGeometry(0.98, 0.98);
  for (let column = 0; column < 10; column += 1) {
    for (let row = 0; row < 10; row += 1) {
      if ((column + row) % 2 !== 0) continue;
      const tile = new THREE.Mesh(tileGeometry, tileMaterial);
      tile.rotation.x = -Math.PI / 2;
      tile.position.set(-4.5 + column, 0.006, -4.5 + row);
      targetScene.add(tile);
    }
  }

  const fineGrid = new THREE.GridHelper(10, 20, 0x3f7c92, 0x285065);
  fineGrid.position.y = 0.012;
  fineGrid.material.transparent = true;
  fineGrid.material.opacity = 0.16;
  targetScene.add(fineGrid);

  const grid = new THREE.GridHelper(10, 10, 0x62d9e5, 0x3c7890);
  grid.position.y = 0.018;
  grid.material.transparent = true;
  grid.material.opacity = 0.58;
  targetScene.add(grid);

  const axisMaterial = new THREE.MeshBasicMaterial({
    color: 0x5adbe5,
    transparent: true,
    opacity: 0.34
  });
  addMesh(targetScene, new THREE.BoxGeometry(10, 0.008, 0.025), axisMaterial, [0, 0.023, 0]);
  addMesh(targetScene, new THREE.BoxGeometry(0.025, 0.008, 10), axisMaterial, [0, 0.023, 0]);

  const wallMaterial = makeMaterial(0x1b3448, { roughness: 0.44, metalness: 0.65 });
  const wallTopMaterial = makeMaterial(0x64dbe7, {
    emissive: 0x1b8b9c,
    emissiveIntensity: 1.2,
    roughness: 0.3,
    metalness: 0.45
  });
  const wallInnerMaterial = new THREE.MeshBasicMaterial({
    color: 0x4ed4df,
    transparent: true,
    opacity: 0.38
  });
  const postMaterial = makeMaterial(0x24445a, { roughness: 0.35, metalness: 0.7 });
  const slatMaterial = makeMaterial(0x315b73, { roughness: 0.6, metalness: 0.5 });

  const wallSpecs = [
    { position: [0, 0.35, -5.09], size: [10.38, 0.7, 0.2] },
    { position: [0, 0.35, 5.09], size: [10.38, 0.7, 0.2] },
    { position: [-5.09, 0.35, 0], size: [0.2, 0.7, 10.38] },
    { position: [5.09, 0.35, 0], size: [0.2, 0.7, 10.38] }
  ];

  wallSpecs.forEach((wall, index) => {
    addMesh(targetScene, new THREE.BoxGeometry(...wall.size), wallMaterial, wall.position);
    const railSize = [
      index < 2 ? 10.38 : 0.24,
      0.045,
      index < 2 ? 0.24 : 10.38
    ];
    addMesh(targetScene, new THREE.BoxGeometry(...railSize), wallTopMaterial, [
      wall.position[0],
      0.72,
      wall.position[2]
    ]);
    const innerSize = [
      index < 2 ? 10.1 : 0.012,
      0.025,
      index < 2 ? 0.012 : 10.1
    ];
    const innerOffset = wall.position[2] < 0 || wall.position[0] < 0 ? 0.105 : -0.105;
    const innerPosition = index < 2
      ? [0, 0.2, wall.position[2] + innerOffset]
      : [wall.position[0] + innerOffset, 0.2, 0];
    addMesh(targetScene, new THREE.BoxGeometry(...innerSize), wallInnerMaterial, innerPosition);
  });

  for (let index = -4; index <= 4; index += 1) {
    const slatGeometryX = new THREE.BoxGeometry(0.035, 0.44, 0.012);
    const slatGeometryZ = new THREE.BoxGeometry(0.012, 0.44, 0.035);
    addMesh(targetScene, slatGeometryX, slatMaterial, [index, 0.35, -4.985]);
    addMesh(targetScene, slatGeometryX, slatMaterial, [index, 0.35, 4.985]);
    addMesh(targetScene, slatGeometryZ, slatMaterial, [-4.985, 0.35, index]);
    addMesh(targetScene, slatGeometryZ, slatMaterial, [4.985, 0.35, index]);
  }

  const beaconGeometry = new THREE.SphereGeometry(0.1, 16, 12);
  const beaconMaterials = [
    new THREE.MeshBasicMaterial({ color: 0xffba58 }),
    new THREE.MeshBasicMaterial({ color: 0x5adbe5 })
  ];
  [-5.09, 5.09].forEach((x, xIndex) => {
    [-5.09, 5.09].forEach((z, zIndex) => {
      addMesh(targetScene, new THREE.BoxGeometry(0.36, 1.1, 0.36), postMaterial, [x, 0.55, z]);
      const beacon = new THREE.Mesh(beaconGeometry, beaconMaterials[(xIndex + zIndex) % 2]);
      beacon.position.set(x, 1.16, z);
      targetScene.add(beacon);
    });
  });
}

function createRobot() {
  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis);

  const shell = makeMaterial(0xd9e7ef, { roughness: 0.38, metalness: 0.46 });
  const shellDark = makeMaterial(0x244157, { roughness: 0.44, metalness: 0.58 });
  const tire = makeMaterial(0x101b29, { roughness: 0.83, metalness: 0.12 });
  const cyan = makeMaterial(0x5adbe5, {
    emissive: 0x1a8d9c,
    emissiveIntensity: 1.05,
    roughness: 0.26,
    metalness: 0.4
  });
  const amber = makeMaterial(0xffba58, {
    emissive: 0xc96b16,
    emissiveIntensity: 1.35,
    roughness: 0.28,
    metalness: 0.25
  });
  const panel = makeMaterial(0x0b2031, { roughness: 0.3, metalness: 0.7 });

  addMesh(chassis, new THREE.BoxGeometry(1.12, 0.2, 0.92), shellDark, [0, 0.54, 0]);
  addMesh(chassis, new THREE.BoxGeometry(1.02, 0.86, 0.78), shell, [0, 1.12, 0]);
  addMesh(chassis, new THREE.BoxGeometry(0.86, 0.1, 0.64), shellDark, [0, 1.58, 0]);
  addMesh(chassis, new THREE.BoxGeometry(0.6, 0.4, 0.045), panel, [0, 1.18, 0.41]);
  addMesh(chassis, new THREE.BoxGeometry(0.36, 0.055, 0.02), cyan, [0, 1.27, 0.44]);
  addMesh(chassis, new THREE.BoxGeometry(0.2, 0.055, 0.02), amber, [0, 1.09, 0.44]);

  addMesh(chassis, new THREE.BoxGeometry(0.82, 0.56, 0.66), shell, [0, 1.86, 0]);
  addMesh(chassis, new THREE.BoxGeometry(0.64, 0.24, 0.045), panel, [0, 1.88, 0.35]);
  addMesh(chassis, new THREE.BoxGeometry(0.48, 0.11, 0.018), cyan, [0, 1.9, 0.38]);
  addMesh(chassis, new THREE.CylinderGeometry(0.025, 0.025, 0.28, 10), shellDark, [0.25, 2.28, 0]);
  addMesh(chassis, new THREE.SphereGeometry(0.065, 12, 10), amber, [0.25, 2.45, 0]);

  [-0.46, 0.46].forEach((x) => {
    addMesh(chassis, new THREE.CylinderGeometry(0.085, 0.085, 0.09, 14), cyan, [x, 1.86, 0], [0, 0, Math.PI / 2]);
  });

  [-0.66, 0.66].forEach((x, index) => {
    addMesh(chassis, new THREE.CapsuleGeometry(0.12, 0.42, 4, 8), shellDark, [x, 1.16, 0], [0, 0, index === 0 ? -0.12 : 0.12]);
    addMesh(chassis, new THREE.SphereGeometry(0.14, 14, 10), cyan, [x * 1.06, 0.83, 0.05]);
  });

  const wheels = [];
  [-0.59, 0.59].forEach((x) => {
    [-0.28, 0.28].forEach((z) => {
      const wheel = addMesh(
        chassis,
        new THREE.CylinderGeometry(0.23, 0.23, 0.15, 24),
        tire,
        [x, 0.29, z],
        [0, 0, Math.PI / 2]
      );
      wheels.push(wheel);
      addMesh(
        chassis,
        new THREE.CylinderGeometry(0.105, 0.105, 0.16, 18),
        cyan,
        [x, 0.29, z],
        [0, 0, Math.PI / 2]
      );
    });
  });

  addMesh(chassis, new THREE.TorusGeometry(0.2, 0.035, 8, 20), shellDark, [0, 1.34, 0.4]);
  const nose = addMesh(
    chassis,
    new THREE.ConeGeometry(0.2, 0.52, 4),
    amber,
    [0, 1.34, 0.66],
    [Math.PI / 2, Math.PI / 4, 0]
  );
  const floorArrow = addMesh(
    chassis,
    new THREE.ConeGeometry(0.15, 0.34, 3),
    new THREE.MeshBasicMaterial({ color: 0xffba58, transparent: true, opacity: 0.9 }),
    [0, 0.075, 0.86],
    [Math.PI / 2, Math.PI / 2, 0]
  );
  floorArrow.castShadow = false;

  const noseLight = new THREE.PointLight(0xffba58, 0.7, 2.5);
  noseLight.position.set(0, 1.34, 0.9);
  chassis.add(noseLight);

  return { root, chassis, wheels, nose, floorArrow };
}

function initScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x08131f);
  scene.fog = new THREE.FogExp2(0x08131f, 0.018);

  camera = new THREE.PerspectiveCamera(44, 1, 0.1, 120);
  camera.position.set(10.5, 10.4, 13.5);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  ui.scene.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.65, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 7;
  controls.maxDistance = 34;
  controls.minPolarAngle = 0.18;
  controls.maxPolarAngle = 1.43;
  controls.enablePan = true;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xa4ddf0, 0x07101a, 1.65));
  const key = new THREE.DirectionalLight(0xffffff, 2.35);
  key.position.set(7, 14, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -10;
  key.shadow.camera.right = 10;
  key.shadow.camera.top = 10;
  key.shadow.camera.bottom = -10;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 35;
  key.shadow.bias = -0.0004;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x5adbe5, 0.8);
  fill.position.set(-9, 6, -7);
  scene.add(fill);
  const warm = new THREE.PointLight(0xffba58, 1.1, 18);
  warm.position.set(-5, 3, 5);
  scene.add(warm);

  createArena(scene);
  robot = createRobot();
  scene.add(robot.root);

  resizeRenderer();
  const observer = new ResizeObserver(resizeRenderer);
  observer.observe(ui.scene);
  window.addEventListener('resize', resizeRenderer);
  requestAnimationFrame(renderFrame);
}

function resizeRenderer() {
  const width = ui.scene.clientWidth;
  const height = ui.scene.clientHeight;
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

function renderFrame() {
  requestAnimationFrame(renderFrame);
  const elapsed = animationClock.getElapsedTime();
  const idleBob = runtime.playing ? 0 : Math.sin(elapsed * 2.1) * 0.014;
  robot.chassis.position.y = visualState.lift + idleBob;
  robot.chassis.rotation.x = visualState.tilt;
  robot.nose.material.emissiveIntensity = 1.2 + Math.sin(elapsed * 3.4) * 0.28;
  robot.floorArrow.material.opacity = 0.72 + Math.sin(elapsed * 3.4) * 0.18;
  robot.wheels.forEach((wheel) => {
    wheel.rotation.y = visualState.wheelSpin;
  });
  controls.update();
  renderer.render(scene, camera);
}

function applyVisualPose(pose) {
  visualPose = { ...pose };
  robot.root.position.set(pose.x, 0, pose.z);
  robot.root.rotation.y = THREE.MathUtils.degToRad(pose.heading);
  ui.poseX.textContent = pose.x.toFixed(2);
  ui.poseZ.textContent = pose.z.toFixed(2);
  ui.poseHeading.textContent = `${Math.round(normalizeHeading(pose.heading))}°`;
}

function commitPose(pose) {
  state.robot = {
    x: round(pose.x),
    z: round(pose.z),
    heading: round(normalizeHeading(pose.heading))
  };
  applyVisualPose(state.robot);
}

function disposeTrail() {
  if (!trailGroup) return;
  scene.remove(trailGroup);
  trailGroup.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) child.material.dispose();
  });
  trailGroup = null;
}

function drawTrail(from, to, type, jumpHeight) {
  disposeTrail();
  const points = [];
  for (let index = 0; index <= 48; index += 1) {
    const fraction = index / 48;
    points.push(
      new THREE.Vector3(
        THREE.MathUtils.lerp(from.x, to.x, fraction),
        type === 'jump' ? 0.08 + Math.sin(Math.PI * fraction) * jumpHeight : 0.06,
        THREE.MathUtils.lerp(from.z, to.z, fraction)
      )
    );
  }
  trailGroup = new THREE.Group();
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({
      color: type === 'jump' ? 0xffba58 : 0x5adbe5,
      transparent: true,
      opacity: 0.82,
      depthWrite: false
    })
  );
  trailGroup.add(line);
  const marker = new THREE.Mesh(
    new THREE.TorusGeometry(0.18, 0.018, 8, 28),
    new THREE.MeshBasicMaterial({
      color: type === 'jump' ? 0xffba58 : 0x5adbe5,
      transparent: true,
      opacity: 0.72
    })
  );
  marker.rotation.x = -Math.PI / 2;
  marker.position.set(to.x, 0.035, to.z);
  trailGroup.add(marker);
  scene.add(trailGroup);
}

function setQueueEditingDisabled(disabled) {
  ui.queueList.querySelectorAll('select, input, button').forEach((element) => {
    element.disabled = disabled;
  });
  ui.appendBtn.disabled = disabled;
  ui.removeLast.disabled = disabled;
  ui.commandType.disabled = disabled;
  ui.commandValue.disabled = disabled;
}

function renderActiveRows() {
  ui.queueList.querySelectorAll('.queue-row').forEach((row) => {
    const index = Number(row.dataset.index);
    row.classList.toggle('is-active', index === runtime.activeIndex);
    row.classList.toggle('is-rejected', index === runtime.rejectedIndex);
  });
}

function makeQueueRow(step, index) {
  const config = configFor(step.type);
  const row = document.createElement('div');
  row.className = 'queue-row';
  row.dataset.index = String(index);
  row.dataset.testid = `queue-row-${index}`;

  const badge = document.createElement('span');
  badge.className = 'row-index';
  badge.textContent = String(index + 1).padStart(2, '0');

  const select = document.createElement('select');
  select.dataset.action = 'step-type';
  select.setAttribute('aria-label', `Command type for step index ${index}`);
  ['move', 'turn', 'jump'].forEach((type) => {
    const option = document.createElement('option');
    option.value = type;
    option.textContent = type;
    select.appendChild(option);
  });
  select.value = step.type;

  const input = document.createElement('input');
  input.type = 'number';
  input.min = String(config.min);
  input.max = String(config.max);
  input.step = String(config.step);
  input.value = String(stepValue(step));
  input.dataset.action = 'step-value';
  input.setAttribute('aria-label', `${config.label} for step index ${index}`);

  const remove = document.createElement('button');
  remove.className = 'row-remove';
  remove.type = 'button';
  remove.textContent = '×';
  remove.dataset.action = 'remove-step';
  remove.setAttribute('aria-label', `Remove step index ${index}`);

  select.addEventListener('change', () => changeStepType(index, select.value));
  input.addEventListener('input', () => updateStepValue(index, input.value, input));
  input.addEventListener('change', () => clampStepValue(index, input));
  remove.addEventListener('click', () => removeStep(index));

  row.append(badge, select, input, remove);
  return row;
}

function renderQueue() {
  ui.queueList.replaceChildren();
  state.queue.forEach((step, index) => {
    ui.queueList.appendChild(makeQueueRow(step, index));
  });
  ui.queueCount.textContent = `${state.queue.length} ${state.queue.length === 1 ? 'step' : 'steps'}`;
  ui.queueEmpty.hidden = state.queue.length > 0;
  renderActiveRows();
  setQueueEditingDisabled(runtime.playing);
}

function updateComposerForType() {
  const config = configFor(ui.commandType.value);
  ui.commandValue.min = String(config.min);
  ui.commandValue.max = String(config.max);
  ui.commandValue.step = String(config.step);
  ui.commandValue.value = String(config.defaultValue);
  ui.commandValueLabel.textContent = config.label;
  ui.commandUnit.textContent = config.unit;
}

function readComposerValue() {
  const config = configFor(ui.commandType.value);
  const value = Number(ui.commandValue.value);
  if (ui.commandValue.value.trim() === '' || !isFiniteNumber(value)) {
    throw new Error(`Command ${config.key} must be a finite number`);
  }
  if (value < config.min || value > config.max) {
    throw new Error(`Command ${config.key} out of range (${config.min} to ${config.max})`);
  }
  return { type: ui.commandType.value, [config.key]: value };
}

function appendStep(event) {
  event.preventDefault();
  if (runtime.playing) return;
  let step;
  try {
    step = readComposerValue();
  } catch (error) {
    setStatus(`Append rejected: ${error.message}`, 'error');
    showError(`Append rejected: ${error.message}`);
    return;
  }
  if (state.queue.length >= MAX_QUEUE) {
    setStatus(`Append rejected: queue length limit is ${MAX_QUEUE}.`, 'error');
    showError(`Append rejected: queue length limit is ${MAX_QUEUE}.`);
    return;
  }
  state.queue.push(step);
  runtime.rejectedIndex = -1;
  renderQueue();
  ui.queueList.scrollTop = ui.queueList.scrollHeight;
  clearError();
  setStatus(`Appended ${step.type} at step index ${state.queue.length - 1}.`, 'ready');
}

function changeStepType(index, type) {
  if (runtime.playing || !Object.hasOwn(COMMAND_CONFIG, type)) return;
  const config = configFor(type);
  state.queue[index] = { type, [config.key]: config.defaultValue };
  runtime.rejectedIndex = -1;
  renderQueue();
  clearError();
  setStatus(`Step index ${index} changed to ${type}.`, 'ready');
}

function updateStepValue(index, rawValue, input) {
  if (runtime.playing) return;
  const step = state.queue[index];
  if (!step) return;
  const config = configFor(step.type);
  const value = Number(rawValue);
  if (rawValue.trim() === '' || !isFiniteNumber(value) || value < config.min || value > config.max) {
    input.setAttribute('aria-invalid', 'true');
    return;
  }
  step[config.key] = value;
  input.removeAttribute('aria-invalid');
  runtime.rejectedIndex = -1;
  renderActiveRows();
  setStatus(`Step index ${index} updated to ${value} ${config.unit}.`, 'ready');
}

function clampStepValue(index, input) {
  const step = state.queue[index];
  if (!step) return;
  const config = configFor(step.type);
  let value = Number(input.value);
  if (input.value.trim() === '' || !isFiniteNumber(value)) {
    value = config.defaultValue;
  } else {
    value = THREE.MathUtils.clamp(value, config.min, config.max);
  }
  input.value = String(value);
  updateStepValue(index, input.value, input);
}

function removeStep(index) {
  if (runtime.playing || index < 0 || index >= state.queue.length) return;
  state.queue.splice(index, 1);
  runtime.rejectedIndex = -1;
  renderQueue();
  clearError();
  setStatus(`Removed step index ${index}.`, 'ready');
}

function removeLastStep() {
  removeStep(state.queue.length - 1);
}

function cancelPlayback() {
  runtime.token += 1;
  runtime.playing = false;
  runtime.activeIndex = -1;
  runtime.rejectedIndex = -1;
  visualState.lift = 0;
  visualState.tilt = 0;
  ui.playBtn.disabled = false;
  ui.activeStep.textContent = 'No active step';
  setQueueEditingDisabled(false);
  renderActiveRows();
}

function finishPlayback() {
  runtime.playing = false;
  runtime.activeIndex = -1;
  ui.playBtn.disabled = false;
  ui.activeStep.textContent = 'No active step';
  setQueueEditingDisabled(false);
  renderActiveRows();
}

function isInsideBounds(x, z) {
  return Math.abs(x) <= CENTER_LIMIT + 1e-7 && Math.abs(z) <= CENTER_LIMIT + 1e-7;
}

function pathStaysInside(from, to) {
  for (let sample = 0; sample <= 32; sample += 1) {
    const fraction = sample / 32;
    const x = THREE.MathUtils.lerp(from.x, to.x, fraction);
    const z = THREE.MathUtils.lerp(from.z, to.z, fraction);
    if (!isInsideBounds(x, z)) return false;
  }
  return true;
}

function planStep(step, from) {
  if (step.type === 'turn') {
    return { ...from, heading: from.heading + step.degrees };
  }
  const radians = THREE.MathUtils.degToRad(from.heading);
  const distance = step.distance;
  return {
    x: from.x + Math.sin(radians) * distance,
    z: from.z + Math.cos(radians) * distance,
    heading: from.heading
  };
}

function easeInOutCubic(value) {
  return value < 0.5
    ? 4 * value * value * value
    : 1 - Math.pow(-2 * value + 2, 3) / 2;
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

async function animateStep(step, from, to, token) {
  const distance = step.type === 'turn' ? 0 : step.distance;
  const duration = step.type === 'turn'
    ? 340 + Math.abs(step.degrees) * 1.5
    : 300 + distance * 250 + (step.type === 'jump' ? 220 : 0);
  const jumpHeight = step.type === 'jump' ? Math.min(2.2, 0.7 + distance * 0.3) : 0;
  if (step.type !== 'turn') drawTrail(from, to, step.type, jumpHeight);
  const start = performance.now();
  let progress = 0;
  while (progress < 1) {
    await nextFrame();
    if (token !== runtime.token || !runtime.playing) return false;
    progress = Math.min(1, (performance.now() - start) / duration);
    const eased = easeInOutCubic(progress);
    applyVisualPose({
      x: THREE.MathUtils.lerp(from.x, to.x, eased),
      z: THREE.MathUtils.lerp(from.z, to.z, eased),
      heading: THREE.MathUtils.lerp(from.heading, to.heading, eased)
    });
    if (step.type === 'jump') {
      visualState.lift = Math.sin(Math.PI * progress) * jumpHeight;
      visualState.tilt = -Math.sin(Math.PI * progress) * 0.15;
    } else if (step.type === 'move') {
      visualState.lift = Math.sin(progress * Math.PI) * 0.035;
      visualState.tilt = Math.sin(progress * Math.PI * 2) * 0.012;
    }
    visualState.wheelSpin -= distance * 0.045;
  }
  visualState.lift = 0;
  visualState.tilt = 0;
  commitPose(to);
  return true;
}

function boundError(index, reason) {
  const message = `Error at step index ${index} (queue[${index}], step ${index + 1}): ${reason}. Stopped at last valid pose.`;
  runtime.rejectedIndex = index;
  commitPose(state.robot);
  finishPlayback();
  renderActiveRows();
  showError(message);
  setStatus(message, 'error');
  ui.activeStep.textContent = `Rejected step index ${index}`;
}

async function play() {
  if (runtime.playing) return;
  try {
    validateSnapshot({ version: 1, queue: state.queue, robot: state.robot });
  } catch (error) {
    const message = `Cannot play: ${error.message}`;
    showError(message);
    setStatus(message, 'error');
    return;
  }
  clearError();
  disposeTrail();
  runtime.playing = true;
  runtime.token += 1;
  runtime.rejectedIndex = -1;
  const token = runtime.token;
  ui.playBtn.disabled = true;
  setQueueEditingDisabled(true);
  setStatus(`Playing ${state.queue.length} queued instructions.`, 'running');
  let completed = 0;
  let rejected = false;

  for (let index = 0; index < state.queue.length; index += 1) {
    if (token !== runtime.token || !runtime.playing) return;
    const step = state.queue[index];
    const from = { ...state.robot };
    runtime.activeIndex = index;
    renderActiveRows();
    ui.activeStep.textContent = `Active step index ${index}`;

    if (!isInsideBounds(from.x, from.z)) {
      boundError(index, `step start (${from.x.toFixed(2)}, ${from.z.toFixed(2)}) is outside arena bounds`);
      rejected = true;
      break;
    }

    const to = planStep(step, from);
    if (!pathStaysInside(from, to)) {
      boundError(
        index,
        `${step.type} would exit arena bounds (${to.x.toFixed(2)}, ${to.z.toFixed(2)})`
      );
      rejected = true;
      break;
    }

    const ok = await animateStep(step, from, to, token);
    if (!ok || token !== runtime.token) return;
    completed += 1;
  }

  if (token !== runtime.token) return;
  finishPlayback();
  if (rejected) return;
  setStatus(
    `Completed ${completed} ${completed === 1 ? 'step' : 'steps'}. Final pose (${state.robot.x.toFixed(2)}, ${state.robot.z.toFixed(2)}, ${Math.round(state.robot.heading)}°).`,
    'success'
  );
}

function applySnapshot(snapshot, source) {
  cancelPlayback();
  state = cloneSnapshot(snapshot);
  runtime.rejectedIndex = -1;
  commitPose(state.robot);
  disposeTrail();
  renderQueue();
  writeJsonWorkspace(snapshotText());
  clearError();
  setStatus(
    `${source} loaded: ${state.queue.length} ${state.queue.length === 1 ? 'step' : 'steps'}, pose (${state.robot.x}, ${state.robot.z}, ${state.robot.heading}°).`,
    'success'
  );
  return true;
}

function loadFromText(text, source) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return rejectSnapshot(`malformed JSON: ${error.message}`);
  }
  let snapshot;
  try {
    snapshot = validateSnapshot(raw);
  } catch (error) {
    return rejectSnapshot(error.message);
  }
  return applySnapshot(snapshot, source);
}

function loadJson() {
  const text = ui.jsonInput.value.trim();
  if (!text) {
    rejectSnapshot('JSON workspace is empty');
    return;
  }
  if (!jsonWorkspaceEdited()) {
    ui.jsonFile.click();
    return;
  }
  loadFromText(text, 'JSON snapshot');
}

async function loadSample() {
  try {
    const response = await fetch(SAMPLE_URL, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`fixture request failed with HTTP ${response.status}`);
    }
    const text = await response.text();
    loadFromText(text, 'Sample snapshot from ./fixtures/iq-sample.json');
  } catch (error) {
    rejectSnapshot(`could not load sample: ${error.message}`);
  }
}

function save() {
  const text = snapshotText();
  let stored = true;
  try {
    window.localStorage.setItem(STORAGE_KEY, text);
  } catch (error) {
    stored = false;
    console.warn('Robot Queue Studio: localStorage unavailable', error);
  }

  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'robot-queue-studio.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  writeJsonWorkspace(text);

  if (stored) {
    clearError();
    setStatus('Snapshot saved to localStorage and downloaded as JSON.', 'success');
  } else {
    const message = 'Snapshot downloaded, but localStorage is unavailable in this browser.';
    showError(message);
    setStatus(message, 'error');
  }
}

async function loadFile(file) {
  try {
    const text = await file.text();
    ui.jsonInput.value = text;
    loadFromText(text, `File ${file.name}`);
  } catch (error) {
    rejectSnapshot(`could not read file: ${error.message}`);
  } finally {
    ui.jsonFile.value = '';
  }
}

function reset() {
  cancelPlayback();
  state = {
    version: 1,
    queue: copyQueue(DEFAULT_QUEUE),
    robot: { ...DEFAULT_ROBOT }
  };
  commitPose(state.robot);
  disposeTrail();
  renderQueue();
  writeJsonWorkspace(snapshotText());
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn('Robot Queue Studio: localStorage unavailable', error);
  }
  clearError();
  setStatus('Reset to the default pose, queue and empty saved snapshot.', 'ready');
}

function restoreSavedSnapshot() {
  try {
    const text = window.localStorage.getItem(STORAGE_KEY);
    if (!text) return false;
    const snapshot = validateSnapshot(JSON.parse(text));
    state = cloneSnapshot(snapshot);
    commitPose(state.robot);
    writeJsonWorkspace(snapshotText());
    setStatus('Restored the valid snapshot saved in localStorage.', 'success');
    return true;
  } catch (error) {
    return false;
  }
}

function attachEvents() {
  ui.appendForm.noValidate = true;
  ui.appendForm.addEventListener('submit', appendStep);
  ui.commandType.addEventListener('change', updateComposerForType);
  ui.removeLast.addEventListener('click', removeLastStep);
  ui.playBtn.addEventListener('click', play);
  ui.loadSampleBtn.addEventListener('click', loadSample);
  ui.saveBtn.addEventListener('click', save);
  ui.loadJsonBtn.addEventListener('click', loadJson);
  ui.resetBtn.addEventListener('click', reset);
  ui.jsonFile.addEventListener('change', () => {
    const file = ui.jsonFile.files && ui.jsonFile.files[0];
    if (file) loadFile(file);
  });
}

function init() {
  initScene();
  attachEvents();
  updateComposerForType();
  if (!restoreSavedSnapshot()) {
    commitPose(state.robot);
    writeJsonWorkspace(snapshotText());
    setStatus('Studio ready. Queue and arena initialized.', 'ready');
  }
  renderQueue();
  clearError();
}

window.RobotQueueStudio = {
  getState: () => cloneSnapshot(state),
  getPose: () => ({ ...visualPose }),
  getBounds: () => ({ half: ARENA_HALF, centerLimit: CENTER_LIMIT }),
  getStatus: () => ui.status.textContent,
  loadSnapshotText: (text) => loadFromText(text, 'API snapshot'),
  play,
  save,
  loadSample,
  reset
};
window.robotQueueStudio = window.RobotQueueStudio;

init();
