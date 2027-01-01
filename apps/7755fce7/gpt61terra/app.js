import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const container = document.querySelector('#canvas-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe7d4);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
camera.position.set(24, 24, 27);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
container.appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 2, 0);
controls.enableDamping = true;
controls.minDistance = 15;
controls.maxDistance = 65;
controls.update();
const geometry = new THREE.PlaneGeometry(20, 20, 100, 100);
const terrainMesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x77aa33, side: THREE.DoubleSide, wireframe: false }));
terrainMesh.rotation.x = -Math.PI / 2;
scene.add(terrainMesh);
const pointLight = new THREE.PointLight(0xdddddd, 0.5);
pointLight.position.set(70, 70, 0);
scene.add(pointLight);
scene.add(new THREE.HemisphereLight(0x8899cc, 0x334455));
window.noise.seed(42);
let controlledTime = 0;
let paused = false;
const initialPosts = [{ id: 'survey-1', x: -5, y: 3 }, { id: 'survey-2', x: 1, y: -3 }, { id: 'survey-3', x: 5, y: 4 }];
let posts = initialPosts.map(post => ({ ...post }));
let selectedId = 'survey-1';
const markerGroup = new THREE.Group();
markerGroup.name = 'survey-markers';
terrainMesh.add(markerGroup);
const markers = new Map();
const postMaterial = new THREE.MeshStandardMaterial({ color: 0xf3edcd, roughness: 0.65 });
const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x293d2b, roughness: 0.7 });
const accentMaterial = new THREE.MeshStandardMaterial({ color: 0xe9a75b, roughness: 0.7 });
for (const post of posts) {
  const marker = new THREE.Group();
  marker.name = post.id;
  marker.userData.postId = post.id;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.3, 10), postMaterial);
  stem.rotation.x = Math.PI / 2;
  stem.position.z = 0.65;
  marker.add(stem);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 10), accentMaterial);
  head.position.z = 1.3;
  marker.add(head);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 16), darkMaterial);
  base.rotation.x = Math.PI / 2;
  marker.add(base);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 8, 32), postMaterial);
  ring.position.z = 1.3;
  ring.name = 'selection-ring';
  marker.add(ring);
  markerGroup.add(marker);
  markers.set(post.id, marker);
}
function sampleHeight(x, y) {
  let value = 0;
  let scale = 2;
  let frequency = 0.05;
  for (let octave = 0; octave < 5; octave++) {
    value += Math.abs(scale * window.noise.simplex3(x * frequency + 2.4, y * frequency - 1.3, controlledTime * 0.2));
    scale *= 0.5;
    frequency *= 2;
  }
  return 3.5 * Math.pow(Math.sin(value * 4) + 1.5, 0.2);
}
function updateSurface() {
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index++) positions.setZ(index, sampleHeight(positions.getX(index), positions.getY(index)));
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  for (const post of posts) markers.get(post.id).position.set(post.x, post.y, sampleHeight(post.x, post.y) + 0.05);
  document.querySelector('#time-readout').innerHTML = `${controlledTime.toFixed(2).padStart(5, '0')} <small>SEC</small>`;
}
const list = document.querySelector('#post-list');
const xInput = document.querySelector('#post-x');
const yInput = document.querySelector('#post-y');
const error = document.querySelector('#error');
function renderSelection() {
  list.replaceChildren();
  posts.forEach((post, index) => {
    const button = document.createElement('button');
    button.className = `post-item${post.id === selectedId ? ' active' : ''}`;
    button.setAttribute('aria-pressed', String(post.id === selectedId));
    button.innerHTML = `<span class="post-number">0${index + 1}</span><span>${post.id}</span><span class="post-coords">${post.x.toFixed(1)} / ${post.y.toFixed(1)}</span><span class="post-arrow">↗</span>`;
    button.addEventListener('click', () => selectPost(post.id));
    list.appendChild(button);
    markers.get(post.id).getObjectByName('selection-ring').visible = post.id === selectedId;
  });
  const selected = posts.find(post => post.id === selectedId);
  xInput.value = selected.x;
  yInput.value = selected.y;
}
function selectPost(id) { selectedId = id; error.textContent = ''; renderSelection(); }
document.querySelector('#move-post').addEventListener('click', () => {
  const x = Number(xInput.value), y = Number(yInput.value);
  if (xInput.value.trim() === '' || yInput.value.trim() === '' || !Number.isFinite(x) || !Number.isFinite(y)) { error.textContent = 'Enter a valid number for both coordinates.'; return; }
  if (Math.abs(x) > 10 || Math.abs(y) > 10) { error.textContent = 'Coordinates must be within −10 and 10.'; return; }
  if (posts.some(post => post.id !== selectedId && Math.hypot(post.x - x, post.y - y) < 2)) { error.textContent = 'Posts must be at least 2 units apart.'; return; }
  const selected = posts.find(post => post.id === selectedId);
  selected.x = x; selected.y = y;
  error.textContent = '';
  updateSurface(); renderSelection();
});
const toggle = document.querySelector('#toggle-time');
const timeInput = document.querySelector('#time-input');
function updatePlayback() {
  toggle.innerHTML = paused ? '▶ &nbsp; Resume' : 'Ⅱ &nbsp; Pause';
  document.querySelector('#play-status').textContent = paused ? '● PAUSED' : '● LIVE';
}
toggle.addEventListener('click', () => { paused = !paused; updatePlayback(); });
document.querySelector('#apply-time').addEventListener('click', () => {
  const value = Number(timeInput.value);
  if (timeInput.value.trim() === '' || !Number.isFinite(value) || value < 0) { error.textContent = 'Enter a valid, non-negative time.'; return; }
  controlledTime = value; error.textContent = ''; updateSurface();
});
document.querySelector('#reset-survey').addEventListener('click', () => {
  posts = initialPosts.map(post => ({ ...post })); selectedId = 'survey-1'; controlledTime = 0; paused = false;
  timeInput.value = '0'; error.textContent = ''; updatePlayback(); updateSurface(); renderSelection();
});
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerStart;
renderer.domElement.addEventListener('pointerdown', event => { pointerStart = { x: event.clientX, y: event.clientY }; });
renderer.domElement.addEventListener('pointerup', event => {
  if (!pointerStart || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(markerGroup.children, true)[0];
  if (hit) {
    let object = hit.object;
    while (object && !object.userData.postId) object = object.parent;
    if (object) selectPost(object.userData.postId);
  }
});
function resize() {
  const width = container.clientWidth, height = container.clientHeight;
  camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height);
}
window.addEventListener('resize', resize);
resize(); renderSelection(); updateSurface();
window.terrainSurvey = { scene, terrainMesh, markerGroup, sampleHeight, getState: () => ({ controlledTime, paused, selectedId, posts: posts.map(post => ({ ...post })) }) };
let lastFrame = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const delta = (now - lastFrame) / 1000; lastFrame = now;
  if (!paused) { controlledTime += delta; updateSurface(); }
  controls.update(); renderer.render(scene, camera);
}
requestAnimationFrame(animate);
