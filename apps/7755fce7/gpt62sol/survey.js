import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const extent = 10;
const segments = 100;
const minSeparation = 2;
const markerOffset = 0.12;
const initialPositions = [[-5, -3.5], [4.5, 1.5], [-2, 5.5]];
let controlledTime = 0;
let paused = false;
let selectedId = 'survey-1';
let previousFrame;
let timeEdited = false;

window.noise.seed(42);

function sampleHeight(x, y) {
  let amplitude = 2;
  let frequency = 0.05;
  let total = 0;
  for (let octave = 0; octave < 5; octave++) {
    total += Math.abs(amplitude * window.noise.simplex3(x * frequency + 2.4, y * frequency - 1.3, controlledTime * 0.2));
    amplitude *= 0.5;
    frequency *= 2;
  }
  return 3.5 * Math.pow(Math.sin(total * 4) + 1.5, 0.2);
}

const element = id => document.getElementById(id);
const viewport = element('viewport');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(37, 1, 0.1, 150);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.domElement.setAttribute('aria-label', 'Interactive terrain with three survey posts');
viewport.prepend(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 14;
controls.maxDistance = 80;
controls.maxPolarAngle = Math.PI / 2 - 0.06;
controls.target.set(0, 0.35, 0);

const geometry = new THREE.PlaneGeometry(extent * 2, extent * 2, segments, segments);
const positions = geometry.getAttribute('position');
positions.setUsage(THREE.DynamicDrawUsage);
geometry.getAttribute('normal').setUsage(THREE.DynamicDrawUsage);
geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 2), 15);
const terrainMesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x77aa33, side: THREE.DoubleSide, wireframe: false }));
terrainMesh.name = 'terrain';
terrainMesh.rotation.x = -Math.PI / 2;
scene.add(terrainMesh);

const pointLight = new THREE.PointLight(0xdddddd, 0.5);
pointLight.position.set(70, 70, 0);
const hemisphereLight = new THREE.HemisphereLight(0x8899cc, 0x334455);
const keyLight = new THREE.DirectionalLight(0xfff3d8, 1.9);
keyLight.position.set(-9, 17, 7);
scene.add(pointLight, hemisphereLight, keyLight);

const contours = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
  vertexShader: `
    varying float elevation;
    void main() {
      elevation = position.z;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying float elevation;
    void main() {
      float band = elevation / 0.24;
      float width = fwidth(band);
      float distanceToLine = abs(fract(band + 0.5) - 0.5);
      float line = 1.0 - smoothstep(0.0, max(width, 0.001), distanceToLine);
      gl_FragColor = vec4(0.11, 0.21, 0.12, line * 0.31 * (1.0 - smoothstep(0.22, 0.62, width)));
    }
  `,
}));
terrainMesh.add(contours);

const perimeter = [];
const stride = segments + 1;
for (let index = 0; index < segments; index++) perimeter.push(index);
for (let index = 0; index < segments; index++) perimeter.push(index * stride + segments);
for (let index = 0; index < segments; index++) perimeter.push(segments * stride + segments - index);
for (let index = 0; index < segments; index++) perimeter.push((segments - index) * stride);
const baseHeight = 1.05;
const skirtGeometry = new THREE.BufferGeometry();
const skirtPositions = new THREE.BufferAttribute(new Float32Array(perimeter.length * 6), 3);
skirtPositions.setUsage(THREE.DynamicDrawUsage);
const skirtColors = [];
const skirtIndices = [];
const rim = new THREE.Color(0x527147);
const foot = new THREE.Color(0x2a463a);
perimeter.forEach((vertex, index) => {
  const top = index * 2;
  const next = ((index + 1) % perimeter.length) * 2;
  skirtPositions.setXYZ(top, positions.getX(vertex), positions.getY(vertex), 4);
  skirtPositions.setXYZ(top + 1, positions.getX(vertex), positions.getY(vertex), baseHeight);
  skirtColors.push(rim.r, rim.g, rim.b, foot.r, foot.g, foot.b);
  skirtIndices.push(top, next, top + 1, next, next + 1, top + 1);
});
skirtGeometry.setAttribute('position', skirtPositions);
skirtGeometry.setAttribute('color', new THREE.Float32BufferAttribute(skirtColors, 3));
skirtGeometry.setIndex(skirtIndices);
skirtGeometry.boundingSphere = geometry.boundingSphere.clone();
const skirt = new THREE.Mesh(skirtGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true }));
terrainMesh.add(skirt);

function outline(size, z, color, opacity) {
  const corners = [[-size, -size], [size, -size], [size, size], [-size, size]];
  const points = corners.map(([x, y]) => new THREE.Vector3(x, y, z));
  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
}

const base = new THREE.Mesh(new THREE.BoxGeometry(20.25, 20.25, 0.3), new THREE.MeshStandardMaterial({ color: 0x345448 }));
base.position.z = baseHeight - 0.12;
terrainMesh.add(base, outline(10.015, 1.5, 0xc3c69b, 0.4), outline(10.015, 1.72, 0xc3c69b, 0.22));

const grid = new THREE.GridHelper(23, 10, 0x839a81, 0x9cae97);
grid.rotation.x = Math.PI / 2;
grid.position.z = 0.24;
grid.material.transparent = true;
grid.material.opacity = 0.4;
terrainMesh.add(grid, outline(11.5, 0.24, 0x6b836d, 0.55));

const markerGroup = new THREE.Group();
markerGroup.name = 'survey-posts';
terrainMesh.add(markerGroup);
const list = element('post-list');
const labels = element('post-labels');
const xInput = element('post-x');
const yInput = element('post-y');
const timeInput = element('time-input');
const clock = element('clock');
const moveError = element('move-error');
const timeError = element('time-error');
const postMaterial = new THREE.MeshStandardMaterial({ color: 0xffefc5, roughness: 0.72 });
const selectedMaterial = new THREE.MeshStandardMaterial({ color: 0xee713b, roughness: 0.65 });
const postBase = new THREE.MeshStandardMaterial({ color: 0x365044 });
const markerRing = new THREE.MeshBasicMaterial({ color: 0xef8a46 });
const pickable = [];
const coordinateFormat = new Intl.NumberFormat('en', { minimumFractionDigits: 1, maximumFractionDigits: 3, useGrouping: false });

function uprightCylinder(radius, height, z, material) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 12), material);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.z = z;
  return mesh;
}

const posts = initialPositions.map(([x, y], index) => {
  const id = `survey-${index + 1}`;
  const object = new THREE.Group();
  object.name = id;
  object.userData.id = id;
  const pedestal = uprightCylinder(0.29, 0.23, 0, postBase);
  const stem = uprightCylinder(0.08, 1.43, 0.68, postMaterial);
  const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.38), postMaterial);
  head.position.z = 1.42;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.043, 8, 32), markerRing);
  ring.position.z = 0.29;
  object.add(pedestal, stem, head, ring);
  for (const part of [pedestal, stem, head]) {
    part.userData.id = id;
    pickable.push(part);
  }
  markerGroup.add(object);

  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'post';
  button.setAttribute('aria-label', id);
  button.innerHTML = `<i class="post-indicator" aria-hidden="true"></i><span class="post-id">${id}</span><span class="position"></span>`;
  button.addEventListener('click', () => selectPost(id));
  item.append(button);
  list.append(item);

  const label = document.createElement('div');
  label.className = 'map-pin';
  const tag = document.createElement('span');
  tag.textContent = `P0${index + 1}`;
  label.append(tag);
  labels.append(label);
  return { id, x, y, object, stem, head, ring, label, button, positionText: button.querySelector('.position') };
});

function updateMarker(post) {
  post.object.position.set(post.x, post.y, sampleHeight(post.x, post.y) + markerOffset);
}

function updateTerrain() {
  for (let vertex = 0; vertex < positions.count; vertex++) {
    positions.setZ(vertex, sampleHeight(positions.getX(vertex), positions.getY(vertex)));
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  perimeter.forEach((vertex, index) => skirtPositions.setZ(index * 2, positions.getZ(vertex)));
  skirtPositions.needsUpdate = true;
  posts.forEach(updateMarker);
}

function setError(target, message = '') {
  target.textContent = message;
  target.hidden = !message;
}

function selectPost(id) {
  selectedId = id;
  for (const post of posts) {
    const selected = post.id === id;
    post.ring.visible = selected;
    post.stem.material = post.head.material = selected ? selectedMaterial : postMaterial;
    post.stem.scale.y = selected ? 1.28 : 1;
    post.stem.position.z = selected ? 0.87 : 0.68;
    post.head.position.z = selected ? 1.81 : 1.42;
    post.head.scale.setScalar(selected ? 1.24 : 1);
    post.label.classList.toggle('selected', selected);
    post.button.setAttribute('aria-pressed', String(selected));
    post.positionText.textContent = `X ${coordinateFormat.format(post.x)}  Y ${coordinateFormat.format(post.y)}`;
    if (selected) {
      xInput.value = post.x;
      yInput.value = post.y;
    }
  }
  setError(moveError);
}

const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let pointerStart;
renderer.domElement.addEventListener('pointerdown', event => {
  pointerStart = event.isPrimary && event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : undefined;
});
renderer.domElement.addEventListener('pointercancel', () => { pointerStart = undefined; });
renderer.domElement.addEventListener('pointerup', event => {
  const start = pointerStart;
  pointerStart = undefined;
  if (!start || start.id !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
  const rect = renderer.domElement.getBoundingClientRect();
  mouse.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld();
  raycaster.setFromCamera(mouse, camera);
  const [hit] = raycaster.intersectObjects(pickable, false);
  if (!hit) return;
  const [surface] = raycaster.intersectObjects([terrainMesh, skirt, base], false);
  if (!surface || hit.distance < surface.distance) {
    selectPost(hit.object.userData.id);
    draw();
  }
});

element('move-form').addEventListener('submit', event => {
  event.preventDefault();
  const x = xInput.valueAsNumber;
  const y = yInput.valueAsNumber;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    setError(moveError, 'Enter a numeric value for both X and Y.');
    return;
  }
  if (Math.abs(x) > extent || Math.abs(y) > extent) {
    setError(moveError, 'X and Y must be between −10 and 10.');
    return;
  }
  const conflict = posts.find(post => post.id !== selectedId && Math.hypot(post.x - x, post.y - y) < minSeparation);
  if (conflict) {
    setError(moveError, `Keep at least ${minSeparation} units away from ${conflict.id}.`);
    return;
  }
  const post = posts.find(post => post.id === selectedId);
  post.x = x;
  post.y = y;
  updateMarker(post);
  selectPost(post.id);
  draw();
});

function updateClock() {
  const formatted = controlledTime.toFixed(2);
  if (clock.textContent !== formatted) clock.textContent = formatted;
  if (!paused && !timeEdited && document.activeElement !== timeInput && timeInput.value !== formatted) timeInput.value = formatted;
}

function setPaused(value) {
  paused = value;
  previousFrame = undefined;
  element('run-status').classList.toggle('is-paused', paused);
  element('run-label').textContent = paused ? 'Paused' : 'Live';
  element('toggle-label').textContent = paused ? 'Resume' : 'Pause';
  element('toggle-icon').setAttribute('d', paused ? 'M7 4.5 15 10l-8 5.5z' : 'M7 5v10m6-10v10');
  if (paused && !timeEdited) timeInput.value = String(controlledTime);
  updateClock();
}

element('toggle-time').addEventListener('click', () => setPaused(!paused));
timeInput.addEventListener('input', () => { timeEdited = true; });
element('time-form').addEventListener('submit', event => {
  event.preventDefault();
  const time = timeInput.valueAsNumber;
  if (!Number.isFinite(time)) {
    setError(timeError, 'Enter a numeric time in seconds.');
    return;
  }
  controlledTime = time;
  previousFrame = undefined;
  timeEdited = false;
  setError(timeError);
  updateTerrain();
  updateClock();
  draw();
});

element('reset').addEventListener('click', () => {
  posts.forEach((post, index) => {
    [post.x, post.y] = initialPositions[index];
  });
  controlledTime = 0;
  timeEdited = false;
  setError(timeError);
  setPaused(false);
  selectPost('survey-1');
  updateTerrain();
  timeInput.value = '0';
  updateClock();
  draw();
});

const labelPosition = new THREE.Vector3();
const axisPath = element('axis-lines');
const axes = ['x', 'y', 'z'].map((name, index) => ({ label: element(`axis-${name}`), direction: new THREE.Vector3().setComponent(index, 1) }));
const axisDirection = new THREE.Vector3();
let viewportWidth;
let viewportHeight;

function draw() {
  renderer.render(scene, camera);
  for (const post of posts) {
    labelPosition.set(0, 0, post.head.position.z + 0.38 * post.head.scale.z);
    post.object.localToWorld(labelPosition).project(camera);
    post.label.hidden = labelPosition.z < -1 || labelPosition.z > 1;
    post.label.style.transform = `translate(${(labelPosition.x + 1) * viewportWidth / 2}px, ${(1 - labelPosition.y) * viewportHeight / 2}px)`;
  }
  let path = '';
  for (const { label, direction } of axes) {
    axisDirection.copy(direction).transformDirection(terrainMesh.matrixWorld).transformDirection(camera.matrixWorldInverse);
    path += `M27 26l${axisDirection.x * 16} ${-axisDirection.y * 16}`;
    label.setAttribute('x', 27 + axisDirection.x * 21);
    label.setAttribute('y', 26 - axisDirection.y * 21);
  }
  axisPath.setAttribute('d', path);
}

function resize(initial = false) {
  viewportWidth = viewport.clientWidth;
  viewportHeight = viewport.clientHeight;
  if (!viewportWidth || !viewportHeight) return;
  camera.aspect = viewportWidth / viewportHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(viewportWidth, viewportHeight, false);
  if (initial) {
    const distance = Math.max(36.5, 50 / camera.aspect);
    camera.position.set(0.72, 0.81, 1).setLength(distance).add(controls.target);
    controls.update();
  }
  draw();
}

window.terrainSurvey = {
  scene,
  terrainMesh,
  markerGroup,
  getState() {
    return {
      controlledTime, paused, selectedId, minSeparation, markerOffset,
      bounds: { minX: -extent, maxX: extent, minY: -extent, maxY: extent },
      posts: posts.map(({ id, x, y, object }) => ({ id, x, y, z: object.position.z })),
    };
  },
  sampleHeight,
};

selectPost(selectedId);
updateTerrain();
resize(true);
new ResizeObserver(() => resize()).observe(viewport);

function animate(timestamp) {
  if (!paused && previousFrame !== undefined) {
    controlledTime += (timestamp - previousFrame) / 1000;
    updateTerrain();
    updateClock();
  }
  previousFrame = timestamp;
  controls.update();
  draw();
  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);
