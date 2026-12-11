import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const $ = id => document.getElementById(id);
const models = new Map();
let selected, previousTime = performance.now(), skyTexture, skyEnabled = false;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#e8ede8');
scene.fog = new THREE.Fog('#e8ede8', 22, 65);
const viewport = $('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewport.prepend(renderer.domElement);
const camera = new THREE.PerspectiveCamera(42, 1, .1, 200);
camera.position.set(11, 9, 13);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, .6, 0); orbit.enableDamping = true; orbit.minDistance = 2; orbit.maxDistance = 65; orbit.maxPolarAngle = Math.PI / 2.04;
scene.add(new THREE.HemisphereLight(0xffffff, 0xa2afa3, 2.6));
const sun = new THREE.DirectionalLight(0xfffaf0, 3.2); sun.position.set(-5, 12, 7); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15 }); sun.shadow.bias = -.001; scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#e8ede8', roughness: 1 }));
floor.rotation.x = -Math.PI / 2; floor.position.y = -.025; floor.receiveShadow = true; scene.add(floor);
const grid = new THREE.GridHelper(100, 100, '#b7c5b9', '#d2dbd2'); grid.position.y = -.015; grid.material.transparent = true; grid.material.opacity = .65; scene.add(grid);
const transform = new TransformControls(camera, renderer.domElement); transform.setMode('translate'); transform.setSize(.75); scene.add(transform);
transform.addEventListener('dragging-changed', e => { orbit.enabled = !e.value; if (e.value && selected) { selected.playing = false; updateUI(); } });
transform.addEventListener('objectChange', updatePosition);
const routeGroup = new THREE.Group(); scene.add(routeGroup);
const defaultRoutes = {
  'demo-cube': [{ time: 0, position: [-2.4, .75, .7] }, { time: 2, position: [-2.4, .75, -2] }, { time: 4, position: [.8, .75, -2] }, { time: 6, position: [.8, .75, .7] }, { time: 8, position: [-2.4, .75, .7] }],
  'demo-pyramid': [{ time: 0, position: [2.4, 1, -.4] }, { time: 3, position: [2.4, 1, 2] }, { time: 6, position: [-.5, 1, 2] }, { time: 9, position: [2.4, 1, -.4] }]
};

function addModel(id, object, route) {
  if (models.has(id)) return models.get(id);
  object.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(object);
  const model = { id, object, route, time: 0, playing: false };
  models.set(id, model); evaluate(model); return model;
}
function loadDemo() {
  const cube = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), new THREE.MeshStandardMaterial({ color: '#76a188', roughness: .48, metalness: .05 }));
  const pyramid = new THREE.Mesh(new THREE.ConeGeometry(1.25, 2, 4), new THREE.MeshStandardMaterial({ color: '#d8b27f', roughness: .6 })); pyramid.rotation.y = Math.PI / 4;
  addModel('demo-cube', cube, structuredClone(defaultRoutes['demo-cube']));
  addModel('demo-pyramid', pyramid, structuredClone(defaultRoutes['demo-pyramid']));
  selectModel(selected?.id || 'demo-cube'); notice('Route demo loaded');
}
function evaluate(model) {
  const keys = model.route; const t = model.time;
  if (t <= keys[0].time) return model.object.position.fromArray(keys[0].position);
  if (t >= keys.at(-1).time) return model.object.position.fromArray(keys.at(-1).position);
  const i = keys.findIndex(k => k.time >= t), a = keys[i - 1], b = keys[i];
  const alpha = (t - a.time) / (b.time - a.time);
  model.object.position.set(...a.position.map((v, j) => v + (b.position[j] - v) * alpha));
}
function drawRoute() {
  while (routeGroup.children.length) { const obj = routeGroup.children[0]; routeGroup.remove(obj); obj.geometry?.dispose(); obj.material?.dispose(); }
  if (!selected) return;
  const points = selected.route.map(k => new THREE.Vector3(k.position[0], .015, k.position[2]));
  const material = new THREE.LineDashedMaterial({ color: '#729581', dashSize: .12, gapSize: .12, transparent: true, opacity: .7 });
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material); line.computeLineDistances(); routeGroup.add(line);
  points.forEach(p => { const marker = new THREE.Mesh(new THREE.RingGeometry(.055, .09, 24), new THREE.MeshBasicMaterial({ color: '#648d72', side: THREE.DoubleSide })); marker.rotation.x = -Math.PI / 2; marker.position.copy(p); marker.position.y = .02; routeGroup.add(marker); });
}
function selectModel(id) {
  selected = models.get(id); if (!selected) return;
  $('model-list').replaceChildren(); $('model-select').replaceChildren();
  for (const model of models.values()) {
    const row = document.createElement('div'); row.className = 'model-row' + (model === selected ? ' selected' : ''); row.tabIndex = 0; row.setAttribute('role', 'button');
    const icon = document.createElement('span'); icon.className = 'model-icon'; icon.textContent = model.id.includes('pyramid') ? '△' : '◇';
    const name = document.createElement('span'); name.textContent = model.id;
    const type = document.createElement('span'); type.className = 'model-type'; type.textContent = '3D'; row.append(icon, name, type);
    row.onclick = () => selectModel(model.id); row.onkeydown = e => { if (e.key === 'Enter') selectModel(model.id); }; $('model-list').append(row);
    const option = new Option(model.id, model.id); $('model-select').add(option);
  }
  $('model-select').value = id; $('selected-label').textContent = id;
  $('route-json').value = JSON.stringify(selected.route, null, 2); clearError();
  transform.attach(selected.object); drawRoute(); updateUI();
  $('count').textContent = String(models.size).padStart(2, '0'); $('object-count').textContent = `${models.size} objects`;
}
function updatePosition() {
  if (!selected) return;
  ['x', 'y', 'z'].forEach(axis => { if (document.activeElement !== $('pos-' + axis)) $('pos-' + axis).value = selected.object.position[axis].toFixed(2); });
}
function updateUI() {
  if (!selected) return;
  const duration = selected.route.at(-1).time;
  $('time').textContent = selected.time.toFixed(2); $('duration').textContent = duration.toFixed(2);
  $('scrubber').max = duration; $('scrubber').value = selected.time;
  $('play-state').textContent = selected.playing ? 'Playing' : 'Paused';
  $('key-count').textContent = `${selected.route.length} keyframes`;
  ['quarter', 'half', 'threequarter', 'end'].forEach((id, i) => $(id).textContent = `${+(duration * (i + 1) / 4).toFixed(2)}s`);
  updatePosition();
}
function notice(text) { $('notice').textContent = text; }
function clearError() { $('error').hidden = true; $('error').textContent = ''; $('valid-status').textContent = '● Valid'; }
function validateRoute(value) {
  const keys = Array.isArray(value) ? value : value?.keyframes;
  if (!Array.isArray(keys) || keys.length < 2) throw Error('Provide at least two keyframes in an array.');
  keys.forEach((key, i) => {
    if (!key || typeof key.time !== 'number' || !Number.isFinite(key.time) || key.time < 0) throw Error(`Keyframe ${i + 1}: time must be a finite, nonnegative number.`);
    if (i && key.time <= keys[i - 1].time) throw Error('Keyframe times must be strictly increasing.');
    if (!Array.isArray(key.position) || key.position.length !== 3 || !key.position.every(v => typeof v === 'number' && Number.isFinite(v))) throw Error(`Keyframe ${i + 1}: position must contain three finite numbers.`);
  });
  if (keys[0].time !== 0) throw Error('The first keyframe must start at time 0.');
  return keys.map(k => ({ time: k.time, position: [...k.position] }));
}
$('apply').onclick = () => {
  try {
    const route = validateRoute(JSON.parse($('route-json').value));
    selected.route = route; selected.time = 0; selected.playing = false; evaluate(selected); clearError(); drawRoute(); updateUI(); notice('Route applied');
  } catch (error) { $('error').textContent = error instanceof SyntaxError ? 'Invalid JSON. Check your route syntax.' : error.message; $('error').hidden = false; $('valid-status').textContent = 'Invalid'; }
};
$('model-select').onchange = e => selectModel(e.target.value);
$('demo').onclick = loadDemo;
$('play').onclick = () => { if (selected.time >= selected.route.at(-1).time) { selected.time = 0; evaluate(selected); } selected.playing = true; updateUI(); };
$('pause').onclick = () => { selected.playing = false; updateUI(); };
$('restart').onclick = () => { selected.time = 0; selected.playing = false; evaluate(selected); updateUI(); };
$('scrubber').oninput = e => { selected.time = Number(e.target.value); selected.playing = false; evaluate(selected); updateUI(); };
['x', 'y', 'z'].forEach(axis => $('pos-' + axis).oninput = e => { const v = Number(e.target.value); if (Number.isFinite(v)) { selected.playing = false; selected.object.position[axis] = v; updateUI(); } });
$('grid').onclick = () => { grid.visible = !grid.visible; $('grid').classList.toggle('active', grid.visible); };
$('translate').onclick = () => { transform.enabled = !transform.enabled; transform.visible = transform.enabled; $('translate').classList.toggle('active', transform.enabled); };
$('home').onclick = () => { camera.position.set(11, 9, 13); orbit.target.set(0, .6, 0); };
$('theme').onclick = () => {
  const dark = document.body.classList.toggle('dark'); const color = dark ? '#29372f' : '#e8ede8';
  if (!skyEnabled) scene.background = new THREE.Color(color); scene.fog.color.set(color); floor.material.color.set(color);
};
$('sky').onclick = async () => {
  skyEnabled = !skyEnabled; $('sky').classList.toggle('active', skyEnabled);
  if (skyEnabled) {
    try { if (!skyTexture) { skyTexture = await new RGBELoader().loadAsync('./source/public/assets/kloofendal_28d_misty_puresky_2k.hdr'); skyTexture.mapping = THREE.EquirectangularReflectionMapping; } if (skyEnabled) { scene.background = skyTexture; scene.environment = skyTexture; } }
    catch { skyEnabled = false; $('sky').classList.remove('active'); notice('Could not load skybox'); }
  } else { scene.background = new THREE.Color(document.body.classList.contains('dark') ? '#29372f' : '#e8ede8'); scene.environment = null; }
};
$('screenshot').onclick = () => { renderer.render(scene, camera); const link = document.createElement('a'); link.download = 'web-render-scene.png'; link.href = renderer.domElement.toDataURL('image/png'); link.click(); notice('Screenshot saved'); };
$('load-model').onclick = () => $('file').click();
$('file').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    notice('Loading model…'); const ext = file.name.split('.').at(-1).toLowerCase(); let object;
    if (ext === 'obj') object = new OBJLoader().parse(await file.text());
    else if (ext === 'fbx') object = new FBXLoader().parse(await file.arrayBuffer(), '');
    else if (ext === 'glb' || ext === 'gltf') { const data = await file.arrayBuffer(); object = (await new GLTFLoader().parseAsync(data, '')).scene; }
    else if (ext === 'splat') {
      const buffer = await file.arrayBuffer(); if (buffer.byteLength % 32 !== 0) throw Error('Invalid splat file.');
      const view = new DataView(buffer), n = buffer.byteLength / 32, positions = new Float32Array(n * 3), colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { positions[i * 3 + j] = view.getFloat32(i * 32 + j * 4, true); colors[i * 3 + j] = view.getUint8(i * 32 + 24 + j) / 255; }
      const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3)); geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3)); object = new THREE.Points(geometry, new THREE.PointsMaterial({ size: .025, vertexColors: true }));
    } else throw Error('Unsupported file format.');
    const group = new THREE.Group(); group.add(object);
    const box = new THREE.Box3().setFromObject(object), size = box.getSize(new THREE.Vector3()).length();
    if (!Number.isFinite(size) || size === 0) throw Error('The file contains no visible geometry.');
    const scale = 2.5 / size; object.scale.multiplyScalar(scale); const center = box.getCenter(new THREE.Vector3()).multiplyScalar(scale); object.position.sub(center); object.position.y += box.getSize(new THREE.Vector3()).y * scale / 2;
    let id = file.name, suffix = 2; while (models.has(id)) id = `${file.name} (${suffix++})`;
    addModel(id, group, [{ time: 0, position: [0, 0, 0] }, { time: 8, position: [3, 0, 0] }]); selectModel(id); notice('Model loaded');
  } catch (error) { $('error').hidden = false; $('error').textContent = `Model loading failed: ${error.message}`; notice('Model loading failed'); }
  e.target.value = '';
};
const raycaster = new THREE.Raycaster(); let pointerStart;
renderer.domElement.addEventListener('pointerdown', e => { pointerStart = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!pointerStart || Math.hypot(e.clientX - pointerStart[0], e.clientY - pointerStart[1]) > 4 || transform.axis) return;
  const rect = renderer.domElement.getBoundingClientRect(); raycaster.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1), camera);
  const hits = raycaster.intersectObjects([...models.values()].map(m => m.object), true);
  if (hits.length) for (const m of models.values()) { let o = hits[0].object; while (o) { if (o === m.object) { selectModel(m.id); return; } o = o.parent; } }
});
new ResizeObserver(() => { const { width, height } = viewport.getBoundingClientRect(); renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix(); }).observe(viewport);
loadDemo();
function frame(now) {
  const dt = (now - previousTime) / 1000; previousTime = now;
  for (const model of models.values()) if (model.playing) { model.time = Math.min(model.time + dt, model.route.at(-1).time); evaluate(model); if (model.time >= model.route.at(-1).time) model.playing = false; }
  updateUI(); orbit.update(); renderer.render(scene, camera); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for deterministic integration checks without depending on the render loop.
window.routeEngine = { models, evaluate, validateRoute, selectModel };
