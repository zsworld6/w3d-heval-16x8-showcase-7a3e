import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const palette = [
  { name: 'amber', color: '#e8b26e' }, { name: 'coral', color: '#df8d80' },
  { name: 'sky', color: '#85aac0' }, { name: 'lilac', color: '#aaa0c3' },
  { name: 'ice', color: '#b8d3ca' }, { name: 'mint', color: '#9ebc99' }
];
const count = 24;
const container = document.querySelector('#scene');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, .1, 100);
camera.position.set(13, 10, 16);
const inspectCamera = new THREE.OrthographicCamera(-5, 5, 5, -5, .1, 100);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
container.prepend(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = .07;
controls.enablePan = false;
controls.minDistance = 9;
controls.maxDistance = 35;
controls.target.set(0, 0, 0);
scene.add(new THREE.AmbientLight(0xffffff, 1.6));
const light = new THREE.DirectionalLight(0xffffff, 2.4); light.position.set(-4, 10, 8); scene.add(light);
const rim = new THREE.DirectionalLight(0xc3d7ff, 1.1); rim.position.set(5, -2, -8); scene.add(rim);

// A deterministic field of individually selectable, softly twisting ribbon strips.
const ribbons = [];
for (let index = 0; index < count; index++) {
  const column = index % 6;
  const row = Math.floor(index / 6);
  const x = (column - 2.5) * 1.18;
  const z = (row - 1.5) * 1.35;
  const phase = index * 1.73;
  const height = 4.0 + .6 * Math.sin(index * 2.1);
  const points = [];
  const vertices = [];
  const indices = [];
  const segments = 64;
  for (let step = 0; step <= segments; step++) {
    const t = step / segments;
    const px = x + .42 * Math.sin(t * Math.PI * 2 + phase) + .25 * Math.sin(t * 3 + phase * .4);
    const py = (t - .5) * height + .14 * Math.sin(phase);
    const pz = z + .46 * Math.cos(t * Math.PI * 2 + phase * .8);
    points.push(new THREE.Vector3(px, py, pz));
    const angle = phase * .4 + t * 5.3;
    const width = .20 + .035 * Math.sin(index);
    vertices.push(px - Math.cos(angle) * width, py, pz - Math.sin(angle) * width, px + Math.cos(angle) * width, py, pz + Math.sin(angle) * width);
    if (step < segments) { const base = step * 2; indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color: palette[index % palette.length].color, side: THREE.DoubleSide, roughness: .48, metalness: .13, emissive: 0x000000 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.index = index; scene.add(mesh);
  const length = points.slice(1).reduce((sum, point, pointIndex) => sum + point.distanceTo(points[pointIndex]), 0);
  ribbons.push({ mesh, points, length, color: index % palette.length });
}
const grid = new THREE.GridHelper(16, 16, 0x56604e, 0x3c4439);
grid.position.y = -3.1; grid.material.transparent = true; grid.material.opacity = .24; scene.add(grid);

const idInput = document.querySelector('#ribbon-id');
const error = document.querySelector('#id-error');
const card = document.querySelector('#selection-card');
const inspectButton = document.querySelector('#inspect');
const hoverId = document.querySelector('#hover-id');
const paletteElement = document.querySelector('#palette');
let selected = null, hovered = null, inspecting = false;

palette.forEach((entry, index) => {
  const button = document.createElement('button'); button.className = 'swatch-button'; button.title = `Set color to ${entry.name}`; button.setAttribute('aria-label', entry.name);
  button.innerHTML = `<span class="swatch" style="--swatch:${entry.color}"></span>${entry.name}`;
  button.addEventListener('click', () => { if (selected === null) return; ribbons[selected].color = index; updateUI(); });
  paletteElement.append(button);
});
function updateUI() {
  ribbons.forEach((ribbon, index) => {
    ribbon.mesh.material.color.set(palette[ribbon.color].color);
    ribbon.mesh.material.emissive.set(index === selected ? 0x45452a : index === hovered ? 0x292f25 : 0x000000);
    ribbon.mesh.visible = !inspecting || index === selected;
  });
  [...paletteElement.children].forEach((button, index) => { button.disabled = selected === null; button.classList.toggle('active', selected !== null && ribbons[selected].color === index); });
  inspectButton.disabled = selected === null;
  inspectButton.setAttribute('aria-checked', String(inspecting));
  grid.visible = !inspecting;
  document.querySelector('#scene-label').innerHTML = inspecting ? 'ISOLATED VIEW <span>·</span> PRESS I TO EXIT' : 'DRAG TO ORBIT <span>·</span> SCROLL TO ZOOM';
  if (selected === null) {
    card.innerHTML = '<div class="empty-icon">✳</div><div><strong>Nothing selected</strong><p>Click a ribbon or enter an ID above.</p></div><span class="card-arrow">↗</span>';
  } else {
    const ribbon = ribbons[selected];
    card.innerHTML = `<div class="empty-icon">${String(selected + 1).padStart(2, '0')}</div><div><strong>Ribbon ${String(selected + 1).padStart(2, '0')}</strong><p>Length ${ribbon.length.toFixed(2)} units &nbsp;·&nbsp; ${palette[ribbon.color].name}</p></div><span class="card-arrow">↗</span>`;
  }
}
function select(index) {
  if (inspecting && index !== selected) setInspect(false);
  selected = index; idInput.value = index === null ? '' : index + 1; error.textContent = ''; updateUI();
}
function setInspect(value) {
  if (value && selected === null) return;
  inspecting = value; controls.enabled = !value;
  if (value) {
    const box = new THREE.Box3().setFromObject(ribbons[selected].mesh);
    const center = box.getCenter(new THREE.Vector3()); const size = box.getSize(new THREE.Vector3());
    const aspect = container.clientWidth / container.clientHeight;
    const halfHeight = Math.max(size.y * .7, size.x * .7 / aspect, 1.5);
    inspectCamera.left = -halfHeight * aspect; inspectCamera.right = halfHeight * aspect; inspectCamera.top = halfHeight; inspectCamera.bottom = -halfHeight;
    inspectCamera.position.set(center.x, center.y, center.z + 15); inspectCamera.lookAt(center); inspectCamera.updateProjectionMatrix();
  }
  updateUI();
}
idInput.addEventListener('keydown', event => {
  if (event.key !== 'Enter') return;
  const value = Number(idInput.value);
  if (idInput.value.trim() === '' || !Number.isInteger(value) || value < 1 || value > count) { error.textContent = `Enter a whole number from 1 to ${count}.`; return; }
  select(value - 1);
});
inspectButton.addEventListener('click', () => setInspect(!inspecting));
document.addEventListener('keydown', event => { if (event.key.toLowerCase() === 'i' && !event.repeat && document.activeElement !== idInput && selected !== null) setInspect(!inspecting); });
document.querySelector('#clear-colors').addEventListener('click', () => { ribbons.forEach((ribbon, index) => ribbon.color = index % palette.length); updateUI(); });
document.querySelector('#reset-camera').addEventListener('click', () => { if (inspecting) setInspect(false); camera.position.set(13, 10, 16); controls.target.set(0, 0, 0); controls.update(); });
const raycaster = new THREE.Raycaster(); const pointer = new THREE.Vector2();
function hit(event) {
  const rect = renderer.domElement.getBoundingClientRect(); pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
  raycaster.setFromCamera(pointer, inspecting ? inspectCamera : camera);
  const hits = raycaster.intersectObjects(ribbons.filter(ribbon => ribbon.mesh.visible).map(ribbon => ribbon.mesh));
  return hits.length ? hits[0].object.userData.index : null;
}
let downPosition = null;
renderer.domElement.addEventListener('pointerdown', event => { downPosition = { x: event.clientX, y: event.clientY }; });
renderer.domElement.addEventListener('pointerup', event => { if (downPosition && Math.hypot(event.clientX - downPosition.x, event.clientY - downPosition.y) < 5) select(hit(event)); downPosition = null; });
renderer.domElement.addEventListener('pointermove', event => { const next = hit(event); if (next !== hovered) { hovered = next; hoverId.textContent = next === null ? '—' : `#${String(next + 1).padStart(2, '0')}`; renderer.domElement.style.cursor = next === null ? 'grab' : 'pointer'; updateUI(); } });
renderer.domElement.addEventListener('pointerleave', () => { hovered = null; hoverId.textContent = '—'; updateUI(); });
function resize() {
  const width = container.clientWidth, height = container.clientHeight; renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
  if (inspecting) setInspect(true);
}
new ResizeObserver(resize).observe(container); resize(); updateUI();
function animate() { requestAnimationFrame(animate); controls.update(); renderer.render(scene, inspecting ? inspectCamera : camera); }
animate();
