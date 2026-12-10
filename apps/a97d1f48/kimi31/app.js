import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const TOTAL_RIBBONS = 24;
const SEGMENTS = 64;
const PALETTE = [
  { name: 'amber', label: 'Amber', hex: '#f2b65d' },
  { name: 'coral', label: 'Coral', hex: '#ef7c70' },
  { name: 'sky', label: 'Sky', hex: '#68b5ed' },
  { name: 'lilac', label: 'Lilac', hex: '#aa91e6' },
  { name: 'ice', label: 'Ice', hex: '#d5e6e9' },
  { name: 'mint', label: 'Mint', hex: '#73cda6' },
];

const viewport = document.querySelector('#viewport');
const canvasMount = document.querySelector('#canvas-mount');
const workspace = document.querySelector('#workspace');
const selectedIdElement = document.querySelector('#selected-id');
const selectionState = document.querySelector('#selection-state');
const colorNameText = document.querySelector('#color-name-text');
const colorNameDot = document.querySelector('#color-name-dot');
const polylineLength = document.querySelector('#polyline-length');
const controlPoints = document.querySelector('#control-points');
const idInput = document.querySelector('#ribbon-id');
const idError = document.querySelector('#id-error');
const goButton = document.querySelector('#go-to-ribbon');
const paletteButtons = [...document.querySelectorAll('.color-button')];
const clearColorsButton = document.querySelector('#clear-colors');
const inspectToggle = document.querySelector('#inspect-toggle');
const resetCameraButton = document.querySelector('#reset-camera');
const hoverLabel = document.querySelector('#hover-label');
const hoverId = document.querySelector('#hover-id');
const hoverSwatch = document.querySelector('#hover-swatch');
const viewMode = document.querySelector('#view-mode');
const inspectBanner = document.querySelector('#inspect-banner');
const visibleCount = document.querySelector('#visible-count');
const orbitStatus = document.querySelector('#orbit-status');
const interactionHints = document.querySelector('#interaction-hints');
const toast = document.querySelector('#toast');
const defaultHintsMarkup = interactionHints.innerHTML;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#090e13');
scene.fog = new THREE.FogExp2('#090e13', 0.025);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
canvasMount.appendChild(renderer.domElement);
renderer.domElement.setAttribute('aria-label', '24 selectable procedural ribbons in a 3D field');
renderer.domElement.setAttribute('role', 'img');

const perspectiveCamera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);
const orthographicCamera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 120);
let activeCamera = perspectiveCamera;

const controls = new OrbitControls(perspectiveCamera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.rotateSpeed = 0.55;
controls.zoomSpeed = 0.75;
controls.panSpeed = 0.6;
controls.minDistance = 8;
controls.maxDistance = 55;
controls.minPolarAngle = 0.12;
controls.maxPolarAngle = Math.PI * 0.48;

const hemisphereLight = new THREE.HemisphereLight('#c5ddf2', '#16202a', 1.55);
scene.add(hemisphereLight);

const ambientLight = new THREE.AmbientLight('#b8c6d2', 0.42);
scene.add(ambientLight);

const keyLight = new THREE.DirectionalLight('#fff0d9', 2.8);
keyLight.position.set(-8, 15, 10);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -14;
keyLight.shadow.camera.right = 14;
keyLight.shadow.camera.top = 14;
keyLight.shadow.camera.bottom = -14;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 42;
keyLight.shadow.bias = -0.00025;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight('#7198d1', 1.8);
rimLight.position.set(9, 8, -12);
scene.add(rimLight);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(100, 100),
  new THREE.MeshStandardMaterial({ color: '#0a1117', roughness: 1, metalness: 0 }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.055;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(44, 44, '#35454f', '#1b2932');
grid.position.y = -0.04;
grid.material.transparent = true;
grid.material.opacity = 0.5;
grid.material.depthWrite = false;
scene.add(grid);

function createFieldCorners() {
  const positions = [];
  const x = 8.25;
  const z = 5.25;
  const length = 0.7;
  for (const xSign of [-1, 1]) {
    for (const zSign of [-1, 1]) {
      positions.push(
        xSign * x, 0, zSign * (z - length),
        xSign * x, 0, zSign * z,
        xSign * x, 0, zSign * z,
        xSign * (x - length), 0, zSign * z,
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({ color: '#51616a', transparent: true, opacity: 0.42 });
  return new THREE.LineSegments(geometry, material);
}

const fieldCorners = createFieldCorners();
fieldCorners.position.y = -0.015;
scene.add(fieldCorners);

const ribbons = [];
const ribbonMeshes = [];
const colorAssignments = new Map();
let selectedRibbonId = null;
let hoveredRibbonId = null;
let inspectMode = false;
let savedOrbitView = null;
let toastTimer = null;

function defaultColorName(id) {
  return PALETTE[id % PALETTE.length].name;
}

function getPaletteEntry(name) {
  return PALETTE.find((entry) => entry.name === name);
}

function buildRibbon(id) {
  const index = id - 1;
  const column = index % 6;
  const row = Math.floor(index / 6);
  const phase = id * 0.831;
  const height = 3.55 + ((id * 7) % 9) * 0.17;
  const amplitudeX = 0.34 + ((id * 13) % 7) * 0.035;
  const amplitudeZ = 0.26 + ((id * 11) % 5) * 0.04;
  const frequency = 0.78 + (id % 4) * 0.12;
  const width = 0.34 + (id % 3) * 0.045;
  const twist = ((id % 5) - 2) * 0.62 + Math.sin(phase) * 0.32;
  const points = [];

  for (let pointIndex = 0; pointIndex <= SEGMENTS; pointIndex += 1) {
    const t = pointIndex / SEGMENTS;
    const envelope = 0.3 + Math.sin(t * Math.PI * 0.92) * 0.7;
    const x = Math.sin(t * Math.PI * 2 * frequency + phase) * amplitudeX * envelope
      + Math.sin(t * Math.PI * 3 + phase * 0.4) * 0.09;
    const y = 0.1 + t * height;
    const z = Math.cos(t * Math.PI * 2 * (frequency * 0.72) + phase * 0.7)
      * amplitudeZ * envelope + Math.sin(t * Math.PI + phase) * 0.08;
    points.push(new THREE.Vector3(x, y, z));
  }

  const positions = [];
  const uvs = [];
  const indices = [];
  const edgePositions = [];
  const leftEdge = [];
  const rightEdge = [];
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const reference = new THREE.Vector3(0, 0, 1);
  const quaternion = new THREE.Quaternion();

  for (let pointIndex = 0; pointIndex < points.length; pointIndex += 1) {
    const previous = points[Math.max(0, pointIndex - 1)];
    const next = points[Math.min(points.length - 1, pointIndex + 1)];
    tangent.subVectors(next, previous).normalize();
    side.crossVectors(tangent, reference);
    if (side.lengthSq() < 0.001) side.set(1, 0, 0);
    side.normalize();
    const t = pointIndex / SEGMENTS;
    quaternion.setFromAxisAngle(tangent, twist * (t - 0.5) + Math.sin(t * Math.PI * 2 + phase) * 0.13);
    side.applyQuaternion(quaternion).multiplyScalar(width * 0.5);
    const left = points[pointIndex].clone().sub(side);
    const right = points[pointIndex].clone().add(side);
    leftEdge.push(left);
    rightEdge.push(right);
    positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
    uvs.push(0, t, 1, t);

    if (pointIndex < points.length - 1) {
      const a = pointIndex * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
      edgePositions.push(
        left.x, left.y, left.z,
        right.x, right.y, right.z,
      );
    }
  }

  for (let pointIndex = 0; pointIndex < points.length - 1; pointIndex += 1) {
    const leftA = leftEdge[pointIndex];
    const leftB = leftEdge[pointIndex + 1];
    const rightA = rightEdge[pointIndex];
    const rightB = rightEdge[pointIndex + 1];
    edgePositions.push(
      leftA.x, leftA.y, leftA.z, leftB.x, leftB.y, leftB.z,
      rightA.x, rightA.y, rightA.z, rightB.x, rightB.y, rightB.z,
    );
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const colorName = defaultColorName(id);
  const color = getPaletteEntry(colorName).hex;
  colorAssignments.set(id, colorName);

  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.07,
    roughness: 0.43,
    metalness: 0.16,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.ribbonId = id;

  const edgeGeometry = new THREE.BufferGeometry();
  edgeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(edgePositions, 3));
  const edgeMaterial = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.35 });
  const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);

  const baseMaterial = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.58, side: THREE.DoubleSide });
  const base = new THREE.Mesh(new THREE.CircleGeometry(0.075, 18), baseMaterial);
  base.rotation.x = -Math.PI / 2;
  base.position.set(points[0].x, 0.008, points[0].z);

  const baseRingMaterial = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const baseRing = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.16, 28), baseRingMaterial);
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.copy(base.position);

  const selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(0.24, 0.265, 36),
    new THREE.MeshBasicMaterial({
      color: '#c8f169',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.copy(base.position);
  selectionRing.position.y += 0.006;
  selectionRing.visible = false;

  const group = new THREE.Group();
  group.position.set((column - 2.5) * 2.35, 0, (row - 1.5) * 2.25);
  group.add(mesh, edges, base, baseRing, selectionRing);
  scene.add(group);

  let length = 0;
  for (let pointIndex = 1; pointIndex < points.length; pointIndex += 1) {
    length += points[pointIndex].distanceTo(points[pointIndex - 1]);
  }

  const record = {
    id,
    group,
    mesh,
    edges,
    base,
    baseRing,
    selectionRing,
    points,
    length,
  };
  ribbons.push(record);
  ribbonMeshes.push(mesh);
}

for (let id = 1; id <= TOTAL_RIBBONS; id += 1) buildRibbon(id);

function getRibbon(id) {
  return ribbons[id - 1];
}

function refreshRibbonAppearance(record) {
  const isSelected = record.id === selectedRibbonId;
  const isHovered = record.id === hoveredRibbonId;
  const hex = getPaletteEntry(colorAssignments.get(record.id)).hex;
  record.mesh.material.color.set(hex);
  if (isSelected) record.mesh.material.color.lerp(new THREE.Color('#ffffff'), 0.09);
  record.mesh.material.emissive.set(hex);
  record.mesh.material.emissiveIntensity = isSelected ? 0.38 : isHovered ? 0.28 : 0.07;
  record.edges.material.color.set(hex);
  record.edges.material.opacity = isSelected ? 0.95 : isHovered ? 0.75 : 0.34;
  record.base.material.color.set(hex);
  record.baseRing.material.color.set(hex);
  record.baseRing.material.opacity = isSelected ? 0.65 : isHovered ? 0.48 : 0.24;
  record.selectionRing.visible = isSelected;
}

function refreshAllAppearances() {
  ribbons.forEach(refreshRibbonAppearance);
}

function clearIdError() {
  idError.hidden = true;
  idError.textContent = '';
  idInput.removeAttribute('aria-invalid');
  idInput.parentElement.classList.remove('invalid');
}

function updateInspector() {
  const record = selectedRibbonId === null ? null : getRibbon(selectedRibbonId);
  paletteButtons.forEach((button) => {
    button.disabled = !record;
    button.setAttribute('aria-pressed', String(Boolean(record && button.dataset.color === colorAssignments.get(record.id))));
  });
  inspectToggle.disabled = !record && !inspectMode;

  if (!record) {
    selectedIdElement.innerHTML = '—<span>/24</span>';
    selectionState.innerHTML = '<i></i> NO SELECTION';
    colorNameText.textContent = 'No selection';
    colorNameDot.style.background = 'transparent';
    colorNameDot.style.boxShadow = 'none';
    polylineLength.innerHTML = '— <span>units</span>';
    controlPoints.textContent = '—';
    idInput.value = '';
    return;
  }

  const color = getPaletteEntry(colorAssignments.get(record.id));
  selectedIdElement.innerHTML = `${String(record.id).padStart(2, '0')}<span>/24</span>`;
  selectionState.innerHTML = '<i></i> 1 SELECTED';
  colorNameText.textContent = color.label;
  colorNameDot.style.background = color.hex;
  colorNameDot.style.boxShadow = `0 0 8px ${color.hex}44`;
  polylineLength.innerHTML = `${record.length.toFixed(2)} <span>units</span>`;
  controlPoints.textContent = String(record.points.length);
  idInput.value = String(record.id);
}

function selectRibbon(id) {
  if (id !== null && (!Number.isInteger(id) || id < 1 || id > TOTAL_RIBBONS)) return;
  if (id === null && inspectMode) setInspectMode(false);
  selectedRibbonId = id;
  clearIdError();
  refreshAllAppearances();
  updateInspector();

  if (inspectMode && id !== null) {
    ribbons.forEach((record) => {
      record.group.visible = record.id === id;
    });
    frameInspection();
  }
}

function submitRibbonId() {
  const rawValue = idInput.value.trim();
  const id = Number(rawValue);
  if (rawValue === '' || !Number.isInteger(id) || id < 1 || id > TOTAL_RIBBONS) {
    idError.textContent = `Enter a whole number from 1 to ${TOTAL_RIBBONS}.`;
    idError.hidden = false;
    idInput.setAttribute('aria-invalid', 'true');
    idInput.parentElement.classList.add('invalid');
    return;
  }
  selectRibbon(id);
}

function recolorSelected(colorName) {
  if (selectedRibbonId === null) return;
  colorAssignments.set(selectedRibbonId, colorName);
  refreshRibbonAppearance(getRibbon(selectedRibbonId));
  updateInspector();
}

function clearAllColors() {
  for (let id = 1; id <= TOTAL_RIBBONS; id += 1) {
    colorAssignments.set(id, defaultColorName(id));
  }
  refreshAllAppearances();
  updateInspector();
  showToast('Default palette assignments restored');
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 2200);
}

function setDefaultCamera() {
  const isCompact = viewport.clientWidth <= 720;
  if (isCompact) {
    perspectiveCamera.fov = 42;
    perspectiveCamera.position.set(17, 14, 22);
  } else {
    perspectiveCamera.fov = 38;
    perspectiveCamera.position.set(13.5, 10.5, 17);
  }
  controls.target.set(0, 2, 0);
  perspectiveCamera.lookAt(controls.target);
  controls.update();
}

function applyCameraOffset(camera, width, height) {
  if (width > 720) {
    camera.setViewOffset(width, height, -105, 0, width, height);
  } else {
    camera.clearViewOffset();
  }
  camera.updateProjectionMatrix();
}

function frameInspection() {
  if (selectedRibbonId === null) return;
  const record = getRibbon(selectedRibbonId);
  record.group.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(record.mesh);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const width = Math.max(1, viewport.clientWidth);
  const height = Math.max(1, viewport.clientHeight);
  const aspect = width / height;
  const viewHeight = Math.max(3.5, size.y * 1.38, (size.x * 1.8) / aspect);
  orthographicCamera.left = (-viewHeight * aspect) / 2;
  orthographicCamera.right = (viewHeight * aspect) / 2;
  orthographicCamera.top = viewHeight / 2;
  orthographicCamera.bottom = -viewHeight / 2;
  orthographicCamera.near = 0.1;
  orthographicCamera.far = 120;
  orthographicCamera.up.set(0, 1, 0);
  orthographicCamera.position.copy(center).add(new THREE.Vector3(0, 0.08, 20));
  orthographicCamera.lookAt(center);
  applyCameraOffset(orthographicCamera, width, height);
  activeCamera = orthographicCamera;
}

function setInspectMode(enabled) {
  if (enabled && selectedRibbonId === null) {
    showToast('Select a ribbon to enter inspect mode');
    return;
  }
  if (inspectMode === enabled) return;
  inspectMode = enabled;
  setHover(null);
  inspectToggle.setAttribute('aria-checked', String(enabled));
  workspace.classList.toggle('inspecting', enabled);
  inspectBanner.hidden = !enabled;

  if (enabled) {
    savedOrbitView = {
      position: perspectiveCamera.position.clone(),
      quaternion: perspectiveCamera.quaternion.clone(),
      target: controls.target.clone(),
    };
    controls.enabled = false;
    ribbons.forEach((record) => {
      record.group.visible = record.id === selectedRibbonId;
    });
    fieldCorners.visible = false;
    viewMode.textContent = 'ORTHOGRAPHIC · SIDE';
    visibleCount.textContent = '1 visible';
    orbitStatus.classList.add('locked');
    orbitStatus.innerHTML = '<span></span> Orbit locked';
    interactionHints.textContent = 'Isolated view · Press I to return';
    frameInspection();
  } else {
    activeCamera = perspectiveCamera;
    ribbons.forEach((record) => {
      record.group.visible = true;
    });
    fieldCorners.visible = true;
    if (savedOrbitView) {
      perspectiveCamera.position.copy(savedOrbitView.position);
      perspectiveCamera.quaternion.copy(savedOrbitView.quaternion);
      controls.target.copy(savedOrbitView.target);
    }
    controls.enabled = true;
    controls.update();
    viewMode.textContent = 'PERSPECTIVE · OBLIQUE';
    visibleCount.textContent = '24 visible';
    orbitStatus.classList.remove('locked');
    orbitStatus.innerHTML = '<span></span> Orbit enabled';
    interactionHints.innerHTML = defaultHintsMarkup;
    applyCameraOffset(perspectiveCamera, viewport.clientWidth, viewport.clientHeight);
  }
  updateInspector();
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDown = null;
let orbiting = false;

function hitTest(clientX, clientY) {
  const bounds = renderer.domElement.getBoundingClientRect();
  pointer.x = ((clientX - bounds.left) / bounds.width) * 2 - 1;
  pointer.y = -((clientY - bounds.top) / bounds.height) * 2 + 1;
  raycaster.setFromCamera(pointer, activeCamera);
  const candidates = ribbonMeshes.filter((mesh) => mesh.parent.visible);
  const intersections = raycaster.intersectObjects(candidates, false);
  return intersections.length ? intersections[0].object.userData.ribbonId : null;
}

function setHover(id, clientX = 0, clientY = 0) {
  if (hoveredRibbonId === id && id === null) return;
  const previousId = hoveredRibbonId;
  hoveredRibbonId = id;
  if (previousId !== null) refreshRibbonAppearance(getRibbon(previousId));
  if (id !== null) {
    const record = getRibbon(id);
    refreshRibbonAppearance(record);
    hoverId.textContent = String(id).padStart(2, '0');
    hoverSwatch.style.background = getPaletteEntry(colorAssignments.get(id)).hex;
    hoverLabel.hidden = false;
    const bounds = viewport.getBoundingClientRect();
    const x = Math.min(clientX - bounds.left + 14, bounds.width - 102);
    const y = Math.min(clientY - bounds.top + 15, bounds.height - 38);
    hoverLabel.style.left = `${Math.max(8, x)}px`;
    hoverLabel.style.top = `${Math.max(8, y)}px`;
    renderer.domElement.style.cursor = 'pointer';
  } else {
    hoverLabel.hidden = true;
    renderer.domElement.style.cursor = inspectMode ? 'default' : 'grab';
  }
}

renderer.domElement.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !event.isPrimary) return;
  pointerDown = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  setHover(null);
});

renderer.domElement.addEventListener('pointermove', (event) => {
  if (!event.isPrimary || pointerDown || orbiting || event.pointerType === 'touch') return;
  setHover(hitTest(event.clientX, event.clientY), event.clientX, event.clientY);
});

renderer.domElement.addEventListener('pointerup', (event) => {
  if (!pointerDown || event.pointerId !== pointerDown.pointerId || !event.isPrimary) return;
  const movement = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
  pointerDown = null;
  if (movement <= 5) selectRibbon(hitTest(event.clientX, event.clientY));
  if (event.pointerType !== 'touch') setHover(hitTest(event.clientX, event.clientY), event.clientX, event.clientY);
});

renderer.domElement.addEventListener('pointerleave', () => {
  if (!pointerDown) setHover(null);
});

renderer.domElement.addEventListener('pointercancel', () => {
  pointerDown = null;
  setHover(null);
});

controls.addEventListener('start', () => {
  orbiting = true;
  setHover(null);
  renderer.domElement.style.cursor = 'grabbing';
});

controls.addEventListener('end', () => {
  orbiting = false;
  renderer.domElement.style.cursor = 'grab';
});

paletteButtons.forEach((button) => {
  button.addEventListener('click', () => recolorSelected(button.dataset.color));
});

clearColorsButton.addEventListener('click', clearAllColors);
goButton.addEventListener('click', submitRibbonId);
idInput.addEventListener('input', clearIdError);
idInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    submitRibbonId();
  }
});

inspectToggle.addEventListener('click', () => setInspectMode(!inspectMode));

resetCameraButton.addEventListener('click', () => {
  if (inspectMode) setInspectMode(false);
  setDefaultCamera();
  showToast('Default oblique camera restored');
});

window.addEventListener('keydown', (event) => {
  const target = event.target;
  const isTyping = target instanceof HTMLElement
    && (target.matches('input, textarea, select') || target.isContentEditable);
  if (!isTyping && event.key.toLowerCase() === 'i' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    setInspectMode(!inspectMode);
  }
});

function resize() {
  const width = Math.max(1, viewport.clientWidth);
  const height = Math.max(1, viewport.clientHeight);
  renderer.setSize(width, height, false);
  perspectiveCamera.aspect = width / height;
  applyCameraOffset(perspectiveCamera, width, height);
  if (inspectMode) frameInspection();
}

const resizeObserver = new ResizeObserver(resize);
resizeObserver.observe(viewport);

setDefaultCamera();
resize();
selectRibbon(8);
renderer.domElement.style.cursor = 'grab';

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, activeCamera);
}

animate();
