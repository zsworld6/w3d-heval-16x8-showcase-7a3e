import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const ROOM = Object.freeze({ halfWidth: 8, halfDepth: 6, margin: 0.35 });
const LIMITS = Object.freeze({ x: ROOM.halfWidth - ROOM.margin, z: ROOM.halfDepth - ROOM.margin, rotation: 180 });
const SNAPSHOT_FORMAT = 'exhibit-layout-snapshot';
const SNAPSHOT_VERSION = 1;
const REVISIONS_KEY = 'exhibit-layout-studio.revisions.v1';
const EPSILON = 1e-4;

const dom = {
  viewport: document.getElementById('viewport'),
  toastStack: document.getElementById('toastStack'),
  elementSelect: document.getElementById('elementSelect'),
  hierarchyTree: document.getElementById('hierarchyTree'),
  treeCount: document.getElementById('treeCount'),
  selectedBadge: document.getElementById('selectedBadge'),
  selectedDescription: document.getElementById('selectedDescription'),
  xInput: document.getElementById('xInput'),
  zInput: document.getElementById('zInput'),
  rotationInput: document.getElementById('rotationInput'),
  xRange: document.getElementById('xRange'),
  zRange: document.getElementById('zRange'),
  boundsNote: document.getElementById('boundsNote'),
  visibilityToggle: document.getElementById('visibilityToggle'),
  visibilityStatus: document.getElementById('visibilityStatus'),
  revisionName: document.getElementById('revisionName'),
  revisionSelect: document.getElementById('revisionSelect'),
  revisionCount: document.getElementById('revisionCount'),
  saveRevision: document.getElementById('saveRevision'),
  loadRevision: document.getElementById('loadRevision'),
  deleteRevision: document.getElementById('deleteRevision'),
  resetScene: document.getElementById('resetScene'),
  exportJson: document.getElementById('exportJson'),
  importJson: document.getElementById('importJson'),
  fileInput: document.getElementById('fileInput'),
};

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function round(value, digits = 4) {
  const scale = 10 ** digits;
  const result = Math.round(value * scale) / scale;
  return Object.is(result, -0) ? 0 : result;
}

function approximatelyEqual(left, right, tolerance = EPSILON) {
  return Math.abs(left - right) <= tolerance;
}

function signed(value, digits = 2) {
  const result = round(value, digits);
  return `${result < 0 ? '−' : ''}${Math.abs(result).toFixed(digits)}`;
}

function inputValue(value) {
  return String(round(value, 2));
}

function degreeText(value) {
  return `${round(value, 2)}°`;
}

function showToast(message, kind = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${kind}`;
  toast.textContent = message;
  dom.toastStack.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add('is-visible'));
  while (dom.toastStack.children.length > 4) dom.toastStack.firstElementChild.remove();
  setTimeout(() => {
    toast.classList.remove('is-visible');
    setTimeout(() => toast.remove(), 220);
  }, 3400);
}

function mulberry32(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let mixed = value;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function configureTexture(texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  texture.needsUpdate = true;
  return texture;
}

function createFloorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  const random = mulberry32(1207);
  context.fillStyle = '#ded7c9';
  context.fillRect(0, 0, 512, 512);
  for (let index = 0; index < 9000; index += 1) {
    const shade = Math.floor(90 + random() * 90);
    const alpha = 0.018 + random() * 0.05;
    context.fillStyle = `rgba(${shade}, ${shade - 8}, ${shade - 20}, ${alpha})`;
    context.fillRect(random() * 512, random() * 512, 1 + random() * 2, 1 + random() * 2);
  }
  context.strokeStyle = 'rgba(112, 99, 80, 0.12)';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(0, 256);
  context.lineTo(512, 256);
  context.moveTo(256, 0);
  context.lineTo(256, 512);
  context.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2.6, 2);
  return configureTexture(texture);
}

function createArtworkTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 680;
  const context = canvas.getContext('2d');
  const gradient = context.createLinearGradient(0, 0, 512, 680);
  gradient.addColorStop(0, '#e9d8c5');
  gradient.addColorStop(0.55, '#d8a47f');
  gradient.addColorStop(1, '#8e5a49');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 512, 680);

  context.fillStyle = '#314e4c';
  context.beginPath();
  context.arc(190, 250, 150, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#e8dfd0';
  context.beginPath();
  context.arc(330, 315, 108, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#b95f3c';
  context.fillRect(64, 395, 305, 74);
  context.fillStyle = '#f2e7d7';
  context.fillRect(115, 112, 54, 470);
  context.strokeStyle = 'rgba(35, 52, 50, 0.42)';
  context.lineWidth = 5;
  context.beginPath();
  context.moveTo(54, 500);
  context.bezierCurveTo(160, 430, 295, 555, 462, 445);
  context.stroke();
  context.fillStyle = '#263433';
  context.font = '700 19px sans-serif';
  context.fillText('FIELD STUDY / 07', 54, 620);
  context.font = '400 13px sans-serif';
  context.fillText('limited edition · gallery 04', 54, 644);
  return configureTexture(new THREE.CanvasTexture(canvas));
}

function createDiagramTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 500;
  const context = canvas.getContext('2d');
  context.fillStyle = '#f3efe5';
  context.fillRect(0, 0, 640, 500);
  context.strokeStyle = '#d4cab9';
  context.lineWidth = 1;
  for (let x = 40; x < 640; x += 40) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, 500);
    context.stroke();
  }
  for (let y = 40; y < 500; y += 40) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(640, y);
    context.stroke();
  }
  context.strokeStyle = '#2f6260';
  context.lineWidth = 5;
  context.strokeRect(80, 70, 480, 330);
  context.fillStyle = 'rgba(47, 98, 96, 0.16)';
  context.fillRect(112, 102, 168, 266);
  context.fillStyle = 'rgba(185, 95, 60, 0.72)';
  context.fillRect(316, 102, 212, 122);
  context.fillStyle = '#263433';
  context.font = '700 24px sans-serif';
  context.fillText('EXHIBIT PLAN', 80, 40);
  context.font = '400 15px sans-serif';
  context.fillText('rear wall · viewing axis · circulation', 80, 458);
  return configureTexture(new THREE.CanvasTexture(canvas));
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe8e2d7);
scene.fog = new THREE.Fog(0xe8e2d7, 28, 58);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
camera.position.set(13, 10.5, 15);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
dom.viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.target.set(0, 1.1, -1.2);
controls.minDistance = 4;
controls.maxDistance = 34;
controls.minPolarAngle = 0.18;
controls.maxPolarAngle = Math.PI / 2 - 0.035;
controls.update();

const materials = {
  floor: new THREE.MeshStandardMaterial({ map: createFloorTexture(), roughness: 0.96, metalness: 0 }),
  wall: new THREE.MeshStandardMaterial({ color: 0xf4efe5, roughness: 0.92 }),
  wallReturn: new THREE.MeshStandardMaterial({ color: 0xE8E0D3, roughness: 0.94 }),
  trim: new THREE.MeshStandardMaterial({ color: 0xc7bcaa, roughness: 0.72 }),
  plinth: new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.66 }),
  plinthEdge: new THREE.MeshStandardMaterial({ color: 0xdcd3c4, roughness: 0.72 }),
  frame: new THREE.MeshStandardMaterial({ color: 0x303d3b, roughness: 0.45, metalness: 0.18 }),
  label: new THREE.MeshStandardMaterial({ color: 0xebe4d7, roughness: 0.8 }),
  artwork: new THREE.MeshStandardMaterial({ map: createArtworkTexture(), roughness: 0.72 }),
  diagram: new THREE.MeshStandardMaterial({ map: createDiagramTexture(), roughness: 0.84 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x9d6b4b, roughness: 0.62 }),
  woodDark: new THREE.MeshStandardMaterial({ color: 0x6c4b38, roughness: 0.7 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x535958, roughness: 0.4, metalness: 0.45 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xb28b52, roughness: 0.35, metalness: 0.65, flatShading: true }),
};

function addBox(parent, id, size, position, material, options = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
  mesh.name = id;
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = options.castShadow !== false;
  mesh.receiveShadow = options.receiveShadow !== false;
  parent.add(mesh);
  return mesh;
}

scene.add(new THREE.HemisphereLight(0xfff8ea, 0x8d8578, 1.45));

const keyLight = new THREE.DirectionalLight(0xfff5e8, 2.35);
keyLight.position.set(9, 14, 11);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -15;
keyLight.shadow.camera.right = 15;
keyLight.shadow.camera.top = 15;
keyLight.shadow.camera.bottom = -15;
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 45;
keyLight.shadow.bias = -0.00035;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xdce9ef, 0.65);
fillLight.position.set(-10, 7, 5);
scene.add(fillLight);

const roomGroup = new THREE.Group();
roomGroup.name = 'gallery-room';
scene.add(roomGroup);

addBox(roomGroup, 'ground-floor', [16, 0.3, 12], [0, -0.15, 0], materials.floor, { castShadow: false });
addBox(roomGroup, 'rear-wall', [16, 5.2, 0.34], [0, 2.6, -6.06], materials.wall, { castShadow: false });
addBox(roomGroup, 'left-return-wall', [0.3, 4.2, 5.2], [-7.86, 2.1, -3.44], materials.wallReturn, { castShadow: false });
addBox(roomGroup, 'right-return-wall', [0.3, 4.2, 5.2], [7.86, 2.1, -3.44], materials.wallReturn, { castShadow: false });
addBox(roomGroup, 'rear-baseboard', [15.4, 0.16, 0.1], [0, 0.08, -5.85], materials.trim, { castShadow: false });
addBox(roomGroup, 'left-baseboard', [0.1, 0.16, 4.9], [-7.67, 0.08, -3.5], materials.trim, { castShadow: false });
addBox(roomGroup, 'right-baseboard', [0.1, 0.16, 4.9], [7.67, 0.08, -3.5], materials.trim, { castShadow: false });

for (let index = 0; index < 6; index += 1) {
  addBox(roomGroup, `wall-seam-${index + 1}`, [0.035, 3.7, 0.045], [-5.5 + index * 2.2, 2.58, -5.87], materials.trim, { castShadow: false });
}
for (let index = 0; index < 4; index += 1) {
  addBox(roomGroup, `floor-seam-${index + 1}`, [15.4, 0.006, 0.018], [0, 0.006, -4.2 + index * 2.5], materials.trim, { castShadow: false, receiveShadow: false });
}

addBox(roomGroup, 'light-track', [9.2, 0.08, 0.1], [0, 4.62, -2.8], materials.metal, { castShadow: false });
[-3.2, 0, 3.2].forEach((x, index) => {
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.3, 16), materials.metal);
  housing.name = `track-light-${index + 1}`;
  housing.rotation.x = Math.PI / 2;
  housing.position.set(x, 4.5, -2.8);
  roomGroup.add(housing);
  const spot = new THREE.SpotLight(0xfff0dc, 48, 11, Math.PI / 6, 0.6, 1.4);
  spot.position.set(x, 4.36, -2.8);
  spot.target.position.set(x, 0.5, -1.9);
  scene.add(spot);
  scene.add(spot.target);
});

const layoutRoot = new THREE.Group();
layoutRoot.name = 'gallery-layout';
scene.add(layoutRoot);

const nodeMap = new Map();

function createNode(object, id, type, parent, meta = {}) {
  const node = { id, type, object, parent, meta, children: [], canonical: null };
  nodeMap.set(id, node);
  if (parent) parent.children.push(node);
  return node;
}

const layoutTree = createNode(layoutRoot, 'gallery-layout', 'group', null, { label: 'Gallery layout' });

function registerMesh(parentNode, id, mesh, meta = {}) {
  return createNode(mesh, id, 'mesh', parentNode, meta);
}

const plinthCluster = new THREE.Group();
plinthCluster.name = 'plinthCluster';
layoutRoot.add(plinthCluster);
const plinthNode = createNode(plinthCluster, 'plinthCluster', 'group', layoutTree, {
  label: 'Plinth + panel group',
  description: 'Layered pedestal assembly',
});
registerMesh(plinthNode, 'plinthBase', addBox(plinthCluster, 'plinthBase', [2.6, 0.72, 2.6], [0, 0.36, 0], materials.plinth));
registerMesh(plinthNode, 'plinthReveal', addBox(plinthCluster, 'plinthReveal', [2.38, 0.13, 2.38], [0, 0.78, 0], materials.plinthEdge));
registerMesh(plinthNode, 'plinthCap', addBox(plinthCluster, 'plinthCap', [2.8, 0.11, 2.8], [0, 0.9, 0], materials.plinth));

const innerPlinthGroup = new THREE.Group();
innerPlinthGroup.name = 'innerPlinthGroup';
innerPlinthGroup.position.set(-0.08, 0.96, 0);
innerPlinthGroup.rotation.y = THREE.MathUtils.degToRad(-7);
plinthCluster.add(innerPlinthGroup);
const innerNode = createNode(innerPlinthGroup, 'innerPlinthGroup', 'group', plinthNode);
registerMesh(innerNode, 'upperPlinth', addBox(innerPlinthGroup, 'upperPlinth', [1.48, 0.58, 1.48], [0, 0.29, 0], materials.plinth));
registerMesh(innerNode, 'upperCap', addBox(innerPlinthGroup, 'upperCap', [1.6, 0.08, 1.6], [0, 0.62, 0], materials.plinthEdge));

const panelGroup = new THREE.Group();
panelGroup.name = 'panelGroup';
panelGroup.position.set(-0.32, 0.66, -0.06);
panelGroup.rotation.x = THREE.MathUtils.degToRad(-5);
innerPlinthGroup.add(panelGroup);
const panelNode = createNode(panelGroup, 'panelGroup', 'group', innerNode);
registerMesh(panelNode, 'panelFrame', addBox(panelGroup, 'panelFrame', [1.72, 1.26, 0.11], [0, 0.63, 0], materials.frame));
registerMesh(panelNode, 'panelSurface', addBox(panelGroup, 'panelSurface', [1.5, 1.04, 0.045], [0, 0.63, 0.075], materials.artwork));
registerMesh(panelNode, 'panelLabel', addBox(panelGroup, 'panelLabel', [0.66, 0.085, 0.035], [-0.42, 0.075, 0.075], materials.label));

const artifactGroup = new THREE.Group();
artifactGroup.name = 'artifactGroup';
artifactGroup.position.set(0.82, 0.96, 0.68);
innerPlinthGroup.add(artifactGroup);
const artifactNode = createNode(artifactGroup, 'artifactGroup', 'group', innerNode);
registerMesh(artifactNode, 'artifactStand', addBox(artifactGroup, 'artifactStand', [0.48, 0.38, 0.48], [0, 0.19, 0], materials.plinth));
const artifactForm = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), materials.brass);
artifactForm.name = 'artifactForm';
artifactForm.position.set(0, 0.62, 0);
artifactForm.rotation.set(0.35, 0.4, 0.1);
artifactForm.castShadow = true;
artifactGroup.add(artifactForm);
registerMesh(artifactNode, 'artifactForm', artifactForm);

plinthCluster.position.set(-2.6, 0, -1.8);
plinthCluster.rotation.y = THREE.MathUtils.degToRad(-8);

const bench = new THREE.Group();
bench.name = 'bench';
layoutRoot.add(bench);
const benchNode = createNode(bench, 'bench', 'group', layoutTree, {
  label: 'Viewing bench',
  description: 'Two-seat walnut bench',
});
registerMesh(benchNode, 'benchSeat', addBox(bench, 'benchSeat', [3.15, 0.18, 0.86], [0, 0.52, 0], materials.wood));
registerMesh(benchNode, 'benchInlay', addBox(bench, 'benchInlay', [2.86, 0.035, 0.14], [0, 0.625, 0.03], materials.woodDark));
registerMesh(benchNode, 'benchRail', addBox(bench, 'benchRail', [2.72, 0.1, 0.62], [0, 0.42, 0], materials.woodDark));
registerMesh(benchNode, 'benchLegLeft', addBox(bench, 'benchLegLeft', [0.18, 0.42, 0.68], [-1.25, 0.21, 0], materials.woodDark));
registerMesh(benchNode, 'benchLegRight', addBox(bench, 'benchLegRight', [0.18, 0.42, 0.68], [1.25, 0.21, 0], materials.woodDark));
bench.position.set(2.4, 0, 1.9);
bench.rotation.y = THREE.MathUtils.degToRad(-14);

const displayPanel = new THREE.Group();
displayPanel.name = 'displayPanel';
layoutRoot.add(displayPanel);
const displayNode = createNode(displayPanel, 'displayPanel', 'group', layoutTree, {
  label: 'Plan display panel',
  description: 'Freestanding graphic panel',
});
registerMesh(displayNode, 'displayFoot', addBox(displayPanel, 'displayFoot', [2.15, 0.1, 0.76], [0, 0.05, 0], materials.frame));
registerMesh(displayNode, 'displayPostLeft', addBox(displayPanel, 'displayPostLeft', [0.1, 1.12, 0.1], [-0.78, 0.66, -0.06], materials.metal));
registerMesh(displayNode, 'displayPostRight', addBox(displayPanel, 'displayPostRight', [0.1, 1.12, 0.1], [0.78, 0.66, -0.06], materials.metal));

const displayBoardGroup = new THREE.Group();
displayBoardGroup.name = 'displayBoardGroup';
displayBoardGroup.position.set(0, 1.22, 0);
displayBoardGroup.rotation.x = THREE.MathUtils.degToRad(-3);
displayPanel.add(displayBoardGroup);
const displayBoardNode = createNode(displayBoardGroup, 'displayBoardGroup', 'group', displayNode);
registerMesh(displayBoardNode, 'displayFrame', addBox(displayBoardGroup, 'displayFrame', [2.35, 1.82, 0.12], [0, 0, 0], materials.frame));
registerMesh(displayBoardNode, 'displaySurface', addBox(displayBoardGroup, 'displaySurface', [2.1, 1.57, 0.04], [0, 0, 0.082], materials.diagram));
registerMesh(displayBoardNode, 'displayCaption', addBox(displayBoardGroup, 'displayCaption', [0.78, 0.12, 0.025], [-0.62, -0.78, 0.09], materials.label));

displayPanel.position.set(4.7, 0, -4.55);
displayPanel.rotation.y = THREE.MathUtils.degToRad(12);

function readTransform(object) {
  return {
    position: { x: object.position.x, y: object.position.y, z: object.position.z },
    rotation: {
      x: THREE.MathUtils.radToDeg(object.rotation.x),
      y: THREE.MathUtils.radToDeg(object.rotation.y),
      z: THREE.MathUtils.radToDeg(object.rotation.z),
    },
    visible: object.visible,
  };
}

function captureCanonical(node) {
  node.canonical = readTransform(node.object);
  node.children.forEach(captureCanonical);
}

captureCanonical(layoutTree);

function computeLocalBox(object) {
  object.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(object.matrixWorld).invert();
  const box = new THREE.Box3();
  object.traverse((child) => {
    if (!child.isMesh) return;
    if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
    const relativeMatrix = new THREE.Matrix4().multiplyMatrices(inverse, child.matrixWorld);
    box.union(child.geometry.boundingBox.clone().applyMatrix4(relativeMatrix));
  });
  if (box.isEmpty()) box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
  return box;
}

const footprints = new Map();
layoutTree.children.forEach((node) => footprints.set(node.id, computeLocalBox(node.object)));

function getFootprintRange(id, rotationDegrees) {
  const box = footprints.get(id);
  const angle = THREE.MathUtils.degToRad(rotationDegrees);
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const localX of [box.min.x, box.max.x]) {
    for (const localZ of [box.min.z, box.max.z]) {
      const rotatedX = localX * cosine + localZ * sine;
      const rotatedZ = -localX * sine + localZ * cosine;
      minX = Math.min(minX, rotatedX);
      maxX = Math.max(maxX, rotatedX);
      minZ = Math.min(minZ, rotatedZ);
      maxZ = Math.max(maxZ, rotatedZ);
    }
  }
  return {
    x: [-LIMITS.x - minX, LIMITS.x - maxX],
    z: [-LIMITS.z - minZ, LIMITS.z - maxZ],
  };
}

function checkPlacement(id, x, z, rotationDegrees) {
  const range = getFootprintRange(id, rotationDegrees);
  const valid = range.x[0] <= range.x[1] && range.z[0] <= range.z[1]
    && x >= range.x[0] - EPSILON && x <= range.x[1] + EPSILON
    && z >= range.z[0] - EPSILON && z <= range.z[1] + EPSILON;
  return { valid, range };
}

function readElementState(node) {
  return {
    x: node.object.position.x,
    z: node.object.position.z,
    rotation: THREE.MathUtils.radToDeg(node.object.rotation.y),
    visible: node.object.visible,
  };
}

const state = {
  selectedId: layoutTree.children[0].id,
  elements: new Map(layoutTree.children.map((node) => [node.id, readElementState(node)])),
};

const selectionHelper = new THREE.BoxHelper(layoutTree.children[0].object, 0xb95f3c);
selectionHelper.material.transparent = true;
selectionHelper.material.opacity = 0.9;
selectionHelper.material.depthTest = false;
selectionHelper.renderOrder = 10;
scene.add(selectionHelper);

function selectedNode() {
  return nodeMap.get(state.selectedId);
}

function createSnapshot(options = {}) {
  const useCanonical = options.canonical === true;
  const buildNode = (node) => {
    const transform = useCanonical ? node.canonical : readTransform(node.object);
    return {
      id: node.id,
      type: node.type,
      position: {
        x: round(transform.position.x),
        y: round(transform.position.y),
        z: round(transform.position.z),
      },
      rotation: {
        x: round(transform.rotation.x, 3),
        y: round(transform.rotation.y, 3),
        z: round(transform.rotation.z, 3),
      },
      visible: transform.visible,
      children: node.children.map(buildNode),
    };
  };
  return {
    format: SNAPSHOT_FORMAT,
    version: SNAPSHOT_VERSION,
    generatedAt: new Date().toISOString(),
    room: { halfWidth: ROOM.halfWidth, halfDepth: ROOM.halfDepth },
    tree: buildNode(layoutTree),
  };
}

function validVector(value) {
  return isRecord(value)
    && Number.isFinite(value.x)
    && Number.isFinite(value.y)
    && Number.isFinite(value.z);
}

function vectorMatches(actual, expected, tolerance = EPSILON) {
  return approximatelyEqual(actual.x, expected.x, tolerance)
    && approximatelyEqual(actual.y, expected.y, tolerance)
    && approximatelyEqual(actual.z, expected.z, tolerance);
}

function validateSnapshot(value) {
  const errors = [];
  if (!isRecord(value)) return { ok: false, errors: ['Snapshot must be a JSON object.'] };
  if (value.format !== SNAPSHOT_FORMAT) errors.push('Snapshot format is not recognized.');
  if (value.version !== SNAPSHOT_VERSION) errors.push('Snapshot version is not supported.');
  if (!isRecord(value.room) || value.room.halfWidth !== ROOM.halfWidth || value.room.halfDepth !== ROOM.halfDepth) {
    errors.push('Room dimensions do not match this gallery.');
  }
  if (!isRecord(value.tree)) errors.push('Snapshot tree is missing.');
  if (errors.length) return { ok: false, errors };

  const validateNode = (candidate, node, path, isTopLevel) => {
    if (!isRecord(candidate)) {
      errors.push(`${path} must be an object.`);
      return;
    }
    if (candidate.id !== node.id) errors.push(`${path} has an unexpected id.`);
    if (candidate.type !== node.type) errors.push(`${path} has an unexpected type.`);
    if (!validVector(candidate.position)) errors.push(`${path}.position needs finite x, y, and z numbers.`);
    if (!validVector(candidate.rotation)) errors.push(`${path}.rotation needs finite x, y, and z numbers.`);
    if (typeof candidate.visible !== 'boolean') errors.push(`${path}.visible must be a boolean.`);
    if (!Array.isArray(candidate.children) || candidate.children.length !== node.children.length) {
      errors.push(`${path}.children does not match the expected hierarchy.`);
    }
    if (!validVector(candidate.position) || !validVector(candidate.rotation)) return;

    if (isTopLevel) {
      const canonical = node.canonical;
      if (!approximatelyEqual(candidate.position.y, canonical.position.y)) errors.push(`${path}.position.y is not editable.`);
      if (!approximatelyEqual(candidate.rotation.x, canonical.rotation.x, 0.01)
        || !approximatelyEqual(candidate.rotation.z, canonical.rotation.z, 0.01)) {
        errors.push(`${path}.rotation may only change around the Y axis.`);
      }
      if (candidate.rotation.y < -LIMITS.rotation || candidate.rotation.y > LIMITS.rotation) {
        errors.push(`${path}.rotation.y is outside −180° to 180°.`);
      } else {
        const placement = checkPlacement(node.id, candidate.position.x, candidate.position.z, candidate.rotation.y);
        if (!placement.valid) errors.push(`${path} does not fit within the room bounds.`);
      }
    } else if (!vectorMatches(candidate.position, node.canonical.position, 0.01)
      || !vectorMatches(candidate.rotation, node.canonical.rotation, 0.05)
      || candidate.visible !== node.canonical.visible) {
      errors.push(`${path} does not match the original nested structure.`);
    }

    if (Array.isArray(candidate.children)) {
      node.children.forEach((childNode, index) => {
        validateNode(candidate.children[index], childNode, `${path}.children[${index}]`, childNode.parent === layoutTree);
      });
    }
  };

  validateNode(value.tree, layoutTree, 'tree', false);
  if (errors.length > 1) errors.splice(8);
  return errors.length ? { ok: false, errors } : { ok: true, snapshot: value };
}

function writeNode(node, snapshotNode) {
  node.object.position.set(snapshotNode.position.x, snapshotNode.position.y, snapshotNode.position.z);
  node.object.rotation.set(
    THREE.MathUtils.degToRad(snapshotNode.rotation.x),
    THREE.MathUtils.degToRad(snapshotNode.rotation.y),
    THREE.MathUtils.degToRad(snapshotNode.rotation.z),
    'XYZ',
  );
  node.object.visible = snapshotNode.visible;
  node.children.forEach((childNode, index) => writeNode(childNode, snapshotNode.children[index]));
}

function syncStateFromScene() {
  layoutTree.children.forEach((node) => state.elements.set(node.id, readElementState(node)));
  const selected = selectedNode();
  selectionHelper.setFromObject(selected.object);
  selectionHelper.visible = selected.object.visible;
}

function applySnapshot(snapshot) {
  const previous = createSnapshot();
  try {
    writeNode(layoutTree, snapshot.tree);
  } catch (error) {
    writeNode(layoutTree, previous.tree);
    throw error;
  }
  syncStateFromScene();
  refreshAllUI();
}

function importSnapshot(value, successMessage = 'Layout imported from JSON.') {
  const result = validateSnapshot(value);
  if (!result.ok) {
    showToast(`Import rejected: ${result.errors[0]}`, 'error');
    return false;
  }
  try {
    applySnapshot(result.snapshot);
  } catch (error) {
    showToast(`Import failed: ${error.message}`, 'error');
    return false;
  }
  showToast(successMessage);
  return true;
}

function applyElementState(id, nextState) {
  const node = nodeMap.get(id);
  const placement = checkPlacement(id, nextState.x, nextState.z, nextState.rotation);
  if (!placement.valid) throw new Error('placement would leave the room bounds');
  node.object.position.x = nextState.x;
  node.object.position.z = nextState.z;
  node.object.rotation.y = THREE.MathUtils.degToRad(nextState.rotation);
  node.object.visible = nextState.visible;
  state.elements.set(id, {
    x: round(nextState.x),
    z: round(nextState.z),
    rotation: round(nextState.rotation, 3),
    visible: nextState.visible,
  });
  syncStateFromScene();
  updateTransformUI();
}

function renderHierarchy() {
  dom.hierarchyTree.replaceChildren();
  layoutTree.children.forEach((node, index) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'tree-row';
    row.dataset.id = node.id;
    const glyph = document.createElement('span');
    glyph.className = 'tree-glyph';
    glyph.textContent = String(index + 1).padStart(2, '0');
    const name = document.createElement('span');
    name.className = 'tree-name';
    name.textContent = node.meta.label;
    const meta = document.createElement('span');
    meta.className = 'tree-meta';
    meta.textContent = node.type;
    row.append(glyph, name, meta);
    row.addEventListener('click', () => selectElement(node.id));
    dom.hierarchyTree.appendChild(row);

    const children = document.createElement('div');
    children.className = 'tree-children';
    node.children.forEach((child) => {
      const childLabel = document.createElement('span');
      childLabel.className = 'tree-child';
      childLabel.textContent = child.meta.label || child.id;
      children.appendChild(childLabel);
    });
    dom.hierarchyTree.appendChild(children);
  });
  dom.treeCount.textContent = `${layoutTree.children.length} assemblies`;
  updateHierarchySelection();
}

function updateHierarchySelection() {
  dom.hierarchyTree.querySelectorAll('.tree-row').forEach((row) => {
    row.classList.toggle('is-active', row.dataset.id === state.selectedId);
  });
}

function populateElementSelect() {
  dom.elementSelect.replaceChildren();
  layoutTree.children.forEach((node, index) => {
    const option = document.createElement('option');
    option.value = node.id;
    option.textContent = `${String(index + 1).padStart(2, '0')} · ${node.meta.label}`;
    dom.elementSelect.appendChild(option);
  });
}

function selectElement(id) {
  if (!nodeMap.has(id)) return;
  state.selectedId = id;
  dom.elementSelect.value = id;
  const node = selectedNode();
  selectionHelper.setFromObject(node.object);
  selectionHelper.visible = node.object.visible;
  updateHierarchySelection();
  updateTransformUI();
}

function updateTransformUI() {
  const node = selectedNode();
  const element = state.elements.get(node.id);
  const range = getFootprintRange(node.id, element.rotation);

  dom.xInput.value = inputValue(element.x);
  dom.zInput.value = inputValue(element.z);
  dom.rotationInput.value = inputValue(element.rotation);
  dom.xRange.textContent = `${signed(range.x[0])} … ${signed(range.x[1])}`;
  dom.zRange.textContent = `${signed(range.z[0])} … ${signed(range.z[1])}`;
  dom.xInput.min = String(round(range.x[0], 3));
  dom.xInput.max = String(round(range.x[1], 3));
  dom.zInput.min = String(round(range.z[0], 3));
  dom.zInput.max = String(round(range.z[1], 3));
  dom.rotationInput.min = '-180';
  dom.rotationInput.max = '180';
  dom.selectedBadge.textContent = node.type;
  dom.selectedDescription.textContent = node.meta.description || node.id;
  dom.visibilityToggle.checked = element.visible;
  dom.visibilityStatus.textContent = element.visible ? 'Shown in the current layout' : 'Hidden from the current layout';
  dom.boundsNote.textContent = `Footprint bounds at ${degreeText(element.rotation)}: X ${signed(range.x[0])}–${signed(range.x[1])} m, Z ${signed(range.z[0])}–${signed(range.z[1])} m. Out-of-range values are rejected.`;
}

function refreshAllUI() {
  if (!nodeMap.has(state.selectedId)) state.selectedId = layoutTree.children[0].id;
  dom.elementSelect.value = state.selectedId;
  updateHierarchySelection();
  updateTransformUI();
}

function rejectInput(input, message, previousValue) {
  input.value = inputValue(previousValue);
  input.classList.remove('is-rejected');
  void input.offsetWidth;
  input.classList.add('is-rejected');
  setTimeout(() => input.classList.remove('is-rejected'), 700);
  showToast(message, 'error');
}

const inputKeys = new Map([
  [dom.xInput, 'x'],
  [dom.zInput, 'z'],
  [dom.rotationInput, 'rotation'],
]);

inputKeys.forEach((key, input) => {
  input.addEventListener('change', () => {
    const node = selectedNode();
    const previous = state.elements.get(node.id);
    const raw = input.value.trim();
    const value = Number(raw);
    if (raw === '' || !Number.isFinite(value)) {
      rejectInput(input, 'Enter a finite number; the previous value was restored.', previous[key]);
      return;
    }

    const next = { ...previous };
    if (key === 'rotation') {
      if (value < -LIMITS.rotation || value > LIMITS.rotation) {
        rejectInput(input, 'Rotation must be between −180° and 180°. Values are not clamped.', previous.rotation);
        return;
      }
      const placement = checkPlacement(node.id, previous.x, previous.z, value);
      if (!placement.valid) {
        rejectInput(input, 'That rotation would push the assembly outside the room. Move it inward or choose a smaller angle.', previous.rotation);
        return;
      }
      next.rotation = round(value, 3);
    } else {
      const placement = checkPlacement(node.id, key === 'x' ? value : previous.x, key === 'z' ? value : previous.z, previous.rotation);
      if (!placement.valid) {
        const axisRange = placement.range[key];
        rejectInput(input, `X/Z out of bounds. Allowed ${key.toUpperCase()} at this rotation: ${signed(axisRange[0])} to ${signed(axisRange[1])} m.`, previous[key]);
        return;
      }
      next[key] = round(value, 4);
    }
    applyElementState(node.id, next);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      input.blur();
    }
  });
  input.addEventListener('input', () => input.classList.remove('is-rejected'));
});

dom.elementSelect.addEventListener('change', () => selectElement(dom.elementSelect.value));

dom.visibilityToggle.addEventListener('change', () => {
  const node = selectedNode();
  const previous = state.elements.get(node.id);
  applyElementState(node.id, { ...previous, visible: dom.visibilityToggle.checked });
});

const CAMERA_BOOKMARKS = {
  overview: {
    position: new THREE.Vector3(13, 10.5, 15),
    target: new THREE.Vector3(0, 1.1, -1.2),
  },
  person: {
    position: new THREE.Vector3(0.25, 1.65, 5.15),
    target: new THREE.Vector3(-0.6, 1.5, -3.6),
  },
};

let cameraTransition = null;

function updateCameraButtons(activeName = null) {
  document.querySelectorAll('.camera-button').forEach((button) => {
    button.classList.toggle('is-active', button.dataset.camera === activeName);
  });
}

function goToBookmark(name, instant = false) {
  const bookmark = CAMERA_BOOKMARKS[name];
  if (!bookmark) return;
  updateCameraButtons(name);
  if (instant) {
    camera.position.copy(bookmark.position);
    controls.target.copy(bookmark.target);
    controls.update();
    cameraTransition = null;
    return;
  }
  cameraTransition = {
    elapsed: 0,
    duration: 1.1,
    fromPosition: camera.position.clone(),
    toPosition: bookmark.position.clone(),
    fromTarget: controls.target.clone(),
    toTarget: bookmark.target.clone(),
  };
}

document.querySelectorAll('.camera-button').forEach((button) => {
  button.addEventListener('click', () => goToBookmark(button.dataset.camera));
});

window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLElement && event.target.matches('input, select, textarea')) return;
  if (event.key === '1') goToBookmark('overview');
  if (event.key === '2') goToBookmark('person');
});

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerStart = null;

renderer.domElement.addEventListener('pointerdown', (event) => {
  pointerStart = { x: event.clientX, y: event.clientY };
  cameraTransition = null;
  updateCameraButtons();
});

renderer.domElement.addEventListener('pointerup', (event) => {
  if (!pointerStart || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const candidates = layoutTree.children.filter((node) => node.object.visible).map((node) => node.object);
  const intersections = raycaster.intersectObjects(candidates, true);
  if (!intersections.length) return;
  let current = intersections[0].object;
  while (current && !layoutTree.children.some((node) => node.object === current)) current = current.parent;
  if (current) selectElement(current.name);
});

renderer.domElement.addEventListener('wheel', () => {
  cameraTransition = null;
  updateCameraButtons();
}, { passive: true });

function createRevisionId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return `revision-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function readRevisions() {
  try {
    const stored = JSON.parse(localStorage.getItem(REVISIONS_KEY) || '[]');
    if (!Array.isArray(stored)) return [];
    return stored.filter((item) => isRecord(item) && typeof item.name === 'string' && isRecord(item.snapshot));
  } catch {
    return [];
  }
}

function persistRevisions() {
  try {
    localStorage.setItem(REVISIONS_KEY, JSON.stringify(revisions));
    return true;
  } catch {
    showToast('Could not save revisions: local storage is unavailable or full.', 'error');
    return false;
  }
}

let revisions = readRevisions();

function refreshRevisionSelect(preferredId = null) {
  dom.revisionSelect.replaceChildren();
  if (!revisions.length) {
    const empty = document.createElement('option');
    empty.textContent = 'No saved revisions yet';
    empty.value = '';
    dom.revisionSelect.appendChild(empty);
  } else {
    revisions.forEach((revision) => {
      const option = document.createElement('option');
      option.value = revision.id;
      const date = new Date(revision.savedAt);
      const stamp = Number.isNaN(date.getTime()) ? '' : ` · ${date.toLocaleDateString()}`;
      option.textContent = `${revision.name}${stamp}`;
      dom.revisionSelect.appendChild(option);
    });
    dom.revisionSelect.value = preferredId || revisions[0].id;
  }
  dom.revisionCount.textContent = String(revisions.length);
  dom.loadRevision.disabled = revisions.length === 0;
  dom.deleteRevision.disabled = revisions.length === 0;
}

dom.saveRevision.addEventListener('click', () => {
  const name = dom.revisionName.value.trim();
  if (!name) {
    showToast('Enter a name before saving a revision.', 'error');
    dom.revisionName.focus();
    return;
  }
  const existing = revisions.find((revision) => revision.name.toLowerCase() === name.toLowerCase());
  const revision = {
    id: existing ? existing.id : createRevisionId(),
    name,
    savedAt: new Date().toISOString(),
    snapshot: createSnapshot(),
  };
  if (existing) revisions[revisions.indexOf(existing)] = revision;
  else revisions.unshift(revision);
  if (!persistRevisions()) {
    revisions = readRevisions();
    refreshRevisionSelect();
    return;
  }
  dom.revisionName.value = '';
  refreshRevisionSelect(revision.id);
  showToast(existing ? `Revision “${name}” updated.` : `Revision “${name}” saved locally.`);
});

dom.revisionName.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') dom.saveRevision.click();
});

dom.loadRevision.addEventListener('click', () => {
  const revision = revisions.find((item) => item.id === dom.revisionSelect.value);
  if (!revision) {
    showToast('Select a saved revision to load.', 'error');
    return;
  }
  importSnapshot(revision.snapshot, `Loaded revision “${revision.name}”.`);
});

dom.deleteRevision.addEventListener('click', () => {
  const revision = revisions.find((item) => item.id === dom.revisionSelect.value);
  if (!revision) {
    showToast('Select a saved revision to delete.', 'error');
    return;
  }
  revisions = revisions.filter((item) => item.id !== revision.id);
  if (!persistRevisions()) {
    revisions = readRevisions();
    refreshRevisionSelect();
    return;
  }
  refreshRevisionSelect();
  showToast(`Revision “${revision.name}” deleted.`);
});

dom.resetScene.addEventListener('click', () => {
  importSnapshot(createSnapshot({ canonical: true }), 'Scene reset to the opening arrangement.');
});

dom.exportJson.addEventListener('click', () => {
  const snapshot = createSnapshot();
  const blob = new Blob([`${JSON.stringify(snapshot, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `exhibit-layout-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Current layout exported as JSON.');
});

dom.importJson.addEventListener('click', () => dom.fileInput.click());

dom.fileInput.addEventListener('change', async () => {
  const file = dom.fileInput.files && dom.fileInput.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    importSnapshot(JSON.parse(text), `Imported layout from ${file.name}.`);
  } catch (error) {
    showToast(`Import rejected: ${error.message}`, 'error');
  } finally {
    dom.fileInput.value = '';
  }
});

function resizeRenderer() {
  const width = dom.viewport.clientWidth;
  const height = dom.viewport.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  const targetFov = camera.aspect < 1.1 ? 50 : camera.aspect < 1.35 ? 46 : 42;
  if (camera.fov !== targetFov) camera.fov = targetFov;
  camera.updateProjectionMatrix();
}

new ResizeObserver(resizeRenderer).observe(dom.viewport);
resizeRenderer();
goToBookmark('overview', true);
populateElementSelect();
renderHierarchy();
syncStateFromScene();
updateTransformUI();
refreshRevisionSelect();

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const delta = Math.min(clock.getDelta(), 0.05);
  if (cameraTransition) {
    cameraTransition.elapsed += delta;
    const progress = Math.min(cameraTransition.elapsed / cameraTransition.duration, 1);
    const eased = progress < 0.5
      ? 4 * progress * progress * progress
      : 1 - ((-2 * progress + 2) ** 3) / 2;
    camera.position.lerpVectors(cameraTransition.fromPosition, cameraTransition.toPosition, eased);
    controls.target.lerpVectors(cameraTransition.fromTarget, cameraTransition.toTarget, eased);
    if (progress >= 1) cameraTransition = null;
  }
  controls.update();
  if (selectionHelper.visible) selectionHelper.update();
  renderer.render(scene, camera);
});
