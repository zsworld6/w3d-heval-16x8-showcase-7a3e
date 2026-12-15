import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const ARENA_HALF = 5;
const ARENA_SIZE = 11;
const FLOOR_SIZE = 12;
const MAX_QUEUE_STEPS = 100;
const STORAGE_KEY = 'robot-queue-studio:v1';
const DOWNLOAD_FILENAME = 'robot-queue-studio.json';
const HOME_POSE = Object.freeze({ x: 0, z: 0, heading: 0 });
const CAMERA_TARGET = new THREE.Vector3(0, 0.3, 0);
const HOME_CAMERA_DIRECTION = new THREE.Vector3(9.2, 11.0, -16.2).normalize();

const STEP_RULES = Object.freeze({
  move: { min: 1, max: 10, default: 1, unit: 'm', label: 'move' },
  turn: { min: -360, max: 360, default: 90, unit: '°', label: 'turn' },
  jump: { min: 1, max: 6, default: 1, unit: 'm', label: 'jump' },
});

const STATUS_ICONS = {
  info: `
    <svg viewBox="0 0 20 20" fill="none">
      <circle cx="10" cy="10" r="7" stroke="currentColor" stroke-width="1.6"/>
      <path d="M10 9v4.2M10 6.4v.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`,
  running: `
    <svg viewBox="0 0 20 20" fill="none">
      <path d="M16.2 10a6.2 6.2 0 1 1-1.9-4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M16.4 3.6v4h-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  success: `
    <svg viewBox="0 0 20 20" fill="none">
      <circle cx="10" cy="10" r="7" stroke="currentColor" stroke-width="1.6"/>
      <path d="m6.6 10.2 2.2 2.2 4.6-4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  error: `
    <svg viewBox="0 0 20 20" fill="none">
      <path d="M10 3.2 17 15.8H3L10 3.2Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M10 7.6v4.1M10 14v.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`,
};

const dom = {
  viewport: document.getElementById('viewport'),
  headerStatus: document.getElementById('header-status'),
  headerStatusText: document.getElementById('header-status-text'),
  poseX: document.getElementById('pose-x'),
  poseZ: document.getElementById('pose-z'),
  poseAlt: document.getElementById('pose-alt'),
  poseHeading: document.getElementById('pose-heading'),
  compassNeedle: document.getElementById('compass-needle'),
  recenterBtn: document.getElementById('recenter-btn'),
  stepCount: document.getElementById('step-count'),
  appendMove: document.getElementById('add-move'),
  appendTurn: document.getElementById('add-turn'),
  appendJump: document.getElementById('add-jump'),
  queueList: document.getElementById('queue-list'),
  statusBanner: document.getElementById('status-banner'),
  statusIcon: document.getElementById('status-icon'),
  statusTitle: document.getElementById('status-title'),
  statusDetail: document.getElementById('status-detail'),
  playBtn: document.getElementById('play-btn'),
  resetBtn: document.getElementById('reset-btn'),
  loadSampleBtn: document.getElementById('load-sample-btn'),
  saveBtn: document.getElementById('save-btn'),
  loadJsonBtn: document.getElementById('load-json-btn'),
  jsonFileInput: document.getElementById('json-file-input'),
  homeMeta: document.getElementById('home-meta'),
};

let queue = [];
let initialPose = { ...HOME_POSE };
let livePose = { ...HOME_POSE };
let isPlaying = false;
let runToken = 0;
let sampleLoading = false;
let hasSizedScene = false;

class SnapshotError extends Error {
  constructor(message, kind = 'invalid') {
    super(message);
    this.name = 'SnapshotError';
    this.kind = kind;
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function degToRad(degrees) {
  return (degrees * Math.PI) / 180;
}

function normalizeHeading(degrees) {
  const normalized = ((degrees % 360) + 360) % 360;
  return Object.is(normalized, -0) ? 0 : normalized;
}

function formatCoord(value) {
  const rounded = Math.abs(value) < 0.0005 ? 0 : value;
  return rounded.toFixed(1);
}

function formatInputNumber(value) {
  if (Number.isInteger(value)) return String(value);
  return String(Number(value.toFixed(2)));
}

function formatHeading(value) {
  const rounded = Math.round(normalizeHeading(value));
  return `${rounded === 360 ? 0 : rounded}°`;
}

function cloneStep(step) {
  return step.type === 'turn'
    ? { type: 'turn', degrees: step.degrees }
    : { type: step.type, distance: step.distance };
}

function clonePose(pose) {
  return { x: pose.x, z: pose.z, heading: pose.heading };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function stepValue(step) {
  return step.type === 'turn' ? step.degrees : step.distance;
}

function describeStep(step, short = false) {
  if (step.type === 'turn') {
    const abs = Math.abs(step.degrees);
    const direction = step.degrees > 0 ? 'clockwise' : step.degrees < 0 ? 'counter-clockwise' : 'stationary';
    if (short) return `turn ${formatInputNumber(step.degrees)}°`;
    return `turn ${formatInputNumber(step.degrees)}° ${direction}`;
  }
  return `${step.type} ${formatInputNumber(step.distance)} m`;
}

function makeDefaultStep(type) {
  const rule = STEP_RULES[type];
  return type === 'turn'
    ? { type: 'turn', degrees: rule.default }
    : { type, distance: rule.default };
}

function forwardVector(heading) {
  const radians = degToRad(heading);
  return { x: Math.sin(radians), z: -Math.cos(radians) };
}

function computeNextPose(pose, step) {
  if (step.type === 'turn') {
    return { x: pose.x, z: pose.z, heading: pose.heading + step.degrees };
  }
  const forward = forwardVector(pose.heading);
  return {
    x: pose.x + forward.x * step.distance,
    z: pose.z + forward.z * step.distance,
    heading: pose.heading,
  };
}

function isOutsideArena(pose) {
  const epsilon = 1e-7;
  return (
    pose.x < -ARENA_HALF - epsilon ||
    pose.x > ARENA_HALF + epsilon ||
    pose.z < -ARENA_HALF - epsilon ||
    pose.z > ARENA_HALF + epsilon
  );
}

function requireFiniteNumber(object, key, label) {
  const value = object[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new SnapshotError(`${label} must be a finite number.`);
  }
  return value;
}

function validateSnapshot(raw) {
  if (!isPlainObject(raw)) {
    throw new SnapshotError('Snapshot root must be a JSON object.');
  }

  if (raw.version !== 1) {
    const received = raw.version === undefined ? 'missing' : JSON.stringify(raw.version);
    throw new SnapshotError(`Unsupported snapshot version (expected 1, received ${received}).`);
  }

  if (!Array.isArray(raw.queue)) {
    throw new SnapshotError('Snapshot "queue" must be an array.');
  }

  if (raw.queue.length > MAX_QUEUE_STEPS) {
    throw new SnapshotError(`Snapshot queue exceeds the ${MAX_QUEUE_STEPS}-step limit.`, 'range');
  }

  const validatedQueue = raw.queue.map((entry, index) => {
    const stepNumber = index + 1;

    if (!isPlainObject(entry)) {
      throw new SnapshotError(`Step ${stepNumber} must be an object.`);
    }

    if (typeof entry.type !== 'string' || !Object.prototype.hasOwnProperty.call(STEP_RULES, entry.type)) {
      const received = entry.type === undefined ? 'missing' : JSON.stringify(entry.type);
      throw new SnapshotError(`Step ${stepNumber} has an unsupported type (${received}); expected move, turn, or jump.`);
    }

    if (entry.type === 'turn') {
      const degrees = requireFiniteNumber(entry, 'degrees', `Step ${stepNumber} "degrees"`);
      if (degrees < STEP_RULES.turn.min || degrees > STEP_RULES.turn.max) {
        throw new SnapshotError(
          `Step ${stepNumber} turn degrees is out of range (allowed ${STEP_RULES.turn.min} to ${STEP_RULES.turn.max}).`,
          'range',
        );
      }
      return { type: 'turn', degrees };
    }

    const distance = requireFiniteNumber(entry, 'distance', `Step ${stepNumber} "distance"`);
    const rule = STEP_RULES[entry.type];
    if (distance < rule.min || distance > rule.max) {
      throw new SnapshotError(
        `Step ${stepNumber} ${entry.type} distance is out of range (allowed ${rule.min} to ${rule.max} m).`,
        'range',
      );
    }
    return { type: entry.type, distance };
  });

  if (!isPlainObject(raw.robot)) {
    throw new SnapshotError('Snapshot "robot" must be an object with x, z, and heading.');
  }

  const x = requireFiniteNumber(raw.robot, 'x', 'Robot start X');
  const z = requireFiniteNumber(raw.robot, 'z', 'Robot start Z');
  const heading = requireFiniteNumber(raw.robot, 'heading', 'Robot start heading');

  if (x < -ARENA_HALF || x > ARENA_HALF || z < -ARENA_HALF || z > ARENA_HALF) {
    throw new SnapshotError(
      `Robot start position is out of range (X and Z must be between -${ARENA_HALF} and ${ARENA_HALF}).`,
      'range',
    );
  }

  if (heading < -360 || heading > 360) {
    throw new SnapshotError('Robot start heading is out of range (allowed -360 to 360 degrees).', 'range');
  }

  return {
    version: 1,
    queue: validatedQueue,
    robot: { x, z, heading },
  };
}

function createSnapshot() {
  return {
    version: 1,
    queue: queue.map(cloneStep),
    robot: { x: initialPose.x, z: initialPose.z, heading: initialPose.heading },
  };
}

/* -------------------------------------------------------------------------- */
/* Three.js scene                                                             */
/* -------------------------------------------------------------------------- */

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.domElement.setAttribute('aria-label', 'Interactive 3D view of the robot arena. Drag to orbit and scroll to zoom.');
dom.viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07101c);
scene.fog = new THREE.FogExp2(0x07101c, 0.0135);

const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 180);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(CAMERA_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.rotateSpeed = 0.68;
controls.zoomSpeed = 0.86;
controls.enablePan = false;
controls.minDistance = 9;
controls.maxDistance = 50;
controls.minPolarAngle = 0.28;
controls.maxPolarAngle = Math.PI * 0.475;
controls.update();

const hemiLight = new THREE.HemisphereLight(0xa6ceff, 0x09121d, 1.3);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff0dd, 2.65);
keyLight.position.set(9, 16, -7);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(window.innerWidth < 620 ? 1024 : 2048, window.innerWidth < 620 ? 1024 : 2048);
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 42;
keyLight.shadow.camera.left = -9;
keyLight.shadow.camera.right = 9;
keyLight.shadow.camera.top = 9;
keyLight.shadow.camera.bottom = -9;
keyLight.shadow.bias = -0.00035;
keyLight.shadow.normalBias = 0.025;
scene.add(keyLight);
scene.add(keyLight.target);

const rimLight = new THREE.DirectionalLight(0x3abbe7, 1.3);
rimLight.position.set(-10, 7.5, 9);
scene.add(rimLight);

const warmFill = new THREE.PointLight(0xff8b3d, 24, 20, 2);
warmFill.position.set(-5.5, 2.6, -4.5);
scene.add(warmFill);

const coolFill = new THREE.PointLight(0x35c8f3, 34, 24, 2);
coolFill.position.set(7.5, 4.2, 7.0);
scene.add(coolFill);

function createArenaTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');

  const margin = size * (0.5 / FLOOR_SIZE);
  const gridSize = size - margin * 2;
  const cell = gridSize / ARENA_SIZE;

  context.fillStyle = '#0b1625';
  context.fillRect(0, 0, size, size);

  for (let row = 0; row < ARENA_SIZE; row += 1) {
    for (let column = 0; column < ARENA_SIZE; column += 1) {
      const x = margin + column * cell;
      const y = margin + row * cell;
      const alternate = (row + column) % 2 === 0;
      context.fillStyle = alternate ? '#13253b' : '#102035';
      context.fillRect(x, y, cell + 0.5, cell + 0.5);

      context.strokeStyle = alternate ? 'rgba(111, 171, 220, 0.07)' : 'rgba(111, 171, 220, 0.045)';
      context.lineWidth = 1;
      context.strokeRect(x + 5.5, y + 5.5, cell - 11, cell - 11);

      const centerX = x + cell / 2;
      const centerY = y + cell / 2;
      context.strokeStyle = 'rgba(128, 188, 235, 0.16)';
      context.lineWidth = 1.2;
      context.beginPath();
      context.moveTo(centerX - 4, centerY);
      context.lineTo(centerX + 4, centerY);
      context.moveTo(centerX, centerY - 4);
      context.lineTo(centerX, centerY + 4);
      context.stroke();
    }
  }

  const glow = context.createRadialGradient(size / 2, size / 2, 24, size / 2, size / 2, size * 0.62);
  glow.addColorStop(0, 'rgba(77, 178, 226, 0.17)');
  glow.addColorStop(0.52, 'rgba(31, 94, 143, 0.055)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, size, size);

  context.strokeStyle = 'rgba(108, 167, 215, 0.34)';
  context.lineWidth = 2;
  for (let index = 0; index <= ARENA_SIZE; index += 1) {
    const position = margin + index * cell;
    context.beginPath();
    context.moveTo(position, margin);
    context.lineTo(position, margin + gridSize);
    context.moveTo(margin, position);
    context.lineTo(margin + gridSize, position);
    context.stroke();
  }

  context.strokeStyle = 'rgba(89, 220, 247, 0.5)';
  context.lineWidth = 3;
  context.strokeRect(margin, margin, gridSize, gridSize);

  context.strokeStyle = 'rgba(100, 164, 212, 0.23)';
  context.lineWidth = 2;
  for (let index = 0; index <= ARENA_SIZE; index += 1) {
    const position = margin + index * cell;
    context.beginPath();
    context.moveTo(position, 10);
    context.lineTo(position, margin - 4);
    context.moveTo(position, size - 10);
    context.lineTo(position, size - margin + 4);
    context.moveTo(10, position);
    context.lineTo(margin - 4, position);
    context.moveTo(size - 10, position);
    context.lineTo(size - margin + 4, position);
    context.stroke();
  }

  context.strokeStyle = 'rgba(102, 158, 207, 0.2)';
  context.lineWidth = 2;
  context.strokeRect(3, 3, size - 6, size - 6);

  context.strokeStyle = 'rgba(91, 213, 241, 0.2)';
  context.lineWidth = 2;
  context.beginPath();
  context.arc(size / 2, size / 2, cell * 0.54, 0, Math.PI * 2);
  context.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function createArena() {
  const group = new THREE.Group();
  group.name = 'Arena';

  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 90),
    new THREE.MeshStandardMaterial({ color: 0x050a12, roughness: 0.96, metalness: 0.08 }),
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.48;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  const platformMaterial = new THREE.MeshStandardMaterial({
    color: 0x0b1626,
    roughness: 0.6,
    metalness: 0.46,
  });
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 9.45, 0.44, 96), platformMaterial);
  platform.position.y = -0.28;
  platform.receiveShadow = true;
  group.add(platform);

  const platformRing = new THREE.Mesh(
    new THREE.RingGeometry(9.08, 9.16, 96),
    new THREE.MeshBasicMaterial({
      color: 0x42ccef,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  platformRing.rotation.x = -Math.PI / 2;
  platformRing.position.y = -0.055;
  group.add(platformRing);

  const arenaBase = new THREE.Mesh(
    new THREE.BoxGeometry(FLOOR_SIZE + 0.6, 0.22, FLOOR_SIZE + 0.6),
    new THREE.MeshStandardMaterial({ color: 0x0c1727, roughness: 0.58, metalness: 0.45 }),
  );
  arenaBase.position.y = -0.11;
  arenaBase.castShadow = true;
  arenaBase.receiveShadow = true;
  group.add(arenaBase);

  const floorTexture = createArenaTexture();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE),
    new THREE.MeshStandardMaterial({
      map: floorTexture,
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.2,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.004;
  floor.receiveShadow = true;
  group.add(floor);

  const boundaryPoints = [
    new THREE.Vector3(-5.5, 0.016, -5.5),
    new THREE.Vector3(5.5, 0.016, -5.5),
    new THREE.Vector3(5.5, 0.016, 5.5),
    new THREE.Vector3(-5.5, 0.016, 5.5),
  ];
  const boundary = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(boundaryPoints),
    new THREE.LineBasicMaterial({ color: 0x57d8f5, transparent: true, opacity: 0.42 }),
  );
  group.add(boundary);

  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0x17283e,
    roughness: 0.43,
    metalness: 0.56,
  });
  const wallInsetMaterial = new THREE.MeshStandardMaterial({
    color: 0x0d192a,
    roughness: 0.55,
    metalness: 0.48,
  });
  const wallTriMaterial = new THREE.MeshStandardMaterial({
    color: 0x2f617e,
    emissive: 0x27b9df,
    emissiveIntensity: 0.82,
    roughness: 0.34,
    metalness: 0.52,
  });
  const cornerMaterial = new THREE.MeshStandardMaterial({
    color: 0x1d3048,
    roughness: 0.4,
    metalness: 0.62,
  });
  const beaconMaterial = new THREE.MeshStandardMaterial({
    color: 0xffb56e,
    emissive: 0xff7a22,
    emissiveIntensity: 1.45,
    roughness: 0.24,
    metalness: 0.12,
  });
  const beaconGeometry = new THREE.SphereGeometry(0.068, 16, 12);
  const wallOffset = 6.06;
  const wallHeight = 0.42;

  const northSouthWallGeometry = new THREE.BoxGeometry(12.4, wallHeight, 0.28);
  const eastWestWallGeometry = new THREE.BoxGeometry(0.28, wallHeight, 12.4);
  const northSouthTrimGeometry = new THREE.BoxGeometry(12.44, 0.045, 0.075);
  const eastWestTrimGeometry = new THREE.BoxGeometry(0.075, 0.045, 12.44);

  for (const sign of [-1, 1]) {
    const horizontalWall = new THREE.Mesh(northSouthWallGeometry, wallMaterial);
    horizontalWall.position.set(0, wallHeight / 2, sign * wallOffset);
    horizontalWall.castShadow = true;
    horizontalWall.receiveShadow = true;
    group.add(horizontalWall);

    const horizontalInset = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.12, 0.035), wallInsetMaterial);
    horizontalInset.position.set(0, 0.15, sign * (wallOffset - 0.15));
    group.add(horizontalInset);

    const horizontalTrim = new THREE.Mesh(northSouthTrimGeometry, wallTriMaterial);
    horizontalTrim.position.set(0, wallHeight + 0.018, sign * wallOffset);
    group.add(horizontalTrim);

    const verticalWall = new THREE.Mesh(eastWestWallGeometry, wallMaterial);
    verticalWall.position.set(sign * wallOffset, wallHeight / 2, 0);
    verticalWall.castShadow = true;
    verticalWall.receiveShadow = true;
    group.add(verticalWall);

    const verticalInset = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.12, 10.8), wallInsetMaterial);
    verticalInset.position.set(sign * (wallOffset - 0.15), 0.15, 0);
    group.add(verticalInset);

    const verticalTrim = new THREE.Mesh(eastWestTrimGeometry, wallTriMaterial);
    verticalTrim.position.set(sign * wallOffset, wallHeight + 0.018, 0);
    group.add(verticalTrim);

    for (const otherSign of [-1, 1]) {
      const corner = new THREE.Mesh(new RoundedBoxGeometry(0.43, 0.64, 0.43, 3, 0.07), cornerMaterial);
      corner.position.set(sign * wallOffset, 0.32, otherSign * wallOffset);
      corner.castShadow = true;
      corner.receiveShadow = true;
      group.add(corner);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.055, 0.46), wallInsetMaterial);
      cap.position.set(sign * wallOffset, 0.655, otherSign * wallOffset);
      group.add(cap);

      const beacon = new THREE.Mesh(beaconGeometry, beaconMaterial);
      beacon.position.set(sign * wallOffset, 0.72, otherSign * wallOffset);
      group.add(beacon);
    }
  }

  return { group, beaconMaterial, platformRing };
}

function createFlatChevronGeometry(width = 0.24, length = 0.34) {
  const shape = new THREE.Shape();
  shape.moveTo(0, length * 0.62);
  shape.lineTo(width, -length * 0.28);
  shape.lineTo(width * 0.42, -length * 0.43);
  shape.lineTo(0, -length * 0.02);
  shape.lineTo(-width * 0.42, -length * 0.43);
  shape.lineTo(-width, -length * 0.28);
  shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function createStartPad() {
  const group = new THREE.Group();
  group.name = 'StartPad';

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0xffaf60,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const ring = new THREE.Mesh(new THREE.RingGeometry(0.79, 0.835, 64), ringMaterial);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.018;
  group.add(ring);

  const dashGeometry = new THREE.BoxGeometry(0.085, 0.012, 0.022);
  for (let index = 0; index < 16; index += 1) {
    const angle = (index / 16) * Math.PI * 2;
    const dash = new THREE.Mesh(dashGeometry, ringMaterial);
    dash.position.set(Math.sin(angle) * 0.9, 0.019, -Math.cos(angle) * 0.9);
    dash.rotation.y = -angle;
    group.add(dash);
  }

  const notch = new THREE.Mesh(
    createFlatChevronGeometry(0.13, 0.22),
    new THREE.MeshBasicMaterial({
      color: 0xffb56c,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  notch.position.set(0, 0.021, -0.99);
  group.add(notch);

  return { group, ringMaterial };
}

function createRobotGroundMarker() {
  const group = new THREE.Group();
  group.name = 'RobotGroundMarker';

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0x4bd8f5,
    transparent: true,
    opacity: 0.44,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.66, 0.71, 56), ringMaterial);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.024;
  group.add(ring);

  const arrowMaterial = new THREE.MeshBasicMaterial({
    color: 0x69e2fb,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const arrow = new THREE.Mesh(createFlatChevronGeometry(0.12, 0.22), arrowMaterial);
  arrow.position.set(0, 0.026, -0.76);
  group.add(arrow);

  return { group, ringMaterial, arrowMaterial };
}

function createRobot() {
  const robot = new THREE.Group();
  robot.name = 'ProceduralRobot';
  robot.scale.setScalar(1.05);

  const materials = {
    shell: new THREE.MeshStandardMaterial({ color: 0xe7eef6, roughness: 0.38, metalness: 0.18 }),
    shellShade: new THREE.MeshStandardMaterial({ color: 0xbac9d9, roughness: 0.44, metalness: 0.22 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x24364d, roughness: 0.46, metalness: 0.55 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x101a28, roughness: 0.62, metalness: 0.46 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x8298af, roughness: 0.32, metalness: 0.78 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x10151c, roughness: 0.92, metalness: 0.04 }),
    nose: new THREE.MeshStandardMaterial({
      color: 0xff9a48,
      emissive: 0xff5f0a,
      emissiveIntensity: 0.88,
      roughness: 0.3,
      metalness: 0.18,
    }),
    cyan: new THREE.MeshStandardMaterial({
      color: 0x62e2fb,
      emissive: 0x1fc4ec,
      emissiveIntensity: 1.35,
      roughness: 0.28,
      metalness: 0.15,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x081321,
      roughness: 0.16,
      metalness: 0.46,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
      emissive: 0x0a243b,
      emissiveIntensity: 0.38,
    }),
    antenna: new THREE.MeshStandardMaterial({
      color: 0xffc27e,
      emissive: 0xff7a22,
      emissiveIntensity: 1.55,
      roughness: 0.22,
      metalness: 0.12,
    }),
  };

  function addMesh(geometry, material, parent = robot) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  const wheelGeometry = new THREE.CylinderGeometry(0.2, 0.2, 0.17, 20, 1);
  wheelGeometry.rotateZ(Math.PI / 2);
  const rimGeometry = new THREE.CylinderGeometry(0.112, 0.112, 0.184, 16, 1);
  rimGeometry.rotateZ(Math.PI / 2);
  const hubGeometry = new THREE.CylinderGeometry(0.042, 0.042, 0.194, 12, 1);
  hubGeometry.rotateZ(Math.PI / 2);
  const wheels = [];

  for (const x of [-0.58, 0.58]) {
    for (const z of [-0.38, 0.38]) {
      const wheelPivot = new THREE.Group();
      wheelPivot.position.set(x, 0.21, z);
      addMesh(wheelGeometry, materials.rubber, wheelPivot);
      addMesh(rimGeometry, materials.metal, wheelPivot);
      addMesh(hubGeometry, materials.nose, wheelPivot);
      robot.add(wheelPivot);
      wheels.push(wheelPivot);
    }
  }

  const sideSkirtGeometry = new RoundedBoxGeometry(0.15, 0.11, 1.03, 3, 0.045);
  for (const x of [-0.52, 0.52]) {
    const skirt = addMesh(sideSkirtGeometry, materials.panel);
    skirt.position.set(x, 0.45, 0);
  }

  const lowerChassis = addMesh(new RoundedBoxGeometry(0.8, 0.17, 0.94, 3, 0.06), materials.panel);
  lowerChassis.position.set(0, 0.43, 0);

  const chassis = addMesh(new RoundedBoxGeometry(0.9, 0.47, 1.12, 5, 0.13), materials.shell);
  chassis.position.set(0, 0.69, 0);

  const belt = addMesh(new THREE.BoxGeometry(0.925, 0.034, 1.145), materials.shellShade);
  belt.position.set(0, 0.57, 0);

  const leftSidePlate = addMesh(new RoundedBoxGeometry(0.055, 0.16, 0.62, 2, 0.022), materials.panel);
  leftSidePlate.position.set(-0.455, 0.73, 0.02);
  const rightSidePlate = addMesh(new RoundedBoxGeometry(0.055, 0.16, 0.62, 2, 0.022), materials.panel);
  rightSidePlate.position.set(0.455, 0.73, 0.02);

  const frontBumper = addMesh(new RoundedBoxGeometry(0.7, 0.15, 0.14, 3, 0.045), materials.panel);
  frontBumper.position.set(0, 0.5, -0.58);

  const bumperLight = addMesh(new THREE.BoxGeometry(0.38, 0.034, 0.024), materials.nose);
  bumperLight.position.set(0, 0.525, -0.657);

  const frontLens = addMesh(new THREE.CylinderGeometry(0.068, 0.068, 0.05, 20), materials.glass);
  frontLens.rotation.x = Math.PI / 2;
  frontLens.position.set(0, 0.73, -0.575);
  const frontLensCore = addMesh(new THREE.CylinderGeometry(0.026, 0.026, 0.057, 16), materials.cyan);
  frontLensCore.rotation.x = Math.PI / 2;
  frontLensCore.position.set(0, 0.73, -0.583);

  const topDeck = addMesh(new RoundedBoxGeometry(0.74, 0.13, 0.87, 4, 0.06), materials.panel);
  topDeck.position.set(0, 0.955, 0.02);

  const deckLight = addMesh(new THREE.BoxGeometry(0.6, 0.022, 0.035), materials.cyan);
  deckLight.position.set(0, 1.023, 0.37);

  const rearPack = addMesh(new RoundedBoxGeometry(0.5, 0.22, 0.22, 3, 0.07), materials.shellShade);
  rearPack.position.set(0, 0.97, 0.48);

  for (const x of [-0.13, 0, 0.13]) {
    const vent = addMesh(new THREE.BoxGeometry(0.055, 0.018, 0.12), materials.dark);
    vent.position.set(x, 1.084, 0.48);
  }

  const neck = addMesh(new THREE.CylinderGeometry(0.16, 0.185, 0.18, 24), materials.panel);
  neck.position.set(0, 1.09, -0.1);

  const neckCollar = addMesh(new THREE.TorusGeometry(0.17, 0.023, 10, 28), materials.cyan);
  neckCollar.rotation.x = Math.PI / 2;
  neckCollar.position.set(0, 1.045, -0.1);

  const head = addMesh(new RoundedBoxGeometry(0.64, 0.34, 0.47, 4, 0.1), materials.shell);
  head.position.set(0, 1.31, -0.16);

  const facePlate = addMesh(new RoundedBoxGeometry(0.49, 0.215, 0.055, 3, 0.045), materials.glass);
  facePlate.position.set(0, 1.3, -0.385);

  for (const x of [-0.112, 0.112]) {
    const eye = addMesh(new RoundedBoxGeometry(0.095, 0.072, 0.027, 2, 0.025), materials.cyan);
    eye.position.set(x, 1.315, -0.418);
  }

  const mouth = addMesh(new THREE.BoxGeometry(0.15, 0.018, 0.018), materials.metal);
  mouth.position.set(0, 1.225, -0.419);

  const earGeometry = new THREE.CylinderGeometry(0.095, 0.095, 0.06, 20);
  earGeometry.rotateZ(Math.PI / 2);
  for (const x of [-0.34, 0.34]) {
    const ear = addMesh(earGeometry, materials.panel);
    ear.position.set(x, 1.31, -0.12);
    const earCap = addMesh(new THREE.CylinderGeometry(0.042, 0.042, 0.068, 16), x < 0 ? materials.nose : materials.cyan);
    earCap.rotation.z = Math.PI / 2;
    earCap.position.set(x, 1.31, -0.12);
  }

  const crown = addMesh(new RoundedBoxGeometry(0.27, 0.055, 0.24, 2, 0.025), materials.panel);
  crown.position.set(0, 1.495, -0.13);

  const antennaMast = addMesh(new THREE.CylinderGeometry(0.017, 0.02, 0.25, 10), materials.metal);
  antennaMast.position.set(-0.17, 1.6, 0.04);
  const antennaTip = addMesh(new THREE.SphereGeometry(0.044, 16, 12), materials.antenna);
  antennaTip.position.set(-0.17, 1.742, 0.04);

  const noseBase = addMesh(new RoundedBoxGeometry(0.52, 0.075, 0.25, 3, 0.03), materials.dark);
  noseBase.position.set(0, 0.955, -0.57);

  const noseShape = new THREE.Shape();
  noseShape.moveTo(0, 0.22);
  noseShape.lineTo(0.34, -0.12);
  noseShape.lineTo(0.2, -0.19);
  noseShape.lineTo(0, 0.005);
  noseShape.lineTo(-0.2, -0.19);
  noseShape.lineTo(-0.34, -0.12);
  noseShape.closePath();
  const noseGeometry = new THREE.ExtrudeGeometry(noseShape, {
    depth: 0.068,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.016,
    bevelThickness: 0.016,
    steps: 1,
  });
  noseGeometry.rotateX(-Math.PI / 2);
  const noseMarker = addMesh(noseGeometry, materials.nose);
  noseMarker.position.set(0, 0.995, -0.62);

  for (const x of [-0.265, 0.265]) {
    const noseLight = addMesh(new THREE.SphereGeometry(0.036, 14, 10), materials.nose);
    noseLight.position.set(x, 0.61, -0.605);
  }

  return {
    group: robot,
    wheels,
    materials,
  };
}

function createSceneContent() {
  const arena = createArena();
  scene.add(arena.group);

  const startPad = createStartPad();
  scene.add(startPad.group);

  const robot = createRobot();
  scene.add(robot.group);

  const groundMarker = createRobotGroundMarker();
  scene.add(groundMarker.group);

  return {
    arena,
    startPad,
    robot,
    groundMarker,
  };
}

const sceneContent = createSceneContent();

function updateStartPad() {
  sceneContent.startPad.group.position.set(initialPose.x, 0, initialPose.z);
  sceneContent.startPad.group.rotation.y = -degToRad(initialPose.heading);
}

function applyPose(pose, lift = 0) {
  livePose = { ...pose };
  const headingRadians = degToRad(pose.heading);

  sceneContent.robot.group.position.set(pose.x, lift, pose.z);
  sceneContent.robot.group.rotation.y = -headingRadians;

  sceneContent.groundMarker.group.position.set(pose.x, 0, pose.z);
  sceneContent.groundMarker.group.rotation.y = -headingRadians;
  const markerScale = 1 - clamp(lift, 0, 2) * 0.045;
  sceneContent.groundMarker.group.scale.setScalar(markerScale);
  sceneContent.groundMarker.ringMaterial.opacity = clamp(0.44 - lift * 0.12, 0.16, 0.44);
  sceneContent.groundMarker.arrowMaterial.opacity = clamp(0.72 - lift * 0.18, 0.26, 0.72);

  dom.poseX.textContent = formatCoord(pose.x);
  dom.poseZ.textContent = formatCoord(pose.z);
  dom.poseAlt.textContent = lift.toFixed(1);
  dom.poseHeading.textContent = formatHeading(pose.heading);
}

function updateHomeMeta() {
  dom.homeMeta.textContent = `Home X ${formatInputNumber(initialPose.x)} · Z ${formatInputNumber(initialPose.z)} · ${formatHeading(initialPose.heading)}`;
}

function updateCompass() {
  const angle = Math.atan2(
    camera.position.x - controls.target.x,
    camera.position.z - controls.target.z,
  );
  dom.compassNeedle.style.transform = `rotate(${angle}rad)`;
}

function homeCameraDistance() {
  const aspect = Math.max(camera.aspect || 1, 0.55);
  return clamp(30.45 / aspect, 18.5, 46);
}

function recenterCamera() {
  const dampingWasEnabled = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  camera.position.copy(CAMERA_TARGET).addScaledVector(HOME_CAMERA_DIRECTION, homeCameraDistance());
  controls.target.copy(CAMERA_TARGET);
  controls.update();
  controls.enableDamping = dampingWasEnabled;
  updateCompass();
}

function resizeScene() {
  const width = dom.viewport.clientWidth;
  const height = dom.viewport.clientHeight;
  if (!width || !height) return;

  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  if (!hasSizedScene) {
    hasSizedScene = true;
    recenterCamera();
  }
}

/* -------------------------------------------------------------------------- */
/* UI state and queue rendering                                               */
/* -------------------------------------------------------------------------- */

const HEADER_STATES = {
  ready: { label: 'Ready', className: 'status-ready' },
  running: { label: 'Running', className: 'status-running' },
  complete: { label: 'Complete', className: 'status-complete' },
  error: { label: 'Blocked', className: 'status-error' },
};

function setHeaderStatus(stateName) {
  const state = HEADER_STATES[stateName] || HEADER_STATES.ready;
  dom.headerStatus.className = `header-status ${state.className}`;
  dom.headerStatusText.textContent = state.label;
}

function setStatus(tone, title, detail, headerState = 'ready', options = {}) {
  dom.statusBanner.className = `status-banner tone-${tone}`;
  dom.statusIcon.innerHTML = STATUS_ICONS[tone] || STATUS_ICONS.info;
  dom.statusTitle.textContent = title;
  dom.statusDetail.textContent = detail;
  if (options.stepIndex !== undefined) {
    dom.statusBanner.dataset.stepIndex = String(options.stepIndex);
  } else {
    delete dom.statusBanner.dataset.stepIndex;
  }
  setHeaderStatus(headerState);
}

function typeIconSvg(type) {
  if (type === 'move') {
    return `
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M3.5 10h12m0 0-4.5-4.5M15.5 10 11 14.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
  }
  if (type === 'turn') {
    return `
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M15.2 8.1A6 6 0 1 0 15 13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
        <path d="M15.5 3.8v4.7h-4.7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
  }
  return `
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3 14.5c2.2-7.8 8.1-9.6 11.6-4.8 1.1 1.5 1.7 3 2.4 4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
      <path d="m14.4 4.2 3.1 2.7-3.5 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
}

function trashIconSvg() {
  return `
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2.8 4.4h10.4M6.1 4.4V3.1c0-.4.3-.7.7-.7h2.4c.4 0 .7.3.7.7v1.3M4.4 4.4l.6 8c.1.7.6 1.2 1.3 1.2h3.4c.7 0 1.2-.5 1.3-1.2l.6-8" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
}

function emptyStateMarkup() {
  return `
    <div class="empty-state">
      <svg class="empty-illustration" viewBox="0 0 240 108" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="empty-route-gradient" x1="24" y1="78" x2="216" y2="28" gradientUnits="userSpaceOnUse">
            <stop stop-color="#4ad7f5" />
            <stop offset="0.52" stop-color="#ffc966" />
            <stop offset="1" stop-color="#ad95ff" />
          </linearGradient>
          <radialGradient id="empty-grid-glow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(122 54) rotate(90) scale(58 112)">
            <stop stop-color="#3da5d4" stop-opacity="0.2" />
            <stop offset="1" stop-color="#0c1829" stop-opacity="0" />
          </radialGradient>
        </defs>
        <rect x="8" y="10" width="224" height="88" rx="15" fill="#0b1728" stroke="rgba(139, 180, 220, 0.18)" />
        <rect x="9" y="11" width="222" height="86" rx="14" fill="url(#empty-grid-glow)" />
        <path d="M38 11v86M68 11v86M98 11v86M128 11v86M158 11v86M188 11v86M8 38h224M8 66h224" stroke="rgba(130, 180, 224, 0.1)" stroke-width="1" />
        <path d="M25 75h19M44 75h18M62 75h20M82 75h18M100 75h19M119 75h19M138 75h20M158 75h18M176 75h20M196 75h20" stroke="rgba(130, 180, 224, 0.13)" stroke-width="1" stroke-dasharray="2 4" />
        <path d="M31 74C64 74 69 53 99 48s38-18 61-17 34 15 48 6" stroke="url(#empty-route-gradient)" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="5 7" />
        <circle cx="31" cy="74" r="8" fill="#11273f" stroke="#4ad7f5" stroke-width="2" />
        <circle cx="31" cy="74" r="2.6" fill="#4ad7f5" />
        <circle cx="93" cy="51" r="10" fill="#10263d" stroke="#4ad7f5" stroke-width="2" />
        <path d="M88 51h10m0 0-3.5-3.5M98 51l-3.5 3.5" stroke="#73e2fb" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="142" cy="32" r="10" fill="#281f34" stroke="#ffc966" stroke-width="2" />
        <path d="M146.2 28.3a4.4 4.4 0 1 0 .2 6.8" stroke="#ffd47f" stroke-width="1.7" stroke-linecap="round" />
        <path d="M146.7 25.6v3.2h-3.2" stroke="#ffd47f" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="188" cy="57" r="10" fill="#211f3c" stroke="#ad95ff" stroke-width="2" />
        <path d="M183.5 61c1.6-5 5.5-6.2 8-3 0.8 1 1.2 2 1.8 3.3" stroke="#c7b6ff" stroke-width="1.7" stroke-linecap="round" />
        <path d="m194.5 42.5 7-2.5-2.5 7" stroke="#ad95ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        <g transform="translate(114 60)">
          <rect x="-13" y="-8" width="26" height="18" rx="5" fill="#e7eef6" />
          <rect x="-10" y="-4" width="20" height="7" rx="2.5" fill="#0b1524" />
          <circle cx="-4.8" cy="-0.5" r="1.7" fill="#62e2fb" />
          <circle cx="4.8" cy="-0.5" r="1.7" fill="#62e2fb" />
          <path d="M0-8V-14m0 0-4 2.7M0-14l4 2.7" stroke="#ff9a48" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </g>
      </svg>
      <div class="empty-copy">
        <strong>Build your first route</strong>
        <p>Append a move, turn, or jump step below, or load the sample queue to watch the robot traverse the grid.</p>
        <div class="empty-types" aria-hidden="true">
          <span class="empty-type type-move"><i></i>move</span>
          <span class="empty-type type-turn"><i></i>turn</span>
          <span class="empty-type type-jump"><i></i>jump</span>
        </div>
      </div>
    </div>`;
}

function renderQueue() {
  const count = queue.length;
  dom.stepCount.textContent = `${count} ${count === 1 ? 'step' : 'steps'}`;

  if (count === 0) {
    dom.queueList.innerHTML = emptyStateMarkup();
    return;
  }

  dom.queueList.innerHTML = queue
    .map((step, index) => {
      const rule = STEP_RULES[step.type];
      const label = capitalize(step.type);
      const inputLabel = step.type === 'turn'
        ? `Step ${index + 1} ${label} degrees`
        : `Step ${index + 1} ${label} distance in meters`;
      return `
        <div class="queue-item type-${step.type}" data-step-index="${index}" data-step-type="${step.type}">
          <span class="queue-index">${String(index + 1).padStart(2, '0')}</span>
          <span class="step-type">
            <span class="step-type-icon">${typeIconSvg(step.type)}</span>
            <span>${label}</span>
          </span>
          <label class="step-field">
            <span class="sr-only">${inputLabel}</span>
            <input
              class="step-input"
              type="number"
              inputmode="decimal"
              min="${rule.min}"
              max="${rule.max}"
              step="1"
              value="${formatInputNumber(stepValue(step))}"
              data-step-input="${index}"
              aria-label="${inputLabel}"
            />
            <span class="step-unit" aria-hidden="true">${rule.unit}</span>
          </label>
          <button type="button" class="step-remove" data-remove-index="${index}" aria-label="Remove step ${index + 1}">
            ${trashIconSvg()}
            <span>Remove</span>
          </button>
        </div>`;
    })
    .join('');
}

function syncInputDisplays() {
  const inputs = dom.queueList.querySelectorAll('.step-input');
  inputs.forEach((input) => {
    const index = Number(input.dataset.stepInput);
    const step = queue[index];
    if (!step) return;
    input.value = formatInputNumber(stepValue(step));
  });
}

function clearQueueRowStates() {
  dom.queueList.querySelectorAll('.queue-item.is-error, .queue-item.is-running').forEach((row) => {
    row.classList.remove('is-error', 'is-running');
  });
}

function markQueueRow(index, className) {
  dom.queueList.querySelectorAll('.queue-item.is-error, .queue-item.is-running').forEach((row) => {
    row.classList.remove('is-error', 'is-running');
  });
  const row = dom.queueList.querySelector(`.queue-item[data-step-index="${index}"]`);
  if (row) {
    row.classList.add(className);
    row.scrollIntoView({ block: 'nearest' });
  }
}

function updatePlayButton() {
  dom.playBtn.classList.toggle('is-running', isPlaying);
  dom.playBtn.setAttribute('aria-busy', isPlaying ? 'true' : 'false');
  dom.playBtn.title = isPlaying ? 'Restart the queue from the start pose' : 'Run the queue from the start pose';
}

function stopPlayback() {
  runToken += 1;
  isPlaying = false;
  updatePlayButton();
  clearQueueRowStates();
}

function resetRobotToInitial() {
  applyPose(clonePose(initialPose), 0);
}

function handleProgramEdited(title, detail) {
  if (isPlaying) {
    stopPlayback();
    resetRobotToInitial();
  } else {
    clearQueueRowStates();
  }
  setStatus('info', title, detail, 'ready');
}

function appendStep(type) {
  if (queue.length >= MAX_QUEUE_STEPS) {
    setStatus('error', 'Queue limit reached', `A queue can contain at most ${MAX_QUEUE_STEPS} instructions.`, 'error');
    return;
  }

  queue.push(makeDefaultStep(type));
  renderQueue();
  handleProgramEdited(
    `${capitalize(type)} step appended`,
    `Step ${queue.length} added. Edit its value or press Play to run the queue.`,
  );

  dom.queueList.scrollTop = dom.queueList.scrollHeight;
  if (window.innerWidth > 1000) {
    const input = dom.queueList.querySelector(`[data-step-input="${queue.length - 1}"]`);
    if (input) {
      input.focus();
      input.select();
    }
  }
}

function removeStep(index) {
  if (index < 0 || index >= queue.length) return;
  queue.splice(index, 1);
  renderQueue();
  handleProgramEdited(
    'Step removed',
    queue.length > 0
      ? `${queue.length} ${queue.length === 1 ? 'instruction remains' : 'instructions remain'} in the queue.`
      : 'The queue is empty. Append an instruction or load the sample.',
  );
}

function handleStepInput(event) {
  const input = event.target.closest('.step-input');
  if (!input) return;

  const index = Number(input.dataset.stepInput);
  const step = queue[index];
  if (!step) return;

  const numericValue = input.valueAsNumber;
  if (!Number.isFinite(numericValue)) return;

  const rule = STEP_RULES[step.type];
  const clamped = clamp(numericValue, rule.min, rule.max);
  if (step.type === 'turn') {
    step.degrees = clamped;
  } else {
    step.distance = clamped;
  }

  handleProgramEdited('Instruction updated', `Step ${index + 1} set to ${describeStep(step, true)}.`);
}

function handleStepCommit(event) {
  const input = event.target.closest('.step-input');
  if (!input) return;

  const index = Number(input.dataset.stepInput);
  const step = queue[index];
  if (!step) return;

  const numericValue = input.valueAsNumber;
  if (Number.isFinite(numericValue)) {
    const rule = STEP_RULES[step.type];
    const clamped = clamp(numericValue, rule.min, rule.max);
    if (step.type === 'turn') {
      step.degrees = clamped;
    } else {
      step.distance = clamped;
    }
  }

  input.value = formatInputNumber(stepValue(step));
}

/* -------------------------------------------------------------------------- */
/* Playback                                                                   */
/* -------------------------------------------------------------------------- */

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function stepDuration(step) {
  if (step.type === 'turn') {
    return 300 + Math.min((Math.abs(step.degrees) / 90) * 70, 300);
  }
  if (step.type === 'jump') {
    return 470 + Math.min(step.distance * 32, 190);
  }
  return 320 + Math.min(step.distance * 36, 280);
}

function animateInstruction(step, from, to, token) {
  return new Promise((resolve) => {
    const duration = stepDuration(step);
    const startedAt = performance.now();
    const arcHeight = step.type === 'jump' ? 0.66 + Math.min(step.distance * 0.16, 0.9) : 0;
    let previousEase = 0;

    const tick = (now) => {
      if (token !== runToken) {
        resolve(false);
        return;
      }

      const rawProgress = Math.min(1, (now - startedAt) / duration);
      const eased = easeInOutCubic(rawProgress);
      const deltaEase = eased - previousEase;

      if (step.type === 'turn') {
        const pose = {
          x: from.x,
          z: from.z,
          heading: from.heading + (to.heading - from.heading) * eased,
        };
        applyPose(pose, 0);
        const wheelAngle = deltaEase * degToRad(to.heading - from.heading) * 0.8;
        sceneContent.robot.wheels.forEach((wheel, wheelIndex) => {
          const isLeft = wheel.position.x < 0;
          wheel.rotation.x += (isLeft ? 1 : -1) * wheelAngle;
        });
      } else {
        const pose = {
          x: from.x + (to.x - from.x) * eased,
          z: from.z + (to.z - from.z) * eased,
          heading: from.heading,
        };
        const lift = step.type === 'jump' ? Math.sin(Math.PI * rawProgress) * arcHeight : 0;
        applyPose(pose, lift);
        const wheelAngle = (deltaEase * step.distance) / 0.2;
        sceneContent.robot.wheels.forEach((wheel) => {
          wheel.rotation.x += wheelAngle;
        });
      }

      previousEase = eased;

      if (rawProgress < 1) {
        requestAnimationFrame(tick);
      } else {
        applyPose(to, 0);
        resolve(true);
      }
    };

    requestAnimationFrame(tick);
  });
}

async function playQueue() {
  if (queue.length === 0) {
    stopPlayback();
    resetRobotToInitial();
    setStatus(
      'info',
      'Queue is empty',
      'Append a move, turn, or jump step, or load the sample first.',
      'ready',
    );
    return;
  }

  runToken += 1;
  const token = runToken;
  const steps = queue.map(cloneStep);
  const totalSteps = steps.length;

  isPlaying = true;
  updatePlayButton();
  clearQueueRowStates();
  syncInputDisplays();

  let pose = clonePose(initialPose);
  applyPose(pose, 0);

  for (let index = 0; index < totalSteps; index += 1) {
    if (token !== runToken) return;

    const step = steps[index];
    const target = computeNextPose(pose, step);

    if (isOutsideArena(target)) {
      isPlaying = false;
      updatePlayButton();
      clearQueueRowStates();
      markQueueRow(index, 'is-error');
      setStatus(
        'error',
        `Blocked at step ${index + 1}`,
        `Step ${index + 1} (${describeStep(step)}) would exit the arena bounds (target X ${formatCoord(target.x)}, Z ${formatCoord(target.z)}; allowed -${ARENA_HALF} to ${ARENA_HALF}). Robot stopped at its last valid pose.`,
        'error',
        { stepIndex: index + 1 },
      );
      return;
    }

    setStatus(
      'running',
      `Running step ${index + 1} of ${totalSteps}`,
      `Step ${index + 1} · ${capitalize(describeStep(step))}`,
      'running',
    );
    markQueueRow(index, 'is-running');

    const completed = await animateInstruction(step, pose, target, token);
    if (token !== runToken || !completed) return;

    pose = target;
    livePose = clonePose(pose);
  }

  if (token !== runToken) return;

  isPlaying = false;
  updatePlayButton();
  clearQueueRowStates();
  setStatus(
    'success',
    'Program complete',
    `${totalSteps} ${totalSteps === 1 ? 'instruction' : 'instructions'} executed. Robot finished at X ${formatCoord(pose.x)}, Z ${formatCoord(pose.z)} · ${formatHeading(pose.heading)}.`,
    'complete',
  );
}

/* -------------------------------------------------------------------------- */
/* Snapshot actions                                                           */
/* -------------------------------------------------------------------------- */

function replaceStateFromSnapshot(snapshot) {
  stopPlayback();
  queue = snapshot.queue.map(cloneStep);
  initialPose = { ...snapshot.robot };
  livePose = clonePose(initialPose);
  renderQueue();
  updateStartPad();
  updateHomeMeta();
  applyPose(livePose, 0);
}

function downloadSnapshot(serialized) {
  const blob = new Blob([serialized], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = DOWNLOAD_FILENAME;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function saveSnapshot() {
  const snapshot = createSnapshot();
  const serialized = JSON.stringify(snapshot, null, 2);
  let stored = false;

  try {
    window.localStorage.setItem(STORAGE_KEY, serialized);
    stored = true;
  } catch (error) {
    stored = false;
  }

  try {
    downloadSnapshot(serialized);
  } catch (error) {
    setStatus(
      'error',
      'Download failed',
      `Snapshot could not be downloaded: ${error.message}`,
      'error',
    );
    return;
  }

  if (stored) {
    setStatus(
      'success',
      'Snapshot saved',
      `Stored in localStorage and downloaded as ${DOWNLOAD_FILENAME}.`,
      'ready',
    );
  } else {
    setStatus(
      'error',
      'Saved with a warning',
      `${DOWNLOAD_FILENAME} downloaded, but localStorage is unavailable in this browser.`,
      'error',
    );
  }
}

async function loadSample() {
  if (sampleLoading) return;
  sampleLoading = true;
  dom.loadSampleBtn.setAttribute('aria-busy', 'true');

  try {
    const response = await fetch('./fixtures/iq-sample.json', { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} while reading the sample fixture.`);
    }
    const raw = await response.json();
    const snapshot = validateSnapshot(raw);
    replaceStateFromSnapshot(snapshot);
    setStatus(
      'success',
      'Sample loaded',
      `${snapshot.queue.length} instructions ready. Press Play to run the sample route.`,
      'ready',
    );
  } catch (error) {
    const detail = error instanceof SyntaxError
      ? `Malformed sample JSON: ${error.message}`
      : error.message;
    setStatus('error', 'Could not load sample', `Sample fixture rejected: ${detail}`, 'error');
  } finally {
    sampleLoading = false;
    dom.loadSampleBtn.removeAttribute('aria-busy');
  }
}

async function handleJsonFile(file) {
  try {
    const text = await file.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      throw new SnapshotError(`The file is not valid JSON (${error.message}).`, 'malformed');
    }

    const snapshot = validateSnapshot(parsed);
    replaceStateFromSnapshot(snapshot);
    setStatus(
      'success',
      'Snapshot loaded',
      `Loaded ${snapshot.queue.length} ${snapshot.queue.length === 1 ? 'instruction' : 'instructions'} from ${file.name}.`,
      'ready',
    );
  } catch (error) {
    let detail;
    if (error instanceof SnapshotError) {
      detail = error.kind === 'malformed'
        ? `Malformed JSON: ${error.message}`
        : error.kind === 'range'
          ? `Out-of-range snapshot: ${error.message}`
          : `Malformed snapshot: ${error.message}`;
    } else {
      detail = `Unable to read file: ${error.message}`;
    }
    setStatus('error', 'Snapshot rejected — state unchanged', detail, 'error');
  }
}

function resetWorkspace() {
  stopPlayback();
  queue = [];
  initialPose = { ...HOME_POSE };
  livePose = clonePose(initialPose);
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    // localStorage can be unavailable in privacy-restricted contexts.
  }
  renderQueue();
  updateStartPad();
  updateHomeMeta();
  applyPose(livePose, 0);
  recenterCamera();
  setStatus(
    'info',
    'Workspace reset',
    'Queue cleared and robot returned to home (X 0, Z 0 · 0°).',
    'ready',
  );
}

/* -------------------------------------------------------------------------- */
/* Events, startup, and render loop                                           */
/* -------------------------------------------------------------------------- */

dom.appendMove.addEventListener('click', () => appendStep('move'));
dom.appendTurn.addEventListener('click', () => appendStep('turn'));
dom.appendJump.addEventListener('click', () => appendStep('jump'));

dom.queueList.addEventListener('input', handleStepInput);
dom.queueList.addEventListener('change', handleStepCommit);
dom.queueList.addEventListener('click', (event) => {
  const removeButton = event.target.closest('[data-remove-index]');
  if (!removeButton) return;
  removeStep(Number(removeButton.dataset.removeIndex));
});

dom.playBtn.addEventListener('click', () => {
  void playQueue();
});

dom.resetBtn.addEventListener('click', resetWorkspace);
dom.saveBtn.addEventListener('click', saveSnapshot);
dom.loadSampleBtn.addEventListener('click', () => {
  void loadSample();
});

dom.loadJsonBtn.addEventListener('click', () => {
  dom.jsonFileInput.value = '';
  dom.jsonFileInput.click();
});

dom.jsonFileInput.addEventListener('change', () => {
  const file = dom.jsonFileInput.files && dom.jsonFileInput.files[0];
  dom.jsonFileInput.value = '';
  if (!file) return;
  void handleJsonFile(file);
});

dom.recenterBtn.addEventListener('click', recenterCamera);
controls.addEventListener('change', updateCompass);

const resizeObserver = new ResizeObserver(resizeScene);
resizeObserver.observe(dom.viewport);
window.addEventListener('resize', resizeScene);

function restoreInitialState() {
  let restored = false;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const snapshot = validateSnapshot(JSON.parse(stored));
      queue = snapshot.queue.map(cloneStep);
      initialPose = { ...snapshot.robot };
      livePose = clonePose(initialPose);
      restored = true;
    }
  } catch (error) {
    restored = false;
  }

  renderQueue();
  updateStartPad();
  updateHomeMeta();
  applyPose(livePose, 0);

  if (restored) {
    setStatus(
      'info',
      'Session restored',
      'Loaded your last saved snapshot from localStorage.',
      'ready',
    );
  } else {
    setStatus(
      'info',
      'Ready to run',
      'Append instructions or load the sample queue.',
      'ready',
    );
  }
}

const clock = new THREE.Clock();

function renderLoop() {
  requestAnimationFrame(renderLoop);
  const elapsed = clock.getElapsedTime();

  sceneContent.arena.beaconMaterial.emissiveIntensity = 1.38 + Math.sin(elapsed * 2.2) * 0.3;
  sceneContent.robot.materials.nose.emissiveIntensity = 0.86 + Math.sin(elapsed * 2.8) * 0.11;
  sceneContent.robot.materials.antenna.emissiveIntensity = 1.45 + Math.sin(elapsed * 3.25) * 0.32;
  sceneContent.arena.platformRing.material.opacity = 0.21 + Math.sin(elapsed * 1.5) * 0.045;
  sceneContent.startPad.ringMaterial.opacity = 0.31 + Math.sin(elapsed * 1.8) * 0.055;

  controls.update();
  renderer.render(scene, camera);
}

restoreInitialState();
resizeScene();
updateCompass();
renderLoop();
