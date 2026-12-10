import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DEFAULTS = Object.freeze({ amplitude: 2.4, wavelength: 14, phase: 0.8, resolution: 96 });
const RULES = Object.freeze({
  amplitude: { min: 0, max: 10, label: 'Amplitude', unit: 'm' },
  wavelength: { min: 2, max: 50, label: 'Wavelength', unit: 'm' },
  phase: { min: 0, max: 6.283, label: 'Phase', unit: 'rad' },
  resolution: { min: 16, max: 256, label: 'Grid resolution', integer: true },
});
const TERRAIN_SIZE = 76;
const BASE_DEPTH = -5.2;

const form = document.querySelector('#terrain-form');
const inputs = Object.fromEntries(Object.keys(DEFAULTS).map((key) => [key, document.querySelector(`#${key}`)]));
const validationMessage = document.querySelector('#validation-message');
const resetButton = document.querySelector('#reset-button');
const container = document.querySelector('#scene-container');
const loadingIndicator = document.querySelector('#loading-indicator');
const waterToggle = document.querySelector('#water-toggle');
const wireframeToggle = document.querySelector('#wireframe-toggle');
const probeLabel = document.querySelector('#probe-label');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b2932);
scene.fog = new THREE.Fog(0x0b2932, 92, 175);

const camera = new THREE.PerspectiveCamera(43, 1, 0.1, 350);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.prepend(renderer.domElement);
renderer.domElement.setAttribute('aria-label', 'Interactive procedural seabed. Drag to orbit, scroll to zoom, and click the terrain to place a probe.');
renderer.domElement.setAttribute('role', 'img');

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.rotateSpeed = 0.65;
controls.zoomSpeed = 0.8;
controls.panSpeed = 0.6;
controls.minDistance = 30;
controls.maxDistance = 165;
controls.minPolarAngle = 0.15;
controls.maxPolarAngle = Math.PI * 0.485;
controls.target.set(0, -3.8, 0);

const hemisphereLight = new THREE.HemisphereLight(0xb8e2d6, 0x08232b, 2.15);
scene.add(hemisphereLight);

const sunLight = new THREE.DirectionalLight(0xffedce, 3.2);
sunLight.position.set(-28, 48, 24);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -52;
sunLight.shadow.camera.right = 52;
sunLight.shadow.camera.top = 52;
sunLight.shadow.camera.bottom = -52;
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 120;
sunLight.shadow.bias = -0.00025;
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0x56aebd, 1.25);
fillLight.position.set(35, 12, -30);
scene.add(fillLight);

const terrainMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.83,
  metalness: 0.04,
  side: THREE.DoubleSide,
});
const wireframeMaterial = new THREE.MeshBasicMaterial({
  color: 0xb8e0c8,
  wireframe: true,
  transparent: true,
  opacity: 0.095,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
});

let terrain = new THREE.Mesh(new THREE.BufferGeometry(), terrainMaterial);
terrain.name = 'Procedural seabed';
terrain.castShadow = true;
terrain.receiveShadow = true;
scene.add(terrain);

let terrainWireframe = new THREE.Mesh(terrain.geometry, wireframeMaterial);
terrainWireframe.name = 'Topography grid';
terrainWireframe.renderOrder = 2;
scene.add(terrainWireframe);

const waterGeometry = new THREE.PlaneGeometry(TERRAIN_SIZE + 1.4, TERRAIN_SIZE + 1.4);
const waterMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x57aeb5,
  transparent: true,
  opacity: 0.2,
  roughness: 0.18,
  metalness: 0.06,
  clearcoat: 0.75,
  clearcoatRoughness: 0.15,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const water = new THREE.Mesh(waterGeometry, waterMaterial);
water.rotation.x = -Math.PI / 2;
water.position.y = 0;
water.renderOrder = 3;
water.name = 'Sea-level plane';
scene.add(water);

const waterGrid = new THREE.GridHelper(TERRAIN_SIZE, 19, 0x8ac8c3, 0x6ba8a9);
waterGrid.position.y = 0.035;
waterGrid.material.transparent = true;
waterGrid.material.opacity = 0.16;
waterGrid.material.depthWrite = false;
waterGrid.renderOrder = 4;
scene.add(waterGrid);

const boundaryPoints = [
  new THREE.Vector3(-TERRAIN_SIZE / 2, 0.06, -TERRAIN_SIZE / 2),
  new THREE.Vector3(TERRAIN_SIZE / 2, 0.06, -TERRAIN_SIZE / 2),
  new THREE.Vector3(TERRAIN_SIZE / 2, 0.06, TERRAIN_SIZE / 2),
  new THREE.Vector3(-TERRAIN_SIZE / 2, 0.06, TERRAIN_SIZE / 2),
  new THREE.Vector3(-TERRAIN_SIZE / 2, 0.06, -TERRAIN_SIZE / 2),
];
const boundary = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints(boundaryPoints),
  new THREE.LineBasicMaterial({ color: 0x91c9be, transparent: true, opacity: 0.35, depthWrite: false }),
);
boundary.renderOrder = 5;
scene.add(boundary);

const underlay = new THREE.Mesh(
  new THREE.PlaneGeometry(210, 210),
  new THREE.MeshBasicMaterial({ color: 0x08262e, transparent: true, opacity: 0.8 }),
);
underlay.rotation.x = -Math.PI / 2;
underlay.position.y = -13;
scene.add(underlay);

const particlePositions = new Float32Array(210 * 3);
for (let index = 0; index < 210; index += 1) {
  const seed = index + 1;
  particlePositions[index * 3] = (Math.sin(seed * 91.17) * 0.5 + 0.5) * 116 - 58;
  particlePositions[index * 3 + 1] = -1 - (Math.sin(seed * 37.41) * 0.5 + 0.5) * 13;
  particlePositions[index * 3 + 2] = (Math.sin(seed * 57.73) * 0.5 + 0.5) * 116 - 58;
}
const particleGeometry = new THREE.BufferGeometry();
particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
const particles = new THREE.Points(
  particleGeometry,
  new THREE.PointsMaterial({ color: 0x91c5b8, size: 0.075, transparent: true, opacity: 0.35, depthWrite: false }),
);
scene.add(particles);

const probe = new THREE.Group();
probe.name = 'Surface probe';
probe.visible = false;
probe.renderOrder = 6;
scene.add(probe);

const probeCore = new THREE.Mesh(
  new THREE.SphereGeometry(0.3, 18, 18),
  new THREE.MeshBasicMaterial({ color: 0xffb078, depthTest: false }),
);
probeCore.renderOrder = 7;
probe.add(probeCore);

const probeHalo = new THREE.Mesh(
  new THREE.RingGeometry(0.52, 0.64, 36),
  new THREE.MeshBasicMaterial({ color: 0xffb078, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthTest: false }),
);
probeHalo.rotation.x = -Math.PI / 2;
probeHalo.renderOrder = 7;
probe.add(probeHalo);

const probeStemGeometry = new THREE.BufferGeometry();
const probeStem = new THREE.Line(
  probeStemGeometry,
  new THREE.LineDashedMaterial({ color: 0xffb078, transparent: true, opacity: 0.8, dashSize: 0.35, gapSize: 0.25, depthTest: false }),
);
probeStem.renderOrder = 7;
probe.add(probeStem);

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerStart = null;
let activeProbe = null;
let hasBeenResized = false;

function createTerrainGeometry(parameters) {
  const { amplitude, wavelength, phase, resolution } = parameters;
  const vertexCount = resolution + 1;
  const positions = new Float32Array(vertexCount * vertexCount * 3);
  const colors = new Float32Array(vertexCount * vertexCount * 3);
  const indices = new Uint32Array(resolution * resolution * 6);
  const waveNumber = (Math.PI * 2) / wavelength;
  const lowColor = new THREE.Color(0x164e58);
  const middleColor = new THREE.Color(0x4f9480);
  const highColor = new THREE.Color(0xb0c49a);
  const color = new THREE.Color();
  let minimumHeight = Infinity;
  let maximumHeight = -Infinity;

  for (let row = 0; row < vertexCount; row += 1) {
    for (let column = 0; column < vertexCount; column += 1) {
      const vertexIndex = row * vertexCount + column;
      const offset = vertexIndex * 3;
      const x = (column / resolution - 0.5) * TERRAIN_SIZE;
      const z = (row / resolution - 0.5) * TERRAIN_SIZE;
      const primaryWave = Math.sin(x * waveNumber + phase) * Math.cos(z * waveNumber * 0.82 - phase * 0.6);
      const crossingWave = Math.sin((x + z) * waveNumber * 0.46 + phase * 1.35);
      const detailWave = Math.cos(x * waveNumber * 1.63 - z * waveNumber * 0.71 + phase * 0.4);
      const broadSwell = Math.sin(z * waveNumber * 0.31 - phase * 0.35);
      const normalizedHeight = primaryWave * 0.55 + crossingWave * 0.24 + detailWave * 0.11 + broadSwell * 0.1;
      const y = BASE_DEPTH + amplitude * normalizedHeight;
      positions[offset] = x;
      positions[offset + 1] = y;
      positions[offset + 2] = z;
      minimumHeight = Math.min(minimumHeight, y);
      maximumHeight = Math.max(maximumHeight, y);
    }
  }

  const elevationSpan = Math.max(maximumHeight - minimumHeight, 0.001);
  for (let vertexIndex = 0; vertexIndex < vertexCount * vertexCount; vertexIndex += 1) {
    const y = positions[vertexIndex * 3 + 1];
    const normalizedDepth = (y - minimumHeight) / elevationSpan;
    if (normalizedDepth < 0.58) {
      color.copy(lowColor).lerp(middleColor, normalizedDepth / 0.58);
    } else {
      color.copy(middleColor).lerp(highColor, (normalizedDepth - 0.58) / 0.42);
    }
    const offset = vertexIndex * 3;
    colors[offset] = color.r;
    colors[offset + 1] = color.g;
    colors[offset + 2] = color.b;
  }

  let indexOffset = 0;
  for (let row = 0; row < resolution; row += 1) {
    for (let column = 0; column < resolution; column += 1) {
      const topLeft = row * vertexCount + column;
      const topRight = topLeft + 1;
      const bottomLeft = (row + 1) * vertexCount + column;
      const bottomRight = bottomLeft + 1;
      indices[indexOffset++] = topLeft;
      indices[indexOffset++] = bottomLeft;
      indices[indexOffset++] = topRight;
      indices[indexOffset++] = topRight;
      indices[indexOffset++] = bottomLeft;
      indices[indexOffset++] = bottomRight;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.userData.elevation = { minimum: minimumHeight, maximum: maximumHeight };
  return geometry;
}

function updateTerrainStats(geometry, resolution) {
  const positions = geometry.getAttribute('position');
  const { minimum, maximum } = geometry.userData.elevation;
  document.querySelector('#vertex-count').textContent = positions.count.toLocaleString('en-US');
  document.querySelector('#triangle-count').textContent = (geometry.index.count / 3).toLocaleString('en-US');
  document.querySelector('#elevation-range').textContent = `${minimum.toFixed(2)} to ${maximum.toFixed(2)} m`;
  document.querySelector('#model-state-text').textContent = `${resolution} × ${resolution} grid`;
}

function clearProbe() {
  activeProbe = null;
  probe.visible = false;
  probeLabel.hidden = true;
  document.querySelector('#probe-status').textContent = 'Click the seabed to place a probe';
  document.querySelector('.probe-symbol').classList.remove('is-active');
  for (const axis of ['x', 'y', 'z']) document.querySelector(`#probe-${axis}`).textContent = '—';
}

function rebuildTerrain(parameters) {
  const nextGeometry = createTerrainGeometry(parameters);
  const previousGeometry = terrain.geometry;
  terrain.geometry = nextGeometry;
  terrainWireframe.geometry = nextGeometry;
  previousGeometry.dispose();
  clearProbe();
  updateTerrainStats(nextGeometry, parameters.resolution);
}

function validateInputs() {
  const values = {};
  const errors = [];
  for (const [key, input] of Object.entries(inputs)) {
    const rule = RULES[key];
    const rawValue = input.value.trim();
    const value = Number(rawValue);
    let error = '';
    if (rawValue === '' || !Number.isFinite(value)) {
      error = `${rule.label} must be a number.`;
    } else if (value < rule.min || value > rule.max) {
      error = `${rule.label} must be between ${rule.min} and ${rule.max}${rule.unit ? ` ${rule.unit}` : ''}.`;
    } else if (rule.integer && !Number.isInteger(value)) {
      error = `${rule.label} must be a whole number.`;
    }
    if (error) {
      errors.push(error);
      input.setAttribute('aria-invalid', 'true');
    } else {
      input.removeAttribute('aria-invalid');
      values[key] = value;
    }
  }
  return { values, errors };
}

function showValidation(errors) {
  if (errors.length === 0) {
    validationMessage.hidden = true;
    validationMessage.querySelector('span').textContent = '';
    return;
  }
  validationMessage.querySelector('span').textContent = errors.length === 1
    ? `${errors[0]} The current terrain is unchanged.`
    : 'Check the highlighted values. Inputs must be numeric and within range; the current terrain is unchanged.';
  validationMessage.hidden = false;
}

function resetCamera() {
  const aspect = container.clientWidth / Math.max(container.clientHeight, 1);
  const distance = aspect < 1 ? 117 : aspect < 1.3 ? 103 : 94;
  const direction = new THREE.Vector3(0.94, 0.86, 1.08).normalize();
  controls.target.set(0, -3.8, 0);
  camera.position.copy(controls.target).addScaledVector(direction, distance);
  camera.lookAt(controls.target);
  controls.update();
}

function placeProbe(intersection) {
  const positionAttribute = terrain.geometry.getAttribute('position');
  const candidates = [intersection.face.a, intersection.face.b, intersection.face.c];
  let nearestIndex = candidates[0];
  let nearestDistance = Infinity;
  const vertex = new THREE.Vector3();

  for (const index of candidates) {
    vertex.fromBufferAttribute(positionAttribute, index).applyMatrix4(terrain.matrixWorld);
    const distance = vertex.distanceToSquared(intersection.point);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = index;
    }
  }

  const snappedPosition = new THREE.Vector3().fromBufferAttribute(positionAttribute, nearestIndex).applyMatrix4(terrain.matrixWorld);
  activeProbe = { position: snappedPosition.clone(), index: nearestIndex };
  probe.position.copy(snappedPosition);
  probe.position.y += 0.16;
  probeStemGeometry.setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, Math.max(1.5, -snappedPosition.y + 1.1), 0),
  ]);
  probeStem.computeLineDistances();
  probe.visible = true;
  probeLabel.hidden = false;
  probeLabel.lastChild.textContent = 'P–01';

  document.querySelector('#probe-status').textContent = `Vertex ${nearestIndex.toLocaleString('en-US')} · snapped to grid`;
  document.querySelector('.probe-symbol').classList.add('is-active');
  for (const axis of ['x', 'y', 'z']) {
    document.querySelector(`#probe-${axis}`).textContent = snappedPosition[axis].toFixed(2);
  }
  updateProbeLabel();
}

function updateProbeLabel() {
  if (!activeProbe) return;
  const projected = activeProbe.position.clone();
  projected.y += 1.2;
  projected.project(camera);
  const visible = projected.z > -1 && projected.z < 1;
  probeLabel.hidden = !visible;
  if (!visible) return;
  const x = (projected.x * 0.5 + 0.5) * container.clientWidth;
  const y = (-projected.y * 0.5 + 0.5) * container.clientHeight;
  probeLabel.style.left = `${Math.max(8, Math.min(container.clientWidth - 54, x))}px`;
  probeLabel.style.top = `${Math.max(35, Math.min(container.clientHeight - 12, y))}px`;
}

function pickTerrain(event) {
  const bounds = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
  pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const [intersection] = raycaster.intersectObject(terrain, false);
  if (intersection) placeProbe(intersection);
}

renderer.domElement.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !event.isPrimary) return;
  pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
});

renderer.domElement.addEventListener('pointerup', (event) => {
  if (!pointerStart || pointerStart.id !== event.pointerId || event.button !== 0) {
    pointerStart = null;
    return;
  }
  const movement = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  pointerStart = null;
  if (movement <= 5) pickTerrain(event);
});

renderer.domElement.addEventListener('pointercancel', () => { pointerStart = null; });
renderer.domElement.addEventListener('contextmenu', (event) => event.preventDefault());

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const { values, errors } = validateInputs();
  showValidation(errors);
  if (errors.length > 0) return;
  rebuildTerrain(values);
});

resetButton.addEventListener('click', () => {
  for (const [key, value] of Object.entries(DEFAULTS)) {
    inputs[key].value = String(value);
    inputs[key].removeAttribute('aria-invalid');
  }
  showValidation([]);
  rebuildTerrain({ ...DEFAULTS });
});

for (const input of Object.values(inputs)) {
  input.addEventListener('input', () => {
    input.removeAttribute('aria-invalid');
    if (!Object.values(inputs).some((field) => field.getAttribute('aria-invalid') === 'true')) showValidation([]);
  });
}

waterToggle.addEventListener('change', () => {
  water.visible = waterToggle.checked;
  waterGrid.visible = waterToggle.checked;
  boundary.visible = waterToggle.checked;
});

wireframeToggle.addEventListener('change', () => {
  terrainWireframe.visible = wireframeToggle.checked;
});

document.querySelector('#reset-camera').addEventListener('click', resetCamera);

function resizeRenderer() {
  const width = Math.max(container.clientWidth, 1);
  const height = Math.max(container.clientHeight, 1);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  if (!hasBeenResized) {
    resetCamera();
    hasBeenResized = true;
  }
}

const resizeObserver = new ResizeObserver(() => {
  const previousAspect = camera.aspect;
  resizeRenderer();
  const nextAspect = camera.aspect;
  if (Math.abs(previousAspect - nextAspect) > 0.35) resetCamera();
});
resizeObserver.observe(container);
window.addEventListener('resize', resizeRenderer);

function animate() {
  controls.update();
  updateProbeLabel();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

rebuildTerrain({ ...DEFAULTS });
resizeRenderer();
requestAnimationFrame(animate);
requestAnimationFrame(() => {
  loadingIndicator.classList.add('is-loaded');
  window.setTimeout(() => { loadingIndicator.hidden = true; }, 450);
});
