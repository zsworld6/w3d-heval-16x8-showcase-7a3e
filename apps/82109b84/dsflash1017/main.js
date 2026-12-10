import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const END_TIME = 120;
const DEFAULT_SPEED = 1;
const STEP_SECONDS = 1;
const SPEEDS = [0.5, 1, 2, 4];

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x02040a);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.z = 7;
camera.position.y = 1;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('scene').appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.update();

window.addEventListener('resize', function () {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
});

function createRng(seed) {
  let state = seed >>> 0;
  return function () {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function createSkyTexture(seed) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const rng = createRng(seed);

  context.fillStyle = '#02040a';
  context.fillRect(0, 0, size, size);

  for (let i = 0; i < 5; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const radius = 70 + rng() * 170;
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    const blue = 40 + Math.floor(rng() * 45);
    gradient.addColorStop(0, 'rgba(45, 70, ' + blue + ', ' + (0.1 + rng() * 0.09).toFixed(3) + ')');
    gradient.addColorStop(1, 'rgba(2, 4, 10, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }

  for (let i = 0; i < 260; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const radius = 0.25 + Math.pow(rng(), 2.6) * 1.7;
    const alpha = 0.18 + rng() * 0.75;
    const tint = rng();
    const color = tint > 0.9 ? '190, 205, 255' : tint > 0.75 ? '255, 227, 190' : '247, 244, 235';
    context.fillStyle = 'rgba(' + color + ', ' + alpha.toFixed(3) + ')';
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }

  return canvasTexture(canvas);
}

const skyboxMaterials = [];
for (let i = 0; i < 6; i += 1) {
  skyboxMaterials.push(new THREE.MeshBasicMaterial({
    map: createSkyTexture(0x51f15e + i * 977),
    side: THREE.BackSide
  }));
}

const skybox = new THREE.Mesh(new THREE.BoxGeometry(400, 400, 400), skyboxMaterials);
scene.add(skybox);

const monolithMaterials = [];
for (let i = 0; i < 6; i += 1) {
  monolithMaterials.push(new THREE.MeshBasicMaterial({ color: 0x000000, wireframe: false }));
}

const monolith = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), monolithMaterials);
monolith.name = 'Monolith';
scene.add(monolith);

function createPlanetTexture(options) {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const rng = createRng(options.seed);
  const palette = options.palette;

  context.fillStyle = palette.base;
  context.fillRect(0, 0, width, height);

  if (options.style === 'rock') {
    for (let i = 0; i < 120; i += 1) {
      const x = rng() * width;
      const y = rng() * height;
      const radius = 2 + rng() * 18;
      context.fillStyle = 'rgba(' + palette.darkRgb + ', ' + (0.06 + rng() * 0.16).toFixed(3) + ')';
      context.beginPath();
      context.ellipse(x, y, radius, radius * (0.5 + rng() * 0.9), rng() * Math.PI, 0, Math.PI * 2);
      context.fill();
    }

    for (let i = 0; i < 34; i += 1) {
      const x = rng() * width;
      const y = 16 + rng() * (height - 32);
      const radius = 2 + rng() * 9;
      context.strokeStyle = 'rgba(' + palette.lightRgb + ', ' + (0.12 + rng() * 0.15).toFixed(3) + ')';
      context.lineWidth = 1 + rng() * 1.5;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.stroke();
    }
  }

  if (options.style === 'earth') {
    context.fillStyle = palette.base;
    context.fillRect(0, 0, width, height);

    for (let i = 0; i < 28; i += 1) {
      const x = rng() * width;
      const y = 26 + rng() * (height - 52);
      const radiusX = 12 + rng() * 48;
      const radiusY = 6 + rng() * 25;
      context.fillStyle = 'rgba(' + palette.landRgb + ', ' + (0.62 + rng() * 0.28).toFixed(3) + ')';
      context.beginPath();
      context.ellipse(x, y, radiusX, radiusY, rng() * Math.PI, 0, Math.PI * 2);
      context.fill();
    }

    const cap = context.createLinearGradient(0, 0, 0, height);
    cap.addColorStop(0, 'rgba(238, 247, 255, 0.9)');
    cap.addColorStop(0.1, 'rgba(238, 247, 255, 0)');
    cap.addColorStop(0.9, 'rgba(238, 247, 255, 0)');
    cap.addColorStop(1, 'rgba(238, 247, 255, 0.9)');
    context.fillStyle = cap;
    context.fillRect(0, 0, width, height);
  }

  if (options.style === 'bands' || options.style === 'ice' || options.style === 'jupiter') {
    const bandCount = options.style === 'ice' ? 9 : 18;
    for (let i = 0; i < bandCount; i += 1) {
      const y = (i / bandCount) * height + (rng() - 0.5) * 10;
      const bandHeight = 4 + rng() * (height / bandCount);
      context.fillStyle = 'rgba(' + (i % 3 === 0 ? palette.lightRgb : palette.darkRgb) + ', ' + (0.12 + rng() * 0.2).toFixed(3) + ')';
      context.fillRect(0, y, width, bandHeight);
    }

    for (let i = 0; i < 75; i += 1) {
      const x = rng() * width;
      const y = rng() * height;
      context.fillStyle = 'rgba(' + (rng() > 0.5 ? palette.lightRgb : palette.darkRgb) + ', ' + (0.04 + rng() * 0.09).toFixed(3) + ')';
      context.beginPath();
      context.ellipse(x, y, 5 + rng() * 30, 2 + rng() * 7, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  if (options.style === 'jupiter') {
    context.fillStyle = 'rgba(141, 67, 45, 0.72)';
    context.beginPath();
    context.ellipse(width * 0.67, height * 0.64, 42, 18, 0.08, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(236, 194, 151, 0.36)';
    context.lineWidth = 4;
    context.stroke();
  }

  for (let i = 0; i < 180; i += 1) {
    const x = rng() * width;
    const y = rng() * height;
    const alpha = 0.015 + rng() * 0.045;
    context.fillStyle = 'rgba(' + (rng() > 0.5 ? palette.lightRgb : palette.darkRgb) + ', ' + alpha.toFixed(3) + ')';
    context.fillRect(x, y, 1 + rng() * 3, 1 + rng() * 3);
  }

  return canvasTexture(canvas);
}

function createRingTexture(options) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const center = size / 2;
  const outer = center;
  const inner = center * options.innerRatio;
  const rng = createRng(options.seed);

  context.clearRect(0, 0, size, size);

  for (let radius = Math.ceil(inner); radius < outer; radius += 2) {
    const progress = (radius - inner) / (outer - inner);
    const wave = 0.34 + 0.3 * Math.sin(progress * Math.PI * 13 + options.phase) + 0.18 * rng();
    const alpha = Math.max(0.1, Math.min(0.82, wave));
    context.strokeStyle = 'rgba(' + options.rgb + ', ' + alpha.toFixed(3) + ')';
    context.lineWidth = 2.3;
    context.beginPath();
    context.arc(center, center, radius, 0, Math.PI * 2);
    context.stroke();
  }

  return canvasTexture(canvas);
}

const PLANET_DATA = [
  {
    name: 'Mercury',
    radius: 0.2,
    orbitRadius: 2,
    phase: 0.48,
    orbitSpeed: 0.43,
    spinPhase: 0.2,
    spinSpeed: 0.55,
    style: 'rock',
    seed: 101,
    palette: { base: '#8d8275', lightRgb: '198, 185, 166', darkRgb: '83, 76, 68' }
  },
  {
    name: 'Venus',
    radius: 0.4,
    orbitRadius: 4,
    phase: 2.36,
    orbitSpeed: 0.08,
    spinPhase: 1.7,
    spinSpeed: 0.2,
    style: 'cloud',
    seed: 202,
    palette: { base: '#d3a45e', lightRgb: '247, 218, 158', darkRgb: '156, 104, 54' }
  },
  {
    name: 'Earth',
    radius: 0.5,
    orbitRadius: 6,
    phase: -0.42,
    orbitSpeed: 0.06,
    spinPhase: 0.9,
    spinSpeed: 0.65,
    style: 'earth',
    seed: 303,
    palette: { base: '#174d8f', lightRgb: '238, 247, 255', darkRgb: '21, 49, 84', landRgb: '44, 126, 78' }
  },
  {
    name: 'Mars',
    radius: 0.35,
    orbitRadius: 8,
    phase: 3.55,
    orbitSpeed: 0.03,
    spinPhase: 0.35,
    spinSpeed: 0.6,
    style: 'rock',
    seed: 404,
    palette: { base: '#ad4b34', lightRgb: '230, 139, 91', darkRgb: '101, 42, 30' }
  },
  {
    name: 'Jupiter',
    radius: 1,
    orbitRadius: 12,
    phase: 1.12,
    orbitSpeed: 0.01,
    spinPhase: 0.6,
    spinSpeed: 1.15,
    style: 'jupiter',
    seed: 505,
    palette: { base: '#c6a47c', lightRgb: '240, 219, 184', darkRgb: '126, 86, 58' }
  },
  {
    name: 'Saturn',
    radius: 0.7,
    orbitRadius: 16,
    phase: 4.02,
    orbitSpeed: 0.009,
    spinPhase: 0.4,
    spinSpeed: 1,
    style: 'bands',
    seed: 606,
    palette: { base: '#cdb57e', lightRgb: '244, 225, 174', darkRgb: '151, 123, 72' },
    ring: {
      innerRadius: 0.9,
      outerRadius: 1.3,
      segments: 30,
      innerRatio: 0.9 / 1.3,
      rgb: '225, 203, 153',
      phase: 0.6,
      seed: 6061
    }
  },
  {
    name: 'Uranus',
    radius: 0.7,
    orbitRadius: 18,
    phase: 5.25,
    orbitSpeed: 0.007,
    spinPhase: 0.2,
    spinSpeed: 0.82,
    style: 'ice',
    seed: 707,
    palette: { base: '#82c7ce', lightRgb: '195, 241, 242', darkRgb: '74, 148, 160' },
    baseTilt: Math.PI / 2,
    ring: {
      innerRadius: 1,
      outerRadius: 1.1,
      segments: 31,
      innerRatio: 1 / 1.1,
      rgb: '173, 222, 226',
      phase: 1.8,
      seed: 7071
    }
  },
  {
    name: 'Neptune',
    radius: 0.7,
    orbitRadius: 20,
    phase: 2.82,
    orbitSpeed: 0.005,
    spinPhase: 1.1,
    spinSpeed: 0.72,
    style: 'ice',
    seed: 808,
    palette: { base: '#315bc4', lightRgb: '128, 162, 247', darkRgb: '29, 48, 111' }
  }
];

const planets = [];
const planetsByName = {};
const spinAxis = new THREE.Vector3(0, 1, 0);
const spinQuaternion = new THREE.Quaternion();

PLANET_DATA.forEach(function (definition) {
  const texture = createPlanetTexture(definition);
  const material = new THREE.MeshPhongMaterial({
    map: texture,
    shininess: definition.style === 'earth' ? 14 : 6,
    specular: 0x161616
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(definition.radius, 32, 32), material);
  mesh.name = definition.name;
  mesh.userData.planetName = definition.name;
  scene.add(mesh);

  const baseQuaternion = new THREE.Quaternion();
  if (definition.baseTilt) {
    baseQuaternion.setFromEuler(new THREE.Euler(0, 0, definition.baseTilt));
  }

  if (definition.ring) {
    const ring = definition.ring;
    const ringTexture = createRingTexture(ring);
    const ringMaterial = new THREE.MeshLambertMaterial({
      map: ringTexture,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(ring.innerRadius, ring.outerRadius, ring.segments),
      ringMaterial
    );
    ringMesh.name = definition.name + 'Ring';
    ringMesh.rotation.x = 90 * Math.PI / 180;
    mesh.add(ringMesh);
  }

  const planet = {
    name: definition.name,
    mesh: mesh,
    orbitRadius: definition.orbitRadius,
    phase: definition.phase,
    orbitSpeed: definition.orbitSpeed,
    spinPhase: definition.spinPhase,
    spinSpeed: definition.spinSpeed,
    baseQuaternion: baseQuaternion
  };

  planets.push(planet);
  planetsByName[definition.name] = planet;
});

const directionalLight = new THREE.DirectionalLight(0xFFFFFF, 1.5);
directionalLight.position.set(1, 1, 1);
scene.add(directionalLight);

let simTime = 0;
let isPlaying = false;
let speed = DEFAULT_SPEED;
let lastFrameTime = performance.now();
let timeInputDirty = false;
let timeInputRejected = false;

const playPauseButton = document.getElementById('playPause');
const stepBackButton = document.getElementById('stepBack');
const stepForwardButton = document.getElementById('stepForward');
const resetButton = document.getElementById('reset');
const timeInput = document.getElementById('timeInput');
const timeline = document.getElementById('timeline');
const speedSelect = document.getElementById('speedSelect');
const statusText = document.getElementById('statusText');
const timeError = document.getElementById('timeError');
const timeEnd = document.getElementById('timeEnd');

timeEnd.textContent = formatTime(END_TIME);
timeline.min = '0';
timeline.max = String(END_TIME);

function formatTime(value) {
  return Math.max(0, Math.min(END_TIME, value)).toFixed(2);
}

function clampTime(value) {
  return Math.max(0, Math.min(END_TIME, value));
}

function parseTimeString(rawValue) {
  if (typeof rawValue !== 'string') {
    return null;
  }

  const trimmed = rawValue.trim();
  if (trimmed === '' || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) {
    return null;
  }

  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0 || value > END_TIME) {
    return null;
  }

  return value;
}

function setError(message) {
  timeError.textContent = message;
  timeInput.setAttribute('aria-invalid', 'true');
}

function clearError() {
  timeError.textContent = '';
  timeInput.removeAttribute('aria-invalid');
  timeInputRejected = false;
}

function applyTransforms(time) {
  for (let i = 0; i < planets.length; i += 1) {
    const planet = planets[i];
    const angle = planet.phase + planet.orbitSpeed * time;
    planet.mesh.position.set(
      Math.cos(angle) * planet.orbitRadius,
      0,
      Math.sin(angle) * planet.orbitRadius
    );

    spinQuaternion.setFromAxisAngle(spinAxis, planet.spinPhase + planet.spinSpeed * time);
    planet.mesh.quaternion.copy(planet.baseQuaternion).multiply(spinQuaternion);
  }
}

function syncUi(forceTimeInput) {
  const isInputActive = document.activeElement === timeInput;
  if (forceTimeInput || !isInputActive || !timeInputDirty) {
    timeInput.value = formatTime(simTime);
  }

  timeline.value = String(clampTime(simTime));
  speedSelect.value = String(speed);

  playPauseButton.textContent = isPlaying ? 'Pause' : 'Play';
  playPauseButton.setAttribute('aria-pressed', String(isPlaying));
  playPauseButton.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');

  if (isPlaying) {
    statusText.textContent = 'Playing at ' + speed + '× · ' + formatTime(simTime) + ' s';
  } else if (simTime >= END_TIME) {
    statusText.textContent = 'Paused at end';
  } else if (simTime <= 0) {
    statusText.textContent = 'Paused at start';
  } else {
    statusText.textContent = 'Paused at ' + formatTime(simTime) + ' s';
  }
}

function seekTo(value) {
  const next = clampTime(Number(value));
  if (!Number.isFinite(next)) {
    return;
  }

  simTime = next;
  if (simTime >= END_TIME) {
    isPlaying = false;
  }
  applyTransforms(simTime);
  syncUi(false);
}

function setPlaying(nextPlaying) {
  if (nextPlaying) {
    if (simTime >= END_TIME) {
      simTime = 0;
      applyTransforms(simTime);
    }
    isPlaying = true;
    lastFrameTime = performance.now();
  } else {
    isPlaying = false;
  }
  syncUi(false);
}

function stepBy(direction) {
  isPlaying = false;
  simTime = clampTime(simTime + direction * STEP_SECONDS);
  applyTransforms(simTime);
  clearError();
  syncUi(true);
}

function resetTimeline() {
  isPlaying = false;
  speed = DEFAULT_SPEED;
  simTime = 0;
  lastFrameTime = performance.now();
  timeInputDirty = false;
  applyTransforms(simTime);
  clearError();
  syncUi(true);
}

function commitTimeInput() {
  if (timeInputRejected) {
    return;
  }

  const parsed = parseTimeString(timeInput.value);
  if (parsed === null) {
    timeInputDirty = false;
    timeInputRejected = true;
    timeInput.value = formatTime(simTime);
    setError('Enter a number from 0.00 to ' + formatTime(END_TIME) + ' seconds.');
    return;
  }

  clearError();
  seekTo(parsed);
  timeInputDirty = false;
  timeInput.value = formatTime(simTime);
}

playPauseButton.addEventListener('click', function () {
  setPlaying(!isPlaying);
});

stepBackButton.addEventListener('click', function () {
  stepBy(-1);
});

stepForwardButton.addEventListener('click', function () {
  stepBy(1);
});

resetButton.addEventListener('click', function () {
  resetTimeline();
});

timeline.addEventListener('input', function () {
  const parsed = parseTimeString(timeline.value);
  if (parsed !== null) {
    clearError();
    seekTo(parsed);
  }
});

timeInput.addEventListener('input', function () {
  timeInputRejected = false;
  const parsed = parseTimeString(timeInput.value);
  if (parsed === null) {
    timeInputDirty = false;
    timeInputRejected = true;
    timeInput.value = formatTime(simTime);
    setError('Enter a number from 0.00 to ' + formatTime(END_TIME) + ' seconds.');
    return;
  }

  timeInputDirty = true;
  clearError();
  seekTo(parsed);
});

timeInput.addEventListener('change', commitTimeInput);
timeInput.addEventListener('blur', commitTimeInput);
timeInput.addEventListener('keydown', function (event) {
  if (event.key === 'Enter') {
    event.preventDefault();
    commitTimeInput();
  }
});

speedSelect.addEventListener('change', function () {
  const nextSpeed = Number(speedSelect.value);
  if (SPEEDS.indexOf(nextSpeed) !== -1) {
    speed = nextSpeed;
    syncUi(false);
  }
});

function animate(now) {
  requestAnimationFrame(animate);

  const elapsed = Math.min(Math.max(0, now - lastFrameTime) / 1000, 0.25);
  lastFrameTime = now;

  if (isPlaying) {
    let next = simTime + elapsed * speed;
    if (next >= END_TIME) {
      next = END_TIME;
      isPlaying = false;
    }
    simTime = next;
    applyTransforms(simTime);
    syncUi(false);
  }

  controls.update();
  renderer.render(scene, camera);
}

applyTransforms(simTime);
syncUi(true);
requestAnimationFrame(animate);

function readState() {
  return {
    time: simTime,
    isPlaying: isPlaying,
    speed: speed,
    endTime: END_TIME,
    stepSeconds: STEP_SECONDS,
    error: timeError.textContent
  };
}

function readTransforms() {
  const transforms = {};
  for (let i = 0; i < planets.length; i += 1) {
    const planet = planets[i];
    transforms[planet.name] = {
      position: planet.mesh.position.toArray(),
      quaternion: planet.mesh.quaternion.toArray()
    };
  }
  return transforms;
}

window.__solarSystem = {
  scene: scene,
  camera: camera,
  renderer: renderer,
  controls: controls,
  planets: planetsByName,
  getState: readState,
  getTransforms: readTransforms,
  seek: function (value) {
    const parsed = parseTimeString(String(value));
    if (parsed === null) {
      return readState();
    }
    isPlaying = false;
    seekTo(parsed);
    return readState();
  },
  play: function () {
    setPlaying(true);
    return readState();
  },
  pause: function () {
    setPlaying(false);
    return readState();
  },
  stepBack: function () {
    stepBy(-1);
    return readState();
  },
  stepForward: function () {
    stepBy(1);
    return readState();
  },
  reset: function () {
    resetTimeline();
    return readState();
  }
};
