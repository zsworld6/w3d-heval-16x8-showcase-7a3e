import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const PALETTE = {
  amber: 0xffb020, coral: 0xff6f61, sky: 0x4fb3ff,
  lilac: 0xb48cff, ice: 0xc8f0ff, mint: 0x4fe0a6,
};
const NAMES = Object.keys(PALETTE);
const COUNT = 48;
const DEFAULT_CAM = new THREE.Vector3(22, 16, 26);
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0);

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const viewport = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07090d);
scene.fog = new THREE.Fog(0x07090d, 45, 95);

const persp = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 300);
const defaultCamPos = () => DEFAULT_CAM.clone().multiplyScalar(window.innerWidth / window.innerHeight < 0.8 ? 1.55 : 1);
persp.position.copy(defaultCamPos());
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 500);
let activeCamera = persp;

const controls = new OrbitControls(persp, renderer.domElement);
controls.enableDamping = true;
controls.target.copy(DEFAULT_TARGET);
controls.update();

scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x1a1410, 0.9));
const key = new THREE.DirectionalLight(0xffffff, 1.6);
key.position.set(10, 20, 12);
scene.add(key);
const fill = new THREE.DirectionalLight(0x88aaff, 0.5);
fill.position.set(-14, 6, -10);
scene.add(fill);

const grid = new THREE.GridHelper(60, 30, 0x243044, 0x151c28);
grid.position.y = -8;
scene.add(grid);

function makeRibbonPoints(rand) {
  const n = 7 + Math.floor(rand() * 6);
  const origin = new THREE.Vector3((rand() - 0.5) * 30, (rand() - 0.5) * 10, (rand() - 0.5) * 30);
  const heading = rand() * Math.PI * 2;
  const pts = [origin.clone()];
  let dir = new THREE.Vector3(Math.cos(heading), (rand() - 0.5) * 0.6, Math.sin(heading)).normalize();
  for (let i = 1; i < n; i++) {
    const turn = (rand() - 0.5) * 1.1;
    dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
    dir.y = THREE.MathUtils.clamp(dir.y + (rand() - 0.5) * 0.5, -0.7, 0.7);
    dir.normalize();
    const step = 1.4 + rand() * 2.2;
    pts.push(pts[i - 1].clone().addScaledVector(dir, step));
  }
  return pts;
}

function polylineLength(pts) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += pts[i].distanceTo(pts[i - 1]);
  return len;
}

function buildRibbonGeometry(pts, width, twist) {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const segs = pts.length * 12;
  const samples = curve.getSpacedPoints(segs);
  const positions = [];
  const indices = [];
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const a = samples[Math.max(0, i - 1)];
    const b = samples[Math.min(segs, i + 1)];
    tangent.subVectors(b, a).normalize();
    side.crossVectors(tangent, up);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize().applyAxisAngle(tangent, twist * (i / segs) * Math.PI * 2);
    const p = samples[i];
    positions.push(p.x - side.x * width, p.y - side.y * width, p.z - side.z * width);
    positions.push(p.x + side.x * width, p.y + side.y * width, p.z + side.z * width);
    if (i < segs) {
      const k = i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return { geo, samples };
}

const ribbons = [];
const ribbonGroup = new THREE.Group();
scene.add(ribbonGroup);
const rand = mulberry32(20241210);
for (let id = 0; id < COUNT; id++) {
  const pts = makeRibbonPoints(rand);
  const width = 0.18 + rand() * 0.22;
  const twist = (rand() - 0.5) * 1.5;
  const defaultColor = NAMES[id % NAMES.length];
  const { geo, samples } = buildRibbonGeometry(pts, width, twist);
  const mat = new THREE.MeshStandardMaterial({
    color: PALETTE[defaultColor], roughness: 0.45, metalness: 0.15,
    side: THREE.DoubleSide, transparent: true, opacity: 1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.id = id;
  const lineGeo = new THREE.BufferGeometry().setFromPoints(samples);
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }));
  line.visible = false;
  line.raycast = () => {};
  mesh.add(line);
  ribbonGroup.add(mesh);
  ribbons.push({ id, pts, length: polylineLength(pts), defaultColor, color: defaultColor, mesh, line });
}

const ui = {
  selId: document.getElementById('selId'),
  selLen: document.getElementById('selLen'),
  selColor: document.getElementById('selColor'),
  hoverId: document.getElementById('hoverId'),
  idInput: document.getElementById('idInput'),
  idError: document.getElementById('idError'),
  idRange: document.getElementById('idRange'),
  palette: document.getElementById('palette'),
  clearColors: document.getElementById('clearColors'),
  inspectBtn: document.getElementById('inspectBtn'),
  resetCam: document.getElementById('resetCam'),
  modeBadge: document.getElementById('modeBadge'),
};
ui.idRange.textContent = `(0–${COUNT - 1})`;

const swatches = {};
for (const name of NAMES) {
  const b = document.createElement('button');
  b.className = 'swatch';
  b.dataset.color = name;
  b.title = `Recolor selected ribbon ${name}`;
  b.disabled = true;
  b.innerHTML = `<i style="background:#${PALETTE[name].toString(16).padStart(6, '0')}"></i><span>${name}</span>`;
  b.addEventListener('click', () => recolorSelected(name));
  ui.palette.appendChild(b);
  swatches[name] = b;
}

let selected = null;
let hovered = null;
let inspect = false;

function applyVisuals() {
  for (const r of ribbons) {
    const mat = r.mesh.material;
    mat.color.setHex(PALETTE[r.color]);
    const isSel = r === selected;
    const isHov = r === hovered && !isSel;
    mat.emissive.setHex(isSel ? PALETTE[r.color] : isHov ? 0xffffff : 0x000000);
    mat.emissiveIntensity = isSel ? 0.55 : isHov ? 0.25 : 0;
    mat.opacity = selected && !isSel && !isHov ? 0.35 : 1;
    mat.depthWrite = mat.opacity === 1;
    r.line.visible = isSel || isHov;
    r.line.material.color.setHex(isSel ? 0xffffff : 0xdfe6ef);
    r.line.material.opacity = isSel ? 0.95 : 0.6;
    r.mesh.visible = !inspect || isSel;
  }
}

function updatePanel() {
  if (selected) {
    ui.selId.textContent = `#${selected.id}`;
    ui.selLen.textContent = `${selected.length.toFixed(2)} u`;
    ui.selColor.textContent = selected.color;
  } else {
    ui.selId.textContent = ui.selLen.textContent = ui.selColor.textContent = '—';
  }
  for (const name of NAMES) {
    swatches[name].disabled = !selected;
    swatches[name].classList.toggle('current', !!selected && selected.color === name);
  }
  ui.inspectBtn.disabled = !selected;
  ui.inspectBtn.setAttribute('aria-pressed', String(inspect));
  ui.modeBadge.textContent = inspect ? `Inspect #${selected.id}` : 'Orbit';
  ui.modeBadge.classList.toggle('on', inspect);
}

function showError(msg) {
  ui.idError.textContent = msg;
  ui.idError.hidden = !msg;
  ui.idInput.classList.toggle('bad', !!msg);
}

function select(r) {
  if (inspect && r !== selected) setInspect(false);
  selected = r;
  ui.idInput.value = r ? String(r.id) : '';
  showError('');
  applyVisuals();
  updatePanel();
}

function setHover(r) {
  if (r === hovered) return;
  hovered = r;
  ui.hoverId.textContent = r ? `#${r.id}` : '—';
  renderer.domElement.style.cursor = r ? 'pointer' : 'default';
  applyVisuals();
}

function recolorSelected(name) {
  if (!selected) return;
  selected.color = name;
  applyVisuals();
  updatePanel();
}

ui.clearColors.addEventListener('click', () => {
  for (const r of ribbons) r.color = r.defaultColor;
  applyVisuals();
  updatePanel();
});

ui.idInput.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const raw = ui.idInput.value.trim();
  if (!/^[+-]?\d+$/.test(raw)) {
    showError(`"${raw || '(empty)'}" is not an integer ID.`);
    return;
  }
  const id = Number(raw);
  if (id < 0 || id >= COUNT) {
    showError(`ID ${id} is out of range (0–${COUNT - 1}).`);
    return;
  }
  select(ribbons[id]);
});
ui.idInput.addEventListener('input', () => showError(''));

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function pick(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, activeCamera);
  const targets = ribbons.filter((r) => r.mesh.visible).map((r) => r.mesh);
  const hit = raycaster.intersectObjects(targets, false)[0];
  return hit ? ribbons[hit.object.userData.id] : null;
}

let downPos = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downPos = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downPos) return;
  const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  downPos = null;
  if (moved > 5) return;
  const r = pick(e);
  if (r) select(r);
  else select(null);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  setHover(pick(e));
});
renderer.domElement.addEventListener('pointerleave', () => setHover(null));

function frameInspect() {
  if (!selected) return;
  const pts = selected.line.geometry.attributes.position;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i < pts.count; i++) center.add(v.fromBufferAttribute(pts, i));
  center.divideScalar(pts.count);
  let sxx = 0, szz = 0, sxz = 0;
  for (let i = 0; i < pts.count; i++) {
    v.fromBufferAttribute(pts, i).sub(center);
    sxx += v.x * v.x; szz += v.z * v.z; sxz += v.x * v.z;
  }
  const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const major = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
  const viewDir = new THREE.Vector3(-major.z, 0, major.x);
  ortho.up.set(0, 1, 0);
  ortho.position.copy(center).addScaledVector(viewDir, 100);
  ortho.lookAt(center);
  ortho.updateMatrixWorld();
  const inv = ortho.matrixWorldInverse;
  const min = new THREE.Vector2(Infinity, Infinity);
  const max = new THREE.Vector2(-Infinity, -Infinity);
  const pos = selected.mesh.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(inv);
    min.min(v); max.max(v);
  }
  const cx = (min.x + max.x) / 2, cy = (min.y + max.y) / 2;
  ortho.position.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(ortho.quaternion), cx);
  ortho.position.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(ortho.quaternion), cy);
  const aspect = window.innerWidth / window.innerHeight;
  const mobile = window.innerWidth <= 640;
  let halfW = (max.x - min.x) / 2;
  let halfH = (max.y - min.y) / 2;
  const pad = 1.25;
  halfW *= pad; halfH *= pad;
  const verticalShare = mobile ? 0.45 : 1;
  halfH /= verticalShare;
  if (halfW / halfH > aspect) halfH = halfW / aspect; else halfW = halfH * aspect;
  const shiftY = mobile ? -halfH * (1 - verticalShare) * 0.9 : 0;
  const shiftX = !mobile ? halfW * 0.2 : 0;
  ortho.left = -halfW + shiftX; ortho.right = halfW + shiftX;
  ortho.top = halfH + shiftY; ortho.bottom = -halfH + shiftY;
  ortho.near = 0.1; ortho.far = 300;
  ortho.updateProjectionMatrix();
}

function setInspect(on) {
  on = on && !!selected;
  if (on === inspect) return;
  inspect = on;
  controls.enabled = !on;
  if (on) {
    frameInspect();
    activeCamera = ortho;
    grid.visible = false;
  } else {
    activeCamera = persp;
    grid.visible = true;
  }
  applyVisuals();
  updatePanel();
}

ui.inspectBtn.addEventListener('click', () => setInspect(!inspect));
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'i' || e.key === 'I') {
    if (!selected) return;
    e.preventDefault();
    setInspect(!inspect);
  } else if (e.key === 'Escape' && inspect) {
    setInspect(false);
  }
});

function resetCamera() {
  setInspect(false);
  persp.position.copy(defaultCamPos());
  controls.target.copy(DEFAULT_TARGET);
  persp.up.set(0, 1, 0);
  controls.update();
}
ui.resetCam.addEventListener('click', resetCamera);

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  persp.aspect = w / h;
  persp.fov = w <= 640 ? 68 : 50;
  persp.updateProjectionMatrix();
  if (inspect) frameInspect();
}
window.addEventListener('resize', onResize);
onResize();

applyVisuals();
updatePanel();

renderer.setAnimationLoop(() => {
  if (!inspect) controls.update();
  renderer.render(scene, activeCamera);
});

window.ribbonInspector = {
  get selectedId() { return selected ? selected.id : null; },
  get hoveredId() { return hovered ? hovered.id : null; },
  get inspect() { return inspect; },
  count: COUNT,
  select: (id) => select(ribbons[id] ?? null),
  setInspect,
  resetCamera,
};
