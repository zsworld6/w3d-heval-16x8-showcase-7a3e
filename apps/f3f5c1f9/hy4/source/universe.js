"use strict";

import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';

const STORAGE_KEY = 'sketchsphere.pose-review.v1';
const BOOKMARK_VERSION = 1;
const NAME_MAX_LENGTH = 80;
const CAMERA_FOV = 75;
const MIN_CAMERA_SEPARATION = 0.001;
const LIMITS = Object.freeze({
    position: Object.freeze({ min: -50, max: 50 }),
    rotationDeg: Object.freeze({ min: -360, max: 360 }),
    scale: Object.freeze({ min: 0.001, max: 10 }),
    camera: Object.freeze({ min: -1000, max: 1000 })
});
const BASELINE_POSE = Object.freeze({
    position: Object.freeze({ x: 0, y: -1, z: 0 }),
    rotationDeg: Object.freeze({ x: -90, y: 0, z: 0 }),
    scale: 0.04
});
const BASELINE_CAMERA = Object.freeze({
    position: Object.freeze({ x: 0, y: 0, z: 5 }),
    target: Object.freeze({ x: 0, y: 0, z: 0 })
});
const TOP_LEVEL_FIELDS = ['version', 'name', 'model', 'camera'];
const MODEL_FIELDS = ['position', 'rotationDeg', 'scale'];
const CAMERA_FIELDS = ['position', 'target'];
const VECTOR_FIELDS = ['x', 'y', 'z'];

let scene, camera, renderer, canvas, controls, directionalLight;
let material, outlineEffect, modelMesh;
let currentPose = clonePose(BASELINE_POSE);
let bookmarks = [];
let selectedName = '';
const ui = {};

function cloneVec3(value) {
    return { x: value.x, y: value.y, z: value.z };
}

function clonePose(pose) {
    return {
        position: cloneVec3(pose.position),
        rotationDeg: cloneVec3(pose.rotationDeg),
        scale: pose.scale
    };
}

function cloneCameraState(state) {
    return {
        position: cloneVec3(state.position),
        target: cloneVec3(state.target)
    };
}

function cloneBookmark(bookmark) {
    return {
        version: bookmark.version,
        name: bookmark.name,
        model: clonePose(bookmark.model),
        camera: cloneCameraState(bookmark.camera)
    };
}

function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function childPath(path, key) {
    return path ? `${path}.${key}` : key;
}

function exactKeysError(value, expected, path) {
    if (!isRecord(value)) {
        return `${path || 'JSON root'} must be an object.`;
    }
    for (const key of Object.keys(value)) {
        if (!expected.includes(key)) {
            return `Unexpected field: ${childPath(path, key)}.`;
        }
    }
    for (const key of expected) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) {
            return `Missing field: ${childPath(path, key)}.`;
        }
    }
    return null;
}

function finiteNumberError(value, path, limits) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return `${path} must be a finite number.`;
    }
    if (limits && (value < limits.min || value > limits.max)) {
        return `${path} must be between ${limits.min} and ${limits.max}.`;
    }
    return null;
}

function readVector(value, path, limits) {
    const keysError = exactKeysError(value, VECTOR_FIELDS, path);
    if (keysError) return { error: keysError };
    for (const axis of VECTOR_FIELDS) {
        const error = finiteNumberError(value[axis], childPath(path, axis), limits);
        if (error) return { error };
    }
    return { value: cloneVec3(value) };
}

function validateBookmarkPayload(payload) {
    const topError = exactKeysError(payload, TOP_LEVEL_FIELDS, '');
    if (topError) return { ok: false, error: topError };

    if (payload.version !== BOOKMARK_VERSION || !Number.isFinite(payload.version)) {
        return { ok: false, error: `version must be the number ${BOOKMARK_VERSION}.` };
    }
    if (typeof payload.name !== 'string') {
        return { ok: false, error: 'name must be a non-empty string.' };
    }
    const name = payload.name.trim();
    if (!name) {
        return { ok: false, error: 'name must be a non-empty string.' };
    }
    if (name.length > NAME_MAX_LENGTH) {
        return { ok: false, error: `name must be at most ${NAME_MAX_LENGTH} characters.` };
    }

    const modelError = exactKeysError(payload.model, MODEL_FIELDS, 'model');
    if (modelError) return { ok: false, error: modelError };
    const cameraError = exactKeysError(payload.camera, CAMERA_FIELDS, 'camera');
    if (cameraError) return { ok: false, error: cameraError };

    const position = readVector(payload.model.position, 'model.position', LIMITS.position);
    if (position.error) return { ok: false, error: position.error };
    const rotationDeg = readVector(payload.model.rotationDeg, 'model.rotationDeg', LIMITS.rotationDeg);
    if (rotationDeg.error) return { ok: false, error: rotationDeg.error };
    const scaleError = finiteNumberError(payload.model.scale, 'model.scale', LIMITS.scale);
    if (scaleError) return { ok: false, error: scaleError };
    const cameraPosition = readVector(payload.camera.position, 'camera.position', LIMITS.camera);
    if (cameraPosition.error) return { ok: false, error: cameraPosition.error };
    const target = readVector(payload.camera.target, 'camera.target', LIMITS.camera);
    if (target.error) return { ok: false, error: target.error };

    const separation = Math.hypot(
        cameraPosition.value.x - target.value.x,
        cameraPosition.value.y - target.value.y,
        cameraPosition.value.z - target.value.z
    );
    if (separation < MIN_CAMERA_SEPARATION) {
        return { ok: false, error: 'camera.position and camera.target must not coincide.' };
    }

    return {
        ok: true,
        value: {
            version: BOOKMARK_VERSION,
            name,
            model: {
                position: position.value,
                rotationDeg: rotationDeg.value,
                scale: payload.model.scale
            },
            camera: {
                position: cameraPosition.value,
                target: target.value
            }
        }
    };
}

function setStatus(message, tone = '') {
    if (!ui.status) return;
    ui.status.textContent = message;
    ui.status.className = tone ? `status ${tone}` : 'status';
}

function collectUI() {
    ui.position = {
        x: document.getElementById('pose-position-x'),
        y: document.getElementById('pose-position-y'),
        z: document.getElementById('pose-position-z')
    };
    ui.rotationDeg = {
        x: document.getElementById('pose-rotation-x'),
        y: document.getElementById('pose-rotation-y'),
        z: document.getElementById('pose-rotation-z')
    };
    ui.scale = document.getElementById('pose-scale');
    ui.resetPose = document.getElementById('reset-pose');
    ui.bookmarkName = document.getElementById('bookmark-name');
    ui.saveBookmark = document.getElementById('save-bookmark');
    ui.bookmarkSelect = document.getElementById('bookmark-select');
    ui.applyBookmark = document.getElementById('apply-bookmark');
    ui.deleteBookmark = document.getElementById('delete-bookmark');
    ui.bookmarkCount = document.getElementById('bookmark-count');
    ui.jsonText = document.getElementById('json-text');
    ui.exportJson = document.getElementById('export-json');
    ui.importJson = document.getElementById('import-json');
    ui.status = document.getElementById('status');
}

function syncPoseInputs() {
    for (const axis of VECTOR_FIELDS) {
        ui.position[axis].value = String(currentPose.position[axis]);
        ui.rotationDeg[axis].value = String(currentPose.rotationDeg[axis]);
    }
    ui.scale.value = String(currentPose.scale);
}

function bindUI() {
    for (const axis of VECTOR_FIELDS) {
        const positionInput = ui.position[axis];
        const rotationInput = ui.rotationDeg[axis];
        positionInput.addEventListener('input', () => handlePoseInput('position', axis, positionInput));
        positionInput.addEventListener('change', () => handlePoseInput('position', axis, positionInput));
        rotationInput.addEventListener('input', () => handlePoseInput('rotationDeg', axis, rotationInput));
        rotationInput.addEventListener('change', () => handlePoseInput('rotationDeg', axis, rotationInput));
    }
    ui.scale.addEventListener('input', () => handlePoseInput('scale', '', ui.scale));
    ui.scale.addEventListener('change', () => handlePoseInput('scale', '', ui.scale));
    ui.resetPose.addEventListener('click', resetPose);
    ui.saveBookmark.addEventListener('click', saveCurrentBookmark);
    ui.bookmarkSelect.addEventListener('change', handleBookmarkSelection);
    ui.applyBookmark.addEventListener('click', applySelectedBookmark);
    ui.deleteBookmark.addEventListener('click', deleteSelectedBookmark);
    ui.exportJson.addEventListener('click', exportSelectedBookmark);
    ui.importJson.addEventListener('click', importFromJSON);
    window.addEventListener('resize', onWindowResize, false);
}

function handlePoseInput(group, axis, input) {
    const limits = LIMITS[group];
    const value = input.valueAsNumber;
    const path = group === 'scale' ? 'scale' : `${group}.${axis}`;
    const error = finiteNumberError(value, path, limits);
    if (error) {
        setStatus(`Invalid pose edit: ${error}`, 'error');
        return;
    }
    if (group === 'scale') {
        currentPose.scale = value;
    } else {
        currentPose[group][axis] = value;
    }
    applyPoseToMesh();
    setStatus('Live pose updated.', 'success');
}

function resetPose() {
    currentPose = clonePose(BASELINE_POSE);
    syncPoseInputs();
    applyPoseToMesh();
    setStatus('Model pose reset to baseline; camera and bookmarks unchanged.', 'success');
}

function applyPoseToMesh() {
    if (!modelMesh) return;
    modelMesh.position.set(currentPose.position.x, currentPose.position.y, currentPose.position.z);
    modelMesh.rotation.set(
        THREE.MathUtils.degToRad(currentPose.rotationDeg.x),
        THREE.MathUtils.degToRad(currentPose.rotationDeg.y),
        THREE.MathUtils.degToRad(currentPose.rotationDeg.z)
    );
    modelMesh.scale.setScalar(currentPose.scale);
    modelMesh.updateMatrixWorld(true);
    renderScene();
}

function restoreCamera(state) {
    camera.position.set(state.position.x, state.position.y, state.position.z);
    camera.up.set(0, 1, 0);
    camera.fov = CAMERA_FOV;
    camera.zoom = 1;
    camera.near = 0.1;
    camera.far = 1000;
    camera.updateProjectionMatrix();
    controls.target.set(state.target.x, state.target.y, state.target.z);
    controls.setCamera(camera);
    controls.update();
    camera.updateMatrix();
    controls.updateMatrixState();
    camera.updateMatrixWorld(true);
    renderScene();
}

function applyBookmark(bookmark) {
    currentPose = clonePose(bookmark.model);
    syncPoseInputs();
    applyPoseToMesh();
    restoreCamera(bookmark.camera);
}

function readStoredBookmarks() {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw === null || raw.trim() === '') return { items: [], invalid: false };
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return { items: [], invalid: true };
        const unique = new Map();
        let invalid = false;
        for (const entry of parsed) {
            const result = validateBookmarkPayload(entry);
            if (!result.ok) {
                invalid = true;
                continue;
            }
            const key = result.value.name.toLowerCase();
            if (unique.has(key)) invalid = true;
            unique.set(key, result.value);
        }
        return { items: [...unique.values()], invalid };
    } catch (error) {
        return { items: [], invalid: true };
    }
}

function writeBookmarks(next) {
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        return true;
    } catch (error) {
        setStatus(`Could not update bookmark storage: ${error.message}`, 'error');
        return false;
    }
}

function bookmarkIndex(name) {
    const key = name.toLowerCase();
    return bookmarks.findIndex((bookmark) => bookmark.name.toLowerCase() === key);
}

function findSelectedBookmark() {
    if (!selectedName) return null;
    const index = bookmarkIndex(selectedName);
    return index === -1 ? null : bookmarks[index];
}

function renderBookmarkOptions() {
    ui.bookmarkSelect.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Select a bookmark…';
    ui.bookmarkSelect.append(placeholder);
    for (const bookmark of bookmarks) {
        const option = document.createElement('option');
        option.value = bookmark.name;
        option.textContent = bookmark.name;
        ui.bookmarkSelect.append(option);
    }
    ui.bookmarkSelect.value = bookmarkIndex(selectedName) === -1 ? '' : selectedName;
    if (ui.bookmarkSelect.value === '') selectedName = '';
    ui.bookmarkCount.textContent = `${bookmarks.length} saved ${bookmarks.length === 1 ? 'bookmark' : 'bookmarks'}`;
}

function captureCameraState() {
    return {
        position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        target: { x: controls.target.x, y: controls.target.y, z: controls.target.z }
    };
}

function captureBookmark(name) {
    return validateBookmarkPayload({
        version: BOOKMARK_VERSION,
        name,
        model: clonePose(currentPose),
        camera: captureCameraState()
    });
}

function commitBookmarks(next, name, message) {
    if (!writeBookmarks(next)) return false;
    bookmarks = next;
    selectedName = name;
    renderBookmarkOptions();
    const bookmark = findSelectedBookmark();
    if (bookmark) applyBookmark(bookmark);
    setStatus(message, 'success');
    return true;
}

function saveCurrentBookmark() {
    const name = ui.bookmarkName.value.trim();
    if (!name) {
        setStatus('Enter a bookmark name before saving.', 'error');
        return;
    }
    if (name.length > NAME_MAX_LENGTH) {
        setStatus(`Bookmark names must be at most ${NAME_MAX_LENGTH} characters.`, 'error');
        return;
    }
    const capture = captureBookmark(name);
    if (!capture.ok) {
        setStatus(`Cannot save: ${capture.error}`, 'error');
        return;
    }
    const index = bookmarkIndex(capture.value.name);
    if (index !== -1 && !window.confirm(`Overwrite existing bookmark "${bookmarks[index].name}"?`)) {
        setStatus('Overwrite cancelled; nothing changed.', '');
        return;
    }
    const next = bookmarks.slice();
    if (index === -1) next.push(capture.value);
    else next[index] = capture.value;
    ui.bookmarkName.value = capture.value.name;
    commitBookmarks(
        next,
        capture.value.name,
        index === -1 ? `Saved "${capture.value.name}".` : `Overwrote "${capture.value.name}".`
    );
}

function handleBookmarkSelection() {
    const name = ui.bookmarkSelect.value;
    if (!name) {
        selectedName = '';
        setStatus('No bookmark selected.', '');
        return;
    }
    selectedName = name;
    const bookmark = findSelectedBookmark();
    if (!bookmark) {
        setStatus('That bookmark is no longer available.', 'error');
        return;
    }
    applyBookmark(bookmark);
    setStatus(`Restored "${bookmark.name}" — pose and camera.`, 'success');
}

function applySelectedBookmark() {
    const bookmark = findSelectedBookmark();
    if (!bookmark) {
        setStatus('Select a bookmark to apply.', 'error');
        return;
    }
    applyBookmark(bookmark);
    setStatus(`Reapplied "${bookmark.name}" — exact saved pose and camera.`, 'success');
}

function deleteSelectedBookmark() {
    const bookmark = findSelectedBookmark();
    if (!bookmark) {
        setStatus('Select a bookmark to delete.', 'error');
        return;
    }
    if (!window.confirm(`Delete bookmark "${bookmark.name}"?`)) {
        setStatus('Deletion cancelled; nothing changed.', '');
        return;
    }
    const next = bookmarks.filter((item) => item.name.toLowerCase() !== bookmark.name.toLowerCase());
    if (!writeBookmarks(next)) return;
    bookmarks = next;
    selectedName = '';
    renderBookmarkOptions();
    setStatus(`Deleted "${bookmark.name}".`, 'success');
}

function exportSelectedBookmark() {
    const bookmark = findSelectedBookmark();
    if (!bookmark) {
        setStatus('Select a bookmark to export.', 'error');
        return;
    }
    ui.jsonText.value = JSON.stringify(bookmark, null, 2);
    setStatus(`Exported "${bookmark.name}" as v1 JSON.`, 'success');
}

function importFromJSON() {
    let parsed;
    try {
        parsed = JSON.parse(ui.jsonText.value);
    } catch (error) {
        setStatus(`Invalid JSON: ${error.message}`, 'error');
        return;
    }
    const result = validateBookmarkPayload(parsed);
    if (!result.ok) {
        setStatus(`Import rejected: ${result.error}`, 'error');
        return;
    }
    const bookmark = result.value;
    const index = bookmarkIndex(bookmark.name);
    if (index !== -1 && !window.confirm(`Overwrite existing bookmark "${bookmarks[index].name}"?`)) {
        setStatus('Import cancelled; nothing changed.', '');
        return;
    }
    const next = bookmarks.slice();
    if (index === -1) next.push(bookmark);
    else next[index] = bookmark;
    commitBookmarks(
        next,
        bookmark.name,
        index === -1 ? `Imported "${bookmark.name}".` : `Imported and overwrote "${bookmark.name}".`
    );
}

function createMaterial(vertShader, fragShader) {
    return new THREE.ShaderMaterial({
        vertexShader: vertShader,
        fragmentShader: fragShader,
        uniforms: {
            lightDirection: { value: new THREE.Vector3(1, 1, 1).normalize() },
            viewPosition: { value: camera.position },
            lightPosition: { value: new THREE.Vector4(0, 0, 1, 0) }
        }
    });
}

function createScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);
    camera = new THREE.PerspectiveCamera(
        CAMERA_FOV,
        window.innerWidth / Math.max(window.innerHeight, 1),
        0.1,
        1000
    );
    camera.position.set(BASELINE_CAMERA.position.x, BASELINE_CAMERA.position.y, BASELINE_CAMERA.position.z);
    camera.lookAt(BASELINE_CAMERA.target.x, BASELINE_CAMERA.target.y, BASELINE_CAMERA.target.z);
    scene.add(camera);

    directionalLight = new THREE.DirectionalLight(0xffffff, 1.0);
    directionalLight.position.set(0, 0, 1);
    scene.add(directionalLight);
    scene.add(new THREE.AmbientLight(0xffffff, 0.3));
}

function createEnvironment() {
    const faces = [
        'SantaMariaDeiMiracoli/posx.jpg',
        'SantaMariaDeiMiracoli/negx.jpg',
        'SantaMariaDeiMiracoli/posy.jpg',
        'SantaMariaDeiMiracoli/negy.jpg',
        'SantaMariaDeiMiracoli/posz.jpg',
        'SantaMariaDeiMiracoli/negz.jpg'
    ];
    scene.background = new THREE.CubeTextureLoader().load(
        faces.map((face) => new URL(face, import.meta.url).href)
    );
}

async function fetchLocalText(fileName) {
    const response = await fetch(new URL(fileName, import.meta.url));
    if (!response.ok) throw new Error(`${fileName}: HTTP ${response.status}`);
    return response.text();
}

async function loadSTLModel() {
    try {
        const [geometry, vertexShader, fragmentShader] = await Promise.all([
            new STLLoader().loadAsync(new URL('low_drogon-scaled.stl', import.meta.url).href),
            fetchLocalText('shader.vert'),
            fetchLocalText('shader.frag')
        ]);
        material = createMaterial(vertexShader, fragmentShader);
        modelMesh = new THREE.Mesh(geometry, material);
        modelMesh.name = 'SketchSphereModel';
        scene.add(modelMesh);
        applyPoseToMesh();
    } catch (error) {
        setStatus(`Could not load local model or shaders: ${error.message}`, 'error');
    }
}

function renderScene() {
    if (outlineEffect && scene && camera) outlineEffect.render(scene, camera);
}

function animate() {
    requestAnimationFrame(animate);
    if (material && directionalLight) {
        const lightDirection = directionalLight.position.clone().sub(camera.position).normalize();
        material.uniforms.lightDirection.value.copy(lightDirection);
    }
    controls.update();
    renderScene();
}

function onWindowResize() {
    const width = window.innerWidth;
    const height = Math.max(window.innerHeight, 1);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
}

function init() {
    collectUI();
    try {
        canvas = document.getElementById('canvas');
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(window.innerWidth, Math.max(window.innerHeight, 1), false);
        outlineEffect = new OutlineEffect(renderer, {
            defaultColor: [0, 0, 0],
            defaultAlpha: 0.8,
            defaultThickness: 0.01
        });
    } catch (error) {
        document.getElementById('canvas-holder').innerHTML =
            `<p class="webgl-error"><b>WebGL could not start:</b> ${error.message}</p>`;
        setStatus(`WebGL could not start: ${error.message}`, 'error');
        return;
    }

    createScene();
    createEnvironment();
    controls = new ArcballControls(camera, renderer.domElement);
    controls.target.set(BASELINE_CAMERA.target.x, BASELINE_CAMERA.target.y, BASELINE_CAMERA.target.z);
    controls.update();

    bindUI();
    syncPoseInputs();
    const stored = readStoredBookmarks();
    bookmarks = stored.items;
    renderBookmarkOptions();
    setStatus(
        stored.invalid ? 'Some stored bookmarks were invalid and were ignored.' : 'Ready · drag to orbit, scroll to zoom.',
        stored.invalid ? 'error' : ''
    );

    window.SketchSphere = {
        STORAGE_KEY,
        BASELINE_POSE: clonePose(BASELINE_POSE),
        BASELINE_CAMERA: cloneCameraState(BASELINE_CAMERA),
        validateBookmarkPayload,
        get pose() { return clonePose(currentPose); },
        get cameraState() { return captureCameraState(); },
        get bookmarks() { return bookmarks.map(cloneBookmark); },
        get selectedName() { return selectedName; },
        get mesh() { return modelMesh; },
        get material() { return material; },
        get outlineEffect() { return outlineEffect; },
        get controls() { return controls; },
        get scene() { return scene; },
        get camera() { return camera; }
    };
    window.sketchSphere = window.SketchSphere;

    loadSTLModel();
    animate();
}

export { STORAGE_KEY, BASELINE_POSE, BASELINE_CAMERA, LIMITS, validateBookmarkPayload };

if (typeof document !== 'undefined') init();
