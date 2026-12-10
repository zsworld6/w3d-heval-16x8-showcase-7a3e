import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DEFAULT_POINTS = [
  [0.10, 0.12, 0.11],
  [0.90, 0.13, 0.10],
  [0.89, 0.88, 0.12],
  [0.11, 0.87, 0.13],
  [0.12, 0.10, 0.90],
  [0.89, 0.11, 0.88],
  [0.91, 0.89, 0.89],
  [0.10, 0.90, 0.87]
];

// Fixed topology: six tetrahedra fan around the P0-P6 diagonal.
// Each list starts at a ring vertex so periodic centroids stay distributed.
const TETRAHEDRA = [
  [1, 0, 6, 2],
  [2, 0, 6, 3],
  [3, 0, 6, 7],
  [7, 0, 6, 4],
  [4, 0, 6, 5],
  [5, 0, 6, 1]
];

const TET_LOCAL_FACES = [
  [0, 1, 2],
  [0, 3, 1],
  [1, 3, 2],
  [2, 3, 0]
];

const TET_LOCAL_EDGES = [
  [0, 1],
  [0, 2],
  [0, 3],
  [1, 2],
  [1, 3],
  [2, 3]
];

const POINT_COLORS = [
  0xff8c68,
  0xffc55d,
  0xf2e36d,
  0x71df9a,
  0x53d6f4,
  0x72a9ff,
  0xb98cff,
  0xff82c8
];

const TET_COLORS = [
  0xff6f67,
  0xffb455,
  0xd0df67,
  0x51dfb2,
  0x4bb9ff,
  0x9c8cff
];

const UP = new THREE.Vector3(0, 1, 0);
const UNIT_MIN = 0;
const UNIT_MAX = 1;

const state = {
  periodic: true,
  visible: {
    points: true,
    tets: true,
    links: true
  },
  selectedPoint: 0
};

let points = DEFAULT_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z));
let currentBarycenters = [];
let currentLinks = [];

const faceLinks = buildFaceLinks();

const stage = document.querySelector('#stage');
const canvas = document.querySelector('#sceneCanvas');
const periodicToggle = document.querySelector('#periodicToggle');
const showPoints = document.querySelector('#showPoints');
const showTets = document.querySelector('#showTets');
const showLinks = document.querySelector('#showLinks');
const pointSelect = document.querySelector('#pointSelect');
const pointBadge = document.querySelector('#pointBadge');
const coordX = document.querySelector('#coordX');
const coordY = document.querySelector('#coordY');
const coordZ = document.querySelector('#coordZ');
const applyBtn = document.querySelector('#applyBtn');
const exportBtn = document.querySelector('#exportBtn');
const resetBtn = document.querySelector('#resetBtn');
const formError = document.querySelector('#formError');
const modeStatus = document.querySelector('#modeStatus');
const modeHelp = document.querySelector('#modeHelp');
const sceneNote = document.querySelector('#sceneNote');
const pointCount = document.querySelector('#pointCount');
const tetCount = document.querySelector('#tetCount');
const linkCount = document.querySelector('#linkCount');
const toast = document.querySelector('#toast');

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 100);
camera.position.set(1.86, 1.57, 2.36);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0.5, 0.5, 0.5);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.rotateSpeed = 0.62;
controls.zoomSpeed = 0.82;
controls.panSpeed = 0.58;
controls.minDistance = 1.35;
controls.maxDistance = 7;
controls.screenSpacePanning = true;

const ambientLight = new THREE.AmbientLight(0x9dbbdd, 1.15);
scene.add(ambientLight);

const hemiLight = new THREE.HemisphereLight(0xbedcff, 0x07101a, 1.25);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xe8f5ff, 2.1);
keyLight.position.set(3.5, 5.5, 4.2);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x5fd7ff, 1.4);
rimLight.position.set(-3, 1.5, -2.5);
scene.add(rimLight);

const warmLight = new THREE.PointLight(0xffb777, 13, 5, 2);
warmLight.position.set(1.5, 2.1, 1.2);
scene.add(warmLight);

const grid = new THREE.GridHelper(3.2, 32, 0x355871, 0x193046);
grid.position.set(0.5, -0.015, 0.5);
grid.material.transparent = true;
grid.material.opacity = 0.36;
grid.material.depthWrite = false;
scene.add(grid);

const unitCube = createUnitCube();
scene.add(unitCube);

const axes = createAxes();
scene.add(axes);

const pointGroup = new THREE.Group();
pointGroup.name = 'Point spheres';
scene.add(pointGroup);

const baryGroup = new THREE.Group();
baryGroup.name = 'Barycenter markers';
scene.add(baryGroup);

const tetGroup = new THREE.Group();
tetGroup.name = 'Tetrahedral meshes';
scene.add(tetGroup);

const linkGroup = new THREE.Group();
linkGroup.name = 'Centroid dual links';
scene.add(linkGroup);

const glowTexture = createGlowTexture();
const pointVisuals = createPointVisuals();
const baryVisuals = createBarycenterVisuals();
const tetVisuals = createTetVisuals();
const linkVisuals = createLinkVisuals();

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
let pointerStart = null;
let toastTimer = 0;

populatePointSelect();
writeInputsFromSelectedPoint();
wireInterface();
resizeRenderer();
syncScene();
renderer.setAnimationLoop(animate);

function buildFaceLinks() {
  const links = [];
  for (let i = 0; i < TETRAHEDRA.length; i += 1) {
    for (let j = i + 1; j < TETRAHEDRA.length; j += 1) {
      const shared = TETRAHEDRA[i].filter((vertex) => TETRAHEDRA[j].includes(vertex));
      if (shared.length === 3) {
        links.push({
          a: i,
          b: j,
          sharedFace: TETRAHEDRA[i].filter((vertex) => shared.includes(vertex))
        });
      }
    }
  }
  return links;
}

function createUnitCube() {
  const geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
  const material = new THREE.LineBasicMaterial({
    color: 0x8aabc7,
    transparent: true,
    opacity: 0.31,
    depthWrite: false,
    toneMapped: false
  });
  const cube = new THREE.LineSegments(geometry, material);
  cube.position.set(0.5, 0.5, 0.5);
  cube.renderOrder = 0;
  return cube;
}

function createAxes() {
  const group = new THREE.Group();
  const axisData = [
    { direction: new THREE.Vector3(1, 0, 0), color: 0xff7474, label: 'X', labelPos: new THREE.Vector3(1.32, -0.025, -0.025) },
    { direction: new THREE.Vector3(0, 1, 0), color: 0x75e0a4, label: 'Y', labelPos: new THREE.Vector3(-0.025, 1.32, -0.025) },
    { direction: new THREE.Vector3(0, 0, 1), color: 0x67acff, label: 'Z', labelPos: new THREE.Vector3(-0.025, -0.025, 1.32) }
  ];

  for (const item of axisData) {
    const arrow = new THREE.ArrowHelper(
      item.direction,
      new THREE.Vector3(-0.02, -0.02, -0.02),
      1.25,
      item.color,
      0.055,
      0.028
    );
    arrow.line.material.transparent = true;
    arrow.line.material.opacity = 0.8;
    arrow.line.material.depthWrite = false;
    arrow.line.material.toneMapped = false;
    arrow.cone.material.transparent = true;
    arrow.cone.material.opacity = 0.92;
    arrow.cone.material.depthWrite = false;
    arrow.cone.material.toneMapped = false;
    group.add(arrow);

    const label = makeTextSprite(item.label, item.color, 0.21, 0.105, 72);
    label.position.copy(item.labelPos);
    group.add(label);
  }

  return group;
}

function createGlowTexture() {
  const size = 128;
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = size;
  textureCanvas.height = size;
  const context = textureCanvas.getContext('2d');
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.12, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(0.34, 'rgba(255,255,255,0.33)');
  gradient.addColorStop(0.68, 'rgba(255,255,255,0.06)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function makeTextSprite(text, color, width = 0.18, height = 0.09, fontSize = 68) {
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = 256;
  textureCanvas.height = 128;
  const context = textureCanvas.getContext('2d');
  const colorValue = typeof color === 'number'
    ? `#${color.toString(16).padStart(6, '0')}`
    : color;

  context.clearRect(0, 0, 256, 128);
  context.font = `700 ${fontSize}px "SFMono-Regular", "Cascadia Code", Consolas, monospace`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = colorValue;
  context.shadowColor = colorValue;
  context.shadowBlur = 13;
  context.fillText(text, 128, 66);

  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    depthTest: false,
    toneMapped: false
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(width, height, 1);
  sprite.renderOrder = 12;
  return sprite;
}

function createGlowSprite(color, size, opacity) {
  const material = new THREE.SpriteMaterial({
    map: glowTexture,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(size, size, 1);
  sprite.renderOrder = 3;
  return sprite;
}

function createPointVisuals() {
  const sphereGeometry = new THREE.SphereGeometry(0.036, 30, 22);
  const visuals = [];

  points.forEach((point, index) => {
    const color = POINT_COLORS[index];
    const group = new THREE.Group();
    group.position.copy(point);

    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.15,
      roughness: 0.26,
      metalness: 0.08
    });
    const sphere = new THREE.Mesh(sphereGeometry, material);
    sphere.userData.pointIndex = index;
    sphere.renderOrder = 5;
    group.add(sphere);

    const glow = createGlowSprite(color, 0.17, 0.42);
    group.add(glow);

    const labelColor = `#${color.toString(16).padStart(6, '0')}`;
    const label = makeTextSprite(`P${index}`, labelColor, 0.125, 0.0625, 62);
    label.position.set(0, 0.068, 0);
    group.add(label);

    pointGroup.add(group);
    visuals.push({ group, sphere, glow, label, material });
  });

  return visuals;
}

function createBarycenterVisuals() {
  const sphereGeometry = new THREE.SphereGeometry(0.025, 24, 16);
  const visuals = [];

  TETRAHEDRA.forEach((_, index) => {
    const group = new THREE.Group();
    group.renderOrder = 4;

    const material = new THREE.MeshStandardMaterial({
      color: 0x7dffe0,
      emissive: 0x55e6bd,
      emissiveIntensity: 2.2,
      roughness: 0.18,
      metalness: 0.12
    });
    const sphere = new THREE.Mesh(sphereGeometry, material);
    sphere.renderOrder = 4;
    group.add(sphere);

    const glow = createGlowSprite(0x7dffe0, 0.12, 0.64);
    group.add(glow);

    baryGroup.add(group);
    visuals.push({ group, sphere, glow, material, index });
  });

  return visuals;
}

function createTetVisuals() {
  const visuals = [];

  TETRAHEDRA.forEach((tet, index) => {
    const color = TET_COLORS[index];
    const facePositions = new Float32Array(TET_LOCAL_FACES.length * 3 * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(facePositions, 3));

    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.1,
      roughness: 0.5,
      metalness: 0.02,
      transparent: true,
      opacity: 0.125,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 1;
    mesh.frustumCulled = false;

    const edgePositions = new Float32Array(TET_LOCAL_EDGES.length * 2 * 3);
    const edgeGeometry = new THREE.BufferGeometry();
    edgeGeometry.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3));
    const edgeMaterial = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      toneMapped: false
    });
    const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);
    edges.renderOrder = 3;
    edges.frustumCulled = false;

    tetGroup.add(mesh);
    tetGroup.add(edges);
    visuals.push({
      tet,
      mesh,
      geometry,
      facePositions,
      edges,
      edgeGeometry,
      edgePositions,
      material,
      edgeMaterial
    });
  });

  return visuals;
}

function createLinkVisuals() {
  const cylinderGeometry = new THREE.CylinderGeometry(1, 1, 1, 14, 1, false);
  const coreMaterial = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    toneMapped: false
  });
  const glowMaterial = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });

  return faceLinks.map((link) => {
    const core = new THREE.Mesh(cylinderGeometry, coreMaterial);
    const glow = new THREE.Mesh(cylinderGeometry, glowMaterial);
    core.renderOrder = 6;
    glow.renderOrder = 5;
    core.frustumCulled = false;
    glow.frustumCulled = false;
    linkGroup.add(glow);
    linkGroup.add(core);
    return { link, core, glow };
  });
}

function populatePointSelect() {
  points.forEach((_, index) => {
    const option = document.createElement('option');
    option.value = String(index);
    option.textContent = `P${index}  ·  vertex ${index}`;
    pointSelect.appendChild(option);
  });
  pointSelect.value = '0';
  pointCount.textContent = String(points.length);
  tetCount.textContent = String(TETRAHEDRA.length);
  linkCount.textContent = String(faceLinks.length);
}

function wireInterface() {
  periodicToggle.addEventListener('change', () => {
    state.periodic = periodicToggle.checked;
    syncScene();
  });

  showPoints.addEventListener('change', () => {
    state.visible.points = showPoints.checked;
    syncVisibility();
  });

  showTets.addEventListener('change', () => {
    state.visible.tets = showTets.checked;
    syncVisibility();
  });

  showLinks.addEventListener('change', () => {
    state.visible.links = showLinks.checked;
    syncVisibility();
  });

  pointSelect.addEventListener('change', () => {
    selectPoint(Number(pointSelect.value), false);
  });

  applyBtn.addEventListener('click', applyCoordinates);
  exportBtn.addEventListener('click', exportJSON);
  resetBtn.addEventListener('click', resetWorkbench);

  [coordX, coordY, coordZ].forEach((input) => {
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        applyCoordinates();
      }
    });
    input.addEventListener('input', () => {
      input.classList.remove('is-invalid');
      input.removeAttribute('aria-invalid');
      clearError();
    });
  });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button === 0) {
      pointerStart = { x: event.clientX, y: event.clientY };
    }
  });

  canvas.addEventListener('pointerup', (event) => {
    if (!pointerStart || event.button !== 0) {
      pointerStart = null;
      return;
    }
    const dx = event.clientX - pointerStart.x;
    const dy = event.clientY - pointerStart.y;
    pointerStart = null;
    if (Math.hypot(dx, dy) > 6 || !state.visible.points) {
      return;
    }

    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(pointVisuals.map((visual) => visual.sphere), false);
    if (hits.length > 0) {
      selectPoint(hits[0].object.userData.pointIndex, true);
    }
  });

  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(resizeRenderer);
    observer.observe(stage);
  } else {
    window.addEventListener('resize', resizeRenderer);
  }
}

function selectPoint(index, refreshScene = true) {
  state.selectedPoint = Math.max(0, Math.min(points.length - 1, index));
  pointSelect.value = String(state.selectedPoint);
  writeInputsFromSelectedPoint();
  clearError();
  if (refreshScene) {
    syncScene();
  } else {
    updatePointSelectionVisuals();
  }
}

function writeInputsFromSelectedPoint() {
  const point = points[state.selectedPoint];
  coordX.value = formatCoordinate(point.x);
  coordY.value = formatCoordinate(point.y);
  coordZ.value = formatCoordinate(point.z);
  updatePointBadge();
}

function updatePointBadge() {
  const index = state.selectedPoint;
  const color = POINT_COLORS[index];
  const hex = `#${color.toString(16).padStart(6, '0')}`;
  pointBadge.textContent = `P${index}`;
  pointBadge.style.color = hex;
  pointBadge.style.borderColor = `${hex}55`;
  pointBadge.style.background = `${hex}14`;
}

function formatCoordinate(value) {
  return value.toFixed(3);
}

function applyCoordinates() {
  const specs = [
    { input: coordX, axis: 'X' },
    { input: coordY, axis: 'Y' },
    { input: coordZ, axis: 'Z' }
  ];
  const values = [];
  let firstError = '';

  for (const { input, axis } of specs) {
    const raw = input.value.trim();
    let error = '';

    if (raw === '') {
      error = `${axis} is required.`;
    } else {
      const value = Number(raw);
      if (!Number.isFinite(value)) {
        error = `${axis} must be a numeric value.`;
      } else if (value < UNIT_MIN || value > UNIT_MAX) {
        error = `${axis} must be between 0 and 1.`;
      } else {
        values.push(value);
      }
    }

    if (error) {
      input.classList.add('is-invalid');
      input.setAttribute('aria-invalid', 'true');
      if (!firstError) {
        firstError = error;
      }
    } else {
      input.classList.remove('is-invalid');
      input.removeAttribute('aria-invalid');
    }
  }

  if (firstError) {
    showError(`Coordinate rejected · ${firstError} Geometry and export data are unchanged.`);
    return;
  }

  points[state.selectedPoint].set(values[0], values[1], values[2]);
  clearError();
  syncScene();
  writeInputsFromSelectedPoint();
}

function showError(message) {
  formError.textContent = message;
  formError.hidden = false;
}

function clearError() {
  formError.hidden = true;
  formError.textContent = '';
  [coordX, coordY, coordZ].forEach((input) => {
    input.classList.remove('is-invalid');
    input.removeAttribute('aria-invalid');
  });
}

function syncScene() {
  currentBarycenters = TETRAHEDRA.map((tet) => computeBarycenter(tet, state.periodic));
  currentLinks = faceLinks.map((link) => {
    const start = currentBarycenters[link.a].clone();
    let end = currentBarycenters[link.b].clone();
    if (state.periodic) {
      end = start.clone().add(minimumImageDelta(end.clone().sub(start)));
    }
    return {
      a: link.a,
      b: link.b,
      sharedFace: link.sharedFace,
      start,
      end
    };
  });

  const baryColor = state.periodic ? 0x6dffd6 : 0x91b7ff;
  const linkColor = state.periodic ? 0xffd166 : 0x8fc8ff;

  baryVisuals.forEach((visual, index) => {
    visual.group.position.copy(currentBarycenters[index]);
    visual.material.color.setHex(baryColor);
    visual.material.emissive.setHex(baryColor);
    visual.glow.material.color.setHex(baryColor);
  });

  linkVisuals.forEach((visual, index) => {
    const link = currentLinks[index];
    visual.core.material.color.setHex(linkColor);
    visual.glow.material.color.setHex(linkColor);
    setCylinderBetween(visual.core, link.start, link.end, 0.0062);
    setCylinderBetween(visual.glow, link.start, link.end, 0.0185);
  });

  tetVisuals.forEach((visual) => updateTetGeometry(visual));
  pointVisuals.forEach((visual, index) => {
    visual.group.position.copy(points[index]);
    visual.label.material.opacity = index === state.selectedPoint ? 1 : 0.78;
  });

  updatePointSelectionVisuals();
  syncVisibility();
  syncModeCopy();
}

function computeBarycenter(tet, periodic) {
  const anchor = points[tet[0]];
  const sum = new THREE.Vector3();

  for (const vertexIndex of tet) {
    const delta = points[vertexIndex].clone().sub(anchor);
    if (periodic) {
      delta.copy(minimumImageDelta(delta));
    }
    sum.add(delta);
  }

  sum.multiplyScalar(1 / tet.length);
  return anchor.clone().add(sum);
}

function minimumImageDelta(vector) {
  return new THREE.Vector3(
    vector.x - Math.round(vector.x),
    vector.y - Math.round(vector.y),
    vector.z - Math.round(vector.z)
  );
}

function updateTetGeometry(visual) {
  const positions = visual.facePositions;
  let offset = 0;

  for (const face of TET_LOCAL_FACES) {
    for (const localIndex of face) {
      const point = points[visual.tet[localIndex]];
      positions[offset] = point.x;
      positions[offset + 1] = point.y;
      positions[offset + 2] = point.z;
      offset += 3;
    }
  }

  const positionAttribute = visual.geometry.getAttribute('position');
  positionAttribute.needsUpdate = true;
  visual.geometry.computeVertexNormals();
  visual.geometry.computeBoundingSphere();

  let edgeOffset = 0;
  for (const [localA, localB] of TET_LOCAL_EDGES) {
    const pointA = points[visual.tet[localA]];
    const pointB = points[visual.tet[localB]];
    visual.edgePositions[edgeOffset] = pointA.x;
    visual.edgePositions[edgeOffset + 1] = pointA.y;
    visual.edgePositions[edgeOffset + 2] = pointA.z;
    visual.edgePositions[edgeOffset + 3] = pointB.x;
    visual.edgePositions[edgeOffset + 4] = pointB.y;
    visual.edgePositions[edgeOffset + 5] = pointB.z;
    edgeOffset += 6;
  }

  visual.edgeGeometry.getAttribute('position').needsUpdate = true;
  visual.edgeGeometry.computeBoundingSphere();
}

function setCylinderBetween(mesh, start, end, radius) {
  const direction = end.clone().sub(start);
  const length = direction.length();

  if (length < 1e-7) {
    mesh.visible = false;
    return;
  }

  mesh.visible = true;
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
  mesh.scale.set(radius, length, radius);
}

function updatePointSelectionVisuals() {
  pointVisuals.forEach((visual, index) => {
    const selected = index === state.selectedPoint;
    const scale = selected ? 1.38 : 1;
    visual.sphere.scale.setScalar(scale);
    visual.material.emissiveIntensity = selected ? 2.35 : 1.15;
    visual.group.renderOrder = selected ? 7 : 0;
  });
  updatePointBadge();
}

function syncVisibility() {
  pointGroup.visible = state.visible.points;
  tetGroup.visible = state.visible.tets;
  linkGroup.visible = state.visible.links;
  baryGroup.visible = true;
}

function syncModeCopy() {
  document.body.dataset.mode = state.periodic ? 'periodic' : 'direct';
  modeStatus.textContent = state.periodic ? 'Periodic · minimum image' : 'Direct · Euclidean';
  modeHelp.textContent = state.periodic
    ? 'Minimum-image centroids across the torus'
    : 'Direct Euclidean cell geometry';
  sceneNote.textContent = state.periodic
    ? 'Minimum-image barycenters are measured from each tetrahedron\'s first vertex. Dual endpoints select the nearest periodic image.'
    : 'Euclidean barycenters and direct dual links use the raw unit-cube positions of the points.';
  sceneNote.style.opacity = '1';
}

function buildExportData() {
  const mode = state.periodic ? 'periodic' : 'direct';
  const round = (value) => Math.round(value * 1e6) / 1e6;

  return {
    mode,
    unitCell: {
      min: [0, 0, 0],
      max: [1, 1, 1]
    },
    points: points.map((point, index) => ({
      id: `P${index}`,
      x: round(point.x),
      y: round(point.y),
      z: round(point.z)
    })),
    tetrahedra: TETRAHEDRA.map((tet, index) => ({
      id: `T${index}`,
      vertices: tet.map((vertexIndex) => `P${vertexIndex}`),
      vertexIndices: [...tet]
    })),
    barycenters: currentBarycenters.map((center, index) => ({
      id: `B${index}`,
      tetrahedron: `T${index}`,
      x: round(center.x),
      y: round(center.y),
      z: round(center.z),
      method: state.periodic
        ? 'minimum-image-relative-to-first-vertex'
        : 'euclidean'
    })),
    links: currentLinks.map((link, index) => ({
      id: `L${index}`,
      tetrahedra: [`T${link.a}`, `T${link.b}`],
      sharedFace: link.sharedFace.map((vertexIndex) => `P${vertexIndex}`),
      start: {
        x: round(link.start.x),
        y: round(link.start.y),
        z: round(link.start.z)
      },
      end: {
        x: round(link.end.x),
        y: round(link.end.y),
        z: round(link.end.z)
      }
    })),
    visibility: { ...state.visible }
  };
}

function exportJSON() {
  const payload = buildExportData();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'periodic-centroid-cell.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  showToast('JSON exported · geometry and mode captured');
}

function resetWorkbench() {
  points = DEFAULT_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  state.periodic = true;
  state.visible = { points: true, tets: true, links: true };
  state.selectedPoint = 0;

  periodicToggle.checked = true;
  showPoints.checked = true;
  showTets.checked = true;
  showLinks.checked = true;
  pointSelect.value = '0';
  writeInputsFromSelectedPoint();
  clearError();
  syncScene();
  showToast('Defaults restored · camera position preserved');
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => {
    toast.classList.remove('is-visible');
  }, 2300);
}

function resizeRenderer() {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (width === 0 || height === 0) {
    return;
  }
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

const clock = new THREE.Clock();

function animate() {
  const time = clock.getElapsedTime();
  controls.update();

  pointVisuals.forEach((visual, index) => {
    const pulse = 0.84 + 0.16 * Math.sin(time * 1.35 + index * 0.72);
    const selectedBoost = index === state.selectedPoint ? 1.16 : 1;
    visual.glow.material.opacity = 0.43 * pulse * selectedBoost;
  });

  baryVisuals.forEach((visual, index) => {
    const pulse = 0.82 + 0.18 * Math.sin(time * 1.7 + index * 0.9 + 0.6);
    visual.glow.material.opacity = 0.64 * pulse;
  });

  if (linkVisuals.length > 0) {
    linkVisuals[0].glow.material.opacity = 0.1 + 0.025 * Math.sin(time * 1.5);
  }

  renderer.render(scene, camera);
}
