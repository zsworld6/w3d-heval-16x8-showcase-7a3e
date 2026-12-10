import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DURATION = 10;
const WINGS = ['wing-left', 'wing-right'];
const LIMITS = { pos: 10, rot: 180, scaleMin: 0.1, scaleMax: 3 };
const FIELDS = ['pos-x', 'pos-y', 'pos-z', 'rot-x', 'rot-y', 'rot-z', 'scale'];

function initialKeyframes() {
  const folded = side => ({ position: [side * 0.72, 2.6, 0], rotation: [0, 0, side * 90], scale: 0.45 });
  const mid = side => ({ position: [side * 0.74, 2.4, 0], rotation: [30, 0, side * 45], scale: 0.75 });
  const open = side => ({ position: [side * 0.75, 2.2, 0], rotation: [0, 0, 0], scale: 1 });
  const build = side => [
    { time: 0, ...folded(side) },
    { time: 4, ...mid(side) },
    { time: 8, ...open(side) },
  ];
  return { 'wing-left': build(-1), 'wing-right': build(1) };
}

const state = { keyframes: initialKeyframes(), time: 0, selected: 'wing-left', playing: false };
const $ = id => document.getElementById(id);
const statusEl = $('status');
const errorEl = $('error');

function setStatus(msg) { statusEl.textContent = msg; errorEl.textContent = ''; }
function setError(msg) { errorEl.textContent = msg; statusEl.textContent = ''; }

const viewport = $('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070a10);
scene.fog = new THREE.Fog(0x070a10, 25, 60);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
camera.position.set(6.5, 5.5, 9.5);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.9, 0);
controls.enableDamping = true;
controls.update();

scene.add(new THREE.HemisphereLight(0xbcd2ff, 0x1a1410, 0.7));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(6, 10, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
scene.add(sun);
const rim = new THREE.DirectionalLight(0x6f9bff, 0.8);
rim.position.set(-6, 4, -6);
scene.add(rim);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x151a22, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
ground.name = 'ground';
scene.add(ground);
const grid = new THREE.GridHelper(40, 40, 0x2a3550, 0x1a2133);
grid.position.y = 0.002;
scene.add(grid);

const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 1.2, 40), new THREE.MeshStandardMaterial({ color: 0x4a505c, metalness: 0.6, roughness: 0.45 }));
pedestal.position.y = 0.6;
pedestal.castShadow = pedestal.receiveShadow = true;
pedestal.name = 'pedestal';
scene.add(pedestal);

const bus = new THREE.Group();
bus.name = 'satellite-bus';
const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.6, 1.4), new THREE.MeshStandardMaterial({ color: 0xc9a23a, metalness: 0.85, roughness: 0.3 }));
body.position.y = 2.2;
body.castShadow = true;
bus.add(body);
const dish = new THREE.Mesh(new THREE.SphereGeometry(0.55, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2.6), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, side: THREE.DoubleSide, roughness: 0.4 }));
dish.rotation.x = Math.PI;
dish.position.set(0, 3.45, 0);
bus.add(dish);
const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 12), new THREE.MeshStandardMaterial({ color: 0x999999 }));
mast.position.y = 3.15;
bus.add(mast);
const adapter = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.2, 24), new THREE.MeshStandardMaterial({ color: 0x333842, metalness: 0.5 }));
adapter.position.y = 1.3;
bus.add(adapter);
scene.add(bus);

function makeWing(name, color, emissive, side) {
  const pivot = new THREE.Group();
  pivot.name = name;
  const mat = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0.25, metalness: 0.4, roughness: 0.35 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc6, metalness: 0.9, roughness: 0.3 });
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 10), frameMat);
  arm.rotation.z = Math.PI / 2;
  arm.position.x = side * 0.3;
  pivot.add(arm);
  const panelCount = 3, pw = 1.1, gap = 0.06;
  for (let i = 0; i < panelCount; i++) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.04, 1.3), mat);
    panel.position.x = side * (0.6 + pw / 2 + i * (pw + gap));
    panel.castShadow = true;
    pivot.add(panel);
    const cells = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(pw, 0.045, 1.3)), new THREE.LineBasicMaterial({ color: 0xd0d6e2 }));
    cells.position.copy(panel.position);
    pivot.add(cells);
  }
  scene.add(pivot);
  return pivot;
}
const wingObjects = {
  'wing-left': makeWing('wing-left', 0x1e4fb8, 0x0a1d4a, -1),
  'wing-right': makeWing('wing-right', 0x7a2fb0, 0x2b0a40, 1),
};
const wingNameplate = { 'wing-left': 'blue', 'wing-right': 'violet' };

const lerp = (a, b, t) => a + (b - a) * t;
const round = v => Math.round(v * 1e4) / 1e4;

function evaluate(keys, time) {
  if (!keys.length) return null;
  if (time <= keys[0].time) return keys[0];
  const last = keys[keys.length - 1];
  if (time >= last.time) return last;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (time >= a.time && time <= b.time) {
      const t = b.time === a.time ? 0 : (time - a.time) / (b.time - a.time);
      return {
        time,
        position: a.position.map((v, k) => lerp(v, b.position[k], t)),
        rotation: a.rotation.map((v, k) => lerp(v, b.rotation[k], t)),
        scale: lerp(a.scale, b.scale, t),
      };
    }
  }
  return last;
}

function applyToObject(obj, tf) {
  obj.position.set(...tf.position);
  obj.rotation.set(...tf.rotation.map(THREE.MathUtils.degToRad), 'XYZ');
  obj.scale.setScalar(tf.scale);
}

function currentTransform(wing) {
  return evaluate(state.keyframes[wing], state.time);
}

function fillFields() {
  const tf = currentTransform(state.selected);
  if (!tf) return;
  const values = [...tf.position, ...tf.rotation, tf.scale];
  FIELDS.forEach((id, i) => {
    const el = $(id);
    el.value = String(round(values[i]));
    el.removeAttribute('aria-invalid');
  });
}

function renderMarkers() {
  const box = $('key-markers');
  box.replaceChildren();
  WINGS.forEach(w => state.keyframes[w].forEach(k => {
    const s = document.createElement('span');
    s.className = w === 'wing-left' ? 'l' : 'r';
    s.style.left = `${(k.time / DURATION) * 100}%`;
    s.title = `${w} @ ${k.time.toFixed(2)} s`;
    box.appendChild(s);
  }));
}

function setTime(t, { updateFields = true } = {}) {
  state.time = Math.min(DURATION, Math.max(0, round(t)));
  $('timeline').value = String(state.time);
  $('time-display').value = `${state.time.toFixed(2)} s`;
  $('time-display').textContent = `${state.time.toFixed(2)} s`;
  $('timeline').setAttribute('aria-valuetext', `${state.time.toFixed(2)} seconds`);
  WINGS.forEach(w => {
    const tf = currentTransform(w);
    if (tf) applyToObject(wingObjects[w], tf);
  });
  if (updateFields) fillFields();
}

function setPlaying(on) {
  state.playing = on;
  const btn = $('btn-play');
  btn.textContent = on ? 'Pause' : 'Play';
  btn.setAttribute('aria-pressed', String(on));
}

function parseField(id, min, max, label) {
  const el = $(id);
  const raw = el.value.trim();
  if (raw === '') return { error: `${label} is required.`, el };
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(raw)) return { error: `${label} must be a number (got "${raw}").`, el };
  const v = Number(raw);
  if (!Number.isFinite(v)) return { error: `${label} must be a finite number.`, el };
  if (v < min || v > max) return { error: `${label} must be between ${min} and ${max} (got ${v}).`, el };
  return { value: v, el };
}

function upsertKeyframe(wing, key) {
  const keys = state.keyframes[wing];
  const idx = keys.findIndex(k => Math.abs(k.time - key.time) < 1e-6);
  if (idx >= 0) keys[idx] = key; else keys.push(key);
  keys.sort((a, b) => a.time - b.time);
}

const LABELS = {
  'pos-x': ['Position X', -LIMITS.pos, LIMITS.pos], 'pos-y': ['Position Y', -LIMITS.pos, LIMITS.pos], 'pos-z': ['Position Z', -LIMITS.pos, LIMITS.pos],
  'rot-x': ['Rotation X', -LIMITS.rot, LIMITS.rot], 'rot-y': ['Rotation Y', -LIMITS.rot, LIMITS.rot], 'rot-z': ['Rotation Z', -LIMITS.rot, LIMITS.rot],
  'scale': ['Uniform scale', LIMITS.scaleMin, LIMITS.scaleMax],
};

$('transform-form').addEventListener('submit', e => {
  e.preventDefault();
  FIELDS.forEach(id => $(id).removeAttribute('aria-invalid'));
  const results = FIELDS.map(id => parseField(id, LABELS[id][1], LABELS[id][2], LABELS[id][0]));
  const bad = results.filter(r => r.error);
  if (bad.length) {
    bad.forEach(r => r.el.setAttribute('aria-invalid', 'true'));
    bad[0].el.focus();
    setError(`Transform not applied: ${bad.map(r => r.error).join(' ')}`);
    return;
  }
  const v = results.map(r => r.value);
  const wing = state.selected;
  const key = { time: state.time, position: v.slice(0, 3), rotation: v.slice(3, 6), scale: v[6] };
  upsertKeyframe(wing, key);
  applyToObject(wingObjects[wing], key);
  renderMarkers();
  setStatus(`Applied ${wing} keyframe at ${state.time.toFixed(2)} s.`);
});

$('wing-select').addEventListener('change', e => {
  state.selected = e.target.value;
  fillFields();
  setStatus(`Selected ${state.selected} (${wingNameplate[state.selected]}).`);
});

$('timeline').addEventListener('input', e => {
  if (state.playing) setPlaying(false);
  setTime(Number(e.target.value));
});

$('btn-play').addEventListener('click', () => {
  if (!state.playing && state.time >= DURATION) setTime(0);
  setPlaying(!state.playing);
  setStatus(state.playing ? 'Playing deployment.' : `Paused at ${state.time.toFixed(2)} s.`);
});

$('btn-restart').addEventListener('click', () => {
  setTime(0);
  setStatus('Restarted at 0.00 s (edits kept).');
});

function serialize() {
  return JSON.stringify({ app: 'array-deployment-choreographer', version: 1, duration: DURATION, keyframes: state.keyframes }, null, 2);
}

function validateImport(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Top level must be an object.');
  const kf = data.keyframes ?? data;
  if (!kf || typeof kf !== 'object' || Array.isArray(kf)) throw new Error('"keyframes" must be an object.');
  const out = {};
  const num3 = (arr, lim, what) => {
    if (!Array.isArray(arr) || arr.length !== 3 || !arr.every(n => typeof n === 'number' && Number.isFinite(n))) throw new Error(`${what} must be an array of 3 numbers.`);
    if (arr.some(n => Math.abs(n) > lim)) throw new Error(`${what} values must be within ±${lim}.`);
    return arr.slice();
  };
  for (const w of WINGS) {
    const list = kf[w];
    if (!Array.isArray(list) || list.length === 0) throw new Error(`"${w}" must be a non-empty array of keyframes.`);
    const seen = new Set();
    out[w] = list.map((k, i) => {
      const where = `${w}[${i}]`;
      if (!k || typeof k !== 'object') throw new Error(`${where} must be an object.`);
      if (typeof k.time !== 'number' || !Number.isFinite(k.time) || k.time < 0 || k.time > DURATION) throw new Error(`${where}.time must be a number between 0 and ${DURATION}.`);
      const t = round(k.time);
      if (seen.has(t)) throw new Error(`${where} duplicates time ${t}.`);
      seen.add(t);
      if (typeof k.scale !== 'number' || !Number.isFinite(k.scale) || k.scale < LIMITS.scaleMin || k.scale > LIMITS.scaleMax) throw new Error(`${where}.scale must be between ${LIMITS.scaleMin} and ${LIMITS.scaleMax}.`);
      return { time: t, position: num3(k.position, LIMITS.pos, `${where}.position`), rotation: num3(k.rotation, LIMITS.rot, `${where}.rotation`), scale: k.scale };
    }).sort((a, b) => a.time - b.time);
  }
  return out;
}

function importText(text) {
  let data;
  try { data = JSON.parse(text); } catch (err) {
    setError(`Import failed: malformed JSON (${err.message}). Current timeline kept.`);
    return;
  }
  try {
    state.keyframes = validateImport(data);
  } catch (err) {
    setError(`Import failed: ${err.message} Current timeline kept.`);
    return;
  }
  setPlaying(false);
  renderMarkers();
  setTime(state.time);
  setStatus('Keyframes imported.');
}

$('btn-export').addEventListener('click', () => {
  const json = serialize();
  $('json-text').value = json;
  try {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'deployment-keyframes.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { /* textarea still holds the export */ }
  setStatus('Exported keyframes to JSON (downloaded and shown in text box).');
});

$('btn-import').addEventListener('click', () => {
  const text = $('json-text').value.trim();
  if (!text) { setError('Import failed: paste JSON into the text box or use Load File. Current timeline kept.'); return; }
  importText(text);
});

$('btn-load-file').addEventListener('click', () => $('file-input').click());
$('file-input').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  const text = await file.text();
  $('json-text').value = text;
  importText(text);
  e.target.value = '';
});

function resetScene() {
  setPlaying(false);
  state.keyframes = initialKeyframes();
  state.selected = 'wing-left';
  $('wing-select').value = state.selected;
  camera.position.set(6.5, 5.5, 9.5);
  controls.target.set(0, 1.9, 0);
  controls.update();
  $('json-text').value = '';
  renderMarkers();
  setTime(0);
  setStatus('Scene reset to initial state.');
}
$('btn-reset').addEventListener('click', resetScene);

document.addEventListener('keydown', e => {
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
  if (e.key === ' ' || e.key === 'k') { e.preventDefault(); $('btn-play').click(); }
  else if (e.key === 'Home') { e.preventDefault(); $('btn-restart').click(); }
});

function resize() {
  const w = viewport.clientWidth || 1, h = viewport.clientHeight || 1;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(viewport);
resize();

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (state.playing) {
    const next = state.time + dt;
    setTime(next);
    if (next >= DURATION) { setPlaying(false); setStatus('Playback finished.'); }
  }
  controls.update();
  renderer.render(scene, camera);
});

renderMarkers();
setTime(0);

window.choreographer = { state, wingObjects, evaluate, setTime, resetScene, serialize, importText };
