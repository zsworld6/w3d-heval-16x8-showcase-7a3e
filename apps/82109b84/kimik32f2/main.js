import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Simulation timeline constants.
const MIN_TIME = 0;
const MAX_TIME = 60;
const DEFAULT_SPEED = 1;
const STEP_SIZE = 0.5;
const ERROR_MESSAGE = 'Invalid entry. Enter a number between 0 and 60.';

// Scene, camera, and renderer (preserving the supplied setup).
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

camera.position.z = 7;
camera.position.y = 1;

const controls = new OrbitControls(camera, renderer.domElement);
controls.update();
camera.position.set(0, 1, 7);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();

// Resize handling.
window.addEventListener('resize', function () {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
});

// Local skybox textures (Dispair Ridge), bundled with the project.
const textureLoader = new THREE.TextureLoader();
const skyboxFiles = ['right', 'left', 'up', 'down', 'front', 'back'];
const cubeGeometry = new THREE.BoxGeometry(400, 400, 400);
const cubeMaterials = skyboxFiles.map((face) => {
  const texture = textureLoader.load(`./assets/skybox/${face}.png`);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
});
const cube = new THREE.Mesh(cubeGeometry, cubeMaterials);
cube.name = 'skybox';
scene.add(cube);

// Monolith.
const monolithGeometry = new THREE.BoxGeometry(1, 2, 1);
const monolithMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, wireframe: false });
const monolith = new THREE.Mesh(monolithGeometry, [
  monolithMaterial,
  monolithMaterial,
  monolithMaterial,
  monolithMaterial,
  monolithMaterial,
  monolithMaterial,
]);
monolith.name = 'monolith';
monolith.position.set(0, 0, 0);
scene.add(monolith);

// Planet configuration: circular orbits and axial spins are pure functions of simulation time.
const PLANET_CONFIGS = [
  { key: 'earth', radius: 0.5, map: 'earthmap.jpg', orbitRadius: 6, orbitSpeed: 0.42, phase: 3.146, spinSpeed: 1.2 },
  { key: 'mercury', radius: 0.2, map: 'mercurymap.jpg', orbitRadius: 2, orbitSpeed: 0.95, phase: 0.9948, spinSpeed: 0.5 },
  { key: 'venus', radius: 0.4, map: 'venusmap.jpg', orbitRadius: 4, orbitSpeed: 0.58, phase: 3.9401, spinSpeed: 0.6 },
  { key: 'mars', radius: 0.35, map: 'marsmap1k.jpg', orbitRadius: 8, orbitSpeed: 0.3, phase: 5.236, spinSpeed: 1.1 },
  { key: 'jupiter', radius: 1, map: 'jupitermap.jpg', orbitRadius: 12, orbitSpeed: 0.17, phase: 4.4811, spinSpeed: 2.2 },
  { key: 'saturn', radius: 0.7, map: 'saturnmap.jpg', orbitRadius: 16, orbitSpeed: 0.12, phase: 5.6069, spinSpeed: 1.9 },
  { key: 'uranus', radius: 0.7, map: 'uranusmap.jpg', orbitRadius: 18, orbitSpeed: 0.085, phase: 3.5736, spinSpeed: 1.4, tiltZ: Math.PI / 2, eulerOrder: 'ZYX' },
  { key: 'neptune', radius: 0.7, map: 'neptunemap.jpg', orbitRadius: 20, orbitSpeed: 0.06, phase: 4.8738, spinSpeed: 1.5 },
];

const planetMeshes = {};
const planets = [];

for (const config of PLANET_CONFIGS) {
  const geometry = new THREE.SphereGeometry(config.radius, 32, 32);
  const texture = textureLoader.load(`./assets/planets/${config.map}`);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshPhongMaterial({ map: texture });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = config.key;
  if (config.eulerOrder) {
    mesh.rotation.order = config.eulerOrder;
  }
  if (config.tiltZ) {
    mesh.rotation.z = config.tiltZ;
  }
  mesh.userData = {
    planet: config.key,
    orbitRadius: config.orbitRadius,
    orbitSpeed: config.orbitSpeed,
    phase: config.phase,
    spinSpeed: config.spinSpeed,
  };
  scene.add(mesh);
  planetMeshes[config.key] = mesh;
  planets.push({ config, mesh });
}

const earth = planetMeshes.earth;
const mercury = planetMeshes.mercury;
const venus = planetMeshes.venus;
const mars = planetMeshes.mars;
const jupiter = planetMeshes.jupiter;
const saturn = planetMeshes.saturn;
const uranus = planetMeshes.uranus;
const neptune = planetMeshes.neptune;

// Saturn's ring.
const saturnRingTexture = textureLoader.load('./assets/planets/saturnringcolor.jpg');
saturnRingTexture.colorSpace = THREE.SRGBColorSpace;
const saturnRingMaterial = new THREE.MeshLambertMaterial({
  map: saturnRingTexture,
  side: THREE.DoubleSide,
});
const saturnRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.3, 30), saturnRingMaterial);
saturnRing.name = 'saturnRing';
saturn.add(saturnRing);
saturnRing.rotation.x = 90 * Math.PI / 180;

// Uranus's ring.
const uranusRingTexture = textureLoader.load('./assets/planets/uranusringcolour.jpg');
uranusRingTexture.colorSpace = THREE.SRGBColorSpace;
const uranusRingMaterial = new THREE.MeshLambertMaterial({
  map: uranusRingTexture,
  side: THREE.DoubleSide,
});
const uranusRing = new THREE.Mesh(new THREE.RingGeometry(1, 1.1, 31), uranusRingMaterial);
uranusRing.name = 'uranusRing';
uranus.add(uranusRing);
uranusRing.rotation.x = 90 * Math.PI / 180;

// Lighting.
const directionalLight = new THREE.DirectionalLight(0xFFFFFF, 1.5);
directionalLight.position.set(1, 1, 1);
scene.add(directionalLight);

// UI elements.
const playPauseButton = document.getElementById('play-pause');
const stepBackButton = document.getElementById('step-back');
const stepForwardButton = document.getElementById('step-forward');
const resetButton = document.getElementById('reset');
const timeInput = document.getElementById('time-input');
const timelineSlider = document.getElementById('timeline-slider');
const timeReadout = document.getElementById('time-readout');
const errorElement = document.getElementById('time-error');
const speedButtons = Array.from(document.querySelectorAll('.speed-btn'));

// Single source of truth for simulation state.
let simTime = MIN_TIME;
let isPlaying = false;
let speed = DEFAULT_SPEED;
let lastFrameTime = null;
let lastValidDisplay = '0';
let lastValidTimeExact = MIN_TIME;
let editingTimeInput = false;
let hadKeydown = false;

function formatTime(value) {
  return String(Number(value.toFixed(9)));
}

function applySimulationTime(time) {
  for (const { config, mesh } of planets) {
    const angle = config.phase + config.orbitSpeed * time;
    mesh.position.set(
      Math.cos(angle) * config.orbitRadius,
      0,
      Math.sin(angle) * config.orbitRadius,
    );
    const spinAngle = config.spinSpeed * time;
    if (config.tiltZ) {
      mesh.rotation.set(0, spinAngle, config.tiltZ, config.eulerOrder);
    } else {
      mesh.rotation.set(0, spinAngle, 0);
    }
  }
  scene.updateMatrixWorld(true);
}

function syncControlsUI() {
  const display = formatTime(simTime);
  timelineSlider.value = display;
  if (!editingTimeInput) {
    lastValidDisplay = display;
    lastValidTimeExact = simTime;
    timeInput.value = display;
  }
  timeReadout.textContent = `${display} / ${MAX_TIME} s`;
}

function updatePlayButton() {
  playPauseButton.textContent = isPlaying ? 'Pause' : 'Play';
  playPauseButton.setAttribute('aria-pressed', String(isPlaying));
}

function updateSpeedButtons() {
  for (const button of speedButtons) {
    const buttonSpeed = Number(button.dataset.speed);
    button.setAttribute('aria-pressed', String(buttonSpeed === speed));
  }
}

function clearTimeError() {
  errorElement.textContent = '';
  errorElement.hidden = true;
  timeInput.removeAttribute('aria-invalid');
}

function showTimeError() {
  errorElement.textContent = ERROR_MESSAGE;
  errorElement.hidden = false;
  timeInput.setAttribute('aria-invalid', 'true');
}

function parseTimeEntry(raw) {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < MIN_TIME || value > MAX_TIME) {
    return null;
  }
  return value;
}

function isIncompleteNumberPrefix(raw) {
  return /^\s*[+-]?\s*\.?\s*$/.test(raw) && raw.trim() !== '';
}

function setSimulationTime(value) {
  simTime = Math.min(MAX_TIME, Math.max(MIN_TIME, value));
  applySimulationTime(simTime);
  syncControlsUI();
}

function seekTo(value) {
  lastFrameTime = performance.now();
  setSimulationTime(value);
}

function setPlaying(nextPlaying) {
  if (nextPlaying && simTime >= MAX_TIME) {
    isPlaying = false;
  } else {
    isPlaying = nextPlaying;
  }
  lastFrameTime = nextPlaying ? performance.now() : null;
  updatePlayButton();
}

function play() {
  setPlaying(true);
}

function pause() {
  setPlaying(false);
}

function togglePlayPause() {
  setPlaying(!isPlaying);
}

function stepBack() {
  setPlaying(false);
  seekTo(simTime - STEP_SIZE);
}

function stepForward() {
  setPlaying(false);
  seekTo(simTime + STEP_SIZE);
}

function reset() {
  isPlaying = false;
  lastFrameTime = null;
  speed = DEFAULT_SPEED;
  editingTimeInput = false;
  clearTimeError();
  updatePlayButton();
  updateSpeedButtons();
  setSimulationTime(MIN_TIME);
  timeInput.value = formatTime(simTime);
}

function commitTimeEntry() {
  const value = parseTimeEntry(timeInput.value);
  const alreadyRestored = timeInput.value === lastValidDisplay && !errorElement.hidden;
  editingTimeInput = false;
  hadKeydown = false;
  if (alreadyRestored) {
    return value !== null;
  }
  if (value === null) {
    simTime = lastValidTimeExact;
    applySimulationTime(simTime);
    lastValidDisplay = formatTime(simTime);
    timeInput.value = lastValidDisplay;
    timelineSlider.value = lastValidDisplay;
    timeReadout.textContent = `${lastValidDisplay} / ${MAX_TIME} s`;
    showTimeError();
    return false;
  }
  clearTimeError();
  seekTo(value);
  lastValidDisplay = formatTime(simTime);
  lastValidTimeExact = simTime;
  timeInput.value = lastValidDisplay;
  return true;
}

playPauseButton.addEventListener('click', togglePlayPause);
stepBackButton.addEventListener('click', stepBack);
stepForwardButton.addEventListener('click', stepForward);
resetButton.addEventListener('click', reset);

for (const button of speedButtons) {
  button.addEventListener('click', () => {
    const nextSpeed = Number(button.dataset.speed);
    if (Number.isFinite(nextSpeed) && nextSpeed > 0) {
      speed = nextSpeed;
      updateSpeedButtons();
    }
  });
}

function handleSliderInput() {
  const value = Number.parseFloat(timelineSlider.value);
  if (Number.isFinite(value)) {
    editingTimeInput = false;
    clearTimeError();
    seekTo(value);
    timeInput.value = formatTime(simTime);
    lastValidDisplay = timeInput.value;
  }
}

timelineSlider.addEventListener('input', handleSliderInput);
timelineSlider.addEventListener('change', handleSliderInput);

timeInput.addEventListener('focus', () => {
  editingTimeInput = true;
});

timeInput.addEventListener('keydown', (event) => {
  hadKeydown = true;
  if (event.key === 'Enter') {
    event.preventDefault();
    commitTimeEntry();
  } else if (event.key === 'Escape') {
    editingTimeInput = false;
    timeInput.value = lastValidDisplay;
    clearTimeError();
    timeInput.blur();
  }
});

timeInput.addEventListener('keyup', () => {
  hadKeydown = false;
});

timeInput.addEventListener('input', (event) => {
  const raw = timeInput.value;
  const value = parseTimeEntry(raw);
  const fromKeystroke = event.isTrusted && event.inputType === 'insertText' && hadKeydown && event.data !== null && event.data.length === 1;

  if (value !== null) {
    clearTimeError();
    seekTo(value);
    if (!fromKeystroke) {
      lastValidDisplay = formatTime(simTime);
      lastValidTimeExact = simTime;
      timeInput.value = lastValidDisplay;
    }
    return;
  }

  showTimeError();
  if (fromKeystroke && isIncompleteNumberPrefix(raw)) {
    return;
  }
  simTime = lastValidTimeExact;
  applySimulationTime(simTime);
  lastValidDisplay = formatTime(simTime);
  timeInput.value = lastValidDisplay;
  timelineSlider.value = lastValidDisplay;
  timeReadout.textContent = `${lastValidDisplay} / ${MAX_TIME} s`;
});

timeInput.addEventListener('change', () => {
  if (timeInput.value !== lastValidDisplay) {
    commitTimeEntry();
  } else {
    editingTimeInput = false;
    hadKeydown = false;
  }
});

timeInput.addEventListener('blur', () => {
  if (timeInput.value !== lastValidDisplay) {
    commitTimeEntry();
  } else {
    editingTimeInput = false;
    hadKeydown = false;
  }
});

// Expose classic scene references and a small deterministic API.
window.THREE = THREE;
window.scene = scene;
window.camera = camera;
window.renderer = renderer;
window.controls = controls;
window.monolith = monolith;
window.earth = earth;
window.mercury = mercury;
window.venus = venus;
window.mars = mars;
window.jupiter = jupiter;
window.saturn = saturn;
window.uranus = uranus;
window.neptune = neptune;
window.saturnRing = saturnRing;
window.uranusRing = uranusRing;
window.directionalLight = directionalLight;
Object.defineProperty(window, 'simTime', { configurable: true, get: () => simTime });
Object.defineProperty(window, 'currentTime', { configurable: true, get: () => simTime });

window.orbitTimeline = {
  get time() { return simTime; },
  get isPlaying() { return isPlaying; },
  get speed() { return speed; },
  minTime: MIN_TIME,
  maxTime: MAX_TIME,
  duration: MAX_TIME,
  defaultSpeed: DEFAULT_SPEED,
  stepSize: STEP_SIZE,
  planets: planetMeshes,
  seek: seekTo,
  play,
  pause,
  stepBack,
  stepForward,
  reset,
};

applySimulationTime(MIN_TIME);
syncControlsUI();
updatePlayButton();
updateSpeedButtons();

function animationLoop(now) {
  requestAnimationFrame(animationLoop);
  if (isPlaying) {
    if (lastFrameTime !== null) {
      const deltaSeconds = Math.min(Math.max((now - lastFrameTime) / 1000, 0), 1);
      lastFrameTime = now;
      let nextTime = simTime + deltaSeconds * speed;
      if (nextTime >= MAX_TIME) {
        nextTime = MAX_TIME;
        isPlaying = false;
        updatePlayButton();
      }
      simTime = nextTime;
      applySimulationTime(simTime);
      syncControlsUI();
    } else {
      lastFrameTime = now;
    }
  } else {
    lastFrameTime = null;
  }
  renderer.render(scene, camera);
}

requestAnimationFrame(animationLoop);
