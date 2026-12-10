import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  WORLD_STORAGE_KEY,
  clearSavedWorld,
  disposeObjects,
  loadWorld,
  saveWorld,
  serializeWorld,
  validateWorldSnapshot,
} from './world-persistence.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const scene = new THREE.Scene();
scene.background = new THREE.Color('#e8e9ed');
scene.fog = new THREE.Fog('#e8e9ed', 18, 40);

const worldRoot = new THREE.Group();
worldRoot.name = 'User World';
scene.add(worldRoot);

const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
camera.position.set(6.8, 5.4, 7.6);

let renderer;
let orbitControls;
let transformControls;
let selectedObject = null;
let activeTab = 'world';
let hasValidSnapshot = false;
let dirty = false;
let toastTimer;
let objectSerial = 0;
let grid;
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const palette = ['#789e91', '#d78569', '#9b88c5', '#dfb65f', '#7895ad'];

function makeId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `vibe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function identify(object, name, userData = {}) {
  object.name = name;
  object.userData = { ...userData, id: makeId(), name, isUserCreated: true };
  objectSerial += 1;
  return object;
}

function makeMesh(geometry, color, name) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.02 });
  const mesh = identify(new THREE.Mesh(geometry, material), name);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createDefaultWorld() {
  const totem = identify(new THREE.Group(), 'Sunday totem');
  totem.position.set(-1.55, 0, 0.2);
  const base = makeMesh(new THREE.CylinderGeometry(0.69, 0.77, 0.28, 64), '#a795c7', 'Lilac plinth');
  base.position.y = 0.14;
  const stem = makeMesh(new THREE.CapsuleGeometry(0.34, 0.92, 8, 32), '#82aa9b', 'Sage stem');
  stem.position.y = 1.03;
  const halo = makeMesh(new THREE.TorusGeometry(0.43, 0.12, 24, 64), '#e2b65c', 'Golden halo');
  halo.position.y = 1.9;
  halo.rotation.x = Math.PI / 2;
  totem.add(base, stem, halo);

  const arch = identify(new THREE.Group(), 'Terracotta arch');
  arch.position.set(1.25, 0, 0.15);
  arch.rotation.y = -0.22;
  const left = makeMesh(new THREE.BoxGeometry(0.32, 1.08, 0.42), '#ce7f64', 'Left pillar');
  left.position.set(-0.52, 0.54, 0);
  const right = makeMesh(new THREE.BoxGeometry(0.32, 1.08, 0.42), '#ce7f64', 'Right pillar');
  right.position.set(0.52, 0.54, 0);
  const crown = makeMesh(new THREE.TorusGeometry(0.52, 0.16, 24, 64, Math.PI), '#ce7f64', 'Arched crown');
  crown.position.y = 1.08;
  arch.add(left, right, crown);

  const orbit = identify(new THREE.Object3D(), 'Floating orbit');
  orbit.position.set(0.05, 0, -1.65);
  const orb = makeMesh(new THREE.SphereGeometry(0.47, 48, 32), '#8d9fbd', 'Blue moon');
  orb.position.y = 0.87;
  const ring = makeMesh(new THREE.TorusGeometry(0.73, 0.055, 16, 80), '#d7a9a0', 'Orbit ring');
  ring.position.y = 0.87;
  ring.rotation.set(1.12, 0.15, -0.35);
  orbit.add(orb, ring);

  worldRoot.add(totem, arch, orbit);
}

function setupEnvironment() {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100),
    new THREE.MeshStandardMaterial({ color: '#e8e9ed', roughness: 1, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.015;
  ground.receiveShadow = true;
  scene.add(ground);

  grid = new THREE.GridHelper(40, 40, '#b8bac2', '#c9cbd1');
  grid.position.y = 0.002;
  grid.material.transparent = true;
  grid.material.opacity = 0.38;
  grid.material.depthWrite = false;
  scene.add(grid);

  const hemisphere = new THREE.HemisphereLight('#ffffff', '#b5aec5', 2.1);
  scene.add(hemisphere);
  const key = new THREE.DirectionalLight('#fff7ec', 3.1);
  key.position.set(-4, 8, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -7;
  key.shadow.camera.right = 7;
  key.shadow.camera.top = 7;
  key.shadow.camera.bottom = -7;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 25;
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.025;
  scene.add(key);
  const fill = new THREE.DirectionalLight('#dcd8ff', 1.15);
  fill.position.set(5, 3, -4);
  scene.add(fill);
}

function setupRenderer() {
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: $('#world-canvas'),
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.target.set(0, 0.78, 0);
    orbitControls.enableDamping = true;
    orbitControls.dampingFactor = 0.075;
    orbitControls.minDistance = 4;
    orbitControls.maxDistance = 24;
    orbitControls.maxPolarAngle = Math.PI / 2 - 0.025;
    orbitControls.update();
    orbitControls.saveState();

    transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.72);
    transformControls.setMode('translate');
    transformControls.visible = false;
    scene.add(transformControls);
    transformControls.addEventListener('dragging-changed', (event) => {
      orbitControls.enabled = !event.value;
      if (event.value) $('#world-canvas').style.cursor = 'grabbing';
      else $('#world-canvas').style.cursor = '';
    });
    transformControls.addEventListener('objectChange', () => {
      if (!selectedObject) return;
      updateInspectorFields();
      setDirty(true);
    });
    resizeWorld();
  } catch (error) {
    console.error('Unable to initialize the 3D viewport:', error);
    $('#webgl-error').hidden = false;
    $('#world-canvas').hidden = true;
  }
}

function resizeWorld() {
  if (!renderer) return;
  const bounds = $('#viewport').getBoundingClientRect();
  if (bounds.width < 1 || bounds.height < 1) return;
  renderer.setSize(bounds.width, bounds.height, false);
  camera.aspect = bounds.width / bounds.height;
  camera.updateProjectionMatrix();
}

function animate() {
  requestAnimationFrame(animate);
  if (!renderer || activeTab !== 'world') return;
  orbitControls?.update();
  renderer.render(scene, camera);
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

function objectIcon(object) {
  if (object.type === 'Mesh') {
    const icons = {
      BoxGeometry: 'box', SphereGeometry: 'sphere', CylinderGeometry: 'cylinder',
      ConeGeometry: 'cone', TorusGeometry: 'torus', CapsuleGeometry: 'sphere',
    };
    return icons[object.geometry?.type] || 'object';
  }
  return object.type === 'Group' ? 'group' : 'folder';
}

function findObjectById(id) {
  let found = null;
  worldRoot.traverse((object) => {
    if (!found && object.userData?.id === id) found = object;
  });
  return found;
}

function updateCounts() {
  const rootCount = worldRoot.children.length;
  let meshCount = 0;
  worldRoot.traverse((object) => {
    if (object.isMesh) meshCount += 1;
  });
  $('#scene-count').textContent = String(rootCount);
  $('#viewport-object-count').textContent = `${rootCount} ${rootCount === 1 ? 'object' : 'objects'} · ${meshCount} ${meshCount === 1 ? 'mesh' : 'meshes'}`;
  $('#world-empty').hidden = rootCount !== 0 || !renderer;
}

function renderSceneTree() {
  const tree = $('#scene-tree');
  tree.replaceChildren();
  const list = document.createElement('ul');
  list.className = 'tree-group';
  list.setAttribute('role', 'group');

  const appendObject = (object, parent) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `tree-row${selectedObject === object ? ' selected' : ''}`;
    button.dataset.objectId = object.userData.id;
    button.setAttribute('role', 'treeitem');
    button.setAttribute('aria-selected', String(selectedObject === object));
    button.setAttribute('aria-label', `Select ${object.name}`);
    button.append(icon(objectIcon(object)));
    const name = document.createElement('span');
    name.className = 'tree-name';
    name.textContent = object.name || 'Untitled object';
    const kind = document.createElement('span');
    kind.className = 'tree-kind';
    kind.textContent = object.type === 'Object3D' ? 'Object' : object.type;
    button.append(name, kind);
    button.addEventListener('click', () => setSelected(object));
    item.append(button);
    if (object.children.length) {
      const children = document.createElement('ul');
      children.className = 'tree-children';
      children.setAttribute('role', 'group');
      object.children.forEach((child) => appendObject(child, children));
      item.append(children);
    }
    parent.append(item);
  };

  worldRoot.children.forEach((object) => appendObject(object, list));
  tree.append(list);
  $('#empty-tree').hidden = worldRoot.children.length !== 0;
  updateCounts();
}

function updateDirtyLabel() {
  const label = $('#dirty-label');
  label.classList.toggle('dirty', dirty);
  label.textContent = dirty ? 'Unsaved changes' : hasValidSnapshot ? 'All changes saved' : 'Ready to save';
}

function setDirty(value) {
  dirty = value;
  updateDirtyLabel();
}

function setStatus(message, tone = 'neutral', meta = 'Stored only in this browser') {
  $('#world-status').dataset.tone = tone;
  $('#world-status-text').textContent = message;
  $('#snapshot-meta').textContent = meta;
  const use = $('#world-status .status-icon use');
  use.setAttribute('href', tone === 'success' ? '#i-check' : tone === 'error' ? '#i-warning' : '#i-info');
}

function formatSaveTime(snapshot) {
  const date = new Date(snapshot.savedAt);
  const formatted = new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(date);
  const count = snapshot.objects.length;
  return `${formatted} · ${count} root ${count === 1 ? 'object' : 'objects'}`;
}

function showToast(message) {
  clearTimeout(toastTimer);
  $('#toast-text').textContent = message;
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => {
    $('#toast').hidden = true;
  }, 3200);
}

function handleSave() {
  try {
    const snapshot = saveWorld(worldRoot);
    hasValidSnapshot = true;
    setDirty(false);
    setStatus('World saved. It will be here when you come back.', 'success', formatSaveTime(snapshot));
    return true;
  } catch (error) {
    console.warn('Save aborted:', error.message);
    setStatus(`Save aborted. ${error.message} Your previous saved world is unchanged.`, 'error', 'Nothing was overwritten');
    return false;
  }
}

function handleLoad(isAutomatic = false) {
  try {
    const result = loadWorld(worldRoot);
    if (!result) {
      if (!isAutomatic) setStatus('No saved world yet. Save this world first, then load it anytime.', 'neutral', 'Your current world is unchanged');
      return false;
    }
    setSelected(null);
    hasValidSnapshot = true;
    setDirty(false);
    renderSceneTree();
    setStatus(isAutomatic ? 'Welcome back. Your saved world has been restored.' : 'Saved world loaded. Pick up right where you left off.', 'success', formatSaveTime(result.snapshot));
    return true;
  } catch (error) {
    console.warn('Load rejected:', error.message);
    setStatus(`${isAutomatic ? 'Auto-restore skipped' : 'Load rejected'}. ${error.message}`, 'error', 'Clear the bad save or save this world to recover');
    return false;
  }
}

function handleClearSaved() {
  try {
    const existed = clearSavedWorld();
    hasValidSnapshot = false;
    setDirty(false);
    setStatus(existed ? 'Saved world cleared. Your open scene is still right here.' : 'There is no saved world to clear. Your open scene is unchanged.', 'neutral', 'This does not delete the objects on your canvas');
    return existed;
  } catch (error) {
    setStatus(error.message, 'error', 'The saved data was not changed');
    return false;
  }
}

function setSelected(object) {
  selectedObject = object;
  if (transformControls) {
    transformControls.detach();
    if (object) transformControls.attach(object);
    transformControls.visible = Boolean(object);
  }
  $$('.tree-row').forEach((row) => {
    const isSelected = row.dataset.objectId === object?.userData?.id;
    row.classList.toggle('selected', isSelected);
    row.setAttribute('aria-selected', String(isSelected));
  });
  $('#delete-button').disabled = !object;
  $('#no-selection').hidden = Boolean(object);
  $('#selection-details').hidden = !object;
  $('#inspector-title').textContent = object ? 'Object settings' : 'World inspector';
  if (object) updateInspectorFields();
}

function updateInspectorFields() {
  if (!selectedObject) return;
  $('#object-name').value = selectedObject.name;
  $('#object-type').textContent = `${selectedObject.type}${selectedObject.isMesh ? ` · ${selectedObject.geometry.type.replace('Geometry', '')}` : ''}`;
  $('#object-id').textContent = selectedObject.userData.id.slice(0, 8);
  for (const [index, axis] of ['x', 'y', 'z'].entries()) {
    $(`#position-${axis}`).value = Number(selectedObject.position.toArray()[index].toFixed(3));
    $(`#rotation-${axis}`).value = Number(THREE.MathUtils.radToDeg(selectedObject.rotation.toArray()[index]).toFixed(2));
    $(`#scale-${axis}`).value = Number(selectedObject.scale.toArray()[index].toFixed(3));
  }
  let coloredMesh = null;
  selectedObject.traverse((object) => {
    if (!coloredMesh && object.isMesh && !Array.isArray(object.material) && object.material.color) coloredMesh = object;
  });
  $('#object-color').disabled = !coloredMesh;
  if (coloredMesh) $('#object-color').value = `#${coloredMesh.material.color.getHexString()}`;
}

function addObject(kind) {
  const color = palette[objectSerial % palette.length];
  let object;
  let y = 0.5;
  if (kind === 'box') object = makeMesh(new THREE.BoxGeometry(1, 1, 1), color, `Box ${String(objectSerial + 1).padStart(2, '0')}`);
  else if (kind === 'sphere') {
    object = makeMesh(new THREE.SphereGeometry(0.58, 40, 28), color, `Sphere ${String(objectSerial + 1).padStart(2, '0')}`);
    y = 0.58;
  } else if (kind === 'cylinder') {
    object = makeMesh(new THREE.CylinderGeometry(0.5, 0.5, 1.1, 48), color, `Cylinder ${String(objectSerial + 1).padStart(2, '0')}`);
    y = 0.55;
  } else if (kind === 'cone') {
    object = makeMesh(new THREE.ConeGeometry(0.58, 1.2, 48), color, `Cone ${String(objectSerial + 1).padStart(2, '0')}`);
    y = 0.6;
  } else if (kind === 'torus') {
    object = makeMesh(new THREE.TorusGeometry(0.52, 0.17, 24, 64), color, `Torus ${String(objectSerial + 1).padStart(2, '0')}`);
    object.rotation.x = Math.PI / 2;
    y = 0.2;
  } else if (kind === 'group') {
    object = identify(new THREE.Group(), `Group ${String(objectSerial + 1).padStart(2, '0')}`);
    y = 0;
  } else return null;

  const parent = selectedObject && ['Group', 'Object3D'].includes(selectedObject.type) ? selectedObject : worldRoot;
  if (parent === worldRoot) {
    const index = worldRoot.children.length;
    object.position.set((index % 4 - 1.5) * 1.25, y, Math.floor(index / 4) * -1.15 + 1.25);
  } else {
    object.position.set(0, y, 0);
  }
  parent.add(object);
  setSelected(object);
  setDirty(true);
  renderSceneTree();
  closeQuickAdd();
  showToast(`${object.name} added${parent === worldRoot ? '' : ` to ${parent.name}`}.`);
  return object;
}

function deleteSelected() {
  if (!selectedObject?.parent) return;
  const name = selectedObject.name;
  const removed = selectedObject;
  setSelected(null);
  removed.parent.remove(removed);
  disposeObjects([removed]);
  setDirty(true);
  renderSceneTree();
  showToast(`${name} removed.`);
}

function setTransformMode(mode) {
  if (!['translate', 'rotate', 'scale'].includes(mode)) return;
  transformControls?.setMode(mode);
  $$('.transform-button').forEach((button) => {
    const active = button.dataset.transform === mode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function setupWorldPicking() {
  const canvas = $('#world-canvas');
  let start = null;
  canvas.addEventListener('pointerdown', (event) => {
    start = { x: event.clientX, y: event.clientY, button: event.button };
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!start || start.button !== 0 || transformControls?.dragging) return;
    const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    start = null;
    if (distance > 5) return;
    const bounds = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(worldRoot.children, true).filter((hit) => {
      let current = hit.object;
      while (current && current !== worldRoot) {
        if (!current.visible) return false;
        current = current.parent;
      }
      return true;
    });
    if (!hits.length) {
      setSelected(null);
      return;
    }
    let target = hits[0].object;
    if (!event.shiftKey) {
      while (target.parent && target.parent !== worldRoot) target = target.parent;
    }
    setSelected(target === selectedObject ? null : target);
  });
}

function closeQuickAdd() {
  $('#quick-add-menu').hidden = true;
  $('#mobile-add-button').setAttribute('aria-expanded', 'false');
}

async function exportWorld() {
  if (!worldRoot.children.length) {
    showToast('Add an object before exporting your world.');
    return false;
  }
  const button = $('#export-button');
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  const exportScene = new THREE.Scene();
  exportScene.name = 'Vibe Draw World';
  try {
    for (const object of worldRoot.children) exportScene.add(object.clone(true));
  } catch (error) {
    button.disabled = false;
    button.removeAttribute('aria-busy');
    showToast(`Export failed: ${error.message}`);
    return false;
  }

  return new Promise((resolve) => {
    const finish = () => {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    };
    try {
      const exporter = new GLTFExporter();
      exporter.parse(
        exportScene,
        (gltf) => {
          try {
            const blob = new Blob([JSON.stringify(gltf)], { type: 'model/gltf+json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'scene.gltf';
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            showToast('Your world is ready in scene.gltf.');
            resolve(true);
          } catch (error) {
            showToast(`Export failed: ${error.message}`);
            resolve(false);
          } finally {
            finish();
          }
        },
        (error) => {
          console.error('glTF export failed:', error);
          showToast(`Export failed: ${error.message || 'Unknown exporter error'}`);
          finish();
          resolve(false);
        },
        { binary: false },
      );
    } catch (error) {
      console.error('glTF export failed:', error);
      showToast(`Export failed: ${error.message}`);
      finish();
      resolve(false);
    }
  });
}

function switchTab(tab) {
  if (!['world', 'sketch'].includes(tab)) return;
  activeTab = tab;
  $$('.workspace-tab').forEach((button) => {
    const active = button.dataset.tab === tab;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
    button.tabIndex = active ? 0 : -1;
  });
  $('#world-panel').hidden = tab !== 'world';
  $('#sketch-panel').hidden = tab !== 'sketch';
  $$('.world-only').forEach((element) => {
    element.hidden = tab !== 'world';
  });
  closeQuickAdd();
  requestAnimationFrame(() => {
    if (tab === 'world') resizeWorld();
    else resizeSketch();
  });
}

const strokes = [];
let activeStroke = null;
let inkColor = '#25242a';

function resizeSketch() {
  const canvas = $('#sketch-canvas');
  const bounds = canvas.parentElement.getBoundingClientRect();
  if (bounds.width < 1 || bounds.height < 1) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(bounds.width * ratio);
  canvas.height = Math.round(bounds.height * ratio);
  canvas.dataset.ratio = String(ratio);
  redrawSketch();
}

function redrawSketch() {
  const canvas = $('#sketch-canvas');
  const context = canvas.getContext('2d');
  const ratio = Number(canvas.dataset.ratio || 1);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, canvas.width / ratio, canvas.height / ratio);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.lineWidth = 2.2;
  for (const stroke of strokes) {
    if (!stroke.points.length) continue;
    context.strokeStyle = stroke.color;
    context.beginPath();
    context.moveTo(stroke.points[0].x, stroke.points[0].y);
    if (stroke.points.length === 1) context.lineTo(stroke.points[0].x + 0.01, stroke.points[0].y + 0.01);
    for (const point of stroke.points.slice(1)) context.lineTo(point.x, point.y);
    context.stroke();
  }
  canvas.parentElement.classList.toggle('has-ink', strokes.some((stroke) => stroke.points.length));
}

function sketchPoint(event) {
  const bounds = $('#sketch-canvas').getBoundingClientRect();
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
}

function setupSketch() {
  const canvas = $('#sketch-canvas');
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    activeStroke = { color: inkColor, points: [sketchPoint(event)] };
    strokes.push(activeStroke);
    redrawSketch();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!activeStroke) return;
    activeStroke.points.push(sketchPoint(event));
    redrawSketch();
  });
  const finishStroke = () => {
    activeStroke = null;
  };
  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);
  $('#undo-sketch-button').addEventListener('click', () => {
    strokes.pop();
    redrawSketch();
  });
  $('#clear-sketch-button').addEventListener('click', () => {
    strokes.length = 0;
    redrawSketch();
  });
  $$('.ink-color').forEach((button) => {
    button.addEventListener('click', () => {
      inkColor = button.dataset.color;
      $$('.ink-color').forEach((color) => color.classList.toggle('active', color === button));
    });
  });
}

function setupEvents() {
  $$('[data-tab]').forEach((button) => button.addEventListener('click', () => switchTab(button.dataset.tab)));
  $$('[data-add]').forEach((button) => button.addEventListener('click', () => addObject(button.dataset.add)));
  $$('[data-transform]').forEach((button) => button.addEventListener('click', () => setTransformMode(button.dataset.transform)));
  $('#save-world-button').addEventListener('click', handleSave);
  $('#load-world-button').addEventListener('click', () => handleLoad(false));
  $('#clear-saved-world-button').addEventListener('click', handleClearSaved);
  $('#export-button').addEventListener('click', exportWorld);
  $('#delete-button').addEventListener('click', deleteSelected);
  $('#reset-camera-button').addEventListener('click', () => orbitControls?.reset());
  $('#grid-button').addEventListener('click', () => {
    if (!grid) return;
    grid.visible = !grid.visible;
    $('#grid-button').classList.toggle('active', grid.visible);
    $('#grid-button').setAttribute('aria-pressed', String(grid.visible));
  });
  $('#mobile-add-button').addEventListener('click', () => {
    const opening = $('#quick-add-menu').hidden;
    $('#quick-add-menu').hidden = !opening;
    $('#mobile-add-button').setAttribute('aria-expanded', String(opening));
  });
  $('#help-button').addEventListener('click', () => $('#help-dialog').showModal());
  $('#close-help-button').addEventListener('click', () => $('#help-dialog').close());
  $('#help-dialog').addEventListener('click', (event) => {
    if (event.target === $('#help-dialog')) $('#help-dialog').close();
  });
  $('#object-name').addEventListener('input', (event) => {
    if (!selectedObject) return;
    selectedObject.name = event.target.value;
    selectedObject.userData.name = event.target.value;
    setDirty(true);
    renderSceneTree();
  });
  $('#object-name').addEventListener('blur', () => {
    if (!selectedObject || selectedObject.name.trim()) return;
    selectedObject.name = 'Untitled object';
    selectedObject.userData.name = selectedObject.name;
    updateInspectorFields();
    renderSceneTree();
  });
  for (const kind of ['position', 'rotation', 'scale']) {
    for (const [index, axis] of ['x', 'y', 'z'].entries()) {
      $(`#${kind}-${axis}`).addEventListener('change', (event) => {
        if (!selectedObject) return;
        let value = Number(event.target.value);
        if (!Number.isFinite(value)) {
          updateInspectorFields();
          return;
        }
        if (kind === 'rotation') value = THREE.MathUtils.degToRad(value);
        selectedObject[kind].setComponent(index, value);
        selectedObject.updateMatrix();
        setDirty(true);
      });
    }
  }
  $('#object-color').addEventListener('input', (event) => {
    if (!selectedObject) return;
    selectedObject.traverse((object) => {
      if (!object.isMesh) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.color?.set(event.target.value));
    });
    setDirty(true);
  });
  window.addEventListener('keydown', (event) => {
    const editing = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && activeTab === 'world') {
      event.preventDefault();
      handleSave();
      return;
    }
    if (editing || $('#help-dialog').open || activeTab !== 'world') return;
    if (event.key.toLowerCase() === 'w') setTransformMode('translate');
    else if (event.key.toLowerCase() === 'e') setTransformMode('rotate');
    else if (event.key.toLowerCase() === 'r') setTransformMode('scale');
    else if (event.key === 'Delete' || event.key === 'Backspace') deleteSelected();
    else if (event.key === 'Escape') {
      setSelected(null);
      closeQuickAdd();
    }
  });
  window.addEventListener('resize', () => {
    resizeWorld();
    if (activeTab === 'sketch') resizeSketch();
  });
  new ResizeObserver(resizeWorld).observe($('#viewport'));
  new ResizeObserver(() => {
    if (activeTab === 'sketch') resizeSketch();
  }).observe($('.drawing-wrap'));
}

setupEnvironment();
createDefaultWorld();
setupRenderer();
setupWorldPicking();
setupSketch();
setupEvents();
renderSceneTree();
setSelected(null);
updateDirtyLabel();
handleLoad(true);
switchTab('world');
animate();

window.vibeDraw = Object.freeze({
  storageKey: WORLD_STORAGE_KEY,
  get worldRoot() { return worldRoot; },
  get selectedObject() { return selectedObject; },
  save: handleSave,
  load: handleLoad,
  clearSaved: handleClearSaved,
  add: addObject,
  export: exportWorld,
  serialize: () => serializeWorld(worldRoot),
  validateSnapshot: validateWorldSnapshot,
});
