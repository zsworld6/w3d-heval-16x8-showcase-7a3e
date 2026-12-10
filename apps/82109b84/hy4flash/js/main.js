import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const MIN_TIME = 0;
const MAX_TIME = 100;
const DEFAULT_TIME = 0;
const DEFAULT_SPEED = 1;
const STEP_TIME = 1;
const TIME_DECIMALS = 2;
const TIME_PRECISION = 100;

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

const ui = {
  status: document.getElementById('playback-status'),
  statusText: document.getElementById('playback-status-text'),
  error: document.getElementById('time-error'),
  play: document.getElementById('play-button'),
  pause: document.getElementById('pause-button'),
  stepBack: document.getElementById('step-back-button'),
  stepForward: document.getElementById('step-forward-button'),
  reset: document.getElementById('reset-button'),
  timeInput: document.getElementById('time-input'),
  slider: document.getElementById('timeline-slider'),
  speed: document.getElementById('speed-select')
};

let simulationTime = DEFAULT_TIME;
let isPlaying = false;
let playbackSpeed = DEFAULT_SPEED;
let invalidTimeEntry = false;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function quantize(value) {
  return Math.round(value * TIME_PRECISION) / TIME_PRECISION;
}

function formatTime(value) {
  return value.toFixed(TIME_DECIMALS);
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state += 0x6d2b79f5;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSkyTexture(seed, firstColor, lastColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  const random = seededRandom(seed);

  const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, firstColor);
  gradient.addColorStop(0.55, '#050916');
  gradient.addColorStop(1, lastColor);
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);

  for (let index = 0; index < 110; index += 1) {
    const x = random() * canvas.width;
    const y = random() * canvas.height;
    const radius = 0.3 + random() * 1.1;
    const alpha = 0.16 + random() * 0.62;
    context.fillStyle = `rgba(215, 232, 255, ${alpha})`;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makePlanetTexture(palette, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  const random = seededRandom(seed);

  context.fillStyle = palette[0];
  context.fillRect(0, 0, canvas.width, canvas.height);

  for (let index = 0; index < 18; index += 1) {
    const y = random() * canvas.height;
    const height = 3 + random() * 20;
    const color = palette[1 + Math.floor(random() * (palette.length - 1))];
    context.globalAlpha = 0.1 + random() * 0.28;
    context.fillStyle = color;
    context.fillRect(0, y, canvas.width, height);
  }

  for (let index = 0; index < 38; index += 1) {
    const x = random() * canvas.width;
    const y = random() * canvas.height;
    const radiusX = 6 + random() * 30;
    const radiusY = 3 + random() * 11;
    const color = palette[Math.floor(random() * palette.length)];
    context.globalAlpha = 0.12 + random() * 0.3;
    context.fillStyle = color;
    context.beginPath();
    context.ellipse(x, y, radiusX, radiusY, 0, 0, Math.PI * 2);
    context.fill();
  }

  context.globalAlpha = 1;
  const shading = context.createLinearGradient(0, 0, canvas.width, 0);
  shading.addColorStop(0, 'rgba(0, 0, 0, 0.34)');
  shading.addColorStop(0.42, 'rgba(0, 0, 0, 0)');
  shading.addColorStop(1, 'rgba(0, 0, 0, 0.4)');
  context.fillStyle = shading;
  context.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createPlanet({ name, radius, palette, seed }) {
  const geometry = new THREE.SphereGeometry(radius, 32, 32);
  const material = new THREE.MeshPhongMaterial({
    map: makePlanetTexture(palette, seed),
    shininess: 14,
    specular: new THREE.Color(0x121722)
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  scene.add(mesh);
  return mesh;
}

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

window.addEventListener('resize', function onResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
});

const controls = new OrbitControls(camera, renderer.domElement);

const skyGeometry = new THREE.BoxGeometry(400, 400, 400);
const skyColors = [
  ['#0a1530', '#02030a'],
  ['#10122d', '#03040d'],
  ['#071c33', '#020509'],
  ['#14102b', '#02030b'],
  ['#09152d', '#02040b'],
  ['#0e1a2e', '#02040a']
];
const skyMaterials = skyColors.map((colors, index) => new THREE.MeshBasicMaterial({
  map: makeSkyTexture(1000 + index * 37, colors[0], colors[1]),
  side: THREE.BackSide
}));
const skybox = new THREE.Mesh(skyGeometry, skyMaterials);
skybox.name = 'skybox';
scene.add(skybox);

const monolithGeometry = new THREE.BoxGeometry(1, 2, 1);
const monolithMaterials = Array.from({ length: 6 }, () => new THREE.MeshBasicMaterial({
  color: 0x000000,
  wireframe: false
}));
const monolith = new THREE.Mesh(monolithGeometry, monolithMaterials);
monolith.name = 'monolith';
scene.add(monolith);

const monolithEdges = new THREE.LineSegments(
  new THREE.EdgesGeometry(monolithGeometry),
  new THREE.LineBasicMaterial({ color: 0x59637c, transparent: true, opacity: 0.55 })
);
monolith.add(monolithEdges);

const mercury = createPlanet({
  name: 'mercury',
  radius: 0.2,
  palette: ['#6e675f', '#9d9489', '#4f4a46', '#b7afa2'],
  seed: 11
});
const venus = createPlanet({
  name: 'venus',
  radius: 0.4,
  palette: ['#b78a4e', '#e0bc7a', '#8f6638', '#f0d8a1'],
  seed: 23
});
const earth = createPlanet({
  name: 'earth',
  radius: 0.5,
  palette: ['#123c6d', '#277fc0', '#2f855a', '#d7e9f4', '#1b5f9e'],
  seed: 37
});
const mars = createPlanet({
  name: 'mars',
  radius: 0.35,
  palette: ['#8f3a24', '#c16138', '#6d2b1c', '#d98b5b'],
  seed: 41
});
const jupiter = createPlanet({
  name: 'jupiter',
  radius: 1,
  palette: ['#a6754f', '#d8b48b', '#7d4f38', '#efe0c4', '#b88964'],
  seed: 53
});
const saturn = createPlanet({
  name: 'saturn',
  radius: 0.7,
  palette: ['#b49a6a', '#e0c99a', '#8f7550', '#f1e0b8'],
  seed: 67
});
const uranus = createPlanet({
  name: 'uranus',
  radius: 0.7,
  palette: ['#5a9ca8', '#9ed8dd', '#3f7f8f', '#c5eef0'],
  seed: 71
});
const neptune = createPlanet({
  name: 'neptune',
  radius: 0.7,
  palette: ['#2349a3', '#4f78d4', '#17336f', '#91b5ef'],
  seed: 83
});

const saturnRing = new THREE.Mesh(
  new THREE.RingGeometry(0.9, 1.3, 30),
  new THREE.MeshBasicMaterial({
    color: 0xd8c291,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false
  })
);
saturnRing.name = 'saturn-ring';
saturnRing.rotation.x = Math.PI / 2;
saturn.add(saturnRing);

const uranusRing = new THREE.Mesh(
  new THREE.RingGeometry(1, 1.1, 31),
  new THREE.MeshBasicMaterial({
    color: 0xa8e1e8,
    transparent: true,
    opacity: 0.66,
    side: THREE.DoubleSide,
    depthWrite: false
  })
);
uranusRing.name = 'uranus-ring';
uranusRing.rotation.x = Math.PI / 2;
uranus.add(uranusRing);

const identityRotation = new THREE.Quaternion();
const uranusTilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);

const bodies = [
  { name: 'mercury', mesh: mercury, orbitRadius: 2, orbitRate: 0.36, phase: 1.25, spinAxis: Y_AXIS, spinRate: 0.9, baseRotation: identityRotation },
  { name: 'venus', mesh: venus, orbitRadius: 4, orbitRate: 0.25, phase: 1.68, spinAxis: X_AXIS, spinRate: -0.55, baseRotation: identityRotation },
  { name: 'earth', mesh: earth, orbitRadius: 6, orbitRate: 0.18, phase: -0.9, spinAxis: Y_AXIS, spinRate: 1.8, baseRotation: identityRotation },
  { name: 'mars', mesh: mars, orbitRadius: 8, orbitRate: 0.13, phase: -2.05, spinAxis: Y_AXIS, spinRate: 1.7, baseRotation: identityRotation },
  { name: 'jupiter', mesh: jupiter, orbitRadius: 12, orbitRate: 0.075, phase: -1.15, spinAxis: Y_AXIS, spinRate: 2.4, baseRotation: identityRotation },
  { name: 'saturn', mesh: saturn, orbitRadius: 16, orbitRate: 0.055, phase: -1.85, spinAxis: Y_AXIS, spinRate: 2.1, baseRotation: identityRotation },
  { name: 'uranus', mesh: uranus, orbitRadius: 18, orbitRate: 0.04, phase: -1.35, spinAxis: Y_AXIS, spinRate: 1.3, baseRotation: uranusTilt },
  { name: 'neptune', mesh: neptune, orbitRadius: 20, orbitRate: 0.028, phase: -2.35, spinAxis: Y_AXIS, spinRate: 1.1, baseRotation: identityRotation }
];

const spinRotation = new THREE.Quaternion();

function applyState(time) {
  const simulationValue = clamp(time, MIN_TIME, MAX_TIME);

  for (const body of bodies) {
    const orbitalAngle = body.phase + body.orbitRate * simulationValue;
    const spinAngle = body.spinRate * simulationValue;

    body.mesh.position.set(
      Math.cos(orbitalAngle) * body.orbitRadius,
      0,
      Math.sin(orbitalAngle) * body.orbitRadius
    );

    spinRotation.setFromAxisAngle(body.spinAxis, spinAngle);
    body.mesh.quaternion.copy(body.baseRotation).multiply(spinRotation);
    body.mesh.userData.orbitalAngle = orbitalAngle;
    body.mesh.userData.spinAngle = spinAngle;
  }
}

function clearTimeError() {
  ui.error.textContent = '';
  ui.timeInput.setAttribute('aria-invalid', 'false');
  invalidTimeEntry = false;
}

function showTimeError() {
  ui.error.textContent = `Enter a number from ${formatTime(MIN_TIME)} to ${formatTime(MAX_TIME)} seconds.`;
  ui.timeInput.setAttribute('aria-invalid', 'true');
  invalidTimeEntry = true;
}

function syncUI({ preserveInput = false } = {}) {
  ui.slider.value = String(simulationTime);
  if (!preserveInput) ui.timeInput.value = formatTime(simulationTime);
  ui.status.dataset.playing = String(isPlaying);
  ui.statusText.textContent = isPlaying
    ? 'Playing'
    : simulationTime >= MAX_TIME ? 'Finished' : 'Paused';
}

function seek(time, options = {}) {
  if (!Number.isFinite(time)) return;
  simulationTime = clamp(quantize(time), MIN_TIME, MAX_TIME);
  clearTimeError();
  applyState(simulationTime);
  syncUI(options);
}

function commitTimeInput(event) {
  if (event.type === 'change' && invalidTimeEntry) {
    ui.timeInput.value = formatTime(simulationTime);
    showTimeError();
    return;
  }

  const raw = ui.timeInput.value.trim();
  const isNumeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw);
  const parsed = Number(raw);

  if (!isNumeric || !Number.isFinite(parsed) || parsed < MIN_TIME || parsed > MAX_TIME) {
    ui.timeInput.value = formatTime(simulationTime);
    showTimeError();
    return;
  }

  const preserveInput = event.type === 'input' && document.activeElement === ui.timeInput;
  seek(parsed, { preserveInput });
}

function stepBy(increment) {
  seek(clamp(simulationTime + increment, MIN_TIME, MAX_TIME));
}

camera.position.z = 7;
camera.position.y = 1;

const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
directionalLight.position.set(1, 1, 1);
scene.add(directionalLight);

ui.play.addEventListener('click', () => {
  if (simulationTime >= MAX_TIME) return;
  isPlaying = true;
  syncUI();
});

ui.pause.addEventListener('click', () => {
  isPlaying = false;
  syncUI();
});

ui.stepBack.addEventListener('click', () => stepBy(-STEP_TIME));
ui.stepForward.addEventListener('click', () => stepBy(STEP_TIME));

ui.reset.addEventListener('click', () => {
  isPlaying = false;
  playbackSpeed = DEFAULT_SPEED;
  ui.speed.value = String(DEFAULT_SPEED);
  clearTimeError();
  seek(DEFAULT_TIME);
});

ui.slider.addEventListener('input', () => seek(Number(ui.slider.value)));
ui.slider.addEventListener('change', () => seek(Number(ui.slider.value)));
ui.timeInput.addEventListener('input', commitTimeInput);
ui.timeInput.addEventListener('change', commitTimeInput);

ui.speed.addEventListener('change', () => {
  const selected = Number(ui.speed.value);
  playbackSpeed = Number.isFinite(selected) && selected > 0 ? selected : DEFAULT_SPEED;
});

applyState(simulationTime);
syncUI();

let lastFrameTime = performance.now();

function animate(now) {
  const deltaSeconds = Math.max(0, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  if (isPlaying) {
    simulationTime = Math.min(MAX_TIME, simulationTime + deltaSeconds * playbackSpeed);
    if (simulationTime >= MAX_TIME) isPlaying = false;

    applyState(simulationTime);
    syncUI();
  }

  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);

window.solarTimeline = {
  scene,
  camera,
  renderer,
  controls,
  bodies,
  seek,
  applyState,
  get simulationTime() {
    return simulationTime;
  },
  get playing() {
    return isPlaying;
  },
  get speed() {
    return playbackSpeed;
  },
  constants: { MIN_TIME, MAX_TIME, DEFAULT_TIME, DEFAULT_SPEED, STEP_TIME }
};
