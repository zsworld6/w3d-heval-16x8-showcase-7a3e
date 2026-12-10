import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const ROOM = { halfX: 6, halfZ: 5, wallH: 3.2 };
const ROT_LIMIT = 180;
const STORAGE_KEY = 'exhibit-layout-revisions-v1';
const FORMAT = 'exhibit-layout-snapshot';

const SPEC = {
  plinthGroup: { label: 'Plinth & Panel Group', parent: null, margin: 1.7 },
  plinth: { label: 'Plinth (in group)', parent: 'plinthGroup', local: 1.0 },
  panel: { label: 'Display Panel (in group)', parent: 'plinthGroup', local: 1.0 },
  bench: { label: 'Bench', parent: null, margin: 1.0 }
};
const TOP_LEVEL = ['plinthGroup', 'bench'];
const CHILDREN = { plinthGroup: ['plinth', 'panel'], bench: [] };

const DEFAULT_LAYOUT = {
  plinthGroup: { x: -1.5, z: -2, rotY: 0, visible: true },
  plinth: { x: -0.4, z: 0, rotY: 0, visible: true },
  panel: { x: 0.6, z: -0.2, rotY: 0, visible: true },
  bench: { x: 1.5, z: 2, rotY: 0, visible: true }
};

function boundsFor(id) {
  const s = SPEC[id];
  if (s.parent === null) {
    return { xMin: -ROOM.halfX + s.margin, xMax: ROOM.halfX - s.margin, zMin: -ROOM.halfZ + s.margin, zMax: ROOM.halfZ - s.margin };
  }
  return { xMin: -s.local, xMax: s.local, zMin: -s.local, zMax: s.local };
}

function round(v) { return Math.round(v * 1000) / 1000; }

/* ---------- Scene ---------- */
const viewport = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2c33);
scene.fog = new THREE.Fog(0x2a2c33, 18, 40);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02;
controls.minDistance = 1.5;
controls.maxDistance = 25;

scene.add(new THREE.HemisphereLight(0xfff6e8, 0x3a3530, 0.7));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(5, 9, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
scene.add(sun);
const spot = new THREE.SpotLight(0xffe2b0, 30, 14, Math.PI / 5, 0.5, 1.5);
spot.position.set(-1.5, ROOM.wallH, -1);
spot.target.position.set(-1.5, 0, -2.5);
scene.add(spot, spot.target);

const room = new THREE.Group();
room.name = 'room';
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(ROOM.halfX * 2, ROOM.halfZ * 2),
  new THREE.MeshStandardMaterial({ color: 0xb9a184, roughness: 0.8 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
floor.name = 'floor';
room.add(floor);
const grid = new THREE.GridHelper(ROOM.halfX * 2, 12, 0x8a7660, 0x9d8a72);
grid.scale.z = ROOM.halfZ / ROOM.halfX;
grid.position.y = 0.002;
grid.material.opacity = 0.35;
grid.material.transparent = true;
room.add(grid);

const wallMat = new THREE.MeshStandardMaterial({ color: 0xece7de, roughness: 0.95 });
const backWall = new THREE.Mesh(new THREE.BoxGeometry(ROOM.halfX * 2, ROOM.wallH, 0.15), wallMat);
backWall.position.set(0, ROOM.wallH / 2, -ROOM.halfZ - 0.075);
backWall.receiveShadow = true;
backWall.name = 'rearWall';
const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.15, ROOM.wallH, ROOM.halfZ * 2), wallMat);
sideWall.position.set(-ROOM.halfX - 0.075, ROOM.wallH / 2, 0);
sideWall.receiveShadow = true;
sideWall.name = 'leftWall';
room.add(backWall, sideWall);

const artColors = [0x2f5d8a, 0xb5482f, 0x3f7a4a];
artColors.forEach((c, i) => {
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.95, 0.05), new THREE.MeshStandardMaterial({ color: 0x2b2420 }));
  const canvas = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.8), new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
  canvas.position.z = 0.03;
  frame.add(canvas);
  frame.position.set(-3.5 + i * 3.5, 1.65, -ROOM.halfZ + 0.03);
  room.add(frame);
});
const sideArt = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.1, 1.6), new THREE.MeshStandardMaterial({ color: 0xc9a227 }));
sideArt.position.set(-ROOM.halfX + 0.03, 1.6, 0.5);
room.add(sideArt);
scene.add(room);

function shadowed(mesh) { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; }

const objects = {};
const plinthGroup = new THREE.Group();
plinthGroup.name = 'plinthGroup';

const plinth = new THREE.Group();
plinth.name = 'plinth';
plinth.add(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.0, 0.7), new THREE.MeshStandardMaterial({ color: 0xf5f3ee, roughness: 0.5 }))));
plinth.children[0].position.y = 0.5;
const sculpture = shadowed(new THREE.Mesh(new THREE.TorusKnotGeometry(0.18, 0.06, 100, 16), new THREE.MeshStandardMaterial({ color: 0xc58b3c, metalness: 0.8, roughness: 0.3 })));
sculpture.position.y = 1.3;
plinth.add(sculpture);

const panel = new THREE.Group();
panel.name = 'panel';
const board = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.8, 0.08), new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.7 })));
board.position.y = 1.1;
const label = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), new THREE.MeshStandardMaterial({ color: 0xf2c36b, roughness: 0.6 }));
label.position.set(0, 1.3, 0.045);
const leg1 = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.4), new THREE.MeshStandardMaterial({ color: 0x222222 })));
leg1.position.set(-0.45, 0.1, 0);
const leg2 = leg1.clone();
leg2.position.x = 0.45;
panel.add(board, label, leg1, leg2);
plinthGroup.add(plinth, panel);

const bench = new THREE.Group();
bench.name = 'bench';
const wood = new THREE.MeshStandardMaterial({ color: 0x7a4f2a, roughness: 0.6 });
const seat = shadowed(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.5), wood));
seat.position.y = 0.45;
bench.add(seat);
[-0.75, 0.75].forEach((x) => {
  const leg = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.4, 0.45), new THREE.MeshStandardMaterial({ color: 0x2a2a2a })));
  leg.position.set(x, 0.2, 0);
  bench.add(leg);
});
scene.add(plinthGroup, bench);
Object.assign(objects, { plinthGroup, plinth, panel, bench });

const selHelper = new THREE.BoxHelper(undefined, 0xf2c36b);
scene.add(selHelper);

/* ---------- Layout state & validation ---------- */
function cloneLayout(layout) { return JSON.parse(JSON.stringify(layout)); }

function currentLayout() {
  const out = {};
  for (const id of Object.keys(SPEC)) {
    const o = objects[id];
    out[id] = { x: round(o.position.x), z: round(o.position.z), rotY: round(THREE.MathUtils.radToDeg(o.rotation.y)), visible: o.visible };
  }
  return out;
}

function applyLayout(layout) {
  for (const id of Object.keys(SPEC)) {
    const e = layout[id], o = objects[id];
    o.position.set(e.x, 0, e.z);
    o.rotation.set(0, THREE.MathUtils.degToRad(e.rotY), 0);
    o.visible = e.visible;
  }
  refreshSelection();
}

function checkValue(id, key, v) {
  const b = boundsFor(id);
  if (typeof v !== 'number' || !Number.isFinite(v)) return `${id}.${key} must be a finite number`;
  if (key === 'x' && (v < b.xMin || v > b.xMax)) return `${id}.x = ${v} is outside [${b.xMin}, ${b.xMax}]`;
  if (key === 'z' && (v < b.zMin || v > b.zMax)) return `${id}.z = ${v} is outside [${b.zMin}, ${b.zMax}]`;
  if (key === 'rotY' && (v < -ROT_LIMIT || v > ROT_LIMIT)) return `${id}.rotY = ${v} is outside [-${ROT_LIMIT}, ${ROT_LIMIT}]`;
  return null;
}

function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

// Returns { layout } on success or { errors } on failure; never touches the scene.
function validateSnapshot(data) {
  const errors = [];
  if (!isPlainObject(data)) return { errors: ['Root must be a JSON object'] };
  if (data.format !== FORMAT) errors.push(`"format" must be "${FORMAT}"`);
  if (data.version !== 1) errors.push('"version" must be 1');
  if (!Array.isArray(data.elements)) return { errors: [...errors, '"elements" must be an array'] };

  const layout = {};
  const seen = new Set();
  const walk = (nodes, parentId, path) => {
    if (!Array.isArray(nodes)) { errors.push(`${path} must be an array`); return; }
    const expected = parentId === null ? TOP_LEVEL : CHILDREN[parentId];
    nodes.forEach((n, i) => {
      const p = `${path}[${i}]`;
      if (!isPlainObject(n)) { errors.push(`${p} must be an object`); return; }
      if (typeof n.id !== 'string' || !(n.id in SPEC)) { errors.push(`${p}.id is unknown: ${JSON.stringify(n.id)}`); return; }
      if (seen.has(n.id)) { errors.push(`${p}: duplicate id "${n.id}"`); return; }
      seen.add(n.id);
      if (!expected.includes(n.id)) {
        errors.push(`${p}: "${n.id}" must be ${SPEC[n.id].parent === null ? 'top-level' : `a child of "${SPEC[n.id].parent}"`}`);
      }
      for (const k of ['x', 'z', 'rotY']) { const e = checkValue(n.id, k, n[k]); if (e) errors.push(e); }
      if (typeof n.visible !== 'boolean') errors.push(`${n.id}.visible must be a boolean`);
      layout[n.id] = { x: n.x, z: n.z, rotY: n.rotY, visible: n.visible };
      if (n.children !== undefined || CHILDREN[n.id]?.length) {
        if (CHILDREN[n.id] === undefined && n.children !== undefined) errors.push(`${n.id} cannot have children`);
        else walk(n.children ?? [], n.id, `${p}.children`);
      }
    });
  };
  walk(data.elements, null, 'elements');
  for (const id of Object.keys(SPEC)) if (!seen.has(id)) errors.push(`missing element "${id}"`);
  return errors.length ? { errors } : { layout };
}

function toSnapshot(layout, name) {
  const node = (id) => {
    const n = { id, ...layout[id] };
    if (CHILDREN[id] !== undefined) n.children = CHILDREN[id].map(node);
    return n;
  };
  return { format: FORMAT, version: 1, name: name ?? null, savedAt: new Date().toISOString(), elements: TOP_LEVEL.map(node) };
}

/* ---------- UI ---------- */
const $ = (id) => document.getElementById(id);
const ui = {
  select: $('elementSelect'), info: $('elementInfo'), x: $('posX'), z: $('posZ'), rot: $('rotY'), vis: $('visible'),
  apply: $('applyBtn'), elMsg: $('elementMsg'), hudSel: $('hudSel'), hudCam: $('hudCam'),
  revName: $('revName'), revSelect: $('revSelect'), revMsg: $('revMsg'),
  json: $('jsonText'), jsonMsg: $('jsonMsg'), fileInput: $('fileInput')
};
function say(el, text, ok) { el.textContent = text; el.className = 'msg ' + (ok ? 'ok' : 'err'); }

for (const [id, s] of Object.entries(SPEC)) {
  const opt = document.createElement('option');
  opt.value = id;
  opt.textContent = s.label;
  ui.select.appendChild(opt);
}

function selectedId() { return ui.select.value; }

function refreshSelection() {
  const id = selectedId();
  const o = objects[id];
  const b = boundsFor(id);
  ui.x.value = round(o.position.x);
  ui.z.value = round(o.position.z);
  ui.rot.value = round(THREE.MathUtils.radToDeg(o.rotation.y));
  ui.vis.checked = o.visible;
  for (const [inp, lo, hi] of [[ui.x, b.xMin, b.xMax], [ui.z, b.zMin, b.zMax], [ui.rot, -ROT_LIMIT, ROT_LIMIT]]) {
    inp.min = lo; inp.max = hi; inp.classList.remove('invalid');
  }
  const scope = SPEC[id].parent ? `local to ${SPEC[SPEC[id].parent].label}` : 'room';
  ui.info.textContent = `Bounds (${scope}): X ${b.xMin}…${b.xMax}, Z ${b.zMin}…${b.zMax}, rotation ±${ROT_LIMIT}°`;
  ui.hudSel.textContent = SPEC[id].label;
  selHelper.setFromObject(o);
  selHelper.visible = o.visible && (!SPEC[id].parent || objects[SPEC[id].parent].visible);
}

function parseField(inp) {
  const raw = inp.value.trim();
  return raw === '' ? NaN : Number(raw);
}

function applyTransform() {
  const id = selectedId();
  const vals = { x: parseField(ui.x), z: parseField(ui.z), rotY: parseField(ui.rot) };
  const inputs = { x: ui.x, z: ui.z, rotY: ui.rot };
  const errors = [];
  for (const k of Object.keys(vals)) {
    const e = checkValue(id, k, vals[k]);
    inputs[k].classList.toggle('invalid', !!e);
    if (e) errors.push(e);
  }
  if (errors.length) { say(ui.elMsg, 'Rejected: ' + errors.join('; '), false); return false; }
  const o = objects[id];
  o.position.set(vals.x, 0, vals.z);
  o.rotation.set(0, THREE.MathUtils.degToRad(vals.rotY), 0);
  o.visible = ui.vis.checked;
  refreshSelection();
  say(ui.elMsg, `Applied to ${SPEC[id].label}.`, true);
  return true;
}

ui.select.addEventListener('change', () => { refreshSelection(); ui.elMsg.textContent = ''; });
ui.apply.addEventListener('click', applyTransform);
for (const inp of [ui.x, ui.z, ui.rot]) {
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyTransform(); });
  inp.addEventListener('change', applyTransform);
}
ui.vis.addEventListener('change', () => {
  objects[selectedId()].visible = ui.vis.checked;
  refreshSelection();
  say(ui.elMsg, `${SPEC[selectedId()].label} ${ui.vis.checked ? 'shown' : 'hidden'}.`, true);
});

/* Camera bookmarks */
const BOOKMARKS = {
  overview: { label: 'Overview', pos: [8.5, 7.5, 10], target: [0, 0.6, -0.5] },
  person: { label: 'Person view', pos: [0, 1.6, 4.6], target: [-0.8, 1.2, -2.5] }
};
let camAnim = null;
function goBookmark(key, instant) {
  const b = BOOKMARKS[key];
  ui.hudCam.textContent = b.label;
  const toPos = new THREE.Vector3(...b.pos), toTgt = new THREE.Vector3(...b.target);
  if (instant) { camera.position.copy(toPos); controls.target.copy(toTgt); controls.update(); camAnim = null; return; }
  camAnim = { fromPos: camera.position.clone(), fromTgt: controls.target.clone(), toPos, toTgt, t0: performance.now(), dur: 700 };
}
$('camOverview').addEventListener('click', () => goBookmark('overview'));
$('camPerson').addEventListener('click', () => goBookmark('person'));
controls.addEventListener('start', () => { camAnim = null; ui.hudCam.textContent = 'Free orbit'; });

/* Revisions */
function readRevisions() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return isPlainObject(parsed) ? parsed : {};
  } catch { return {}; }
}
function writeRevisions(revs) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(revs)); return true; } catch { return false; }
}
function renderRevisions(selectName) {
  const revs = readRevisions();
  const names = Object.keys(revs).sort((a, b) => a.localeCompare(b));
  ui.revSelect.innerHTML = '';
  if (!names.length) {
    const o = document.createElement('option');
    o.value = ''; o.textContent = '(no saved revisions)';
    ui.revSelect.appendChild(o);
  }
  for (const n of names) {
    const o = document.createElement('option');
    o.value = n;
    o.textContent = `${n} — ${new Date(revs[n].savedAt).toLocaleString()}`;
    ui.revSelect.appendChild(o);
  }
  if (selectName && names.includes(selectName)) ui.revSelect.value = selectName;
}

$('saveRev').addEventListener('click', () => {
  const name = ui.revName.value.trim();
  if (!name) { say(ui.revMsg, 'Enter a revision name first.', false); return; }
  const revs = readRevisions();
  const existed = name in revs;
  revs[name] = toSnapshot(currentLayout(), name);
  if (!writeRevisions(revs)) { say(ui.revMsg, 'Could not write to local storage.', false); return; }
  renderRevisions(name);
  say(ui.revMsg, `${existed ? 'Overwrote' : 'Saved'} revision "${name}".`, true);
});
$('loadRev').addEventListener('click', () => {
  const name = ui.revSelect.value;
  const snap = readRevisions()[name];
  if (!name || !snap) { say(ui.revMsg, 'Select a saved revision to load.', false); return; }
  const res = validateSnapshot(snap);
  if (res.errors) { say(ui.revMsg, `Revision "${name}" is invalid; scene unchanged. ${res.errors[0]}`, false); return; }
  applyLayout(res.layout);
  ui.revName.value = name;
  say(ui.revMsg, `Loaded revision "${name}".`, true);
});
$('deleteRev').addEventListener('click', () => {
  const name = ui.revSelect.value;
  const revs = readRevisions();
  if (!name || !(name in revs)) { say(ui.revMsg, 'Select a saved revision to delete.', false); return; }
  delete revs[name];
  writeRevisions(revs);
  renderRevisions();
  say(ui.revMsg, `Deleted revision "${name}".`, true);
});
$('resetLayout').addEventListener('click', () => {
  applyLayout(cloneLayout(DEFAULT_LAYOUT));
  say(ui.revMsg, 'Layout reset to default.', true);
});

/* JSON export / import */
function exportJson() {
  const text = JSON.stringify(toSnapshot(currentLayout(), ui.revName.value.trim() || null), null, 2);
  ui.json.value = text;
  return text;
}
$('exportBtn').addEventListener('click', () => { exportJson(); say(ui.jsonMsg, 'Current layout exported below.', true); });
$('downloadBtn').addEventListener('click', () => {
  const blob = new Blob([exportJson()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'exhibit-layout.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  say(ui.jsonMsg, 'Downloaded exhibit-layout.json.', true);
});
function importText(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { say(ui.jsonMsg, `Import rejected (invalid JSON): ${e.message}. Scene unchanged.`, false); return false; }
  const res = validateSnapshot(data);
  if (res.errors) {
    const more = res.errors.length > 3 ? ` (+${res.errors.length - 3} more)` : '';
    say(ui.jsonMsg, `Import rejected; scene unchanged. ${res.errors.slice(0, 3).join('; ')}${more}`, false);
    return false;
  }
  applyLayout(res.layout);
  say(ui.jsonMsg, 'Import applied.', true);
  return true;
}
$('importBtn').addEventListener('click', () => importText(ui.json.value));
$('fileBtn').addEventListener('click', () => ui.fileInput.click());
ui.fileInput.addEventListener('change', async () => {
  const f = ui.fileInput.files[0];
  if (f) { const t = await f.text(); ui.json.value = t; importText(t); }
  ui.fileInput.value = '';
});

/* ---------- Boot & loop ---------- */
function resize() {
  const w = viewport.clientWidth, h = viewport.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(h, 1);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(viewport);
resize();

applyLayout(cloneLayout(DEFAULT_LAYOUT));
renderRevisions();
exportJson();
goBookmark('overview', true);

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
renderer.setAnimationLoop((now) => {
  if (camAnim) {
    const t = Math.min(1, (now - camAnim.t0) / camAnim.dur), k = ease(t);
    camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, k);
    controls.target.lerpVectors(camAnim.fromTgt, camAnim.toTgt, k);
    if (t >= 1) camAnim = null;
  }
  sculpture.rotation.y = now * 0.0005;
  controls.update();
  const o = objects[selectedId()];
  if (o) selHelper.setFromObject(o);
  renderer.render(scene, camera);
});

window.exhibitStudio = { currentLayout, validateSnapshot, importText, applyTransform, objects, ROOM };
