// SketchSphere viewer extended into a pose-review tool.
//
// The original pipeline is preserved: the same STL model, toon ShaderMaterial,
// skybox, OutlineEffect and ArcballControls, all served from local assets. The
// pose panel, the named bookmarks persisted in localStorage and the JSON
// import/export are layered on top of it.
//
// Lien du modèle: https://www.thingiverse.com/thing:3084466
// Lien du skybox: https://www.humus.name/index.php?page=Cubemap&item=SantaMariaDeiMiracoli

"use strict";

import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';

import {
    STORAGE_KEY,
    FORMAT_VERSION,
    LIMITS,
    BASELINE_POSE,
    BASELINE_CAMERA,
    clonePose,
    cloneBookmark,
    normalizeName,
    describePoseField,
    readPoseValue,
    withPoseValue,
    validatePoseInput,
    parseBookmarkJSON,
    parseStoredState,
    serializeStoredState,
    findBookmark,
    upsertBookmark,
    removeBookmark,
    bookmarkToJSON,
    formatVector,
    toInputValue
} from './pose-review.js';

const BASELINE_FOV = 75;
const MAX_FOV = 110;
// Below this aspect the vertical field of view widens so the model keeps the
// horizontal room it has on a landscape viewport (the camera pose is untouched).
const MIN_HORIZONTAL_ASPECT = 1.25;
const SKYBOX_FACES = ['posx', 'negx', 'posy', 'negy', 'posz', 'negz'];

// Assets are resolved next to this module, so the page that loads it (the root
// index.html or the legacy source/font.html) does not matter.
const ASSET_ROOT = new URL('.', import.meta.url);
const assetUrl = (relativePath) => new URL(relativePath, ASSET_ROOT).href;

let scene = null;
let camera = null;
let renderer = null;
let controls = null;
let outlineEffect = null;
let material = null;
let directionalLight = null;
let modelMesh = null;
let idleControlState = null;

const state = {
    pose: clonePose(BASELINE_POSE),
    bookmarks: [],
    selectedName: null
};

const dom = {
    app: document.getElementById('app'),
    stage: document.getElementById('stage'),
    canvas: document.getElementById('canvas'),
    panelToggle: document.getElementById('panel-toggle'),
    status: document.getElementById('status'),
    poseInputs: Array.from(document.querySelectorAll('[data-pose-group]')),
    resetButton: document.getElementById('pose-reset'),
    nameInput: document.getElementById('bookmark-name'),
    saveButton: document.getElementById('bookmark-save'),
    bookmarkSelect: document.getElementById('bookmark-select'),
    applyButton: document.getElementById('bookmark-apply'),
    deleteButton: document.getElementById('bookmark-delete'),
    jsonInput: document.getElementById('bookmark-json'),
    exportButton: document.getElementById('bookmark-export'),
    importButton: document.getElementById('bookmark-import'),
    copyButton: document.getElementById('bookmark-copy'),
    cameraPosition: document.getElementById('camera-position'),
    cameraTarget: document.getElementById('camera-target')
};

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */

function setStatus(message, tone = 'info') {
    if (!dom.status) return;
    dom.status.textContent = message;
    dom.status.dataset.tone = tone;
}

function computeFov(aspect) {
    const halfVertical = Math.tan(THREE.MathUtils.degToRad(BASELINE_FOV) / 2);
    const halfHorizontal = halfVertical * MIN_HORIZONTAL_ASPECT;
    const needed = THREE.MathUtils.radToDeg(2 * Math.atan(halfHorizontal / Math.max(aspect, 0.05)));
    return THREE.MathUtils.clamp(needed, BASELINE_FOV, MAX_FOV);
}

function createScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);

    camera = new THREE.PerspectiveCamera(BASELINE_FOV, 1, 0.1, 1000);
    camera.position.set(BASELINE_CAMERA.position.x, BASELINE_CAMERA.position.y, BASELINE_CAMERA.position.z);

    directionalLight = new THREE.DirectionalLight(0xffffff, 1.0);
    directionalLight.position.set(0, 0, 1);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);

    scene.add(ambientLight);
    scene.add(directionalLight);
    scene.add(camera);
}

function createEnvironment() {
    const loader = new THREE.CubeTextureLoader();
    const textureCube = loader.load(SKYBOX_FACES.map((face) => assetUrl(`SantaMariaDeiMiracoli/${face}.jpg`)));
    scene.background = textureCube;
}

function createMaterial(vertexShader, fragmentShader) {
    const uniforms = {
        lightDirection: { value: new THREE.Vector3(1, 1, 1).normalize() },
        viewPosition: { value: camera.position },
        lightPosition: { value: new THREE.Vector4(0, 0, 1, 0) }
    };

    return new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms
    });
}

async function loadText(relativePath) {
    const response = await fetch(assetUrl(relativePath));
    if (!response.ok) {
        throw new Error(`${relativePath} could not be loaded (HTTP ${response.status})`);
    }
    return response.text();
}

function loadGeometry(relativePath) {
    return new Promise((resolve, reject) => {
        const loader = new STLLoader();
        loader.load(assetUrl(relativePath), resolve, undefined, (error) => {
            const detail = error && error.message ? error.message : 'unknown error';
            reject(new Error(`${relativePath} could not be loaded (${detail})`));
        });
    });
}

function loadModel() {
    return Promise.all([
        loadGeometry('low_drogon-scaled.stl'),
        loadText('shader.vert'),
        loadText('shader.frag')
    ]).then(([geometry, vertexShader, fragmentShader]) => {
        material = createMaterial(vertexShader, fragmentShader);
        modelMesh = new THREE.Mesh(geometry, material);
        applyPoseToMesh(state.pose);
        scene.add(modelMesh);
        setStatus(
            state.selectedName
                ? `Restored bookmark "${state.selectedName}".`
                : 'Model ready - baseline pose applied.',
            'success'
        );
    }).catch((error) => {
        setStatus(`Model failed to load: ${error.message}`, 'error');
    });
}

/* ------------------------------------------------------------------ */
/* Pose and camera                                                     */
/* ------------------------------------------------------------------ */

// Absolute assignment only: re-applying a pose can never accumulate.
function applyPoseToMesh(pose) {
    if (!modelMesh) return false;
    modelMesh.position.set(pose.position.x, pose.position.y, pose.position.z);
    modelMesh.rotation.set(
        THREE.MathUtils.degToRad(pose.rotationDeg.x),
        THREE.MathUtils.degToRad(pose.rotationDeg.y),
        THREE.MathUtils.degToRad(pose.rotationDeg.z)
    );
    modelMesh.scale.setScalar(pose.scale);
    modelMesh.updateMatrixWorld(true);
    return true;
}

function readCameraState() {
    return {
        position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        target: { x: controls.target.x, y: controls.target.y, z: controls.target.z }
    };
}

function stopControlAnimations() {
    if (typeof controls._animationId === 'number' && controls._animationId !== -1) {
        window.cancelAnimationFrame(controls._animationId);
        controls._animationId = -1;
    }
    controls._timeStart = -1;
    if (idleControlState !== null) {
        controls.updateTbState(idleControlState, false);
    }
}

function syncControlMatrices() {
    camera.updateMatrix();
    controls.updateMatrixState();
    controls.update();
    // makeGizmos() refreshes the gizmo transform without refreshing its matrix,
    // so refresh it before caching the control state again.
    const gizmos = controls._gizmos;
    if (gizmos && typeof gizmos.updateMatrix === 'function') {
        gizmos.updateMatrix();
        controls.updateMatrixState();
    }
}

// Absolute camera restore: position, target and the derived orientation.
function applyCameraState(cameraState) {
    stopControlAnimations();
    camera.up.set(0, 1, 0);
    camera.position.set(cameraState.position.x, cameraState.position.y, cameraState.position.z);
    controls.target.set(cameraState.target.x, cameraState.target.y, cameraState.target.z);
    camera.lookAt(controls.target);
    syncControlMatrices();
    updateCameraReadout();
}

function applyBookmark(bookmark) {
    state.pose = clonePose(bookmark.model);
    applyPoseToMesh(state.pose);
    applyCameraState(bookmark.camera);
    syncPoseInputs();
}

function updateCameraReadout() {
    if (!camera || !controls || !dom.cameraPosition || !dom.cameraTarget) return;
    const current = readCameraState();
    dom.cameraPosition.textContent = formatVector(current.position);
    dom.cameraTarget.textContent = formatVector(current.target);
    dom.cameraPosition.title = `${current.position.x}, ${current.position.y}, ${current.position.z}`;
    dom.cameraTarget.title = `${current.target.x}, ${current.target.y}, ${current.target.z}`;
}

/* ------------------------------------------------------------------ */
/* Pose panel                                                          */
/* ------------------------------------------------------------------ */

function markPoseInput(input, valid) {
    const wrapper = input.closest('.axis-field');
    if (valid) {
        input.removeAttribute('aria-invalid');
        if (wrapper) wrapper.classList.remove('is-invalid');
    } else {
        input.setAttribute('aria-invalid', 'true');
        if (wrapper) wrapper.classList.add('is-invalid');
    }
}

function syncPoseInput(input) {
    const group = input.dataset.poseGroup;
    const axis = input.dataset.poseAxis || null;
    input.value = toInputValue(readPoseValue(state.pose, group, axis));
    markPoseInput(input, true);
}

function syncPoseInputs() {
    dom.poseInputs.forEach(syncPoseInput);
}

function bindPoseInput(input) {
    const group = input.dataset.poseGroup;
    const axis = input.dataset.poseAxis || null;

    input.addEventListener('input', () => {
        const result = validatePoseInput(group, axis, input.value);
        if (!result.ok) {
            markPoseInput(input, false);
            setStatus(result.error, 'error');
            return;
        }
        markPoseInput(input, true);
        state.pose = withPoseValue(state.pose, group, axis, result.value);
        applyPoseToMesh(state.pose);
    });

    input.addEventListener('change', () => {
        const result = validatePoseInput(group, axis, input.value);
        if (!result.ok) {
            syncPoseInput(input);
            setStatus(`${result.error} Reverted to the applied value.`, 'error');
            return;
        }
        setStatus(`${describePoseField(group, axis)} set to ${toInputValue(result.value)}.`, 'info');
    });
}

function handleReset() {
    state.pose = clonePose(BASELINE_POSE);
    applyPoseToMesh(state.pose);
    syncPoseInputs();
    setStatus('Pose reset to the baseline startup pose. Camera and bookmarks unchanged.', 'success');
}

/* ------------------------------------------------------------------ */
/* Bookmarks                                                           */
/* ------------------------------------------------------------------ */

function renderBookmarkOptions() {
    const select = dom.bookmarkSelect;
    select.textContent = '';

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = state.bookmarks.length > 0 ? '- Select a bookmark -' : 'No bookmarks saved yet';
    select.appendChild(placeholder);

    for (const bookmark of state.bookmarks) {
        const option = document.createElement('option');
        option.value = bookmark.name;
        option.textContent = bookmark.name;
        select.appendChild(option);
    }
    select.value = state.selectedName || '';

    const hasSelection = Boolean(state.selectedName);
    dom.applyButton.disabled = !hasSelection;
    dom.deleteButton.disabled = !hasSelection;
    dom.exportButton.disabled = !hasSelection;
}

function restoreState() {
    let raw = null;
    try {
        raw = window.localStorage.getItem(STORAGE_KEY);
    } catch {
        raw = null;
    }
    const stored = parseStoredState(raw);
    state.bookmarks = stored.bookmarks;
    state.selectedName = stored.selected;
    return stored.dropped;
}

function persistState() {
    try {
        window.localStorage.setItem(STORAGE_KEY, serializeStoredState({
            bookmarks: state.bookmarks,
            selected: state.selectedName
        }));
        return true;
    } catch (error) {
        setStatus(`Bookmarks could not be written to localStorage: ${error.message}`, 'error');
        return false;
    }
}

function selectBookmark(name) {
    const bookmark = findBookmark(state.bookmarks, name);
    if (!bookmark) {
        setStatus('That bookmark no longer exists.', 'error');
        renderBookmarkOptions();
        return;
    }
    state.selectedName = bookmark.name;
    applyBookmark(bookmark);
    renderBookmarkOptions();
    if (persistState()) {
        setStatus(`Bookmark "${bookmark.name}" applied.`, 'success');
    }
}

function handleSave() {
    const name = normalizeName(dom.nameInput.value);
    if (name === null) {
        setStatus(`Enter a bookmark name (1-${LIMITS.nameLength} characters) before saving.`, 'error');
        dom.nameInput.focus();
        return;
    }

    const existing = findBookmark(state.bookmarks, name);
    if (existing && !window.confirm(`Overwrite the existing bookmark "${name}"?`)) {
        setStatus('Save cancelled - nothing changed.', 'info');
        return;
    }

    const bookmark = {
        version: FORMAT_VERSION,
        name,
        model: clonePose(state.pose),
        camera: readCameraState()
    };
    state.bookmarks = upsertBookmark(state.bookmarks, bookmark);
    state.selectedName = name;
    dom.nameInput.value = name;
    renderBookmarkOptions();
    if (persistState()) {
        setStatus(existing ? `Bookmark "${name}" overwritten.` : `Bookmark "${name}" saved.`, 'success');
    }
}

function handleDelete() {
    const name = state.selectedName;
    if (!name) {
        setStatus('Select a bookmark to delete.', 'error');
        return;
    }
    if (!window.confirm(`Delete the bookmark "${name}"?`)) {
        setStatus('Delete cancelled - nothing changed.', 'info');
        return;
    }
    state.bookmarks = removeBookmark(state.bookmarks, name);
    state.selectedName = null;
    renderBookmarkOptions();
    if (persistState()) {
        setStatus(`Bookmark "${name}" deleted.`, 'success');
    }
}

function handleExport() {
    const bookmark = findBookmark(state.bookmarks, state.selectedName);
    if (!bookmark) {
        setStatus('Select a bookmark to export.', 'error');
        return;
    }
    dom.jsonInput.value = bookmarkToJSON(bookmark);
    setStatus(`Exported "${bookmark.name}" into the JSON box.`, 'success');
}

function handleImport() {
    const text = dom.jsonInput.value;
    if (text.trim() === '') {
        setStatus('Paste bookmark JSON before importing.', 'error');
        return;
    }

    // Everything is validated before a single value is touched, so a rejected
    // import leaves the scene, the selection and localStorage as they were.
    const result = parseBookmarkJSON(text);
    if (!result.ok) {
        setStatus(`Import rejected: ${result.error}`, 'error');
        return;
    }

    const bookmark = result.bookmark;
    const existing = findBookmark(state.bookmarks, bookmark.name);
    if (existing && !window.confirm(`Overwrite the existing bookmark "${bookmark.name}"?`)) {
        setStatus('Import cancelled - nothing changed.', 'info');
        return;
    }

    state.bookmarks = upsertBookmark(state.bookmarks, bookmark);
    state.selectedName = bookmark.name;
    applyBookmark(bookmark);
    renderBookmarkOptions();
    if (persistState()) {
        setStatus(existing ? `Imported and overwrote "${bookmark.name}".` : `Imported "${bookmark.name}".`, 'success');
    }
}

async function handleCopy() {
    const text = dom.jsonInput.value;
    if (text.trim() === '') {
        setStatus('Nothing to copy - export a bookmark first.', 'error');
        return;
    }
    try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(text);
        } else {
            dom.jsonInput.select();
            document.execCommand('copy');
        }
        setStatus('JSON copied to the clipboard.', 'success');
    } catch (error) {
        dom.jsonInput.select();
        setStatus('Copy failed - the JSON box is selected, press Ctrl+C.', 'error');
    }
}

/* ------------------------------------------------------------------ */
/* Wiring                                                              */
/* ------------------------------------------------------------------ */

function bindEvents() {
    dom.poseInputs.forEach(bindPoseInput);
    dom.resetButton.addEventListener('click', handleReset);
    dom.saveButton.addEventListener('click', handleSave);
    dom.applyButton.addEventListener('click', () => {
        if (!state.selectedName) {
            setStatus('Select a bookmark to apply.', 'error');
            return;
        }
        selectBookmark(state.selectedName);
    });
    dom.deleteButton.addEventListener('click', handleDelete);
    dom.exportButton.addEventListener('click', handleExport);
    dom.importButton.addEventListener('click', () => { handleImport(); });
    dom.copyButton.addEventListener('click', () => { handleCopy(); });
    dom.bookmarkSelect.addEventListener('change', () => {
        const name = dom.bookmarkSelect.value;
        if (name === '') {
            state.selectedName = null;
            renderBookmarkOptions();
            if (persistState()) {
                setStatus('No bookmark selected.', 'info');
            }
            return;
        }
        selectBookmark(name);
    });
    dom.panelToggle.addEventListener('click', () => {
        const hidden = dom.app.classList.toggle('panel-hidden');
        dom.panelToggle.setAttribute('aria-expanded', String(!hidden));
        dom.panelToggle.textContent = hidden ? 'Show pose panel' : 'Hide pose panel';
        handleResize();
    });
}

function handleResize() {
    if (!renderer || !camera) return;
    const width = Math.max(1, Math.round(dom.stage.clientWidth));
    const height = Math.max(1, Math.round(dom.stage.clientHeight));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    const aspect = width / height;
    camera.aspect = aspect;
    camera.fov = computeFov(aspect);
    camera.updateProjectionMatrix();
}

function animate() {
    window.requestAnimationFrame(animate);

    controls.update();

    if (material && material.uniforms && material.uniforms.lightDirection) {
        material.uniforms.lightDirection.value
            .copy(directionalLight.position)
            .sub(camera.position)
            .normalize();
    }

    outlineEffect.render(scene, camera);
}

function init() {
    try {
        renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true });
        outlineEffect = new OutlineEffect(renderer, {
            defaultColor: [0, 0, 0],
            defaultAlpha: 0.8,
            defaultThickness: 0.01
        });
    } catch (error) {
        const message = document.createElement('p');
        message.className = 'fatal';
        message.textContent = `Sorry, an error occurred: ${error}`;
        dom.stage.replaceChildren(message);
        setStatus('WebGL is unavailable, the 3D viewport could not start.', 'error');
        return;
    }

    createScene();
    createEnvironment();

    controls = new ArcballControls(camera, renderer.domElement);
    controls.minDistance = LIMITS.cameraDistance.min;
    controls.maxDistance = LIMITS.cameraDistance.max;
    controls.maxFov = MAX_FOV + 10;
    idleControlState = controls._state;
    controls.addEventListener('change', updateCameraReadout);

    handleResize();
    if (typeof ResizeObserver === 'function') {
        new ResizeObserver(handleResize).observe(dom.stage);
    }
    window.addEventListener('resize', handleResize);

    const dropped = restoreState();
    if (state.selectedName) {
        const bookmark = findBookmark(state.bookmarks, state.selectedName);
        if (bookmark) applyBookmark(bookmark);
    }
    syncPoseInputs();
    renderBookmarkOptions();
    updateCameraReadout();
    bindEvents();

    if (dropped > 0) {
        setStatus(`Ignored ${dropped} unreadable stored bookmark(s).`, 'error');
    } else if (state.selectedName) {
        setStatus(`Restoring bookmark "${state.selectedName}"...`, 'info');
    } else {
        setStatus('Loading model...', 'info');
    }

    loadModel();
    animate();
}

// Small automation surface: handy when reviewing poses from the console.
window.SketchSphere = {
    storageKey: STORAGE_KEY,
    limits: LIMITS,
    baseline: { pose: BASELINE_POSE, camera: BASELINE_CAMERA },
    getState: () => ({
        pose: clonePose(state.pose),
        camera: camera && controls ? readCameraState() : null,
        selected: state.selectedName,
        bookmarks: state.bookmarks.map(cloneBookmark),
        modelLoaded: Boolean(modelMesh)
    }),
    getMesh: () => modelMesh,
    getScene: () => scene,
    getCamera: () => camera,
    getControls: () => controls,
    getRenderer: () => renderer,
    getOutlineEffect: () => outlineEffect
};

init();
