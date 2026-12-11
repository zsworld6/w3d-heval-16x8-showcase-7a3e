import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
$('visible').setAttribute('aria-label', 'Element visibility');
const defaults = { version: 1, objects: [
  { id: 'exhibit', type: 'group', x: -0.5, z: -0.5, rotation: 0, visible: true, children: [
    { id: 'plinth', type: 'plinth', x: 0, z: 0, rotation: 0, visible: true, children: [] },
    { id: 'panel', type: 'panel', x: 0, z: -0.5, rotation: 0, visible: true, children: [] }
  ] },
  { id: 'artwork', type: 'panel', x: -3.8, z: -3.4, rotation: 0, visible: true, children: [] },
  { id: 'bench', type: 'bench', x: 2.8, z: 2.5, rotation: 0, visible: true, children: [] }
] };
const names = { exhibit: 'Central exhibit', plinth: 'Display plinth', panel: 'Sculptural panel', artwork: 'Freestanding artwork', bench: 'Gallery bench' };
const clone = value => structuredClone(value);
let state = clone(defaults), selected = 'exhibit';
const scene = new THREE.Scene();
scene.background = new THREE.Color('#e9ece4');
const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 150);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
$('viewport').appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.minDistance = 2; controls.maxDistance = 32;
controls.maxPolarAngle = Math.PI / 2 - 0.025;
scene.add(new THREE.HemisphereLight(0xffffff, 0xa2ac91, 2.5));
const sun = new THREE.DirectionalLight(0xfffaf0, 3.2);
sun.position.set(-5, 12, 8); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 0.5, far: 40 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025;
scene.add(sun);
const mat = (color, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness });
const plaster = mat('#eeede6'), stone = mat('#d5d4c7'), oak = mat('#ab7950');
function box(parent, w, h, d, x, y, z, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh); return mesh;
}
box(scene, 12.25, 0.22, 10.25, 0, -0.13, 0, mat('#d9dbd1'));
box(scene, 12, 0.035, 10, 0, 0, 0, mat('#e0e0d5'));
box(scene, 12.2, 3.5, 0.17, 0, 1.75, -5.08, plaster);
box(scene, 0.17, 3.5, 10, -6.08, 1.75, 0, plaster);
box(scene, 12, 0.08, 0.04, 0, 0.07, -4.97, stone);
box(scene, 0.04, 0.08, 10, -5.97, 0.07, 0, stone);
const grid = new THREE.GridHelper(12, 24, '#cdd2c5', '#d2d6cb');
grid.scale.z = 10 / 12; grid.position.y = 0.022; grid.material.transparent = true; grid.material.opacity = 0.34; scene.add(grid);

// A local canvas texture keeps the artwork available without network assets.
const artCanvas = document.createElement('canvas'); artCanvas.width = 512; artCanvas.height = 700;
const ctx = artCanvas.getContext('2d');
ctx.fillStyle = '#d9d4bf'; ctx.fillRect(0, 0, 512, 700);
ctx.fillStyle = '#7d8c6b'; ctx.fillRect(55, 60, 260, 440);
ctx.fillStyle = '#b45637'; ctx.beginPath(); ctx.arc(300, 385, 155, 0, Math.PI * 2); ctx.fill();
ctx.fillStyle = '#dfc594'; ctx.fillRect(95, 430, 180, 210);
ctx.fillStyle = '#303d35'; ctx.fillRect(342, 90, 45, 205);
const artTexture = new THREE.CanvasTexture(artCanvas); artTexture.colorSpace = THREE.SRGBColorSpace;
const objects = new Map();
function makeNode(data, parent) {
  const group = new THREE.Group(); group.userData.id = data.id; objects.set(data.id, group); parent.add(group);
  if (data.id === 'plinth') {
    box(group, 2.6, 0.7, 1.9, 0, 0.35, 0, plaster);
    box(group, 2.68, 0.07, 1.98, 0, 0.73, 0, mat('#f4f2e9'));
    const sculpture = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.16, 20, 72), mat('#8b6950', 0.65));
    sculpture.position.set(-0.45, 1.42, 0.2); sculpture.rotation.y = -0.2; sculpture.castShadow = true; group.add(sculpture);
    box(group, 0.42, 0.1, 0.4, -0.45, 0.81, 0.2, stone);
  } else if (data.id === 'panel') {
    box(group, 1.05, 2.5, 0.16, 0.48, 1.26, 0, mat('#b96949'));
    box(group, 0.08, 2.3, 0.2, 0.11, 1.26, 0, mat('#c48161'));
  } else if (data.id === 'artwork') {
    box(group, 1.75, 2.65, 0.18, 0, 1.35, 0, mat('#696f57'));
    box(group, 1.53, 2.35, 0.025, 0, 1.4, 0.105, new THREE.MeshStandardMaterial({ map: artTexture, roughness: 1 }));
    box(group, 1.85, 0.09, 0.72, 0, 0.07, 0, mat('#7c806d'));
  } else if (data.id === 'bench') {
    for (let i = 0; i < 4; i++) box(group, 2.8, 0.14, 0.18, 0, 0.57, (i - 1.5) * 0.21, oak);
    for (const x of [-1.04, 1.04]) box(group, 0.15, 0.5, 0.67, x, 0.27, 0, mat('#4e5143'));
  }
  data.children.forEach(child => makeNode(child, group));
}
defaults.objects.forEach(data => makeNode(data, scene));
function visit(nodes, fn) { nodes.forEach(node => { fn(node); visit(node.children, fn); }); }
function apply(data) { visit(data.objects, node => { const object = objects.get(node.id); object.position.set(node.x, 0, node.z); object.rotation.y = THREE.MathUtils.degToRad(node.rotation); object.visible = node.visible; }); scene.updateMatrixWorld(true); }
function find(data, id) { let found; visit(data.objects, node => { if (node.id === id) found = node; }); return found; }
const outline = new THREE.Box3Helper(new THREE.Box3(), 0x7d9061); outline.material.transparent = true; outline.material.opacity = 0.7; scene.add(outline);
function updateOutline() { const object = objects.get(selected); outline.box.setFromObject(object); outline.visible = object.visible && (object.parent === scene || object.parent.visible); }
function exactKeys(value, keys) { return value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === keys.sort().join(','); }
function validate(data) {
  if (!exactKeys(data, ['version', 'objects']) || data.version !== 1 || !Array.isArray(data.objects) || data.objects.length !== defaults.objects.length) throw Error('Invalid layout format or version.');
  function check(nodes, templates) {
    if (!Array.isArray(nodes) || nodes.length !== templates.length) throw Error('The scene hierarchy does not match this gallery.');
    nodes.forEach((node, i) => {
      const template = templates[i];
      if (!exactKeys(node, ['id', 'type', 'x', 'z', 'rotation', 'visible', 'children']) || node.id !== template.id || node.type !== template.type) throw Error('Invalid element type or hierarchy.');
      if (![node.x, node.z, node.rotation].every(n => typeof n === 'number' && Number.isFinite(n)) || typeof node.visible !== 'boolean') throw Error('Positions and rotation must be finite numbers; visibility must be boolean.');
      if (Math.abs(node.x) > 12 || Math.abs(node.z) > 10 || node.rotation < -180 || node.rotation > 180) throw Error('Value out of range. Rotation must be −180° to 180°.');
      check(node.children, template.children);
    });
  }
  check(data.objects, defaults.objects);
  // Validate on detached clones so invalid imports never touch the active scene.
  for (const node of data.objects) {
    const copy = objects.get(node.id).clone(true);
    function transform(object, entry) {
      object.position.set(entry.x, 0, entry.z); object.rotation.y = THREE.MathUtils.degToRad(entry.rotation);
      entry.children.forEach(child => transform(object.children.find(item => item.userData.id === child.id), child));
    }
    transform(copy, node); copy.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(copy);
    if (bounds.min.x < -6 - 1e-8 || bounds.max.x > 6 + 1e-8 || bounds.min.z < -5 - 1e-8 || bounds.max.z > 5 + 1e-8) throw Error(`${names[node.id]} would extend beyond the room. Change rejected.`);
  }
  return data;
}
function message(text, error = false) { $('message').textContent = text; $('message').className = error ? 'error' : ''; }
function refresh() {
  const node = find(state, selected);
  $('selected-name').textContent = names[selected]; $('selected-type').textContent = node.type.toUpperCase();
  for (const key of ['x', 'z', 'rotation']) $(key).value = node[key];
  $('visible').checked = node.visible;
  document.querySelectorAll('.tree-item').forEach(button => { button.classList.toggle('active', button.dataset.id === selected); button.setAttribute('aria-pressed', button.dataset.id === selected); button.querySelector('.eye').textContent = find(state, button.dataset.id).visible ? '◉' : '○'; });
  updateOutline();
}
function commit(next, text) { validate(next); state = clone(next); apply(state); refresh(); $('scene-state').textContent = 'Current layout · session'; message(text); }
function addTree(nodes, child = false) { nodes.forEach(node => { const button = document.createElement('button'); button.className = `tree-item${child ? ' child' : ''}`; button.dataset.id = node.id; button.innerHTML = `<span class="tree-icon">${node.type === 'group' ? '▾' : node.type === 'bench' ? '▤' : '▧'}</span><span>${names[node.id]}</span><span class="eye">◉</span>`; button.onclick = () => { selected = node.id; refresh(); }; $('tree').appendChild(button); addTree(node.children, true); }); }
addTree(defaults.objects);
for (const key of ['x', 'z', 'rotation', 'visible']) $(key).addEventListener('change', () => {
  const next = clone(state), node = find(next, selected);
  node[key] = key === 'visible' ? $(key).checked : $(key).value.trim() === '' ? NaN : Number($(key).value);
  try { commit(next, `${names[selected]} updated.`); } catch (error) { message(error.message, true); refresh(); }
});
function bookmark(mode) {
  const mobile = $('viewport').clientWidth < 500;
  if (mode === 'overview') { camera.position.set(15, 13.8, 18); controls.target.set(-0.2, 0.3, -0.1); camera.fov = mobile ? 48 : 39; }
  else { camera.position.set(4.5, 1.65, 4.3); controls.target.set(-1.3, 1.4, -2.5); camera.fov = 62; }
  camera.updateProjectionMatrix(); controls.update();
  $('overview').classList.toggle('active', mode === 'overview'); $('person').classList.toggle('active', mode === 'person');
}
$('overview').onclick = () => bookmark('overview'); $('person').onclick = () => bookmark('person'); $('home').onclick = () => bookmark('overview');
const ray = new THREE.Raycaster(), pointer = new THREE.Vector2(); let down;
renderer.domElement.addEventListener('pointerdown', event => { down = [event.clientX, event.clientY]; });
renderer.domElement.addEventListener('pointerup', event => {
  if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) return;
  const rect = renderer.domElement.getBoundingClientRect(); pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1); ray.setFromCamera(pointer, camera);
  const hit = ray.intersectObjects(defaults.objects.map(node => objects.get(node.id)), true).find(hit => { let o = hit.object; while(o) { if (!o.visible) return false; o = o.parent; } return true; });
  if (hit) { let object = hit.object; while (!object.userData.id) object = object.parent; selected = object.userData.id; refresh(); }
});
const storageKey = 'forma-layout-revisions-v1'; let revisions = {};
try { const stored = JSON.parse(localStorage.getItem(storageKey) || '{}'); if (!stored || Array.isArray(stored) || typeof stored !== 'object') throw Error(); revisions = stored; } catch { message('Local revisions could not be read. You can still edit and export.', true); }
function revisionList(value = '') { $('revisions').replaceChildren(new Option('Select a saved revision', '')); Object.keys(revisions).forEach(name => $('revisions').add(new Option(name, name))); $('revisions').value = value; $('load').disabled = $('delete').disabled = !value; }
$('revisions').onchange = () => { $('load').disabled = $('delete').disabled = !$('revisions').value; };
function persist(next) { localStorage.setItem(storageKey, JSON.stringify(next)); revisions = next; }
$('save').onclick = () => { const name = $('revision-name').value.trim(); if (!name) return message('Enter a name for this revision.', true); try { persist({ ...revisions, [name]: clone(state) }); revisionList(name); $('scene-state').textContent = `Saved · ${name}`; message(`Revision “${name}” saved on this device.`); } catch { message('Unable to save: local storage is unavailable or full.', true); } };
$('load').onclick = () => { const name = $('revisions').value; if (!name) return; try { commit(revisions[name], `Revision “${name}” loaded.`); $('revision-name').value = name; } catch(error) { message(error.message, true); } };
$('delete').onclick = () => { const name = $('revisions').value; if (!name) return; try { const next = { ...revisions }; delete next[name]; persist(next); revisionList(); message(`Revision “${name}” deleted.`); } catch { message('Unable to delete the saved revision.', true); } };
$('reset').onclick = () => { commit(defaults, 'Original layout restored. Saved revisions are retained.'); $('revision-name').value = ''; revisionList(); bookmark('overview'); };
$('export').onclick = () => { const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'forma-gallery-layout.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); message('Layout exported as JSON.'); };
$('import').onclick = () => $('file').click();
$('file').onchange = async () => { const file = $('file').files[0]; if (!file) return; try { if (file.size > 1000000) throw Error('The layout file is too large.'); const data = JSON.parse(await file.text()); commit(data, `Imported “${file.name}”.`); } catch(error) { message(`Import rejected: ${error.message}`, true); } finally { $('file').value = ''; } };
new ResizeObserver(() => { const width = $('viewport').clientWidth, height = $('viewport').clientHeight; renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix(); }).observe($('viewport'));
apply(state); refresh(); revisionList(); bookmark('overview');
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
// Public read-only snapshot and validator for integrations and diagnostics.
window.forma = { snapshot: () => clone(state), validate: data => { validate(data); return true; } };
