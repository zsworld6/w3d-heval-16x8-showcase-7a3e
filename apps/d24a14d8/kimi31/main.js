import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { MarchingCubes } from "three/addons/objects/MarchingCubes.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const DEFAULTS = Object.freeze({ time: 0, isolevel: 1, speed: 1, paused: false });
const DURATION = 12;
const RESOLUTION = 48;
const SURFACE_SCALE = 2.4;
const ISO_MIN = 0.4;
const ISO_MAX = 2.4;
const TAU = Math.PI * 2;
const state = { ...DEFAULTS, guides: true, scrubbing: false };

const elements = {
  canvasHost: document.querySelector("#canvas-host"),
  viewport: document.querySelector("#viewport"),
  viewerCard: document.querySelector("#viewer-card"),
  empty: document.querySelector("#viewport-empty"),
  connection: document.querySelector("#connection-label"),
  playButton: document.querySelector("#play-button"),
  playIcon: document.querySelector("#play-icon"),
  playLabel: document.querySelector("#play-label"),
  playbackState: document.querySelector("#playback-state"),
  fieldStatus: document.querySelector("#field-status"),
  stepButton: document.querySelector("#step-button"),
  timeline: document.querySelector("#timeline"),
  timelineOutput: document.querySelector("#timeline-output"),
  timeStat: document.querySelector("#time-stat"),
  triangles: document.querySelector("#triangle-count"),
  buildTime: document.querySelector("#build-time"),
  isoForm: document.querySelector("#isolevel-form"),
  isoInput: document.querySelector("#isolevel"),
  isoError: document.querySelector("#iso-error"),
  isoHelp: document.querySelector("#iso-help"),
  isoReadout: document.querySelector("#iso-readout"),
  guidesButton: document.querySelector("#guides-button"),
  guidesToggle: document.querySelector("#guides-toggle"),
  fullscreenButton: document.querySelector("#fullscreen-button"),
  resetButton: document.querySelector("#reset-button"),
  methodButton: document.querySelector("#method-button"),
  methodDialog: document.querySelector("#method-dialog"),
  closeMethod: document.querySelector("#close-method")
};

const orbitDefinitions = [
  { radius: 0.1053, speed: 1, phase: 0.0, tilt: 0.35, node: 0.2, strength: 0.02775 },
  { radius: 0.0936, speed: -1, phase: 1.1, tilt: 1.15, node: 0.8, strength: 0.0255 },
  { radius: 0.1131, speed: 1, phase: 2.2, tilt: 0.75, node: 2.1, strength: 0.0285 },
  { radius: 0.0897, speed: -2, phase: 3.4, tilt: 1.4, node: 1.4, strength: 0.02475 },
  { radius: 0.1014, speed: 2, phase: 4.3, tilt: 0.45, node: 2.8, strength: 0.02625 },
  { radius: 0.0819, speed: -1, phase: 5.2, tilt: 1.05, node: 3.5, strength: 0.024 }
].map((definition) => ({
  ...definition,
  quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(definition.tilt, definition.node, 0)),
  position: new THREE.Vector3()
}));

let renderer;
let scene;
let camera;
let controls;
let surface;
let extractor;
let surfaceMaterial;
let guidesGroup;
let centerMarkers = [];
let environmentTexture;
let lastFrame = performance.now();
let lastRebuild = 0;

function updateOrbitalCenters(time) {
  const cycle = (time / DURATION) * TAU;
  for (const definition of orbitDefinitions) {
    const angle = definition.phase + cycle * definition.speed;
    definition.position
      .set(definition.radius * Math.cos(angle), definition.radius * Math.sin(angle), 0)
      .applyQuaternion(definition.quaternion);
  }
}

function sampleDensityField() {
  const field = extractor.field;
  const size = RESOLUTION;
  const sizeSquared = size * size;
  field.fill(0);

  for (let zIndex = 0; zIndex < size; zIndex += 1) {
    const z = zIndex / size;
    for (let yIndex = 0; yIndex < size; yIndex += 1) {
      const y = yIndex / size;
      const rowOffset = zIndex * sizeSquared + yIndex * size;
      for (let xIndex = 0; xIndex < size; xIndex += 1) {
        const x = xIndex / size;
        let density = 0;
        for (const center of orbitDefinitions) {
          const deltaX = x - (center.position.x + 0.5);
          const deltaY = y - (center.position.y + 0.5);
          const deltaZ = z - (center.position.z + 0.5);
          const distanceSquared = deltaX * deltaX + deltaY * deltaY + deltaZ * deltaZ + 0.00001;
          density += center.strength / distanceSquared;
        }
        field[rowOffset + xIndex] = density;
      }
    }
  }
}

function rebuildSurface() {
  if (!extractor || !surface) return;
  const start = performance.now();
  updateOrbitalCenters(state.time);
  extractor.reset();
  extractor.isolation = state.isolevel;
  sampleDensityField();
  extractor.update();

  const vertexCount = extractor.count;
  const nextGeometry = new THREE.BufferGeometry();
  nextGeometry.setAttribute("position", new THREE.BufferAttribute(extractor.positionArray.slice(0, vertexCount * 3), 3));
  nextGeometry.setAttribute("normal", new THREE.BufferAttribute(extractor.normalArray.slice(0, vertexCount * 3), 3));
  nextGeometry.setDrawRange(0, vertexCount);
  nextGeometry.computeBoundingSphere();

  const previousGeometry = surface.geometry;
  surface.geometry = nextGeometry;
  previousGeometry.dispose();
  if (renderer) renderer.shadowMap.needsUpdate = true;

  centerMarkers.forEach((marker, index) => {
    const center = orbitDefinitions[index].position;
    marker.position.set(center.x * 2 * SURFACE_SCALE, center.y * 2 * SURFACE_SCALE, center.z * 2 * SURFACE_SCALE);
  });

  const triangleCount = vertexCount / 3;
  elements.triangles.textContent = triangleCount.toLocaleString("en-US");
  elements.triangles.dataset.value = String(triangleCount);
  elements.buildTime.innerHTML = `${(performance.now() - start).toFixed(1)} <small>ms</small>`;
}

function createOrbitGuides() {
  const orbitMaterial = new THREE.LineBasicMaterial({
    color: 0x83b797,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    depthTest: false
  });

  orbitDefinitions.forEach((definition, index) => {
    const points = [];
    for (let pointIndex = 0; pointIndex < 128; pointIndex += 1) {
      const angle = (pointIndex / 128) * TAU;
      const point = new THREE.Vector3(definition.radius * Math.cos(angle), definition.radius * Math.sin(angle), 0)
        .applyQuaternion(definition.quaternion)
        .multiplyScalar(2 * SURFACE_SCALE);
      points.push(point);
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const orbit = new THREE.LineLoop(geometry, orbitMaterial);
    orbit.renderOrder = 2;
    guidesGroup.add(orbit);

    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.026, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xd2ffe0, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false })
    );
    marker.renderOrder = 3;
    marker.userData.orbitIndex = index;
    centerMarkers.push(marker);
    guidesGroup.add(marker);
  });
}

function initializeScene() {
  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0d1511, 0.035);

  camera = new THREE.PerspectiveCamera(37, 1, 0.1, 60);
  camera.position.set(4.6, 2.8, 5.5);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x0d1511, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.domElement.setAttribute("aria-label", "Animated mint-green metaball isosurface. Drag to orbit and scroll to zoom.");
  renderer.domElement.setAttribute("role", "img");
  elements.canvasHost.appendChild(renderer.domElement);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const roomEnvironment = new RoomEnvironment();
  environmentTexture = pmremGenerator.fromScene(roomEnvironment, 0.04).texture;
  scene.environment = environmentTexture;
  roomEnvironment.dispose();
  pmremGenerator.dispose();

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, -0.03, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.minDistance = 4.2;
  controls.maxDistance = 13;
  controls.maxPolarAngle = Math.PI * 0.82;
  controls.update();
  controls.saveState();

  scene.add(new THREE.HemisphereLight(0xd9ffe4, 0x15251b, 1.35));
  const keyLight = new THREE.DirectionalLight(0xf0fff3, 3.4);
  keyLight.position.set(-3.5, 6, 4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(512, 512);
  keyLight.shadow.camera.left = -4;
  keyLight.shadow.camera.right = 4;
  keyLight.shadow.camera.top = 4;
  keyLight.shadow.camera.bottom = -4;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x9fc4ff, 1.8);
  rimLight.position.set(4, 1.5, -4);
  scene.add(rimLight);
  const fillLight = new THREE.PointLight(0x8effb5, 15, 12, 2);
  fillLight.position.set(-3, 0.5, -2);
  scene.add(fillLight);

  surfaceMaterial = new THREE.MeshStandardMaterial({
    color: 0xa8efbd,
    roughness: 0.3,
    metalness: 0.07,
    envMapIntensity: 0.75,
    side: THREE.DoubleSide
  });

  extractor = new MarchingCubes(RESOLUTION, surfaceMaterial, false, false, 40000);
  surface = new THREE.Mesh(new THREE.BufferGeometry(), surfaceMaterial);
  surface.scale.setScalar(SURFACE_SCALE);
  surface.castShadow = true;
  scene.add(surface);

  guidesGroup = new THREE.Group();
  const grid = new THREE.GridHelper(16, 40, 0x496253, 0x34473b);
  grid.position.y = -2.42;
  grid.material.transparent = true;
  grid.material.opacity = 0.25;
  grid.material.depthWrite = false;
  guidesGroup.add(grid);

  const bounds = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(4.8, 4.8, 4.8)),
    new THREE.LineDashedMaterial({ color: 0x749380, transparent: true, opacity: 0.18, dashSize: 0.055, gapSize: 0.075 })
  );
  bounds.computeLineDistances();
  guidesGroup.add(bounds);
  createOrbitGuides();
  scene.add(guidesGroup);

  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.25 }));
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -2.435;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  const resize = () => {
    const width = elements.viewport.clientWidth;
    const height = elements.viewport.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };
  new ResizeObserver(resize).observe(elements.viewport);
  resize();
  rebuildSurface();
  elements.connection.textContent = "WebGL connected";
  lastFrame = performance.now();
  lastRebuild = lastFrame;
  renderer.setAnimationLoop(animate);
}

function wrapTime(time) {
  return ((time % DURATION) + DURATION) % DURATION;
}

function updateTimeUI() {
  const formattedTime = state.time.toFixed(2);
  if (!state.scrubbing) elements.timeline.value = formattedTime;
  const progress = (state.time / DURATION) * 100;
  elements.timeline.style.setProperty("--range-progress", `${progress}%`);
  elements.timeline.setAttribute("aria-valuetext", `${formattedTime} seconds`);
  elements.timelineOutput.innerHTML = `${formattedTime} <span>/ 12.00 s</span>`;
  elements.timeStat.innerHTML = `${formattedTime} <small>s</small>`;
}

function setPaused(paused) {
  state.paused = paused;
  document.body.dataset.playback = paused ? "paused" : "running";
  elements.playLabel.textContent = paused ? "Play" : "Pause";
  elements.playButton.setAttribute("aria-label", paused ? "Play simulation" : "Pause simulation");
  elements.playIcon.setAttribute("href", paused ? "#icon-play" : "#icon-pause");
  elements.playbackState.textContent = paused ? "Paused" : "Running";
  elements.fieldStatus.textContent = paused ? "FIELD PAUSED" : "LIVE FIELD";
}

function setSpeed(speed) {
  state.speed = speed;
  document.querySelectorAll("[data-speed]").forEach((button) => {
    const selected = Number(button.dataset.speed) === speed;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function setGuides(visible) {
  state.guides = visible;
  elements.guidesToggle.checked = visible;
  elements.guidesButton.setAttribute("aria-pressed", String(visible));
  if (guidesGroup) guidesGroup.visible = visible;
}

function clearIsoError() {
  elements.isoError.hidden = true;
  elements.isoError.textContent = "";
  elements.isoInput.removeAttribute("aria-invalid");
  elements.isoHelp.hidden = false;
}

function commitIsolevel() {
  const rawValue = elements.isoInput.value.trim();
  const value = Number(rawValue);
  if (!rawValue || !Number.isFinite(value) || value < ISO_MIN || value > ISO_MAX) {
    elements.isoInput.setAttribute("aria-invalid", "true");
    elements.isoError.textContent = `Enter a number from ${ISO_MIN.toFixed(2)} to ${ISO_MAX.toFixed(2)}. The field was not changed.`;
    elements.isoError.hidden = false;
    elements.isoHelp.hidden = true;
    return false;
  }

  clearIsoError();
  state.isolevel = value;
  elements.isoInput.value = value.toFixed(2);
  elements.isoReadout.textContent = value.toFixed(2);
  rebuildSurface();
  return true;
}

function resetExperiment() {
  state.time = DEFAULTS.time;
  state.isolevel = DEFAULTS.isolevel;
  state.scrubbing = false;
  setPaused(DEFAULTS.paused);
  setSpeed(DEFAULTS.speed);
  setGuides(true);
  clearIsoError();
  elements.isoInput.value = DEFAULTS.isolevel.toFixed(2);
  elements.isoReadout.textContent = DEFAULTS.isolevel.toFixed(2);
  elements.timeline.value = DEFAULTS.time;
  if (controls) {
    controls.enableDamping = false;
    controls.reset();
    controls.update();
    controls.enableDamping = true;
  }
  updateTimeUI();
  rebuildSurface();
  lastFrame = performance.now();
}

function animate(now) {
  const delta = Math.max(0, (now - lastFrame) / 1000);
  lastFrame = now;

  if (!state.paused && !state.scrubbing) {
    state.time = wrapTime(state.time + delta * state.speed);
    if (now - lastRebuild >= 1000 / 30) {
      rebuildSurface();
      lastRebuild = now;
    }
  }

  updateTimeUI();
  controls.update();
  renderer.render(scene, camera);
}

document.addEventListener("visibilitychange", () => { lastFrame = performance.now(); });

elements.playButton.addEventListener("click", () => setPaused(!state.paused));
elements.stepButton.addEventListener("click", () => {
  setPaused(true);
  state.time = wrapTime(state.time + 0.1);
  updateTimeUI();
  rebuildSurface();
});

document.querySelectorAll("[data-speed]").forEach((button) => {
  button.addEventListener("click", () => setSpeed(Number(button.dataset.speed)));
});

elements.timeline.addEventListener("pointerdown", () => { state.scrubbing = true; });
window.addEventListener("pointerup", () => { state.scrubbing = false; });
window.addEventListener("pointercancel", () => { state.scrubbing = false; });
elements.timeline.addEventListener("input", () => {
  state.time = Number(elements.timeline.value);
  updateTimeUI();
  rebuildSurface();
});
elements.timeline.addEventListener("change", () => { state.scrubbing = false; });

elements.isoForm.addEventListener("submit", (event) => {
  event.preventDefault();
  commitIsolevel();
});
elements.isoInput.addEventListener("change", commitIsolevel);
elements.isoInput.addEventListener("input", clearIsoError);
elements.isoInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    commitIsolevel();
  }
});

elements.guidesButton.addEventListener("click", () => setGuides(!state.guides));
elements.guidesToggle.addEventListener("change", () => setGuides(elements.guidesToggle.checked));
elements.resetButton.addEventListener("click", resetExperiment);

elements.fullscreenButton.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await elements.viewerCard.requestFullscreen();
  } catch {
    elements.fullscreenButton.title = "Fullscreen is not available in this browser";
  }
});
document.addEventListener("fullscreenchange", () => {
  const label = document.fullscreenElement ? "Exit fullscreen" : "Enter fullscreen";
  elements.fullscreenButton.setAttribute("aria-label", label);
  elements.fullscreenButton.title = label;
});

elements.methodButton.addEventListener("click", () => elements.methodDialog.showModal());
elements.closeMethod.addEventListener("click", () => elements.methodDialog.close());
elements.methodDialog.addEventListener("click", (event) => {
  const bounds = elements.methodDialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
    elements.methodDialog.close();
  }
});

window.addEventListener("keydown", (event) => {
  if (event.target.closest("input, button, dialog") || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.code === "Space") {
    event.preventDefault();
    setPaused(!state.paused);
  } else if (event.code === "ArrowRight") {
    event.preventDefault();
    elements.stepButton.click();
  } else if (event.code === "KeyR") {
    resetExperiment();
  }
});

try {
  initializeScene();
} catch (error) {
  console.error("Unable to initialize the isosurface renderer:", error);
  elements.empty.hidden = false;
  elements.connection.textContent = "WebGL unavailable";
  setPaused(true);
}

updateTimeUI();
