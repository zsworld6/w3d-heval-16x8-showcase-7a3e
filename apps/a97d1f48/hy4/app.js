import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const RIBBON_COUNT = 20;
const SEGMENTS = 88;
const TAU = Math.PI * 2;
const FIELD_SEED = 0x5f3a91d2;
const PALETTE = [
  { name: 'amber', hex: '#f4b64a' },
  { name: 'coral', hex: '#ff756b' },
  { name: 'sky', hex: '#54aeff' },
  { name: 'lilac', hex: '#b796ff' },
  { name: 'ice', hex: '#c8f1ff' },
  { name: 'mint', hex: '#78e4b4' }
];
const PALETTE_BY_NAME = new Map(PALETTE.map((color) => [color.name, color]));
const WHITE = new THREE.Color('#ffffff');
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const DEFAULT_DIRECTION = new THREE.Vector3(0.48, 0.36, 0.80).normalize();

const dom = {
  canvasHost: document.getElementById('canvas-host'),
  viewport: document.getElementById('viewport'),
  resetCamera: document.getElementById('reset-camera'),
  idForm: document.getElementById('id-form'),
  idInput: document.getElementById('ribbon-id'),
  idError: document.getElementById('id-error'),
  selectionState: document.getElementById('selection-state'),
  selectedId: document.getElementById('selected-id'),
  selectedLength: document.getElementById('selected-length'),
  selectedColor: document.getElementById('selected-color'),
  selectedSwatch: document.getElementById('selected-swatch'),
  hoverReadout: document.querySelector('.hover-readout'),
  hoverId: document.getElementById('hover-id'),
  hoverTag: document.getElementById('hover-tag'),
  paletteButtons: document.getElementById('palette-buttons'),
  clearColors: document.getElementById('clear-colors'),
  inspectToggle: document.getElementById('inspect-toggle'),
  registerList: document.getElementById('register-list'),
  modeBadge: document.getElementById('mode-badge'),
  modeText: document.getElementById('mode-text'),
  inspectFrame: document.getElementById('inspect-frame'),
  inspectBanner: document.getElementById('inspect-banner'),
  viewportSelection: document.getElementById('viewport-selection'),
  viewportHelp: document.getElementById('viewport-help')
};

const state = {
  selectedId: null,
  hoverId: null,
  inspect: false,
  userMovedCamera: false,
  pointerDown: null,
  pointerDragging: false,
  activeCamera: null
};

const ribbons = [];
const ribbonById = new Map();
const pickMeshes = [];
const raycaster = new THREE.Raycaster();
raycaster.layers.set(1);
const pointerNdc = new THREE.Vector2();

const scene = new THREE.Scene();
scene.background = new THREE.Color('#070b13');

const perspectiveCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
const inspectCamera = new THREE.OrthographicCamera(-8, 8, 6, -6, 0.1, 100);
state.activeCamera = perspectiveCamera;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor('#070b13', 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
dom.canvasHost.appendChild(renderer.domElement);

const controls = new OrbitControls(perspectiveCamera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.rotateSpeed = 0.65;
controls.zoomSpeed = 0.8;
controls.panSpeed = 0.65;
controls.minDistance = 8;
controls.maxDistance = 80;
controls.target.set(0, 0, 0);
controls.addEventListener('start', () => { state.userMovedCamera = true; });

const decorGroup = new THREE.Group();
scene.add(decorGroup);
const markerGeometry = new THREE.SphereGeometry(0.048, 10, 8);

function mulberry32(seed) {
  let value = seed >>> 0;
  return function random() {
    value = (value + 0x6d2b79f5) | 0;
    let result = Math.imul(value ^ (value >>> 15), 1 | value);
    result = (result + Math.imul(result ^ (result >>> 7), 61 | result)) ^ result;
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function formatId(id) {
  return `R${String(id).padStart(2, '0')}`;
}

function polylineLength(points) {
  let length = 0;
  for (let index = 1; index < points.length; index += 1) length += points[index].distanceTo(points[index - 1]);
  return length;
}

function createBackdrop() {
  const gridPositions = [];
  const backZ = -3.45;
  for (let x = -7.5; x <= 7.51; x += 1.5) gridPositions.push(x, -4.65, backZ, x, 4.65, backZ);
  for (let y = -4.5; y <= 4.51; y += 1.5) gridPositions.push(-7.5, y, backZ, 7.5, y, backZ);
  const gridGeometry = new THREE.BufferGeometry();
  gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(gridPositions, 3));
  const grid = new THREE.LineSegments(gridGeometry, new THREE.LineBasicMaterial({
    color: '#1d3553',
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    toneMapped: false
  }));
  decorGroup.add(grid);

  const bracketPositions = [];
  const halfX = 7.6;
  const halfY = 4.72;
  const arm = 0.7;
  for (const signX of [-1, 1]) {
    for (const signY of [-1, 1]) {
      bracketPositions.push(signX * halfX, signY * halfY, backZ, signX * (halfX - arm), signY * halfY, backZ);
      bracketPositions.push(signX * halfX, signY * halfY, backZ, signX * halfX, signY * (halfY - arm), backZ);
    }
  }
  const bracketGeometry = new THREE.BufferGeometry();
  bracketGeometry.setAttribute('position', new THREE.Float32BufferAttribute(bracketPositions, 3));
  decorGroup.add(new THREE.LineSegments(bracketGeometry, new THREE.LineBasicMaterial({
    color: '#4e91c1',
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    toneMapped: false
  })));

  const random = mulberry32(0x31b0c7a4);
  const starPositions = [];
  for (let index = 0; index < 230; index += 1) {
    starPositions.push((random() - 0.5) * 28, (random() - 0.5) * 17, -5 - random() * 18);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  decorGroup.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({
    color: '#527ca8',
    size: 0.045,
    transparent: true,
    opacity: 0.55,
    sizeAttenuation: true,
    depthWrite: false,
    toneMapped: false
  })));
}

function makeStripGeometry(points, halfWidth, phase, twist) {
  const count = points.length;
  const vertexCount = count * 2;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const shades = new Float32Array(vertexCount);
  const indices = [];
  const tangent = new THREE.Vector3();
  const widthDirection = new THREE.Vector3();

  for (let index = 0; index < count; index += 1) {
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(count - 1, index + 1)];
    tangent.subVectors(next, previous).normalize();
    widthDirection.crossVectors(tangent, Z_AXIS);
    if (widthDirection.lengthSq() < 0.0001) widthDirection.set(0, 1, 0);
    widthDirection.normalize();
    const u = index / (count - 1);
    widthDirection.applyAxisAngle(tangent, Math.sin(TAU * 1.55 * u + phase) * twist).normalize();

    const center = points[index];
    const left = center.clone().addScaledVector(widthDirection, halfWidth);
    const right = center.clone().addScaledVector(widthDirection, -halfWidth);
    const offset = index * 6;
    positions[offset] = left.x;
    positions[offset + 1] = left.y;
    positions[offset + 2] = left.z;
    positions[offset + 3] = right.x;
    positions[offset + 4] = right.y;
    positions[offset + 5] = right.z;

    const longitudinal = 0.73 + 0.27 * Math.sin(Math.PI * u);
    const brightness = 0.55 + 0.65 * longitudinal;
    shades[index * 2] = brightness * 1.12;
    shades[index * 2 + 1] = brightness * 0.62;
    colors[offset] = 1;
    colors[offset + 1] = 1;
    colors[offset + 2] = 1;
    colors[offset + 3] = 1;
    colors[offset + 4] = 1;
    colors[offset + 5] = 1;

    if (index < count - 1) {
      const first = index * 2;
      indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.userData.shades = shades;
  return geometry;
}

function makeEdgeGeometry(stripGeometry) {
  const positions = [];
  const attribute = stripGeometry.getAttribute('position');
  const segments = attribute.count / 2;
  for (let index = 0; index < segments - 1; index += 1) {
    const left = index * 2;
    const right = left + 1;
    positions.push(
      attribute.getX(left), attribute.getY(left), attribute.getZ(left),
      attribute.getX(left + 2), attribute.getY(left + 2), attribute.getZ(left + 2),
      attribute.getX(right), attribute.getY(right), attribute.getZ(right),
      attribute.getX(right + 2), attribute.getY(right + 2), attribute.getZ(right + 2)
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

function createRibbon(id, points, defaultColorName, phase, twist) {
  const group = new THREE.Group();
  group.name = `Ribbon ${formatId(id)}`;
  scene.add(group);

  const baseGeometry = makeStripGeometry(points, 0.095, phase, twist);
  const baseMesh = new THREE.Mesh(baseGeometry, new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    toneMapped: false
  }));
  baseMesh.renderOrder = 0;
  group.add(baseMesh);

  const haloMesh = new THREE.Mesh(makeStripGeometry(points, 0.175, phase, twist), new THREE.MeshBasicMaterial({
    color: '#ffffff',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  }));
  haloMesh.visible = false;
  haloMesh.renderOrder = 2;
  group.add(haloMesh);

  const centerLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false })
  );
  centerLine.renderOrder = 1;
  group.add(centerLine);

  const edges = new THREE.LineSegments(makeEdgeGeometry(baseGeometry), new THREE.LineBasicMaterial({
    color: '#f2fbff',
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
    toneMapped: false
  }));
  edges.visible = false;
  edges.renderOrder = 4;
  group.add(edges);

  const markerMaterial = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.92,
    depthTest: false,
    toneMapped: false
  });
  const startMarker = new THREE.Mesh(markerGeometry, markerMaterial);
  const endMarker = new THREE.Mesh(markerGeometry, markerMaterial);
  startMarker.position.copy(points[0]);
  endMarker.position.copy(points[points.length - 1]);
  startMarker.renderOrder = 3;
  endMarker.renderOrder = 3;
  group.add(startMarker, endMarker);

  const pickMesh = new THREE.Mesh(makeStripGeometry(points, 0.14, phase, twist), new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide
  }));
  pickMesh.layers.set(1);
  pickMesh.userData.ribbonId = id;
  group.add(pickMesh);
  pickMeshes.push(pickMesh);

  return {
    id,
    group,
    points,
    length: polylineLength(points),
    colorName: defaultColorName,
    defaultColorName,
    boundingBox: new THREE.Box3().setFromPoints(points),
    baseGeometry,
    haloMesh,
    centerLine,
    edges,
    markerMaterial,
    pickMesh,
    registerRow: null
  };
}

function createRibbonField() {
  const random = mulberry32(FIELD_SEED);
  const rowSpacing = 0.42;
  for (let index = 0; index < RIBBON_COUNT; index += 1) {
    const phase = random() * TAU;
    const frequencyA = 1.05 + random() * 1.55;
    const frequencyB = 2.0 + random() * 2.4;
    const amplitudeY = 0.11 + random() * 0.22;
    const amplitudeZ = 0.38 + random() * 0.85;
    const baseY = (index - (RIBBON_COUNT - 1) / 2) * rowSpacing;
    const baseZ = (random() - 0.5) * 1.15;
    const drift = (random() - 0.5) * 0.16;
    const twist = 0.1 + random() * 0.22;
    const points = [];

    for (let step = 0; step <= SEGMENTS; step += 1) {
      const u = step / SEGMENTS;
      const envelope = Math.pow(Math.sin(Math.PI * u), 0.55);
      const x = -6.85 + 13.7 * u;
      const y = baseY + envelope * (
        amplitudeY * Math.sin(TAU * frequencyA * u + phase) +
        0.065 * Math.sin(TAU * frequencyB * u - phase * 0.7) +
        drift * Math.sin(TAU * u)
      );
      const z = baseZ + envelope * (
        amplitudeZ * Math.cos(TAU * frequencyA * 0.55 * u + phase * 0.8) +
        0.18 * Math.sin(TAU * frequencyB * 0.52 * u - phase * 0.4)
      );
      points.push(new THREE.Vector3(x, y, z));
    }

    const defaultColorName = PALETTE[(index * 5 + 2) % PALETTE.length].name;
    const ribbon = createRibbon(index + 1, points, defaultColorName, phase, twist);
    ribbons.push(ribbon);
    ribbonById.set(ribbon.id, ribbon);
    applyRibbonColor(ribbon, defaultColorName);
  }
}

function applyRibbonColor(ribbon, colorName) {
  const definition = PALETTE_BY_NAME.get(colorName);
  if (!definition) return;
  const color = new THREE.Color(definition.hex);
  const attribute = ribbon.baseGeometry.getAttribute('color');
  const shades = ribbon.baseGeometry.userData.shades;
  for (let index = 0; index < shades.length; index += 1) {
    const shade = shades[index];
    attribute.setXYZ(
      index,
      Math.min(1, color.r * shade),
      Math.min(1, color.g * shade),
      Math.min(1, color.b * shade)
    );
  }
  attribute.needsUpdate = true;
  ribbon.colorName = colorName;
  ribbon.haloMesh.material.color.copy(color);
  ribbon.centerLine.material.color.copy(color).lerp(WHITE, 0.58);
  ribbon.markerMaterial.color.copy(color).lerp(WHITE, 0.18);
  if (ribbon.registerRow) {
    ribbon.registerRow.style.setProperty('--swatch', definition.hex);
    ribbon.registerRow.setAttribute('aria-label', `${formatId(ribbon.id)}, ${colorName}, length ${ribbon.length.toFixed(2)} units`);
  }
}

function buildPaletteButtons() {
  for (const color of PALETTE) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'palette-button';
    button.dataset.color = color.name;
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', `Recolor selected ribbon ${color.name}`);
    button.style.setProperty('--swatch', color.hex);
    button.disabled = true;
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = color.name;
    button.append(swatch, label);
    dom.paletteButtons.append(button);
  }
}

function buildRegister() {
  for (const ribbon of ribbons) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'register-row';
    row.dataset.ribbonId = String(ribbon.id);
    const idLabel = document.createElement('span');
    idLabel.className = 'row-index';
    idLabel.textContent = formatId(ribbon.id);
    const swatch = document.createElement('span');
    swatch.className = 'row-swatch';
    swatch.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.className = 'row-name';
    name.textContent = ribbon.colorName;
    const length = document.createElement('span');
    length.className = 'row-length';
    length.textContent = ribbon.length.toFixed(2);
    row.append(idLabel, swatch, name, length);
    dom.registerList.append(row);
    ribbon.registerRow = row;
    applyRibbonColor(ribbon, ribbon.colorName);
  }
}

function fieldCorners() {
  const corners = [];
  for (const x of [-7.6, 7.6]) {
    for (const y of [-4.7, 4.7]) {
      for (const z of [-3.5, 2.8]) corners.push(new THREE.Vector3(x, y, z));
    }
  }
  return corners;
}

const corners = fieldCorners();

function computeFitDistance(aspect) {
  const forward = DEFAULT_DIRECTION.clone().negate();
  const right = new THREE.Vector3().crossVectors(forward, UP_AXIS).normalize();
  const cameraUp = new THREE.Vector3().crossVectors(right, forward).normalize();
  const tangentY = Math.tan(THREE.MathUtils.degToRad(perspectiveCamera.fov / 2)) * 1.08;
  const tangentX = tangentY * aspect;
  let distance = 10;
  for (const corner of corners) {
    const forwardOffset = corner.dot(forward);
    distance = Math.max(
      distance,
      Math.abs(corner.dot(right)) / tangentX - forwardOffset,
      Math.abs(corner.dot(cameraUp)) / tangentY - forwardOffset
    );
  }
  return distance;
}

function positionDefaultCamera() {
  const distance = computeFitDistance(Math.max(0.25, perspectiveCamera.aspect));
  perspectiveCamera.position.copy(DEFAULT_DIRECTION).multiplyScalar(distance);
  perspectiveCamera.up.set(0, 1, 0);
  perspectiveCamera.lookAt(0, 0, 0);
  controls.target.set(0, 0, 0);
  controls.update();
}

function frameInspectCamera() {
  const ribbon = ribbonById.get(state.selectedId);
  if (!ribbon) return;
  const width = Math.max(1, dom.canvasHost.clientWidth);
  const height = Math.max(1, dom.canvasHost.clientHeight);
  const aspect = width / height;
  const size = ribbon.boundingBox.getSize(new THREE.Vector3());
  const center = ribbon.boundingBox.getCenter(new THREE.Vector3());
  const viewWidth = Math.max(size.x * 1.16, size.y * aspect * 1.6, 4);
  const viewHeight = viewWidth / aspect;
  inspectCamera.left = -viewWidth / 2;
  inspectCamera.right = viewWidth / 2;
  inspectCamera.top = viewHeight / 2;
  inspectCamera.bottom = -viewHeight / 2;
  inspectCamera.near = 0.1;
  inspectCamera.far = 100;
  inspectCamera.position.set(center.x, center.y, center.z + 24);
  inspectCamera.up.set(0, 1, 0);
  inspectCamera.lookAt(center.x, center.y, center.z);
  inspectCamera.updateProjectionMatrix();
}

function applyVisibility() {
  for (const ribbon of ribbons) ribbon.group.visible = !state.inspect || ribbon.id === state.selectedId;
  decorGroup.visible = !state.inspect;
}

function updateVisualStates() {
  for (const ribbon of ribbons) {
    const selected = ribbon.id === state.selectedId;
    const hovered = ribbon.id === state.hoverId;
    const active = selected || hovered;
    ribbon.haloMesh.visible = active;
    ribbon.haloMesh.material.opacity = selected ? (hovered ? 0.38 : 0.3) : 0.19;
    ribbon.edges.visible = active;
    ribbon.edges.material.opacity = selected ? 0.95 : 0.42;
    ribbon.centerLine.material.opacity = selected ? 1 : hovered ? 0.92 : 0.72;
    ribbon.markerMaterial.opacity = selected ? 1 : hovered ? 0.98 : 0.88;
  }
}

function updateSelectionUI() {
  const ribbon = ribbonById.get(state.selectedId) || null;
  dom.selectedId.textContent = ribbon ? formatId(ribbon.id) : '—';
  dom.selectedLength.textContent = ribbon ? `${ribbon.length.toFixed(2)} units` : '—';
  dom.selectedColor.textContent = ribbon ? ribbon.colorName : '—';
  dom.selectedColor.prepend(dom.selectedSwatch);
  if (ribbon) {
    const hex = PALETTE_BY_NAME.get(ribbon.colorName).hex;
    dom.selectedSwatch.style.background = hex;
    dom.selectedSwatch.style.color = hex;
  } else {
    dom.selectedSwatch.style.background = '#3b4b60';
    dom.selectedSwatch.style.color = 'transparent';
  }
  dom.selectionState.textContent = ribbon ? `${formatId(ribbon.id)} selected` : 'No active ribbon';
  dom.selectionState.classList.toggle('is-active', Boolean(ribbon));
  dom.viewportSelection.textContent = ribbon
    ? `Selected ${formatId(ribbon.id)} · ${ribbon.colorName} · ${ribbon.length.toFixed(2)} units`
    : 'Click a ribbon to inspect its geometry';
  dom.inspectToggle.disabled = !ribbon;
  dom.inspectToggle.title = ribbon ? `Inspect ${formatId(ribbon.id)} (I)` : 'Select a ribbon first';

  for (const button of dom.paletteButtons.querySelectorAll('.palette-button')) {
    const current = Boolean(ribbon) && button.dataset.color === ribbon.colorName;
    button.disabled = !ribbon;
    button.classList.toggle('is-active', current);
    button.setAttribute('aria-pressed', String(current));
  }
  for (const ribbonItem of ribbons) {
    ribbonItem.registerRow.classList.toggle('is-selected', Boolean(ribbon) && ribbonItem.id === ribbon.id);
    ribbonItem.registerRow.setAttribute('aria-current', ribbon && ribbonItem.id === ribbon.id ? 'true' : 'false');
  }
}

function updateHoverUI() {
  const ribbon = ribbonById.get(state.hoverId) || null;
  dom.hoverId.textContent = ribbon ? formatId(ribbon.id) : '—';
  dom.hoverReadout.classList.toggle('is-hot', Boolean(ribbon));
  if (!ribbon) {
    dom.hoverTag.hidden = true;
    return;
  }
  dom.hoverTag.textContent = `Hover · ${formatId(ribbon.id)} · ${ribbon.colorName}`;
  dom.hoverTag.hidden = false;
}

function syncDomState() {
  const selected = ribbonById.get(state.selectedId) || null;
  document.body.dataset.selectedId = selected ? String(selected.id) : '';
  document.body.dataset.selectedColor = selected ? selected.colorName : '';
  document.body.dataset.hoverId = state.hoverId === null ? '' : String(state.hoverId);
  document.body.dataset.inspect = String(state.inspect);
  document.body.dataset.camera = state.inspect ? 'orthographic' : 'perspective';
  document.body.dataset.visibleRibbons = String(ribbons.filter((ribbon) => ribbon.group.visible).length);
  dom.modeText.textContent = state.inspect ? 'Orthographic · Side' : 'Perspective · Orbit';
  dom.inspectToggle.setAttribute('aria-checked', String(state.inspect));
  dom.inspectToggle.classList.toggle('is-on', state.inspect);
  dom.viewport.classList.toggle('is-inspect', state.inspect);
  dom.inspectFrame.hidden = !state.inspect;
  dom.inspectBanner.textContent = selected
    ? `Inspect mode · ${formatId(selected.id)} · side orthographic`
    : 'Inspect mode';
  dom.viewportHelp.textContent = state.inspect
    ? 'I to exit inspect · Click background to clear'
    : 'Click background to clear · I to inspect';
}

function clearIdError() {
  dom.idError.textContent = '';
  dom.idError.hidden = true;
  dom.idInput.classList.remove('is-invalid');
  dom.idInput.setAttribute('aria-invalid', 'false');
}

function showIdError(message) {
  dom.idError.textContent = message;
  dom.idError.hidden = false;
  dom.idInput.classList.add('is-invalid');
  dom.idInput.setAttribute('aria-invalid', 'true');
}

function selectRibbon(id) {
  const ribbon = ribbonById.get(Number(id));
  if (!ribbon) return;
  state.selectedId = ribbon.id;
  dom.idInput.value = String(ribbon.id);
  clearIdError();
  updateSelectionUI();
  updateVisualStates();
  if (state.inspect) {
    applyVisibility();
    frameInspectCamera();
  }
  syncDomState();
}

function clearSelection() {
  if (state.inspect) setInspect(false);
  state.selectedId = null;
  dom.idInput.value = '';
  clearIdError();
  updateSelectionUI();
  updateVisualStates();
  syncDomState();
}

function setHover(id) {
  const next = id === null || id === undefined ? null : Number(id);
  if (state.hoverId === next) return;
  state.hoverId = next;
  updateVisualStates();
  updateHoverUI();
  syncDomState();
}

function setInspect(enabled) {
  const requested = Boolean(enabled);
  if (requested && state.selectedId === null) return;
  if (state.inspect === requested) return;
  state.inspect = requested;
  if (state.inspect) {
    state.activeCamera = inspectCamera;
    controls.enabled = false;
    applyVisibility();
    frameInspectCamera();
    if (state.hoverId !== null && state.hoverId !== state.selectedId) setHover(null);
  } else {
    state.activeCamera = perspectiveCamera;
    controls.enabled = true;
    applyVisibility();
    controls.update();
  }
  syncDomState();
}

function resetCamera() {
  if (state.inspect) setInspect(false);
  controls.enableDamping = false;
  controls.update();
  positionDefaultCamera();
  controls.enableDamping = true;
  controls.saveState();
  state.userMovedCamera = false;
  setHover(null);
  syncDomState();
}

function setRibbonColor(id, colorName) {
  const ribbon = ribbonById.get(Number(id));
  if (!ribbon || !PALETTE_BY_NAME.has(colorName)) return;
  applyRibbonColor(ribbon, colorName);
  updateSelectionUI();
  updateHoverUI();
  syncDomState();
}

function clearAllColors() {
  for (const ribbon of ribbons) applyRibbonColor(ribbon, ribbon.defaultColorName);
  updateSelectionUI();
  updateHoverUI();
  syncDomState();
}

function validateIdInput() {
  const raw = dom.idInput.value.trim();
  if (!/^[+-]?\d+$/.test(raw)) {
    showIdError(`Enter a whole number from 1 to ${RIBBON_COUNT}.`);
    return;
  }
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1 || id > RIBBON_COUNT) {
    showIdError(`ID out of range. Choose 1–${RIBBON_COUNT}.`);
    return;
  }
  selectRibbon(id);
}

function pointerToNdc(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
}

function pickRibbon(event) {
  pointerToNdc(event);
  raycaster.setFromCamera(pointerNdc, state.activeCamera);
  const targets = state.inspect && state.selectedId !== null
    ? [ribbonById.get(state.selectedId).pickMesh]
    : pickMeshes;
  const hits = raycaster.intersectObjects(targets, false);
  return hits.length ? hits[0].object.userData.ribbonId : null;
}

function positionHoverTag(event) {
  const rect = dom.canvasHost.getBoundingClientRect();
  const x = Math.min(Math.max(8, event.clientX - rect.left + 14), Math.max(8, rect.width - 150));
  const y = Math.min(Math.max(8, event.clientY - rect.top - 34), Math.max(8, rect.height - 36));
  dom.hoverTag.style.left = `${x}px`;
  dom.hoverTag.style.top = `${y}px`;
}

function handlePointerMove(event) {
  if (state.pointerDown && event.pointerId === state.pointerDown.id) {
    const distance = Math.hypot(event.clientX - state.pointerDown.x, event.clientY - state.pointerDown.y);
    if (distance > 4) state.pointerDragging = true;
    if (state.pointerDragging) {
      setHover(null);
      return;
    }
  }
  const id = pickRibbon(event);
  setHover(id);
  if (id !== null) positionHoverTag(event);
}

function handlePointerDown(event) {
  if (event.button !== 0) return;
  state.pointerDown = { id: event.pointerId, x: event.clientX, y: event.clientY };
  state.pointerDragging = false;
}

function handlePointerUp(event) {
  const down = state.pointerDown;
  state.pointerDown = null;
  if (!down || down.id !== event.pointerId) return;
  const distance = Math.hypot(event.clientX - down.x, event.clientY - down.y);
  if (distance > 5 || state.pointerDragging) {
    state.pointerDragging = false;
    return;
  }
  const id = pickRibbon(event);
  if (id === null) clearSelection();
  else selectRibbon(id);
}

function onResize() {
  const width = dom.canvasHost.clientWidth;
  const height = dom.canvasHost.clientHeight;
  if (!width || !height) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  const aspect = width / height;
  perspectiveCamera.aspect = aspect;
  perspectiveCamera.updateProjectionMatrix();
  if (state.inspect) frameInspectCamera();
  else if (!state.userMovedCamera) positionDefaultCamera();
}

function isTypingTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || ['TEXTAREA', 'SELECT'].includes(target.tagName)) return true;
  if (target.tagName !== 'INPUT') return false;
  const type = (target.getAttribute('type') || 'text').toLowerCase();
  return !['number', 'range', 'checkbox', 'radio'].includes(type);
}

function attachEvents() {
  dom.idForm.addEventListener('submit', (event) => {
    event.preventDefault();
    validateIdInput();
  });
  dom.idInput.addEventListener('input', () => {
    if (!dom.idError.hidden) clearIdError();
  });
  dom.paletteButtons.addEventListener('click', (event) => {
    const button = event.target.closest('[data-color]');
    if (!button || state.selectedId === null) return;
    setRibbonColor(state.selectedId, button.dataset.color);
  });
  dom.clearColors.addEventListener('click', clearAllColors);
  dom.inspectToggle.addEventListener('click', () => setInspect(!state.inspect));
  dom.registerList.addEventListener('click', (event) => {
    const row = event.target.closest('[data-ribbon-id]');
    if (row) selectRibbon(Number(row.dataset.ribbonId));
  });
  dom.resetCamera.addEventListener('click', resetCamera);

  const canvas = renderer.domElement;
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('pointercancel', () => {
    state.pointerDown = null;
    state.pointerDragging = false;
  });
  canvas.addEventListener('pointerleave', () => {
    if (!state.pointerDown) setHover(null);
  });

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return;
    const key = event.key.toLowerCase();
    if (key === 'i' && state.selectedId !== null) {
      event.preventDefault();
      setInspect(!state.inspect);
    } else if (key === 'escape') {
      event.preventDefault();
      if (state.inspect) setInspect(false);
      else if (state.selectedId !== null) clearSelection();
    }
  });

  const resizeObserver = new ResizeObserver(onResize);
  resizeObserver.observe(dom.canvasHost);
  window.addEventListener('resize', onResize);
}

function animate() {
  requestAnimationFrame(animate);
  if (!state.inspect && controls.enabled) controls.update();
  renderer.render(scene, state.activeCamera);
}

createBackdrop();
createRibbonField();
buildPaletteButtons();
buildRegister();
updateSelectionUI();
updateHoverUI();
applyVisibility();
updateVisualStates();
attachEvents();
onResize();
controls.saveState();
syncDomState();
animate();

window.__ribbonFieldInspector = {
  get state() {
    return {
      selectedId: state.selectedId,
      hoverId: state.hoverId,
      inspect: state.inspect,
      cameraType: state.inspect ? 'orthographic' : 'perspective',
      orbitControlsEnabled: controls.enabled,
      visibleRibbonIds: ribbons.filter((ribbon) => ribbon.group.visible).map((ribbon) => ribbon.id)
    };
  },
  get ribbons() {
    return ribbons.map((ribbon) => ({
      id: ribbon.id,
      length: ribbon.length,
      colorName: ribbon.colorName,
      defaultColorName: ribbon.defaultColorName
    }));
  },
  cameras: { perspective: perspectiveCamera, inspect: inspectCamera },
  scene,
  renderer,
  controls,
  select: selectRibbon,
  clearSelection,
  setColor: setRibbonColor,
  clearColors: clearAllColors,
  setInspect,
  resetCamera
};
