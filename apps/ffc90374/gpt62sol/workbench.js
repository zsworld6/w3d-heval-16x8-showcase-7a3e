import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { adjacency, computeGeometry, defaults, tetrahedra } from './topology.js';

const get = (id) => document.getElementById(id);
const stage = get('stage');
const labels = get('scene-labels');
const periodicInput = get('periodic');
const visibility = {
  points: get('show-points'),
  tetrahedra: get('show-tetrahedra'),
  links: get('show-links'),
};
const select = get('point-select');
const fields = ['x', 'y', 'z'].map((axis) => get(`point-${axis}`));
const message = get('edit-message');
const defaultMessage = 'Coordinates must be between 0 and 1.';
let points = defaults.map((point) => [...point]);
let geometry;
let view;

function makeLabel(text, style = '') {
  const label = document.createElement('span');
  label.className = `scene-label ${style}`;
  label.textContent = text;
  labels.append(label);
  return label;
}

function makeLines(vertices, color, opacity) {
  const buffer = new THREE.BufferGeometry().setFromPoints(vertices.map((vertex) => new THREE.Vector3(...vertex)));
  return new THREE.LineSegments(buffer, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
}

function addDomain(scene) {
  const corners = Array.from({ length: 8 }, (_, index) => [index & 1, (index >> 1) & 1, (index >> 2) & 1]);
  const boxEdges = [];
  corners.forEach((corner, index) => {
    [1, 2, 4].forEach((bit) => {
      if (!(index & bit)) boxEdges.push(corner, corners[index | bit]);
    });
  });
  scene.add(makeLines(boxEdges, 0x81a8b2, 0.57));
  const grid = [];
  for (let step = 1; step < 8; step++) {
    const tick = step / 8;
    grid.push([0, 0, tick], [1, 0, tick], [tick, 0, 0], [tick, 0, 1]);
  }
  scene.add(makeLines(grid, 0x56808d, 0.28));

  const cornerDots = new THREE.Points(
    new THREE.BufferGeometry().setFromPoints(corners.map((corner) => new THREE.Vector3(...corner))),
    new THREE.PointsMaterial({ color: 0x93aeb5, size: 3, sizeAttenuation: false, transparent: true, opacity: 0.82 }),
  );
  scene.add(cornerDots);

  return ['x', 'y', 'z'].map((axis, index) => {
    const endpoint = new THREE.Vector3();
    endpoint[axis] = 1;
    const color = [0xeb8b85, 0x75d5a6, 0x83a7ed][index];
    scene.add(new THREE.ArrowHelper(endpoint, new THREE.Vector3(), 1.075, color, 0.038, 0.025));
    const label = makeLabel(axis.toUpperCase(), `axis-label coord-${axis}`);
    return { label, position: endpoint.clone().multiplyScalar(1.13) };
  });
}

function glowTexture() {
  const bitmap = document.createElement('canvas');
  bitmap.width = bitmap.height = 64;
  const context = bitmap.getContext('2d');
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255, 255, 255, .95)');
  gradient.addColorStop(0.23, 'rgba(255, 255, 255, .38)');
  gradient.addColorStop(0.55, 'rgba(255, 255, 255, .09)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(bitmap);
}

function createView() {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.setAttribute('aria-label', 'Orbitable tetrahedra, barycenters and dual links');
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 50);
  const target = new THREE.Vector3(0.37, 0.54, 0.48);
  camera.position.copy(target).add(new THREE.Vector3(2.4, 1.69, 3.25));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.11;
  controls.minZoom = 0.48;
  controls.maxZoom = 5;
  controls.update();

  const axes = addDomain(scene);
  const ambient = new THREE.HemisphereLight(0xe1fffc, 0x38556a, 2.15);
  const light = new THREE.DirectionalLight(0xe9fffd, 2.35);
  light.position.set(-2, 5, 3);
  scene.add(ambient, light);

  const groups = Object.fromEntries(['points', 'tetrahedra', 'links', 'centroids'].map((key) => [key, new THREE.Group()]));
  scene.add(...Object.values(groups));

  const glowMap = glowTexture();
  const pointShape = new THREE.SphereGeometry(0.018, 24, 16);
  const pointMaterial = new THREE.MeshStandardMaterial({ color: 0x7bdcc4, emissive: 0x145244, roughness: 0.27 });
  const selectedMaterial = new THREE.MeshStandardMaterial({ color: 0xc9fff0, emissive: 0x229e7b, roughness: 0.26 });
  const pointGlow = new THREE.SpriteMaterial({ map: glowMap, color: 0x66fdd0, opacity: 0.68, transparent: true, depthWrite: false });
  const pointObjects = defaults.map((_, index) => {
    const marker = new THREE.Mesh(pointShape, pointMaterial);
    const glow = new THREE.Sprite(pointGlow);
    glow.scale.setScalar(0.125);
    marker.add(glow);
    groups.points.add(marker);
    return { marker, glow, label: makeLabel(`P${index}`) };
  });

  const triangles = [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3];
  const segments = [0, 1, 0, 2, 0, 3, 1, 2, 1, 3, 2, 3];
  const palette = [0x468eac, 0x59ddc3, 0x43bbaf, 0x2e91aa, 0x4495a0, 0x58c5b7];
  const tetraObjects = tetrahedra.map((_, index) => {
    const surface = new THREE.BufferGeometry();
    surface.setAttribute('position', new THREE.BufferAttribute(new Float32Array(triangles.length * 3), 3));
    surface.setAttribute('color', new THREE.BufferAttribute(new Float32Array(triangles.length * 3), 3));
    const faces = new THREE.Mesh(surface, new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: index === 5 ? 0.25 : 0.32,
      depthWrite: false, forceSinglePass: true,
    }));
    const outline = new THREE.BufferGeometry();
    outline.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segments.length * 3), 3));
    const edges = new THREE.LineSegments(outline, new THREE.LineBasicMaterial({
      color: index === 5 ? 0x70cfbf : 0x83e0d7, transparent: true, opacity: index === 5 ? 0.64 : 0.58, depthWrite: false,
    }));
    edges.renderOrder = 1;
    const colors = surface.getAttribute('color');
    [0.88, 1.3, 1.05, 0.74].forEach((amount, face) => {
      const tint = new THREE.Color(palette[index]).multiplyScalar(amount);
      for (let offset = 0; offset < 3; offset++) colors.setXYZ(face * 3 + offset, tint.r, tint.g, tint.b);
    });
    groups.tetrahedra.add(faces, edges);
    return { surface, outline };
  });

  const centroidShape = new THREE.OctahedronGeometry(0.017);
  const centroidMaterial = new THREE.MeshBasicMaterial({ color: 0xffd597, depthTest: false });
  const centroidGlow = new THREE.SpriteMaterial({ map: glowMap, color: 0xffb260, opacity: 0.58, transparent: true, depthWrite: false, depthTest: false });
  function makeCentroid(group, image = false) {
    const marker = new THREE.Mesh(centroidShape, centroidMaterial);
    const glow = new THREE.Sprite(centroidGlow);
    marker.renderOrder = 4;
    if (image) marker.scale.setScalar(0.84);
    glow.renderOrder = 4;
    glow.scale.setScalar(0.12);
    marker.add(glow);
    group.add(marker);
    return marker;
  }

  const centroidObjects = tetrahedra.map(() => makeCentroid(groups.centroids));
  const linkShape = new THREE.CylinderGeometry(0.0042, 0.0042, 1, 10);
  const linkMaterial = new THREE.MeshBasicMaterial({ color: 0xffaf58, transparent: true, opacity: 0.9, depthTest: false });
  const linkObjects = adjacency.map(() => {
    const line = new THREE.Mesh(linkShape, linkMaterial);
    line.renderOrder = 3;
    groups.links.add(line);
    return { line, image: makeCentroid(groups.links, true) };
  });

  const projection = new THREE.Vector3();
  const pointLabelOffsets = [[-30, 7], [8, -18], [-24, -13], [-23, -7], [9, -13], [8, -11], [8, -16], [9, 4]];
  let width = 1;
  let height = 1;
  let needsRender = true;
  function placeLabel(label, position, offsetX, offsetY, enabled = true) {
    projection.copy(position).project(camera);
    const left = (projection.x + 1) * width / 2;
    const top = (1 - projection.y) * height / 2;
    label.hidden = !enabled || projection.z < -1 || projection.z > 1 || left < 0 || left > width || top < 0 || top > height;
    label.style.transform = `translate(${Math.round(left + offsetX)}px, ${Math.round(top + offsetY)}px)`;
  }

  function resize() {
    width = Math.max(stage.clientWidth, 1);
    height = Math.max(stage.clientHeight, 1);
    const aspect = width / height;
    const halfHeight = Math.max(0.9, 1 / aspect);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    needsRender = true;
  }

  function setPositions(buffer, indices, vertices) {
    const positions = buffer.getAttribute('position');
    indices.forEach((index, offset) => positions.setXYZ(offset, ...vertices[index]));
    positions.needsUpdate = true;
    buffer.computeBoundingSphere();
  }

  const start = new THREE.Vector3();
  const end = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  function update(current) {
    pointObjects.forEach(({ marker }, index) => marker.position.fromArray(points[index]));
    tetraObjects.forEach(({ surface, outline }, index) => {
      setPositions(surface, triangles, current.cells[index]);
      setPositions(outline, segments, current.cells[index]);
    });
    centroidObjects.forEach((marker, index) => marker.position.fromArray(current.barycenters[index]));
    linkObjects.forEach(({ line, image }, index) => {
      const link = current.links[index];
      start.fromArray(link.start);
      end.fromArray(link.end);
      direction.subVectors(end, start);
      const length = direction.length();
      line.visible = length > 1e-9;
      if (line.visible) {
        line.position.copy(start).lerp(end, 0.5);
        line.scale.y = length;
        line.quaternion.setFromUnitVectors(up, direction.divideScalar(length));
      }
      image.visible = link.end.some((value, axis) => value !== current.barycenters[link.to][axis]);
      image.position.copy(end);
    });
    needsRender = true;
  }

  function updateVisibility() {
    Object.entries(visibility).forEach(([key, input]) => { groups[key].visible = input.checked; });
    needsRender = true;
  }

  function updateSelection() {
    pointObjects.forEach(({ marker, glow, label }, index) => {
      const selected = index === Number(select.value);
      marker.material = selected ? selectedMaterial : pointMaterial;
      marker.scale.setScalar(selected ? 1.23 : 1);
      glow.visible = selected;
      label.classList.toggle('selected', selected);
    });
    needsRender = true;
  }

  controls.addEventListener('change', () => { needsRender = true; });
  new ResizeObserver(resize).observe(stage);
  resize();
  renderer.setAnimationLoop(() => {
    controls.update();
    if (!needsRender) return;
    renderer.render(scene, camera);
    axes.forEach(({ label, position }) => placeLabel(label, position, -8, -8));
    pointObjects.forEach(({ marker, label }, index) => {
      placeLabel(label, marker.position, ...pointLabelOffsets[index], groups.points.visible);
    });
    needsRender = false;
  });
  return { update, updateVisibility, updateSelection };
}

function refreshGeometry() {
  const periodic = periodicInput.checked;
  geometry = computeGeometry(points, periodic);
  get('mode-text').textContent = periodic ? 'PERIODIC' : 'NON-PERIODIC';
  get('mode-badge').classList.toggle('euclidean', !periodic);
  get('boundary-description').textContent = periodic
    ? 'Use minimum-image distances across cell faces.'
    : 'Use direct Euclidean distances within the cube.';
  view?.update(geometry);
}

function showMessage(text = defaultMessage, type = '') {
  message.textContent = text;
  message.className = `control-note edit-message ${type}`;
}

function loadSelection() {
  const current = points[Number(select.value)];
  fields.forEach((field, index) => {
    field.value = String(current[index]);
    field.removeAttribute('aria-invalid');
  });
  showMessage();
  view?.updateSelection();
}

function applyCoordinates(event) {
  event.preventDefault();
  const values = [];
  const errors = [];
  const numeric = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
  fields.forEach((field) => {
    const text = field.value.trim();
    const value = Number(text);
    const axis = field.name.toUpperCase();
    const error = !numeric.test(text) || !Number.isFinite(value) ? `${axis} must be a number.`
      : value < 0 || value > 1 ? `${axis} must be between 0 and 1.` : '';
    if (error) {
      errors.push({ field, error });
      field.setAttribute('aria-invalid', 'true');
    } else {
      field.removeAttribute('aria-invalid');
    }
    values.push(value);
  });
  if (errors.length) {
    showMessage(errors[0].error, 'error');
    errors[0].field.focus();
    return;
  }

  points[Number(select.value)] = values;
  refreshGeometry();
  loadSelection();
  showMessage(`P${select.value} coordinates updated.`, 'success');
}

function exportJSON() {
  const data = {
    mode: periodicInput.checked ? 'periodic' : 'non-periodic',
    points,
    tetrahedra,
    barycenters: geometry.barycenters,
    links: geometry.links,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }));
  const download = document.createElement('a');
  download.href = url;
  download.download = 'centroid-cell.json';
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function reset() {
  points = defaults.map((point) => [...point]);
  periodicInput.checked = true;
  Object.values(visibility).forEach((input) => { input.checked = true; });
  select.value = '0';
  refreshGeometry();
  view?.updateVisibility();
  loadSelection();
}

defaults.forEach((_, index) => select.add(new Option(`P${index} · Vertex ${String(index + 1).padStart(2, '0')}`, String(index))));
get('point-count').textContent = String(defaults.length).padStart(2, '0');
get('tetra-count').textContent = String(tetrahedra.length).padStart(2, '0');
get('link-count').textContent = String(adjacency.length).padStart(2, '0');
periodicInput.addEventListener('change', refreshGeometry);
Object.values(visibility).forEach((input) => input.addEventListener('change', () => view?.updateVisibility()));
select.addEventListener('change', loadSelection);
get('point-form').addEventListener('submit', applyCoordinates);
get('export').addEventListener('click', exportJSON);
get('reset').addEventListener('click', reset);

try {
  view = createView();
} catch (error) {
  console.warn('Unable to initialize the scene:', error);
  get('scene-error').hidden = false;
}
reset();
