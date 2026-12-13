import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { clearSavedWorld, loadWorld, saveWorld } from './world-storage.js';
import { makeStarterWorld } from './starter-world.js';

const byId = id => document.getElementById(id);
const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const viewport = byId('viewport');
const scene = new THREE.Scene();
export const world = new THREE.Group();
scene.add(world);

const camera = new THREE.OrthographicCamera(-6, 6, 6, -6, .01, 220);
const initialView = new THREE.Vector3(8.5, 7, 11).normalize();
const hemisphere = new THREE.HemisphereLight('#fff5f0', '#8e80c1', 2.05);
scene.add(hemisphere);
const sun = new THREE.DirectionalLight('#fff1df', 2.15);
sun.position.set(-3, 8, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: .1, far: 30 });
sun.shadow.normalBias = .035;
sun.shadow.bias = -.0002;
scene.add(sun);
const fill = new THREE.DirectionalLight('#c4d7ff', .63);
fill.position.set(5, 4, -4);
scene.add(fill);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.ShadowMaterial({ color: '#493677', opacity: .19 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -.022;
floor.receiveShadow = true;
scene.add(floor);

const gridPoints = [];
for (let step = -24; step <= 24; step++) {
  gridPoints.push(-24, -.025, step, 24, -.025, step, step, -.025, -24, step, -.025, 24);
}
const grid = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(gridPoints, 3)),
  new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `varying vec2 ground;
      void main() { ground = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 ground;
      void main() { gl_FragColor = vec4(.54, .50, .72, .30 * (1.0 - smoothstep(4.0, 17.0, length(ground)))); }`,
  }));
grid.renderOrder = -1;
scene.add(grid);

let renderer;
let controls;
let frameRequest;
let viewHeight = 10;
let selected = null;
const expanded = new Set();
const outline = new THREE.BoxHelper(undefined, '#7950ec');
const outlineBounds = new THREE.Box3();
outline.visible = false;
scene.add(outline);

function draw() {
  frameRequest = undefined;
  outline.visible = !!selected && !outlineBounds.setFromObject(selected).isEmpty();
  if (outline.visible) outline.setFromObject(selected);
  renderer?.render(scene, camera);
}

function invalidate() {
  if (renderer && frameRequest === undefined && !byId('world-panel').hidden) frameRequest = requestAnimationFrame(draw);
}

function sizeView() {
  const { clientWidth: width, clientHeight: height } = viewport;
  if (!width || !height) return;
  const aspect = width / height;
  camera.left = -viewHeight * aspect / 2;
  camera.right = -camera.left;
  camera.top = viewHeight / 2;
  camera.bottom = -camera.top;
  camera.updateProjectionMatrix();
  renderer?.setSize(width, height, false);
  invalidate();
}

function frameWorld() {
  if (!controls || !viewport.clientHeight) return;
  world.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(world);
  if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 2, 2));
  const center = bounds.getCenter(new THREE.Vector3());
  const half = bounds.getSize(new THREE.Vector3()).multiplyScalar(.5);
  const right = new THREE.Vector3().crossVectors(camera.up, initialView).normalize();
  const up = new THREE.Vector3().crossVectors(initialView, right).normalize();
  const projection = basis => 2 * (half.x * Math.abs(basis.x) + half.y * Math.abs(basis.y) + half.z * Math.abs(basis.z));
  const aspect = viewport.clientWidth / viewport.clientHeight;
  viewHeight = Math.max(projection(up) * 1.41, projection(right) * 1.17 / aspect, 3);
  controls.target.copy(center).addScaledVector(up, -viewHeight * .05);
  camera.position.copy(controls.target).addScaledVector(initialView, Math.max(20, half.length() * 2));
  camera.far = Math.max(220, half.length() * 4);
  camera.zoom = 1;
  controls.update();
  sizeView();
}

try {
  renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D scene');
  viewport.prepend(renderer.domElement);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  controls.maxPolarAngle = Math.PI * .49;
  controls.minZoom = .25;
  controls.maxZoom = 5;
  controls.addEventListener('change', invalidate);
  new ResizeObserver(entries => {
    if (entries[0].contentRect.width) frameWorld();
  }).observe(viewport);
} catch (error) {
  const note = document.createElement('p');
  note.className = 'viewport-notice';
  note.textContent = '3D preview unavailable. You can still edit and save the scene.';
  viewport.prepend(note);
  console.warn(error);
}

const shapes = {
  box: { name: 'Cube', icon: 'cube', color: '#a583f0', height: .55, geometry: () => new THREE.BoxGeometry(1.1, 1.1, 1.1) },
  sphere: { name: 'Sphere', icon: 'sphere', color: '#f39db1', height: .60, geometry: () => new THREE.SphereGeometry(.60, 32, 20) },
  cone: { name: 'Cone', icon: 'cone', color: '#f6b96d', height: .70, geometry: () => new THREE.ConeGeometry(.60, 1.4, 24) },
  cylinder: { name: 'Cylinder', icon: 'cylinder', color: '#6ec9aa', height: .60, geometry: () => new THREE.CylinderGeometry(.54, .54, 1.2, 28) },
  torus: { name: 'Torus', icon: 'torus', color: '#75baf0', height: .66, geometry: () => new THREE.TorusGeometry(.49, .17, 16, 36) },
};
const axes = ['x', 'y', 'z'];
const transformNames = { position: 'Position', rotation: 'Rotation', scale: 'Scale' };
const fields = byId('transform-fields');
for (const [property, label] of Object.entries(transformNames)) {
  const row = document.createElement('div');
  row.className = 'axis-fields field';
  row.innerHTML = `<span>${label}</span>`;
  for (const axis of axes) {
    const input = document.createElement('input');
    input.type = 'number';
    input.step = 'any';
    input.id = `${property}-${axis}`;
    input.setAttribute('aria-label', `${label} ${axis.toUpperCase()}${property === 'rotation' ? ' in degrees' : ''}`);
    input.addEventListener('change', () => {
      if (!selected) return;
      if (Number.isFinite(input.valueAsNumber)) {
        selected[property][axis] = property === 'rotation' ? THREE.MathUtils.degToRad(input.valueAsNumber) : input.valueAsNumber;
        selected.updateMatrix();
        invalidate();
      }
      updateInspector();
    });
    row.append(input);
  }
  fields.append(row);
}

function status(message, kind = 'neutral') {
  byId('world-status').dataset.kind = kind;
  byId('status-message').textContent = message;
}

function displayName(object) {
  return object.name || object.type;
}

function showObjects() {
  const list = byId('object-list');
  const active = list.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  list.replaceChildren();
  const count = world.children.length;
  byId('object-count').textContent = `${count} ${count === 1 ? 'item' : 'items'} in your world`;
  byId('view-count').textContent = `${count} ${count === 1 ? 'object' : 'objects'}`;

  function addRow(object, depth) {
    const item = document.createElement('li');
    item.style.setProperty('--depth', depth);
    if (object.children.length) {
      const expand = document.createElement('button');
      expand.type = 'button';
      expand.className = 'expand';
      expand.innerHTML = icon('chevron');
      expand.dataset.focus = `expand-${object.uuid}`;
      expand.setAttribute('aria-label', `Toggle children of ${displayName(object)}`);
      expand.setAttribute('aria-expanded', expanded.has(object.uuid));
      expand.addEventListener('click', () => {
        if (expanded.has(object.uuid)) expanded.delete(object.uuid);
        else expanded.add(object.uuid);
        showObjects();
      });
      item.append(expand);
    } else {
      const placeholder = document.createElement('span');
      placeholder.className = 'expand-placeholder';
      item.append(placeholder);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'object-row';
    button.dataset.focus = `select-${object.uuid}`;
    button.setAttribute('aria-pressed', selected === object);
    button.innerHTML = icon(object.isMesh ? (shapes[object.userData.primitive]?.icon || 'cube') : 'group');
    const name = document.createElement('span');
    name.textContent = displayName(object);
    button.append(name);
    const type = document.createElement('small');
    type.textContent = typeof object.userData.kind === 'string' ? object.userData.kind : object.type;
    button.append(type);
    button.addEventListener('click', () => select(object));
    item.append(button);
    list.append(item);
    if (expanded.has(object.uuid)) for (const child of object.children) addRow(child, depth + 1);
  }

  for (const object of world.children) addRow(object, 0);
  if (!count) {
    const empty = document.createElement('li');
    empty.className = 'empty-list';
    empty.textContent = 'Use the shape tray to add your first object.';
    list.append(empty);
  }
  if (active) [...list.querySelectorAll('button')].find(button => button.dataset.focus === active)?.focus({ preventScroll: true });
}

function updateInspector() {
  byId('inspector-empty').hidden = !!selected;
  byId('properties').hidden = !selected;
  byId('selection-label').textContent = selected ? displayName(selected) : 'No object selected';
  if (!selected) return;
  byId('object-name').value = selected.name;
  for (const property of Object.keys(transformNames)) {
    for (const axis of axes) {
      const value = selected[property][axis];
      byId(`${property}-${axis}`).value = +(property === 'rotation' ? THREE.MathUtils.radToDeg(value) : value).toFixed(4);
    }
  }
  const color = selected.material?.color;
  byId('color-field').hidden = !color;
  if (color) byId('object-color').value = `#${color.getHexString()}`;
}

function select(object) {
  selected = object;
  for (let parent = object?.parent; parent && parent !== world; parent = parent.parent) expanded.add(parent.uuid);
  showObjects();
  updateInspector();
  invalidate();
}

export function addObject(object, parent = world) {
  parent.add(object);
  select(object);
  frameWorld();
  return object;
}

function disposeDetached(objects) {
  const retained = new Set();
  const disposed = new Set();
  function resources(object) {
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    return [object.geometry, ...materials].filter(resource => resource?.dispose);
  }
  world.traverse(object => resources(object).forEach(resource => retained.add(resource)));
  for (const root of objects) root.traverse(object => {
    for (const resource of resources(object)) {
      if (!retained.has(resource) && !disposed.has(resource)) {
        resource.dispose();
        disposed.add(resource);
      }
    }
  });
}

function replaceWorld(objects) {
  const previous = [...world.children];
  world.clear();
  for (const object of objects) world.add(object);
  expanded.clear();
  select(null);
  frameWorld();
  disposeDetached(previous);
}

function restore(automatic = false) {
  try {
    const objects = loadWorld(window.localStorage);
    if (objects === null) {
      if (automatic) replaceWorld(makeStarterWorld());
      status('No saved world yet.');
      return;
    }
    replaceWorld(objects);
    status(`${automatic ? 'Saved world restored' : 'World loaded'} · ${objectTotal(objects.length)}.`, 'success');
  } catch (error) {
    if (automatic) replaceWorld(makeStarterWorld());
    status(`Could not load saved world: ${error instanceof SyntaxError ? 'invalid snapshot JSON' : error.message}. ${automatic ? 'Opened the starter scene instead.' : 'Current scene unchanged.'}`, 'error');
  }
}

const objectTotal = count => `${count} ${count === 1 ? 'object' : 'objects'}`;
byId('save').addEventListener('click', () => {
  try {
    saveWorld(window.localStorage, world.children);
    status(`World saved locally · ${objectTotal(world.children.length)}.`, 'success');
  } catch (error) {
    status(`Could not save world: ${error.message}. Any previous save was kept.`, 'error');
  }
});
byId('load').addEventListener('click', () => restore());
byId('clear-saved').addEventListener('click', () => {
  try {
    clearSavedWorld(window.localStorage);
    status('Saved world cleared. Current scene unchanged.', 'success');
  } catch (error) {
    status(`Could not clear saved world: ${error.message}.`, 'error');
  }
});

byId('export').addEventListener('click', async () => {
  if (!world.children.length) {
    status('Add an object before exporting a scene.', 'error');
    return;
  }
  const button = byId('export');
  button.disabled = true;
  try {
    world.updateMatrixWorld(true);
    const output = await new GLTFExporter().parseAsync([...world.children], { binary: false });
    const url = URL.createObjectURL(new Blob([JSON.stringify(output)], { type: 'model/gltf+json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'scene.gltf';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status('Scene exported as glTF.', 'success');
  } catch (error) {
    status(`Export failed: ${error.message}.`, 'error');
  } finally {
    button.disabled = false;
  }
});

const destination = () => selected && !selected.isMesh ? selected : world;
for (const button of document.querySelectorAll('[data-shape]')) {
  button.addEventListener('click', () => {
    const kind = button.dataset.shape;
    const shape = shapes[kind];
    const parent = destination();
    const object = new THREE.Mesh(shape.geometry(), new THREE.MeshStandardMaterial({ color: shape.color, roughness: .65 }));
    object.name = shape.name;
    object.userData.primitive = kind;
    object.castShadow = object.receiveShadow = true;
    const placed = parent.children.filter(child => child.userData.primitive).length;
    const hasIsland = parent === world && world.children.some(child => child.userData.kind === 'Terrain');
    object.position.set((hasIsland ? 4.35 : 0) + (placed % 3) * 1.5, shape.height, Math.floor(placed / 3) * 1.5);
    addObject(object, parent);
  });
}

const menu = byId('container-menu');
function toggleMenu(open) {
  menu.hidden = !open;
  byId('add-container').setAttribute('aria-expanded', open);
}
byId('add-container').addEventListener('click', () => toggleMenu(menu.hidden));
document.addEventListener('click', event => {
  if (!event.target.closest('.object-menu')) toggleMenu(false);
});
function addContainer(object, name) {
  toggleMenu(false);
  object.name = name;
  addObject(object, destination());
}
byId('add-group').addEventListener('click', () => addContainer(new THREE.Group(), 'Group'));
byId('add-empty').addEventListener('click', () => addContainer(new THREE.Object3D(), 'Empty'));
byId('new-world').addEventListener('click', () => {
  toggleMenu(false);
  replaceWorld([]);
  status('Scene emptied. Saved world unchanged.');
});
byId('frame').addEventListener('click', frameWorld);
byId('grid').addEventListener('click', () => {
  grid.visible = !grid.visible;
  byId('grid').setAttribute('aria-pressed', grid.visible);
  invalidate();
});

byId('properties').addEventListener('submit', event => event.preventDefault());
byId('object-name').addEventListener('change', event => {
  if (selected) {
    selected.name = event.target.value;
    showObjects();
    updateInspector();
  }
});
byId('object-color').addEventListener('input', event => {
  selected?.material?.color?.set(event.target.value);
  invalidate();
});
function deleteSelected() {
  if (!selected) return;
  const object = selected;
  object.removeFromParent();
  select(null);
  disposeDetached([object]);
}
byId('delete-object').addEventListener('click', deleteSelected);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (!menu.hidden) {
      toggleMenu(false);
      byId('add-container').focus();
    } else if (!byId('world-panel').hidden) select(null);
  }
  if (event.key === 'Delete' && !byId('world-panel').hidden && !event.target.closest('input, textarea, [contenteditable]')) {
    deleteSelected();
  }
});

if (renderer) {
  let start;
  const raycaster = new THREE.Raycaster();
  renderer.domElement.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) start = [event.clientX, event.clientY];
  });
  renderer.domElement.addEventListener('pointercancel', () => { start = undefined; });
  renderer.domElement.addEventListener('pointerup', event => {
    if (!event.isPrimary || !start) return;
    const distance = Math.hypot(event.clientX - start[0], event.clientY - start[1]);
    start = undefined;
    if (distance > 5) return;
    const bounds = renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2((event.clientX - bounds.left) / bounds.width * 2 - 1,
      1 - (event.clientY - bounds.top) / bounds.height * 2);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(world.children, true).find(intersection => {
      for (let object = intersection.object; object; object = object.parent) if (!object.visible) return false;
      return true;
    });
    select(hit?.object ?? null);
  });
}

const tabs = [byId('sketch-tab'), byId('world-tab')];
function activateTab(tab) {
  for (const button of tabs) {
    const active = tab === button;
    button.setAttribute('aria-selected', active);
    button.tabIndex = active ? 0 : -1;
    byId(button.getAttribute('aria-controls')).hidden = !active;
  }
  if (tab.id === 'world-tab') frameWorld();
}
for (const tab of tabs) {
  tab.addEventListener('click', () => activateTab(tab));
  tab.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[1] : tabs.find(button => button !== tab);
    activateTab(next);
    next.focus();
  });
}
byId('sketch-tab').tabIndex = -1;

const sketch = byId('sketch');
const context = sketch.getContext('2d');
let drawing;
function sketchPoint(event) {
  const bounds = sketch.getBoundingClientRect();
  return [(event.clientX - bounds.left) * sketch.width / bounds.width, (event.clientY - bounds.top) * sketch.height / bounds.height];
}
sketch.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  sketch.setPointerCapture(event.pointerId);
  drawing = event.pointerId;
  const point = sketchPoint(event);
  context.strokeStyle = byId('ink').value;
  context.lineWidth = 5;
  context.lineCap = context.lineJoin = 'round';
  context.beginPath();
  context.moveTo(...point);
  context.lineTo(point[0] + .01, point[1]);
  context.stroke();
});
sketch.addEventListener('pointermove', event => {
  if (event.pointerId !== drawing) return;
  const point = sketchPoint(event);
  context.lineTo(...point);
  context.stroke();
  context.beginPath();
  context.moveTo(...point);
});
sketch.addEventListener('lostpointercapture', () => { drawing = undefined; });
byId('clear-sketch').addEventListener('click', () => context.clearRect(0, 0, sketch.width, sketch.height));

restore(true);

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./offline.js').catch(error => console.warn('Offline page cache unavailable:', error));
}
