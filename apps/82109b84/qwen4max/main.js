import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  TIME_START,
  TIME_END,
  TIME_STEP,
  DEFAULT_SPEED,
  PLANET_DEFINITIONS,
  clampTime,
  formatTime,
  parseTimeEntry,
  computePlanetTransform,
} from './timeline.js';

const sceneContainer = document.getElementById('scene-container');
const timeInput = document.getElementById('time-input');
const timelineSlider = document.getElementById('timeline-slider');
const speedSelect = document.getElementById('speed-select');
const playPauseButton = document.getElementById('play-pause');
const stepBackButton = document.getElementById('step-back');
const stepForwardButton = document.getElementById('step-forward');
const resetButton = document.getElementById('reset');
const timeError = document.getElementById('time-error');
const statusBadge = document.getElementById('status-badge');
const statusDetail = document.getElementById('status-detail');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
sceneContainer.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;

const textureLoader = new THREE.TextureLoader();

function loadColorTexture(path) {
  const texture = textureLoader.load(path);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const skyboxFiles = [
  'dispair-ridge_right.png',
  'dispair-ridge_left.png',
  'dispair-ridge_up.png',
  'dispair-ridge_down.png',
  'dispair-ridge_front.png',
  'dispair-ridge_back.png',
];
const skyboxMaterials = skyboxFiles.map((file) => new THREE.MeshBasicMaterial({
  map: loadColorTexture(`./assets/skybox/${file}`),
  side: THREE.BackSide,
}));
const skybox = new THREE.Mesh(new THREE.BoxGeometry(400, 400, 400), skyboxMaterials);
skybox.name = 'skybox';
scene.add(skybox);

const monolith = new THREE.Mesh(
  new THREE.BoxGeometry(1, 2, 1),
  new THREE.MeshBasicMaterial({ color: 0x000000 }),
);
monolith.name = 'monolith';
scene.add(monolith);

const planets = {};
const planetMeshes = [];

for (const definition of PLANET_DEFINITIONS) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(definition.radius, 32, 32),
    new THREE.MeshPhongMaterial({
      map: loadColorTexture(`./assets/planets/${definition.texture}`),
    }),
  );
  mesh.name = definition.name;
  scene.add(mesh);
  planets[definition.name] = mesh;
  planetMeshes.push({ definition, mesh });
}

const saturnRing = new THREE.Mesh(
  new THREE.RingGeometry(0.9, 1.3, 30),
  new THREE.MeshLambertMaterial({
    map: loadColorTexture('./assets/planets/saturnringcolor.jpg'),
    side: THREE.DoubleSide,
  }),
);
saturnRing.name = 'saturnRing';
saturnRing.rotation.x = 90 * Math.PI / 180;
planets.saturn.add(saturnRing);

const uranusRing = new THREE.Mesh(
  new THREE.RingGeometry(1, 1.1, 31),
  new THREE.MeshLambertMaterial({
    map: loadColorTexture('./assets/planets/uranusringcolour.jpg'),
    side: THREE.DoubleSide,
  }),
);
uranusRing.name = 'uranusRing';
uranusRing.rotation.x = 90 * Math.PI / 180;
planets.uranus.add(uranusRing);

camera.position.z = 7;
camera.position.y = 1;

const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
directionalLight.position.set(1, 1, 1);
scene.add(directionalLight);

let simulationTime = TIME_START;
let playing = false;
let speed = DEFAULT_SPEED;
let lastValidInputDisplay = formatTime(TIME_START);
let lastFrameTimestamp = null;

function applyTransforms(time) {
  for (const { definition, mesh } of planetMeshes) {
    const transform = computePlanetTransform(definition, time);
    mesh.position.set(...transform.position);
    mesh.rotation.set(...transform.rotation, transform.rotationOrder);
  }
}

function clearError() {
  timeError.hidden = true;
  timeError.textContent = '';
  timeInput.removeAttribute('aria-invalid');
}

function showError(message) {
  timeError.hidden = false;
  timeError.textContent = message;
  timeInput.setAttribute('aria-invalid', 'true');
}

function updatePlaybackUi() {
  playPauseButton.textContent = playing ? 'Pause' : 'Play';
  playPauseButton.setAttribute('aria-label', playing ? 'Pause simulation' : 'Play simulation');
  playPauseButton.setAttribute('aria-pressed', String(playing));
  const atEnd = simulationTime >= TIME_END;
  statusBadge.textContent = playing ? 'Playing' : atEnd ? 'End' : 'Paused';
  statusDetail.textContent = `t = ${formatTime(simulationTime)} s`;
  document.body.dataset.playing = String(playing);
  document.body.dataset.speed = String(speed);
  document.body.dataset.time = String(simulationTime);
}

function setTime(value, { updateInput = true, source = 'api' } = {}) {
  simulationTime = clampTime(value);
  applyTransforms(simulationTime);
  timelineSlider.value = String(simulationTime);
  if (updateInput) {
    timeInput.value = formatTime(simulationTime);
    lastValidInputDisplay = timeInput.value;
  } else if (source === 'input') {
    lastValidInputDisplay = timeInput.value;
  }
  if (source !== 'invalid') {
    clearError();
  }
  updatePlaybackUi();
}

function pause() {
  playing = false;
  updatePlaybackUi();
}

function play() {
  if (simulationTime >= TIME_END) {
    updatePlaybackUi();
    return;
  }
  playing = true;
  updatePlaybackUi();
}

function togglePlay() {
  if (playing) {
    pause();
  } else {
    play();
  }
}

function step(direction) {
  pause();
  setTime(simulationTime + direction * TIME_STEP);
}

function reset() {
  playing = false;
  speed = DEFAULT_SPEED;
  speedSelect.value = String(DEFAULT_SPEED);
  clearError();
  setTime(TIME_START);
}

function handleTimeEntry() {
  const result = parseTimeEntry(timeInput.value);
  if (result.valid) {
    setTime(result.value, { updateInput: false, source: 'input' });
    return;
  }
  showError(result.message);
  timeInput.value = lastValidInputDisplay;
  updatePlaybackUi();
}

timeInput.addEventListener('input', handleTimeEntry);
timeInput.addEventListener('change', () => {
  const result = parseTimeEntry(timeInput.value);
  if (result.valid) {
    setTime(result.value, { source: 'input' });
  } else {
    handleTimeEntry();
  }
});
timeInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    const result = parseTimeEntry(timeInput.value);
    if (result.valid) {
      setTime(result.value, { source: 'input' });
    } else {
      handleTimeEntry();
    }
  }
});

timelineSlider.addEventListener('input', () => {
  setTime(Number(timelineSlider.value), { source: 'slider' });
});

speedSelect.addEventListener('change', () => {
  const nextSpeed = Number(speedSelect.value);
  speed = Number.isFinite(nextSpeed) && nextSpeed > 0 ? nextSpeed : DEFAULT_SPEED;
  speedSelect.value = String(speed);
  updatePlaybackUi();
});

playPauseButton.addEventListener('click', togglePlay);
stepBackButton.addEventListener('click', () => step(-1));
stepForwardButton.addEventListener('click', () => step(1));
resetButton.addEventListener('click', reset);

window.addEventListener('resize', () => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
});

function frame(timestamp) {
  if (lastFrameTimestamp === null) {
    lastFrameTimestamp = timestamp;
  }
  const deltaSeconds = Math.min((timestamp - lastFrameTimestamp) / 1000, 0.1);
  lastFrameTimestamp = timestamp;

  if (playing) {
    const nextTime = simulationTime + deltaSeconds * speed;
    if (nextTime >= TIME_END) {
      setTime(TIME_END);
      playing = false;
      updatePlaybackUi();
    } else {
      setTime(nextTime);
    }
  }

  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

setTime(TIME_START);
requestAnimationFrame(frame);

window.solarSystem = {
  scene,
  camera,
  renderer,
  controls,
  monolith,
  planets,
  rings: { saturn: saturnRing, uranus: uranusRing },
  getTime: () => simulationTime,
  isPlaying: () => playing,
  getSpeed: () => speed,
  setTime: (value) => setTime(value),
  play,
  pause,
  reset,
  step,
};
