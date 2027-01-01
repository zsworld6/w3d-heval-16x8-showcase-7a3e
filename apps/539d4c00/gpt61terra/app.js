import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const $ = id => document.getElementById(id);
const viewport = $('viewport');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
camera.position.set(7, 5.5, 9);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
viewport.prepend(renderer.domElement);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 0.7, 0);
orbit.enableDamping = true;
orbit.update();
const transform = new TransformControls(camera, renderer.domElement);
transform.setMode('translate');
transform.addEventListener('dragging-changed', event => { orbit.enabled = !event.value; });
scene.add(transform);
scene.add(new THREE.HemisphereLight(0xe8e5ff, 0x34313e, 2.1));
const light = new THREE.DirectionalLight(0xffffff, 3);
light.position.set(4, 9, 6);
scene.add(light);
const grid = new THREE.GridHelper(30, 30, 0x777184, 0x454451);
grid.material.transparent = true;
grid.material.opacity = 0.48;
scene.add(grid);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: 0x20212a, transparent: true, opacity: 0.25, side: THREE.DoubleSide }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.015;
scene.add(ground);

const models = new Map();
let selectedId = null;
let lastFrame = performance.now();
const cubeRoute = [
  { time: 0, position: [-1.6, 0.7, 0] },
  { time: 2, position: [-1.6, 1.4, -1.5] },
  { time: 4, position: [-1.6, 0.7, 0] }
];
const pyramidRoute = [
  { time: 0, position: [1.4, 0.8, 0] },
  { time: 2, position: [1.4, 1.5, 1.4] },
  { time: 4, position: [1.4, 0.8, 0] }
];
const cloneRoute = route => route.map(frame => ({ time: frame.time, position: [...frame.position] }));
function positionAt(route, time) {
  if (time <= route[0].time) return route[0].position;
  for (let index = 1; index < route.length; index++) {
    const left = route[index - 1], right = route[index];
    if (time <= right.time) {
      const fraction = (time - left.time) / (right.time - left.time);
      return left.position.map((value, axis) => value + (right.position[axis] - value) * fraction);
    }
  }
  return route[route.length - 1].position;
}
function setTime(model, time) {
  model.time = Math.max(0, Math.min(time, model.route.at(-1).time));
  model.object.position.fromArray(positionAt(model.route, model.time));
}
function addModel(id, object, route, kind = 'model') {
  if (models.has(id)) return;
  const model = { id, object, route: cloneRoute(route), time: 0, playing: false, kind };
  models.set(id, model);
  scene.add(object);
  setTime(model, 0);
}
function loadDemo() {
  if (!models.has('demo-cube')) {
    const cube = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.45, 1.45), new THREE.MeshStandardMaterial({ color: 0xa894e8, roughness: 0.5, metalness: 0.08 }));
    addModel('demo-cube', cube, cubeRoute, 'cube');
  }
  if (!models.has('demo-pyramid')) {
    const pyramid = new THREE.Mesh(new THREE.ConeGeometry(1.2, 1.8, 4), new THREE.MeshStandardMaterial({ color: 0xe7a997, roughness: 0.55, metalness: 0.04 }));
    pyramid.rotation.y = Math.PI / 4;
    addModel('demo-pyramid', pyramid, pyramidRoute, 'pyramid');
  }
  selectModel(selectedId || 'demo-cube');
}
function selectModel(id) {
  if (!models.has(id)) return;
  selectedId = id;
  const model = models.get(id);
  transform.attach(model.object);
  $('route-json').value = JSON.stringify(model.route, null, 2);
  $('error').textContent = '';
  renderModelList();
  updateTimeline();
}
function renderModelList() {
  $('object-count').textContent = models.size;
  $('object-list').replaceChildren();
  $('model-select').replaceChildren();
  for (const model of models.values()) {
    const button = document.createElement('button');
    button.className = `object-item${model.id === selectedId ? ' active' : ''}`;
    const symbol = document.createElement('span'); symbol.className = 'object-symbol'; symbol.textContent = model.kind === 'pyramid' ? '△' : '⬡';
    const name = document.createElement('span'); name.className = 'object-name'; name.textContent = model.id;
    const eye = document.createElement('span'); eye.className = 'object-eye'; eye.textContent = '◉';
    button.append(symbol, name, eye);
    button.addEventListener('click', () => selectModel(model.id));
    $('object-list').append(button);
    const option = document.createElement('option'); option.value = model.id; option.textContent = model.id; option.selected = model.id === selectedId;
    $('model-select').append(option);
  }
  $('selected-info').textContent = selectedId ? `${selectedId} selected` : 'Select a model to edit its route';
}
function updateTimeline() {
  const model = models.get(selectedId);
  if (!model) return;
  const duration = model.route.at(-1).time;
  $('time-slider').max = duration;
  $('time-slider').value = model.time;
  $('current-time').textContent = model.time.toFixed(2);
  $('duration').textContent = duration.toFixed(2);
  $('end-label').textContent = `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, '0')}`;
  $('key-count').textContent = `${model.route.length} keyframe${model.route.length === 1 ? '' : 's'}`;
  $('play').setAttribute('aria-pressed', String(model.playing));
}
function validateRoute(value) {
  const route = Array.isArray(value) ? value : value && value.keyframes;
  if (!Array.isArray(route) || !route.length) throw new Error('Route must be a non-empty array of keyframes.');
  let previous = -1;
  return route.map((frame, index) => {
    if (!frame || typeof frame !== 'object' || !Number.isFinite(frame.time) || frame.time < 0 || frame.time <= previous) throw new Error(`Keyframe ${index + 1} needs a non-negative time, strictly increasing.`);
    if (!Array.isArray(frame.position) || frame.position.length !== 3 || !frame.position.every(Number.isFinite)) throw new Error(`Keyframe ${index + 1} needs a position with three finite numbers.`);
    previous = frame.time;
    return { time: frame.time, position: [...frame.position] };
  });
}
$('load-demo').addEventListener('click', loadDemo);
$('model-select').addEventListener('change', event => selectModel(event.target.value));
$('apply-route').addEventListener('click', () => {
  const model = models.get(selectedId);
  if (!model) { $('error').textContent = 'Select a model first.'; return; }
  try {
    const route = validateRoute(JSON.parse($('route-json').value));
    model.route = route;
    model.playing = false;
    setTime(model, 0);
    $('error').textContent = '';
    updateTimeline();
  } catch (error) { $('error').textContent = `Invalid route: ${error.message}`; }
});
$('time-slider').addEventListener('input', event => { const model = models.get(selectedId); if (model) { setTime(model, Number(event.target.value)); updateTimeline(); } });
$('play').addEventListener('click', () => { const model = models.get(selectedId); if (model) { if (model.time >= model.route.at(-1).time) setTime(model, 0); model.playing = true; updateTimeline(); } });
$('pause').addEventListener('click', () => { const model = models.get(selectedId); if (model) { model.playing = false; updateTimeline(); } });
$('restart').addEventListener('click', () => { const model = models.get(selectedId); if (model) { model.playing = false; setTime(model, 0); updateTimeline(); } });
$('grid-toggle').addEventListener('click', () => { grid.visible = !grid.visible; });
$('sky-toggle').addEventListener('click', () => { viewport.classList.toggle('no-sky'); viewport.style.background = viewport.classList.contains('no-sky') ? '#171820' : ''; });
$('theme').addEventListener('click', () => document.body.classList.toggle('light'));
$('screenshot').addEventListener('click', () => { renderer.render(scene, camera); const link = document.createElement('a'); link.download = 'web-render-engine.png'; link.href = renderer.domElement.toDataURL('image/png'); link.click(); });
$('file-input').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const extension = file.name.split('.').pop().toLowerCase();
    let object;
    if (extension === 'obj') object = new OBJLoader().parse(await file.text());
    else if (extension === 'fbx') object = new FBXLoader().parse(await file.arrayBuffer(), '');
    else if (extension === 'glb' || extension === 'gltf') object = (await new GLTFLoader().parseAsync(await file.arrayBuffer(), '')).scene;
    else if (extension === 'splat') {
      const buffer = await file.arrayBuffer();
      if (buffer.byteLength % 32 !== 0 || !buffer.byteLength) throw new Error('Invalid SPLAT file.');
      const view = new DataView(buffer), positions = [], colors = [];
      for (let offset = 0; offset < buffer.byteLength; offset += 32) {
        positions.push(view.getFloat32(offset, true), view.getFloat32(offset + 4, true), view.getFloat32(offset + 8, true));
        colors.push(view.getUint8(offset + 24) / 255, view.getUint8(offset + 25) / 255, view.getUint8(offset + 26) / 255);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      object = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 0.025, vertexColors: true }));
    } else throw new Error('Unsupported file type.');
    let id = file.name, suffix = 2;
    while (models.has(id)) id = `${file.name} (${suffix++})`;
    const position = object.position.toArray();
    addModel(id, object, [{ time: 0, position }, { time: 4, position: [...position] }]);
    selectModel(id);
  } catch (error) { $('error').textContent = `Could not load model: ${error.message}`; }
  event.target.value = '';
});
function resize() {
  const width = viewport.clientWidth, height = viewport.clientHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(viewport);
function animate(now) {
  requestAnimationFrame(animate);
  const delta = Math.max(0, (now - lastFrame) / 1000);
  lastFrame = now;
  for (const model of models.values()) if (model.playing) {
    setTime(model, model.time + delta);
    if (model.time >= model.route.at(-1).time) model.playing = false;
  }
  updateTimeline();
  orbit.update();
  renderer.render(scene, camera);
}
loadDemo();
resize();
requestAnimationFrame(animate);
