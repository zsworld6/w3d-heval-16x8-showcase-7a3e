import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DEFAULTS = { amplitude: 2.5, wavelength: 12, phase: 0, resolution: 96 };
const LIMITS = {
  amplitude: { min: 0.1, max: 6, label: 'Amplitude' },
  wavelength: { min: 2, max: 40, label: 'Wavelength' },
  phase: { min: -360, max: 360, label: 'Phase' },
  resolution: { min: 8, max: 256, label: 'Grid resolution', integer: true },
};
const SIZE = 60;
const SEABED_DEPTH = -6;

const container = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05263d);
scene.fog = new THREE.Fog(0x05263d, 70, 160);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(38, 30, 46);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, SEABED_DEPTH, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 10;
controls.maxDistance = 150;
controls.update();

scene.add(new THREE.HemisphereLight(0xbfe6ff, 0x1a2a1a, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(30, 50, 20);
scene.add(sun);
const fill = new THREE.DirectionalLight(0x6fb6ff, 0.5);
fill.position.set(-30, 20, -25);
scene.add(fill);

const terrainMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.9, metalness: 0.05, flatShading: false,
});
let terrain = null;

const water = new THREE.Mesh(
  new THREE.PlaneGeometry(SIZE * 1.15, SIZE * 1.15),
  new THREE.MeshStandardMaterial({
    color: 0x3fa7e0, transparent: true, opacity: 0.28, roughness: 0.2, metalness: 0.1,
    side: THREE.DoubleSide, depthWrite: false,
  }),
);
water.rotation.x = -Math.PI / 2;
water.position.y = 0;
water.renderOrder = 2;
water.raycast = () => {};
scene.add(water);

const probe = new THREE.Group();
const probeSphere = new THREE.Mesh(
  new THREE.SphereGeometry(0.55, 24, 16),
  new THREE.MeshStandardMaterial({ color: 0xffc43d, emissive: 0xff8a00, emissiveIntensity: 0.6 }),
);
const probeLine = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]),
  new THREE.LineBasicMaterial({ color: 0xffc43d }),
);
probe.add(probeSphere, probeLine);
probe.visible = false;
scene.add(probe);

function heightAt(x, z, { amplitude, wavelength, phase }) {
  const k = (Math.PI * 2) / wavelength;
  const p = THREE.MathUtils.degToRad(phase);
  const base = -(amplitude * 1.6 + 1.5);
  const h = Math.sin(x * k + p) * Math.cos(z * k * 0.8 + p * 0.5)
    + 0.35 * Math.sin((x + z) * k * 1.7 + p)
    + 0.15 * Math.cos((x - 2 * z) * k * 2.9 - p);
  return base + amplitude * h / 1.5;
}

const colorDeep = new THREE.Color(0x14324a);
const colorMid = new THREE.Color(0x3f7f72);
const colorHigh = new THREE.Color(0xd8c690);

function buildTerrain(params) {
  const res = params.resolution;
  const geometry = new THREE.PlaneGeometry(SIZE, SIZE, res, res);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = heightAt(pos.getX(i), pos.getZ(i), params);
    pos.setY(i, y);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const span = Math.max(maxY - minY, 1e-6);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - minY) / span;
    if (t < 0.5) c.copy(colorDeep).lerp(colorMid, t * 2);
    else c.copy(colorMid).lerp(colorHigh, (t - 0.5) * 2);
    c.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  if (terrain) {
    terrain.geometry.dispose();
    terrain.geometry = geometry;
  } else {
    terrain = new THREE.Mesh(geometry, terrainMaterial);
    terrain.name = 'seabed';
    scene.add(terrain);
  }
  clearProbe();
  statsEl.textContent = `${pos.count.toLocaleString()} vertices · depth ${minY.toFixed(2)} to ${maxY.toFixed(2)}`;
}

const form = document.getElementById('controls');
const inputs = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, document.getElementById(k)]));
const messageEl = document.getElementById('message');
const readoutEl = document.getElementById('probe-readout');
const statsEl = document.getElementById('stats');
let current = { ...DEFAULTS };

function showMessage(text, kind) {
  messageEl.textContent = text;
  messageEl.className = kind || '';
}

function readInputs() {
  const values = {};
  const errors = [];
  for (const [key, lim] of Object.entries(LIMITS)) {
    const el = inputs[key];
    const raw = el.value.trim();
    const num = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(raw) ? Number(raw) : NaN;
    let err = null;
    if (!Number.isFinite(num)) err = `${lim.label} must be a number.`;
    else if (lim.integer && !Number.isInteger(num)) err = `${lim.label} must be a whole number.`;
    else if (num < lim.min || num > lim.max) err = `${lim.label} must be between ${lim.min} and ${lim.max}.`;
    el.setAttribute('aria-invalid', err ? 'true' : 'false');
    if (err) errors.push(err);
    else values[key] = num;
  }
  return { values, errors };
}

function clearProbe() {
  probe.visible = false;
  readoutEl.textContent = 'Click the seabed to probe a vertex.';
}

function setInputs(params) {
  for (const key of Object.keys(DEFAULTS)) {
    inputs[key].value = String(params[key]);
    inputs[key].setAttribute('aria-invalid', 'false');
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const { values, errors } = readInputs();
  if (errors.length) {
    showMessage(`Not rebuilt: ${errors.join(' ')} Current terrain kept.`, 'error');
    return;
  }
  current = values;
  buildTerrain(current);
  showMessage('Terrain rebuilt.', 'ok');
});

document.getElementById('reset').addEventListener('click', () => {
  current = { ...DEFAULTS };
  setInputs(current);
  buildTerrain(current);
  showMessage('Defaults restored.', 'ok');
});

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const down = { x: 0, y: 0, id: null, time: 0 };
const DRAG_PX = 5;

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.button !== 0) { down.id = null; return; }
  down.x = e.clientX; down.y = e.clientY; down.id = e.pointerId; down.time = performance.now();
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (down.id !== e.pointerId) return;
  down.id = null;
  if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > DRAG_PX) return;
  pick(e.clientX, e.clientY);
});

renderer.domElement.addEventListener('pointercancel', () => { down.id = null; });

function pick(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObject(terrain, false)[0];
  if (!hit || !hit.face) return;
  const pos = terrain.geometry.attributes.position;
  const v = new THREE.Vector3();
  let best = -1;
  let bestDist = Infinity;
  for (const idx of [hit.face.a, hit.face.b, hit.face.c]) {
    v.fromBufferAttribute(pos, idx);
    terrain.localToWorld(v);
    const d = v.distanceToSquared(hit.point);
    if (d < bestDist) { bestDist = d; best = idx; }
  }
  v.fromBufferAttribute(pos, best);
  terrain.localToWorld(v);
  placeProbe(best, v);
}

function placeProbe(index, point) {
  probe.position.copy(point);
  const lineLen = Math.max(-point.y, 0.001);
  const linePos = probeLine.geometry.attributes.position;
  linePos.setXYZ(1, 0, lineLen, 0);
  linePos.needsUpdate = true;
  probeLine.geometry.computeBoundingSphere();
  probe.visible = true;
  readoutEl.textContent =
    `Vertex #${index}\nx: ${point.x.toFixed(3)}\ny: ${point.y.toFixed(3)}\nz: ${point.z.toFixed(3)}\n` +
    `Depth below sea level: ${(-point.y).toFixed(3)}`;
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

setInputs(current);
buildTerrain(current);

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime();
  water.position.y = Math.sin(t * 0.6) * 0.05;
  if (probe.visible) probeSphere.scale.setScalar(1 + 0.12 * Math.sin(t * 4));
  controls.update();
  renderer.render(scene, camera);
});

window.seabedSurvey = { scene, camera, controls, get terrain() { return terrain; }, probe, get params() { return { ...current }; } };
