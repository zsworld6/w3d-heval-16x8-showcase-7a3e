// Lien du modèle: https://www.thingiverse.com/thing:3084466
// Lien du skybox: https://www.humus.name/index.php?page=Cubemap&item=SantaMariaDeiMiracoli

"use strict";
import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';

const STORAGE_KEY = 'sketchsphere.pose-review.v1';
const BOOKMARK_VERSION = 1;

const BASELINE_MODEL_POSE = Object.freeze({
    position: Object.freeze({ x: 0, y: -1, z: 0 }),
    rotationDeg: Object.freeze({ x: -90, y: 0, z: 0 }),
    scale: 0.04
});

const BOUNDS = Object.freeze({
    position: Object.freeze({ min: -50, max: 50 }),
    rotationDeg: Object.freeze({ min: -360, max: 360 }),
    scale: Object.freeze({ min: 0.001, max: 10 }),
    cameraComponent: Object.freeze({ min: -1000, max: 1000 }),
    cameraDistance: Object.freeze({ min: 0.01, max: 1000 }),
    nameMaxLength: 80
});

const ASSET_BASE = new URL('./source/', import.meta.url);
const STL_URL = new URL('low_drogon-scaled.stl', ASSET_BASE).href;
const VERT_SHADER_URL = new URL('shader.vert', ASSET_BASE).href;
const FRAG_SHADER_URL = new URL('shader.frag', ASSET_BASE).href;
const SKYBOX_URLS = [
    'posx.jpg', 'negx.jpg',
    'posy.jpg', 'negy.jpg',
    'posz.jpg', 'negz.jpg'
].map((file) => new URL(`SantaMariaDeiMiracoli/${file}`, ASSET_BASE).href);

let scene, camera, renderer, canvas;
let directionalLight;
let controls;
let material;
let outlineEffect;
let modelMesh = null;

let currentPose = cloneModelPose(BASELINE_MODEL_POSE);
let bookmarks = Object.create(null);
let selectedBookmarkName = null;

let posInputs = {};
let rotInputs = {};
let scaleInput;
let nameInput;
let bookmarkSelect;
let jsonTextarea;
let statusEl;
let errorEl;
let poseFeedbackEl;

function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
}

function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanNumber(value) {
    return value === 0 ? 0 : value;
}

function cleanDegFromRad(rad) {
    return cleanNumber(Math.round(THREE.MathUtils.radToDeg(rad) * 1e9) / 1e9);
}

function cloneVec3(value) {
    return { x: cleanNumber(value.x), y: cleanNumber(value.y), z: cleanNumber(value.z) };
}

function cloneModelPose(pose) {
    return {
        position: { x: pose.position.x, y: pose.position.y, z: pose.position.z },
        rotationDeg: { x: pose.rotationDeg.x, y: pose.rotationDeg.y, z: pose.rotationDeg.z },
        scale: pose.scale
    };
}

function findKeyIssues(obj, expectedKeys, label) {
    const keys = Object.keys(obj);
    const missing = expectedKeys.filter((key) => !keys.includes(key));
    const extra = keys.filter((key) => !expectedKeys.includes(key));
    const parts = [];
    if (missing.length > 0) {
        parts.push(`missing field${missing.length > 1 ? 's' : ''} ${missing.map((key) => label ? `${label}.${key}` : key).join(', ')}`);
    }
    if (extra.length > 0) {
        parts.push(`extra field${extra.length > 1 ? 's' : ''} ${extra.map((key) => label ? `${label}.${key}` : key).join(', ')}`);
    }
    if (parts.length === 0) {
        return null;
    }
    return `Invalid structure: ${parts.join('; ')}.`;
}

function validateVector3(value, bounds, path) {
    let rawComponents;
    if (Array.isArray(value)) {
        if (value.length !== 3) {
            return { ok: false, error: `${path} must have exactly 3 values (x, y, z).` };
        }
        rawComponents = [value[0], value[1], value[2]];
    } else if (isPlainObject(value)) {
        const keyError = findKeyIssues(value, ['x', 'y', 'z'], path);
        if (keyError) {
            return { ok: false, error: keyError };
        }
        rawComponents = [value.x, value.y, value.z];
    } else {
        return { ok: false, error: `${path} must be an object with numeric x, y, z fields.` };
    }

    const axes = ['x', 'y', 'z'];
    const result = {};
    for (let i = 0; i < 3; i += 1) {
        const axis = axes[i];
        const component = rawComponents[i];
        if (typeof component !== 'number' || !Number.isFinite(component)) {
            return { ok: false, error: `${path}.${axis} must be a finite number.` };
        }
        if (component < bounds.min || component > bounds.max) {
            return { ok: false, error: `${path}.${axis} is out of bounds [${bounds.min}, ${bounds.max}] (received ${component}).` };
        }
        result[axis] = cleanNumber(component);
    }
    return { ok: true, value: result };
}

function validateModel(model) {
    if (!isPlainObject(model)) {
        return { ok: false, error: 'model must be an object with position, rotationDeg, and scale.' };
    }
    const keyError = findKeyIssues(model, ['position', 'rotationDeg', 'scale'], 'model');
    if (keyError) {
        return { ok: false, error: keyError };
    }

    const position = validateVector3(model.position, BOUNDS.position, 'model.position');
    if (!position.ok) return position;

    const rotationDeg = validateVector3(model.rotationDeg, BOUNDS.rotationDeg, 'model.rotationDeg');
    if (!rotationDeg.ok) return rotationDeg;

    const scale = model.scale;
    if (typeof scale !== 'number' || !Number.isFinite(scale)) {
        return { ok: false, error: 'model.scale must be a finite number.' };
    }
    if (scale < BOUNDS.scale.min || scale > BOUNDS.scale.max) {
        return { ok: false, error: `model.scale is out of bounds [${BOUNDS.scale.min}, ${BOUNDS.scale.max}] (received ${scale}; scale must be positive).` };
    }

    return {
        ok: true,
        value: {
            position: position.value,
            rotationDeg: rotationDeg.value,
            scale: cleanNumber(scale)
        }
    };
}

function validateCamera(cam) {
    if (!isPlainObject(cam)) {
        return { ok: false, error: 'camera must be an object with position and target.' };
    }
    const keyError = findKeyIssues(cam, ['position', 'target'], 'camera');
    if (keyError) {
        return { ok: false, error: keyError };
    }

    const position = validateVector3(cam.position, BOUNDS.cameraComponent, 'camera.position');
    if (!position.ok) return position;

    const target = validateVector3(cam.target, BOUNDS.cameraComponent, 'camera.target');
    if (!target.ok) return target;

    const dx = position.value.x - target.value.x;
    const dy = position.value.y - target.value.y;
    const dz = position.value.z - target.value.z;
    const distance = Math.hypot(dx, dy, dz);

    if (!(distance >= BOUNDS.cameraDistance.min)) {
        return { ok: false, error: `Degenerate camera pose: camera position and target coincide (distance must be at least ${BOUNDS.cameraDistance.min}).` };
    }
    if (distance > BOUNDS.cameraDistance.max) {
        return { ok: false, error: `Camera position and target distance ${distance} exceeds maximum bound ${BOUNDS.cameraDistance.max}.` };
    }

    return {
        ok: true,
        value: {
            position: position.value,
            target: target.value
        }
    };
}

function validateBookmarkPayload(payload) {
    if (!isPlainObject(payload)) {
        return { ok: false, error: 'Invalid bookmark JSON: expected a JSON object at the top level.' };
    }

    const keyError = findKeyIssues(payload, ['version', 'name', 'model', 'camera'], '');
    if (keyError) {
        return { ok: false, error: keyError };
    }

    if (payload.version !== BOOKMARK_VERSION) {
        return { ok: false, error: `Unsupported or invalid version: expected ${BOOKMARK_VERSION}.` };
    }

    if (typeof payload.name !== 'string') {
        return { ok: false, error: 'Invalid bookmark name: name must be a string.' };
    }
    const name = payload.name.trim();
    if (name.length === 0) {
        return { ok: false, error: 'Invalid bookmark name: name must not be empty.' };
    }
    if (name.length > BOUNDS.nameMaxLength) {
        return { ok: false, error: `Invalid bookmark name: name must be at most ${BOUNDS.nameMaxLength} characters.` };
    }

    const model = validateModel(payload.model);
    if (!model.ok) return model;

    const cam = validateCamera(payload.camera);
    if (!cam.ok) return cam;

    return {
        ok: true,
        value: {
            version: BOOKMARK_VERSION,
            name,
            model: model.value,
            camera: cam.value
        }
    };
}

function validateBookmarkJsonText(text) {
    if (typeof text !== 'string' || text.trim().length === 0) {
        return { ok: false, error: 'Invalid JSON: input is empty. Paste a bookmark JSON object.' };
    }
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch (err) {
        return { ok: false, error: `Invalid JSON: ${err && err.message ? err.message : 'unable to parse text'}.` };
    }
    return validateBookmarkPayload(parsed);
}

function buildExportObject(entry) {
    return {
        version: BOOKMARK_VERSION,
        name: entry.name,
        model: {
            position: cloneVec3(entry.model.position),
            rotationDeg: cloneVec3(entry.model.rotationDeg),
            scale: entry.model.scale
        },
        camera: {
            position: cloneVec3(entry.camera.position),
            target: cloneVec3(entry.camera.target)
        }
    };
}

function normalizeStoredBookmarks(parsed) {
    const result = Object.create(null);
    if (parsed === null || typeof parsed !== 'object') {
        return result;
    }

    let collection = parsed;
    let isMap = true;

    if (Array.isArray(parsed)) {
        collection = parsed;
        isMap = false;
    } else if (isPlainObject(parsed) && hasOwn(parsed, 'bookmarks') && (Array.isArray(parsed.bookmarks) || isPlainObject(parsed.bookmarks))) {
        collection = parsed.bookmarks;
        isMap = !Array.isArray(parsed.bookmarks);
    }

    const candidates = [];
    if (isMap) {
        for (const key of Object.keys(collection)) {
            candidates.push([key, collection[key]]);
        }
    } else {
        for (const item of collection) {
            candidates.push([null, item]);
        }
    }

    for (const [key, item] of candidates) {
        if (!isPlainObject(item) || !item.model || !item.camera) continue;
        const candidateName = key !== null && String(key).trim().length > 0 ? String(key) : item.name;
        const payload = {
            version: hasOwn(item, 'version') ? item.version : BOOKMARK_VERSION,
            name: candidateName,
            model: item.model,
            camera: item.camera
        };
        const validated = validateBookmarkPayload(payload);
        if (validated.ok) {
            const entry = validated.value;
            Object.defineProperty(result, entry.name, {
                value: entry,
                writable: true,
                enumerable: true,
                configurable: true
            });
        }
    }
    return result;
}

function loadBookmarksFromStorage() {
    let raw = null;
    try {
        raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (err) {
        return Object.create(null);
    }
    if (!raw) {
        return Object.create(null);
    }
    try {
        return normalizeStoredBookmarks(JSON.parse(raw));
    } catch (err) {
        return Object.create(null);
    }
}

function persistBookmarks(nextMap) {
    const plainObject = Object.fromEntries(Object.entries(nextMap));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(plainObject));
}

function copyBookmarksMap(source) {
    return Object.fromEntries(Object.entries(source));
}

function showBookmarkStatus(message) {
    if (errorEl) {
        errorEl.textContent = '';
        errorEl.hidden = true;
    }
    if (statusEl) {
        statusEl.textContent = message;
        statusEl.hidden = false;
    }
}

function showBookmarkError(message) {
    if (statusEl) {
        statusEl.textContent = '';
        statusEl.hidden = true;
    }
    if (errorEl) {
        errorEl.textContent = message;
        errorEl.hidden = false;
    }
}

function hideBookmarkFeedback() {
    if (statusEl) {
        statusEl.textContent = '';
        statusEl.hidden = true;
    }
    if (errorEl) {
        errorEl.textContent = '';
        errorEl.hidden = true;
    }
}

function showPoseMessage(message, isError) {
    if (!poseFeedbackEl) return;
    poseFeedbackEl.textContent = message;
    poseFeedbackEl.classList.toggle('invalid', Boolean(isError));
    poseFeedbackEl.hidden = false;
}

function hidePoseMessage() {
    if (!poseFeedbackEl) return;
    poseFeedbackEl.textContent = '';
    poseFeedbackEl.classList.remove('invalid');
    poseFeedbackEl.hidden = true;
}

function applyPoseToMesh(mesh, pose) {
    mesh.position.set(pose.position.x, pose.position.y, pose.position.z);
    mesh.rotation.set(
        THREE.MathUtils.degToRad(pose.rotationDeg.x),
        THREE.MathUtils.degToRad(pose.rotationDeg.y),
        THREE.MathUtils.degToRad(pose.rotationDeg.z)
    );
    mesh.scale.set(pose.scale, pose.scale, pose.scale);
    mesh.updateMatrix();
}

function readModelPoseFromMesh(mesh) {
    return {
        position: {
            x: cleanNumber(mesh.position.x),
            y: cleanNumber(mesh.position.y),
            z: cleanNumber(mesh.position.z)
        },
        rotationDeg: {
            x: cleanDegFromRad(mesh.rotation.x),
            y: cleanDegFromRad(mesh.rotation.y),
            z: cleanDegFromRad(mesh.rotation.z)
        },
        scale: cleanNumber(mesh.scale.x)
    };
}

function syncPoseInputs(pose) {
    for (const axis of ['x', 'y', 'z']) {
        if (posInputs[axis]) {
            posInputs[axis].value = String(pose.position[axis]);
            posInputs[axis].removeAttribute('aria-invalid');
        }
        if (rotInputs[axis]) {
            rotInputs[axis].value = String(pose.rotationDeg[axis]);
            rotInputs[axis].removeAttribute('aria-invalid');
        }
    }
    if (scaleInput) {
        scaleInput.value = String(pose.scale);
        scaleInput.removeAttribute('aria-invalid');
    }
}

function renderBookmarkOptions(preferredSelection) {
    if (!bookmarkSelect) return;
    bookmarkSelect.replaceChildren();

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Choose…';
    bookmarkSelect.appendChild(placeholder);

    for (const name of Object.keys(bookmarks)) {
        const option = document.createElement('option');
        option.value = name;
        option.textContent = name;
        bookmarkSelect.appendChild(option);
    }

    if (preferredSelection && hasOwn(bookmarks, preferredSelection)) {
        bookmarkSelect.value = preferredSelection;
        selectedBookmarkName = preferredSelection;
    } else {
        bookmarkSelect.value = '';
        selectedBookmarkName = null;
    }
}

function getSelectedBookmarkName() {
    if (!bookmarkSelect) return null;
    const value = bookmarkSelect.value;
    if (value && hasOwn(bookmarks, value)) {
        selectedBookmarkName = value;
        return value;
    }
    return null;
}

function applyCameraPose(camPose) {
    if (!camera || !controls) return;

    if (controls._animationId !== undefined && controls._animationId !== -1) {
        window.cancelAnimationFrame(controls._animationId);
        controls._animationId = -1;
    }

    const tx = camPose.target.x;
    const ty = camPose.target.y;
    const tz = camPose.target.z;

    camera.position.set(camPose.position.x, camPose.position.y, camPose.position.z);
    camera.up.set(0, 1, 0);

    controls.target.set(tx, ty, tz);
    if (controls._gizmos) {
        controls._gizmos.position.set(tx, ty, tz);
        controls._gizmos.updateMatrix();
    }
    if (controls._currentTarget) {
        controls._currentTarget.copy(controls.target);
    }

    camera.lookAt(controls.target);
    camera.updateMatrix();
    camera.updateMatrixWorld(true);

    if (typeof controls.updateMatrixState === 'function') {
        controls.updateMatrixState();
    }
    if (typeof controls.calculateTbRadius === 'function') {
        controls._tbRadius = controls.calculateTbRadius(camera);
    }
    controls.update();

    controls.target.set(tx, ty, tz);
    if (controls._currentTarget) controls._currentTarget.copy(controls.target);
    if (controls._gizmos) {
        controls._gizmos.position.set(tx, ty, tz);
        controls._gizmos.updateMatrix();
    }
    if (typeof controls.updateMatrixState === 'function') {
        controls.updateMatrixState();
    }
}

function applyBookmarkByName(name) {
    if (!hasOwn(bookmarks, name)) return false;
    const entry = bookmarks[name];

    currentPose = cloneModelPose(entry.model);
    if (modelMesh) {
        applyPoseToMesh(modelMesh, currentPose);
    }
    syncPoseInputs(currentPose);
    hidePoseMessage();

    applyCameraPose(entry.camera);

    selectedBookmarkName = name;
    if (bookmarkSelect && bookmarkSelect.value !== name) {
        bookmarkSelect.value = name;
    }
    showBookmarkStatus('Bookmark restored.');
    return true;
}

function saveCurrentAsBookmark() {
    const name = nameInput.value.trim();
    if (name.length === 0) {
        nameInput.setAttribute('aria-invalid', 'true');
        showBookmarkError('Invalid bookmark name: name must not be empty.');
        return false;
    }
    if (name.length > BOUNDS.nameMaxLength) {
        nameInput.setAttribute('aria-invalid', 'true');
        showBookmarkError(`Invalid bookmark name: name must be at most ${BOUNDS.nameMaxLength} characters.`);
        return false;
    }
    nameInput.removeAttribute('aria-invalid');

    if (hasOwn(bookmarks, name)) {
        const overwrite = window.confirm(`A bookmark named "${name}" already exists. Overwrite it?`);
        if (!overwrite) {
            showBookmarkStatus('Cancelled — existing bookmark unchanged.');
            return false;
        }
    }

    const modelPose = modelMesh ? readModelPoseFromMesh(modelMesh) : cloneModelPose(currentPose);
    const targetSource = (controls && controls._gizmos) ? controls._gizmos.position : controls.target;
    const cameraPose = {
        position: cloneVec3(camera.position),
        target: cloneVec3(targetSource)
    };

    const candidate = {
        version: BOOKMARK_VERSION,
        name,
        model: modelPose,
        camera: cameraPose
    };
    const validated = validateBookmarkPayload(candidate);
    if (!validated.ok) {
        showBookmarkError(validated.error);
        return false;
    }

    currentPose = cloneModelPose(modelPose);
    const nextMap = copyBookmarksMap(bookmarks);
    Object.defineProperty(nextMap, name, {
        value: validated.value,
        writable: true,
        enumerable: true,
        configurable: true
    });

    try {
        persistBookmarks(nextMap);
    } catch (err) {
        showBookmarkError(`Could not write to local storage: ${err && err.message ? err.message : err}`);
        return false;
    }

    bookmarks = nextMap;
    renderBookmarkOptions(name);
    nameInput.value = name;
    showBookmarkStatus('Bookmark stored.');
    return true;
}

function applySelectedBookmark() {
    const name = getSelectedBookmarkName();
    if (!name) {
        showBookmarkStatus('Choose a bookmark first.');
        return false;
    }
    return applyBookmarkByName(name);
}

function deleteSelectedBookmark() {
    const name = getSelectedBookmarkName();
    if (!name || !hasOwn(bookmarks, name)) {
        showBookmarkStatus('Choose a bookmark first.');
        return false;
    }

    const confirmed = window.confirm(`Delete bookmark "${name}"?`);
    if (!confirmed) {
        showBookmarkStatus('Cancelled — bookmark kept.');
        return false;
    }

    const nextMap = copyBookmarksMap(bookmarks);
    delete nextMap[name];

    try {
        persistBookmarks(nextMap);
    } catch (err) {
        showBookmarkError(`Could not update local storage: ${err && err.message ? err.message : err}`);
        return false;
    }

    bookmarks = nextMap;
    renderBookmarkOptions(null);
    if (nameInput.value.trim() === name) {
        nameInput.value = '';
    }
    showBookmarkStatus('Bookmark removed.');
    return true;
}

function triggerJsonDownload(text, name) {
    try {
        const blob = new Blob([text], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        const safeName = name.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'bookmark';
        anchor.href = url;
        anchor.download = `${safeName}.json`;
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
        // Download is a convenience; the JSON is already available in the text area.
    }
}

function exportSelectedBookmark() {
    const name = getSelectedBookmarkName();
    if (!name || !hasOwn(bookmarks, name)) {
        showBookmarkStatus('Choose a bookmark first.');
        return null;
    }
    const text = JSON.stringify(buildExportObject(bookmarks[name]), null, 2);
    jsonTextarea.value = text;
    showBookmarkStatus('Bookmark JSON ready.');
    triggerJsonDownload(text, name);
    return text;
}

function importFromTextarea() {
    const validation = validateBookmarkJsonText(jsonTextarea.value);
    if (!validation.ok) {
        showBookmarkError(validation.error);
        return false;
    }

    const entry = validation.value;
    if (hasOwn(bookmarks, entry.name)) {
        const overwrite = window.confirm(`A bookmark named "${entry.name}" already exists. Overwrite it?`);
        if (!overwrite) {
            showBookmarkStatus('Cancelled — nothing changed.');
            return false;
        }
    }

    const nextMap = copyBookmarksMap(bookmarks);
    Object.defineProperty(nextMap, entry.name, {
        value: entry,
        writable: true,
        enumerable: true,
        configurable: true
    });

    try {
        persistBookmarks(nextMap);
    } catch (err) {
        showBookmarkError(`Could not write to local storage: ${err && err.message ? err.message : err}`);
        return false;
    }

    bookmarks = nextMap;
    renderBookmarkOptions(entry.name);
    nameInput.value = entry.name;
    applyBookmarkByName(entry.name);
    showBookmarkStatus('Bookmark loaded.');
    return true;
}

function resetPoseToBaseline() {
    currentPose = cloneModelPose(BASELINE_MODEL_POSE);
    if (modelMesh) {
        applyPoseToMesh(modelMesh, currentPose);
    }
    syncPoseInputs(currentPose);
    showPoseMessage('Baseline startup pose restored.', false);
}

function handlePoseInputEdit(input, kind, axis, bounds) {
    const raw = input.value;
    const value = raw.trim() === '' ? NaN : Number(raw);
    const label = axis ? `${kind === 'position' ? 'Position' : 'Rotation'} ${axis.toUpperCase()}` : 'Uniform Scale';

    if (!Number.isFinite(value) || value < bounds.min || value > bounds.max) {
        input.setAttribute('aria-invalid', 'true');
        showPoseMessage(`${label} must be a finite number between ${bounds.min} and ${bounds.max}.`, true);
        return false;
    }

    input.removeAttribute('aria-invalid');

    if (kind === 'position') {
        currentPose.position[axis] = value;
        if (modelMesh) {
            modelMesh.position[axis] = value;
            modelMesh.updateMatrix();
        }
    } else if (kind === 'rotationDeg') {
        currentPose.rotationDeg[axis] = value;
        if (modelMesh) {
            modelMesh.rotation[axis] = THREE.MathUtils.degToRad(value);
            modelMesh.updateMatrix();
        }
    } else {
        currentPose.scale = value;
        if (modelMesh) {
            modelMesh.scale.set(value, value, value);
            modelMesh.updateMatrix();
        }
    }

    const anyInvalid = Object.values(posInputs).some((el) => el.getAttribute('aria-invalid') === 'true')
        || Object.values(rotInputs).some((el) => el.getAttribute('aria-invalid') === 'true')
        || (scaleInput && scaleInput.getAttribute('aria-invalid') === 'true');
    if (!anyInvalid) {
        hidePoseMessage();
    }
    return true;
}

function setupUiControls() {
    posInputs = {
        x: document.getElementById('pos-x'),
        y: document.getElementById('pos-y'),
        z: document.getElementById('pos-z')
    };
    rotInputs = {
        x: document.getElementById('rot-x'),
        y: document.getElementById('rot-y'),
        z: document.getElementById('rot-z')
    };
    scaleInput = document.getElementById('scale');
    nameInput = document.getElementById('bookmark-name');
    bookmarkSelect = document.getElementById('bookmark-select');
    jsonTextarea = document.getElementById('bookmark-json');
    statusEl = document.getElementById('bookmark-status');
    errorEl = document.getElementById('bookmark-error');
    poseFeedbackEl = document.getElementById('pose-feedback');

    for (const axis of ['x', 'y', 'z']) {
        for (const evt of ['input', 'change']) {
            posInputs[axis].addEventListener(evt, () => handlePoseInputEdit(posInputs[axis], 'position', axis, BOUNDS.position));
            rotInputs[axis].addEventListener(evt, () => handlePoseInputEdit(rotInputs[axis], 'rotationDeg', axis, BOUNDS.rotationDeg));
        }
    }
    for (const evt of ['input', 'change']) {
        scaleInput.addEventListener(evt, () => handlePoseInputEdit(scaleInput, 'scale', null, BOUNDS.scale));
    }

    document.getElementById('reset-pose').addEventListener('click', resetPoseToBaseline);

    document.getElementById('save-bookmark').addEventListener('click', saveCurrentAsBookmark);
    document.getElementById('apply-bookmark').addEventListener('click', applySelectedBookmark);
    document.getElementById('delete-bookmark').addEventListener('click', deleteSelectedBookmark);
    document.getElementById('export-bookmark').addEventListener('click', exportSelectedBookmark);
    document.getElementById('import-bookmark').addEventListener('click', importFromTextarea);

    nameInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            saveCurrentAsBookmark();
        }
    });
    nameInput.addEventListener('input', () => {
        if (nameInput.getAttribute('aria-invalid') === 'true' && nameInput.value.trim().length > 0) {
            nameInput.removeAttribute('aria-invalid');
        }
    });

    bookmarkSelect.addEventListener('change', () => {
        const value = bookmarkSelect.value;
        if (value && hasOwn(bookmarks, value)) {
            applyBookmarkByName(value);
            nameInput.value = value;
        } else {
            selectedBookmarkName = null;
        }
    });

    const handleOptionPointer = (event) => {
        const target = event.target;
        if (target && target.tagName === 'OPTION' && target.value && hasOwn(bookmarks, target.value)) {
            bookmarkSelect.value = target.value;
            selectedBookmarkName = target.value;
            applyBookmarkByName(target.value);
            nameInput.value = target.value;
        }
    };
    bookmarkSelect.addEventListener('click', handleOptionPointer);
    bookmarkSelect.addEventListener('pointerup', handleOptionPointer);

    bookmarkSelect.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            applySelectedBookmark();
        }
    });

    const toggleButton = document.getElementById('toggle-panel');
    const panel = document.getElementById('review-panel');
    toggleButton.addEventListener('click', () => {
        const collapsed = panel.classList.toggle('collapsed');
        toggleButton.setAttribute('aria-expanded', String(!collapsed));
        toggleButton.textContent = collapsed ? '+' : '−';
    });

    renderBookmarkOptions(null);
    syncPoseInputs(currentPose);
}

function handleResize() {
    if (!renderer || !camera || !canvas) return;
    const holder = document.getElementById('canvas-holder');
    const width = holder ? holder.clientWidth : window.innerWidth;
    const height = holder ? holder.clientHeight : window.innerHeight;
    if (width <= 0 || height <= 0) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
}

function loadFile(filePath) {
    return fetch(filePath).then((response) => {
        if (!response.ok) {
            throw new Error(`Failed to load ${filePath}: HTTP ${response.status}`);
        }
        return response.text();
    });
}

function createScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);

    camera = new THREE.PerspectiveCamera(75, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
    camera.position.set(0, 0, 5);
    camera.lookAt(0, 0, 0);

    directionalLight = new THREE.DirectionalLight(0xffffff, 1.0);
    directionalLight.position.set(0, 0, 1);
    camera.add(directionalLight);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
    scene.add(ambientLight);

    scene.add(camera);
}

function createEnvironment() {
    const loader = new THREE.CubeTextureLoader();
    const textureCube = loader.load(SKYBOX_URLS);
    scene.background = textureCube;
}

function createMaterial(vertShader, fragShader) {
    const x = 0, y = 0, z = 1, w = 0.0;
    const uniforms = {
        lightDirection: { value: new THREE.Vector3(1, 1, 1).normalize() },
        viewPosition: { value: camera.position },
        lightPosition: { type: 'v4', value: new THREE.Vector4(x, y, z, w) }
    };

    return new THREE.ShaderMaterial({
        vertexShader: vertShader,
        fragmentShader: fragShader,
        uniforms: uniforms
    });
}

function animate() {
    requestAnimationFrame(animate);

    if (controls) {
        controls.update();
        if (controls._gizmos && !controls.target.equals(controls._gizmos.position)) {
            controls.target.copy(controls._gizmos.position);
            if (controls._currentTarget) {
                controls._currentTarget.copy(controls._gizmos.position);
            }
        }
    }

    scene.add(camera);

    if (material && material.uniforms && material.uniforms.lightDirection) {
        const lightDirection = directionalLight.position.clone().sub(camera.position).normalize();
        material.uniforms.lightDirection.value = lightDirection;
    }

    outlineEffect.render(scene, camera);
}

function loadSTLModel() {
    const loader = new STLLoader();

    return Promise.all([
        new Promise((resolve, reject) => {
            loader.load(STL_URL, resolve, undefined, reject);
        }),
        loadFile(VERT_SHADER_URL),
        loadFile(FRAG_SHADER_URL)
    ]).then(([geometry, vertexShaderSource, fragmentShaderSource]) => {
        material = createMaterial(vertexShaderSource, fragmentShaderSource);
        modelMesh = new THREE.Mesh(geometry, material);
        modelMesh.name = 'model';

        applyPoseToMesh(modelMesh, currentPose);
        scene.add(modelMesh);

        window.model = modelMesh;
        window.mesh = modelMesh;
        return modelMesh;
    }).catch((err) => {
        console.error('Failed to load SketchSphere model or shaders:', err);
        showPoseMessage('Could not load local model assets.', true);
        throw err;
    });
}

function exposeApi() {
    window.scene = scene;
    window.camera = camera;
    window.renderer = renderer;
    window.controls = controls;
    window.outlineEffect = outlineEffect;

    window.sketchSphere = {
        STORAGE_KEY,
        get scene() { return scene; },
        get camera() { return camera; },
        get renderer() { return renderer; },
        get controls() { return controls; },
        get model() { return modelMesh; },
        get mesh() { return modelMesh; },
        get bookmarks() { return Object.fromEntries(Object.entries(bookmarks).map(([k, v]) => [k, buildExportObject(v)])); },
        getBaselinePose: () => cloneModelPose(BASELINE_MODEL_POSE),
        getPose: () => (modelMesh ? readModelPoseFromMesh(modelMesh) : cloneModelPose(currentPose)),
        resetPose: resetPoseToBaseline,
        saveBookmark: (name) => {
            nameInput.value = name;
            return saveCurrentAsBookmark();
        },
        selectBookmark: (name) => applyBookmarkByName(name),
        applySelectedBookmark,
        deleteSelectedBookmark,
        exportSelectedBookmark,
        importJson: (text) => {
            jsonTextarea.value = text;
            return importFromTextarea();
        }
    };
}

function init() {
    try {
        canvas = document.getElementById('canvas');
        renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
        renderer.setSize(canvas.clientWidth, canvas.clientHeight);

        outlineEffect = new OutlineEffect(renderer, {
            defaultColor: new THREE.Color(0x000000),
            defaultAlpha: 0.8,
            defaultThickness: 0.01
        });
    } catch (e) {
        document.getElementById('canvas-holder').innerHTML = '<p><b>Sorry, an error occurred:<br>' + e + '</b></p>';
        return;
    }

    setupUiControls();
    bookmarks = loadBookmarksFromStorage();
    renderBookmarkOptions(null);

    createScene();
    createEnvironment();
    handleResize();

    controls = new ArcballControls(camera, renderer.domElement);
    controls.update();
    exposeApi();

    window.addEventListener('resize', handleResize, false);
    loadSTLModel();

    animate();
}

init();
