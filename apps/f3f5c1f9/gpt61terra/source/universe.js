import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';

const STORAGE_KEY = 'sketchsphere.pose-review.v1';
const baseline = { position: { x: 0, y: -1, z: 0 }, rotationDeg: { x: -90, y: 0, z: 0 }, scale: 0.04 };
const $ = id => document.getElementById(id);
const canvas = $('canvas');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1000);
camera.position.set(0, 0, 5);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const outline = new OutlineEffect(renderer, { defaultColor: new THREE.Color(0), defaultAlpha: 0.8, defaultThickness: 0.01 });
scene.background = new THREE.CubeTextureLoader().load(['posx', 'negx', 'posy', 'negy', 'posz', 'negz'].map(face => `SantaMariaDeiMiracoli/${face}.jpg`));
scene.add(new THREE.AmbientLight(0xffffff, 0.3));
const light = new THREE.DirectionalLight(0xffffff, 1);
light.position.set(0, 0, 1);
scene.add(light, camera);
let controls = new ArcballControls(camera, canvas);
controls.setGizmosVisible(false);
let mesh;
let pose = structuredClone(baseline);
let state = { bookmarks: [], selected: '' };
const message = text => { $('message').textContent = text; };
const vector = value => ({ x: value.x, y: value.y, z: value.z });
const keysAre = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
function validate(bookmark) {
  if (!keysAre(bookmark, ['version', 'name', 'model', 'camera']) || bookmark.version !== 1) throw Error('Expected a version 1 bookmark with name, model and camera only.');
  if (typeof bookmark.name !== 'string' || !bookmark.name.trim() || bookmark.name.length > 100) throw Error('Name must be non-empty and at most 100 characters.');
  if (!keysAre(bookmark.model, ['position', 'rotationDeg', 'scale']) || !keysAre(bookmark.camera, ['position', 'target'])) throw Error('Model or camera fields are missing or unexpected.');
  const checkVector = (value, label, limit) => {
    if (!keysAre(value, ['x', 'y', 'z']) || !Object.values(value).every(number => typeof number === 'number' && Number.isFinite(number) && Math.abs(number) <= limit)) throw Error(`${label} must contain finite x, y and z values within ±${limit}.`);
  };
  checkVector(bookmark.model.position, 'Model position', 1000);
  checkVector(bookmark.model.rotationDeg, 'Rotation', 36000);
  checkVector(bookmark.camera.position, 'Camera position', 1000);
  checkVector(bookmark.camera.target, 'Camera target', 1000);
  if (typeof bookmark.model.scale !== 'number' || !Number.isFinite(bookmark.model.scale) || bookmark.model.scale < 0.001 || bookmark.model.scale > 100) throw Error('Scale must be between 0.001 and 100.');
  const { position, target } = bookmark.camera;
  if (Math.hypot(position.x - target.x, position.y - target.y, position.z - target.z) < 0.001) throw Error('Camera position and target must be distinct.');
  return { ...bookmark, name: bookmark.name.trim() };
}
function applyPose(next) {
  pose = structuredClone(next);
  if (mesh) {
    mesh.position.set(pose.position.x, pose.position.y, pose.position.z);
    mesh.rotation.set(...['x', 'y', 'z'].map(axis => THREE.MathUtils.degToRad(pose.rotationDeg[axis])));
    mesh.scale.setScalar(pose.scale);
  }
  document.querySelectorAll('[data-pose]').forEach(input => {
    const [group, axis] = input.dataset.pose.split('.');
    input.value = axis ? pose[group][axis] : pose[group];
  });
}
function applyBookmark(bookmark) {
  applyPose(bookmark.model);
  controls.dispose();
  camera.position.set(bookmark.camera.position.x, bookmark.camera.position.y, bookmark.camera.position.z);
  camera.up.set(0, 1, 0);
  camera.lookAt(bookmark.camera.target.x, bookmark.camera.target.y, bookmark.camera.target.z);
  camera.updateMatrixWorld();
  controls = new ArcballControls(camera, canvas);
  controls.setGizmosVisible(false);
  controls.target.set(bookmark.camera.target.x, bookmark.camera.target.y, bookmark.camera.target.z);
  controls.setCamera(camera);
  controls.update();
}
function saveState(next) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); state = next; return true; }
  catch { message('Could not save bookmarks to local storage.'); return false; }
}
function refresh() {
  const select = $('bookmarks');
  select.replaceChildren(new Option('Select a bookmark', ''));
  state.bookmarks.forEach(bookmark => select.add(new Option(bookmark.name, bookmark.name)));
  select.value = state.selected;
  $('bookmark-count').textContent = `${state.bookmarks.length} SAVED`;
}
function currentBookmark(name) {
  return { version: 1, name, model: structuredClone(pose), camera: { position: vector(camera.position), target: vector(controls.target) } };
}
function storeBookmark(bookmark) {
  const exists = state.bookmarks.some(item => item.name === bookmark.name);
  if (exists && !confirm(`Overwrite bookmark “${bookmark.name}”?`)) return false;
  const bookmarks = state.bookmarks.filter(item => item.name !== bookmark.name);
  bookmarks.push(bookmark);
  if (!saveState({ bookmarks, selected: bookmark.name })) return false;
  refresh();
  return true;
}
for (const [group, label, axes, min, max, step] of [
  ['position', 'POSITION', ['x', 'y', 'z'], -1000, 1000, 0.1],
  ['rotationDeg', 'ROTATION · DEGREES', ['x', 'y', 'z'], -36000, 36000, 1],
  ['scale', 'UNIFORM SCALE', [null], 0.001, 100, 0.01]
]) {
  const wrapper = document.createElement('div'); wrapper.className = 'transform-group';
  const heading = document.createElement('div'); heading.className = 'transform-label'; heading.textContent = label; wrapper.append(heading);
  const inputs = document.createElement('div'); inputs.className = 'inputs';
  axes.forEach(axis => {
    const cell = document.createElement('label'); cell.className = 'input-wrap';
    const prefix = document.createElement('span'); prefix.textContent = axis ? axis.toUpperCase() : '×';
    const input = document.createElement('input'); input.type = 'number'; input.min = min; input.max = max; input.step = step; input.dataset.pose = axis ? `${group}.${axis}` : group; input.setAttribute('aria-label', `${label} ${axis || ''}`);
    input.addEventListener('input', () => {
      if (input.value === '' || !Number.isFinite(input.valueAsNumber) || input.valueAsNumber < min || input.valueAsNumber > max) { message(`${label} must be between ${min} and ${max}.`); return; }
      const next = structuredClone(pose);
      if (axis) next[group][axis] = input.valueAsNumber; else next[group] = input.valueAsNumber;
      pose = next;
      if (mesh) { mesh.position.set(pose.position.x, pose.position.y, pose.position.z); mesh.rotation.set(...['x', 'y', 'z'].map(key => THREE.MathUtils.degToRad(pose.rotationDeg[key]))); mesh.scale.setScalar(pose.scale); }
      message('');
    });
    cell.append(prefix, input); inputs.append(cell);
  });
  wrapper.append(inputs); $('pose-fields').append(wrapper);
}
applyPose(baseline);
$('reset').addEventListener('click', () => { applyPose(baseline); message('Pose reset to the original.'); });
$('save').addEventListener('click', () => {
  try { const bookmark = validate(currentBookmark($('bookmark-name').value.trim())); if (storeBookmark(bookmark)) message('Bookmark saved locally.'); } catch (error) { message(error.message); }
});
$('bookmarks').addEventListener('change', event => {
  const name = event.target.value;
  const bookmark = state.bookmarks.find(item => item.name === name);
  if (!saveState({ ...state, selected: name })) { refresh(); return; }
  if (bookmark) { applyBookmark(bookmark); $('bookmark-name').value = name; message('Bookmark restored.'); }
});
$('delete').addEventListener('click', () => {
  const name = state.selected;
  if (!name) { message('Select a bookmark to delete.'); return; }
  if (!confirm(`Delete bookmark “${name}”?`)) return;
  if (saveState({ bookmarks: state.bookmarks.filter(item => item.name !== name), selected: '' })) { refresh(); message('Bookmark deleted.'); }
});
$('export').addEventListener('click', () => {
  const bookmark = state.bookmarks.find(item => item.name === state.selected);
  if (!bookmark) { message('Select a bookmark to export.'); return; }
  const url = URL.createObjectURL(new Blob([JSON.stringify(bookmark, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = `${bookmark.name.replace(/[^a-z0-9_-]+/gi, '-') || 'pose'}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); message('Bookmark exported.');
});
$('toggle-import').addEventListener('click', () => { $('json-area').hidden = !$('json-area').hidden; });
$('import').addEventListener('click', () => {
  try {
    let parsed; try { parsed = JSON.parse($('json-input').value); } catch { throw Error('Invalid JSON. Check the pasted text and try again.'); }
    const bookmark = validate(parsed);
    if (storeBookmark(bookmark)) { applyBookmark(bookmark); $('bookmark-name').value = bookmark.name; message('Bookmark imported and restored.'); }
  } catch (error) { message(error.message); }
});
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  if (saved && Array.isArray(saved.bookmarks) && typeof saved.selected === 'string') {
    const bookmarks = saved.bookmarks.map(validate);
    if (new Set(bookmarks.map(item => item.name)).size !== bookmarks.length) throw Error('Duplicate bookmark names');
    state = { bookmarks, selected: bookmarks.some(item => item.name === saved.selected) ? saved.selected : '' };
    const selected = bookmarks.find(item => item.name === state.selected);
    if (selected) { applyBookmark(selected); $('bookmark-name').value = selected.name; }
  }
} catch { message('Saved bookmarks could not be read.'); }
refresh();
Promise.all([fetch('shader.vert').then(response => response.text()), fetch('shader.frag').then(response => response.text())]).then(([vertexShader, fragmentShader]) => {
  new STLLoader().load('low_drogon-scaled.stl', geometry => {
    const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { lightPosition: { value: new THREE.Vector4(0, 0, 1, 0) } } });
    mesh = new THREE.Mesh(geometry, material); scene.add(mesh); applyPose(pose);
  }, undefined, () => message('Could not load the model.'));
}).catch(() => message('Could not load the shaders.'));
function animate() {
  requestAnimationFrame(animate);
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (canvas.width !== Math.floor(width * renderer.getPixelRatio()) || canvas.height !== Math.floor(height * renderer.getPixelRatio())) { renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); }
  controls.update(); outline.render(scene, camera);
}
animate();
