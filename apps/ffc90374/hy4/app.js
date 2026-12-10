import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const GRID = [0.16, 0.84];
const CENTER_INDEX = 8;
const UNIT = 1;

function cornerIndex(axis, side, first, second) {
  const others = [0, 1, 2].filter((value) => value !== axis);
  const bits = [0, 0, 0];
  bits[axis] = side;
  bits[others[0]] = first;
  bits[others[1]] = second;
  return bits[0] * 4 + bits[1] * 2 + bits[2];
}

function buildTopology() {
  const cornerPoints = [];
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      for (let k = 0; k < 2; k++) cornerPoints.push([GRID[i], GRID[j], GRID[k]]);
    }
  }
  const points = [...cornerPoints, [0.5, 0.5, 0.5]];
  const tetrahedra = [];
  for (let axis = 0; axis < 3; axis++) {
    for (let side = 0; side < 2; side++) {
      const lowLow = cornerIndex(axis, side, 0, 0);
      const highHigh = cornerIndex(axis, side, 1, 1);
      const lowHigh = cornerIndex(axis, side, 0, 1);
      const highLow = cornerIndex(axis, side, 1, 0);
      tetrahedra.push([lowLow, highHigh, lowHigh, CENTER_INDEX]);
      tetrahedra.push([lowLow, highHigh, highLow, CENTER_INDEX]);
    }
  }

  const faces = new Map();
  tetrahedra.forEach((tet, index) => {
    for (let a = 0; a < 4; a++) {
      for (let b = a + 1; b < 4; b++) {
        for (let c = b + 1; c < 4; c++) {
          const face = [tet[a], tet[b], tet[c]].sort((x, y) => x - y);
          const key = face.join(',');
          if (!faces.has(key)) faces.set(key, { face, tets: [] });
          faces.get(key).tets.push(index);
        }
      }
    }
  });
  const links = [];
  faces.forEach(({ face, tets }) => {
    if (tets.length === 2) links.push({ a: tets[0], b: tets[1], face, kind: 'interior' });
  });
  return { points, tetrahedra, links };
}

const TOPOLOGY = buildTopology();
const DEFAULT_POINTS = TOPOLOGY.points.map((point) => [...point]);
const TETRAHEDRA = TOPOLOGY.tetrahedra;
const DUAL_LINKS = TOPOLOGY.links;
const TET_FACES = [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]];
const TET_EDGES = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];

const state = {
  points: DEFAULT_POINTS.map((point) => [...point]),
  periodic: true,
  visibility: { points: true, tetrahedra: true, links: true },
  selected: 0,
  barycenters: [],
  tetCopies: [],
  linkSegments: [],
};

function minImage(delta) {
  return delta - Math.round(delta);
}
function wrap01(value) {
  return value - Math.floor(value);
}
function round6(value) {
  return Math.round(value * 1e6) / 1e6;
}
function formatCoord(value) {
  return String(round6(value));
}
function latticeShifts(lo, hi, margin = 0.02) {
  const shifts = [];
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        const shift = [x, y, z];
        let intersects = true;
        for (let axis = 0; axis < 3; axis++) {
          if (hi[axis] + shift[axis] < -margin || lo[axis] + shift[axis] > UNIT + margin) {
            intersects = false;
            break;
          }
        }
        if (intersects) shifts.push(shift);
      }
    }
  }
  return shifts;
}

function displayTetVertices(tet) {
  const first = state.points[tet[0]];
  return tet.map((vertexIndex) => {
    const point = state.points[vertexIndex];
    const result = [];
    for (let axis = 0; axis < 3; axis++) {
      const delta = point[axis] - first[axis];
      result.push(first[axis] + (state.periodic ? minImage(delta) : delta));
    }
    return result;
  });
}

function computeBarycenters() {
  return TETRAHEDRA.map((tet) => {
    const first = state.points[tet[0]];
    const sum = [0, 0, 0];
    for (const vertexIndex of tet) {
      const point = state.points[vertexIndex];
      for (let axis = 0; axis < 3; axis++) {
        sum[axis] += state.periodic ? minImage(point[axis] - first[axis]) : point[axis];
      }
    }
    const barycenter = sum.map((value) => value / 4);
    if (state.periodic) {
      for (let axis = 0; axis < 3; axis++) barycenter[axis] = wrap01(barycenter[axis] + first[axis]);
    }
    return barycenter;
  });
}

function computeTetCopies() {
  const copies = [];
  TETRAHEDRA.forEach((tet, index) => {
    const vertices = displayTetVertices(tet);
    const lo = [0, 1, 2].map((axis) => Math.min(...vertices.map((vertex) => vertex[axis])));
    const hi = [0, 1, 2].map((axis) => Math.max(...vertices.map((vertex) => vertex[axis])));
    const centroid = [0, 1, 2].map((axis) => vertices.reduce((sum, vertex) => sum + vertex[axis], 0) / 4);
    const canonicalShift = state.periodic ? centroid.map((value) => -Math.floor(value)) : [0, 0, 0];
    const shifts = state.periodic ? latticeShifts(lo, hi) : [[0, 0, 0]];
    for (const shift of shifts) {
      const shiftedCentroid = centroid.map((value, axis) => value + shift[axis]);
      if (!shiftedCentroid.every((value) => value >= -0.16 && value <= 1.16)) continue;
      copies.push({
        tet: index,
        vertices: vertices.map((vertex) => vertex.map((value, axis) => value + shift[axis])),
        primary: shift.every((value, axis) => value === canonicalShift[axis]),
      });
    }
  });
  return copies;
}

function linkEndpoints(link, barycenters) {
  const from = barycenters[link.a];
  const raw = barycenters[link.b].map((value, axis) => value - from[axis]);
  const delta = state.periodic ? raw.map(minImage) : raw;
  return { from, to: from.map((value, axis) => value + delta[axis]) };
}

function computeLinkSegments(barycenters) {
  const segments = [];
  for (const link of DUAL_LINKS) {
    const { from, to } = linkEndpoints(link, barycenters);
    const lo = [0, 1, 2].map((axis) => Math.min(from[axis], to[axis]));
    const hi = [0, 1, 2].map((axis) => Math.max(from[axis], to[axis]));
    const shifts = state.periodic ? latticeShifts(lo, hi) : [[0, 0, 0]];
    for (const shift of shifts) {
      segments.push({
        from: from.map((value, axis) => value + shift[axis]),
        to: to.map((value, axis) => value + shift[axis]),
        primary: shift.every((value) => value === 0),
      });
    }
  }
  return segments;
}

const POINT_COLORS = [
  0x7ce9c8, 0x72d9ff, 0x8ea9ff, 0xb79bff, 0xf19ad8,
  0xffa98a, 0xffdb85, 0x9ee46f, 0xf4f8ff,
].map((hex) => new THREE.Color(hex));
const TET_COLORS = TETRAHEDRA.map((_, index) =>
  new THREE.Color().setHSL(0.50 + (index % 6) * 0.035, 0.58, 0.55 + (index % 3) * 0.035));
const LINK_COLOR = new THREE.Color(0x79e6ff);
const IMAGE_LINK_COLOR = new THREE.Color(0x30708f);

const viewport = document.getElementById('viewport');
const canvas = document.getElementById('scene-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(41, 1, 0.05, 100);
const aspect = Math.max(viewport.clientWidth / Math.max(viewport.clientHeight, 1), 0.2);
const distance = aspect < 0.95 ? 3.85 : aspect < 1.4 ? 3.5 : 3.25;
camera.position.set(0.62, 0.47, 0.72).normalize().multiplyScalar(distance);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 1.15;
controls.maxDistance = 9;
controls.target.set(0, 0, 0);
controls.update();

scene.add(new THREE.AmbientLight(0xffffff, 0.62));
scene.add(new THREE.HemisphereLight(0x9fd8ff, 0x0a1020, 0.65));
const keyLight = new THREE.DirectionalLight(0xffffff, 1.0);
keyLight.position.set(2.2, 3.0, 2.4);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x6aa9ff, 0.5);
fillLight.position.set(-2.0, -1.2, -1.8);
scene.add(fillLight);

const cell = new THREE.Group();
cell.position.set(-0.5, -0.5, -0.5);
scene.add(cell);

function makeLabel(text, color, width, height, fontScale = 1) {
  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 256;
  labelCanvas.height = 128;
  const context = labelCanvas.getContext('2d');
  context.clearRect(0, 0, 256, 128);
  context.font = `700 ${Math.round(76 * fontScale)}px ui-monospace, "SFMono-Regular", Consolas, monospace`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineWidth = 8;
  context.strokeStyle = 'rgba(4, 10, 18, 0.75)';
  context.strokeText(text, 128, 66);
  context.fillStyle = color;
  context.fillText(text, 128, 66);
  const texture = new THREE.CanvasTexture(labelCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, transparent: true, depthTest: false, depthWrite: false,
  }));
  sprite.scale.set(width, height, 1);
  sprite.renderOrder = 20;
  return sprite;
}

function buildAxesAndFrame() {
  const frame = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
    new THREE.LineBasicMaterial({ color: 0x527fb4, transparent: true, opacity: 0.55, depthWrite: false }));
  frame.position.set(0.5, 0.5, 0.5);
  cell.add(frame);

  const gridPositions = [];
  for (let step = 0; step <= 4; step++) {
    const t = step / 4;
    gridPositions.push(t, 0, 0, t, 0, 1, 0, 0, t, 1, 0, t);
    gridPositions.push(0, t, 0, 0, t, 1, 0, 0, t, 0, 1, t);
    gridPositions.push(t, 0, 0, t, 1, 0, 0, t, 0, 1, t, 0);
  }
  const gridGeometry = new THREE.BufferGeometry();
  gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(gridPositions, 3));
  const grid = new THREE.LineSegments(gridGeometry,
    new THREE.LineBasicMaterial({ color: 0x274563, transparent: true, opacity: 0.34, depthWrite: false }));
  cell.add(grid);

  const cornerGeometry = new THREE.SphereGeometry(0.009, 8, 6);
  const cornerMaterial = new THREE.MeshBasicMaterial({ color: 0x6f9bc9 });
  for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) {
    const dot = new THREE.Mesh(cornerGeometry, cornerMaterial);
    dot.position.set(x, y, z);
    cell.add(dot);
  }

  const axisColors = [0xff737d, 0x69e3a4, 0x6aa9ff];
  const axisNames = ['X', 'Y', 'Z'];
  const axisPositions = [];
  const axisColorValues = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let axis = 0; axis < 3; axis++) {
    const direction = new THREE.Vector3();
    direction.setComponent(axis, 1);
    const end = direction.clone().multiplyScalar(1.13);
    const dim = new THREE.Color(axisColors[axis]).multiplyScalar(0.35);
    const bright = new THREE.Color(axisColors[axis]);
    axisPositions.push(0, 0, 0, end.x, end.y, end.z);
    axisColorValues.push(dim.r, dim.g, dim.b, bright.r, bright.g, bright.b);

    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.017, 0.055, 12),
      new THREE.MeshBasicMaterial({ color: axisColors[axis] }));
    cone.position.copy(end);
    cone.quaternion.setFromUnitVectors(up, direction);
    cell.add(cone);

    const labelPosition = direction.clone().multiplyScalar(1.23);
    const label = makeLabel(axisNames[axis], `#${axisColors[axis].toString(16).padStart(6, '0')}`, 0.13, 0.065);
    label.position.copy(labelPosition);
    cell.add(label);

    const tick = makeLabel('1', '#8fa8c6', 0.055, 0.028, 0.72);
    tick.position.copy(direction.clone().multiplyScalar(1.0));
    tick.position.setComponent((axis + 1) % 3, -0.045);
    tick.position.setComponent((axis + 2) % 3, -0.035);
    cell.add(tick);
  }
  const axisGeometry = new THREE.BufferGeometry();
  axisGeometry.setAttribute('position', new THREE.Float32BufferAttribute(axisPositions, 3));
  axisGeometry.setAttribute('color', new THREE.Float32BufferAttribute(axisColorValues, 3));
  cell.add(new THREE.LineSegments(axisGeometry,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false })));
  const originLabel = makeLabel('0', '#8fa8c6', 0.055, 0.028, 0.72);
  originLabel.position.set(-0.055, -0.045, -0.045);
  cell.add(originLabel);
}
buildAxesAndFrame();

const MAX_TET_COPIES = 128;
const MAX_LINK_SEGMENTS = 256;
const MAX_CROSSINGS = 1024;

const tetrahedraGroup = new THREE.Group();
const pointsGroup = new THREE.Group();
const linksGroup = new THREE.Group();
cell.add(tetrahedraGroup, pointsGroup, linksGroup);

function geometryWithColors(capacity) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(capacity * 3), 3));
  geometry.getAttribute('position').setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(capacity * 3), 3));
  geometry.getAttribute('color').setUsage(THREE.DynamicDrawUsage);
  geometry.setDrawRange(0, 0);
  return geometry;
}

const tetFaceGeometry = geometryWithColors(MAX_TET_COPIES * 12);
const tetFaces = new THREE.Mesh(tetFaceGeometry, new THREE.MeshPhongMaterial({
  vertexColors: true, transparent: true, opacity: 0.16, side: THREE.DoubleSide,
  flatShading: true, shininess: 45, specular: 0x304860, depthWrite: false,
}));
tetFaces.renderOrder = 1;
tetFaces.frustumCulled = false;
tetrahedraGroup.add(tetFaces);

const tetEdgeGeometry = geometryWithColors(MAX_TET_COPIES * 12);
const tetEdges = new THREE.LineSegments(tetEdgeGeometry,
  new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false }));
tetEdges.renderOrder = 2;
tetEdges.frustumCulled = false;
tetrahedraGroup.add(tetEdges);

const linkGeometry = geometryWithColors(MAX_LINK_SEGMENTS * 2);
const linkLines = new THREE.LineSegments(linkGeometry,
  new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false }));
linkLines.renderOrder = 3;
linkLines.frustumCulled = false;
linksGroup.add(linkLines);

const crossingGeometry = new THREE.BufferGeometry();
crossingGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_CROSSINGS * 3), 3));
crossingGeometry.getAttribute('position').setUsage(THREE.DynamicDrawUsage);
crossingGeometry.setDrawRange(0, 0);
const crossings = new THREE.Points(crossingGeometry, new THREE.PointsMaterial({
  color: 0xa5efff, size: 0.014, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false,
}));
crossings.renderOrder = 4;
crossings.frustumCulled = false;
linksGroup.add(crossings);

const baryGeometry = new THREE.OctahedronGeometry(0.012, 0);
const baryHaloGeometry = new THREE.OctahedronGeometry(0.024, 0);
const barycenters = new THREE.InstancedMesh(baryGeometry,
  new THREE.MeshBasicMaterial({ color: 0xffd166 }), TETRAHEDRA.length);
const baryHalos = new THREE.InstancedMesh(baryHaloGeometry,
  new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.13, depthWrite: false }),
  TETRAHEDRA.length);
for (const mesh of [barycenters, baryHalos]) {
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  linksGroup.add(mesh);
}

const sphereGeometry = new THREE.SphereGeometry(0.018, 20, 14);
const pointMeshes = [];
const pointLabels = [];
for (let index = 0; index < DEFAULT_POINTS.length; index++) {
  const material = new THREE.MeshStandardMaterial({
    color: POINT_COLORS[index], emissive: POINT_COLORS[index], emissiveIntensity: 0.42,
    roughness: 0.32, metalness: 0.12,
  });
  const sphere = new THREE.Mesh(sphereGeometry, material);
  sphere.renderOrder = 6;
  pointsGroup.add(sphere);
  pointMeshes.push(sphere);

  const label = makeLabel(`P${index}`, '#ffffff', 0.085, 0.042, 0.72);
  label.material.color.setHex(0x9db4d0);
  pointsGroup.add(label);
  pointLabels.push(label);
}
const selectionHalo = new THREE.Mesh(
  new THREE.SphereGeometry(0.038, 16, 12),
  new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.4, depthWrite: false }));
selectionHalo.renderOrder = 7;
pointsGroup.add(selectionHalo);

function writeTetBuffers(copies) {
  const facePos = tetFaceGeometry.getAttribute('position').array;
  const faceCol = tetFaceGeometry.getAttribute('color').array;
  const edgePos = tetEdgeGeometry.getAttribute('position').array;
  const edgeCol = tetEdgeGeometry.getAttribute('color').array;
  let faceVertex = 0;
  let edgeVertex = 0;
  for (const copy of copies.slice(0, MAX_TET_COPIES)) {
    const color = TET_COLORS[copy.tet];
    const intensity = copy.primary ? 1 : 0.4;
    for (const face of TET_FACES) {
      for (const vertexIndex of face) {
        const vertex = copy.vertices[vertexIndex];
        facePos[faceVertex * 3] = vertex[0];
        facePos[faceVertex * 3 + 1] = vertex[1];
        facePos[faceVertex * 3 + 2] = vertex[2];
        faceCol[faceVertex * 3] = color.r * intensity;
        faceCol[faceVertex * 3 + 1] = color.g * intensity;
        faceCol[faceVertex * 3 + 2] = color.b * intensity;
        faceVertex++;
      }
    }
    for (const edge of TET_EDGES) {
      for (const vertexIndex of edge) {
        const vertex = copy.vertices[vertexIndex];
        edgePos[edgeVertex * 3] = vertex[0];
        edgePos[edgeVertex * 3 + 1] = vertex[1];
        edgePos[edgeVertex * 3 + 2] = vertex[2];
        edgeCol[edgeVertex * 3] = color.r * intensity;
        edgeCol[edgeVertex * 3 + 1] = color.g * intensity;
        edgeCol[edgeVertex * 3 + 2] = color.b * intensity;
        edgeVertex++;
      }
    }
  }
  tetFaceGeometry.setDrawRange(0, faceVertex);
  tetEdgeGeometry.setDrawRange(0, edgeVertex);
  tetFaceGeometry.getAttribute('position').needsUpdate = true;
  tetFaceGeometry.getAttribute('color').needsUpdate = true;
  tetEdgeGeometry.getAttribute('position').needsUpdate = true;
  tetEdgeGeometry.getAttribute('color').needsUpdate = true;
  tetFaceGeometry.computeVertexNormals();
}

function writeLinkBuffers(segments) {
  const positions = linkGeometry.getAttribute('position').array;
  const colors = linkGeometry.getAttribute('color').array;
  const crossPositions = crossingGeometry.getAttribute('position').array;
  let vertex = 0;
  let crossingCount = 0;
  for (const segment of segments.slice(0, MAX_LINK_SEGMENTS)) {
    const color = segment.primary ? LINK_COLOR : IMAGE_LINK_COLOR;
    for (const point of [segment.from, segment.to]) {
      positions[vertex * 3] = point[0];
      positions[vertex * 3 + 1] = point[1];
      positions[vertex * 3 + 2] = point[2];
      colors[vertex * 3] = color.r;
      colors[vertex * 3 + 1] = color.g;
      colors[vertex * 3 + 2] = color.b;
      vertex++;
    }
    if (!state.periodic) continue;
    for (let axis = 0; axis < 3; axis++) {
      for (const boundary of [0, 1]) {
        const delta = segment.to[axis] - segment.from[axis];
        if (Math.abs(delta) < 1e-9) continue;
        const t = (boundary - segment.from[axis]) / delta;
        if (t <= 1e-4 || t >= 1 - 1e-4) continue;
        const point = segment.from.map((value, index) => value + t * (segment.to[index] - value));
        if (point.some((value) => value < -1e-6 || value > 1 + 1e-6)) continue;
        if (crossingCount >= MAX_CROSSINGS) continue;
        crossPositions[crossingCount * 3] = point[0];
        crossPositions[crossingCount * 3 + 1] = point[1];
        crossPositions[crossingCount * 3 + 2] = point[2];
        crossingCount++;
      }
    }
  }
  linkGeometry.setDrawRange(0, vertex);
  crossingGeometry.setDrawRange(0, crossingCount);
  linkGeometry.getAttribute('position').needsUpdate = true;
  linkGeometry.getAttribute('color').needsUpdate = true;
  crossingGeometry.getAttribute('position').needsUpdate = true;
}

function writeBarycenterMatrices(barycenterList) {
  const matrix = new THREE.Matrix4();
  barycenterList.forEach((barycenter, index) => {
    matrix.makeTranslation(barycenter[0], barycenter[1], barycenter[2]);
    barycenters.setMatrixAt(index, matrix);
    baryHalos.setMatrixAt(index, matrix);
  });
  barycenters.instanceMatrix.needsUpdate = true;
  baryHalos.instanceMatrix.needsUpdate = true;
}

function updatePointVisuals() {
  state.points.forEach((point, index) => {
    pointMeshes[index].position.set(point[0], point[1], point[2]);
    pointLabels[index].position.set(point[0] + 0.042, point[1] + 0.042, point[2] + 0.042);
  });
  selectionHalo.position.set(...state.points[state.selected]);
  pointMeshes.forEach((mesh, index) => {
    mesh.material.emissiveIntensity = index === state.selected ? 0.95 : 0.4;
    mesh.material.color.copy(POINT_COLORS[index]).multiplyScalar(index === state.selected ? 1.25 : 1);
    pointLabels[index].material.color.setHex(index === state.selected ? 0xffffff : 0x9db4d0);
  });
}

const elements = {
  periodicToggle: document.getElementById('periodic-toggle'),
  modePill: document.getElementById('mode-pill'),
  modeNote: document.getElementById('mode-note'),
  viewportMode: document.getElementById('viewport-mode'),
  viewportSub: document.getElementById('viewport-sub'),
  statPoints: document.getElementById('stat-points'),
  statTets: document.getElementById('stat-tets'),
  statLinks: document.getElementById('stat-links'),
  statImages: document.getElementById('stat-images'),
  layerPoints: document.getElementById('layer-points'),
  layerTetrahedra: document.getElementById('layer-tetrahedra'),
  layerLinks: document.getElementById('layer-links'),
  pointSelect: document.getElementById('point-select'),
  pointForm: document.getElementById('point-form'),
  coordX: document.getElementById('coord-x'),
  coordY: document.getElementById('coord-y'),
  coordZ: document.getElementById('coord-z'),
  editorError: document.getElementById('editor-error'),
  exportBtn: document.getElementById('export-btn'),
  resetBtn: document.getElementById('reset-btn'),
  exportModal: document.getElementById('export-modal'),
  exportOutput: document.getElementById('export-output'),
  exportData: document.getElementById('export-data'),
  exportStatus: document.getElementById('export-status'),
  closeExport: document.getElementById('close-export'),
  downloadBtn: document.getElementById('download-btn'),
  copyBtn: document.getElementById('copy-btn'),
};
const coordInputs = [elements.coordX, elements.coordY, elements.coordZ];
const axisNames = ['X', 'Y', 'Z'];

function updateSelectOptions() {
  if (elements.pointSelect.options.length !== state.points.length) {
    elements.pointSelect.innerHTML = '';
    state.points.forEach((_, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      elements.pointSelect.appendChild(option);
    });
  }
  state.points.forEach((point, index) => {
    elements.pointSelect.options[index].textContent =
      `P${index}  (${point.map(formatCoord).join(', ')})`;
  });
  elements.pointSelect.value = String(state.selected);
}

function syncCoordInputs() {
  coordInputs.forEach((input, axis) => {
    input.value = formatCoord(state.points[state.selected][axis]);
  });
}

function syncControls() {
  elements.periodicToggle.checked = state.periodic;
  elements.layerPoints.checked = state.visibility.points;
  elements.layerTetrahedra.checked = state.visibility.tetrahedra;
  elements.layerLinks.checked = state.visibility.links;
  elements.modePill.textContent = state.periodic ? 'PERIODIC' : 'DIRECT';
  elements.modePill.classList.toggle('direct', !state.periodic);
  elements.viewportMode.textContent = state.periodic ? 'PERIODIC WRAPPING' : 'DIRECT EUCLIDEAN';
  elements.viewportSub.textContent = state.periodic
    ? 'minimum-image barycenters · unwrapped dual links'
    : 'direct barycenters · direct centroid links';
  elements.modeNote.textContent = state.periodic
    ? "Barycenters are wrapped to each tetrahedron's first vertex; shared-face links unwrap across cell boundaries."
    : 'Barycenters are plain means of vertex coordinates; shared-face links are drawn directly between centroids.';
  elements.statPoints.textContent = String(state.points.length);
  elements.statTets.textContent = String(TETRAHEDRA.length);
  elements.statLinks.textContent = String(DUAL_LINKS.length);
  updateSelectOptions();
  syncCoordInputs();
}

function applyVisibility() {
  pointsGroup.visible = state.visibility.points;
  tetrahedraGroup.visible = state.visibility.tetrahedra;
  linksGroup.visible = state.visibility.links;
}

function buildExport() {
  const barycenterList = state.barycenters.length ? state.barycenters : computeBarycenters();
  return {
    mode: state.periodic ? 'periodic' : 'non-periodic',
    periodic: state.periodic,
    unitCell: [0, 1],
    topology: 'fixed 12-tetrahedron triangulation of 9 points in the unit cube',
    points: state.points.map((point) => point.map(round6)),
    tetrahedra: TETRAHEDRA.map((tet) => [...tet]),
    barycenters: barycenterList.map((barycenter) => barycenter.map(round6)),
    links: DUAL_LINKS.map((link) => {
      const { from, to } = linkEndpoints(link, barycenterList);
      return {
        a: link.a, b: link.b, face: [...link.face],
        from: from.map(round6), to: to.map(round6),
      };
    }),
  };
}

function currentExportText() {
  return JSON.stringify(buildExport(), null, 2);
}

function refreshExportData() {
  const text = currentExportText();
  elements.exportData.textContent = text;
  if (!elements.exportModal.hidden) elements.exportOutput.textContent = text;
}

function rebuild() {
  state.barycenters = computeBarycenters();
  state.tetCopies = computeTetCopies();
  state.linkSegments = computeLinkSegments(state.barycenters);
  writeTetBuffers(state.tetCopies);
  writeLinkBuffers(state.linkSegments);
  writeBarycenterMatrices(state.barycenters);
  updatePointVisuals();
  elements.statImages.textContent = String(
    state.tetCopies.filter((copy) => !copy.primary).length +
    state.linkSegments.filter((segment) => !segment.primary).length);
  syncControls();
  applyVisibility();
  updateSelectOptions();
  refreshExportData();
}

const DECIMAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
function validateCoordinates(rawValues) {
  const values = [];
  for (let axis = 0; axis < 3; axis++) {
    const raw = String(rawValues[axis] ?? '').trim();
    const name = axisNames[axis];
    if (!DECIMAL.test(raw)) {
      return { error: `${name}: "${raw || '(empty)'}" is not a number. Enter a value from 0 to 1.`, axis };
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      return { error: `${name}: "${raw}" is not a finite number. Enter a value from 0 to 1.`, axis };
    }
    if (value < 0 || value > 1) {
      return { error: `${name} = ${raw} is outside the unit cube [0, 1]. Enter a value from 0 to 1.`, axis };
    }
    values.push(value);
  }
  return { values };
}

function clearValidation() {
  elements.editorError.textContent = '';
  elements.editorError.classList.remove('visible');
  elements.pointForm.classList.remove('invalid');
  coordInputs.forEach((input) => {
    input.classList.remove('invalid');
    input.removeAttribute('aria-invalid');
  });
}

function showValidationError(result) {
  elements.editorError.textContent = result.error;
  elements.editorError.classList.add('visible');
  elements.pointForm.classList.add('invalid');
  if (result.axis !== undefined) {
    coordInputs[result.axis].classList.add('invalid');
    coordInputs[result.axis].setAttribute('aria-invalid', 'true');
  }
}

function applyCoordinates(rawValues) {
  const result = validateCoordinates(rawValues);
  if (result.error) {
    showValidationError(result);
    return false;
  }
  clearValidation();
  state.points[state.selected] = result.values;
  rebuild();
  return true;
}

function resetWorkbench() {
  state.points = DEFAULT_POINTS.map((point) => [...point]);
  state.periodic = true;
  state.visibility = { points: true, tetrahedra: true, links: true };
  state.selected = 0;
  clearValidation();
  elements.exportStatus.textContent = '';
  rebuild();
}

function downloadExport() {
  const blob = new Blob([currentExportText()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'periodic-centroid-cell.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  elements.exportStatus.textContent = 'Download started';
}
function openExport() {
  elements.exportOutput.textContent = currentExportText();
  elements.exportModal.hidden = false;
  refreshExportData();
  downloadExport();
}
function closeExport() {
  elements.exportModal.hidden = true;
  elements.exportStatus.textContent = '';
}

elements.periodicToggle.addEventListener('change', (event) => {
  state.periodic = event.target.checked;
  clearValidation();
  rebuild();
});
for (const [input, layer] of [
  [elements.layerPoints, 'points'],
  [elements.layerTetrahedra, 'tetrahedra'],
  [elements.layerLinks, 'links'],
]) {
  input.addEventListener('change', (event) => {
    state.visibility[layer] = event.target.checked;
    applyVisibility();
  });
}
elements.pointSelect.addEventListener('change', (event) => {
  state.selected = Number(event.target.value);
  clearValidation();
  syncCoordInputs();
  updatePointVisuals();
});
elements.pointForm.addEventListener('submit', (event) => {
  event.preventDefault();
  applyCoordinates(coordInputs.map((input) => input.value));
});
coordInputs.forEach((input) => input.addEventListener('input', () => {
  input.classList.remove('invalid');
  input.removeAttribute('aria-invalid');
}));
elements.exportBtn.addEventListener('click', openExport);
elements.closeExport.addEventListener('click', closeExport);
elements.exportModal.addEventListener('click', (event) => {
  if (event.target === elements.exportModal) closeExport();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !elements.exportModal.hidden) closeExport();
});
elements.downloadBtn.addEventListener('click', downloadExport);
elements.copyBtn.addEventListener('click', async () => {
  const text = currentExportText();
  try {
    await navigator.clipboard.writeText(text);
    elements.exportStatus.textContent = 'JSON copied';
  } catch {
    elements.exportOutput.focus();
    elements.exportOutput.select?.();
    elements.exportStatus.textContent = 'Select the JSON to copy';
  }
});
elements.resetBtn.addEventListener('click', resetWorkbench);

function resize() {
  const width = viewport.clientWidth;
  const height = viewport.clientHeight;
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}
new ResizeObserver(resize).observe(viewport);
window.addEventListener('resize', resize);
resize();

rebuild();

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  controls.update();
  selectionHalo.scale.setScalar(1 + 0.07 * Math.sin(clock.getElapsedTime() * 2.1));
  renderer.render(scene, camera);
}
animate();

window.workbench = {
  scene, camera, controls, renderer,
  getExport: buildExport,
  getState: () => ({
    periodic: state.periodic,
    points: state.points.map((point) => [...point]),
    tetrahedra: TETRAHEDRA.map((tet) => [...tet]),
    barycenters: state.barycenters.map((barycenter) => [...barycenter]),
    links: DUAL_LINKS.map((link) => ({ ...link, face: [...link.face] })),
    visibility: { ...state.visibility },
    selected: state.selected,
    imageCount: Number(elements.statImages.textContent),
    cameraPosition: camera.position.toArray(),
  }),
  objectCount: () => {
    let count = 0;
    scene.traverse(() => count++);
    return count;
  },
  setMode: (value) => {
    state.periodic = Boolean(value);
    elements.periodicToggle.checked = state.periodic;
    clearValidation();
    rebuild();
  },
  setVisibility: (layer, value) => {
    if (!(layer in state.visibility)) return;
    state.visibility[layer] = Boolean(value);
    syncControls();
    applyVisibility();
  },
  setPoint: (index, coordinates) => {
    if (!Number.isInteger(index) || index < 0 || index >= state.points.length) return false;
    state.selected = index;
    return applyCoordinates(coordinates);
  },
  applyCoordinates,
  reset: resetWorkbench,
};
