import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DURATION = 120;
const STEP = 0.5;
const DEFAULT_SPEED = '1';
const DEG = Math.PI / 180;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

window.addEventListener('resize', () => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
});

const controls = new OrbitControls(camera, renderer.domElement);

const loader = new THREE.TextureLoader();
const tex = (path) => {
  const texture = loader.load(path);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

const skyFaces = ['front', 'back', 'up', 'down', 'right', 'left'];
const skyMaterials = skyFaces.map((face) => new THREE.MeshBasicMaterial({
  map: tex(`assets/dispair-ridge_${face}.png`),
  side: THREE.DoubleSide,
}));
scene.add(new THREE.Mesh(new THREE.BoxGeometry(400, 400, 400), skyMaterials));

const monolith = new THREE.Mesh(
  new THREE.BoxGeometry(1, 2, 1),
  new THREE.MeshBasicMaterial({ color: 0x000000 }),
);
monolith.name = 'monolith';
scene.add(monolith);

const planetDefs = [
  { name: 'mercury', size: 0.2, radius: 2, orbit: 4.3, spin: 0.6, map: 'mercurymap.jpg', color: 0x9a8f86, phase: 0 },
  { name: 'venus', size: 0.4, radius: 4, orbit: 0.8, spin: 0.6, axis: 'x', map: 'venusmap.jpg', color: 0xd9b77a, phase: 0 },
  { name: 'earth', size: 0.5, radius: 6, orbit: 0.6, spin: 0.6, map: 'earthmap.jpg', color: 0x3b6fc4, phase: 0 },
  { name: 'mars', size: 0.35, radius: 8, orbit: 0.3, spin: 0.6, map: 'marsmap1k.jpg', color: 0xc1502e, phase: 0 },
  { name: 'jupiter', size: 1, radius: 12, orbit: 0.1, spin: 0.6, map: 'jupitermap.jpg', color: 0xc9a27a, phase: 0 },
  { name: 'saturn', size: 0.7, radius: 16, orbit: 0.09, spin: 0.6, map: 'saturnmap.jpg', color: 0xe3cf9c, phase: 0 },
  { name: 'uranus', size: 0.7, radius: 18, orbit: 0.07, spin: 0.6, map: 'uranusmap.jpg', color: 0x9fd8e0, phase: 0, tilt: 90 * DEG },
  { name: 'neptune', size: 0.7, radius: 20, orbit: 0.05, spin: 0.6, map: 'neptunemap.jpg', color: 0x3d5fd1, phase: 0 },
];

const planets = planetDefs.map((def) => {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(def.size, 32, 32),
    new THREE.MeshPhongMaterial({ map: tex(`assets/planets/${def.map}`) }),
  );
  mesh.name = def.name;
  scene.add(mesh);
  return { def, mesh };
});
const byName = Object.fromEntries(planets.map((p) => [p.def.name, p.mesh]));

const saturnRing = new THREE.Mesh(
  new THREE.RingGeometry(0.9, 1.3, 30),
  new THREE.MeshLambertMaterial({ map: tex('assets/planets/saturnringcolor.jpg'), side: THREE.DoubleSide }),
);
saturnRing.rotation.x = 90 * DEG;
byName.saturn.add(saturnRing);

const uranusRing = new THREE.Mesh(
  new THREE.RingGeometry(1, 1.1, 31),
  new THREE.MeshLambertMaterial({ map: tex('assets/planets/uranusringcolour.jpg'), side: THREE.DoubleSide }),
);
uranusRing.rotation.x = 90 * DEG;
byName.uranus.add(uranusRing);

camera.position.set(0, 1, 7);
controls.update();

const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5 * Math.PI);
directionalLight.position.set(1, 1, 1);
scene.add(directionalLight);
scene.add(new THREE.AmbientLight(0xffffff, 0.15));

function applyTime(t) {
  for (const { def, mesh } of planets) {
    const angle = def.phase + def.orbit * t;
    mesh.position.set(Math.cos(angle) * def.radius, 0, Math.sin(angle) * def.radius);
    const spinAngle = (def.spin * t) % (2 * Math.PI);
    mesh.rotation.set(0, 0, def.tilt || 0);
    if (def.axis === 'x') mesh.rotation.x = spinAngle;
    else mesh.rotation.y = spinAngle;
  }
}

const ui = {
  play: document.getElementById('btnPlay'),
  back: document.getElementById('btnBack'),
  fwd: document.getElementById('btnFwd'),
  reset: document.getElementById('btnReset'),
  slider: document.getElementById('slider'),
  input: document.getElementById('timeInput'),
  speed: document.getElementById('speed'),
  error: document.getElementById('timeError'),
  duration: document.getElementById('duration'),
};
ui.slider.max = String(DURATION);
ui.duration.textContent = DURATION.toFixed(2);

let simTime = 0;
let playing = false;
let editing = false;

const clamp = (v) => Math.min(DURATION, Math.max(0, v));
const fmt = (v) => v.toFixed(2);

function setError(message) {
  ui.error.textContent = message;
  ui.input.setAttribute('aria-invalid', message ? 'true' : 'false');
}

function syncUI() {
  if (!editing) ui.input.value = fmt(simTime);
  ui.slider.value = String(simTime);
  ui.play.innerHTML = playing ? '&#10074;&#10074; Pause' : '&#9654; Play';
  ui.play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  ui.play.setAttribute('aria-pressed', String(playing));
}

function seek(t) {
  simTime = clamp(t);
  applyTime(simTime);
  syncUI();
}

function setPlaying(value) {
  playing = value;
  syncUI();
}

ui.play.addEventListener('click', () => {
  if (!playing && simTime >= DURATION) seek(0);
  setPlaying(!playing);
});
ui.back.addEventListener('click', () => { setError(''); seek(simTime - STEP); });
ui.fwd.addEventListener('click', () => { setError(''); seek(simTime + STEP); });
ui.reset.addEventListener('click', () => {
  playing = false;
  ui.speed.value = DEFAULT_SPEED;
  setError('');
  editing = false;
  seek(0);
});
ui.slider.addEventListener('input', () => { setError(''); seek(parseFloat(ui.slider.value)); });

function commitInput() {
  if (!editing) return;
  editing = false;
  const raw = ui.input.value.trim();
  const valid = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(raw);
  const value = valid ? Number(raw) : NaN;
  if (raw === '') {
    setError('Enter a time between 0 and ' + DURATION + '.');
  } else if (!Number.isFinite(value)) {
    setError(`"${raw}" is not a number. Enter a time between 0 and ${DURATION}.`);
  } else if (value < 0 || value > DURATION) {
    setError(`${raw} is out of range. Enter a time between 0 and ${DURATION}.`);
  } else {
    setError('');
    ui.input.value = fmt(value);
    seek(value);
    return;
  }
  ui.input.value = fmt(simTime);
}
ui.input.addEventListener('input', () => { editing = true; });
ui.input.addEventListener('change', commitInput);
ui.input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); commitInput(); }
  if (e.key === 'Escape') { editing = false; ui.input.value = fmt(simTime); setError(''); ui.input.blur(); }
});
ui.input.addEventListener('blur', () => { if (editing) commitInput(); ui.input.value = fmt(simTime); });

let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (playing) {
    const next = simTime + dt * parseFloat(ui.speed.value);
    if (next >= DURATION) {
      playing = false;
      seek(DURATION);
    } else {
      seek(next);
    }
  }
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

seek(0);
window.orbitTimeline = {
  get time() { return simTime; },
  get playing() { return playing; },
  duration: DURATION,
  step: STEP,
  seek,
  scene,
  camera,
};
requestAnimationFrame(loop);
