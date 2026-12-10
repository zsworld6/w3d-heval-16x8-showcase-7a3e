import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const ui = {
  canvas: document.getElementById('viewport'),
  themeToggle: document.getElementById('theme-toggle'),
  themeIcon: document.getElementById('theme-icon'),
  screenshot: document.getElementById('screenshot'),
  modelSelect: document.getElementById('model-select'),
  modelCount: document.getElementById('model-count'),
  loadDemo: document.getElementById('load-demo'),
  modelFile: document.getElementById('model-file'),
  modelUrl: document.getElementById('model-url'),
  loadUrl: document.getElementById('load-url'),
  loadSample: document.getElementById('load-sample'),
  timeSlider: document.getElementById('time-slider'),
  timeReadout: document.getElementById('time-readout'),
  play: document.getElementById('play'),
  pause: document.getElementById('pause'),
  restart: document.getElementById('restart'),
  keyframeReadout: document.getElementById('keyframe-readout'),
  routeJson: document.getElementById('route-json'),
  applyRoute: document.getElementById('apply-route'),
  restoreRoute: document.getElementById('restore-route'),
  routeError: document.getElementById('route-error'),
  status: document.getElementById('status'),
  axis: document.getElementById('axis-gizmo'),
};

const DEMO_ROUTES = {
  'demo-cube': [
    { time: 0, position: [-2.6, 0.53, -0.4] },
    { time: 2, position: [-1.1, 0.85, -1.8] },
    { time: 4, position: [0.8, 0.53, -1.8] },
    { time: 6, position: [2.2, 0.72, -0.2] },
    { time: 8, position: [-2.6, 0.53, -0.4] },
  ],
  'demo-pyramid': [
    { time: 0, position: [2.3, 0.65, 1.5] },
    { time: 2.5, position: [0.4, 1.05, 2.5] },
    { time: 5, position: [-1.8, 0.65, 1.4] },
    { time: 7.5, position: [0.2, 0.82, -0.9] },
    { time: 10, position: [2.3, 0.65, 1.5] },
  ],
};

const DEFAULT_LOCAL_ROUTE = [
  { time: 0, position: [0, 0, 0] },
  { time: 4, position: [1.4, 0.2, -1.1] },
  { time: 8, position: [0, 0, 0] },
];

const models = [];
const modelById = new Map();
let selectedId = '';
let playing = false;
let theme = 'dark';
let localCounter = 1;
let skyRequest = 0;
let hdrTexture = null;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1524);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(6.4, 4.1, 7.4);

const renderer = new THREE.WebGLRenderer({
  canvas: ui.canvas,
  antialias: true,
  alpha: false,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.7, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.enablePan = true;
controls.minDistance = 1.8;
controls.maxDistance = 45;
controls.maxPolarAngle = Math.PI / 2.04;
controls.update();

const transformControls = new TransformControls(camera, renderer.domElement);
transformControls.setMode('translate');
transformControls.setSize(0.82);
transformControls.addEventListener('dragging-changed', (event) => {
  controls.enabled = !event.value;
});
scene.add(transformControls);

const gridGroup = new THREE.Group();
scene.add(gridGroup);

const shadowPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(120, 120),
  new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.22 }),
);
shadowPlane.rotation.x = -Math.PI / 2;
shadowPlane.position.y = -0.006;
shadowPlane.receiveShadow = true;
scene.add(shadowPlane);

const hemisphere = new THREE.HemisphereLight(0xcfe8ff, 0x2a3446, 1.45);
scene.add(hemisphere);

const keyLight = new THREE.DirectionalLight(0xffffff, 2.15);
keyLight.position.set(6, 9, 5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -12;
keyLight.shadow.camera.right = 12;
keyLight.shadow.camera.top = 12;
keyLight.shadow.camera.bottom = -12;
keyLight.shadow.bias = -0.0003;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x88bfff, 0.75);
fillLight.position.set(-7, 4, -6);
scene.add(fillLight);

const rgbeLoader = new RGBELoader();

function cloneRoute(route) {
  return route.map((keyframe) => ({ time: keyframe.time, position: [...keyframe.position] }));
}

function routeStart(route) {
  return route[0]?.time ?? 0;
}

function routeEnd(route) {
  return route[route.length - 1]?.time ?? 0;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function setStatus(message, type = 'info') {
  ui.status.textContent = message;
  ui.status.className = `status${type === 'info' ? '' : ` ${type}`}`;
}

function showRouteError(message) {
  ui.routeError.textContent = message;
  ui.routeError.hidden = false;
  setStatus(message, 'error');
}

function clearRouteError() {
  ui.routeError.textContent = '';
  ui.routeError.hidden = true;
}

function formatRoute(route) {
  return `${JSON.stringify({ keyframes: route.map((keyframe) => ({
    time: Number(keyframe.time.toFixed(3)),
    position: keyframe.position.map((value) => Number(value.toFixed(3))),
  })) }, null, 2)}\n`;
}

function parseRoute(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch (error) {
    throw new Error(`Invalid JSON: ${error.message}`);
  }

  const raw = Array.isArray(data) ? data : data?.keyframes;
  if (!Array.isArray(raw)) {
    throw new Error('Route must be an array or an object with a "keyframes" array.');
  }
  if (raw.length < 2) {
    throw new Error('A route needs at least two keyframes.');
  }

  const keyframes = raw.map((keyframe, index) => {
    const label = `Keyframe ${index + 1}`;
    if (!keyframe || typeof keyframe !== 'object' || Array.isArray(keyframe)) {
      throw new Error(`${label} must be an object.`);
    }
    if (!Number.isFinite(keyframe.time) || keyframe.time < 0) {
      throw new Error(`${label} needs a non-negative numeric "time".`);
    }

    let position;
    if (Array.isArray(keyframe.position)) {
      position = keyframe.position;
    } else if (keyframe.position && typeof keyframe.position === 'object') {
      position = [keyframe.position.x, keyframe.position.y, keyframe.position.z];
    } else if ('x' in keyframe && 'y' in keyframe && 'z' in keyframe) {
      position = [keyframe.x, keyframe.y, keyframe.z];
    } else {
      position = [];
    }

    if (position.length !== 3 || position.some((value) => !Number.isFinite(value))) {
      throw new Error(`${label} needs "position" as three finite numbers: [x, y, z].`);
    }

    return { time: keyframe.time, position: position.map(Number) };
  });

  keyframes.sort((first, second) => first.time - second.time);
  for (let index = 1; index < keyframes.length; index += 1) {
    if (Math.abs(keyframes[index].time - keyframes[index - 1].time) < 1e-6) {
      throw new Error(`Keyframes ${index} and ${index + 1} have duplicate times.`);
    }
  }
  if (keyframes[keyframes.length - 1].time - keyframes[0].time <= 0) {
    throw new Error('The last keyframe must be after the first keyframe.');
  }
  return keyframes;
}

function sampleRoute(route, time) {
  const first = route[0];
  const last = route[route.length - 1];
  if (time <= first.time) return first.position;
  if (time >= last.time) return last.position;

  for (let index = 1; index < route.length; index += 1) {
    const before = route[index - 1];
    const after = route[index];
    if (time <= after.time) {
      const ratio = (time - before.time) / (after.time - before.time);
      return [
        before.position[0] + (after.position[0] - before.position[0]) * ratio,
        before.position[1] + (after.position[1] - before.position[1]) * ratio,
        before.position[2] + (after.position[2] - before.position[2]) * ratio,
      ];
    }
  }
  return last.position;
}

function applyRouteAt(model) {
  const position = sampleRoute(model.route, model.time);
  model.object.position.set(position[0], position[1], position[2]);
}

function selectedModel() {
  return modelById.get(selectedId) || null;
}

function updateModelCount() {
  ui.modelCount.textContent = `${models.length} model${models.length === 1 ? '' : 's'}`;
}

function refreshSelector() {
  const previous = selectedId && modelById.has(selectedId) ? selectedId : '';
  ui.modelSelect.replaceChildren();

  if (models.length === 0) {
    const option = new Option('No models loaded', '');
    ui.modelSelect.add(option);
    selectedId = '';
    return;
  }

  models.forEach((model) => {
    ui.modelSelect.add(new Option(`${model.name} · ${model.id}`, model.id));
  });
  selectedId = previous || models[0].id;
  ui.modelSelect.value = selectedId;
}

function rebuildRouteVisual(model) {
  if (model.routeVisual) {
    scene.remove(model.routeVisual);
    model.routeVisual.traverse((object) => {
      object.geometry?.dispose();
      object.material?.dispose();
    });
  }

  const visual = new THREE.Group();
  const points = model.route.map((keyframe) => new THREE.Vector3(...keyframe.position));
  const lineGeometry = new THREE.BufferGeometry().setFromPoints(points);
  const lineMaterial = new THREE.LineBasicMaterial({
    color: model.color,
    transparent: true,
    opacity: selectedId === model.id ? 0.72 : 0.26,
    depthWrite: false,
  });
  const line = new THREE.Line(lineGeometry, lineMaterial);
  visual.add(line);

  points.forEach((point) => {
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 12, 8),
      new THREE.MeshBasicMaterial({
        color: model.color,
        transparent: true,
        opacity: selectedId === model.id ? 0.95 : 0.4,
        depthWrite: false,
      }),
    );
    marker.position.copy(point);
    visual.add(marker);
  });

  model.routeVisual = visual;
  scene.add(visual);
}

function updateRouteVisualOpacity() {
  models.forEach((model) => {
    if (!model.routeVisual) return;
    model.routeVisual.traverse((object) => {
      if (object.material) object.material.opacity = selectedId === model.id ? 0.82 : 0.24;
    });
  });
}

function syncTimeUI() {
  const model = selectedModel();
  if (!model) {
    ui.timeSlider.disabled = true;
    ui.timeSlider.min = '0';
    ui.timeSlider.max = '1';
    ui.timeSlider.value = '0';
    ui.timeSlider.style.setProperty('--fill', '0%');
    ui.timeReadout.textContent = '0.00 / 0.00 s';
    ui.keyframeReadout.textContent = 'Route keyframes: 0';
    return;
  }

  const start = routeStart(model.route);
  const end = routeEnd(model.route);
  ui.timeSlider.disabled = false;
  ui.timeSlider.min = String(start);
  ui.timeSlider.max = String(end);
  ui.timeSlider.value = String(model.time);
  const fill = end > start ? ((model.time - start) / (end - start)) * 100 : 0;
  ui.timeSlider.style.setProperty('--fill', `${clamp(fill, 0, 100)}%`);
  ui.timeReadout.textContent = `${model.time.toFixed(2)} / ${end.toFixed(2)} s`;
  ui.keyframeReadout.textContent = `Route keyframes: ${model.route.length}`;
}

function setPlaying(value) {
  const model = selectedModel();
  playing = Boolean(value) && Boolean(model) && model.time < routeEnd(model.route) - 1e-4;
  ui.play.classList.toggle('playing', playing);
  ui.pause.setAttribute('aria-pressed', String(!playing));
}

function selectModel(id) {
  if (!modelById.has(id)) return;
  selectedId = id;
  ui.modelSelect.value = id;
  setPlaying(false);
  const model = selectedModel();
  model.time = clamp(model.time, routeStart(model.route), routeEnd(model.route));
  applyRouteAt(model);
  transformControls.attach(model.object);
  ui.routeJson.value = formatRoute(model.route);
  clearRouteError();
  updateRouteVisualOpacity();
  syncTimeUI();
  setStatus(`Selected ${model.id}. Each model keeps its own timeline.`, 'info');
}

function addModel(model, select = true) {
  if (modelById.has(model.id)) return null;
  models.push(model);
  modelById.set(model.id, model);
  scene.add(model.object);
  rebuildRouteVisual(model);
  updateModelCount();
  refreshSelector();
  if (select) selectModel(model.id);
  return model;
}

function makeCubeModel() {
  const object = new THREE.Group();
  const geometry = new THREE.BoxGeometry(1.06, 1.06, 1.06);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: 0x5cd8ff, roughness: 0.32, metalness: 0.16 }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  object.add(mesh);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({ color: 0xd4faff, transparent: true, opacity: 0.6 }),
  );
  edges.scale.setScalar(1.004);
  object.add(edges);

  const route = cloneRoute(DEMO_ROUTES['demo-cube']);
  return {
    id: 'demo-cube',
    name: 'Animated cube',
    object,
    route,
    initialRoute: cloneRoute(route),
    time: routeStart(route),
    color: 0x67e8ff,
    routeVisual: null,
  };
}

function makePyramidModel() {
  const object = new THREE.Group();
  const geometry = new THREE.ConeGeometry(0.8, 1.3, 4, 1);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: 0xffb46b, roughness: 0.4, metalness: 0.12, flatShading: true }),
  );
  mesh.rotation.y = Math.PI / 4;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  object.add(mesh);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({ color: 0xffe1bd, transparent: true, opacity: 0.55 }),
  );
  edges.rotation.y = Math.PI / 4;
  edges.scale.setScalar(1.004);
  object.add(edges);

  const route = cloneRoute(DEMO_ROUTES['demo-pyramid']);
  return {
    id: 'demo-pyramid',
    name: 'Animated pyramid',
    object,
    route,
    initialRoute: cloneRoute(route),
    time: routeStart(route),
    color: 0xffb46b,
    routeVisual: null,
  };
}

function loadRouteDemo({ initial = false } = {}) {
  let added = 0;
  if (!modelById.has('demo-cube')) {
    addModel(makeCubeModel(), false);
    added += 1;
  }
  if (!modelById.has('demo-pyramid')) {
    addModel(makePyramidModel(), false);
    added += 1;
  }
  const firstExisting = modelById.get('demo-cube') || modelById.get('demo-pyramid');
  if (firstExisting) selectModel(firstExisting.id);
  setStatus(
    added > 0
      ? `Loaded ${added} demo model${added === 1 ? '' : 's'} with default routes.`
      : 'Demo models are already loaded; IDs stayed unique.',
    'ok',
  );
  if (initial) ui.status.textContent = 'Demo route ready. Press Play or edit the JSON.';
}

function buildGrid() {
  while (gridGroup.children.length > 0) {
    const child = gridGroup.children.pop();
    child.geometry?.dispose();
    child.material?.dispose();
  }
  const minorColor = new THREE.Color(theme === 'dark' ? 0x426181 : 0x9fb2c6);
  const majorColor = new THREE.Color(theme === 'dark' ? 0x7294b8 : 0x5d7d9f);
  const minor = new THREE.GridHelper(80, 80, minorColor, minorColor);
  minor.material.transparent = true;
  minor.material.opacity = theme === 'dark' ? 0.26 : 0.38;
  minor.material.depthWrite = false;
  minor.position.y = 0.002;
  gridGroup.add(minor);

  const major = new THREE.GridHelper(80, 16, majorColor, majorColor);
  major.material.transparent = true;
  major.material.opacity = theme === 'dark' ? 0.48 : 0.58;
  major.material.depthWrite = false;
  major.position.y = 0.004;
  gridGroup.add(major);
}

async function applySkybox(nextTheme) {
  const request = ++skyRequest;
  const dark = nextTheme === 'dark';
  scene.environment = null;
  scene.background = new THREE.Color(dark ? 0x0b1524 : 0xdce9f5);
  scene.backgroundIntensity = dark ? 0.55 : 0.85;
  renderer.toneMappingExposure = dark ? 0.95 : 1.12;

  const filename = dark ? 'kloppenheim_02_puresky_2k.hdr' : 'kloofendal_28d_misty_puresky_2k.hdr';
  const url = new URL(`./assets/${filename}`, import.meta.url).href;
  try {
    const texture = await rgbeLoader.loadAsync(url);
    if (request !== skyRequest) {
      texture.dispose();
      return;
    }
    if (hdrTexture) hdrTexture.dispose();
    texture.mapping = THREE.EquirectangularReflectionMapping;
    hdrTexture = texture;
    scene.background = texture;
    scene.environment = texture;
  } catch (error) {
    if (request === skyRequest) setStatus('Skybox asset unavailable; using solid-color fallback.', 'error');
  }
}

function applyTheme(nextTheme) {
  theme = nextTheme;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#09111d' : '#dce9f5');
  ui.themeIcon.textContent = theme === 'dark' ? '☀' : '☾';
  ui.themeToggle.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
  shadowPlane.material.color.set(theme === 'dark' ? 0x000000 : 0x2b496c);
  shadowPlane.material.opacity = theme === 'dark' ? 0.22 : 0.14;
  buildGrid();
  applySkybox(theme);
}

function normalizeLoadedObject(root) {
  const holder = new THREE.Group();
  holder.add(root);
  const box = new THREE.Box3().setFromObject(holder);
  if (box.isEmpty()) return holder;

  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDimension = Math.max(size.x, size.y, size.z) || 1;
  const scale = 2.4 / maxDimension;
  root.scale.multiplyScalar(scale);
  root.position.multiplyScalar(scale).sub(center.multiplyScalar(scale));
  root.position.y += (size.y * scale) / 2;
  root.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  return holder;
}

function createSplatObject(buffer) {
  const stride = 32;
  const count = Math.floor(buffer.byteLength / stride);
  const view = new DataView(buffer);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  for (let index = 0; index < count; index += 1) {
    const offset = index * stride;
    positions[index * 3] = view.getFloat32(offset, true);
    positions[index * 3 + 1] = view.getFloat32(offset + 4, true);
    positions[index * 3 + 2] = view.getFloat32(offset + 8, true);
    colors[index * 3] = view.getUint8(offset + 12) / 255;
    colors[index * 3 + 1] = view.getUint8(offset + 13) / 255;
    colors[index * 3 + 2] = view.getUint8(offset + 14) / 255;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.018,
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const holder = new THREE.Group();
  holder.add(points);
  return holder;
}

function extensionOf(name) {
  const match = /\.([a-z0-9]+)$/i.exec(name.split(/[?#]/)[0]);
  return match ? match[1].toLowerCase() : '';
}

function loaderFor(extension) {
  if (extension === 'glb' || extension === 'gltf') return new GLTFLoader();
  if (extension === 'obj') return new OBJLoader();
  if (extension === 'fbx') return new FBXLoader();
  return null;
}

function loadWithLoader(loader, url) {
  return new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
}

function uniqueLocalId() {
  let id = `local-${localCounter}`;
  while (modelById.has(id)) {
    localCounter += 1;
    id = `local-${localCounter}`;
  }
  localCounter += 1;
  return id;
}

async function registerLoadedModel(buffer, name, extension) {
  let holder;
  if (extension === 'splat') {
    holder = createSplatObject(buffer);
  } else {
    const loader = loaderFor(extension);
    if (!loader) throw new Error('Unsupported format. Use GLB, GLTF, OBJ, FBX, or SPLAT.');
    const blob = new Blob([buffer]);
    const objectUrl = URL.createObjectURL(blob);
    try {
      const result = await loadWithLoader(loader, objectUrl);
      holder = normalizeLoadedObject(result.scene || result);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  const id = uniqueLocalId();
  const route = cloneRoute(DEFAULT_LOCAL_ROUTE);
  addModel({
    id,
    name,
    object: holder,
    route,
    initialRoute: cloneRoute(route),
    time: routeStart(route),
    color: 0x9d8cff,
    routeVisual: null,
  });
  setStatus(`Loaded ${name} as ${id}.`, 'ok');
}

async function handleLocalFile(file) {
  if (!file) return;
  const extension = extensionOf(file.name);
  setStatus(`Loading ${file.name}…`);
  try {
    await registerLoadedModel(await file.arrayBuffer(), file.name, extension);
  } catch (error) {
    setStatus(`Could not load ${file.name}: ${error.message || error}`, 'error');
  }
}

async function handleUrlLoad() {
  const url = ui.modelUrl.value.trim();
  if (!url) {
    setStatus('Enter a model URL first.', 'error');
    return;
  }
  const extension = extensionOf(url);
  if (!['glb', 'gltf', 'obj', 'fbx', 'splat'].includes(extension)) {
    setStatus('Unsupported URL format. Use GLB, GLTF, OBJ, FBX, or SPLAT.', 'error');
    return;
  }
  setStatus(`Loading ${url}…`);
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const name = decodeURIComponent(url.split(/[?#]/)[0].split('/').pop()) || `remote.${extension}`;
    await registerLoadedModel(await response.arrayBuffer(), name, extension);
  } catch (error) {
    setStatus(`Could not load URL: ${error.message || error}`, 'error');
  }
}

async function handleSampleLoad() {
  setStatus('Loading offline sample GLB…');
  try {
    const response = await fetch(new URL('./assets/duck_model.glb', import.meta.url));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await registerLoadedModel(await response.arrayBuffer(), 'duck_model.glb', 'glb');
  } catch (error) {
    setStatus(`Could not load sample: ${error.message || error}`, 'error');
  }
}

function commitRoute(model, route) {
  model.route = cloneRoute(route);
  model.time = routeStart(model.route);
  applyRouteAt(model);
  ui.routeJson.value = formatRoute(model.route);
  rebuildRouteVisual(model);
  syncTimeUI();
}

function takeScreenshot() {
  renderer.render(scene, camera);
  const download = (url, revoke = false) => {
    const link = document.createElement('a');
    link.href = url;
    link.download = 'web-render-engine.png';
    document.body.append(link);
    link.click();
    link.remove();
    if (revoke) setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  ui.canvas.toBlob((blob) => {
    if (!blob) {
      setStatus('Screenshot failed: canvas is unavailable.', 'error');
      return;
    }
    download(URL.createObjectURL(blob), true);
    setStatus('Screenshot saved as web-render-engine.png.', 'ok');
  }, 'image/png');
}

const axisContext = ui.axis.getContext('2d');
function drawAxisGizmo() {
  const context = axisContext;
  if (!context) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = 96;
  if (ui.axis.width !== size * dpr) {
    ui.axis.width = size * dpr;
    ui.axis.height = size * dpr;
  }
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, size, size);
  const center = 48;
  const radius = 26;
  const inverse = camera.quaternion.clone().invert();
  const axes = [
    { vector: new THREE.Vector3(1, 0, 0), color: '#ff7285', label: 'X' },
    { vector: new THREE.Vector3(0, 1, 0), color: '#7ce3a0', label: 'Y' },
    { vector: new THREE.Vector3(0, 0, 1), color: '#6faeff', label: 'Z' },
  ].map((axis) => {
    const projected = axis.vector.clone().applyQuaternion(inverse);
    return { ...axis, x: projected.x * radius, y: -projected.y * radius, z: projected.z };
  }).sort((first, second) => first.z - second.z);

  axes.forEach((axis) => {
    context.beginPath();
    context.moveTo(center, center);
    context.lineTo(center + axis.x, center + axis.y);
    context.strokeStyle = axis.color;
    context.lineWidth = 2.5;
    context.globalAlpha = 0.55 + ((axis.z + 1) / 2) * 0.45;
    context.stroke();
    context.beginPath();
    context.arc(center + axis.x, center + axis.y, 9, 0, Math.PI * 2);
    context.fillStyle = 'rgba(9, 17, 29, 0.86)';
    context.fill();
    context.strokeStyle = axis.color;
    context.lineWidth = 1.5;
    context.stroke();
    context.globalAlpha = 1;
    context.fillStyle = axis.color;
    context.font = '700 10px ui-sans-serif, system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(axis.label, center + axis.x, center + axis.y + 0.5);
  });
  context.beginPath();
  context.arc(center, center, 3, 0, Math.PI * 2);
  context.fillStyle = theme === 'dark' ? '#eaf3ff' : '#14263c';
  context.fill();
}

function onResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  controls.target.set(0, width <= 700 ? -1.3 : 0.7, 0);
}

function bindEvents() {
  ui.loadDemo.addEventListener('click', () => loadRouteDemo());
  ui.modelSelect.addEventListener('change', (event) => selectModel(event.target.value));
  ui.modelFile.addEventListener('change', (event) => {
    handleLocalFile(event.target.files?.[0]);
    event.target.value = '';
  });
  ui.loadUrl.addEventListener('click', handleUrlLoad);
  ui.modelUrl.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') handleUrlLoad();
  });
  ui.loadSample.addEventListener('click', handleSampleLoad);

  ui.play.addEventListener('click', () => {
    const model = selectedModel();
    if (!model) {
      setStatus('Load or select a model before playing.', 'error');
      return;
    }
    if (model.time >= routeEnd(model.route) - 1e-4) model.time = routeStart(model.route);
    applyRouteAt(model);
    setPlaying(true);
    setStatus(`Playing ${model.id}.`, 'info');
  });

  ui.pause.addEventListener('click', () => {
    setPlaying(false);
    setStatus('Paused.', 'info');
  });

  ui.restart.addEventListener('click', () => {
    const model = selectedModel();
    if (!model) return;
    setPlaying(false);
    model.time = routeStart(model.route);
    applyRouteAt(model);
    syncTimeUI();
    setStatus(`Restarted ${model.id}.`, 'info');
  });

  ui.timeSlider.addEventListener('input', (event) => {
    const model = selectedModel();
    if (!model) return;
    setPlaying(false);
    model.time = clamp(Number(event.target.value), routeStart(model.route), routeEnd(model.route));
    applyRouteAt(model);
    syncTimeUI();
  });

  ui.applyRoute.addEventListener('click', () => {
    const model = selectedModel();
    if (!model) {
      showRouteError('Select a model before applying a route.');
      return;
    }
    let route;
    try {
      route = parseRoute(ui.routeJson.value);
    } catch (error) {
      showRouteError(error.message);
      return;
    }
    setPlaying(false);
    commitRoute(model, route);
    clearRouteError();
    setStatus(`Applied ${route.length} keyframes to ${model.id}.`, 'ok');
  });

  ui.restoreRoute.addEventListener('click', () => {
    const model = selectedModel();
    if (!model) return;
    setPlaying(false);
    commitRoute(model, cloneRoute(model.initialRoute));
    clearRouteError();
    setStatus(`Restored the default route for ${model.id}.`, 'ok');
  });

  ui.themeToggle.addEventListener('click', () => applyTheme(theme === 'dark' ? 'light' : 'dark'));
  ui.screenshot.addEventListener('click', takeScreenshot);
  window.addEventListener('resize', onResize);
  window.addEventListener('beforeunload', () => {
    if (hdrTexture) hdrTexture.dispose();
  });

  document.addEventListener('keydown', (event) => {
    if (event.code !== 'Space' || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(event.target.tagName)) return;
    event.preventDefault();
    if (playing) ui.pause.click();
    else ui.play.click();
  });
}

let lastFrame = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const delta = Math.min((now - lastFrame) / 1000, 0.1);
  lastFrame = now;

  if (playing) {
    const model = selectedModel();
    if (model) {
      const end = routeEnd(model.route);
      model.time = Math.min(end, model.time + delta);
      applyRouteAt(model);
      syncTimeUI();
      if (model.time >= end - 1e-6) {
        setPlaying(false);
        setStatus(`Finished ${model.id}.`, 'ok');
      }
    } else {
      setPlaying(false);
    }
  }

  controls.update();
  drawAxisGizmo();
  renderer.render(scene, camera);
}

window.__webRenderEngine = {
  models,
  camera,
  controls,
  get selected() {
    return selectedModel();
  },
  sampleRoute,
};

bindEvents();
applyTheme('dark');
loadRouteDemo({ initial: true });
onResize();
requestAnimationFrame(animate);
