import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import {
  cloneRoute,
  createDemoRoutes,
  createStaticRoute,
  formatRoute,
  interpolateRoute,
  parseRouteJson,
} from './route-engine.js';

const byId = (id) => document.getElementById(id);
const elements = {
  viewport: byId('viewport'),
  modelFileInput: byId('model-file-input'),
  loadModelButton: byId('load-model-button'),
  loadDemoButton: byId('load-demo-button'),
  modelList: byId('model-list'),
  modelCount: byId('model-count'),
  modelListCount: byId('model-list-count'),
  modelSelector: byId('model-selector'),
  timelineModel: byId('timeline-model'),
  currentTime: byId('current-time'),
  totalTime: byId('total-time'),
  sliderDuration: byId('slider-duration'),
  timeSlider: byId('time-slider'),
  playButton: byId('play-button'),
  pauseButton: byId('pause-button'),
  restartButton: byId('restart-button'),
  playbackStatus: byId('playback-status'),
  keyframeCount: byId('keyframe-count'),
  routeJson: byId('route-json'),
  routeError: byId('route-error'),
  routeErrorMessage: byId('route-error-message'),
  applyRouteButton: byId('apply-route-button'),
  themeToggle: byId('theme-toggle'),
  screenshotButton: byId('screenshot-button'),
  resetViewButton: byId('reset-view-button'),
  gridToggleButton: byId('grid-toggle-button'),
  dropOverlay: byId('drop-overlay'),
  toast: byId('toast'),
  toastMessage: byId('toast-message'),
  engineStatus: byId('engine-status'),
  transformReadout: byId('transform-readout'),
};

const state = {
  models: [],
  selectedId: null,
  pendingLoads: 0,
  reservedIds: new Set(),
  theme: 'dark',
  toastTimer: null,
  dragDepth: 0,
};

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 260);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.setAttribute('aria-label', '3D scene. Drag to orbit, right-drag to pan, and scroll to zoom.');
elements.viewport.prepend(renderer.domElement);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.075;
orbit.enablePan = true;
orbit.screenSpacePanning = true;
orbit.minDistance = 2;
orbit.maxDistance = 55;
orbit.maxPolarAngle = Math.PI / 2 - 0.015;

const transform = new TransformControls(camera, renderer.domElement);
transform.setMode('translate');
transform.setSize(0.8);
scene.add(transform);

const gridGroup = new THREE.Group();
const fineGrid = new THREE.GridHelper(80, 80, 0x4c5c61, 0x4c5c61);
const majorGrid = new THREE.GridHelper(80, 16, 0x75847f, 0x75847f);
fineGrid.material.transparent = true;
fineGrid.material.opacity = 0.33;
fineGrid.material.depthWrite = false;
majorGrid.material.transparent = true;
majorGrid.material.opacity = 0.47;
majorGrid.material.depthWrite = false;
majorGrid.position.y = 0.002;
gridGroup.add(fineGrid, majorGrid);
scene.add(gridGroup);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(160, 160),
  new THREE.ShadowMaterial({ color: 0x020605, opacity: 0.17, depthWrite: false }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.012;
ground.receiveShadow = true;
scene.add(ground);

const axes = new THREE.AxesHelper(1.35);
axes.position.y = 0.008;
axes.material.transparent = true;
axes.material.opacity = 0.75;
scene.add(axes);

const hemisphereLight = new THREE.HemisphereLight(0xe9fff4, 0x26352f, 2.1);
scene.add(hemisphereLight);
const keyLight = new THREE.DirectionalLight(0xfff4df, 3.1);
keyLight.position.set(7, 12, 8);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -12;
keyLight.shadow.camera.right = 12;
keyLight.shadow.camera.top = 12;
keyLight.shadow.camera.bottom = -12;
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 40;
keyLight.shadow.bias = -0.0004;
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x9ab8ff, 0.75);
fillLight.position.set(-8, 5, -6);
scene.add(fillLight);

const skyMaterial = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  toneMapped: false,
  uniforms: {
    topColor: { value: new THREE.Color('#14212e') },
    bottomColor: { value: new THREE.Color('#48555d') },
  },
  vertexShader: `
    varying vec3 vWorldPosition;
    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorldPosition = worldPosition.xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform vec3 topColor;
    uniform vec3 bottomColor;
    varying vec3 vWorldPosition;
    void main() {
      float height = normalize(vWorldPosition + vec3(0.0, 24.0, 0.0)).y;
      float blend = pow(max(height, 0.0), 0.72);
      gl_FragColor = vec4(mix(bottomColor, topColor, blend), 1.0);
      #include <colorspace_fragment>
    }
  `,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 18), skyMaterial);
scene.add(sky);
scene.fog = new THREE.Fog(0x48555d, 23, 78);

let selectionBox = null;
let routeVisualization = new THREE.Group();
scene.add(routeVisualization);
let lastFrameTime = performance.now();

function makeIcon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#icon-${name}`);
  svg.append(use);
  return svg;
}

function selectedModel() {
  return state.models.find((model) => model.id === state.selectedId) ?? null;
}

function modelById(id) {
  return state.models.find((model) => model.id === id) ?? null;
}

function showToast(message, isError = false, duration = 3200) {
  window.clearTimeout(state.toastTimer);
  elements.toastMessage.textContent = message;
  elements.toast.classList.toggle('error', isError);
  elements.toast.querySelector('use').setAttribute('href', isError ? '#icon-alert' : '#icon-check');
  elements.toast.hidden = false;
  state.toastTimer = window.setTimeout(() => {
    elements.toast.hidden = true;
  }, duration);
}

function showRouteError(message) {
  elements.routeErrorMessage.textContent = message;
  elements.routeError.hidden = false;
}

function clearRouteError() {
  elements.routeError.hidden = true;
  elements.routeErrorMessage.textContent = '';
}

function resetCamera() {
  camera.position.set(8.4, 6.1, 10.2);
  orbit.target.set(0, 0.75, 0);
  orbit.update();
}

function resizeRenderer() {
  const width = Math.max(1, elements.viewport.clientWidth);
  const height = Math.max(1, elements.viewport.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function updateTransformReadout() {
  const model = selectedModel();
  const position = model ? model.object.position : new THREE.Vector3();
  elements.transformReadout.textContent = `X ${position.x.toFixed(2)}   Y ${position.y.toFixed(2)}   Z ${position.z.toFixed(2)}`;
}

function renderModelList() {
  elements.modelList.replaceChildren();
  if (!state.models.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-models';
    const iconWrap = document.createElement('div');
    iconWrap.className = 'empty-model-icon';
    iconWrap.append(makeIcon('cube'));
    const title = document.createElement('h3');
    title.textContent = 'Nothing here yet';
    const copy = document.createElement('p');
    copy.append('Load a 3D model or explore', document.createElement('br'), 'with the route demo.');
    empty.append(iconWrap, title, copy);
    elements.modelList.append(empty);
  } else {
    state.models.forEach((model) => {
      const item = document.createElement('div');
      item.className = `model-item${model.id === state.selectedId ? ' selected' : ''}`;
      item.dataset.modelId = model.id;
      const select = document.createElement('button');
      select.className = 'model-select';
      select.type = 'button';
      select.setAttribute('aria-label', `Select ${model.name}`);
      select.setAttribute('aria-pressed', String(model.id === state.selectedId));
      const iconWrap = document.createElement('span');
      iconWrap.className = 'model-type-icon';
      iconWrap.append(makeIcon(model.id.startsWith('demo-') ? 'cube' : 'route'));
      const copy = document.createElement('span');
      copy.className = 'model-item-copy';
      const name = document.createElement('strong');
      name.textContent = model.name;
      name.title = model.name;
      const detail = document.createElement('small');
      detail.textContent = `${model.route.length} keyframes${model.playing ? ' · Playing' : ''}`;
      copy.append(name, detail);
      select.append(iconWrap, copy);
      select.addEventListener('click', () => selectModel(model.id));
      const remove = document.createElement('button');
      remove.className = 'remove-model';
      remove.type = 'button';
      remove.setAttribute('aria-label', `Remove ${model.name}`);
      remove.title = `Remove ${model.name}`;
      remove.append(makeIcon('close'));
      remove.addEventListener('click', () => removeModel(model.id));
      item.append(select, remove);
      elements.modelList.append(item);
    });
  }
  elements.modelCount.textContent = String(state.models.length);
  elements.modelListCount.textContent = String(state.models.length).padStart(2, '0');
  elements.viewport.classList.toggle('has-models', state.models.length > 0);
}

function renderModelSelector() {
  elements.modelSelector.replaceChildren();
  if (!state.models.length) {
    const option = new Option('No models loaded', '');
    elements.modelSelector.add(option);
  } else {
    state.models.forEach((model) => {
      elements.modelSelector.add(new Option(model.name, model.id));
    });
    elements.modelSelector.value = state.selectedId;
  }
  elements.modelSelector.disabled = !state.models.length;
}

function updateTimelineUI() {
  const model = selectedModel();
  const time = model ? model.time : 0;
  const duration = model ? model.duration : 0;
  elements.currentTime.textContent = time.toFixed(2);
  elements.totalTime.textContent = `${duration.toFixed(2)} s`;
  elements.timelineModel.textContent = model ? model.id : 'No model selected';
  elements.timeSlider.max = String(model ? model.duration : 8);
  elements.timeSlider.value = String(time);
  elements.timeSlider.style.setProperty('--progress', `${model && model.duration ? (time / model.duration) * 100 : 0}%`);
  elements.sliderDuration.textContent = `${model ? model.duration : 8}s`;
}

function updatePlaybackUI() {
  const model = selectedModel();
  elements.playButton.disabled = !model || model.playing;
  elements.pauseButton.disabled = !model || !model.playing;
  elements.restartButton.disabled = !model;
  elements.timeSlider.disabled = !model;
  elements.applyRouteButton.disabled = !model;
  elements.playbackStatus.classList.toggle('playing', Boolean(model?.playing));
  elements.playbackStatus.replaceChildren();
  const dot = document.createElement('span');
  elements.playbackStatus.append(dot, document.createTextNode(model?.playing ? 'Playing' : 'Paused'));
}

function updateEditorUI() {
  const model = selectedModel();
  elements.keyframeCount.textContent = model ? String(model.route.length).padStart(2, '0') : '—';
  elements.routeJson.value = model ? formatRoute(model.route) : '';
  clearRouteError();
  updateTimelineUI();
  updatePlaybackUI();
}

function clearRouteVisualization() {
  routeVisualization.traverse((child) => {
    child.geometry?.dispose();
    if (child.material) child.material.dispose();
  });
  routeVisualization.clear();
}

function rebuildRouteVisualization() {
  clearRouteVisualization();
  const model = selectedModel();
  if (!model || model.route.length < 2) return;
  const accent = state.theme === 'dark' ? 0xb7f2d1 : 0x267a56;
  const points = model.route.map((frame) => new THREE.Vector3(...frame.position));
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.Line(geometry, new THREE.LineDashedMaterial({ color: accent, transparent: true, opacity: 0.58, dashSize: 0.16, gapSize: 0.12, depthWrite: false }));
  line.computeLineDistances();
  routeVisualization.add(line);
  const markerGeometry = new THREE.SphereGeometry(0.055, 8, 8);
  const markerMaterial = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.9, depthTest: false });
  points.forEach((point, index) => {
    const marker = new THREE.Mesh(markerGeometry, markerMaterial);
    marker.position.copy(point);
    marker.renderOrder = 3;
    marker.scale.setScalar(index === 0 ? 1.25 : 1);
    routeVisualization.add(marker);
  });
}

function selectModel(id) {
  const model = modelById(id);
  state.selectedId = model ? id : null;
  transform.detach();
  if (selectionBox) {
    scene.remove(selectionBox);
    selectionBox.geometry.dispose();
    selectionBox.material.dispose();
    selectionBox = null;
  }
  if (model) {
    transform.attach(model.object);
    transform.setMode('translate');
    selectionBox = new THREE.BoxHelper(model.object, state.theme === 'dark' ? 0xb7f2d1 : 0x267a56);
    selectionBox.material.transparent = true;
    selectionBox.material.opacity = 0.38;
    scene.add(selectionBox);
  }
  rebuildRouteVisualization();
  renderModelList();
  renderModelSelector();
  updateEditorUI();
  updateTransformReadout();
}

function prepareObject(object) {
  object.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      if (child.material && child.material.isMeshBasicMaterial) {
        child.material = new THREE.MeshStandardMaterial({ color: child.material.color, map: child.material.map, side: child.material.side });
      }
    }
  });
}

function addModel(id, name, object, route, shouldSelect = true) {
  if (modelById(id)) return modelById(id);
  prepareObject(object);
  object.name = id;
  object.userData.modelId = id;
  const model = {
    id,
    name,
    object,
    route: cloneRoute(route),
    duration: route[route.length - 1].time,
    time: 0,
    playing: false,
  };
  object.position.fromArray(interpolateRoute(model.route, 0));
  state.models.push(model);
  scene.add(object);
  renderModelList();
  renderModelSelector();
  if (shouldSelect) selectModel(id);
  return model;
}

function disposeObject(object) {
  const geometries = new Set();
  const materials = new Set();
  object.traverse((child) => {
    if (child.geometry) geometries.add(child.geometry);
    if (Array.isArray(child.material)) child.material.forEach((material) => materials.add(material));
    else if (child.material) materials.add(child.material);
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => {
    Object.values(material).forEach((value) => {
      if (value?.isTexture) value.dispose();
    });
    material.dispose();
  });
}

function removeModel(id) {
  const index = state.models.findIndex((model) => model.id === id);
  if (index < 0) return;
  const [model] = state.models.splice(index, 1);
  if (state.selectedId === id) selectModel(null);
  scene.remove(model.object);
  disposeObject(model.object);
  const next = state.models[Math.min(index, state.models.length - 1)];
  selectModel(next?.id ?? null);
  showToast(`${model.name} removed from the scene`);
}

function createDemoCube() {
  const group = new THREE.Group();
  const geometry = new THREE.BoxGeometry(1.3, 1.3, 1.3);
  const material = new THREE.MeshStandardMaterial({ color: 0x87dfae, roughness: 0.32, metalness: 0.12 });
  const cube = new THREE.Mesh(geometry, material);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({ color: 0x244f3a, transparent: true, opacity: 0.65 }));
  group.add(cube, edges);
  return group;
}

function createDemoPyramid() {
  const group = new THREE.Group();
  const geometry = new THREE.ConeGeometry(0.98, 1.58, 4, 1);
  geometry.rotateY(Math.PI / 4);
  const material = new THREE.MeshStandardMaterial({ color: 0xa99ae8, roughness: 0.38, metalness: 0.08, flatShading: true });
  const pyramid = new THREE.Mesh(geometry, material);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({ color: 0x493e70, transparent: true, opacity: 0.65 }));
  group.add(pyramid, edges);
  return group;
}

function loadRouteDemo() {
  const routes = createDemoRoutes();
  let added = 0;
  if (!modelById('demo-cube')) {
    addModel('demo-cube', 'demo-cube', createDemoCube(), routes['demo-cube'], false);
    added += 1;
  }
  if (!modelById('demo-pyramid')) {
    addModel('demo-pyramid', 'demo-pyramid', createDemoPyramid(), routes['demo-pyramid'], false);
    added += 1;
  }
  selectModel('demo-cube');
  resetCamera();
  showToast(added ? 'Route demo loaded · Select a model and press Play' : 'Demo already loaded · Existing routes were kept');
}

function localModelId(filename) {
  const basename = filename.replace(/\.[^.]+$/, '').toLowerCase();
  let base = basename.replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'model';
  if (base === 'demo-cube' || base === 'demo-pyramid') base += '-model';
  let id = base;
  let suffix = 2;
  while (modelById(id) || state.reservedIds.has(id)) {
    id = `${base}-${suffix}`;
    suffix += 1;
  }
  state.reservedIds.add(id);
  return id;
}

async function loadSplat(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('The SPLAT file could not be read.');
  const buffer = await response.arrayBuffer();
  const view = new DataView(buffer);
  const count = Math.floor(buffer.byteLength / 32);
  if (!count) throw new Error('The SPLAT file has no Gaussian records.');
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let index = 0; index < count; index += 1) {
    const offset = index * 32;
    const positionOffset = index * 3;
    positions[positionOffset] = view.getFloat32(offset, true);
    positions[positionOffset + 1] = view.getFloat32(offset + 4, true);
    positions[positionOffset + 2] = view.getFloat32(offset + 8, true);
    const scaleX = view.getFloat32(offset + 12, true);
    const scaleY = view.getFloat32(offset + 16, true);
    const scaleZ = view.getFloat32(offset + 20, true);
    sizes[index] = Math.max(0.012, Math.exp((scaleX + scaleY + scaleZ) / 3) * 2.2);
    colors[positionOffset] = view.getUint8(offset + 24) / 255;
    colors[positionOffset + 1] = view.getUint8(offset + 25) / 255;
    colors[positionOffset + 2] = view.getUint8(offset + 26) / 255;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('splatSize', new THREE.BufferAttribute(sizes, 1));
  geometry.computeBoundingSphere();
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    vertexShader: `
      attribute float splatSize;
      varying vec3 vColor;
      void main() {
        vColor = color;
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        gl_PointSize = clamp(splatSize * 280.0 / max(0.1, -viewPosition.z), 1.0, 48.0);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        vec2 centered = gl_PointCoord * 2.0 - 1.0;
        float radius = dot(centered, centered);
        if (radius > 1.0) discard;
        gl_FragColor = vec4(vColor, exp(-radius * 3.5) * 0.82);
        #include <colorspace_fragment>
      }
    `,
  });
  const group = new THREE.Group();
  group.add(new THREE.Points(geometry, material));
  return group;
}

async function parseModelFile(file, url) {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'obj') return new OBJLoader().loadAsync(url);
  if (extension === 'fbx') return new FBXLoader().loadAsync(url);
  if (extension === 'glb' || extension === 'gltf') {
    const gltf = await new GLTFLoader().loadAsync(url);
    return gltf.scene;
  }
  if (extension === 'splat') return loadSplat(url);
  throw new Error('Use an OBJ, FBX, GLB, GLTF, or SPLAT file.');
}

function updateLoadingUI() {
  elements.loadModelButton.disabled = state.pendingLoads > 0;
  const label = elements.loadModelButton.querySelector('span');
  label.textContent = state.pendingLoads ? `Loading ${state.pendingLoads}…` : 'Load model';
  elements.engineStatus.textContent = state.pendingLoads ? 'Loading local model' : 'Engine ready';
}

async function loadModelFile(file) {
  const supported = /\.(obj|fbx|glb|gltf|splat)$/i.test(file.name);
  if (!supported) {
    showToast(`${file.name}: unsupported file format`, true, 4500);
    return;
  }
  const id = localModelId(file.name);
  const url = URL.createObjectURL(file);
  state.pendingLoads += 1;
  updateLoadingUI();
  try {
    const object = await parseModelFile(file, url);
    addModel(id, file.name, object, createStaticRoute(object.position.toArray()));
    showToast(`${file.name} loaded · Add a route to animate it`);
  } catch (error) {
    console.error(error);
    showToast(`${file.name}: ${error.message || 'model loading failed'}`, true, 5000);
  } finally {
    URL.revokeObjectURL(url);
    state.reservedIds.delete(id);
    state.pendingLoads -= 1;
    updateLoadingUI();
  }
}

function loadFiles(files) {
  Array.from(files).forEach((file) => {
    void loadModelFile(file);
  });
}

function playSelected() {
  const model = selectedModel();
  if (!model || model.playing) return;
  if (model.time >= model.duration) model.time = 0;
  model.object.position.fromArray(interpolateRoute(model.route, model.time));
  model.playing = true;
  renderModelList();
  updatePlaybackUI();
  updateTimelineUI();
}

function pauseSelected() {
  const model = selectedModel();
  if (!model || !model.playing) return;
  model.playing = false;
  renderModelList();
  updatePlaybackUI();
}

function restartSelected() {
  const model = selectedModel();
  if (!model) return;
  model.playing = false;
  model.time = 0;
  model.object.position.fromArray(interpolateRoute(model.route, 0));
  renderModelList();
  updatePlaybackUI();
  updateTimelineUI();
  updateTransformReadout();
}

function applyRoute() {
  const model = selectedModel();
  if (!model) {
    showRouteError('Load and select a model before applying a route.');
    return;
  }
  let nextRoute;
  try {
    nextRoute = parseRouteJson(elements.routeJson.value);
  } catch (error) {
    showRouteError(error.message);
    return;
  }
  model.route = nextRoute;
  model.duration = nextRoute[nextRoute.length - 1].time;
  model.time = Math.min(model.time, model.duration);
  model.playing = false;
  model.object.position.fromArray(interpolateRoute(model.route, model.time));
  elements.routeJson.value = formatRoute(model.route);
  clearRouteError();
  rebuildRouteVisualization();
  renderModelList();
  updatePlaybackUI();
  updateTimelineUI();
  updateTransformReadout();
  showToast(`Route applied · ${model.route.length} keyframes · Linear translation`);
}

function applyTheme(theme) {
  state.theme = theme;
  document.body.dataset.theme = theme;
  const dark = theme === 'dark';
  skyMaterial.uniforms.topColor.value.set(dark ? '#14212e' : '#8baabd');
  skyMaterial.uniforms.bottomColor.value.set(dark ? '#48555d' : '#d6e0df');
  scene.fog.color.set(dark ? '#48555d' : '#d6e0df');
  fineGrid.material.color.set(dark ? '#4c5c61' : '#82918c');
  fineGrid.material.opacity = dark ? 0.33 : 0.4;
  majorGrid.material.color.set(dark ? '#75847f' : '#61746b');
  majorGrid.material.opacity = dark ? 0.47 : 0.52;
  ground.material.opacity = dark ? 0.17 : 0.1;
  hemisphereLight.intensity = dark ? 2.1 : 2.5;
  elements.themeToggle.querySelector('use').setAttribute('href', dark ? '#icon-sun' : '#icon-moon');
  elements.themeToggle.querySelector('span').textContent = dark ? 'Light' : 'Dark';
  elements.themeToggle.setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} theme`);
  elements.themeToggle.title = `Switch to ${dark ? 'light' : 'dark'} theme`;
  document.querySelector('meta[name="theme-color"]').content = dark ? '#0c1118' : '#f7f9f9';
  if (selectionBox) selectionBox.material.color.set(dark ? 0xb7f2d1 : 0x267a56);
  rebuildRouteVisualization();
}

function takeScreenshot() {
  renderer.render(scene, camera);
  renderer.domElement.toBlob((blob) => {
    if (!blob) {
      showToast('Screenshot could not be created', true);
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    link.href = url;
    link.download = `web-render-engine-${timestamp}.png`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Screenshot saved as a PNG');
  }, 'image/png');
}

elements.loadModelButton.addEventListener('click', () => elements.modelFileInput.click());
elements.modelFileInput.addEventListener('change', (event) => {
  loadFiles(event.target.files);
  event.target.value = '';
});
elements.loadDemoButton.addEventListener('click', loadRouteDemo);
elements.modelSelector.addEventListener('change', (event) => selectModel(event.target.value));
elements.playButton.addEventListener('click', playSelected);
elements.pauseButton.addEventListener('click', pauseSelected);
elements.restartButton.addEventListener('click', restartSelected);
elements.applyRouteButton.addEventListener('click', applyRoute);
elements.routeJson.addEventListener('input', clearRouteError);
elements.timeSlider.addEventListener('input', (event) => {
  const model = selectedModel();
  if (!model) return;
  model.playing = false;
  model.time = THREE.MathUtils.clamp(Number(event.target.value), 0, model.duration);
  model.object.position.fromArray(interpolateRoute(model.route, model.time));
  renderModelList();
  updatePlaybackUI();
  updateTimelineUI();
  updateTransformReadout();
});
elements.themeToggle.addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
elements.screenshotButton.addEventListener('click', takeScreenshot);
elements.resetViewButton.addEventListener('click', resetCamera);
elements.gridToggleButton.addEventListener('click', () => {
  gridGroup.visible = !gridGroup.visible;
  axes.visible = gridGroup.visible;
  elements.gridToggleButton.classList.toggle('active', gridGroup.visible);
  elements.gridToggleButton.setAttribute('aria-pressed', String(gridGroup.visible));
  elements.gridToggleButton.setAttribute('aria-label', gridGroup.visible ? 'Hide grid' : 'Show grid');
});

transform.addEventListener('dragging-changed', (event) => {
  orbit.enabled = !event.value;
  if (event.value) pauseSelected();
});
transform.addEventListener('objectChange', () => {
  selectionBox?.update();
  updateTransformReadout();
});

elements.viewport.addEventListener('dragenter', (event) => {
  event.preventDefault();
  state.dragDepth += 1;
  elements.dropOverlay.hidden = false;
});
elements.viewport.addEventListener('dragover', (event) => {
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
});
elements.viewport.addEventListener('dragleave', (event) => {
  event.preventDefault();
  state.dragDepth = Math.max(0, state.dragDepth - 1);
  if (!state.dragDepth) elements.dropOverlay.hidden = true;
});
elements.viewport.addEventListener('drop', (event) => {
  event.preventDefault();
  state.dragDepth = 0;
  elements.dropOverlay.hidden = true;
  if (event.dataTransfer?.files.length) loadFiles(event.dataTransfer.files);
});

document.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
  if (event.code === 'Space') {
    event.preventDefault();
    const model = selectedModel();
    if (model?.playing) pauseSelected();
    else playSelected();
  } else if (event.key.toLowerCase() === 'r') restartSelected();
  else if (event.key.toLowerCase() === 'g') transform.setMode('translate');
});
document.addEventListener('visibilitychange', () => {
  lastFrameTime = performance.now();
});

function animate(now) {
  requestAnimationFrame(animate);
  const delta = Math.max(0, (now - lastFrameTime) / 1000);
  lastFrameTime = now;
  let playbackChanged = false;
  state.models.forEach((model) => {
    if (!model.playing) return;
    model.time = Math.min(model.duration, model.time + delta);
    model.object.position.fromArray(interpolateRoute(model.route, model.time));
    if (model.time >= model.duration) {
      model.playing = false;
      playbackChanged = true;
    }
  });
  if (playbackChanged) {
    renderModelList();
    updatePlaybackUI();
  }
  selectionBox?.update();
  updateTimelineUI();
  updateTransformReadout();
  orbit.update();
  renderer.render(scene, camera);
}

const resizeObserver = new ResizeObserver(resizeRenderer);
resizeObserver.observe(elements.viewport);
resetCamera();
resizeRenderer();
renderModelList();
renderModelSelector();
updateEditorUI();
applyTheme('dark');
requestAnimationFrame(animate);
