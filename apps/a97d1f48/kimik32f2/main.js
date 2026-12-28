import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const PALETTE = Object.freeze({
  amber: '#ffb02e',
  coral: '#ff6b6b',
  sky: '#4db8ff',
  lilac: '#b892ff',
  ice: '#a8ecff',
  mint: '#5eead4',
});

const PALETTE_NAMES = Object.freeze(['amber', 'coral', 'sky', 'lilac', 'ice', 'mint']);
const RIBBON_COUNT = 24;
const MIN_ID = 0;
const MAX_ID = RIBBON_COUNT - 1;
const SEED = 0x6a09e667;
const DEFAULT_FOG_DENSITY = 0.0115;

const dom = {
  body: document.body,
  viewport: document.getElementById('viewport'),
  topbar: document.getElementById('topbar'),
  panel: document.getElementById('inspector-panel'),
  idForm: document.getElementById('id-form'),
  idInput: document.getElementById('ribbon-id-input'),
  idError: document.getElementById('id-error'),
  rangeChip: document.getElementById('id-range-chip'),
  fieldCountLabel: document.getElementById('field-count-label'),
  selectionCard: document.getElementById('selection-card'),
  selectedId: document.getElementById('selected-id'),
  stateLabel: document.getElementById('selection-state-label'),
  lengthEl: document.getElementById('polyline-length'),
  colorName: document.getElementById('color-name'),
  customBadge: document.getElementById('custom-color-badge'),
  paletteSubtitle: document.getElementById('palette-subtitle'),
  paletteButtons: Array.from(document.querySelectorAll('.palette-btn')),
  clearColorsBtn: document.getElementById('clear-colors'),
  overrideCount: document.getElementById('override-count'),
  resetCameraBtn: document.getElementById('reset-camera'),
  inspectToggle: document.getElementById('inspect-toggle'),
  inspectHint: document.getElementById('inspect-hint'),
  viewModeLabel: document.getElementById('view-mode-label'),
  hoverReadout: document.getElementById('hover-readout'),
  hoverId: document.getElementById('hover-id'),
  hoverColorDot: document.getElementById('hover-color-dot'),
  controlsHint: document.getElementById('controls-hint'),
  inspectBanner: document.getElementById('inspect-banner'),
  inspectRibbonId: document.getElementById('inspect-ribbon-id'),
  inspectFrame: document.getElementById('inspect-frame'),
  rulerBar: document.getElementById('ruler-bar'),
  rulerLabel: document.getElementById('ruler-label'),
  selectionTag: document.getElementById('selection-tag'),
  selectionTagText: document.getElementById('selection-tag-text'),
  hoverTooltip: document.getElementById('hover-tooltip'),
  toast: document.getElementById('toast'),
};

dom.idInput.min = String(MIN_ID);
dom.idInput.max = String(MAX_ID);
dom.idInput.placeholder = `${MIN_ID}–${MAX_ID}`;
dom.rangeChip.textContent = `IDs ${MIN_ID}–${MAX_ID}`;
dom.idInput.setAttribute('aria-label', 'Ribbon ID');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const state = {
  selectedId: null,
  hoverId: null,
  inspectMode: false,
  colorOverrides: new Map(),
  userHasOrbited: false,
};

// Renderer, scene, and cameras
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
renderer.domElement.setAttribute('aria-label', '3D ribbon field viewport');
renderer.domElement.dataset.testid = 'ribbon-canvas';
dom.viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#070b14');
scene.fog = new THREE.FogExp2('#070b14', DEFAULT_FOG_DENSITY);

const perspectiveCamera = new THREE.PerspectiveCamera(
  43,
  window.innerWidth / Math.max(1, window.innerHeight),
  0.1,
  260,
);
const orthoCamera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 260);
let activeCamera = perspectiveCamera;

const controls = new OrbitControls(perspectiveCamera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.rotateSpeed = 0.72;
controls.zoomSpeed = 0.9;
controls.panSpeed = 0.8;
controls.screenSpacePanning = true;
controls.minDistance = 4;
controls.maxDistance = 95;
controls.maxPolarAngle = Math.PI * 0.9;
controls.autoRotate = false;
controls.addEventListener('start', () => {
  state.userHasOrbited = true;
});

scene.add(new THREE.HemisphereLight('#d8eaff', '#1a2138', 1.05));

const keyLight = new THREE.DirectionalLight('#ffffff', 1.45);
keyLight.position.set(11, 19, 12);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight('#7cb8ff', 0.85);
rimLight.position.set(-15, 8, -13);
scene.add(rimLight);

const warmFill = new THREE.DirectionalLight('#ffd1a3', 0.45);
warmFill.position.set(4, -6, 15);
scene.add(warmFill);

// Spatial reference decor (hidden in Inspect Mode for a clean side view)
const decorGroup = new THREE.Group();
scene.add(decorGroup);

function buildDecor() {
  const gridSize = 52;
  const half = gridSize / 2;
  const step = 2;
  const positions = [];
  const colors = [];
  const innerColor = new THREE.Color('#2c4368');
  const outerColor = new THREE.Color('#101a2c');
  const tmpColor = new THREE.Color();

  const pushVertex = (x, z) => {
    positions.push(x, -5.4, z);
    const fade = Math.max(0, 1 - Math.hypot(x, z) / (half * 1.05));
    tmpColor.copy(outerColor).lerp(innerColor, fade * fade);
    colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
  };

  for (let v = -half; v <= half; v += step) {
    for (let p = -half; p < half; p += step) {
      pushVertex(v, p);
      pushVertex(v, p + step);
      pushVertex(p, v);
      pushVertex(p + step, v);
    }
  }

  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  gridGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const gridMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  decorGroup.add(new THREE.LineSegments(gridGeo, gridMat));

  const ringMat = new THREE.LineBasicMaterial({
    color: '#3a5b88',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  for (const radius of [6.5, 13, 20]) {
    const ringPts = [];
    for (let i = 0; i <= 128; i += 1) {
      const a = (i / 128) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a) * radius, -5.39, Math.sin(a) * radius));
    }
    const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    decorGroup.add(new THREE.Line(ringGeo, ringMat));
  }

  const dustRand = mulberry32(SEED ^ 0x1234abcd);
  const dustPositions = [];
  for (let i = 0; i < 240; i += 1) {
    dustPositions.push(
      (dustRand() - 0.5) * 46,
      -3 + dustRand() * 15,
      (dustRand() - 0.5) * 40,
    );
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.Float32BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: '#8ec5ff',
    size: 0.055,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    sizeAttenuation: true,
  });
  decorGroup.add(new THREE.Points(dustGeo, dustMat));
}
buildDecor();

// Procedural ribbon geometry
const fieldGroup = new THREE.Group();
scene.add(fieldGroup);

const markerGeo = new THREE.SphereGeometry(0.12, 18, 12);
const startMarkerMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const endMarkerMat = new THREE.MeshBasicMaterial({ color: '#ffd166' });

function buildRibbonGeometry(points, width, thickness, baseRoll, twistSpan) {
  const count = points.length;
  const halfW = width / 2;
  const halfT = thickness / 2;
  const positions = new Float32Array(count * 4 * 3);
  const colors = new Float32Array(count * 4 * 3);
  const indices = [];

  const tangents = [];
  const widthDirs = [];
  const normals = [];

  const worldUp = new THREE.Vector3(0, 1, 0);
  const fallbackSide = new THREE.Vector3(1, 0, 0);

  for (let j = 0; j < count; j += 1) {
    const prev = points[Math.max(0, j - 1)];
    const next = points[Math.min(count - 1, j + 1)];
    const tangent = new THREE.Vector3().subVectors(next, prev).normalize();
    let side = new THREE.Vector3().crossVectors(tangent, worldUp);
    if (side.lengthSq() < 1e-5) side.copy(fallbackSide);
    side.normalize();
    const normalBase = new THREE.Vector3().crossVectors(side, tangent).normalize();

    const u = j / (count - 1);
    const roll = baseRoll + twistSpan * u;
    const widthDir = side
      .clone()
      .multiplyScalar(Math.cos(roll))
      .addScaledVector(normalBase, Math.sin(roll))
      .normalize();
    const normalDir = new THREE.Vector3().crossVectors(widthDir, tangent).normalize();

    tangents.push(tangent);
    widthDirs.push(widthDir);
    normals.push(normalDir);

    const p = points[j];
    const corners = [
      p.clone().addScaledVector(widthDir, -halfW).addScaledVector(normalDir, halfT),
      p.clone().addScaledVector(widthDir, halfW).addScaledVector(normalDir, halfT),
      p.clone().addScaledVector(widthDir, halfW).addScaledVector(normalDir, -halfT),
      p.clone().addScaledVector(widthDir, -halfW).addScaledVector(normalDir, -halfT),
    ];
    const shadeWave = 0.9 + 0.12 * Math.sin(u * Math.PI);
    const shades = [shadeWave, shadeWave, shadeWave * 0.78, shadeWave * 0.82];

    for (let c = 0; c < 4; c += 1) {
      const idx = (j * 4 + c) * 3;
      positions[idx] = corners[c].x;
      positions[idx + 1] = corners[c].y;
      positions[idx + 2] = corners[c].z;
      colors[idx] = shades[c];
      colors[idx + 1] = shades[c];
      colors[idx + 2] = shades[c];
    }

    if (j < count - 1) {
      const a = j * 4;
      const b = (j + 1) * 4;
      for (let c = 0; c < 4; c += 1) {
        const cn = (c + 1) % 4;
        indices.push(a + c, b + c, a + cn, a + cn, b + c, b + cn);
      }
    }
  }

  // End caps
  indices.push(0, 1, 2, 0, 2, 3);
  const last = (count - 1) * 4;
  indices.push(last, last + 2, last + 1, last, last + 3, last + 2);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const leftEdgePoints = points.map((p, j) =>
    p.clone().addScaledVector(widthDirs[j], -halfW).addScaledVector(normals[j], halfT + 0.006),
  );
  const rightEdgePoints = points.map((p, j) =>
    p.clone().addScaledVector(widthDirs[j], halfW).addScaledVector(normals[j], halfT + 0.006),
  );

  return { geometry, leftEdgePoints, rightEdgePoints };
}

const ribbons = [];
const pickMeshes = [];
const fieldBox = new THREE.Box3();

function createRibbonField() {
  const rand = mulberry32(SEED);
  const pointsPerRibbon = 80;

  for (let id = 0; id < RIBBON_COUNT; id += 1) {
    const col = id % 6;
    const row = Math.floor(id / 6);

    const baseX = (col - 2.5) * 3.05 + (rand() - 0.5) * 0.9;
    const baseZ = (row - 1.5) * 4.45 + (rand() - 0.5) * 1.1;
    const baseY = ((id * 3) % 7 - 3) * 0.74 + (rand() - 0.5) * 0.55;

    const headingBase = row % 2 === 0 ? 0.36 : -0.38;
    const theta = headingBase + (rand() - 0.5) * 0.68 + (col - 2.5) * 0.035;
    const length = 6.4 + rand() * 2.4;

    const ampLat = 0.58 + rand() * 0.5;
    const freqLat = 1.35 + rand() * 0.85;
    const phaseLat = rand() * Math.PI * 2;
    const bend = (rand() - 0.5) * 1.4;

    const ampY = 0.65 + rand() * 0.75;
    const freqY = 1.2 + rand() * 1.1;
    const phaseY = rand() * Math.PI * 2;
    const arch = 0.35 + rand() * 0.75;

    const center = new THREE.Vector3(baseX, baseY, baseZ);
    const forward = new THREE.Vector3(Math.cos(theta), 0, Math.sin(theta));
    const lateralAxis = new THREE.Vector3(-Math.sin(theta), 0, Math.cos(theta));
    const upAxis = new THREE.Vector3(0, 1, 0);

    const controlPoints = [];
    const controlCount = 9;
    for (let k = 0; k < controlCount; k += 1) {
      const t = k / (controlCount - 1) - 0.5;
      const along = t * length;
      const lateral = Math.sin(t * Math.PI * freqLat + phaseLat) * ampLat + t * bend;
      const vertical = Math.sin(t * Math.PI * freqY + phaseY) * ampY + Math.cos(t * Math.PI) * arch;
      const p = center
        .clone()
        .addScaledVector(forward, along)
        .addScaledVector(lateralAxis, lateral)
        .addScaledVector(upAxis, vertical);
      controlPoints.push(p);
    }

    const curve = new THREE.CatmullRomCurve3(controlPoints, false, 'centripetal', 0.5);
    const polyline = curve.getPoints(pointsPerRibbon);
    let polylineLength = 0;
    for (let j = 1; j < polyline.length; j += 1) {
      polylineLength += polyline[j].distanceTo(polyline[j - 1]);
    }

    const width = 0.5 + rand() * 0.18;
    const thickness = 0.05;
    const baseRoll = (rand() - 0.5) * 1.35;
    const twistSign = rand() < 0.5 ? -1 : 1;
    const twistSpan = twistSign * (0.5 + rand() * 0.8) * Math.PI;

    const defaultColorName = PALETTE_NAMES[(id * 5 + Math.floor(id / 6)) % PALETTE_NAMES.length];
    const defaultHex = PALETTE[defaultColorName];

    const { geometry, leftEdgePoints, rightEdgePoints } = buildRibbonGeometry(
      polyline,
      width,
      thickness,
      baseRoll,
      twistSpan,
    );

    const material = new THREE.MeshStandardMaterial({
      color: defaultHex,
      emissive: defaultHex,
      emissiveIntensity: 0.48,
      roughness: 0.52,
      metalness: 0.04,
      vertexColors: true,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData = {
      isRibbon: true,
      ribbonId: id,
      id,
      length: polylineLength,
      polylineLength,
      colorName: defaultColorName,
      defaultColor: defaultColorName,
      selected: false,
      hovered: false,
    };
    mesh.name = `ribbon-${id}`;

    const group = new THREE.Group();
    group.name = `ribbon-group-${id}`;
    group.add(mesh);

    const makeEdgeLine = (pts) => {
      const edgeMat = new THREE.LineBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      });
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), edgeMat);
      line.visible = false;
      line.raycast = () => {};
      return line;
    };
    const leftEdge = makeEdgeLine(leftEdgePoints);
    const rightEdge = makeEdgeLine(rightEdgePoints);
    group.add(leftEdge, rightEdge);

    const startMarker = new THREE.Mesh(markerGeo, startMarkerMat);
    startMarker.position.copy(polyline[0]);
    startMarker.visible = false;
    startMarker.raycast = () => {};
    const endMarker = new THREE.Mesh(markerGeo, endMarkerMat);
    endMarker.position.copy(polyline[polyline.length - 1]);
    endMarker.visible = false;
    endMarker.raycast = () => {};
    group.add(startMarker, endMarker);

    fieldGroup.add(group);

    mesh.geometry.computeBoundingBox();
    const worldBox = mesh.geometry.boundingBox.clone();
    fieldBox.union(worldBox);

    const ribbon = {
      id,
      points: polyline,
      polyline,
      length: polylineLength,
      polylineLength,
      width,
      defaultColorName,
      colorName: defaultColorName,
      mesh,
      material,
      group,
      leftEdge,
      rightEdge,
      startMarker,
      endMarker,
      boundingBox: worldBox,
    };
    ribbons.push(ribbon);
    pickMeshes.push(mesh);
  }
}
createRibbonField();

// Color helpers and material updates
const tmpColorA = new THREE.Color();
const whiteColor = new THREE.Color('#ffffff');

function getColorName(ribbon) {
  return state.colorOverrides.get(ribbon.id) || ribbon.defaultColorName;
}

function syncRibbonMaterialColor(ribbon) {
  const name = getColorName(ribbon);
  const hex = PALETTE[name];
  ribbon.colorName = name;
  ribbon.material.color.set(hex);
  ribbon.material.emissive.set(hex);
  ribbon.mesh.userData.colorName = name;
  ribbon.mesh.userData.color = hex;
}

ribbons.forEach(syncRibbonMaterialColor);

function refreshVisuals() {
  for (const ribbon of ribbons) {
    const isSelected = ribbon.id === state.selectedId;
    const isHovered = ribbon.id === state.hoverId;
    ribbon.group.visible = !state.inspectMode || isSelected;

    ribbon.mesh.userData.selected = isSelected;
    ribbon.mesh.userData.hovered = isHovered;
    ribbon.mesh.userData.visible = ribbon.group.visible;

    if (state.inspectMode) {
      ribbon.material.emissiveIntensity = isSelected ? 0.5 : 0.25;
    } else if (isSelected) {
      ribbon.material.emissiveIntensity = 0.78;
    } else if (isHovered) {
      ribbon.material.emissiveIntensity = 0.66;
    } else {
      ribbon.material.emissiveIntensity = state.selectedId !== null ? 0.3 : 0.48;
    }

    const showEdges = isSelected || isHovered;
    ribbon.leftEdge.visible = showEdges;
    ribbon.rightEdge.visible = showEdges;
    if (showEdges) {
      const baseHex = PALETTE[getColorName(ribbon)];
      for (const edge of [ribbon.leftEdge, ribbon.rightEdge]) {
        tmpColorA.set(baseHex).lerp(whiteColor, isSelected ? 0.72 : 0.5);
        edge.material.color.copy(tmpColorA);
        edge.material.opacity = isSelected ? 1 : 0.85;
      }
    }

    const showMarkers = state.inspectMode && isSelected;
    ribbon.startMarker.visible = showMarkers;
    ribbon.endMarker.visible = showMarkers;
  }

  decorGroup.visible = !state.inspectMode;
  scene.fog.density = state.inspectMode ? 0 : DEFAULT_FOG_DENSITY;
  scene.background.set(state.inspectMode ? '#050911' : '#070b14');

  renderer.domElement.classList.toggle('is-hovering', state.hoverId !== null);
  dom.hoverReadout.classList.toggle('is-active', state.hoverId !== null);
  if (state.hoverId === null) {
    dom.hoverId.textContent = '—';
    dom.hoverTooltip.classList.remove('visible');
  } else {
    dom.hoverId.textContent = String(state.hoverId);
    const hoverRibbon = ribbons[state.hoverId];
    const hex = PALETTE[getColorName(hoverRibbon)];
    dom.hoverReadout.style.setProperty('--hover-color', hex);
    dom.hoverTooltip.textContent = `Hover ID ${state.hoverId}`;
    dom.hoverTooltip.classList.add('visible');
  }
}

// UI state rendering
function updateSelectionUI() {
  const hasSelection = state.selectedId !== null;
  dom.body.classList.toggle('has-selection', hasSelection);
  dom.body.classList.toggle('inspect-mode', state.inspectMode);

  if (hasSelection) {
    const ribbon = ribbons[state.selectedId];
    const colorName = getColorName(ribbon);
    const hex = PALETTE[colorName];
    dom.selectedId.textContent = String(ribbon.id);
    dom.lengthEl.textContent = ribbon.polylineLength.toFixed(2);
    dom.lengthEl.dataset.rawLength = String(ribbon.polylineLength);
    dom.colorName.textContent = colorName;
    dom.selectionCard.dataset.ribbonId = String(ribbon.id);
    dom.selectionCard.dataset.color = colorName;
    dom.body.style.setProperty('--active-color', hex);
    dom.customBadge.hidden = !state.colorOverrides.has(ribbon.id);
    dom.stateLabel.textContent = state.inspectMode
      ? `Ribbon ${ribbon.id} isolated`
      : `Ribbon ${ribbon.id} selected`;
    dom.inspectRibbonId.textContent = String(ribbon.id);
  } else {
    dom.selectedId.textContent = '—';
    dom.lengthEl.textContent = '—';
    delete dom.lengthEl.dataset.rawLength;
    dom.colorName.textContent = '—';
    delete dom.selectionCard.dataset.ribbonId;
    delete dom.selectionCard.dataset.color;
    dom.customBadge.hidden = true;
    dom.stateLabel.textContent = 'No ribbon selected';
    dom.inspectRibbonId.textContent = '—';
  }

  for (const btn of dom.paletteButtons) {
    const active = hasSelection && btn.dataset.color === getColorName(ribbons[state.selectedId]);
    btn.setAttribute('aria-pressed', String(Boolean(active)));
  }

  const overrideTotal = state.colorOverrides.size;
  dom.overrideCount.hidden = overrideTotal === 0;
  dom.overrideCount.dataset.count = String(overrideTotal);

  dom.inspectToggle.setAttribute('aria-pressed', String(state.inspectMode));
  dom.inspectToggle.classList.toggle('is-unavailable', !hasSelection);
  if (state.inspectMode) {
    dom.inspectHint.textContent = 'Isolated side view · press I to restore orbit';
    dom.viewModeLabel.textContent = 'Orthographic · Inspect';
  } else if (hasSelection) {
    dom.inspectHint.textContent = 'Inspect Mode ready · press I or toggle';
    dom.viewModeLabel.textContent = 'Perspective · Orbit';
  } else {
    dom.inspectHint.textContent = 'Select a ribbon to enable Inspect Mode';
    dom.viewModeLabel.textContent = 'Perspective · Orbit';
  }
}

let toastTimer = null;
function showToast(message, duration = 2300) {
  dom.toast.textContent = message;
  dom.toast.classList.add('visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.toast.classList.remove('visible');
  }, duration);
}

let attentionTimer = null;
function flashInspectorAttention() {
  dom.panel.classList.add('attention');
  if (attentionTimer) clearTimeout(attentionTimer);
  attentionTimer = setTimeout(() => dom.panel.classList.remove('attention'), 900);
}

function showIdError(message) {
  dom.idError.textContent = message;
  dom.idError.hidden = false;
  dom.idInput.setAttribute('aria-invalid', 'true');
}

function hideIdError() {
  dom.idError.textContent = '';
  dom.idError.hidden = true;
  dom.idInput.removeAttribute('aria-invalid');
}

// Viewport fitting helpers
function getLayoutMetrics() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const mobile = W <= 760;
  const panelRect = dom.panel.getBoundingClientRect();
  let outer;
  if (mobile) {
    const topMargin = state.inspectMode ? 148 : 112;
    const bottomMargin = H - panelRect.top + 16;
    outer = {
      left: 18,
      right: W - 18,
      top: topMargin,
      bottom: H - bottomMargin,
    };
  } else {
    const panelRight = Math.max(324, panelRect.right);
    outer = {
      left: panelRight + 28,
      right: W - 36,
      top: state.inspectMode ? 136 : 102,
      bottom: H - 82,
    };
  }
  outer.width = Math.max(80, outer.right - outer.left);
  outer.height = Math.max(80, outer.bottom - outer.top);

  const insetX = outer.width * 0.085;
  const insetTop = outer.height * (state.inspectMode ? 0.12 : 0.08);
  const insetBottom = outer.height * (state.inspectMode ? 0.14 : 0.08);
  const fit = {
    left: outer.left + insetX,
    right: outer.right - insetX,
    top: outer.top + insetTop,
    bottom: outer.bottom - insetBottom,
  };
  fit.cx = (fit.left + fit.right) / 2;
  fit.cy = (fit.top + fit.bottom) / 2;
  return { W, H, mobile, outer, fit };
}

let defaultOrbitPose = null;

const fieldFitSamples = (() => {
  const samples = [];
  for (const ribbon of ribbons) {
    for (const p of ribbon.points) samples.push(p.x, p.y, p.z);
  }
  return new Float64Array(samples);
})();

function computeDefaultOrbitPose() {
  const { W, H, fit } = getLayoutMetrics();
  const fov = perspectiveCamera.fov;
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const aspect = W / Math.max(1, H);

  const camZ = (aspect < 0.85 ? new THREE.Vector3(1.42, 1.25, 0.72) : new THREE.Vector3(1.15, 1.3, 1.15)).normalize();
  const camRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), camZ).normalize();
  const camUp = new THREE.Vector3().crossVectors(camZ, camRight).normalize();

  const nSamples = fieldFitSamples.length / 3;
  const centroid = new THREE.Vector3();
  for (let i = 0; i < fieldFitSamples.length; i += 3) {
    centroid.x += fieldFitSamples[i];
    centroid.y += fieldFitSamples[i + 1];
    centroid.z += fieldFitSamples[i + 2];
  }
  centroid.divideScalar(nSamples);

  const relX = new Float64Array(nSamples);
  const relY = new Float64Array(nSamples);
  const relZ = new Float64Array(nSamples);
  for (let i = 0; i < nSamples; i += 1) {
    const dx = fieldFitSamples[i * 3] - centroid.x;
    const dy = fieldFitSamples[i * 3 + 1] - centroid.y;
    const dz = fieldFitSamples[i * 3 + 2] - centroid.z;
    relX[i] = dx * camRight.x + dy * camRight.y + dz * camRight.z;
    relY[i] = dx * camUp.x + dy * camUp.y + dz * camUp.z;
    relZ[i] = dx * camZ.x + dy * camZ.y + dz * camZ.z;
  }

  const positionFor = (d) => {
    const halfHWorld = d * tanHalf;
    const worldPerPx = (2 * halfHWorld) / H;
    const dxPx = fit.cx - W / 2;
    const dyPx = (fit.cy + (aspect < 0.85 ? -26 : 0)) - H / 2;
    const shiftX = -dxPx * worldPerPx;
    const shiftY = dyPx * worldPerPx;
    const target = centroid
      .clone()
      .addScaledVector(camRight, shiftX)
      .addScaledVector(camUp, shiftY);
    const position = target.clone().addScaledVector(camZ, d);
    return { position, target };
  };

  const padPx = 12;
  const minPxX = fit.left + padPx;
  const maxPxX = fit.right - padPx;
  const minPxY = fit.top + padPx;
  const maxPxY = fit.bottom - padPx;

  const dxPxFit = fit.cx - W / 2;
  const dyPxFit = (fit.cy + (aspect < 0.85 ? -26 : 0)) - H / 2;
  const fitsAtDistance = (d) => {
    const worldPerPx = (2 * d * tanHalf) / H;
    const shiftX = -dxPxFit * worldPerPx;
    const shiftY = dyPxFit * worldPerPx;
    for (let i = 0; i < nSamples; i += 1) {
      const depth = d - relZ[i];
      if (depth <= 1) return false;
      const px = W / 2 + (((relX[i] - shiftX) / (depth * tanHalf * aspect)) * (W / 2));
      const py = H / 2 - (((relY[i] - shiftY) / (depth * tanHalf)) * (H / 2));
      if (px < minPxX || px > maxPxX || py < minPxY || py > maxPxY) return false;
    }
    return true;
  };

  let low = 5;
  let high = 180;
  for (let iter = 0; iter < 34; iter += 1) {
    const mid = (low + high) / 2;
    if (fitsAtDistance(mid)) high = mid;
    else low = mid;
  }
  const portraitT = THREE.MathUtils.clamp((1.05 - aspect) / (1.05 - 0.46), 0, 1);
  const distanceScale = THREE.MathUtils.lerp(1, 0.56, portraitT);
  const result = positionFor(high * distanceScale);
  return { position: result.position, target: result.target };
}

function setOrbitPose(position, target, zoom = 1) {
  const damping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  perspectiveCamera.position.copy(position);
  perspectiveCamera.up.set(0, 1, 0);
  perspectiveCamera.zoom = zoom;
  controls.target.copy(target);
  perspectiveCamera.updateProjectionMatrix();
  controls.update();
  controls.enableDamping = damping;
}

function applyDefaultOrbitCamera() {
  defaultOrbitPose = computeDefaultOrbitPose();
  setOrbitPose(defaultOrbitPose.position, defaultOrbitPose.target, 1);
  controls.maxDistance = Math.max(95, defaultOrbitPose.position.distanceTo(defaultOrbitPose.target) * 2.6);
  controls.saveState();
}

let savedOrbitState = null;
let inspectFrameInfo = null;

function computePolylineSideBasis(ribbon) {
  const pts = ribbon.points;
  const centroid = new THREE.Vector3();
  for (const p of pts) centroid.add(p);
  centroid.divideScalar(pts.length);

  const cov = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const p of pts) {
    const d = [p.x - centroid.x, p.y - centroid.y, p.z - centroid.z];
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 3; c += 1) cov[r][c] += d[r] * d[c];
    }
  }

  const applyCov = (v) => [
    cov[0][0] * v[0] + cov[0][1] * v[1] + cov[0][2] * v[2],
    cov[1][0] * v[0] + cov[1][1] * v[1] + cov[1][2] * v[2],
    cov[2][0] * v[0] + cov[2][1] * v[1] + cov[2][2] * v[2],
  ];

  const iterateEigen = (initial, orthogonalTo = null) => {
    let v = initial.slice();
    for (let iter = 0; iter < 48; iter += 1) {
      if (orthogonalTo) {
        const dot = v[0] * orthogonalTo[0] + v[1] * orthogonalTo[1] + v[2] * orthogonalTo[2];
        v[0] -= dot * orthogonalTo[0];
        v[1] -= dot * orthogonalTo[1];
        v[2] -= dot * orthogonalTo[2];
      }
      const next = applyCov(v);
      if (orthogonalTo) {
        const dot = next[0] * orthogonalTo[0] + next[1] * orthogonalTo[1] + next[2] * orthogonalTo[2];
        next[0] -= dot * orthogonalTo[0];
        next[1] -= dot * orthogonalTo[1];
        next[2] -= dot * orthogonalTo[2];
      }
      const len = Math.hypot(next[0], next[1], next[2]) || 1;
      v = [next[0] / len, next[1] / len, next[2] / len];
    }
    return new THREE.Vector3(v[0], v[1], v[2]).normalize();
  };

  const e1 = iterateEigen([1, 0.2, 0.3]);
  if (e1.x < -1e-6 || (Math.abs(e1.x) <= 1e-6 && e1.z < 0)) e1.negate();

  const e2 = iterateEigen([0.2, 1, 0.4], [e1.x, e1.y, e1.z]);
  e2.addScaledVector(e1, -e2.dot(e1)).normalize();
  if (e2.y < -1e-6 || (Math.abs(e2.y) <= 1e-6 && e2.z < 0)) e2.negate();

  const camRight = e1;
  const camUp = e2;
  const camZ = new THREE.Vector3().crossVectors(camRight, camUp).normalize();
  return { camRight, camUp, camZ };
}

function frameSelectedRibbonOrtho() {
  if (state.selectedId === null) return;
  const ribbon = ribbons[state.selectedId];
  const { W, H, outer, fit } = getLayoutMetrics();
  const { camRight, camUp, camZ } = computePolylineSideBasis(ribbon);

  const origin = ribbon.points[0];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const padWorld = ribbon.width * 0.85;

  for (const point of ribbon.points) {
    const relX = point.x - origin.x;
    const relY = point.y - origin.y;
    const relZ = point.z - origin.z;
    const px = relX * camRight.x + relY * camRight.y + relZ * camRight.z;
    const py = relX * camUp.x + relY * camUp.y + relZ * camUp.z;
    minX = Math.min(minX, px - padWorld);
    maxX = Math.max(maxX, px + padWorld);
    minY = Math.min(minY, py - padWorld);
    maxY = Math.max(maxY, py + padWorld);
  }

  const spanX = Math.max(0.5, maxX - minX);
  const spanY = Math.max(0.5, maxY - minY);
  const centerOffsetX = (minX + maxX) / 2;
  const centerOffsetY = (minY + maxY) / 2;
  const visualCenter = origin
    .clone()
    .addScaledVector(camRight, centerOffsetX)
    .addScaledVector(camUp, centerOffsetY);

  const fitW = Math.max(40, fit.right - fit.left);
  const fitH = Math.max(40, fit.bottom - fit.top);
  const worldPerPx = Math.max(spanX / fitW, spanY / fitH);

  const halfW = (W * worldPerPx) / 2;
  const halfH = (H * worldPerPx) / 2;
  const dxPx = fit.cx - W / 2;
  const dyPx = fit.cy - H / 2;

  const target = visualCenter
    .clone()
    .addScaledVector(camRight, -dxPx * worldPerPx)
    .addScaledVector(camUp, dyPx * worldPerPx);

  orthoCamera.left = -halfW;
  orthoCamera.right = halfW;
  orthoCamera.top = halfH;
  orthoCamera.bottom = -halfH;
  orthoCamera.near = 0.1;
  orthoCamera.far = 260;
  orthoCamera.up.copy(camUp);
  orthoCamera.position.copy(target).addScaledVector(camZ, 80);
  orthoCamera.lookAt(target);
  orthoCamera.updateProjectionMatrix();
  orthoCamera.updateMatrixWorld(true);

  inspectFrameInfo = { worldPerPx, camZ, camRight, camUp, target, visualCenter };

  dom.inspectFrame.style.left = `${outer.left.toFixed(1)}px`;
  dom.inspectFrame.style.top = `${outer.top.toFixed(1)}px`;
  dom.inspectFrame.style.width = `${outer.width.toFixed(1)}px`;
  dom.inspectFrame.style.height = `${outer.height.toFixed(1)}px`;

  const niceSteps = [0.25, 0.5, 1, 2, 5, 10, 20];
  const targetPx = Math.min(120, outer.width * 0.26);
  let bestStep = niceSteps[0];
  let bestDiff = Infinity;
  for (const step of niceSteps) {
    const px = step / worldPerPx;
    if (px < 28) continue;
    const diff = Math.abs(px - targetPx);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestStep = step;
    }
  }
  dom.rulerBar.style.width = `${(bestStep / worldPerPx).toFixed(1)}px`;
  dom.rulerLabel.textContent = `${bestStep} u`;
}

const DEFAULT_CONTROLS_HINT_HTML = dom.controlsHint.innerHTML;
const INSPECT_CONTROLS_HINT_HTML = [
  '<span><strong>Inspect Mode</strong> · isolated ribbon</span>',
  '<span class="hint-divider" aria-hidden="true"></span>',
  '<span>Orbit locked</span>',
  '<span class="hint-divider" aria-hidden="true"></span>',
  '<span><strong>I</strong> exit</span>',
].join('');

function enterInspectMode() {
  if (state.inspectMode) return true;
  if (state.selectedId === null) {
    showToast('Select a ribbon first to enter Inspect Mode.');
    flashInspectorAttention();
    return false;
  }

  savedOrbitState = {
    position: perspectiveCamera.position.clone(),
    target: controls.target.clone(),
    zoom: perspectiveCamera.zoom,
  };

  state.inspectMode = true;
  controls.enabled = false;
  activeCamera = orthoCamera;

  if (state.hoverId !== null && state.hoverId !== state.selectedId) {
    state.hoverId = null;
  }

  dom.inspectBanner.hidden = false;
  dom.inspectFrame.hidden = false;
  dom.controlsHint.innerHTML = INSPECT_CONTROLS_HINT_HTML;

  refreshVisuals();
  updateSelectionUI();
  frameSelectedRibbonOrtho();
  return true;
}

function exitInspectMode({ restoreCamera = true } = {}) {
  if (!state.inspectMode) return;
  state.inspectMode = false;
  activeCamera = perspectiveCamera;
  controls.enabled = true;

  dom.inspectBanner.hidden = true;
  dom.inspectFrame.hidden = true;
  dom.controlsHint.innerHTML = DEFAULT_CONTROLS_HINT_HTML;

  if (restoreCamera && savedOrbitState) {
    setOrbitPose(savedOrbitState.position, savedOrbitState.target, savedOrbitState.zoom);
  }

  refreshVisuals();
  updateSelectionUI();
}

function toggleInspectMode() {
  if (state.inspectMode) {
    exitInspectMode();
    return true;
  }
  return enterInspectMode();
}

function selectRibbon(id, { source = 'unknown' } = {}) {
  if (!Number.isInteger(id) || id < MIN_ID || id > MAX_ID) return false;
  state.selectedId = id;
  dom.idInput.value = String(id);
  hideIdError();
  dom.paletteSubtitle.textContent = 'Recolor the selected ribbon';
  dom.selectionCard.dataset.source = source;

  if (state.inspectMode) {
    if (state.hoverId !== null && state.hoverId !== id) state.hoverId = null;
    refreshVisuals();
    updateSelectionUI();
    frameSelectedRibbonOrtho();
  } else {
    refreshVisuals();
    updateSelectionUI();
  }
  return true;
}

function clearSelection({ fromBackground = false } = {}) {
  if (state.inspectMode) {
    exitInspectMode({ restoreCamera: true });
  }
  state.selectedId = null;
  dom.idInput.value = '';
  hideIdError();
  dom.paletteSubtitle.textContent = 'Recolor the selected ribbon';
  dom.selectionCard.dataset.source = fromBackground ? 'background' : 'programmatic';
  refreshVisuals();
  updateSelectionUI();
}

function submitIdInput() {
  const raw = dom.idInput.value.trim();
  if (raw === '') {
    showIdError(`Enter an integer ID between ${MIN_ID} and ${MAX_ID}.`);
    return false;
  }

  const value = Number(raw);
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    showIdError(`Invalid ID "${raw}". Enter a whole-number integer from ${MIN_ID} to ${MAX_ID}.`);
    return false;
  }

  if (value < MIN_ID || value > MAX_ID) {
    showIdError(`ID out of range: ${raw}. Choose an integer from ${MIN_ID} to ${MAX_ID}.`);
    return false;
  }

  return selectRibbon(value, { source: 'input' });
}

// Picking and hover
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const projTemp = new THREE.Vector3();
const viewTemp = new THREE.Vector3();

function projectToScreen(worldPoint) {
  viewTemp.copy(worldPoint).applyMatrix4(activeCamera.matrixWorldInverse);
  const depth = -viewTemp.z;
  projTemp.copy(worldPoint).project(activeCamera);
  return {
    x: (projTemp.x * 0.5 + 0.5) * window.innerWidth,
    y: (-projTemp.y * 0.5 + 0.5) * window.innerHeight,
    depth,
    visible: depth > 0 && projTemp.z >= -1 && projTemp.z <= 1,
  };
}

function distanceSqToSegment2D(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  let t = lenSq > 1e-8 ? ((px - ax) * abx + (py - ay) * aby) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * abx;
  const cy = ay + t * aby;
  const dx = px - cx;
  const dy = py - cy;
  return { distSq: dx * dx + dy * dy, depthT: t };
}

function pickRibbonAt(clientX, clientY, pointerType = 'mouse') {
  const rect = renderer.domElement.getBoundingClientRect();
  if (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  ) {
    return null;
  }

  pointerNdc.set(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  activeCamera.updateMatrixWorld();
  raycaster.setFromCamera(pointerNdc, activeCamera);

  const visibleMeshes = [];
  for (const ribbon of ribbons) {
    if (ribbon.group.visible) visibleMeshes.push(ribbon.mesh);
  }

  const hits = raycaster.intersectObjects(visibleMeshes, false);
  if (hits.length > 0) {
    return hits[0].object.userData.ribbonId;
  }

  // Forgiving screen-space polyline fallback for clicks just off a thin edge
  const maxRadius = pointerType === 'touch' ? 15 : 10;
  const maxRadiusSq = maxRadius * maxRadius;
  let best = null;

  for (const ribbon of ribbons) {
    if (!ribbon.group.visible) continue;
    const projected = ribbon.points.map((p) => projectToScreen(p));
    for (let j = 0; j < projected.length - 1; j += 1) {
      const a = projected[j];
      const b = projected[j + 1];
      if (!a.visible || !b.visible) continue;
      const { distSq, depthT } = distanceSqToSegment2D(clientX, clientY, a.x, a.y, b.x, b.y);
      if (distSq <= maxRadiusSq) {
        const depth = a.depth + (b.depth - a.depth) * depthT;
        const score = Math.sqrt(distSq) + depth * 0.002;
        if (!best || score < best.score) best = { id: ribbon.id, score };
      }
    }
  }

  return best ? best.id : null;
}

function setHover(id) {
  if (state.hoverId === id) {
    if (id !== null) positionHoverTooltip();
    return;
  }
  state.hoverId = id;
  refreshVisuals();
  positionHoverTooltip();
}

const pointerState = {
  inside: false,
  x: 0,
  y: 0,
  type: 'mouse',
  hoverDirty: false,
  down: null,
};

function positionHoverTooltip() {
  if (state.hoverId === null || !pointerState.inside) {
    dom.hoverTooltip.classList.remove('visible');
    return;
  }
  const tw = dom.hoverTooltip.offsetWidth || 100;
  const th = dom.hoverTooltip.offsetHeight || 28;
  let left = pointerState.x + 16;
  let top = pointerState.y + 16;
  if (left + tw > window.innerWidth - 8) left = pointerState.x - tw - 14;
  if (top + th > window.innerHeight - 8) top = pointerState.y - th - 14;
  left = Math.max(8, left);
  top = Math.max(8, top);
  dom.hoverTooltip.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
  dom.hoverTooltip.classList.add('visible');
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerState.down = {
    x: e.clientX,
    y: e.clientY,
    button: e.button,
    pointerId: e.pointerId,
  };
});

renderer.domElement.addEventListener('pointermove', (e) => {
  pointerState.inside = true;
  pointerState.x = e.clientX;
  pointerState.y = e.clientY;
  pointerState.type = e.pointerType || 'mouse';
  if (pointerState.down) {
    const moved = Math.hypot(e.clientX - pointerState.down.x, e.clientY - pointerState.down.y);
    if (moved > 7 && e.buttons !== 0) {
      if (state.hoverId !== null) setHover(null);
      return;
    }
  }
  pointerState.hoverDirty = true;
});

const lastPointerActivation = { time: -Infinity, x: 0, y: 0 };

function handleViewportActivation(clientX, clientY, pointerType = 'mouse') {
  const hitId = pickRibbonAt(clientX, clientY, pointerType);
  if (hitId !== null) {
    selectRibbon(hitId, { source: 'click' });
  } else {
    clearSelection({ fromBackground: true });
  }
  pointerState.x = clientX;
  pointerState.y = clientY;
  pointerState.hoverDirty = true;
}

renderer.domElement.addEventListener('pointerup', (e) => {
  const down = pointerState.down;
  pointerState.down = null;
  if (!down || down.pointerId !== e.pointerId || down.button !== 0 || e.button !== 0) return;
  const travel = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  if (travel > 7) return;

  lastPointerActivation.time = performance.now();
  lastPointerActivation.x = e.clientX;
  lastPointerActivation.y = e.clientY;
  handleViewportActivation(e.clientX, e.clientY, e.pointerType || 'mouse');
});

renderer.domElement.addEventListener('click', (e) => {
  if (!e.isTrusted && e.clientX === 0 && e.clientY === 0) return;
  const recentlyHandled =
    performance.now() - lastPointerActivation.time < 120 &&
    Math.hypot(e.clientX - lastPointerActivation.x, e.clientY - lastPointerActivation.y) < 4;
  if (recentlyHandled) return;
  handleViewportActivation(e.clientX, e.clientY, 'mouse');
});

renderer.domElement.addEventListener('pointerleave', () => {
  pointerState.inside = false;
  pointerState.down = null;
  setHover(null);
});

renderer.domElement.addEventListener('pointercancel', () => {
  pointerState.down = null;
  setHover(null);
});

// Control bindings
dom.idForm.addEventListener('submit', (e) => {
  e.preventDefault();
  submitIdInput();
});

dom.idInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    submitIdInput();
  }
});

dom.idInput.addEventListener('input', () => {
  if (!dom.idError.hidden) hideIdError();
});

for (const btn of dom.paletteButtons) {
  btn.addEventListener('click', () => {
    const colorName = btn.dataset.color;
    if (!PALETTE[colorName]) return;
    if (state.selectedId === null) {
      showToast('Select a ribbon to apply a palette color.');
      flashInspectorAttention();
      return;
    }
    state.colorOverrides.set(state.selectedId, colorName);
    const ribbon = ribbons[state.selectedId];
    syncRibbonMaterialColor(ribbon);
    refreshVisuals();
    updateSelectionUI();
    dom.paletteSubtitle.textContent = `${colorName} applied to ribbon ${ribbon.id}`;
  });
}

dom.clearColorsBtn.addEventListener('click', () => {
  state.colorOverrides.clear();
  for (const ribbon of ribbons) syncRibbonMaterialColor(ribbon);
  dom.paletteSubtitle.textContent = 'Default palette assignments restored';
  refreshVisuals();
  updateSelectionUI();
  showToast('Default palette colors restored for all ribbons.');
});

dom.resetCameraBtn.addEventListener('click', () => {
  resetCamera();
});

dom.inspectToggle.addEventListener('click', () => {
  toggleInspectMode();
});

function resetCamera() {
  if (state.inspectMode) {
    exitInspectMode({ restoreCamera: false });
  }
  applyDefaultOrbitCamera();
  state.userHasOrbited = false;
  refreshVisuals();
}

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;

  if (e.key === 'i' || e.key === 'I') {
    e.preventDefault();
    toggleInspectMode();
    return;
  }

  if (e.key === 'Escape') {
    if (state.inspectMode) {
      e.preventDefault();
      exitInspectMode();
    } else if (!dom.idError.hidden) {
      hideIdError();
      dom.idInput.blur();
    } else if (document.activeElement === dom.idInput) {
      dom.idInput.blur();
    } else if (state.selectedId !== null) {
      clearSelection();
    }
  }
});

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = Math.max(1, window.innerHeight);
  renderer.setSize(w, h);
  perspectiveCamera.aspect = w / h;
  perspectiveCamera.updateProjectionMatrix();

  defaultOrbitPose = computeDefaultOrbitPose();
  if (!state.inspectMode && !state.userHasOrbited) {
    setOrbitPose(defaultOrbitPose.position, defaultOrbitPose.target, 1);
  } else if (state.inspectMode) {
    frameSelectedRibbonOrtho();
  }
});

// Floating selection label and animation loop
const tagAnchor = new THREE.Vector3();

function updateSelectionTag() {
  if (state.selectedId === null || state.inspectMode || window.innerWidth <= 760) {
    dom.selectionTag.classList.remove('visible');
    return;
  }

  const ribbon = ribbons[state.selectedId];
  const box = ribbon.boundingBox;
  tagAnchor.set((box.min.x + box.max.x) / 2, box.max.y + 0.5, (box.min.z + box.max.z) / 2);
  const screen = projectToScreen(tagAnchor);
  if (!screen.visible) {
    dom.selectionTag.classList.remove('visible');
    return;
  }

  const panelRect = dom.panel.getBoundingClientRect();
  const topbarRect = dom.topbar.getBoundingClientRect();
  const underPanel =
    screen.x > panelRect.left - 60 &&
    screen.x < panelRect.right + 60 &&
    screen.y < panelRect.bottom + 30;
  const underTopbar = screen.y < topbarRect.bottom + 28;

  if (underPanel || underTopbar || screen.x < 20 || screen.x > window.innerWidth - 20) {
    dom.selectionTag.classList.remove('visible');
    return;
  }

  const colorName = getColorName(ribbon);
  dom.selectionTagText.textContent = `Ribbon ${ribbon.id} · ${colorName}`;
  dom.selectionTag.style.setProperty('--tag-color', PALETTE[colorName]);
  dom.selectionTag.style.transform = `translate(${screen.x.toFixed(1)}px, ${(screen.y - 8).toFixed(1)}px) translate(-50%, -100%)`;
  dom.selectionTag.classList.add('visible');
}

function animate() {
  requestAnimationFrame(animate);
  if (controls.enabled) controls.update();
  if (pointerState.hoverDirty && pointerState.inside) {
    pointerState.hoverDirty = false;
    const hitId = pickRibbonAt(pointerState.x, pointerState.y, pointerState.type);
    setHover(hitId);
  }
  updateSelectionTag();
  renderer.render(scene, activeCamera);
}

// Initial state and first frame
applyDefaultOrbitCamera();
updateSelectionUI();
refreshVisuals();
renderer.render(scene, activeCamera);
requestAnimationFrame(animate);

// Inspection / automation hooks (non-visual)
window.ribbonField = {
  THREE,
  scene,
  renderer,
  controls,
  perspectiveCamera,
  orthoCamera,
  get camera() {
    return activeCamera;
  },
  ribbonCount: RIBBON_COUNT,
  minId: MIN_ID,
  maxId: MAX_ID,
  palette: PALETTE,
  ribbons: ribbons.map((r) => ({
    id: r.id,
    mesh: r.mesh,
    group: r.group,
    points: r.points,
    polyline: r.polyline,
    polylineLength: r.polylineLength,
    length: r.polylineLength,
    defaultColor: r.defaultColorName,
    defaultColorName: r.defaultColorName,
    get color() {
      return PALETTE[r.colorName];
    },
    get colorName() {
      return r.colorName;
    },
  })),
  getState() {
    return {
      selectedId: state.selectedId,
      hoverId: state.hoverId,
      inspectMode: state.inspectMode,
      cameraType: activeCamera.isOrthographicCamera ? 'orthographic' : 'perspective',
      controlsEnabled: controls.enabled,
      colorOverrides: Object.fromEntries(state.colorOverrides),
      visibleRibbonIds: ribbons.filter((r) => r.group.visible).map((r) => r.id),
      colors: Object.fromEntries(ribbons.map((r) => [r.id, getColorName(r)])),
      lengths: Object.fromEntries(ribbons.map((r) => [r.id, r.polylineLength])),
    };
  },
  selectRibbon: (id) => selectRibbon(id, { source: 'api' }),
  clearSelection: () => clearSelection(),
  toggleInspectMode,
  enterInspectMode,
  exitInspectMode,
  resetCamera,
  projectRibbon(id, pointIndex = null) {
    const ribbon = ribbons[id];
    if (!ribbon) return null;
    const idx = pointIndex === null ? Math.floor(ribbon.points.length / 2) : pointIndex;
    const p = ribbon.points[Math.max(0, Math.min(ribbon.points.length - 1, idx))];
    return projectToScreen(p);
  },
  pickAt: (x, y) => pickRibbonAt(x, y),
};
