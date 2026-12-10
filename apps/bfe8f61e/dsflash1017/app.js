import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const ROOM = Object.freeze({
  width: 12,
  depth: 10,
  height: 4.4,
  inner: Object.freeze({
    minX: -5.75,
    maxX: 5.75,
    minZ: -4.72,
    maxZ: 4.72,
  }),
});

const STORAGE_KEY = 'snapshot-studio.revisions.v1';
const LAYOUT_FORMAT = 'snapshot-studio/layout';
const LAYOUT_VERSION = 1;

const ELEMENT_DEFS = [
  {
    id: 'plinth-panel',
    label: 'Plinth & Panel',
    type: 'group',
    swatch: '#cf744a',
    footprint: { x: 1.02, z: 0.57 },
    initial: { x: -1.85, z: -1.3, rotationY: 8, visible: true },
    children: [
      {
        id: 'stone-plinth',
        label: 'Stone plinth',
        type: 'group',
        children: [
          { id: 'plinth-base', label: 'Plinth base', type: 'mesh' },
          { id: 'plinth-top', label: 'Plinth top', type: 'mesh' },
        ],
      },
      {
        id: 'panel-assembly',
        label: 'Panel assembly',
        type: 'group',
        children: [
          { id: 'panel-frame', label: 'Panel frame', type: 'mesh' },
          { id: 'panel-artwork', label: 'Artwork', type: 'mesh' },
          { id: 'panel-label', label: 'Object label', type: 'mesh' },
        ],
      },
    ],
  },
  {
    id: 'gallery-bench',
    label: 'Gallery Bench',
    type: 'group',
    swatch: '#a47a4e',
    footprint: { x: 1.2, z: 0.43 },
    initial: { x: 2.25, z: 1.2, rotationY: -8, visible: true },
    children: [
      {
        id: 'bench-seat',
        label: 'Seat',
        type: 'group',
        children: [{ id: 'bench-slats', label: 'Slatted seat', type: 'mesh' }],
      },
      {
        id: 'bench-frame',
        label: 'Frame',
        type: 'group',
        children: [
          { id: 'bench-leg-left', label: 'Left leg', type: 'mesh' },
          { id: 'bench-leg-right', label: 'Right leg', type: 'mesh' },
          { id: 'bench-stretcher', label: 'Stretcher', type: 'mesh' },
        ],
      },
      { id: 'bench-book', label: 'Reference book', type: 'mesh' },
    ],
  },
  {
    id: 'ceramic-study',
    label: 'Ceramic Study',
    type: 'group',
    swatch: '#b65736',
    footprint: { x: 0.37, z: 0.37 },
    initial: { x: 3.85, z: -2.4, rotationY: 22, visible: true },
    children: [
      {
        id: 'ceramic-plinth',
        label: 'Ceramic plinth',
        type: 'group',
        children: [
          { id: 'ceramic-plinth-block', label: 'Plinth block', type: 'mesh' },
          { id: 'ceramic-plinth-cap', label: 'Plinth cap', type: 'mesh' },
        ],
      },
      {
        id: 'ceramic-vessel',
        label: 'Vessel',
        type: 'group',
        children: [
          { id: 'vessel-body', label: 'Vessel body', type: 'mesh' },
          { id: 'vessel-rim', label: 'Vessel rim', type: 'mesh' },
        ],
      },
    ],
  },
];

const ELEMENT_BY_ID = new Map(ELEMENT_DEFS.map((definition) => [definition.id, definition]));
const ELEMENT_IDS = new Set(ELEMENT_BY_ID.keys());
const initialLayout = ELEMENT_DEFS.map((definition) => ({ id: definition.id, ...definition.initial }));

let layout = cloneLayout(initialLayout);
let selectedId = ELEMENT_DEFS[0].id;
let revisions = readRevisions();
let hasFieldError = false;
let activeCameraBookmark = 'overview';
let cameraTween = null;
let toastSequence = 0;
let needsRender = true;

const viewport = document.querySelector('#viewport');
const elementSelect = document.querySelector('#element-select');
const positionXInput = document.querySelector('#position-x');
const positionZInput = document.querySelector('#position-z');
const rotationYInput = document.querySelector('#rotation-y');
const rotationRange = document.querySelector('#rotation-range');
const visibilityToggle = document.querySelector('#visibility-toggle');
const fieldError = document.querySelector('#field-error');
const boundsReadout = document.querySelector('#bounds-readout');
const boundsMode = document.querySelector('#bounds-mode');
const stageStatus = document.querySelector('.stage-status');
const stageStatusText = document.querySelector('#stage-status-text');
const elementDescription = document.querySelector('#element-description-text');
const elementSwatch = document.querySelector('.element-swatch');
const toastRegion = document.querySelector('#toast-region');
const revisionList = document.querySelector('#revision-list');
const revisionCount = document.querySelector('#revision-count');
const revisionNameInput = document.querySelector('#revision-name');
const importFileInput = document.querySelector('#import-file');
const cameraOverviewButton = document.querySelector('#camera-overview');
const cameraPersonButton = document.querySelector('#camera-person');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd8d0c2);
scene.fog = new THREE.Fog(0xd8d0c2, 24, 46);

const camera = new THREE.PerspectiveCamera(36, 1, 0.08, 80);
camera.position.set(9.3, 6.8, 12.4);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.target.set(0, 1.25, -1.2);
controls.minDistance = 3.5;
controls.maxDistance = 32;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = Math.PI * 0.485;
controls.zoomSpeed = 0.75;
controls.rotateSpeed = 0.55;
controls.panSpeed = 0.55;
controls.screenSpacePanning = false;
controls.update();

const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
const textures = createTextures();
const materials = createMaterials(textures);
const sceneGroups = new Map();

setupLights();
buildRoom();
buildExhibits();
setupSelectionHelper();
bindInterface();
resizeViewport();
setCameraBookmark('overview', false);
renderRevisions();
syncInspector();

const resizeObserver = new ResizeObserver(() => resizeViewport());
resizeObserver.observe(viewport);

renderer.setAnimationLoop(() => {
  if (updateCameraTween(performance.now())) needsRender = true;
  controls.update();
  if (needsRender) {
    renderer.render(scene, camera);
    needsRender = false;
    document.documentElement.dataset.studioReady = 'true';
  }
});

function createTextures() {
  return {
    terrazzo: createCanvasTexture(768, 768, drawTerrazzo, {
      repeat: [2.7, 2.25],
      anisotropy: maxAnisotropy,
    }),
    plaster: createCanvasTexture(640, 640, drawPlaster, {
      repeat: [1.7, 1.25],
      anisotropy: maxAnisotropy,
    }),
    stone: createCanvasTexture(512, 512, drawStone, {
      repeat: [1.35, 1.35],
      anisotropy: maxAnisotropy,
    }),
    wood: createCanvasTexture(512, 512, drawWood, {
      repeat: [1.2, 1.5],
      anisotropy: maxAnisotropy,
    }),
    artwork: createCanvasTexture(640, 800, drawArtwork, {
      anisotropy: maxAnisotropy,
    }),
    label: createCanvasTexture(256, 96, drawObjectLabel, {
      anisotropy: maxAnisotropy,
    }),
    sign: createCanvasTexture(900, 380, drawWallSign, {
      anisotropy: maxAnisotropy,
    }),
  };
}

function createMaterials(texturesObject) {
  return {
    floor: new THREE.MeshStandardMaterial({
      map: texturesObject.terrazzo,
      color: 0xf1ece2,
      roughness: 0.74,
      metalness: 0,
      envMapIntensity: 0.24,
    }),
    plaster: new THREE.MeshStandardMaterial({
      map: texturesObject.plaster,
      color: 0xf2ece1,
      roughness: 0.96,
      metalness: 0,
      envMapIntensity: 0.18,
    }),
    plasterShadow: new THREE.MeshStandardMaterial({
      color: 0xcfc7b9,
      roughness: 0.96,
    }),
    slab: new THREE.MeshStandardMaterial({
      color: 0xb9ae9d,
      roughness: 0.93,
    }),
    terrazzo: new THREE.MeshStandardMaterial({
      map: texturesObject.terrazzo,
      color: 0xe9e2d6,
      roughness: 0.75,
    }),
    stone: new THREE.MeshStandardMaterial({
      map: texturesObject.stone,
      color: 0xd8c8ae,
      roughness: 0.78,
      metalness: 0,
      envMapIntensity: 0.22,
    }),
    stoneDark: new THREE.MeshStandardMaterial({
      map: texturesObject.stone,
      color: 0x9a8067,
      roughness: 0.82,
    }),
    frame: new THREE.MeshStandardMaterial({
      color: 0x472f24,
      roughness: 0.45,
      metalness: 0.08,
    }),
    artwork: new THREE.MeshStandardMaterial({
      map: texturesObject.artwork,
      roughness: 0.57,
      metalness: 0,
      envMapIntensity: 0.32,
    }),
    wood: new THREE.MeshStandardMaterial({
      map: texturesObject.wood,
      color: 0xa77b55,
      roughness: 0.52,
      metalness: 0,
      envMapIntensity: 0.2,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: 0x262824,
      roughness: 0.37,
      metalness: 0.63,
    }),
    ceramic: new THREE.MeshStandardMaterial({
      color: 0xb25738,
      roughness: 0.34,
      metalness: 0.02,
      envMapIntensity: 0.54,
    }),
    ceramicGlaze: new THREE.MeshStandardMaterial({
      color: 0xdf906b,
      roughness: 0.23,
      metalness: 0.01,
      envMapIntensity: 0.55,
    }),
    book: new THREE.MeshStandardMaterial({
      color: 0x3b4b4a,
      roughness: 0.63,
    }),
    page: new THREE.MeshStandardMaterial({
      color: 0xe9dfcd,
      roughness: 0.9,
    }),
    emissive: new THREE.MeshStandardMaterial({
      color: 0xffe3bb,
      emissive: 0xffc98d,
      emissiveIntensity: 5.2,
      roughness: 0.35,
    }),
    sign: new THREE.MeshBasicMaterial({
      map: texturesObject.sign,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
    label: new THREE.MeshBasicMaterial({
      map: texturesObject.label,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  };
}

function setupLights() {
  const hemisphere = new THREE.HemisphereLight(0xfff8eb, 0x5a5143, 0.82);
  scene.add(hemisphere);

  const sun = new THREE.DirectionalLight(0xffefd7, 3.1);
  sun.position.set(-5.5, 10, 7.5);
  sun.target.position.set(0, 0.8, -1.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -9;
  sun.shadow.camera.right = 9;
  sun.shadow.camera.top = 9;
  sun.shadow.camera.bottom = -9;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 25;
  sun.shadow.bias = -0.00015;
  sun.shadow.normalBias = 0.018;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);

  const fill = new THREE.DirectionalLight(0xbccbd0, 0.68);
  fill.position.set(8, 5, 3);
  scene.add(fill);

  const wallWash = new THREE.PointLight(0xffc88f, 14, 8.5, 2);
  wallWash.position.set(3.7, 3.35, -3.7);
  scene.add(wallWash);

  const frontWash = new THREE.PointLight(0xffe0bb, 10, 9, 2);
  frontWash.position.set(-3.4, 3.6, 2.2);
  scene.add(frontWash);
}

function buildRoom() {
  const room = new THREE.Group();
  room.name = 'Room architecture';
  scene.add(room);

  const world = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), materials.slab);
  world.rotation.x = -Math.PI / 2;
  world.position.y = -0.38;
  world.receiveShadow = true;
  room.add(world);

  const slab = roundedBox(12.45, 0.32, 10.5, 4, 0.07);
  const slabMesh = new THREE.Mesh(slab, materials.slab);
  slabMesh.position.y = -0.16;
  slabMesh.receiveShadow = true;
  slabMesh.castShadow = true;
  room.add(slabMesh);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12.18, 10.22), materials.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.006, 0);
  floor.receiveShadow = true;
  room.add(floor);

  const threshold = new THREE.Mesh(new THREE.BoxGeometry(12.22, 0.11, 0.26), materials.stoneDark);
  threshold.position.set(0, 0.028, 5.02);
  threshold.receiveShadow = true;
  room.add(threshold);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(12.48, ROOM.height, 0.24), materials.plaster);
  backWall.position.set(0, ROOM.height / 2, -5.12);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  room.add(backWall);

  const sideWallGeometry = new THREE.BoxGeometry(0.24, ROOM.height, 3.55);
  const leftWall = new THREE.Mesh(sideWallGeometry, materials.plaster);
  leftWall.position.set(-6.12, ROOM.height / 2, -3.335);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  room.add(leftWall);

  const rightWall = leftWall.clone();
  rightWall.position.x = 6.12;
  room.add(rightWall);

  const sideCapGeometry = new THREE.BoxGeometry(0.36, 0.14, 3.6);
  const leftCap = new THREE.Mesh(sideCapGeometry, materials.stoneDark);
  leftCap.position.set(-6.12, ROOM.height - 0.04, -3.335);
  leftCap.castShadow = true;
  room.add(leftCap);
  const rightCap = leftCap.clone();
  rightCap.position.x = 6.12;
  room.add(rightCap);

  const backCap = new THREE.Mesh(new THREE.BoxGeometry(12.55, 0.14, 0.33), materials.stoneDark);
  backCap.position.set(0, ROOM.height - 0.04, -5.12);
  backCap.castShadow = true;
  room.add(backCap);

  const baseboard = new THREE.Mesh(new THREE.BoxGeometry(12.33, 0.13, 0.035), materials.frame);
  baseboard.position.set(0, 0.065, -4.985);
  baseboard.receiveShadow = true;
  room.add(baseboard);

  const seamMaterial = new THREE.MeshStandardMaterial({ color: 0xd1cabc, roughness: 0.92 });
  for (const x of [-3.12, 0, 3.12]) {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, ROOM.height - 0.25, 0.012), seamMaterial);
    seam.position.set(x, ROOM.height / 2, -4.995);
    room.add(seam);
  }

  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.72, 1.15), materials.sign);
  sign.position.set(2.12, 3.12, -4.988);
  room.add(sign);

  const lightBarGeometry = new THREE.BoxGeometry(0.035, 1.24, 0.035);
  for (const x of [-4.72, 4.72]) {
    const lightBar = new THREE.Mesh(lightBarGeometry, materials.emissive);
    lightBar.position.set(x, 2.3, -4.975);
    room.add(lightBar);
  }

  const track = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.075, 0.075), materials.darkMetal);
  track.position.set(0, ROOM.height - 0.31, -3.5);
  track.castShadow = true;
  room.add(track);

  for (const x of [-3.1, 0, 3.1]) {
    const spotlight = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.48, 10), materials.darkMetal);
    stem.position.y = -0.24;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.2, 16), materials.darkMetal);
    head.position.y = -0.48;
    head.rotation.x = Math.PI * 0.18;
    spotlight.add(stem, head);
    spotlight.position.set(x, ROOM.height - 0.35, -3.5);
    room.add(spotlight);
  }

  const plinthShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(9.8, 1.1),
    new THREE.ShadowMaterial({ color: 0x231f18, opacity: 0.16 })
  );
  plinthShadow.rotation.x = -Math.PI / 2;
  plinthShadow.position.set(0, 0.012, -4.6);
  plinthShadow.receiveShadow = true;
  room.add(plinthShadow);
}

function buildExhibits() {
  const plinthPanel = createPlinthPanel();
  const bench = createBench();
  const ceramic = createCeramicStudy();

  for (const [id, group] of [
    ['plinth-panel', plinthPanel],
    ['gallery-bench', bench],
    ['ceramic-study', ceramic],
  ]) {
    group.userData.elementId = id;
    group.traverse((object) => {
      object.userData.topLevelId = id;
      if (object.isMesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    scene.add(group);
    sceneGroups.set(id, group);
  }

  applyLayoutToScene();
}

function createPlinthPanel() {
  const root = new THREE.Group();
  root.name = 'Plinth & Panel';

  const stoneGroup = new THREE.Group();
  stoneGroup.userData.hierarchyId = 'stone-plinth';
  root.add(stoneGroup);

  const base = new THREE.Mesh(roundedBox(1.55, 0.62, 0.9, 5, 0.025), materials.stone);
  base.userData.hierarchyId = 'plinth-base';
  base.position.y = 0.31;
  stoneGroup.add(base);

  const top = new THREE.Mesh(roundedBox(1.72, 0.1, 0.98, 4, 0.015), materials.stoneDark);
  top.userData.hierarchyId = 'plinth-top';
  top.position.y = 0.67;
  stoneGroup.add(top);

  const panelGroup = new THREE.Group();
  panelGroup.userData.hierarchyId = 'panel-assembly';
  panelGroup.position.y = 0.7;
  panelGroup.rotation.x = -0.025;
  root.add(panelGroup);

  const frame = new THREE.Mesh(roundedBox(1.21, 1.47, 0.085, 4, 0.018), materials.frame);
  frame.userData.hierarchyId = 'panel-frame';
  frame.position.set(-0.12, 0.75, 0);
  panelGroup.add(frame);

  const artwork = new THREE.Mesh(new THREE.PlaneGeometry(1.075, 1.34), materials.artwork);
  artwork.userData.hierarchyId = 'panel-artwork';
  artwork.position.set(-0.12, 0.75, 0.0455);
  panelGroup.add(artwork);

  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.124), materials.label);
  label.userData.hierarchyId = 'panel-label';
  label.position.set(0.63, 0.1, 0.047);
  panelGroup.add(label);

  const rearEasel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.08, 0.05), materials.frame);
  rearEasel.position.set(0.35, 0.6, -0.095);
  rearEasel.rotation.z = -0.12;
  panelGroup.add(rearEasel);

  return root;
}

function createBench() {
  const root = new THREE.Group();
  root.name = 'Gallery Bench';

  const seat = new THREE.Group();
  seat.userData.hierarchyId = 'bench-seat';
  root.add(seat);

  const slatMaterial = materials.wood;
  for (let index = 0; index < 5; index += 1) {
    const slat = new THREE.Mesh(roundedBox(2.32, 0.065, 0.145, 4, 0.014), slatMaterial);
    slat.userData.hierarchyId = index === 0 ? 'bench-slats' : undefined;
    slat.position.set(0, 0.49, -0.29 + index * 0.145);
    seat.add(slat);
  }

  const frame = new THREE.Group();
  frame.userData.hierarchyId = 'bench-frame';
  root.add(frame);

  for (const [side, x] of [
    ['bench-leg-left', -0.96],
    ['bench-leg-right', 0.96],
  ]) {
    const leg = new THREE.Mesh(roundedBox(0.075, 0.46, 0.54, 4, 0.012), materials.darkMetal);
    leg.userData.hierarchyId = side;
    leg.position.set(x, 0.23, 0);
    frame.add(leg);
  }

  const stretcher = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.055, 0.055), materials.darkMetal);
  stretcher.userData.hierarchyId = 'bench-stretcher';
  stretcher.position.set(0, 0.17, 0);
  frame.add(stretcher);

  const book = new THREE.Group();
  book.userData.hierarchyId = 'bench-book';
  const cover = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.035, 0.25), materials.book);
  cover.position.y = 0.545;
  cover.rotation.y = -0.16;
  const pages = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.024, 0.225), materials.page);
  pages.position.set(0, 0.575, 0);
  pages.rotation.y = -0.16;
  book.add(cover, pages);
  book.position.set(0.42, 0, 0.01);
  root.add(book);

  return root;
}

function createCeramicStudy() {
  const root = new THREE.Group();
  root.name = 'Ceramic Study';

  const plinth = new THREE.Group();
  plinth.userData.hierarchyId = 'ceramic-plinth';
  root.add(plinth);

  const block = new THREE.Mesh(roundedBox(0.55, 1.02, 0.55, 4, 0.018), materials.stone);
  block.userData.hierarchyId = 'ceramic-plinth-block';
  block.position.y = 0.51;
  plinth.add(block);

  const cap = new THREE.Mesh(roundedBox(0.62, 0.08, 0.62, 4, 0.01), materials.stoneDark);
  cap.userData.hierarchyId = 'ceramic-plinth-cap';
  cap.position.y = 1.05;
  plinth.add(cap);

  const vesselGroup = new THREE.Group();
  vesselGroup.userData.hierarchyId = 'ceramic-vessel';
  vesselGroup.position.y = 1.09;
  root.add(vesselGroup);

  const profile = [];
  const count = 24;
  for (let index = 0; index <= count; index += 1) {
    const t = index / count;
    const y = t * 0.62;
    const flare = Math.sin(t * Math.PI) * 0.19 + (1 - t) * 0.055;
    const shoulder = Math.exp(-Math.pow((t - 0.54) / 0.16, 2)) * 0.075;
    profile.push(new THREE.Vector2(Math.max(0.022, flare + shoulder), y));
  }
  profile.push(new THREE.Vector2(0.075, 0.64));

  const vessel = new THREE.Mesh(new THREE.LatheGeometry(profile, 48), materials.ceramic);
  vessel.userData.hierarchyId = 'vessel-body';
  vesselGroup.add(vessel);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.015, 10, 36), materials.ceramicGlaze);
  rim.userData.hierarchyId = 'vessel-rim';
  rim.position.y = 0.64;
  rim.rotation.x = Math.PI / 2;
  vesselGroup.add(rim);

  return root;
}

function setupSelectionHelper() {
  const helper = new THREE.BoxHelper(sceneGroups.get(selectedId), 0xd8673e);
  helper.name = 'Selection bounds';
  helper.material.transparent = true;
  helper.material.opacity = 0.6;
  helper.material.depthTest = false;
  helper.material.toneMapped = false;
  helper.renderOrder = 100;
  scene.add(helper);
  scene.userData.selectionHelper = helper;
}

function applyLayoutToScene() {
  for (const state of layout) {
    const group = sceneGroups.get(state.id);
    if (!group) continue;
    group.position.set(state.x, 0, state.z);
    group.rotation.y = THREE.MathUtils.degToRad(state.rotationY);
    group.visible = state.visible;
  }
  updateSelectionHelper(true);
}

function updateSelectionHelper(force = false) {
  const helper = scene.userData.selectionHelper;
  if (!helper) return;
  const group = sceneGroups.get(selectedId);
  if (!force && (!group || !group.visible || hasFieldError)) {
    helper.visible = false;
    return;
  }
  if (!group || !group.visible) {
    helper.visible = false;
    if (force) needsRender = true;
    return;
  }
  helper.visible = true;
  helper.setFromObject(group);
  if (force) needsRender = true;
}

function bindInterface() {
  elementSelect.addEventListener('change', () => {
    selectedId = elementSelect.value;
    clearFieldError();
    syncInspector();
    updateSelectionHelper(true);
  });

  positionXInput.addEventListener('input', () => handlePositionInput('x', positionXInput));
  positionZInput.addEventListener('input', () => handlePositionInput('z', positionZInput));
  positionXInput.addEventListener('change', () => handlePositionCommit('x', positionXInput));
  positionZInput.addEventListener('change', () => handlePositionCommit('z', positionZInput));

  rotationYInput.addEventListener('input', () => handleRotationInput(rotationYInput));
  rotationYInput.addEventListener('change', () => handleRotationInput(rotationYInput));
  rotationRange.addEventListener('input', () => handleRangeRotationInput());

  visibilityToggle.addEventListener('change', () => {
    const state = getSelectedState();
    state.visible = visibilityToggle.checked;
    const group = sceneGroups.get(selectedId);
    if (group) group.visible = state.visible;
    clearFieldError();
    updateStageStatus();
    updateSelectionHelper(true);
  });

  cameraOverviewButton.addEventListener('click', () => setCameraBookmark('overview', true));
  cameraPersonButton.addEventListener('click', () => setCameraBookmark('person', true));

  controls.addEventListener('start', () => {
    if (cameraTween) return;
    markCameraBookmark(null);
  });
  controls.addEventListener('change', () => {
    needsRender = true;
  });

  document.querySelector('#save-revision').addEventListener('click', saveRevision);
  revisionNameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') saveRevision();
  });
  revisionList.addEventListener('click', handleRevisionListClick);
  document.querySelector('#reset-layout').addEventListener('click', resetLayout);

  document.querySelector('#export-json').addEventListener('click', exportJson);
  document.querySelector('#import-json').addEventListener('click', () => {
    importFileInput.value = '';
    importFileInput.click();
  });
  importFileInput.addEventListener('change', importJsonFile);

  renderer.domElement.addEventListener('pointerdown', (event) => {
    renderer.domElement.dataset.pointerStart = `${event.clientX},${event.clientY}`;
  });
  renderer.domElement.addEventListener('pointerup', handleViewportPointerUp);
}

function handleViewportPointerUp(event) {
  const start = renderer.domElement.dataset.pointerStart;
  if (!start) return;
  const [startX, startY] = start.split(',').map(Number);
  if (Math.hypot(event.clientX - startX, event.clientY - startY) > 5) return;

  const rect = renderer.domElement.getBoundingClientRect();
  const pointer = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects([...sceneGroups.values()], true);
  const hit = hits.find((result) => {
    let current = result.object;
    while (current) {
      if (current.userData.topLevelId) {
        return sceneGroups.get(current.userData.topLevelId)?.visible;
      }
      current = current.parent;
    }
    return false;
  });

  if (!hit) return;
  let object = hit.object;
  while (object && !object.userData.topLevelId) object = object.parent;
  if (!object?.userData.topLevelId) return;

  selectedId = object.userData.topLevelId;
  elementSelect.value = selectedId;
  clearFieldError();
  syncInspector();
  updateSelectionHelper(true);
  showToast(`Selected ${ELEMENT_BY_ID.get(selectedId).label}.`);
}

function handlePositionInput(axis, input) {
  const numericValue = parseFiniteNumber(input.value);
  if (numericValue === null) {
    setFieldError('Enter a finite number for the position.', input);
    return;
  }

  const state = getSelectedState();
  const candidate = { ...state, [axis]: numericValue };
  const bounds = getPositionBounds(ELEMENT_BY_ID.get(selectedId), candidate.rotationY);
  if (!isWithinBounds(candidate, bounds)) {
    const lower = axis === 'x' ? bounds.minX : bounds.minZ;
    const upper = axis === 'x' ? bounds.maxX : bounds.maxZ;
    setFieldError(
      `${axis.toUpperCase()} is outside this element's room boundary (${formatNumber(lower)} to ${formatNumber(upper)} m).`,
      input
    );
    return;
  }

  state[axis] = numericValue;
  applyElementState(state);
  clearFieldError();
  updatePositionBoundsAttributes();
  updateStageStatus();
  updateSelectionHelper(true);
}

function handlePositionCommit(axis, input) {
  handlePositionInput(axis, input);
  const numericValue = parseFiniteNumber(input.value);
  if (numericValue === null) return;
  const state = getSelectedState();
  const bounds = getPositionBounds(ELEMENT_BY_ID.get(selectedId), state.rotationY);
  if (state[axis] === numericValue && isWithinBounds(state, bounds)) {
    input.value = formatNumber(state[axis]);
  }
}

function handleRotationInput(input, fromRange = false) {
  const numericValue = parseFiniteNumber(input.value);
  if (numericValue === null) {
    setFieldError('Enter a finite rotation angle.', input);
    return;
  }

  const state = getSelectedState();
  const candidate = { ...state, rotationY: numericValue };
  const bounds = getPositionBounds(ELEMENT_BY_ID.get(selectedId), candidate.rotationY);
  if (!isWithinBounds(candidate, bounds)) {
    if (fromRange) rotationRange.value = String(toSliderDegrees(state.rotationY));
    setFieldError('This rotation would push the element across the room boundary.', input);
    return;
  }

  state.rotationY = numericValue;
  applyElementState(state);
  rotationYInput.value = formatNumber(numericValue);
  rotationRange.value = String(toSliderDegrees(numericValue));
  clearFieldError();
  updatePositionBoundsAttributes();
  updateStageStatus();
  updateSelectionHelper(true);
}

function handleRangeRotationInput() {
  handleRotationInput(rotationRange, true);
}

function applyElementState(state) {
  const group = sceneGroups.get(state.id);
  if (!group) return;
  group.position.x = state.x;
  group.position.z = state.z;
  group.rotation.y = THREE.MathUtils.degToRad(state.rotationY);
  group.visible = state.visible;
}

function syncInspector() {
  const state = getSelectedState();
  const definition = ELEMENT_BY_ID.get(selectedId);
  if (!state || !definition) return;

  elementSelect.value = selectedId;
  positionXInput.value = formatNumber(state.x);
  positionZInput.value = formatNumber(state.z);
  rotationYInput.value = formatNumber(state.rotationY);
  rotationRange.value = String(toSliderDegrees(state.rotationY));
  visibilityToggle.checked = state.visible;
  elementDescription.textContent = `Nested group · ${countHierarchyNodes(definition.children)} parts`;
  elementSwatch.style.background = definition.swatch;

  updatePositionBoundsAttributes();
  updateStageStatus();
  clearFieldError();
}

function updatePositionBoundsAttributes() {
  const state = getSelectedState();
  const definition = ELEMENT_BY_ID.get(selectedId);
  if (!state || !definition) return;
  const bounds = getPositionBounds(definition, state.rotationY);

  positionXInput.min = String(round(bounds.minX, 2));
  positionXInput.max = String(round(bounds.maxX, 2));
  positionZInput.min = String(round(bounds.minZ, 2));
  positionZInput.max = String(round(bounds.maxZ, 2));

  boundsReadout.textContent = `X ${formatNumber(bounds.minX)} to ${formatNumber(bounds.maxX)} · Z ${formatNumber(bounds.minZ)} to ${formatNumber(bounds.maxZ)} m`;
  boundsMode.textContent = isWithinBounds(state, bounds) ? 'In bounds' : 'Out of bounds';
  boundsMode.classList.toggle('is-error', !isWithinBounds(state, bounds));
}

function updateStageStatus() {
  const state = getSelectedState();
  if (hasFieldError) {
    stageStatusText.textContent = 'Value rejected';
    stageStatus.classList.add('is-error');
    return;
  }
  stageStatus.classList.remove('is-error');
  stageStatusText.textContent = state && !state.visible ? 'Element hidden' : 'Layout in bounds';
}

function setFieldError(message, input = null) {
  hasFieldError = true;
  fieldError.textContent = message;
  for (const shell of document.querySelectorAll('.input-shell')) shell.classList.remove('is-invalid');
  if (input) {
    input.setAttribute('aria-invalid', 'true');
    input.closest('.input-shell')?.classList.add('is-invalid');
  }
  updateStageStatus();
  updateSelectionHelper(true);
}

function clearFieldError() {
  hasFieldError = false;
  fieldError.textContent = '';
  for (const input of [positionXInput, positionZInput, rotationYInput, rotationRange]) {
    input.removeAttribute('aria-invalid');
  }
  for (const shell of document.querySelectorAll('.input-shell')) shell.classList.remove('is-invalid');
  boundsMode.classList.remove('is-error');
  updateStageStatus();
}

function getSelectedState() {
  return layout.find((state) => state.id === selectedId);
}

function getPositionBounds(definition, rotationY) {
  const radians = THREE.MathUtils.degToRad(rotationY);
  const cosine = Math.abs(Math.cos(radians));
  const sine = Math.abs(Math.sin(radians));
  const extentX = cosine * definition.footprint.x + sine * definition.footprint.z;
  const extentZ = sine * definition.footprint.x + cosine * definition.footprint.z;
  return {
    minX: round(ROOM.inner.minX + extentX, 6),
    maxX: round(ROOM.inner.maxX - extentX, 6),
    minZ: round(ROOM.inner.minZ + extentZ, 6),
    maxZ: round(ROOM.inner.maxZ - extentZ, 6),
  };
}

function isWithinBounds(state, bounds) {
  const epsilon = 1e-7;
  return (
    state.x >= bounds.minX - epsilon &&
    state.x <= bounds.maxX + epsilon &&
    state.z >= bounds.minZ - epsilon &&
    state.z <= bounds.maxZ + epsilon
  );
}

function setCameraBookmark(name, animate) {
  const preset = getCameraPreset(name);
  markCameraBookmark(name);
  needsRender = true;

  if (!animate || prefersReducedMotion()) {
    cameraTween = null;
    controls.enabled = true;
    camera.position.copy(preset.position);
    camera.fov = preset.fov;
    camera.updateProjectionMatrix();
    controls.target.copy(preset.target);
    controls.update();
    return;
  }

  cameraTween = {
    name,
    startedAt: performance.now(),
    duration: 760,
    fromPosition: camera.position.clone(),
    toPosition: preset.position.clone(),
    fromTarget: controls.target.clone(),
    toTarget: preset.target.clone(),
    fromFov: camera.fov,
    toFov: preset.fov,
  };
  controls.enabled = false;
}

function getCameraPreset(name) {
  const aspect = viewport.clientWidth / Math.max(1, viewport.clientHeight);
  const narrow = aspect < 1.16;
  if (name === 'person') {
    return narrow
      ? {
          position: new THREE.Vector3(-0.18, 1.65, 5.55),
          target: new THREE.Vector3(0.15, 1.4, -2.9),
          fov: 65,
        }
      : {
          position: new THREE.Vector3(-3.55, 1.65, 5.8),
          target: new THREE.Vector3(0.2, 1.4, -3.05),
          fov: 54,
        };
  }
  return narrow
    ? {
        position: new THREE.Vector3(8.4, 6.4, 12.1),
        target: new THREE.Vector3(0, 1.28, -1.2),
        fov: 45,
      }
    : {
        position: new THREE.Vector3(9.3, 6.8, 12.4),
        target: new THREE.Vector3(0, 1.25, -1.2),
        fov: 36,
      };
}

function updateCameraTween(now) {
  if (!cameraTween) return false;
  const progress = Math.min(1, (now - cameraTween.startedAt) / cameraTween.duration);
  const eased = 1 - Math.pow(1 - progress, 3);
  camera.position.lerpVectors(cameraTween.fromPosition, cameraTween.toPosition, eased);
  controls.target.lerpVectors(cameraTween.fromTarget, cameraTween.toTarget, eased);
  camera.fov = THREE.MathUtils.lerp(cameraTween.fromFov, cameraTween.toFov, eased);
  camera.updateProjectionMatrix();
  controls.update();
  if (progress >= 1) {
    controls.enabled = true;
    cameraTween = null;
  }
  return true;
}

function markCameraBookmark(name) {
  activeCameraBookmark = name;
  const overviewActive = name === 'overview';
  const personActive = name === 'person';
  cameraOverviewButton.classList.toggle('is-active', overviewActive);
  cameraOverviewButton.setAttribute('aria-pressed', String(overviewActive));
  cameraPersonButton.classList.toggle('is-active', personActive);
  cameraPersonButton.setAttribute('aria-pressed', String(personActive));
}

function resizeViewport() {
  const width = viewport.clientWidth;
  const height = viewport.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  needsRender = true;
  if (!hasUserInteractedWithCamera() && !cameraTween && activeCameraBookmark) {
    const preset = getCameraPreset(activeCameraBookmark);
    camera.position.copy(preset.position);
    camera.fov = preset.fov;
    camera.updateProjectionMatrix();
    controls.target.copy(preset.target);
    controls.update();
  }
}

function hasUserInteractedWithCamera() {
  return activeCameraBookmark === null;
}

function exportJson() {
  const payload = buildLayoutPayload();
  const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `open-hall-layout-${dateStamp()}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Layout exported as a validated JSON snapshot.');
}

function buildLayoutPayload() {
  return {
    format: LAYOUT_FORMAT,
    version: LAYOUT_VERSION,
    room: {
      width: ROOM.width,
      depth: ROOM.depth,
      height: ROOM.height,
      innerBounds: {
        minX: ROOM.inner.minX,
        maxX: ROOM.inner.maxX,
        minZ: ROOM.inner.minZ,
        maxZ: ROOM.inner.maxZ,
      },
    },
    elements: layout.map((state) => {
      const definition = ELEMENT_BY_ID.get(state.id);
      return {
        id: definition.id,
        label: definition.label,
        type: definition.type,
        position: { x: state.x, z: state.z },
        rotationY: state.rotationY,
        visible: state.visible,
        children: cloneHierarchy(definition.children),
      };
    }),
  };
}

async function importJsonFile() {
  const file = importFileInput.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new LayoutValidationError('The selected file is not valid JSON.');
    }
    const candidate = validateLayoutPayload(parsed);
    applyImportedLayout(candidate);
    showToast('Layout imported. The active scene was updated atomically.');
  } catch (error) {
    const message = error instanceof LayoutValidationError ? error.message : 'The layout could not be imported.';
    showToast(`Import rejected — ${message}`, 'error');
  } finally {
    importFileInput.value = '';
  }
}

function validateLayoutPayload(payload) {
  if (!isPlainObject(payload)) throw new LayoutValidationError('The root must be a JSON object.');
  if (payload.format !== LAYOUT_FORMAT) {
    throw new LayoutValidationError(`Expected format “${LAYOUT_FORMAT}”.`);
  }
  if (payload.version !== LAYOUT_VERSION || typeof payload.version !== 'number') {
    throw new LayoutValidationError(`Expected version ${LAYOUT_VERSION}.`);
  }
  validateRoomPayload(payload.room);
  if (!Array.isArray(payload.elements)) {
    throw new LayoutValidationError('“elements” must be an array.');
  }
  if (payload.elements.length !== ELEMENT_DEFS.length) {
    throw new LayoutValidationError('The top-level element hierarchy is incomplete.');
  }

  const candidateById = new Map();
  for (const element of payload.elements) {
    if (!isPlainObject(element)) throw new LayoutValidationError('Each element must be an object.');
    if (typeof element.id !== 'string' || !ELEMENT_IDS.has(element.id)) {
      throw new LayoutValidationError('An element has an unknown top-level id.');
    }
    if (candidateById.has(element.id)) {
      throw new LayoutValidationError(`Duplicate top-level id “${element.id}”.`);
    }
    candidateById.set(element.id, element);
  }

  const seenHierarchyIds = new Set();
  const candidate = [];
  for (const definition of ELEMENT_DEFS) {
    const element = candidateById.get(definition.id);
    if (!element) throw new LayoutValidationError(`Missing element “${definition.label}”.`);
    const path = definition.label;
    if (element.type !== definition.type) {
      throw new LayoutValidationError(`${path} must have type “${definition.type}”.`);
    }
    if (typeof element.label !== 'string' || !element.label.trim()) {
      throw new LayoutValidationError(`${path} is missing a valid label.`);
    }
    if (!isPlainObject(element.position)) {
      throw new LayoutValidationError(`${path}.position must be an object.`);
    }
    const x = element.position.x;
    const z = element.position.z;
    if (!isFiniteNumber(x) || !isFiniteNumber(z)) {
      throw new LayoutValidationError(`${path}.position must contain finite x and z numbers.`);
    }
    if (!isFiniteNumber(element.rotationY)) {
      throw new LayoutValidationError(`${path}.rotationY must be a finite number.`);
    }
    if (typeof element.visible !== 'boolean') {
      throw new LayoutValidationError(`${path}.visible must be a boolean.`);
    }
    if (!Array.isArray(element.children)) {
      throw new LayoutValidationError(`${path}.children must be an array.`);
    }
    validateHierarchyNodes(element.children, definition.children, seenHierarchyIds, path);

    const state = { id: definition.id, x, z, rotationY: element.rotationY, visible: element.visible };
    const bounds = getPositionBounds(definition, state.rotationY);
    if (!isWithinBounds(state, bounds)) {
      throw new LayoutValidationError(
        `${path} is outside the room bounds (X ${formatNumber(bounds.minX)}…${formatNumber(bounds.maxX)}, Z ${formatNumber(bounds.minZ)}…${formatNumber(bounds.maxZ)} m).`
      );
    }
    candidate.push(state);
  }

  return candidate;
}

function validateRoomPayload(roomPayload) {
  if (roomPayload === undefined) return;
  if (!isPlainObject(roomPayload)) throw new LayoutValidationError('“room” must be an object.');
  for (const key of ['width', 'depth', 'height']) {
    if (!isFiniteNumber(roomPayload[key]) || Math.abs(roomPayload[key] - ROOM[key]) > 1e-6) {
      throw new LayoutValidationError(`Room ${key} does not match the active room.`);
    }
  }
  if (roomPayload.innerBounds !== undefined) {
    if (!isPlainObject(roomPayload.innerBounds)) {
      throw new LayoutValidationError('Room innerBounds must be an object.');
    }
    for (const key of ['minX', 'maxX', 'minZ', 'maxZ']) {
      if (
        !isFiniteNumber(roomPayload.innerBounds[key]) ||
        Math.abs(roomPayload.innerBounds[key] - ROOM.inner[key]) > 1e-6
      ) {
        throw new LayoutValidationError(`Room innerBounds.${key} does not match the active room.`);
      }
    }
  }
}

function validateHierarchyNodes(nodes, expectedNodes, seenIds, parentPath) {
  if (nodes.length !== expectedNodes.length) {
    throw new LayoutValidationError(`${parentPath} has an invalid number of child nodes.`);
  }
  const expectedById = new Map(expectedNodes.map((node) => [node.id, node]));
  for (const node of nodes) {
    if (!isPlainObject(node) || typeof node.id !== 'string') {
      throw new LayoutValidationError(`${parentPath} contains an invalid child node.`);
    }
    const expected = expectedById.get(node.id);
    if (!expected) {
      throw new LayoutValidationError(`${parentPath} contains an unknown child “${node.id}”.`);
    }
    if (node.type !== expected.type) {
      throw new LayoutValidationError(`Child “${node.id}” must have type “${expected.type}”.`);
    }
    if (typeof node.label !== 'string' || !node.label.trim()) {
      throw new LayoutValidationError(`Child “${node.id}” is missing a valid label.`);
    }
    if (seenIds.has(node.id)) {
      throw new LayoutValidationError(`Duplicate hierarchy id “${node.id}”.`);
    }
    seenIds.add(node.id);

    if (expected.children?.length) {
      if (!Array.isArray(node.children)) {
        throw new LayoutValidationError(`Child “${node.id}” must include its nested children.`);
      }
      validateHierarchyNodes(node.children, expected.children, seenIds, `${parentPath} → ${expected.label}`);
    } else if (node.children !== undefined) {
      throw new LayoutValidationError(`Child “${node.id}” cannot contain nested children.`);
    }
  }
}

function applyImportedLayout(candidate) {
  layout = candidate.map((state) => ({ ...state }));
  if (!layout.some((state) => state.id === selectedId)) selectedId = layout[0].id;
  applyLayoutToScene();
  syncInspector();
  updateSelectionHelper(true);
}

function saveRevision() {
  const name = revisionNameInput.value.trim();
  if (!name) {
    showToast('Give this revision a name before saving.', 'error');
    revisionNameInput.focus();
    return;
  }

  const entry = {
    name,
    savedAt: new Date().toISOString(),
    elements: layout.map((state) => ({ ...state })),
  };
  const existingIndex = revisions.findIndex((revision) => revision.name.toLocaleLowerCase() === name.toLocaleLowerCase());
  if (existingIndex >= 0) revisions.splice(existingIndex, 1);
  revisions.unshift(entry);
  revisions = revisions.slice(0, 24);

  if (!writeRevisions()) {
    showToast('Revision storage is unavailable in this browser.', 'error');
    return;
  }

  revisionNameInput.value = '';
  renderRevisions();
  showToast(existingIndex >= 0 ? `Revision “${name}” updated.` : `Revision “${name}” saved locally.`);
}

function handleRevisionListClick(event) {
  const actionButton = event.target.closest('[data-revision-action]');
  if (!actionButton) return;
  const name = actionButton.dataset.revisionName;
  if (!name) return;
  if (actionButton.dataset.revisionAction === 'load') loadRevision(name);
  if (actionButton.dataset.revisionAction === 'delete') deleteRevision(name);
}

function loadRevision(name) {
  const revision = revisions.find((item) => item.name === name);
  if (!revision) {
    showToast('That revision is no longer available.', 'error');
    return;
  }
  const candidate = validateRevisionElements(revision.elements);
  if (!candidate) {
    showToast(`Revision “${name}” is invalid and was not applied.`, 'error');
    return;
  }
  layout = candidate;
  applyLayoutToScene();
  syncInspector();
  updateSelectionHelper(true);
  showToast(`Loaded revision “${name}”.`);
}

function deleteRevision(name) {
  const index = revisions.findIndex((item) => item.name === name);
  if (index < 0) return;
  revisions.splice(index, 1);
  writeRevisions();
  renderRevisions();
  showToast(`Revision “${name}” deleted.`);
}

function resetLayout() {
  layout = cloneLayout(initialLayout);
  applyLayoutToScene();
  syncInspector();
  updateSelectionHelper(true);
  showToast('Returned to the original exhibition layout.');
}

function validateRevisionElements(elements) {
  if (!Array.isArray(elements) || elements.length !== ELEMENT_DEFS.length) return null;
  const byId = new Map();
  for (const element of elements) {
    if (!isPlainObject(element) || typeof element.id !== 'string' || byId.has(element.id)) return null;
    byId.set(element.id, element);
  }
  const candidate = [];
  for (const definition of ELEMENT_DEFS) {
    const element = byId.get(definition.id);
    if (!element) return null;
    if (
      !isFiniteNumber(element.x) ||
      !isFiniteNumber(element.z) ||
      !isFiniteNumber(element.rotationY) ||
      typeof element.visible !== 'boolean'
    ) {
      return null;
    }
    const state = { id: definition.id, x: element.x, z: element.z, rotationY: element.rotationY, visible: element.visible };
    const bounds = getPositionBounds(definition, state.rotationY);
    if (!isWithinBounds(state, bounds)) return null;
    candidate.push(state);
  }
  return candidate;
}

function renderRevisions() {
  revisionCount.textContent = `${revisions.length} saved`;
  revisionList.replaceChildren();

  if (!revisions.length) {
    const empty = document.createElement('p');
    empty.className = 'revision-empty';
    empty.textContent = 'No saved revisions yet. Name a layout above to keep it on this device.';
    revisionList.appendChild(empty);
    return;
  }

  for (const revision of revisions) {
    const item = document.createElement('div');
    item.className = 'revision-item';

    const loadButton = document.createElement('button');
    loadButton.type = 'button';
    loadButton.className = 'revision-load';
    loadButton.dataset.revisionAction = 'load';
    loadButton.dataset.revisionName = revision.name;
    loadButton.title = `Load ${revision.name}`;

    const name = document.createElement('strong');
    name.textContent = revision.name;
    const meta = document.createElement('span');
    meta.className = 'revision-meta';
    const time = document.createElement('span');
    time.textContent = formatRevisionTime(revision.savedAt);
    const loadLabel = document.createElement('em');
    loadLabel.textContent = 'Load';
    meta.append(time, loadLabel);
    loadButton.append(name, meta);

    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'revision-delete';
    deleteButton.dataset.revisionAction = 'delete';
    deleteButton.dataset.revisionName = revision.name;
    deleteButton.title = `Delete ${revision.name}`;
    deleteButton.setAttribute('aria-label', `Delete ${revision.name}`);
    deleteButton.innerHTML =
      '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8m0-8-8 8" /></svg>';

    item.append(loadButton, deleteButton);
    revisionList.appendChild(item);
  }
}

function readRevisions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (revision) =>
          isPlainObject(revision) &&
          typeof revision.name === 'string' &&
          revision.name.trim() &&
          typeof revision.savedAt === 'string' &&
          validateRevisionElements(revision.elements)
      )
      .map((revision) => ({
        name: revision.name.slice(0, 48),
        savedAt: revision.savedAt,
        elements: revision.elements.map((element) => ({ ...element })),
      }))
      .slice(0, 24);
  } catch {
    return [];
  }
}

function writeRevisions() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(revisions));
    return true;
  } catch {
    return false;
  }
}

function formatRevisionTime(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Saved revision';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(date);
  if (sameDay) return `Today · ${time}`;
  return `${new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)} · ${time}`;
}

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast${type === 'error' ? ' is-error' : ''}`;
  toast.dataset.toastId = String(++toastSequence);
  const text = document.createElement('span');
  text.textContent = message;
  toast.appendChild(text);
  toastRegion.appendChild(toast);

  while (toastRegion.children.length > 2) toastRegion.firstElementChild.remove();

  const lifetime = type === 'error' ? 5600 : 3600;
  setTimeout(() => {
    toast.classList.add('is-leaving');
    setTimeout(() => toast.remove(), 220);
  }, lifetime);
}

function createCanvasTexture(width, height, draw, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  draw(context, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (options.repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(options.repeat[0], options.repeat[1]);
  }
  if (options.anisotropy) texture.anisotropy = options.anisotropy;
  return texture;
}

function drawTerrazzo(context, width, height) {
  context.fillStyle = '#d4cec1';
  context.fillRect(0, 0, width, height);
  const random = seededRandom(1934);
  const stoneColors = ['#b6aa96', '#e7e1d4', '#9a8d7c', '#b66f52', '#85877b', '#c5b79f'];

  for (let index = 0; index < 420; index += 1) {
    const x = random() * width;
    const y = random() * height;
    const radius = 1.4 + random() * 7.2;
    context.save();
    context.translate(x, y);
    context.rotate(random() * Math.PI);
    context.globalAlpha = 0.22 + random() * 0.55;
    context.fillStyle = stoneColors[Math.floor(random() * stoneColors.length)];
    context.beginPath();
    context.ellipse(0, 0, radius, radius * (0.35 + random() * 0.65), 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  for (let index = 0; index < 900; index += 1) {
    context.globalAlpha = 0.09 + random() * 0.15;
    context.fillStyle = random() > 0.5 ? '#8c8374' : '#f2ece0';
    const size = random() * 2.2 + 0.4;
    context.fillRect(random() * width, random() * height, size, size);
  }
  context.globalAlpha = 1;

  const grout = context.createLinearGradient(0, 0, width, 0);
  grout.addColorStop(0, 'rgba(91,84,72,0)');
  grout.addColorStop(0.5, 'rgba(91,84,72,0.16)');
  grout.addColorStop(1, 'rgba(91,84,72,0)');
  context.strokeStyle = grout;
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(width / 2, 0);
  context.lineTo(width / 2, height);
  context.stroke();
}

function drawPlaster(context, width, height) {
  context.fillStyle = '#ebe5d9';
  context.fillRect(0, 0, width, height);
  const random = seededRandom(8871);
  for (let index = 0; index < 14000; index += 1) {
    const value = 210 + Math.floor(random() * 33);
    context.fillStyle = `rgba(${value},${value - 3},${value - 10},0.18)`;
    context.fillRect(random() * width, random() * height, 1, 1);
  }
  context.globalAlpha = 0.12;
  for (let index = 0; index < 34; index += 1) {
    context.strokeStyle = random() > 0.5 ? '#b9b0a0' : '#ffffff';
    context.lineWidth = 0.4 + random();
    context.beginPath();
    const x = random() * width;
    context.moveTo(x, 0);
    context.bezierCurveTo(x + random() * 16 - 8, height * 0.35, x + random() * 12 - 6, height * 0.7, x, height);
    context.stroke();
  }
  context.globalAlpha = 1;
}

function drawStone(context, width, height) {
  context.fillStyle = '#decfb8';
  context.fillRect(0, 0, width, height);
  const random = seededRandom(4310);
  for (let index = 0; index < 280; index += 1) {
    context.globalAlpha = 0.05 + random() * 0.14;
    context.strokeStyle = random() > 0.45 ? '#8d785f' : '#f6eddd';
    context.lineWidth = 0.5 + random() * 2.2;
    context.beginPath();
    const y = random() * height;
    context.moveTo(-10, y);
    context.bezierCurveTo(width * 0.3, y + random() * 18 - 9, width * 0.7, y + random() * 15 - 7, width + 10, y + random() * 12 - 6);
    context.stroke();
  }
  context.globalAlpha = 1;
}

function drawWood(context, width, height) {
  context.fillStyle = '#996d4b';
  context.fillRect(0, 0, width, height);
  const random = seededRandom(2205);
  for (let index = 0; index < 80; index += 1) {
    context.globalAlpha = 0.06 + random() * 0.17;
    context.strokeStyle = random() > 0.45 ? '#5d3e28' : '#c59669';
    context.lineWidth = 0.5 + random() * 2.6;
    const y = random() * height;
    context.beginPath();
    context.moveTo(0, y);
    context.bezierCurveTo(width * 0.25, y + random() * 24 - 12, width * 0.68, y + random() * 18 - 9, width, y + random() * 26 - 13);
    context.stroke();
  }
  context.globalAlpha = 1;
}

function drawArtwork(context, width, height) {
  context.fillStyle = '#e4d7bf';
  context.fillRect(0, 0, width, height);
  const random = seededRandom(7119);

  context.globalAlpha = 0.16;
  for (let index = 0; index < 3400; index += 1) {
    context.fillStyle = random() > 0.5 ? '#7a6854' : '#fff9ec';
    context.fillRect(random() * width, random() * height, random() * 2, random() * 2);
  }
  context.globalAlpha = 1;

  context.fillStyle = '#293438';
  context.fillRect(84, 128, 190, 330);
  context.fillStyle = '#d3683f';
  context.beginPath();
  context.arc(390, 285, 196, 0, Math.PI * 2);
  context.fill();

  context.globalCompositeOperation = 'multiply';
  context.fillStyle = '#e8dcc5';
  context.beginPath();
  context.arc(347, 238, 130, 0, Math.PI * 2);
  context.fill();
  context.globalCompositeOperation = 'source-over';

  context.fillStyle = '#f0e8d8';
  context.beginPath();
  context.moveTo(410, 402);
  context.bezierCurveTo(488, 350, 542, 436, 569, 528);
  context.lineTo(535, 664);
  context.lineTo(379, 664);
  context.bezierCurveTo(363, 551, 360, 456, 410, 402);
  context.fill();

  context.strokeStyle = '#34352f';
  context.lineWidth = 2.2;
  context.beginPath();
  context.moveTo(112, 566);
  context.bezierCurveTo(238, 528, 322, 610, 492, 576);
  context.stroke();

  context.strokeStyle = 'rgba(233,218,195,0.6)';
  context.lineWidth = 1.2;
  context.beginPath();
  context.moveTo(28, height - 48);
  context.lineTo(width - 28, height - 48);
  context.stroke();

  context.fillStyle = 'rgba(45,48,44,0.62)';
  context.font = '500 13px Arial';
  context.letterSpacing = '2px';
  context.fillText('FORM STUDY / 04', 92, 85);
}

function drawObjectLabel(context, width, height) {
  context.clearRect(0, 0, width, height);
  context.fillStyle = '#f1eadc';
  context.fillRect(6, 8, width - 12, height - 16);
  context.strokeStyle = '#d3683f';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(6, 10);
  context.lineTo(6, height - 10);
  context.stroke();
  context.fillStyle = '#30322d';
  context.font = '600 17px Georgia';
  context.fillText('PLINTH / PANEL', 22, 42);
  context.fillStyle = '#777268';
  context.font = '500 11px Arial';
  context.fillText('STONE · PIGMENT · OAK', 22, 65);
}

function drawWallSign(context, width, height) {
  context.clearRect(0, 0, width, height);
  context.fillStyle = '#32332e';
  context.fillRect(46, 65, 4, 218);
  context.fillStyle = '#2f312c';
  context.font = '500 58px Georgia';
  context.fillText('MATTER', 80, 118);
  context.fillText('& MEMORY', 80, 180);
  context.fillStyle = '#d3683f';
  context.font = '700 14px Arial';
  context.letterSpacing = '4px';
  context.fillText('GALLERY 01  /  WORKS IN STONE', 82, 238);
  context.fillStyle = '#777064';
  context.font = '500 12px Arial';
  context.letterSpacing = '2px';
  context.fillText('A STUDY OF MATERIAL WEIGHT AND NEGATIVE SPACE', 82, 267);
}

function roundedBox(width, height, depth, segments, radius) {
  return new RoundedBoxGeometry(width, height, depth, segments, radius);
}

function parseFiniteNumber(value) {
  if (typeof value === 'string' && value.trim() === '') return null;
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function formatNumber(value) {
  return String(round(value, 2));
}

function round(value, precision = 2) {
  const scale = 10 ** precision;
  return Math.round((value + Number.EPSILON) * scale) / scale;
}

function toSliderDegrees(value) {
  let normalized = value % 360;
  if (normalized > 180) normalized -= 360;
  if (normalized < -180) normalized += 360;
  return round(normalized, 0);
}

function countHierarchyNodes(nodes) {
  return nodes.reduce((total, node) => total + 1 + (node.children ? countHierarchyNodes(node.children) : 0), 0);
}

function cloneHierarchy(nodes) {
  return nodes.map((node) => ({
    id: node.id,
    label: node.label,
    type: node.type,
    ...(node.children ? { children: cloneHierarchy(node.children) } : {}),
  }));
}

function cloneLayout(source) {
  return source.map((state) => ({ ...state }));
}

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function dateStamp() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

class LayoutValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LayoutValidationError';
  }
}
