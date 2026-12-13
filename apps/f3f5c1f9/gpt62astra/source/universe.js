import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';
import { baseline, bounds, storageKey, validate } from './review-data.js';

const get = id => document.getElementById(id);
const asset = path => new URL(path, import.meta.url).href;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 2000);
camera.position.set(0, 0, 5);
const canvas = get('canvas');
let controls, mesh, renderer, effect;
let pendingFrame = false;
let pose = structuredClone(baseline);
let state = { selected: '', bookmarks: [] };
const inputs = [];

function requestRender() {
    if (pendingFrame || !controls) return;
    pendingFrame = true;
    requestAnimationFrame(() => {
        pendingFrame = false;
        controls.update();
        effect.render(scene, camera);
    });
}

for (const [key, title, unit] of [['position', 'Position', 'Units'], ['rotationDeg', 'Rotation', 'Degrees'], ['scale', 'Uniform scale', 'Factor']]) {
    const field = document.createElement('fieldset');
    field.innerHTML = `<legend>${title}<span class="unit">${unit}</span></legend><div class="dimensions"></div>`;
    const scalar = key === 'scale';
    (scalar ? ['×'] : ['X', 'Y', 'Z']).forEach((axis, index) => {
        const label = document.createElement('label');
        label.className = 'axis';
        label.innerHTML = `<span>${axis}</span><input type="number" required step="any" aria-label="${title}${scalar ? '' : ' ' + axis}">`;
        const input = label.querySelector('input');
        [input.min, input.max] = bounds[key];
        input.title = `${title}: ${input.min} to ${input.max}`;
        input.oninput = () => {
            if (!input.validity.valid) return;
            if (scalar) pose.scale = input.valueAsNumber;
            else pose[key][index] = input.valueAsNumber;
            applyMesh();
        };
        inputs.push({ input, key, index });
        field.lastChild.append(label);
    });
    get('transforms').append(field);
}

function applyMesh() {
    if (!mesh) return;
    mesh.position.fromArray(pose.position);
    mesh.rotation.set(...pose.rotationDeg.map(THREE.MathUtils.degToRad), 'XYZ');
    mesh.scale.setScalar(pose.scale);
    requestRender();
}

function setPose(model) {
    pose = structuredClone(model);
    for (const { input, key, index } of inputs) input.value = key === 'scale' ? pose.scale : pose[key][index];
    applyMesh();
}

function restore(record, view) {
    setPose(record.model);
    camera.position.fromArray(record.camera.position);
    camera.up.fromArray(view?.up ?? [0, 1, 0]);
    camera.fov = view?.fov ?? 48;
    camera.updateProjectionMatrix();
    controls.target.fromArray(record.camera.target);
    controls.setCamera(camera);
    controls.update();
    requestRender();
    get('name').value = record.name;
}

const selected = () => state.bookmarks.find(entry => entry.record.name === state.selected);
function refresh() {
    const select = get('saved');
    const placeholder = new Option(state.bookmarks.length ? 'Select a bookmark…' : 'No bookmarks saved', '');
    placeholder.disabled = true;
    select.replaceChildren(placeholder, ...state.bookmarks.map(({ record }) => new Option(record.name, record.name)));
    select.value = state.selected;
    select.disabled = !state.bookmarks.length;
    get('delete').disabled = get('exportBtn').disabled = get('restore').disabled = !selected();
    get('count').textContent = `${String(state.bookmarks.length).padStart(2, '0')} SAVED`;
}

function persist(next) {
    try { localStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { throw new Error('Could not write to local storage. No changes were saved.'); }
    state = next;
    refresh();
}

function store(record, view) {
    const index = state.bookmarks.findIndex(entry => entry.record.name === record.name);
    if (index >= 0 && !confirm(`Overwrite bookmark “${record.name}”?`)) return false;
    const bookmarks = [...state.bookmarks];
    bookmarks[index < 0 ? bookmarks.length : index] = { record, view };
    persist({ bookmarks, selected: record.name });
    return true;
}

function feedback(text) { get('notice').textContent = text; }
get('save').onclick = () => {
    try {
        if (inputs.some(({ input }) => !input.reportValidity())) return;
        const record = validate({ version: 1, name: get('name').value, model: structuredClone(pose), camera: {
            position: camera.position.toArray(), target: controls._gizmos.position.toArray()
        } });
        if (store(record, { up: camera.up.toArray(), fov: camera.fov })) {
            get('name').value = record.name;
            feedback(`Saved “${record.name}”.`);
        }
    } catch (error) { feedback(error.message); }
};
get('saved').onchange = event => {
    try { persist({ ...state, selected: event.target.value }); restoreSelected(); }
    catch (error) { refresh(); feedback(error.message); }
};
function restoreSelected() {
    const entry = selected();
    if (!entry) return;
    restore(entry.record, entry.view);
    feedback(`Restored “${state.selected}”.`);
}
get('restore').onclick = restoreSelected;
get('delete').onclick = () => {
    if (!selected() || !confirm(`Delete bookmark “${state.selected}”?`)) return;
    try {
        persist({ bookmarks: state.bookmarks.filter(entry => entry.record.name !== state.selected), selected: '' });
        get('name').value = '';
        feedback('Bookmark deleted.');
    } catch (error) { feedback(error.message); }
};
get('reset').onclick = () => { setPose(baseline); feedback('Startup pose restored. Camera unchanged.'); };

function exchange(importing) {
    const action = importing ? 'Import' : 'Export';
    get('dialogTitle').textContent = `${action} bookmark`;
    const json = get('json');
    json.readOnly = !importing;
    json.placeholder = 'Paste bookmark JSON here…';
    json.value = importing ? '' : JSON.stringify(selected().record, null, 2);
    get('error').textContent = '';
    get('submitJson').textContent = importing ? 'Import bookmark' : 'Download JSON';
    get('submitJson').onclick = () => {
        if (importing) {
            try {
                const record = validate(JSON.parse(json.value));
                if (!store(record, null)) return;
                restore(record);
                feedback(`Imported “${record.name}”.`);
            } catch (error) {
                get('error').textContent = error instanceof SyntaxError ? 'Invalid JSON. Check the pasted text and try again.' : error.message;
                return;
            }
        } else {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob([json.value], { type: 'application/json' }));
            link.download = `${state.selected}.json`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        }
        get('exchange').close();
    };
    get('exchange').showModal();
    json.focus();
}
get('importBtn').onclick = () => exchange(true);
get('exportBtn').onclick = () => exchange(false);
get('close').onclick = () => get('exchange').close();

async function shader(path) {
    const response = await fetch(asset(path));
    if (!response.ok) throw new Error(`Could not load ${path}.`);
    return response.text();
}

async function init() {
    setPose(baseline);
    refresh();
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    effect = new OutlineEffect(renderer, { defaultColor: [0.07, 0.055, 0.038], defaultAlpha: 0.9, defaultThickness: 0.004 });
    scene.background = new THREE.Color(0xb5a78c);
    new THREE.CubeTextureLoader().load(['posx', 'negx', 'posy', 'negy', 'posz', 'negz'].map(face => asset(`SantaMariaDeiMiracoli/${face}.jpg`)), texture => {
        texture.colorSpace = THREE.SRGBColorSpace;
        scene.background = texture;
        requestRender();
    });
    controls = new ArcballControls(camera, canvas);
    controls.enableAnimations = false;
    controls.addEventListener('change', requestRender);
    function resize() {
        const { width, height } = canvas.getBoundingClientRect();
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.zoom = Math.min(1.3, camera.aspect / 1.45);
        camera.updateProjectionMatrix();
        requestRender();
    }
    resize();
    new ResizeObserver(resize).observe(canvas);
    try {
        const saved = JSON.parse(localStorage.getItem(storageKey));
        if (saved) {
            const bookmarks = saved.bookmarks.map(({ record, view }) => ({ record: validate(record), view }));
            state = { bookmarks, selected: saved.selected };
            refresh();
            if (selected()) restore(selected().record, selected().view);
        }
    } catch { feedback('Stored bookmarks could not be read.'); }
    const [geometry, vertexShader, fragmentShader] = await Promise.all([
        new STLLoader().loadAsync(asset('low_drogon-scaled.stl')), shader('shader.vert'), shader('shader.frag')
    ]);
    mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ vertexShader, fragmentShader,
        uniforms: { lightPosition: { value: new THREE.Vector4(0.2, 0.65, 1, 0) } }
    }));
    applyMesh();
    scene.add(mesh);
    requestRender();
}
init().catch(error => feedback(`Viewer unavailable: ${error.message}`));
