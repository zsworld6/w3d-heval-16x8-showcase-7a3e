import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DOMAIN_SIZE = 80;
const HALF_DOMAIN = DOMAIN_SIZE / 2;
const BASE_DEPTH = -5.5;
const SLAB_BOTTOM = -18;
const TAU = Math.PI * 2;
const CLICK_TOLERANCE = 6;

const parameterDefinitions = {
  amplitude: { label: 'Amplitude', defaultValue: 3.5, min: 0, max: 10, unit: 'm' },
  wavelength: { label: 'Wavelength', defaultValue: 24, min: 4, max: 80, unit: 'm' },
  phase: { label: 'Phase', defaultValue: 0, min: 0, max: 360, unit: '°' },
  resolution: { label: 'Grid resolution', defaultValue: 64, min: 16, max: 128, unit: '', integer: true },
};

const elements = {
  container: document.querySelector('#scene-container'),
  form: document.querySelector('#terrain-form'),
  rebuild: document.querySelector('#rebuild-button'),
  reset: document.querySelector('#reset-button'),
  validation: document.querySelector('#validation-message'),
  generationStatus: document.querySelector('#generation-status'),
  meshStats: document.querySelector('#mesh-stats'),
  seaToggle: document.querySelector('#sea-toggle'),
  wireframeToggle: document.querySelector('#wireframe-toggle'),
  homeView: document.querySelector('#home-view-button'),
  probeReadout: document.querySelector('#probe-readout'),
  probeState: document.querySelector('#probe-state'),
  probeEmpty: document.querySelector('#probe-empty'),
  probeCoordinates: document.querySelector('#probe-coordinates'),
  probeX: document.querySelector('#probe-x'),
  probeY: document.querySelector('#probe-y'),
  probeZ: document.querySelector('#probe-z'),
  probeDetail: document.querySelector('#probe-detail'),
  probeTag: document.querySelector('#probe-tag'),
  compassNeedle: document.querySelector('#compass-needle'),
  rendererStatus: document.querySelector('#renderer-status'),
  webglError: document.querySelector('#webgl-error'),
};

const inputs = Object.fromEntries(
  Object.keys(parameterDefinitions).map((name) => [name, document.querySelector(`#${name}`)]),
);

const state = {
  parameters: Object.fromEntries(
    Object.entries(parameterDefinitions).map(([name, definition]) => [name, definition.defaultValue]),
  ),
  seaVisible: true,
  wireframeVisible: false,
  probeCount: 0,
  activeProbe: null,
  pointerStart: null,
  pointerDistance: 0,
  multiTouch: false,
  rendererReady: false,
};

const colorStops = [
  { stop: 0, color: new THREE.Color('#123c63') },
  { stop: 0.28, color: new THREE.Color('#1b6680') },
  { stop: 0.52, color: new THREE.Color('#2c9291') },
  { stop: 0.74, color: new THREE.Color('#79b99b') },
  { stop: 1, color: new THREE.Color('#d6d3a3') },
];

let renderer;
let scene;
let camera;
let controls;
let terrainMesh;
let terrainWire;
let skirtMesh;
let seaGroup;
let probeGroup;
let probeRing;
let resizeObserver;
let animationFrame;

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const projectedProbe = new THREE.Vector3();
const clock = new THREE.Clock();
const terrainMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.84,
  metalness: 0.04,
  side: THREE.DoubleSide,
});
const wireMaterial = new THREE.MeshBasicMaterial({
  color: '#b9e5d8',
  wireframe: true,
  transparent: true,
  opacity: 0.055,
  depthWrite: false,
});
const skirtMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.95,
  metalness: 0,
  side: THREE.DoubleSide,
});

function seabedHeight(x, z, parameters) {
  const waveNumber = TAU / parameters.wavelength;
  const phaseRadians = THREE.MathUtils.degToRad(parameters.phase);
  const primary = Math.sin(waveNumber * x + phaseRadians)
    * Math.cos(waveNumber * z * 0.82 + phaseRadians * 0.6);
  const secondary = Math.sin(waveNumber * (x * 0.72 + z * 0.95) * 1.55 + phaseRadians * 1.2);
  const detail = Math.cos(waveNumber * (x * 0.9 - z * 0.65) * 2.6 + phaseRadians * 0.7);
  return BASE_DEPTH + parameters.amplitude * (0.68 * primary + 0.22 * secondary + 0.1 * detail);
}

function elevationColor(normalizedHeight, target = new THREE.Color()) {
  const height = THREE.MathUtils.clamp(normalizedHeight, 0, 1);
  for (let index = 0; index < colorStops.length - 1; index += 1) {
    const lower = colorStops[index];
    const upper = colorStops[index + 1];
    if (height <= upper.stop) {
      const blend = (height - lower.stop) / (upper.stop - lower.stop);
      return target.lerpColors(lower.color, upper.color, blend);
    }
  }
  return target.copy(colorStops[colorStops.length - 1].color);
}

function buildTerrainGeometry(parameters) {
  const geometry = new THREE.PlaneGeometry(DOMAIN_SIZE, DOMAIN_SIZE, parameters.resolution, parameters.resolution);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const colors = new Float32Array(positions.count * 3);
  const color = new THREE.Color();
  const amplitudeSpan = Math.max(parameters.amplitude * 2, 0.0001);

  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const height = seabedHeight(x, z, parameters);
    positions.setY(index, height);
    elevationColor((height - (BASE_DEPTH - parameters.amplitude)) / amplitudeSpan, color);
    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function buildSkirtGeometry(surfaceGeometry, parameters) {
  const surfacePositions = surfaceGeometry.attributes.position;
  const segmentsPerSide = parameters.resolution;
  const verticesPerSide = segmentsPerSide + 1;
  const boundaryIndices = [];

  for (let column = 0; column < segmentsPerSide; column += 1) {
    boundaryIndices.push([column, column + 1]);
  }
  for (let row = 0; row < segmentsPerSide; row += 1) {
    boundaryIndices.push([row * verticesPerSide + segmentsPerSide, (row + 1) * verticesPerSide + segmentsPerSide]);
  }
  for (let column = segmentsPerSide; column > 0; column -= 1) {
    boundaryIndices.push([segmentsPerSide * verticesPerSide + column, segmentsPerSide * verticesPerSide + column - 1]);
  }
  for (let row = segmentsPerSide; row > 0; row -= 1) {
    boundaryIndices.push([row * verticesPerSide, (row - 1) * verticesPerSide]);
  }

  const positions = [];
  const colors = [];
  const indices = [];
  const topColor = new THREE.Color();
  const bottomColor = new THREE.Color('#102f42');
  const amplitudeSpan = Math.max(parameters.amplitude * 2, 0.0001);

  boundaryIndices.forEach(([startIndex, endIndex], segmentIndex) => {
    const vertexOffset = segmentIndex * 4;
    [startIndex, endIndex].forEach((surfaceIndex) => {
      const x = surfacePositions.getX(surfaceIndex);
      const height = surfacePositions.getY(surfaceIndex);
      const z = surfacePositions.getZ(surfaceIndex);
      positions.push(x, height, z, x, SLAB_BOTTOM, z);
      elevationColor((height - (BASE_DEPTH - parameters.amplitude)) / amplitudeSpan, topColor);
      topColor.multiplyScalar(0.52);
      colors.push(topColor.r, topColor.g, topColor.b, bottomColor.r, bottomColor.g, bottomColor.b);
    });
    indices.push(
      vertexOffset, vertexOffset + 1, vertexOffset + 2,
      vertexOffset + 2, vertexOffset + 1, vertexOffset + 3,
    );
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createSeaLevel() {
  const group = new THREE.Group();
  const planeGeometry = new THREE.PlaneGeometry(DOMAIN_SIZE, DOMAIN_SIZE);
  planeGeometry.rotateX(-Math.PI / 2);
  const planeMaterial = new THREE.MeshStandardMaterial({
    color: '#69c4d4',
    transparent: true,
    opacity: 0.16,
    roughness: 0.24,
    metalness: 0.12,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const plane = new THREE.Mesh(planeGeometry, planeMaterial);
  plane.renderOrder = 2;
  group.add(plane);

  const gridPositions = [];
  for (let offset = -HALF_DOMAIN; offset <= HALF_DOMAIN; offset += 10) {
    gridPositions.push(-HALF_DOMAIN, 0.04, offset, HALF_DOMAIN, 0.04, offset);
    gridPositions.push(offset, 0.04, -HALF_DOMAIN, offset, 0.04, HALF_DOMAIN);
  }
  const gridGeometry = new THREE.BufferGeometry();
  gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(gridPositions, 3));
  const grid = new THREE.LineSegments(
    gridGeometry,
    new THREE.LineBasicMaterial({ color: '#9bdde0', transparent: true, opacity: 0.13, depthWrite: false }),
  );
  grid.renderOrder = 3;
  group.add(grid);

  const borderGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-HALF_DOMAIN, 0.06, -HALF_DOMAIN),
    new THREE.Vector3(HALF_DOMAIN, 0.06, -HALF_DOMAIN),
    new THREE.Vector3(HALF_DOMAIN, 0.06, HALF_DOMAIN),
    new THREE.Vector3(-HALF_DOMAIN, 0.06, HALF_DOMAIN),
  ]);
  const border = new THREE.LineLoop(
    borderGeometry,
    new THREE.LineBasicMaterial({ color: '#8dd5d8', transparent: true, opacity: 0.55, depthWrite: false }),
  );
  border.renderOrder = 3;
  group.add(border);
  return group;
}

function createProbeMarker() {
  const group = new THREE.Group();
  const amberMaterial = new THREE.MeshBasicMaterial({
    color: '#ffc878',
    depthTest: false,
    depthWrite: false,
  });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.52, 20, 14), amberMaterial);
  sphere.position.y = 2.7;
  sphere.renderOrder = 10;
  group.add(sphere);

  const stemGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.1, 0),
    new THREE.Vector3(0, 2.7, 0),
  ]);
  const stem = new THREE.Line(
    stemGeometry,
    new THREE.LineBasicMaterial({ color: '#ffc878', depthTest: false, depthWrite: false, transparent: true, opacity: 0.9 }),
  );
  stem.renderOrder = 10;
  group.add(stem);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.085, 8, 48),
    new THREE.MeshBasicMaterial({ color: '#ffc878', depthTest: false, depthWrite: false, transparent: true, opacity: 0.95 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.16;
  ring.renderOrder = 10;
  group.add(ring);

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(1.55, 1.72, 48),
    new THREE.MeshBasicMaterial({ color: '#ffc878', side: THREE.DoubleSide, transparent: true, opacity: 0.35, depthTest: false, depthWrite: false }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.12;
  halo.renderOrder = 10;
  group.add(halo);

  group.visible = false;
  return { group, ring };
}

function initializeScene() {
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (error) {
    elements.webglError.hidden = false;
    elements.rendererStatus.textContent = 'WebGL unavailable';
    console.error('Unable to initialize WebGL renderer:', error);
    return false;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-label', '3D seabed terrain. Drag to orbit, scroll to zoom, and click the terrain to place a vertex probe.');
  renderer.domElement.setAttribute('role', 'img');
  elements.container.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b2534');
  scene.fog = new THREE.FogExp2('#0b2534', 0.0022);

  camera = new THREE.PerspectiveCamera(40, 1, 0.1, 600);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.minDistance = 45;
  controls.maxDistance = 260;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.target.set(0, -5, 0);

  const hemisphere = new THREE.HemisphereLight('#c7e6f5', '#183847', 1.15);
  scene.add(hemisphere);

  const keyLight = new THREE.DirectionalLight('#fff1d6', 2.4);
  keyLight.position.set(-35, 70, 30);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -60;
  keyLight.shadow.camera.right = 60;
  keyLight.shadow.camera.top = 60;
  keyLight.shadow.camera.bottom = -60;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 180;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.03;
  keyLight.target.position.set(0, -5, 0);
  scene.add(keyLight, keyLight.target);

  const fillLight = new THREE.DirectionalLight('#6bd6e4', 1.0);
  fillLight.position.set(40, 22, -45);
  scene.add(fillLight);

  const floorGrid = new THREE.GridHelper(140, 28, '#315363', '#203f50');
  floorGrid.position.y = SLAB_BOTTOM - 0.7;
  floorGrid.material.transparent = true;
  floorGrid.material.opacity = 0.28;
  floorGrid.material.depthWrite = false;
  scene.add(floorGrid);

  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(DOMAIN_SIZE, 0.6, DOMAIN_SIZE),
    new THREE.MeshStandardMaterial({ color: '#123447', roughness: 0.95 }),
  );
  slab.position.y = SLAB_BOTTOM - 0.3;
  slab.receiveShadow = true;
  scene.add(slab);

  seaGroup = createSeaLevel();
  scene.add(seaGroup);

  const marker = createProbeMarker();
  probeGroup = marker.group;
  probeRing = marker.ring;
  scene.add(probeGroup);

  rebuildTerrain(state.parameters);
  resizeScene();
  resetCamera();
  bindCanvasEvents();

  resizeObserver = new ResizeObserver(resizeScene);
  resizeObserver.observe(elements.container);
  renderer.domElement.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    elements.webglError.hidden = false;
    elements.rendererStatus.textContent = 'WebGL context lost';
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    elements.webglError.hidden = true;
    elements.rendererStatus.textContent = 'WebGL ready';
  });

  state.rendererReady = true;
  elements.rendererStatus.textContent = 'WebGL ready';
  animate();
  return true;
}

function rebuildTerrain(parameters) {
  clearProbe();
  const geometry = buildTerrainGeometry(parameters);
  const skirtGeometry = buildSkirtGeometry(geometry, parameters);

  if (terrainMesh) {
    scene.remove(terrainMesh, terrainWire, skirtMesh);
    terrainMesh.geometry.dispose();
    skirtMesh.geometry.dispose();
  }

  terrainMesh = new THREE.Mesh(geometry, terrainMaterial);
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;
  terrainMesh.renderOrder = 1;
  terrainWire = new THREE.Mesh(geometry, wireMaterial);
  terrainWire.renderOrder = 2;
  skirtMesh = new THREE.Mesh(skirtGeometry, skirtMaterial);
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  scene.add(terrainMesh, terrainWire, skirtMesh);

  const vertexCount = geometry.attributes.position.count;
  const faceCount = geometry.index.count / 3;
  elements.meshStats.textContent = `${vertexCount.toLocaleString('en-US')} vertices · ${faceCount.toLocaleString('en-US')} faces`;
}

function resizeScene() {
  if (!renderer || !camera) return;
  const width = Math.max(elements.container.clientWidth, 1);
  const height = Math.max(elements.container.clientHeight, 1);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function resetCamera() {
  if (!camera || !controls) return;
  const dampingEnabled = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = dampingEnabled;
  const aspect = Math.max(camera.aspect, 0.5);
  const distance = 142 * Math.max(1, 1.18 / aspect);
  const direction = new THREE.Vector3(1, 0.82, 1.12).normalize();
  controls.target.set(0, -5, 0);
  camera.position.copy(controls.target).addScaledVector(direction, distance);
  camera.lookAt(controls.target);
  controls.update();
}

function readParameters() {
  const values = {};
  const errors = [];
  const invalidNames = new Set();
  const numericPattern = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

  Object.entries(parameterDefinitions).forEach(([name, definition]) => {
    const rawValue = inputs[name].value.trim();
    const value = Number(rawValue);
    let error = '';

    if (rawValue === '') {
      error = `${definition.label} is required.`;
    } else if (!numericPattern.test(rawValue) || !Number.isFinite(value)) {
      error = `${definition.label} must be a numeric value.`;
    } else if (value < definition.min || value > definition.max) {
      error = `${definition.label} must be between ${definition.min} and ${definition.max}${definition.unit ? ` ${definition.unit}` : ''}.`;
    } else if (definition.integer && !Number.isInteger(value)) {
      error = 'Grid resolution must be a whole number between 16 and 128.';
    }

    if (error) {
      errors.push(error);
      invalidNames.add(name);
    } else {
      values[name] = value;
    }
  });

  Object.entries(inputs).forEach(([name, input]) => {
    input.setAttribute('aria-invalid', String(invalidNames.has(name)));
  });

  if (errors.length > 0) {
    elements.validation.textContent = `${errors.join(' ')} Current terrain preserved.`;
    elements.validation.hidden = false;
    return null;
  }

  elements.validation.hidden = true;
  elements.validation.textContent = '';
  return values;
}

function clearValidation() {
  elements.validation.hidden = true;
  elements.validation.textContent = '';
  Object.values(inputs).forEach((input) => input.setAttribute('aria-invalid', 'false'));
}

function setGenerationStatus(message, dirty = false) {
  elements.generationStatus.textContent = message;
  elements.generationStatus.classList.toggle('is-dirty', dirty);
}

function handleRebuild(event) {
  event.preventDefault();
  const parameters = readParameters();
  if (!parameters) return;

  state.parameters = parameters;
  if (state.rendererReady) {
    rebuildTerrain(parameters);
    setGenerationStatus(`Terrain rebuilt · ${elements.meshStats.textContent}.`);
  } else {
    setGenerationStatus('Parameters validated. Rendering is unavailable.');
  }
}

function handleReset() {
  Object.entries(parameterDefinitions).forEach(([name, definition]) => {
    inputs[name].value = String(definition.defaultValue);
    state.parameters[name] = definition.defaultValue;
  });
  clearValidation();
  state.seaVisible = true;
  state.wireframeVisible = false;
  updateViewToggles();

  if (state.rendererReady) {
    rebuildTerrain(state.parameters);
    resetCamera();
    setGenerationStatus('Defaults restored · camera reset.');
  } else {
    setGenerationStatus('Default parameters restored.');
  }
}

function updateViewToggles() {
  elements.seaToggle.classList.toggle('is-active', state.seaVisible);
  elements.seaToggle.setAttribute('aria-pressed', String(state.seaVisible));
  elements.wireframeToggle.classList.toggle('is-active', state.wireframeVisible);
  elements.wireframeToggle.setAttribute('aria-pressed', String(state.wireframeVisible));
  if (seaGroup) seaGroup.visible = state.seaVisible;
  if (wireMaterial) wireMaterial.opacity = state.wireframeVisible ? 0.34 : 0.055;
}

function clearProbe() {
  state.activeProbe = null;
  state.probeCount = 0;
  if (probeGroup) probeGroup.visible = false;
  elements.probeTag.hidden = true;
  elements.probeReadout.classList.remove('has-probe');
  elements.probeState.textContent = 'Idle';
  elements.probeEmpty.hidden = false;
  elements.probeCoordinates.hidden = true;
  elements.probeDetail.hidden = true;
}

function formatCoordinate(value) {
  const rounded = Math.abs(value) < 0.005 ? 0 : value;
  return rounded.toFixed(2);
}

function placeProbe(intersection) {
  const positions = terrainMesh.geometry.attributes.position;
  let nearestIndex = 0;
  let nearestDistance = Infinity;

  for (let vertexIndex = 0; vertexIndex < positions.count; vertexIndex += 1) {
    const deltaX = positions.getX(vertexIndex) - intersection.point.x;
    const deltaY = positions.getY(vertexIndex) - intersection.point.y;
    const deltaZ = positions.getZ(vertexIndex) - intersection.point.z;
    const distanceToHit = deltaX * deltaX + deltaY * deltaY + deltaZ * deltaZ;
    if (distanceToHit < nearestDistance) {
      nearestDistance = distanceToHit;
      nearestIndex = vertexIndex;
    }
  }

  const vertex = new THREE.Vector3().fromBufferAttribute(positions, nearestIndex);
  state.probeCount += 1;
  state.activeProbe = { vertex, index: nearestIndex };
  probeGroup.position.copy(vertex);
  probeGroup.visible = true;

  const probeId = `P-${String(state.probeCount).padStart(2, '0')}`;
  elements.probeTag.textContent = probeId;
  elements.probeTag.hidden = false;
  elements.probeReadout.classList.add('has-probe');
  elements.probeState.textContent = probeId;
  elements.probeEmpty.hidden = true;
  elements.probeCoordinates.hidden = false;
  elements.probeDetail.hidden = false;
  elements.probeX.textContent = formatCoordinate(vertex.x);
  elements.probeY.textContent = formatCoordinate(vertex.y);
  elements.probeZ.textContent = formatCoordinate(vertex.z);

  const datumDescription = vertex.y < 0
    ? `${formatCoordinate(-vertex.y)} m below sea level`
    : vertex.y > 0
      ? `${formatCoordinate(vertex.y)} m above sea level`
      : 'at sea level';
  elements.probeDetail.textContent = `Vertex ${nearestIndex.toLocaleString('en-US')} · ${datumDescription}`;
  updateProbeLabel();
}

function probeAtPointer(event) {
  if (!state.rendererReady || !terrainMesh) return;
  const bounds = renderer.domElement.getBoundingClientRect();
  pointerNdc.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
  pointerNdc.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
  const intersections = raycaster.intersectObject(terrainMesh, false);
  if (intersections.length > 0) placeProbe(intersections[0]);
}

function bindCanvasEvents() {
  const canvas = renderer.domElement;

  canvas.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) {
      state.multiTouch = true;
      return;
    }
    state.multiTouch = false;
    state.pointerDistance = 0;
    state.pointerStart = { x: event.clientX, y: event.clientY, button: event.button, pointerId: event.pointerId };
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!state.pointerStart || event.pointerId !== state.pointerStart.pointerId) return;
    const distance = Math.hypot(event.clientX - state.pointerStart.x, event.clientY - state.pointerStart.y);
    state.pointerDistance = Math.max(state.pointerDistance, distance);
  });

  canvas.addEventListener('pointerup', (event) => {
    const start = state.pointerStart;
    if (!start || event.pointerId !== start.pointerId) return;
    const distance = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    const isClick = start.button === 0
      && event.button === 0
      && !state.multiTouch
      && Math.max(distance, state.pointerDistance) <= CLICK_TOLERANCE;
    state.pointerStart = null;
    if (isClick) probeAtPointer(event);
  });

  canvas.addEventListener('pointercancel', () => {
    state.pointerStart = null;
    state.pointerDistance = 0;
    state.multiTouch = false;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
}

function updateProbeLabel() {
  if (!state.activeProbe || !probeGroup.visible) return;
  projectedProbe.copy(state.activeProbe.vertex);
  projectedProbe.y += 4.1;
  projectedProbe.project(camera);

  if (projectedProbe.z < -1 || projectedProbe.z > 1) {
    elements.probeTag.hidden = true;
    return;
  }

  const width = elements.container.clientWidth;
  const height = elements.container.clientHeight;
  const left = THREE.MathUtils.clamp((projectedProbe.x * 0.5 + 0.5) * width, 34, width - 34);
  const top = THREE.MathUtils.clamp((-projectedProbe.y * 0.5 + 0.5) * height, 42, height - 24);
  elements.probeTag.style.left = `${left}px`;
  elements.probeTag.style.top = `${top}px`;
  elements.probeTag.hidden = false;
}

function animate() {
  animationFrame = requestAnimationFrame(animate);
  const elapsed = clock.getElapsedTime();
  controls.update();

  if (probeGroup.visible) {
    const pulse = 1 + Math.sin(elapsed * 2.4) * 0.08;
    probeRing.scale.setScalar(pulse);
    updateProbeLabel();
  }

  const azimuth = THREE.MathUtils.radToDeg(controls.getAzimuthalAngle());
  elements.compassNeedle.style.transform = `rotate(${-azimuth}deg)`;
  renderer.render(scene, camera);
}

elements.form.addEventListener('submit', handleRebuild);
elements.reset.addEventListener('click', handleReset);
elements.seaToggle.addEventListener('click', () => {
  state.seaVisible = !state.seaVisible;
  updateViewToggles();
});
elements.wireframeToggle.addEventListener('click', () => {
  state.wireframeVisible = !state.wireframeVisible;
  updateViewToggles();
});
elements.homeView.addEventListener('click', resetCamera);

Object.values(inputs).forEach((input) => {
  input.addEventListener('input', () => {
    input.setAttribute('aria-invalid', 'false');
    setGenerationStatus('Unapplied changes · rebuild to update the terrain.', true);
  });
});

updateViewToggles();
initializeScene();

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(animationFrame);
  resizeObserver?.disconnect();
  controls?.dispose();
  renderer?.dispose();
});
