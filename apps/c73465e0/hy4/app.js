import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  STORAGE_KEY,
  createSnapshot,
  validateSnapshot,
  buildSnapshotObjects,
  disposeObjectTree,
  readSnapshot,
  writeSnapshot,
  clearSnapshot,
  persistence
} from './world-persistence.js';

const byId = (id) => document.getElementById(id);

const ui = {
  canvasTab: byId('canvas-tab'),
  worldTab: byId('world-tab'),
  canvasButton: byId('tab-canvas'),
  worldButton: byId('tab-world'),
  viewport: byId('world-viewport'),
  status: byId('world-status'),
  objectCount: byId('object-count'),
  objectList: byId('object-list'),
  deleteSelected: byId('delete-selected'),
  lastSaved: byId('last-saved'),
  shapeColor: byId('shape-color'),
  sketchCanvas: byId('sketch-canvas'),
  save: byId('save-world'),
  load: byId('load-world'),
  clearSaved: byId('clear-saved-world'),
  export: byId('export-scene')
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111a32);
scene.fog = new THREE.Fog(0x111a32, 38, 105);

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 500);
camera.position.set(10, 7.5, 13);

const environmentObjects = new Set();
let renderer = null;
let controlElement = null;

try {
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D world canvas');
  ui.viewport.appendChild(renderer.domElement);
  controlElement = renderer.domElement;
} catch (error) {
  const fallbackCanvas = document.createElement('canvas');
  fallbackCanvas.setAttribute('aria-label', '3D preview unavailable');
  ui.viewport.appendChild(fallbackCanvas);
  controlElement = fallbackCanvas;
  console.warn('WebGL renderer unavailable; scene data and persistence remain available.', error);
}

const orbit = new OrbitControls(camera, controlElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.075;
orbit.target.set(0, 1, 0);
orbit.minDistance = 4;
orbit.maxDistance = 70;
orbit.maxPolarAngle = Math.PI * 0.49;
orbit.update();

const transformControls = new TransformControls(camera, controlElement);
transformControls.userData.isEnvironment = true;
transformControls.setMode('translate');
scene.add(transformControls);
environmentObjects.add(transformControls);
transformControls.addEventListener('dragging-changed', (event) => {
  orbit.enabled = !event.value;
});
transformControls.addEventListener('objectChange', () => {
  if (selectionBox) selectionBox.update();
  updateObjectUI();
});

const userRoot = new THREE.Group();
userRoot.name = 'User created objects';
userRoot.userData.isEnvironment = true;
scene.add(userRoot);
environmentObjects.add(userRoot);

function registerEnvironment(object) {
  object.userData = { ...(object.userData || {}), isEnvironment: true };
  environmentObjects.add(object);
  scene.add(object);
  return object;
}

registerEnvironment(new THREE.AmbientLight(0xb7c9ff, 1.1));
registerEnvironment(new THREE.HemisphereLight(0xdce8ff, 0x26314f, 1.2));

const sun = new THREE.DirectionalLight(0xffffff, 2.1);
sun.position.set(10, 16, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -25;
sun.shadow.camera.right = 25;
sun.shadow.camera.top = 25;
sun.shadow.camera.bottom = -25;
registerEnvironment(sun);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(120, 120),
  new THREE.MeshStandardMaterial({ color: 0x182747, roughness: 0.92, metalness: 0.04 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
registerEnvironment(ground);

const grid = new THREE.GridHelper(80, 80, 0x668cd6, 0x355080);
grid.position.y = 0.012;
grid.material.transparent = true;
grid.material.opacity = 0.37;
registerEnvironment(grid);

const showcase = new THREE.Group();
showcase.userData.isEnvironment = true;
showcase.name = 'Environment showcase';
environmentObjects.add(showcase);
scene.add(showcase);

function addShowcaseMesh(geometry, color, position, options = {}) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color,
    roughness: 0.48,
    metalness: 0.28,
    transparent: true,
    opacity: options.opacity ?? 0.63,
    wireframe: Boolean(options.wireframe)
  }));
  mesh.position.set(...position);
  mesh.rotation.set(...(options.rotation || [0, 0, 0]));
  mesh.scale.set(...(options.scale || [1, 1, 1]));
  mesh.userData.isEnvironment = true;
  showcase.add(mesh);
  return mesh;
}

addShowcaseMesh(new THREE.BoxGeometry(1.5, 4.2, 1.5), 0x4f76bd, [-8, 2.1, -8], { opacity: 0.42 });
addShowcaseMesh(new THREE.BoxGeometry(1.2, 6.5, 1.2), 0x6956a8, [8.5, 3.25, -9], { opacity: 0.38 });
addShowcaseMesh(new THREE.CylinderGeometry(1.5, 1.5, 0.5, 40), 0x3b6aa5, [-5.5, 0.3, -10], { opacity: 0.5 });
addShowcaseMesh(new THREE.TorusGeometry(1.65, 0.08, 12, 64), 0x7ba4e8, [5.5, 3.4, -7], { opacity: 0.55, rotation: [0.4, 0.7, 0.1] });
addShowcaseMesh(new THREE.SphereGeometry(0.65, 24, 16), 0xb06d9b, [-7.5, 5.3, -8], { opacity: 0.55 });

let selectedObject = null;
let selectionBox = null;
let activeTab = 'world';
let objectSerial = 0;

function setStatus(message, state = 'idle') {
  ui.status.textContent = message;
  ui.status.dataset.state = state;
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function collectUserRoots() {
  const roots = [];
  const seen = new Set();
  const addRoot = (object) => {
    if (!object || seen.has(object)) return;
    seen.add(object);
    roots.push(object);
  };

  for (const child of [...userRoot.children]) addRoot(child);

  for (const child of [...scene.children]) {
    if (child === userRoot || environmentObjects.has(child) || child.userData?.isEnvironment) continue;
    if (child.isCamera || child.isLight) continue;
    addRoot(child);
  }

  scene.traverse((object) => {
    if (object === scene || object === userRoot || environmentObjects.has(object) || object.userData?.isEnvironment) return;
    if (!object.userData?.isUserCreated && !object.userData?.isSerializedFromCode) return;
    let ancestor = object.parent;
    while (ancestor && ancestor !== scene) {
      if (ancestor === userRoot || environmentObjects.has(ancestor) || ancestor.userData?.isEnvironment) return;
      ancestor = ancestor.parent;
    }
    let root = object;
    while (root.parent && root.parent !== scene && !environmentObjects.has(root.parent) && !root.parent.userData?.isEnvironment) {
      root = root.parent;
    }
    addRoot(root);
  });

  return roots;
}

function countNodes(roots) {
  let count = 0;
  for (const root of roots) root.traverse(() => { count += 1; });
  return count;
}

function clearSelection() {
  selectedObject = null;
  transformControls.detach();
  if (selectionBox) {
    environmentObjects.delete(selectionBox);
    scene.remove(selectionBox);
    disposeObjectTree(selectionBox);
    selectionBox = null;
  }
  ui.deleteSelected.disabled = true;
  updateObjectUI();
}

function setSelection(object) {
  if (selectionBox) {
    environmentObjects.delete(selectionBox);
    scene.remove(selectionBox);
    disposeObjectTree(selectionBox);
    selectionBox = null;
  }
  selectedObject = object || null;
  if (selectedObject) {
    transformControls.attach(selectedObject);
    selectionBox = new THREE.BoxHelper(selectedObject, 0xffd166);
    selectionBox.userData.isEnvironment = true;
    environmentObjects.add(selectionBox);
    scene.add(selectionBox);
  } else {
    transformControls.detach();
  }
  ui.deleteSelected.disabled = !selectedObject;
  updateObjectUI();
}

function updateObjectUI() {
  const roots = collectUserRoots();
  ui.objectCount.textContent = String(countNodes(roots));
  ui.objectList.replaceChildren();

  if (roots.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty-list';
    empty.textContent = 'No user-created objects yet';
    ui.objectList.appendChild(empty);
  } else {
    for (const root of roots) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.objectId = root.userData?.id || root.uuid;
      if (selectedObject === root) button.classList.add('selected');
      const name = document.createElement('span');
      name.textContent = root.userData?.name || root.name || root.type;
      const type = document.createElement('span');
      type.className = 'object-type';
      type.textContent = root.type === 'Mesh' ? 'mesh' : (root.type === 'Group' ? 'group' : 'object');
      button.append(name, type);
      button.addEventListener('click', () => setSelection(root));
      item.appendChild(button);
      ui.objectList.appendChild(item);
    }
  }
  ui.deleteSelected.disabled = !selectedObject;
}

function updateLastSaved(iso) {
  if (!iso) {
    ui.lastSaved.textContent = 'Not saved yet';
    return;
  }
  const date = new Date(iso);
  ui.lastSaved.textContent = Number.isNaN(date.getTime())
    ? 'Saved locally'
    : `Saved ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function markHierarchy(root, baseName) {
  let childIndex = 0;
  root.traverse((object) => {
    const isRoot = object === root;
    const name = isRoot ? baseName : `${baseName} · ${object.type} ${childIndex += 1}`;
    object.name = name;
    object.userData = {
      ...(isRecord(object.userData) ? object.userData : {}),
      id: object.userData?.id || object.uuid,
      name,
      isUserCreated: true,
      isSerializedFromCode: true
    };
  });
}

function applyObjectOptions(object, options) {
  if (isRecord(options.userData)) object.userData = { ...object.userData, ...options.userData };
  object.userData.id = object.userData.id || object.uuid;
  object.userData.name = options.name || object.userData.name || object.name;
  object.userData.isUserCreated = true;
  object.name = object.userData.name;
  if (Array.isArray(options.position)) object.position.fromArray(options.position);
  if (Array.isArray(options.rotation) && options.rotation.length >= 3) {
    object.rotation.set(options.rotation[0], options.rotation[1], options.rotation[2], options.rotation[3] || 'XYZ');
  }
  if (Array.isArray(options.scale)) object.scale.fromArray(options.scale);
  if (typeof options.visible === 'boolean') object.visible = options.visible;
}

function placeRoot(object, options) {
  if (Array.isArray(options.position) || options.place === false) return;
  const count = collectUserRoots().length;
  const angle = count * 2.399963;
  const radius = 2.4 + (count % 4) * 0.65;
  object.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
}

function attachObject(object, parentOrOptions, maybeOptions) {
  if (!object || object.isObject3D !== true) throw new Error('Expected a THREE.Object3D.');
  const options = parentOrOptions?.isObject3D === true
    ? (isRecord(maybeOptions) ? maybeOptions : {})
    : (isRecord(parentOrOptions) ? parentOrOptions : {});
  const parent = parentOrOptions?.isObject3D === true
    ? parentOrOptions
    : (options.parent?.isObject3D === true ? options.parent : userRoot);
  const baseName = options.name || object.userData?.name || object.name || `Object ${object.uuid.slice(0, 8)}`;
  markHierarchy(object, baseName);
  applyObjectOptions(object, options);
  if (parent === userRoot) placeRoot(object, options);
  parent.add(object);
  updateObjectUI();
  return object;
}

function materialFromColor(color) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color || ui.shapeColor.value),
    roughness: 0.36,
    metalness: 0.2
  });
}

function primitiveGeometry(kind) {
  switch (kind) {
    case 'sphere': return new THREE.SphereGeometry(0.68, 32, 20);
    case 'cylinder': return new THREE.CylinderGeometry(0.58, 0.58, 1.3, 32);
    case 'cone': return new THREE.ConeGeometry(0.68, 1.4, 32);
    case 'torus': return new THREE.TorusGeometry(0.58, 0.21, 16, 48);
    case 'box':
    default: return new THREE.BoxGeometry(1, 1, 1);
  }
}

function makePrimitive(kind, color) {
  const mesh = new THREE.Mesh(primitiveGeometry(kind), materialFromColor(color));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.y = kind === 'torus' ? 0.95 : 0.72;
  return mesh;
}

function makeGroup(color) {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.32, 1.35), materialFromColor(color));
  base.position.y = 0.16;
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 16), materialFromColor(color));
  sphere.position.set(0, 0.92, 0);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.7, 20), materialFromColor(color));
  pillar.position.set(0.45, 0.5, -0.4);
  for (const child of [base, sphere, pillar]) {
    child.castShadow = true;
    child.receiveShadow = true;
    group.add(child);
  }
  group.position.y = 0.02;
  return group;
}

function makeObject3DHierarchy(color) {
  const root = new THREE.Object3D();
  const mid = new THREE.Object3D();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), materialFromColor(color));
  body.rotation.set(0, Math.PI / 5, Math.PI / 8);
  body.position.y = 0.85;
  const satellite = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 12), materialFromColor(color));
  satellite.position.set(0.72, 1.35, 0);
  body.castShadow = true;
  satellite.castShadow = true;
  mid.add(body, satellite);
  root.add(mid);
  return root;
}

function nextName(prefix) {
  objectSerial += 1;
  return `${prefix} ${objectSerial}`;
}

function addShape(kind) {
  const color = ui.shapeColor.value;
  const names = {
    box: 'Cube', sphere: 'Sphere', cylinder: 'Cylinder', cone: 'Cone',
    torus: 'Torus', group: 'Group', object: 'Object3D'
  };
  const prefix = names[kind] || 'Object';
  let object;
  if (kind === 'group') object = makeGroup(color);
  else if (kind === 'object') object = makeObject3DHierarchy(color);
  else object = makePrimitive(kind, color);
  attachObject(object, userRoot, { name: nextName(prefix) });
  setStatus(`Added ${object.userData.name}. Choose Save World to store it offline.`, 'idle');
  return object;
}

function replaceUserObjects(objects) {
  clearSelection();
  const current = collectUserRoots();
  for (const root of current) {
    root.parent?.remove(root);
    disposeObjectTree(root);
  }
  for (const object of objects) userRoot.add(object);
  updateObjectUI();
}

function saveWorld() {
  try {
    const roots = collectUserRoots();
    const snapshot = createSnapshot(roots);
    const result = writeSnapshot(snapshot);
    updateLastSaved(result.snapshot.savedAt);
    setStatus(
      `Saved ${snapshot.objects.length} root objects (${snapshot.objectCount} total nodes) in local storage. This snapshot restores automatically on reload.`,
      'ok'
    );
    return true;
  } catch (error) {
    console.warn('World save aborted:', error);
    setStatus(`Save aborted: ${errorText(error)} Existing saved world was not overwritten.`, 'error');
    return false;
  }
}

function loadWorld(options = {}) {
  const auto = Boolean(options.auto);
  try {
    const stored = readSnapshot();
    if (!stored) {
      if (auto) {
        updateLastSaved(null);
        setStatus('Ready — no saved world yet. Choose Save World to keep this scene in this browser.', 'idle');
      } else {
        setStatus('No saved world found. Build a scene, then choose Save World.', 'idle');
      }
      return false;
    }
    const objects = buildSnapshotObjects(stored.snapshot);
    replaceUserObjects(objects);
    updateLastSaved(stored.snapshot.savedAt);
    setStatus(
      `${auto ? 'Auto-restored' : 'Loaded'} ${objects.length} root objects (${countNodes(objects)} total nodes) from a validated local snapshot.`,
      'ok'
    );
    return true;
  } catch (error) {
    console.warn('World load rejected:', error);
    setStatus(
      `${auto ? 'Auto-restore skipped' : 'Load aborted'}: ${errorText(error)} Use Clear Saved World or fix the scene and Save World to recover.`,
      'error'
    );
    return false;
  }
}

function clearSavedWorld() {
  try {
    const removed = clearSnapshot();
    updateLastSaved(null);
    setStatus(
      removed > 0
        ? `Cleared ${removed} saved snapshot${removed === 1 ? '' : 's'}. The current scene is unchanged.`
        : 'No saved world to clear. The current scene is unchanged.',
      'ok'
    );
    return true;
  } catch (error) {
    console.warn('Could not clear saved world:', error);
    setStatus(`Could not clear saved world: ${errorText(error)}`, 'error');
    return false;
  }
}

function exportScene() {
  const roots = collectUserRoots();
  if (roots.length === 0) {
    setStatus('No user-created objects found to export. Try creating some objects first.', 'error');
    console.warn('No user-created objects found to export.');
    return false;
  }
  const exportRoot = new THREE.Scene();
  for (const root of roots) exportRoot.add(root.clone(true));
  const exporter = new GLTFExporter();
  try {
    exporter.parse(
      exportRoot,
      (gltf) => {
        const blob = new Blob([JSON.stringify(gltf)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'scene.gltf';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatus(`Exported scene.gltf with ${roots.length} root objects. The saved world was not changed.`, 'ok');
      },
      (error) => {
        console.error('glTF export failed:', error);
        setStatus(`Export failed: ${errorText(error)} The saved world was not changed.`, 'error');
      },
      { binary: false }
    );
  } catch (error) {
    console.error('glTF export failed:', error);
    setStatus(`Export failed: ${errorText(error)} The saved world was not changed.`, 'error');
    return false;
  }
  return true;
}

function deleteSelectedObject() {
  if (!selectedObject) return;
  const name = selectedObject.userData?.name || selectedObject.name || selectedObject.type;
  const parent = selectedObject.parent;
  clearSelection();
  parent?.remove(selectedObject);
  disposeObjectTree(selectedObject);
  updateObjectUI();
  setStatus(`Removed ${name}. Choose Save World to update the snapshot.`, 'idle');
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

controlElement.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || transformControls.dragging) return;
  const rect = controlElement.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(collectUserRoots(), true);
  const hit = hits.find((entry) => entry.object.visible && !entry.object.userData?.isEnvironment);
  if (!hit) {
    clearSelection();
    return;
  }
  let target = hit.object;
  if (!event.shiftKey) {
    while (
      target.parent && target.parent !== scene && target.parent !== userRoot &&
      !environmentObjects.has(target.parent) &&
      (target.parent.userData?.isUserCreated || target.parent.userData?.isSerializedFromCode)
    ) target = target.parent;
  }
  setSelection(target);
});

function switchTab(tab) {
  activeTab = tab === 'canvas' ? 'canvas' : 'world';
  ui.canvasTab.hidden = activeTab !== 'canvas';
  ui.worldTab.hidden = activeTab !== 'world';
  ui.canvasButton.classList.toggle('active', activeTab === 'canvas');
  ui.worldButton.classList.toggle('active', activeTab === 'world');
  ui.canvasButton.setAttribute('aria-selected', String(activeTab === 'canvas'));
  ui.worldButton.setAttribute('aria-selected', String(activeTab === 'world'));
  requestAnimationFrame(() => {
    if (activeTab === 'world') resizeWorld();
    else resizeSketch();
  });
}

function resizeWorld() {
  const rect = ui.viewport.getBoundingClientRect();
  const width = Math.max(1, Math.floor(rect.width));
  const height = Math.max(1, Math.floor(rect.height));
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  if (renderer) renderer.setSize(width, height, false);
  else {
    controlElement.width = width;
    controlElement.height = height;
  }
}

function resizeSketch() {
  const rect = ui.sketchCanvas.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.floor(rect.width * ratio));
  const height = Math.max(1, Math.floor(rect.height * ratio));
  if (ui.sketchCanvas.width !== width || ui.sketchCanvas.height !== height) {
    ui.sketchCanvas.width = width;
    ui.sketchCanvas.height = height;
    redrawSketch();
  }
}

const sketch = {
  strokes: [],
  active: null,
  color: '#2563eb',
  tool: 'pen'
};

function redrawSketch() {
  const context = ui.sketchCanvas.getContext('2d');
  context.clearRect(0, 0, ui.sketchCanvas.width, ui.sketchCanvas.height);
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  for (const stroke of sketch.strokes) {
    context.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
    context.strokeStyle = stroke.color;
    context.lineWidth = (stroke.tool === 'eraser' ? 26 : 4) * ratio;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    stroke.points.forEach((point, index) => {
      const x = point.x * ratio;
      const y = point.y * ratio;
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    if (stroke.points.length === 1) {
      const point = stroke.points[0];
      context.lineTo(point.x * ratio + 0.01, point.y * ratio + 0.01);
    }
    context.stroke();
  }
  context.globalCompositeOperation = 'source-over';
}

function persistSketch() {
  try {
    localStorage.setItem('vibe-draw-sketch', JSON.stringify({ strokes: sketch.strokes }));
  } catch (error) {
    console.warn('Sketch could not be stored locally:', error);
  }
}

function restoreSketch() {
  try {
    const raw = localStorage.getItem('vibe-draw-sketch');
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.strokes)) sketch.strokes = parsed.strokes;
  } catch (error) {
    console.warn('Sketch snapshot ignored:', error);
  }
}

function sketchPoint(event) {
  const rect = ui.sketchCanvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

ui.sketchCanvas.addEventListener('pointerdown', (event) => {
  event.preventDefault();
  ui.sketchCanvas.setPointerCapture(event.pointerId);
  sketch.active = { color: sketch.color, tool: sketch.tool, points: [sketchPoint(event)] };
  sketch.strokes.push(sketch.active);
  redrawSketch();
});
ui.sketchCanvas.addEventListener('pointermove', (event) => {
  if (!sketch.active) return;
  sketch.active.points.push(sketchPoint(event));
  redrawSketch();
});
const finishStroke = () => {
  if (!sketch.active) return;
  sketch.active = null;
  persistSketch();
};
ui.sketchCanvas.addEventListener('pointerup', finishStroke);
ui.sketchCanvas.addEventListener('pointercancel', finishStroke);

document.querySelectorAll('[data-tool]').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('[data-tool]').forEach((item) => item.classList.remove('active'));
    button.classList.add('active');
    sketch.tool = button.dataset.tool;
  });
});

document.querySelectorAll('[data-color]').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('[data-color]').forEach((item) => item.classList.remove('active'));
    button.classList.add('active');
    sketch.color = button.dataset.color;
    sketch.tool = 'pen';
    document.querySelector('[data-tool="pen"]').classList.add('active');
    document.querySelector('[data-tool="eraser"]').classList.remove('active');
  });
});

byId('clear-sketch').addEventListener('click', () => {
  sketch.strokes = [];
  sketch.active = null;
  redrawSketch();
  persistSketch();
});

byId('make-3d').addEventListener('click', () => {
  const kinds = ['box', 'sphere', 'cylinder', 'cone', 'torus'];
  const kind = kinds[sketch.strokes.length % kinds.length];
  const color = sketch.strokes.at(-1)?.color || sketch.color;
  const object = attachObject(makePrimitive(kind, color), userRoot, { name: nextName('Sketch Model') });
  switchTab('world');
  setStatus(`Made ${object.userData.name} from your sketch. Choose Save World to store it offline.`, 'idle');
});

ui.canvasButton.addEventListener('click', () => switchTab('canvas'));
ui.worldButton.addEventListener('click', () => switchTab('world'));

document.querySelectorAll('[data-shape]').forEach((button) => {
  button.addEventListener('click', () => addShape(button.dataset.shape));
});

document.querySelectorAll('[data-mode]').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('[data-mode]').forEach((item) => item.classList.remove('active'));
    button.classList.add('active');
    transformControls.setMode(button.dataset.mode);
  });
});

ui.deleteSelected.addEventListener('click', deleteSelectedObject);
ui.save.addEventListener('click', saveWorld);
ui.load.addEventListener('click', () => loadWorld());
ui.clearSaved.addEventListener('click', clearSavedWorld);
ui.export.addEventListener('click', exportScene);

window.addEventListener('keydown', (event) => {
  if (activeTab !== 'world' || event.target instanceof HTMLInputElement) return;
  if (event.key === 'Delete' || event.key === 'Backspace') deleteSelectedObject();
  if (event.key === 'Escape') clearSelection();
});

new ResizeObserver(() => {
  if (activeTab === 'world') resizeWorld();
  else resizeSketch();
}).observe(ui.viewport);
window.addEventListener('resize', () => {
  resizeWorld();
  resizeSketch();
});

function animate() {
  requestAnimationFrame(animate);
  orbit.update();
  if (selectionBox && selectedObject) selectionBox.update();
  showcase.rotation.y = Math.sin(performance.now() * 0.00012) * 0.012;
  if (renderer) renderer.render(scene, camera);
}

const api = {
  THREE,
  scene,
  camera,
  renderer,
  userRoot,
  storageKey: STORAGE_KEY,
  persistence,
  activeTab: () => activeTab,
  switchTab,
  getObjects: () => collectUserRoots(),
  getObjectCount: () => countNodes(collectUserRoots()),
  addObject: attachObject,
  createMesh: (kind = 'box', options = {}) => {
    const object = makePrimitive(kind, options.color);
    return options.add === false ? object : attachObject(object, options.parent || userRoot, { name: nextName('Mesh'), ...options });
  },
  createGroup: (options = {}) => {
    const object = makeGroup(options.color);
    return options.add === false ? object : attachObject(object, options.parent || userRoot, { name: nextName('Group'), ...options });
  },
  createObject3D: (options = {}) => {
    const object = makeObject3DHierarchy(options.color);
    return options.add === false ? object : attachObject(object, options.parent || userRoot, { name: nextName('Object3D'), ...options });
  },
  clearScene: () => replaceUserObjects([]),
  select: setSelection,
  clearSelection,
  save: saveWorld,
  saveWorld,
  load: loadWorld,
  loadWorld,
  clearSaved: clearSavedWorld,
  clearSavedWorld,
  export: exportScene,
  exportScene,
  serialize: () => createSnapshot(collectUserRoots()),
  validate: validateSnapshot,
  build: buildSnapshotObjects,
  readStored: readSnapshot,
  getStoredSnapshot: () => readSnapshot()?.snapshot || null,
  getStatus: () => ui.status.textContent,
  setStatus
};

window.THREE = THREE;
window.__threeScene = scene;
window.__camera = camera;
window.__renderer = renderer;
window.__exportScene = exportScene;
window.__environmentSettings = { showOcean: false };
window.WorldPersistence = persistence;
window.vibeDraw = api;
window.__vibeDraw = api;

restoreSketch();
switchTab('world');
resizeWorld();
resizeSketch();
updateObjectUI();
animate();
loadWorld({ auto: true });
