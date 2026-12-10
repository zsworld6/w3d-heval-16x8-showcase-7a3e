import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const TIMELINE_START = 0;
const TIMELINE_END = 3650;
const STEP_SIZE = 1;
const BASE_DAYS_PER_SECOND = 30;
const DEGREES_90 = 90 * Math.PI / 180;

const canvas = document.querySelector('#scene-canvas');
const timeInput = document.querySelector('#time-input');
const timeError = document.querySelector('#time-error');
const timeErrorMessage = document.querySelector('#time-error-message');
const timelineSlider = document.querySelector('#timeline-slider');
const playButton = document.querySelector('#play-button');
const playLabel = document.querySelector('#play-label');
const playIcon = document.querySelector('#play-icon');
const pauseIcon = document.querySelector('#pause-icon');
const stepBackButton = document.querySelector('#step-back');
const stepForwardButton = document.querySelector('#step-forward');
const resetButton = document.querySelector('#reset-button');
const speedInputs = [...document.querySelectorAll('input[name="playback-speed"]')];
const playbackStatus = document.querySelector('#playback-status');
const statusPillText = document.querySelector('#status-pill-text');
const statusText = document.querySelector('#status-text');
const announcement = document.querySelector('#announcement');
const assetStatus = document.querySelector('#asset-status');
const assetLabel = document.querySelector('#asset-label');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070a10);

const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);
camera.position.set(0, 1, 7);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const controls = new OrbitControls(camera, canvas);
controls.update();

const manager = new THREE.LoadingManager();
let textureErrorCount = 0;
manager.onLoad = () => {
  assetStatus.classList.remove('is-loading');
  if (textureErrorCount > 0) {
    assetStatus.classList.add('is-fallback');
    assetLabel.textContent = 'Procedural color fallback';
  } else {
    assetLabel.textContent = 'Local assets ready';
  }
};
manager.onError = () => {
  textureErrorCount += 1;
};

const textureLoader = new THREE.TextureLoader(manager);

function loadTexture(url, material, fallbackColor, colorSpace = THREE.SRGBColorSpace) {
  material.color.set(fallbackColor);
  textureLoader.load(
    url,
    (texture) => {
      texture.colorSpace = colorSpace;
      texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      material.map = texture;
      material.color.set(0xffffff);
      material.needsUpdate = true;
    },
    undefined,
    () => {
      material.map = null;
      material.color.set(fallbackColor);
      material.needsUpdate = true;
    }
  );
}

const skyboxMaterials = [
  ['dispair ridge/dispair-ridge_right.png', 0x171a20],
  ['dispair ridge/dispair-ridge_left.png', 0x171a20],
  ['dispair ridge/dispair-ridge_up.png', 0x202229],
  ['dispair ridge/dispair-ridge_down.png', 0x11141a],
  ['dispair ridge/dispair-ridge_front.png', 0x181b21],
  ['dispair ridge/dispair-ridge_back.png', 0x15181e]
].map(([path, fallbackColor]) => {
  const material = new THREE.MeshBasicMaterial({
    color: fallbackColor,
    side: THREE.BackSide
  });
  loadTexture(`./img/${path}`, material, fallbackColor);
  return material;
});

const skybox = new THREE.Mesh(
  new THREE.BoxGeometry(400, 400, 400),
  skyboxMaterials
);
skybox.name = 'Dispair Ridge skybox';
scene.add(skybox);

const monolith = new THREE.Mesh(
  new THREE.BoxGeometry(1, 2, 1),
  new THREE.MeshBasicMaterial({ color: 0x000000 })
);
monolith.name = 'Monolith';
const monolithEdge = new THREE.LineSegments(
  new THREE.EdgesGeometry(monolith.geometry),
  new THREE.LineBasicMaterial({
    color: 0x8d958f,
    transparent: true,
    opacity: 0.34
  })
);
monolith.add(monolithEdge);
scene.add(monolith);

const planetDefinitions = [
  {
    name: 'Mercury', radius: 0.2, orbitRadius: 2, orbitFactor: 0.0043,
    phase: 2.83, texture: 'mercurymap.jpg', color: 0x9b8d7f, spinAxis: 'y'
  },
  {
    name: 'Venus', radius: 0.4, orbitRadius: 4, orbitFactor: 0.0008,
    phase: 4.96, texture: 'venusmap.jpg', color: 0xc49a63, spinAxis: 'x'
  },
  {
    name: 'Earth', radius: 0.5, orbitRadius: 6, orbitFactor: 0.0006,
    phase: 3.19, texture: 'earthmap.jpg', color: 0x477a9e, spinAxis: 'y'
  },
  {
    name: 'Mars', radius: 0.35, orbitRadius: 8, orbitFactor: 0.0003,
    phase: 5.29, texture: 'marsmap1k.jpg', color: 0xa45438, spinAxis: 'y'
  },
  {
    name: 'Jupiter', radius: 1, orbitRadius: 12, orbitFactor: 0.0001,
    phase: 4.31, texture: 'jupitermap.jpg', color: 0xb68a67, spinAxis: 'y'
  },
  {
    name: 'Saturn', radius: 0.7, orbitRadius: 16, orbitFactor: 0.00009,
    phase: 3.86, texture: 'saturnmap.jpg', color: 0xc6ae7d, spinAxis: 'y'
  },
  {
    name: 'Uranus', radius: 0.7, orbitRadius: 18, orbitFactor: 0.00007,
    phase: 4.92, texture: 'uranusmap.jpg', color: 0x87b6b5, spinAxis: 'y'
  },
  {
    name: 'Neptune', radius: 0.7, orbitRadius: 20, orbitFactor: 0.00005,
    phase: 5.31, texture: 'neptunemap.jpg', color: 0x3f5c9e, spinAxis: 'y'
  }
];

const orbitGuides = new THREE.Group();
orbitGuides.name = 'Orbit guides';
scene.add(orbitGuides);

function createOrbitGuide(radius) {
  const points = [];
  const segments = 256;
  for (let index = 0; index < segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2;
    points.push(new THREE.Vector3(
      Math.cos(angle) * radius,
      0,
      Math.sin(angle) * radius
    ));
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({
    color: 0x94a0b2,
    transparent: true,
    opacity: 0.12,
    depthWrite: false
  });
  return new THREE.LineLoop(geometry, material);
}

const planets = planetDefinitions.map((definition) => {
  const orbit = new THREE.Group();
  orbit.name = `${definition.name} orbit`;
  scene.add(orbit);

  const material = new THREE.MeshPhongMaterial();
  loadTexture(`./img/planets/${definition.texture}`, material, definition.color);

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(definition.radius, 32, 32),
    material
  );
  sphere.name = definition.name;

  let axialPivot = orbit;
  if (definition.name === 'Uranus') {
    axialPivot = new THREE.Group();
    axialPivot.name = 'Uranus fixed axial tilt';
    axialPivot.rotation.z = DEGREES_90;
    orbit.add(axialPivot);
  }
  axialPivot.add(sphere);

  if (definition.name === 'Saturn') {
    const ringMaterial = new THREE.MeshLambertMaterial({
      side: THREE.DoubleSide
    });
    loadTexture('./img/planets/saturnringcolor.jpg', ringMaterial, 0xb6a586);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.3, 30), ringMaterial);
    ring.name = 'Saturn ring';
    ring.rotation.x = DEGREES_90;
    sphere.add(ring);
  }

  if (definition.name === 'Uranus') {
    const ringMaterial = new THREE.MeshLambertMaterial({
      side: THREE.DoubleSide
    });
    loadTexture('./img/planets/uranusringcolour.jpg', ringMaterial, 0x8d999c);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.1, 31), ringMaterial);
    ring.name = 'Uranus ring';
    ring.rotation.x = DEGREES_90;
    axialPivot.add(ring);
  }

  orbitGuides.add(createOrbitGuide(definition.orbitRadius));
  return {
    ...definition,
    orbit,
    sphere,
    orbitRate: definition.orbitFactor * 1000 / BASE_DAYS_PER_SECOND,
    spinRate: 0.02
  };
});

scene.add(new THREE.AmbientLight(0x4b5a6b, 0.26));

const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
directionalLight.position.set(1, 1, 1);
scene.add(directionalLight);

let currentTime = TIMELINE_START;
let playing = false;
let speed = 1;
let previousFrameTimestamp = null;
let timeInputDirty = false;

function clampTime(value) {
  return Math.min(TIMELINE_END, Math.max(TIMELINE_START, value));
}

function formatTime(value) {
  return (Math.round(value * 100) / 100).toFixed(2);
}

function isTimeInputFocused() {
  return document.activeElement === timeInput && timeInputDirty;
}

function updateSimulation(time) {
  for (const planet of planets) {
    const orbitAngle = planet.phase + time * planet.orbitRate;
    planet.orbit.position.set(
      Math.cos(orbitAngle) * planet.orbitRadius,
      0,
      Math.sin(orbitAngle) * planet.orbitRadius
    );
    planet.sphere.rotation.x = planet.spinAxis === 'x' ? time * planet.spinRate : 0;
    planet.sphere.rotation.y = planet.spinAxis === 'y' ? time * planet.spinRate : 0;
    planet.sphere.rotation.z = 0;
  }
}

function updateRangeProgress() {
  const progress = (currentTime / TIMELINE_END) * 100;
  timelineSlider.style.setProperty('--range-progress', `${progress}%`);
}

function updatePlaybackInterface() {
  playbackStatus.dataset.state = playing ? 'playing' : 'paused';
  statusPillText.textContent = playing ? 'Playing' : 'Paused';
  playButton.setAttribute('aria-pressed', String(playing));
  playButton.setAttribute('aria-label', playing ? 'Pause timeline' : 'Play timeline');
  playLabel.textContent = playing ? 'Pause' : 'Play';
  playIcon.hidden = playing;
  pauseIcon.hidden = !playing;
}

function updateStatus() {
  const atEnd = currentTime === TIMELINE_END;
  statusText.textContent = playing
    ? `Playing at day ${formatTime(currentTime)}`
    : atEnd
      ? `Timeline complete · day ${formatTime(currentTime)}`
      : `Paused at day ${formatTime(currentTime)}`;
}

function applyTime(value, { synchronizeInput = true } = {}) {
  currentTime = clampTime(value);
  updateSimulation(currentTime);
  timelineSlider.value = currentTime.toFixed(2);
  timelineSlider.setAttribute('aria-valuetext', `Day ${formatTime(currentTime)} of ${TIMELINE_END}`);
  if (synchronizeInput && !isTimeInputFocused()) {
    timeInput.value = formatTime(currentTime);
  }
  updateRangeProgress();
  updateStatus();
}

function announce(message) {
  announcement.textContent = message;
}

function clearTimeError() {
  timeError.classList.remove('is-visible');
  timeErrorMessage.textContent = '';
  timeInput.setAttribute('aria-invalid', 'false');
}

function showTimeError(message) {
  timeErrorMessage.textContent = message;
  timeError.classList.add('is-visible');
  timeInput.setAttribute('aria-invalid', 'true');
  timeInput.value = formatTime(currentTime);
  timeInputDirty = false;
}

const numericPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function parseTimeEntry(rawValue) {
  const trimmedValue = rawValue.trim();
  if (!trimmedValue) {
    return { error: 'Enter a simulation day to continue.' };
  }
  if (!numericPattern.test(trimmedValue)) {
    return { error: 'Use a numeric value, such as 120 or 45.5.' };
  }
  const value = Number(trimmedValue);
  if (!Number.isFinite(value)) {
    return { error: 'Use a finite numeric value.' };
  }
  if (value < TIMELINE_START || value > TIMELINE_END) {
    return { error: 'Enter a day from 0 to 3650.' };
  }
  return { value };
}

function commitTimeInput() {
  const result = parseTimeEntry(timeInput.value);
  timeInputDirty = false;
  if (result.error) {
    showTimeError(result.error);
    announce(result.error);
    return;
  }
  clearTimeError();
  applyTime(result.value);
  announce(`Timeline moved to day ${formatTime(currentTime)}`);
}

function setPlaying(nextPlayingState) {
  playing = nextPlayingState;
  previousFrameTimestamp = null;
  updatePlaybackInterface();
  updateStatus();
}

function stepTimeline(direction) {
  setPlaying(false);
  clearTimeError();
  timeInputDirty = false;
  applyTime(currentTime + direction * STEP_SIZE);
}

function resetTimeline() {
  setPlaying(false);
  clearTimeError();
  timeInputDirty = false;
  speed = 1;
  speedInputs.forEach((input) => {
    input.checked = input.value === '1';
  });
  applyTime(TIMELINE_START);
  announce('Timeline reset. Playback paused at day zero.');
}

playButton.addEventListener('click', () => {
  if (playing) {
    setPlaying(false);
    announce(`Playback paused at day ${formatTime(currentTime)}`);
    return;
  }
  if (currentTime === TIMELINE_END) {
    applyTime(TIMELINE_START);
  }
  clearTimeError();
  timeInputDirty = false;
  setPlaying(true);
  announce('Timeline playing.');
});

stepBackButton.addEventListener('click', () => stepTimeline(-1));
stepForwardButton.addEventListener('click', () => stepTimeline(1));
resetButton.addEventListener('click', resetTimeline);

timelineSlider.addEventListener('input', () => {
  clearTimeError();
  applyTime(Number(timelineSlider.value));
});

timeInput.addEventListener('input', () => {
  timeInputDirty = true;
  if (timeError.classList.contains('is-visible') && !parseTimeEntry(timeInput.value).error) {
    clearTimeError();
  }
});
timeInput.addEventListener('change', commitTimeInput);
timeInput.addEventListener('blur', () => {
  timeInputDirty = false;
});
timeInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    commitTimeInput();
    if (!timeError.classList.contains('is-visible')) {
      timeInput.blur();
    }
  }
});

speedInputs.forEach((input) => {
  input.addEventListener('change', () => {
    if (input.checked) {
      speed = Number(input.value);
      announce(`Playback speed set to ${input.value} times.`);
    }
  });
});

window.addEventListener('resize', () => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
});

document.addEventListener('visibilitychange', () => {
  previousFrameTimestamp = null;
});

function animate(timestamp) {
  requestAnimationFrame(animate);
  controls.update();

  if (playing) {
    if (previousFrameTimestamp !== null) {
      const elapsedSeconds = Math.max(0, (timestamp - previousFrameTimestamp) / 1000);
      const nextTime = currentTime + elapsedSeconds * BASE_DAYS_PER_SECOND * speed;
      if (nextTime >= TIMELINE_END) {
        applyTime(TIMELINE_END);
        setPlaying(false);
        announce('Timeline complete. Playback stopped at day 3650.');
      } else {
        applyTime(nextTime);
      }
    }
    previousFrameTimestamp = timestamp;
  }

  renderer.render(scene, camera);
}

function getTransformSnapshot() {
  return planets.map((planet) => ({
    name: planet.name,
    position: planet.orbit.position.toArray(),
    rotation: planet.sphere.rotation.toArray().slice(0, 3)
  }));
}

window.solarTimeline = Object.freeze({
  seek(value) {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue) || numericValue < TIMELINE_START || numericValue > TIMELINE_END) {
      throw new RangeError(`Seek time must be a number from ${TIMELINE_START} to ${TIMELINE_END}.`);
    }
    clearTimeError();
    applyTime(numericValue);
  },
  getState() {
    return {
      time: currentTime,
      playing,
      speed,
      timelineStart: TIMELINE_START,
      timelineEnd: TIMELINE_END,
      camera: {
        position: camera.position.toArray(),
        target: controls.target.toArray()
      },
      planets: getTransformSnapshot()
    };
  }
});

updatePlaybackInterface();
applyTime(TIMELINE_START);
requestAnimationFrame(animate);
