// Lien du modèle: https://www.thingiverse.com/thing:3084466
// Lien du skybox: https://www.humus.name/index.php?page=Cubemap&item=SantaMariaDeiMiracoli

"use strict";

import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';

const STORAGE_KEY = 'sketchsphere.pose-review.v1';
const SCHEMA_VERSION = 1;

const BASELINE_POSE = Object.freeze({
    position: Object.freeze([0, -1, 0]),
    rotationDeg: Object.freeze([-90, 0, 0]),
    scale: 0.04
});

const BASELINE_CAMERA = Object.freeze({
    position: Object.freeze([0, 0, 5]),
    target: Object.freeze([0, 0, 0])
});

const CAMERA_FOV = 75;
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 1000;
const MIN_CAMERA_TARGET_DISTANCE = 0.001;

const LIMITS = Object.freeze({
    position: Object.freeze({ min: -100, max: 100 }),
    rotationDeg: Object.freeze({ min: -360, max: 360 }),
    scale: Object.freeze({ min: 0.0001, max: 100 }),
    camera: Object.freeze({ min: -1000, max: 1000 }),
    target: Object.freeze({ min: -1000, max: 1000 })
});

const POSE_FIELDS = Object.freeze([
    { id: 'pose-position-x', key: 'position', index: 0, label: 'Position X', limits: LIMITS.position },
    { id: 'pose-position-y', key: 'position', index: 1, label: 'Position Y', limits: LIMITS.position },
    { id: 'pose-position-z', key: 'position', index: 2, label: 'Position Z', limits: LIMITS.position },
    { id: 'pose-rotation-x', key: 'rotationDeg', index: 0, label: 'Rotation X', limits: LIMITS.rotationDeg },
    { id: 'pose-rotation-y', key: 'rotationDeg', index: 1, label: 'Rotation Y', limits: LIMITS.rotationDeg },
    { id: 'pose-rotation-z', key: 'rotationDeg', index: 2, label: 'Rotation Z', limits: LIMITS.rotationDeg },
    { id: 'pose-scale', key: 'scale', index: -1, label: 'Uniform scale', limits: LIMITS.scale }
]);

let scene;
let camera;
let renderer;
let canvas;
let directionalLight;
let controls;
let material;
let outlineEffect;
let mesh = null;

const ui = {};
const state = {
    pose: clonePose(BASELINE_POSE),
    bookmarks: [],
    selectedName: null
};

function assetUrl(path) {
    return new URL(path, import.meta.url).href;
}

function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clonePose(pose) {
    return {
        position: [...pose.position],
        rotationDeg: [...pose.rotationDeg],
        scale: pose.scale
    };
}

function cloneCamera(cameraState) {
    return {
        position: [...cameraState.position],
        target: [...cameraState.target]
    };
}

function assertExactKeys(value, expected, label) {
    const actual = Object.keys(value).sort();
    const wanted = [...expected].sort();

    if (actual.length !== wanted.length || actual.some((key, index) => key !== wanted[index])) {
        throw new Error(`${label} must contain exactly: ${expected.join(', ')}.`);
    }
}

function requireNumber(value, min, max, label) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`${label} must be a finite number.`);
    }

    if (value < min || value > max) {
        throw new Error(`${label} must be between ${min} and ${max}.`);
    }

    return value;
}

function requireVector(value, min, max, label) {
    if (!Array.isArray(value) || value.length !== 3) {
        throw new Error(`${label} must be an array of three finite numbers.`);
    }

    return [0, 1, 2].map(index => requireNumber(value[index], min, max, `${label}[${index}]`));
}

function validateBookmarkObject(value, label = 'Bookmark') {
    if (!isRecord(value)) {
        throw new Error(`${label} must be a JSON object.`);
    }

    assertExactKeys(value, ['version', 'name', 'model', 'camera'], label);

    if (value.version !== SCHEMA_VERSION) {
        throw new Error(`${label}.version must be ${SCHEMA_VERSION}.`);
    }

    if (typeof value.name !== 'string' || !value.name.trim()) {
        throw new Error(`${label}.name must be a non-empty string.`);
    }

    if (!isRecord(value.model)) {
        throw new Error(`${label}.model must be a JSON object.`);
    }

    assertExactKeys(value.model, ['position', 'rotationDeg', 'scale'], `${label}.model`);

    if (!isRecord(value.camera)) {
        throw new Error(`${label}.camera must be a JSON object.`);
    }

    assertExactKeys(value.camera, ['position', 'target'], `${label}.camera`);

    const position = requireVector(
        value.model.position, LIMITS.position.min, LIMITS.position.max, `${label}.model.position`
    );
    const rotationDeg = requireVector(
        value.model.rotationDeg, LIMITS.rotationDeg.min, LIMITS.rotationDeg.max, `${label}.model.rotationDeg`
    );
    const scale = requireNumber(
        value.model.scale, LIMITS.scale.min, LIMITS.scale.max, `${label}.model.scale`
    );
    const cameraPosition = requireVector(
        value.camera.position, LIMITS.camera.min, LIMITS.camera.max, `${label}.camera.position`
    );
    const target = requireVector(
        value.camera.target, LIMITS.target.min, LIMITS.target.max, `${label}.camera.target`
    );

    const dx = cameraPosition[0] - target[0];
    const dy = cameraPosition[1] - target[1];
    const dz = cameraPosition[2] - target[2];

    if (dx * dx + dy * dy + dz * dz <= MIN_CAMERA_TARGET_DISTANCE * MIN_CAMERA_TARGET_DISTANCE) {
        throw new Error(`${label}.camera.position and camera.target must not coincide.`);
    }

    return {
        version: SCHEMA_VERSION,
        name: value.name.trim(),
        model: { position, rotationDeg, scale },
        camera: { position: cameraPosition, target }
    };
}

function parseBookmarkJson(text) {
    let parsed;

    try {
        parsed = JSON.parse(text);
    } catch (error) {
        throw new Error(`Malformed JSON: ${error.message}`);
    }

    return validateBookmarkObject(parsed);
}

function setStatus(element, message, tone = '') {
    element.textContent = message;

    if (tone) {
        element.dataset.tone = tone;
    } else {
        delete element.dataset.tone;
    }
}

function setViewerStatus(message, tone = '') {
    setStatus(ui['viewer-status'], message, tone);
}

function cacheUI() {
    const ids = [
        'canvas', 'viewer-status', 'review-panel', 'panel-toggle',
        'pose-status', 'reset-pose', 'bookmark-name', 'save-bookmark',
        'bookmark-select', 'restore-bookmark', 'delete-bookmark',
        'bookmark-status', 'json-input', 'export-json', 'import-json', 'json-status'
    ];

    for (const id of ids) {
        ui[id] = document.getElementById(id);
    }

    ui.poseFields = POSE_FIELDS.map(field => ({
        ...field,
        element: document.getElementById(field.id)
    }));
}

function syncPoseInputs() {
    for (const field of ui.poseFields) {
        const value = field.key === 'scale'
            ? state.pose.scale
            : state.pose[field.key][field.index];
        field.element.value = String(value);
    }
}

function readPoseInputs() {
    const nextPose = clonePose(state.pose);

    for (const field of ui.poseFields) {
        const raw = field.element.value.trim();

        if (raw === '') {
            throw new Error(`${field.label} is required.`);
        }

        const value = Number(raw);

        if (!Number.isFinite(value)) {
            throw new Error(`${field.label} must be a finite number.`);
        }

        if (value < field.limits.min || value > field.limits.max) {
            throw new Error(`${field.label} must be between ${field.limits.min} and ${field.limits.max}.`);
        }

        if (field.key === 'scale') {
            nextPose.scale = value;
        } else {
            nextPose[field.key][field.index] = value;
        }
    }

    return nextPose;
}

function handlePoseInput() {
    try {
        state.pose = readPoseInputs();
        applyPoseToMesh();
        setStatus(ui['pose-status'], 'Pose updated on the rendered model.', 'success');
    } catch (error) {
        setStatus(ui['pose-status'], error.message, 'error');
    }
}

function applyPoseToMesh() {
    if (!mesh) {
        return;
    }

    mesh.position.set(...state.pose.position);
    mesh.rotation.set(
        THREE.MathUtils.degToRad(state.pose.rotationDeg[0]),
        THREE.MathUtils.degToRad(state.pose.rotationDeg[1]),
        THREE.MathUtils.degToRad(state.pose.rotationDeg[2])
    );
    mesh.scale.setScalar(state.pose.scale);
    mesh.updateMatrixWorld(true);
}

function resetPose() {
    state.pose = clonePose(BASELINE_POSE);
    applyPoseToMesh();
    syncPoseInputs();
    setStatus(ui['pose-status'], 'Baseline pose restored. Camera and bookmarks were left alone.', 'success');
}

function getLiveCamera() {
    return {
        position: camera.position.toArray(),
        target: controls.target.toArray()
    };
}

function applyCamera(cameraState) {
    camera.position.set(...cameraState.position);
    controls.target.set(...cameraState.target);
    camera.up.set(0, 1, 0);
    camera.fov = CAMERA_FOV;
    camera.zoom = 1;
    camera.near = CAMERA_NEAR;
    camera.far = CAMERA_FAR;
    camera.updateProjectionMatrix();
    camera.lookAt(controls.target);
    camera.updateMatrix();
    controls.setCamera(camera);
    controls.update();
}

function findBookmarkIndex(name) {
    return state.bookmarks.findIndex(bookmark => bookmark.name === name);
}

function findBookmark(name) {
    const index = findBookmarkIndex(name);
    return index === -1 ? null : state.bookmarks[index];
}

function findSelectedBookmark() {
    return state.selectedName ? findBookmark(state.selectedName) : null;
}

function readStorage() {
    const fallback = { bookmarks: [], selectedName: null };
    let raw;

    try {
        raw = localStorage.getItem(STORAGE_KEY);
    } catch {
        return fallback;
    }

    if (!raw) {
        return fallback;
    }

    try {
        const parsed = JSON.parse(raw);

        if (!isRecord(parsed) || parsed.version !== SCHEMA_VERSION || !Array.isArray(parsed.bookmarks)) {
            return fallback;
        }

        const bookmarks = [];
        const names = new Set();

        for (const item of parsed.bookmarks) {
            try {
                const bookmark = validateBookmarkObject(item, 'Stored bookmark');

                if (!names.has(bookmark.name)) {
                    bookmarks.push(bookmark);
                    names.add(bookmark.name);
                }
            } catch {
                continue;
            }
        }

        const storedName = typeof parsed.selectedName === 'string' ? parsed.selectedName.trim() : '';
        return {
            bookmarks,
            selectedName: storedName && names.has(storedName) ? storedName : null
        };
    } catch {
        return fallback;
    }
}

function persist() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            version: SCHEMA_VERSION,
            bookmarks: state.bookmarks,
            selectedName: state.selectedName
        }));
        return true;
    } catch {
        setStatus(ui['bookmark-status'], 'Local storage is unavailable, so the change is only in this session.', 'error');
        return false;
    }
}

function renderBookmarkList() {
    const select = ui['bookmark-select'];
    select.replaceChildren();

    if (!state.bookmarks.length) {
        const option = new Option('No bookmarks saved', '');
        option.disabled = true;
        select.add(option);
    } else {
        select.add(new Option('Select a bookmark…', ''));

        for (const bookmark of state.bookmarks) {
            select.add(new Option(bookmark.name, bookmark.name));
        }
    }

    select.value = state.selectedName || '';

    const hasSelection = Boolean(findSelectedBookmark());
    ui['restore-bookmark'].disabled = !hasSelection;
    ui['delete-bookmark'].disabled = !hasSelection;
    ui['export-json'].disabled = !hasSelection;
}

function restoreBookmark(bookmark, options = {}) {
    state.pose = clonePose(bookmark.model);
    applyPoseToMesh();
    applyCamera(bookmark.camera);
    syncPoseInputs();
    state.selectedName = bookmark.name;
    renderBookmarkList();

    if (options.persistSelection !== false) {
        persist();
    }

    if (options.notify !== false) {
        setStatus(ui['bookmark-status'], `Restored "${bookmark.name}".`, 'success');
    }
}

function restoreSelectedBookmark() {
    const bookmark = findSelectedBookmark();

    if (!bookmark) {
        setStatus(ui['bookmark-status'], 'Select a bookmark to restore.', 'error');
        return;
    }

    restoreBookmark(bookmark);
}

function saveBookmark() {
    const name = ui['bookmark-name'].value.trim();

    if (!name) {
        setStatus(ui['bookmark-status'], 'Enter a non-empty bookmark name before saving.', 'error');
        return;
    }

    let bookmark;

    try {
        bookmark = validateBookmarkObject({
            version: SCHEMA_VERSION,
            name,
            model: clonePose(state.pose),
            camera: cloneCamera(getLiveCamera())
        });
    } catch (error) {
        setStatus(ui['bookmark-status'], `Cannot save: ${error.message}`, 'error');
        return;
    }

    const index = findBookmarkIndex(bookmark.name);

    if (index !== -1) {
        const overwrite = window.confirm(
            `A bookmark named "${bookmark.name}" already exists. Overwrite it?`
        );

        if (!overwrite) {
            setStatus(ui['bookmark-status'], 'Overwrite cancelled; nothing was changed.', '');
            return;
        }
    }

    if (index === -1) {
        state.bookmarks.push(bookmark);
    } else {
        state.bookmarks[index] = bookmark;
    }

    state.selectedName = bookmark.name;
    renderBookmarkList();
    persist();
    setStatus(
        ui['bookmark-status'],
        index === -1 ? `Saved "${bookmark.name}".` : `Overwrote "${bookmark.name}".`,
        'success'
    );
}

function deleteBookmark() {
    const bookmark = findSelectedBookmark();

    if (!bookmark) {
        setStatus(ui['bookmark-status'], 'Select a bookmark to delete.', 'error');
        return;
    }

    if (!window.confirm(`Delete bookmark "${bookmark.name}"? This cannot be undone.`)) {
        setStatus(ui['bookmark-status'], 'Delete cancelled; the bookmark is still saved.', '');
        return;
    }

    state.bookmarks.splice(findBookmarkIndex(bookmark.name), 1);
    state.selectedName = null;
    renderBookmarkList();
    persist();
    setStatus(ui['bookmark-status'], `Deleted "${bookmark.name}".`, 'success');
}

function exportSelectedBookmark() {
    const bookmark = findSelectedBookmark();

    if (!bookmark) {
        setStatus(ui['json-status'], 'Select a bookmark before exporting.', 'error');
        return;
    }

    ui['json-input'].value = JSON.stringify(bookmark, null, 2);
    setStatus(ui['json-status'], `Exported "${bookmark.name}" as JSON.`, 'success');
}

function importBookmark() {
    let bookmark;

    try {
        bookmark = parseBookmarkJson(ui['json-input'].value);
    } catch (error) {
        setStatus(ui['json-status'], `Import rejected: ${error.message}`, 'error');
        return;
    }

    if (findBookmarkIndex(bookmark.name) !== -1) {
        const overwrite = window.confirm(
            `A bookmark named "${bookmark.name}" already exists. Overwrite it?`
        );

        if (!overwrite) {
            setStatus(ui['json-status'], 'Import cancelled; nothing was changed.', '');
            return;
        }
    }

    const index = findBookmarkIndex(bookmark.name);

    if (index === -1) {
        state.bookmarks.push(bookmark);
    } else {
        state.bookmarks[index] = bookmark;
    }

    restoreBookmark(bookmark);
    setStatus(ui['json-status'], `Imported "${bookmark.name}".`, 'success');
}

function bindUI() {
    for (const field of ui.poseFields) {
        field.element.addEventListener('input', handlePoseInput);
        field.element.addEventListener('change', () => {
            handlePoseInput();
            syncPoseInputs();
        });
        field.element.addEventListener('blur', syncPoseInputs);
    }

    ui['reset-pose'].addEventListener('click', resetPose);
    ui['save-bookmark'].addEventListener('click', saveBookmark);
    ui['restore-bookmark'].addEventListener('click', restoreSelectedBookmark);
    ui['delete-bookmark'].addEventListener('click', deleteBookmark);
    ui['export-json'].addEventListener('click', exportSelectedBookmark);
    ui['import-json'].addEventListener('click', importBookmark);

    ui['bookmark-select'].addEventListener('change', event => {
        const bookmark = findBookmark(event.target.value);

        if (bookmark) {
            restoreBookmark(bookmark);
        } else {
            state.selectedName = null;
            renderBookmarkList();
            persist();
        }
    });

    ui['panel-toggle'].addEventListener('click', () => {
        const collapsed = ui['review-panel'].classList.toggle('collapsed');
        ui['panel-toggle'].textContent = collapsed ? 'Show' : 'Hide';
        ui['panel-toggle'].setAttribute('aria-expanded', String(!collapsed));
    });
}

function loadText(url) {
    return fetch(url).then(response => {
        if (!response.ok) {
            throw new Error(`${response.status} while loading ${url}`);
        }

        return response.text();
    });
}

function loadGeometry(url) {
    return new Promise((resolve, reject) => {
        new STLLoader().load(url, resolve, undefined, reject);
    });
}

function createMaterial(vertShader, fragShader) {
    const uniforms = {
        lightDirection: { value: new THREE.Vector3(1, 1, 1).normalize() },
        viewPosition: { value: camera.position },
        lightPosition: { type: 'v4', value: new THREE.Vector4(0, 0, 1, 0) }
    };

    return new THREE.ShaderMaterial({
        vertexShader: vertShader,
        fragmentShader: fragShader,
        uniforms
    });
}

function createScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);

    camera = new THREE.PerspectiveCamera(
        CAMERA_FOV,
        Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight),
        CAMERA_NEAR,
        CAMERA_FAR
    );
    camera.position.set(...BASELINE_CAMERA.position);

    directionalLight = new THREE.DirectionalLight(0xffffff, 1.0);
    directionalLight.position.set(0, 0, 1);
    camera.add(directionalLight);

    scene.add(new THREE.AmbientLight(0xffffff, 0.3));
    scene.add(camera);
}

function createEnvironment() {
    const loader = new THREE.CubeTextureLoader();
    const faces = ['posx', 'negx', 'posy', 'negy', 'posz', 'negz'];
    const textureCube = loader.load(
        faces.map(face => assetUrl(`SantaMariaDeiMiracoli/${face}.jpg`)),
        texture => {
            texture.colorSpace = THREE.SRGBColorSpace;
            scene.background = texture;
        }
    );

    scene.background = textureCube;
}

function resize() {
    if (!renderer || !camera) {
        return;
    }

    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
}

function setupViewer() {
    canvas = ui.canvas;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight), false);

    outlineEffect = new OutlineEffect(renderer, {
        defaultColor: new THREE.Color(0x000000),
        defaultAlpha: 0.8,
        defaultThickness: 0.01
    });

    createScene();
    createEnvironment();
    controls = new ArcballControls(camera, renderer.domElement);
    resize();
    window.addEventListener('resize', resize);
}

async function loadModel() {
    try {
        const [vertexShader, fragmentShader, geometry] = await Promise.all([
            loadText(assetUrl('shader.vert')),
            loadText(assetUrl('shader.frag')),
            loadGeometry(assetUrl('low_drogon-scaled.stl'))
        ]);

        material = createMaterial(vertexShader, fragmentShader);
        mesh = new THREE.Mesh(geometry, material);
        mesh.name = 'SketchSphereModel';
        scene.add(mesh);
        applyPoseToMesh();
        setViewerStatus('Local model, toon shader, skybox, outlines, and controls are ready.', 'success');
    } catch (error) {
        setViewerStatus(`Could not load the local model: ${error.message || error}`, 'error');
    }
}

function animate() {
    requestAnimationFrame(animate);
    controls.update();

    if (material && material.uniforms && material.uniforms.lightDirection) {
        material.uniforms.lightDirection.value
            .copy(directionalLight.position)
            .sub(camera.position)
            .normalize();
    }

    outlineEffect.render(scene, camera);
}

function exposeDebugApi() {
    window.sketchSphereReview = Object.freeze({
        baselinePose: () => clonePose(BASELINE_POSE),
        baselineCamera: () => cloneCamera(BASELINE_CAMERA),
        getPose: () => clonePose(state.pose),
        getModelTransform: () => mesh ? {
            position: mesh.position.toArray(),
            rotationDeg: mesh.rotation.toArray().slice(0, 3).map(THREE.MathUtils.radToDeg),
            scale: mesh.scale.toArray()
        } : null,
        getCamera: getLiveCamera,
        getBookmarks: () => state.bookmarks.map(bookmark => ({
            version: bookmark.version,
            name: bookmark.name,
            model: clonePose(bookmark.model),
            camera: cloneCamera(bookmark.camera)
        })),
        getSelectedName: () => state.selectedName,
        parseJson: parseBookmarkJson,
        restoreByName: name => {
            const bookmark = findBookmark(name);

            if (bookmark) {
                restoreBookmark(bookmark);
            }

            return Boolean(bookmark);
        }
    });
}

function init() {
    cacheUI();
    syncPoseInputs();
    bindUI();

    try {
        setupViewer();
    } catch (error) {
        setViewerStatus(`WebGL could not start: ${error.message || error}`, 'error');
        return;
    }

    const stored = readStorage();
    state.bookmarks = stored.bookmarks;
    state.selectedName = stored.selectedName;
    renderBookmarkList();

    const initialBookmark = findSelectedBookmark();

    if (initialBookmark) {
        restoreBookmark(initialBookmark, { persistSelection: false, notify: false });
    } else {
        applyCamera(BASELINE_CAMERA);
    }

    exposeDebugApi();
    loadModel();
    animate();
}

init();
