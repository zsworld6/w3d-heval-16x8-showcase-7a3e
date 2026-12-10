// Model: https://www.thingiverse.com/thing:3084466
// Skybox: https://www.humus.name/index.php?page=Cubemap&item=SantaMariaDeiMiracoli
"use strict";

import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';

/* ------------------------------------------------------------------ *
 * Baseline state
 * ------------------------------------------------------------------ */

const BASELINE_POSE = Object.freeze({
    position: Object.freeze({ x: 0, y: -1, z: 0 }),
    rotationDeg: Object.freeze({ x: -90, y: 0, z: 0 }),
    scale: 0.04
});

const BASELINE_CAMERA = Object.freeze({
    position: Object.freeze({ x: 0, y: 0, z: 5 }),
    target: Object.freeze({ x: 0, y: 0, z: 0 })
});

const POSE_LIMITS = Object.freeze({
    position: Object.freeze({ min: -50, max: 50 }),
    rotationDeg: Object.freeze({ min: -36000, max: 36000 }),
    scale: Object.freeze({ min: 0.001, max: 100 })
});

const CAMERA_LIMIT = 1000;
const CAMERA_MIN_DISTANCE = 0.05;
const STORAGE_KEY = 'sketchsphere.pose-review.v1';
const EXPORT_VERSION = 1;
const VECTOR_KEYS = ['x', 'y', 'z'];
const BOOKMARK_KEYS = ['version', 'name', 'model', 'camera'];
const POSE_KEYS = ['position', 'rotationDeg', 'scale'];
const CAMERA_KEYS = ['position', 'target'];

/* ------------------------------------------------------------------ *
 * DOM
 * ------------------------------------------------------------------ */

const dom = {
    canvas: document.getElementById('canvas'),
    panel: document.getElementById('pose-panel'),
    collapse: document.getElementById('collapse-panel'),
    status: document.getElementById('status'),
    position: {
        x: document.getElementById('position-x'),
        y: document.getElementById('position-y'),
        z: document.getElementById('position-z')
    },
    rotation: {
        x: document.getElementById('rotation-x'),
        y: document.getElementById('rotation-y'),
        z: document.getElementById('rotation-z')
    },
    scale: document.getElementById('scale'),
    resetPose: document.getElementById('reset-pose'),
    bookmarkName: document.getElementById('bookmark-name'),
    bookmarkSelect: document.getElementById('bookmark-select'),
    saveBookmark: document.getElementById('save-bookmark'),
    applyBookmark: document.getElementById('apply-bookmark'),
    deleteBookmark: document.getElementById('delete-bookmark'),
    exportBookmark: document.getElementById('export-bookmark'),
    jsonInput: document.getElementById('json-input'),
    importBookmark: document.getElementById('import-bookmark')
};

/* ------------------------------------------------------------------ *
 * Module state
 * ------------------------------------------------------------------ */

let scene;
let camera;
let renderer;
let controls;
let directionalLight;
let material;
let outlineEffect;
let model = null;

let bookmarks = [];
let selectedBookmarkName = '';
let poseInputsSyncing = false;
let statusTimer = 0;
let webglFailed = false;

/* ------------------------------------------------------------------ *
 * Generic helpers
 * ------------------------------------------------------------------ */

function loadText(filePath) {
    const request = new XMLHttpRequest();
    request.open('GET', filePath, false);
    request.send();
    if (request.status !== 200) {
        throw new Error('Could not load ' + filePath);
    }
    return request.responseText;
}

function isPlainObject(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

function hasOwn(value, key) {
    return Object.prototype.hasOwnProperty.call(value, key);
}

function assertExactKeys(value, keys, label) {
    keys.forEach((key) => {
        if (!hasOwn(value, key)) {
            throw new Error(`${label} is missing "${key}".`);
        }
    });
    const extraKeys = Object.keys(value).filter((key) => !keys.includes(key));
    if (extraKeys.length > 0) {
        throw new Error(`${label} contains an unexpected field "${extraKeys[0]}".`);
    }
}

function assertFiniteNumber(value, label) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`${label} must be a finite number.`);
    }
}

function roundForStorage(value) {
    const rounded = Number(value.toFixed(9));
    return Object.is(rounded, -0) ? 0 : rounded;
}

function showStatus(message, tone = 'info', timeout = 0) {
    window.clearTimeout(statusTimer);
    dom.status.textContent = message;
    dom.status.dataset.tone = tone;
    if (timeout > 0) {
        statusTimer = window.setTimeout(() => {
            if (dom.status.textContent === message) {
                dom.status.textContent = '';
                delete dom.status.dataset.tone;
            }
        }, timeout);
    }
}

function clearStatus() {
    window.clearTimeout(statusTimer);
    dom.status.textContent = '';
    delete dom.status.dataset.tone;
}

/* ------------------------------------------------------------------ *
 * Validation
 * ------------------------------------------------------------------ */

function validateVector(vector, label) {
    if (!isPlainObject(vector)) {
        throw new Error(`${label} must be an object.`);
    }
    assertExactKeys(vector, VECTOR_KEYS, label);
    VECTOR_KEYS.forEach((axis) => assertFiniteNumber(vector[axis], `${label}.${axis}`));
}

function validatePose(pose) {
    if (!isPlainObject(pose)) {
        throw new Error('model must be an object.');
    }
    assertExactKeys(pose, POSE_KEYS, 'model');

    validateVector(pose.position, 'model.position');
    validateVector(pose.rotationDeg, 'model.rotationDeg');
    assertFiniteNumber(pose.scale, 'model.scale');

    VECTOR_KEYS.forEach((axis) => {
        const value = pose.position[axis];
        if (value < POSE_LIMITS.position.min || value > POSE_LIMITS.position.max) {
            throw new Error(
                `model.position.${axis} must be between ${POSE_LIMITS.position.min} and ${POSE_LIMITS.position.max}.`
            );
        }
    });

    VECTOR_KEYS.forEach((axis) => {
        const value = pose.rotationDeg[axis];
        if (value < POSE_LIMITS.rotationDeg.min || value > POSE_LIMITS.rotationDeg.max) {
            throw new Error(
                `model.rotationDeg.${axis} must be between ${POSE_LIMITS.rotationDeg.min} and ${POSE_LIMITS.rotationDeg.max}.`
            );
        }
    });

    if (pose.scale < POSE_LIMITS.scale.min || pose.scale > POSE_LIMITS.scale.max) {
        throw new Error(`model.scale must be between ${POSE_LIMITS.scale.min} and ${POSE_LIMITS.scale.max}.`);
    }
}

function validateCamera(cameraPose) {
    if (!isPlainObject(cameraPose)) {
        throw new Error('camera must be an object.');
    }
    assertExactKeys(cameraPose, CAMERA_KEYS, 'camera');

    validateVector(cameraPose.position, 'camera.position');
    validateVector(cameraPose.target, 'camera.target');

    ['position', 'target'].forEach((groupName) => {
        VECTOR_KEYS.forEach((axis) => {
            const value = cameraPose[groupName][axis];
            if (value < -CAMERA_LIMIT || value > CAMERA_LIMIT) {
                throw new Error(`camera.${groupName}.${axis} must be between -${CAMERA_LIMIT} and ${CAMERA_LIMIT}.`);
            }
        });
    });

    const deltaX = cameraPose.position.x - cameraPose.target.x;
    const deltaY = cameraPose.position.y - cameraPose.target.y;
    const deltaZ = cameraPose.position.z - cameraPose.target.z;
    if (Math.hypot(deltaX, deltaY, deltaZ) < CAMERA_MIN_DISTANCE) {
        throw new Error('Camera position must not coincide with its target.');
    }
}

function normalizeBookmark(value) {
    if (!isPlainObject(value)) {
        throw new Error('Bookmark JSON must be a single object.');
    }
    assertExactKeys(value, BOOKMARK_KEYS, 'Bookmark');

    if (value.version !== EXPORT_VERSION) {
        throw new Error(`Unsupported bookmark version. Expected ${EXPORT_VERSION}.`);
    }
    if (typeof value.name !== 'string' || value.name.trim().length === 0) {
        throw new Error('Bookmark name must be a non-empty string.');
    }

    validatePose(value.model);
    validateCamera(value.camera);

    return {
        version: EXPORT_VERSION,
        name: value.name.trim(),
        model: {
            position: {
                x: value.model.position.x,
                y: value.model.position.y,
                z: value.model.position.z
            },
            rotationDeg: {
                x: value.model.rotationDeg.x,
                y: value.model.rotationDeg.y,
                z: value.model.rotationDeg.z
            },
            scale: value.model.scale
        },
        camera: {
            position: {
                x: value.camera.position.x,
                y: value.camera.position.y,
                z: value.camera.position.z
            },
            target: {
                x: value.camera.target.x,
                y: value.camera.target.y,
                z: value.camera.target.z
            }
        }
    };
}

/* ------------------------------------------------------------------ *
 * Pose <-> mesh
 * ------------------------------------------------------------------ */

function applyPoseToMesh(pose) {
    if (!model) return;
    model.position.set(pose.position.x, pose.position.y, pose.position.z);
    model.rotation.set(
        THREE.MathUtils.degToRad(pose.rotationDeg.x),
        THREE.MathUtils.degToRad(pose.rotationDeg.y),
        THREE.MathUtils.degToRad(pose.rotationDeg.z),
        'XYZ'
    );
    model.scale.setScalar(pose.scale);
    model.updateMatrix();
    model.updateMatrixWorld();
}

function readPoseFromMesh() {
    return {
        position: {
            x: model.position.x,
            y: model.position.y,
            z: model.position.z
        },
        rotationDeg: {
            x: THREE.MathUtils.radToDeg(model.rotation.x),
            y: THREE.MathUtils.radToDeg(model.rotation.y),
            z: THREE.MathUtils.radToDeg(model.rotation.z)
        },
        scale: model.scale.x
    };
}

function clonePose(pose) {
    return {
        position: { x: pose.position.x, y: pose.position.y, z: pose.position.z },
        rotationDeg: { x: pose.rotationDeg.x, y: pose.rotationDeg.y, z: pose.rotationDeg.z },
        scale: pose.scale
    };
}

function roundPose(pose) {
    return {
        position: {
            x: roundForStorage(pose.position.x),
            y: roundForStorage(pose.position.y),
            z: roundForStorage(pose.position.z)
        },
        rotationDeg: {
            x: roundForStorage(pose.rotationDeg.x),
            y: roundForStorage(pose.rotationDeg.y),
            z: roundForStorage(pose.rotationDeg.z)
        },
        scale: roundForStorage(pose.scale)
    };
}

function setNumberInput(input, value) {
    const rounded = Math.abs(value) < 1e-9 ? 0 : Number(value.toFixed(6));
    input.value = Number.isFinite(rounded) ? String(rounded) : '';
    input.removeAttribute('aria-invalid');
}

function syncPoseInputs(pose) {
    poseInputsSyncing = true;
    try {
        VECTOR_KEYS.forEach((axis) => {
            setNumberInput(dom.position[axis], pose.position[axis]);
            setNumberInput(dom.rotation[axis], pose.rotationDeg[axis]);
        });
        setNumberInput(dom.scale, pose.scale);
    } finally {
        poseInputsSyncing = false;
    }
}

/* ------------------------------------------------------------------ *
 * Camera <-> ArcballControls
 * ------------------------------------------------------------------ */

function getOrbitTarget() {
    if (controls && controls._gizmos && controls._gizmos.position) {
        return controls._gizmos.position;
    }
    return controls.target;
}

function readCameraPose() {
    const target = getOrbitTarget();
    return {
        position: {
            x: roundForStorage(camera.position.x),
            y: roundForStorage(camera.position.y),
            z: roundForStorage(camera.position.z)
        },
        target: {
            x: roundForStorage(target.x),
            y: roundForStorage(target.y),
            z: roundForStorage(target.z)
        }
    };
}

function setCameraPose(cameraPose) {
    controls.target.set(cameraPose.target.x, cameraPose.target.y, cameraPose.target.z);

    camera.position.set(
        cameraPose.position.x,
        cameraPose.position.y,
        cameraPose.position.z
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(controls.target);
    camera.updateMatrix();

    controls.update();
    controls.updateMatrixState();
}

/* ------------------------------------------------------------------ *
 * Storage
 * ------------------------------------------------------------------ */

function loadBookmarks() {
    let raw;
    try {
        raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
        showStatus('Local storage is unavailable. Bookmarks can be used but not saved.', 'error', 6000);
        return [];
    }

    if (raw === null) return [];

    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch (error) {
        showStatus('Saved bookmarks could not be read and were ignored.', 'error', 6000);
        return [];
    }

    // Accept both a plain array and a { bookmarks: [...] } envelope so bookmarks
    // written by other versions of SketchSphere still load.
    let entries = parsed;
    if (isPlainObject(parsed) && Array.isArray(parsed.bookmarks)) {
        entries = parsed.bookmarks;
    }

    if (!Array.isArray(entries)) {
        showStatus('Saved bookmark data is invalid and was ignored.', 'error', 6000);
        return [];
    }

    const valid = [];
    const seenNames = new Set();
    entries.forEach((entry) => {
        try {
            const normalized = normalizeBookmark(entry);
            if (seenNames.has(normalized.name)) return;
            seenNames.add(normalized.name);
            valid.push(normalized);
        } catch (error) {
            // Ignore unusable entries so one bad record cannot break the viewer.
        }
    });
    return valid;
}

function persistBookmarks() {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bookmarks));
}

/* ------------------------------------------------------------------ *
 * Bookmark UI
 * ------------------------------------------------------------------ */

function refreshBookmarkList() {
    const previousName = selectedBookmarkName;
    dom.bookmarkSelect.innerHTML = '';

    if (bookmarks.length === 0) {
        const emptyOption = document.createElement('option');
        emptyOption.value = '';
        emptyOption.textContent = 'No bookmarks saved yet';
        dom.bookmarkSelect.appendChild(emptyOption);
        dom.bookmarkSelect.disabled = true;
        setSelectedBookmark('');
        return;
    }

    dom.bookmarkSelect.disabled = false;
    bookmarks.forEach((bookmark) => {
        const option = document.createElement('option');
        option.value = bookmark.name;
        option.textContent = bookmark.name;
        dom.bookmarkSelect.appendChild(option);
    });

    const stillExists = bookmarks.some((bookmark) => bookmark.name === previousName);
    setSelectedBookmark(stillExists ? previousName : bookmarks[0].name);
}

function setSelectedBookmark(name) {
    const bookmark = bookmarks.find((entry) => entry.name === name) || null;
    selectedBookmarkName = bookmark ? bookmark.name : '';
    dom.bookmarkSelect.value = selectedBookmarkName;

    const hasSelection = Boolean(bookmark);
    dom.applyBookmark.disabled = !hasSelection;
    dom.deleteBookmark.disabled = !hasSelection;
    dom.exportBookmark.disabled = !hasSelection;
}

function findSelectedBookmark() {
    return bookmarks.find((entry) => entry.name === selectedBookmarkName) || null;
}

function applyBookmark(bookmark) {
    if (!model || !camera || !controls) {
        showStatus('The model is still loading. Please try again in a moment.', 'error', 4000);
        return;
    }

    applyPoseToMesh(bookmark.model);
    syncPoseInputs(bookmark.model);
    setCameraPose(bookmark.camera);
    showStatus(`Applied "${bookmark.name}".`, 'success', 3200);
}

/* ------------------------------------------------------------------ *
 * Actions
 * ------------------------------------------------------------------ */

function handlePoseInput() {
    if (poseInputsSyncing || !model) return;

    const nextPose = clonePose(readPoseFromMesh());
    let allValid = true;

    const groups = { position: dom.position, rotationDeg: dom.rotation };
    Object.keys(groups).forEach((groupName) => {
        VECTOR_KEYS.forEach((axis) => {
            const input = groups[groupName][axis];
            const raw = input.value.trim();
            if (raw === '') {
                allValid = false;
                input.setAttribute('aria-invalid', 'true');
                return;
            }
            const value = Number(raw);
            if (!Number.isFinite(value)) {
                allValid = false;
                input.setAttribute('aria-invalid', 'true');
                return;
            }
            input.removeAttribute('aria-invalid');
            nextPose[groupName][axis] = value;
        });
    });

    const scaleRaw = dom.scale.value.trim();
    if (scaleRaw === '') {
        allValid = false;
        dom.scale.setAttribute('aria-invalid', 'true');
    } else {
        const scaleValue = Number(scaleRaw);
        if (!Number.isFinite(scaleValue)) {
            allValid = false;
            dom.scale.setAttribute('aria-invalid', 'true');
        } else {
            dom.scale.removeAttribute('aria-invalid');
            nextPose.scale = scaleValue;
        }
    }

    if (!allValid) return;

    const previousPose = readPoseFromMesh();
    try {
        validatePose(nextPose);
    } catch (error) {
        syncPoseInputs(previousPose);
        showStatus(error.message, 'error', 4500);
        return;
    }

    applyPoseToMesh(nextPose);
    syncPoseInputs(nextPose);
    clearStatus();
}

function saveBookmark() {
    if (!model) {
        showStatus('The model is still loading. Please try again in a moment.', 'error', 4000);
        return;
    }

    const name = dom.bookmarkName.value.trim();
    if (!name) {
        dom.bookmarkName.focus();
        showStatus('Enter a bookmark name before saving.', 'error', 4000);
        return;
    }

    const existingIndex = bookmarks.findIndex((bookmark) => bookmark.name === name);
    if (existingIndex !== -1) {
        const confirmed = window.confirm(
            `A bookmark named "${name}" already exists. Replace it with the current pose and camera?`
        );
        if (!confirmed) return;
    }

    const bookmark = {
        version: EXPORT_VERSION,
        name,
        model: roundPose(readPoseFromMesh()),
        camera: readCameraPose()
    };

    const backup = bookmarks.slice();
    if (existingIndex !== -1) {
        bookmarks[existingIndex] = bookmark;
    } else {
        bookmarks.push(bookmark);
    }

    try {
        persistBookmarks();
    } catch (error) {
        bookmarks = backup;
        showStatus('The bookmark could not be saved. Check that local storage is available.', 'error', 6000);
        return;
    }

    selectedBookmarkName = name;
    refreshBookmarkList();
    dom.bookmarkName.value = '';
    showStatus(`Saved "${name}" with the current pose and camera.`, 'success', 4000);
}

function deleteBookmark() {
    const bookmark = findSelectedBookmark();
    if (!bookmark) {
        showStatus('Select a bookmark to delete.', 'error', 4000);
        return;
    }

    const confirmed = window.confirm(`Delete bookmark "${bookmark.name}"? This cannot be undone.`);
    if (!confirmed) return;

    const backup = bookmarks.slice();
    bookmarks = bookmarks.filter((entry) => entry.name !== bookmark.name);

    try {
        persistBookmarks();
    } catch (error) {
        bookmarks = backup;
        showStatus('The bookmark could not be deleted. Check that local storage is available.', 'error', 6000);
        return;
    }

    refreshBookmarkList();
    showStatus(`Deleted "${bookmark.name}".`, 'success', 3200);
}

function exportBookmark() {
    const bookmark = findSelectedBookmark();
    if (!bookmark) {
        showStatus('Select a bookmark to export.', 'error', 4000);
        return;
    }

    dom.jsonInput.value = JSON.stringify(bookmark, null, 2);
    dom.jsonInput.focus();
    dom.jsonInput.select();
    showStatus(`Exported "${bookmark.name}" to the JSON field.`, 'success', 4000);
}

function importBookmark() {
    const raw = dom.jsonInput.value.trim();
    if (!raw) {
        showStatus('Paste bookmark JSON before importing.', 'error', 4000);
        return;
    }

    let imported;
    try {
        imported = normalizeBookmark(JSON.parse(raw));
    } catch (error) {
        const detail = error instanceof SyntaxError ? 'Invalid JSON syntax.' : error.message;
        showStatus(`Import failed: ${detail} Nothing was changed.`, 'error', 7000);
        return;
    }

    const existingIndex = bookmarks.findIndex((bookmark) => bookmark.name === imported.name);
    if (existingIndex !== -1) {
        const confirmed = window.confirm(
            `A bookmark named "${imported.name}" already exists. Replace it with the imported pose and camera?`
        );
        if (!confirmed) {
            showStatus('Import cancelled. Nothing was changed.', 'info', 3000);
            return;
        }
    }

    const backup = bookmarks.slice();
    if (existingIndex !== -1) {
        bookmarks[existingIndex] = imported;
    } else {
        bookmarks.push(imported);
    }

    try {
        persistBookmarks();
    } catch (error) {
        bookmarks = backup;
        showStatus('The imported bookmark could not be saved. Check that local storage is available.', 'error', 6000);
        return;
    }

    applyBookmark(imported);
    selectedBookmarkName = imported.name;
    refreshBookmarkList();
    dom.jsonInput.value = '';
    showStatus(`Imported and applied "${imported.name}".`, 'success', 4000);
}

function resetPose() {
    if (!model) {
        showStatus('The model is still loading. Please try again in a moment.', 'error', 4000);
        return;
    }

    applyPoseToMesh(BASELINE_POSE);
    syncPoseInputs(BASELINE_POSE);
    showStatus('Model pose reset to the startup baseline. Camera and bookmarks are unchanged.', 'success', 4200);
}

/* ------------------------------------------------------------------ *
 * Three.js scene
 * ------------------------------------------------------------------ */

function createScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);

    camera = new THREE.PerspectiveCamera(75, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 1000);
    camera.position.set(BASELINE_CAMERA.position.x, BASELINE_CAMERA.position.y, BASELINE_CAMERA.position.z);
    camera.lookAt(BASELINE_CAMERA.target.x, BASELINE_CAMERA.target.y, BASELINE_CAMERA.target.z);

    directionalLight = new THREE.DirectionalLight(0xffffff, 1.0);
    directionalLight.position.set(0, 0, 1);
    camera.add(directionalLight);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
    scene.add(ambientLight);
    scene.add(camera);
}

function createEnvironment() {
    const loader = new THREE.CubeTextureLoader();
    const textureCube = loader.load(
        [
            'SantaMariaDeiMiracoli/posx.jpg',
            'SantaMariaDeiMiracoli/negx.jpg',
            'SantaMariaDeiMiracoli/posy.jpg',
            'SantaMariaDeiMiracoli/negy.jpg',
            'SantaMariaDeiMiracoli/posz.jpg',
            'SantaMariaDeiMiracoli/negz.jpg'
        ],
        () => {
            scene.background = textureCube;
        }
    );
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

function resizeRenderer() {
    if (!renderer || !camera || webglFailed) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
}

function animate() {
    requestAnimationFrame(animate);

    if (webglFailed || !scene || !camera || !controls) return;

    if (material && material.uniforms && material.uniforms.lightDirection) {
        material.uniforms.lightDirection.value
            .copy(directionalLight.position)
            .sub(camera.position)
            .normalize();
    }

    controls.update();
    outlineEffect.render(scene, camera);
}

/**
 * Frame the freshly loaded model inside the part of the viewport that the
 * review panel does not cover. Runs once, so it never fights user camera moves.
 */
function frameInitialView() {
    if (!model || !controls) return;

    const boundingBox = new THREE.Box3().setFromObject(model);
    if (boundingBox.isEmpty()) return;

    const center = boundingBox.getCenter(new THREE.Vector3());
    const size = boundingBox.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z) * 0.5;

    const panelRect = dom.panel.getBoundingClientRect();
    const viewWidth = window.innerWidth;
    const viewHeight = window.innerHeight;
    const isBottomSheet = panelRect.top > viewHeight * 0.4;

    let centerX;
    let centerY;
    let availableWidth;
    let availableHeight;

    if (isBottomSheet) {
        centerX = viewWidth * 0.5;
        centerY = panelRect.top * 0.5;
        availableWidth = viewWidth;
        availableHeight = panelRect.top;
    } else {
        centerX = panelRect.left * 0.5;
        centerY = viewHeight * 0.5;
        availableWidth = panelRect.left;
        availableHeight = viewHeight;
    }

    const tanVertical = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
    const tanHorizontal = tanVertical * camera.aspect;
    const margin = 0.84;

    const distance = Math.max(
        radius / (tanHorizontal * (availableWidth / viewWidth) * margin),
        radius / (tanVertical * (availableHeight / viewHeight) * margin)
    ) + radius * 0.5;

    const ndcX = (centerX / viewWidth) * 2 - 1;
    const ndcY = 1 - (centerY / viewHeight) * 2;

    const target = new THREE.Vector3(
        center.x - ndcX * distance * tanHorizontal,
        center.y - ndcY * distance * tanVertical,
        center.z
    );

    setCameraPose({
        position: { x: target.x, y: target.y, z: target.z + distance },
        target: { x: target.x, y: target.y, z: target.z }
    });
}

function loadSTLModel() {
    const loader = new STLLoader();
    loader.load(
        'low_drogon-scaled.stl',
        (geometry) => {
            try {
                const vertexShaderSource = loadText('shader.vert');
                const fragmentShaderSource = loadText('shader.frag');
                material = createMaterial(vertexShaderSource, fragmentShaderSource);

                model = new THREE.Mesh(geometry, material);
                model.name = 'SketchSphereModel';
                applyPoseToMesh(BASELINE_POSE);
                scene.add(model);

                syncPoseInputs(BASELINE_POSE);
                frameInitialView();

                showStatus('Model ready. Drag to orbit, scroll to zoom, or edit the pose.', 'success', 5000);
            } catch (error) {
                showStatus('The model shaders could not be loaded. Pose review is unavailable.', 'error', 0);
            }
        },
        undefined,
        () => {
            showStatus('The STL model could not be loaded. Pose review is unavailable.', 'error', 0);
        }
    );
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

function init() {
    // Wire the review UI first so bookmark management still works if WebGL
    // cannot start (for example on a machine without GPU support).
    dom.collapse.addEventListener('click', () => {
        const collapsed = dom.panel.classList.toggle('is-collapsed');
        dom.collapse.setAttribute('aria-expanded', String(!collapsed));
        dom.collapse.setAttribute('aria-label', collapsed ? 'Expand pose panel' : 'Collapse pose panel');
    });

    window.addEventListener('resize', resizeRenderer);

    const poseInputs = [
        dom.position.x, dom.position.y, dom.position.z,
        dom.rotation.x, dom.rotation.y, dom.rotation.z,
        dom.scale
    ];
    poseInputs.forEach((input) => input.addEventListener('input', handlePoseInput));

    dom.resetPose.addEventListener('click', resetPose);
    dom.saveBookmark.addEventListener('click', saveBookmark);
    dom.bookmarkName.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            saveBookmark();
        }
    });
    dom.bookmarkSelect.addEventListener('change', () => {
        setSelectedBookmark(dom.bookmarkSelect.value);
        const bookmark = findSelectedBookmark();
        if (bookmark) applyBookmark(bookmark);
    });
    dom.applyBookmark.addEventListener('click', () => {
        const bookmark = findSelectedBookmark();
        if (bookmark) applyBookmark(bookmark);
    });
    dom.deleteBookmark.addEventListener('click', deleteBookmark);
    dom.exportBookmark.addEventListener('click', exportBookmark);
    dom.importBookmark.addEventListener('click', importBookmark);

    bookmarks = loadBookmarks();
    refreshBookmarkList();
    syncPoseInputs(BASELINE_POSE);

    try {
        renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true });
        outlineEffect = new OutlineEffect(renderer, {
            defaultColor: new THREE.Color(0x000000),
            defaultAlpha: 0.8,
            defaultThickness: 0.01
        });
    } catch (error) {
        webglFailed = true;
        document.getElementById('canvas-holder').innerHTML =
            '<p class="webgl-error"><b>WebGL is unavailable.</b><br>SketchSphere needs WebGL to display the pose review viewport.</p>';
        showStatus('The 3D viewport could not start. SketchSphere needs WebGL to display the model.', 'error', 0);
        return;
    }

    createScene();
    resizeRenderer();
    createEnvironment();
    loadSTLModel();
    controls = new ArcballControls(camera, renderer.domElement);
    animate();
}

init();
