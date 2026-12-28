import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DEFAULT_POINTS = [
  [0.53, 0.42, 0.73],
  [0.69, 0.85, 0.85],
  [0.34, 0.71, 0.81],
  [0.42, 0.35, 0.4],
  [0.3, 0.14, 0.68],
  [0.16, 0.59, 0.26],
  [0.68, 0.9, 0.44],
  [0.82, 0.12, 0.85],
  [0.11, 0.91, 0.61],
  [0.82, 0.61, 0.6],
  [0.55, 0.64, 0.24],
  [0.18, 0.08, 0.31],
];

const TETRAHEDRA = [
  [0, 2, 1, 5],
  [0, 2, 1, 10],
  [0, 5, 1, 6],
  [0, 6, 1, 7],
  [0, 1, 7, 9],
  [0, 1, 9, 10],
  [0, 2, 5, 11],
  [0, 2, 9, 10],
  [0, 2, 9, 11],
  [0, 5, 6, 11],
  [0, 6, 7, 11],
  [0, 9, 7, 11],
  [1, 5, 2, 8],
  [1, 2, 8, 10],
  [1, 4, 5, 6],
  [1, 5, 4, 8],
  [1, 6, 4, 8],
  [2, 3, 5, 9],
  [2, 5, 3, 10],
  [2, 9, 3, 10],
  [2, 5, 8, 10],
  [2, 5, 9, 11],
  [3, 5, 4, 8],
  [3, 5, 8, 10],
  [4, 5, 6, 11],
  [4, 6, 7, 11],
];

const TET_FACES = [
  [0, 2, 1],
  [0, 1, 3],
  [0, 3, 2],
  [1, 2, 3],
];

const TET_EDGES = [
  [0, 1],
  [0, 2],
  [0, 3],
  [1, 2],
  [1, 3],
  [2, 3],
];

function computeSharedFaceLinks(tetrahedra) {
  const faceOwners = new Map();
  tetrahedra.forEach((tet, tetIndex) => {
    const faces = [
      [tet[0], tet[1], tet[2]],
      [tet[0], tet[1], tet[3]],
      [tet[0], tet[2], tet[3]],
      [tet[1], tet[2], tet[3]],
    ];
    for (const face of faces) {
      const key = [...face].sort((a, b) => a - b).join(',');
      if (!faceOwners.has(key)) faceOwners.set(key, []);
      faceOwners.get(key).push(tetIndex);
    }
  });
  const links = [];
  for (const owners of faceOwners.values()) {
    if (owners.length === 2) {
      links.push([Math.min(owners[0], owners[1]), Math.max(owners[0], owners[1])]);
    }
  }
  links.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return links;
}

const LINK_PAIRS = computeSharedFaceLinks(TETRAHEDRA);

function minimumImageDelta(delta) {
  return delta - Math.round(delta);
}

function computeBarycenter(points, tet, periodic) {
  const p0 = points[tet[0]];
  const p1 = points[tet[1]];
  const p2 = points[tet[2]];
  const p3 = points[tet[3]];
  const verts = [p0, p1, p2, p3];
  const out = [0, 0, 0];
  for (let axis = 0; axis < 3; axis++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const value = verts[k][axis];
      sum += periodic ? p0[axis] + minimumImageDelta(value - p0[axis]) : value;
    }
    out[axis] = sum / 4;
  }
  return out;
}

function computeAllBarycenters(points, periodic) {
  return TETRAHEDRA.map((tet) => computeBarycenter(points, tet, periodic));
}

function computeLinkEndpoints(barycenters, periodic) {
  return LINK_PAIRS.map(([a, b]) => {
    const start = barycenters[a];
    const target = barycenters[b];
    const end = periodic
      ? [
          start[0] + minimumImageDelta(target[0] - start[0]),
          start[1] + minimumImageDelta(target[1] - start[1]),
          start[2] + minimumImageDelta(target[2] - start[2]),
        ]
      : [target[0], target[1], target[2]];
    return [[start[0], start[1], start[2]], end];
  });
}

function cleanNumber(value) {
  const rounded = Number(value.toFixed(9));
  return Object.is(rounded, -0) ? 0 : rounded;
}

const state = {
  periodic: true,
  visibility: {
    points: true,
    tetrahedra: true,
    dualLinks: true,
  },
  points: DEFAULT_POINTS.map((p) => [...p]),
  barycenters: computeAllBarycenters(DEFAULT_POINTS, true),
  selectedPoint: 0,
};

// DOM references
const periodicToggle = document.getElementById('periodic-toggle');
const pointsToggle = document.getElementById('toggle-points');
const tetrahedraToggle = document.getElementById('toggle-tetrahedra');
const linksToggle = document.getElementById('toggle-dual-links');
const pointSelect = document.getElementById('point-select');
const coordInputs = [
  document.getElementById('coord-x'),
  document.getElementById('coord-y'),
  document.getElementById('coord-z'),
];
const applyBtn = document.getElementById('apply-btn');
const exportBtn = document.getElementById('export-btn');
const resetBtn = document.getElementById('reset-btn');
const errorBox = document.getElementById('error-message');
const statusMessage = document.getElementById('status-message');
const modeBadge = document.getElementById('mode-badge');
const viewportModePill = document.getElementById('viewport-mode-pill');
const exportPre = document.getElementById('export-output');
const viewportEl = document.getElementById('viewport');
const canvasContainer = document.getElementById('canvas-container');

document.getElementById('scene-stats').textContent =
  `${state.points.length} points · ${TETRAHEDRA.length} tetrahedra · ${LINK_PAIRS.length} links`;

for (let i = 0; i < state.points.length; i++) {
  const option = document.createElement('option');
  option.value = String(i);
  option.textContent = `Point ${i}`;
  pointSelect.appendChild(option);
}
pointSelect.value = String(state.selectedPoint);

// Three.js renderer, scene, camera, controls
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  preserveDrawingBuffer: true,
  alpha: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0xf4f6fb, 1);
canvasContainer.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf4f6fb);

const camera = new THREE.PerspectiveCamera(44, 1, 0.05, 100);
camera.up.set(0, 0, 1);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0.5, 0.5, 0.5);
controls.enableDamping = false;
controls.dampingFactor = 0.08;
controls.minDistance = 0.7;
controls.maxDistance = 12;
controls.rotateSpeed = 0.85;
controls.zoomSpeed = 0.9;

const ambientLight = new THREE.AmbientLight(0xffffff, 1.5);
const hemiLight = new THREE.HemisphereLight(0xffffff, 0xd7e3f4, 1.1);
hemiLight.position.set(0, 0, 1);
const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
keyLight.position.set(3, -4, 6);
const fillLight = new THREE.DirectionalLight(0xe0f2fe, 1.0);
fillLight.position.set(-4, 3, 2.5);
scene.add(ambientLight, hemiLight, keyLight, fillLight);

function makeTextSprite(text, options = {}) {
  const size = options.canvasSize || 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const pad = options.pad ?? Math.round(size * 0.08);
  const radius = options.radius ?? Math.round(size * 0.24);
  const x = pad;
  const y = pad;
  const w = size - pad * 2;
  const h = size - pad * 2;

  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = options.background || 'rgba(255, 255, 255, 0.94)';
  ctx.fill();
  if (options.border) {
    ctx.lineWidth = options.borderWidth || Math.max(3, size * 0.03);
    ctx.strokeStyle = options.border;
    ctx.stroke();
  }

  ctx.fillStyle = options.textColor || '#0f172a';
  ctx.font = `700 ${options.fontSize || Math.round(size * 0.52)}px Inter, ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, size / 2, size / 2 + (options.textYOffset || size * 0.02));

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: options.depthTest ?? false,
    depthWrite: false,
    opacity: options.opacity ?? 1,
  });
  const sprite = new THREE.Sprite(material);
  const scale = options.worldScale || 0.14;
  sprite.scale.set(scale, scale, 1);
  sprite.renderOrder = options.renderOrder ?? 20;
  return sprite;
}

function buildStaticEnvironment() {
  const envGroup = new THREE.Group();
  envGroup.name = 'unit-cube-and-axes';

  const edgePairs = [
    [[0, 0, 0], [1, 0, 0]],
    [[0, 0, 0], [0, 1, 0]],
    [[0, 0, 0], [0, 0, 1]],
    [[1, 1, 0], [0, 1, 0]],
    [[1, 1, 0], [1, 0, 0]],
    [[1, 1, 0], [1, 1, 1]],
    [[1, 0, 1], [0, 0, 1]],
    [[1, 0, 1], [1, 1, 1]],
    [[1, 0, 1], [1, 0, 0]],
    [[0, 1, 1], [0, 0, 1]],
    [[0, 1, 1], [0, 1, 0]],
    [[0, 1, 1], [1, 1, 1]],
  ];
  const cubePositions = new Float32Array(edgePairs.length * 6);
  edgePairs.forEach((pair, i) => {
    cubePositions.set(pair[0], i * 6);
    cubePositions.set(pair[1], i * 6 + 3);
  });
  const cubeGeom = new THREE.BufferGeometry();
  cubeGeom.setAttribute('position', new THREE.BufferAttribute(cubePositions, 3));
  const cubeLines = new THREE.LineSegments(
    cubeGeom,
    new THREE.LineBasicMaterial({ color: 0x475569 })
  );
  cubeLines.name = 'unit-cube-wireframe';
  envGroup.add(cubeLines);

  const gridCoords = [];
  for (const t of [0.25, 0.5, 0.75]) {
    gridCoords.push(t, 0, 0, t, 1, 0, 0, t, 0, 1, t, 0);
  }
  const gridGeom = new THREE.BufferGeometry();
  gridGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gridCoords), 3));
  const baseGrid = new THREE.LineSegments(
    gridGeom,
    new THREE.LineBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.55 })
  );
  baseGrid.name = 'base-grid';
  envGroup.add(baseGrid);

  function addAxis(start, end, colorHex, labelText, labelPos) {
    const startVec = new THREE.Vector3(...start);
    const endVec = new THREE.Vector3(...end);
    const direction = new THREE.Vector3().subVectors(endVec, startVec);
    const length = direction.length();
    direction.normalize();

    const axisMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.4,
      metalness: 0.05,
    });

    const coneHeight = 0.065;
    const shaftLength = length - coneHeight;
    const shaftGeom = new THREE.CylinderGeometry(0.0075, 0.0075, shaftLength, 12);
    const shaft = new THREE.Mesh(shaftGeom, axisMat);

    const coneGeom = new THREE.ConeGeometry(0.024, coneHeight, 20);
    const cone = new THREE.Mesh(coneGeom, axisMat);

    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    shaft.quaternion.copy(quat);
    cone.quaternion.copy(quat);
    shaft.position.copy(startVec).addScaledVector(direction, shaftLength / 2);
    cone.position.copy(startVec).addScaledVector(direction, shaftLength + coneHeight / 2);

    envGroup.add(shaft, cone);

    for (const t of [0.25, 0.5, 0.75]) {
      const tickPos = startVec.clone().lerp(endVec, t / 1.2);
      const tickGeom = new THREE.BoxGeometry(
        Math.abs(direction.x) > 0.5 ? 0.008 : 0.05,
        Math.abs(direction.y) > 0.5 ? 0.008 : 0.05,
        Math.abs(direction.z) > 0.5 ? 0.008 : 0.05
      );
      const tick = new THREE.Mesh(tickGeom, axisMat);
      tick.position.copy(tickPos);
      envGroup.add(tick);
    }

    const label = makeTextSprite(labelText, {
      textColor: '#' + colorHex.toString(16).padStart(6, '0'),
      border: '#' + colorHex.toString(16).padStart(6, '0'),
      borderWidth: 7,
      worldScale: 0.15,
      fontSize: 150,
      renderOrder: 30,
    });
    label.position.set(...labelPos);
    label.name = `axis-label-${labelText}`;
    envGroup.add(label);
  }

  addAxis([0, 0, 0], [1.2, 0, 0], 0xef4444, 'X', [1.3, -0.02, -0.02]);
  addAxis([0, 0, 0], [0, 1.2, 0], 0x16a34a, 'Y', [-0.02, 1.3, -0.02]);
  addAxis([1, 0, 0], [1, 0, 1.2], 0x2563eb, 'Z', [1, 0, 1.31]);

  const originLabel = makeTextSprite('0', {
    textColor: '#475569',
    fontSize: 118,
    pad: Math.round(256 * 0.18),
    worldScale: 0.085,
    opacity: 0.9,
  });
  originLabel.position.set(-0.05, -0.05, -0.04);
  originLabel.name = 'axis-origin-label';
  envGroup.add(originLabel);

  return envGroup;
}

const environmentGroup = buildStaticEnvironment();
scene.add(environmentGroup);

// Dynamic layer groups: created once, only mutated in place afterwards.
const pointsGroup = new THREE.Group();
pointsGroup.name = 'points-layer';
const tetrahedraGroup = new THREE.Group();
tetrahedraGroup.name = 'tetrahedra-layer';
const barycentersGroup = new THREE.Group();
barycentersGroup.name = 'barycenters-layer';
const dualLinksGroup = new THREE.Group();
dualLinksGroup.name = 'dual-links-layer';

scene.add(pointsGroup, tetrahedraGroup, barycentersGroup, dualLinksGroup);

// Points (spheres + small index labels + selection ring)
const sphereGeometry = new THREE.SphereGeometry(0.027, 28, 18);
const pointMaterial = new THREE.MeshStandardMaterial({
  color: 0xf97316,
  roughness: 0.32,
  metalness: 0.08,
  emissive: 0x7c2d12,
  emissiveIntensity: 0.12,
  transparent: true,
  opacity: 1,
  depthWrite: true,
});
const pointMeshes = [];
const pointLabelSprites = [];
const pointLabelsGroup = new THREE.Group();
pointLabelsGroup.name = 'point-index-labels';

for (let i = 0; i < state.points.length; i++) {
  const mesh = new THREE.Mesh(sphereGeometry, pointMaterial);
  mesh.name = `point-sphere-${i}`;
  mesh.userData = { type: 'point', index: i };
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  pointsGroup.add(mesh);
  pointMeshes.push(mesh);

  const label = makeTextSprite(String(i), {
    textColor: '#7c2d12',
    fontSize: 124,
    pad: Math.round(256 * 0.14),
    border: '#fed7aa',
    borderWidth: 6,
    worldScale: 0.082,
    opacity: 0.92,
    renderOrder: 15,
  });
  label.name = `point-label-${i}`;
  pointLabelsGroup.add(label);
  pointLabelSprites.push(label);
}
pointsGroup.add(pointLabelsGroup);

const selectionRing = new THREE.Mesh(
  new THREE.TorusGeometry(0.043, 0.0035, 10, 40),
  new THREE.MeshBasicMaterial({ color: 0x1d4ed8 })
);
selectionRing.name = 'selected-point-ring';
selectionRing.frustumCulled = false;
selectionRing.renderOrder = 5;
pointsGroup.add(selectionRing);

// Tetrahedra (translucent faceted meshes + shared edge wireframe)
const tetMaterial = new THREE.MeshStandardMaterial({
  color: 0x38bdf8,
  transparent: true,
  opacity: 0.17,
  roughness: 0.45,
  metalness: 0.0,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const tetMeshes = [];
for (let i = 0; i < TETRAHEDRA.length; i++) {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3));
  const mesh = new THREE.Mesh(geom, tetMaterial);
  mesh.name = `tetrahedron-mesh-${i}`;
  mesh.userData = { type: 'tetrahedron', index: i, pointIndices: [...TETRAHEDRA[i]] };
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  tetrahedraGroup.add(mesh);
  tetMeshes.push(mesh);
}

const tetEdgesGeometry = new THREE.BufferGeometry();
tetEdgesGeometry.setAttribute(
  'position',
  new THREE.BufferAttribute(new Float32Array(TETRAHEDRA.length * TET_EDGES.length * 2 * 3), 3)
);
const tetEdgesLines = new THREE.LineSegments(
  tetEdgesGeometry,
  new THREE.LineBasicMaterial({
    color: 0x0284c7,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  })
);
tetEdgesLines.name = 'tetrahedron-edges';
tetEdgesLines.renderOrder = 2;
tetEdgesLines.frustumCulled = false;
tetrahedraGroup.add(tetEdgesLines);

// Barycenter markers (octahedra)
const baryGeometry = new THREE.OctahedronGeometry(0.024, 0);
const baryMaterial = new THREE.MeshStandardMaterial({
  color: 0xd946ef,
  emissive: 0xa21caf,
  emissiveIntensity: 0.25,
  roughness: 0.3,
  metalness: 0.1,
  transparent: true,
  opacity: 1,
  depthWrite: true,
});
const baryMeshes = [];
for (let i = 0; i < TETRAHEDRA.length; i++) {
  const mesh = new THREE.Mesh(baryGeometry, baryMaterial);
  mesh.name = `barycenter-marker-${i}`;
  mesh.userData = { type: 'barycenter', index: i, tetrahedronIndex: i };
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  barycentersGroup.add(mesh);
  baryMeshes.push(mesh);
}

// Dual links (one THREE.Line per face-sharing tetrahedron pair)
const linkMaterial = new THREE.LineBasicMaterial({
  color: 0x6d28d9,
  transparent: true,
  opacity: 0.95,
  depthWrite: false,
});
const linkLines = [];
for (let i = 0; i < LINK_PAIRS.length; i++) {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const line = new THREE.Line(geom, linkMaterial);
  line.name = `dual-link-${i}`;
  line.userData = { type: 'dual-link', index: i, barycenters: [...LINK_PAIRS[i]] };
  line.frustumCulled = false;
  line.renderOrder = 3;
  dualLinksGroup.add(line);
  linkLines.push(line);
}

function updateGeometryPositions() {
  // Spheres and point labels
  for (let i = 0; i < state.points.length; i++) {
    const p = state.points[i];
    pointMeshes[i].position.set(p[0], p[1], p[2]);
    pointMeshes[i].scale.setScalar(i === state.selectedPoint ? 1.18 : 1);
    pointLabelSprites[i].position.set(p[0], p[1], p[2] + 0.058);
  }
  const selected = state.points[state.selectedPoint];
  selectionRing.position.set(selected[0], selected[1], selected[2]);

  // Tetrahedra and tetrahedron edges
  const edgeArray = tetEdgesGeometry.attributes.position.array;
  let edgeOffset = 0;
  TETRAHEDRA.forEach((tet, ti) => {
    const geom = tetMeshes[ti].geometry;
    const posArray = geom.attributes.position.array;
    let offset = 0;
    for (const face of TET_FACES) {
      for (const localIdx of face) {
        const p = state.points[tet[localIdx]];
        posArray[offset++] = p[0];
        posArray[offset++] = p[1];
        posArray[offset++] = p[2];
      }
    }
    geom.attributes.position.needsUpdate = true;
    geom.computeVertexNormals();

    for (const [a, b] of TET_EDGES) {
      const pa = state.points[tet[a]];
      const pb = state.points[tet[b]];
      edgeArray[edgeOffset++] = pa[0];
      edgeArray[edgeOffset++] = pa[1];
      edgeArray[edgeOffset++] = pa[2];
      edgeArray[edgeOffset++] = pb[0];
      edgeArray[edgeOffset++] = pb[1];
      edgeArray[edgeOffset++] = pb[2];
    }
  });
  tetEdgesGeometry.attributes.position.needsUpdate = true;

  // Barycenter markers
  for (let i = 0; i < state.barycenters.length; i++) {
    const b = state.barycenters[i];
    baryMeshes[i].position.set(b[0], b[1], b[2]);
  }

  // Dual links (minimum-image unwrapped in periodic mode, direct otherwise)
  const endpoints = computeLinkEndpoints(state.barycenters, state.periodic);
  endpoints.forEach((pair, i) => {
    const attr = linkLines[i].geometry.attributes.position;
    attr.array[0] = pair[0][0];
    attr.array[1] = pair[0][1];
    attr.array[2] = pair[0][2];
    attr.array[3] = pair[1][0];
    attr.array[4] = pair[1][1];
    attr.array[5] = pair[1][2];
    attr.needsUpdate = true;
  });
}

function applyVisibility() {
  pointsGroup.visible = state.visibility.points;
  tetrahedraGroup.visible = state.visibility.tetrahedra;
  dualLinksGroup.visible = state.visibility.dualLinks;
}

function refreshModeIndicators() {
  if (state.periodic) {
    modeBadge.textContent = 'Periodic · minimum-image';
    modeBadge.classList.remove('non-periodic');
    viewportModePill.textContent = 'Periodic mode · minimum-image';
  } else {
    modeBadge.textContent = 'Non-periodic · Euclidean';
    modeBadge.classList.add('non-periodic');
    viewportModePill.textContent = 'Non-periodic mode · Euclidean';
  }
}

function buildExportObject() {
  return {
    mode: state.periodic ? 'periodic' : 'non-periodic',
    periodic: state.periodic,
    points: state.points.map((p) => p.map(cleanNumber)),
    tetrahedra: TETRAHEDRA.map((t) => [...t]),
    barycenters: state.barycenters.map((b) => b.map(cleanNumber)),
    links: LINK_PAIRS.map((pair) => [...pair]),
  };
}

function refreshExportPreview() {
  exportPre.textContent = JSON.stringify(buildExportObject(), null, 2);
}

function recomputeDerived() {
  state.barycenters = computeAllBarycenters(state.points, state.periodic);
  updateGeometryPositions();
  applyVisibility();
  refreshModeIndicators();
  refreshExportPreview();
}

function clearError() {
  errorBox.textContent = '';
  errorBox.hidden = true;
  for (const input of coordInputs) input.removeAttribute('aria-invalid');
}

function showError(message, invalidAxes = []) {
  errorBox.textContent = message;
  errorBox.hidden = false;
  coordInputs.forEach((input, idx) => {
    if (invalidAxes.includes(idx)) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  });
}

function setStatus(text) {
  statusMessage.textContent = text;
}

const DECIMAL_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

function validateCoordinate(rawValue, axisLabel) {
  const text = String(rawValue ?? '').trim();
  if (text === '' || !DECIMAL_RE.test(text)) {
    return {
      ok: false,
      reason: `${axisLabel} must be a numeric value (received "${text || String(rawValue ?? '')}")`,
    };
  }
  const value = Number(text);
  if (!Number.isFinite(value)) {
    return { ok: false, reason: `${axisLabel} must be a finite number` };
  }
  if (value < 0 || value > 1) {
    return {
      ok: false,
      reason: `${axisLabel} = ${value} is outside the unit cube [0, 1]`,
    };
  }
  return { ok: true, value };
}

function syncInputsToSelectedPoint() {
  const p = state.points[state.selectedPoint];
  for (let axis = 0; axis < 3; axis++) {
    coordInputs[axis].value = String(cleanNumber(p[axis]));
  }
}

function applyFromInputs() {
  const rawValues = coordInputs.map((input) => input.value);
  const axisLabels = ['X', 'Y', 'Z'];
  const parsed = [];
  const invalidAxes = [];
  const reasons = [];

  rawValues.forEach((raw, axis) => {
    const result = validateCoordinate(raw, axisLabels[axis]);
    if (result.ok) parsed.push(result.value);
    else {
      invalidAxes.push(axis);
      reasons.push(result.reason);
    }
  });

  if (invalidAxes.length > 0) {
    const message =
      `Cannot move Point ${state.selectedPoint}: ` +
      reasons.join('; ') +
      '. Geometry and export data were left unchanged.';
    showError(message, invalidAxes);
    window.workbench.lastError = message;
    return false;
  }

  state.points[state.selectedPoint] = parsed;
  clearError();
  window.workbench.lastError = null;
  recomputeDerived();
  syncInputsToSelectedPoint();
  setStatus(
    `Applied Point ${state.selectedPoint} = (${parsed.map(cleanNumber).join(', ')}). Scene and barycenters updated.`
  );
  return true;
}

function setSelectedPoint(index) {
  const numeric = Number(index);
  if (!Number.isInteger(numeric) || numeric < 0 || numeric >= state.points.length) return;
  state.selectedPoint = numeric;
  pointSelect.value = String(numeric);
  syncInputsToSelectedPoint();
  clearError();
  updateGeometryPositions();
}

function setPeriodicEnabled(enabled) {
  state.periodic = Boolean(enabled);
  periodicToggle.checked = state.periodic;
  recomputeDerived();
  setStatus(
    state.periodic
      ? 'Periodic mode enabled: minimum-image barycenters and unwrapped dual links.'
      : 'Non-periodic mode enabled: direct Euclidean barycenters and direct dual links.'
  );
}

function setLayerVisibility(layer, visible) {
  const value = Boolean(visible);
  if (layer === 'points') {
    state.visibility.points = value;
    pointsToggle.checked = value;
  } else if (layer === 'tetrahedra') {
    state.visibility.tetrahedra = value;
    tetrahedraToggle.checked = value;
  } else if (layer === 'dualLinks' || layer === 'links') {
    state.visibility.dualLinks = value;
    linksToggle.checked = value;
  }
  applyVisibility();
}

function resetDefaults() {
  state.periodic = true;
  state.visibility.points = true;
  state.visibility.tetrahedra = true;
  state.visibility.dualLinks = true;
  state.points = DEFAULT_POINTS.map((p) => [...p]);
  state.selectedPoint = 0;
  pointSelect.value = '0';
  periodicToggle.checked = true;
  pointsToggle.checked = true;
  tetrahedraToggle.checked = true;
  linksToggle.checked = true;
  clearError();
  window.workbench.lastError = null;
  syncInputsToSelectedPoint();
  recomputeDerived();
  setStatus('Reset points, Periodic mode, and visibility flags to defaults (camera unchanged).');
}

function exportJSONFile() {
  const text = JSON.stringify(buildExportObject(), null, 2);
  refreshExportPreview();
  window.lastExportedJSON = text;
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `periodic-centroid-cell-${state.periodic ? 'periodic' : 'non-periodic'}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  setStatus(`Exported JSON (${state.periodic ? 'periodic' : 'non-periodic'} mode). Preview updated below.`);
  return text;
}

// Wire up UI events
periodicToggle.addEventListener('change', () => setPeriodicEnabled(periodicToggle.checked));
pointsToggle.addEventListener('change', () => setLayerVisibility('points', pointsToggle.checked));
tetrahedraToggle.addEventListener('change', () =>
  setLayerVisibility('tetrahedra', tetrahedraToggle.checked)
);
linksToggle.addEventListener('change', () =>
  setLayerVisibility('dualLinks', linksToggle.checked)
);
pointSelect.addEventListener('change', () => setSelectedPoint(pointSelect.value));
applyBtn.addEventListener('click', applyFromInputs);
exportBtn.addEventListener('click', exportJSONFile);
resetBtn.addEventListener('click', resetDefaults);

for (const input of coordInputs) {
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applyFromInputs();
    }
  });
}

// Click-to-select point spheres in the 3D view (without interfering with orbit drags)
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
let pointerDownPos = null;

renderer.domElement.addEventListener('pointerdown', (event) => {
  pointerDownPos = { x: event.clientX, y: event.clientY };
});

renderer.domElement.addEventListener('pointerup', (event) => {
  if (!pointerDownPos) return;
  const moved = Math.hypot(event.clientX - pointerDownPos.x, event.clientY - pointerDownPos.y);
  pointerDownPos = null;
  if (moved > 5 || !state.visibility.points) return;

  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);
  const hits = raycaster.intersectObjects(pointMeshes, false);
  if (hits.length > 0) {
    setSelectedPoint(hits[0].object.userData.index);
  }
});

// Camera framing and responsive resize
function resizeRenderer() {
  const width = canvasContainer.clientWidth;
  const height = canvasContainer.clientHeight;
  if (width <= 0 || height <= 0) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

resizeRenderer();
const initialDir = new THREE.Vector3(-1.5, -1.5, 1.1).normalize();
const initialDist = Math.max(2.78, 2.62 / Math.max(0.35, camera.aspect));
camera.position.copy(controls.target).addScaledVector(initialDir, initialDist);
camera.lookAt(controls.target);
controls.update();

const resizeObserver = new ResizeObserver(() => resizeRenderer());
resizeObserver.observe(canvasContainer);
window.addEventListener('resize', resizeRenderer);

recomputeDerived();
syncInputsToSelectedPoint();
setStatus('');

// Expose handles for inspection and debugging
const workbenchApi = {
  state,
  scene,
  camera,
  renderer,
  controls,
  DEFAULT_POINTS,
  TETRAHEDRA,
  LINK_PAIRS,
  groups: {
    environment: environmentGroup,
    points: pointsGroup,
    tetrahedra: tetrahedraGroup,
    barycenters: barycentersGroup,
    dualLinks: dualLinksGroup,
  },
  meshes: {
    points: pointMeshes,
    tetrahedra: tetMeshes,
    barycenters: baryMeshes,
    links: linkLines,
  },
  minimumImageDelta,
  computeBarycenter,
  computeAllBarycenters,
  getExportData: buildExportObject,
  exportJSON: () => JSON.stringify(buildExportObject(), null, 2),
  applyPoint: (index, x, y, z) => {
    setSelectedPoint(index);
    coordInputs[0].value = String(x);
    coordInputs[1].value = String(y);
    coordInputs[2].value = String(z);
    return applyFromInputs();
  },
  setPeriodic: setPeriodicEnabled,
  setVisibility: setLayerVisibility,
  reset: resetDefaults,
  lastError: null,
};
window.workbench = workbenchApi;
window.__workbench = workbenchApi;
window.scene = scene;
window.camera = camera;
window.renderer = renderer;
window.controls = controls;
window.getExportData = buildExportObject;

function animate() {
  requestAnimationFrame(animate);
  selectionRing.quaternion.copy(camera.quaternion);
  renderer.render(scene, camera);
}
animate();
