import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';

const LOOP_DURATION = 24;
const DEFAULT_TIME = 0;
const DEFAULT_SPEED = 1;
const DEFAULT_PAUSED = false;
const DEFAULT_ISOLEVEL = 0.9;
const ISO_MIN = 0.4;
const ISO_MAX = 1.5;
const STEP_SECONDS = 0.1;

const GRID_RESOLUTION = 64;
const DOMAIN_HALF_SIZE = 3.2;
const DOMAIN_SPAN = DOMAIN_HALF_SIZE * 2;
const GRID_STEP = DOMAIN_SPAN / (GRID_RESOLUTION - 1);
const SLICE_SIZE = GRID_RESOLUTION * GRID_RESOLUTION;
const TOTAL_SAMPLES = SLICE_SIZE * GRID_RESOLUTION;
const REBUILD_MIN_INTERVAL_MS = 28;
const TIME_DOM_INTERVAL_MS = 40;

const BASE_CAMERA_OFFSET = new THREE.Vector3(5.25, 4.05, 6.1).sub(new THREE.Vector3(0, -0.08, 0));
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0, -0.08, 0);
const COLOR_ALBEDO_SCALE = 0.54;

const ORBITAL_SPECS = [
  { symbol: 'α', color: '#2bf0b8', strength: 1.9, radius: 1.48, orbit: [1.68, 1.05, 0.85], freq: [1, 1, 2], start: [1.55, 0.45, 0.55] },
  { symbol: 'β', color: '#2fd4e8', strength: 1.8, radius: 1.44, orbit: [1.65, 1.1, 0.9], freq: [1, 1, 1], start: [-1.5, -0.4, -0.5] },
  { symbol: 'γ', color: '#56f29a', strength: 1.76, radius: 1.38, orbit: [1.25, 1.6, 1.05], freq: [2, 1, 2], start: [0.15, 1.45, 0.8] },
  { symbol: 'δ', color: '#39aef7', strength: 1.71, radius: 1.34, orbit: [1.4, 1.58, 1.1], freq: [1, 2, 1], start: [-0.2, -1.45, -0.8] },
  { symbol: 'ε', color: '#74f2de', strength: 1.66, radius: 1.3, orbit: [1.15, 1.0, 1.62], freq: [2, 2, 1], start: [0.45, -0.25, 1.55] },
  { symbol: 'ζ', color: '#648bff', strength: 1.62, radius: 1.26, orbit: [1.05, 1.3, 1.62], freq: [3, 1, 1], start: [-0.45, 0.25, -1.55] },
].map((spec) => {
  const color = new THREE.Color(spec.color);
  const phase = spec.orbit.map((amplitude, axis) => Math.asin(Math.max(-1, Math.min(1, spec.start[axis] / amplitude))));
  const invRadiusSquared = 1 / (spec.radius * spec.radius);
  return { ...spec, threeColor: color, phase, invRadiusSquared, colorWeight: [spec.strength * color.r, spec.strength * color.g, spec.strength * color.b] };
});

// Corner and edge ordering matches edgeTable/triTable exported by three/addons/objects/MarchingCubes.js.
const CORNER_X = [0, 1, 0, 1, 0, 1, 0, 1];
const CORNER_Y = [0, 0, 1, 1, 0, 0, 1, 1];
const CORNER_Z = [0, 0, 0, 0, 1, 1, 1, 1];
const EDGE_A = [0, 1, 2, 0, 4, 5, 6, 4, 0, 1, 3, 2];
const EDGE_B = [1, 3, 3, 2, 5, 7, 7, 6, 4, 5, 7, 6];
const CORNER_Q_OFFSETS = [0, 1, GRID_RESOLUTION, GRID_RESOLUTION + 1, SLICE_SIZE, SLICE_SIZE + 1, SLICE_SIZE + GRID_RESOLUTION, SLICE_SIZE + GRID_RESOLUTION + 1];
const EDGE_QA = EDGE_A.map((corner) => CORNER_Q_OFFSETS[corner]);
const EDGE_QB = EDGE_B.map((corner) => CORNER_Q_OFFSETS[corner]);
const EDGE_X_START = EDGE_A.map((corner) => CORNER_X[corner] * GRID_STEP);
const EDGE_Y_START = EDGE_A.map((corner) => CORNER_Y[corner] * GRID_STEP);
const EDGE_Z_START = EDGE_A.map((corner) => CORNER_Z[corner] * GRID_STEP);
const EDGE_X_DELTA = EDGE_A.map((corner, edge) => (CORNER_X[EDGE_B[edge]] - CORNER_X[corner]) * GRID_STEP);
const EDGE_Y_DELTA = EDGE_A.map((corner, edge) => (CORNER_Y[EDGE_B[edge]] - CORNER_Y[corner]) * GRID_STEP);
const EDGE_Z_DELTA = EDGE_A.map((corner, edge) => (CORNER_Z[EDGE_B[edge]] - CORNER_Z[corner]) * GRID_STEP);

function wrapTime(value) {
  const wrapped = ((value % LOOP_DURATION) + LOOP_DURATION) % LOOP_DURATION;
  return Math.abs(wrapped) < 1e-12 ? 0 : wrapped;
}

function linearEdgeInterpolation(isolevel, valueA, valueB) {
  const denominator = valueB - valueA;
  if (Math.abs(denominator) < 1e-12) return 0.5;
  const t = (isolevel - valueA) / denominator;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function formatSpeed(speed) {
  return `${Number(speed.toFixed(2))}×`;
}

function startLaboratory() {
  const stage = document.getElementById('stage');
  const canvasHost = document.getElementById('canvas-host');
  const triangleCountEl = document.getElementById('triangle-count');
  const simTimeEl = document.getElementById('sim-time');
  const extractTimeEl = document.getElementById('extract-time');
  const statusPill = document.getElementById('status-pill');
  const statusText = document.getElementById('status-text');
  const playPauseBtn = document.getElementById('play-pause-btn');
  const playPauseLabel = document.getElementById('play-pause-label');
  const playPauseIcon = document.getElementById('play-pause-icon');
  const stepBtn = document.getElementById('step-btn');
  const resetBtn = document.getElementById('reset-btn');
  const isolevelInput = document.getElementById('isolevel-input');
  const isolevelShell = document.getElementById('isolevel-shell');
  const isolevelError = document.getElementById('isolevel-error');
  const timelineSlider = document.getElementById('timeline-slider');
  const timelineCurrent = document.getElementById('timeline-current');
  const speedCurrent = document.getElementById('speed-current');
  const speedButtons = Array.from(document.querySelectorAll('[data-speed]'));
  const guidesToggle = document.getElementById('toggle-guides');
  const cageToggle = document.getElementById('toggle-cage');
  const rotateToggle = document.getElementById('toggle-rotate');

  const orbitalList = document.getElementById('orbital-list');
  ORBITAL_SPECS.forEach((spec, index) => {
    const item = document.createElement('li');
    item.className = 'orbital-item';
    const swatch = document.createElement('span');
    swatch.className = 'orbital-swatch';
    swatch.style.background = spec.color;
    swatch.style.color = spec.color;
    const symbol = document.createElement('span');
    symbol.className = 'orbital-symbol';
    symbol.textContent = spec.symbol;
    item.title = `Emitter ${index + 1} (${spec.symbol}) · orbital frequency ratios ${spec.freq.join(':')}`;
    item.append(swatch, symbol);
    orbitalList.appendChild(item);
  });

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch (error) {
    document.getElementById('webgl-error').hidden = false;
    console.error('Failed to initialize WebGL renderer:', error);
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D metaball isosurface');
  canvasHost.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const roomEnvironment = new RoomEnvironment(renderer);
  const environmentTarget = pmremGenerator.fromScene(roomEnvironment, 0.04);
  scene.environment = environmentTarget.texture;
  roomEnvironment.dispose();
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
  camera.position.copy(DEFAULT_CAMERA_TARGET).add(BASE_CAMERA_OFFSET);

  function computeDefaultCameraPosition(target = new THREE.Vector3()) {
    const aspect = camera.aspect || 1;
    const factor = aspect < 1.0 ? Math.min(1.5, 0.96 / aspect) : 1;
    return target.copy(BASE_CAMERA_OFFSET).multiplyScalar(factor).add(DEFAULT_CAMERA_TARGET);
  }

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(DEFAULT_CAMERA_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.rotateSpeed = 0.78;
  controls.zoomSpeed = 0.9;
  controls.panSpeed = 0.8;
  controls.minDistance = 4.2;
  controls.maxDistance = 28;
  controls.autoRotate = false;
  controls.autoRotateSpeed = 0.8;
  controls.update();
  controls.saveState();

  const hemisphereLight = new THREE.HemisphereLight(0x9feaff, 0x0e2433, 0.3);
  scene.add(hemisphereLight);

  const keyLight = new THREE.DirectionalLight(0xfff6e8, 2.0);
  keyLight.position.set(5.5, 8.5, 6.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -4.5;
  keyLight.shadow.camera.right = 4.5;
  keyLight.shadow.camera.top = 4.5;
  keyLight.shadow.camera.bottom = -4.5;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 24;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.025;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x4fe6ff, 1.5);
  rimLight.position.set(-6.5, 3.5, -5.5);
  scene.add(rimLight);

  const coolFill = new THREE.DirectionalLight(0x6ea8ff, 0.5);
  coolFill.position.set(-4.5, -2.5, 5.5);
  scene.add(coolFill);

  const surfaceMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    metalness: 0.25,
    roughness: 0.17,
    emissive: 0x041c1a,
    emissiveIntensity: 0.1,
    envMapIntensity: 0.6,
    side: THREE.DoubleSide,
  });
  surfaceMaterial.name = 'LitDoubleSidedIsosurface';

  const surfaceMesh = new THREE.Mesh(new THREE.BufferGeometry(), surfaceMaterial);
  surfaceMesh.name = 'MetaballIsosurface';
  surfaceMesh.castShadow = true;
  surfaceMesh.receiveShadow = true;
  surfaceMesh.frustumCulled = false;
  scene.add(surfaceMesh);

  const disposables = [];
  const trackDisposable = (item) => {
    disposables.push(item);
    return item;
  };

  // Bounded domain cage, reference grid, and soft contact shadow.
  const domainGroup = new THREE.Group();
  domainGroup.name = 'BoundedDomain';
  scene.add(domainGroup);

  const cageBox = new THREE.BoxGeometry(DOMAIN_SPAN, DOMAIN_SPAN, DOMAIN_SPAN);
  const cageEdgesGeometry = trackDisposable(new THREE.EdgesGeometry(cageBox));
  cageBox.dispose();
  const cageLines = new THREE.LineSegments(
    cageEdgesGeometry,
    trackDisposable(new THREE.LineBasicMaterial({ color: 0x5d94ad, transparent: true, opacity: 0.2 }))
  );
  domainGroup.add(cageLines);

  const bracketLength = 0.45;
  const bracketPositions = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const x = sx * DOMAIN_HALF_SIZE;
        const y = sy * DOMAIN_HALF_SIZE;
        const z = sz * DOMAIN_HALF_SIZE;
        bracketPositions.push(x, y, z, x - sx * bracketLength, y, z);
        bracketPositions.push(x, y, z, x, y - sy * bracketLength, z);
        bracketPositions.push(x, y, z, x, y, z - sz * bracketLength);
      }
    }
  }
  const bracketGeometry = trackDisposable(new THREE.BufferGeometry());
  bracketGeometry.setAttribute('position', new THREE.Float32BufferAttribute(bracketPositions, 3));
  const bracketLines = new THREE.LineSegments(
    bracketGeometry,
    trackDisposable(new THREE.LineBasicMaterial({ color: 0x5ff2d2, transparent: true, opacity: 0.55 }))
  );
  domainGroup.add(bracketLines);

  const floorGrid = new THREE.GridHelper(DOMAIN_SPAN, 16, 0x3b8496, 0x234a5d);
  floorGrid.position.y = -DOMAIN_HALF_SIZE - 0.002;
  floorGrid.material.transparent = true;
  floorGrid.material.opacity = 0.3;
  floorGrid.material.depthWrite = false;
  trackDisposable(floorGrid.geometry);
  trackDisposable(floorGrid.material);
  domainGroup.add(floorGrid);

  const shadowPlaneGeometry = trackDisposable(new THREE.PlaneGeometry(DOMAIN_SPAN, DOMAIN_SPAN));
  const shadowPlaneMaterial = trackDisposable(new THREE.ShadowMaterial({ opacity: 0.24 }));
  const shadowPlane = new THREE.Mesh(shadowPlaneGeometry, shadowPlaneMaterial);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -DOMAIN_HALF_SIZE - 0.01;
  shadowPlane.receiveShadow = true;
  domainGroup.add(shadowPlane);

  const ringCurve = new THREE.EllipseCurve(0, 0, 2.65, 2.65, 0, Math.PI * 2, false, 0);
  const ringGeometry = trackDisposable(new THREE.BufferGeometry().setFromPoints(ringCurve.getPoints(160)));
  const ringLine = new THREE.LineLoop(
    ringGeometry,
    trackDisposable(new THREE.LineBasicMaterial({ color: 0x4b9ab5, transparent: true, opacity: 0.16 }))
  );
  ringLine.rotation.x = Math.PI / 2;
  domainGroup.add(ringLine);

  // Orbital trajectories and emitter markers.
  const guidesGroup = new THREE.Group();
  guidesGroup.name = 'OrbitalGuides';
  scene.add(guidesGroup);

  const markerGeometry = trackDisposable(new THREE.SphereGeometry(0.07, 18, 12));
  const markerMeshes = ORBITAL_SPECS.map((spec) => {
    const pathPoints = [];
    for (let step = 0; step <= 240; step += 1) {
      const t = (step / 240) * LOOP_DURATION;
      const angle = (t / LOOP_DURATION) * Math.PI * 2;
      pathPoints.push(
        new THREE.Vector3(
          spec.orbit[0] * Math.sin(angle * spec.freq[0] + spec.phase[0]),
          spec.orbit[1] * Math.sin(angle * spec.freq[1] + spec.phase[1]),
          spec.orbit[2] * Math.sin(angle * spec.freq[2] + spec.phase[2])
        )
      );
    }
    const pathGeometry = trackDisposable(new THREE.BufferGeometry().setFromPoints(pathPoints));
    const pathMaterial = trackDisposable(
      new THREE.LineDashedMaterial({
        color: spec.color,
        dashSize: 0.14,
        gapSize: 0.1,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );
    const pathLine = new THREE.Line(pathGeometry, pathMaterial);
    pathLine.computeLineDistances();
    guidesGroup.add(pathLine);

    const marker = new THREE.Mesh(
      markerGeometry,
      trackDisposable(new THREE.MeshBasicMaterial({ color: spec.color }))
    );
    guidesGroup.add(marker);
    return marker;
  });

  // Bounded density field and cached vertex attributes (reused as CPU scratch only).
  const densityField = new Float32Array(TOTAL_SAMPLES);
  const colorField = new Float32Array(TOTAL_SAMPLES * 3);
  const gradientField = new Float32Array(TOTAL_SAMPLES * 3);
  const centerPositions = ORBITAL_SPECS.map(() => new THREE.Vector3());
  const centerRenderPositions = ORBITAL_SPECS.map(() => new THREE.Vector3());

  let scratchCapacityTriangles = 98304;
  let positionScratch = new Float32Array(scratchCapacityTriangles * 9);
  let normalScratch = new Float32Array(scratchCapacityTriangles * 9);
  let colorScratch = new Float32Array(scratchCapacityTriangles * 9);

  const edgePositions = new Float32Array(36);
  const edgeNormals = new Float32Array(36);
  const edgeColors = new Float32Array(36);

  function ensureScratchCapacity(triangleCount) {
    if (triangleCount <= scratchCapacityTriangles) return;
    while (scratchCapacityTriangles < triangleCount) scratchCapacityTriangles *= 2;
    positionScratch = new Float32Array(scratchCapacityTriangles * 9);
    normalScratch = new Float32Array(scratchCapacityTriangles * 9);
    colorScratch = new Float32Array(scratchCapacityTriangles * 9);
  }

  function computeOrbitalCenters(time, output) {
    const omega = (time / LOOP_DURATION) * Math.PI * 2;
    for (let i = 0; i < ORBITAL_SPECS.length; i += 1) {
      const spec = ORBITAL_SPECS[i];
      output[i].set(
        spec.orbit[0] * Math.sin(omega * spec.freq[0] + spec.phase[0]),
        spec.orbit[1] * Math.sin(omega * spec.freq[1] + spec.phase[1]),
        spec.orbit[2] * Math.sin(omega * spec.freq[2] + spec.phase[2])
      );
    }
  }

  function sampleDensityField(time) {
    densityField.fill(0);
    colorField.fill(0);
    computeOrbitalCenters(time, centerPositions);

    const n = GRID_RESOLUTION;
    const half = DOMAIN_HALF_SIZE;
    const h = GRID_STEP;
    const last = n - 1;

    for (let i = 0; i < ORBITAL_SPECS.length; i += 1) {
      const spec = ORBITAL_SPECS[i];
      const center = centerPositions[i];
      const cx = center.x;
      const cy = center.y;
      const cz = center.z;
      const radius = spec.radius;
      const invR2 = spec.invRadiusSquared;
      const strength = spec.strength;
      const cr = spec.threeColor.r * COLOR_ALBEDO_SCALE;
      const cg = spec.threeColor.g * COLOR_ALBEDO_SCALE;
      const cb = spec.threeColor.b * COLOR_ALBEDO_SCALE;

      const minX = Math.max(0, Math.ceil((cx - radius + half) / h));
      const maxX = Math.min(last, Math.floor((cx + radius + half) / h));
      const minY = Math.max(0, Math.ceil((cy - radius + half) / h));
      const maxY = Math.min(last, Math.floor((cy + radius + half) / h));
      const minZ = Math.max(0, Math.ceil((cz - radius + half) / h));
      const maxZ = Math.min(last, Math.floor((cz + radius + half) / h));

      for (let z = minZ; z <= maxZ; z += 1) {
        const dz = -half + z * h - cz;
        const dz2 = dz * dz;
        const zSlice = z * SLICE_SIZE;
        for (let y = minY; y <= maxY; y += 1) {
          const dy = -half + y * h - cy;
          const dzy2 = dz2 + dy * dy;
          const rowBase = zSlice + y * n;
          for (let x = minX; x <= maxX; x += 1) {
            const dx = -half + x * h - cx;
            const r2 = dzy2 + dx * dx;
            if (r2 < radius * radius) {
              const q = 1 - r2 * invR2;
              const weight = strength * q * q * q;
              const index = rowBase + x;
              densityField[index] += weight;
              const c3 = index * 3;
              colorField[c3] += weight * cr;
              colorField[c3 + 1] += weight * cg;
              colorField[c3 + 2] += weight * cb;
            }
          }
        }
      }
    }
  }

  function evaluateDensityAtPoint(x, y, z, time = state.time) {
    const point = new THREE.Vector3(x, y, z);
    let sum = 0;
    for (const spec of ORBITAL_SPECS) {
      const omega = (time / LOOP_DURATION) * Math.PI * 2;
      const cx = spec.orbit[0] * Math.sin(omega * spec.freq[0] + spec.phase[0]);
      const cy = spec.orbit[1] * Math.sin(omega * spec.freq[1] + spec.phase[1]);
      const cz = spec.orbit[2] * Math.sin(omega * spec.freq[2] + spec.phase[2]);
      const dx = point.x - cx;
      const dy = point.y - cy;
      const dz = point.z - cz;
      const r2 = dx * dx + dy * dy + dz * dz;
      const r2Limit = spec.radius * spec.radius;
      if (r2 < r2Limit) {
        const q = 1 - r2 / r2Limit;
        sum += spec.strength * q * q * q;
      }
    }
    return sum;
  }

  function computeOutwardGradients() {
    const n = GRID_RESOLUTION;
    const last = n - 1;
    for (let z = 0; z < n; z += 1) {
      const zPrev = (z > 0 ? z - 1 : 0) * SLICE_SIZE;
      const zNext = (z < last ? z + 1 : last) * SLICE_SIZE;
      const zRow = z * SLICE_SIZE;
      for (let y = 0; y < n; y += 1) {
        const yPrev = (y > 0 ? y - 1 : 0) * n;
        const yNext = (y < last ? y + 1 : last) * n;
        const yRow = zRow + y * n;
        const yMinusRow = zRow + yPrev;
        const yPlusRow = zRow + yNext;
        const zMinusRow = zPrev + y * n;
        const zPlusRow = zNext + y * n;
        for (let x = 0; x < n; x += 1) {
          const xm = x > 0 ? x - 1 : 0;
          const xp = x < last ? x + 1 : last;
          const index = yRow + x;
          if (
            densityField[index] === 0 &&
            densityField[yRow + xm] === 0 &&
            densityField[yRow + xp] === 0 &&
            densityField[yMinusRow + x] === 0 &&
            densityField[yPlusRow + x] === 0 &&
            densityField[zMinusRow + x] === 0 &&
            densityField[zPlusRow + x] === 0
          ) {
            continue;
          }
          const i3 = index * 3;
          gradientField[i3] = densityField[yRow + xm] - densityField[yRow + xp];
          gradientField[i3 + 1] = densityField[yMinusRow + x] - densityField[yPlusRow + x];
          gradientField[i3 + 2] = densityField[zMinusRow + x] - densityField[zPlusRow + x];
        }
      }
    }
  }

  function extractIsosurfaceGeometry(isolevel, time) {
    computeOutwardGradients();

    const n = GRID_RESOLUTION;
    const last = n - 1;
    const cellSize = GRID_STEP;
    const half = DOMAIN_HALF_SIZE;
    const inverseIso = 1 / isolevel;
    let floatsWritten = 0;
    const maxFloats = positionScratch.length;

    for (let z = 0; z < last; z += 1) {
      const zWorld = -half + z * cellSize;
      const zOffset = z * SLICE_SIZE;
      for (let y = 0; y < last; y += 1) {
        const yWorld = -half + y * cellSize;
        const rowOffset = zOffset + y * n;
        for (let x = 0; x < last; x += 1) {
          const q = rowOffset + x;
          const f0 = densityField[q];
          const f1 = densityField[q + 1];
          const f2 = densityField[q + n];
          const f3 = densityField[q + n + 1];
          const f4 = densityField[q + SLICE_SIZE];
          const f5 = densityField[q + SLICE_SIZE + 1];
          const f6 = densityField[q + SLICE_SIZE + n];
          const f7 = densityField[q + SLICE_SIZE + n + 1];

          const cubeIndex =
            (f0 < isolevel ? 1 : 0) |
            (f1 < isolevel ? 2 : 0) |
            (f2 < isolevel ? 8 : 0) |
            (f3 < isolevel ? 4 : 0) |
            (f4 < isolevel ? 16 : 0) |
            (f5 < isolevel ? 32 : 0) |
            (f6 < isolevel ? 128 : 0) |
            (f7 < isolevel ? 64 : 0);

          const edgesMask = edgeTable[cubeIndex];
          if (edgesMask === 0) continue;

          const xWorld = -half + x * cellSize;

          for (let edge = 0; edge < 12; edge += 1) {
            if ((edgesMask & (1 << edge)) === 0) continue;

            const qa = q + EDGE_QA[edge];
            const qb = q + EDGE_QB[edge];
            const t = linearEdgeInterpolation(isolevel, densityField[qa], densityField[qb]);
            const invT = 1 - t;
            const e3 = edge * 3;
            const qa3 = qa * 3;
            const qb3 = qb * 3;

            edgePositions[e3] = xWorld + EDGE_X_START[edge] + t * EDGE_X_DELTA[edge];
            edgePositions[e3 + 1] = yWorld + EDGE_Y_START[edge] + t * EDGE_Y_DELTA[edge];
            edgePositions[e3 + 2] = zWorld + EDGE_Z_START[edge] + t * EDGE_Z_DELTA[edge];

            let nx = gradientField[qa3] * invT + gradientField[qb3] * t;
            let ny = gradientField[qa3 + 1] * invT + gradientField[qb3 + 1] * t;
            let nz = gradientField[qa3 + 2] * invT + gradientField[qb3 + 2] * t;
            const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (length > 1e-12) {
              nx /= length;
              ny /= length;
              nz /= length;
            } else {
              nx = 0;
              ny = 1;
              nz = 0;
            }
            edgeNormals[e3] = nx;
            edgeNormals[e3 + 1] = ny;
            edgeNormals[e3 + 2] = nz;

            edgeColors[e3] = Math.min(1, (colorField[qa3] * invT + colorField[qb3] * t) * inverseIso);
            edgeColors[e3 + 1] = Math.min(1, (colorField[qa3 + 1] * invT + colorField[qb3 + 1] * t) * inverseIso);
            edgeColors[e3 + 2] = Math.min(1, (colorField[qa3 + 2] * invT + colorField[qb3 + 2] * t) * inverseIso);
          }

          const tableRow = cubeIndex * 16;
          for (let i = 0; i < 16; i += 3) {
            const e0 = triTable[tableRow + i];
            if (e0 === -1) break;
            const e1 = triTable[tableRow + i + 1];
            const e2 = triTable[tableRow + i + 2];

            if (floatsWritten + 9 > maxFloats) {
              ensureScratchCapacity(Math.ceil(floatsWritten / 9) + 65536);
              return extractIsosurfaceGeometry(isolevel, time);
            }

            const e0x3 = e0 * 3;
            const e1x3 = e1 * 3;
            const e2x3 = e2 * 3;
            const out = floatsWritten;

            positionScratch[out] = edgePositions[e0x3];
            positionScratch[out + 1] = edgePositions[e0x3 + 1];
            positionScratch[out + 2] = edgePositions[e0x3 + 2];
            positionScratch[out + 3] = edgePositions[e1x3];
            positionScratch[out + 4] = edgePositions[e1x3 + 1];
            positionScratch[out + 5] = edgePositions[e1x3 + 2];
            positionScratch[out + 6] = edgePositions[e2x3];
            positionScratch[out + 7] = edgePositions[e2x3 + 1];
            positionScratch[out + 8] = edgePositions[e2x3 + 2];

            normalScratch[out] = edgeNormals[e0x3];
            normalScratch[out + 1] = edgeNormals[e0x3 + 1];
            normalScratch[out + 2] = edgeNormals[e0x3 + 2];
            normalScratch[out + 3] = edgeNormals[e1x3];
            normalScratch[out + 4] = edgeNormals[e1x3 + 1];
            normalScratch[out + 5] = edgeNormals[e1x3 + 2];
            normalScratch[out + 6] = edgeNormals[e2x3];
            normalScratch[out + 7] = edgeNormals[e2x3 + 1];
            normalScratch[out + 8] = edgeNormals[e2x3 + 2];

            colorScratch[out] = edgeColors[e0x3];
            colorScratch[out + 1] = edgeColors[e0x3 + 1];
            colorScratch[out + 2] = edgeColors[e0x3 + 2];
            colorScratch[out + 3] = edgeColors[e1x3];
            colorScratch[out + 4] = edgeColors[e1x3 + 1];
            colorScratch[out + 5] = edgeColors[e1x3 + 2];
            colorScratch[out + 6] = edgeColors[e2x3];
            colorScratch[out + 7] = edgeColors[e2x3 + 1];
            colorScratch[out + 8] = edgeColors[e2x3 + 2];

            floatsWritten += 9;
          }
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.name = `IsosurfaceGeometry_${state.rebuildCount + 1}`;
    geometry.setAttribute('position', new THREE.BufferAttribute(positionScratch.slice(0, floatsWritten), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normalScratch.slice(0, floatsWritten), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colorScratch.slice(0, floatsWritten), 3));
    geometry.computeBoundingSphere();
    geometry.userData = {
      time,
      isolevel,
      resolution: GRID_RESOLUTION,
      domainHalfSize: DOMAIN_HALF_SIZE,
      triangleCount: floatsWritten / 9,
    };
    return geometry;
  }

  const state = {
    time: DEFAULT_TIME,
    isolevel: DEFAULT_ISOLEVEL,
    speed: DEFAULT_SPEED,
    paused: DEFAULT_PAUSED,
    triangleCount: 0,
    extractTimeMs: 0,
    rebuildCount: 0,
    disposedGeometryCount: 0,
    dirty: true,
  };

  let lastRebuildAt = -Infinity;
  let lastTimeDomAt = -Infinity;
  let timeHoldUntil = -Infinity;

  function updateTimeDom() {
    const formatted = state.time.toFixed(2);
    simTimeEl.textContent = formatted;
    timelineCurrent.textContent = formatted;
    timelineSlider.value = state.time.toFixed(2);
    timelineSlider.style.setProperty('--progress', `${(state.time / LOOP_DURATION) * 100}%`);
    document.body.dataset.simulationTime = formatted;
  }

  function updateTelemetryDom() {
    triangleCountEl.textContent = String(state.triangleCount);
    triangleCountEl.dataset.value = String(state.triangleCount);
    extractTimeEl.textContent = state.extractTimeMs.toFixed(1);
    document.body.dataset.triangleCount = String(state.triangleCount);
  }

  function updateMarkerPositions(time) {
    computeOrbitalCenters(time, centerRenderPositions);
    for (let i = 0; i < markerMeshes.length; i += 1) {
      markerMeshes[i].position.copy(centerRenderPositions[i]);
    }
  }

  function rebuildSurface() {
    const start = performance.now();
    sampleDensityField(state.time);
    const nextGeometry = extractIsosurfaceGeometry(state.isolevel, state.time);

    const supersededGeometry = surfaceMesh.geometry;
    surfaceMesh.geometry = nextGeometry;
    if (supersededGeometry) {
      supersededGeometry.dispose();
      if (state.rebuildCount > 0) state.disposedGeometryCount += 1;
    }

    state.triangleCount = nextGeometry.userData.triangleCount;
    state.extractTimeMs = performance.now() - start;
    state.rebuildCount += 1;
    state.dirty = false;
    lastRebuildAt = performance.now();
    updateTimeDom();
    updateTelemetryDom();
  }

  const PAUSE_ICON_SVG = '<rect x="3.5" y="2.5" width="3" height="11" rx="0.8" fill="currentColor" /><rect x="9.5" y="2.5" width="3" height="11" rx="0.8" fill="currentColor" />';
  const PLAY_ICON_SVG = '<path d="M4 2.5v11l9.5-5.5L4 2.5Z" fill="currentColor" />';

  function setPaused(paused) {
    state.paused = Boolean(paused);
    playPauseLabel.textContent = state.paused ? 'Play' : 'Pause';
    playPauseIcon.innerHTML = state.paused ? PLAY_ICON_SVG : PAUSE_ICON_SVG;
    playPauseBtn.classList.toggle('is-paused', state.paused);
    playPauseBtn.setAttribute('aria-pressed', String(state.paused));
    playPauseBtn.setAttribute('aria-label', state.paused ? 'Play simulation' : 'Pause simulation');
    statusText.textContent = state.paused ? 'Paused' : 'Running';
    statusPill.classList.toggle('is-paused', state.paused);
    statusPill.classList.toggle('is-running', !state.paused);
    document.body.dataset.paused = String(state.paused);
  }

  function updateSpeedControls() {
    for (const button of speedButtons) {
      const buttonSpeed = Number(button.dataset.speed);
      const active = Math.abs(buttonSpeed - state.speed) < 1e-9;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    speedCurrent.textContent = formatSpeed(state.speed);
  }

  function setSpeed(speed) {
    if (!Number.isFinite(speed) || speed <= 0) return false;
    state.speed = speed;
    updateSpeedControls();
    return true;
  }

  function resetCameraView() {
    const dampingEnabled = controls.enableDamping;
    controls.enableDamping = false;
    controls.autoRotate = false;
    controls.update();

    controls.target.copy(DEFAULT_CAMERA_TARGET);
    computeDefaultCameraPosition(camera.position);
    camera.up.set(0, 1, 0);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    controls.update();

    controls.enableDamping = dampingEnabled;
    rotateToggle.checked = false;
  }

  function setIsolevelError(message) {
    if (message) {
      isolevelError.textContent = message;
      isolevelError.hidden = false;
      isolevelShell.classList.add('is-invalid');
      isolevelInput.setAttribute('aria-invalid', 'true');
      isolevelInput.dataset.valid = 'false';
    } else {
      isolevelError.textContent = '';
      isolevelError.hidden = true;
      isolevelShell.classList.remove('is-invalid');
      isolevelInput.setAttribute('aria-invalid', 'false');
      isolevelInput.dataset.valid = 'true';
    }
  }

  function validateIsolevel(rawValue) {
    const text = String(rawValue).trim();
    if (text === '') {
      return { valid: false, reason: `Enter a value from ${ISO_MIN.toFixed(2)} to ${ISO_MAX.toFixed(2)} — isolevel unchanged.` };
    }
    const value = Number(text);
    if (!Number.isFinite(value)) {
      return { valid: false, reason: `Invalid numeric value — isolevel unchanged.` };
    }
    if (value < ISO_MIN) {
      return { valid: false, reason: `Minimum is ${ISO_MIN.toFixed(2)} (got ${text}) — isolevel unchanged.` };
    }
    if (value > ISO_MAX) {
      return { valid: false, reason: `Maximum is ${ISO_MAX.toFixed(2)} (got ${text}) — isolevel unchanged.` };
    }
    return { valid: true, value };
  }

  function applyIsolevel(value) {
    state.isolevel = value;
    state.dirty = true;
    rebuildSurface();
  }

  function handleIsolevelInput() {
    const result = validateIsolevel(isolevelInput.value);
    if (!result.valid) {
      setIsolevelError(result.reason);
      return;
    }
    setIsolevelError('');
    if (Math.abs(result.value - state.isolevel) > 1e-9) {
      applyIsolevel(result.value);
    }
  }

  function commitIsolevelInput() {
    const result = validateIsolevel(isolevelInput.value);
    if (result.valid) {
      setIsolevelError('');
      if (Math.abs(result.value - state.isolevel) > 1e-9) {
        applyIsolevel(result.value);
      } else {
        isolevelInput.value = result.value.toFixed(2);
      }
    } else {
      isolevelInput.value = state.isolevel.toFixed(2);
      setIsolevelError('');
    }
  }

  function setSimulationTime(time) {
    if (!Number.isFinite(time)) return false;
    state.time = wrapTime(time);
    state.dirty = true;
    rebuildSurface();
    return true;
  }

  function togglePlayPause() {
    setPaused(!state.paused);
  }

  function stepSimulation() {
    setPaused(true);
    state.time = wrapTime(state.time + STEP_SECONDS);
    state.dirty = true;
    rebuildSurface();
  }

  function resetLaboratory() {
    state.time = DEFAULT_TIME;
    timeHoldUntil = performance.now() + 90;
    state.isolevel = DEFAULT_ISOLEVEL;
    state.speed = DEFAULT_SPEED;
    setPaused(DEFAULT_PAUSED);
    updateSpeedControls();
    isolevelInput.value = state.isolevel.toFixed(2);
    setIsolevelError('');
    resetCameraView();
    state.dirty = true;
    rebuildSurface();
    updateMarkerPositions(state.time);
    renderer.render(scene, camera);
  }

  playPauseBtn.addEventListener('click', togglePlayPause);
  stepBtn.addEventListener('click', stepSimulation);
  resetBtn.addEventListener('click', resetLaboratory);

  for (const button of speedButtons) {
    button.addEventListener('click', () => {
      setSpeed(Number(button.dataset.speed));
    });
  }

  isolevelInput.addEventListener('input', handleIsolevelInput);
  isolevelInput.addEventListener('change', commitIsolevelInput);
  isolevelInput.addEventListener('blur', () => {
    if (isolevelInput.getAttribute('aria-invalid') === 'true') commitIsolevelInput();
  });
  isolevelInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitIsolevelInput();
      isolevelInput.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      isolevelInput.value = state.isolevel.toFixed(2);
      setIsolevelError('');
      isolevelInput.blur();
    }
  });

  timelineSlider.addEventListener('input', () => {
    const sliderValue = Number(timelineSlider.value);
    if (!Number.isFinite(sliderValue)) return;
    state.time = sliderValue >= LOOP_DURATION ? LOOP_DURATION : Math.max(0, wrapTime(sliderValue));
    state.dirty = true;
    rebuildSurface();
    updateMarkerPositions(state.time);
  });

  guidesToggle.addEventListener('change', () => {
    guidesGroup.visible = guidesToggle.checked;
  });

  cageToggle.addEventListener('change', () => {
    domainGroup.visible = cageToggle.checked;
  });

  rotateToggle.addEventListener('change', () => {
    controls.autoRotate = rotateToggle.checked;
  });

  window.addEventListener('keydown', (event) => {
    const target = event.target;
    if (target instanceof HTMLElement) {
      if (target.matches('input, textarea, select') || target.closest('button')) return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    if (event.code === 'Space') {
      event.preventDefault();
      togglePlayPause();
    } else if (event.key === '.' || event.key.toLowerCase() === 's') {
      event.preventDefault();
      stepSimulation();
    } else if (event.key.toLowerCase() === 'r') {
      event.preventDefault();
      resetLaboratory();
    }
  });

  function resizeRenderer() {
    const rect = stage.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  resizeRenderer();
  resetCameraView();
  controls.saveState();
  const resizeObserver = new ResizeObserver(resizeRenderer);
  resizeObserver.observe(stage);
  window.addEventListener('resize', resizeRenderer);

  setPaused(DEFAULT_PAUSED);
  updateSpeedControls();
  setIsolevelError('');
  guidesGroup.visible = guidesToggle.checked;
  domainGroup.visible = cageToggle.checked;
  rebuildSurface();
  updateMarkerPositions(state.time);
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  renderer.getContext().finish();

  let lastFrameTime = performance.now();
  let animationFrameId = 0;
  let disposed = false;

  function animate(now) {
    if (disposed) return;
    animationFrameId = requestAnimationFrame(animate);

    const elapsedSeconds = Math.max(0, Math.min((now - lastFrameTime) / 1000, 0.5));
    lastFrameTime = now;

    if (!state.paused && now >= timeHoldUntil) {
      state.time = wrapTime(state.time + elapsedSeconds * state.speed);
      state.dirty = true;
      if (now - lastTimeDomAt >= TIME_DOM_INTERVAL_MS) {
        updateTimeDom();
        lastTimeDomAt = now;
      }
    }

    if (state.dirty && now - lastRebuildAt >= REBUILD_MIN_INTERVAL_MS) {
      rebuildSurface();
      lastTimeDomAt = now;
    }

    if (guidesGroup.visible) updateMarkerPositions(state.time);

    controls.update();
    renderer.render(scene, camera);
  }

  animationFrameId = requestAnimationFrame(animate);

  function disposeLaboratory() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(animationFrameId);
    resizeObserver.disconnect();
    window.removeEventListener('resize', resizeRenderer);
    controls.dispose();
    if (surfaceMesh.geometry) surfaceMesh.geometry.dispose();
    surfaceMaterial.dispose();
    for (const item of disposables) item.dispose();
    environmentTarget.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }

  window.addEventListener('pagehide', disposeLaboratory, { once: true });

  const publicApi = {
    get state() {
      return {
        time: state.time,
        isolevel: state.isolevel,
        speed: state.speed,
        paused: state.paused,
        triangleCount: state.triangleCount,
        extractTimeMs: state.extractTimeMs,
        rebuildCount: state.rebuildCount,
        disposedGeometryCount: state.disposedGeometryCount,
        resolution: GRID_RESOLUTION,
        domainHalfSize: DOMAIN_HALF_SIZE,
        loopDuration: LOOP_DURATION,
        geometryUuid: surfaceMesh.geometry.uuid,
        side: surfaceMaterial.side,
      };
    },
    defaults: {
      time: DEFAULT_TIME,
      isolevel: DEFAULT_ISOLEVEL,
      speed: DEFAULT_SPEED,
      paused: DEFAULT_PAUSED,
      cameraPosition: computeDefaultCameraPosition().toArray(),
      cameraTarget: DEFAULT_CAMERA_TARGET.toArray(),
    },
    scene,
    camera,
    controls,
    renderer,
    surfaceMesh,
    surfaceMaterial,
    play: () => setPaused(false),
    pause: () => setPaused(true),
    togglePlay: togglePlayPause,
    step: stepSimulation,
    reset: resetLaboratory,
    evaluateDensity: evaluateDensityAtPoint,
    setSpeed,
    setTime: setSimulationTime,
    setIsolevel: (value) => {
      const result = validateIsolevel(value);
      if (!result.valid) return false;
      applyIsolevel(result.value);
      isolevelInput.value = result.value.toFixed(2);
      setIsolevelError('');
      return true;
    },
    sampleRenderStats() {
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      const width = gl.drawingBufferWidth;
      const height = gl.drawingBufferHeight;
      const pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let covered = 0;
      let surfacePixels = 0;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let surfaceSumR = 0;
      let surfaceSumG = 0;
      let surfaceSumB = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] > 20) {
          covered += 1;
          sumR += pixels[i];
          sumG += pixels[i + 1];
          sumB += pixels[i + 2];
        }
        if (pixels[i + 3] > 200) {
          surfacePixels += 1;
          surfaceSumR += pixels[i];
          surfaceSumG += pixels[i + 1];
          surfaceSumB += pixels[i + 2];
        }
      }
      return {
        width,
        height,
        coveredFraction: covered / (width * height),
        surfaceFraction: surfacePixels / (width * height),
        meanSurfaceR: surfacePixels > 0 ? surfaceSumR / surfacePixels : 0,
        meanSurfaceG: surfacePixels > 0 ? surfaceSumG / surfacePixels : 0,
        meanSurfaceB: surfacePixels > 0 ? surfaceSumB / surfacePixels : 0,
      };
    },
  };

  window.isosurfaceLab = publicApi;
  window.__isosurfaceLab = publicApi;
}

startLaboratory();
