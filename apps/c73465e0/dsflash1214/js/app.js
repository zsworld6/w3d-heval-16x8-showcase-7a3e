import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  STORAGE_KEY,
  createWorldSnapshot,
  validateWorldSnapshot,
  deserializeWorldSnapshot,
  describeSnapshotError,
  toJsonSafe,
} from './persistence.js';

const ACTIVE_TAB_SESSION_KEY = 'vibe-draw-active-tab';
const DEFAULT_WORLD_STATUS = 'Offline storage ready. Save your world to keep it across reloads.';
const SHAPE_FACTORIES = {};

const $ = (id) => document.getElementById(id);

const dom = {
  tabs: Array.from(document.querySelectorAll('.mode-tab')),
  panel2d: $('panel-2d'),
  panel3d: $('panel-3d'),
  drawingSurface: $('drawing-surface'),
  drawingCanvas: $('drawing-canvas'),
  drawingEmpty: $('drawing-empty'),
  toolButtons: Array.from(document.querySelectorAll('[data-tool]')),
  swatches: Array.from(document.querySelectorAll('.swatch')),
  sampleSketchBtn: $('sample-sketch-btn'),
  clearSketchBtn: $('clear-sketch-btn'),
  refineSketchBtn: $('refine-sketch-btn'),
  make3dBtn: $('make-3d-btn'),
  worldStage: $('world-stage'),
  worldCanvas: $('world-canvas'),
  shapeCards: Array.from(document.querySelectorAll('[data-shape]')),
  emptyStarterBtn: $('empty-starter-btn'),
  saveWorldBtn: $('save-world-btn'),
  loadWorldBtn: $('load-world-btn'),
  clearSavedBtn: $('clear-saved-btn'),
  exportSceneBtn: $('export-scene-btn'),
  worldStatus: $('world-status'),
  worldStatusText: $('world-status-text'),
  snapshotPill: $('snapshot-pill'),
  lastSavedLabel: $('last-saved-label'),
  objectCount: $('world-object-count'),
  tabWorldCount: $('tab-world-count'),
  worldEmpty: $('world-empty'),
  selectionBar: $('selection-bar'),
  selectionName: $('selection-name'),
  modeButtons: Array.from(document.querySelectorAll('[data-transform-mode]')),
  duplicateObjectBtn: $('duplicate-object-btn'),
  deleteObjectBtn: $('delete-object-btn'),
  toastRegion: $('toast-region'),
};

let activeTab = '2d';
let savedInfo = { state: 'empty', count: 0, savedAt: null, error: null };

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function pluralize(count, singular) {
  return count === 1 ? singular : `${singular}s`;
}

function formatSavedTime(savedAt) {
  if (!savedAt) return 'Saved locally';
  const date = new Date(savedAt);
  if (Number.isNaN(date.getTime())) return 'Saved locally';
  return `Saved ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

function generateId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `vibe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function showToast(message, tone = 'neutral') {
  if (!dom.toastRegion) return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.dataset.tone = tone;
  toast.textContent = message;
  dom.toastRegion.appendChild(toast);

  while (dom.toastRegion.children.length > 3) {
    dom.toastRegion.firstElementChild?.remove();
  }

  setTimeout(() => {
    toast.classList.add('is-leaving');
    setTimeout(() => toast.remove(), 190);
  }, 2500);
}

function setWorldStatus(message, tone = 'neutral') {
  if (!dom.worldStatus || !dom.worldStatusText) return;
  dom.worldStatus.dataset.tone = tone;
  dom.worldStatusText.textContent = message;
}

function updateSavedUi() {
  if (!dom.snapshotPill || !dom.lastSavedLabel) return;

  if (savedInfo.state === 'valid') {
    dom.snapshotPill.textContent = 'Saved';
    dom.snapshotPill.dataset.tone = 'success';
    dom.lastSavedLabel.textContent = formatSavedTime(savedInfo.savedAt);
  } else if (savedInfo.state === 'corrupt') {
    dom.snapshotPill.textContent = 'Invalid';
    dom.snapshotPill.dataset.tone = 'error';
    dom.lastSavedLabel.textContent = 'Snapshot needs attention';
  } else {
    dom.snapshotPill.textContent = 'Not saved';
    dom.snapshotPill.dataset.tone = 'neutral';
    dom.lastSavedLabel.textContent = 'Not saved yet';
  }
}

const drawing = {
  ctx: dom.drawingCanvas?.getContext('2d') || null,
  strokes: [],
  currentStroke: null,
  tool: 'pen',
  color: '#243042',
  width: 1,
  height: 1,
  dpr: 1,
  pointerDown: false,
  rafId: 0,
};

function resizeDrawingCanvas() {
  if (!dom.drawingSurface || !dom.drawingCanvas) return;
  const rect = dom.drawingSurface.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (drawing.width === width && drawing.height === height && drawing.dpr === dpr) {
    renderDrawing();
    return;
  }

  drawing.width = width;
  drawing.height = height;
  drawing.dpr = dpr;
  dom.drawingCanvas.width = Math.round(width * dpr);
  dom.drawingCanvas.height = Math.round(height * dpr);
  renderDrawing();
}

function requestDrawingRender() {
  if (drawing.rafId) return;
  drawing.rafId = requestAnimationFrame(() => {
    drawing.rafId = 0;
    renderDrawing();
  });
}

function normalizedPointToPixels(point) {
  return [point[0] * drawing.width, point[1] * drawing.height];
}

function traceSmoothPath(ctx, points) {
  if (points.length === 0) return;
  const first = normalizedPointToPixels(points[0]);
  ctx.beginPath();
  ctx.moveTo(first[0], first[1]);

  if (points.length === 1) {
    ctx.lineTo(first[0] + 0.01, first[1] + 0.01);
    return;
  }

  if (points.length === 2) {
    const second = normalizedPointToPixels(points[1]);
    ctx.lineTo(second[0], second[1]);
    return;
  }

  for (let index = 1; index < points.length - 1; index += 1) {
    const current = normalizedPointToPixels(points[index]);
    const next = normalizedPointToPixels(points[index + 1]);
    const midX = (current[0] + next[0]) / 2;
    const midY = (current[1] + next[1]) / 2;
    ctx.quadraticCurveTo(current[0], current[1], midX, midY);
  }

  const last = normalizedPointToPixels(points[points.length - 1]);
  ctx.lineTo(last[0], last[1]);
}

function drawArrow(ctx, start, end) {
  const [x1, y1] = start;
  const [x2, y2] = end;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const length = Math.hypot(x2 - x1, y2 - y1);
  const headLength = clamp(length * 0.28, 12, 22);

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLength * Math.cos(angle - Math.PI / 6),
    y2 - headLength * Math.sin(angle - Math.PI / 6),
  );
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLength * Math.cos(angle + Math.PI / 6),
    y2 - headLength * Math.sin(angle + Math.PI / 6),
  );
  ctx.stroke();
}

function drawSingleStroke(ctx, stroke) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = stroke.width;
  ctx.strokeStyle = stroke.color;
  ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';

  if (stroke.tool === 'pen' || stroke.tool === 'eraser') {
    if (!stroke.points?.length) {
      ctx.restore();
      return;
    }

    if (stroke.points.length === 1) {
      const [x, y] = normalizedPointToPixels(stroke.points[0]);
      ctx.fillStyle = stroke.color;
      ctx.beginPath();
      ctx.arc(x, y, stroke.width / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    traceSmoothPath(ctx, stroke.points);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const [x1, y1] = normalizedPointToPixels(stroke.start);
  const [x2, y2] = normalizedPointToPixels(stroke.end);

  if (stroke.tool === 'rect') {
    ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  } else if (stroke.tool === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(
      (x1 + x2) / 2,
      (y1 + y2) / 2,
      Math.abs(x2 - x1) / 2,
      Math.abs(y2 - y1) / 2,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  } else if (stroke.tool === 'arrow') {
    drawArrow(ctx, [x1, y1], [x2, y2]);
  }

  ctx.restore();
}

function renderDrawing() {
  const ctx = drawing.ctx;
  if (!ctx || !dom.drawingCanvas) return;

  ctx.setTransform(drawing.dpr, 0, 0, drawing.dpr, 0, 0);
  ctx.clearRect(0, 0, drawing.width, drawing.height);

  for (const stroke of drawing.strokes) {
    drawSingleStroke(ctx, stroke);
  }

  syncDrawingOverlay();
}

function syncDrawingOverlay() {
  if (!dom.drawingEmpty) return;
  const hasVisibleMarks = drawing.strokes.some((stroke) => stroke.tool !== 'eraser');
  dom.drawingEmpty.classList.toggle('is-hidden', drawing.strokes.length > 0 && hasVisibleMarks);
}

function pointerToNormalized(event) {
  const rect = dom.drawingCanvas.getBoundingClientRect();
  return [
    clamp((event.clientX - rect.left) / Math.max(1, rect.width), 0, 1),
    clamp((event.clientY - rect.top) / Math.max(1, rect.height), 0, 1),
  ];
}

function handleDrawPointerDown(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (!drawing.ctx) return;

  event.preventDefault();
  const point = pointerToNormalized(event);
  const isFreehand = drawing.tool === 'pen' || drawing.tool === 'eraser';

  if (isFreehand) {
    drawing.currentStroke = {
      tool: drawing.tool,
      color: drawing.color,
      width: drawing.tool === 'eraser' ? 24 : 4.5,
      points: [point],
    };
  } else {
    drawing.currentStroke = {
      tool: drawing.tool,
      color: drawing.color,
      width: 4.5,
      start: point,
      end: point,
    };
  }

  drawing.strokes.push(drawing.currentStroke);
  drawing.pointerDown = true;
  try {
    dom.drawingCanvas.setPointerCapture(event.pointerId);
  } catch {
  }
  requestDrawingRender();
}

function handleDrawPointerMove(event) {
  if (!drawing.pointerDown || !drawing.currentStroke) return;
  event.preventDefault();
  const point = pointerToNormalized(event);
  const stroke = drawing.currentStroke;

  if (stroke.tool === 'pen' || stroke.tool === 'eraser') {
    const previous = stroke.points[stroke.points.length - 1];
    const dx = (point[0] - previous[0]) * drawing.width;
    const dy = (point[1] - previous[1]) * drawing.height;
    if (dx * dx + dy * dy < 1.6) return;
    stroke.points.push(point);
  } else {
    stroke.end = point;
  }

  requestDrawingRender();
}

function handleDrawPointerUp(event) {
  if (!drawing.pointerDown) return;
  drawing.pointerDown = false;
  drawing.currentStroke = null;
  try {
    if (dom.drawingCanvas.hasPointerCapture(event.pointerId)) {
      dom.drawingCanvas.releasePointerCapture(event.pointerId);
    }
  } catch {
  }
  requestDrawingRender();
}

function setDrawingTool(tool) {
  if (!['pen', 'eraser', 'rect', 'ellipse', 'arrow'].includes(tool)) return;
  drawing.tool = tool;
  dom.toolButtons.forEach((button) => {
    button.classList.toggle('is-active', button.dataset.tool === tool);
  });
  dom.drawingSurface?.classList.toggle('is-eraser', tool === 'eraser');
}

function setDrawingColor(color) {
  if (typeof color !== 'string') return;
  drawing.color = color;
  dom.swatches.forEach((swatch) => {
    swatch.classList.toggle('is-active', swatch.dataset.color?.toLowerCase() === color.toLowerCase());
  });
}

function buildSampleStrokes() {
  const ink = '#243042';
  const coral = '#ff6847';
  const violet = '#5b55e8';
  const mint = '#13a88a';
  const gold = '#f2b534';

  return [
    { tool: 'ellipse', color: gold, width: 5, start: [0.73, 0.16], end: [0.82, 0.25] },
    { tool: 'pen', color: ink, width: 5.2, points: [[0.29, 0.66], [0.29, 0.4], [0.51, 0.24], [0.73, 0.4], [0.73, 0.66], [0.29, 0.66]] },
    { tool: 'rect', color: ink, width: 5, start: [0.45, 0.48], end: [0.55, 0.66] },
    { tool: 'rect', color: ink, width: 4.4, start: [0.34, 0.45], end: [0.4, 0.52] },
    { tool: 'pen', color: coral, width: 6, points: [[0.22, 0.68], [0.37, 0.66], [0.53, 0.68], [0.68, 0.66], [0.81, 0.68]] },
    { tool: 'pen', color: mint, width: 4.2, points: [[0.66, 0.64], [0.68, 0.54], [0.71, 0.64], [0.73, 0.55], [0.75, 0.64]] },
    { tool: 'pen', color: violet, width: 4.2, points: [[0.84, 0.57], [0.9, 0.57], [0.9, 0.66], [0.84, 0.66], [0.84, 0.57]] },
  ];
}

function loadSampleSketch() {
  drawing.strokes = buildSampleStrokes();
  drawing.currentStroke = null;
  requestDrawingRender();
}

function smoothFreehandStrokes() {
  for (const stroke of drawing.strokes) {
    if ((stroke.tool !== 'pen' && stroke.tool !== 'eraser') || stroke.points.length < 4) continue;
    const original = stroke.points;
    const smoothed = original.map((point, index) => {
      if (index === 0 || index === original.length - 1) return point;
      const previous = original[index - 1];
      const next = original[index + 1];
      return [
        previous[0] * 0.22 + point[0] * 0.56 + next[0] * 0.22,
        previous[1] * 0.22 + point[1] * 0.56 + next[1] * 0.22,
      ];
    });
    stroke.points = smoothed;
  }
}

function clearSketch() {
  drawing.strokes = [];
  drawing.currentStroke = null;
  drawing.pointerDown = false;
  requestDrawingRender();
}

let scene = null;
let camera = null;
let renderer = null;
let orbitControls = null;
let transformControls = null;
let worldRoot = null;
let selectedObject = null;
let transformMode = 'translate';
let pointerDownInfo = null;
let suppressSelectionUntil = 0;
let worldResizeObserver = null;
let worldAnimationStarted = false;

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();

function createStandardMaterial(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.44,
    metalness: 0.05,
    ...options,
  });
}

function makeShadowMesh(geometry, material, name) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

SHAPE_FACTORIES.cube = {
  label: 'Cube',
  create() {
    return makeShadowMesh(
      new THREE.BoxGeometry(1.25, 1.25, 1.25, 2, 2, 2),
      createStandardMaterial('#ff6a49', { roughness: 0.38, metalness: 0.06 }),
      'Cube',
    );
  },
};

SHAPE_FACTORIES.sphere = {
  label: 'Sphere',
  create() {
    return makeShadowMesh(
      new THREE.SphereGeometry(0.72, 36, 24),
      createStandardMaterial('#4f7be8', { roughness: 0.32, metalness: 0.08 }),
      'Sphere',
    );
  },
};

SHAPE_FACTORIES.cylinder = {
  label: 'Cylinder',
  create() {
    return makeShadowMesh(
      new THREE.CylinderGeometry(0.52, 0.64, 1.34, 36, 1),
      createStandardMaterial('#e7aa2a', { roughness: 0.4, metalness: 0.1 }),
      'Cylinder',
    );
  },
};

SHAPE_FACTORIES.cone = {
  label: 'Cone',
  create() {
    return makeShadowMesh(
      new THREE.ConeGeometry(0.73, 1.46, 36, 1),
      createStandardMaterial('#7564e8', { roughness: 0.37, metalness: 0.07 }),
      'Cone',
    );
  },
};

SHAPE_FACTORIES.torus = {
  label: 'Torus',
  create() {
    const torus = makeShadowMesh(
      new THREE.TorusGeometry(0.66, 0.25, 20, 52),
      createStandardMaterial('#18a587', { roughness: 0.35, metalness: 0.12 }),
      'Torus',
    );
    torus.rotation.y = 0.32;
    return torus;
  },
};

SHAPE_FACTORIES.group = {
  label: 'Starter Group',
  create() {
    const group = new THREE.Group();
    group.name = 'Starter Group';

    const pedestal = makeShadowMesh(
      new THREE.CylinderGeometry(0.88, 1.0, 0.18, 40),
      createStandardMaterial('#ecd8bc', { roughness: 0.72, metalness: 0.02 }),
      'Pedestal',
    );
    pedestal.position.y = 0.09;

    const block = makeShadowMesh(
      new THREE.BoxGeometry(0.86, 0.86, 0.86, 2, 2, 2),
      createStandardMaterial('#ff6a49', { roughness: 0.38, metalness: 0.06 }),
      'Coral Block',
    );
    block.position.set(-0.4, 0.66, 0.04);
    block.rotation.y = -0.24;

    const sphere = makeShadowMesh(
      new THREE.SphereGeometry(0.38, 32, 20),
      createStandardMaterial('#4f7be8', { roughness: 0.32, metalness: 0.08 }),
      'Blue Sphere',
    );
    sphere.position.set(0.46, 0.59, -0.1);

    const cone = makeShadowMesh(
      new THREE.ConeGeometry(0.33, 0.9, 28),
      createStandardMaterial('#f2b534', { roughness: 0.4, metalness: 0.06 }),
      'Gold Cone',
    );
    cone.position.set(0.1, 1.37, 0.03);
    cone.rotation.y = 0.35;

    group.add(pedestal, block, sphere, cone);
    return group;
  },
};

function initWorld() {
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xf0e2cf, 28, 92);

  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 260);
  camera.position.set(7.2, 5.3, 9.1);

  worldRoot = scene;

  try {
    renderer = new THREE.WebGLRenderer({
      canvas: dom.worldCanvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(1, 1, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.03;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  } catch (error) {
    console.error('Could not create the WebGL renderer:', error);
    renderer = null;
  }

  const skyGeometry = new THREE.SphereGeometry(120, 32, 18);
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color('#6fb6e7') },
      horizonColor: { value: new THREE.Color('#f7ead8') },
      bottomColor: { value: new THREE.Color('#f1dec3') },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition).y;
        vec3 color = h >= 0.0
          ? mix(horizonColor, topColor, smoothstep(0.0, 0.72, h))
          : mix(horizonColor, bottomColor, smoothstep(0.0, 0.4, -h));
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  sky.name = '__sky';
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  scene.add(sky);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8d7b68, 2.15));

  const keyLight = new THREE.DirectionalLight(0xfff1dd, 3.8);
  keyLight.position.set(9, 13, 8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -16;
  keyLight.shadow.camera.right = 16;
  keyLight.shadow.camera.top = 16;
  keyLight.shadow.camera.bottom = -16;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 42;
  keyLight.shadow.bias = -0.00025;
  keyLight.shadow.normalBias = 0.025;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x86a8ff, 1.45);
  rimLight.position.set(-8, 6, -7);
  scene.add(rimLight);

  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(70, 64),
    new THREE.ShadowMaterial({ color: 0x24344d, opacity: 0.16 }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -0.015;
  shadowPlane.receiveShadow = true;
  shadowPlane.name = '__shadow_plane';
  scene.add(shadowPlane);

  const grid = new THREE.GridHelper(80, 80, 0x62718b, 0xb8c4d4);
  grid.position.y = 0;
  grid.name = '__world_grid';
  grid.material.opacity = 0.27;
  grid.material.transparent = true;
  grid.material.depthWrite = false;
  scene.add(grid);

  window.__threeScene = scene;

  if (renderer) {
    orbitControls = new OrbitControls(camera, dom.worldCanvas);
    orbitControls.target.set(0, 1.05, 0);
    orbitControls.enableDamping = true;
    orbitControls.dampingFactor = 0.075;
    orbitControls.minDistance = 3.2;
    orbitControls.maxDistance = 36;
    orbitControls.maxPolarAngle = Math.PI * 0.495;
    orbitControls.update();

    transformControls = new TransformControls(camera, dom.worldCanvas);
    transformControls.size = 0.86;
    transformControls.mode = transformMode;
    transformControls.visible = false;
    transformControls.addEventListener('dragging-changed', (event) => {
      if (orbitControls) orbitControls.enabled = !event.value;
      suppressSelectionUntil = performance.now() + (event.value ? 320 : 140);
    });
    scene.add(transformControls);
  }

  if (typeof ResizeObserver !== 'undefined' && dom.worldStage) {
    worldResizeObserver = new ResizeObserver(() => {
      if (activeTab === 'world') {
        resizeWorldRenderer();
      }
    });
    worldResizeObserver.observe(dom.worldStage);
  }

  window.addEventListener('resize', () => {
    if (activeTab === 'world') resizeWorldRenderer();
  });

  if (!worldAnimationStarted) {
    worldAnimationStarted = true;
    requestAnimationFrame(animateWorld);
  }
}

function animateWorld() {
  requestAnimationFrame(animateWorld);
  if (activeTab !== 'world' || !renderer || !scene || !camera) return;
  orbitControls?.update();
  renderer.render(scene, camera);
}

function resizeWorldRenderer() {
  if (!renderer || !camera || !dom.worldStage) return;
  const rect = dom.worldStage.getBoundingClientRect();
  const width = Math.round(rect.width);
  const height = Math.round(rect.height);
  if (width < 2 || height < 2) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function renderWorldNow() {
  if (!renderer || !scene || !camera || activeTab !== 'world') return;
  resizeWorldRenderer();
  renderer.render(scene, camera);
}

function isUserObject(object) {
  return Boolean(object?.userData?.isUserCreated === true);
}

function collectWorldRoots() {
  const roots = [];
  if (!scene) return roots;

  const visit = (object, insideUserRoot) => {
    let nestedUserRoot = insideUserRoot;
    if (object !== scene && isUserObject(object)) {
      if (!insideUserRoot) roots.push(object);
      nestedUserRoot = true;
    }
    for (const child of object.children) {
      visit(child, nestedUserRoot);
    }
  };

  visit(scene, false);
  return roots;
}

function getObjectDisplayName(object) {
  if (!object) return 'Untitled object';
  const userDataName = typeof object.userData?.name === 'string' ? object.userData.name.trim() : '';
  const objectName = typeof object.name === 'string' ? object.name.trim() : '';
  return userDataName || objectName || 'Untitled object';
}

function nextObjectName(baseName) {
  const base = (baseName || 'Object').trim() || 'Object';
  const existingNames = new Set();
  for (const root of collectWorldRoots()) {
    root.traverse((object) => {
      existingNames.add(getObjectDisplayName(object).toLowerCase());
    });
  }

  let index = 1;
  while (existingNames.has(`${base} ${index}`.toLowerCase())) index += 1;
  return `${base} ${index}`;
}

function placeObjectOnGround(object) {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();

  if (box.isEmpty()) {
    center.set(0, 0, 0);
    size.set(1, 1, 1);
  } else {
    box.getCenter(center);
    box.getSize(size);
  }

  const count = collectWorldRoots().length;
  const angle = count * 2.399963229728653;
  const radius = count === 0 ? 0 : 1.55 + Math.floor(count / 7) * 1.35;

  object.position.x += -center.x + Math.cos(angle) * radius;
  object.position.z += -center.z + Math.sin(angle) * radius;
  object.position.y += -box.min.y;
  object.updateMatrixWorld(true);
}

function prepareObjectForWorld(object) {
  if (!(object instanceof THREE.Object3D)) {
    throw new Error('Only THREE.Object3D instances can be added to the world.');
  }
  if (!object.userData || typeof object.userData !== 'object' || Array.isArray(object.userData)) {
    object.userData = {};
  }
  if (typeof object.userData.id !== 'string' || !object.userData.id.trim()) {
    const id = typeof object.uuid === 'string' && object.uuid.trim() ? object.uuid.trim() : generateId();
    object.userData.id = id;
  }
  if (typeof object.userData.name !== 'string' || !object.userData.name.trim()) {
    if (typeof object.name === 'string' && object.name.trim()) {
      object.userData.name = object.name.trim();
    } else {
      object.userData.name = nextObjectName(object.type === 'Group' ? 'Group' : object.type || 'Object');
    }
  }
  object.name = object.userData.name;
  object.userData.isUserCreated = true;
}

function addWorldObject(object, { select = true } = {}) {
  prepareObjectForWorld(object);
  worldRoot.add(object);
  if (select) selectObject(object);
  refreshWorldChrome();
  return object;
}

function addNewShape(kind) {
  const factory = SHAPE_FACTORIES[kind];
  if (!factory) return null;

  const object = factory.create();
  object.userData = {
    ...(object.userData || {}),
    name: nextObjectName(factory.label),
    source: 'library',
    shape: kind,
  };
  object.name = object.userData.name;
  placeObjectOnGround(object);
  addWorldObject(object, { select: true });

  const name = getObjectDisplayName(object);
  setWorldStatus(`Added ${name}. Save World to keep it offline.`, 'neutral');
  showToast(`${name} added`);
  return object;
}

function createSketchModelGroup() {
  const strokeCount = drawing.strokes.length;
  const chosenColor = [...drawing.strokes]
    .reverse()
    .find((stroke) => stroke.tool !== 'eraser' && typeof stroke.color === 'string')?.color || drawing.color || '#ff6a49';
  const accentPalette = ['#5b55e8', '#18a587', '#f2b534', '#4f7be8'];
  const accentColor = accentPalette.find((color) => color.toLowerCase() !== chosenColor.toLowerCase()) || '#5b55e8';

  const group = new THREE.Group();
  const modelName = nextObjectName('Sketch Model');
  group.name = modelName;
  group.userData = {
    name: modelName,
    source: 'sketch',
    strokeCount,
    isUserCreated: true,
  };

  const base = makeShadowMesh(
    new THREE.CylinderGeometry(0.98, 1.12, 0.18, 40),
    createStandardMaterial('#ecd8bc', { roughness: 0.7, metalness: 0.02 }),
    'Sketch Base',
  );
  base.position.y = 0.09;

  const core = makeShadowMesh(
    new THREE.BoxGeometry(1.04, 1.04, 1.04, 2, 2, 2),
    createStandardMaterial(chosenColor, { roughness: 0.36, metalness: 0.08 }),
    'Sketch Core',
  );
  core.position.y = 0.78;
  core.rotation.y = 0.22 + (strokeCount % 5) * 0.08;

  let topper;
  if (strokeCount % 2 === 0) {
    topper = makeShadowMesh(
      new THREE.SphereGeometry(0.39, 32, 20),
      createStandardMaterial(accentColor, { roughness: 0.3, metalness: 0.12 }),
      'Sketch Sphere',
    );
    topper.position.y = 1.54;
  } else {
    topper = makeShadowMesh(
      new THREE.ConeGeometry(0.46, 0.86, 30),
      createStandardMaterial(accentColor, { roughness: 0.36, metalness: 0.08 }),
      'Sketch Cone',
    );
    topper.position.y = 1.57;
  }

  group.add(base, core, topper);

  if (strokeCount >= 3) {
    const halo = makeShadowMesh(
      new THREE.TorusGeometry(0.82, 0.085, 16, 52),
      createStandardMaterial(accentColor, { roughness: 0.33, metalness: 0.14 }),
      'Sketch Halo',
    );
    halo.position.y = 1.25;
    halo.rotation.x = Math.PI / 2;
    group.add(halo);
  }

  return group;
}

function makeSketchModel3D() {
  const group = createSketchModelGroup();
  placeObjectOnGround(group);
  addWorldObject(group, { select: true });
  const name = getObjectDisplayName(group);
  switchTab('world');
  setWorldStatus(`Created ${name} from your sketch. Save World to keep it offline.`, 'neutral');
  showToast(`${name} created`);
  return group;
}

function isVisibleInHierarchy(object) {
  let current = object;
  while (current) {
    if (!current.visible) return false;
    current = current.parent;
  }
  return true;
}

function selectObject(object) {
  if (object && !object.parent) object = null;
  selectedObject = object || null;

  if (transformControls) {
    if (selectedObject) {
      transformControls.attach(selectedObject);
      transformControls.mode = transformMode;
      transformControls.visible = true;
    } else {
      transformControls.detach();
      transformControls.visible = false;
    }
  }

  updateSelectionUi();
}

function updateSelectionUi() {
  if (!dom.selectionBar) return;
  if (!selectedObject || !selectedObject.parent) {
    dom.selectionBar.hidden = true;
    return;
  }
  dom.selectionBar.hidden = false;
  dom.selectionName.textContent = getObjectDisplayName(selectedObject);
  dom.modeButtons.forEach((button) => {
    button.classList.toggle('is-active', button.dataset.transformMode === transformMode);
  });
}

function setTransformMode(mode) {
  if (!['translate', 'rotate', 'scale'].includes(mode)) return;
  transformMode = mode;
  if (transformControls) transformControls.mode = mode;
  dom.modeButtons.forEach((button) => {
    button.classList.toggle('is-active', button.dataset.transformMode === mode);
  });
}

function deleteSelectedObject() {
  if (!selectedObject) return false;
  const object = selectedObject;
  const name = getObjectDisplayName(object);
  object.parent?.remove(object);
  selectObject(null);
  refreshWorldChrome();
  setWorldStatus(`Removed ${name}. Save World to update the stored snapshot.`, 'neutral');
  showToast(`${name} removed`);
  return true;
}

function assignFreshIds(root) {
  root.traverse((object) => {
    if (!object.userData || typeof object.userData !== 'object' || Array.isArray(object.userData)) {
      object.userData = {};
    }
    const id = generateId();
    object.userData.id = id;
    object.userData.isUserCreated = true;
    if (typeof object.userData.name !== 'string' || !object.userData.name.trim()) {
      object.userData.name = object.name || 'Object';
    }
    object.uuid = id;
  });
}

function cloneObjectHierarchy(source, { copyUuid = false } = {}) {
  let target;

  if (source instanceof THREE.Mesh && source.constructor === THREE.Mesh) {
    target = new THREE.Mesh(source.geometry, source.material);
  } else if (source.constructor === THREE.Group) {
    target = new THREE.Group();
  } else if (source.constructor === THREE.Object3D) {
    target = new THREE.Object3D();
  } else {
    const previousUserData = source.userData;
    source.userData = isPlainObjectValue(previousUserData) ? toJsonSafe(previousUserData) || {} : {};
    try {
      target = source.clone(false);
    } finally {
      source.userData = previousUserData;
    }
  }

  target.name = source.name;
  target.userData = toJsonSafe(source.userData) || {};
  target.rotation.order = source.rotation.order;
  target.position.copy(source.position);
  target.quaternion.copy(source.quaternion);
  target.scale.copy(source.scale);
  target.visible = source.visible;
  target.castShadow = source.castShadow;
  target.receiveShadow = source.receiveShadow;
  target.renderOrder = source.renderOrder;
  target.frustumCulled = source.frustumCulled;
  if (source.layers && target.layers) target.layers.mask = source.layers.mask;
  if (copyUuid) target.uuid = source.uuid;

  for (const child of source.children) {
    target.add(cloneObjectHierarchy(child, { copyUuid }));
  }

  return target;
}

function isPlainObjectValue(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function duplicateBaseName(name) {
  const cleaned = name
    .replace(/\s+copy(?:\s+\d+)?$/i, '')
    .replace(/\s+\d+$/, '')
    .trim();
  return cleaned || 'Object';
}

function duplicateSelectedObject() {
  if (!selectedObject) return null;
  const original = selectedObject;
  const parent = original.parent || worldRoot;
  const originalName = getObjectDisplayName(original);
  const clone = cloneObjectHierarchy(original, { copyUuid: false });
  assignFreshIds(clone);

  const cloneName = nextObjectName(duplicateBaseName(originalName));
  clone.name = cloneName;
  clone.userData.name = cloneName;
  clone.position.x += 0.85;
  clone.position.z += 0.45;
  parent.add(clone);
  selectObject(clone);
  refreshWorldChrome();
  setWorldStatus(`Duplicated ${originalName} as ${cloneName}. Save World to keep it offline.`, 'neutral');
  showToast(`${cloneName} added`);
  return clone;
}

function replaceWorldObjects(objects) {
  selectObject(null);
  const existingRoots = collectWorldRoots();
  for (const root of existingRoots) {
    root.parent?.remove(root);
  }
  for (const object of objects) {
    object.traverse((node) => {
      if (!node.userData || typeof node.userData !== 'object' || Array.isArray(node.userData)) {
        node.userData = {};
      }
      node.userData.isUserCreated = true;
    });
    worldRoot.add(object);
  }
  refreshWorldChrome();
  renderWorldNow();
}

function refreshWorldChrome() {
  const roots = collectWorldRoots();
  const count = roots.length;

  if (dom.objectCount) dom.objectCount.textContent = String(count);
  if (dom.tabWorldCount) dom.tabWorldCount.textContent = String(count);
  if (dom.worldEmpty) dom.worldEmpty.classList.toggle('is-hidden', count > 0);

  if (selectedObject && !selectedObject.parent) {
    selectObject(null);
  } else {
    updateSelectionUi();
  }
}

function handleWorldPointerDown(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (transformControls && (transformControls.dragging || transformControls.axis !== null)) {
    pointerDownInfo = null;
    return;
  }
  pointerDownInfo = { x: event.clientX, y: event.clientY };
}

function handleWorldPointerUp(event) {
  if (!pointerDownInfo) return;
  if (event.pointerType === 'mouse' && event.button !== 0) {
    pointerDownInfo = null;
    return;
  }

  const moved = Math.hypot(event.clientX - pointerDownInfo.x, event.clientY - pointerDownInfo.y) > 6;
  pointerDownInfo = null;
  if (moved || performance.now() < suppressSelectionUntil) return;
  if (!renderer || !camera || !dom.worldCanvas) return;
  if (transformControls && transformControls.dragging) return;

  const rect = dom.worldCanvas.getBoundingClientRect();
  pointerNdc.x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
  pointerNdc.y = -((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  raycaster.setFromCamera(pointerNdc, camera);

  const roots = collectWorldRoots();
  const hits = raycaster
    .intersectObjects(roots, true)
    .filter((hit) => isVisibleInHierarchy(hit.object));

  if (hits.length === 0) {
    selectObject(null);
    return;
  }

  let target = hits[0].object;
  while (target && !roots.includes(target)) target = target.parent;
  if (!target) {
    selectObject(null);
    return;
  }

  if (event.shiftKey) {
    let child = hits[0].object;
    while (child && child.parent && child.parent !== target) child = child.parent;
    if (child && child.parent === target) target = child;
  }

  selectObject(target);
}

function readStoredSnapshot() {
  try {
    return { ok: true, raw: window.localStorage.getItem(STORAGE_KEY) };
  } catch (error) {
    return { ok: false, error };
  }
}

function handleSaveWorld() {
  const roots = collectWorldRoots();

  try {
    const snapshot = createWorldSnapshot(roots);
    const serialized = JSON.stringify(snapshot);
    window.localStorage.setItem(STORAGE_KEY, serialized);

    savedInfo = {
      state: 'valid',
      count: snapshot.objects.length,
      savedAt: snapshot.savedAt,
      error: null,
    };
    updateSavedUi();

    const count = snapshot.objects.length;
    setWorldStatus(
      `World saved locally with ${count} ${pluralize(count, 'object')}. It will restore automatically on reload.`,
      'success',
    );
    showToast('World saved', 'success');
    return true;
  } catch (error) {
    console.warn('Save World aborted:', error);
    setWorldStatus(
      `Could not save world: ${describeSnapshotError(error)} Any previously saved snapshot was left untouched.`,
      'error',
    );
    showToast('Save World failed', 'error');
    return false;
  }
}

function loadSavedWorld({ auto = false } = {}) {
  const stored = readStoredSnapshot();
  if (!stored.ok) {
    const message = `Local storage is unavailable: ${describeSnapshotError(stored.error)}`;
    if (!auto) {
      setWorldStatus(message, 'error');
      showToast('Load World failed', 'error');
    } else {
      setWorldStatus(message, 'error');
    }
    return false;
  }

  if (stored.raw === null) {
    if (!auto) {
      setWorldStatus('No saved world found in this browser yet. Use Save World first.', 'warning');
      showToast('No saved world found', 'error');
    } else {
      savedInfo = { state: 'empty', count: 0, savedAt: null, error: null };
      updateSavedUi();
      setWorldStatus(DEFAULT_WORLD_STATUS, 'neutral');
    }
    return false;
  }

  try {
    const snapshot = validateWorldSnapshot(stored.raw);
    const objects = deserializeWorldSnapshot(snapshot);
    replaceWorldObjects(objects);

    savedInfo = {
      state: 'valid',
      count: objects.length,
      savedAt: snapshot.savedAt || null,
      error: null,
    };
    updateSavedUi();

    const count = objects.length;
    if (auto) {
      setWorldStatus(
        `Restored saved world from local storage: ${count} ${pluralize(count, 'object')}.`,
        'success',
      );
    } else {
      setWorldStatus(
        `Loaded saved world: ${count} ${pluralize(count, 'object')} replaced the current scene.`,
        'success',
      );
      showToast('World loaded', 'success');
    }
    return true;
  } catch (error) {
    console.warn(`${auto ? 'Auto-restore' : 'Load World'} rejected snapshot:`, error);
    savedInfo = {
      state: 'corrupt',
      count: 0,
      savedAt: null,
      error: describeSnapshotError(error),
    };
    updateSavedUi();
    setWorldStatus(
      `Could not ${auto ? 'restore' : 'load'} saved world: ${describeSnapshotError(error)} The current scene was left unchanged.`,
      'error',
    );
    if (!auto) showToast('Load World failed', 'error');
    return false;
  }
}

function handleLoadWorld() {
  return loadSavedWorld({ auto: false });
}

function handleClearSavedWorld() {
  const stored = readStoredSnapshot();
  if (!stored.ok) {
    setWorldStatus(`Could not clear saved world: ${describeSnapshotError(stored.error)}`, 'error');
    showToast('Clear Saved World failed', 'error');
    return false;
  }

  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    setWorldStatus(`Could not clear saved world: ${describeSnapshotError(error)}`, 'error');
    showToast('Clear Saved World failed', 'error');
    return false;
  }

  const hadSnapshot = stored.raw !== null;
  savedInfo = { state: 'empty', count: 0, savedAt: null, error: null };
  updateSavedUi();
  setWorldStatus(
    hadSnapshot
      ? 'Saved world cleared from local storage. The current scene was left unchanged.'
      : 'No saved world to clear. The current scene was left unchanged.',
    hadSnapshot ? 'success' : 'warning',
  );
  showToast(hadSnapshot ? 'Saved world cleared' : 'No saved world to clear');
  return true;
}

function handleExportScene() {
  const roots = collectWorldRoots();
  if (roots.length === 0) {
    const message = 'No user-created objects found to export. Try creating some objects first.';
    setWorldStatus(message, 'warning');
    window.alert(message);
    return;
  }

  const exportScene = new THREE.Scene();
  for (const root of roots) {
    exportScene.add(cloneObjectHierarchy(root, { copyUuid: true }));
  }

  const exporter = new GLTFExporter();
  try {
    exporter.parse(
      exportScene,
      (gltf) => {
        try {
          const blob = new Blob([JSON.stringify(gltf)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = 'scene.gltf';
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);

          setWorldStatus(
            `Exported ${roots.length} ${pluralize(roots.length, 'object')} to scene.gltf.`,
            'success',
          );
          showToast('Exported scene.gltf', 'success');
        } catch (error) {
          console.error('Failed to package glTF export:', error);
          const message = `Failed to export scene: ${describeSnapshotError(error)}`;
          setWorldStatus(message, 'error');
          window.alert(message);
        }
      },
      (error) => {
        console.error('An error happened during glTF export:', error);
        const message = `Failed to export scene: ${error?.message || String(error)}`;
        setWorldStatus(message, 'error');
        window.alert(message);
      },
      { binary: false },
    );
  } catch (error) {
    console.error('Failed to start glTF export:', error);
    const message = `Failed to export scene: ${describeSnapshotError(error)}`;
    setWorldStatus(message, 'error');
    window.alert(message);
  }
}

function switchTab(tab, { persist = true } = {}) {
  const target = tab === 'world' ? 'world' : '2d';
  activeTab = target;

  dom.tabs.forEach((button) => {
    const isActive = button.dataset.tab === target;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-selected', String(isActive));
    button.tabIndex = isActive ? 0 : -1;
  });

  if (dom.panel2d) dom.panel2d.hidden = target !== '2d';
  if (dom.panel3d) dom.panel3d.hidden = target !== 'world';

  if (persist) {
    try {
      window.sessionStorage.setItem(ACTIVE_TAB_SESSION_KEY, target);
    } catch {
    }
  }

  if (target === 'world') {
    requestAnimationFrame(() => {
      resizeWorldRenderer();
      renderWorldNow();
    });
  } else {
    requestAnimationFrame(() => resizeDrawingCanvas());
  }
}

function readInitialTab() {
  try {
    const saved = window.sessionStorage.getItem(ACTIVE_TAB_SESSION_KEY);
    if (saved === 'world' || saved === '2d') return saved;
  } catch {
  }
  return '2d';
}

function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

function bindEvents() {
  dom.tabs.forEach((button, index) => {
    button.addEventListener('click', () => switchTab(button.dataset.tab));
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      const next = dom.tabs[(index + direction + dom.tabs.length) % dom.tabs.length];
      switchTab(next.dataset.tab);
      next.focus();
    });
  });

  dom.toolButtons.forEach((button) => {
    button.addEventListener('click', () => setDrawingTool(button.dataset.tool));
  });

  dom.swatches.forEach((swatch) => {
    swatch.addEventListener('click', () => setDrawingColor(swatch.dataset.color));
  });

  if (dom.drawingCanvas) {
    dom.drawingCanvas.addEventListener('pointerdown', handleDrawPointerDown);
    dom.drawingCanvas.addEventListener('pointermove', handleDrawPointerMove);
    dom.drawingCanvas.addEventListener('pointerup', handleDrawPointerUp);
    dom.drawingCanvas.addEventListener('pointercancel', handleDrawPointerUp);
  }

  dom.sampleSketchBtn?.addEventListener('click', () => {
    loadSampleSketch();
    showToast('Sample sketch ready — press Make 3D');
  });

  dom.clearSketchBtn?.addEventListener('click', () => {
    clearSketch();
    showToast('Sketch cleared');
  });

  dom.refineSketchBtn?.addEventListener('click', () => {
    if (drawing.strokes.length === 0) {
      loadSampleSketch();
      showToast('Sample sketch added and refined');
    } else {
      smoothFreehandStrokes();
      renderDrawing();
      showToast('Sketch refined for 3D');
    }
  });

  dom.make3dBtn?.addEventListener('click', makeSketchModel3D);

  dom.shapeCards.forEach((card) => {
    card.addEventListener('click', () => addNewShape(card.dataset.shape));
  });
  dom.emptyStarterBtn?.addEventListener('click', () => addNewShape('group'));

  dom.saveWorldBtn?.addEventListener('click', handleSaveWorld);
  dom.loadWorldBtn?.addEventListener('click', handleLoadWorld);
  dom.clearSavedBtn?.addEventListener('click', handleClearSavedWorld);
  dom.exportSceneBtn?.addEventListener('click', handleExportScene);

  dom.modeButtons.forEach((button) => {
    button.addEventListener('click', () => setTransformMode(button.dataset.transformMode));
  });

  dom.duplicateObjectBtn?.addEventListener('click', duplicateSelectedObject);
  dom.deleteObjectBtn?.addEventListener('click', deleteSelectedObject);

  if (dom.worldCanvas) {
    dom.worldCanvas.addEventListener('pointerdown', handleWorldPointerDown);
    dom.worldCanvas.addEventListener('pointerup', handleWorldPointerUp);
    dom.worldCanvas.addEventListener('pointercancel', () => {
      pointerDownInfo = null;
    });
  }

  window.addEventListener('keydown', (event) => {
    if (isEditableTarget(event.target)) return;

    if (activeTab === '2d') {
      const key = event.key.toLowerCase();
      if (key === 'p') setDrawingTool('pen');
      else if (key === 'e') setDrawingTool('eraser');
      else if (key === 'r') setDrawingTool('rect');
      else if (key === 'o') setDrawingTool('ellipse');
      else if (key === 'a') setDrawingTool('arrow');
      return;
    }

    if (event.key === 'Escape') {
      selectObject(null);
      return;
    }
    if ((event.key === 'Backspace' || event.key === 'Delete') && selectedObject) {
      event.preventDefault();
      deleteSelectedObject();
      return;
    }
    if (event.key.toLowerCase() === 'q') {
      const modes = ['translate', 'rotate', 'scale'];
      const nextMode = modes[(modes.indexOf(transformMode) + 1) % modes.length];
      setTransformMode(nextMode);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd' && selectedObject) {
      event.preventDefault();
      duplicateSelectedObject();
    }
  });

  if (typeof ResizeObserver !== 'undefined' && dom.drawingSurface) {
    const observer = new ResizeObserver(() => {
      if (activeTab === '2d') resizeDrawingCanvas();
    });
    observer.observe(dom.drawingSurface);
  }
}

function exposeApi() {
  window.vibeDraw = {
    THREE,
    storageKey: STORAGE_KEY,
    get scene() {
      return scene;
    },
    get camera() {
      return camera;
    },
    get renderer() {
      return renderer;
    },
    get worldRoot() {
      return worldRoot;
    },
    get selectedObject() {
      return selectedObject;
    },
    get objects() {
      return collectWorldRoots();
    },
    addObject(object) {
      const added = addWorldObject(object, { select: true });
      setWorldStatus(`Added ${getObjectDisplayName(added)}. Save World to keep it offline.`, 'neutral');
      return added;
    },
    addPrimitive(kind) {
      return addNewShape(kind);
    },
    addSketchModel: makeSketchModel3D,
    saveWorld: handleSaveWorld,
    loadWorld: handleLoadWorld,
    clearSavedWorld: handleClearSavedWorld,
    exportScene: handleExportScene,
    createSnapshot: () => createWorldSnapshot(collectWorldRoots()),
    validateSnapshot: validateWorldSnapshot,
    deserializeSnapshot: deserializeWorldSnapshot,
    selectObject,
    deleteSelected: deleteSelectedObject,
    duplicateSelected: duplicateSelectedObject,
    setTransformMode,
    switchTab,
    renderWorld: renderWorldNow,
  };
  window.__vibeDraw = window.vibeDraw;
}

function init() {
  initWorld();
  bindEvents();
  resizeDrawingCanvas();
  updateSavedUi();
  refreshWorldChrome();
  exposeApi();

  const initialTab = readInitialTab();
  switchTab(initialTab, { persist: false });
  loadSavedWorld({ auto: true });
}

init();
