import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const DEFAULT_POINTS = [
  [0.12, 0.5, 0.5],
  [0.88, 0.5, 0.5],
  [0.65, 0.848, 0.627],
  [0.575, 0.564, 0.864],
  [0.425, 0.216, 0.738],
  [0.35, 0.152, 0.373],
  [0.425, 0.436, 0.136],
  [0.575, 0.784, 0.262],
];

const DEFAULT_TETRAHEDRA = [
  [3, 0, 1, 2],
  [1, 0, 3, 4],
  [0, 1, 4, 5],
  [6, 0, 1, 5],
  [0, 1, 6, 7],
  [1, 0, 7, 2],
];

const TETRAHEDRA = DEFAULT_TETRAHEDRA.map((vertices, index) => ({
  id: `T${index}`,
  vertices,
}));

const TETRA_FACES = [
  [0, 1, 2],
  [0, 3, 1],
  [0, 2, 3],
  [1, 3, 2],
];

const TETRA_EDGES = [
  [0, 1],
  [0, 2],
  [0, 3],
  [1, 2],
  [1, 3],
  [2, 3],
];

const TETRA_COLORS = [0xffc178, 0xffb666, 0xffcc8c, 0xffad61, 0xffc57e, 0xffb970];
const POINT_RADIUS = 0.036;
const BARYCENTER_RADIUS = 0.027;
const LINK_RADIUS = 0.0085;
const UNIT_CENTER = new THREE.Vector3(0.5, 0.5, 0.5);
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const NUMERIC_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

const state = {
  periodic: true,
  selectedPoint: 0,
  points: DEFAULT_POINTS.map((position) => new THREE.Vector3(...position)),
  visibility: {
    points: true,
    tetrahedra: true,
    dualLinks: true,
  },
  barycenters: [],
  links: [],
};

const DUAL_PAIRS = [];

for (let first = 0; first < TETRAHEDRA.length; first += 1) {
  for (let second = first + 1; second < TETRAHEDRA.length; second += 1) {
    const secondVertices = new Set(TETRAHEDRA[second].vertices);
    const sharedFace = TETRAHEDRA[first].vertices
      .filter((vertex) => secondVertices.has(vertex))
      .sort((left, right) => left - right);

    if (sharedFace.length === 3) {
      DUAL_PAIRS.push({
        id: `L${DUAL_PAIRS.length}`,
        fromIndex: first,
        toIndex: second,
        sharedFace,
      });
    }
  }
}

function wrapComponent(delta) {
  const wrapped = delta - Math.round(delta);
  return wrapped === 0 ? 0 : wrapped;
}

function computePeriodicBarycenter(tetrahedron) {
  const anchor = state.points[tetrahedron.vertices[0]];
  const offsetSum = new THREE.Vector3();

  for (let index = 1; index < 4; index += 1) {
    const vertex = state.points[tetrahedron.vertices[index]];
    offsetSum.x += wrapComponent(vertex.x - anchor.x);
    offsetSum.y += wrapComponent(vertex.y - anchor.y);
    offsetSum.z += wrapComponent(vertex.z - anchor.z);
  }

  return new THREE.Vector3(
    anchor.x + offsetSum.x * 0.25,
    anchor.y + offsetSum.y * 0.25,
    anchor.z + offsetSum.z * 0.25,
  );
}

function computeDirectBarycenter(tetrahedron) {
  const sum = new THREE.Vector3();

  for (const vertexIndex of tetrahedron.vertices) {
    sum.add(state.points[vertexIndex]);
  }

  return sum.multiplyScalar(0.25);
}

function recomputeDerivedData() {
  state.barycenters = TETRAHEDRA.map((tetrahedron) => (
    state.periodic
      ? computePeriodicBarycenter(tetrahedron)
      : computeDirectBarycenter(tetrahedron)
  ));

  state.links = DUAL_PAIRS.map((pair) => {
    const start = state.barycenters[pair.fromIndex].clone();
    const delta = state.barycenters[pair.toIndex].clone().sub(start);

    if (state.periodic) {
      delta.set(
        wrapComponent(delta.x),
        wrapComponent(delta.y),
        wrapComponent(delta.z),
      );
    }

    return {
      id: pair.id,
      fromIndex: pair.fromIndex,
      toIndex: pair.toIndex,
      sharedFace: pair.sharedFace,
      start,
      end: start.clone().add(delta),
    };
  });
}

function toScene(vector) {
  return vector.clone().sub(UNIT_CENTER);
}

function formatInputValue(value) {
  const trimmed = value.toFixed(6).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  const decimals = trimmed.includes('.') ? trimmed.split('.')[1].length : 0;
  return decimals < 3 ? value.toFixed(3) : trimmed;
}

function formatPointLabel(index) {
  const point = state.points[index];
  return `P${index} · (${point.x.toFixed(3)}, ${point.y.toFixed(3)}, ${point.z.toFixed(3)})`;
}

function createGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.24, 'rgba(255, 255, 255, 0.62)');
  gradient.addColorStop(0.58, 'rgba(255, 255, 255, 0.16)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const dom = {
  periodicToggle: document.getElementById('periodic-toggle'),
  showPoints: document.getElementById('show-points'),
  showTetrahedra: document.getElementById('show-tetrahedra'),
  showDualLinks: document.getElementById('show-dual-links'),
  modeBadge: document.getElementById('mode-badge'),
  modeBadgeText: document.getElementById('mode-badge-text'),
  modeDescription: document.getElementById('mode-description'),
  modeReadoutLabel: document.getElementById('mode-readout-label'),
  modeFormula: document.getElementById('mode-formula'),
  visibleLayerCount: document.getElementById('visible-layer-count'),
  topCounts: document.getElementById('top-counts'),
  viewportMode: document.getElementById('viewport-mode'),
  viewportModePill: document.getElementById('viewport-mode-pill'),
  statMode: document.getElementById('stat-mode'),
  pointSelect: document.getElementById('point-select'),
  pointIncidence: document.getElementById('point-incidence'),
  pointForm: document.getElementById('point-form'),
  coordX: document.getElementById('coord-x'),
  coordY: document.getElementById('coord-y'),
  coordZ: document.getElementById('coord-z'),
  formError: document.getElementById('form-error'),
  formStatus: document.getElementById('form-status'),
  exportBtn: document.getElementById('export-btn'),
  resetBtn: document.getElementById('reset-btn'),
  toast: document.getElementById('toast'),
};

const viewport = document.getElementById('viewport');
const canvasHost = document.getElementById('canvas-host');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 80);
camera.position.set(2.05, 1.68, 2.38);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.domElement.setAttribute('aria-label', 'Interactive 3D unit cube with tetrahedra, barycenters, and dual links');
canvasHost.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.className = 'label-layer';
viewport.appendChild(labelRenderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 1.45;
controls.maxDistance = 8.5;
controls.rotateSpeed = 0.72;
controls.zoomSpeed = 0.82;
controls.panSpeed = 0.78;
controls.screenSpacePanning = true;
controls.update();

const glowTexture = createGlowTexture();

const hemiLight = new THREE.HemisphereLight(0xb2ceff, 0x0a1018, 0.95);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xffffff, 2.05);
keyLight.position.set(3.5, 4.5, 3.2);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x7f9dff, 0.82);
fillLight.position.set(-4, 1.2, -2.8);
scene.add(fillLight);

const warmLight = new THREE.PointLight(0xffbf7d, 10, 10, 2);
warmLight.position.set(1.2, 1.6, -1.8);
scene.add(warmLight);

const glowPool = new THREE.Mesh(
  new THREE.PlaneGeometry(3.3, 3.3),
  new THREE.MeshBasicMaterial({
    map: glowTexture,
    color: 0x2d6ca3,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  }),
);
glowPool.rotation.x = -Math.PI / 2;
glowPool.position.y = -0.56;
glowPool.renderOrder = -2;
scene.add(glowPool);

const groundGrid = new THREE.GridHelper(5.2, 26, 0x456a92, 0x21354d);
groundGrid.position.y = -0.555;
groundGrid.material.transparent = true;
groundGrid.material.opacity = 0.23;
groundGrid.material.depthWrite = false;
groundGrid.renderOrder = -1;
scene.add(groundGrid);

const cellGroup = new THREE.Group();
cellGroup.name = 'unit-cell';
scene.add(cellGroup);

const cubeGlass = new THREE.Mesh(
  new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshBasicMaterial({
    color: 0x5f9fe6,
    transparent: true,
    opacity: 0.022,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
);
cubeGlass.renderOrder = 0;
cellGroup.add(cubeGlass);

const cubeEdges = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
  new THREE.LineBasicMaterial({
    color: 0x84b4e4,
    transparent: true,
    opacity: 0.64,
    depthWrite: false,
  }),
);
cubeEdges.renderOrder = 1;
cellGroup.add(cubeEdges);

const axisOrigin = new THREE.Vector3(-0.5, -0.5, -0.5);
const axisShaftGeometry = new THREE.CylinderGeometry(1, 1, 1, 8);
const axisConeGeometry = new THREE.ConeGeometry(1, 1, 12);
const axisShaftLength = 1.06;
const axisConeLength = 0.085;
const axisDefinitions = [
  { name: 'X', direction: new THREE.Vector3(1, 0, 0), color: 0xff7c85 },
  { name: 'Y', direction: new THREE.Vector3(0, 1, 0), color: 0x75e5b1 },
  { name: 'Z', direction: new THREE.Vector3(0, 0, 1), color: 0x70aaff },
];

for (const axis of axisDefinitions) {
  const material = new THREE.MeshBasicMaterial({
    color: axis.color,
    transparent: true,
    opacity: 0.9,
  });

  const shaft = new THREE.Mesh(axisShaftGeometry, material);
  shaft.position.copy(axisOrigin).addScaledVector(axis.direction, axisShaftLength / 2);
  shaft.quaternion.setFromUnitVectors(WORLD_UP, axis.direction);
  shaft.scale.set(0.0065, axisShaftLength, 0.0065);
  cellGroup.add(shaft);

  const cone = new THREE.Mesh(axisConeGeometry, material);
  cone.position.copy(axisOrigin).addScaledVector(axis.direction, axisShaftLength + axisConeLength / 2);
  cone.quaternion.setFromUnitVectors(WORLD_UP, axis.direction);
  cone.scale.set(0.022, axisConeLength, 0.022);
  cellGroup.add(cone);

  const labelElement = document.createElement('div');
  labelElement.className = `axis-label axis-${axis.name.toLowerCase()}`;
  labelElement.textContent = axis.name;
  labelElement.setAttribute('aria-hidden', 'true');
  const label = new CSS2DObject(labelElement);
  label.position.copy(axisOrigin).addScaledVector(axis.direction, 1.2);
  scene.add(label);
}

const originMarker = new THREE.Mesh(
  new THREE.SphereGeometry(0.014, 12, 8),
  new THREE.MeshBasicMaterial({ color: 0xb8d3f2 }),
);
originMarker.position.copy(axisOrigin);
cellGroup.add(originMarker);

const pointsGroup = new THREE.Group();
pointsGroup.name = 'points';
scene.add(pointsGroup);

const pointGeometry = new THREE.SphereGeometry(POINT_RADIUS, 24, 18);
const pointBaseMaterial = new THREE.MeshStandardMaterial({
  color: 0x59d6ff,
  emissive: 0x0e7bab,
  emissiveIntensity: 1.25,
  roughness: 0.22,
  metalness: 0.08,
});
const pointSelectedMaterial = new THREE.MeshStandardMaterial({
  color: 0xd3f8ff,
  emissive: 0x4bcfff,
  emissiveIntensity: 1.7,
  roughness: 0.16,
  metalness: 0.05,
});

const pointMeshes = state.points.map((point, index) => {
  const mesh = new THREE.Mesh(
    pointGeometry,
    index === state.selectedPoint ? pointSelectedMaterial : pointBaseMaterial,
  );
  mesh.position.copy(toScene(point));
  mesh.renderOrder = 6;
  mesh.userData.pointIndex = index;
  pointsGroup.add(mesh);
  return mesh;
});

const selectionHalo = new THREE.Sprite(
  new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0x6fe3ff,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  }),
);
selectionHalo.scale.setScalar(0.2);
selectionHalo.renderOrder = 8;
pointsGroup.add(selectionHalo);

const pointTagElement = document.createElement('div');
pointTagElement.className = 'point-tag';
pointTagElement.textContent = 'P0';
pointTagElement.setAttribute('aria-hidden', 'true');
const pointTag = new CSS2DObject(pointTagElement);
scene.add(pointTag);

const tetraGroup = new THREE.Group();
tetraGroup.name = 'tetrahedra';
scene.add(tetraGroup);

const tetraEdgeMaterial = new THREE.LineBasicMaterial({
  color: 0xffd4a2,
  transparent: true,
  opacity: 0.4,
  depthWrite: false,
});

const tetraObjects = TETRAHEDRA.map((_, index) => {
  const color = TETRA_COLORS[index % TETRA_COLORS.length];
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(36);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.14,
      transparent: true,
      opacity: 0.17,
      roughness: 0.48,
      metalness: 0.04,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  mesh.renderOrder = 2;

  const edgeGeometry = new THREE.BufferGeometry();
  const edgePositions = new Float32Array(36);
  edgeGeometry.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3));
  const edges = new THREE.LineSegments(edgeGeometry, tetraEdgeMaterial);
  edges.renderOrder = 3;

  tetraGroup.add(mesh, edges);

  return {
    mesh,
    edges,
    positions,
    edgePositions,
  };
});

const barycentersGroup = new THREE.Group();
barycentersGroup.name = 'barycenters';
scene.add(barycentersGroup);

const barycenterGeometry = new THREE.SphereGeometry(BARYCENTER_RADIUS, 20, 14);
const barycenterMaterial = new THREE.MeshStandardMaterial({
  color: 0xff93bf,
  emissive: 0xd44687,
  emissiveIntensity: 1.55,
  roughness: 0.22,
  metalness: 0.06,
});

const barycenterMeshes = TETRAHEDRA.map(() => {
  const mesh = new THREE.Mesh(barycenterGeometry, barycenterMaterial);
  mesh.renderOrder = 6;

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xff78b0,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    }),
  );
  glow.scale.setScalar(0.11);
  glow.renderOrder = 5;
  mesh.add(glow);

  barycentersGroup.add(mesh);
  return mesh;
});

const linksGroup = new THREE.Group();
linksGroup.name = 'dual-links';
scene.add(linksGroup);

const linkGeometry = new THREE.CylinderGeometry(1, 1, 1, 8, 1, false);
const linkMaterial = new THREE.MeshStandardMaterial({
  color: 0xc7a6ff,
  emissive: 0x7b4fd0,
  emissiveIntensity: 1.1,
  roughness: 0.28,
  metalness: 0.08,
});

const linkMeshes = DUAL_PAIRS.map(() => {
  const mesh = new THREE.Mesh(linkGeometry, linkMaterial);
  mesh.renderOrder = 4;
  linksGroup.add(mesh);
  return mesh;
});

const scratchA = new THREE.Vector3();
const scratchB = new THREE.Vector3();
const scratchC = new THREE.Vector3();
const scratchNormal = new THREE.Vector3();
const scratchCentroid = new THREE.Vector3();
const scratchFaceCenter = new THREE.Vector3();
const scratchLinkStart = new THREE.Vector3();
const scratchLinkEnd = new THREE.Vector3();
const scratchLinkDirection = new THREE.Vector3();
const pointTagOffset = new THREE.Vector3(0, 0.115, 0);

function updatePointSpheres() {
  state.points.forEach((point, index) => {
    pointMeshes[index].position.copy(toScene(point));
  });
  syncSelectionVisual();
}

function syncSelectionVisual() {
  const selected = state.selectedPoint;
  pointMeshes.forEach((mesh, index) => {
    const isSelected = index === selected;
    mesh.material = isSelected ? pointSelectedMaterial : pointBaseMaterial;
    mesh.scale.setScalar(isSelected ? 1.16 : 1);
  });

  const selectedScenePosition = toScene(state.points[selected]);
  selectionHalo.position.copy(selectedScenePosition);
  pointTag.position.copy(selectedScenePosition).add(pointTagOffset);
  pointTagElement.textContent = `P${selected}`;
  pointTag.visible = state.visibility.points;
}

function updateTetrahedraGeometry() {
  TETRAHEDRA.forEach((tetrahedron, tetrahedronIndex) => {
    const vertices = tetrahedron.vertices.map((vertexIndex) => toScene(state.points[vertexIndex]));
    scratchCentroid.set(0, 0, 0);

    for (const vertex of vertices) {
      scratchCentroid.add(vertex);
    }
    scratchCentroid.multiplyScalar(0.25);

    const positions = tetraObjects[tetrahedronIndex].positions;
    let positionOffset = 0;

    for (const [indexA, indexB, indexC] of TETRA_FACES) {
      const vertexA = vertices[indexA];
      let vertexB = vertices[indexB];
      let vertexC = vertices[indexC];

      scratchA.subVectors(vertexB, vertexA);
      scratchB.subVectors(vertexC, vertexA);
      scratchNormal.crossVectors(scratchA, scratchB);
      scratchFaceCenter.copy(vertexA).add(vertexB).add(vertexC).multiplyScalar(1 / 3);
      scratchFaceCenter.sub(scratchCentroid);

      if (scratchNormal.dot(scratchFaceCenter) < 0) {
        const swap = vertexB;
        vertexB = vertexC;
        vertexC = swap;
      }

      positions[positionOffset] = vertexA.x;
      positions[positionOffset + 1] = vertexA.y;
      positions[positionOffset + 2] = vertexA.z;
      positions[positionOffset + 3] = vertexB.x;
      positions[positionOffset + 4] = vertexB.y;
      positions[positionOffset + 5] = vertexB.z;
      positions[positionOffset + 6] = vertexC.x;
      positions[positionOffset + 7] = vertexC.y;
      positions[positionOffset + 8] = vertexC.z;
      positionOffset += 9;
    }

    const mesh = tetraObjects[tetrahedronIndex].mesh;
    mesh.geometry.attributes.position.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingSphere();

    const edgePositions = tetraObjects[tetrahedronIndex].edgePositions;
    let edgeOffset = 0;

    for (const [indexA, indexB] of TETRA_EDGES) {
      const vertexA = vertices[indexA];
      const vertexB = vertices[indexB];
      edgePositions[edgeOffset] = vertexA.x;
      edgePositions[edgeOffset + 1] = vertexA.y;
      edgePositions[edgeOffset + 2] = vertexA.z;
      edgePositions[edgeOffset + 3] = vertexB.x;
      edgePositions[edgeOffset + 4] = vertexB.y;
      edgePositions[edgeOffset + 5] = vertexB.z;
      edgeOffset += 6;
    }

    const edges = tetraObjects[tetrahedronIndex].edges;
    edges.geometry.attributes.position.needsUpdate = true;
    edges.geometry.computeBoundingSphere();
  });
}

function updateBarycenterMarkers() {
  state.barycenters.forEach((barycenter, index) => {
    barycenterMeshes[index].position.copy(toScene(barycenter));
  });
}

function updateDualLinks() {
  state.links.forEach((link, index) => {
    const mesh = linkMeshes[index];
    scratchLinkStart.copy(toScene(link.start));
    scratchLinkEnd.copy(toScene(link.end));
    scratchLinkDirection.subVectors(scratchLinkEnd, scratchLinkStart);
    const length = scratchLinkDirection.length();

    if (length < 1e-5) {
      mesh.visible = false;
      return;
    }

    mesh.visible = true;
    mesh.position.copy(scratchLinkStart).add(scratchLinkEnd).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(WORLD_UP, scratchLinkDirection.normalize());
    mesh.scale.set(LINK_RADIUS, length, LINK_RADIUS);
  });
}

function updateAllGeometry() {
  updatePointSpheres();
  updateTetrahedraGeometry();
  updateBarycenterMarkers();
  updateDualLinks();
}

function updateModeInterface() {
  const periodic = state.periodic;
  dom.periodicToggle.checked = periodic;
  dom.modeBadge.classList.toggle('is-direct', !periodic);
  dom.viewportModePill.classList.toggle('is-direct', !periodic);
  dom.modeBadgeText.textContent = periodic ? 'Periodic' : 'Non-periodic';
  dom.modeDescription.textContent = periodic
    ? 'Minimum-image barycenters and unwrapped dual links.'
    : 'Direct Euclidean barycenters and direct face-sharing links.';
  dom.modeReadoutLabel.textContent = periodic ? 'Anchor + minimum image' : 'Direct Euclidean';
  dom.modeFormula.textContent = periodic
    ? 'p\u2080 + \u00bc\u03a3 wrap(p\u1d62 \u2212 p\u2080)'
    : '\u00bc\u03a3 p\u1d62';
  dom.viewportMode.textContent = periodic ? 'Periodic cell' : 'Direct cell';
  dom.statMode.textContent = periodic ? 'Minimum image' : 'Direct';
}

function updateVisibilityInterface() {
  const visibleCount = Object.values(state.visibility).filter(Boolean).length;
  dom.visibleLayerCount.textContent = `${visibleCount} visible`;
}

function applyVisibility() {
  pointsGroup.visible = state.visibility.points;
  tetraGroup.visible = state.visibility.tetrahedra;
  barycentersGroup.visible = state.visibility.dualLinks;
  linksGroup.visible = state.visibility.dualLinks;
  pointTag.visible = state.visibility.points;
  updateVisibilityInterface();
}

function populatePointSelect() {
  dom.pointSelect.textContent = '';
  state.points.forEach((_, index) => {
    const option = document.createElement('option');
    option.value = String(index);
    option.textContent = formatPointLabel(index);
    dom.pointSelect.appendChild(option);
  });
  dom.pointSelect.value = String(state.selectedPoint);
}

function updatePointOption(index) {
  const option = dom.pointSelect.options[index];
  if (option) {
    option.textContent = formatPointLabel(index);
  }
}

function getIncidentTetrahedronCount(pointIndex) {
  return TETRAHEDRA.filter((tetrahedron) => tetrahedron.vertices.includes(pointIndex)).length;
}

function updatePointIncidence() {
  const count = getIncidentTetrahedronCount(state.selectedPoint);
  dom.pointIncidence.textContent = `${count} tetrahedr${count === 1 ? 'on' : 'a'}`;
}

function syncCoordinateInputs() {
  const point = state.points[state.selectedPoint];
  dom.coordX.value = formatInputValue(point.x);
  dom.coordY.value = formatInputValue(point.y);
  dom.coordZ.value = formatInputValue(point.z);
}

function clearFormError() {
  dom.formError.hidden = true;
  dom.formError.textContent = '';
  for (const input of [dom.coordX, dom.coordY, dom.coordZ]) {
    input.removeAttribute('aria-invalid');
    input.closest('.coord-field').classList.remove('is-invalid');
  }
}

function showFormError(message) {
  dom.formStatus.hidden = true;
  dom.formStatus.textContent = '';
  dom.formError.textContent = message;
  dom.formError.hidden = false;
}

function clearFormStatus() {
  dom.formStatus.hidden = true;
  dom.formStatus.textContent = '';
}

function showFormStatus(message) {
  dom.formStatus.textContent = message;
  dom.formStatus.hidden = false;
}

function parseCoordinate(value) {
  const trimmed = String(value).trim();

  if (!trimmed || !NUMERIC_PATTERN.test(trimmed)) {
    return { valid: false, reason: 'nonnumeric' };
  }

  const numeric = Number(trimmed);

  if (!Number.isFinite(numeric)) {
    return { valid: false, reason: 'nonnumeric' };
  }

  if (numeric < 0 || numeric > 1) {
    return { valid: false, reason: 'range' };
  }

  return { valid: true, value: numeric === 0 ? 0 : numeric };
}

function joinCoordinateLabels(labels) {
  if (labels.length === 1) {
    return labels[0];
  }
  if (labels.length === 2) {
    return `${labels[0]} and ${labels[1]}`;
  }
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
}

function updatePointSelectLabelAfterEdit() {
  updatePointOption(state.selectedPoint);
  dom.pointSelect.value = String(state.selectedPoint);
}

function handleApply(event) {
  event.preventDefault();
  const fields = [
    { label: 'X', input: dom.coordX },
    { label: 'Y', input: dom.coordY },
    { label: 'Z', input: dom.coordZ },
  ];
  const results = fields.map((field) => ({
    ...field,
    result: parseCoordinate(field.input.value),
  }));
  const invalid = results.filter((field) => !field.result.valid);

  if (invalid.length > 0) {
    for (const field of results) {
      const fieldWrapper = field.input.closest('.coord-field');
      const isInvalid = !field.result.valid;
      fieldWrapper.classList.toggle('is-invalid', isInvalid);
      if (isInvalid) {
        field.input.setAttribute('aria-invalid', 'true');
      } else {
        field.input.removeAttribute('aria-invalid');
      }
    }

    const nonNumericLabels = invalid
      .filter((field) => field.result.reason === 'nonnumeric')
      .map((field) => field.label);
    const rangeLabels = invalid
      .filter((field) => field.result.reason === 'range')
      .map((field) => field.label);
    const issues = [];

    if (nonNumericLabels.length > 0) {
      issues.push(`${joinCoordinateLabels(nonNumericLabels)} must be numeric`);
    }
    if (rangeLabels.length > 0) {
      issues.push(`${joinCoordinateLabels(rangeLabels)} must be between 0 and 1`);
    }

    showFormError(
      `Update rejected: ${issues.join('; ')}. Enter X, Y, and Z values inside the unit cube [0, 1]\u00b3.`,
    );
    return;
  }

  const selectedIndex = state.selectedPoint;
  state.points[selectedIndex].set(
    results[0].result.value,
    results[1].result.value,
    results[2].result.value,
  );

  recomputeDerivedData();
  updatePointSpheres();
  updateTetrahedraGeometry();
  updateBarycenterMarkers();
  updateDualLinks();
  updatePointSelectLabelAfterEdit();
  syncCoordinateInputs();
  updatePointIncidence();
  clearFormError();

  const incidentCount = getIncidentTetrahedronCount(selectedIndex);
  showFormStatus(
    `P${selectedIndex} updated \u00b7 ${incidentCount} incident tetrahedr${incidentCount === 1 ? 'on' : 'a'} recalculated.`,
  );
}

let toastTimer = 0;

function showToast(message) {
  dom.toast.textContent = message;
  dom.toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    dom.toast.classList.remove('is-visible');
  }, 2300);
}

function roundNumber(value) {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function vectorToArray(vector) {
  return [roundNumber(vector.x), roundNumber(vector.y), roundNumber(vector.z)];
}

function buildExportData() {
  return {
    mode: state.periodic ? 'periodic' : 'non-periodic',
    points: state.points.map((point, index) => ({
      id: `P${index}`,
      position: vectorToArray(point),
    })),
    tetrahedra: TETRAHEDRA.map((tetrahedron) => ({
      id: tetrahedron.id,
      vertices: [...tetrahedron.vertices],
    })),
    barycenters: state.barycenters.map((barycenter, index) => ({
      id: `B${index}`,
      tetrahedron: TETRAHEDRA[index].id,
      position: vectorToArray(barycenter),
    })),
    links: state.links.map((link) => ({
      id: link.id,
      from: TETRAHEDRA[link.fromIndex].id,
      to: TETRAHEDRA[link.toIndex].id,
      sharedFace: [...link.sharedFace],
      start: vectorToArray(link.start),
      end: vectorToArray(link.end),
    })),
  };
}

function exportJSON() {
  const payload = buildExportData();
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'periodic-centroid-cell.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Exported periodic-centroid-cell.json');
}

function freezeCameraView() {
  const savedPosition = camera.position.clone();
  const savedQuaternion = camera.quaternion.clone();
  const savedTarget = controls.target.clone();
  const savedZoom = camera.zoom;
  const dampingEnabled = controls.enableDamping;

  controls.enableDamping = false;
  controls.update();
  camera.position.copy(savedPosition);
  camera.quaternion.copy(savedQuaternion);
  controls.target.copy(savedTarget);
  camera.zoom = savedZoom;
  camera.updateProjectionMatrix();
  controls.update();
  controls.enableDamping = dampingEnabled;
}

function resetWorkbench() {
  freezeCameraView();
  state.periodic = true;
  state.selectedPoint = 0;
  state.points = DEFAULT_POINTS.map((position) => new THREE.Vector3(...position));
  state.visibility = {
    points: true,
    tetrahedra: true,
    dualLinks: true,
  };

  dom.showPoints.checked = true;
  dom.showTetrahedra.checked = true;
  dom.showDualLinks.checked = true;
  dom.periodicToggle.checked = true;

  clearFormError();
  clearFormStatus();
  populatePointSelect();
  syncCoordinateInputs();
  recomputeDerivedData();
  updateAllGeometry();
  updateModeInterface();
  updatePointIncidence();
  applyVisibility();
  showToast('Defaults restored \u00b7 camera kept');
}

dom.periodicToggle.addEventListener('change', () => {
  state.periodic = dom.periodicToggle.checked;
  recomputeDerivedData();
  updateBarycenterMarkers();
  updateDualLinks();
  updateModeInterface();
});

dom.showPoints.addEventListener('change', () => {
  state.visibility.points = dom.showPoints.checked;
  applyVisibility();
});

dom.showTetrahedra.addEventListener('change', () => {
  state.visibility.tetrahedra = dom.showTetrahedra.checked;
  applyVisibility();
});

dom.showDualLinks.addEventListener('change', () => {
  state.visibility.dualLinks = dom.showDualLinks.checked;
  applyVisibility();
});

dom.pointSelect.addEventListener('change', () => {
  const nextIndex = Number(dom.pointSelect.value);

  if (!Number.isInteger(nextIndex) || nextIndex < 0 || nextIndex >= state.points.length) {
    return;
  }

  state.selectedPoint = nextIndex;
  clearFormError();
  clearFormStatus();
  syncCoordinateInputs();
  syncSelectionVisual();
  updatePointIncidence();
});

dom.pointForm.addEventListener('submit', handleApply);

for (const input of [dom.coordX, dom.coordY, dom.coordZ]) {
  input.addEventListener('input', () => {
    input.removeAttribute('aria-invalid');
    input.closest('.coord-field').classList.remove('is-invalid');
    if (!dom.formError.hidden) {
      clearFormError();
    }
    if (!dom.formStatus.hidden) {
      clearFormStatus();
    }
  });
}

dom.exportBtn.addEventListener('click', exportJSON);
dom.resetBtn.addEventListener('click', resetWorkbench);

function resizeView() {
  const width = viewport.clientWidth;
  const height = viewport.clientHeight;

  if (width === 0 || height === 0) {
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  labelRenderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

const resizeObserver = new ResizeObserver(resizeView);
resizeObserver.observe(viewport);
window.addEventListener('resize', resizeView);

function renderFrame() {
  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}

recomputeDerivedData();
populatePointSelect();
syncCoordinateInputs();
updateAllGeometry();
updateModeInterface();
updatePointIncidence();
applyVisibility();
dom.topCounts.textContent = `${state.points.length} points \u00b7 ${TETRAHEDRA.length} tets \u00b7 ${state.links.length} duals`;
resizeView();
renderer.setAnimationLoop(renderFrame);

window.workbench = {
  exportData: buildExportData,
  getState: () => ({
    periodic: state.periodic,
    selectedPoint: state.selectedPoint,
    visibility: { ...state.visibility },
    points: state.points.map(vectorToArray),
    barycenters: state.barycenters.map(vectorToArray),
    camera: {
      position: vectorToArray(camera.position),
      target: vectorToArray(controls.target),
    },
    counts: {
      pointMeshes: pointMeshes.length,
      tetrahedronMeshes: tetraObjects.length,
      barycenterMeshes: barycenterMeshes.length,
      linkMeshes: linkMeshes.length,
    },
  }),
};
