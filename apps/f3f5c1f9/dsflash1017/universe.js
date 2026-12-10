"use strict";

import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';

const STORAGE_KEY = 'sketchsphere.pose-review.v1';
const STORAGE_VERSION = 1;
const BOOKMARK_NAME_LIMIT = 80;

const MODEL_POSITION_LIMIT = 1000;
const ROTATION_LIMIT = 3600;
const SCALE_MIN = 0.001;
const SCALE_MAX = 1000;
const CAMERA_COORDINATE_LIMIT = 10000;
const MIN_CAMERA_DISTANCE = 0.01;
const MAX_CAMERA_DISTANCE = 30000;

const BASELINE_POSE = deepFreeze({
    position: { x: 0, y: -1, z: 0 },
    rotationDeg: { x: -90, y: 0, z: 0 },
    scale: 0.04
});

const BASELINE_CAMERA = deepFreeze({
    position: { x: 0, y: 0, z: 5 },
    target: { x: 0, y: 0, z: 0 }
});

let scene;
let camera;
let renderer;
let canvas;
let directionalLight;
let controls;
let material;
let outlineEffect;
let modelMesh = null;
let poseState = clonePose(BASELINE_POSE);
let bookmarks = [];
let selectedBookmarkName = null;
let pendingConfirmation = null;

const elements = {};
const worldLightPosition = new THREE.Vector3();

class ValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = 'ValidationError';
    }
}

function deepFreeze(value) {
    if (value && typeof value === 'object') {
        Object.freeze(value);
        Object.values(value).forEach(deepFreeze);
    }
    return value;
}

function clonePose(pose) {
    return {
        position: { x: pose.position.x, y: pose.position.y, z: pose.position.z },
        rotationDeg: { x: pose.rotationDeg.x, y: pose.rotationDeg.y, z: pose.rotationDeg.z },
        scale: pose.scale
    };
}

function cloneCamera(cameraPose) {
    return {
        position: {
            x: cameraPose.position.x,
            y: cameraPose.position.y,
            z: cameraPose.position.z
        },
        target: {
            x: cameraPose.target.x,
            y: cameraPose.target.y,
            z: cameraPose.target.z
        }
    };
}

function cloneBookmark(bookmark) {
    return {
        version: STORAGE_VERSION,
        name: bookmark.name,
        model: clonePose(bookmark.model),
        camera: cloneCamera(bookmark.camera)
    };
}

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assertPlainObject(value, label) {
    if (!isPlainObject(value)) {
        throw new ValidationError(`${label} must be a JSON object.`);
    }
}

function assertExactKeys(value, expectedKeys, label) {
    assertPlainObject(value, label);

    const actualKeys = Object.keys(value);
    const missingKeys = expectedKeys.filter((key) => !actualKeys.includes(key));
    const extraKeys = actualKeys.filter((key) => !expectedKeys.includes(key));

    if (missingKeys.length > 0) {
        throw new ValidationError(
            `${label} is missing required field${missingKeys.length > 1 ? 's' : ''}: ${missingKeys.join(', ')}.`
        );
    }

    if (extraKeys.length > 0) {
        throw new ValidationError(
            `${label} contains unexpected field${extraKeys.length > 1 ? 's' : ''}: ${extraKeys.join(', ')}.`
        );
    }
}

function assertFiniteNumber(value, label) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new ValidationError(`${label} must be a finite number.`);
    }
    return value;
}

function assertInRange(value, min, max, label) {
    assertFiniteNumber(value, label);
    if (value < min || value > max) {
        throw new ValidationError(`${label} must be between ${min} and ${max}.`);
    }
    return value;
}

function validateVector(value, label, limit) {
    assertExactKeys(value, ['x', 'y', 'z'], label);
    return {
        x: assertInRange(value.x, -limit, limit, `${label}.x`),
        y: assertInRange(value.y, -limit, limit, `${label}.y`),
        z: assertInRange(value.z, -limit, limit, `${label}.z`)
    };
}

function validatePose(value, label = 'model') {
    assertExactKeys(value, ['position', 'rotationDeg', 'scale'], label);
    return {
        position: validateVector(value.position, `${label}.position`, MODEL_POSITION_LIMIT),
        rotationDeg: validateVector(value.rotationDeg, `${label}.rotationDeg`, ROTATION_LIMIT),
        scale: assertInRange(value.scale, SCALE_MIN, SCALE_MAX, `${label}.scale`)
    };
}

function validateCamera(value, label = 'camera') {
    assertExactKeys(value, ['position', 'target'], label);

    const position = validateVector(value.position, `${label}.position`, CAMERA_COORDINATE_LIMIT);
    const target = validateVector(value.target, `${label}.target`, CAMERA_COORDINATE_LIMIT);
    const distance = Math.hypot(
        position.x - target.x,
        position.y - target.y,
        position.z - target.z
    );

    if (!Number.isFinite(distance)) {
        throw new ValidationError('Camera position and target produce a non-finite distance.');
    }

    if (distance < MIN_CAMERA_DISTANCE) {
        throw new ValidationError(
            `Camera position and target must be at least ${MIN_CAMERA_DISTANCE} apart (they currently coincide).`
        );
    }

    if (distance > MAX_CAMERA_DISTANCE) {
        throw new ValidationError(
            `Camera position and target must be no more than ${MAX_CAMERA_DISTANCE} apart.`
        );
    }

    return { position, target };
}

function validateBookmarkName(value, label = 'name') {
    if (typeof value !== 'string') {
        throw new ValidationError(`${label} must be a string.`);
    }

    const name = value.trim();
    if (!name) {
        throw new ValidationError(`${label} must not be empty or only whitespace.`);
    }

    if (name.length > BOOKMARK_NAME_LIMIT) {
        throw new ValidationError(`${label} must be ${BOOKMARK_NAME_LIMIT} characters or fewer.`);
    }

    return name;
}

function validateBookmarkDocument(value) {
    assertExactKeys(value, ['version', 'name', 'model', 'camera'], 'Import');

    if (value.version !== STORAGE_VERSION) {
        throw new ValidationError(`version must be ${STORAGE_VERSION}.`);
    }

    return {
        version: STORAGE_VERSION,
        name: validateBookmarkName(value.name),
        model: validatePose(value.model),
        camera: validateCamera(value.camera)
    };
}

function loadText(url) {
    return fetch(url).then((response) => {
        if (!response.ok) {
            throw new Error(`Could not load ${url} (${response.status}).`);
        }
        return response.text();
    });
}

function createScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);

    camera = new THREE.PerspectiveCamera(
        75,
        canvas.clientWidth / Math.max(canvas.clientHeight, 1),
        0.1,
        1000
    );
    camera.position.set(
        BASELINE_CAMERA.position.x,
        BASELINE_CAMERA.position.y,
        BASELINE_CAMERA.position.z
    );
    camera.lookAt(
        BASELINE_CAMERA.target.x,
        BASELINE_CAMERA.target.y,
        BASELINE_CAMERA.target.z
    );

    directionalLight = new THREE.DirectionalLight(0xffffff, 1.0);
    directionalLight.position.set(0, 0, 1);
    camera.add(directionalLight);
    scene.add(camera);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
    scene.add(ambientLight);
}

function createEnvironment() {
    const loader = new THREE.CubeTextureLoader();
    const textureCube = loader.load([
        'SantaMariaDeiMiracoli/posx.jpg',
        'SantaMariaDeiMiracoli/negx.jpg',
        'SantaMariaDeiMiracoli/posy.jpg',
        'SantaMariaDeiMiracoli/negy.jpg',
        'SantaMariaDeiMiracoli/posz.jpg',
        'SantaMariaDeiMiracoli/negz.jpg'
    ]);

    scene.background = textureCube;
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

function applyPoseToMesh() {
    if (!modelMesh) {
        return;
    }

    modelMesh.position.set(
        poseState.position.x,
        poseState.position.y,
        poseState.position.z
    );
    modelMesh.rotation.set(
        THREE.MathUtils.degToRad(poseState.rotationDeg.x),
        THREE.MathUtils.degToRad(poseState.rotationDeg.y),
        THREE.MathUtils.degToRad(poseState.rotationDeg.z),
        'XYZ'
    );
    modelMesh.scale.setScalar(poseState.scale);
    modelMesh.updateMatrix();
}

function setPose(nextPose, shouldSyncInputs = true) {
    const validatedPose = validatePose(nextPose);
    poseState = clonePose(validatedPose);
    applyPoseToMesh();

    if (shouldSyncInputs) {
        syncPoseInputs();
    }
}

function snapshotCamera() {
    if (!camera || !controls) {
        throw new Error('The camera is not ready yet.');
    }

    return {
        position: {
            x: camera.position.x,
            y: camera.position.y,
            z: camera.position.z
        },
        target: {
            x: controls.target.x,
            y: controls.target.y,
            z: controls.target.z
        }
    };
}

function applyCameraPose(nextCamera) {
    if (!camera || !controls) {
        throw new Error('The camera is not ready yet.');
    }

    const validatedCamera = validateCamera(nextCamera);

    camera.up.set(0, 1, 0);
    camera.position.set(
        validatedCamera.position.x,
        validatedCamera.position.y,
        validatedCamera.position.z
    );
    controls.target.set(
        validatedCamera.target.x,
        validatedCamera.target.y,
        validatedCamera.target.z
    );

    controls.setCamera(camera);
    controls._currentTarget.copy(controls.target);
    controls.update();
    camera.lookAt(controls.target);
}

function formatPoseValue(value) {
    return String(Object.is(value, -0) ? 0 : value);
}

function syncPoseInputs() {
    if (!elements.poseInputs) {
        return;
    }

    for (const input of elements.poseInputs) {
        const group = input.dataset.poseGroup;
        const axis = input.dataset.poseAxis;

        if (group === 'scale') {
            input.value = formatPoseValue(poseState.scale);
        } else {
            input.value = formatPoseValue(poseState[group][axis]);
        }
    }
}

function clearInvalidInputs() {
    if (!elements.poseInputs) {
        return;
    }

    for (const input of elements.poseInputs) {
        input.removeAttribute('aria-invalid');
        input.classList.remove('is-invalid');
    }
}

function showFeedback(message, kind = 'info') {
    if (!elements.feedback) {
        return;
    }

    elements.feedback.textContent = message;
    elements.feedback.className = `feedback is-${kind}`;
    elements.feedback.hidden = false;
}

function clearFeedback() {
    if (!elements.feedback) {
        return;
    }

    elements.feedback.textContent = '';
    elements.feedback.hidden = true;
    elements.feedback.className = 'feedback';
}

function showError(errorOrMessage) {
    const message = errorOrMessage instanceof Error ? errorOrMessage.message : String(errorOrMessage);
    showFeedback(message, 'error');
}

function handlePoseInput(input) {
    const group = input.dataset.poseGroup;
    const axis = input.dataset.poseAxis;
    const rawValue = input.value.trim();

    clearInvalidInputs();

    if (rawValue === '') {
        input.setAttribute('aria-invalid', 'true');
        input.classList.add('is-invalid');
        showError('Pose values cannot be empty.');
        return;
    }

    const value = Number(rawValue);
    if (!Number.isFinite(value)) {
        input.setAttribute('aria-invalid', 'true');
        input.classList.add('is-invalid');
        showError(`${group === 'scale' ? 'Scale' : 'Rotation or position'} must be a finite number.`);
        return;
    }

    const candidate = clonePose(poseState);
    if (group === 'scale') {
        candidate.scale = value;
    } else {
        candidate[group][axis] = value;
    }

    try {
        setPose(candidate, false);
        clearInvalidInputs();
        clearFeedback();
        showFeedback(
            group === 'scale' ? 'Scale updated.' : 'Model pose updated.',
            'success'
        );
    } catch (error) {
        input.setAttribute('aria-invalid', 'true');
        input.classList.add('is-invalid');
        showError(error);
    }
}

function readStoredBookmarks() {
    let raw;
    try {
        raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
        showError('Bookmarks cannot be read because localStorage is unavailable.');
        return [];
    }

    if (!raw) {
        return [];
    }

    try {
        const stored = JSON.parse(raw);
        if (!isPlainObject(stored) || stored.version !== STORAGE_VERSION || !Array.isArray(stored.bookmarks)) {
            throw new ValidationError('The saved bookmark data has an unsupported format.');
        }

        const names = new Set();
        const validBookmarks = [];

        for (const entry of stored.bookmarks) {
            try {
                const validatedEntry = validateBookmarkDocument(entry);
                if (!names.has(validatedEntry.name)) {
                    names.add(validatedEntry.name);
                    validBookmarks.push(validatedEntry);
                }
            } catch (error) {
                console.warn('Skipping an invalid stored bookmark.', error);
            }
        }

        if (validBookmarks.length !== stored.bookmarks.length) {
            showFeedback('Some invalid saved bookmarks were ignored.', 'info');
        }

        return validBookmarks;
    } catch (error) {
        showError(`Saved bookmarks could not be read: ${error.message}`);
        return [];
    }
}

function persistBookmarks(nextBookmarks) {
    const payload = {
        version: STORAGE_VERSION,
        bookmarks: nextBookmarks.map(cloneBookmark)
    };

    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (error) {
        throw new Error('The bookmark could not be saved to localStorage.');
    }
}

function commitBookmarks(nextBookmarks) {
    const previousBookmarks = bookmarks;
    bookmarks = nextBookmarks;

    try {
        persistBookmarks(nextBookmarks);
    } catch (error) {
        bookmarks = previousBookmarks;
        throw error;
    }
}

function findBookmark(name) {
    return bookmarks.find((bookmark) => bookmark.name === name) || null;
}

function refreshBookmarkSelect(preferredSelection = selectedBookmarkName) {
    if (!elements.bookmarkSelect) {
        return;
    }

    elements.bookmarkSelect.replaceChildren();

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = bookmarks.length > 0 ? 'Select a bookmark…' : 'No bookmarks saved';
    elements.bookmarkSelect.appendChild(placeholder);

    for (const bookmark of bookmarks) {
        const option = document.createElement('option');
        option.value = bookmark.name;
        option.textContent = bookmark.name;
        elements.bookmarkSelect.appendChild(option);
    }

    if (preferredSelection && findBookmark(preferredSelection)) {
        selectedBookmarkName = preferredSelection;
        elements.bookmarkSelect.value = preferredSelection;
    } else {
        selectedBookmarkName = null;
        elements.bookmarkSelect.value = '';
    }

    updateBookmarkActions();
}

function updateBookmarkActions() {
    const hasSelection = Boolean(selectedBookmarkName && findBookmark(selectedBookmarkName));
    elements.applyBookmarkButton.disabled = !hasSelection;
    elements.deleteBookmarkButton.disabled = !hasSelection;
    elements.exportBookmarkButton.disabled = !hasSelection;
}

function applyBookmark(name) {
    const bookmark = findBookmark(name);
    if (!bookmark) {
        throw new ValidationError(`No bookmark named “${name}” exists.`);
    }

    setPose(bookmark.model);
    applyCameraPose(bookmark.camera);
    selectedBookmarkName = bookmark.name;
    refreshBookmarkSelect(bookmark.name);
    showFeedback(`Restored “${bookmark.name}”.`, 'success');
}

function saveBookmark() {
    let name;
    try {
        name = validateBookmarkName(elements.bookmarkName.value);
        if (!name) {
            throw new ValidationError('Bookmark name must not be empty or only whitespace.');
        }
        validateCamera(snapshotCamera());
    } catch (error) {
        showError(error);
        return;
    }

    const bookmark = {
        version: STORAGE_VERSION,
        name,
        model: clonePose(poseState),
        camera: validateCamera(snapshotCamera())
    };

    const commit = () => {
        const existingIndex = bookmarks.findIndex((entry) => entry.name === name);
        const nextBookmarks = bookmarks.map(cloneBookmark);

        if (existingIndex >= 0) {
            nextBookmarks[existingIndex] = bookmark;
        } else {
            nextBookmarks.push(bookmark);
        }

        try {
            commitBookmarks(nextBookmarks);
            selectedBookmarkName = name;
            refreshBookmarkSelect(name);
            elements.bookmarkName.value = name;
            clearFeedback();
            showFeedback(
                existingIndex >= 0 ? `Overwrote “${name}”.` : `Saved “${name}”.`,
                'success'
            );
        } catch (error) {
            showError(error);
        }
    };

    if (findBookmark(name)) {
        askForConfirmation({
            title: 'Overwrite bookmark?',
            message: `A bookmark named “${name}” already exists. Replace its saved pose and camera?`,
            confirmLabel: 'Overwrite',
            confirmKind: 'primary',
            onConfirm: commit
        });
    } else {
        commit();
    }
}

function deleteSelectedBookmark() {
    const bookmark = selectedBookmarkName ? findBookmark(selectedBookmarkName) : null;
    if (!bookmark) {
        showError('Select a bookmark to delete first.');
        return;
    }

    askForConfirmation({
        title: 'Delete bookmark?',
        message: `Delete “${bookmark.name}”? The saved pose and camera will be removed permanently.`,
        confirmLabel: 'Delete',
        confirmKind: 'danger',
        onConfirm: () => {
            const nextBookmarks = bookmarks
                .filter((entry) => entry.name !== bookmark.name)
                .map(cloneBookmark);

            try {
                commitBookmarks(nextBookmarks);
                selectedBookmarkName = null;
                refreshBookmarkSelect(null);
                elements.bookmarkName.value = '';
                clearFeedback();
                showFeedback(`Deleted “${bookmark.name}”.`, 'success');
            } catch (error) {
                showError(error);
            }
        }
    });
}

function serializeBookmark(bookmark) {
    return JSON.stringify(
        {
            version: STORAGE_VERSION,
            name: bookmark.name,
            model: clonePose(bookmark.model),
            camera: cloneCamera(bookmark.camera)
        },
        null,
        2
    );
}

function exportSelectedBookmark() {
    const bookmark = selectedBookmarkName ? findBookmark(selectedBookmarkName) : null;
    if (!bookmark) {
        showError('Select a bookmark to export first.');
        return;
    }

    clearFeedback();

    try {
        const json = serializeBookmark(bookmark);
        elements.importJson.value = json;
        const blob = new Blob([`${json}\n`], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const safeName = bookmark.name.replace(/[^a-z0-9._-]+/gi, '-').replace(/^-+|-+$/g, '') || 'bookmark';
        link.href = url;
        link.download = `${safeName}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        showFeedback(`Exported “${bookmark.name}” and placed its JSON in the import box.`, 'success');
    } catch (error) {
        showError(`Export failed: ${error.message}`);
    }
}

function importBookmarkJson() {
    const pastedJson = elements.importJson.value;

    if (!pastedJson.trim()) {
        showError('Paste bookmark JSON before importing.');
        return;
    }

    let parsed;
    try {
        parsed = JSON.parse(pastedJson);
    } catch (error) {
        showError(`Malformed JSON: ${error.message}`);
        return;
    }

    let bookmark;
    try {
        bookmark = validateBookmarkDocument(parsed);
    } catch (error) {
        showError(error);
        return;
    }

    const commit = () => {
        const nextBookmarks = bookmarks
            .filter((entry) => entry.name !== bookmark.name)
            .map(cloneBookmark);
        nextBookmarks.push(bookmark);

        try {
            commitBookmarks(nextBookmarks);
            elements.bookmarkName.value = bookmark.name;
            selectedBookmarkName = bookmark.name;
            refreshBookmarkSelect(bookmark.name);
            applyBookmark(bookmark.name);
            showFeedback(`Imported and restored “${bookmark.name}”.`, 'success');
        } catch (error) {
            showError(`Import failed: ${error.message}`);
        }
    };

    if (findBookmark(bookmark.name)) {
        askForConfirmation({
            title: 'Overwrite bookmark?',
            message: `A bookmark named “${bookmark.name}” already exists. Replace it with the imported pose and camera?`,
            confirmLabel: 'Overwrite',
            confirmKind: 'primary',
            onConfirm: commit
        });
    } else {
        commit();
    }
}

function askForConfirmation({ title, message, confirmLabel, confirmKind, onConfirm }) {
    pendingConfirmation = { onConfirm };
    elements.confirmTitle.textContent = title;
    elements.confirmMessage.textContent = message;
    elements.confirmAccept.textContent = confirmLabel;
    elements.confirmAccept.className = confirmKind === 'danger' ? 'button danger solid' : 'button primary solid';
    elements.confirmBackdrop.hidden = false;
    elements.confirmAccept.focus();
}

function closeConfirmation(confirmed) {
    const pending = pendingConfirmation;
    pendingConfirmation = null;
    elements.confirmBackdrop.hidden = true;

    if (confirmed && pending) {
        pending.onConfirm();
    } else {
        elements.confirmCancel.focus();
    }
}

function resetPose() {
    try {
        setPose(BASELINE_POSE);
        clearInvalidInputs();
        clearFeedback();
        showFeedback('Model pose reset to the startup baseline. Camera and bookmarks were unchanged.', 'success');
    } catch (error) {
        showError(error);
    }
}

function setPanelCollapsed(collapsed) {
    elements.posePanel.classList.toggle('is-collapsed', collapsed);
    elements.panelBody.hidden = collapsed;
    elements.panelToggle.setAttribute('aria-expanded', String(!collapsed));
    elements.panelToggle.textContent = collapsed ? 'Expand' : 'Collapse';
}

function cacheElements() {
    elements.posePanel = document.getElementById('pose-panel');
    elements.panelBody = document.getElementById('panel-body');
    elements.panelToggle = document.getElementById('panel-toggle');
    elements.feedback = document.getElementById('feedback');
    elements.poseInputs = Array.from(document.querySelectorAll('[data-pose-group]'));
    elements.resetPoseButton = document.getElementById('reset-pose');
    elements.bookmarkName = document.getElementById('bookmark-name');
    elements.saveBookmarkButton = document.getElementById('save-bookmark');
    elements.bookmarkSelect = document.getElementById('bookmark-select');
    elements.applyBookmarkButton = document.getElementById('apply-bookmark');
    elements.deleteBookmarkButton = document.getElementById('delete-bookmark');
    elements.exportBookmarkButton = document.getElementById('export-bookmark');
    elements.importJson = document.getElementById('bookmark-json');
    elements.importBookmarkButton = document.getElementById('import-bookmark');
    elements.clearJsonButton = document.getElementById('clear-json');
    elements.confirmBackdrop = document.getElementById('confirm-backdrop');
    elements.confirmTitle = document.getElementById('confirm-title');
    elements.confirmMessage = document.getElementById('confirm-message');
    elements.confirmAccept = document.getElementById('confirm-accept');
    elements.confirmCancel = document.getElementById('confirm-cancel');
    elements.modelStatus = document.getElementById('model-status');
}

function bindInterface() {
    for (const input of elements.poseInputs) {
        input.addEventListener('input', () => handlePoseInput(input));
        input.addEventListener('blur', () => {
            syncPoseInputs();
        });
    }

    elements.resetPoseButton.addEventListener('click', resetPose);
    elements.saveBookmarkButton.addEventListener('click', saveBookmark);
    elements.bookmarkName.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            saveBookmark();
        }
    });

    elements.bookmarkSelect.addEventListener('change', () => {
        const name = elements.bookmarkSelect.value;
        if (!name) {
            selectedBookmarkName = null;
            updateBookmarkActions();
            return;
        }

        try {
            applyBookmark(name);
            clearFeedback();
            showFeedback(`Restored “${name}”.`, 'success');
        } catch (error) {
            showError(error);
        }
    });

    elements.applyBookmarkButton.addEventListener('click', () => {
        if (!selectedBookmarkName) {
            showError('Select a bookmark to apply first.');
            return;
        }

        try {
            applyBookmark(selectedBookmarkName);
        } catch (error) {
            showError(error);
        }
    });

    elements.deleteBookmarkButton.addEventListener('click', deleteSelectedBookmark);
    elements.exportBookmarkButton.addEventListener('click', exportSelectedBookmark);
    elements.importBookmarkButton.addEventListener('click', importBookmarkJson);
    elements.clearJsonButton.addEventListener('click', () => {
        elements.importJson.value = '';
        elements.importJson.focus();
        clearFeedback();
    });

    elements.panelToggle.addEventListener('click', () => {
        setPanelCollapsed(!elements.posePanel.classList.contains('is-collapsed'));
    });

    elements.confirmAccept.addEventListener('click', () => closeConfirmation(true));
    elements.confirmCancel.addEventListener('click', () => closeConfirmation(false));
    elements.confirmBackdrop.addEventListener('click', (event) => {
        if (event.target === elements.confirmBackdrop) {
            closeConfirmation(false);
        }
    });

    window.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !elements.confirmBackdrop.hidden) {
            closeConfirmation(false);
        }
    });
}

function resizeRenderer() {
    if (!renderer || !canvas) {
        return;
    }

    const width = Math.max(canvas.clientWidth, 1);
    const height = Math.max(canvas.clientHeight, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);

    if (camera) {
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }
}

function animate() {
    requestAnimationFrame(animate);

    if (controls) {
        controls.update();
    }

    if (material && material.uniforms && material.uniforms.lightDirection && camera) {
        directionalLight.getWorldPosition(worldLightPosition);
        material.uniforms.lightDirection.value
            .copy(worldLightPosition)
            .sub(camera.position)
            .normalize();
    }

    if (outlineEffect) {
        outlineEffect.render(scene, camera);
    }
}

async function loadSTLModel() {
    const loader = new STLLoader();

    const geometry = await new Promise((resolve, reject) => {
        loader.load('low_drogon-scaled.stl', resolve, undefined, reject);
    });

    const [vertexShaderSource, fragmentShaderSource] = await Promise.all([
        loadText('./shader.vert'),
        loadText('./shader.frag')
    ]);

    material = createMaterial(vertexShaderSource, fragmentShaderSource);
    modelMesh = new THREE.Mesh(geometry, material);
    applyPoseToMesh();
    scene.add(modelMesh);

    elements.modelStatus.textContent = 'Model loaded';
    elements.modelStatus.classList.add('is-ready');
    showFeedback('Model ready. Drag the canvas to orbit and scroll to zoom.', 'success');
}

function initializeInterface() {
    bookmarks = readStoredBookmarks();
    refreshBookmarkSelect(null);
    syncPoseInputs();
    bindInterface();
    setPanelCollapsed(false);
}

function init() {
    try {
        canvas = document.getElementById('canvas');
        cacheElements();
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);

        outlineEffect = new OutlineEffect(renderer, {
            defaultColor: new THREE.Color(0x000000),
            defaultAlpha: 0.8,
            defaultThickness: 0.01
        });
    } catch (error) {
        const holder = document.getElementById('canvas-holder');
        if (holder) {
            holder.innerHTML = '<p class="fatal-error"><b>Sorry, an error occurred:<br></b></p>';
            holder.querySelector('.fatal-error b').append(String(error));
        }
        return;
    }

    createScene();
    createEnvironment();
    controls = new ArcballControls(camera, renderer.domElement);
    controls.minDistance = MIN_CAMERA_DISTANCE;
    controls.maxDistance = MAX_CAMERA_DISTANCE;
    controls.setCamera(camera);

    initializeInterface();
    resizeRenderer();

    window.addEventListener('resize', resizeRenderer, false);
    if ('ResizeObserver' in window) {
        new ResizeObserver(resizeRenderer).observe(document.getElementById('canvas-holder'));
    }

    loadSTLModel().catch((error) => {
        elements.modelStatus.textContent = 'Model failed to load';
        elements.modelStatus.classList.add('is-error');
        showError(`The STL model could not be prepared: ${error.message}`);
    });

    animate();
}

window.SketchSpherePoseReview = {
    storageKey: STORAGE_KEY,
    baselinePose: clonePose(BASELINE_POSE),
    baselineCamera: cloneCamera(BASELINE_CAMERA),
    getPose: () => clonePose(poseState),
    getCamera: () => (camera && controls ? cloneCamera(snapshotCamera()) : null),
    getBookmarks: () => bookmarks.map(cloneBookmark),
    getSelectedBookmark: () => (selectedBookmarkName ? cloneBookmark(findBookmark(selectedBookmarkName)) : null),
    getModelMesh: () => modelMesh,
    applyBookmark,
    resetPose
};

init();
