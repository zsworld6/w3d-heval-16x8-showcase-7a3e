import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  DEFAULT_POINTS,
  TETRAHEDRA,
  computeBarycenters,
  computeLinks,
  buildExportData,
} from './geometry.js';

const viewport = document.getElementById('viewport');
const periodicToggle = document.getElementById('periodic-toggle');
const showPoints = document.getElementById('show-points');
const showTetrahedra = document.getElementById('show-tetrahedra');
const showDual = document.getElementById('show-dual');
const pointSelect = document.getElementById('point-select');
const coordX = document.getElementById('coord-x');
const coordY = document.getElementById('coord-y');
const coordZ = document.getElementById('coord-z');
const applyButton = document.getElementById('apply-point');
const pointError = document.getElementById('point-error');
const exportButton = document.getElementById('export-json');
const resetButton = document.getElementById('reset');
const modeBadge = document.getElementById('mode-badge');
const statPoints = document.getElementById('stat-points');
const statTetrahedra = document.getElementById('stat-tetrahedra');
const statLinks = document.getElementById('stat-links');
const toast = document.getElementById('toast');

const state = {
  periodic: true,
  points: DEFAULT_POINTS.map((point) => [...point]),
  selected: 0,
  visibility: {
    points: true,
    tetrahedra: true,
    dual: true,
  },
};

state.barycenters = computeBarycenters(state.points, TETRAHEDRA, state.periodic);
state.links = computeLinks(state.barycenters, TETRAHEDRA, state.periodic);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(viewport.clientWidth, viewport.clientHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.domElement.classList.add('scene-canvas');
renderer.domElement.setAttribute('aria-label', 'Interactive 3D unit cube');
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070b14);

const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0.5, 0.5, 0.5);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 1.2;
controls.maxDistance = 14;
controls.screenSpacePanning = true;

scene.add(new THREE.HemisphereLight(0x8899ff, 0x080820, 0.9));
const keyLight = new THREE.DirectionalLight(0xffffff, 1.2);
keyLight.position.set(3, 4, 2);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x66ccff, 0.5);
fillLight.position.set(-2, 1, -3);
scene.add(fillLight);

const pointsGroup = new THREE.Group();
const tetrahedraGroup = new THREE.Group();
const dualGroup = new THREE.Group();
scene.add(pointsGroup, tetrahedraGroup, dualGroup);

const cubeEdges = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
  new THREE.LineBasicMaterial({ color: 0x3b4a6b })
);
cubeEdges.position.set(0.5, 0.5, 0.5);
scene.add(cubeEdges);

const floorGrid = new THREE.GridHelper(1, 10, 0x2a3a5a, 0x1a2540);
floorGrid.position.set(0.5, -0.002, 0.5);
scene.add(floorGrid);

function makeAxisLabel(text, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  context.font = 'bold 44px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = color;
  context.fillText(text, 64, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false })
  );
  sprite.scale.set(0.22, 0.11, 1);
  sprite.renderOrder = 10;
  return sprite;
}

const axisDefinitions = [
  { direction: new THREE.Vector3(1, 0, 0), color: 0xf87171, label: 'X', labelColor: '#f87171' },
  { direction: new THREE.Vector3(0, 1, 0), color: 0x4ade80, label: 'Y', labelColor: '#4ade80' },
  { direction: new THREE.Vector3(0, 0, 1), color: 0x60a5fa, label: 'Z', labelColor: '#60a5fa' },
];

for (const axis of axisDefinitions) {
  const arrow = new THREE.ArrowHelper(axis.direction, new THREE.Vector3(0, 0, 0), 1.18, axis.color, 0.09, 0.055);
  scene.add(arrow);
  const label = makeAxisLabel(axis.label, axis.labelColor);
  label.position.copy(axis.direction).multiplyScalar(1.3);
  scene.add(label);
}

const pointGeometry = new THREE.SphereGeometry(0.035, 24, 16);
const pointMeshes = DEFAULT_POINTS.map((point) => {
  const material = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x0891b2,
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.1,
  });
  const mesh = new THREE.Mesh(pointGeometry, material);
  mesh.position.fromArray(point);
  mesh.renderOrder = 4;
  pointsGroup.add(mesh);
  return mesh;
});

const tetraPalette = [0xf59e0b, 0x14b8a6, 0x8b5cf6, 0xf43f5e, 0x84cc16, 0x38bdf8];
const tetraMeshes = TETRAHEDRA.map((tetrahedron, index) => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  geometry.setIndex([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]);
  const material = new THREE.MeshStandardMaterial({
    color: tetraPalette[index % tetraPalette.length],
    emissive: tetraPalette[index % tetraPalette.length],
    emissiveIntensity: 0.08,
    transparent: true,
    opacity: 0.17,
    side: THREE.DoubleSide,
    depthWrite: false,
    roughness: 0.6,
    metalness: 0,
    flatShading: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 1;
  tetrahedraGroup.add(mesh);
  return mesh;
});

const barycenterGeometry = new THREE.OctahedronGeometry(0.03);
const barycenterMaterial = new THREE.MeshStandardMaterial({
  color: 0xe879f9,
  emissive: 0xd946ef,
  emissiveIntensity: 0.8,
  roughness: 0.3,
  metalness: 0.1,
});
const barycenterMeshes = TETRAHEDRA.map(() => {
  const mesh = new THREE.Mesh(barycenterGeometry, barycenterMaterial);
  mesh.renderOrder = 3;
  dualGroup.add(mesh);
  return mesh;
});

const linkGeometry = new THREE.BufferGeometry();
linkGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(state.links.length * 6), 3));
linkGeometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(state.links.length * 6), 3));
const linkMaterial = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 });
const linkLines = new THREE.LineSegments(linkGeometry, linkMaterial);
linkLines.renderOrder = 2;
dualGroup.add(linkLines);

const internalLinkColor = new THREE.Color(0x67e8f9);
const crossingLinkColor = new THREE.Color(0xfbbf24);

function updatePointMeshes() {
  pointMeshes.forEach((mesh, index) => {
    mesh.position.fromArray(state.points[index]);
    const selected = index === state.selected;
    mesh.scale.setScalar(selected ? 1.4 : 1);
    mesh.material.emissiveIntensity = selected ? 1.1 : 0.35;
  });
}

function updateTetrahedra() {
  tetraMeshes.forEach((mesh, tetIndex) => {
    const attribute = mesh.geometry.getAttribute('position');
    TETRAHEDRA[tetIndex].forEach((pointIndex, vertexIndex) => {
      const point = state.points[pointIndex];
      attribute.setXYZ(vertexIndex, point[0], point[1], point[2]);
    });
    attribute.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingSphere();
  });
}

function updateBarycenterMarkers() {
  barycenterMeshes.forEach((mesh, index) => {
    mesh.position.fromArray(state.barycenters[index]);
  });
}

function updateLinkGeometry() {
  const positionAttribute = linkGeometry.getAttribute('position');
  const colorAttribute = linkGeometry.getAttribute('color');

  state.links.forEach((link, linkIndex) => {
    positionAttribute.setXYZ(linkIndex * 2, link.start[0], link.start[1], link.start[2]);
    positionAttribute.setXYZ(linkIndex * 2 + 1, link.end[0], link.end[1], link.end[2]);
    const color = link.shift.some((component) => component !== 0) ? crossingLinkColor : internalLinkColor;
    colorAttribute.setXYZ(linkIndex * 2, color.r, color.g, color.b);
    colorAttribute.setXYZ(linkIndex * 2 + 1, color.r, color.g, color.b);
  });

  positionAttribute.needsUpdate = true;
  colorAttribute.needsUpdate = true;
  linkGeometry.computeBoundingSphere();
}

function updateStats() {
  statPoints.textContent = String(state.points.length);
  statTetrahedra.textContent = String(TETRAHEDRA.length);
  statLinks.textContent = String(state.links.length);
  modeBadge.textContent = state.periodic ? 'Periodic' : 'Non-periodic';
  modeBadge.classList.toggle('euclidean', !state.periodic);
}

function recompute() {
  state.barycenters = computeBarycenters(state.points, TETRAHEDRA, state.periodic);
  state.links = computeLinks(state.barycenters, TETRAHEDRA, state.periodic);
  updateTetrahedra();
  updateBarycenterMarkers();
  updateLinkGeometry();
  updateStats();
}

function formatCoordinate(value) {
  return String(Number(value.toFixed(6)));
}

function loadSelectedInputs() {
  const point = state.points[state.selected];
  coordX.value = formatCoordinate(point[0]);
  coordY.value = formatCoordinate(point[1]);
  coordZ.value = formatCoordinate(point[2]);
}

function clearError() {
  pointError.textContent = '';
  for (const input of [coordX, coordY, coordZ]) {
    input.removeAttribute('aria-invalid');
  }
}

function setSelectedPoint(index) {
  state.selected = index;
  pointSelect.value = String(index);
  loadSelectedInputs();
  clearError();
  updatePointMeshes();
}

function validateAndApply() {
  const inputs = [coordX, coordY, coordZ];
  const labels = ['X', 'Y', 'Z'];
  const parsed = [];

  for (let index = 0; index < inputs.length; index += 1) {
    const input = inputs[index];
    const raw = input.value.trim();
    const label = labels[index];

    if (raw === '') {
      clearError();
      input.setAttribute('aria-invalid', 'true');
      pointError.textContent = `${label} is required. Enter a number from 0 to 1.`;
      return;
    }

    const value = Number(raw);
    if (!Number.isFinite(value)) {
      clearError();
      input.setAttribute('aria-invalid', 'true');
      pointError.textContent = `${label} must be a finite number from 0 to 1.`;
      return;
    }

    if (value < 0 || value > 1) {
      clearError();
      input.setAttribute('aria-invalid', 'true');
      pointError.textContent = `${label} must be within the unit cube (0 to 1).`;
      return;
    }

    parsed.push(value);
  }

  state.points[state.selected] = parsed;
  clearError();
  updatePointMeshes();
  recompute();
  showToast(`Point P${state.selected} updated.`);
}

function setPeriodic(periodic) {
  state.periodic = periodic;
  periodicToggle.checked = periodic;
  recompute();
}

function setVisibility(key, visible) {
  state.visibility[key] = visible;
  if (key === 'points') {
    pointsGroup.visible = visible;
  } else if (key === 'tetrahedra') {
    tetrahedraGroup.visible = visible;
  } else {
    dualGroup.visible = visible;
  }
}

function syncVisibilityUI() {
  showPoints.checked = state.visibility.points;
  showTetrahedra.checked = state.visibility.tetrahedra;
  showDual.checked = state.visibility.dual;
  pointsGroup.visible = state.visibility.points;
  tetrahedraGroup.visible = state.visibility.tetrahedra;
  dualGroup.visible = state.visibility.dual;
}

function resetWorkbench() {
  state.periodic = true;
  state.points = DEFAULT_POINTS.map((point) => [...point]);
  state.visibility = { points: true, tetrahedra: true, dual: true };
  state.selected = 0;
  periodicToggle.checked = true;
  syncVisibilityUI();
  pointSelect.value = '0';
  loadSelectedInputs();
  clearError();
  updatePointMeshes();
  recompute();
  showToast('Defaults restored. Camera unchanged.');
}

function exportJSON() {
  const data = buildExportData(state);
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'periodic-centroid-cell.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('JSON exported.');
}

let toastTimer = 0;
function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 2400);
}

DEFAULT_POINTS.forEach((point, index) => {
  const option = document.createElement('option');
  option.value = String(index);
  option.textContent = `P${index}`;
  pointSelect.appendChild(option);
});

periodicToggle.addEventListener('change', (event) => setPeriodic(event.target.checked));
showPoints.addEventListener('change', (event) => setVisibility('points', event.target.checked));
showTetrahedra.addEventListener('change', (event) => setVisibility('tetrahedra', event.target.checked));
showDual.addEventListener('change', (event) => setVisibility('dual', event.target.checked));
pointSelect.addEventListener('change', (event) => setSelectedPoint(Number(event.target.value)));
applyButton.addEventListener('click', validateAndApply);
exportButton.addEventListener('click', exportJSON);
resetButton.addEventListener('click', resetWorkbench);

for (const input of [coordX, coordY, coordZ]) {
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      validateAndApply();
    }
  });
}

let cameraFramed = false;
function frameCamera() {
  const aspect = viewport.clientWidth / Math.max(viewport.clientHeight, 1);
  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
  const halfFov = Math.min(verticalFov, horizontalFov) / 2;
  const distance = 1.25 / Math.sin(halfFov);
  const direction = new THREE.Vector3(1, 0.72, 1.12).normalize();
  camera.position.copy(controls.target).addScaledVector(direction, distance);
  camera.lookAt(controls.target);
  controls.update();
}

function handleResize() {
  const width = viewport.clientWidth;
  const height = viewport.clientHeight;
  if (width === 0 || height === 0) {
    return;
  }
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  if (!cameraFramed) {
    frameCamera();
    cameraFramed = true;
  }
}

const resizeObserver = new ResizeObserver(handleResize);
resizeObserver.observe(viewport);

syncVisibilityUI();
setSelectedPoint(0);
recompute();
handleResize();

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

animate();
