import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  DEFAULT_ISO,
  FIELD_HALF_EXTENT,
  ISO_MAX,
  ISO_MIN,
  ORBIT_SOURCES,
  SIM_DURATION,
  getOrbitalCenters,
  getOrbitPathPoints,
} from './field.js';
import { buildIsosurfaceGeometry } from './marching-cubes.js';

const DEFAULT_SPEED = 1;
const DEFAULT_PLAYING = true;
const STEP_INCREMENT = 0.1;
const MOBILE_BREAKPOINT = 860;

const dom = {
  app: document.getElementById('app'),
  viewport: document.getElementById('viewport'),
  canvas: document.getElementById('scene'),
  triangleCount: document.getElementById('triangle-count'),
  simTime: document.getElementById('sim-time'),
  isoReadout: document.getElementById('iso-readout'),
  gridReadout: document.getElementById('grid-readout'),
  specResolution: document.getElementById('spec-resolution'),
  liveChip: document.getElementById('live-chip'),
  liveChipText: document.getElementById('live-chip-text'),
  engineStatusText: document.getElementById('engine-status-text'),
  isoForm: document.getElementById('iso-form'),
  isoEntry: document.getElementById('iso-entry'),
  isoField: document.getElementById('iso-field'),
  isoInput: document.getElementById('iso-input'),
  isoError: document.getElementById('iso-error'),
  isoHint: document.getElementById('iso-hint'),
  isoMarker: document.getElementById('iso-marker'),
  isoMinLabel: document.getElementById('iso-min-label'),
  isoMaxLabel: document.getElementById('iso-max-label'),
  timelineRange: document.getElementById('timeline-range'),
  timelineReadout: document.getElementById('timeline-readout'),
  timelineDuration: document.getElementById('timeline-duration'),
  playPause: document.getElementById('play-pause'),
  playLabel: document.getElementById('play-label'),
  stepButton: document.getElementById('step-btn'),
  resetButton: document.getElementById('reset-btn'),
  speedButtons: Array.from(document.querySelectorAll('.segmented button[data-speed]')),
};

const isCompactLayout = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT}px)`).matches;

const state = {
  time: 0,
  isoLevel: DEFAULT_ISO,
  speed: DEFAULT_SPEED,
  playing: DEFAULT_PLAYING,
  resolution: isCompactLayout ? 34 : 44,
  rebuildInterval: isCompactLayout ? 1000 / 24 : 1000 / 30,
  triangleCount: 0,
  isScrubbing: false,
};

let lastFrameStamp = performance.now();
let lastRebuildStamp = performance.now();
let needsRebuild = false;

function initStaticLabels() {
  const isoRangeText = `${ISO_MIN.toFixed(2)} and ${ISO_MAX.toFixed(2)}`;
  dom.isoMinLabel.textContent = ISO_MIN.toFixed(2);
  dom.isoMaxLabel.textContent = ISO_MAX.toFixed(2);
  dom.isoHint.textContent = `Enter a number between ${isoRangeText}.`;
  dom.isoInput.value = DEFAULT_ISO.toFixed(2);
  dom.timelineRange.max = String(SIM_DURATION);
  dom.timelineDuration.textContent = SIM_DURATION.toFixed(2);

  const resolutionLabel = `${state.resolution}³`;
  dom.gridReadout.textContent = resolutionLabel;
  dom.specResolution.textContent = resolutionLabel;
}

function initialize() {
  initStaticLabels();

  const renderer = new THREE.WebGLRenderer({
    canvas: dom.canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
  const defaultCameraPosition = new THREE.Vector3(3.7, 2.75, 5.0);
  const defaultCameraTarget = new THREE.Vector3(0, -0.05, 0);
  camera.position.copy(defaultCameraPosition);
  camera.lookAt(defaultCameraTarget);

  const controls = new OrbitControls(camera, dom.canvas);
  controls.target.copy(defaultCameraTarget);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.rotateSpeed = 0.68;
  controls.zoomSpeed = 0.75;
  controls.panSpeed = 0.6;
  controls.minDistance = 4.1;
  controls.maxDistance = 11.5;
  controls.minPolarAngle = Math.PI * 0.12;
  controls.maxPolarAngle = Math.PI * 0.88;
  controls.update();
  controls.saveState();

  const hemisphereLight = new THREE.HemisphereLight(0xcafaf6, 0x061015, 1.15);
  scene.add(hemisphereLight);

  const keyLight = new THREE.DirectionalLight(0xf1fffc, 3.1);
  keyLight.position.set(4.4, 6.2, 5.2);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x5984ff, 2.0);
  fillLight.position.set(-5.2, -1.4, 3.2);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffa96b, 2.15);
  rimLight.position.set(-3.8, 2.4, -5.4);
  scene.add(rimLight);

  const sparkLight = new THREE.PointLight(0x83fff2, 7, 10, 2);
  sparkLight.position.set(1.4, 2.8, 2.4);
  scene.add(sparkLight);

  const surfaceMaterial = new THREE.MeshStandardMaterial({
    color: 0x66eadb,
    roughness: 0.28,
    metalness: 0.16,
    emissive: 0x07343a,
    emissiveIntensity: 0.65,
    side: THREE.DoubleSide,
    dithering: true,
  });

  const surfaceMesh = new THREE.Mesh(new THREE.BufferGeometry(), surfaceMaterial);
  surfaceMesh.name = 'MetaballIsosurface';
  scene.add(surfaceMesh);

  const boundingBoxGeometry = new THREE.BoxGeometry(
    FIELD_HALF_EXTENT * 2,
    FIELD_HALF_EXTENT * 2,
    FIELD_HALF_EXTENT * 2,
  );
  const boundingBoxEdges = new THREE.EdgesGeometry(boundingBoxGeometry);
  boundingBoxGeometry.dispose();
  const boundingBoxMaterial = new THREE.LineDashedMaterial({
    color: 0x88e8df,
    transparent: true,
    opacity: 0.24,
    dashSize: 0.075,
    gapSize: 0.055,
    depthWrite: false,
  });
  const boundingBox = new THREE.LineSegments(boundingBoxEdges, boundingBoxMaterial);
  boundingBox.computeLineDistances();
  scene.add(boundingBox);

  const stageGroup = new THREE.Group();
  stageGroup.position.y = -FIELD_HALF_EXTENT - 0.035;

  const ringConfigs = [
    { radius: 0.86, opacity: 0.15 },
    { radius: 1.28, opacity: 0.1 },
    { radius: 1.7, opacity: 0.065 },
  ];
  for (const ringConfig of ringConfigs) {
    const segments = 128;
    const points = [];
    for (let index = 0; index < segments; index += 1) {
      const angle = (index / segments) * Math.PI * 2;
      points.push(
        new THREE.Vector3(
          Math.cos(angle) * ringConfig.radius,
          0,
          Math.sin(angle) * ringConfig.radius,
        ),
      );
    }
    const ringGeometry = new THREE.BufferGeometry().setFromPoints(points);
    const ringMaterial = new THREE.LineBasicMaterial({
      color: 0x7ae6dc,
      transparent: true,
      opacity: ringConfig.opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    stageGroup.add(new THREE.LineLoop(ringGeometry, ringMaterial));
  }

  const tickPositions = [];
  for (let index = 0; index < 48; index += 1) {
    const angle = (index / 48) * Math.PI * 2;
    const outerRadius = index % 6 === 0 ? 1.79 : 1.74;
    tickPositions.push(
      Math.cos(angle) * 1.67,
      0,
      Math.sin(angle) * 1.67,
      Math.cos(angle) * outerRadius,
      0,
      Math.sin(angle) * outerRadius,
    );
  }
  const tickGeometry = new THREE.BufferGeometry();
  tickGeometry.setAttribute('position', new THREE.Float32BufferAttribute(tickPositions, 3));
  const tickMaterial = new THREE.LineBasicMaterial({
    color: 0x88e9e0,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  stageGroup.add(new THREE.LineSegments(tickGeometry, tickMaterial));
  scene.add(stageGroup);

  for (const source of ORBIT_SOURCES) {
    const pathPoints = getOrbitPathPoints(source, FIELD_HALF_EXTENT, 180);
    const pathGeometry = new THREE.BufferGeometry();
    pathGeometry.setAttribute('position', new THREE.BufferAttribute(pathPoints, 3));
    const pathMaterial = new THREE.LineBasicMaterial({
      color: new THREE.Color(source.color),
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    scene.add(new THREE.LineLoop(pathGeometry, pathMaterial));
  }

  const markerGeometry = new THREE.SphereGeometry(0.024, 10, 10);
  const centerMarkers = ORBIT_SOURCES.map((source) => {
    const markerMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(source.color),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const marker = new THREE.Mesh(markerGeometry, markerMaterial);
    scene.add(marker);
    return marker;
  });

  const starCount = 150;
  const starPositions = new Float32Array(starCount * 3);
  let randomSeed = 1337;
  const nextRandom = () => {
    randomSeed = (randomSeed * 1664525 + 1013904223) >>> 0;
    return randomSeed / 4294967296;
  };
  for (let index = 0; index < starCount; index += 1) {
    const radius = 1.9 + nextRandom() * 2.4;
    const theta = nextRandom() * Math.PI * 2;
    const phi = Math.acos(2 * nextRandom() - 1);
    const offset = index * 3;
    starPositions[offset] = radius * Math.sin(phi) * Math.cos(theta);
    starPositions[offset + 1] = radius * Math.cos(phi);
    starPositions[offset + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMaterial = new THREE.PointsMaterial({
    color: 0xa9e8e4,
    size: 0.018,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  scene.add(new THREE.Points(starGeometry, starMaterial));

  function updateCenterMarkers(centers) {
    for (let index = 0; index < centers.length; index += 1) {
      const center = centers[index];
      centerMarkers[index].position.set(center.x, center.y, center.z);
    }
  }

  function rebuildSurface() {
    try {
      const centers = getOrbitalCenters(state.time);
      const result = buildIsosurfaceGeometry({
        resolution: state.resolution,
        isoLevel: state.isoLevel,
        centers,
        halfExtent: FIELD_HALF_EXTENT,
      });

      const previousGeometry = surfaceMesh.geometry;
      surfaceMesh.geometry = result.geometry;
      previousGeometry.dispose();
      surfaceMesh.visible = result.triangleCount > 0;
      updateCenterMarkers(centers);

      state.triangleCount = result.triangleCount;
      dom.triangleCount.textContent = String(result.triangleCount);
      return result;
    } catch (error) {
      console.error('Unable to rebuild the isosurface geometry.', error);
      return null;
    }
  }

  function rebuildNow() {
    const result = rebuildSurface();
    needsRebuild = false;
    lastRebuildStamp = performance.now();
    return result;
  }

  function syncIsoUi() {
    dom.isoReadout.textContent = state.isoLevel.toFixed(2);
    dom.app.dataset.isolevel = state.isoLevel.toFixed(2);
    const position = (state.isoLevel - ISO_MIN) / (ISO_MAX - ISO_MIN);
    const clampedPosition = Math.max(0, Math.min(1, position));
    dom.isoMarker.style.left = `${(clampedPosition * 100).toFixed(2)}%`;
  }

  function syncSpeedUi() {
    for (const button of dom.speedButtons) {
      const buttonSpeed = Number(button.dataset.speed);
      const isActive = Math.abs(buttonSpeed - state.speed) < 1e-9;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    }
    dom.app.dataset.speed = String(state.speed);
  }

  function syncPlaybackUi() {
    const actionLabel = state.playing ? 'Pause' : 'Play';
    dom.playLabel.textContent = actionLabel;
    dom.playPause.dataset.state = state.playing ? 'playing' : 'paused';
    dom.playPause.setAttribute(
      'aria-label',
      state.playing ? 'Pause simulation' : 'Play simulation',
    );
    dom.app.dataset.playing = String(state.playing);
    document.body.classList.toggle('is-paused', !state.playing);
    dom.liveChip.classList.toggle('is-paused', !state.playing);
    dom.liveChipText.textContent = state.playing ? 'Live field' : 'Field paused';
    dom.engineStatusText.textContent = state.playing ? 'Live' : 'Paused';
  }

  function syncTimeUi(updateSlider = true) {
    const clampedTime = Math.max(0, Math.min(SIM_DURATION, state.time));
    const formattedTime = clampedTime.toFixed(2).padStart(5, '0');
    dom.simTime.textContent = formattedTime;
    dom.timelineReadout.textContent = formattedTime;
    if (updateSlider) {
      dom.timelineRange.value = clampedTime.toFixed(2);
    }
    const progress = (clampedTime / SIM_DURATION) * 100;
    dom.timelineRange.style.setProperty('--progress', `${progress.toFixed(2)}%`);
  }

  function clearIsoError() {
    dom.isoInput.removeAttribute('aria-invalid');
    dom.isoField.classList.remove('is-invalid');
    dom.isoEntry.classList.remove('is-shaking');
    dom.isoError.textContent = '';
    dom.isoError.classList.remove('is-visible');
  }

  function showIsoError(message) {
    dom.isoInput.setAttribute('aria-invalid', 'true');
    dom.isoField.classList.add('is-invalid');
    dom.isoError.textContent = message;
    dom.isoError.classList.add('is-visible');
    dom.isoEntry.classList.remove('is-shaking');
    void dom.isoEntry.offsetWidth;
    dom.isoEntry.classList.add('is-shaking');
  }

  function parseIsoValue(rawValue) {
    const trimmed = String(rawValue).trim();
    const rangeMessage = `${ISO_MIN.toFixed(2)} and ${ISO_MAX.toFixed(2)}`;

    if (trimmed === '') {
      return { valid: false, message: `Enter an isolevel between ${rangeMessage}.` };
    }

    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) {
      return { valid: false, message: `Invalid entry — use a number between ${rangeMessage}.` };
    }

    const value = Number(trimmed);
    if (!Number.isFinite(value) || value < ISO_MIN || value > ISO_MAX) {
      return { valid: false, message: `Out of range — use a value between ${rangeMessage}.` };
    }

    return { valid: true, value: Math.round(value * 100) / 100 };
  }

  function commitIsoInput() {
    const parsed = parseIsoValue(dom.isoInput.value);
    if (!parsed.valid) {
      showIsoError(parsed.message);
      return;
    }

    clearIsoError();
    dom.isoInput.value = parsed.value.toFixed(2);

    if (Math.abs(parsed.value - state.isoLevel) > 1e-9) {
      state.isoLevel = parsed.value;
      syncIsoUi();
      rebuildNow();
    }
  }

  function togglePlayback() {
    state.playing = !state.playing;
    syncPlaybackUi();
    lastFrameStamp = performance.now();
    if (!state.playing) {
      rebuildNow();
    }
  }

  function stepSimulation() {
    state.time = (state.time + STEP_INCREMENT) % SIM_DURATION;
    syncTimeUi();
    rebuildNow();
    lastFrameStamp = performance.now();
  }

  function setSpeed(nextSpeed) {
    if (!Number.isFinite(nextSpeed) || nextSpeed <= 0) return;
    state.speed = nextSpeed;
    syncSpeedUi();
  }

  function resetSimulation() {
    state.time = 0;
    state.isoLevel = DEFAULT_ISO;
    state.speed = DEFAULT_SPEED;
    state.playing = DEFAULT_PLAYING;
    state.isScrubbing = false;

    clearIsoError();
    dom.isoInput.value = DEFAULT_ISO.toFixed(2);
    syncIsoUi();
    syncTimeUi();
    syncSpeedUi();
    syncPlaybackUi();

    const previousDamping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.reset();
    controls.enableDamping = previousDamping;
    controls.update();

    rebuildNow();
    lastFrameStamp = performance.now();
  }

  dom.isoForm.addEventListener('submit', (event) => {
    event.preventDefault();
    commitIsoInput();
  });

  dom.isoInput.addEventListener('change', () => {
    commitIsoInput();
  });

  dom.isoInput.addEventListener('input', () => {
    if (dom.isoInput.hasAttribute('aria-invalid')) {
      clearIsoError();
    }
  });

  dom.timelineRange.addEventListener('pointerdown', () => {
    state.isScrubbing = true;
  });

  dom.timelineRange.addEventListener('input', () => {
    const nextTime = Number(dom.timelineRange.value);
    if (!Number.isFinite(nextTime)) return;
    state.time = Math.max(0, Math.min(SIM_DURATION, nextTime));
    syncTimeUi(false);
    rebuildNow();
  });

  const endScrubbing = () => {
    if (!state.isScrubbing) return;
    state.isScrubbing = false;
    lastFrameStamp = performance.now();
  };
  window.addEventListener('pointerup', endScrubbing);
  window.addEventListener('pointercancel', endScrubbing);
  window.addEventListener('blur', endScrubbing);
  document.addEventListener('visibilitychange', () => {
    lastFrameStamp = performance.now();
  });

  dom.playPause.addEventListener('click', togglePlayback);
  dom.stepButton.addEventListener('click', stepSimulation);
  dom.resetButton.addEventListener('click', resetSimulation);

  for (const button of dom.speedButtons) {
    button.addEventListener('click', () => {
      setSpeed(Number(button.dataset.speed));
    });
  }

  function resizeRenderer() {
    const width = dom.viewport.clientWidth;
    const height = dom.viewport.clientHeight;
    if (width <= 0 || height <= 0) return;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  const resizeObserver = new ResizeObserver(resizeRenderer);
  resizeObserver.observe(dom.viewport);
  window.addEventListener('resize', resizeRenderer);

  function animate(now) {
    requestAnimationFrame(animate);

    const elapsed = Math.max(0, (now - lastFrameStamp) / 1000);
    const delta = Math.min(elapsed, 0.25);
    lastFrameStamp = now;

    if (state.playing && !state.isScrubbing) {
      state.time += delta * state.speed;
      if (state.time >= SIM_DURATION) {
        state.time %= SIM_DURATION;
      }
      syncTimeUi();
      needsRebuild = true;
    }

    if (needsRebuild && (!state.playing || now - lastRebuildStamp >= state.rebuildInterval)) {
      rebuildSurface();
      needsRebuild = false;
      lastRebuildStamp = now;
    }

    controls.update();
    renderer.render(scene, camera);
  }

  syncIsoUi();
  syncSpeedUi();
  syncPlaybackUi();
  syncTimeUi();
  resizeRenderer();
  rebuildNow();

  lastFrameStamp = performance.now();
  requestAnimationFrame(animate);
}

function showFatalError(error) {
  console.error('Unable to initialize the Isosurface Laboratory.', error);
  dom.viewport.classList.add('webgl-error');
  dom.canvas.remove();
  const fallback = document.createElement('div');
  fallback.className = 'webgl-fallback';
  fallback.textContent =
    'WebGL could not be initialized. Enable hardware acceleration or open this page in a WebGL-capable browser.';
  dom.viewport.appendChild(fallback);
  dom.triangleCount.textContent = '0';
  dom.playPause.disabled = true;
  dom.stepButton.disabled = true;
  dom.resetButton.disabled = true;
}

try {
  initialize();
} catch (error) {
  showFatalError(error);
}
