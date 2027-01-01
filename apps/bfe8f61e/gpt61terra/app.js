import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const $ = id => document.getElementById(id);
const viewport = $('viewport');
const scene = new THREE.Scene(); scene.background = new THREE.Color('#e8ebe3');
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.outputColorSpace = THREE.SRGBColorSpace; viewport.prepend(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.maxPolarAngle = Math.PI / 2.03; controls.minDistance = 3; controls.maxDistance = 22;
scene.add(new THREE.HemisphereLight(0xffffff, 0x9ca99a, 2.2));
const sun = new THREE.DirectionalLight(0xfff8ec, 2.5); sun.position.set(-5, 10, 7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 30 }); sun.shadow.bias = -0.0003; scene.add(sun);
const material = color => new THREE.MeshStandardMaterial({ color, roughness: 0.88 });
const mats = { floor: material('#d9d4c8'), wall: material('#f4f1e8'), edge: material('#e0ded4'), sage: material('#aab9a4'), dark: material('#65796b'), wood: material('#a97959'), art: material('#f2e6d3'), ink: material('#b67f67') };
function box(parent, width, height, depth, x, y, z, mat) { const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mat); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; }
box(scene, 8, 0.18, 7, 0, -0.09, 0, mats.floor); box(scene, 8, 3.8, 0.15, 0, 1.9, -3.5, mats.wall); box(scene, 0.15, 3.8, 7, -4, 1.9, 0, mats.wall);
box(scene, 8, 0.08, 0.06, 0, 0.13, -3.39, mats.edge); box(scene, 0.06, 0.08, 7, -3.89, 0.13, 0, mats.edge);
box(scene, 1.48, 1.75, 0.045, -2.05, 2.15, -3.39, mats.wood); box(scene, 1.34, 1.61, 0.05, -2.05, 2.15, -3.35, mats.art); box(scene, 0.7, 0.82, 0.02, -2.05, 2.15, -3.31, mats.ink);
box(scene, 1.02, 0.045, 0.02, 1.35, 2.72, -3.38, mats.dark); box(scene, 0.7, 0.025, 0.02, 1.19, 2.58, -3.38, mats.sage); box(scene, 0.55, 0.025, 0.02, 1.12, 2.49, -3.38, mats.sage);
box(scene, 0.025, 1.35, 1.25, -3.88, 2.08, -0.7, mats.wood); box(scene, 0.03, 1.22, 1.12, -3.85, 2.08, -0.7, mats.art); box(scene, 0.035, 0.55, 0.53, -3.82, 2.08, -0.7, mats.sage);
const display = new THREE.Group(); scene.add(display); const plinth = new THREE.Group(); display.add(plinth);
box(plinth, 1.28, 0.85, 1.08, 0, 0.425, 0, mats.sage); box(plinth, 1.31, 0.04, 1.11, 0, 0.87, 0, mats.edge);
const sculpture = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.085, 20, 48), mats.ink); sculpture.position.set(0, 1.22, 0); sculpture.rotation.y = -0.3; sculpture.castShadow = true; plinth.add(sculpture); box(plinth, 0.24, 0.08, 0.24, 0, 0.94, 0, mats.wood);
const panel = new THREE.Group(); display.add(panel); box(panel, 1.55, 2.25, 0.13, 0, 1.125, 0, mats.dark); box(panel, 1.15, 1.34, 0.035, 0, 1.37, 0.085, mats.art); box(panel, 0.62, 0.67, 0.04, 0, 1.39, 0.11, mats.ink); box(panel, 0.43, 0.035, 0.045, 0, 0.57, 0.11, mats.sage);
const bench = new THREE.Group(); scene.add(bench); box(bench, 1.8, 0.16, 0.62, 0, 0.52, 0, mats.wood); box(bench, 0.13, 0.48, 0.48, -0.65, 0.24, 0, mats.dark); box(bench, 0.13, 0.48, 0.48, 0.65, 0.24, 0, mats.dark);
const objects = { display, bench, plinth, panel };
const defaults = { display: { type: 'group', parent: null, x: 0.15, z: -0.55, rotation: -12, visible: true }, bench: { type: 'group', parent: null, x: 1.35, z: 1.8, rotation: -12, visible: true }, plinth: { type: 'group', parent: 'display', x: -0.65, z: 0.35, rotation: 0, visible: true }, panel: { type: 'group', parent: 'display', x: 0.55, z: -0.5, rotation: 0, visible: true } };
let layout = structuredClone(defaults);
const names = { display: ['Plinth & panel group', 'GROUP · 2 OBJECTS', '01'], bench: ['Gallery bench', 'GROUP · SEATING', '02'], plinth: ['Plinth', 'NESTED · DISPLAY GROUP', '03'], panel: ['Display panel', 'NESTED · DISPLAY GROUP', '04'] };
function validate(candidate) {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate) || Object.keys(candidate).sort().join() !== Object.keys(defaults).sort().join()) throw new Error('Layout must contain the complete gallery hierarchy.');
  for (const [key, spec] of Object.entries(defaults)) {
    const item = candidate[key];
    if (!item || typeof item !== 'object' || Array.isArray(item) || Object.keys(item).sort().join() !== 'parent,rotation,type,visible,x,z' || item.type !== spec.type || item.parent !== spec.parent || typeof item.visible !== 'boolean') throw new Error(`Invalid hierarchy or type for ${key}.`);
    if (![item.x, item.z, item.rotation].every(Number.isFinite) || item.rotation < -180 || item.rotation > 180) throw new Error(`Invalid position or rotation for ${key}.`);
    if (item.parent === null && (Math.abs(item.x) > 2.5 || Math.abs(item.z) > 2)) throw new Error(`${names[key][0]} must stay within room bounds (X ±2.5m, Z ±2m).`);
    if (item.parent !== null && (Math.abs(item.x) > 1 || Math.abs(item.z) > 1)) throw new Error(`${names[key][0]} must stay within its group bounds (±1m).`);
  }
  const group = candidate.display, angle = THREE.MathUtils.degToRad(group.rotation);
  for (const key of ['plinth', 'panel', 'bench']) {
    const item = candidate[key], nested = key !== 'bench';
    const x = nested ? group.x + item.x * Math.cos(angle) + item.z * Math.sin(angle) : item.x;
    const z = nested ? group.z - item.x * Math.sin(angle) + item.z * Math.cos(angle) : item.z;
    const rotation = THREE.MathUtils.degToRad(item.rotation) + (nested ? angle : 0);
    const [halfWidth, halfDepth] = key === 'plinth' ? [0.655, 0.555] : key === 'panel' ? [0.775, 0.13] : [0.9, 0.31];
    const extentX = Math.abs(Math.cos(rotation)) * halfWidth + Math.abs(Math.sin(rotation)) * halfDepth;
    const extentZ = Math.abs(Math.sin(rotation)) * halfWidth + Math.abs(Math.cos(rotation)) * halfDepth;
    if (Math.abs(x) + extentX > 3.9 || Math.abs(z) + extentZ > 3.4) throw new Error('Objects must stay entirely within room bounds.');
  }
  return structuredClone(candidate);
}
function applyLayout(next) { const valid = validate(next); layout = valid; for (const [key, item] of Object.entries(layout)) { objects[key].position.set(item.x, 0, item.z); objects[key].rotation.y = THREE.MathUtils.degToRad(item.rotation); objects[key].visible = item.visible; } refreshFields(); }
function refreshFields() { const key = $('element').value, item = layout[key]; $('pos-x').value = item.x; $('pos-z').value = item.z; $('rotation').value = item.rotation; $('rotation-range').value = item.rotation; $('visible').checked = item.visible; $('object-name').textContent = names[key][0]; $('object-type').textContent = names[key][1]; document.querySelector('.object-number').textContent = names[key][2]; }
function notify(text, error = false) { $('message').textContent = text; $('message').style.color = error ? '#b0654d' : '#71876f'; }
function edit(property, value) { const next = structuredClone(layout); next[$('element').value][property] = value; try { applyLayout(next); notify(''); } catch (error) { refreshFields(); notify(error.message, true); } }
$('element').addEventListener('change', () => { refreshFields(); notify(''); });
for (const [id, property] of [['pos-x', 'x'], ['pos-z', 'z'], ['rotation', 'rotation'], ['rotation-range', 'rotation']]) $(id).addEventListener('change', event => edit(property, event.target.value.trim() === '' ? NaN : Number(event.target.value)));
$('visible').addEventListener('change', event => edit('visible', event.target.checked));
function bookmark(which) { if (which === 'overview') { camera.position.set(10, 9, 13); controls.target.set(0, 0.8, -0.1); } else { camera.position.set(2.8, 1.65, 5.7); controls.target.set(0, 1.25, -1.1); } controls.update(); $('overview').classList.toggle('active', which === 'overview'); $('person').classList.toggle('active', which === 'person'); }
$('overview').onclick = () => bookmark('overview'); $('person').onclick = () => bookmark('person');
const storageKey = 'atelier-layout-revisions-v1';
function readRevisions() { try { const data = JSON.parse(localStorage.getItem(storageKey) || '{}'); return data && typeof data === 'object' && !Array.isArray(data) ? data : {}; } catch { return {}; } }
function updateRevisions(selected = '') { const select = $('revisions'); select.replaceChildren(new Option('Saved layouts', '')); for (const name of Object.keys(readRevisions()).sort()) select.add(new Option(name, name)); select.value = selected; }
$('save').onclick = () => { const name = $('revision-name').value.trim(); if (!name) return notify('Give your layout a name first.', true); try { const revisions = readRevisions(); Object.defineProperty(revisions, name, { value: structuredClone(layout), enumerable: true, configurable: true, writable: true }); localStorage.setItem(storageKey, JSON.stringify(revisions)); updateRevisions(name); notify(`Saved “${name}” locally.`); } catch { notify('Unable to save to local storage.', true); } };
$('load').onclick = () => { const name = $('revisions').value; if (!name) return notify('Select a saved layout first.', true); try { applyLayout(readRevisions()[name]); $('revision-name').value = name; notify(`Loaded “${name}”.`); } catch (error) { notify(error.message, true); } };
$('delete').onclick = () => { const name = $('revisions').value; if (!name) return notify('Select a saved layout first.', true); try { const revisions = readRevisions(); delete revisions[name]; localStorage.setItem(storageKey, JSON.stringify(revisions)); updateRevisions(); notify(`Deleted “${name}”.`); } catch { notify('Unable to delete from local storage.', true); } };
$('reset').onclick = () => { applyLayout(defaults); bookmark('overview'); notify('Layout reset to the original arrangement.'); };
$('export').onclick = () => { const blob = new Blob([JSON.stringify({ version: 1, objects: layout }, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'atelier-layout.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); notify('Layout exported.'); };
$('import').onclick = () => $('file').click(); $('file').onchange = async event => { const file = event.target.files[0]; if (!file) return; try { const data = JSON.parse(await file.text()); if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).sort().join() !== 'objects,version' || data.version !== 1) throw new Error('Invalid layout file or version.'); applyLayout(data.objects); notify('Layout imported successfully.'); } catch (error) { notify(`Import failed: ${error.message}`, true); } finally { event.target.value = ''; } };
function resize() { const width = viewport.clientWidth, height = viewport.clientHeight; renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(viewport); applyLayout(defaults); updateRevisions(); bookmark('overview'); resize(); renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
