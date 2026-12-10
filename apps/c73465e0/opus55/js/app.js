import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { Sky } from 'three/addons/objects/Sky.js';
import {
  STORAGE_KEY,
  SnapshotError,
  UnsupportedObjectError,
  serializeWorld,
  parseSnapshot,
  buildObjects,
  disposeObject,
} from './world-persistence.js';
import { initSketch } from './sketch.js';

const $ = (selector) => document.querySelector(selector);

const statusEl = $('#world-status');
const selectionNameEl = $('#selection-name');
const deleteButton = $('#delete-selected');

function setStatus(message, state = 'idle') {
  statusEl.textContent = message;
  statusEl.dataset.state = state;
}

function storageAvailable() {
  try {
    const probe = '__vibe-draw-probe__';
    window.localStorage.setItem(probe, probe);
    window.localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

// ---------- Scene ----------
const viewport = $('#world-viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
camera.position.set(6, 4.5, 8);

const sky = new Sky();
sky.scale.setScalar(450000);
const skyUniforms = sky.material.uniforms;
skyUniforms.turbidity.value = 10;
skyUniforms.rayleigh.value = 0.5;
skyUniforms.mieCoefficient.value = 0.005;
skyUniforms.mieDirectionalG.value = 0.8;
skyUniforms.sunPosition.value.set(5, 1, 2).normalize();
scene.add(sky);

scene.add(new THREE.AmbientLight(0xffffff, Math.PI / 2));
const sun = new THREE.DirectionalLight(0xffffff, Math.PI * 1.2);
sun.position.set(10, 10, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20 });
scene.add(sun);
const fill = new THREE.DirectionalLight(0x8088ff, Math.PI * 0.5);
fill.position.set(-5, 5, -2);
scene.add(fill);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8888ff, 0.7));

const grid = new THREE.GridHelper(200, 200, 0x6b7280, 0x9ca3af);
grid.material.transparent = true;
grid.material.opacity = 0.45;
scene.add(grid);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.18 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// User-created objects live only under this root so persistence never touches environment helpers.
const worldRoot = new THREE.Group();
worldRoot.name = '__world_root__';
scene.add(worldRoot);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 1, 0);
orbit.enableDamping = true;
orbit.update();

const transform = new TransformControls(camera, renderer.domElement);
transform.addEventListener('dragging-changed', (event) => {
  orbit.enabled = !event.value;
  if (!event.value) markDirty();
});
scene.add(transform);

function resize() {
  const width = viewport.clientWidth || window.innerWidth;
  const height = viewport.clientHeight || window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(viewport);
resize();

const isInWorld = (object) => {
  for (let node = object; node; node = node.parent) if (node === worldRoot) return true;
  return false;
};

renderer.setAnimationLoop(() => {
  if (selected && !isInWorld(selected)) setSelected(null);
  orbit.update();
  renderer.render(scene, camera);
});

// ---------- Objects ----------
let objectCounter = 0;
let dirty = false;
let selected = null;

function markDirty() {
  dirty = true;
  if (statusEl.dataset.state !== 'error') {
    setStatus('Unsaved changes. Use Save World to keep them after a reload.', 'idle');
  }
}

function prepareForScene(object) {
  object.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

function addObject(object, { select = true } = {}) {
  if (!(object instanceof THREE.Object3D)) throw new TypeError('addObject expects a THREE.Object3D');
  objectCounter += 1;
  object.userData.isUserCreated = true;
  if (!object.userData.name) object.userData.name = object.name || `User Object ${objectCounter}`;
  if (!object.name) object.name = object.userData.name;
  prepareForScene(object);
  worldRoot.add(object);
  if (select) setSelected(object);
  markDirty();
  return object;
}

function addObjectFromCode(code) {
  try {
    const object = new Function('THREE', code)(THREE);
    if (!(object instanceof THREE.Object3D)) {
      setStatus('Code must return a THREE.Object3D, THREE.Mesh or THREE.Group.', 'error');
      return null;
    }
    return addObject(object);
  } catch (error) {
    setStatus(`Code failed: ${error.message}`, 'error');
    return null;
  }
}

const palette = [0xff69b4, 0x22c1c3, 0xf5c518, 0x7c3aed, 0x10b981, 0xf97316, 0x3b82f6];
const randomColor = () => palette[Math.floor(Math.random() * palette.length)];
const spawnPosition = () => new THREE.Vector3((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6);

function makePrimitive(kind) {
  const material = new THREE.MeshStandardMaterial({ color: randomColor(), roughness: 0.5, metalness: 0.1 });
  const geometries = {
    box: () => new THREE.BoxGeometry(1, 1, 1),
    sphere: () => new THREE.SphereGeometry(0.6, 32, 16),
    cylinder: () => new THREE.CylinderGeometry(0.5, 0.5, 1.2, 32),
    torus: () => new THREE.TorusGeometry(0.5, 0.18, 16, 48),
  };
  const mesh = new THREE.Mesh(geometries[kind](), material);
  const label = { box: 'Cube', sphere: 'Sphere', cylinder: 'Cylinder', torus: 'Torus' }[kind];
  mesh.name = `${label} ${objectCounter + 1}`;
  mesh.position.copy(spawnPosition()).setY(kind === 'torus' ? 0.7 : 0.6);
  return mesh;
}

function makeExampleGroup() {
  const group = new THREE.Group();
  group.name = `Group ${objectCounter + 1}`;
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: 'cyan' }));
  base.name = 'Block';
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 16), new THREE.MeshStandardMaterial({ color: 'yellow' }));
  ball.name = 'Ball';
  ball.position.set(0.7, 0, 0);
  const pivot = new THREE.Object3D();
  pivot.name = 'Pivot';
  pivot.position.set(0.35, 0.7, 0);
  pivot.rotation.set(0, 0, Math.PI / 4);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.8), new THREE.MeshStandardMaterial({ color: 'lime' }));
  bar.name = 'Bar';
  pivot.add(bar);
  group.add(base, ball, pivot);
  group.position.copy(spawnPosition()).setY(0.5);
  return group;
}

function seedDefaultWorld() {
  const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 'hotpink' }));
  cube.name = 'Example Cube';
  cube.position.set(2, 1, 0);
  addObject(cube, { select: false });
  const group = makeExampleGroup();
  group.name = 'Example Group';
  group.position.set(-2, 1, 0);
  addObject(group, { select: false });
  dirty = false;
}

// ---------- Selection ----------
function setSelected(object) {
  selected = object;
  if (object) transform.attach(object);
  else transform.detach();
  selectionNameEl.textContent = object ? object.name || object.userData.name || 'Unnamed' : 'none';
  deleteButton.disabled = !object;
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDown = null;
renderer.domElement.addEventListener('pointerdown', (event) => {
  pointerDown = { x: event.clientX, y: event.clientY };
});
renderer.domElement.addEventListener('pointerup', (event) => {
  if (!pointerDown || transform.dragging) return;
  const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
  pointerDown = null;
  if (moved > 5) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(worldRoot.children, true)[0];
  if (!hit) {
    if (!transform.axis) setSelected(null);
    return;
  }
  let target = hit.object;
  while (target.parent && target.parent !== worldRoot) target = target.parent;
  setSelected(target);
});

document.querySelectorAll('[data-mode]').forEach((button) => {
  button.addEventListener('click', () => setTransformMode(button.dataset.mode));
});
function setTransformMode(mode) {
  transform.setMode(mode);
  document.querySelectorAll('[data-mode]').forEach((button) => {
    const active = button.dataset.mode === mode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function deleteSelected() {
  if (!selected) return;
  const target = selected;
  setSelected(null);
  target.removeFromParent();
  disposeObject(target);
  markDirty();
}
deleteButton.addEventListener('click', deleteSelected);

window.addEventListener('keydown', (event) => {
  if (!panelWorld.hidden && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
    if (event.key === 'Delete' || event.key === 'Backspace') deleteSelected();
    else if (event.key === 'Escape') setSelected(null);
    else if (event.key === 'w') setTransformMode('translate');
    else if (event.key === 'e') setTransformMode('rotate');
    else if (event.key === 'r') setTransformMode('scale');
  }
});

document.querySelectorAll('[data-add]').forEach((button) => {
  button.addEventListener('click', () => {
    const kind = button.dataset.add;
    addObject(kind === 'group' ? makeExampleGroup() : makePrimitive(kind));
  });
});

// ---------- Persistence ----------
const userRoots = () => [...worldRoot.children];

function describeCount(count) {
  return `${count} object${count === 1 ? '' : 's'}`;
}

function saveWorld() {
  if (!storageAvailable()) {
    setStatus('Save failed: localStorage is unavailable in this browser. Nothing was written.', 'error');
    return false;
  }
  let result;
  try {
    result = serializeWorld(userRoots(), { counter: objectCounter });
  } catch (error) {
    const reason = error instanceof UnsupportedObjectError || error instanceof SnapshotError ? error.message : String(error);
    setStatus(`Save aborted – unsupported object ${reason}. Your previous save was left untouched.`, 'error');
    console.warn('Save aborted:', error);
    return false;
  }
  const raw = JSON.stringify(result.snapshot);
  try {
    window.localStorage.setItem(STORAGE_KEY, raw);
  } catch (error) {
    setStatus(`Save failed: could not write to localStorage (${error.name}). Your previous save was left untouched.`, 'error');
    return false;
  }
  if (window.localStorage.getItem(STORAGE_KEY) !== raw) {
    setStatus('Save failed: storage readback did not match.', 'error');
    return false;
  }
  dirty = false;
  const time = new Date(result.snapshot.savedAt).toLocaleTimeString();
  const note = result.skippedUserDataValues ? ` (${result.skippedUserDataValues} non-JSON userData value(s) omitted)` : '';
  setStatus(`Saved ${describeCount(result.nodeCount)} at ${time}${note}.`, result.skippedUserDataValues ? 'warning' : 'success');
  return true;
}

function readSnapshot() {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (raw === null) return null;
  return parseSnapshot(raw);
}

function replaceWorld(objects, counter) {
  setSelected(null);
  for (const old of userRoots()) {
    old.removeFromParent();
    disposeObject(old);
  }
  for (const object of objects) {
    prepareForScene(object);
    worldRoot.add(object);
  }
  objectCounter = Math.max(counter, objects.length);
  dirty = false;
}

function loadWorld({ auto = false } = {}) {
  if (!storageAvailable()) {
    setStatus('Load failed: localStorage is unavailable in this browser.', 'error');
    return false;
  }
  let parsed;
  let objects;
  try {
    parsed = readSnapshot();
    if (!parsed) {
      setStatus(auto ? 'No saved world yet. Build something and press Save World.' : 'No saved world found. The current scene was not changed.', auto ? 'idle' : 'warning');
      return false;
    }
    objects = buildObjects(parsed.snapshot);
  } catch (error) {
    const reason = error instanceof SnapshotError ? error.message : String(error);
    setStatus(
      `Saved world is corrupt and was not loaded (${reason}). The current scene was not changed; Save World will replace it or Clear Saved World removes it.`,
      'error',
    );
    console.warn('Snapshot rejected:', error);
    return false;
  }
  replaceWorld(objects, parsed.snapshot.counter);
  const time = new Date(parsed.snapshot.savedAt).toLocaleString();
  setStatus(`${auto ? 'Restored' : 'Loaded'} ${describeCount(parsed.nodeCount)} saved ${time}.`, 'success');
  return true;
}

function clearSavedWorld() {
  if (!storageAvailable()) {
    setStatus('Clear failed: localStorage is unavailable in this browser.', 'error');
    return false;
  }
  const existed = window.localStorage.getItem(STORAGE_KEY) !== null;
  window.localStorage.removeItem(STORAGE_KEY);
  setStatus(existed ? 'Saved world cleared. The current scene is unchanged.' : 'There was no saved world to clear.', existed ? 'success' : 'idle');
  return existed;
}

$('#save-world').addEventListener('click', () => saveWorld());
$('#load-world').addEventListener('click', () => loadWorld());
$('#clear-saved-world').addEventListener('click', () => clearSavedWorld());

// ---------- glTF export ----------
function exportScene() {
  const exportRoot = new THREE.Scene();
  scene.traverse((object) => {
    if (object.userData && object.userData.isUserCreated === true) {
      exportRoot.add(object.clone());
    }
  });
  if (exportRoot.children.length === 0) {
    alert('No user-created objects found to export. Try creating some objects first.');
    return;
  }
  new GLTFExporter().parse(
    exportRoot,
    (gltf) => {
      const blob = new Blob([JSON.stringify(gltf)], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'scene.gltf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    },
    (error) => {
      console.error('An error happened during export:', error);
      alert('Failed to export scene: ' + error.message);
    },
    { binary: false },
  );
}
$('#export-scene').addEventListener('click', exportScene);

// ---------- Tabs ----------
const panelWorld = $('#panel-world');
const panelSketch = $('#panel-sketch');
const sketch = initSketch($('#sketch-canvas'));
function setTab(tab) {
  const world = tab === 'world';
  panelWorld.hidden = !world;
  panelSketch.hidden = world;
  $('#tab-world').setAttribute('aria-selected', String(world));
  $('#tab-sketch').setAttribute('aria-selected', String(!world));
  if (world) resize();
  else sketch.resize();
}
$('#tab-world').addEventListener('click', () => setTab('world'));
$('#tab-sketch').addEventListener('click', () => setTab('sketch'));

// ---------- Startup ----------
if (!storageAvailable()) {
  seedDefaultWorld();
  setStatus('localStorage is unavailable, so worlds cannot be saved offline in this browser.', 'warning');
} else {
  const hadSnapshot = window.localStorage.getItem(STORAGE_KEY) !== null;
  if (!loadWorld({ auto: true })) {
    seedDefaultWorld();
    if (!hadSnapshot) setStatus('No saved world yet. Build something and press Save World.', 'idle');
  }
}

window.vibeDraw = {
  THREE,
  scene,
  worldRoot,
  camera,
  addObject,
  addObjectFromCode,
  saveWorld,
  loadWorld,
  clearSavedWorld,
  exportScene,
  storageKey: STORAGE_KEY,
};
