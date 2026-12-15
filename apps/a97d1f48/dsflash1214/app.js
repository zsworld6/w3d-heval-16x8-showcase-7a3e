import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const PALETTE = Object.freeze({
  amber: { hex: '#f4b64a', rgb: '244, 182, 74' },
  coral: { hex: '#ff7d73', rgb: '255, 125, 115' },
  sky: { hex: '#69bcff', rgb: '105, 188, 255' },
  lilac: { hex: '#b497ff', rgb: '180, 151, 255' },
  ice: { hex: '#90e7f4', rgb: '144, 231, 244' },
  mint: { hex: '#70e3bd', rgb: '112, 227, 189' },
});

const DEFAULT_COLOR_ASSIGNMENTS = [
  'amber',
  'coral',
  'sky',
  'lilac',
  'sky',
  'lilac',
  'mint',
  'amber',
  'mint',
  'ice',
  'coral',
  'ice',
];

const GRID_COLS = 4;
const GRID_ROWS = 3;
const RIBBON_COUNT = GRID_COLS * GRID_ROWS;
const POLYLINE_SEGMENTS = 88;
const CAMERA_FOV = 36;
const HOME_POSITION = new THREE.Vector3(10.2, 9.4, 14.2);
const HOME_TARGET = new THREE.Vector3(0, 1.55, 0);
const FORWARD_Z = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color(0xffffff);

const dom = {
  stage: document.getElementById('stage'),
  canvas: document.getElementById('scene-canvas'),
  ribbonCount: document.getElementById('ribbon-count'),
  resetCamera: document.getElementById('reset-camera'),
  viewModeLabel: document.getElementById('view-mode-label'),
  hoverReadout: document.getElementById('hover-readout'),
  hoverId: document.getElementById('hover-id'),
  hoverTooltip: document.getElementById('hover-tooltip'),
  hoverTooltipDot: document.getElementById('hover-tooltip-dot'),
  hoverTooltipId: document.getElementById('hover-tooltip-id'),
  selectionState: document.getElementById('selection-state'),
  selectionStateLabel: document.getElementById('selection-state-label'),
  selectionHero: document.getElementById('selection-hero'),
  selectedId: document.getElementById('selected-id'),
  selectedLength: document.getElementById('selected-length'),
  selectedColor: document.getElementById('selected-color'),
  selectedColorDot: document.getElementById('selected-color-dot'),
  selectionHint: document.getElementById('selection-hint'),
  idForm: document.getElementById('id-form'),
  idInput: document.getElementById('id-input'),
  inputWrap: document.getElementById('input-wrap'),
  idError: document.getElementById('id-error'),
  idRangeHint: document.getElementById('id-range-hint'),
  inspectToggle: document.getElementById('inspect-toggle'),
  inspectSubcopy: document.getElementById('inspect-subcopy'),
  paletteTarget: document.getElementById('palette-target'),
  paletteButtons: Array.from(document.querySelectorAll('.color-btn')),
  clearColors: document.getElementById('clear-colors'),
  toast: document.getElementById('toast'),
  liveAnnouncer: document.getElementById('live-announcer'),
};

const state = {
  selectedIndex: -1,
  hoverIndex: -1,
  inspectMode: false,
  activeCamera: null,
};

const viewport = {
  width: 0,
  height: 0,
  dpr: 0,
};

const ribbons = [];
const ribbonMeshes = [];
const activePointers = new Map();
let lastPointerX = 0;
let lastPointerY = 0;
let lastPointerInside = false;
let toastTimer = 0;
let shakeTimer = 0;

function mulberry32(seed) {
  let value = seed >>> 0;
  return function nextRandom() {
    value += 0x6d2b79f5;
    let result = Math.imul(value ^ (value >>> 15), 1 | value);
    result ^= result + Math.imul(result ^ (result >>> 7), 61 | result);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function padId(value) {
  return String(value).padStart(2, '0');
}

function createEnvironmentTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext('2d');

  const base = context.createLinearGradient(0, 0, 0, 256);
  base.addColorStop(0, '#172a46');
  base.addColorStop(0.46, '#0a1524');
  base.addColorStop(1, '#02050a');
  context.fillStyle = base;
  context.fillRect(0, 0, 512, 256);

  let glow = context.createRadialGradient(116, 66, 0, 116, 66, 118);
  glow.addColorStop(0, 'rgba(180, 218, 255, 0.95)');
  glow.addColorStop(0.32, 'rgba(96, 152, 228, 0.36)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, 512, 256);

  glow = context.createRadialGradient(402, 92, 0, 402, 92, 112);
  glow.addColorStop(0, 'rgba(255, 194, 124, 0.82)');
  glow.addColorStop(0.38, 'rgba(228, 127, 72, 0.2)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, 512, 256);

  glow = context.createRadialGradient(256, 270, 0, 256, 270, 180);
  glow.addColorStop(0, 'rgba(54, 102, 158, 0.28)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, 512, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const environmentTarget = pmrem.fromEquirectangular(texture);
  texture.dispose();
  pmrem.dispose();

  scene.userData.environmentTarget = environmentTarget;
  return environmentTarget.texture;
}

function createFloorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');

  const gradient = context.createRadialGradient(256, 256, 10, 256, 256, 256);
  gradient.addColorStop(0, '#1d324f');
  gradient.addColorStop(0.34, '#111f34');
  gradient.addColorStop(0.7, '#080f1a');
  gradient.addColorStop(1, '#05080e');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 512, 512);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function addDust() {
  const random = mulberry32(0xc0ffee);
  const count = 120;
  const positions = new Float32Array(count * 3);

  for (let index = 0; index < count; index += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 2.2 + random() * 11.5;
    positions[index * 3] = Math.cos(angle) * radius;
    positions[index * 3 + 1] = 0.3 + random() * 6.4;
    positions[index * 3 + 2] = Math.sin(angle) * radius * 0.75;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const material = new THREE.PointsMaterial({
    color: 0x9cc5f2,
    size: 0.048,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
}

function createRibbonDescriptors() {
  const random = mulberry32(0x7c31a55);
  const columnX = [-4.8, -1.6, 1.6, 4.8];
  const rowZ = [-3.1, 0, 3.1];
  const descriptors = [];

  for (let row = 0; row < GRID_ROWS; row += 1) {
    for (let column = 0; column < GRID_COLS; column += 1) {
      const index = row * GRID_COLS + column;
      const jitterX = (random() - 0.5) * 0.22;
      const jitterZ = (random() - 0.5) * 0.24;
      const flowSign = (column + row) % 2 === 0 ? 1 : -1;

      descriptors.push({
        index,
        id: padId(index + 1),
        defaultColorName: DEFAULT_COLOR_ASSIGNMENTS[index % DEFAULT_COLOR_ASSIGNMENTS.length],
        centerX: columnX[column] + jitterX,
        centerZ: rowZ[row] + jitterZ,
        height: 2.72 + random() * 0.92,
        drift: flowSign * (0.2 + random() * 0.17),
        waveX: 0.34 + random() * 0.16,
        waveZ: 0.3 + random() * 0.24,
        phase: random() * Math.PI * 2,
        phaseZ: random() * Math.PI * 2,
        width: 0.98 + random() * 0.26,
        twistAmp: 0.58 + random() * 0.34,
        twistPhase: random() * Math.PI * 2,
        bank: (random() - 0.5) * 0.22,
      });
    }
  }

  return descriptors;
}

function sampleRibbonCenterline(descriptor) {
  const controlPoints = [];
  const controlCount = 8;

  for (let pointIndex = 0; pointIndex < controlCount; pointIndex += 1) {
    const t = pointIndex / (controlCount - 1);
    const x =
      descriptor.centerX +
      descriptor.drift * (2 * t - 1) +
      descriptor.waveX * Math.sin(t * Math.PI * 1.55 + descriptor.phase) * (0.55 + 0.45 * t);
    const y = 0.07 + descriptor.height * Math.pow(t, 0.94);
    const z =
      descriptor.centerZ +
      descriptor.waveZ * Math.sin(t * Math.PI * 1.42 + descriptor.phaseZ) * (0.45 + 0.55 * t);

    controlPoints.push(new THREE.Vector3(x, y, z));
  }

  const curve = new THREE.CatmullRomCurve3(controlPoints, false, 'centripetal');
  const points = curve.getSpacedPoints(POLYLINE_SEGMENTS);
  let length = 0;

  for (let index = 1; index < points.length; index += 1) {
    length += points[index].distanceTo(points[index - 1]);
  }

  return { points, length };
}

function buildRibbonFrames(points, descriptor) {
  const frames = [];
  let previousWidthDirection = null;

  for (let index = 0; index < points.length; index += 1) {
    const t = index / (points.length - 1);
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const tangent = new THREE.Vector3().subVectors(next, previous).normalize();

    const widthDirection0 = new THREE.Vector3().crossVectors(tangent, FORWARD_Z);
    if (widthDirection0.lengthSq() < 1e-5) {
      widthDirection0.set(1, 0, 0);
    }
    widthDirection0.normalize();

    if (previousWidthDirection && widthDirection0.dot(previousWidthDirection) < 0) {
      widthDirection0.negate();
    }
    previousWidthDirection = widthDirection0.clone();

    const normal0 = new THREE.Vector3().crossVectors(widthDirection0, tangent).normalize();
    const envelope = 0.24 + 0.76 * Math.sin(Math.PI * t);
    const twist =
      descriptor.bank +
      descriptor.twistAmp * Math.sin(t * Math.PI * 2.25 + descriptor.twistPhase) * envelope;

    const widthDirection = new THREE.Vector3()
      .copy(widthDirection0)
      .multiplyScalar(Math.cos(twist))
      .addScaledVector(normal0, Math.sin(twist))
      .normalize();

    const surfaceNormal = new THREE.Vector3().crossVectors(widthDirection, tangent).normalize();
    const taper = 0.26 + 0.74 * Math.pow(Math.sin(Math.PI * t), 0.55);

    frames.push({
      widthDirection,
      surfaceNormal,
      halfWidth: descriptor.width * 0.5 * taper,
    });
  }

  return frames;
}

function buildStripGeometry(points, frames, acrossValues, includeAcrossAttribute = false) {
  const segments = points.length - 1;
  const columns = acrossValues.length;
  const vertexCount = points.length * columns;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const acrossAttribute = includeAcrossAttribute ? new Float32Array(vertexCount) : null;
  const point = new THREE.Vector3();
  let positionPointer = 0;
  let uvPointer = 0;
  let acrossPointer = 0;

  for (let index = 0; index < points.length; index += 1) {
    const center = points[index];
    const frame = frames[index];

    for (let acrossIndex = 0; acrossIndex < columns; acrossIndex += 1) {
      const across = acrossValues[acrossIndex];
      point.copy(center).addScaledVector(frame.widthDirection, frame.halfWidth * across);

      positions[positionPointer] = point.x;
      positions[positionPointer + 1] = point.y;
      positions[positionPointer + 2] = point.z;
      positionPointer += 3;

      uvs[uvPointer] = index / segments;
      uvs[uvPointer + 1] = (across + 1) / 2;
      uvPointer += 2;

      if (acrossAttribute) {
        acrossAttribute[acrossPointer] = across;
        acrossPointer += 1;
      }
    }
  }

  const indices = [];
  for (let index = 0; index < segments; index += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      const a = index * columns + column;
      const b = (index + 1) * columns + column;
      const c = (index + 1) * columns + column + 1;
      const d = index * columns + column + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (acrossAttribute) {
    geometry.setAttribute('aAcross', new THREE.BufferAttribute(acrossAttribute, 1));
  }
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return geometry;
}

function buildEdgeGeometry(points, frames) {
  const segments = points.length - 1;
  const positions = new Float32Array(segments * 4 * 3);
  const point = new THREE.Vector3();
  let pointer = 0;

  for (let index = 0; index < segments; index += 1) {
    for (const side of [-1, 1]) {
      for (const pointIndex of [index, index + 1]) {
        const frame = frames[pointIndex];
        point
          .copy(points[pointIndex])
          .addScaledVector(frame.widthDirection, frame.halfWidth * side)
          .addScaledVector(frame.surfaceNormal, 0.004);

        positions[pointer] = point.x;
        positions[pointer + 1] = point.y;
        positions[pointer + 2] = point.z;
        pointer += 3;
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return geometry;
}

function createHaloMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: color.clone().lerp(WHITE, 0.22) },
      uOpacity: { value: 0 },
    },
    vertexShader: `
      attribute float aAcross;
      varying float vAcross;

      void main() {
        vAcross = aAcross;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAcross;

      void main() {
        float distanceFromCenter = abs(vAcross);
        if (distanceFromCenter < 0.995) discard;

        float glow = 1.0 - smoothstep(1.0, 1.36, distanceFromCenter);
        glow = pow(glow, 1.45);
        float alpha = glow * uOpacity;

        gl_FragColor = vec4(uColor * (0.92 + 0.28 * glow), alpha);

        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function applyColorToRibbon(ribbon, colorName) {
  const palette = PALETTE[colorName];
  if (!palette) {
    return;
  }

  const color = new THREE.Color(palette.hex);
  ribbon.colorName = colorName;
  ribbon.baseMaterial.color.copy(color);
  ribbon.baseMaterial.emissive.copy(color);
  ribbon.haloMaterial.uniforms.uColor.value.copy(color).lerp(WHITE, 0.22);
  ribbon.ringMaterial.color.copy(color);
  ribbon.edgeMaterial.color.copy(color).lerp(WHITE, 0.76);
}

function createRibbon(descriptor) {
  const { points, length } = sampleRibbonCenterline(descriptor);
  const frames = buildRibbonFrames(points, descriptor);

  const baseGeometry = buildStripGeometry(points, frames, [-1, 1]);
  const haloGeometry = buildStripGeometry(points, frames, [-1.36, -1, 1, 1.36], true);
  const edgeGeometry = buildEdgeGeometry(points, frames);

  const initialColorName = descriptor.defaultColorName;
  const initialColor = new THREE.Color(PALETTE[initialColorName].hex);

  const baseMaterial = new THREE.MeshPhysicalMaterial({
    color: initialColor.clone(),
    emissive: initialColor.clone(),
    emissiveIntensity: 0.035,
    roughness: 0.36,
    metalness: 0.18,
    clearcoat: 0.34,
    clearcoatRoughness: 0.28,
    envMapIntensity: 0.82,
    side: THREE.DoubleSide,
  });

  const haloMaterial = createHaloMaterial(initialColor);
  const edgeMaterial = new THREE.LineBasicMaterial({
    color: initialColor.clone().lerp(WHITE, 0.76),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const baseMesh = new THREE.Mesh(baseGeometry, baseMaterial);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  baseMesh.userData.ribbonIndex = descriptor.index;
  baseMesh.renderOrder = 0;

  const haloMesh = new THREE.Mesh(haloGeometry, haloMaterial);
  haloMesh.visible = false;
  haloMesh.renderOrder = 2;

  const edgeLine = new THREE.LineSegments(edgeGeometry, edgeMaterial);
  edgeLine.visible = false;
  edgeLine.renderOrder = 3;

  const basePoint = points[0];
  const ringGeometry = new THREE.RingGeometry(0.35, 0.39, 44);
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: initialColor.clone(),
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const baseRing = new THREE.Mesh(ringGeometry, ringMaterial);
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.set(basePoint.x, 0.015, basePoint.z);
  baseRing.renderOrder = 1;

  const group = new THREE.Group();
  group.add(baseMesh, haloMesh, edgeLine, baseRing);
  scene.add(group);

  const ribbon = {
    index: descriptor.index,
    id: descriptor.id,
    defaultColorName: initialColorName,
    colorName: initialColorName,
    length,
    group,
    baseGeometry,
    baseMesh,
    baseMaterial,
    haloMesh,
    haloMaterial,
    edgeLine,
    edgeMaterial,
    ringMaterial,
    current: { halo: 0, line: 0, emissive: 0.035, ring: 0.24 },
    targets: { halo: 0, line: 0, emissive: 0.035, ring: 0.24 },
  };

  ribbons.push(ribbon);
  ribbonMeshes.push(baseMesh);
  return ribbon;
}

function updateRibbonTargets() {
  for (const ribbon of ribbons) {
    const selected = ribbon.index === state.selectedIndex;
    const hovered = ribbon.index === state.hoverIndex;

    ribbon.group.visible = !state.inspectMode || selected;

    let halo = 0;
    let line = 0;
    let emissive = 0.032;
    let ring = 0.24;

    if (selected) {
      halo = state.inspectMode ? 0.78 : 0.68;
      line = state.inspectMode ? 0.9 : 0.82;
      emissive = 0.25;
      ring = 0.66;
    } else if (hovered && !state.inspectMode) {
      halo = 0.42;
      line = 0.38;
      emissive = 0.13;
      ring = 0.46;
    }

    ribbon.targets.halo = halo;
    ribbon.targets.line = line;
    ribbon.targets.emissive = emissive;
    ribbon.targets.ring = ring;
  }
}

function syncSelectionUI() {
  const ribbon = state.selectedIndex >= 0 ? ribbons[state.selectedIndex] : null;
  const isInspect = state.inspectMode && Boolean(ribbon);
  const palette = ribbon ? PALETTE[ribbon.colorName] : null;

  dom.selectedId.textContent = ribbon ? ribbon.id : '--';
  dom.selectedLength.textContent = ribbon ? `${ribbon.length.toFixed(2)} u` : '—';
  dom.selectedColor.textContent = ribbon ? ribbon.colorName : '—';
  dom.selectedColorDot.style.background = palette ? palette.hex : '';
  dom.selectedColorDot.style.boxShadow = palette ? `0 0 10px rgba(${palette.rgb}, 0.6)` : '';
  dom.selectionHero.classList.toggle('is-empty', !ribbon);

  dom.selectionStateLabel.textContent = isInspect ? 'Isolated' : ribbon ? 'Selected' : 'No selection';
  dom.selectionState.classList.toggle('is-selected', Boolean(ribbon) && !isInspect);
  dom.selectionState.classList.toggle('is-inspect', isInspect);

  dom.selectionHint.textContent = isInspect
    ? 'Isolated in side orthographic view. Press I to exit.'
    : ribbon
      ? 'Active selection · click empty space to clear.'
      : 'Click a ribbon in the field or enter an ID below.';

  dom.paletteTarget.textContent = ribbon ? `#${ribbon.id}` : 'No selection';
  dom.inspectToggle.disabled = !ribbon;
  dom.inspectToggle.setAttribute('aria-checked', String(isInspect));
  dom.inspectToggle.classList.toggle('is-active', isInspect);
  dom.inspectSubcopy.textContent = isInspect ? 'Restore field & orbit' : 'Isolate & side view';

  dom.viewModeLabel.textContent = isInspect ? 'Orthographic · Side View' : 'Perspective · Orbit';
  dom.stage.classList.toggle('is-inspect', isInspect);

  for (const button of dom.paletteButtons) {
    const colorName = button.dataset.color;
    const active = Boolean(ribbon) && ribbon.colorName === colorName;
    button.disabled = !ribbon;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
}

function syncHoverUI() {
  const ribbon = state.hoverIndex >= 0 ? ribbons[state.hoverIndex] : null;
  dom.hoverReadout.classList.toggle('is-hovering', Boolean(ribbon));
  dom.hoverId.textContent = ribbon ? `#${ribbon.id}` : '—';

  if (ribbon) {
    const palette = PALETTE[ribbon.colorName];
    dom.hoverTooltipId.textContent = `#${ribbon.id}`;
    dom.hoverTooltip.style.setProperty('--tooltip-color', palette.hex);
    dom.hoverTooltipDot.style.background = palette.hex;
    dom.hoverTooltip.classList.add('is-visible');
  } else {
    dom.hoverTooltip.classList.remove('is-visible');
    dom.hoverTooltip.style.transform = 'translate3d(-999px, -999px, 0)';
    dom.hoverTooltipId.textContent = '#—';
  }
}

function positionHoverTooltip(clientX, clientY) {
  if (window.innerWidth <= 820) {
    return;
  }

  const tooltipWidth = dom.hoverTooltip.offsetWidth || 86;
  const offset = 16;
  let left = clientX + offset;
  let top = clientY - 14;

  if (left + tooltipWidth > window.innerWidth - 10) {
    left = clientX - tooltipWidth - offset;
  }
  top = Math.max(10, Math.min(top, window.innerHeight - 42));

  dom.hoverTooltip.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
}

function updateCanvasCursor() {
  let isDragging = false;
  for (const pointer of activePointers.values()) {
    if (pointer.moved) {
      isDragging = true;
      break;
    }
  }
  dom.canvas.classList.toggle('is-dragging', isDragging);
  dom.canvas.classList.toggle('is-pointer', !isDragging && state.hoverIndex >= 0);
}

function setHover(index, clientX = lastPointerX, clientY = lastPointerY) {
  if (index < 0) {
    clearHover();
    return;
  }

  const changed = state.hoverIndex !== index;
  state.hoverIndex = index;

  if (changed) {
    updateRibbonTargets();
    syncHoverUI();
    updateCanvasCursor();
  }

  positionHoverTooltip(clientX, clientY);
}

function clearHover() {
  if (state.hoverIndex !== -1) {
    state.hoverIndex = -1;
    updateRibbonTargets();
  }
  syncHoverUI();
  updateCanvasCursor();
}

function clearIdError() {
  dom.idForm.classList.remove('has-error');
  dom.idInput.removeAttribute('aria-invalid');
  dom.idError.textContent = '';
  dom.idError.classList.remove('is-visible');
  dom.inputWrap.classList.remove('is-shaking');
}

function showIdError(message, animate = false) {
  dom.idForm.classList.add('has-error');
  dom.idInput.setAttribute('aria-invalid', 'true');
  dom.idError.textContent = message;
  dom.idError.classList.add('is-visible');

  if (animate) {
    dom.inputWrap.classList.remove('is-shaking');
    void dom.inputWrap.offsetWidth;
    dom.inputWrap.classList.add('is-shaking');
    window.clearTimeout(shakeTimer);
    shakeTimer = window.setTimeout(() => dom.inputWrap.classList.remove('is-shaking'), 300);
  }
}

function validateRibbonId(rawValue) {
  const value = String(rawValue).trim();
  if (value === '') {
    return { ok: false, message: 'Enter a ribbon ID.' };
  }

  if (!/^\d+$/.test(value)) {
    return { ok: false, message: `Use a whole number from 01 to ${padId(ribbons.length)}.` };
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > ribbons.length) {
    return {
      ok: false,
      message: `No ribbon with ID ${value}. Valid IDs: 01–${padId(ribbons.length)}.`,
    };
  }

  return { ok: true, index: parsed - 1 };
}

function announce(message) {
  dom.liveAnnouncer.textContent = '';
  window.setTimeout(() => {
    dom.liveAnnouncer.textContent = message;
  }, 20);
}

function showToast(message) {
  dom.toast.textContent = message;
  dom.toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    dom.toast.classList.remove('is-visible');
  }, 1900);
}

function selectRibbon(index, options = {}) {
  const { source = 'canvas' } = options;
  if (!Number.isInteger(index) || index < 0 || index >= ribbons.length) {
    return;
  }

  state.selectedIndex = index;
  updateRibbonTargets();

  if (state.inspectMode) {
    frameInspectCamera(ribbons[index]);
  }

  dom.idInput.value = ribbons[index].id;
  clearIdError();
  syncSelectionUI();

  const selected = ribbons[index];
  announce(
    `Ribbon ${selected.id} selected. Polyline length ${selected.length.toFixed(2)} units. Color ${selected.colorName}.`,
  );

  if (source === 'input') {
    dom.idInput.blur();
  }
}

function clearSelection() {
  const hadSelection = state.selectedIndex >= 0 || state.inspectMode;

  state.selectedIndex = -1;
  if (state.inspectMode) {
    exitInspectMode({ silent: true });
  }

  updateRibbonTargets();
  dom.idInput.value = '';
  clearIdError();
  syncSelectionUI();

  if (hadSelection) {
    announce('Selection cleared.');
  }
}

function frameInspectCamera(ribbon) {
  const boundingBox = ribbon.baseGeometry.boundingBox;
  if (!boundingBox) {
    return;
  }

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  boundingBox.getCenter(center);
  boundingBox.getSize(size);

  const rect = dom.stage.getBoundingClientRect();
  const aspect = Math.max(rect.width / Math.max(rect.height, 1), 0.2);
  const framedHeight = Math.max(size.y, size.x / aspect) * 1.38;
  const framedWidth = framedHeight * aspect;

  orthoCamera.left = -framedWidth / 2;
  orthoCamera.right = framedWidth / 2;
  orthoCamera.top = framedHeight / 2;
  orthoCamera.bottom = -framedHeight / 2;
  orthoCamera.near = 0.1;
  orthoCamera.far = 120;
  orthoCamera.position.set(center.x, center.y, boundingBox.max.z + 16);
  orthoCamera.up.copy(UP);
  orthoCamera.lookAt(center.x, center.y, center.z);
  orthoCamera.updateProjectionMatrix();
  orthoCamera.updateMatrixWorld(true);
}

function enterInspectMode() {
  if (state.selectedIndex < 0 || state.inspectMode) {
    return;
  }

  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = true;
  controls.enabled = false;

  state.inspectMode = true;
  state.activeCamera = orthoCamera;
  clearHover();
  updateRibbonTargets();
  frameInspectCamera(ribbons[state.selectedIndex]);
  syncSelectionUI();

  announce(`Inspect mode enabled. Ribbon ${ribbons[state.selectedIndex].id} isolated in side orthographic view.`);
}

function exitInspectMode(options = {}) {
  const { silent = false } = options;
  if (!state.inspectMode) {
    return;
  }

  state.inspectMode = false;
  state.activeCamera = perspectiveCamera;
  controls.enabled = true;
  clearHover();
  updateRibbonTargets();
  controls.update();
  syncSelectionUI();

  if (!silent) {
    announce('Inspect mode off. All ribbons and the orbit camera restored.');
  }
}

function toggleInspectMode() {
  if (state.selectedIndex < 0) {
    return;
  }

  if (state.inspectMode) {
    exitInspectMode();
  } else {
    enterInspectMode();
  }
}

function resetCamera() {
  if (state.inspectMode) {
    exitInspectMode({ silent: true });
  }

  state.activeCamera = perspectiveCamera;
  controls.enabled = true;
  controls.enableDamping = false;
  controls.reset();
  perspectiveCamera.position.copy(HOME_POSITION);
  controls.target.copy(HOME_TARGET);
  perspectiveCamera.zoom = 1;
  perspectiveCamera.updateProjectionMatrix();
  controls.enableDamping = true;
  controls.update();
  controls.saveState();

  syncSelectionUI();
  showToast('Camera reset to default oblique view');
  announce('Camera reset to default oblique view.');
}

function getRibbonAtClientPoint(clientX, clientY) {
  const rect = dom.canvas.getBoundingClientRect();
  if (
    rect.width <= 0 ||
    rect.height <= 0 ||
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  ) {
    return -1;
  }

  const normalizedX = ((clientX - rect.left) / rect.width) * 2 - 1;
  const normalizedY = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNdc.set(normalizedX, normalizedY), state.activeCamera);

  const candidates =
    state.inspectMode && state.selectedIndex >= 0
      ? [ribbons[state.selectedIndex].baseMesh]
      : ribbonMeshes;

  const intersections = raycaster.intersectObjects(candidates, false);
  if (intersections.length === 0) {
    return -1;
  }

  return intersections[0].object.userData.ribbonIndex;
}

function updateHoverAt(clientX, clientY) {
  const index = getRibbonAtClientPoint(clientX, clientY);
  setHover(index, clientX, clientY);
}

function handleCanvasTap(clientX, clientY) {
  const index = getRibbonAtClientPoint(clientX, clientY);
  if (index >= 0) {
    selectRibbon(index, { source: 'canvas' });
  } else {
    setHover(-1);
    clearSelection();
  }
}

function isPointInsideCanvas(clientX, clientY) {
  const rect = dom.canvas.getBoundingClientRect();
  return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
}

function handlePointerDown(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) {
    return;
  }

  if (event.pointerType === 'touch') {
    lastPointerInside = false;
    clearHover();
  }

  activePointers.set(event.pointerId, {
    x: event.clientX,
    y: event.clientY,
    moved: false,
    pointerType: event.pointerType,
  });

  if (activePointers.size > 1) {
    for (const pointer of activePointers.values()) {
      pointer.moved = true;
    }
  }
}

function handlePointerMove(event) {
  if (event.pointerType !== 'touch') {
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    lastPointerInside = true;
  }

  const pointer = activePointers.get(event.pointerId);
  if (pointer) {
    const distance = Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y);
    const threshold = event.pointerType === 'touch' ? 8 : 4;

    if (!pointer.moved && distance > threshold) {
      for (const activePointer of activePointers.values()) {
        activePointer.moved = true;
      }
      if (event.pointerType !== 'touch') {
        clearHover();
      }
    }
    updateCanvasCursor();
    return;
  }

  if (event.pointerType !== 'touch') {
    updateHoverAt(event.clientX, event.clientY);
  }
}

function finishPointer(event, cancelled = false) {
  const pointer = activePointers.get(event.pointerId);
  activePointers.delete(event.pointerId);

  if (activePointers.size === 0) {
    if (!cancelled && pointer && !pointer.moved && isPointInsideCanvas(event.clientX, event.clientY)) {
      handleCanvasTap(event.clientX, event.clientY);
    } else if (!cancelled && event.pointerType !== 'touch' && isPointInsideCanvas(event.clientX, event.clientY)) {
      updateHoverAt(event.clientX, event.clientY);
    } else {
      clearHover();
    }
    if (event.pointerType === 'touch') {
      lastPointerInside = false;
      clearHover();
    }
    updateCanvasCursor();
  }
}

function handlePointerLeave(event) {
  if (event.pointerType === 'touch') {
    return;
  }

  lastPointerInside = false;
  if (activePointers.size === 0) {
    clearHover();
  }
}

function handleKeyDown(event) {
  if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
    return;
  }

  if (event.key.toLowerCase() !== 'i') {
    return;
  }

  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.closest('input, textarea, select, [contenteditable="true"]') || target.isContentEditable)
  ) {
    return;
  }

  if (state.selectedIndex < 0) {
    return;
  }

  event.preventDefault();
  toggleInspectMode();
}

function resizeScene() {
  const rect = dom.stage.getBoundingClientRect();
  const width = Math.max(1, Math.floor(rect.width));
  const height = Math.max(1, Math.floor(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (width === viewport.width && height === viewport.height && dpr === viewport.dpr) {
    return;
  }

  viewport.width = width;
  viewport.height = height;
  viewport.dpr = dpr;

  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  perspectiveCamera.aspect = width / height;
  perspectiveCamera.updateProjectionMatrix();

  if (state.inspectMode && state.selectedIndex >= 0) {
    frameInspectCamera(ribbons[state.selectedIndex]);
  }
}

function bindEvents() {
  dom.canvas.addEventListener('pointerdown', handlePointerDown);
  dom.canvas.addEventListener('pointermove', handlePointerMove);
  dom.canvas.addEventListener('pointerleave', handlePointerLeave);
  window.addEventListener('pointerup', (event) => finishPointer(event, false));
  window.addEventListener('pointercancel', (event) => finishPointer(event, true));

  controls.addEventListener('change', () => {
    if (!state.inspectMode && activePointers.size === 0 && lastPointerInside) {
      updateHoverAt(lastPointerX, lastPointerY);
    }
  });

  dom.idForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = validateRibbonId(dom.idInput.value);
    if (!result.ok) {
      showIdError(result.message, true);
      return;
    }
    clearIdError();
    selectRibbon(result.index, { source: 'input' });
  });

  dom.idInput.addEventListener('input', () => {
    const value = dom.idInput.value.trim();
    if (value === '') {
      clearIdError();
      return;
    }

    const result = validateRibbonId(value);
    if (result.ok) {
      clearIdError();
    } else {
      showIdError(result.message, false);
    }
  });

  for (const button of dom.paletteButtons) {
    const colorName = button.dataset.color;
    const palette = PALETTE[colorName];
    if (!palette) {
      continue;
    }

    button.style.setProperty('--swatch', palette.hex);
    button.style.setProperty('--swatch-rgb', palette.rgb);

    button.addEventListener('click', () => {
      if (state.selectedIndex < 0) {
        return;
      }

      const ribbon = ribbons[state.selectedIndex];
      if (ribbon.colorName === colorName) {
        return;
      }

      applyColorToRibbon(ribbon, colorName);
      syncSelectionUI();
      if (state.hoverIndex === ribbon.index) {
        syncHoverUI();
      }
      announce(`Ribbon ${ribbon.id} recolored ${colorName}.`);
    });
  }

  dom.clearColors.addEventListener('click', () => {
    for (const ribbon of ribbons) {
      applyColorToRibbon(ribbon, ribbon.defaultColorName);
    }
    syncSelectionUI();
    syncHoverUI();
    showToast('Default palette assignments restored');
    announce('All colors restored to their default palette assignments.');
  });

  dom.inspectToggle.addEventListener('click', toggleInspectMode);
  dom.resetCamera.addEventListener('click', resetCamera);
  window.addEventListener('keydown', handleKeyDown);
}

const renderer = new THREE.WebGLRenderer({
  canvas: dom.canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#070c14');
scene.fog = new THREE.FogExp2('#070c14', 0.0185);
scene.environment = createEnvironmentTexture();

const perspectiveCamera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 140);
perspectiveCamera.position.copy(HOME_POSITION);
const orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 140);
state.activeCamera = perspectiveCamera;

const controls = new OrbitControls(perspectiveCamera, dom.canvas);
controls.target.copy(HOME_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.rotateSpeed = 0.62;
controls.zoomSpeed = 0.86;
controls.panSpeed = 0.7;
controls.minDistance = 8.5;
controls.maxDistance = 34;
controls.minPolarAngle = 0.26;
controls.maxPolarAngle = Math.PI * 0.485;
controls.screenSpacePanning = true;
controls.update();
controls.saveState();

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();

const hemisphereLight = new THREE.HemisphereLight(0xb8d4ff, 0x080b12, 1.25);
scene.add(hemisphereLight);

const keyLight = new THREE.DirectionalLight(0xfff0dd, 2.6);
keyLight.position.set(-7.5, 13, 9.5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.left = -11.5;
keyLight.shadow.camera.right = 11.5;
keyLight.shadow.camera.top = 11.5;
keyLight.shadow.camera.bottom = -11.5;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 40;
keyLight.shadow.bias = -0.0004;
keyLight.shadow.normalBias = 0.024;
keyLight.shadow.radius = 2.5;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x679fff, 2.05);
rimLight.position.set(11, 6.5, -9);
scene.add(rimLight);

const frontFill = new THREE.DirectionalLight(0xffb383, 0.75);
frontFill.position.set(1, 4, 10);
scene.add(frontFill);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(70, 70),
  new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: createFloorTexture(),
    roughness: 0.9,
    metalness: 0.12,
    envMapIntensity: 0.35,
  }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.016;
floor.receiveShadow = true;
scene.add(floor);

const grid = new THREE.GridHelper(48, 48, 0x405f84, 0x1b2b3f);
grid.position.y = 0.002;
grid.material.transparent = true;
grid.material.opacity = 0.42;
grid.material.depthWrite = false;
scene.add(grid);

const fieldBoundary = new THREE.Mesh(
  new THREE.RingGeometry(8.22, 8.26, 128),
  new THREE.MeshBasicMaterial({
    color: 0x6f9dd1,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  }),
);
fieldBoundary.rotation.x = -Math.PI / 2;
fieldBoundary.position.y = 0.006;
scene.add(fieldBoundary);

addDust();
for (const descriptor of createRibbonDescriptors()) {
  createRibbon(descriptor);
}

dom.ribbonCount.textContent = String(RIBBON_COUNT);
dom.idRangeHint.textContent = `01–${padId(RIBBON_COUNT)}`;

updateRibbonTargets();
syncSelectionUI();
syncHoverUI();
bindEvents();

const resizeObserver = new ResizeObserver(resizeScene);
resizeObserver.observe(dom.stage);
window.addEventListener('resize', resizeScene, { passive: true });
resizeScene();

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  const ease = 1 - Math.exp(-delta * 14);

  for (const ribbon of ribbons) {
    ribbon.current.halo += (ribbon.targets.halo - ribbon.current.halo) * ease;
    ribbon.current.line += (ribbon.targets.line - ribbon.current.line) * ease;
    ribbon.current.emissive += (ribbon.targets.emissive - ribbon.current.emissive) * ease;
    ribbon.current.ring += (ribbon.targets.ring - ribbon.current.ring) * ease;

    ribbon.haloMaterial.uniforms.uOpacity.value = ribbon.current.halo;
    ribbon.haloMesh.visible = ribbon.current.halo > 0.004;
    ribbon.edgeMaterial.opacity = ribbon.current.line;
    ribbon.edgeLine.visible = ribbon.current.line > 0.004;
    ribbon.baseMaterial.emissiveIntensity = ribbon.current.emissive;
    ribbon.ringMaterial.opacity = ribbon.current.ring;
  }

  if (!state.inspectMode) {
    controls.update(delta);
  }

  renderer.render(scene, state.activeCamera);
}

animate();
