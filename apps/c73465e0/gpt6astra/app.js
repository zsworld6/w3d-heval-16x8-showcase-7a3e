import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { STORAGE_KEY, saveWorld, loadWorld, disposeObjects } from './persistence.js';

const $ = id => document.getElementById(id);
const icons = () => window.lucide.createIcons({ attrs: { 'aria-hidden': 'true' } });
icons();
const scene = new THREE.Scene();
scene.background = new THREE.Color('#e9eeea');
scene.fog = new THREE.Fog('#e9eeea', 25, 65);
export const world = new THREE.Group();
world.name = 'User world'; scene.add(world);
const camera = new THREE.PerspectiveCamera(36, 1, .1, 150);
camera.position.set(9, 7.5, 11);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
$('three-container').append(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, 0); controls.enableDamping = true; controls.maxPolarAngle = Math.PI / 2.03; controls.minDistance = 3; controls.maxDistance = 45;
const transform = new TransformControls(camera, renderer.domElement);
transform.setSize(.75); scene.add(transform);
transform.addEventListener('dragging-changed', e => { controls.enabled = !e.value; });
transform.addEventListener('objectChange', () => { changed(); refreshProperties(); });
scene.add(new THREE.HemisphereLight('#ffffff', '#b0bba4', 2.3));
const key = new THREE.DirectionalLight('#fff8e9', 3.5); key.position.set(-5, 10, 5); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 }); key.shadow.normalBias = .035; key.shadow.bias = -.0001; key.shadow.radius = 4; scene.add(key);
const fill = new THREE.DirectionalLight('#e4eeff', 1.3); fill.position.set(4, 5, -4); scene.add(fill);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#e5eae4', roughness: 1 }));
floor.rotation.x = -Math.PI / 2; floor.position.y = -.035; floor.receiveShadow = true; scene.add(floor);
const grid = new THREE.GridHelper(100, 100, '#b7c5b7', '#cdd6ca'); grid.position.y = -.025; grid.material.transparent = true; grid.material.opacity = .46; scene.add(grid);
let selected = null, mode = 'select', dirty = true, lastSaved = null;
const material = color => new THREE.MeshStandardMaterial({ color, roughness: .45, metalness: 0 });
function mesh(geometry, color, name, position) {
  const o = new THREE.Mesh(geometry, material(color)); o.name = name; o.position.fromArray(position); o.castShadow = true; o.receiveShadow = true; o.userData = { isUserCreated: true, id: o.uuid }; return o;
}
function starter() {
  const base = mesh(new THREE.CylinderGeometry(3.2, 3.2, .28, 96), '#e1dfd0', 'Round plinth', [0, .14, 0]);
  const cube = mesh(new THREE.BoxGeometry(1.7, 1.7, 1.7), '#9dcab1', 'Mint cube', [-1.05, 1.15, .55]); cube.rotation.y = -.12;
  const sphere = mesh(new THREE.SphereGeometry(.83, 48, 32), '#da9c86', 'Coral sphere', [1.25, 1.11, 1.05]);
  const torus = mesh(new THREE.TorusGeometry(.92, .235, 32, 96), '#dfbd69', 'Golden ring', [-.25, 2.14, -.9]); torus.rotation.y = .18;
  const steps = new THREE.Group(); steps.name = 'Stone steps'; steps.userData = { isUserCreated: true, id: steps.uuid }; steps.position.set(1.2, .28, -1.05); steps.rotation.y = -.2;
  for (let i = 0; i < 3; i++) steps.add(mesh(new THREE.BoxGeometry(.52, .45 * (i + 1), 1.15), '#b2b5c5', 'Step ' + (i + 1), [(i - 1) * .52, .225 * (i + 1), 0]));
  world.add(base, cube, sphere, torus, steps); select(cube);
}
function status(message, type = '') { $('status-text').textContent = message; $('save-status').className = 'save-status ' + type; }
function changed() { dirty = true; $('dirty-dot').hidden = false; if (lastSaved) status('Unsaved changes'); }
function saved(time, verb) { lastSaved = time; dirty = false; $('dirty-dot').hidden = true; status(verb + ' · ' + new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), 'success'); }
function refreshList() {
  $('object-list').replaceChildren();
  for (const o of world.children) {
    const b = document.createElement('button'); b.className = 'object-row' + (o === selected ? ' active' : '');
    const icon = document.createElement('i'); icon.dataset.lucide = o.isGroup ? 'group' : o.geometry?.type === 'SphereGeometry' ? 'circle' : o.geometry?.type === 'TorusGeometry' ? 'circle-dot' : o.geometry?.type === 'CylinderGeometry' ? 'cylinder' : 'box';
    const title = document.createElement('span'); title.className = 'object-title'; title.textContent = o.name || 'Unnamed object';
    const eye = document.createElement('i'); eye.dataset.lucide = 'eye'; eye.className = 'eye';
    b.append(icon, title, eye); b.onclick = () => select(o); $('object-list').append(b);
  }
  if (!world.children.length) { const p = document.createElement('p'); p.className = 'empty-list'; p.textContent = 'Your world is empty'; $('object-list').append(p); }
  $('scene-count').textContent = world.children.length;
  $('object-count').textContent = world.children.length + ' object' + (world.children.length === 1 ? '' : 's'); icons();
}
function select(object) { selected = object; transform.detach(); if (selected && mode !== 'select') { transform.setMode(mode); transform.attach(selected); } refreshList(); refreshProperties(); }
for (const [property, title] of [['position', 'Position'], ['rotation', 'Rotation'], ['scale', 'Scale']]) {
  const row = document.createElement('div'); row.className = 'transform-row';
  const label = document.createElement('label'); label.textContent = title;
  const xyz = document.createElement('div'); xyz.className = 'xyz'; row.append(label, xyz);
  for (const axis of ['x', 'y', 'z']) {
    const wrap = document.createElement('label'); wrap.className = 'axis-input'; const prefix = document.createElement('span'); prefix.textContent = axis.toUpperCase();
    const input = document.createElement('input'); input.type = 'number'; input.step = property === 'rotation' ? '5' : '.1'; input.id = property + '-' + axis; input.setAttribute('aria-label', title + ' ' + axis.toUpperCase());
    input.onchange = () => { if (!selected) return; const value = Number(input.value); if (!Number.isFinite(value) || Math.abs(value) > 10000) { refreshProperties(); return; } selected[property][axis] = property === 'rotation' ? THREE.MathUtils.degToRad(value) : value; changed(); };
    wrap.append(prefix, input); xyz.append(wrap);
  }
  $('transform-inputs').append(row);
}
function refreshProperties() {
  $('properties').classList.toggle('inactive', !selected); $('delete').disabled = !selected;
  $('selected-title').textContent = selected?.name || 'No selection'; $('selected-kind').textContent = selected?.isMesh ? selected.geometry.type.replace('Geometry', ' geometry') : selected ? 'Object hierarchy' : 'World';
  $('object-name').value = selected?.name || '';
  for (const prop of ['position', 'rotation', 'scale']) for (const axis of ['x', 'y', 'z']) $(prop + '-' + axis).value = selected ? (prop === 'rotation' ? THREE.MathUtils.radToDeg(selected[prop][axis]) : selected[prop][axis]).toFixed(2) : '0.00';
  const mat = selected?.material; const editable = mat?.color && !Array.isArray(mat);
  $('object-color').disabled = !editable;
  if (editable) { $('object-color').value = '#' + mat.color.getHexString(); $('color-hex').textContent = $('object-color').value.toUpperCase(); }
  for (const key of ['roughness', 'metalness']) { $(key).disabled = !mat || !(key in mat); $(key).value = mat?.[key] ?? 0; $(key + '-value').textContent = Number(mat?.[key] ?? 0).toFixed(2); }
}
$('object-name').onchange = e => { if (selected) { selected.name = e.target.value.trim() || 'Unnamed object'; changed(); refreshList(); refreshProperties(); } };
$('object-color').oninput = e => { if (selected?.material?.color) { selected.material.color.set(e.target.value); $('color-hex').textContent = e.target.value.toUpperCase(); changed(); } };
for (const key of ['roughness', 'metalness']) $(key).oninput = e => { if (selected?.material) { selected.material[key] = Number(e.target.value); $(key + '-value').textContent = Number(e.target.value).toFixed(2); changed(); } };
$('reset-transform').onclick = () => { if (selected) { selected.position.set(0, .5, 0); selected.rotation.set(0, 0, 0); selected.scale.set(1, 1, 1); changed(); refreshProperties(); } };
$('delete').onclick = () => { if (!selected) return; const old = selected; select(null); world.remove(old); disposeObjects([old]); changed(); refreshList(); };
document.querySelectorAll('[data-mode]').forEach(button => button.onclick = () => { mode = button.dataset.mode; document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b === button)); select(selected); });
export function addObject(object) { if (!object?.isObject3D) throw new Error('Expected a Three.js object.'); object.userData.isUserCreated = true; world.add(object); changed(); select(object); return object; }
document.querySelectorAll('[data-add]').forEach(button => button.onclick = () => {
  const type = button.dataset.add; let o;
  if (type === 'Group') { o = new THREE.Group(); o.name = 'Primitive group'; const holder = new THREE.Object3D(); holder.name = 'Shapes'; holder.add(mesh(new THREE.BoxGeometry(.7, .7, .7), '#9dcab1', 'Small cube', [-.4, .35, 0]), mesh(new THREE.SphereGeometry(.4, 32, 24), '#dfbd69', 'Small sphere', [.4, .4, 0])); o.add(holder); o.position.set(0, .3, 0); }
  else { const geometry = type === 'Box' ? new THREE.BoxGeometry(1, 1, 1) : type === 'Sphere' ? new THREE.SphereGeometry(.65, 32, 24) : type === 'Cylinder' ? new THREE.CylinderGeometry(.55, .55, 1.2, 48) : type === 'Torus' ? new THREE.TorusGeometry(.6, .2, 24, 64) : new THREE.ConeGeometry(.6, 1.2, 48); o = mesh(geometry, $('object-color').value, type === 'Box' ? 'Cube' : type, [0, 1, 0]); }
  addObject(o);
});
function replaceWorld(objects) { transform.detach(); selected = null; const old = [...world.children]; world.clear(); world.add(...objects); disposeObjects(old); select(objects[0] || null); }
$('new-world').onclick = () => { replaceWorld([]); changed(); status('New world · not saved'); };
$('save-world').onclick = () => { try { const time = saveWorld(localStorage, world.children); saved(time, 'World saved'); } catch (e) { status('Save failed: ' + e.message + ' Previous snapshot kept.', 'error'); } };
function restore(auto = false) {
  try { const snapshot = loadWorld(localStorage); if (!snapshot) { if (!auto) status('No saved world found. Current world kept.'); return false; } replaceWorld(snapshot.objects); saved(snapshot.savedAt, auto ? 'World restored' : 'World loaded'); return true; }
  catch (e) { status('Could not load: ' + e.message + ' Current world kept.', 'error'); return false; }
}
$('load-world').onclick = () => restore();
$('clear-saved-world').onclick = () => { try { localStorage.removeItem(STORAGE_KEY); lastSaved = null; status('Saved world cleared. Current world kept.'); dirty = true; $('dirty-dot').hidden = false; } catch (e) { status('Could not clear: ' + e.message, 'error'); } };
$('export').onclick = async () => {
  if (!world.children.length) { status('Add an object before exporting.'); return; }
  try {
    const exportScene = new THREE.Scene(); for (const object of world.children) exportScene.add(object.clone(true));
    const result = await new GLTFExporter().parseAsync(exportScene, { binary: false });
    const url = URL.createObjectURL(new Blob([JSON.stringify(result)], { type: 'model/gltf+json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'scene.gltf'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); status('Scene exported as glTF.', 'success');
  } catch (e) { status('Export failed: ' + e.message, 'error'); }
};
const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2(); let down;
renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || transform.axis) return;
  const r = renderer.domElement.getBoundingClientRect(); pointer.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); raycaster.setFromCamera(pointer, camera);
  let object = raycaster.intersectObjects(world.children, true)[0]?.object;
  while (object?.parent && object.parent !== world) object = object.parent;
  select(object || null);
});
$('toggle-grid').onclick = () => { grid.visible = !grid.visible; $('toggle-grid').setAttribute('aria-pressed', grid.visible); };
function zoom(factor) { camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target); controls.update(); }
$('zoom-in').onclick = () => zoom(.85); $('zoom-out').onclick = () => zoom(1.15);
$('frame').onclick = () => { const box = new THREE.Box3().setFromObject(world); const center = box.isEmpty() ? new THREE.Vector3(0, 1, 0) : box.getCenter(new THREE.Vector3()); const size = box.isEmpty() ? 6 : Math.max(...box.getSize(new THREE.Vector3()).toArray()); controls.target.copy(center); camera.position.copy(center).add(new THREE.Vector3(9, 7.5, 11).normalize().multiplyScalar(Math.max(5, size * 2.3))); controls.update(); };
const initialDistance = camera.position.distanceTo(controls.target);
controls.addEventListener('change', () => { $('zoom-label').textContent = Math.round(initialDistance / camera.position.distanceTo(controls.target) * 100) + '%'; });
function resize() { const rect = $('three-container').getBoundingClientRect(); if (!rect.width || !rect.height) return; renderer.setSize(rect.width, rect.height); camera.aspect = rect.width / rect.height; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe($('three-container'));
starter(); restore(true); resize();
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
const drawing = $('drawing'); const ctx = drawing.getContext('2d'); let drawingActive = false;
function resizeDrawing() { const rect = drawing.getBoundingClientRect(); if (!rect.width) return; const backup = document.createElement('canvas'); backup.width = drawing.width; backup.height = drawing.height; backup.getContext('2d').drawImage(drawing, 0, 0); drawing.width = rect.width * devicePixelRatio; drawing.height = rect.height * devicePixelRatio; ctx.drawImage(backup, 0, 0); }
function tab(canvas) { $('canvas-workspace').hidden = !canvas; $('world-workspace').style.display = canvas ? 'none' : ''; $('canvas-tab').classList.toggle('active', canvas); $('world-tab').classList.toggle('active', !canvas); $('canvas-tab').setAttribute('aria-selected', canvas); $('world-tab').setAttribute('aria-selected', !canvas); if (canvas) resizeDrawing(); else resize(); }
$('canvas-tab').onclick = () => tab(true); $('world-tab').onclick = () => tab(false);
drawing.onpointerdown = e => { drawingActive = true; drawing.setPointerCapture(e.pointerId); const r = drawing.getBoundingClientRect(); ctx.beginPath(); ctx.moveTo((e.clientX - r.left) * devicePixelRatio, (e.clientY - r.top) * devicePixelRatio); };
drawing.onpointermove = e => { if (!drawingActive) return; const r = drawing.getBoundingClientRect(); ctx.lineTo((e.clientX - r.left) * devicePixelRatio, (e.clientY - r.top) * devicePixelRatio); ctx.lineWidth = 3 * devicePixelRatio; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = $('pen-color').value; ctx.stroke(); };
drawing.onpointerup = drawing.onpointercancel = () => { drawingActive = false; };
$('clear-canvas').onclick = () => ctx.clearRect(0, 0, drawing.width, drawing.height);
icons();
