import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';

const DEFAULTS = { time: 0, iso: 1.0, speed: 1, paused: false, camPos: new THREE.Vector3(3.2, 2.4, 4.2), target: new THREE.Vector3(0, 0, 0) };
const ISO_MIN = 0.2, ISO_MAX = 4.0, DURATION = 20, STEP_DT = 1 / 30;
const N = 40, BOUND = 1.6, CELL = (2 * BOUND) / N, NP = N + 1;

const state = { time: DEFAULTS.time, iso: DEFAULTS.iso, speed: DEFAULTS.speed, paused: DEFAULTS.paused, dirty: true };

const container = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0f17);
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.05, 100);
camera.position.copy(DEFAULTS.camPos);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.copy(DEFAULTS.target);
controls.update();

scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x302030, 0.9));
const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(4, 6, 3);
scene.add(key);
const rim = new THREE.DirectionalLight(0xff9a6a, 1.0);
rim.position.set(-4, -2, -5);
scene.add(rim);

const box = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(2 * BOUND, 2 * BOUND, 2 * BOUND)),
  new THREE.LineBasicMaterial({ color: 0x3a4a70 })
);
scene.add(box);

const material = new THREE.MeshStandardMaterial({ color: 0x4fb3ff, roughness: 0.35, metalness: 0.15, side: THREE.DoubleSide });
const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
scene.add(mesh);

const BALLS = [
  { r: 0.55, a: 0.9, f: 1, tilt: 0.3, ph: 0 },
  { r: 0.45, a: 0.75, f: -2, tilt: 1.1, ph: 1.7 },
  { r: 0.5, a: 0.6, f: 1, tilt: -0.8, ph: 3.1 },
  { r: 0.4, a: 1.0, f: 2, tilt: 0.6, ph: 4.4 },
  { r: 0.35, a: 0.4, f: -3, tilt: 1.5, ph: 2.2 }
];
const centers = BALLS.map(() => new THREE.Vector3());

function updateCenters(t) {
  const tau = (2 * Math.PI) / DURATION;
  BALLS.forEach((b, i) => {
    const ang = b.ph + b.f * tau * t;
    const x = b.a * Math.cos(ang), z = b.a * Math.sin(ang);
    const c = centers[i];
    c.set(x, z * Math.sin(b.tilt) + 0.25 * Math.sin(tau * t * 2 + b.ph), z * Math.cos(b.tilt));
  });
}

function density(x, y, z) {
  let s = 0;
  for (let i = 0; i < centers.length; i++) {
    const c = centers[i], dx = x - c.x, dy = y - c.y, dz = z - c.z;
    s += (BALLS[i].r * BALLS[i].r) / (dx * dx + dy * dy + dz * dz + 1e-4);
  }
  return s;
}

function gradient(x, y, z, out) {
  let gx = 0, gy = 0, gz = 0;
  for (let i = 0; i < centers.length; i++) {
    const c = centers[i], dx = x - c.x, dy = y - c.y, dz = z - c.z;
    const d2 = dx * dx + dy * dy + dz * dz + 1e-4;
    const k = (-2 * BALLS[i].r * BALLS[i].r) / (d2 * d2);
    gx += k * dx; gy += k * dy; gz += k * dz;
  }
  out[0] = gx; out[1] = gy; out[2] = gz;
}

const field = new Float32Array(NP * NP * NP);
const idx = (i, j, k) => i + NP * (j + NP * k);
const CORNER = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const EDGE = [[0, 1], [1, 2], [3, 2], [0, 3], [4, 5], [5, 6], [7, 6], [4, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
const CUBE_BIT = [1, 2, 4, 8, 16, 32, 64, 128];
const edgeVerts = new Float32Array(36);
const cornerVals = new Float32Array(8);

function extract(iso) {
  for (let k = 0; k < NP; k++) for (let j = 0; j < NP; j++) for (let i = 0; i < NP; i++) {
    field[idx(i, j, k)] = density(-BOUND + i * CELL, -BOUND + j * CELL, -BOUND + k * CELL);
  }
  const pos = [];
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let cube = 0;
    for (let c = 0; c < 8; c++) {
      const v = field[idx(i + CORNER[c][0], j + CORNER[c][1], k + CORNER[c][2])];
      cornerVals[c] = v;
      if (v < iso) cube |= CUBE_BIT[c];
    }
    const bits = edgeTable[cube];
    if (bits === 0) continue;
    for (let e = 0; e < 12; e++) {
      if (!(bits & (1 << e))) continue;
      const [a, b] = EDGE[e];
      const va = cornerVals[a], vb = cornerVals[b];
      const denom = vb - va;
      const t = Math.abs(denom) < 1e-9 ? 0.5 : (iso - va) / denom;
      const A = CORNER[a], B = CORNER[b];
      edgeVerts[e * 3] = -BOUND + (i + A[0] + t * (B[0] - A[0])) * CELL;
      edgeVerts[e * 3 + 1] = -BOUND + (j + A[1] + t * (B[1] - A[1])) * CELL;
      edgeVerts[e * 3 + 2] = -BOUND + (k + A[2] + t * (B[2] - A[2])) * CELL;
    }
    const base = cube << 4;
    for (let n = 0; triTable[base + n] !== -1; n += 3) {
      for (let m = 0; m < 3; m++) {
        const e = triTable[base + n + m] * 3;
        pos.push(edgeVerts[e], edgeVerts[e + 1], edgeVerts[e + 2]);
      }
    }
  }
  const positions = new Float32Array(pos);
  const normals = new Float32Array(positions.length);
  const g = [0, 0, 0];
  for (let p = 0; p < positions.length; p += 3) {
    gradient(positions[p], positions[p + 1], positions[p + 2], g);
    const len = Math.hypot(g[0], g[1], g[2]) || 1;
    normals[p] = -g[0] / len; normals[p + 1] = -g[1] / len; normals[p + 2] = -g[2] / len;
  }
  return { positions, normals };
}

const ui = {
  tri: document.getElementById('triCount'),
  time: document.getElementById('simTime'),
  isoCur: document.getElementById('isoCurrent'),
  stateLabel: document.getElementById('stateLabel'),
  play: document.getElementById('playBtn'),
  step: document.getElementById('stepBtn'),
  reset: document.getElementById('resetBtn'),
  speed: document.getElementById('speedSel'),
  timeline: document.getElementById('timeline'),
  timelineLabel: document.getElementById('timelineLabel'),
  isoForm: document.getElementById('isoForm'),
  isoInput: document.getElementById('isoInput'),
  isoMsg: document.getElementById('isoMsg')
};

let triangleCount = 0;

function rebuild() {
  updateCenters(state.time);
  const { positions, normals } = extract(state.iso);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.computeBoundingSphere();
  const old = mesh.geometry;
  mesh.geometry = geo;
  old.dispose();
  triangleCount = positions.length / 9;
  state.dirty = false;
  updateReadouts();
}

function wrapTime(t) {
  return ((t % DURATION) + DURATION) % DURATION;
}

function setTime(t) {
  state.time = wrapTime(t);
  state.dirty = true;
}

function updateReadouts() {
  ui.tri.textContent = triangleCount.toLocaleString('en-US');
  ui.time.textContent = state.time.toFixed(2) + ' s';
  ui.isoCur.textContent = state.iso.toFixed(2);
  ui.stateLabel.textContent = state.paused ? 'Paused' : 'Playing';
  ui.play.textContent = state.paused ? 'Play' : 'Pause';
  ui.play.setAttribute('aria-pressed', String(!state.paused));
  if (document.activeElement !== ui.timeline) ui.timeline.value = state.time.toFixed(2);
  ui.timelineLabel.textContent = `${state.time.toFixed(2)} / ${DURATION.toFixed(2)} s`;
}

function setIsoMessage(text, kind) {
  ui.isoMsg.textContent = text;
  ui.isoMsg.className = 'msg' + (kind ? ' ' + kind : '');
  ui.isoInput.classList.toggle('invalid', kind === 'err');
  ui.isoInput.setAttribute('aria-invalid', String(kind === 'err'));
}

ui.play.addEventListener('click', () => {
  state.paused = !state.paused;
  updateReadouts();
});

ui.step.addEventListener('click', () => {
  state.paused = true;
  setTime(state.time + STEP_DT * state.speed);
  updateReadouts();
});

ui.speed.addEventListener('change', () => {
  const v = Number(ui.speed.value);
  if (Number.isFinite(v) && v > 0) state.speed = v;
});

ui.timeline.addEventListener('input', () => {
  const v = Number(ui.timeline.value);
  if (Number.isFinite(v)) setTime(v >= DURATION ? 0 : v);
});

ui.isoForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const raw = ui.isoInput.value.trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(raw)) {
    setIsoMessage(`"${raw || '(empty)'}" is not a number. Isolevel unchanged.`, 'err');
    return;
  }
  const v = Number(raw);
  if (!Number.isFinite(v) || v < ISO_MIN || v > ISO_MAX) {
    setIsoMessage(`Out of range: enter ${ISO_MIN} – ${ISO_MAX}. Isolevel unchanged.`, 'err');
    return;
  }
  state.iso = v;
  state.dirty = true;
  ui.isoInput.value = v.toFixed(2);
  setIsoMessage(`Isolevel set to ${v.toFixed(2)}.`, 'ok');
});

ui.isoInput.addEventListener('input', () => {
  if (ui.isoInput.classList.contains('invalid')) setIsoMessage('', '');
});

ui.reset.addEventListener('click', () => {
  state.time = DEFAULTS.time;
  state.iso = DEFAULTS.iso;
  state.speed = DEFAULTS.speed;
  state.paused = DEFAULTS.paused;
  state.dirty = true;
  ui.speed.value = String(DEFAULTS.speed);
  ui.isoInput.value = DEFAULTS.iso.toFixed(2);
  ui.timeline.value = '0';
  setIsoMessage('', '');
  camera.position.copy(DEFAULTS.camPos);
  controls.target.copy(DEFAULTS.target);
  camera.up.set(0, 1, 0);
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  controls.update();
  updateReadouts();
});

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.fov = w < h ? 72 : 50;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
window.addEventListener('resize', resize);

const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (!state.paused) setTime(state.time + dt * state.speed);
  if (state.dirty) rebuild();
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

resize();
rebuild();
requestAnimationFrame(frame);

window.__isoLab = { state, getTriangleCount: () => triangleCount, mesh };
