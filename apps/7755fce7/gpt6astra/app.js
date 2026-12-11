import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const SEED = 42, OFFSET = 0.12, MIN_SEPARATION = 2;
window.noise.seed(SEED);
let controlledTime = 0, paused = false, selectedId = 'survey-1';
const initial = [{ id: 'survey-1', x: -5, y: -4 }, { id: 'survey-2', x: 4, y: -2 }, { id: 'survey-3', x: 0, y: 5 }];
const posts = initial.map(post => ({ ...post }));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeaf0eb);
const terrainMesh = new THREE.Mesh(new THREE.PlaneGeometry(20, 20, 100, 100), new THREE.MeshStandardMaterial({ color: 0x77aa33, side: THREE.DoubleSide, wireframe: false }));
terrainMesh.rotation.x = Math.PI / 2 + 0.3;
scene.add(terrainMesh);
const pointLight = new THREE.PointLight(0xdddddd, 0.5);
pointLight.position.set(70, 70, 0);
scene.add(pointLight, new THREE.HemisphereLight(0x8899cc, 0x334455));
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
$('scene').appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
terrainMesh.updateMatrixWorld(true);
camera.up.copy(new THREE.Vector3(0, 0, 1).transformDirection(terrainMesh.matrixWorld));
camera.position.copy(terrainMesh.localToWorld(new THREE.Vector3(27, -32, 32)));
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(terrainMesh.localToWorld(new THREE.Vector3(0, 0, 3)));
controls.enableDamping = true;
controls.minDistance = 12;
controls.maxDistance = 85;
controls.update();

// Survey coordinates and post geometry share the terrain's local coordinate frame.
const markerGroup = new THREE.Group();
markerGroup.name = 'survey-posts';
terrainMesh.add(markerGroup);
const orange = new THREE.MeshStandardMaterial({ color: 0xe99350, roughness: 0.6 });
const pale = new THREE.MeshStandardMaterial({ color: 0xfff7dc });
const dark = new THREE.MeshStandardMaterial({ color: 0x263e2b });
for (const [index, post] of posts.entries()) {
  const marker = new THREE.Group();
  marker.name = post.id;
  marker.userData.surveyId = post.id;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 1.35, 10), pale);
  stem.rotation.x = Math.PI / 2;
  stem.position.z = 0.675;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.37), orange);
  head.position.z = 1.4;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.15, 16), dark);
  base.rotation.x = Math.PI / 2;
  const selection = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.055, 8, 32), pale);
  selection.position.z = 1.4;
  selection.name = 'selection-ring';
  marker.add(stem, head, base, selection);
  markerGroup.add(marker);
  post.marker = marker;
  const label = document.createElement('span');
  label.className = 'marker-label';
  label.textContent = post.id;
  $('labels').appendChild(label);
  post.label = label;
  const row = document.createElement('button');
  row.className = 'post-row';
  row.innerHTML = `<span class="post-symbol">0${index + 1}</span><span class="post-name">${post.id}</span><span class="post-coordinates"></span>`;
  row.addEventListener('click', () => selectPost(post.id));
  $('post-list').appendChild(row);
  post.row = row;
}

const grid = new THREE.GridHelper(32, 32, 0xb7c5b7, 0xd5dfd4);
grid.rotation.x = Math.PI / 2;
grid.position.z = 2.1;
terrainMesh.add(grid);

function sampleHeight(x, y) {
  let a = 0, scale = 2, frequency = 0.05;
  for (let octave = 0; octave < 5; octave++) {
    a += Math.abs(scale * window.noise.simplex3(x * frequency + 2.4, y * frequency - 1.3, controlledTime * 0.2));
    scale *= 0.5;
    frequency *= 2;
  }
  return 3.5 * Math.pow(Math.sin(a * 4) + 1.5, 0.2);
}
function updateMarkers() {
  for (const post of posts) post.marker.position.set(post.x, post.y, sampleHeight(post.x, post.y) + OFFSET);
}
function updateTerrain() {
  const positions = terrainMesh.geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) positions.setZ(i, sampleHeight(positions.getX(i), positions.getY(i)));
  positions.needsUpdate = true;
  terrainMesh.geometry.computeVertexNormals();
  terrainMesh.geometry.computeBoundingSphere();
  updateMarkers();
  $('clock').textContent = controlledTime.toFixed(2).padStart(5, '0');
}
function selectPost(id) {
  selectedId = id;
  for (const post of posts) {
    const selected = post.id === id;
    post.row.setAttribute('aria-pressed', String(selected));
    post.marker.getObjectByName('selection-ring').visible = selected;
    post.label.classList.toggle('selected', selected);
    post.row.querySelector('.post-coordinates').textContent = `${post.x.toFixed(1)}, ${post.y.toFixed(1)}`;
    if (selected) { $('local-x').value = post.x; $('local-y').value = post.y; }
  }
  $('move-error').textContent = '';
}
function updatePlayback() {
  $('pause').innerHTML = paused ? '▶ <span>Resume</span>' : 'Ⅱ <span>Pause</span>';
  $('run-state').textContent = paused ? 'Paused' : 'Running';
  $('view-status').textContent = paused ? 'TERRAIN PAUSED' : 'LIVE TERRAIN';
  $('footer-time').textContent = paused ? 'Simulation paused' : 'Live simulation';
}
let lastFrame = performance.now();
$('pause').addEventListener('click', () => { paused = !paused; lastFrame = performance.now(); updatePlayback(); });
$('time-form').addEventListener('submit', event => {
  event.preventDefault();
  const value = $('time').value.trim(), time = Number(value);
  if (!value || !Number.isFinite(time) || time < 0) { $('time-error').textContent = 'Enter a finite time of zero seconds or more.'; return; }
  controlledTime = time;
  lastFrame = performance.now();
  $('time-error').textContent = '';
  updateTerrain();
  render();
});
$('move-form').addEventListener('submit', event => {
  event.preventDefault();
  const rawX = $('local-x').value.trim(), rawY = $('local-y').value.trim();
  const x = Number(rawX), y = Number(rawY);
  let error = '';
  if (!rawX || !rawY || !Number.isFinite(x) || !Number.isFinite(y)) error = 'Enter a valid number for both X and Y.';
  else if (Math.abs(x) > 10 || Math.abs(y) > 10) error = 'X and Y must each be between -10 and 10.';
  else if (posts.some(post => post.id !== selectedId && Math.hypot(post.x - x, post.y - y) < MIN_SEPARATION)) error = 'Posts must stay at least 2 units apart.';
  $('move-error').textContent = error;
  if (error) return;
  Object.assign(posts.find(post => post.id === selectedId), { x, y });
  updateMarkers();
  selectPost(selectedId);
  render();
});
$('reset').addEventListener('click', () => {
  posts.forEach((post, index) => Object.assign(post, initial[index]));
  controlledTime = 0;
  paused = false;
  lastFrame = performance.now();
  $('time').value = '0';
  $('time-error').textContent = '';
  selectPost('survey-1');
  updatePlayback();
  updateTerrain();
  render();
});
const raycaster = new THREE.Raycaster();
let pointerStart = null;
renderer.domElement.addEventListener('pointerdown', event => { pointerStart = { x: event.clientX, y: event.clientY }; });
renderer.domElement.addEventListener('pointerup', event => {
  if (!pointerStart || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) return;
  pointerStart = null;
  const rect = renderer.domElement.getBoundingClientRect();
  const pointer = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
  scene.updateMatrixWorld(true);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(markerGroup.children, true).find(hit => hit.object.visible);
  if (hit) {
    let object = hit.object;
    while (object && !object.userData.surveyId) object = object.parent;
    if (object) selectPost(object.userData.surveyId);
  }
});
function render() {
  renderer.render(scene, camera);
  const width = $('scene').clientWidth, height = $('scene').clientHeight;
  for (const post of posts) {
    const projected = post.marker.localToWorld(new THREE.Vector3(0, 0, 1.85)).project(camera);
    post.label.style.left = `${(projected.x + 1) * width / 2}px`;
    post.label.style.top = `${(-projected.y + 1) * height / 2}px`;
    post.label.hidden = projected.z < -1 || projected.z > 1;
  }
}
function resize() {
  const width = $('scene').clientWidth, height = $('scene').clientHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.fov = width < 600 ? 52 : 42;
  camera.updateProjectionMatrix();
  render();
}
window.terrainSurvey = {
  scene, terrainMesh, markerGroup, sampleHeight,
  getState: () => ({ controlledTime, paused, selectedId, seed: SEED, bounds: { minX: -10, maxX: 10, minY: -10, maxY: 10 }, minSeparation: MIN_SEPARATION, markerOffset: OFFSET, posts: posts.map(({ id, x, y, marker }) => ({ id, x, y, z: marker.position.z })) })
};
selectPost(selectedId);
updateTerrain();
new ResizeObserver(resize).observe($('scene'));
resize();
function animate(now) {
  const elapsed = Math.max(0, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!paused) { controlledTime += elapsed; updateTerrain(); }
  controls.update();
  render();
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
