import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  DEFAULT_SPEED,
  PLANETS,
  STEP_SIZE,
  TIMELINE_MAX,
  TIMELINE_MIN,
  clampTime,
  computePlanetState,
  formatTime,
  normalizeTime,
  validateTimeEntry,
} from './simulation.js';

const PLAY_ICON_PATH = 'M8 5v14l11-7z';
const PAUSE_ICON_PATH = 'M6 5h4v14H6zm8 0h4v14h-4z';
const SKYBOX_BASE = './source/img/dispair%20ridge/dispair-ridge_';

const sceneContainer = document.getElementById('scene-container');
const playPauseButton = document.getElementById('play-pause');
const playPauseLabel = document.getElementById('play-pause-label');
const playPauseIcon = document.getElementById('play-pause-icon');
const stepBackButton = document.getElementById('step-back');
const stepForwardButton = document.getElementById('step-forward');
const resetButton = document.getElementById('reset');
const timelineSlider = document.getElementById('timeline-slider');
const timeInput = document.getElementById('time-input');
const timeInputWrap = document.getElementById('time-input-wrap');
const timeError = document.getElementById('time-error');
const speedButtons = Array.from(document.querySelectorAll('.speed-choice'));
const playbackStatus = document.getElementById('playback-status');
const playbackStatusText = document.getElementById('playback-status-text');

timelineSlider.min = String(TIMELINE_MIN);
timelineSlider.max = String(TIMELINE_MAX);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x03070f);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.z = 7;
camera.position.y = 1;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.domElement.setAttribute('role', 'img');
renderer.domElement.setAttribute('aria-label', 'Interactive 3D scene of the monolith and eight orbiting planets.');
sceneContainer.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);

window.addEventListener('resize', () => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
});

const skyboxLoader = new THREE.CubeTextureLoader();
skyboxLoader.load(
  [
    `${SKYBOX_BASE}right.png`,
    `${SKYBOX_BASE}left.png`,
    `${SKYBOX_BASE}up.png`,
    `${SKYBOX_BASE}down.png`,
    `${SKYBOX_BASE}front.png`,
    `${SKYBOX_BASE}back.png`,
  ],
  (cubeTexture) => {
    cubeTexture.colorSpace = THREE.SRGBColorSpace;
    scene.background = cubeTexture;
    renderer.render(scene, camera);
  },
  undefined,
  () => {},
);

const monolith = new THREE.Mesh(
  new THREE.BoxGeometry(1, 2, 1),
  new THREE.MeshBasicMaterial({ color: 0x000000 }),
);
monolith.name = 'monolith';
scene.add(monolith);

const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
directionalLight.position.set(1, 1, 1);
scene.add(directionalLight);

const textureLoader = new THREE.TextureLoader();
const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

function loadTextureIntoMaterial(textureUrl, material) {
  textureLoader.load(
    textureUrl,
    (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = maxAnisotropy;
      material.map = texture;
      material.color.setHex(0xffffff);
      material.needsUpdate = true;
    },
    undefined,
    () => {},
  );
}

function createPlanetMaterial(textureUrl, fallbackColor) {
  const material = new THREE.MeshPhongMaterial({ color: fallbackColor });
  loadTextureIntoMaterial(textureUrl, material);
  return material;
}

function createRingMaterial(textureUrl, fallbackColor) {
  const material = new THREE.MeshLambertMaterial({
    color: fallbackColor,
    side: THREE.DoubleSide,
  });
  loadTextureIntoMaterial(textureUrl, material);
  return material;
}

const planetEntries = PLANETS.map((definition) => {
  const geometry = new THREE.SphereGeometry(definition.radius, 32, 32);
  const material = createPlanetMaterial(definition.texture, definition.fallbackColor);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = definition.key;
  scene.add(mesh);

  let ring = null;
  if (definition.ring) {
    const ringGeometry = new THREE.RingGeometry(
      definition.ring.innerRadius,
      definition.ring.outerRadius,
      definition.ring.segments,
    );
    const ringMaterial = createRingMaterial(definition.ring.texture, definition.ring.fallbackColor);
    ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.name = `${definition.key}Ring`;
    ring.rotation.x = Math.PI / 2;
    mesh.add(ring);
  }

  return { definition, mesh, ring };
});

const planetsByKey = Object.fromEntries(
  planetEntries.map(({ definition, mesh }) => [definition.key, mesh]),
);

function applySimulationTime(time) {
  for (const { definition, mesh } of planetEntries) {
    const state = computePlanetState(definition, time);
    mesh.position.set(state.x, state.y, state.z);
    mesh.rotation.set(
      definition.spinAxis === 'x' ? state.spin : 0,
      definition.spinAxis === 'y' ? state.spin : 0,
      definition.baseTiltZ ?? 0,
      definition.rotationOrder ?? 'XYZ',
    );
  }
}

let simulationTime = TIMELINE_MIN;
let playbackSpeed = DEFAULT_SPEED;
let isPlaying = false;
let lastFrameTimestamp = null;
let lastValidTimeText = formatTime(simulationTime);

function renderScene() {
  renderer.render(scene, camera);
}

function updateSliderUI() {
  const span = TIMELINE_MAX - TIMELINE_MIN;
  const progress = span > 0 ? (simulationTime - TIMELINE_MIN) / span : 0;
  timelineSlider.value = formatTime(simulationTime);
  timelineSlider.style.setProperty('--progress', `${(progress * 100).toFixed(2)}%`);
  timelineSlider.setAttribute('aria-valuetext', `${formatTime(simulationTime)} seconds`);
}

function clearTimeError() {
  timeError.textContent = '';
  timeError.hidden = true;
  timeInput.removeAttribute('aria-invalid');
  timeInputWrap.classList.remove('is-invalid');
}

function showTimeError(message) {
  timeError.textContent = message;
  timeError.hidden = false;
  timeInput.setAttribute('aria-invalid', 'true');
  timeInputWrap.classList.add('is-invalid');
}

function restoreValidTimeDisplay() {
  timeInput.value = lastValidTimeText;
}

function commitSimulationTime(value, options = {}) {
  const { keepInputText = false } = options;
  simulationTime = normalizeTime(value);
  applySimulationTime(simulationTime);
  lastFrameTimestamp = null;
  updateSliderUI();
  lastValidTimeText = formatTime(simulationTime);
  if (!keepInputText) {
    timeInput.value = lastValidTimeText;
  }
  clearTimeError();
  if (isPlaying && simulationTime >= TIMELINE_MAX) {
    isPlaying = false;
    updatePlaybackUI();
  }
  renderScene();
}

function updateSpeedUI() {
  for (const button of speedButtons) {
    const buttonSpeed = Number(button.dataset.speed);
    button.setAttribute('aria-pressed', String(buttonSpeed === playbackSpeed));
  }
}

function updatePlaybackUI() {
  const label = isPlaying ? 'Pause' : 'Play';
  playPauseLabel.textContent = label;
  playPauseButton.setAttribute('aria-label', label);
  playPauseButton.title = label;
  playPauseButton.dataset.state = isPlaying ? 'playing' : 'paused';
  playPauseIcon.setAttribute('d', isPlaying ? PAUSE_ICON_PATH : PLAY_ICON_PATH);
  playbackStatus.dataset.state = isPlaying ? 'playing' : 'paused';
  playbackStatusText.textContent = isPlaying ? 'Playing' : 'Paused';
}

function setPlaying(playing) {
  if (playing && simulationTime >= TIMELINE_MAX) {
    isPlaying = false;
    lastFrameTimestamp = null;
    updatePlaybackUI();
    return;
  }
  isPlaying = playing;
  lastFrameTimestamp = null;
  updatePlaybackUI();
}

function stepTime(direction) {
  commitSimulationTime(simulationTime + direction * STEP_SIZE);
}

function resetTimeline() {
  isPlaying = false;
  lastFrameTimestamp = null;
  playbackSpeed = DEFAULT_SPEED;
  updateSpeedUI();
  updatePlaybackUI();
  clearTimeError();
  commitSimulationTime(TIMELINE_MIN);
}

function commitTimeEntry() {
  if (timeInput.value === lastValidTimeText) {
    return;
  }
  const validation = validateTimeEntry(timeInput.value);
  if (!validation.valid) {
    showTimeError(validation.message);
    restoreValidTimeDisplay();
    return;
  }
  commitSimulationTime(validation.value);
}

playPauseButton.addEventListener('click', () => {
  setPlaying(!isPlaying);
});

stepBackButton.addEventListener('click', () => {
  stepTime(-1);
});

stepForwardButton.addEventListener('click', () => {
  stepTime(1);
});

resetButton.addEventListener('click', () => {
  resetTimeline();
});

function seekToSliderValue() {
  const value = Number(timelineSlider.value);
  if (Number.isFinite(value)) {
    commitSimulationTime(value);
  }
}

timelineSlider.addEventListener('input', seekToSliderValue);
timelineSlider.addEventListener('change', seekToSliderValue);

for (const button of speedButtons) {
  button.addEventListener('click', () => {
    const nextSpeed = Number(button.dataset.speed);
    if (Number.isFinite(nextSpeed) && nextSpeed > 0) {
      playbackSpeed = nextSpeed;
      updateSpeedUI();
    }
  });
}

timeInput.addEventListener('input', () => {
  const validation = validateTimeEntry(timeInput.value);
  if (validation.valid) {
    commitSimulationTime(validation.value, { keepInputText: true });
    return;
  }

  showTimeError(validation.message);
  restoreValidTimeDisplay();
});

timeInput.addEventListener('change', commitTimeEntry);
timeInput.addEventListener('blur', commitTimeEntry);
timeInput.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') {
    return;
  }
  event.preventDefault();
  const validation = validateTimeEntry(timeInput.value);
  if (validation.valid) {
    commitSimulationTime(validation.value);
    timeInput.blur();
    return;
  }
  showTimeError(validation.message);
  restoreValidTimeDisplay();
});

function animate(timestamp) {
  if (isPlaying) {
    if (lastFrameTimestamp === null) {
      lastFrameTimestamp = timestamp;
    } else {
      const deltaSeconds = Math.max(0, (timestamp - lastFrameTimestamp) / 1000);
      lastFrameTimestamp = timestamp;
      simulationTime = clampTime(simulationTime + deltaSeconds * playbackSpeed);
      applySimulationTime(simulationTime);
      updateSliderUI();
      if (timeError.hidden) {
        const formatted = formatTime(simulationTime);
        if (timeInput.value !== formatted) {
          timeInput.value = formatted;
        }
        lastValidTimeText = formatted;
      }
      if (simulationTime >= TIMELINE_MAX) {
        setPlaying(false);
      }
    }
  } else {
    lastFrameTimestamp = null;
  }

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

applySimulationTime(simulationTime);
updateSpeedUI();
updatePlaybackUI();
updateSliderUI();
timeInput.value = lastValidTimeText;
renderScene();
requestAnimationFrame(animate);

Object.assign(window, {
  scene,
  camera,
  renderer,
  controls,
  monolith,
  directionalLight,
  ...planetsByKey,
  saturnRing: planetEntries.find(({ definition }) => definition.key === 'saturn').ring,
  uranusRing: planetEntries.find(({ definition }) => definition.key === 'uranus').ring,
});

window.__solarSystem = {
  get time() {
    return simulationTime;
  },
  get playing() {
    return isPlaying;
  },
  get speed() {
    return playbackSpeed;
  },
  getPlanetTransforms() {
    return Object.fromEntries(
      planetEntries.map(({ definition, mesh }) => [
        definition.key,
        {
          position: [mesh.position.x, mesh.position.y, mesh.position.z],
          rotation: [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z],
          quaternion: [mesh.quaternion.x, mesh.quaternion.y, mesh.quaternion.z, mesh.quaternion.w],
        },
      ]),
    );
  },
};
