import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createWorldPersistence } from './world-persistence.js';
import {
  STORAGE_KEY,
  cloneJsonSafe,
  countNodes,
  deserializeWorld,
  serializeWorld,
} from './world-serialization.js';

const elements = {
  tabCanvas: document.getElementById('tab-canvas'),
  tabWorld: document.getElementById('tab-world'),
  worldPanel: document.getElementById('world-panel'),
  canvasPanel: document.getElementById('canvas-panel'),
  viewport: document.getElementById('viewport'),
  viewportStatus: document.getElementById('viewport-status'),
  emptyState: document.getElementById('empty-state'),
  outliner: document.getElementById('outliner'),
  objectCount: document.getElementById('object-count'),
  deleteSelected: document.getElementById('delete-selected'),
  saveWorld: document.getElementById('save-world'),
  loadWorld: document.getElementById('load-world'),
  clearSavedWorld: document.getElementById('clear-saved-world'),
  persistenceStatus: document.getElementById('persistence-status'),
  savedMeta: document.getElementById('saved-meta'),
  exportGltf: document.getElementById('export-gltf'),
  propertiesEmpty: document.getElementById('properties-empty'),
  propertiesForm: document.getElementById('properties-form'),
  selectedType: document.getElementById('selected-type'),
  propertyName: document.getElementById('prop-name'),
  propertyError: document.getElementById('property-error'),
  materialFields: document.getElementById('material-fields'),
  applyUserdata: document.getElementById('apply-userdata'),
  propUserdata: document.getElementById('prop-userdata'),
  propColor: document.getElementById('prop-color'),
  propRoughness: document.getElementById('prop-roughness'),
  propMetalness: document.getElementById('prop-metalness'),
  propOpacity: document.getElementById('prop-opacity'),
  propWireframe: document.getElementById('prop-wireframe'),
  sketchCanvas: document.getElementById('sketch-canvas'),
};

const state = {
  objects: [],
  selected: null,
  dirty: false,
  activeTab: 'world',
  transformMode: 'translate',
  counters: new Map(),
};

const persistence = createWorldPersistence();
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0f172a');
scene.fog = new THREE.Fog('#0f172a', 28, 90);

const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
camera.position.set(7, 6, 9);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
elements.viewport.appendChild(renderer.domElement);

const orbitControls = new OrbitControls(camera, renderer.domElement);
orbitControls.target.set(0, 1, 0);
orbitControls.enableDamping = true;
orbitControls.dampingFactor = 0.08;
orbitControls.minDistance = 2;
orbitControls.maxDistance = 60;
orbitControls.maxPolarAngle = Math.PI / 2 - 0.02;

const transformControls = new TransformControls(camera, renderer.domElement);
transformControls.setSize(0.9);
transformControls.addEventListener('dragging-changed', (event) => {
  orbitControls.enabled = !event.value;
});
transformControls.addEventListener('objectChange', () => {
  markDirty();
  syncProperties();
});
scene.add(transformControls);

const hemisphereLight = new THREE.HemisphereLight('#ffffff', '#334155', 0.9);
scene.add(hemisphereLight);
const keyLight = new THREE.DirectionalLight('#ffffff', 2.4);
keyLight.position.set(8, 12, 6);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -15;
keyLight.shadow.camera.right = 15;
keyLight.shadow.camera.top = 15;
keyLight.shadow.camera.bottom = -15;
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight('#818cf8', 0.8);
fillLight.position.set(-6, 5, -4);
scene.add(fillLight);

const grid = new THREE.GridHelper(60, 60, '#334155', '#1e293b');
grid.position.y = 0;
scene.add(grid);
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(32, 64),
  new THREE.MeshStandardMaterial({ color: '#0b1220', roughness: 1, metalness: 0 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.01;
ground.receiveShadow = true;
scene.add(ground);

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const pointerDown = new THREE.Vector2();
const exporter = new GLTFExporter();

const PRIMITIVES = {
  box: { label: 'Cube', color: '#6366f1', yOffset: 0.5, create: () => new THREE.BoxGeometry(1, 1, 1) },
  sphere: { label: 'Sphere', color: '#22d3ee', yOffset: 0.6, create: () => new THREE.SphereGeometry(0.6, 32, 16) },
  cylinder: { label: 'Cylinder', color: '#34d399', yOffset: 0.6, create: () => new THREE.CylinderGeometry(0.5, 0.5, 1.2, 32) },
  cone: { label: 'Cone', color: '#fbbf24', yOffset: 0.6, create: () => new THREE.ConeGeometry(0.6, 1.2, 32) },
  torus: { label: 'Torus', color: '#ec4899', yOffset: 0.7, create: () => new THREE.TorusGeometry(0.55, 0.2, 16, 64) },
  plane: { label: 'Plane', color: '#94a3b8', yOffset: 0.02, create: () => new THREE.PlaneGeometry(1.6, 1.6) },
  capsule: { label: 'Capsule', color: '#f97316', yOffset: 0.8, create: () => new THREE.CapsuleGeometry(0.4, 0.8, 4, 16) },
  icosahedron: { label: 'Icosa', color: '#a78bfa', yOffset: 0.6, create: () => new THREE.IcosahedronGeometry(0.6, 0) },
};

function nextName(label) {
  const count = (state.counters.get(label) || 0) + 1;
  state.counters.set(label, count);
  return `${label} ${count}`;
}

function prepareObject(object, name) {
  object.name = name;
  object.userData = {
    ...object.userData,
    isUserCreated: true,
    name,
    id: object.uuid,
  };
  object.castShadow = true;
  object.receiveShadow = true;
  return object;
}

function createPrimitive(kind) {
  const primitive = PRIMITIVES[kind];
  if (!primitive) return null;
  const material = new THREE.MeshStandardMaterial({
    color: primitive.color,
    roughness: 0.55,
    metalness: 0.1,
    side: kind === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(primitive.create(), material);
  if (kind === 'plane') mesh.rotation.x = -Math.PI / 2;
  prepareObject(mesh, nextName(primitive.label));
  return { object: mesh, yOffset: primitive.yOffset };
}

function placementFor(object, parent, yOffset) {
  const siblings = parent ? parent.children.length : state.objects.length;
  const column = siblings % 4;
  const row = Math.floor(siblings / 4);
  object.position.set((column - 1.5) * 1.7, yOffset, row * 1.7 - 1.5);
}

function addObject(object, { parent = null, silent = false, yOffset = 0 } = {}) {
  if (!object || !object.isObject3D) throw new Error('Only Three.js objects can be added.');
  if (!object.userData || object.userData.isUserCreated !== true) {
    prepareObject(object, object.name || nextName('Object'));
  }
  const targetParent = parent || (state.selected && (state.selected.isGroup || state.selected.type === 'Object3D') ? state.selected : null);
  if (targetParent) {
    placementFor(object, targetParent, yOffset);
    targetParent.add(object);
  } else {
    placementFor(object, null, yOffset);
    scene.add(object);
    state.objects.push(object);
  }
  if (!silent) {
    markDirty();
    selectObject(object);
  }
  refreshSceneUi();
  return object;
}

function addPrimitive(kind) {
  const created = createPrimitive(kind);
  if (!created) return;
  addObject(created.object, { yOffset: created.yOffset });
}

function addGroup() {
  const group = prepareObject(new THREE.Group(), nextName('Group'));
  addObject(group, { yOffset: 0 });
}

function addAnchor() {
  const anchor = prepareObject(new THREE.Object3D(), nextName('Object3D'));
  addObject(anchor, { yOffset: 0 });
}

function addAssembly() {
  const group = prepareObject(new THREE.Group(), nextName('Assembly'));
  const cube = createPrimitive('box');
  const sphere = createPrimitive('sphere');
  const cylinder = createPrimitive('cylinder');
  cube.object.position.set(-1.1, cube.yOffset, 0);
  sphere.object.position.set(0, sphere.yOffset, 0);
  cylinder.object.position.set(1.1, cylinder.yOffset, 0);
  group.add(cube.object, sphere.object, cylinder.object);
  addObject(group, { yOffset: 0 });
}

function disposeObject(object) {
  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) material.dispose();
    }
  });
}

function deleteSelected() {
  const object = state.selected;
  if (!object) return;
  transformControls.detach();
  if (object.parent) object.parent.remove(object);
  const rootIndex = state.objects.indexOf(object);
  if (rootIndex >= 0) state.objects.splice(rootIndex, 1);
  disposeObject(object);
  selectObject(null);
  markDirty();
  refreshSceneUi();
}

function replaceObjects(newObjects) {
  const previousObjects = state.objects;
  transformControls.detach();
  try {
    for (const object of previousObjects) scene.remove(object);
    for (const object of newObjects) scene.add(object);
    state.objects = newObjects;
  } catch (error) {
    for (const object of newObjects) scene.remove(object);
    for (const object of previousObjects) scene.add(object);
    state.objects = previousObjects;
    throw error;
  }
  for (const object of previousObjects) disposeObject(object);
  selectObject(null);
  refreshSceneUi();
}

function selectObject(object) {
  state.selected = object;
  if (object) {
    transformControls.attach(object);
    transformControls.setMode(state.transformMode);
  } else {
    transformControls.detach();
  }
  elements.deleteSelected.disabled = !object;
  syncProperties();
  renderOutliner();
}

function countLiveObjects(objects) {
  let total = 0;
  for (const object of objects) {
    object.traverse(() => {
      total += 1;
    });
  }
  return total;
}

function refreshSceneUi() {
  const total = countLiveObjects(state.objects);
  elements.objectCount.textContent = `${total} object${total === 1 ? '' : 's'}`;
  elements.emptyState.hidden = state.objects.length > 0;
  renderOutliner();
}

function renderOutliner() {
  elements.outliner.replaceChildren();
  if (state.objects.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'outliner-empty';
    empty.textContent = 'No user-created objects yet.';
    elements.outliner.append(empty);
    return;
  }
  for (const object of state.objects) elements.outliner.append(renderOutlinerNode(object));
}

function renderOutlinerNode(object) {
  const wrapper = document.createElement('div');
  const row = document.createElement('button');
  row.type = 'button';
  row.className = `outliner-row${state.selected === object ? ' is-selected' : ''}`;
  const label = document.createElement('span');
  label.textContent = object.name || object.type;
  const tag = document.createElement('span');
  tag.className = 'type-tag';
  tag.textContent = object.isMesh ? 'mesh' : object.isGroup ? 'group' : 'object';
  row.append(label, tag);
  row.addEventListener('click', () => selectObject(object));
  wrapper.append(row);
  if (object.children.length > 0) {
    const children = document.createElement('div');
    children.className = 'outliner-children';
    for (const child of object.children) children.append(renderOutlinerNode(child));
    wrapper.append(children);
  }
  return wrapper;
}

function numberValue(value) {
  return Number.isFinite(value) ? Number(value.toFixed(3)) : 0;
}

function syncProperties() {
  const object = state.selected;
  elements.propertyError.textContent = '';
  if (!object) {
    elements.propertiesForm.hidden = true;
    elements.propertiesEmpty.hidden = false;
    elements.selectedType.textContent = 'None';
    return;
  }
  elements.propertiesForm.hidden = false;
  elements.propertiesEmpty.hidden = true;
  elements.selectedType.textContent = object.isMesh ? 'Mesh' : object.isGroup ? 'Group' : 'Object3D';
  elements.propertyName.value = object.name || '';
  document.getElementById('prop-position-x').value = numberValue(object.position.x);
  document.getElementById('prop-position-y').value = numberValue(object.position.y);
  document.getElementById('prop-position-z').value = numberValue(object.position.z);
  document.getElementById('prop-rotation-x').value = numberValue(THREE.MathUtils.radToDeg(object.rotation.x));
  document.getElementById('prop-rotation-y').value = numberValue(THREE.MathUtils.radToDeg(object.rotation.y));
  document.getElementById('prop-rotation-z').value = numberValue(THREE.MathUtils.radToDeg(object.rotation.z));
  document.getElementById('prop-scale-x').value = numberValue(object.scale.x);
  document.getElementById('prop-scale-y').value = numberValue(object.scale.y);
  document.getElementById('prop-scale-z').value = numberValue(object.scale.z);
  const material = object.isMesh ? object.material : null;
  elements.materialFields.hidden = !material || Array.isArray(material);
  if (material && !Array.isArray(material)) {
    elements.propColor.value = material.color ? `#${material.color.getHexString()}` : '#ffffff';
    elements.propRoughness.value = typeof material.roughness === 'number' ? material.roughness : 0.5;
    elements.propRoughness.disabled = typeof material.roughness !== 'number';
    elements.propMetalness.value = typeof material.metalness === 'number' ? material.metalness : 0;
    elements.propMetalness.disabled = typeof material.metalness !== 'number';
    elements.propOpacity.value = typeof material.opacity === 'number' ? material.opacity : 1;
    elements.propWireframe.checked = Boolean(material.wireframe);
  }
  elements.propUserdata.value = JSON.stringify(object.userData ?? {}, null, 2);
}

function markDirty() {
  state.dirty = true;
  elements.viewportStatus.textContent = 'Unsaved changes';
}

function markClean(label = 'Saved locally') {
  state.dirty = false;
  elements.viewportStatus.textContent = label;
}

function setStatus(message, status = 'idle') {
  elements.persistenceStatus.textContent = message;
  elements.persistenceStatus.dataset.state = status;
}

function formatSavedAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

function updateSavedMeta() {
  try {
    const inspected = persistence.inspectSavedWorld();
    if (!inspected) {
      elements.savedMeta.textContent = 'No snapshot stored.';
      return;
    }
    elements.savedMeta.textContent = `${inspected.objectCount} objects · saved ${formatSavedAt(inspected.snapshot.savedAt)}`;
  } catch {
    elements.savedMeta.textContent = 'Saved snapshot is corrupt or unavailable.';
  }
}

function saveWorldAction() {
  const result = persistence.saveWorld(state.objects);
  markClean();
  updateSavedMeta();
  setStatus(`World saved locally. ${result.objectCount} objects are stored in this browser.`, 'success');
  return result;
}

function loadWorldAction() {
  const result = persistence.loadWorld();
  if (!result) {
    setStatus('No saved world found. Save a world first.', 'warning');
    return null;
  }
  replaceObjects(result.objects);
  markClean('Loaded from storage');
  updateSavedMeta();
  setStatus(`World loaded from local storage. ${countNodes(result.snapshot.objects)} objects restored.`, 'success');
  return result;
}

function clearSavedWorldAction() {
  persistence.clearSavedWorld();
  updateSavedMeta();
  setStatus('Saved world cleared. The current scene is unchanged.', 'success');
}

function createStarterScene() {
  const group = prepareObject(new THREE.Group(), 'Starter assembly');
  const cube = createPrimitive('box');
  const sphere = createPrimitive('sphere');
  const cylinder = createPrimitive('cylinder');
  cube.object.position.set(-1.4, cube.yOffset, 0);
  sphere.object.position.set(0, sphere.yOffset, 0);
  cylinder.object.position.set(1.4, cylinder.yOffset, 0);
  group.add(cube.object, sphere.object, cylinder.object);
  group.position.set(0, 0, 0);
  scene.add(group);
  state.objects.push(group);
  refreshSceneUi();
}

function restoreInitialWorld() {
  try {
    const result = persistence.loadWorld();
    if (result) {
      replaceObjects(result.objects);
      markClean('Restored from storage');
      setStatus(`Restored saved world from this browser. ${countNodes(result.snapshot.objects)} objects loaded.`, 'success');
    } else {
      createStarterScene();
      setStatus('No saved world yet. Save to keep this scene across reloads.', 'idle');
    }
  } catch (error) {
    setStatus(error.message || 'Saved world could not be restored. Your current scene was not changed.', 'error');
  }
  updateSavedMeta();
}

async function exportGltfAction() {
  if (state.objects.length === 0) {
    setStatus('No user-created objects found to export. Try creating some objects first.', 'warning');
    return null;
  }
  const exportScene = new THREE.Scene();
  for (const object of state.objects) exportScene.add(object.clone(true));
  try {
    const gltf = await exporter.parseAsync(exportScene, { binary: false });
    const blob = new Blob([JSON.stringify(gltf)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'scene.gltf';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('glTF export ready. Only user-created world objects were exported.', 'success');
    return gltf;
  } catch (error) {
    setStatus(`Failed to export scene: ${error.message || error}`, 'error');
    throw error;
  }
}

function setTransformMode(mode) {
  state.transformMode = mode;
  transformControls.setMode(mode);
  for (const button of document.querySelectorAll('.mode-button')) {
    button.classList.toggle('is-active', button.dataset.mode === mode);
  }
}

function setTab(tab) {
  state.activeTab = tab;
  const worldActive = tab === 'world';
  elements.worldPanel.hidden = !worldActive;
  elements.canvasPanel.hidden = worldActive;
  elements.tabWorld.classList.toggle('is-active', worldActive);
  elements.tabCanvas.classList.toggle('is-active', !worldActive);
  elements.tabWorld.setAttribute('aria-selected', String(worldActive));
  elements.tabCanvas.setAttribute('aria-selected', String(!worldActive));
  if (worldActive) resizeRenderer();
  else resizeSketch();
}

function resizeRenderer() {
  const width = elements.viewport.clientWidth;
  const height = elements.viewport.clientHeight;
  if (width === 0 || height === 0) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

function pickObject(event) {
  if (transformControls.dragging) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const intersections = raycaster.intersectObjects(state.objects, true);
  if (intersections.length === 0) {
    selectObject(null);
    return;
  }
  let target = intersections[0].object;
  if (!event.shiftKey) {
    while (target.parent && !state.objects.includes(target)) target = target.parent;
  }
  selectObject(target);
}

renderer.domElement.addEventListener('pointerdown', (event) => {
  pointerDown.set(event.clientX, event.clientY);
});
renderer.domElement.addEventListener('pointerup', (event) => {
  const distance = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
  if (distance < 6) pickObject(event);
});

for (const button of document.querySelectorAll('.primitive-button')) {
  button.addEventListener('click', () => addPrimitive(button.dataset.primitive));
}
document.getElementById('add-group').addEventListener('click', addGroup);
document.getElementById('add-anchor').addEventListener('click', addAnchor);
document.getElementById('add-assembly').addEventListener('click', addAssembly);
elements.deleteSelected.addEventListener('click', deleteSelected);
for (const button of document.querySelectorAll('.mode-button')) {
  button.addEventListener('click', () => setTransformMode(button.dataset.mode));
}
elements.tabWorld.addEventListener('click', () => setTab('world'));
elements.tabCanvas.addEventListener('click', () => setTab('canvas'));
document.getElementById('back-to-world').addEventListener('click', () => setTab('world'));
elements.saveWorld.addEventListener('click', () => {
  try {
    saveWorldAction();
  } catch (error) {
    setStatus(error.message || 'Save failed. The previous saved world was kept.', 'error');
  }
});
elements.loadWorld.addEventListener('click', () => {
  try {
    loadWorldAction();
  } catch (error) {
    setStatus(error.message || 'Load failed. Your current scene was not changed.', 'error');
  }
});
elements.clearSavedWorld.addEventListener('click', () => {
  try {
    clearSavedWorldAction();
  } catch (error) {
    setStatus(error.message || 'Clear failed.', 'error');
  }
});
elements.exportGltf.addEventListener('click', () => {
  exportGltfAction().catch(() => {});
});

elements.propertyName.addEventListener('input', () => {
  if (!state.selected) return;
  state.selected.name = elements.propertyName.value;
  if (state.selected.userData && typeof state.selected.userData === 'object') {
    state.selected.userData.name = elements.propertyName.value;
  }
  markDirty();
  renderOutliner();
});

function bindVectorInput(id, apply) {
  document.getElementById(id).addEventListener('change', () => {
    if (!state.selected) return;
    const value = Number(document.getElementById(id).value);
    if (!Number.isFinite(value)) return;
    apply(state.selected, value);
    markDirty();
    syncProperties();
  });
}
bindVectorInput('prop-position-x', (object, value) => { object.position.x = value; });
bindVectorInput('prop-position-y', (object, value) => { object.position.y = value; });
bindVectorInput('prop-position-z', (object, value) => { object.position.z = value; });
bindVectorInput('prop-rotation-x', (object, value) => { object.rotation.x = THREE.MathUtils.degToRad(value); });
bindVectorInput('prop-rotation-y', (object, value) => { object.rotation.y = THREE.MathUtils.degToRad(value); });
bindVectorInput('prop-rotation-z', (object, value) => { object.rotation.z = THREE.MathUtils.degToRad(value); });
bindVectorInput('prop-scale-x', (object, value) => { object.scale.x = value; });
bindVectorInput('prop-scale-y', (object, value) => { object.scale.y = value; });
bindVectorInput('prop-scale-z', (object, value) => { object.scale.z = value; });

elements.propColor.addEventListener('input', () => {
  const material = state.selected?.material;
  if (!material || Array.isArray(material) || !material.color) return;
  material.color.set(elements.propColor.value);
  markDirty();
});
elements.propRoughness.addEventListener('change', () => {
  const material = state.selected?.material;
  if (!material || typeof material.roughness !== 'number') return;
  material.roughness = THREE.MathUtils.clamp(Number(elements.propRoughness.value) || 0, 0, 1);
  markDirty();
});
elements.propMetalness.addEventListener('change', () => {
  const material = state.selected?.material;
  if (!material || typeof material.metalness !== 'number') return;
  material.metalness = THREE.MathUtils.clamp(Number(elements.propMetalness.value) || 0, 0, 1);
  markDirty();
});
elements.propOpacity.addEventListener('change', () => {
  const material = state.selected?.material;
  if (!material || Array.isArray(material)) return;
  material.opacity = THREE.MathUtils.clamp(Number(elements.propOpacity.value) || 0, 0, 1);
  material.transparent = material.opacity < 1;
  markDirty();
});
elements.propWireframe.addEventListener('change', () => {
  const material = state.selected?.material;
  if (!material || Array.isArray(material)) return;
  material.wireframe = elements.propWireframe.checked;
  markDirty();
});
elements.applyUserdata.addEventListener('click', () => {
  if (!state.selected) return;
  try {
    const parsed = JSON.parse(elements.propUserdata.value);
    state.selected.userData = cloneJsonSafe(parsed);
    elements.propertyError.textContent = '';
    markDirty();
    syncProperties();
  } catch (error) {
    elements.propertyError.textContent = error.message || 'userData must be JSON-safe.';
  }
});

window.addEventListener('keydown', (event) => {
  const target = event.target;
  if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
  if (state.activeTab !== 'world') return;
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    deleteSelected();
  } else if (event.key === 'Escape') {
    selectObject(null);
  } else if (event.key.toLowerCase() === 'w') {
    setTransformMode('translate');
  } else if (event.key.toLowerCase() === 'e') {
    setTransformMode('rotate');
  } else if (event.key.toLowerCase() === 'r') {
    setTransformMode('scale');
  }
});

const sketchState = {
  strokes: [],
  current: null,
  color: '#111827',
  size: 4,
  eraser: false,
};
const sketchContext = elements.sketchCanvas.getContext('2d');

function resizeSketch() {
  const rect = elements.sketchCanvas.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  elements.sketchCanvas.width = Math.max(1, Math.floor(rect.width * ratio));
  elements.sketchCanvas.height = Math.max(1, Math.floor(rect.height * ratio));
  sketchContext.setTransform(ratio, 0, 0, ratio, 0, 0);
  redrawSketch();
}

function drawStroke(stroke) {
  if (stroke.points.length === 0) return;
  sketchContext.save();
  sketchContext.lineCap = 'round';
  sketchContext.lineJoin = 'round';
  sketchContext.lineWidth = stroke.size;
  sketchContext.strokeStyle = stroke.eraser ? '#f8fafc' : stroke.color;
  sketchContext.beginPath();
  sketchContext.moveTo(stroke.points[0].x, stroke.points[0].y);
  for (const point of stroke.points.slice(1)) sketchContext.lineTo(point.x, point.y);
  if (stroke.points.length === 1) sketchContext.lineTo(stroke.points[0].x + 0.01, stroke.points[0].y);
  sketchContext.stroke();
  sketchContext.restore();
}

function redrawSketch() {
  const rect = elements.sketchCanvas.getBoundingClientRect();
  sketchContext.clearRect(0, 0, rect.width, rect.height);
  for (const stroke of sketchState.strokes) drawStroke(stroke);
  if (sketchState.current) drawStroke(sketchState.current);
}

function sketchPoint(event) {
  const rect = elements.sketchCanvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

elements.sketchCanvas.addEventListener('pointerdown', (event) => {
  elements.sketchCanvas.setPointerCapture(event.pointerId);
  sketchState.current = { color: sketchState.color, size: sketchState.size, eraser: sketchState.eraser, points: [sketchPoint(event)] };
  redrawSketch();
});
elements.sketchCanvas.addEventListener('pointermove', (event) => {
  if (!sketchState.current) return;
  sketchState.current.points.push(sketchPoint(event));
  redrawSketch();
});
elements.sketchCanvas.addEventListener('pointerup', () => {
  if (!sketchState.current) return;
  sketchState.strokes.push(sketchState.current);
  sketchState.current = null;
  redrawSketch();
});
for (const swatch of document.querySelectorAll('.swatch')) {
  swatch.addEventListener('click', () => {
    sketchState.color = swatch.dataset.color;
    sketchState.eraser = false;
    document.getElementById('eraser-toggle').classList.remove('is-active');
    for (const item of document.querySelectorAll('.swatch')) item.classList.toggle('is-active', item === swatch);
  });
}
document.getElementById('brush-size').addEventListener('input', (event) => {
  sketchState.size = Number(event.target.value);
});
document.getElementById('eraser-toggle').addEventListener('click', (event) => {
  sketchState.eraser = !sketchState.eraser;
  event.currentTarget.classList.toggle('is-active', sketchState.eraser);
});
document.getElementById('undo-stroke').addEventListener('click', () => {
  sketchState.strokes.pop();
  redrawSketch();
});
document.getElementById('clear-sketch').addEventListener('click', () => {
  sketchState.strokes = [];
  sketchState.current = null;
  redrawSketch();
});

const resizeObserver = new ResizeObserver(() => {
  resizeRenderer();
  if (state.activeTab === 'canvas') resizeSketch();
});
resizeObserver.observe(elements.viewport);
resizeObserver.observe(elements.sketchCanvas);
window.addEventListener('resize', () => {
  resizeRenderer();
  if (state.activeTab === 'canvas') resizeSketch();
});

function animate() {
  requestAnimationFrame(animate);
  orbitControls.update();
  if (state.activeTab === 'world') renderer.render(scene, camera);
}

window.vibeWorld = {
  storageKey: STORAGE_KEY,
  scene,
  get objects() {
    return [...state.objects];
  },
  get selected() {
    return state.selected;
  },
  get dirty() {
    return state.dirty;
  },
  saveWorld: saveWorldAction,
  loadWorld: loadWorldAction,
  clearSavedWorld: clearSavedWorldAction,
  exportGltf: exportGltfAction,
  serializeWorld: () => serializeWorld(state.objects),
  deserializeWorld,
  addObject,
  replaceObjects,
  selectObject,
  deleteSelected,
  setStatus,
  persistence,
};

resizeRenderer();
restoreInitialWorld();
animate();
