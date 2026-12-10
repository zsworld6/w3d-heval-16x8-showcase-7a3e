import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { validateRoute, routeDuration, sampleRoute, DEMO_ROUTES } from './route.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
camera.position.set(0, 3, 7);

const orbit = new OrbitControls(camera, canvas);
orbit.enablePan = true;
orbit.enableDamping = true;
orbit.maxPolarAngle = Math.PI / 1.6;
orbit.minDistance = 1;
orbit.maxDistance = 30;
orbit.target.set(0, 0.5, 0);

const transform = new TransformControls(camera, canvas);
transform.setMode('translate');
transform.addEventListener('dragging-changed', (e) => { orbit.enabled = !e.value; });
scene.add(transform);

scene.add(new THREE.AmbientLight(0xffffff, 0.8));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(5, 10, 7);
scene.add(sun);

const grid = new THREE.GridHelper(20, 40, 0xffffff, 0xffffff);
grid.material.vertexColors = false;
grid.material.transparent = true;
grid.material.opacity = 0.6;
scene.add(grid);

const skyColors = { light: new THREE.Color(0xbcd4e6), dark: new THREE.Color(0x10131a) };
const skyTextures = {};
const skyFiles = { light: 'kloofendal_28d_misty_puresky_2k.hdr', dark: 'kloppenheim_02_puresky_2k.hdr' };
let theme = 'light';
scene.background = skyColors.light;

function loadSky(name) {
    if (skyTextures[name]) return applySky();
    new RGBELoader().load(`./assets/${skyFiles[name]}`, (tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        skyTextures[name] = tex;
        applySky();
    }, undefined, () => setStatus('Skybox failed to load; using solid background.'));
}
function applySky() {
    const tex = skyTextures[theme];
    scene.background = tex || skyColors[theme];
    scene.environment = tex || null;
}

function setTheme(next) {
    theme = next;
    document.body.className = theme;
    $('theme-btn').textContent = theme === 'light' ? 'Dark theme' : 'Light theme';
    grid.material.color.setHex(theme === 'light' ? 0x444444 : 0xdddddd);
    applySky();
    loadSky(theme);
}

const models = new Map();
let selectedId = '';
let lastFrame = performance.now();

function setStatus(msg) { $('status').textContent = msg; }
function showError(msg) {
    const el = $('route-error');
    el.textContent = msg;
    el.hidden = !msg;
}

function uniqueId(base) {
    let id = base;
    let n = 2;
    while (models.has(id)) id = `${base}-${n++}`;
    return id;
}

function defaultRouteFor(obj) {
    const p = obj.position;
    return validateRoute({ keyframes: [{ time: 0, position: [p.x, p.y, p.z] }] });
}

function addModel(id, object, route) {
    object.name = id;
    scene.add(object);
    const entry = { id, object, route: route || defaultRouteFor(object), time: 0, playing: false };
    models.set(id, entry);
    applyTime(entry);
    refreshSelect();
    selectModel(id);
    return entry;
}

function applyTime(entry) {
    const [x, y, z] = sampleRoute(entry.route, entry.time);
    entry.object.position.set(x, y, z);
}

function refreshSelect() {
    const sel = $('model-select');
    sel.innerHTML = '';
    if (!models.size) {
        sel.add(new Option('No models loaded', ''));
        return;
    }
    for (const id of models.keys()) sel.add(new Option(id, id));
    sel.value = selectedId;
}

function selectModel(id) {
    selectedId = models.has(id) ? id : '';
    $('model-select').value = selectedId;
    const entry = models.get(selectedId);
    if (entry) transform.attach(entry.object); else transform.detach();
    $('route-json').value = entry ? JSON.stringify(entry.route, null, 2) : '';
    showError('');
    syncTimeUI();
}

function syncTimeUI() {
    const entry = models.get(selectedId);
    const slider = $('time-slider');
    const dur = entry ? routeDuration(entry.route) : 0;
    const t = entry ? entry.time : 0;
    slider.max = String(dur);
    slider.value = String(t);
    slider.disabled = !entry;
    $('time-readout').textContent = `${t.toFixed(2)}s / ${dur.toFixed(2)}s${entry?.playing ? ' (playing)' : ''}`;
    for (const b of ['play-btn', 'pause-btn', 'restart-btn', 'apply-btn']) $(b).disabled = !entry;
}

function play() {
    const entry = models.get(selectedId);
    if (!entry) return;
    if (entry.time >= routeDuration(entry.route)) entry.time = 0;
    entry.playing = routeDuration(entry.route) > 0;
    syncTimeUI();
}
function pause() {
    const entry = models.get(selectedId);
    if (!entry) return;
    entry.playing = false;
    syncTimeUI();
}
function restart() {
    const entry = models.get(selectedId);
    if (!entry) return;
    entry.time = 0;
    applyTime(entry);
    syncTimeUI();
}
function seek(t) {
    const entry = models.get(selectedId);
    if (!entry) return;
    entry.time = Math.min(Math.max(t, 0), routeDuration(entry.route));
    applyTime(entry);
    syncTimeUI();
}

function applyRouteText() {
    const entry = models.get(selectedId);
    if (!entry) return;
    let route;
    try {
        route = validateRoute(JSON.parse($('route-json').value));
    } catch (err) {
        showError(err instanceof SyntaxError ? `Invalid JSON: ${err.message}` : err.message);
        return;
    }
    showError('');
    entry.route = route;
    entry.time = Math.min(entry.time, routeDuration(route));
    if (entry.time >= routeDuration(route)) entry.playing = false;
    applyTime(entry);
    $('route-json').value = JSON.stringify(route, null, 2);
    syncTimeUI();
    setStatus(`Route applied to ${entry.id}.`);
}

function loadDemo() {
    const make = (id) => {
        const color = id === 'demo-cube' ? 0x4f7cff : 0xff8a3d;
        const geo = id === 'demo-cube' ? new THREE.BoxGeometry(1, 1, 1) : new THREE.ConeGeometry(0.7, 1, 4);
        const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
        if (id === 'demo-pyramid') mesh.rotation.y = Math.PI / 4;
        return mesh;
    };
    for (const id of Object.keys(DEMO_ROUTES)) {
        const route = validateRoute(DEMO_ROUTES[id]);
        const existing = models.get(id);
        if (existing) {
            existing.route = route;
            existing.time = 0;
            existing.playing = false;
            applyTime(existing);
        } else {
            addModel(id, make(id), route);
        }
    }
    selectModel('demo-cube');
    setStatus('Route demo loaded.');
}

function centerOnGround(obj) {
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return obj;
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const wrapper = new THREE.Group();
    const scale = maxDim > 4 || maxDim < 0.2 ? 2 / maxDim : 1;
    const center = box.getCenter(new THREE.Vector3());
    obj.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
    const inner = new THREE.Group();
    inner.scale.setScalar(scale);
    inner.add(obj);
    wrapper.add(inner);
    return wrapper;
}

function loadFromUrl(url, fileName) {
    const ext = fileName.split('.').pop().toLowerCase();
    const done = (obj) => {
        const id = uniqueId(fileName.replace(/\.[^.]+$/, '') || 'model');
        addModel(id, centerOnGround(obj));
        setStatus(`Loaded ${fileName} as ${id}.`);
    };
    const fail = (err) => setStatus(`Failed to load ${fileName}: ${err?.message || err}`);
    const meshFromGeo = (geo) => {
        geo.computeVertexNormals();
        const mat = new THREE.MeshStandardMaterial({ color: 0xcccccc, vertexColors: !!geo.attributes.color });
        return new THREE.Mesh(geo, mat);
    };
    if (ext === 'glb' || ext === 'gltf') new GLTFLoader().load(url, (g) => done(g.scene), undefined, fail);
    else if (ext === 'obj') new OBJLoader().load(url, done, undefined, fail);
    else if (ext === 'fbx') new FBXLoader().load(url, done, undefined, fail);
    else if (ext === 'stl') new STLLoader().load(url, (g) => done(meshFromGeo(g)), undefined, fail);
    else if (ext === 'ply') new PLYLoader().load(url, (g) => done(meshFromGeo(g)), undefined, fail);
    else setStatus(`Unsupported file format: .${ext}`);
}

let dragStart = null;
transform.addEventListener('mouseDown', () => {
    const entry = models.get(selectedId);
    dragStart = entry ? entry.object.position.clone() : null;
});
transform.addEventListener('mouseUp', () => {
    const entry = models.get(selectedId);
    if (!entry || !dragStart) return;
    const d = entry.object.position.clone().sub(dragStart);
    dragStart = null;
    if (d.lengthSq() === 0) return;
    entry.route = {
        keyframes: entry.route.keyframes.map((k) => ({
            time: k.time,
            position: [k.position[0] + d.x, k.position[1] + d.y, k.position[2] + d.z].map((v) => Math.round(v * 1000) / 1000),
        })),
    };
    applyTime(entry);
    $('route-json').value = JSON.stringify(entry.route, null, 2);
});

$('file-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    loadFromUrl(url, file.name);
    e.target.value = '';
});
$('sample-btn').addEventListener('click', () => loadFromUrl('./assets/duck_model.glb', 'duck_model.glb'));
$('demo-btn').addEventListener('click', loadDemo);
$('model-select').addEventListener('change', (e) => selectModel(e.target.value));
$('play-btn').addEventListener('click', play);
$('pause-btn').addEventListener('click', pause);
$('restart-btn').addEventListener('click', restart);
$('time-slider').addEventListener('input', (e) => {
    const entry = models.get(selectedId);
    if (entry) entry.playing = false;
    seek(parseFloat(e.target.value));
});
$('apply-btn').addEventListener('click', applyRouteText);
$('theme-btn').addEventListener('click', () => setTheme(theme === 'light' ? 'dark' : 'light'));
$('grid-btn').addEventListener('click', (e) => {
    grid.visible = !grid.visible;
    e.target.textContent = `Grid: ${grid.visible ? 'on' : 'off'}`;
    e.target.setAttribute('aria-pressed', String(grid.visible));
});
$('screenshot-btn').addEventListener('click', () => {
    const helperVisible = transform.visible;
    transform.visible = false;
    renderer.render(scene, camera);
    transform.visible = helperVisible;
    canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'canvas-screenshot.png';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
});
window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
    if (e.key === 'Escape') transform.detach();
});

function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = w < 600 ? 10 : 7;
    camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function tick(now) {
    const dt = Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;
    let selectedChanged = false;
    for (const entry of models.values()) {
        if (!entry.playing) continue;
        const dur = routeDuration(entry.route);
        entry.time = Math.min(entry.time + dt, dur);
        if (entry.time >= dur) entry.playing = false;
        applyTime(entry);
        if (entry.id === selectedId) selectedChanged = true;
    }
    if (selectedChanged) syncTimeUI();
    orbit.update();
    renderer.render(scene, camera);
    requestAnimationFrame(tick);
}

window.routePlayer = { models, selectModel, play, pause, restart, seek, loadDemo, applyRouteText, sampleRoute };
setTheme('light');
syncTimeUI();
requestAnimationFrame(tick);
