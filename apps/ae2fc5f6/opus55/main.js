import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const HALF = 5;
const LIMITS = { move: [0.1, 10], turn: [-360, 360], jump: [0.5, 4] };
const UNITS = { move: 'units', turn: 'deg', jump: 'units' };
const STORAGE_KEY = 'robot-queue-studio:snapshot';
const STEP_SPEED = { move: 2.5, turn: 180, jump: 2 };

const state = { queue: [], start: { x: 0, z: 0, heading: 0 }, pose: { x: 0, z: 0, heading: 0 }, playing: false };

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0f141b);
scene.fog = new THREE.Fog(0x0f141b, 20, 40);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
camera.position.set(8, 10, 11);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.48;
controls.minDistance = 4;
controls.maxDistance = 30;

scene.add(new THREE.HemisphereLight(0xbcd4ff, 0x202830, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(6, 12, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
scene.add(sun);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), new THREE.MeshStandardMaterial({ color: 0x1f2a38, roughness: 0.9 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
const grid = new THREE.GridHelper(HALF * 2, 10, 0x4fc3f7, 0x3a4a66);
grid.position.y = 0.002;
scene.add(grid);
const wallMat = new THREE.MeshStandardMaterial({ color: 0x5b6b82, roughness: 0.6 });
for (const [w, d, x, z] of [[HALF * 2 + 0.4, 0.2, 0, HALF + 0.1], [HALF * 2 + 0.4, 0.2, 0, -HALF - 0.1], [0.2, HALF * 2, HALF + 0.1, 0], [0.2, HALF * 2, -HALF - 0.1, 0]]) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, d), wallMat);
  wall.position.set(x, 0.3, z);
  wall.castShadow = wall.receiveShadow = true;
  scene.add(wall);
}

function buildRobot() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.3, ...extra });
  const add = (geo, m, x, y, z, parent = body) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  add(new THREE.BoxGeometry(0.7, 0.45, 0.8), mat(0x3d8bfd), 0, 0.42, 0);
  add(new THREE.BoxGeometry(0.5, 0.3, 0.45), mat(0xdfe6ef), 0, 0.8, 0);
  for (const sx of [-0.12, 0.12]) add(new THREE.SphereGeometry(0.06, 16, 12), mat(0x7cf2ff, { emissive: 0x2aa9c9, emissiveIntensity: 1 }), sx, 0.84, 0.23);
  add(new THREE.CylinderGeometry(0.02, 0.02, 0.25), mat(0x9aa6b8), 0, 1.07, -0.08);
  add(new THREE.SphereGeometry(0.05, 12, 8), mat(0xff5d5d, { emissive: 0xaa2222 }), 0, 1.2, -0.08);
  const wheelGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.12, 20);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const sx of [-0.42, 0.42]) for (const sz of [-0.25, 0.25]) add(wheelGeo, mat(0x222831, { metalness: 0 }), sx, 0.2, sz);
  const nose = add(new THREE.ConeGeometry(0.13, 0.35, 16), mat(0xffb020, { emissive: 0x7a4a00 }), 0, 0.45, 0.57);
  nose.rotation.x = Math.PI / 2;
  nose.name = 'nose';
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.62, 40), new THREE.MeshBasicMaterial({ color: 0x4fc3f7, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  group.add(ring);
  return { group, body };
}

const robot = buildRobot();
scene.add(robot.group);

function applyPose(pose, lift = 0) {
  robot.group.position.set(pose.x, 0, pose.z);
  robot.group.rotation.y = THREE.MathUtils.degToRad(pose.heading);
  robot.body.position.y = lift;
  document.getElementById('pose').textContent = `x ${pose.x.toFixed(2)} · z ${pose.z.toFixed(2)} · ${Math.round(normDeg(pose.heading))}°`;
}

const normDeg = (deg) => ((deg % 360) + 360) % 360;
const round = (value) => Math.round(value * 1e6) / 1e6;
const inBounds = (pose) => Math.abs(pose.x) <= HALF + 1e-9 && Math.abs(pose.z) <= HALF + 1e-9;

function nextPose(pose, step) {
  if (step.type === 'turn') return { x: pose.x, z: pose.z, heading: pose.heading + step.value };
  const rad = THREE.MathUtils.degToRad(pose.heading);
  return { x: round(pose.x + Math.sin(rad) * step.value), z: round(pose.z + Math.cos(rad) * step.value), heading: pose.heading };
}

function stepField(type) { return type === 'turn' ? 'degrees' : 'distance'; }

function validStep(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !(raw.type in LIMITS)) return null;
  const value = raw[stepField(raw.type)];
  const [min, max] = LIMITS[raw.type];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return null;
  return { type: raw.type, value };
}

function parseSnapshot(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('snapshot must be a JSON object');
  if (data.version !== 1) throw new Error('unsupported or missing version (expected 1)');
  if (!Array.isArray(data.queue)) throw new Error('"queue" must be an array');
  if (data.queue.length > 200) throw new Error('queue too long (max 200 steps)');
  const queue = data.queue.map((raw, i) => {
    const step = validStep(raw);
    if (!step) throw new Error(`queue step ${i} is malformed or out of range`);
    return step;
  });
  let start = { x: 0, z: 0, heading: 0 };
  if (data.robot !== undefined) {
    const r = data.robot;
    if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error('"robot" must be an object');
    for (const key of ['x', 'z', 'heading']) if (typeof r[key] !== 'number' || !Number.isFinite(r[key])) throw new Error(`robot.${key} must be a finite number`);
    if (!inBounds(r)) throw new Error(`robot position (${r.x}, ${r.z}) is outside the arena [-${HALF}, ${HALF}]`);
    start = { x: r.x, z: r.z, heading: normDeg(r.heading) };
  }
  return { queue, start };
}

function snapshot() {
  return {
    version: 1,
    queue: state.queue.map((s) => ({ type: s.type, [stepField(s.type)]: s.value })),
    robot: { ...state.start },
  };
}

const $ = (id) => document.getElementById(id);
const queueEl = $('queue');

function setStatus(text, kind = 'info') {
  const el = $('status');
  el.textContent = text;
  el.className = text ? kind : '';
}

function renderQueue(activeIndex = -1, badIndex = -1) {
  queueEl.replaceChildren();
  state.queue.forEach((step, i) => {
    const li = document.createElement('li');
    li.dataset.index = i;
    if (i === activeIndex) li.classList.add('active');
    if (i === badIndex) li.classList.add('bad');
    const idx = Object.assign(document.createElement('span'), { className: 'idx', textContent: i });
    const type = Object.assign(document.createElement('span'), { className: `type ${step.type}`, textContent: step.type });
    const input = Object.assign(document.createElement('input'), { type: 'number', step: step.type === 'turn' ? '15' : '0.5', value: step.value, disabled: state.playing });
    input.setAttribute('aria-label', `Step ${i} ${step.type} value`);
    const [min, max] = LIMITS[step.type];
    input.min = min; input.max = max;
    input.addEventListener('change', () => {
      const parsed = validStep({ type: step.type, [stepField(step.type)]: Number(input.value) });
      if (!parsed) { input.value = step.value; setStatus(`Step ${i}: ${step.type} must be between ${min} and ${max}.`, 'err'); return; }
      step.value = parsed.value;
      setStatus(`Step ${i} updated.`, 'info');
    });
    const unit = Object.assign(document.createElement('span'), { className: 'unit sp', textContent: UNITS[step.type] });
    const mk = (label, title, fn, disabled) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label, title, disabled: state.playing || disabled });
      b.setAttribute('aria-label', `${title} step ${i}`);
      b.addEventListener('click', fn);
      return b;
    };
    const swap = (j) => { [state.queue[i], state.queue[j]] = [state.queue[j], state.queue[i]]; renderQueue(); };
    li.append(idx, type, input, unit,
      mk('↑', 'Move up', () => swap(i - 1), i === 0),
      mk('↓', 'Move down', () => swap(i + 1), i === state.queue.length - 1),
      mk('✕', 'Remove', () => { state.queue.splice(i, 1); renderQueue(); setStatus(`Removed step ${i}.`, 'info'); }));
    queueEl.append(li);
  });
  $('empty').hidden = state.queue.length > 0;
  for (const id of ['btn-add', 'btn-play', 'btn-sample', 'btn-load', 'btn-reset', 'btn-save']) $(id).disabled = state.playing;
  $('btn-play').disabled = state.playing || state.queue.length === 0;
}

function syncAddUnit() {
  const type = $('add-type').value;
  $('add-unit').textContent = UNITS[type];
  $('add-value').min = LIMITS[type][0];
  $('add-value').max = LIMITS[type][1];
  $('add-value').step = type === 'turn' ? '15' : '0.5';
}
$('add-type').addEventListener('change', () => {
  $('add-value').value = { move: 1, turn: 90, jump: 1 }[$('add-type').value];
  syncAddUnit();
});
$('btn-add').addEventListener('click', () => {
  const type = $('add-type').value;
  const step = validStep({ type, [stepField(type)]: Number($('add-value').value) });
  if (!step) { const [min, max] = LIMITS[type]; setStatus(`${type} value must be between ${min} and ${max}.`, 'err'); return; }
  state.queue.push(step);
  renderQueue();
  setStatus(`Appended ${type} ${step.value} as step ${state.queue.length - 1}.`, 'ok');
});

let anim = null;
function animateStep(from, to, step) {
  return new Promise((resolve) => {
    const amount = Math.abs(step.value);
    const duration = Math.max(0.25, amount / STEP_SPEED[step.type]);
    anim = { t: 0, duration, from, to, step, resolve };
  });
}

function tickAnim(dt) {
  if (!anim) return;
  anim.t = Math.min(anim.duration, anim.t + dt);
  const k = anim.t / anim.duration;
  const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const { from, to, step } = anim;
  const lift = step.type === 'jump' ? Math.sin(Math.PI * k) * Math.max(0.6, step.value * 0.5) : 0;
  const pk = step.type === 'jump' ? k : e;
  applyPose({ x: from.x + (to.x - from.x) * pk, z: from.z + (to.z - from.z) * pk, heading: from.heading + (to.heading - from.heading) * e }, lift);
  if (anim.t >= anim.duration) { const done = anim.resolve; anim = null; done(); }
}

async function play() {
  if (state.playing || !state.queue.length) return;
  state.playing = true;
  state.pose = { ...state.start };
  applyPose(state.pose);
  setStatus('Playing…', 'info');
  let error = null;
  for (let i = 0; i < state.queue.length; i++) {
    const step = state.queue[i];
    const target = nextPose(state.pose, step);
    if (!inBounds(target)) {
      error = `Step ${i} (${step.type} ${step.value}) would exit the arena at (${target.x.toFixed(2)}, ${target.z.toFixed(2)}); stopped at last valid pose.`;
      renderQueue(-1, i);
      break;
    }
    renderQueue(i);
    await animateStep(state.pose, target, step);
    state.pose = { ...target, heading: target.heading };
  }
  state.pose.heading = normDeg(state.pose.heading);
  applyPose(state.pose);
  state.playing = false;
  const bad = error ? Number(error.match(/^Step (\d+)/)[1]) : -1;
  renderQueue(-1, bad);
  if (error) setStatus(error, 'err'); else setStatus(`Finished ${state.queue.length} step(s).`, 'ok');
}

function reset() {
  anim = null;
  state.playing = false;
  state.pose = { ...state.start };
  applyPose(state.pose);
  renderQueue();
  setStatus('Robot reset to start pose.', 'info');
}

function applySnapshot(data, source) {
  let parsed;
  try { parsed = parseSnapshot(data); } catch (err) { setStatus(`Rejected ${source}: ${err.message}. State unchanged.`, 'err'); return false; }
  state.queue = parsed.queue;
  state.start = parsed.start;
  state.pose = { ...parsed.start };
  applyPose(state.pose);
  renderQueue();
  setStatus(`Loaded ${parsed.queue.length} step(s) from ${source}.`, 'ok');
  return true;
}

$('btn-play').addEventListener('click', play);
$('btn-reset').addEventListener('click', reset);
$('btn-sample').addEventListener('click', async () => {
  try {
    const res = await fetch('./fixtures/iq-sample.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    applySnapshot(await res.json(), 'sample');
  } catch (err) {
    setStatus(`Could not load sample: ${err.message}. State unchanged.`, 'err');
  }
});
$('btn-save').addEventListener('click', () => {
  const json = JSON.stringify(snapshot(), null, 2);
  let stored = true;
  try { localStorage.setItem(STORAGE_KEY, json); } catch { stored = false; }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'robot-queue.json' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus(stored ? 'Saved to localStorage and downloaded robot-queue.json.' : 'Downloaded robot-queue.json (localStorage unavailable).', stored ? 'ok' : 'err');
});
$('btn-load').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch { setStatus(`Rejected ${file.name}: not valid JSON. State unchanged.`, 'err'); return; }
  applySnapshot(data, file.name);
});

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas.parentElement;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 65 : 50;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvas.parentElement);
resize();

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  tickAnim(Math.min(clock.getDelta(), 0.1));
  controls.update();
  renderer.render(scene, camera);
});

window.robotQueueStudio = { state, parseSnapshot, applySnapshot, snapshot, play, reset };

syncAddUnit();
const saved = (() => { try { return localStorage.getItem(STORAGE_KEY); } catch { return null; } })();
let restored = false;
if (saved) { try { restored = applySnapshot(JSON.parse(saved), 'localStorage'); } catch { /* ignore corrupt storage */ } }
if (!restored) {
  state.queue = [{ type: 'move', value: 2 }, { type: 'turn', value: 90 }, { type: 'jump', value: 1.5 }, { type: 'move', value: 1 }];
  applyPose(state.pose);
  renderQueue();
  setStatus('Ready. Edit the queue and press Play.', 'info');
}
