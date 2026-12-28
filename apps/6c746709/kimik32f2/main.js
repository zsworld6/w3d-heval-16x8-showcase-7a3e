import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DEFAULTS = Object.freeze({
  amplitude: 12,
  wavelength: 42,
  phase: 0,
  resolution: 80,
});

const WORLD_SIZE = 136;
const HALF_WORLD = WORLD_SIZE / 2;
const SURFACE_SIZE = 158;
const SEA_LEVEL = 0;
const TAU = Math.PI * 2;
const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const DEFAULT_HINT = 'Edits apply on Rebuild. Invalid input never alters the live mesh.';

const viewport = document.getElementById('viewport');
const fallback = document.getElementById('webgl-fallback');

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });
} catch (error) {
  fallback.hidden = false;
  console.warn('WebGL initialization failed:', error);
}

if (renderer) {
  initWorkbench(renderer);
}

function initWorkbench(glRenderer) {
  const form = document.getElementById('terrain-form');
  const validationMessage = document.getElementById('validation-message');
  const resetButton = document.getElementById('reset');
  const terrainStatus = document.getElementById('terrain-status');
  const terrainStatusChip = document.getElementById('terrain-status-chip');
  const applyHint = document.getElementById('apply-hint');
  const probePanel = document.getElementById('probe-panel');
  const probeBadge = document.getElementById('probe-badge');
  const probeEmpty = document.getElementById('probe-empty');
  const probeStatus = document.getElementById('probe-status');
  const probeReadout = document.getElementById('probe-readout');
  const probeVertexIndex = document.getElementById('probe-vertex-index');
  const probeGridIndex = document.getElementById('probe-grid-index');
  const probeX = document.getElementById('probe-x');
  const probeY = document.getElementById('probe-y');
  const probeZ = document.getElementById('probe-z');
  const probeSummary = document.getElementById('probe-summary');
  const probeAnnouncer = document.getElementById('probe-announcer');
  const probeTag = document.getElementById('probe-tag');
  const probeTagTitle = document.getElementById('probe-tag-title');
  const probeTagCoords = document.getElementById('probe-tag-coords');

  const fieldSpecs = [
    {
      key: 'amplitude',
      label: 'Amplitude',
      input: document.getElementById('amplitude'),
      min: 1,
      max: 40,
      integer: false,
      rangeText: 'between 1 and 40 m',
    },
    {
      key: 'wavelength',
      label: 'Wavelength',
      input: document.getElementById('wavelength'),
      min: 8,
      max: 140,
      integer: false,
      rangeText: 'between 8 and 140 m',
    },
    {
      key: 'phase',
      label: 'Phase',
      input: document.getElementById('phase'),
      min: -360,
      max: 360,
      integer: false,
      rangeText: 'between -360 and 360 degrees',
    },
    {
      key: 'resolution',
      label: 'Grid resolution',
      input: document.getElementById('grid-resolution'),
      min: 16,
      max: 200,
      integer: true,
      rangeText: 'between 16 and 200',
    },
  ];

  const fieldByKey = Object.fromEntries(fieldSpecs.map((spec) => [spec.key, spec]));

  glRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  glRenderer.setSize(viewport.clientWidth || window.innerWidth, viewport.clientHeight || window.innerHeight, false);
  glRenderer.outputColorSpace = THREE.SRGBColorSpace;
  glRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  glRenderer.toneMappingExposure = 1.12;
  glRenderer.shadowMap.enabled = true;
  glRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
  glRenderer.domElement.id = 'seabed-canvas';
  glRenderer.domElement.className = 'webgl-canvas';
  glRenderer.domElement.dataset.testid = 'seabed-canvas';
  glRenderer.domElement.tabIndex = 0;
  glRenderer.domElement.setAttribute('role', 'application');
  glRenderer.domElement.setAttribute(
    'aria-label',
    'Interactive 3D seabed terrain. Drag to orbit, scroll to zoom, and click the seabed to place a probe at the nearest vertex.',
  );
  viewport.appendChild(glRenderer.domElement);
  const canvas = glRenderer.domElement;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x071a25);
  scene.fog = new THREE.Fog(0x071a25, 175, 440);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 1200);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.rotateSpeed = 0.62;
  controls.zoomSpeed = 0.85;
  controls.panSpeed = 0.65;
  controls.screenSpacePanning = true;
  controls.minDistance = 52;
  controls.maxDistance = 380;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = Math.PI * 0.475;

  addBackdrop(scene);
  const lights = addLighting(scene);
  const sea = addSeaLevel(scene);
  const particles = addSuspendedParticles(scene);

  const terrainMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.03,
    emissive: new THREE.Color(0x062630),
    emissiveIntensity: 0.26,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

  const terrainMesh = new THREE.Mesh(new THREE.BufferGeometry(), terrainMaterial);
  terrainMesh.name = 'seabed-terrain';
  terrainMesh.castShadow = true;
  terrainMesh.receiveShadow = true;
  terrainMesh.frustumCulled = false;
  scene.add(terrainMesh);

  const wireMaterial = new THREE.LineBasicMaterial({
    color: 0x9bf5e8,
    transparent: true,
    opacity: 0.075,
    depthWrite: false,
  });
  const wireframeMesh = new THREE.LineSegments(new THREE.BufferGeometry(), wireMaterial);
  wireframeMesh.name = 'terrain-grid-overlay';
  wireframeMesh.raycast = () => {};
  wireframeMesh.renderOrder = 2;
  terrainMesh.add(wireframeMesh);

  const skirtMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const skirtMesh = new THREE.Mesh(new THREE.BufferGeometry(), skirtMaterial);
  skirtMesh.name = 'terrain-cutaway-skirt';
  skirtMesh.receiveShadow = true;
  skirtMesh.castShadow = true;
  skirtMesh.frustumCulled = false;
  scene.add(skirtMesh);

  const bottomGeometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE);
  bottomGeometry.rotateX(-Math.PI / 2);
  const bottomCap = new THREE.Mesh(
    bottomGeometry,
    new THREE.MeshStandardMaterial({ color: 0x061b26, roughness: 1, metalness: 0 }),
  );
  bottomCap.name = 'terrain-base-cap';
  bottomCap.position.y = -60;
  scene.add(bottomCap);

  const probeVisual = createProbeMarker();
  const probeMarker = probeVisual.group;
  scene.add(probeMarker);

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const tagAnchor = new THREE.Vector3();
  const projectionTemp = new THREE.Vector3();
  const zVector = new THREE.Vector3(0, 0, 1);

  let appliedParams = { ...DEFAULTS };
  let activeProbe = null;
  let terrainVersion = 0;
  let confirmTimer = null;
  let portraitLayout = null;

  configureCamera(true);
  rebuildTerrain(appliedParams);
  updateInputsFromParams(appliedParams);
  setProbeDomIdle();
  updateDirtyStatus();

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    rebuildFromInputs();
  });

  resetButton.addEventListener('click', () => {
    resetToDefaults();
  });

  for (const spec of fieldSpecs) {
    spec.input.addEventListener('input', () => {
      clearValidation();
      clearConfirmation();
      updateDirtyStatus();
    });
  }

  canvas.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      probeAtClientPoint(rect.left + rect.width * 0.52, rect.top + rect.height * 0.48);
    }
  });

  installPointerProbeHandling();

  window.addEventListener('resize', onResize);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', onResize);
  }

  const clock = new THREE.Clock();
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function animate() {
    requestAnimationFrame(animate);
    const elapsed = clock.getElapsedTime();
    controls.update();

    if (!reduceMotion) {
      sea.material.opacity = 0.2 + Math.sin(elapsed * 0.75) * 0.012;
      particles.rotation.y = Math.sin(elapsed * 0.035) * 0.045;
      particles.position.y = Math.sin(elapsed * 0.23) * 0.35;
      if (activeProbe) {
        const pulse = 1 + Math.sin(elapsed * 3.4) * 0.13;
        probeVisual.halo.scale.setScalar(pulse);
        probeVisual.light.intensity = 10 + Math.sin(elapsed * 3.4) * 2;
      }
    }

    updateProbeTagPosition();
    glRenderer.render(scene, camera);
  }

  animate();

  function sampleHeight(x, z, params) {
    const k = TAU / params.wavelength;
    const phase = (params.phase * Math.PI) / 180;
    const u = x * k + phase;
    const v = z * k * 0.92 - phase * 0.65;
    const warpX = 0.48 * Math.sin(v * 0.71 + phase * 0.35);
    const warpZ = 0.42 * Math.cos(u * 0.63 - phase * 0.4);
    const primary = Math.sin(u + warpX) * Math.cos(v + warpZ);
    const crossWave = Math.sin(u * 0.74 + v * 0.68 + phase * 0.8);
    const ridgeWave = Math.cos(Math.hypot(x * 0.88, z * 1.12) * k * 0.58 - phase);
    const wave = 0.56 * primary + 0.29 * crossWave + 0.15 * ridgeWave;
    const baseDepth = -(25 + params.amplitude * 0.62);
    return baseDepth + wave * params.amplitude;
  }

  function buildTerrainGeometry(params) {
    const resolution = params.resolution;
    const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, resolution, resolution);
    geometry.rotateX(-Math.PI / 2);

    const positions = geometry.attributes.position;
    let minHeight = Infinity;
    let maxHeight = -Infinity;

    for (let index = 0; index < positions.count; index += 1) {
      const x = positions.getX(index);
      const z = positions.getZ(index);
      const height = sampleHeight(x, z, params);
      positions.setY(index, height);
      if (height < minHeight) minHeight = height;
      if (height > maxHeight) maxHeight = height;
    }

    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.attributes.normal.needsUpdate = true;

    const normals = geometry.attributes.normal;
    const colors = new Float32Array(positions.count * 3);
    const stops = [
      { at: 0, color: new THREE.Color(0x16425b) },
      { at: 0.36, color: new THREE.Color(0x1d7378) },
      { at: 0.7, color: new THREE.Color(0x54a58f) },
      { at: 1, color: new THREE.Color(0xc9c38f) },
    ];
    const rockColor = new THREE.Color(0x345f6b);
    const mixed = new THREE.Color();
    const span = Math.max(maxHeight - minHeight, 0.001);

    for (let index = 0; index < positions.count; index += 1) {
      const normalized = THREE.MathUtils.clamp((positions.getY(index) - minHeight) / span, 0, 1);
      let lower = stops[0];
      let upper = stops[stops.length - 1];
      for (let stopIndex = 0; stopIndex < stops.length - 1; stopIndex += 1) {
        if (normalized >= stops[stopIndex].at && normalized <= stops[stopIndex + 1].at) {
          lower = stops[stopIndex];
          upper = stops[stopIndex + 1];
          break;
        }
      }
      const localT = (normalized - lower.at) / Math.max(upper.at - lower.at, 0.0001);
      mixed.copy(lower.color).lerp(upper.color, localT);
      const steepness = THREE.MathUtils.clamp((1 - normals.getY(index)) * 1.8, 0, 0.32);
      mixed.lerp(rockColor, steepness);
      colors[index * 3] = mixed.r;
      colors[index * 3 + 1] = mixed.g;
      colors[index * 3 + 2] = mixed.b;
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    return { geometry, minHeight, maxHeight };
  }

  function buildSkirtGeometry(terrainGeometry, resolution, minHeight) {
    const positions = terrainGeometry.attributes.position;
    const rowLength = resolution + 1;
    const bottomY = minHeight - 11;
    const perimeter = [];

    for (let x = 0; x <= resolution; x += 1) perimeter.push(x);
    for (let z = 1; z <= resolution; z += 1) perimeter.push(z * rowLength + resolution);
    for (let x = resolution - 1; x >= 0; x -= 1) perimeter.push(resolution * rowLength + x);
    for (let z = resolution - 1; z >= 1; z -= 1) perimeter.push(z * rowLength);

    const vertices = [];
    const colors = [];
    const topColor = new THREE.Color(0x164852);
    const bottomColor = new THREE.Color(0x061923);
    const tempColor = new THREE.Color();

    const pushVertex = (index, y, colorMix) => {
      vertices.push(positions.getX(index), y, positions.getZ(index));
      tempColor.copy(topColor).lerp(bottomColor, colorMix);
      colors.push(tempColor.r, tempColor.g, tempColor.b);
    };

    for (let segment = 0; segment < perimeter.length; segment += 1) {
      const a = perimeter[segment];
      const b = perimeter[(segment + 1) % perimeter.length];
      pushVertex(a, positions.getY(a), 0);
      pushVertex(b, positions.getY(b), 0);
      pushVertex(b, bottomY, 1);

      pushVertex(a, positions.getY(a), 0);
      pushVertex(b, bottomY, 1);
      pushVertex(a, bottomY, 1);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return { geometry, bottomY };
  }

  function rebuildTerrain(params) {
    const next = buildTerrainGeometry(params);
    const previousGeometry = terrainMesh.geometry;
    terrainMesh.geometry = next.geometry;
    terrainMesh.geometry.computeVertexNormals();
    previousGeometry.dispose();

    const nextWireGeometry = new THREE.WireframeGeometry(next.geometry);
    wireframeMesh.geometry.dispose();
    wireframeMesh.geometry = nextWireGeometry;

    const skirt = buildSkirtGeometry(next.geometry, params.resolution, next.minHeight);
    skirtMesh.geometry.dispose();
    skirtMesh.geometry = skirt.geometry;
    bottomCap.position.y = skirt.bottomY;
    bottomCap.updateMatrixWorld();

    terrainVersion += 1;
    terrainMesh.userData = {
      parameters: { ...params },
      gridResolution: params.resolution,
      vertexCount: next.geometry.attributes.position.count,
      minHeight: next.minHeight,
      maxHeight: next.maxHeight,
      seaLevel: SEA_LEVEL,
      normalsRecomputed: true,
      terrainVersion,
    };
    terrainMesh.updateMatrixWorld(true);

    document.getElementById('vertex-count').textContent = next.geometry.attributes.position.count.toLocaleString('en-US');
    document.getElementById('grid-size-readout').textContent = `${params.resolution} × ${params.resolution}`;
    document.getElementById('depth-min').textContent = `${next.minHeight.toFixed(1)} m`;
    document.getElementById('depth-max').textContent = `${next.maxHeight.toFixed(1)} m`;
    canvas.dataset.terrainVersion = String(terrainVersion);
    canvas.dataset.vertexCount = String(next.geometry.attributes.position.count);
  }

  function validateInputs() {
    const values = {};
    const errors = [];
    const invalidSpecs = [];

    for (const spec of fieldSpecs) {
      const raw = spec.input.value.trim();
      let message = '';

      if (!raw || !NUMBER_PATTERN.test(raw)) {
        message = `${spec.label} must be a number (${spec.rangeText}).`;
      } else {
        const value = Number(raw);
        if (!Number.isFinite(value)) {
          message = `${spec.label} must be a finite number (${spec.rangeText}).`;
        } else if (spec.integer && !Number.isInteger(value)) {
          message = `${spec.label} must be a whole number (${spec.rangeText}).`;
        } else if (value < spec.min || value > spec.max) {
          message = `${spec.label} must be ${spec.rangeText}.`;
        } else {
          values[spec.key] = value;
        }
      }

      if (message) {
        errors.push(message);
        invalidSpecs.push(spec);
      }
    }

    for (const spec of fieldSpecs) {
      const invalid = invalidSpecs.includes(spec);
      spec.input.setAttribute('aria-invalid', invalid ? 'true' : 'false');
      const wrapper = spec.input.closest('.field');
      wrapper.classList.toggle('is-invalid', invalid);
    }

    if (errors.length > 0) {
      const shown = errors.slice(0, 2).join(' ');
      const remainder = errors.length > 2 ? ` Plus ${errors.length - 2} more invalid field(s).` : '';
      showValidation(`Invalid input: ${shown}${remainder} Current terrain preserved.`);
      invalidSpecs[0].input.focus({ preventScroll: true });
      return null;
    }

    clearValidation();
    return values;
  }

  function showValidation(message) {
    validationMessage.textContent = message;
    validationMessage.hidden = false;
    validationMessage.dataset.visible = 'true';
    terrainStatusChip.classList.remove('is-modified');
    terrainStatusChip.classList.add('is-warning');
    terrainStatus.textContent = 'Terrain preserved';
    clearConfirmation();
  }

  function clearValidation() {
    validationMessage.hidden = true;
    validationMessage.textContent = '';
    validationMessage.dataset.visible = 'false';
    terrainStatusChip.classList.remove('is-warning');
    for (const spec of fieldSpecs) {
      spec.input.setAttribute('aria-invalid', 'false');
      spec.input.closest('.field').classList.remove('is-invalid');
    }
  }

  function clearConfirmation() {
    if (confirmTimer) {
      window.clearTimeout(confirmTimer);
      confirmTimer = null;
    }
    applyHint.classList.remove('is-confirmed');
    applyHint.textContent = DEFAULT_HINT;
  }

  function setConfirmation(message) {
    clearConfirmation();
    applyHint.textContent = message;
    applyHint.classList.add('is-confirmed');
    confirmTimer = window.setTimeout(() => {
      applyHint.textContent = DEFAULT_HINT;
      applyHint.classList.remove('is-confirmed');
      confirmTimer = null;
    }, 3600);
  }

  function paramsMatch(a, b) {
    return fieldSpecs.every((spec) => a[spec.key] === b[spec.key]);
  }

  function updateDirtyStatus() {
    if (terrainStatusChip.classList.contains('is-warning')) return;
    let dirty = true;
    const candidate = {};
    let validSyntax = true;

    for (const spec of fieldSpecs) {
      const raw = spec.input.value.trim();
      if (!raw || !NUMBER_PATTERN.test(raw)) {
        validSyntax = false;
        break;
      }
      candidate[spec.key] = Number(raw);
    }

    if (validSyntax && fieldSpecs.every((spec) => Number.isFinite(candidate[spec.key]))) {
      dirty = !paramsMatch(candidate, appliedParams);
    }

    terrainStatusChip.classList.toggle('is-modified', dirty);
    terrainStatus.textContent = dirty ? 'Unapplied changes' : 'Terrain live';
  }

  function rebuildFromInputs() {
    const nextParams = validateInputs();
    if (!nextParams) return false;

    appliedParams = { ...nextParams };
    updateInputsFromParams(appliedParams);
    rebuildTerrain(appliedParams);
    clearProbe();
    updateDirtyStatus();
    setConfirmation('Mesh rebuilt · normals recomputed · active probe cleared.');
    return true;
  }

  function updateInputsFromParams(params) {
    for (const spec of fieldSpecs) {
      spec.input.value = String(params[spec.key]);
    }
  }

  function resetToDefaults() {
    clearValidation();
    appliedParams = { ...DEFAULTS };
    updateInputsFromParams(appliedParams);
    rebuildTerrain(appliedParams);
    clearProbe();
    updateDirtyStatus();
    setConfirmation('Defaults restored · terrain rebuilt · active probe cleared.');
    return true;
  }

  function setProbeDomIdle() {
    probePanel.classList.remove('is-active');
    probeBadge.classList.remove('is-active');
    probeBadge.textContent = 'IDLE';
    probeEmpty.hidden = false;
    probeStatus.textContent = 'No active probe';
    probeReadout.hidden = true;
    probeVertexIndex.textContent = 'Vertex #—';
    probeGridIndex.textContent = 'Grid —';
    probeX.textContent = '—';
    probeY.textContent = '—';
    probeZ.textContent = '—';
    probeSummary.textContent = '';
    probeTag.hidden = true;
    probeTagCoords.textContent = '';
    document.body.dataset.probeActive = 'false';
  }

  function clearProbe() {
    activeProbe = null;
    probeMarker.visible = false;
    probeMarker.userData.active = false;
    probeMarker.userData.vertexIndex = null;
    probeMarker.userData.coordinates = null;
    setProbeDomIdle();
    probeAnnouncer.textContent = 'Probe cleared. No active probe.';
  }

  function placeProbeAtVertex(index) {
    const positions = terrainMesh.geometry.attributes.position;
    const normals = terrainMesh.geometry.attributes.normal;
    if (index < 0 || index >= positions.count) return false;

    const localPosition = new THREE.Vector3().fromBufferAttribute(positions, index);
    const worldPosition = terrainMesh.localToWorld(localPosition.clone());
    const localNormal = new THREE.Vector3().fromBufferAttribute(normals, index).normalize();
    const worldNormal = localNormal.clone().transformDirection(terrainMesh.matrixWorld).normalize();

    probeMarker.position.copy(worldPosition);
    probeMarker.visible = true;
    probeMarker.userData.active = true;
    probeMarker.userData.vertexIndex = index;
    probeMarker.userData.coordinates = { x: worldPosition.x, y: worldPosition.y, z: worldPosition.z };

    probeVisual.ringAnchor.position.copy(localNormal).multiplyScalar(0.22);
    probeVisual.ringAnchor.quaternion.setFromUnitVectors(zVector, localNormal);

    const surfaceLocalY = SEA_LEVEL - worldPosition.y;
    const poleHeight = Math.max(6, surfaceLocalY + 3.4);
    probeVisual.pole.scale.y = poleHeight;
    probeVisual.pole.position.y = poleHeight / 2;
    probeVisual.poleGlow.scale.y = poleHeight;
    probeVisual.poleGlow.position.y = poleHeight / 2;

    probeVisual.buoy.position.y = surfaceLocalY;
    probeVisual.buoyDisc.position.y = surfaceLocalY;
    probeVisual.beacon.position.y = surfaceLocalY + 3.4;
    probeVisual.halo.position.y = surfaceLocalY + 3.4;
    probeVisual.light.position.set(0, surfaceLocalY + 3.4, 0);
    probeMarker.updateMatrixWorld(true);

    const resolution = terrainMesh.userData.gridResolution;
    const step = WORLD_SIZE / resolution;
    const gridX = Math.round((worldPosition.x + HALF_WORLD) / step);
    const gridZ = Math.round((worldPosition.z + HALF_WORLD) / step);
    const formattedX = worldPosition.x.toFixed(2);
    const formattedY = worldPosition.y.toFixed(2);
    const formattedZ = worldPosition.z.toFixed(2);

    activeProbe = {
      index,
      vertexIndex: index,
      gridX,
      gridZ,
      x: worldPosition.x,
      y: worldPosition.y,
      z: worldPosition.z,
      normal: { x: worldNormal.x, y: worldNormal.y, z: worldNormal.z },
    };

    probePanel.classList.add('is-active');
    probeBadge.classList.add('is-active');
    probeBadge.textContent = 'ACTIVE';
    probeEmpty.hidden = true;
    probeStatus.textContent = 'Probe active';
    probeReadout.hidden = false;
    probeVertexIndex.textContent = `Vertex #${index + 1}`;
    probeGridIndex.textContent = `Grid (${gridX}, ${gridZ})`;
    probeX.textContent = formattedX;
    probeY.textContent = formattedY;
    probeZ.textContent = formattedZ;
    probeSummary.textContent = `X ${formattedX} m · Y ${formattedY} m · Z ${formattedZ} m`;
    probeX.parentElement.parentElement.dataset.value = String(worldPosition.x);
    probeY.parentElement.parentElement.dataset.value = String(worldPosition.y);
    probeZ.parentElement.parentElement.dataset.value = String(worldPosition.z);
    document.getElementById('probe-coordinates').dataset.x = formattedX;
    document.getElementById('probe-coordinates').dataset.y = formattedY;
    document.getElementById('probe-coordinates').dataset.z = formattedZ;

    tagAnchor.set(worldPosition.x, worldPosition.y + 2.6, worldPosition.z);
    probeTagTitle.textContent = `VERTEX #${index + 1}`;
    probeTagCoords.textContent = `${formattedX}, ${formattedY}, ${formattedZ}`;
    probeTag.hidden = false;
    document.body.dataset.probeActive = 'true';
    probeAnnouncer.textContent = `Probe placed at X ${formattedX} meters, Y ${formattedY} meters, Z ${formattedZ} meters.`;
    updateProbeTagPosition();
    return true;
  }

  function probeAtClientPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return false;
    }

    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    terrainMesh.updateMatrixWorld();
    const intersections = raycaster.intersectObject(terrainMesh, false);
    if (intersections.length === 0) return false;

    const localHit = terrainMesh.worldToLocal(intersections[0].point.clone());
    const positions = terrainMesh.geometry.attributes.position;
    let nearestIndex = -1;
    let nearestDistanceSquared = Infinity;

    for (let index = 0; index < positions.count; index += 1) {
      const dx = positions.getX(index) - localHit.x;
      const dy = positions.getY(index) - localHit.y;
      const dz = positions.getZ(index) - localHit.z;
      const distanceSquared = dx * dx + dy * dy + dz * dz;
      if (distanceSquared < nearestDistanceSquared) {
        nearestDistanceSquared = distanceSquared;
        nearestIndex = index;
      }
    }

    return nearestIndex >= 0 ? placeProbeAtVertex(nearestIndex) : false;
  }

  function installPointerProbeHandling() {
    const activePointers = new Set();
    let gesture = null;
    let recentPointerRelease = null;

    canvas.addEventListener(
      'pointerdown',
      (event) => {
        activePointers.add(event.pointerId);
        if ((event.pointerType === 'mouse' && event.button !== 0) || activePointers.size > 1) {
          if (gesture) gesture.cancelled = true;
          return;
        }
        gesture = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          cancelled: activePointers.size > 1,
        };
      },
      true,
    );

    window.addEventListener(
      'pointermove',
      (event) => {
        if (!gesture || event.pointerId !== gesture.pointerId) return;
        const distance = Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY);
        if (distance > 6) gesture.cancelled = true;
      },
      true,
    );

    window.addEventListener(
      'pointerup',
      (event) => {
        const finishedGesture = gesture && event.pointerId === gesture.pointerId ? gesture : null;
        if (finishedGesture && event.pointerType !== 'touch') {
          recentPointerRelease = { x: event.clientX, y: event.clientY, time: performance.now() };
        } else if (finishedGesture) {
          recentPointerRelease = { x: event.clientX, y: event.clientY, time: performance.now(), touch: true };
        }
        activePointers.delete(event.pointerId);
        if (finishedGesture) gesture = null;
        if (activePointers.size === 0) gesture = null;

        if (!finishedGesture || finishedGesture.cancelled || event.button !== 0) return;
        const distance = Math.hypot(
          event.clientX - finishedGesture.startX,
          event.clientY - finishedGesture.startY,
        );
        if (distance > 6) return;

        const hitElement = document.elementFromPoint(event.clientX, event.clientY);
        if (hitElement !== canvas) return;
        probeAtClientPoint(event.clientX, event.clientY);
      },
      true,
    );

    window.addEventListener(
      'pointercancel',
      (event) => {
        activePointers.delete(event.pointerId);
        if (gesture && event.pointerId === gesture.pointerId) gesture = null;
      },
      true,
    );

    canvas.addEventListener('click', (event) => {
      if (event.button !== 0) return;
      if (recentPointerRelease) {
        const elapsed = performance.now() - recentPointerRelease.time;
        const distance = Math.hypot(event.clientX - recentPointerRelease.x, event.clientY - recentPointerRelease.y);
        recentPointerRelease = null;
        if (elapsed < 500 && distance < 4) return;
      }
      probeAtClientPoint(event.clientX, event.clientY);
    });

    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  function updateProbeTagPosition() {
    if (!activeProbe || probeTag.hidden) return;
    projectionTemp.copy(tagAnchor).project(camera);
    const onScreen =
      projectionTemp.z > -1 &&
      projectionTemp.z < 1 &&
      Math.abs(projectionTemp.x) < 1.02 &&
      Math.abs(projectionTemp.y) < 1.02;

    probeTag.style.opacity = onScreen ? '1' : '0';
    if (!onScreen) return;

    const x = (projectionTemp.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projectionTemp.y * 0.5 + 0.5) * window.innerHeight;
    probeTag.style.transform = `translate3d(${x.toFixed(1)}px, ${(y - 10).toFixed(1)}px, 0) translate(-50%, -100%)`;
  }

  function configureCamera(resetPosition) {
    const width = viewport.clientWidth || window.innerWidth;
    const height = viewport.clientHeight || window.innerHeight;
    const nextPortrait = width <= 760 || width / height < 0.85;
    camera.aspect = width / height;
    camera.fov = nextPortrait ? 50 : 42;
    camera.clearViewOffset();

    if (nextPortrait) {
      camera.setViewOffset(width, height, 0, height * 0.12, width, height);
    } else {
      camera.setViewOffset(width, height, -width * 0.045, 0, width, height);
    }

    if (resetPosition) {
      if (nextPortrait) {
        camera.position.set(138, 128, 168);
        controls.target.set(0, -19, 0);
      } else {
        camera.position.set(96, 66, 110);
        controls.target.set(0, -19, 0);
      }
      camera.lookAt(controls.target);
      controls.update();
    }
    portraitLayout = nextPortrait;
  }

  function onResize() {
    const width = viewport.clientWidth || window.innerWidth;
    const height = viewport.clientHeight || window.innerHeight;
    if (!width || !height) return;
    glRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    glRenderer.setSize(width, height, false);
    const nextPortrait = width <= 760 || width / height < 0.85;
    configureCamera(nextPortrait !== portraitLayout);
    updateProbeTagPosition();
  }

  function projectVertex(index) {
    const positions = terrainMesh.geometry.attributes.position;
    if (index < 0 || index >= positions.count) return null;
    const local = new THREE.Vector3().fromBufferAttribute(positions, index);
    const world = terrainMesh.localToWorld(local.clone());
    const projected = world.clone().project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (projected.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-projected.y * 0.5 + 0.5) * rect.height,
      world: { x: world.x, y: world.y, z: world.z },
    };
  }

  const publicApi = {
    THREE,
    scene,
    camera,
    renderer: glRenderer,
    controls,
    terrainMesh,
    seaPlane: sea.plane,
    probeMarker,
    lights,
    defaults: { ...DEFAULTS },
    ranges: Object.fromEntries(
      fieldSpecs.map((spec) => [spec.key, { min: spec.min, max: spec.max, integer: spec.integer }]),
    ),
    rebuildFromInputs,
    rebuild: rebuildFromInputs,
    resetToDefaults,
    reset: resetToDefaults,
    clearProbe,
    probeAtClientPoint,
    placeProbeAtVertex,
    projectVertex,
    sampleHeight: (x, z, params = appliedParams) => sampleHeight(x, z, params),
    getState: () => ({
      parameters: { ...appliedParams },
      vertexCount: terrainMesh.geometry.attributes.position.count,
      geometryUuid: terrainMesh.geometry.uuid,
      terrainVersion,
      markerVisible: probeMarker.visible,
      probe: activeProbe ? { ...activeProbe } : null,
    }),
  };

  Object.defineProperties(publicApi, {
    terrain: { get: () => terrainMesh },
    seaLevel: { get: () => sea.plane },
    marker: { get: () => probeMarker },
    probe: { get: () => (activeProbe ? { ...activeProbe } : null) },
    parameters: { get: () => ({ ...appliedParams }) },
  });

  window.__seabedSurvey = publicApi;
  window.seabedSurvey = publicApi;
}

function addBackdrop(scene) {
  const geometry = new THREE.SphereGeometry(520, 36, 24);
  const positions = geometry.attributes.position;
  const colors = new Float32Array(positions.count * 3);
  const bottom = new THREE.Color(0x030d15);
  const horizon = new THREE.Color(0x0b2b39);
  const top = new THREE.Color(0x061722);
  const color = new THREE.Color();

  for (let index = 0; index < positions.count; index += 1) {
    const normalizedY = positions.getY(index) / 520;
    if (normalizedY < 0) {
      color.copy(horizon).lerp(bottom, THREE.MathUtils.clamp(-normalizedY * 1.8, 0, 1));
    } else {
      color.copy(horizon).lerp(top, THREE.MathUtils.clamp(normalizedY * 1.5, 0, 1));
    }
    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false }),
  );
  dome.name = 'abyss-gradient-dome';
  dome.renderOrder = -100;
  dome.frustumCulled = false;
  scene.add(dome);
}

function addLighting(scene) {
  const hemisphere = new THREE.HemisphereLight(0xa5f6ef, 0x071420, 1.55);
  scene.add(hemisphere);

  const key = new THREE.DirectionalLight(0xe8fffb, 2.6);
  key.name = 'survey-key-light';
  key.position.set(-46, 96, 52);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -96;
  key.shadow.camera.right = 96;
  key.shadow.camera.top = 96;
  key.shadow.camera.bottom = -96;
  key.shadow.camera.near = 10;
  key.shadow.camera.far = 250;
  key.shadow.bias = -0.00035;
  key.shadow.normalBias = 0.22;
  key.target.position.set(0, -24, 0);
  scene.add(key, key.target);

  const rim = new THREE.DirectionalLight(0x35e0d0, 1.45);
  rim.name = 'cyan-rim-light';
  rim.position.set(78, 30, -68);
  rim.target.position.set(0, -22, 0);
  scene.add(rim, rim.target);

  const warmFill = new THREE.DirectionalLight(0xffc59f, 0.5);
  warmFill.position.set(38, 22, 88);
  scene.add(warmFill);

  return { hemisphere, key, rim, warmFill };
}

function addSeaLevel(scene) {
  const geometry = new THREE.PlaneGeometry(SURFACE_SIZE, SURFACE_SIZE, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshPhysicalMaterial({
    color: 0x2bb4c7,
    transparent: true,
    opacity: 0.2,
    roughness: 0.14,
    metalness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const plane = new THREE.Mesh(geometry, material);
  plane.name = 'sea-level-plane';
  plane.position.y = SEA_LEVEL;
  plane.renderOrder = 10;
  plane.userData.seaLevel = SEA_LEVEL;
  scene.add(plane);

  const grid = new THREE.GridHelper(SURFACE_SIZE, 28, 0x78f3e8, 0x2e8996);
  grid.name = 'sea-level-grid';
  grid.position.y = SEA_LEVEL + 0.06;
  grid.material.transparent = true;
  grid.material.opacity = 0.21;
  grid.material.depthWrite = false;
  grid.renderOrder = 11;
  scene.add(grid);

  const framePoints = [
    new THREE.Vector3(-SURFACE_SIZE / 2, SEA_LEVEL + 0.09, -SURFACE_SIZE / 2),
    new THREE.Vector3(SURFACE_SIZE / 2, SEA_LEVEL + 0.09, -SURFACE_SIZE / 2),
    new THREE.Vector3(SURFACE_SIZE / 2, SEA_LEVEL + 0.09, SURFACE_SIZE / 2),
    new THREE.Vector3(-SURFACE_SIZE / 2, SEA_LEVEL + 0.09, SURFACE_SIZE / 2),
  ];
  const frame = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(framePoints),
    new THREE.LineBasicMaterial({ color: 0x6ee7e0, transparent: true, opacity: 0.48, depthWrite: false }),
  );
  frame.name = 'sea-level-frame';
  frame.renderOrder = 12;
  scene.add(frame);

  for (const radius of [24, 48, 72]) {
    const points = [];
    for (let index = 0; index < 128; index += 1) {
      const angle = (index / 128) * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(angle) * radius, SEA_LEVEL + 0.07, Math.sin(angle) * radius));
    }
    const ring = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color: 0x5eead4, transparent: true, opacity: 0.13, depthWrite: false }),
    );
    ring.renderOrder = 11;
    scene.add(ring);
  }

  const tickPositions = [];
  const half = SURFACE_SIZE / 2;
  for (let offset = -64; offset <= 64; offset += 16) {
    tickPositions.push(offset, SEA_LEVEL + 0.1, -half, offset, SEA_LEVEL + 0.1, -half - 3);
    tickPositions.push(offset, SEA_LEVEL + 0.1, half, offset, SEA_LEVEL + 0.1, half + 3);
    tickPositions.push(-half, SEA_LEVEL + 0.1, offset, -half - 3, SEA_LEVEL + 0.1, offset);
    tickPositions.push(half, SEA_LEVEL + 0.1, offset, half + 3, SEA_LEVEL + 0.1, offset);
  }
  const ticksGeometry = new THREE.BufferGeometry();
  ticksGeometry.setAttribute('position', new THREE.Float32BufferAttribute(tickPositions, 3));
  const ticks = new THREE.LineSegments(
    ticksGeometry,
    new THREE.LineBasicMaterial({ color: 0x5eead4, transparent: true, opacity: 0.3, depthWrite: false }),
  );
  ticks.renderOrder = 12;
  scene.add(ticks);

  return { plane, material, grid };
}

function addSuspendedParticles(scene) {
  let seed = 192837;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const count = 300;
  const positions = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) {
    positions[index * 3] = (random() - 0.5) * 160;
    positions[index * 3 + 1] = -2 - random() * 48;
    positions[index * 3 + 2] = (random() - 0.5) * 160;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0x8ef4ea,
    size: 0.34,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const particles = new THREE.Points(geometry, material);
  particles.name = 'suspended-particulates';
  scene.add(particles);
  return particles;
}

function createProbeMarker() {
  const group = new THREE.Group();
  group.name = 'probe-marker';
  group.visible = false;
  group.userData.active = false;

  const solidMaterial = new THREE.MeshStandardMaterial({
    color: 0xff9466,
    emissive: 0xff6338,
    emissiveIntensity: 0.78,
    roughness: 0.3,
    metalness: 0.12,
  });
  const poleMaterial = new THREE.MeshStandardMaterial({
    color: 0xffb394,
    emissive: 0xff6d42,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0xffa47f,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
  });
  const haloMaterial = new THREE.MeshBasicMaterial({
    color: 0xff7b4f,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const poleGlowMaterial = haloMaterial.clone();
  poleGlowMaterial.opacity = 0.11;

  const anchorDot = new THREE.Mesh(new THREE.SphereGeometry(0.82, 20, 14), solidMaterial);
  group.add(anchorDot);

  const ringAnchor = new THREE.Group();
  const innerRing = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.05, 48), ringMaterial);
  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(2.55, 2.72, 48),
    new THREE.MeshBasicMaterial({
      color: 0xff9466,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  ringAnchor.add(innerRing, outerRing);
  group.add(ringAnchor);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1, 12), poleMaterial);
  const poleGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1, 12), poleGlowMaterial);
  group.add(pole, poleGlow);

  const buoy = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.25, 12, 40), solidMaterial);
  buoy.rotation.x = Math.PI / 2;
  const buoyDisc = new THREE.Mesh(new THREE.SphereGeometry(1.18, 20, 12), solidMaterial);
  buoyDisc.scale.set(1, 0.3, 1);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.08, 24, 16), solidMaterial);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(2.25, 20, 14), haloMaterial);
  const light = new THREE.PointLight(0xff8b5e, 10, 30, 2);

  group.add(buoy, buoyDisc, beacon, halo, light);

  return { group, ringAnchor, pole, poleGlow, buoy, buoyDisc, beacon, halo, light };
}
