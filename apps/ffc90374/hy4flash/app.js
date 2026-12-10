import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  TETRAHEDRA,
  cloneDefaultPoints,
  computeGeometry,
  createExportData,
  validateCoordinateInput,
} from './geometry.js';

const AXIS_COLORS = [0xff6b6b, 0x67e3a1, 0x6aa9ff];
const EDGE_PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
const UP = new THREE.Vector3(0, 1, 0);
const DEFAULT_STATUS = '8 points · 5 cells · 4 links';

const dom = {
  viewport: document.getElementById('viewport'),
  scene: document.getElementById('scene'),
  periodicToggle: document.getElementById('periodicToggle'),
  modePill: document.getElementById('modePill'),
  modeDescription: document.getElementById('modeDescription'),
  legendTitle: document.getElementById('legendTitle'),
  legendDescription: document.getElementById('legendDescription'),
  pointsVisible: document.getElementById('pointsVisible'),
  tetraVisible: document.getElementById('tetraVisible'),
  linksVisible: document.getElementById('linksVisible'),
  pointSelect: document.getElementById('pointSelect'),
  coordInputs: [
    document.getElementById('coordX'),
    document.getElementById('coordY'),
    document.getElementById('coordZ'),
  ],
  coordError: document.getElementById('coordError'),
  applyButton: document.getElementById('applyButton'),
  exportButton: document.getElementById('exportButton'),
  resetButton: document.getElementById('resetButton'),
  sceneStatus: document.getElementById('sceneStatus'),
};

const state = {
  points: cloneDefaultPoints(),
  periodic: true,
  showPoints: true,
  showTetrahedra: true,
  showLinks: true,
  selectedPoint: 0,
  geometry: null,
};

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 100);
camera.position.set(2.15, 1.72, 2.4);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
dom.scene.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0.5, 0.5, 0.5);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.minDistance = 1.1;
controls.maxDistance = 6;
controls.update();

scene.add(new THREE.AmbientLight(0xbcd5e0, 1.15));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
keyLight.position.set(2.4, 3.2, 3.4);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x77b9ff, 0.75);
fillLight.position.set(-2, -1, -2.5);
scene.add(fillLight);

function makeTextSprite(text, color, width = 0.17, height = 0.085) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.font = '700 78px ui-monospace, Menlo, Consolas, monospace';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineWidth = 14;
  context.strokeStyle = 'rgba(4, 10, 16, 0.94)';
  context.strokeText(text, 128, 66);
  context.fillStyle = color;
  context.fillText(text, 128, 66);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(width, height, 1);
  sprite.renderOrder = 20;
  return sprite;
}

function buildReferenceFrame() {
  const cubeEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
    new THREE.LineBasicMaterial({ color: 0x34536a, transparent: true, opacity: 0.8 }),
  );
  cubeEdges.position.set(0.5, 0.5, 0.5);
  scene.add(cubeEdges);

  const grid = new THREE.GridHelper(1, 4, 0x31536a, 0x1b3143);
  grid.position.set(0.5, 0.001, 0.5);
  grid.material.transparent = true;
  grid.material.opacity = 0.42;
  scene.add(grid);

  const origin = new THREE.Mesh(
    new THREE.SphereGeometry(0.012, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xdceaf0 }),
  );
  origin.position.set(0, 0, 0);
  scene.add(origin);

  const axisVectors = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1),
  ];
  const axisNames = ['X', 'Y', 'Z'];

  axisVectors.forEach((axis, index) => {
    const color = AXIS_COLORS[index];
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), axis.clone().multiplyScalar(1.13)]),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 }),
    );
    scene.add(line);

    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.032, 0.085, 14),
      new THREE.MeshBasicMaterial({ color }),
    );
    arrow.position.copy(axis).multiplyScalar(1.16);
    arrow.quaternion.setFromUnitVectors(UP, axis);
    scene.add(arrow);

    const label = makeTextSprite(axisNames[index], `#${color.toString(16).padStart(6, '0')}`, 0.15, 0.075);
    label.position.copy(axis).multiplyScalar(1.29);
    scene.add(label);
  });
}

buildReferenceFrame();

const pointsGroup = new THREE.Group();
const tetrahedraGroup = new THREE.Group();
const linksGroup = new THREE.Group();
scene.add(tetrahedraGroup, linksGroup, pointsGroup);

const pointMaterials = [];
const pointMeshes = [];
const pointLabels = [];
const selectionRing = new THREE.Mesh(
  new THREE.TorusGeometry(0.067, 0.005, 8, 40),
  new THREE.MeshBasicMaterial({ color: 0xffb45c, transparent: true, opacity: 0.95, depthTest: false }),
);
selectionRing.renderOrder = 8;
pointsGroup.add(selectionRing);

state.points.forEach((_, index) => {
  const material = new THREE.MeshStandardMaterial({
    color: 0x59d9c4,
    emissive: 0x0c5e54,
    roughness: 0.28,
    metalness: 0.12,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.036, 24, 16), material);
  pointMaterials.push(material);
  pointMeshes.push(mesh);
  pointsGroup.add(mesh);

  const label = makeTextSprite(`P${index}`, '#d6f4ef', 0.15, 0.075);
  pointLabels.push(label);
  pointsGroup.add(label);
});

const tetraMeshes = [];
const tetraEdges = [];
const barycenterMeshes = [];

TETRAHEDRA.forEach((tetrahedron) => {
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(12), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setIndex([0, 1, 2, 0, 1, 3, 0, 2, 3, 1, 2, 3]);

  const color = new THREE.Color(tetrahedron.color);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshPhysicalMaterial({
      color,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
      roughness: 0.4,
      metalness: 0.02,
      clearcoat: 0.35,
    }),
  );
  tetraMeshes.push(mesh);
  tetrahedraGroup.add(mesh);

  const edgeGeometry = new THREE.BufferGeometry();
  const edgePosition = new THREE.BufferAttribute(new Float32Array(36), 3);
  edgePosition.setUsage(THREE.DynamicDrawUsage);
  edgeGeometry.setAttribute('position', edgePosition);
  const edges = new THREE.LineSegments(
    edgeGeometry,
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 }),
  );
  tetraEdges.push(edges);
  tetrahedraGroup.add(edges);

  const barycenter = new THREE.Mesh(
    new THREE.SphereGeometry(0.02, 18, 12),
    new THREE.MeshBasicMaterial({ color: 0xf2fbff }),
  );
  barycenterMeshes.push(barycenter);
  tetrahedraGroup.add(barycenter);
});

const linkMeshes = [];
const linkEndMarkers = [];
const linkGeometry = new THREE.CylinderGeometry(0.009, 0.009, 1, 10, 1, false);
const linkMaterial = new THREE.MeshBasicMaterial({
  color: 0x62b6ff,
  transparent: true,
  opacity: 0.92,
  depthWrite: false,
});
const endMarkerGeometry = new THREE.SphereGeometry(0.014, 12, 8);
const endMarkerMaterial = new THREE.MeshBasicMaterial({ color: 0x9ad0ff });

for (let index = 0; index < 4; index += 1) {
  const link = new THREE.Mesh(linkGeometry, linkMaterial);
  linkMeshes.push(link);
  linksGroup.add(link);

  const endMarker = new THREE.Mesh(endMarkerGeometry, endMarkerMaterial);
  linkEndMarkers.push(endMarker);
  linksGroup.add(endMarker);
}

function formatCoordinate(value) {
  return value.toFixed(3);
}

function updatePointOptions() {
  for (const option of dom.pointSelect.options) {
    const index = Number(option.value);
    const [x, y, z] = state.points[index];
    option.textContent = `P${index}  ·  ${formatCoordinate(x)}, ${formatCoordinate(y)}, ${formatCoordinate(z)}`;
  }
}

function syncPointInputs() {
  state.points[state.selectedPoint].forEach((value, axis) => {
    dom.coordInputs[axis].value = formatCoordinate(value);
  });
  dom.pointSelect.value = String(state.selectedPoint);
}

function updateSelectionAppearance() {
  state.points.forEach((point, index) => {
    const isSelected = index === state.selectedPoint;
    pointMaterials[index].color.set(isSelected ? 0xffb45c : 0x59d9c4);
    pointMaterials[index].emissive.set(isSelected ? 0x7a4000 : 0x0c5e54);
    pointMeshes[index].scale.setScalar(isSelected ? 1.35 : 1);
    pointLabels[index].material.opacity = isSelected ? 1 : 0.72;
  });
  selectionRing.position.set(...state.points[state.selectedPoint]);
}

function updateModeUI() {
  dom.modePill.textContent = state.periodic ? 'PERIODIC' : 'DIRECT';
  dom.modePill.classList.toggle('direct', !state.periodic);
  dom.modeDescription.textContent = state.periodic
    ? 'Minimum-image barycenters and dual links'
    : 'Direct Euclidean barycenters and links';
  dom.legendTitle.textContent = state.periodic ? 'Periodic readout' : 'Direct readout';
  dom.legendDescription.textContent = state.periodic
    ? 'Barycenters are wrapped around each cell’s anchor vertex; dual links take the shortest periodic route.'
    : 'Barycenters are ordinary averages of the four vertices; dual links connect them directly inside the cube.';
}

function applyVisibility() {
  pointsGroup.visible = state.showPoints;
  tetrahedraGroup.visible = state.showTetrahedra;
  linksGroup.visible = state.showLinks;
}

function updateScene() {
  state.points.forEach((point, index) => {
    pointMeshes[index].position.set(...point);
    pointLabels[index].position.set(point[0], point[1] + 0.078, point[2]);
  });

  state.geometry.tetrahedra.forEach((tetrahedron, index) => {
    const positionAttribute = tetraMeshes[index].geometry.getAttribute('position');
    const edgeAttribute = tetraEdges[index].geometry.getAttribute('position');

    tetrahedron.vertexPositions.forEach((vertex, vertexIndex) => {
      positionAttribute.setXYZ(vertexIndex, vertex[0], vertex[1], vertex[2]);
    });
    positionAttribute.needsUpdate = true;
    tetraMeshes[index].geometry.computeVertexNormals();
    tetraMeshes[index].geometry.computeBoundingSphere();

    EDGE_PAIRS.forEach(([first, second], edgeIndex) => {
      edgeAttribute.setXYZ(edgeIndex * 2, ...tetrahedron.vertexPositions[first]);
      edgeAttribute.setXYZ(edgeIndex * 2 + 1, ...tetrahedron.vertexPositions[second]);
    });
    edgeAttribute.needsUpdate = true;
    tetraEdges[index].geometry.computeBoundingSphere();

    barycenterMeshes[index].position.set(...tetrahedron.barycenter);
  });

  state.geometry.links.forEach((link, index) => {
    const start = new THREE.Vector3(...link.start);
    const end = new THREE.Vector3(...link.end);
    const direction = end.clone().sub(start);
    const length = direction.length();
    const linkMesh = linkMeshes[index];
    const endMarker = linkEndMarkers[index];

    if (length < 1e-6) {
      linkMesh.visible = false;
      endMarker.visible = false;
      return;
    }

    linkMesh.visible = true;
    linkMesh.position.copy(start).addScaledVector(direction, 0.5);
    linkMesh.quaternion.setFromUnitVectors(UP, direction.normalize());
    linkMesh.scale.set(1, length, 1);

    endMarker.position.copy(end);
    endMarker.visible = state.periodic;
  });

  updateSelectionAppearance();
  applyVisibility();
}

function recompute() {
  state.geometry = computeGeometry(state.points, state.periodic);
  updatePointOptions();
  updateScene();
}

function showCoordinateError(message, invalidAxis) {
  dom.coordError.textContent = message;
  dom.coordError.hidden = false;
  dom.coordInputs.forEach((input, axis) => {
    const isInvalid = invalidAxis === undefined || axis === invalidAxis;
    input.classList.toggle('invalid', isInvalid);
    input.setAttribute('aria-invalid', String(isInvalid));
  });
}

function clearCoordinateError() {
  dom.coordError.textContent = '';
  dom.coordError.hidden = true;
  dom.coordInputs.forEach((input) => {
    input.classList.remove('invalid');
    input.setAttribute('aria-invalid', 'false');
  });
}

function syncControlsFromState() {
  dom.periodicToggle.checked = state.periodic;
  dom.pointsVisible.checked = state.showPoints;
  dom.tetraVisible.checked = state.showTetrahedra;
  dom.linksVisible.checked = state.showLinks;
  dom.pointSelect.value = String(state.selectedPoint);
  syncPointInputs();
  updateModeUI();
}

function applyCoordinates() {
  const validation = validateCoordinateInput(dom.coordInputs.map((input) => input.value));
  if (!validation.ok) {
    showCoordinateError(validation.error, validation.axis);
    return;
  }

  clearCoordinateError();
  state.points[state.selectedPoint] = validation.value;
  recompute();
  syncPointInputs();
}

function exportJSON() {
  const payload = JSON.stringify(createExportData(state.points, state.periodic), null, 2);
  const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `centroid-cells-${state.periodic ? 'periodic' : 'direct'}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);

  dom.sceneStatus.textContent = 'Exported JSON snapshot';
  window.setTimeout(() => {
    dom.sceneStatus.textContent = DEFAULT_STATUS;
  }, 1800);
}

function resetWorkbench() {
  state.points = cloneDefaultPoints();
  state.periodic = true;
  state.showPoints = true;
  state.showTetrahedra = true;
  state.showLinks = true;
  state.selectedPoint = 0;
  clearCoordinateError();
  syncControlsFromState();
  recompute();
}

for (let index = 0; index < state.points.length; index += 1) {
  const option = document.createElement('option');
  option.value = String(index);
  dom.pointSelect.appendChild(option);
}

dom.periodicToggle.addEventListener('change', () => {
  state.periodic = dom.periodicToggle.checked;
  updateModeUI();
  recompute();
});

dom.pointsVisible.addEventListener('change', () => {
  state.showPoints = dom.pointsVisible.checked;
  applyVisibility();
});

dom.tetraVisible.addEventListener('change', () => {
  state.showTetrahedra = dom.tetraVisible.checked;
  applyVisibility();
});

dom.linksVisible.addEventListener('change', () => {
  state.showLinks = dom.linksVisible.checked;
  applyVisibility();
});

dom.pointSelect.addEventListener('change', () => {
  state.selectedPoint = Number(dom.pointSelect.value);
  clearCoordinateError();
  syncPointInputs();
  updateSelectionAppearance();
});

dom.applyButton.addEventListener('click', applyCoordinates);
dom.coordInputs.forEach((input) => {
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') applyCoordinates();
  });
});
dom.exportButton.addEventListener('click', exportJSON);
dom.resetButton.addEventListener('click', resetWorkbench);

function resizeRenderer() {
  const width = dom.viewport.clientWidth;
  const height = dom.viewport.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

new ResizeObserver(resizeRenderer).observe(dom.viewport);
window.addEventListener('resize', resizeRenderer);

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  controls.update();
  selectionRing.quaternion.copy(camera.quaternion);
  const pulse = 1 + Math.sin(clock.getElapsedTime() * 2.4) * 0.07;
  selectionRing.scale.setScalar(pulse);
  renderer.render(scene, camera);
}

syncControlsFromState();
recompute();
resizeRenderer();
animate();
