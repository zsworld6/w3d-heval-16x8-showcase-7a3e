import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DURATION = 120;
const STEP_SIZE = 0.5;
const DEFAULT_SPEED = 1;
const TEXTURE_ROOT = './source/img/planets/';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070b12);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 1, 7);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
document.querySelector('#scene-container').appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.rotateSpeed = 0.45;
controls.zoomSpeed = 0.7;
controls.minDistance = 2.5;
controls.maxDistance = 65;
controls.target.set(0, 0, 0);
controls.update();

window.addEventListener('resize', () => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
});

const textureLoader = new THREE.TextureLoader();
function loadPlanetTexture(filename) {
  const texture = textureLoader.load(`${TEXTURE_ROOT}${filename}`);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const skyboxLoader = new THREE.CubeTextureLoader();
skyboxLoader.setPath('./source/img/dispair ridge/').load([
  'dispair-ridge_right.png',
  'dispair-ridge_left.png',
  'dispair-ridge_up.png',
  'dispair-ridge_down.png',
  'dispair-ridge_front.png',
  'dispair-ridge_back.png',
], (texture) => {
  texture.colorSpace = THREE.SRGBColorSpace;
  scene.background = texture;
});

function createStarfield() {
  let seed = 82109;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const positions = [];
  const colors = [];
  const starColor = new THREE.Color();
  for (let index = 0; index < 1500; index += 1) {
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    const radius = 75 + random() * 170;
    positions.push(
      radius * Math.sin(phi) * Math.cos(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.sin(theta),
    );
    const brightness = 0.35 + random() * 0.65;
    starColor.setHSL(0.52 + random() * 0.12, 0.18 + random() * 0.25, brightness);
    colors.push(starColor.r, starColor.g, starColor.b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({ size: 0.42, vertexColors: true, transparent: true, opacity: 0.78, sizeAttenuation: true, depthWrite: false });
  const stars = new THREE.Points(geometry, material);
  stars.name = 'Procedural starfield';
  scene.add(stars);
}
createStarfield();

const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
directionalLight.position.set(1, 1, 1);
scene.add(directionalLight);
scene.add(new THREE.AmbientLight(0x7893a6, 0.28));

const monolith = new THREE.Mesh(
  new THREE.BoxGeometry(1, 2, 1),
  new THREE.MeshBasicMaterial({ color: 0x000000 }),
);
monolith.name = 'Monolith';
scene.add(monolith);
const monolithEdges = new THREE.LineSegments(
  new THREE.EdgesGeometry(monolith.geometry),
  new THREE.LineBasicMaterial({ color: 0x5e8e89, transparent: true, opacity: 0.42 }),
);
monolith.add(monolithEdges);

const orbitGroup = new THREE.Group();
orbitGroup.name = 'Illustrative circular orbit paths';
scene.add(orbitGroup);

function addOrbitPath(radius) {
  const points = [];
  for (let index = 0; index <= 160; index += 1) {
    const angle = (index / 160) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(angle) * radius, -0.025, Math.sin(angle) * radius));
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.LineLoop(geometry, new THREE.LineBasicMaterial({ color: 0x38545e, transparent: true, opacity: radius < 9 ? 0.32 : 0.2 }));
  orbitGroup.add(line);
}

const planetDefinitions = [
  { name: 'Mercury', key: 'mercury', radius: 0.2, orbitRadius: 2, texture: 'mercurymap.jpg', orbitalRate: 4.3, spinRate: 0.18, phase: 0.55, spinAxis: 'y' },
  { name: 'Venus', key: 'venus', radius: 0.4, orbitRadius: 4, texture: 'venusmap.jpg', orbitalRate: 0.8, spinRate: -0.08, phase: 2.15, spinAxis: 'x' },
  { name: 'Earth', key: 'earth', radius: 0.5, orbitRadius: 6, texture: 'earthmap.jpg', orbitalRate: 0.6, spinRate: 0.42, phase: 4.35, spinAxis: 'y' },
  { name: 'Mars', key: 'mars', radius: 0.35, orbitRadius: 8, texture: 'marsmap1k.jpg', orbitalRate: 0.3, spinRate: 0.4, phase: 5.65, spinAxis: 'y' },
  { name: 'Jupiter', key: 'jupiter', radius: 1, orbitRadius: 12, texture: 'jupitermap.jpg', orbitalRate: 0.1, spinRate: 0.85, phase: 4.85, spinAxis: 'y' },
  { name: 'Saturn', key: 'saturn', radius: 0.7, orbitRadius: 16, texture: 'saturnmap.jpg', orbitalRate: 0.09, spinRate: 0.78, phase: 4.15, spinAxis: 'y' },
  { name: 'Uranus', key: 'uranus', radius: 0.7, orbitRadius: 18, texture: 'uranusmap.jpg', orbitalRate: 0.07, spinRate: 0.5, phase: 5.05, spinAxis: 'y' },
  { name: 'Neptune', key: 'neptune', radius: 0.7, orbitRadius: 20, texture: 'neptunemap.jpg', orbitalRate: 0.05, spinRate: 0.55, phase: 5.85, spinAxis: 'y' },
];

const planets = {};
for (const definition of planetDefinitions) {
  addOrbitPath(definition.orbitRadius);
  const material = new THREE.MeshPhongMaterial({
    map: loadPlanetTexture(definition.texture),
    color: 0xffffff,
    shininess: definition.key === 'earth' ? 18 : 8,
    specular: 0x18242a,
  });
  const planet = new THREE.Mesh(new THREE.SphereGeometry(definition.radius, 32, 32), material);
  planet.name = definition.name;
  planet.userData.orbitRadius = definition.orbitRadius;
  planet.userData.orbitalRate = definition.orbitalRate;
  planet.userData.spinRate = definition.spinRate;
  planet.userData.phase = definition.phase;
  scene.add(planet);
  planets[definition.key] = planet;
  definition.mesh = planet;
}

const saturnRing = new THREE.Mesh(
  new THREE.RingGeometry(0.9, 1.3, 30),
  new THREE.MeshLambertMaterial({ map: loadPlanetTexture('saturnringcolor.jpg'), side: THREE.DoubleSide, transparent: true, opacity: 0.88 }),
);
saturnRing.name = 'Saturn rings';
saturnRing.rotation.x = Math.PI / 2;
planets.saturn.add(saturnRing);

const uranusRing = new THREE.Mesh(
  new THREE.RingGeometry(1, 1.1, 31),
  new THREE.MeshLambertMaterial({ map: loadPlanetTexture('uranusringcolour.jpg'), side: THREE.DoubleSide, transparent: true, opacity: 0.8 }),
);
uranusRing.name = 'Uranus rings';
uranusRing.rotation.x = Math.PI / 2;
planets.uranus.add(uranusRing);
planets.uranus.rotation.z = Math.PI / 2;

const timelineSlider = document.querySelector('#timeline-slider');
const timeInput = document.querySelector('#time-input');
const timeError = document.querySelector('#time-error');
const playButton = document.querySelector('#play-button');
const playLabel = document.querySelector('#play-label');
const playbackStatus = document.querySelector('#playback-status');
const statusDot = document.querySelector('#status-dot');
const timelineState = document.querySelector('#timeline-state');
const speedSelect = document.querySelector('#speed-select');

let simulationTime = 0;
let playbackSpeed = DEFAULT_SPEED;
let isPlaying = false;
let lastFrameTimestamp = null;
let lastValidDisplay = '0.0';
let isTimeInputEditing = false;

function clampTime(value) {
  return Math.min(DURATION, Math.max(0, value));
}

function quantizeTime(value) {
  return Math.round(clampTime(value) * 1000000) / 1000000;
}

function formatTime(value) {
  return value.toFixed(1);
}

function formatClock(value) {
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

function updateTimelineReadout(updateInput = true) {
  const display = formatTime(simulationTime);
  if (updateInput && !isTimeInputEditing) {
    timeInput.value = display;
    lastValidDisplay = display;
  }
  timelineSlider.value = String(simulationTime);
  timelineSlider.style.setProperty('--progress', `${(simulationTime / DURATION) * 100}%`);
  timelineSlider.setAttribute('aria-valuetext', `${display} seconds of ${DURATION} seconds`);
  if (simulationTime <= 0) {
    timelineState.textContent = 'AT THE BEGINNING';
  } else if (simulationTime >= DURATION) {
    timelineState.textContent = 'TIMELINE COMPLETE';
  } else {
    timelineState.textContent = `${formatClock(simulationTime)} ELAPSED`;
  }
}

function applyTimeline(time) {
  for (const definition of planetDefinitions) {
    const planet = definition.mesh;
    const angle = definition.phase + time * definition.orbitalRate;
    planet.position.set(
      Math.cos(angle) * definition.orbitRadius,
      0,
      Math.sin(angle) * definition.orbitRadius,
    );
    planet.rotation.x = definition.spinAxis === 'x' ? time * definition.spinRate : 0;
    planet.rotation.y = definition.spinAxis === 'y' ? time * definition.spinRate : 0;
  }
  saturnRing.rotation.x = Math.PI / 2;
  uranusRing.rotation.x = Math.PI / 2;
  planets.uranus.rotation.z = Math.PI / 2;
}

function clearTimeError() {
  timeError.textContent = '';
  timeInput.removeAttribute('aria-invalid');
}

function showTimeError(message) {
  timeError.textContent = message;
  timeInput.setAttribute('aria-invalid', 'true');
}

function updatePlaybackUI() {
  playButton.classList.toggle('is-playing', isPlaying);
  playButton.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
  playButton.title = isPlaying ? 'Pause timeline' : 'Play timeline';
  playLabel.textContent = isPlaying ? 'Pause' : 'Play';
  playbackStatus.textContent = isPlaying ? 'PLAYING' : 'PAUSED';
  statusDot.classList.toggle('is-playing', isPlaying);
}

function pause() {
  isPlaying = false;
  lastFrameTimestamp = null;
  updatePlaybackUI();
}

function seek(value, updateInput = true, clearError = true) {
  simulationTime = quantizeTime(value);
  applyTimeline(simulationTime);
  updateTimelineReadout(updateInput);
  if (clearError) clearTimeError();
  if (simulationTime >= DURATION && isPlaying) pause();
}

function parseTimeEntry(rawValue) {
  const value = rawValue.trim();
  if (!value) return { valid: false, message: 'Enter a time between 0.0 and 120.0 seconds.' };
  let seconds;
  if (/^\d+(?:\.\d*)?$/.test(value) || /^\.\d+$/.test(value)) {
    seconds = Number(value);
  } else {
    const clockMatch = value.match(/^(\d+):([0-5]?\d(?:\.\d*)?)$/);
    if (!clockMatch) return { valid: false, message: 'Use seconds (for example, 24.5) or mm:ss.' };
    seconds = Number(clockMatch[1]) * 60 + Number(clockMatch[2]);
  }
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > DURATION) {
    return { valid: false, message: 'Time must be between 0.0 and 120.0 seconds.' };
  }
  return { valid: true, seconds };
}

function commitTimeEntry() {
  const result = parseTimeEntry(timeInput.value);
  if (!result.valid) {
    timeInput.value = lastValidDisplay;
    showTimeError(result.message);
    return false;
  }
  seek(result.seconds);
  timeInput.value = formatTime(simulationTime);
  lastValidDisplay = timeInput.value;
  return true;
}

function togglePlayback() {
  if (isPlaying) {
    pause();
    return;
  }
  if (simulationTime >= DURATION) seek(0);
  isPlaying = true;
  lastFrameTimestamp = null;
  updatePlaybackUI();
}

function step(direction) {
  pause();
  seek(simulationTime + direction * STEP_SIZE);
}

playButton.addEventListener('click', togglePlayback);
document.querySelector('#step-back-button').addEventListener('click', () => step(-1));
document.querySelector('#step-forward-button').addEventListener('click', () => step(1));
document.querySelector('#reset-button').addEventListener('click', () => {
  pause();
  playbackSpeed = DEFAULT_SPEED;
  speedSelect.value = String(DEFAULT_SPEED);
  seek(0);
  clearTimeError();
});

timelineSlider.addEventListener('input', () => {
  seek(Number(timelineSlider.value));
});

timeInput.addEventListener('change', commitTimeEntry);
timeInput.addEventListener('focus', () => {
  isTimeInputEditing = true;
});
timeInput.addEventListener('blur', () => {
  isTimeInputEditing = false;
  if (!timeError.textContent) {
    timeInput.value = formatTime(simulationTime);
    lastValidDisplay = timeInput.value;
  }
});
timeInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    commitTimeEntry();
    timeInput.blur();
  }
  if (event.key === 'Escape') {
    timeInput.value = lastValidDisplay;
    clearTimeError();
    timeInput.blur();
  }
});
timeInput.addEventListener('input', () => {
  const result = parseTimeEntry(timeInput.value);
  if (result.valid) {
    seek(result.seconds, false);
    lastValidDisplay = timeInput.value;
  }
});

speedSelect.addEventListener('change', () => {
  const selectedSpeed = Number(speedSelect.value);
  if (Number.isFinite(selectedSpeed) && selectedSpeed > 0) playbackSpeed = selectedSpeed;
});

window.addEventListener('keydown', (event) => {
  const activeElement = document.activeElement;
  const isEditing = activeElement && (activeElement.tagName === 'INPUT' || activeElement.tagName === 'SELECT' || activeElement.isContentEditable);
  if (isEditing) return;
  if (event.code === 'Space') {
    event.preventDefault();
    togglePlayback();
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    step(-1);
  } else if (event.key === 'ArrowRight') {
    event.preventDefault();
    step(1);
  }
});

function animate(timestamp) {
  requestAnimationFrame(animate);
  const delta = lastFrameTimestamp === null ? 0 : Math.min((timestamp - lastFrameTimestamp) / 1000, 0.25);
  lastFrameTimestamp = timestamp;
  if (isPlaying) {
    const nextTime = simulationTime + delta * playbackSpeed;
    if (nextTime >= DURATION) {
      seek(DURATION, true, false);
      pause();
    } else {
      seek(nextTime, true, false);
    }
  }
  controls.update();
  renderer.render(scene, camera);
}

applyTimeline(0);
updateTimelineReadout();
updatePlaybackUI();
requestAnimationFrame(animate);

window.orrery = {
  scene,
  camera,
  renderer,
  controls,
  planets,
  monolith,
  saturnRing,
  uranusRing,
  get time() { return simulationTime; },
  get duration() { return DURATION; },
  get stepSize() { return STEP_SIZE; },
  get playing() { return isPlaying; },
  get speed() { return playbackSpeed; },
  seek: (value) => {
    if (Number.isFinite(value)) seek(value);
  },
};

Object.assign(window, {
  scene,
  camera,
  renderer,
  controls,
  planets,
  monolith,
  saturnRing,
  uranusRing,
  mercury: planets.mercury,
  venus: planets.venus,
  earth: planets.earth,
  mars: planets.mars,
  jupiter: planets.jupiter,
  saturn: planets.saturn,
  uranus: planets.uranus,
  neptune: planets.neptune,
});
