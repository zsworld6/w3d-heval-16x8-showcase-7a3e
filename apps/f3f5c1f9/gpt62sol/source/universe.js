import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';

const storageKey = 'sketchsphere.pose-review.v1';
const baseline = { position: [0, -1, 0], rotationDeg: [-90, 0, 0], scale: 0.04 };
const bounds = { position: [-100, 100], rotationDeg: [-360, 360], scale: [0.001, 10], camera: [-500, 500], distance: [0.1, 500] };
const byId = (id) => document.getElementById(id);
const asset = (path) => new URL(path, import.meta.url).href;
const icon = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
let modelPose = baseline;
let library = { selected: null, bookmarks: [] };
let mesh, controls, requestRender;

class ReviewControls extends ArcballControls {
    get orbitTarget() { return this._gizmos.position; }

    restore(view) {
        this.camera.position.fromArray(view.position);
        this.camera.up.set(0, 1, 0);
        this.camera.fov = 75;
        this.camera.zoom = 1;
        this.target.fromArray(view.target);
        this.orbitTarget.copy(this.target);
        this.setCamera(this.camera);
        this.update();
    }
}

function shape(value, keys, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).length !== keys.length || !keys.every((key) => Object.hasOwn(value, key))) {
        throw new Error(`${label} must have exactly these fields: ${keys.join(', ')}.`);
    }
}

function number(value, [min, max], label) {
    if (!Number.isFinite(value) || value < min || value > max) {
        throw new Error(`${label} must be a finite number from ${min} to ${max}.`);
    }
    return value;
}

function vector(value, range, label) {
    if (!Array.isArray(value) || value.length !== 3) throw new Error(`${label} must be an array of three numbers.`);
    return value.map((coordinate, index) => number(coordinate, range, `${label} ${'XYZ'[index]}`));
}

function validate(bookmark) {
    shape(bookmark, ['version', 'name', 'model', 'camera'], 'Bookmark');
    if (bookmark.version !== 1) throw new Error('Bookmark version must be 1.');
    const name = typeof bookmark.name === 'string' ? bookmark.name.trim() : '';
    if (!name) throw new Error('Enter a non-empty bookmark name.');
    shape(bookmark.model, ['position', 'rotationDeg', 'scale'], 'Model');
    shape(bookmark.camera, ['position', 'target'], 'Camera');
    const model = {
        position: vector(bookmark.model.position, bounds.position, 'Model position'),
        rotationDeg: vector(bookmark.model.rotationDeg, bounds.rotationDeg, 'Model rotation'),
        scale: number(bookmark.model.scale, bounds.scale, 'Model scale')
    };
    const camera = {
        position: vector(bookmark.camera.position, bounds.camera, 'Camera position'),
        target: vector(bookmark.camera.target, bounds.camera, 'Camera target')
    };
    const distance = Math.hypot(...camera.position.map((coordinate, index) => coordinate - camera.target[index]));
    if (distance < bounds.distance[0] - 1e-12) throw new Error('Camera position and target must be at least 0.1 units apart.');
    if (distance > bounds.distance[1] + 1e-12) throw new Error('Camera position and target must be no more than 500 units apart.');
    return { version: 1, name, model, camera };
}

function message(id, text = '', error = true) {
    const element = byId(id);
    element.textContent = text;
    element.hidden = !text;
    element.classList.toggle('error', error);
}

const fields = [];

function makeField(key, label, index) {
    const axis = index === undefined ? '' : 'XYZ'[index];
    const id = axis ? `${label.toLowerCase()}-${axis.toLowerCase()}` : 'scale';
    const field = document.createElement(axis ? 'label' : 'span');
    field.className = axis ? `axis axis-${axis.toLowerCase()}` : 'axis scale-value';
    field.innerHTML = `<span>${axis || '×'}</span><input id="${id}" type="number" step="any" aria-label="${axis ? `${label} ${axis}` : label}">`;
    const input = field.querySelector('input');
    [input.min, input.max] = bounds[key];
    fields.push({ key, index, input, label: axis ? `${label} ${axis}` : label });
    input.addEventListener('input', readPose);
    return field;
}

function buildPoseFields() {
    const container = byId('pose-fields');
    for (const [key, label, unit] of [['position', 'Position', 'WORLD UNITS'], ['rotationDeg', 'Rotation', 'DEGREES']]) {
        const group = document.createElement('fieldset');
        group.innerHTML = `<legend>${label} <small>${unit}</small></legend><div class="axes"></div>`;
        for (let index = 0; index < 3; index++) group.lastElementChild.append(makeField(key, label, index));
        container.append(group);
    }
    const scale = document.createElement('label');
    scale.className = 'scale';
    scale.innerHTML = '<span>Uniform scale</span>';
    scale.append(makeField('scale', 'Uniform scale'));
    container.append(scale);
}

function readPose() {
    let error = '';
    for (const { key, index, input, label } of fields) {
        try {
            const value = number(input.valueAsNumber, bounds[key], label);
            if (index === undefined) modelPose = { ...modelPose, [key]: value };
            else modelPose = { ...modelPose, [key]: modelPose[key].map((coordinate, axis) => axis === index ? value : coordinate) };
            input.removeAttribute('aria-invalid');
        } catch (invalid) {
            input.setAttribute('aria-invalid', 'true');
            error ||= invalid.message;
        }
    }
    message('pose-error', error);
    updateMesh();
    return !error;
}

function setPose(pose) {
    modelPose = pose;
    for (const { key, index, input } of fields) {
        input.value = index === undefined ? pose[key] : pose[key][index];
        input.removeAttribute('aria-invalid');
    }
    message('pose-error');
    updateMesh();
}

function updateMesh() {
    if (!mesh) return;
    mesh.position.fromArray(modelPose.position);
    mesh.rotation.set(...modelPose.rotationDeg.map(THREE.MathUtils.degToRad), 'XYZ');
    mesh.scale.setScalar(modelPose.scale);
    requestRender();
}

function applyBookmark(bookmark) {
    setPose(bookmark.model);
    controls?.restore(bookmark.camera);
    requestRender?.();
}

function selectedBookmark() {
    return library.bookmarks.find(({ name }) => name === library.selected);
}

function readLibrary() {
    try {
        const raw = localStorage.getItem(storageKey);
        if (raw === null) return;
        const saved = JSON.parse(raw);
        shape(saved, ['selected', 'bookmarks'], 'Saved library');
        const bookmarks = saved.bookmarks.map(validate);
        const names = new Set(bookmarks.map(({ name }) => name));
        if (names.size !== bookmarks.length || (saved.selected !== null && !names.has(saved.selected))) throw new Error();
        library = { selected: saved.selected, bookmarks };
    } catch {
        message('bookmark-status', 'Saved bookmarks could not be read.');
    }
}

function commit(next) {
    try {
        localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
        throw new Error('Bookmarks could not be written to browser storage.');
    }
    library = next;
    renderLibrary();
}

function renderLibrary() {
    const list = byId('bookmark-list');
    const { selected, bookmarks } = library;
    byId('bookmark-count').textContent = String(bookmarks.length).padStart(2, '0');
    byId('bookmark-empty').hidden = Boolean(bookmarks.length);
    list.hidden = !bookmarks.length;
    byId('export-json').disabled = selected === null;
    list.replaceChildren(...bookmarks.map((bookmark) => {
        const row = document.createElement('li');
        row.innerHTML = `<button type="button" class="button choice">${icon('bookmark')}<span></span></button><button type="button" class="button icon-button">${icon('trash')}</button>`;
        const [choose, remove] = row.children;
        choose.lastElementChild.textContent = bookmark.name;
        choose.title = bookmark.name;
        choose.setAttribute('aria-pressed', String(bookmark.name === selected));
        choose.addEventListener('click', () => {
            try {
                if (library.selected !== bookmark.name) commit({ ...library, selected: bookmark.name });
                applyBookmark(bookmark);
                byId('bookmark-name').value = bookmark.name;
                list.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
                message('bookmark-status', `Restored “${bookmark.name}”.`, false);
            } catch (error) {
                message('bookmark-status', error.message);
            }
        });
        remove.setAttribute('aria-label', `Delete ${bookmark.name}`);
        remove.addEventListener('click', () => {
            if (!window.confirm(`Delete bookmark “${bookmark.name}”?`)) return;
            try {
                commit({ selected: selected === bookmark.name ? null : selected, bookmarks: bookmarks.filter(({ name }) => name !== bookmark.name) });
                if (byId('bookmark-name').value === bookmark.name) byId('bookmark-name').value = '';
                (list.querySelector('.choice') ?? byId('bookmark-name')).focus({ preventScroll: true });
                message('bookmark-status', `Deleted “${bookmark.name}”.`, false);
            } catch (error) {
                message('bookmark-status', error.message);
            }
        });
        return row;
    }));
}

function saveBookmark(bookmark, restore) {
    const { name } = bookmark;
    const bookmarks = [...library.bookmarks];
    const index = bookmarks.findIndex((item) => item.name === name);
    if (index !== -1 && !window.confirm(`Overwrite bookmark “${name}”?`)) return false;
    if (index === -1) bookmarks.push(bookmark);
    else bookmarks[index] = bookmark;
    commit({ selected: name, bookmarks });
    if (restore) applyBookmark(bookmark);
    byId('bookmark-name').value = name;
    message('bookmark-status', `${restore ? 'Imported' : 'Saved'} “${name}”.`, false);
    return true;
}

function bindPanel() {
    buildPoseFields();
    readLibrary();
    setPose(selectedBookmark()?.model ?? baseline);
    byId('bookmark-name').value = library.selected ?? '';
    renderLibrary();
    byId('reset-pose').addEventListener('click', () => setPose(baseline));
    byId('bookmark-form').addEventListener('submit', (event) => {
        event.preventDefault();
        try {
            if (!controls) throw new Error('The 3D camera is unavailable.');
            if (fields.some(({ input }) => input.hasAttribute('aria-invalid'))) throw new Error('Correct the invalid pose fields before saving.');
            saveBookmark(validate({
                version: 1,
                name: byId('bookmark-name').value,
                model: modelPose,
                camera: { position: controls.camera.position.toArray(), target: controls.orbitTarget.toArray() }
            }), false);
        } catch (error) {
            message('bookmark-status', error.message);
        }
    });

    const dialog = byId('json-dialog');
    const data = byId('json-data');
    const submit = byId('submit-json');
    function openDialog(bookmark) {
        byId('json-title').textContent = bookmark ? 'Export bookmark' : 'Import bookmark';
        byId('json-help').textContent = bookmark ? `Copy the JSON for “${bookmark.name}” to share or keep a backup.` : 'Paste a version 1 bookmark to save it and restore its view.';
        data.readOnly = Boolean(bookmark);
        data.value = bookmark ? JSON.stringify(bookmark, null, 2) : '';
        submit.textContent = bookmark ? 'Copy JSON' : 'Import bookmark';
        message('json-error');
        dialog.showModal();
        data.focus();
        if (bookmark) data.select();
    }
    byId('import-json').addEventListener('click', () => openDialog());
    byId('export-json').addEventListener('click', () => openDialog(selectedBookmark()));
    byId('close-json').addEventListener('click', () => dialog.close());
    byId('cancel-json').addEventListener('click', () => dialog.close());
    data.addEventListener('input', () => message('json-error'));
    submit.addEventListener('click', async () => {
        if (data.readOnly) {
            try {
                await navigator.clipboard.writeText(data.value);
                message('json-error', 'Copied to clipboard.', false);
            } catch {
                data.select();
                message('json-error', 'Clipboard unavailable. Copy the selected text manually.');
            }
            return;
        }
        try {
            let parsed;
            try { parsed = JSON.parse(data.value); }
            catch { throw new Error('Invalid JSON. Paste one complete bookmark object.'); }
            if (saveBookmark(validate(parsed), true)) dialog.close();
        } catch (error) {
            message('json-error', error.message);
        }
    });
}

async function initViewer() {
    const canvas = byId('canvas');
    const stage = byId('canvas-holder');
    const status = byId('viewer-status');
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x38312a);
    scene.backgroundIntensity = 0.56;
    const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1000);
    camera.position.set(0, 0, 5);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const outline = new OutlineEffect(renderer, { defaultColor: [0.085, 0.045, 0.028], defaultAlpha: 0.9, defaultThickness: 0.006 });
    controls = new ReviewControls(camera, canvas);
    controls.enableAnimations = false;
    [controls.minDistance, controls.maxDistance] = bounds.distance;
    controls.unsetMouseAction('WHEEL', 'SHIFT');
    controls.unsetMouseAction(1, 'SHIFT');
    let pending = false;
    requestRender = () => {
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => {
            pending = false;
            controls.update();
            outline.render(scene, camera);
        });
    };
    controls.addEventListener('change', requestRender);
    new ResizeObserver(() => {
        const { clientWidth: width, clientHeight: height } = stage;
        if (!width || !height) return;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        requestRender();
    }).observe(stage);
    if (selectedBookmark()) applyBookmark(selectedBookmark());
    const cube = new THREE.CubeTextureLoader().loadAsync(['posx', 'negx', 'posy', 'negy', 'posz', 'negz'].map((face) => asset(`SantaMariaDeiMiracoli/${face}.jpg`))).then((texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        scene.background = texture;
        requestRender();
    });
    async function shader(path) {
        const response = await fetch(asset(path));
        if (!response.ok) throw new Error(`Could not load ${path}.`);
        return response.text();
    }
    const model = Promise.all([new STLLoader().loadAsync(asset('low_drogon-scaled.stl')), shader('shader.vert'), shader('shader.frag')]).then(([geometry, vertexShader, fragmentShader]) => {
        mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
            vertexShader, fragmentShader,
            uniforms: { lightPosition: { value: new THREE.Vector4(0, 0, 1, 0) } }
        }));
        scene.add(mesh);
        updateMesh();
    });
    await Promise.all([cube, model]);
    status.textContent = 'Live';
}

bindPanel();
initViewer().catch((error) => {
    const status = byId('viewer-status');
    status.textContent = 'Viewport unavailable';
    status.classList.add('failed');
    status.title = error.message;
    console.error(error);
});
