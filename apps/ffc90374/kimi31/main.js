import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  DEFAULT_VISIBILITY,
  TETRAHEDRA,
  clonePoints,
  computeGeometry,
  createExportData,
  findFaceLinks,
  parseCoordinates,
} from "./geometry.js";

const CELL_SIZE = 3.4;
const HALF_CELL = CELL_SIZE / 2;
const POINT_RADIUS = 0.073;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const elements = {
  container: document.querySelector("#scene-container"),
  periodic: document.querySelector("#periodic-toggle"),
  periodicDescription: document.querySelector("#periodic-description"),
  modePill: document.querySelector("#mode-pill"),
  visibility: {
    points: document.querySelector("#visibility-points"),
    tetrahedra: document.querySelector("#visibility-tetrahedra"),
    links: document.querySelector("#visibility-links"),
  },
  selector: document.querySelector("#point-selector"),
  coordinates: [
    document.querySelector("#coordinate-x"),
    document.querySelector("#coordinate-y"),
    document.querySelector("#coordinate-z"),
  ],
  apply: document.querySelector("#apply-button"),
  error: document.querySelector("#form-error"),
  reset: document.querySelector("#reset-button"),
  export: document.querySelector("#export-button"),
  home: document.querySelector("#home-view-button"),
  toast: document.querySelector("#toast"),
  toastMessage: document.querySelector("#toast-message"),
  tooltip: document.querySelector("#scene-tooltip"),
  webglError: document.querySelector("#webgl-error"),
  pointCount: document.querySelector("#point-count"),
  cellCount: document.querySelector("#cell-count"),
  linkCount: document.querySelector("#link-count"),
};

const state = {
  periodic: true,
  points: clonePoints(),
  visibility: { ...DEFAULT_VISIBILITY },
  selectedPoint: 0,
};
let derived = computeGeometry(state.points, state.periodic);
let renderer;
let scene;
let camera;
let controls;
let sceneReady = false;
let toastTimer;
let pointItems = [];
let pointImages = [];
let tetraItems = [];
let barycenterItems = [];
let dualItems = [];
let pointsGroup;
let tetrahedraGroup;
let barycentersGroup;
let dualGroup;
let selectionHalo;

function toWorld(point) {
  return new THREE.Vector3(
    (point[0] - 0.5) * CELL_SIZE,
    (point[1] - 0.5) * CELL_SIZE,
    (point[2] - 0.5) * CELL_SIZE,
  );
}

function roundedRectangle(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
}

function makeLabel(text, color = "#d7e6e8", options = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 80;
  const context = canvas.getContext("2d");
  const background = options.background !== false;
  if (background) {
    roundedRectangle(context, 39, 12, 178, 55, 15);
    context.fillStyle = "rgba(6, 15, 20, 0.78)";
    context.fill();
    context.strokeStyle = "rgba(157, 190, 199, 0.16)";
    context.lineWidth = 2;
    context.stroke();
  }
  context.font = `${options.weight || 600} ${options.fontSize || 31}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = color;
  context.fillText(text, 128, 40);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  const width = options.width || 0.43;
  sprite.scale.set(width, width * (80 / 256), 1);
  sprite.renderOrder = 20;
  return sprite;
}

function makeSelectionHalo() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  context.strokeStyle = "rgba(142, 255, 218, 0.9)";
  context.lineWidth = 4;
  context.setLineDash([8, 7]);
  context.beginPath();
  context.arc(64, 64, 48, 0, Math.PI * 2);
  context.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }));
  sprite.scale.set(0.29, 0.29, 1);
  sprite.renderOrder = 19;
  return sprite;
}

function addStaticCell() {
  const staticGroup = new THREE.Group();
  const box = new THREE.BoxGeometry(CELL_SIZE, CELL_SIZE, CELL_SIZE);
  const cubeSurface = new THREE.Mesh(box, new THREE.MeshBasicMaterial({
    color: 0x78b3c4,
    transparent: true,
    opacity: 0.018,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  staticGroup.add(cubeSurface);
  const cubeEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(box),
    new THREE.LineBasicMaterial({ color: 0x6c929f, transparent: true, opacity: 0.42, depthWrite: false }),
  );
  staticGroup.add(cubeEdges);

  const grid = new THREE.GridHelper(CELL_SIZE * 1.7, 18, 0x355863, 0x203a44);
  grid.position.y = -HALF_CELL - 0.055;
  grid.material.transparent = true;
  grid.material.opacity = 0.36;
  grid.material.depthWrite = false;
  staticGroup.add(grid);

  const origin = new THREE.Vector3(-HALF_CELL, -HALF_CELL, -HALF_CELL);
  const axes = [
    { direction: new THREE.Vector3(1, 0, 0), color: 0xf28b91, label: "X", cssColor: "#f7a0a5" },
    { direction: new THREE.Vector3(0, 1, 0), color: 0x7fd5a5, label: "Y", cssColor: "#99e4ba" },
    { direction: new THREE.Vector3(0, 0, 1), color: 0x82aef5, label: "Z", cssColor: "#9dbef4" },
  ];
  axes.forEach(({ direction, color, label, cssColor }) => {
    const arrow = new THREE.ArrowHelper(direction, origin, CELL_SIZE + 0.48, color, 0.16, 0.085);
    arrow.line.material.transparent = true;
    arrow.line.material.opacity = 0.82;
    arrow.cone.material.transparent = true;
    arrow.cone.material.opacity = 0.9;
    staticGroup.add(arrow);
    const axisLabel = makeLabel(label, cssColor, { background: false, width: 0.32, fontSize: 40 });
    axisLabel.position.copy(origin).addScaledVector(direction, CELL_SIZE + 0.72);
    staticGroup.add(axisLabel);
  });
  const originLabel = makeLabel("0", "#718993", { background: false, width: 0.22, fontSize: 34 });
  originLabel.position.copy(origin).add(new THREE.Vector3(-0.13, -0.10, -0.04));
  staticGroup.add(originLabel);
  scene.add(staticGroup);
}

function createPointObjects() {
  pointsGroup = new THREE.Group();
  const sphereGeometry = new THREE.SphereGeometry(POINT_RADIUS, 20, 14);
  const imageGeometry = new THREE.SphereGeometry(POINT_RADIUS * 0.94, 10, 7);
  const imageMaterial = new THREE.MeshBasicMaterial({ color: 0x83c9b5, wireframe: true, transparent: true, opacity: 0.42, depthWrite: false });

  pointItems = state.points.map((point, index) => {
    const material = new THREE.MeshStandardMaterial({
      color: 0x79e2bf,
      emissive: 0x1c6a53,
      emissiveIntensity: 0.42,
      roughness: 0.28,
      metalness: 0.12,
    });
    const mesh = new THREE.Mesh(sphereGeometry, material);
    mesh.userData.pointIndex = index;
    mesh.renderOrder = 4;
    const label = makeLabel(`P${index}`, "#b8f5df", { width: 0.38, fontSize: 30 });
    pointsGroup.add(mesh, label);
    return { mesh, label };
  });

  pointImages = TETRAHEDRA.flatMap((vertices, cellIndex) => vertices.map((pointIndex, vertexIndex) => {
    const mesh = new THREE.Mesh(imageGeometry, imageMaterial);
    const label = makeLabel(`P${pointIndex}′`, "#82b6a8", { background: false, width: 0.34, fontSize: 29 });
    mesh.visible = false;
    label.visible = false;
    pointsGroup.add(mesh, label);
    return { mesh, label, cellIndex, vertexIndex, pointIndex };
  }));

  selectionHalo = makeSelectionHalo();
  pointsGroup.add(selectionHalo);
  scene.add(pointsGroup);
}

function createTetraObjects() {
  tetrahedraGroup = new THREE.Group();
  const colors = [0x5fb5c6, 0x837fc4, 0x549c98, 0x648eb8, 0x9679ad, 0x5e9db7, 0x777fbd, 0x4f9e91];
  tetraItems = TETRAHEDRA.map((vertices, index) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(36), 3).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.MeshPhongMaterial({
      color: colors[index],
      specular: 0x8fb1bd,
      shininess: 38,
      transparent: true,
      opacity: 0.13,
      side: THREE.DoubleSide,
      depthWrite: false,
      flatShading: true,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 1 + index * 0.01;
    const edgeGeometry = new THREE.BufferGeometry();
    edgeGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(36), 3).setUsage(THREE.DynamicDrawUsage));
    const edges = new THREE.LineSegments(edgeGeometry, new THREE.LineBasicMaterial({
      color: colors[index],
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }));
    edges.renderOrder = 2;
    tetrahedraGroup.add(mesh, edges);
    return { mesh, edges };
  });
  scene.add(tetrahedraGroup);
}

function createBarycenterObjects() {
  barycentersGroup = new THREE.Group();
  const geometry = new THREE.OctahedronGeometry(0.092, 0);
  const imageGeometry = new THREE.OctahedronGeometry(0.086, 0);
  barycenterItems = TETRAHEDRA.map((vertices, index) => {
    const material = new THREE.MeshStandardMaterial({
      color: 0xffca75,
      emissive: 0x9a541c,
      emissiveIntensity: 0.65,
      roughness: 0.34,
      metalness: 0.12,
    });
    const marker = new THREE.Mesh(geometry, material);
    marker.renderOrder = 6;
    const label = makeLabel(`B${index}`, "#ffd796", { width: 0.35, fontSize: 30 });
    const image = new THREE.Mesh(imageGeometry, new THREE.MeshBasicMaterial({
      color: 0xffca75,
      wireframe: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }));
    const imageLabel = makeLabel(`B${index}′`, "#d9b879", { background: false, width: 0.33, fontSize: 29 });
    image.visible = false;
    imageLabel.visible = false;
    barycentersGroup.add(marker, label, image, imageLabel);
    return { marker, label, image, imageLabel };
  });
  scene.add(barycentersGroup);
}

function createDualObjects() {
  dualGroup = new THREE.Group();
  dualItems = derived.links.map((link) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("lineDistance", new THREE.BufferAttribute(new Float32Array(2), 1).setUsage(THREE.DynamicDrawUsage));
    const line = new THREE.Line(geometry, new THREE.LineDashedMaterial({
      color: 0xbca8ff,
      dashSize: 0.105,
      gapSize: 0.062,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }));
    line.renderOrder = 5;
    const glow = new THREE.Line(geometry, new THREE.LineBasicMaterial({
      color: 0xbca8ff,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    }));
    const image = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.057, 0),
      new THREE.MeshBasicMaterial({ color: 0xf0a4cb, wireframe: true, transparent: true, opacity: 0.7, depthWrite: false }),
    );
    image.visible = false;
    dualGroup.add(glow, line, image);
    return { line, glow, image };
  });
  scene.add(dualGroup);
}

function updatePointObjects() {
  const visibleImages = new Set();
  pointItems.forEach(({ mesh, label }, index) => {
    const position = toWorld(state.points[index]);
    mesh.position.copy(position);
    label.position.copy(position).add(new THREE.Vector3(0, 0.17, 0));
  });
  pointImages.forEach(({ mesh, label, cellIndex, vertexIndex, pointIndex }) => {
    const cell = derived.cells[cellIndex];
    const unwrapped = cell.unwrappedVertices[vertexIndex];
    const imageKey = `${pointIndex}:${unwrapped.map((coordinate) => coordinate.toFixed(6)).join(",")}`;
    const differs = state.periodic && unwrapped.some((coordinate, axis) => Math.abs(coordinate - state.points[pointIndex][axis]) > 1e-8);
    const visible = differs && !visibleImages.has(imageKey);
    mesh.visible = visible;
    label.visible = visible;
    if (visible) {
      visibleImages.add(imageKey);
      const position = toWorld(unwrapped);
      mesh.position.copy(position);
      label.position.copy(position).add(new THREE.Vector3(0, 0.155, 0));
    }
  });
  updatePointSelection();
}

function updatePointSelection() {
  if (!sceneReady) return;
  pointItems.forEach(({ mesh }, index) => {
    const selected = index === state.selectedPoint;
    mesh.scale.setScalar(selected ? 1.3 : 1);
    mesh.material.emissiveIntensity = selected ? 0.95 : 0.42;
    mesh.material.color.setHex(selected ? 0xa2f5d8 : 0x79e2bf);
  });
  selectionHalo.position.copy(toWorld(state.points[state.selectedPoint]));
}

function updateTetraObjects() {
  const triangleIndices = [0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 3, 2];
  const edgeIndices = [0, 1, 0, 2, 0, 3, 1, 2, 1, 3, 2, 3];
  tetraItems.forEach(({ mesh, edges }, cellIndex) => {
    const vertices = derived.cells[cellIndex].unwrappedVertices.map(toWorld);
    const positions = mesh.geometry.attributes.position;
    triangleIndices.forEach((vertexIndex, index) => {
      const point = vertices[vertexIndex];
      positions.setXYZ(index, point.x, point.y, point.z);
    });
    positions.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingSphere();
    const edgePositions = edges.geometry.attributes.position;
    edgeIndices.forEach((vertexIndex, index) => {
      const point = vertices[vertexIndex];
      edgePositions.setXYZ(index, point.x, point.y, point.z);
    });
    edgePositions.needsUpdate = true;
    edges.geometry.computeBoundingSphere();
  });
}

function updateBarycenterObjects() {
  barycenterItems.forEach(({ marker, label, image, imageLabel }, index) => {
    const cell = derived.cells[index];
    const position = toWorld(cell.position);
    marker.position.copy(position);
    label.position.copy(position).add(new THREE.Vector3(0.02, 0.17, 0));
    const differs = state.periodic && cell.unwrapped.some((coordinate, axis) => Math.abs(coordinate - cell.position[axis]) > 1e-8);
    image.visible = differs;
    imageLabel.visible = differs;
    if (differs) {
      const imagePosition = toWorld(cell.unwrapped);
      image.position.copy(imagePosition);
      imageLabel.position.copy(imagePosition).add(new THREE.Vector3(0.02, 0.155, 0));
    }
  });
}

function updateDualObjects() {
  dualItems.forEach(({ line, glow, image }, index) => {
    const link = derived.links[index];
    const start = toWorld(link.start);
    const end = toWorld(link.end);
    const positions = line.geometry.attributes.position;
    positions.setXYZ(0, start.x, start.y, start.z);
    positions.setXYZ(1, end.x, end.y, end.z);
    positions.needsUpdate = true;
    const distances = line.geometry.attributes.lineDistance;
    distances.setX(0, 0);
    distances.setX(1, start.distanceTo(end));
    distances.needsUpdate = true;
    line.geometry.computeBoundingSphere();
    const color = link.crossesBoundary ? 0xf0a4cb : 0xbca8ff;
    line.material.color.setHex(color);
    glow.material.color.setHex(color);
    image.visible = link.crossesBoundary;
    image.position.copy(end);
  });
}

function applyVisibility() {
  if (!sceneReady) return;
  pointsGroup.visible = state.visibility.points;
  tetrahedraGroup.visible = state.visibility.tetrahedra;
  dualGroup.visible = state.visibility.links;
}

function updateScene() {
  if (!sceneReady) return;
  updatePointObjects();
  updateTetraObjects();
  updateBarycenterObjects();
  updateDualObjects();
  applyVisibility();
}

function refreshGeometry() {
  derived = computeGeometry(state.points, state.periodic);
  updateScene();
}

function homeCameraPosition() {
  const aspect = elements.container.clientWidth / Math.max(elements.container.clientHeight, 1);
  const scale = aspect < 1.15 ? 1.13 : 1;
  return new THREE.Vector3(5.5, 4.4, 6.5).multiplyScalar(scale);
}

function resetCamera() {
  if (!sceneReady) return;
  camera.position.copy(homeCameraPosition());
  controls.target.set(-0.12, -0.02, 0);
  controls.update();
}

function installPicking() {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerStart = null;

  function intersections(event) {
    if (!state.visibility.points) return [];
    const bounds = renderer.domElement.getBoundingClientRect();
    pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects(pointItems.map((item) => item.mesh), false);
  }

  renderer.domElement.addEventListener("pointerdown", (event) => {
    pointerStart = { x: event.clientX, y: event.clientY };
    elements.tooltip.hidden = true;
  });
  renderer.domElement.addEventListener("pointerup", (event) => {
    if (!pointerStart || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) return;
    const [hit] = intersections(event);
    if (hit) selectPoint(hit.object.userData.pointIndex);
    pointerStart = null;
  });
  renderer.domElement.addEventListener("pointermove", (event) => {
    if (event.buttons) {
      elements.tooltip.hidden = true;
      return;
    }
    const [hit] = intersections(event);
    if (!hit) {
      elements.tooltip.hidden = true;
      renderer.domElement.style.cursor = "grab";
      return;
    }
    const index = hit.object.userData.pointIndex;
    const bounds = elements.container.getBoundingClientRect();
    elements.tooltip.textContent = `P${index}   ${state.points[index].map((value) => value.toFixed(3)).join("  ")}`;
    elements.tooltip.style.left = `${event.clientX - bounds.left}px`;
    elements.tooltip.style.top = `${event.clientY - bounds.top}px`;
    elements.tooltip.hidden = false;
    renderer.domElement.style.cursor = "pointer";
  });
  renderer.domElement.addEventListener("pointerleave", () => {
    elements.tooltip.hidden = true;
    pointerStart = null;
  });
  controls.addEventListener("start", () => { elements.tooltip.hidden = true; });
}

function initializeScene() {
  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a141b, 0.022);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x081016, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.setAttribute("aria-label", "Interactive unit cube with editable tetrahedra, barycenters, and periodic dual links");
  renderer.domElement.style.cursor = "grab";
  elements.container.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.rotateSpeed = 0.65;
  controls.zoomSpeed = 0.8;
  controls.panSpeed = 0.65;
  controls.minDistance = 4.2;
  controls.maxDistance = 17;
  controls.maxPolarAngle = Math.PI * 0.9;

  scene.add(new THREE.HemisphereLight(0xc8ecf2, 0x10212b, 1.65));
  const keyLight = new THREE.DirectionalLight(0xe6fbff, 2.25);
  keyLight.position.set(4, 6, 5);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xb9a5ff, 1.05);
  fillLight.position.set(-4, 1, -3);
  scene.add(fillLight);
  const rimLight = new THREE.PointLight(0x71e4bd, 8, 12, 2);
  rimLight.position.set(-2, 3, 2);
  scene.add(rimLight);

  addStaticCell();
  createPointObjects();
  createTetraObjects();
  createBarycenterObjects();
  createDualObjects();
  sceneReady = true;
  resetCamera();
  updateScene();
  installPicking();

  function resize() {
    const width = elements.container.clientWidth;
    const height = elements.container.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(elements.container);
  resize();

  function animate(time) {
    requestAnimationFrame(animate);
    controls.update();
    if (!reduceMotion && selectionHalo && pointsGroup.visible) {
      const scale = 0.29 + Math.sin(time * 0.0022) * 0.012;
      selectionHalo.scale.set(scale, scale, 1);
    }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  elements.toastMessage.textContent = message;
  elements.toast.hidden = false;
  toastTimer = window.setTimeout(() => { elements.toast.hidden = true; }, 2800);
}

function clearError() {
  elements.error.hidden = true;
  elements.error.textContent = "";
  elements.coordinates.forEach((input) => input.removeAttribute("aria-invalid"));
}

function syncEditor() {
  const point = state.points[state.selectedPoint];
  elements.selector.value = String(state.selectedPoint);
  elements.coordinates.forEach((input, axis) => { input.value = point[axis].toFixed(3); });
}

function selectPoint(index) {
  state.selectedPoint = index;
  clearError();
  syncEditor();
  updatePointSelection();
}

function updateModeInterface() {
  elements.periodic.checked = state.periodic;
  elements.periodicDescription.textContent = state.periodic ? "Minimum-image wrapping" : "Direct Euclidean space";
  elements.modePill.classList.toggle("euclidean", !state.periodic);
  elements.modePill.innerHTML = `<span></span> ${state.periodic ? "Periodic" : "Euclidean"}`;
}

function syncVisibilityInterface() {
  Object.entries(elements.visibility).forEach(([key, input]) => { input.checked = state.visibility[key]; });
}

function applyCoordinates() {
  const values = elements.coordinates.map((input) => input.value);
  const result = parseCoordinates(values);
  if (result.error) {
    elements.error.textContent = result.error;
    elements.error.hidden = false;
    elements.coordinates.forEach((input, axis) => {
      input.setAttribute("aria-invalid", String(result.error.startsWith(["X", "Y", "Z"][axis])));
    });
    return;
  }
  state.points[state.selectedPoint] = result.value;
  clearError();
  syncEditor();
  refreshGeometry();
  showToast(`P${state.selectedPoint} updated · incident cells and dual links refreshed`);
}

function exportJSON() {
  const data = createExportData(state, derived);
  const blob = new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `centroid-cell-${data.mode}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Exported ${data.points.length} points, ${data.tetrahedra.length} cells, and ${data.links.length} links`);
}

function resetWorkbench() {
  state.points = clonePoints();
  state.periodic = true;
  state.visibility = { ...DEFAULT_VISIBILITY };
  state.selectedPoint = 0;
  clearError();
  updateModeInterface();
  syncVisibilityInterface();
  syncEditor();
  refreshGeometry();
  showToast("Defaults restored · camera position unchanged");
}

function bindInterface() {
  state.points.forEach((point, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = `P${index} · Vertex ${index}`;
    elements.selector.appendChild(option);
  });
  elements.pointCount.textContent = String(state.points.length);
  elements.cellCount.textContent = String(TETRAHEDRA.length);
  elements.linkCount.textContent = String(findFaceLinks().length);
  syncEditor();
  updateModeInterface();

  elements.selector.addEventListener("change", () => selectPoint(Number(elements.selector.value)));
  elements.apply.addEventListener("click", applyCoordinates);
  elements.coordinates.forEach((input) => {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        applyCoordinates();
      }
    });
    input.addEventListener("input", () => {
      input.removeAttribute("aria-invalid");
      if (!elements.error.hidden) clearError();
    });
  });
  elements.periodic.addEventListener("change", () => {
    state.periodic = elements.periodic.checked;
    updateModeInterface();
    refreshGeometry();
    showToast(state.periodic ? "Periodic mode · minimum-image geometry active" : "Euclidean mode · direct barycenters and links");
  });
  Object.entries(elements.visibility).forEach(([key, input]) => {
    input.addEventListener("change", () => {
      state.visibility[key] = input.checked;
      applyVisibility();
    });
  });
  elements.export.addEventListener("click", exportJSON);
  elements.reset.addEventListener("click", resetWorkbench);
  elements.home.addEventListener("click", () => {
    resetCamera();
    showToast("Camera returned to the home view");
  });
}

bindInterface();
try {
  initializeScene();
} catch (error) {
  console.error("Unable to initialize the 3D workbench:", error);
  elements.webglError.hidden = false;
}
