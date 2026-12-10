import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* ------------------------------------------------------------------ data */

const DEFAULT_POINTS = [
  { id: '000', coords: [0.18, 0.18, 0.18] },
  { id: '100', coords: [0.82, 0.18, 0.18] },
  { id: '010', coords: [0.18, 0.82, 0.18] },
  { id: '110', coords: [0.82, 0.82, 0.18] },
  { id: '001', coords: [0.18, 0.18, 0.82] },
  { id: '101', coords: [0.82, 0.18, 0.82] },
  { id: '011', coords: [0.18, 0.82, 0.82] },
  { id: '111', coords: [0.82, 0.82, 0.82] },
  { id: 'C', coords: [0.5, 0.5, 0.5] }
];

const TETRAHEDRA = [
  ['000', '100', '110', 'C'],
  ['000', '110', '010', 'C'],
  ['001', '101', '111', 'C'],
  ['001', '111', '011', 'C'],
  ['000', '100', '101', 'C'],
  ['000', '101', '001', 'C'],
  ['010', '110', '111', 'C'],
  ['010', '111', '011', 'C'],
  ['000', '010', '011', 'C'],
  ['000', '011', '001', 'C'],
  ['100', '110', '111', 'C'],
  ['100', '111', '101', 'C']
];

const POINT_INDEX = new Map(DEFAULT_POINTS.map((point, index) => [point.id, index]));
const COORDINATE_IDS = ['coordX', 'coordY', 'coordZ'];
const AXIS_NAMES = ['X', 'Y', 'Z'];
const UP = new THREE.Vector3(0, 1, 0);

const state = {
  periodic: true,
  points: DEFAULT_POINTS.map((point) => ({ id: point.id, coords: point.coords.slice() })),
  selected: 0,
  visibility: { points: true, tets: true, links: true }
};

let derived = null;
let scene;
let camera;
let renderer;
let controls;
let clock;
let glowTexture;
let ringTexture;
let dust;
let selectionHalo;
let selectionLabel;
let selectionLabelCanvas;
let selectionLabelTexture;
let toastTimer = null;

const groups = {};
const pointSpheres = [];
const tetraMeshes = [];
const tetraEdgeLines = [];
const baryMarkers = [];
const baryGlows = [];
const linkMeshes = [];
const ghostMarkers = [];
let internalCoreMaterial;
let crossingCoreMaterial;
let internalGlowMaterial;
let crossingGlowMaterial;

const dom = {
  stage: document.getElementById('stage'),
  canvas: document.getElementById('scene'),
  periodicToggle: document.getElementById('periodicToggle'),
  modeHint: document.getElementById('modeHint'),
  modeChip: document.getElementById('modeChip'),
  modeChipText: document.getElementById('modeChipText'),
  liveMode: document.getElementById('liveMode'),
  readoutNote: document.getElementById('readoutNote'),
  visPoints: document.getElementById('visPoints'),
  visTets: document.getElementById('visTets'),
  visLinks: document.getElementById('visLinks'),
  pointSelect: document.getElementById('pointSelect'),
  coordX: document.getElementById('coordX'),
  coordY: document.getElementById('coordY'),
  coordZ: document.getElementById('coordZ'),
  applyBtn: document.getElementById('applyBtn'),
  errorMsg: document.getElementById('errorMsg'),
  exportBtn: document.getElementById('exportBtn'),
  resetBtn: document.getElementById('resetBtn'),
  statLinks: document.getElementById('statLinks'),
  toast: document.getElementById('toast')
};

/* --------------------------------------------------------------- geometry */

function wrapCoordinate(value) {
  return value - Math.round(value);
}

function average(vertices) {
  return [0, 1, 2].map((axis) => (
    vertices.reduce((sum, vertex) => sum + vertex[axis], 0) / vertices.length
  ));
}

function periodicBarycenter(vertices) {
  const origin = vertices[0];
  const offsets = vertices.map((vertex) => (
    [0, 1, 2].map((axis) => wrapCoordinate(vertex[axis] - origin[axis]))
  ));
  const meanOffset = average(offsets);
  return origin.map((value, axis) => value + meanOffset[axis]);
}

function barycenterFor(vertices) {
  return state.periodic ? periodicBarycenter(vertices) : average(vertices);
}

function tetraVertices(tetrahedron) {
  return tetrahedron.map((id) => state.points[POINT_INDEX.get(id)].coords);
}

function computeDerived() {
  const barycenters = TETRAHEDRA.map((tetrahedron) => barycenterFor(tetraVertices(tetrahedron)));
  const links = [];

  for (let a = 0; a < TETRAHEDRA.length; a += 1) {
    for (let b = a + 1; b < TETRAHEDRA.length; b += 1) {
      const sharedFace = TETRAHEDRA[a]
        .filter((id) => TETRAHEDRA[b].includes(id))
        .sort();

      if (sharedFace.length !== 3) continue;

      const from = barycenters[a].slice();
      let to = barycenters[b].slice();

      if (state.periodic) {
        to = from.map((value, axis) => value + wrapCoordinate(barycenters[b][axis] - value));
      }

      const delta = to.map((value, axis) => value - from[axis]);
      const length = Math.hypot(...delta);

      links.push({ a, b, sharedFace, from, to, length });
    }
  }

  return { barycenters, links };
}

function centered(coords) {
  return new THREE.Vector3(coords[0] - 0.5, coords[1] - 0.5, coords[2] - 0.5);
}

function round(value) {
  return Math.round(value * 1e6) / 1e6;
}

function formatCoord(value) {
  return String(round(value));
}

/* ------------------------------------------------------------------ scene */

function makeRadialTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.18, 'rgba(255,255,255,0.78)');
  gradient.addColorStop(0.48, 'rgba(255,255,255,0.22)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeRingTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, 128, 128);
  context.strokeStyle = 'rgba(255,255,255,0.95)';
  context.lineWidth = 5;
  context.shadowColor = 'rgba(255,255,255,0.9)';
  context.shadowBlur = 12;
  context.beginPath();
  context.arc(64, 64, 46, 0, Math.PI * 2);
  context.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function colorToCss(color) {
  return `#${color.toString(16).padStart(6, '0')}`;
}

function makeTextSprite(text, color, scale = 0.16) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, 256, 128);
  context.font = '700 92px "Segoe UI", Inter, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.shadowColor = color;
  context.shadowBlur = 18;
  context.fillStyle = color;
  context.fillText(text, 128, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    depthTest: false
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(scale, scale * 0.5, 1);
  sprite.renderOrder = 20;
  return sprite;
}

function makeSelectionLabel() {
  selectionLabelCanvas = document.createElement('canvas');
  selectionLabelCanvas.width = 256;
  selectionLabelCanvas.height = 96;
  selectionLabelTexture = new THREE.CanvasTexture(selectionLabelCanvas);
  selectionLabelTexture.colorSpace = THREE.SRGBColorSpace;
  selectionLabelTexture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({
    map: selectionLabelTexture,
    transparent: true,
    depthWrite: false,
    depthTest: false
  });
  selectionLabel = new THREE.Sprite(material);
  selectionLabel.scale.set(0.23, 0.086, 1);
  selectionLabel.renderOrder = 21;
}

function drawSelectionLabel(text) {
  const context = selectionLabelCanvas.getContext('2d');
  context.clearRect(0, 0, 256, 96);
  context.fillStyle = 'rgba(5, 12, 22, 0.82)';
  context.strokeStyle = 'rgba(94, 234, 212, 0.7)';
  context.lineWidth = 2;
  const x = 20;
  const y = 12;
  const width = 216;
  const height = 64;
  const radius = 18;
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
  context.fill();
  context.stroke();
  context.font = '700 38px "Segoe UI", Inter, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.shadowColor = 'rgba(94, 234, 212, 0.8)';
  context.shadowBlur = 12;
  context.fillStyle = '#9dfff1';
  context.fillText(text, 128, 46);
  selectionLabelTexture.needsUpdate = true;
}

function addAxis(direction, color, label) {
  const origin = new THREE.Vector3(-0.56, -0.56, -0.56);
  const normalized = direction.clone().normalize();
  const arrow = new THREE.ArrowHelper(normalized, origin, 1.16, color, 0.064, 0.036);
  arrow.line.material.transparent = true;
  arrow.line.material.opacity = 0.9;
  arrow.cone.material.transparent = true;
  arrow.cone.material.opacity = 0.95;
  arrow.renderOrder = 8;
  scene.add(arrow);

  const labelSprite = makeTextSprite(label, colorToCss(color), 0.17);
  labelSprite.position.copy(origin).add(normalized.clone().multiplyScalar(1.28));
  scene.add(labelSprite);
}

function buildScene() {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(38, 1, 0.01, 100);
  renderer = new THREE.WebGLRenderer({
    canvas: dom.canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  controls = new OrbitControls(camera, dom.canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.rotateSpeed = 0.72;
  controls.zoomSpeed = 0.85;
  controls.panSpeed = 0.65;
  controls.minDistance = 1.35;
  controls.maxDistance = 9;
  controls.target.set(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xa8c2ff, 0x070b13, 1.5));

  const key = new THREE.DirectionalLight(0xffffff, 2.6);
  key.position.set(2.6, 3.8, 4.2);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0x6d8cff, 1.8);
  fill.position.set(-3.2, -1.2, -2.2);
  scene.add(fill);

  const rim = new THREE.PointLight(0x5eead4, 9, 7, 2);
  rim.position.set(1.8, 1.2, 1.9);
  scene.add(rim);

  glowTexture = makeRadialTexture();
  ringTexture = makeRingTexture();

  const floorGlow = new THREE.Mesh(
    new THREE.CircleGeometry(2.5, 64),
    new THREE.MeshBasicMaterial({
      map: glowTexture,
      color: 0x2f5cff,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  );
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.y = -0.63;
  floorGlow.renderOrder = 0;
  scene.add(floorGlow);

  const polarGrid = new THREE.PolarGridHelper(2.15, 16, 5, 64, 0x2b3f63, 0x172238);
  polarGrid.position.y = -0.615;
  polarGrid.material.transparent = true;
  polarGrid.material.opacity = 0.26;
  polarGrid.material.depthWrite = false;
  polarGrid.renderOrder = 0;
  scene.add(polarGrid);

  const dustGeometry = new THREE.BufferGeometry();
  const dustPositions = new Float32Array(260 * 3);
  for (let index = 0; index < 260; index += 1) {
    const radius = 1.6 + Math.random() * 2.9;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    dustPositions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
    dustPositions[index * 3 + 1] = radius * Math.cos(phi) * 0.6;
    dustPositions[index * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dust = new THREE.Points(
    dustGeometry,
    new THREE.PointsMaterial({
      color: 0x8fb4ff,
      size: 0.013,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  );
  dust.renderOrder = 0;
  scene.add(dust);

  const cubeEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
    new THREE.LineBasicMaterial({
      color: 0x6d8fc9,
      transparent: true,
      opacity: 0.56,
      depthWrite: false
    })
  );
  cubeEdges.renderOrder = 1;
  scene.add(cubeEdges);

  addAxis(new THREE.Vector3(1, 0, 0), 0xff6b6b, 'X');
  addAxis(new THREE.Vector3(0, 1, 0), 0x51d88a, 'Y');
  addAxis(new THREE.Vector3(0, 0, 1), 0x6ea8ff, 'Z');

  groups.points = new THREE.Group();
  groups.tets = new THREE.Group();
  groups.bary = new THREE.Group();
  groups.links = new THREE.Group();
  groups.ghosts = new THREE.Group();
  groups.selection = new THREE.Group();
  scene.add(groups.points, groups.tets, groups.bary, groups.links, groups.ghosts, groups.selection);

  const pointGeometry = new THREE.SphereGeometry(0.018, 24, 18);
  state.points.forEach((_, index) => {
    const material = new THREE.MeshPhysicalMaterial({
      color: 0xeaf2ff,
      roughness: 0.22,
      metalness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.16,
      emissive: 0x182740,
      emissiveIntensity: 0.55
    });
    const sphere = new THREE.Mesh(pointGeometry, material);
    sphere.userData.pointIndex = index;
    sphere.renderOrder = 6;
    groups.points.add(sphere);
    pointSpheres.push(sphere);
  });

  const tetraPalette = [0x5b8cff, 0x7c6dff, 0x4f9dff, 0x9b6dff];
  TETRAHEDRA.forEach((_, index) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(36), 3));
    const material = new THREE.MeshPhysicalMaterial({
      color: tetraPalette[index % tetraPalette.length],
      transparent: true,
      opacity: 0.16,
      roughness: 0.18,
      metalness: 0.06,
      clearcoat: 0.75,
      clearcoatRoughness: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
      emissive: 0x101a3a,
      emissiveIntensity: 0.45
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 2;
    groups.tets.add(mesh);
    tetraMeshes.push(mesh);

    const edgeGeometry = new THREE.BufferGeometry();
    edgeGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(36), 3));
    const edges = new THREE.LineSegments(
      edgeGeometry,
      new THREE.LineBasicMaterial({
        color: 0x8fa8ff,
        transparent: true,
        opacity: 0.25,
        depthWrite: false
      })
    );
    edges.renderOrder = 3;
    groups.tets.add(edges);
    tetraEdgeLines.push(edges);
  });

  const baryGeometry = new THREE.SphereGeometry(0.0125, 18, 14);
  for (let index = 0; index < TETRAHEDRA.length; index += 1) {
    const marker = new THREE.Mesh(
      baryGeometry,
      new THREE.MeshBasicMaterial({ color: 0xffc24d })
    );
    marker.renderOrder = 5;
    groups.bary.add(marker);
    baryMarkers.push(marker);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffb020,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    glow.scale.set(0.105, 0.105, 1);
    glow.renderOrder = 4;
    groups.bary.add(glow);
    baryGlows.push(glow);
  }

  const linkCoreGeometry = new THREE.CylinderGeometry(0.0042, 0.0042, 1, 8, 1, true);
  const linkGlowGeometry = new THREE.CylinderGeometry(0.012, 0.012, 1, 8, 1, true);
  internalCoreMaterial = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.92,
    depthWrite: false
  });
  crossingCoreMaterial = new THREE.MeshBasicMaterial({
    color: 0xffb347,
    transparent: true,
    opacity: 0.9,
    depthWrite: false
  });
  internalGlowMaterial = new THREE.MeshBasicMaterial({
    color: 0xffa51f,
    transparent: true,
    opacity: 0.085,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  crossingGlowMaterial = new THREE.MeshBasicMaterial({
    color: 0xff8a1f,
    transparent: true,
    opacity: 0.05,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  for (let index = 0; index < 18; index += 1) {
    const glow = new THREE.Mesh(linkGlowGeometry, internalGlowMaterial);
    glow.renderOrder = 3;
    groups.links.add(glow);

    const core = new THREE.Mesh(linkCoreGeometry, internalCoreMaterial);
    core.renderOrder = 4;
    groups.links.add(core);

    linkMeshes.push({ core, glow });

    const ghost = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffc24d,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    ghost.scale.set(0.052, 0.052, 1);
    ghost.renderOrder = 4;
    ghost.visible = false;
    groups.ghosts.add(ghost);
    ghostMarkers.push(ghost);
  }

  selectionHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: ringTexture,
    color: 0x5eead4,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    depthTest: false,
    blending: THREE.NormalBlending
  }));
  selectionHalo.scale.set(0.082, 0.082, 1);
  selectionHalo.renderOrder = 12;
  groups.selection.add(selectionHalo);

  makeSelectionLabel();
  groups.selection.add(selectionLabel);

  clock = new THREE.Clock();
}

/* ---------------------------------------------------------------- updates */

function updateTetraGeometry(mesh, edges, vertices) {
  const positions = mesh.geometry.attributes.position;
  const edgePositions = edges.geometry.attributes.position;
  const faces = [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]];
  const edgePairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];

  let offset = 0;
  faces.forEach((face) => {
    face.forEach((vertexIndex) => {
      const vertex = centered(vertices[vertexIndex]);
      positions.setXYZ(offset, vertex.x, vertex.y, vertex.z);
      offset += 1;
    });
  });

  offset = 0;
  edgePairs.forEach(([a, b]) => {
    const first = centered(vertices[a]);
    const second = centered(vertices[b]);
    edgePositions.setXYZ(offset, first.x, first.y, first.z);
    edgePositions.setXYZ(offset + 1, second.x, second.y, second.z);
    offset += 2;
  });

  positions.needsUpdate = true;
  edgePositions.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
  mesh.geometry.computeBoundingSphere();
  edges.geometry.computeBoundingSphere();
}

function setLinkTransform(mesh, from, to) {
  const start = centered(from);
  const end = centered(to);
  const delta = end.clone().sub(start);
  const length = Math.max(delta.length(), 0.0001);
  const midpoint = start.clone().add(end).multiplyScalar(0.5);
  const direction = delta.normalize();

  mesh.position.copy(midpoint);
  mesh.quaternion.setFromUnitVectors(UP, direction);
  mesh.scale.set(1, length, 1);
}

function arraysEqual(a, b) {
  return a.every((value, index) => Math.abs(value - b[index]) < 1e-7);
}

function updateAll() {
  derived = computeDerived();

  state.points.forEach((point, index) => {
    pointSpheres[index].position.copy(centered(point.coords));
  });

  TETRAHEDRA.forEach((tetrahedron, index) => {
    updateTetraGeometry(tetraMeshes[index], tetraEdgeLines[index], tetraVertices(tetrahedron));
  });

  derived.barycenters.forEach((coords, index) => {
    baryMarkers[index].position.copy(centered(coords));
    baryGlows[index].position.copy(centered(coords));
  });

  derived.links.forEach((link, index) => {
    const meshes = linkMeshes[index];
    if (!meshes) return;
    setLinkTransform(meshes.core, link.from, link.to);
    setLinkTransform(meshes.glow, link.from, link.to);

    const ghost = ghostMarkers[index];
    const isPeriodicImage = state.periodic && !arraysEqual(link.to, derived.barycenters[link.b]);
    const crossesBoundary = isPeriodicImage;
    meshes.core.material = crossesBoundary ? crossingCoreMaterial : internalCoreMaterial;
    meshes.glow.material = crossesBoundary ? crossingGlowMaterial : internalGlowMaterial;

    ghost.visible = isPeriodicImage;
    if (isPeriodicImage) {
      ghost.position.copy(centered(link.to));
    }
  });

  updateSelection();
  dom.statLinks.textContent = String(derived.links.length);
}

function updateSelection() {
  const point = state.points[state.selected];
  const position = centered(point.coords);

  pointSpheres.forEach((sphere, index) => {
    const isSelected = index === state.selected;
    const material = sphere.material;
    material.color.set(isSelected ? 0x5eead4 : 0xeaf2ff);
    material.emissive.set(isSelected ? 0x2dd4bf : 0x182740);
    material.emissiveIntensity = isSelected ? 0.9 : 0.55;
    sphere.scale.setScalar(isSelected ? 1.38 : 1);
  });

  selectionHalo.position.copy(position);
  selectionLabel.position.copy(position).add(new THREE.Vector3(0, 0.082, 0));
  drawSelectionLabel(point.id);
}

function applyVisibility() {
  state.visibility.points = dom.visPoints.checked;
  state.visibility.tets = dom.visTets.checked;
  state.visibility.links = dom.visLinks.checked;

  groups.points.visible = state.visibility.points;
  groups.tets.visible = state.visibility.tets;
  groups.links.visible = state.visibility.links;
  groups.ghosts.visible = state.visibility.links;
  groups.selection.visible = state.visibility.points;
}

function updateModeUI() {
  dom.modeHint.textContent = state.periodic
    ? 'Minimum-image barycenters · unwrapped dual links'
    : 'Euclidean barycenters · direct dual links';
  dom.liveMode.textContent = state.periodic ? 'Periodic' : 'Euclidean';
  dom.liveMode.classList.toggle('euclidean', !state.periodic);
  dom.modeChipText.textContent = state.periodic ? 'Periodic' : 'Euclidean';
  dom.modeChip.classList.toggle('euclidean', !state.periodic);
  dom.readoutNote.textContent = state.periodic
    ? 'Barycenters use minimum-image wrapping. Dual links follow the shortest periodic path and may extend beyond the cell.'
    : 'Barycenters and dual links use direct Euclidean coordinates.';
}

/* -------------------------------------------------------------------- UI */

function populatePointSelect() {
  dom.pointSelect.innerHTML = '';
  state.points.forEach((point, index) => {
    const option = document.createElement('option');
    option.value = String(index);
    option.textContent = `${point.id}  ·  (${point.coords.map(formatCoord).join(', ')})`;
    dom.pointSelect.appendChild(option);
  });
  dom.pointSelect.value = String(state.selected);
}

function loadSelectedInputs() {
  const point = state.points[state.selected];
  dom.coordX.value = formatCoord(point.coords[0]);
  dom.coordY.value = formatCoord(point.coords[1]);
  dom.coordZ.value = formatCoord(point.coords[2]);
  clearError();
}

function selectPoint(index) {
  state.selected = index;
  dom.pointSelect.value = String(index);
  loadSelectedInputs();
  updateSelection();
}

function showError(message) {
  dom.errorMsg.textContent = message;
  dom.errorMsg.hidden = false;
}

function clearError() {
  dom.errorMsg.hidden = true;
  dom.errorMsg.textContent = '';
  COORDINATE_IDS.forEach((id) => {
    dom[id].classList.remove('invalid');
    dom[id].removeAttribute('aria-invalid');
  });
}

function applyCoordinates() {
  const inputs = COORDINATE_IDS.map((id) => dom[id]);
  const values = [];
  const errors = [];

  inputs.forEach((input, index) => {
    const axis = AXIS_NAMES[index];
    const text = input.value.trim();
    input.classList.remove('invalid');
    input.removeAttribute('aria-invalid');

    if (text === '') {
      errors.push(`${axis} is required.`);
      values.push(null);
      return;
    }

    const value = Number(text);
    if (!Number.isFinite(value)) {
      errors.push(`${axis} must be a number.`);
      values.push(null);
      return;
    }

    if (value < 0 || value > 1) {
      errors.push(`${axis} must be between 0 and 1.`);
      values.push(null);
      return;
    }

    values.push(value);
  });

  if (errors.length > 0) {
    inputs.forEach((input, index) => {
      if (values[index] === null) {
        input.classList.add('invalid');
        input.setAttribute('aria-invalid', 'true');
      }
    });
    showError(errors.join(' '));
    return;
  }

  const point = state.points[state.selected];
  point.coords = values.map((value) => round(value));
  dom.coordX.value = formatCoord(point.coords[0]);
  dom.coordY.value = formatCoord(point.coords[1]);
  dom.coordZ.value = formatCoord(point.coords[2]);
  clearError();
  populatePointSelect();
  updateAll();
  showToast(`${point.id} updated`);
}

function showToast(message) {
  dom.toast.textContent = message;
  dom.toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    dom.toast.classList.remove('show');
  }, 2200);
}

function buildExport() {
  const data = derived || computeDerived();
  return {
    mode: state.periodic ? 'periodic' : 'non-periodic',
    periodic: state.periodic,
    points: state.points.map((point) => ({
      id: point.id,
      coordinates: point.coords.map(round)
    })),
    tetrahedra: TETRAHEDRA.map((tetrahedron) => tetrahedron.slice()),
    barycenters: data.barycenters.map((coords, index) => ({
      tetrahedron: index,
      coordinates: coords.map(round)
    })),
    links: data.links.map((link) => ({
      a: link.a,
      b: link.b,
      sharedFace: link.sharedFace.slice(),
      from: link.from.map(round),
      to: link.to.map(round),
      length: round(link.length)
    }))
  };
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(buildExport(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `centroid-cell-${state.periodic ? 'periodic' : 'non-periodic'}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('JSON exported');
}

function resetAll() {
  state.periodic = true;
  state.points = DEFAULT_POINTS.map((point) => ({ id: point.id, coords: point.coords.slice() }));
  state.selected = 0;

  dom.periodicToggle.checked = true;
  dom.visPoints.checked = true;
  dom.visTets.checked = true;
  dom.visLinks.checked = true;

  populatePointSelect();
  loadSelectedInputs();
  applyVisibility();
  updateModeUI();
  updateAll();
  showToast('Reset to defaults');
}

function bindUI() {
  dom.periodicToggle.addEventListener('change', () => {
    state.periodic = dom.periodicToggle.checked;
    updateModeUI();
    updateAll();
    showToast(state.periodic ? 'Periodic boundaries enabled' : 'Euclidean mode enabled');
  });

  [dom.visPoints, dom.visTets, dom.visLinks].forEach((checkbox) => {
    checkbox.addEventListener('change', applyVisibility);
  });

  dom.pointSelect.addEventListener('change', () => {
    selectPoint(Number(dom.pointSelect.value));
  });

  dom.applyBtn.addEventListener('click', applyCoordinates);

  COORDINATE_IDS.forEach((id) => {
    const input = dom[id];
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        applyCoordinates();
      }
    });
    input.addEventListener('input', () => {
      input.classList.remove('invalid');
      input.removeAttribute('aria-invalid');
    });
  });

  dom.exportBtn.addEventListener('click', exportJSON);
  dom.resetBtn.addEventListener('click', resetAll);

  dom.canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerDown = null;

  dom.canvas.addEventListener('pointerdown', (event) => {
    pointerDown = { x: event.clientX, y: event.clientY };
    dom.canvas.style.cursor = 'grabbing';
  });

  dom.canvas.addEventListener('pointerup', (event) => {
    dom.canvas.style.cursor = 'grab';
    if (!pointerDown) return;
    const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
    pointerDown = null;
    if (moved > 5) return;

    const rect = dom.canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pointSpheres, false);
    if (hits.length > 0) {
      selectPoint(hits[0].object.userData.pointIndex);
    }
  });

  dom.canvas.addEventListener('pointerleave', () => {
    dom.canvas.style.cursor = 'grab';
    pointerDown = null;
  });
}

/* ------------------------------------------------------------------- loop */

function resize() {
  const width = dom.stage.clientWidth;
  const height = dom.stage.clientHeight;
  if (width === 0 || height === 0) return;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function fitCamera() {
  const width = dom.stage.clientWidth;
  const height = dom.stage.clientHeight;
  if (width === 0 || height === 0) return;

  const aspect = width / height;
  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
  const limitingFov = Math.min(verticalFov, horizontalFov);
  const radius = 1.18;
  const distance = (radius / Math.sin(limitingFov / 2)) * 0.95;
  const direction = new THREE.Vector3(1.45, 1.05, 1.65).normalize();

  camera.position.copy(direction.multiplyScalar(distance));
  camera.lookAt(0, 0, 0);
  controls.target.set(0, 0, 0);
  controls.update();
}

function animate() {
  const elapsed = clock.getElapsedTime();

  controls.update();

  const haloScale = 0.082 * (1 + Math.sin(elapsed * 2.6) * 0.08);
  selectionHalo.scale.set(haloScale, haloScale, 1);
  selectionHalo.material.opacity = 0.52 + Math.sin(elapsed * 2.6) * 0.14;

  baryGlows.forEach((glow, index) => {
    const scale = 0.105 * (1 + Math.sin(elapsed * 1.9 + index * 0.65) * 0.055);
    glow.scale.set(scale, scale, 1);
  });

  dust.rotation.y = elapsed * 0.008;
  dust.rotation.x = Math.sin(elapsed * 0.06) * 0.018;

  renderer.render(scene, camera);
}

function init() {
  buildScene();
  bindUI();
  populatePointSelect();
  updateModeUI();
  loadSelectedInputs();
  applyVisibility();
  updateAll();
  resize();
  fitCamera();
  renderer.setAnimationLoop(animate);

  window.__centroidScene = scene;
  window.__centroidCamera = camera;
  window.__centroidRenderer = renderer;

  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => resize());
    observer.observe(dom.stage);
  } else {
    window.addEventListener('resize', resize);
  }
}

window.centroidWorkbench = {
  getState: () => ({
    periodic: state.periodic,
    points: state.points.map((point) => ({ id: point.id, coordinates: point.coords.slice() })),
    tetrahedra: TETRAHEDRA.map((tetrahedron) => tetrahedron.slice()),
    barycenters: derived.barycenters.map((coords) => coords.map(round)),
    links: derived.links.map((link) => ({
      a: link.a,
      b: link.b,
      sharedFace: link.sharedFace.slice(),
      from: link.from.map(round),
      to: link.to.map(round),
      length: round(link.length)
    }))
  }),
  exportData: buildExport,
  setPoint: (id, coords) => {
    const index = POINT_INDEX.get(id);
    if (index === undefined || !Array.isArray(coords) || coords.length !== 3) return false;
    if (coords.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) return false;
    state.points[index].coords = coords.map((value) => round(value));
    if (state.selected === index) loadSelectedInputs();
    populatePointSelect();
    updateAll();
    return true;
  },
  setPeriodic: (value) => {
    state.periodic = Boolean(value);
    dom.periodicToggle.checked = state.periodic;
    updateModeUI();
    updateAll();
  },
  reset: resetAll
};

init();
