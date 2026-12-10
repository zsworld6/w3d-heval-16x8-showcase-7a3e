"use strict";

import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';

const STORAGE_KEY = 'sketchsphere.pose-review.v1';
const SCHEMA_VERSION = 1;
const NAME_MAX_LENGTH = 80;
const CAMERA_MIN_DISTANCE = 0.000001;
const BASELINE_POSE = Object.freeze({
    position: Object.freeze([0, -1, 0]),
    rotationDeg: Object.freeze([-90, 0, 0]),
    scale: 0.04
});
const BASELINE_CAMERA = Object.freeze({
    position: Object.freeze([0, 0, 5]),
    target: Object.freeze([0, 0, 0])
});
const LIMITS = Object.freeze({
    position: Object.freeze({ min: -100, max: 100 }),
    rotationDeg: Object.freeze({ min: -3600, max: 3600 }),
    scale: Object.freeze({ min: 0.001, max: 10 }),
    camera: Object.freeze({ min: -100, max: 100 })
});

let scene;
let camera;
let renderer;
let canvas;
let controls;
let outlineEffect;
let material;
let modelMesh;
let directionalLight;
let currentPose = clonePose(BASELINE_POSE);
let bookmarks = [];
let selectedName = '';

const ui = {};

function assetURL(path) {
    return new URL(path, import.meta.url).href;
}

function clonePose(pose) {
    return {
        position: [...pose.position],
        rotationDeg: [...pose.rotationDeg],
        scale: pose.scale
    };
}

function cloneBookmark(bookmark) {
    return {
        version: SCHEMA_VERSION,
        name: bookmark.name,
        model: clonePose(bookmark.model),
        camera: {
            position: [...bookmark.camera.position],
            target: [...bookmark.camera.target]
        }
    };
}

function cacheUI() {
    ui.canvasHolder = document.getElementById('canvas-holder');
    ui.viewerStatus = document.getElementById('viewer-status');
    ui.status = document.getElementById('panel-status');
    ui.error = document.getElementById('panel-error');
    ui.poseForm = document.getElementById('pose-form');
    ui.positionInputs = [
        document.getElementById('pose-position-x'),
        document.getElementById('pose-position-y'),
        document.getElementById('pose-position-z')
    ];
    ui.rotationInputs = [
        document.getElementById('pose-rotation-x'),
        document.getElementById('pose-rotation-y'),
        document.getElementById('pose-rotation-z')
    ];
    ui.scaleInput = document.getElementById('pose-scale');
    ui.resetButton = document.getElementById('reset-pose');
    ui.nameInput = document.getElementById('bookmark-name');
    ui.saveButton = document.getElementById('save-bookmark');
    ui.bookmarkSelect = document.getElementById('bookmark-select');
    ui.applyButton = document.getElementById('apply-bookmark');
    ui.deleteButton = document.getElementById('delete-bookmark');
    ui.bookmarkCount = document.getElementById('bookmark-count');
    ui.exportButton = document.getElementById('export-json');
    ui.importButton = document.getElementById('import-json');
    ui.jsonTransfer = document.getElementById('json-transfer');
}

function bindUI() {
    ui.poseForm.addEventListener('submit', event => event.preventDefault());
    [...ui.positionInputs, ...ui.rotationInputs, ui.scaleInput].forEach(input => {
        input.addEventListener('input', handlePoseInput);
    });
    ui.resetButton.addEventListener('click', handleResetPose);
    ui.saveButton.addEventListener('click', handleSaveBookmark);
    ui.bookmarkSelect.addEventListener('change', handleBookmarkSelection);
    ui.applyButton.addEventListener('click', handleApplyBookmark);
    ui.deleteButton.addEventListener('click', handleDeleteBookmark);
    ui.exportButton.addEventListener('click', handleExportJSON);
    ui.importButton.addEventListener('click', handleImportJSON);
}

function showStatus(message) {
    ui.error.hidden = true;
    ui.error.textContent = '';
    ui.status.textContent = message;
}

function showError(message) {
    ui.status.textContent = '';
    ui.error.textContent = message;
    ui.error.hidden = false;
}

function clearError() {
    ui.error.hidden = true;
    ui.error.textContent = '';
}

function setViewerStatus(message) {
    ui.viewerStatus.textContent = message;
}

function normalizeName(value) {
    if (typeof value !== 'string') {
        throw new Error('Bookmark name must be a string.');
    }
    const name = value.trim();
    if (name.length === 0 || name.length > NAME_MAX_LENGTH) {
        throw new Error(`Bookmark name must be 1–${NAME_MAX_LENGTH} characters after trimming.`);
    }
    return name;
}

function assertPlainObject(value, label) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error(`${label} must be an object.`);
    }
}

function assertExactKeys(value, expectedKeys, label) {
    const actualKeys = Object.keys(value);
    const missing = expectedKeys.filter(key => !actualKeys.includes(key));
    const extra = actualKeys.filter(key => !expectedKeys.includes(key));
    if (missing.length > 0 || extra.length > 0) {
        const parts = [];
        if (missing.length > 0) parts.push(`missing: ${missing.join(', ')}`);
        if (extra.length > 0) parts.push(`extra: ${extra.join(', ')}`);
        throw new Error(`${label} has invalid fields (${parts.join('; ')}).`);
    }
}

function validateNumber(value, label, limits) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`${label} must be a finite number.`);
    }
    if (value < limits.min || value > limits.max) {
        throw new Error(`${label} must be between ${limits.min} and ${limits.max}.`);
    }
    return value;
}

function validateVector(value, label, limits) {
    if (!Array.isArray(value) || value.length !== 3) {
        throw new Error(`${label} must be an array of three numbers.`);
    }
    return value.map((component, index) => validateNumber(component, `${label}[${index}]`, limits));
}

function validateBookmark(value, label = 'Bookmark') {
    assertPlainObject(value, label);
    assertExactKeys(value, ['version', 'name', 'model', 'camera'], label);
    if (value.version !== SCHEMA_VERSION) {
        throw new Error(`${label}.version must be ${SCHEMA_VERSION}.`);
    }
    const name = normalizeName(value.name);
    assertPlainObject(value.model, `${label}.model`);
    assertExactKeys(value.model, ['position', 'rotationDeg', 'scale'], `${label}.model`);
    assertPlainObject(value.camera, `${label}.camera`);
    assertExactKeys(value.camera, ['position', 'target'], `${label}.camera`);
    const model = {
        position: validateVector(value.model.position, `${label}.model.position`, LIMITS.position),
        rotationDeg: validateVector(value.model.rotationDeg, `${label}.model.rotationDeg`, LIMITS.rotationDeg),
        scale: validateNumber(value.model.scale, `${label}.model.scale`, LIMITS.scale)
    };
    const cameraPosition = validateVector(value.camera.position, `${label}.camera.position`, LIMITS.camera);
    const cameraTarget = validateVector(value.camera.target, `${label}.camera.target`, LIMITS.camera);
    const distance = Math.hypot(
        cameraPosition[0] - cameraTarget[0],
        cameraPosition[1] - cameraTarget[1],
        cameraPosition[2] - cameraTarget[2]
    );
    if (!Number.isFinite(distance) || distance < CAMERA_MIN_DISTANCE) {
        throw new Error(`${label}.camera.position and ${label}.camera.target must be at least ${CAMERA_MIN_DISTANCE} apart.`);
    }
    return {
        version: SCHEMA_VERSION,
        name,
        model,
        camera: {
            position: cameraPosition,
            target: cameraTarget
        }
    };
}

function readInputNumber(input, label, limits) {
    const raw = input.value.trim();
    let value = NaN;
    let error = '';
    if (raw === '') {
        error = `${label} is required.`;
    } else {
        value = Number(raw);
        if (!Number.isFinite(value)) {
            error = `${label} must be a finite number.`;
        } else if (value < limits.min || value > limits.max) {
            error = `${label} must be between ${limits.min} and ${limits.max}.`;
        }
    }
    input.setAttribute('aria-invalid', error ? 'true' : 'false');
    return { value, error };
}

function readPoseInputs() {
    const position = [];
    const rotationDeg = [];
    const errors = [];
    const positionLabels = ['Position X', 'Position Y', 'Position Z'];
    const rotationLabels = ['Rotation X', 'Rotation Y', 'Rotation Z'];
    ui.positionInputs.forEach((input, index) => {
        const result = readInputNumber(input, positionLabels[index], LIMITS.position);
        position.push(result.value);
        if (result.error) errors.push(result.error);
    });
    ui.rotationInputs.forEach((input, index) => {
        const result = readInputNumber(input, rotationLabels[index], LIMITS.rotationDeg);
        rotationDeg.push(result.value);
        if (result.error) errors.push(result.error);
    });
    const scaleResult = readInputNumber(ui.scaleInput, 'Uniform scale', LIMITS.scale);
    if (scaleResult.error) errors.push(scaleResult.error);
    if (errors.length > 0) {
        return { error: errors[0] };
    }
    return {
        pose: {
            position,
            rotationDeg,
            scale: scaleResult.value
        }
    };
}

function setPoseInputs(pose) {
    ui.positionInputs.forEach((input, index) => {
        input.value = String(pose.position[index]);
        input.setAttribute('aria-invalid', 'false');
    });
    ui.rotationInputs.forEach((input, index) => {
        input.value = String(pose.rotationDeg[index]);
        input.setAttribute('aria-invalid', 'false');
    });
    ui.scaleInput.value = String(pose.scale);
    ui.scaleInput.setAttribute('aria-invalid', 'false');
}

function applyModelPose(pose) {
    currentPose = clonePose(pose);
    if (!modelMesh) return;
    modelMesh.position.set(pose.position[0], pose.position[1], pose.position[2]);
    modelMesh.rotation.set(
        THREE.MathUtils.degToRad(pose.rotationDeg[0]),
        THREE.MathUtils.degToRad(pose.rotationDeg[1]),
        THREE.MathUtils.degToRad(pose.rotationDeg[2]),
        'XYZ'
    );
    modelMesh.scale.setScalar(pose.scale);
    modelMesh.updateMatrix();
}

function syncControlsTarget() {
    if (!controls) return;
    controls.target.copy(controls._gizmos.position);
    controls._currentTarget.copy(controls.target);
}

function captureCamera() {
    if (!controls || !camera) {
        return {
            position: [...BASELINE_CAMERA.position],
            target: [...BASELINE_CAMERA.target]
        };
    }
    syncControlsTarget();
    return {
        position: camera.position.toArray(),
        target: controls.target.toArray()
    };
}

function restoreCamera(savedCamera) {
    if (!controls || !camera) return;
    controls.enableAnimations = false;
    controls.reset();
    camera.position.fromArray(savedCamera.position);
    camera.up.set(0, 1, 0);
    camera.fov = 75;
    camera.zoom = 1;
    camera.near = 0.1;
    camera.far = 1000;
    camera.updateProjectionMatrix();
    controls.target.fromArray(savedCamera.target);
    controls._currentTarget.copy(controls.target);
    camera.lookAt(controls.target);
    camera.updateMatrix();
    controls.setCamera(camera);
    controls.update();
    syncControlsTarget();
}

function applyBookmark(bookmark) {
    applyModelPose(bookmark.model);
    setPoseInputs(bookmark.model);
    restoreCamera(bookmark.camera);
}

function loadStoredBookmarks() {
    let raw;
    try {
        raw = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
        showError(`Local storage is unavailable: ${error.message}`);
        return;
    }
    if (raw === null) return;
    try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) {
            throw new Error('Expected an array of bookmarks.');
        }
        const names = new Set();
        bookmarks = parsed.map((entry, index) => {
            const bookmark = validateBookmark(entry, `Saved bookmark ${index + 1}`);
            if (names.has(bookmark.name)) {
                throw new Error(`Duplicate bookmark name: ${bookmark.name}.`);
            }
            names.add(bookmark.name);
            return bookmark;
        });
    } catch (error) {
        bookmarks = [];
        showError(`Could not read saved bookmarks: ${error.message}`);
    }
}

function persistBookmarks(nextBookmarks) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextBookmarks));
        return true;
    } catch (error) {
        showError(`Could not save bookmarks: ${error.message}`);
        return false;
    }
}

function findBookmark(name) {
    return bookmarks.find(bookmark => bookmark.name === name);
}

function renderBookmarkOptions() {
    if (selectedName && !findBookmark(selectedName)) {
        selectedName = '';
    }
    ui.bookmarkSelect.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = bookmarks.length === 0 ? 'No bookmarks yet' : 'Select a bookmark…';
    ui.bookmarkSelect.append(placeholder);
    bookmarks.forEach(bookmark => {
        const option = document.createElement('option');
        option.value = bookmark.name;
        option.textContent = bookmark.name;
        ui.bookmarkSelect.append(option);
    });
    ui.bookmarkSelect.value = selectedName;
    ui.bookmarkSelect.disabled = bookmarks.length === 0;
    ui.bookmarkCount.textContent = `${bookmarks.length} saved`;
    const hasSelection = Boolean(selectedName);
    ui.applyButton.disabled = !hasSelection;
    ui.deleteButton.disabled = !hasSelection;
    ui.exportButton.disabled = !hasSelection;
}

function handlePoseInput() {
    const result = readPoseInputs();
    if (result.error) {
        showError(result.error);
        return;
    }
    clearError();
    applyModelPose(result.pose);
}

function handleResetPose() {
    applyModelPose(BASELINE_POSE);
    setPoseInputs(BASELINE_POSE);
    clearError();
    showStatus('Pose reset to the startup baseline. Camera and bookmarks are unchanged.');
}

function handleSaveBookmark() {
    let name;
    try {
        name = normalizeName(ui.nameInput.value);
    } catch (error) {
        showError(error.message);
        return;
    }
    const poseResult = readPoseInputs();
    if (poseResult.error) {
        showError(poseResult.error);
        return;
    }
    let bookmark;
    try {
        bookmark = validateBookmark({
            version: SCHEMA_VERSION,
            name,
            model: poseResult.pose,
            camera: captureCamera()
        });
    } catch (error) {
        showError(error.message);
        return;
    }
    const existingIndex = bookmarks.findIndex(entry => entry.name === name);
    if (existingIndex >= 0 && !window.confirm(`Overwrite bookmark “${name}”?`)) {
        return;
    }
    const nextBookmarks = existingIndex >= 0
        ? bookmarks.map((entry, index) => index === existingIndex ? bookmark : entry)
        : [...bookmarks, bookmark];
    if (!persistBookmarks(nextBookmarks)) return;
    bookmarks = nextBookmarks;
    selectedName = name;
    ui.nameInput.value = name;
    renderBookmarkOptions();
    showStatus(`Saved “${name}”.`);
}

function handleBookmarkSelection() {
    selectedName = ui.bookmarkSelect.value;
    if (!selectedName) {
        renderBookmarkOptions();
        return;
    }
    const bookmark = findBookmark(selectedName);
    if (!bookmark) {
        showError('The selected bookmark no longer exists.');
        renderBookmarkOptions();
        return;
    }
    applyBookmark(bookmark);
    ui.nameInput.value = bookmark.name;
    renderBookmarkOptions();
    showStatus(`Applied “${bookmark.name}”.`);
}

function handleApplyBookmark() {
    const bookmark = findBookmark(selectedName);
    if (!bookmark) {
        showError('Select a bookmark to apply.');
        return;
    }
    applyBookmark(bookmark);
    showStatus(`Reapplied “${bookmark.name}”.`);
}

function handleDeleteBookmark() {
    const bookmark = findBookmark(selectedName);
    if (!bookmark) {
        showError('Select a bookmark to delete.');
        return;
    }
    if (!window.confirm(`Delete bookmark “${bookmark.name}”? This cannot be undone.`)) {
        return;
    }
    const nextBookmarks = bookmarks.filter(entry => entry.name !== bookmark.name);
    if (!persistBookmarks(nextBookmarks)) return;
    bookmarks = nextBookmarks;
    selectedName = '';
    ui.nameInput.value = '';
    renderBookmarkOptions();
    showStatus(`Deleted “${bookmark.name}”. The current pose and camera are unchanged.`);
}

function handleExportJSON() {
    const bookmark = findBookmark(selectedName);
    if (!bookmark) {
        showError('Select a bookmark to export.');
        return;
    }
    ui.jsonTransfer.value = JSON.stringify(bookmark, null, 2);
    showStatus(`Exported “${bookmark.name}” to the JSON field.`);
    ui.jsonTransfer.focus();
    ui.jsonTransfer.select();
}

function handleImportJSON() {
    let bookmark;
    try {
        bookmark = validateBookmark(JSON.parse(ui.jsonTransfer.value), 'Imported bookmark');
    } catch (error) {
        showError(error.message instanceof SyntaxError ? `Invalid JSON: ${error.message}` : error.message);
        return;
    }
    const existingIndex = bookmarks.findIndex(entry => entry.name === bookmark.name);
    if (existingIndex >= 0 && !window.confirm(`Overwrite bookmark “${bookmark.name}”?`)) {
        return;
    }
    const nextBookmarks = existingIndex >= 0
        ? bookmarks.map((entry, index) => index === existingIndex ? bookmark : entry)
        : [...bookmarks, bookmark];
    if (!persistBookmarks(nextBookmarks)) return;
    bookmarks = nextBookmarks;
    selectedName = bookmark.name;
    ui.nameInput.value = bookmark.name;
    renderBookmarkOptions();
    applyBookmark(bookmark);
    showStatus(`Imported and applied “${bookmark.name}”.`);
}

function createScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);
    camera = new THREE.PerspectiveCamera(75, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
    camera.position.set(0, 0, 5);
    camera.lookAt(0, 0, 0);
    directionalLight = new THREE.DirectionalLight(0xffffff, 1.0);
    directionalLight.position.set(0, 0, 1);
    scene.add(directionalLight);
    scene.add(new THREE.AmbientLight(0xffffff, 0.3));
    scene.add(camera);
}

function createEnvironment() {
    const loader = new THREE.CubeTextureLoader();
    scene.background = loader.load([
        assetURL('SantaMariaDeiMiracoli/posx.jpg'),
        assetURL('SantaMariaDeiMiracoli/negx.jpg'),
        assetURL('SantaMariaDeiMiracoli/posy.jpg'),
        assetURL('SantaMariaDeiMiracoli/negy.jpg'),
        assetURL('SantaMariaDeiMiracoli/posz.jpg'),
        assetURL('SantaMariaDeiMiracoli/negz.jpg')
    ]);
}

function createMaterial(vertexShader, fragmentShader) {
    const uniforms = {
        lightDirection: { value: new THREE.Vector3(1, 1, 1).normalize() },
        viewPosition: { value: camera.position },
        lightPosition: { type: 'v4', value: new THREE.Vector4(0, 0, 1, 0) }
    };
    return new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms
    });
}

async function fetchText(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Could not load ${url}: HTTP ${response.status}`);
    }
    return response.text();
}

function loadSTLGeometry() {
    return new Promise((resolve, reject) => {
        new STLLoader().load(assetURL('low_drogon-scaled.stl'), resolve, undefined, reject);
    });
}

async function loadModel() {
    setViewerStatus('Loading local model and shaders…');
    try {
        const [vertexShader, fragmentShader, geometry] = await Promise.all([
            fetchText(assetURL('shader.vert')),
            fetchText(assetURL('shader.frag')),
            loadSTLGeometry()
        ]);
        material = createMaterial(vertexShader, fragmentShader);
        modelMesh = new THREE.Mesh(geometry, material);
        scene.add(modelMesh);
        applyModelPose(currentPose);
        setViewerStatus('Model ready · drag to orbit, right-drag to pan, scroll to zoom');
    } catch (error) {
        setViewerStatus(`Model load failed: ${error.message}`);
        showError(`Could not load the local model: ${error.message}`);
    }
}

function resizeRenderer() {
    if (!renderer || !camera || !canvas) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
}

function animate() {
    requestAnimationFrame(animate);
    controls.update();
    syncControlsTarget();
    if (material && material.uniforms && material.uniforms.lightDirection) {
        material.uniforms.lightDirection.value = directionalLight.position.clone().sub(camera.position).normalize();
    }
    outlineEffect.render(scene, camera);
}

function init() {
    cacheUI();
    bindUI();
    setPoseInputs(BASELINE_POSE);
    loadStoredBookmarks();
    renderBookmarkOptions();
    canvas = document.getElementById('canvas');
    try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        outlineEffect = new OutlineEffect(renderer, {
            defaultColor: [0, 0, 0],
            defaultAlpha: 0.8,
            defaultThickness: 0.01
        });
    } catch (error) {
        ui.canvasHolder.innerHTML = `<p><b>Sorry, an error occurred:<br>${error}</b></p>`;
        return;
    }
    createScene();
    createEnvironment();
    controls = new ArcballControls(camera, renderer.domElement);
    controls.enableAnimations = false;
    controls.setGizmosVisible(false);
    loadModel();
    resizeRenderer();
    if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(resizeRenderer).observe(ui.canvasHolder);
    }
    window.addEventListener('resize', resizeRenderer);
    animate();
}

init();
