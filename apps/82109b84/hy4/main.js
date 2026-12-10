import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const TIMELINE = Object.freeze({ start: 0, end: 100, step: 1, defaultSpeed: 1 });
const state = { time: TIMELINE.start, playing: false, speed: TIMELINE.defaultSpeed };

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x02040c);
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.domElement.id = 'scene-canvas';
document.body.appendChild(renderer.domElement);

window.addEventListener('resize', function () {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
});

const controls = new OrbitControls(camera, renderer.domElement);

function seededRandom(seed) {
  let value = seed >>> 0;
  return function () {
    value = (value + 0x6d2b79f5) >>> 0;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvasTexture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function makeSkyTexture(faceIndex) {
  return makeCanvasTexture(512, 512, (context, width, height) => {
    const random = seededRandom(0x5eed + faceIndex * 7919);
    const background = context.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, '#050a1b');
    background.addColorStop(0.55, '#090c20');
    background.addColorStop(1, '#020510');
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);

    for (let cloud = 0; cloud < 4; cloud++) {
      const centerX = random() * width;
      const centerY = random() * height;
      const radius = 80 + random() * 170;
      const glow = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius);
      const tint = cloud % 2 === 0 ? '87, 105, 190' : '120, 70, 145';
      glow.addColorStop(0, `rgba(${tint}, 0.13)`);
      glow.addColorStop(0.5, `rgba(${tint}, 0.045)`);
      glow.addColorStop(1, `rgba(${tint}, 0)`);
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
    }

    context.globalCompositeOperation = 'lighter';
    for (let star = 0; star < 620; star++) {
      const x = random() * width;
      const y = random() * height;
      const radius = 0.25 + random() * (star % 37 === 0 ? 1.5 : 0.8);
      const alpha = 0.25 + random() * 0.7;
      context.fillStyle = `rgba(${205 + Math.floor(random() * 50)}, ${220 + Math.floor(random() * 35)}, 255, ${alpha})`;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }
    context.globalCompositeOperation = 'source-over';
  });
}

function makePlanetTexture(style) {
  return makeCanvasTexture(512, 256, (context, width, height) => {
    const random = seededRandom(style.seed);
    const base = context.createLinearGradient(0, 0, 0, height);
    base.addColorStop(0, style.shades[1]);
    base.addColorStop(0.5, style.shades[0]);
    base.addColorStop(1, style.shades[1]);
    context.fillStyle = base;
    context.fillRect(0, 0, width, height);

    for (let band = 0; band < style.bands; band++) {
      const y = ((band + random() * 0.4) / style.bands) * height;
      const bandHeight = ((0.35 + random() * 0.8) / style.bands) * height;
      context.globalAlpha = 0.1 + random() * 0.24;
      context.fillStyle = style.shades[2 + (band % (style.shades.length - 2))];
      context.fillRect(0, y, width, bandHeight);
      if (random() > 0.6) {
        context.globalAlpha *= 0.75;
        context.strokeStyle = style.shades[style.shades.length - 1];
        context.lineWidth = 1 + random() * 2;
        context.beginPath();
        for (let x = 0; x <= width; x += 16) {
          const wobble = Math.sin(x * 0.035 + band) * 2.5;
          if (x === 0) context.moveTo(x, y + bandHeight * 0.5 + wobble);
          else context.lineTo(x, y + bandHeight * 0.5 + wobble);
        }
        context.stroke();
      }
    }

    for (let speckle = 0; speckle < style.speckles; speckle++) {
      const x = random() * width;
      const y = random() * height;
      const size = (0.3 + random()) * style.speckleScale * height;
      context.globalAlpha = 0.08 + random() * 0.28;
      context.fillStyle = random() > 0.5 ? style.speckleColor : style.shades[2];
      context.beginPath();
      context.ellipse(x, y, size * (0.7 + random()), size * (0.35 + random() * 0.7), random() * Math.PI, 0, Math.PI * 2);
      context.fill();
    }

    context.globalAlpha = 1;
    if (style.storm) {
      const stormX = style.storm.x * width;
      const stormY = style.storm.y * height;
      const storm = context.createRadialGradient(stormX, stormY, 2, stormX, stormY, style.storm.radius * height);
      storm.addColorStop(0, style.storm.color);
      storm.addColorStop(1, 'rgba(150, 70, 45, 0)');
      context.fillStyle = storm;
      context.beginPath();
      context.ellipse(stormX, stormY, style.storm.radius * height, style.storm.radius * height * 0.48, 0, 0, Math.PI * 2);
      context.fill();
    }
  });
}

function makeRingTexture(innerRatio, seed, palette, gap) {
  return makeCanvasTexture(256, 256, (context, width) => {
    const random = seededRandom(seed);
    const center = width / 2;
    const inner = center * innerRatio;
    context.clearRect(0, 0, width, width);
    for (let radius = center; radius >= inner; radius -= 1) {
      const fraction = (radius - inner) / (center - inner);
      let alpha = 0.48 + 0.3 * Math.sin(fraction * 41) + 0.16 * random();
      if (gap !== undefined && Math.abs(fraction - gap) < 0.035) alpha *= 0.08;
      context.globalAlpha = Math.max(0.03, Math.min(0.95, alpha));
      context.strokeStyle = palette[Math.floor(fraction * 17) % palette.length];
      context.lineWidth = 1.15;
      context.beginPath();
      context.arc(center, center, radius, 0, Math.PI * 2);
      context.stroke();
    }
    context.globalAlpha = 1;
  });
}

const skyMaterials = Array.from({ length: 6 }, (_, index) => new THREE.MeshBasicMaterial({
  map: makeSkyTexture(index),
  side: THREE.DoubleSide
}));
const skybox = new THREE.Mesh(new THREE.BoxGeometry(400, 400, 400), skyMaterials);
skybox.name = 'skybox';
scene.add(skybox);

const monolithMaterials = Array.from({ length: 6 }, () => new THREE.MeshBasicMaterial({ color: 0x000000, wireframe: false }));
const monolith = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), monolithMaterials);
monolith.name = 'monolith';
scene.add(monolith);

const PLANET_SPECS = [
  {
    name: 'mercury', sphereRadius: 0.2, orbitRadius: 2, orbitRate: 4.3, spinRate: 0.55, phase: 4.35,
    style: { seed: 101, shades: ['#968d82', '#514d48', '#c9bfae', '#736c63'], bands: 14, speckles: 260, speckleColor: '#373431', speckleScale: 0.02 }
  },
  {
    name: 'venus', sphereRadius: 0.4, orbitRadius: 4, orbitRate: 0.8, spinRate: 0.34, phase: 5.32, spinAxis: 'x',
    style: { seed: 202, shades: ['#d6b878', '#92744b', '#f1dba6', '#b99862'], bands: 22, speckles: 140, speckleColor: '#fff0c0', speckleScale: 0.025 }
  },
  {
    name: 'earth', sphereRadius: 0.5, orbitRadius: 6, orbitRate: 0.6, spinRate: 0.62, phase: 3.95,
    style: { seed: 303, shades: ['#2b6fad', '#123d72', '#5aa77d', '#d9e8f2'], bands: 9, speckles: 260, speckleColor: '#68b27c', speckleScale: 0.045 }
  },
  {
    name: 'mars', sphereRadius: 0.35, orbitRadius: 8, orbitRate: 0.3, spinRate: 0.58, phase: 5.65,
    style: { seed: 404, shades: ['#b95e3c', '#6f3527', '#e09263', '#8c4934'], bands: 13, speckles: 230, speckleColor: '#5b2b22', speckleScale: 0.03 }
  },
  {
    name: 'jupiter', sphereRadius: 1, orbitRadius: 12, orbitRate: 0.1, spinRate: 0.8, phase: 4.75,
    style: {
      seed: 505, shades: ['#c9a074', '#8c6548', '#f0d5ac', '#a06c4d', '#e0b98e'], bands: 30, speckles: 120,
      speckleColor: '#f5e2c1', speckleScale: 0.016, storm: { x: 0.7, y: 0.62, radius: 0.07, color: 'rgba(190, 85, 62, 0.95)' }
    }
  },
  {
    name: 'saturn', sphereRadius: 0.7, orbitRadius: 16, orbitRate: 0.09, spinRate: 0.72, phase: 3.55,
    style: { seed: 606, shades: ['#d6bd8c', '#927b56', '#f2dfb4', '#b79e70'], bands: 24, speckles: 90, speckleColor: '#fff0cc', speckleScale: 0.014 }
  },
  {
    name: 'uranus', sphereRadius: 0.7, orbitRadius: 18, orbitRate: 0.07, spinRate: 0.4, phase: 5.05, tilt: Math.PI / 2,
    style: { seed: 707, shades: ['#79c8cf', '#3f8b9c', '#b3e7e8', '#67afbd'], bands: 11, speckles: 70, speckleColor: '#d7f6f7', speckleScale: 0.012 }
  },
  {
    name: 'neptune', sphereRadius: 0.7, orbitRadius: 20, orbitRate: 0.05, spinRate: 0.68, phase: 4.15,
    style: { seed: 808, shades: ['#3867c2', '#1d367c', '#6f9be4', '#2b4da1'], bands: 15, speckles: 100, speckleColor: '#a9caff', speckleScale: 0.018 }
  }
];

const bodies = PLANET_SPECS.map((spec) => {
  const geometry = new THREE.SphereGeometry(spec.sphereRadius, 32, 32);
  const material = new THREE.MeshPhongMaterial({ map: makePlanetTexture(spec.style), shininess: 14 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = spec.name;
  mesh.userData = {
    orbitRadius: spec.orbitRadius,
    orbitRate: spec.orbitRate,
    spinRate: spec.spinRate,
    phase: spec.phase,
    spinAxis: spec.spinAxis || 'y',
    tilt: spec.tilt || 0
  };
  scene.add(mesh);
  return { ...spec, mesh };
});

const planetMeshes = Object.fromEntries(bodies.map((body) => [body.name, body.mesh]));
const saturn = planetMeshes.saturn;
const uranus = planetMeshes.uranus;
const saturnRing = new THREE.Mesh(
  new THREE.RingGeometry(0.9, 1.3, 30),
  new THREE.MeshLambertMaterial({
    map: makeRingTexture(0.9 / 1.3, 909, ['#d8c49b', '#9e8767', '#efdcb6', '#6f604b'], 0.62),
    side: THREE.DoubleSide,
    transparent: true
  })
);
saturnRing.name = 'saturnRing';
saturn.add(saturnRing);
saturnRing.rotation.x = 90 * Math.PI / 180;

const uranusRing = new THREE.Mesh(
  new THREE.RingGeometry(1, 1.1, 31),
  new THREE.MeshLambertMaterial({
    map: makeRingTexture(1 / 1.1, 1010, ['#a9dce2', '#6fa7b5', '#d5f0f1'], 0.45),
    side: THREE.DoubleSide,
    transparent: true
  })
);
uranusRing.name = 'uranusRing';
uranus.add(uranusRing);
uranusRing.rotation.x = 90 * Math.PI / 180;
uranus.rotation.z = 90 * Math.PI / 180;

const orbitGuideMaterial = new THREE.LineBasicMaterial({ color: 0x36517e, transparent: true, opacity: 0.3, depthWrite: false });
for (const body of bodies) {
  const points = [];
  for (let index = 0; index < 128; index++) {
    const angle = (index / 128) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(angle) * body.orbitRadius, 0, Math.sin(angle) * body.orbitRadius));
  }
  const guide = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), orbitGuideMaterial);
  guide.name = `${body.name}Orbit`;
  scene.add(guide);
}

camera.position.z = 7;
camera.position.y = 1;

const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
directionalLight.position.set(1, 1, 1);
scene.add(directionalLight);

const ui = {
  panel: document.getElementById('timeline-panel'),
  playPause: document.getElementById('play-pause'),
  stepBack: document.getElementById('step-back'),
  stepForward: document.getElementById('step-forward'),
  reset: document.getElementById('reset'),
  timeInput: document.getElementById('time-input'),
  timeError: document.getElementById('time-error'),
  timeline: document.getElementById('timeline'),
  speed: document.getElementById('speed'),
  status: document.getElementById('playback-status'),
  timeReadout: document.getElementById('time-readout'),
  speedReadout: document.getElementById('speed-readout'),
  speedPresets: Array.from(document.querySelectorAll('#speed-presets input[name="speed"]'))
};
const SPEED_VALUES = Array.from(ui.speed.options, (option) => Number(option.value));
let lastValidDisplay = '0.00';
let editBaseline = null;
let pendingRejection = false;
let lastFrameTime = null;

function clampTime(value) {
  return Math.min(TIMELINE.end, Math.max(TIMELINE.start, value));
}

function formatTime(value) {
  return value.toFixed(2);
}

function applySimulationTime(time) {
  for (const body of bodies) {
    const angle = body.phase + body.orbitRate * time;
    body.mesh.position.set(Math.cos(angle) * body.orbitRadius, 0, Math.sin(angle) * body.orbitRadius);
    const spin = body.spinRate * time;
    const tilt = body.tilt || 0;
    body.mesh.rotation.set(body.spinAxis === 'x' ? spin : 0, body.spinAxis === 'x' ? spin * 0.25 : spin, tilt);
  }
  scene.updateMatrixWorld(true);
}

function syncInterface() {
  const display = formatTime(state.time);
  lastValidDisplay = display;
  if (document.activeElement !== ui.timeInput) ui.timeInput.value = display;
  ui.timeline.value = String(state.time);
  ui.timeReadout.textContent = `${display} / ${formatTime(TIMELINE.end)}`;
  ui.playPause.textContent = state.playing ? 'Pause' : 'Play';
  ui.playPause.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
  ui.status.textContent = state.playing ? 'Playing' : 'Paused';
  ui.speed.value = String(state.speed);
  for (const preset of ui.speedPresets) preset.checked = Number(preset.value) === state.speed;
  ui.speedReadout.textContent = `${state.speed}× speed`;
  ui.panel.dataset.state = state.playing ? 'playing' : 'paused';
  ui.panel.dataset.time = display;
  ui.panel.dataset.speed = String(state.speed);
}

function setSimulationTime(value) {
  if (!Number.isFinite(value)) return false;
  state.time = clampTime(value);
  applySimulationTime(state.time);
  syncInterface();
  return true;
}

function seek(value) {
  const changed = setSimulationTime(value);
  renderer.render(scene, camera);
  return changed;
}

function setPlaying(playing) {
  if (state.playing === playing) return;
  state.playing = playing;
  lastFrameTime = null;
  syncInterface();
}

function play() {
  if (state.time < TIMELINE.end) setPlaying(true);
}

function pause() {
  setPlaying(false);
}

function showError(reason) {
  ui.timeError.textContent = reason === 'range'
    ? 'Time out of range: enter a number between 0 and 100.'
    : 'Invalid time: enter a number between 0 and 100.';
  ui.timeError.hidden = false;
  ui.timeInput.setAttribute('aria-invalid', 'true');
  ui.panel.dataset.error = 'true';
}

function clearError() {
  ui.timeError.textContent = '';
  ui.timeError.hidden = true;
  ui.timeInput.removeAttribute('aria-invalid');
  ui.panel.removeAttribute('data-error');
  pendingRejection = false;
}

function parseTime(raw) {
  const text = String(raw).trim();
  if (text === '') return { valid: false, reason: 'blank' };
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return { valid: false, reason: 'nan' };
  const value = Number(text);
  if (!Number.isFinite(value) || value < TIMELINE.start || value > TIMELINE.end) return { valid: false, reason: 'range' };
  return { valid: true, value };
}

function rejectTime(reason) {
  const baselineTime = editBaseline ? editBaseline.time : state.time;
  const baselineDisplay = editBaseline ? editBaseline.display : lastValidDisplay;
  if (state.time !== baselineTime) setSimulationTime(baselineTime);
  lastValidDisplay = baselineDisplay;
  ui.timeInput.value = baselineDisplay;
  pendingRejection = true;
  showError(reason);
}

function handleTimeInput() {
  const result = parseTime(ui.timeInput.value);
  if (!result.valid) {
    rejectTime(result.reason);
    return;
  }
  clearError();
  seek(result.value);
}

function commitTimeInput() {
  if (pendingRejection) {
    if (ui.timeInput.value === lastValidDisplay) {
      ui.timeInput.value = lastValidDisplay;
      return;
    }
    pendingRejection = false;
  }
  const result = parseTime(ui.timeInput.value);
  if (!result.valid) {
    rejectTime(result.reason);
    return;
  }
  clearError();
  seek(result.value);
  ui.timeInput.value = lastValidDisplay;
}

function step(direction) {
  setPlaying(false);
  clearError();
  seek(state.time + direction * TIMELINE.step);
}

function reset() {
  setPlaying(false);
  state.speed = TIMELINE.defaultSpeed;
  clearError();
  editBaseline = null;
  lastValidDisplay = formatTime(TIMELINE.start);
  ui.timeInput.value = lastValidDisplay;
  seek(TIMELINE.start);
}

ui.playPause.addEventListener('click', () => {
  if (state.playing) pause();
  else play();
});
ui.stepBack.addEventListener('click', () => step(-1));
ui.stepForward.addEventListener('click', () => step(1));
ui.reset.addEventListener('click', reset);
function setSpeed(value) {
  const speed = Number(value);
  state.speed = SPEED_VALUES.includes(speed) ? speed : TIMELINE.defaultSpeed;
  syncInterface();
}

ui.speed.addEventListener('change', () => setSpeed(ui.speed.value));
for (const preset of ui.speedPresets) {
  preset.addEventListener('change', () => {
    if (preset.checked) setSpeed(preset.value);
  });
}
ui.timeline.addEventListener('input', () => {
  clearError();
  seek(Number(ui.timeline.value));
  ui.timeInput.value = lastValidDisplay;
});
ui.timeInput.addEventListener('focus', () => {
  editBaseline = { time: state.time, display: formatTime(state.time) };
  pendingRejection = false;
});
ui.timeInput.addEventListener('blur', () => {
  editBaseline = null;
});
ui.timeInput.addEventListener('input', handleTimeInput);
ui.timeInput.addEventListener('change', commitTimeInput);
ui.timeInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    commitTimeInput();
    ui.timeInput.blur();
  }
});

function getTransforms() {
  const transforms = {};
  for (const body of bodies) {
    const mesh = body.mesh;
    transforms[body.name] = {
      position: mesh.position.toArray(),
      rotation: [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z],
      quaternion: mesh.quaternion.toArray(),
      matrix: mesh.matrix.toArray(),
      matrixWorld: mesh.matrixWorld.toArray()
    };
  }
  return transforms;
}

const api = {
  THREE,
  scene,
  camera,
  renderer,
  controls,
  monolith,
  saturnRing,
  uranusRing,
  directionalLight,
  skybox,
  bodies,
  planets: planetMeshes,
  timeline: TIMELINE,
  state,
  get time() { return state.time; },
  get playing() { return state.playing; },
  get speed() { return state.speed; },
  seek,
  setTime: seek,
  setSimulationTime: seek,
  getSimulationTime: () => state.time,
  play,
  pause,
  step,
  reset,
  getTransforms,
  transforms: getTransforms
};

Object.assign(window, {
  THREE,
  scene,
  camera,
  renderer,
  controls,
  monolith,
  saturnRing,
  uranusRing,
  directionalLight,
  skybox,
  bodies,
  planetMeshes,
  planetList: bodies.map((body) => body.mesh),
  planets: planetMeshes,
  OrbitControls,
  setTime: seek,
  solarSystem: api,
  simulation: api,
  __solarTimeline: api,
  simulationState: state,
  timelineConfig: TIMELINE,
  setSimulationTime: seek,
  getSimulationTime: () => state.time,
  seekTime: seek,
  getTransforms,
  timelineState: state
});
for (const body of bodies) window[body.name] = body.mesh;
for (const name of ['simTime', 'simulationTime']) {
  Object.defineProperty(window, name, { configurable: true, get: () => state.time });
}

function animate(now) {
  requestAnimationFrame(animate);
  if (state.playing) {
    if (lastFrameTime === null) lastFrameTime = now;
    const elapsed = Math.min(Math.max(now - lastFrameTime, 0) / 1000, 0.5);
    lastFrameTime = now;
    const next = Math.min(state.time + elapsed * state.speed, TIMELINE.end);
    if (next !== state.time) setSimulationTime(next);
    if (state.time >= TIMELINE.end) pause();
  } else {
    lastFrameTime = now;
  }
  renderer.render(scene, camera);
}

applySimulationTime(state.time);
syncInterface();
renderer.render(scene, camera);
requestAnimationFrame(animate);
