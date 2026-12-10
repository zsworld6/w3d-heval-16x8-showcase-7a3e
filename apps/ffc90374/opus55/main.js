import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DEFAULT_POINTS = [
  [0.10, 0.10, 0.10], [0.90, 0.15, 0.12], [0.15, 0.88, 0.10], [0.12, 0.12, 0.90],
  [0.55, 0.50, 0.45], [0.92, 0.90, 0.85], [0.50, 0.08, 0.60], [0.85, 0.55, 0.92],
];
const TETS = [
  [0, 1, 2, 4], [0, 1, 3, 4], [0, 2, 3, 4], [1, 2, 5, 4],
  [1, 3, 6, 4], [1, 5, 7, 4], [3, 5, 7, 4], [2, 3, 5, 4],
];
const TET_COLORS = [0x4fa3ff, 0xff8c42, 0x5ed67a, 0xd96bff, 0xffd24a, 0x4fe0d0, 0xff5c7a, 0xa0b4ff];

const state = {
  points: DEFAULT_POINTS.map(p => p.slice()),
  periodic: true,
  showPoints: true,
  showTets: true,
  showLinks: true,
};

const minImage = d => d - Math.round(d);
const wrap01 = v => v - Math.floor(v);
const round6 = v => Math.round(v * 1e6) / 1e6;

function unwrappedTet(t) {
  const base = state.points[t[0]];
  return t.map((idx, k) => {
    const p = state.points[idx];
    if (k === 0 || !state.periodic) return p.slice();
    return [0, 1, 2].map(a => base[a] + minImage(p[a] - base[a]));
  });
}

function barycenter(t) {
  const verts = unwrappedTet(t);
  const c = [0, 1, 2].map(a => verts.reduce((s, v) => s + v[a], 0) / 4);
  return state.periodic ? c.map(wrap01) : c;
}

function computeAdjacency() {
  const faces = new Map();
  TETS.forEach((t, ti) => {
    for (let skip = 0; skip < 4; skip++) {
      const key = t.filter((_, k) => k !== skip).slice().sort((a, b) => a - b).join('-');
      if (!faces.has(key)) faces.set(key, []);
      faces.get(key).push(ti);
    }
  });
  const links = [];
  for (const [face, owners] of faces) {
    for (let i = 0; i < owners.length; i++)
      for (let j = i + 1; j < owners.length; j++)
        links.push({ a: owners[i], b: owners[j], face: face.split('-').map(Number) });
  }
  return links;
}
const ADJ = computeAdjacency();

function computeLinks(bary) {
  return ADJ.map(({ a, b, face }) => {
    const start = bary[a].slice();
    const end = state.periodic
      ? [0, 1, 2].map(k => start[k] + minImage(bary[b][k] - start[k]))
      : bary[b].slice();
    return { a, b, face, start, end };
  });
}

const container = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0f1420);
const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
camera.position.set(2.1, 1.6, 2.3);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0.5, 0.5, 0.5);
controls.enableDamping = true;
controls.update();

scene.add(new THREE.AmbientLight(0xffffff, 0.6));
const dir = new THREE.DirectionalLight(0xffffff, 1.2);
dir.position.set(3, 4, 2);
scene.add(dir);

const cube = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
  new THREE.LineBasicMaterial({ color: 0x6b7a99 })
);
cube.position.set(0.5, 0.5, 0.5);
scene.add(cube);

function makeLabel(text, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.font = 'bold 48px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 32, 34);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set(0.12, 0.12, 0.12);
  return s;
}
[['X', '#ff5555', [1, 0, 0]], ['Y', '#55ff77', [0, 1, 0]], ['Z', '#5599ff', [0, 0, 1]]].forEach(([name, col, d]) => {
  const v = new THREE.Vector3(...d);
  scene.add(new THREE.ArrowHelper(v, new THREE.Vector3(), 1.2, new THREE.Color(col).getHex(), 0.06, 0.035));
  const lbl = makeLabel(name, col);
  lbl.position.copy(v.multiplyScalar(1.3));
  scene.add(lbl);
});

const pointsGroup = new THREE.Group(); pointsGroup.name = 'points';
const tetsGroup = new THREE.Group(); tetsGroup.name = 'tetrahedra';
const dualGroup = new THREE.Group(); dualGroup.name = 'dual';
scene.add(pointsGroup, tetsGroup, dualGroup);

const sphereGeo = new THREE.SphereGeometry(0.025, 20, 14);
const pointMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
const selMat = new THREE.MeshStandardMaterial({ color: 0xffcc33, emissive: 0x553300, roughness: 0.4 });
const pointMeshes = state.points.map((_, i) => {
  const m = new THREE.Mesh(sphereGeo, pointMat);
  m.name = `point-${i}`;
  pointsGroup.add(m);
  return m;
});

const tetMeshes = TETS.map((_, i) => {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: TET_COLORS[i], transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false,
  }));
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
  const edges = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: TET_COLORS[i], transparent: true, opacity: 0.7 }));
  const grp = new THREE.Group();
  grp.name = `tet-${i}`;
  grp.add(mesh, edges);
  tetsGroup.add(grp);
  return { mesh, edges };
});

const baryGeo = new THREE.OctahedronGeometry(0.022);
const baryMeshes = TETS.map((_, i) => {
  const m = new THREE.Mesh(baryGeo, new THREE.MeshStandardMaterial({ color: TET_COLORS[i], emissive: TET_COLORS[i], emissiveIntensity: 0.5 }));
  m.name = `bary-${i}`;
  dualGroup.add(m);
  return m;
});
const linkGeo = new THREE.BufferGeometry();
linkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ADJ.length * 6), 3));
const linkLines = new THREE.LineSegments(linkGeo, new THREE.LineBasicMaterial({ color: 0xffe680 }));
linkLines.name = 'dual-links';
dualGroup.add(linkLines);

const FACE_IDX = [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]];
const EDGE_IDX = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
let current = { bary: [], links: [] };

function updateGeometry() {
  state.points.forEach((p, i) => pointMeshes[i].position.set(...p));
  TETS.forEach((t, i) => {
    const v = unwrappedTet(t);
    const pos = tetMeshes[i].mesh.geometry.attributes.position;
    FACE_IDX.forEach((f, fi) => f.forEach((vi, k) => pos.setXYZ(fi * 3 + k, ...v[vi])));
    pos.needsUpdate = true;
    tetMeshes[i].mesh.geometry.computeVertexNormals();
    tetMeshes[i].mesh.geometry.computeBoundingSphere();
    const epos = tetMeshes[i].edges.geometry.attributes.position;
    EDGE_IDX.forEach(([a, b], ei) => { epos.setXYZ(ei * 2, ...v[a]); epos.setXYZ(ei * 2 + 1, ...v[b]); });
    epos.needsUpdate = true;
    tetMeshes[i].edges.geometry.computeBoundingSphere();
  });
  const bary = TETS.map(barycenter);
  bary.forEach((c, i) => baryMeshes[i].position.set(...c));
  const links = computeLinks(bary);
  const lpos = linkGeo.attributes.position;
  links.forEach((l, i) => { lpos.setXYZ(i * 2, ...l.start); lpos.setXYZ(i * 2 + 1, ...l.end); });
  lpos.needsUpdate = true;
  linkGeo.computeBoundingSphere();
  current = { bary, links };
  updateStatus();
}

function updateVisibility() {
  pointsGroup.visible = state.showPoints;
  tetsGroup.visible = state.showTets;
  dualGroup.visible = state.showLinks;
}

function resize() {
  const w = container.clientWidth || window.innerWidth;
  const h = container.clientHeight || window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

const $ = id => document.getElementById(id);
const ui = {
  periodic: $('periodic'), showPoints: $('showPoints'), showTets: $('showTets'), showLinks: $('showLinks'),
  select: $('pointSelect'), x: $('inX'), y: $('inY'), z: $('inZ'),
  apply: $('applyBtn'), error: $('error'), exportBtn: $('exportBtn'), reset: $('resetBtn'),
  out: $('exportOut'), status: $('status'),
};

state.points.forEach((_, i) => {
  const o = document.createElement('option');
  o.value = String(i);
  o.textContent = `P${i}`;
  ui.select.appendChild(o);
});

function selectedIndex() { return Number(ui.select.value); }

function fillInputs() {
  const p = state.points[selectedIndex()];
  [ui.x, ui.y, ui.z].forEach((inp, a) => { inp.value = String(round6(p[a])); inp.classList.remove('invalid'); });
  pointMeshes.forEach((m, i) => { m.material = i === selectedIndex() ? selMat : pointMat; });
}

function setError(msg) { ui.error.textContent = msg; }

function updateStatus() {
  ui.status.textContent = `${state.periodic ? 'Periodic' : 'Non-periodic'} · ${state.points.length} points · ${TETS.length} tetrahedra · ${current.links.length} dual links`;
}

function syncControls() {
  ui.periodic.checked = state.periodic;
  ui.showPoints.checked = state.showPoints;
  ui.showTets.checked = state.showTets;
  ui.showLinks.checked = state.showLinks;
}

ui.periodic.addEventListener('change', () => { state.periodic = ui.periodic.checked; updateGeometry(); });
[['showPoints', 'showPoints'], ['showTets', 'showTets'], ['showLinks', 'showLinks']].forEach(([el, key]) => {
  ui[el].addEventListener('change', () => { state[key] = ui[el].checked; updateVisibility(); });
});
ui.select.addEventListener('change', () => { setError(''); fillInputs(); });

function applyEdit() {
  const names = ['X', 'Y', 'Z'];
  const inputs = [ui.x, ui.y, ui.z];
  const errors = [];
  const vals = inputs.map((inp, a) => {
    const raw = inp.value.trim();
    const v = raw === '' ? NaN : Number(raw);
    let bad = false;
    if (!Number.isFinite(v)) { errors.push(`${names[a]} must be a number (got "${raw}")`); bad = true; }
    else if (v < 0 || v > 1) { errors.push(`${names[a]} = ${v} is outside the unit cube [0, 1]`); bad = true; }
    inp.classList.toggle('invalid', bad);
    return v;
  });
  if (errors.length) { setError(`Rejected: ${errors.join('; ')}. Geometry unchanged.`); return; }
  setError('');
  state.points[selectedIndex()] = vals;
  updateGeometry();
  fillInputs();
}
ui.apply.addEventListener('click', applyEdit);
[ui.x, ui.y, ui.z].forEach(inp => inp.addEventListener('keydown', e => { if (e.key === 'Enter') applyEdit(); }));

function exportData() {
  const r = v => v.map(round6);
  return {
    mode: state.periodic ? 'periodic' : 'non-periodic',
    periodic: state.periodic,
    points: state.points.map(r),
    tetrahedra: TETS.map(t => t.slice()),
    barycenters: current.bary.map(r),
    links: current.links.map(l => ({ a: l.a, b: l.b, face: l.face, start: r(l.start), end: r(l.end) })),
  };
}
ui.exportBtn.addEventListener('click', () => {
  const json = JSON.stringify(exportData(), null, 2);
  ui.out.value = json;
  try {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'centroid-cells.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (_) { /* textarea still holds the export */ }
});

ui.reset.addEventListener('click', () => {
  state.points = DEFAULT_POINTS.map(p => p.slice());
  Object.assign(state, { periodic: true, showPoints: true, showTets: true, showLinks: true });
  ui.select.value = '0';
  ui.out.value = '';
  setError('');
  syncControls();
  updateVisibility();
  updateGeometry();
  fillInputs();
});

window.addEventListener('resize', resize);
if (window.innerWidth / window.innerHeight < 0.8) camera.position.set(2.7, 2.0, 3.0);
resize();
controls.update();
ui.select.value = '0';
syncControls();
updateVisibility();
updateGeometry();
fillInputs();

window.workbench = { state, exportData, scene, TETS };

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
