import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const viewport = document.getElementById('viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x102a2e);
scene.fog = new THREE.Fog(0x102a2e, 45, 105);
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
camera.position.set(44, 37, 50);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
viewport.prepend(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, -0.5, 0);
controls.minDistance = 25;
controls.maxDistance = 100;
controls.maxPolarAngle = Math.PI / 2.03;
scene.add(new THREE.HemisphereLight(0xc8f3d9, 0x15353a, 2.1));
const sun = new THREE.DirectionalLight(0xe4f9d1, 2.5);
sun.position.set(-15, 35, 18);
scene.add(sun);
const sea = new THREE.Mesh(new THREE.PlaneGeometry(43, 43), new THREE.MeshBasicMaterial({ color: 0x6ab5aa, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
sea.rotation.x = -Math.PI / 2;
sea.position.y = 4.5;
scene.add(sea);
const seaEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(43, 43)), new THREE.LineBasicMaterial({ color: 0x83cabb, transparent: true, opacity: 0.55 }));
seaEdges.rotation.x = -Math.PI / 2;
seaEdges.position.y = 4.5;
scene.add(seaEdges);
const grid = new THREE.GridHelper(80, 40, 0x46716a, 0x31534f);
grid.position.y = -7;
grid.material.transparent = true;
grid.material.opacity = 0.27;
scene.add(grid);
let terrain, terrainLines, marker;
const defaults = { amplitude: 3.5, wavelength: 12, phase: 0, resolution: 80 };
const inputs = Object.fromEntries(Object.keys(defaults).map(key => [key, document.getElementById(key)]));
const validation = document.getElementById('validation');
function clearProbe() {
  if (marker) { scene.remove(marker); marker.traverse(item => { if (item.geometry) item.geometry.dispose(); if (item.material) item.material.dispose(); }); marker = null; }
  document.getElementById('probe-status').textContent = 'AWAITING INPUT';
  document.getElementById('probe-title').textContent = 'No point selected';
  document.getElementById('probe-description').textContent = 'Click anywhere on the terrain to inspect its coordinates.';
  for (const axis of ['x', 'y', 'z']) document.getElementById(`coord-${axis}`).innerHTML = '— <small>m</small>';
}
function rebuild(values) {
  if (terrain) { scene.remove(terrain); terrain.geometry.dispose(); terrain.material.dispose(); }
  if (terrainLines) { scene.remove(terrainLines); terrainLines.geometry.dispose(); terrainLines.material.dispose(); }
  clearProbe();
  const geometry = new THREE.PlaneGeometry(40, 40, values.resolution, values.resolution);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const colors = [];
  const deep = new THREE.Color(0x315c54), high = new THREE.Color(0xb5d69c), color = new THREE.Color();
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index), z = positions.getZ(index);
    const frequency = 2 * Math.PI / values.wavelength;
    const height = values.amplitude * (0.50 * Math.sin(x * frequency + values.phase) * Math.cos(z * frequency * 0.75 - values.phase * 0.5) + 0.3 * Math.sin((x + z) * frequency * 0.48 + values.phase) + 0.2 * Math.cos(z * frequency * 1.25 + x * frequency * 0.3));
    positions.setY(index, height - 1.5);
    color.copy(deep).lerp(high, THREE.MathUtils.clamp((height / Math.max(values.amplitude, 0.01) + 1) / 2, 0, 1));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  terrain = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, side: THREE.DoubleSide }));
  scene.add(terrain);
  const linePositions = [];
  const stride = values.resolution + 1;
  const spacing = Math.max(1, Math.round(values.resolution / 32));
  for (let row = 0; row <= values.resolution; row++) {
    for (let col = 0; col <= values.resolution; col++) {
      const index = row * stride + col;
      if (row % spacing === 0 && col < values.resolution) addSegment(index, index + 1);
      if (col % spacing === 0 && row < values.resolution) addSegment(index, index + stride);
    }
  }
  function addSegment(a, b) { for (const index of [a, b]) linePositions.push(positions.getX(index), positions.getY(index) + 0.025, positions.getZ(index)); }
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  terrainLines = new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({ color: 0xd5edb2, transparent: true, opacity: 0.19 }));
  scene.add(terrainLines);
}
function getValues() {
  const values = {};
  for (const [key, input] of Object.entries(inputs)) {
    const value = Number(input.value);
    if (input.value.trim() === '' || !Number.isFinite(value) || value < Number(input.min) || value > Number(input.max) || (key === 'resolution' && !Number.isInteger(value))) {
      validation.textContent = `${input.previousElementSibling?.textContent || input.name}: enter ${key === 'resolution' ? 'a whole number' : 'a number'} from ${input.min} to ${input.max}.`;
      input.setAttribute('aria-invalid', 'true');
      return null;
    }
    input.removeAttribute('aria-invalid');
    values[key] = value;
  }
  validation.textContent = '';
  return values;
}
document.getElementById('terrain-form').addEventListener('submit', event => { event.preventDefault(); const values = getValues(); if (values) rebuild(values); });
document.getElementById('reset').addEventListener('click', () => { for (const [key, value] of Object.entries(defaults)) { inputs[key].value = value; inputs[key].removeAttribute('aria-invalid'); } validation.textContent = ''; rebuild(defaults); controls.reset(); });
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let down = null;
renderer.domElement.addEventListener('pointerdown', event => { if (event.button === 0) down = { x: event.clientX, y: event.clientY, id: event.pointerId }; });
renderer.domElement.addEventListener('pointermove', event => { if (down && down.id === event.pointerId && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) down.dragged = true; });
renderer.domElement.addEventListener('pointerup', event => {
  if (!down || down.id !== event.pointerId) return;
  const distance = Math.hypot(event.clientX - down.x, event.clientY - down.y);
  const dragged = down.dragged;
  down = null;
  if (dragged || distance > 5) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObject(terrain)[0];
  if (!hit) return;
  const positions = terrain.geometry.attributes.position;
  let nearest = 0, minDistance = Infinity;
  for (let index = 0; index < positions.count; index++) {
    const dx = positions.getX(index) - hit.point.x, dy = positions.getY(index) - hit.point.y, dz = positions.getZ(index) - hit.point.z;
    const distanceSquared = dx * dx + dy * dy + dz * dz;
    if (distanceSquared < minDistance) { minDistance = distanceSquared; nearest = index; }
  }
  clearProbe();
  const point = new THREE.Vector3().fromBufferAttribute(positions, nearest);
  marker = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.35, 20, 12), new THREE.MeshBasicMaterial({ color: 0xd4ff9a }));
  ball.position.y = 0.35;
  marker.add(ball);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.58, 32), new THREE.MeshBasicMaterial({ color: 0xd4ff9a, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; marker.add(ring);
  marker.position.copy(point); scene.add(marker);
  document.getElementById('probe-status').textContent = 'POINT SELECTED';
  document.getElementById('probe-title').textContent = 'Survey point located';
  document.getElementById('probe-description').textContent = 'Coordinates snapped to the nearest terrain vertex.';
  for (const axis of ['x', 'y', 'z']) document.getElementById(`coord-${axis}`).innerHTML = `${point[axis].toFixed(2)} <small>m</small>`;
});
renderer.domElement.addEventListener('pointercancel', () => { down = null; });
function resize() { const width = viewport.clientWidth, height = viewport.clientHeight; renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(viewport);
rebuild(defaults); resize();
function animate() { requestAnimationFrame(animate); controls.update(); renderer.render(scene, camera); }
animate();
