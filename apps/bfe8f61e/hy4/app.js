import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const FORMAT = 'exhibit-layout-snapshot';
const VERSION = 1;
const STORAGE_KEY = 'exhibit-layout-studio.revisions.v1';
const EPSILON = 1e-6;
const LOCAL_LIMIT = 3;
const ROTATION_LIMIT = 180;
const TOP_LEVEL_IDS = ['exhibit-ensemble', 'visitor-bench'];
const FIELD_LABELS = { x: 'Position X', z: 'Position Z', rotationY: 'Y rotation' };
const ROOM = {
  width: 12,
  depth: 10,
  height: 4.2,
  bounds: { minX: -5.35, maxX: 5.35, minZ: -4.35, maxZ: 4.35 }
};
const CAMERAS = {
  overview: {
    position: new THREE.Vector3(11.8, 7.6, 13.4),
    target: new THREE.Vector3(0, 1.25, -0.35),
    fov: 45
  },
  person: {
    position: new THREE.Vector3(3.05, 1.63, 5.15),
    target: new THREE.Vector3(-1.65, 1.5, -1.35),
    fov: 56
  }
};

const dom = {
  stage: document.getElementById('stage'),
  canvas: document.getElementById('sceneCanvas'),
  selectionChip: document.getElementById('selectionChip'),
  boundsChip: document.getElementById('boundsChip'),
  elementSelect: document.getElementById('elementSelect'),
  elementType: document.getElementById('elementType'),
  elementParent: document.getElementById('elementParent'),
  hierarchyTree: document.getElementById('hierarchyTree'),
  posX: document.getElementById('posX'),
  posZ: document.getElementById('posZ'),
  rotationY: document.getElementById('rotationY'),
  rangeHint: document.getElementById('rangeHint'),
  transformError: document.getElementById('transformError'),
  visibilityToggle: document.getElementById('visibilityToggle'),
  overviewBtn: document.getElementById('overviewBtn'),
  personBtn: document.getElementById('personBtn'),
  cameraStatus: document.getElementById('cameraStatus'),
  revisionName: document.getElementById('revisionName'),
  revisionSelect: document.getElementById('revisionSelect'),
  revisionCount: document.getElementById('revisionCount'),
  revisionList: document.getElementById('revisionList'),
  revisionStatus: document.getElementById('revisionStatus'),
  saveRevisionBtn: document.getElementById('saveRevisionBtn'),
  loadRevisionBtn: document.getElementById('loadRevisionBtn'),
  deleteRevisionBtn: document.getElementById('deleteRevisionBtn'),
  resetBtn: document.getElementById('resetBtn'),
  exportJsonBtn: document.getElementById('exportJsonBtn'),
  importJsonBtn: document.getElementById('importJsonBtn'),
  importFile: document.getElementById('importFile'),
  applyJsonBtn: document.getElementById('applyJsonBtn'),
  jsonText: document.getElementById('jsonText'),
  jsonStatus: document.getElementById('jsonStatus')
};

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

function fail(path, message) {
  throw new ValidationError(`${path}: ${message}`);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function fixed(value, digits = 2) {
  const result = Number(value).toFixed(digits);
  return Object.is(Number(result), -0) ? (0).toFixed(digits) : result;
}

function formatRange(min, max, digits = 2) {
  return `${fixed(min, digits)} … ${fixed(max, digits)}`;
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe9e6dc);
scene.fog = new THREE.Fog(0xe9e6dc, 26, 52);

const renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const camera = new THREE.PerspectiveCamera(CAMERAS.overview.fov, 1, 0.1, 120);
camera.position.copy(CAMERAS.overview.position);

const controls = new OrbitControls(camera, dom.canvas);
controls.target.copy(CAMERAS.overview.target);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.minDistance = 2.4;
controls.maxDistance = 30;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = Math.PI / 2 - 0.005;
controls.screenSpacePanning = false;
controls.update();

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  draw(context, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  return texture;
}

function makeArtworkTexture(variant) {
  return canvasTexture(512, 704, (ctx, width, height) => {
    ctx.fillStyle = variant === 'wall' ? '#e7e0d1' : '#e9e1d2';
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = '#43504d';
    for (let index = 0; index < 36; index += 1) {
      ctx.fillRect(0, index * 20, width, 1);
    }
    ctx.globalAlpha = 1;
    if (variant === 'wall') {
      ctx.fillStyle = '#c8bda9';
      ctx.fillRect(54, 70, 404, 564);
      ctx.fillStyle = '#a65e40';
      ctx.fillRect(94, 120, 112, 420);
      ctx.fillStyle = '#355f5c';
      ctx.fillRect(226, 220, 180, 320);
      ctx.fillStyle = '#e6d8bf';
      ctx.beginPath();
      ctx.arc(310, 180, 92, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#33403e';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(54, 520);
      ctx.bezierCurveTo(190, 450, 280, 600, 458, 500);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#b85f3e';
      ctx.beginPath();
      ctx.arc(258, 270, 148, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#315f5d';
      ctx.fillRect(74, 386, 218, 226);
      ctx.fillStyle = '#e8d9bd';
      ctx.fillRect(292, 386, 146, 226);
      ctx.strokeStyle = '#2b3435';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(62, 630);
      ctx.quadraticCurveTo(256, 500, 450, 630);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(43, 52, 53, .55)';
      ctx.lineWidth = 2;
      for (let index = 0; index < 7; index += 1) {
        ctx.beginPath();
        ctx.moveTo(56 + index * 18, 72);
        ctx.lineTo(56 + index * 18, 632);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(46, 54, 52, .3)';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, width - 36, height - 36);
  });
}

function makeTextTexture(title, subtitle, options = {}) {
  return canvasTexture(768, 256, (ctx, width, height) => {
    ctx.clearRect(0, 0, width, height);
    if (options.background) {
      ctx.fillStyle = options.background;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.fillStyle = options.color || '#2a3233';
    ctx.font = `700 ${options.titleSize || 62}px Arial, Helvetica, sans-serif`;
    ctx.fillText(title, 34, 104);
    ctx.strokeStyle = options.color || '#2a3233';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(36, 136);
    ctx.lineTo(width - 36, 136);
    ctx.stroke();
    ctx.font = `600 ${options.subtitleSize || 28}px Arial, Helvetica, sans-serif`;
    ctx.globalAlpha = 0.78;
    ctx.fillText(subtitle, 36, 188);
    ctx.globalAlpha = 1;
  });
}

const materials = {
  outer: new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 1 }),
  floor: new THREE.MeshStandardMaterial({ color: 0xeeebe1, roughness: 0.88 }),
  wallBack: new THREE.MeshStandardMaterial({ color: 0xf5f1e8, roughness: 0.93 }),
  wallSide: new THREE.MeshStandardMaterial({ color: 0xebe6da, roughness: 0.93 }),
  trim: new THREE.MeshStandardMaterial({ color: 0xd6cfc0, roughness: 0.8 }),
  seam: new THREE.MeshStandardMaterial({ color: 0xdfd8cb, roughness: 0.9 }),
  darkMetal: new THREE.MeshStandardMaterial({ color: 0x30383a, roughness: 0.52, metalness: 0.45 }),
  darkWood: new THREE.MeshStandardMaterial({ color: 0x55463a, roughness: 0.72 }),
  stone: new THREE.MeshStandardMaterial({ color: 0xe1dbcd, roughness: 0.83 }),
  stoneCap: new THREE.MeshStandardMaterial({ color: 0xf4efe3, roughness: 0.67 }),
  bronze: new THREE.MeshStandardMaterial({ color: 0xa66a43, roughness: 0.32, metalness: 0.72 }),
  oak: new THREE.MeshStandardMaterial({ color: 0xa87b50, roughness: 0.62 }),
  fabric: new THREE.MeshStandardMaterial({ color: 0xc5ad90, roughness: 0.95 }),
  panelFrame: new THREE.MeshStandardMaterial({ color: 0x2b3334, roughness: 0.6, metalness: 0.18 })
};

const panelArt = new THREE.MeshStandardMaterial({ map: makeArtworkTexture('panel'), roughness: 0.82, side: THREE.DoubleSide });
const wallArt = new THREE.MeshBasicMaterial({ map: makeArtworkTexture('wall'), toneMapped: false });
const wallSign = new THREE.MeshBasicMaterial({ map: makeTextTexture('EXHIBIT 01', 'NORTH WALL / OPEN GALLERY', { titleSize: 58 }), transparent: true, toneMapped: false, depthWrite: false });
const plinthPlaque = new THREE.MeshBasicMaterial({ map: makeTextTexture('FORM 01', 'BRONZE / CAST', { titleSize: 72, subtitleSize: 32, background: '#f0e9dc' }), transparent: true, toneMapped: false });
const panelPlaque = new THREE.MeshBasicMaterial({ map: makeTextTexture('STUDY A', 'PIGMENT / PANEL', { titleSize: 70, subtitleSize: 30, background: '#f1eadc' }), transparent: true, toneMapped: false });

function addEnvMesh(geometry, material, position, rotation = [0, 0, 0], castShadow = false) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function buildEnvironment() {
  addEnvMesh(new THREE.BoxGeometry(60, 0.08, 60), materials.outer, [0, -0.14, 0]);
  addEnvMesh(new THREE.BoxGeometry(ROOM.width, 0.12, ROOM.depth), materials.floor, [0, -0.06, 0]);
  addEnvMesh(new THREE.BoxGeometry(ROOM.width, ROOM.height, 0.18), materials.wallBack, [0, ROOM.height / 2, -5.09]);
  addEnvMesh(new THREE.BoxGeometry(0.18, ROOM.height, ROOM.depth), materials.wallSide, [-6.09, ROOM.height / 2, 0]);

  addEnvMesh(new THREE.BoxGeometry(ROOM.width, 0.18, 0.08), materials.trim, [0, 0.11, -4.96]);
  addEnvMesh(new THREE.BoxGeometry(0.08, 0.18, ROOM.depth), materials.trim, [-5.96, 0.11, 0]);
  addEnvMesh(new THREE.BoxGeometry(ROOM.width, 0.06, 0.06), materials.trim, [0, 3.38, -4.97]);
  addEnvMesh(new THREE.BoxGeometry(0.06, 0.06, ROOM.depth), materials.trim, [-5.97, 3.38, 0]);
  addEnvMesh(new THREE.BoxGeometry(ROOM.width, 0.1, 0.22), materials.trim, [0, ROOM.height - 0.05, -5.09]);
  addEnvMesh(new THREE.BoxGeometry(0.22, 0.1, ROOM.depth), materials.trim, [-6.09, ROOM.height - 0.05, 0]);

  for (const x of [-3, 0, 3]) {
    addEnvMesh(new THREE.BoxGeometry(0.018, 3.3, 0.025), materials.seam, [x, 1.72, -4.985]);
  }
  for (const z of [-2.5, 0, 2.5]) {
    addEnvMesh(new THREE.BoxGeometry(0.025, 3.3, 0.018), materials.seam, [-5.985, 1.72, z]);
  }

  const gridPositions = [];
  for (let x = -6; x <= 6; x += 1) gridPositions.push(x, 0, -5, x, 0, 5);
  for (let z = -5; z <= 5; z += 1) gridPositions.push(-6, 0, z, 6, 0, z);
  const gridGeometry = new THREE.BufferGeometry();
  gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(gridPositions, 3));
  const grid = new THREE.LineSegments(gridGeometry, new THREE.LineBasicMaterial({ color: 0xcfc9ba, transparent: true, opacity: 0.5 }));
  grid.position.y = 0.004;
  scene.add(grid);

  const borderGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-5.98, 0.008, -4.98),
    new THREE.Vector3(5.98, 0.008, -4.98),
    new THREE.Vector3(5.98, 0.008, 4.98),
    new THREE.Vector3(-5.98, 0.008, 4.98)
  ]);
  scene.add(new THREE.LineLoop(borderGeometry, new THREE.LineBasicMaterial({ color: 0xb9b1a1, transparent: true, opacity: 0.9 })));

  addEnvMesh(new THREE.PlaneGeometry(2.1, 0.7), wallSign, [-4.15, 2.52, -4.978]);
  addEnvMesh(new THREE.PlaneGeometry(1.55, 1.1), wallArt, [3.55, 2.26, -4.976]);
  addEnvMesh(new THREE.BoxGeometry(1.7, 0.035, 0.045), materials.darkMetal, [3.55, 2.83, -4.965]);
  addEnvMesh(new THREE.BoxGeometry(1.7, 0.035, 0.045), materials.darkMetal, [3.55, 1.69, -4.965]);
  addEnvMesh(new THREE.BoxGeometry(0.035, 1.14, 0.045), materials.darkMetal, [2.7, 2.26, -4.965]);
  addEnvMesh(new THREE.BoxGeometry(0.035, 1.14, 0.045), materials.darkMetal, [4.4, 2.26, -4.965]);

  for (const z of [-1.45, 2.05]) {
    addEnvMesh(new THREE.BoxGeometry(10.8, 0.055, 0.06), materials.darkMetal, [0, 3.94, z], [0, 0, 0], true);
    for (const x of [-3.6, -0.1, 3.4]) {
      addEnvMesh(new THREE.CylinderGeometry(0.075, 0.11, 0.2, 16), materials.darkMetal, [x, 3.82, z], [0, 0, 0], true);
      addEnvMesh(new THREE.CircleGeometry(0.069, 16), new THREE.MeshBasicMaterial({ color: 0xffe6bd }), [x, 3.715, z], [-Math.PI / 2, 0, 0]);
    }
  }
}

function buildLighting() {
  scene.add(new THREE.HemisphereLight(0xffffff, 0xbdb4a2, 1.65));
  scene.add(new THREE.AmbientLight(0xf7f1e4, 0.38));

  const sun = new THREE.DirectionalLight(0xfff3e1, 2.35);
  sun.position.set(7.5, 11, 8.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 35;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0xd7e2df, 0.68);
  fill.position.set(-6, 6, -4);
  scene.add(fill);

  const exhibitSpot = new THREE.SpotLight(0xffdfb6, 78, 13, 0.48, 0.82, 1.3);
  exhibitSpot.position.set(-1.7, 3.86, -0.8);
  exhibitSpot.target.position.set(-1.7, 0.9, -1.25);
  scene.add(exhibitSpot, exhibitSpot.target);

  const benchSpot = new THREE.SpotLight(0xffe8c8, 44, 11, 0.58, 0.88, 1.3);
  benchSpot.position.set(2.7, 3.86, 2.05);
  benchSpot.target.position.set(2.65, 0.3, 2.05);
  scene.add(benchSpot, benchSpot.target);
}

const registry = new Map();
const catalog = new Map();
const layoutRoot = new THREE.Group();
layoutRoot.name = 'LayoutRoot';
scene.add(layoutRoot);

function attach(object, parent, id, label, type, primitive, position, rotationY = 0, shadow = true) {
  object.position.set(position[0], position[1], position[2]);
  object.rotation.y = THREE.MathUtils.degToRad(rotationY);
  parent.add(object);
  const parentId = parent === layoutRoot ? null : parent.userData.studio.id;
  const entry = {
    id,
    label,
    type,
    primitive,
    parentId,
    topLevel: parentId === null,
    children: [],
    defaultPosition: { x: position[0], y: position[1], z: position[2] },
    defaultRotationY: rotationY,
    defaultVisible: object.visible
  };
  object.userData.studio = entry;
  object.castShadow = shadow;
  object.receiveShadow = shadow;
  registry.set(id, object);
  catalog.set(id, entry);
  if (parentId !== null) catalog.get(parentId).children.push(id);
  return object;
}

function createGroup(id, label, parent, position, rotationY = 0) {
  return attach(new THREE.Group(), parent, id, label, 'group', null, position, rotationY, false);
}

function createMesh(id, label, primitive, geometry, material, parent, position, rotationY = 0, shadow = true) {
  return attach(new THREE.Mesh(geometry, material), parent, id, label, 'mesh', primitive, position, rotationY, shadow);
}

function buildLayout() {
  const exhibit = createGroup('exhibit-ensemble', 'Plinth / Panel Ensemble', layoutRoot, [-1.7, 0, -1.25], -8);
  const plinth = createGroup('plinth', 'Plinth', exhibit, [-0.85, 0, 0.25]);
  createMesh('plinth-body', 'Plinth Body', 'box', new THREE.BoxGeometry(1.16, 0.86, 1.16), materials.stone, plinth, [0, 0.43, 0]);
  createMesh('plinth-cap', 'Plinth Cap', 'box', new THREE.BoxGeometry(1.28, 0.075, 1.28), materials.stoneCap, plinth, [0, 0.9, 0]);
  createMesh('plinth-plaque', 'Plinth Plaque', 'plane', new THREE.PlaneGeometry(0.46, 0.15), plinthPlaque, plinth, [0, 0.62, 0.586], 0, false);
  const sculpture = createMesh('sculpture', 'Bronze Form', 'torusKnot', new THREE.TorusKnotGeometry(0.23, 0.074, 96, 16), materials.bronze, plinth, [0, 1.29, 0]);
  sculpture.rotation.x = 0.38;
  sculpture.rotation.z = -0.24;

  const panel = createGroup('panel', 'Panel', exhibit, [1.02, 0, -0.66], -6);
  createMesh('panel-post-left', 'Panel Post · Left', 'box', new THREE.BoxGeometry(0.09, 2.36, 0.13), materials.panelFrame, panel, [-1.02, 1.18, 0]);
  createMesh('panel-post-right', 'Panel Post · Right', 'box', new THREE.BoxGeometry(0.09, 2.36, 0.13), materials.panelFrame, panel, [1.02, 1.18, 0]);
  createMesh('panel-crossbar', 'Panel Crossbar', 'box', new THREE.BoxGeometry(2.13, 0.085, 0.13), materials.panelFrame, panel, [0, 2.39, 0]);
  createMesh('panel-frame', 'Artwork Frame', 'box', new THREE.BoxGeometry(1.93, 1.43, 0.09), materials.panelFrame, panel, [0, 1.65, 0]);
  createMesh('panel-artwork', 'Artwork Surface', 'plane', new THREE.PlaneGeometry(1.74, 1.24), panelArt, panel, [0, 1.65, 0.052], 0, false);
  createMesh('panel-placard', 'Panel Placard', 'plane', new THREE.PlaneGeometry(0.62, 0.2), panelPlaque, panel, [0.56, 0.74, 0.075], 0, false);

  const bench = createGroup('visitor-bench', 'Visitor Bench', layoutRoot, [2.65, 0, 2.05], -18);
  createMesh('bench-seat', 'Bench Seat', 'box', new THREE.BoxGeometry(2.5, 0.16, 0.66), materials.oak, bench, [0, 0.46, 0]);
  createMesh('bench-cushion', 'Bench Cushion', 'box', new THREE.BoxGeometry(2.36, 0.075, 0.56), materials.fabric, bench, [0, 0.575, 0]);
  const benchFrame = createGroup('bench-frame', 'Bench Frame', bench, [0, 0, 0]);
  createMesh('bench-leg-left', 'Bench Leg · Left', 'box', new THREE.BoxGeometry(0.12, 0.46, 0.56), materials.darkWood, benchFrame, [-1.02, 0.23, 0]);
  createMesh('bench-leg-right', 'Bench Leg · Right', 'box', new THREE.BoxGeometry(0.12, 0.46, 0.56), materials.darkWood, benchFrame, [1.02, 0.23, 0]);
  createMesh('bench-rail', 'Bench Rail', 'box', new THREE.BoxGeometry(2.02, 0.075, 0.075), materials.darkMetal, benchFrame, [0, 0.16, 0.18]);
}

buildEnvironment();
buildLighting();
buildLayout();
layoutRoot.traverse((object) => {
  if (object.geometry && object.geometry.boundingBox === null) object.geometry.computeBoundingBox();
});
layoutRoot.updateMatrixWorld(true);

const selectionHelper = new THREE.BoxHelper(layoutRoot.children[0], 0xc5673f);
selectionHelper.material.depthTest = false;
selectionHelper.material.transparent = true;
selectionHelper.material.opacity = 0.9;
selectionHelper.renderOrder = 10;
scene.add(selectionHelper);

const state = { selectedId: TOP_LEVEL_IDS[0], activeCamera: 'overview', transition: null };

function findById(root, id) {
  let found = null;
  root.traverse((object) => {
    if (!found && object.userData.studio && object.userData.studio.id === id) found = object;
  });
  return found;
}

function getTopLevelId(id) {
  let entry = catalog.get(id);
  if (!entry) return null;
  while (entry.parentId !== null) entry = catalog.get(entry.parentId);
  return entry.id;
}

function snapshotTransforms() {
  const result = {};
  for (const [id, object] of registry) {
    result[id] = {
      x: object.position.x,
      y: object.position.y,
      z: object.position.z,
      rotationY: THREE.MathUtils.radToDeg(object.rotation.y),
      visible: object.visible
    };
  }
  return result;
}

function applyTransformMap(root, transforms) {
  root.traverse((object) => {
    const studio = object.userData.studio;
    if (!studio) return;
    const transform = transforms[studio.id];
    if (!transform) return;
    object.position.set(transform.x, transform.y, transform.z);
    object.rotation.y = THREE.MathUtils.degToRad(transform.rotationY);
    object.visible = transform.visible;
  });
  root.updateMatrixWorld(true);
}

function applyCandidate(id, candidate) {
  const object = registry.get(id);
  object.position.x = candidate.x;
  object.position.z = candidate.z;
  object.rotation.y = THREE.MathUtils.degToRad(candidate.rotationY);
  if (typeof candidate.visible === 'boolean') object.visible = candidate.visible;
  layoutRoot.updateMatrixWorld(true);
}

function makeLayout(transforms = snapshotTransforms()) {
  function nodeData(id) {
    const entry = catalog.get(id);
    const transform = transforms[id];
    return {
      id: entry.id,
      label: entry.label,
      type: entry.type,
      primitive: entry.primitive,
      position: { x: round4(transform.x), y: round4(transform.y), z: round4(transform.z) },
      rotationY: round4(transform.rotationY),
      visible: transform.visible,
      children: entry.children.map(nodeData)
    };
  }
  return {
    format: FORMAT,
    version: VERSION,
    room: {
      width: ROOM.width,
      depth: ROOM.depth,
      height: ROOM.height,
      bounds: { ...ROOM.bounds }
    },
    elements: TOP_LEVEL_IDS.map(nodeData)
  };
}

const DEFAULT_LAYOUT = makeLayout();

function roomViolation(box, label) {
  if (!box || box.isEmpty()) return `${label} has no measurable bounds.`;
  const bounds = ROOM.bounds;
  const breaches = [];
  if (box.min.x < bounds.minX - EPSILON) breaches.push(`X min ${fixed(box.min.x, 3)} < ${fixed(bounds.minX, 3)}`);
  if (box.max.x > bounds.maxX + EPSILON) breaches.push(`X max ${fixed(box.max.x, 3)} > ${fixed(bounds.maxX, 3)}`);
  if (box.min.z < bounds.minZ - EPSILON) breaches.push(`Z min ${fixed(box.min.z, 3)} < ${fixed(bounds.minZ, 3)}`);
  if (box.max.z > bounds.maxZ + EPSILON) breaches.push(`Z max ${fixed(box.max.z, 3)} > ${fixed(bounds.maxZ, 3)}`);
  if (box.min.y < -EPSILON) breaches.push(`Y min ${fixed(box.min.y, 3)} < 0`);
  if (box.max.y > ROOM.height + EPSILON) breaches.push(`Y max ${fixed(box.max.y, 3)} > ${fixed(ROOM.height, 3)}`);
  return breaches.length ? `${label} would leave the room (${breaches.join(', ')}).` : null;
}

function worldBoxFor(transforms, topLevelId) {
  const scratch = layoutRoot.clone(true);
  applyTransformMap(scratch, transforms);
  const target = findById(scratch, topLevelId);
  return new THREE.Box3().setFromObject(target);
}

function getAllowedRange(id, rotationY) {
  const entry = catalog.get(id);
  if (!entry) return null;
  const rotation = [-ROTATION_LIMIT, ROTATION_LIMIT];
  if (!entry.topLevel) {
    return { x: [-LOCAL_LIMIT, LOCAL_LIMIT], z: [-LOCAL_LIMIT, LOCAL_LIMIT], rotation, local: true, room: { ...ROOM.bounds } };
  }
  const transforms = snapshotTransforms();
  transforms[id] = { ...transforms[id], x: 0, z: 0, rotationY };
  const box = worldBoxFor(transforms, id);
  return {
    x: [ROOM.bounds.minX - box.min.x, ROOM.bounds.maxX - box.max.x],
    z: [ROOM.bounds.minZ - box.min.z, ROOM.bounds.maxZ - box.max.z],
    rotation,
    local: false,
    room: { ...ROOM.bounds }
  };
}

function validateLayout(input) {
  if (!isPlainObject(input)) fail('root', 'must be a JSON object');
  if (input.format !== FORMAT) fail('format', `must be "${FORMAT}"`);
  if (input.version !== VERSION) fail('version', `must be ${VERSION}`);
  if (!isPlainObject(input.room)) fail('room', 'must be an object');
  for (const key of ['width', 'depth', 'height']) {
    if (typeof input.room[key] !== 'number' || Math.abs(input.room[key] - ROOM[key]) > EPSILON) {
      fail(`room.${key}`, `must be ${ROOM[key]}`);
    }
  }
  if (!isPlainObject(input.room.bounds)) fail('room.bounds', 'must be an object');
  for (const [key, expected] of Object.entries(ROOM.bounds)) {
    if (typeof input.room.bounds[key] !== 'number' || Math.abs(input.room.bounds[key] - expected) > EPSILON) {
      fail(`room.bounds.${key}`, `must be ${expected}`);
    }
  }
  if (!Array.isArray(input.elements)) fail('elements', 'must be an array');
  if (input.elements.length !== TOP_LEVEL_IDS.length) {
    fail('elements', `must contain exactly ${TOP_LEVEL_IDS.length} top-level elements`);
  }

  const transforms = {};
  const seen = new Set();

  function walk(node, path, parentId) {
    if (!isPlainObject(node)) fail(path, 'must be an object');
    if (typeof node.id !== 'string') fail(`${path}.id`, 'must be a string');
    const entry = catalog.get(node.id);
    if (!entry) fail(`${path}.id`, `unknown hierarchy id "${node.id}"`);
    if (entry.parentId !== parentId) {
      fail(`${path}.id`, parentId === null ? 'must be a top-level element' : `must be a child of "${parentId}"`);
    }
    if (seen.has(node.id)) fail(`${path}.id`, `duplicate hierarchy id "${node.id}"`);
    seen.add(node.id);
    if (node.type !== entry.type) fail(`${path}.type`, `must be "${entry.type}"`);
    const primitive = node.primitive === undefined ? null : node.primitive;
    if (primitive !== entry.primitive) {
      fail(`${path}.primitive`, entry.primitive === null ? 'must be null or omitted' : `must be "${entry.primitive}"`);
    }
    if (typeof node.label !== 'string' || node.label.trim() === '') fail(`${path}.label`, 'must be a non-empty string');
    if (!isPlainObject(node.position)) fail(`${path}.position`, 'must be an object');
    for (const axis of ['x', 'y', 'z']) {
      if (typeof node.position[axis] !== 'number' || !Number.isFinite(node.position[axis])) {
        fail(`${path}.position.${axis}`, 'must be a finite number');
      }
    }
    if (Math.abs(node.position.y - entry.defaultPosition.y) > EPSILON) {
      fail(`${path}.position.y`, `must be ${entry.defaultPosition.y} (vertical placement is fixed)`);
    }
    if (typeof node.rotationY !== 'number' || !Number.isFinite(node.rotationY)) {
      fail(`${path}.rotationY`, 'must be a finite number');
    }
    if (node.rotationY < -ROTATION_LIMIT - EPSILON || node.rotationY > ROTATION_LIMIT + EPSILON) {
      fail(`${path}.rotationY`, `must be between -${ROTATION_LIMIT} and ${ROTATION_LIMIT}`);
    }
    if (typeof node.visible !== 'boolean') fail(`${path}.visible`, 'must be a boolean');

    if (entry.topLevel) {
      if (node.position.x < ROOM.bounds.minX - EPSILON || node.position.x > ROOM.bounds.maxX + EPSILON) {
        fail(`${path}.position.x`, `must be within ${formatRange(ROOM.bounds.minX, ROOM.bounds.maxX)} m`);
      }
      if (node.position.z < ROOM.bounds.minZ - EPSILON || node.position.z > ROOM.bounds.maxZ + EPSILON) {
        fail(`${path}.position.z`, `must be within ${formatRange(ROOM.bounds.minZ, ROOM.bounds.maxZ)} m`);
      }
    } else {
      if (node.position.x < -LOCAL_LIMIT - EPSILON || node.position.x > LOCAL_LIMIT + EPSILON) {
        fail(`${path}.position.x`, `local coordinate must be within ${formatRange(-LOCAL_LIMIT, LOCAL_LIMIT)} m`);
      }
      if (node.position.z < -LOCAL_LIMIT - EPSILON || node.position.z > LOCAL_LIMIT + EPSILON) {
        fail(`${path}.position.z`, `local coordinate must be within ${formatRange(-LOCAL_LIMIT, LOCAL_LIMIT)} m`);
      }
    }

    transforms[entry.id] = {
      x: node.position.x,
      y: entry.defaultPosition.y,
      z: node.position.z,
      rotationY: node.rotationY,
      visible: node.visible
    };

    if (!Array.isArray(node.children)) fail(`${path}.children`, 'must be an array');
    const childIds = node.children.map((child) => (isPlainObject(child) ? child.id : undefined));
    if (new Set(childIds).size !== childIds.length) fail(`${path}.children`, 'contains duplicate child ids');
    const expected = entry.children;
    const missing = expected.filter((childId) => !childIds.includes(childId));
    const extra = childIds.filter((childId) => typeof childId === 'string' && !expected.includes(childId));
    if (childIds.length !== expected.length || missing.length || extra.length) {
      fail(`${path}.children`, `expected exactly [${expected.join(', ')}]`);
    }
    node.children.forEach((child, index) => walk(child, `${path}.children[${index}]`, entry.id));
  }

  input.elements.forEach((element, index) => walk(element, `elements[${index}]`, null));
  if (seen.size !== catalog.size) {
    const missing = [...catalog.keys()].filter((id) => !seen.has(id));
    fail('elements', `missing hierarchy nodes [${missing.join(', ')}]`);
  }

  const scratch = layoutRoot.clone(true);
  applyTransformMap(scratch, transforms);
  for (const topLevelId of TOP_LEVEL_IDS) {
    const box = new THREE.Box3().setFromObject(findById(scratch, topLevelId));
    const violation = roomViolation(box, catalog.get(topLevelId).label);
    if (violation) fail('bounds', violation);
  }
  return transforms;
}

function validateCandidate(id, patch) {
  const entry = catalog.get(id);
  if (!entry) return { ok: false, field: 'x', message: `Unknown hierarchy id "${id}".` };
  const current = snapshotTransforms();
  const candidate = { ...current[id] };
  for (const key of ['x', 'z', 'rotationY']) {
    if (patch[key] === undefined) continue;
    if (typeof patch[key] !== 'number' || !Number.isFinite(patch[key])) {
      return { ok: false, field: key, message: `${FIELD_LABELS[key]} must be a finite number.` };
    }
    candidate[key] = patch[key];
  }
  if (patch.visible !== undefined) {
    if (typeof patch.visible !== 'boolean') return { ok: false, field: 'x', message: 'Visibility must be a boolean.' };
    candidate.visible = patch.visible;
  }
  candidate.y = entry.defaultPosition.y;
  if (candidate.rotationY < -ROTATION_LIMIT - EPSILON || candidate.rotationY > ROTATION_LIMIT + EPSILON) {
    return { ok: false, field: 'rotationY', message: `Rejected: Y rotation must be between -${ROTATION_LIMIT}° and ${ROTATION_LIMIT}°.` };
  }
  const range = getAllowedRange(id, candidate.rotationY);
  if (candidate.x < range.x[0] - EPSILON || candidate.x > range.x[1] + EPSILON) {
    return { ok: false, field: 'x', message: `Rejected: X must be ${formatRange(range.x[0], range.x[1])} m for this element.` };
  }
  if (candidate.z < range.z[0] - EPSILON || candidate.z > range.z[1] + EPSILON) {
    return { ok: false, field: 'z', message: `Rejected: Z must be ${formatRange(range.z[0], range.z[1])} m for this element.` };
  }
  const topLevelId = getTopLevelId(id);
  const map = { ...current, [id]: candidate };
  const violation = roomViolation(worldBoxFor(map, topLevelId), catalog.get(topLevelId).label);
  if (violation) return { ok: false, field: 'bounds', message: `Rejected: ${violation}` };
  return { ok: true, candidate, map };
}

function commitLayout(transforms) {
  applyTransformMap(layoutRoot, transforms);
  refreshSelection();
}

const transformInputs = { x: dom.posX, z: dom.posZ, rotationY: dom.rotationY };

function setJsonStatus(message, kind = '') {
  dom.jsonStatus.textContent = message;
  dom.jsonStatus.className = `io-status${kind ? ` is-${kind}` : ''}`;
}

function setRevisionStatus(message, kind = '') {
  dom.revisionStatus.textContent = message;
  dom.revisionStatus.className = `microcopy${kind ? ` is-${kind}` : ''}`;
}

function setTransformError(field, message) {
  for (const [key, input] of Object.entries(transformInputs)) {
    input.classList.toggle('is-invalid', key === field);
  }
  dom.transformError.textContent = message;
  dom.transformError.classList.add('is-visible');
}

function clearTransformError() {
  for (const input of Object.values(transformInputs)) input.classList.remove('is-invalid');
  dom.transformError.textContent = '';
  dom.transformError.classList.remove('is-visible');
}

function parseNumeric(raw) {
  const text = raw.trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

function buildSelector() {
  dom.elementSelect.innerHTML = '';
  const topGroup = document.createElement('optgroup');
  topGroup.label = 'Top-level layout objects';
  const nestedGroup = document.createElement('optgroup');
  nestedGroup.label = 'Nested parts';
  for (const id of TOP_LEVEL_IDS) {
    topGroup.append(new Option(catalog.get(id).label, id));
  }
  for (const [id, entry] of catalog) {
    if (!entry.topLevel) nestedGroup.append(new Option(`↳ ${entry.label}`, id));
  }
  dom.elementSelect.append(topGroup, nestedGroup);
}

function buildTree() {
  dom.hierarchyTree.innerHTML = '';
  function appendNode(id, depth) {
    const entry = catalog.get(id);
    const object = registry.get(id);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tree-node';
    button.setAttribute('role', 'treeitem');
    button.setAttribute('aria-selected', String(id === state.selectedId));
    button.style.paddingLeft = `${7 + depth * 14}px`;
    if (id === state.selectedId) button.classList.add('is-selected');
    if (!object.visible) button.classList.add('is-hidden');

    const glyph = document.createElement('span');
    glyph.className = 'tree-glyph';
    glyph.textContent = entry.type === 'group' ? '◇' : '·';
    const name = document.createElement('span');
    name.className = 'tree-name';
    name.textContent = entry.label;
    const kind = document.createElement('span');
    kind.className = 'tree-kind';
    kind.textContent = entry.type === 'group' ? 'group' : entry.primitive;
    button.append(glyph, name, kind);
    button.addEventListener('click', () => selectElement(id));
    dom.hierarchyTree.append(button);
    for (const childId of entry.children) appendNode(childId, depth + 1);
  }
  for (const id of TOP_LEVEL_IDS) appendNode(id, 0);
}

function updateRangeHint() {
  const object = registry.get(state.selectedId);
  const range = getAllowedRange(state.selectedId, THREE.MathUtils.radToDeg(object.rotation.y));
  const coordinates = range.local
    ? `Local X/Z ${formatRange(range.x[0], range.x[1])} m`
    : `X ${formatRange(range.x[0], range.x[1])} m · Z ${formatRange(range.z[0], range.z[1])} m`;
  dom.rangeHint.textContent = `${coordinates} · Rotation ${formatRange(range.rotation[0], range.rotation[1], 0)}°`;
  dom.boundsChip.textContent = `ROOM X ±${fixed(ROOM.bounds.maxX)} · Z ±${fixed(ROOM.bounds.maxZ)}`;
}

function updateSelectionChip() {
  const entry = catalog.get(state.selectedId);
  const object = registry.get(state.selectedId);
  dom.selectionChip.textContent = `Selected · ${entry.label}${object.visible ? '' : ' (hidden)'}`;
}

function updateSelectionHelper() {
  const object = registry.get(state.selectedId);
  selectionHelper.setFromObject(object);
  let ancestor = object;
  let effectiveVisibility = true;
  while (ancestor && ancestor !== scene) {
    if (!ancestor.visible) {
      effectiveVisibility = false;
      break;
    }
    ancestor = ancestor.parent;
  }
  selectionHelper.visible = effectiveVisibility;
}

function refreshSelection() {
  const entry = catalog.get(state.selectedId);
  const object = registry.get(state.selectedId);
  dom.elementSelect.value = entry.id;
  dom.elementType.textContent = entry.primitive ? `${entry.type} / ${entry.primitive}` : entry.type;
  dom.elementParent.textContent = entry.parentId
    ? `Child of ${catalog.get(entry.parentId).label} · local coordinates`
    : 'Top-level layout object · room coordinates';
  dom.posX.value = fixed(object.position.x, 2);
  dom.posZ.value = fixed(object.position.z, 2);
  dom.rotationY.value = fixed(THREE.MathUtils.radToDeg(object.rotation.y), 2);
  dom.visibilityToggle.checked = object.visible;
  clearTransformError();
  updateRangeHint();
  buildTree();
  updateSelectionChip();
  updateSelectionHelper();
}

function selectElement(id) {
  if (!registry.has(id)) return { ok: false, error: `Unknown hierarchy id "${id}".` };
  state.selectedId = id;
  refreshSelection();
  return { ok: true, id };
}

function onTransformInput(event) {
  const editedField = event.target.dataset.field || 'x';
  const values = {};
  for (const [key, input] of Object.entries(transformInputs)) {
    const value = parseNumeric(input.value);
    if (value === null) {
      setTransformError(key, `${FIELD_LABELS[key]} must be a finite number.`);
      return { ok: false, error: `${FIELD_LABELS[key]} must be a finite number.` };
    }
    values[key] = value;
  }
  const result = validateCandidate(state.selectedId, values);
  if (!result.ok) {
    setTransformError(result.field === 'bounds' ? editedField : result.field, result.message);
    return { ok: false, error: result.message };
  }
  applyCandidate(state.selectedId, result.candidate);
  clearTransformError();
  updateRangeHint();
  buildTree();
  updateSelectionChip();
  updateSelectionHelper();
  return { ok: true };
}

function readRevisions() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => isPlainObject(item) && typeof item.name === 'string' && item.name.trim() && isPlainObject(item.layout));
  } catch {
    return [];
  }
}

function writeRevisions(revisions) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(revisions));
    return true;
  } catch {
    return false;
  }
}

function revisionDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Saved locally';
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function renderRevisions(preferredName = '') {
  const revisions = readRevisions();
  dom.revisionSelect.innerHTML = '';
  dom.revisionList.innerHTML = '';
  dom.revisionCount.textContent = `${revisions.length} saved`;
  if (revisions.length === 0) {
    dom.revisionSelect.append(new Option('No saved revisions', ''));
    const empty = document.createElement('p');
    empty.className = 'revision-empty';
    empty.textContent = 'Name a layout and press Save to keep a local revision.';
    dom.revisionList.append(empty);
  } else {
    for (const revision of revisions) {
      dom.revisionSelect.append(new Option(`${revision.name} · ${revisionDate(revision.savedAt)}`, revision.name));
      const item = document.createElement('div');
      item.className = 'revision-item';
      const text = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = revision.name;
      const date = document.createElement('small');
      date.textContent = revisionDate(revision.savedAt);
      text.append(title, date);
      const tag = document.createElement('span');
      tag.className = 'item-tag';
      tag.textContent = 'LOCAL';
      item.append(text, tag);
      dom.revisionList.append(item);
    }
    dom.revisionSelect.value = revisions.some((revision) => revision.name === preferredName) ? preferredName : revisions[0].name;
  }
  dom.loadRevisionBtn.disabled = revisions.length === 0;
  dom.deleteRevisionBtn.disabled = revisions.length === 0;
}

function saveRevision(name) {
  const cleanName = String(name || '').trim().slice(0, 40);
  if (!cleanName) {
    setRevisionStatus('Enter a revision name before saving.', 'error');
    return { ok: false, error: 'Enter a revision name before saving.' };
  }
  const entry = { name: cleanName, savedAt: new Date().toISOString(), layout: makeLayout() };
  const revisions = [entry, ...readRevisions().filter((revision) => revision.name !== cleanName)];
  if (!writeRevisions(revisions)) {
    setRevisionStatus('Could not write to localStorage in this browser.', 'error');
    return { ok: false, error: 'Could not write to localStorage in this browser.' };
  }
  dom.revisionName.value = cleanName;
  renderRevisions(cleanName);
  setRevisionStatus(`Saved "${cleanName}" in this browser.`, 'success');
  return { ok: true, name: cleanName };
}

function loadRevision(name) {
  const selected = String(name || dom.revisionSelect.value || '').trim();
  const revision = readRevisions().find((item) => item.name === selected);
  if (!revision) {
    setRevisionStatus('Select a saved revision to load.', 'error');
    return { ok: false, error: 'Select a saved revision to load.' };
  }
  try {
    const transforms = validateLayout(revision.layout);
    commitLayout(transforms);
    renderRevisions(revision.name);
    setRevisionStatus(`Loaded "${revision.name}" without changing the room.`, 'success');
    return { ok: true, name: revision.name };
  } catch (error) {
    setRevisionStatus(`Load rejected: ${error.message}`, 'error');
    return { ok: false, error: error.message };
  }
}

function deleteRevision(name) {
  const selected = String(name || dom.revisionSelect.value || '').trim();
  const revisions = readRevisions();
  if (!revisions.some((item) => item.name === selected)) {
    setRevisionStatus('Select a saved revision to delete.', 'error');
    return { ok: false, error: 'Select a saved revision to delete.' };
  }
  if (!writeRevisions(revisions.filter((item) => item.name !== selected))) {
    setRevisionStatus('Could not update localStorage in this browser.', 'error');
    return { ok: false, error: 'Could not update localStorage in this browser.' };
  }
  renderRevisions();
  setRevisionStatus(`Deleted "${selected}".`, 'success');
  return { ok: true, name: selected };
}

function resetLayout() {
  const transforms = validateLayout(DEFAULT_LAYOUT);
  commitLayout(transforms);
  goToCamera('overview');
  setRevisionStatus('Active layout reset to the default composition; revisions remain saved.', 'success');
  return { ok: true };
}

function exportJson() {
  const json = JSON.stringify(makeLayout(), null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `exhibit-layout-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  setJsonStatus('Exported the complete hierarchy as a schema v1 snapshot.', 'success');
  return { ok: true, layout: makeLayout() };
}

function importLayout(input) {
  let parsed = input;
  if (typeof input === 'string') {
    try {
      parsed = JSON.parse(input);
    } catch (error) {
      const message = `Import rejected: invalid JSON (${error.message})`;
      setJsonStatus(message, 'error');
      return { ok: false, error: message };
    }
  }
  try {
    const transforms = validateLayout(parsed);
    commitLayout(transforms);
    setJsonStatus('Import accepted: hierarchy, types and bounds are valid. Layout applied atomically.', 'success');
    return { ok: true };
  } catch (error) {
    const message = `Import rejected: ${error.message}`;
    setJsonStatus(message, 'error');
    return { ok: false, error: message };
  }
}

function setActiveCameraStyle(name) {
  dom.overviewBtn.classList.toggle('is-active', name === 'overview');
  dom.personBtn.classList.toggle('is-active', name === 'person');
}

function goToCamera(name, immediate = false) {
  const bookmark = CAMERAS[name];
  if (!bookmark) return { ok: false, error: `Unknown camera bookmark "${name}".` };
  const damping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = damping;
  state.activeCamera = name;
  setActiveCameraStyle(name);
  if (immediate) {
    state.transition = null;
    camera.position.copy(bookmark.position);
    controls.target.copy(bookmark.target);
    camera.fov = bookmark.fov;
    camera.updateProjectionMatrix();
    controls.update();
  } else {
    state.transition = {
      started: performance.now(),
      duration: 720,
      fromPosition: camera.position.clone(),
      toPosition: bookmark.position.clone(),
      fromTarget: controls.target.clone(),
      toTarget: bookmark.target.clone(),
      fromFov: camera.fov,
      toFov: bookmark.fov
    };
  }
  dom.cameraStatus.textContent = `${name === 'overview' ? 'Overview' : 'Person'} bookmark active${immediate ? '.' : ' · moving camera…'}`;
  return { ok: true, name };
}

function updateCameraTransition(now) {
  const transition = state.transition;
  if (!transition) return;
  const progress = Math.min(1, (now - transition.started) / transition.duration);
  const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - ((-2 * progress + 2) ** 3) / 2;
  camera.position.lerpVectors(transition.fromPosition, transition.toPosition, eased);
  controls.target.lerpVectors(transition.fromTarget, transition.toTarget, eased);
  camera.fov = THREE.MathUtils.lerp(transition.fromFov, transition.toFov, eased);
  camera.updateProjectionMatrix();
  if (progress >= 1) {
    state.transition = null;
    dom.cameraStatus.textContent = `${state.activeCamera === 'overview' ? 'Overview' : 'Person'} bookmark active.`;
  }
}

function getTransform(id) {
  const object = registry.get(id);
  if (!object) return null;
  const entry = catalog.get(id);
  return {
    id,
    label: entry.label,
    type: entry.type,
    primitive: entry.primitive,
    parentId: entry.parentId,
    position: { x: object.position.x, y: object.position.y, z: object.position.z },
    rotationY: THREE.MathUtils.radToDeg(object.rotation.y),
    visible: object.visible
  };
}

dom.elementSelect.addEventListener('change', (event) => selectElement(event.target.value));
for (const input of Object.values(transformInputs)) {
  input.addEventListener('input', onTransformInput);
  input.addEventListener('change', onTransformInput);
}
dom.visibilityToggle.addEventListener('change', () => {
  registry.get(state.selectedId).visible = dom.visibilityToggle.checked;
  buildTree();
  updateSelectionChip();
  updateSelectionHelper();
});
dom.overviewBtn.addEventListener('click', () => goToCamera('overview'));
dom.personBtn.addEventListener('click', () => goToCamera('person'));
dom.saveRevisionBtn.addEventListener('click', () => saveRevision(dom.revisionName.value));
dom.loadRevisionBtn.addEventListener('click', () => loadRevision());
dom.deleteRevisionBtn.addEventListener('click', () => deleteRevision());
dom.resetBtn.addEventListener('click', () => resetLayout());
dom.revisionSelect.addEventListener('change', () => {
  dom.revisionName.value = dom.revisionSelect.value;
});
dom.exportJsonBtn.addEventListener('click', () => exportJson());
dom.importJsonBtn.addEventListener('click', () => dom.importFile.click());
dom.applyJsonBtn.addEventListener('click', () => importLayout(dom.jsonText.value));
dom.importFile.addEventListener('change', async (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  dom.jsonText.value = await file.text();
  importLayout(dom.jsonText.value);
  event.target.value = '';
});

controls.addEventListener('start', () => {
  state.transition = null;
  state.activeCamera = null;
  setActiveCameraStyle(null);
  dom.cameraStatus.textContent = 'Free orbit · choose a bookmark to return.';
});

window.studio = {
  format: FORMAT,
  version: VERSION,
  room: JSON.parse(JSON.stringify(ROOM)),
  getLayout: () => makeLayout(),
  exportLayout: () => makeLayout(),
  getTransform,
  getSelectedId: () => state.selectedId,
  setTransform: (id, patch) => {
    const result = validateCandidate(id, patch || {});
    if (!result.ok) return { ok: false, error: result.message };
    applyCandidate(id, result.candidate);
    refreshSelection();
    return { ok: true, transform: getTransform(id) };
  },
  importLayout,
  select: selectElement,
  saveRevision,
  loadRevision,
  deleteRevision,
  resetLayout,
  getRevisions: () => readRevisions(),
  setCamera: (name) => goToCamera(name),
  getCamera: () => ({
    position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
    target: { x: controls.target.x, y: controls.target.y, z: controls.target.z },
    fov: camera.fov,
    bookmark: state.activeCamera
  }),
  getBounds: (id = state.selectedId) => {
    const object = registry.get(id);
    if (!object) return null;
    const range = getAllowedRange(id, THREE.MathUtils.radToDeg(object.rotation.y));
    return { ...range, height: ROOM.height, coordinateSystem: range.local ? 'local' : 'room' };
  }
};
window.__studio = window.studio;

function resize() {
  const width = Math.max(1, dom.stage.clientWidth);
  const height = Math.max(1, dom.stage.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function animate(now) {
  requestAnimationFrame(animate);
  updateCameraTransition(now);
  controls.update();
  if (selectionHelper.visible) selectionHelper.update();
  renderer.render(scene, camera);
}

buildSelector();
renderRevisions();
selectElement(TOP_LEVEL_IDS[0]);
goToCamera('overview', true);
resize();
if ('ResizeObserver' in window) new ResizeObserver(resize).observe(dom.stage);
window.addEventListener('resize', resize);
requestAnimationFrame(animate);
