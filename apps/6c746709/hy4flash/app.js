import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const WORLD_SIZE = 120;
const BASE_DEPTH = 20;
const DECIMAL_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const DEFAULT_CAMERA = new THREE.Vector3(84, 68, 106);
const NARROW_CAMERA = new THREE.Vector3(104, 88, 142);
const DEFAULT_TARGET = new THREE.Vector3(0, -16, 0);

const PARAMETERS = {
  amplitude: { label: 'Amplitude', min: 0.5, max: 12, defaultValue: 5.5, unit: 'meters' },
  wavelength: { label: 'Wavelength', min: 6, max: 40, defaultValue: 18, unit: 'meters' },
  phase: { label: 'Phase', min: 0, max: 360, defaultValue: 35, unit: 'degrees' },
  resolution: { label: 'Grid resolution', min: 16, max: 160, defaultValue: 96, unit: 'segments', integer: true },
};

const canvas = document.getElementById('scene');
const form = document.getElementById('controlForm');
const resetButton = document.getElementById('reset');
const validation = document.getElementById('validation');
const statusMessage = document.getElementById('statusMessage');
const statusText = document.getElementById('statusText');
const gridMeta = document.getElementById('gridMeta');
const vertexMeta = document.getElementById('vertexMeta');
const probeEmpty = document.getElementById('probeEmpty');
const probeData = document.getElementById('probeData');
const probeX = document.getElementById('probeX');
const probeY = document.getElementById('probeY');
const probeZ = document.getElementById('probeZ');
const probeDepth = document.getElementById('probeDepth');
const probeVertex = document.getElementById('probeVertex');
const probeTag = document.getElementById('probeTag');
const probeTagCoords = document.getElementById('probeTagCoords');

const inputs = Object.fromEntries(
  Object.keys(PARAMETERS).map((key) => [key, document.getElementById(key)]),
);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x061524);
scene.fog = new THREE.FogExp2(0x061524, 0.0045);

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 600);
camera.position.copy(window.innerWidth < 700 ? NARROW_CAMERA : DEFAULT_CAMERA);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(DEFAULT_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.minDistance = 42;
controls.maxDistance = 280;
controls.maxPolarAngle = Math.PI * 0.52;
controls.rotateSpeed = 0.65;
controls.zoomSpeed = 0.85;
controls.panSpeed = 0.55;
controls.update();

scene.add(new THREE.HemisphereLight(0xa8e9ff, 0x071825, 1.35));
scene.add(new THREE.AmbientLight(0x4c93ad, 0.35));

const keyLight = new THREE.DirectionalLight(0xf2fbff, 2.35);
keyLight.position.set(-48, 86, 44);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -90;
keyLight.shadow.camera.right = 90;
keyLight.shadow.camera.top = 90;
keyLight.shadow.camera.bottom = -90;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 240;
keyLight.shadow.bias = -0.0004;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x4dd8ff, 0.9);
rimLight.position.set(70, 32, -60);
scene.add(rimLight);

const deepColor = new THREE.Color(0x0c2a42);
const midColor = new THREE.Color(0x247d88);
const shallowColor = new THREE.Color(0xb7d6b0);
const sandColor = new THREE.Color(0xd9c69a);
const vertexColor = new THREE.Color();

const terrainMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.92,
  metalness: 0.04,
  side: THREE.DoubleSide,
});

const wireMaterial = new THREE.MeshBasicMaterial({
  color: 0x8de9e2,
  wireframe: true,
  transparent: true,
  opacity: 0.055,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: 1,
  polygonOffsetUnits: 1,
});

function createTerrainGeometry(params) {
  const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, params.resolution, params.resolution);
  geometry.rotateX(-Math.PI / 2);

  const positions = geometry.attributes.position;
  const colors = new Float32Array(positions.count * 3);
  const waveNumber = (Math.PI * 2) / params.wavelength;
  const phase = THREE.MathUtils.degToRad(params.phase);

  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const primary = Math.sin(waveNumber * x + phase);
    const crossSwell = Math.sin(waveNumber * (z * 0.82 - x * 0.18) - phase * 0.65);
    const detail = Math.sin(waveNumber * 0.55 * (x + z) + phase * 1.45);
    const ridge = Math.cos(waveNumber * 0.32 * (x * 0.6 - z) - phase * 0.4);
    const height = -BASE_DEPTH + params.amplitude * (
      primary * 0.46 + crossSwell * 0.3 + detail * 0.16 + ridge * 0.08
    );

    positions.setY(index, height);

    const shallowness = THREE.MathUtils.clamp(
      (height + BASE_DEPTH + params.amplitude) / (params.amplitude * 2),
      0,
      1,
    );
    if (shallowness < 0.55) {
      vertexColor.lerpColors(deepColor, midColor, shallowness / 0.55);
    } else {
      vertexColor.lerpColors(midColor, shallowColor, (shallowness - 0.55) / 0.45);
    }
    if (shallowness > 0.78) {
      vertexColor.lerp(sandColor, ((shallowness - 0.78) / 0.22) * 0.45);
    }
    vertexColor.multiplyScalar(0.94 + 0.06 * Math.sin(x * 0.21 + z * 0.17 + phase * 0.02));
    colors[index * 3] = vertexColor.r;
    colors[index * 3 + 1] = vertexColor.g;
    colors[index * 3 + 2] = vertexColor.b;
  }

  positions.needsUpdate = true;
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

let currentParams = defaultParams();
const initialGeometry = createTerrainGeometry(currentParams);

const terrainMesh = new THREE.Mesh(initialGeometry, terrainMaterial);
terrainMesh.castShadow = true;
terrainMesh.receiveShadow = true;
scene.add(terrainMesh);

const wireMesh = new THREE.Mesh(initialGeometry, wireMaterial);
wireMesh.renderOrder = 1;
scene.add(wireMesh);

const seaGeometry = new THREE.PlaneGeometry(WORLD_SIZE * 1.75, WORLD_SIZE * 1.75);
seaGeometry.rotateX(-Math.PI / 2);
const seaMaterial = new THREE.MeshPhongMaterial({
  color: 0x3bc6e0,
  emissive: 0x062b3a,
  specular: 0xbdf7ff,
  shininess: 110,
  transparent: true,
  opacity: 0.22,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const seaMesh = new THREE.Mesh(seaGeometry, seaMaterial);
seaMesh.renderOrder = 2;
scene.add(seaMesh);

const seaGrid = new THREE.GridHelper(WORLD_SIZE, 24, 0x9ff6ff, 0x3b8ea3);
seaGrid.position.y = 0.12;
seaGrid.material.transparent = true;
seaGrid.material.opacity = 0.2;
seaGrid.material.depthWrite = false;
seaGrid.renderOrder = 3;
scene.add(seaGrid);

const outlineGeometry = new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(-WORLD_SIZE / 2, 0.14, -WORLD_SIZE / 2),
  new THREE.Vector3(WORLD_SIZE / 2, 0.14, -WORLD_SIZE / 2),
  new THREE.Vector3(WORLD_SIZE / 2, 0.14, WORLD_SIZE / 2),
  new THREE.Vector3(-WORLD_SIZE / 2, 0.14, WORLD_SIZE / 2),
]);
const seaOutline = new THREE.LineLoop(
  outlineGeometry,
  new THREE.LineBasicMaterial({ color: 0x9ff6ff, transparent: true, opacity: 0.45, depthWrite: false }),
);
seaOutline.renderOrder = 4;
scene.add(seaOutline);

const marker = new THREE.Group();
marker.visible = false;
scene.add(marker);

const markerCore = new THREE.Mesh(
  new THREE.SphereGeometry(0.62, 24, 16),
  new THREE.MeshStandardMaterial({
    color: 0xffb45e,
    emissive: 0xff7b2f,
    emissiveIntensity: 2.4,
    roughness: 0.25,
    metalness: 0.15,
  }),
);
markerCore.position.y = 0.55;
markerCore.renderOrder = 5;
marker.add(markerCore);

const markerHalo = new THREE.Mesh(
  new THREE.TorusGeometry(1.45, 0.075, 10, 48),
  new THREE.MeshBasicMaterial({ color: 0xffc979, transparent: true, opacity: 0.9, depthWrite: false }),
);
markerHalo.rotation.x = Math.PI / 2;
markerHalo.position.y = 0.25;
markerHalo.renderOrder = 5;
marker.add(markerHalo);

const stem = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.55, 0), new THREE.Vector3(0, 10, 0)]),
  new THREE.LineBasicMaterial({ color: 0xffc979, transparent: true, opacity: 0.7, depthWrite: false }),
);
stem.renderOrder = 5;
marker.add(stem);

const surfaceRing = new THREE.Mesh(
  new THREE.TorusGeometry(1.15, 0.065, 8, 40),
  new THREE.MeshBasicMaterial({ color: 0xffc979, transparent: true, opacity: 0.75, depthWrite: false }),
);
surfaceRing.rotation.x = Math.PI / 2;
surfaceRing.renderOrder = 5;
marker.add(surfaceRing);

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const nearestVertex = new THREE.Vector3();
const projectedMarker = new THREE.Vector3();

function defaultParams() {
  return Object.fromEntries(
    Object.entries(PARAMETERS).map(([key, config]) => [key, config.defaultValue]),
  );
}

function getDefaultCameraPosition() {
  return (window.innerWidth < 700 ? NARROW_CAMERA : DEFAULT_CAMERA).clone();
}

function setStatus(message, state = 'idle') {
  statusText.textContent = message;
  statusMessage.dataset.state = state;
}

function showValidation(message, state) {
  validation.textContent = message;
  validation.dataset.state = state;
  validation.hidden = false;
}

function hideValidation() {
  validation.hidden = true;
  validation.textContent = '';
}

function clearFieldErrors() {
  for (const input of Object.values(inputs)) {
    input.closest('.field').classList.remove('invalid');
    input.removeAttribute('aria-invalid');
  }
}

function readParams() {
  const values = {};
  const errors = [];

  for (const [key, config] of Object.entries(PARAMETERS)) {
    const input = inputs[key];
    const raw = input.value.trim();
    const value = Number(raw);
    let error = '';

    if (!DECIMAL_PATTERN.test(raw) || !Number.isFinite(value)) {
      error = `${config.label} must be a number.`;
    } else if (value < config.min || value > config.max) {
      error = `${config.label} must be between ${config.min} and ${config.max} ${config.unit}.`;
    } else if (config.integer && !Number.isInteger(value)) {
      error = `${config.label} must be a whole number.`;
    }

    if (error) {
      input.closest('.field').classList.add('invalid');
      input.setAttribute('aria-invalid', 'true');
      errors.push(error);
    } else {
      input.closest('.field').classList.remove('invalid');
      input.removeAttribute('aria-invalid');
      values[key] = value;
    }
  }

  if (errors.length > 0) {
    showValidation(errors[0], 'error');
    setStatus('Validation failed · terrain unchanged', 'error');
    return null;
  }

  return values;
}

function clearProbe() {
  marker.visible = false;
  probeTag.hidden = true;
  probeEmpty.hidden = false;
  probeData.hidden = true;
  probeX.textContent = '—';
  probeY.textContent = '—';
  probeZ.textContent = '—';
  probeDepth.textContent = '—';
  probeVertex.textContent = '—';
  probeTagCoords.textContent = '';
}

function rebuildTerrain(params) {
  const nextGeometry = createTerrainGeometry(params);
  const previousGeometry = terrainMesh.geometry;
  terrainMesh.geometry = nextGeometry;
  wireMesh.geometry = nextGeometry;
  previousGeometry.dispose();

  currentParams = params;
  clearProbe();
  gridMeta.textContent = `${params.resolution} × ${params.resolution}`;
  vertexMeta.textContent = ((params.resolution + 1) ** 2).toLocaleString('en-US');
}

function formatCoordinate(value) {
  const normalized = Math.abs(value) < 0.005 ? 0 : value;
  return normalized.toFixed(2);
}

function findNearestVertex(worldPoint) {
  const positions = terrainMesh.geometry.attributes.position;
  let bestIndex = 0;
  let bestDistance = Infinity;

  for (let index = 0; index < positions.count; index += 1) {
    nearestVertex.fromBufferAttribute(positions, index);
    const distance = nearestVertex.distanceToSquared(worldPoint);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  }

  nearestVertex.fromBufferAttribute(positions, bestIndex);
  return { index: bestIndex, point: nearestVertex.clone() };
}

function updateProbeTag() {
  if (!marker.visible) {
    probeTag.hidden = true;
    return;
  }

  projectedMarker.copy(marker.position);
  projectedMarker.y += 2.3;
  projectedMarker.project(camera);

  if (projectedMarker.z < -1 || projectedMarker.z > 1) {
    probeTag.hidden = true;
    return;
  }

  probeTag.hidden = false;
  probeTag.style.left = `${(projectedMarker.x * 0.5 + 0.5) * window.innerWidth}px`;
  probeTag.style.top = `${(-projectedMarker.y * 0.5 + 0.5) * window.innerHeight}px`;
}

function placeProbe(clientX, clientY) {
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width === 0 || bounds.height === 0) return;

  pointerNdc.x = ((clientX - bounds.left) / bounds.width) * 2 - 1;
  pointerNdc.y = -((clientY - bounds.top) / bounds.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);

  const intersections = raycaster.intersectObject(terrainMesh, false);
  if (intersections.length === 0) {
    setStatus('No terrain at that point', 'idle');
    return;
  }

  const sample = findNearestVertex(intersections[0].point);
  marker.position.copy(sample.point);

  stem.geometry.dispose();
  stem.geometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.55, 0),
    new THREE.Vector3(0, -sample.point.y + 0.12, 0),
  ]);
  surfaceRing.position.y = -sample.point.y + 0.12;
  marker.visible = true;

  probeX.textContent = formatCoordinate(sample.point.x);
  probeY.textContent = formatCoordinate(sample.point.y);
  probeZ.textContent = formatCoordinate(sample.point.z);
  probeDepth.textContent = `${Math.abs(sample.point.y).toFixed(2)} m`;
  probeVertex.textContent = `#${sample.index}`;
  probeTagCoords.textContent = `${formatCoordinate(sample.point.x)}, ${formatCoordinate(sample.point.z)}`;
  probeEmpty.hidden = true;
  probeData.hidden = false;

  updateProbeTag();
  setStatus('Vertex sampled · probe active', 'ok');
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const params = readParams();
  if (!params) return;

  rebuildTerrain(params);
  showValidation('Terrain rebuilt · probe cleared.', 'ok');
  setStatus('Terrain rebuilt · probe cleared', 'idle');
});

resetButton.addEventListener('click', () => {
  const params = defaultParams();
  for (const [key, value] of Object.entries(params)) {
    inputs[key].value = String(value);
  }
  clearFieldErrors();
  hideValidation();
  rebuildTerrain(params);
  camera.position.copy(getDefaultCameraPosition());
  controls.target.copy(DEFAULT_TARGET);
  controls.update();
  setStatus('Defaults restored · probe cleared', 'ok');
});

for (const [key, input] of Object.entries(inputs)) {
  input.value = String(PARAMETERS[key].defaultValue);
  input.addEventListener('input', () => {
    input.closest('.field').classList.remove('invalid');
    input.removeAttribute('aria-invalid');
    hideValidation();
  });
}

const activePointers = new Set();
let pointerStart = null;
let multiPointerGesture = false;

canvas.addEventListener('pointerdown', (event) => {
  activePointers.add(event.pointerId);
  if (activePointers.size > 1) {
    multiPointerGesture = true;
    pointerStart = null;
    return;
  }
  if (event.button !== 0) return;
  pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false };
});

window.addEventListener('pointermove', (event) => {
  if (!pointerStart || pointerStart.id !== event.pointerId) return;
  const distance = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  if (distance > 6) pointerStart.dragged = true;
});

window.addEventListener('pointerup', (event) => {
  activePointers.delete(event.pointerId);
  const start = pointerStart;
  const wasMultiPointer = multiPointerGesture;

  if (activePointers.size === 0) multiPointerGesture = false;
  if (!start || start.id !== event.pointerId) return;
  pointerStart = null;

  const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y);
  if (wasMultiPointer || start.dragged || distance > 6) return;
  if (document.elementFromPoint(event.clientX, event.clientY) !== canvas) return;

  placeProbe(event.clientX, event.clientY);
});

window.addEventListener('pointercancel', (event) => {
  activePointers.delete(event.pointerId);
  pointerStart = null;
  if (activePointers.size === 0) multiPointerGesture = false;
});

window.addEventListener('blur', () => {
  activePointers.clear();
  pointerStart = null;
  multiPointerGesture = false;
});

canvas.addEventListener('contextmenu', (event) => event.preventDefault());

canvas.addEventListener('click', (event) => {
  if (event.detail === 0) placeProbe(event.clientX, event.clientY);
});

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.fov = width < 700 ? 54 : 46;
  camera.updateProjectionMatrix();
  updateProbeTag();
}

window.addEventListener('resize', resize);

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const elapsed = clock.getElapsedTime();
  controls.update();

  if (marker.visible) {
    markerHalo.scale.setScalar(1 + 0.08 * Math.sin(elapsed * 3.2));
    surfaceRing.rotation.z = elapsed * 0.35;
    updateProbeTag();
  }

  renderer.render(scene, camera);
}

resize();
rebuildTerrain(currentParams);
setStatus('Terrain ready · click to probe', 'idle');
animate();
