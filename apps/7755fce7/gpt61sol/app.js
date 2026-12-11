import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
noise.seed(42);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe9ede8);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10000);
camera.position.set(25, -30, 26);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
$('scene').appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, -3.5, 0);
controls.enableDamping = true;
const geometry = new THREE.PlaneGeometry(20, 20, 100, 100);
const material = new THREE.MeshStandardMaterial({ color: 0x77aa33, side: THREE.DoubleSide, wireframe: false });
const terrainMesh = new THREE.Mesh(geometry, material);
terrainMesh.rotation.x = Math.PI / 2 + 0.3;
scene.add(terrainMesh);
const pointLight = new THREE.PointLight(0xdddddd, 0.5);
pointLight.position.set(70, 70, 0);
scene.add(pointLight, new THREE.HemisphereLight(0x8899cc, 0x334455));
const markerGroup = new THREE.Group();
markerGroup.name = 'survey-posts';
terrainMesh.add(markerGroup);
const initial = [{ id: 'survey-1', x: -5, y: -4 }, { id: 'survey-2', x: 4, y: -1 }, { id: 'survey-3', x: 0, y: 6 }];
const posts = initial.map(p => ({ ...p }));
const markerOffset = 0.12, minSeparation = 2;
let controlledTime = 0, paused = false, selectedId = 'survey-1';
const postMaterial = new THREE.MeshBasicMaterial({ color: 0xf0f0d9 });
const darkMaterial = new THREE.MeshBasicMaterial({ color: 0x243b31 });
const accentMaterial = new THREE.MeshBasicMaterial({ color: 0xf3b24e });
for (const post of posts) {
  const marker = new THREE.Group();
  marker.name = post.id;
  marker.userData.id = post.id;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.14, 1.65, 12), postMaterial);
  stem.rotation.x = Math.PI / 2;
  stem.position.z = 0.825;
  const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.37), accentMaterial);
  cap.position.z = 1.8;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 16), darkMaterial);
  base.rotation.x = Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.065, 8, 32), accentMaterial);
  ring.position.z = 0.15;
  ring.name = 'selection-ring';
  marker.add(stem, cap, base, ring);
  markerGroup.add(marker);
}
function sampleHeight(x, y) {
  let a = 0, scale = 2, freq = 0.05;
  for (let n = 0; n < 5; n++) {
    a += Math.abs(scale * noise.simplex3(x * freq + 2.4, y * freq - 1.3, controlledTime * 0.2));
    scale *= 0.5;
    freq *= 2;
  }
  return 3.5 * Math.pow(Math.sin(a * 4) + 1.5, 0.2);
}
function updateMarkers() {
  posts.forEach((post, i) => {
    const marker = markerGroup.children[i];
    marker.position.set(post.x, post.y, sampleHeight(post.x, post.y) + markerOffset);
    marker.getObjectByName('selection-ring').visible = post.id === selectedId;
  });
}
function updateSurface() {
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) positions.setZ(i, sampleHeight(positions.getX(i), positions.getY(i)));
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  updateMarkers();
  $('time-display').textContent = controlledTime.toFixed(2);
  scene.updateMatrixWorld(true);
}
function refreshSelection() {
  $('post-list').replaceChildren(...posts.map((post, i) => {
    const button = document.createElement('button');
    button.className = 'post-row';
    button.setAttribute('aria-pressed', String(post.id === selectedId));
    button.innerHTML = `<span class="post-symbol">${post.id === selectedId ? '◉' : '◇'}</span><span class="post-name">${post.id}</span><span class="post-coords">${post.x.toFixed(1)}, ${post.y.toFixed(1)}</span>`;
    button.onclick = () => select(post.id);
    return button;
  }));
  const post = posts.find(p => p.id === selectedId);
  $('x').value = post.x;
  $('y').value = post.y;
  $('selected-label').textContent = selectedId;
  updateMarkers();
}
function select(id) { selectedId = id; $('message').textContent = ''; refreshSelection(); }
function refreshTimeState() {
  $('pause').textContent = paused ? '▶ Resume' : 'Ⅱ Pause';
  $('status').textContent = paused ? 'Paused' : 'Running';
  $('live-state').textContent = paused ? 'SURFACE PAUSED' : 'LIVE SURFACE';
}
$('pause').onclick = () => { paused = !paused; refreshTimeState(); };
$('time-form').noValidate = true;
$('time-form').onsubmit = event => {
  event.preventDefault();
  const raw = $('time').value.trim(), value = Number(raw);
  if (!raw || !Number.isFinite(value) || value < 0) { $('message').textContent = 'Enter a finite time of zero or greater.'; return; }
  controlledTime = value;
  previousTime = performance.now();
  updateSurface();
  $('message').textContent = '';
};
$('move-form').noValidate = true;
$('move-form').onsubmit = event => {
  event.preventDefault();
  const x = Number($('x').value), y = Number($('y').value);
  let error = '';
  if (!$('x').value.trim() || !$('y').value.trim() || !Number.isFinite(x) || !Number.isFinite(y)) error = 'Enter a valid number for both X and Y.';
  else if (Math.abs(x) > 10 || Math.abs(y) > 10) error = 'X and Y must each be between -10 and 10.';
  else if (posts.some(p => p.id !== selectedId && Math.hypot(p.x - x, p.y - y) < minSeparation)) error = 'Posts must remain at least 2 units apart.';
  $('message').textContent = error;
  if (error) return;
  Object.assign(posts.find(p => p.id === selectedId), { x, y });
  refreshSelection();
  scene.updateMatrixWorld(true);
};
$('reset').onclick = () => {
  posts.forEach((p, i) => Object.assign(p, initial[i]));
  selectedId = 'survey-1'; controlledTime = 0; paused = false;
  previousTime = performance.now();
  $('time').value = '0'; $('message').textContent = '';
  refreshSelection(); refreshTimeState(); updateSurface();
};
const raycaster = new THREE.Raycaster();
let pointerStart;
renderer.domElement.addEventListener('pointerdown', e => { pointerStart = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!pointerStart || Math.hypot(e.clientX - pointerStart.x, e.clientY - pointerStart.y) > 5) return;
  const rect = renderer.domElement.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1), camera);
  const hit = raycaster.intersectObjects(markerGroup.children, true).find(h => h.object.visible);
  if (hit) {
    let object = hit.object;
    while (!object.userData.id && object.parent) object = object.parent;
    if (object.userData.id) select(object.userData.id);
  }
});
new ResizeObserver(() => {
  const { width, height } = $('scene').getBoundingClientRect();
  renderer.setSize(width, height); camera.aspect = width / height;
  camera.updateProjectionMatrix();
}).observe($('scene'));
window.terrainSurvey = {
  scene, terrainMesh, markerGroup, sampleHeight,
  getState: () => ({ controlledTime, paused, selectedId, seed: 42, bounds: { minX: -10, maxX: 10, minY: -10, maxY: 10 }, minSeparation, markerOffset, posts: posts.map((p, i) => ({ ...p, z: markerGroup.children[i].position.z })) })
};
refreshSelection(); updateSurface();
let previousTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  if (!paused) { controlledTime += (now - previousTime) / 1000; updateSurface(); }
  previousTime = now;
  controls.update();
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
