import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ArcballControls } from 'three/addons/controls/ArcballControls.js';

const STORAGE_KEY = 'sketchsphere.pose-review.v1';
const BOOKMARK_VERSION = 1;

const LIMITS = Object.freeze({
    modelPosition: Object.freeze({ min: -100, max: 100 }),
    modelRotationDeg: Object.freeze({ min: -360, max: 360 }),
    modelScale: Object.freeze({ min: 0.001, max: 100 }),
    cameraCoordinate: Object.freeze({ min: -1000, max: 1000 }),
    cameraMinDistance: 0.01
});

const BASELINE_MODEL_POSE = Object.freeze({
    position: Object.freeze({ x: 0, y: -1, z: 0 }),
    rotationDeg: Object.freeze({ x: -90, y: 0, z: 0 }),
    scale: 0.04
});

const BASELINE_CAMERA_POSE = Object.freeze({
    position: Object.freeze({ x: 0, y: 0, z: 5 }),
    target: Object.freeze({ x: 0, y: 0, z: 0 })
});

const POSE_FIELDS = Object.freeze([
    { id: 'pose-pos-x', path: ['position', 'x'], label: 'Position X', min: LIMITS.modelPosition.min, max: LIMITS.modelPosition.max },
    { id: 'pose-pos-y', path: ['position', 'y'], label: 'Position Y', min: LIMITS.modelPosition.min, max: LIMITS.modelPosition.max },
    { id: 'pose-pos-z', path: ['position', 'z'], label: 'Position Z', min: LIMITS.modelPosition.min, max: LIMITS.modelPosition.max },
    { id: 'pose-rot-x', path: ['rotationDeg', 'x'], label: 'Rotation X', min: LIMITS.modelRotationDeg.min, max: LIMITS.modelRotationDeg.max },
    { id: 'pose-rot-y', path: ['rotationDeg', 'y'], label: 'Rotation Y', min: LIMITS.modelRotationDeg.min, max: LIMITS.modelRotationDeg.max },
    { id: 'pose-rot-z', path: ['rotationDeg', 'z'], label: 'Rotation Z', min: LIMITS.modelRotationDeg.min, max: LIMITS.modelRotationDeg.max },
    { id: 'pose-scale', path: ['scale'], label: 'Uniform scale', min: LIMITS.modelScale.min, max: LIMITS.modelScale.max }
]);

class BookmarkValidationError extends Error {}

let scene;
let camera;
let renderer;
let canvas;
let canvasHolder;
let directionalLight;
let controls;
let material;
let outlineEffect;
let mesh;

let currentModelPose = cloneModelPose(BASELINE_MODEL_POSE);
let bookmarks = [];
let selectedBookmarkName = null;
let lastCanvasWidth = 0;
let lastCanvasHeight = 0;

const dom = {};

function cloneVector(vector) {
    return { x: vector.x, y: vector.y, z: vector.z };
}

function cloneModelPose(pose) {
    return {
        position: cloneVector(pose.position),
        rotationDeg: cloneVector(pose.rotationDeg),
        scale: pose.scale
    };
}

function cloneCameraPose(pose) {
    return {
        position: cloneVector(pose.position),
        target: cloneVector(pose.target)
    };
}

function cloneBookmark(bookmark) {
    return {
        name: bookmark.name,
        model: cloneModelPose(bookmark.model),
        camera: cloneCameraPose(bookmark.camera)
    };
}

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireExactKeys(value, expectedKeys, path) {
    if (!isPlainObject(value)) {
        throw new BookmarkValidationError(`${path} must be an object.`);
    }

    const keys = Object.keys(value);
    const missing = expectedKeys.filter((key) => !Object.prototype.hasOwnProperty.call(value, key));
    const extra = keys.filter((key) => !expectedKeys.includes(key));

    if (missing.length > 0) {
        throw new BookmarkValidationError(
            `${path} is missing ${missing.length === 1 ? 'field' : 'fields'}: ${missing.map((key) => `"${key}"`).join(', ')}.`
        );
    }

    if (extra.length > 0) {
        throw new BookmarkValidationError(
            `${path} has unexpected ${extra.length === 1 ? 'field' : 'fields'}: ${extra.map((key) => `"${key}"`).join(', ')}.`
        );
    }
}

function requireFiniteNumber(value, path) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new BookmarkValidationError(`${path} must be a finite number.`);
    }
    return value;
}

function requireBoundedNumber(value, min, max, path) {
    const number = requireFiniteNumber(value, path);
    if (number < min || number > max) {
        throw new BookmarkValidationError(`${path} must be between ${min} and ${max}.`);
    }
    return number;
}

function normalizeVector(value, path) {
    if (Array.isArray(value)) {
        if (value.length !== 3) {
            throw new BookmarkValidationError(`${path} must contain exactly three numbers.`);
        }
        return {
            x: requireFiniteNumber(value[0], `${path}[0]`),
            y: requireFiniteNumber(value[1], `${path}[1]`),
            z: requireFiniteNumber(value[2], `${path}[2]`)
        };
    }

    requireExactKeys(value, ['x', 'y', 'z'], path);
    return {
        x: requireFiniteNumber(value.x, `${path}.x`),
        y: requireFiniteNumber(value.y, `${path}.y`),
        z: requireFiniteNumber(value.z, `${path}.z`)
    };
}

function validateVectorBounds(vector, min, max, path) {
    requireBoundedNumber(vector.x, min, max, `${path}.x`);
    requireBoundedNumber(vector.y, min, max, `${path}.y`);
    requireBoundedNumber(vector.z, min, max, `${path}.z`);
}

function validateName(value, path) {
    if (typeof value !== 'string') {
        throw new BookmarkValidationError(`${path} must be a non-empty string.`);
    }

    const trimmed = value.trim();
    if (trimmed.length === 0) {
        throw new BookmarkValidationError(`${path} must not be empty.`);
    }
    return trimmed;
}

function validateModelPose(value, path) {
    requireExactKeys(value, ['position', 'rotationDeg', 'scale'], path);

    const position = normalizeVector(value.position, `${path}.position`);
    validateVectorBounds(position, LIMITS.modelPosition.min, LIMITS.modelPosition.max, `${path}.position`);

    const rotationDeg = normalizeVector(value.rotationDeg, `${path}.rotationDeg`);
    validateVectorBounds(rotationDeg, LIMITS.modelRotationDeg.min, LIMITS.modelRotationDeg.max, `${path}.rotationDeg`);

    const scale = requireBoundedNumber(value.scale, LIMITS.modelScale.min, LIMITS.modelScale.max, `${path}.scale`);

    return { position, rotationDeg, scale };
}

function validateCameraPose(value, path) {
    requireExactKeys(value, ['position', 'target'], path);

    const position = normalizeVector(value.position, `${path}.position`);
    validateVectorBounds(position, LIMITS.cameraCoordinate.min, LIMITS.cameraCoordinate.max, `${path}.position`);

    const target = normalizeVector(value.target, `${path}.target`);
    validateVectorBounds(target, LIMITS.cameraCoordinate.min, LIMITS.cameraCoordinate.max, `${path}.target`);

    const distance = Math.hypot(position.x - target.x, position.y - target.y, position.z - target.z);
    if (!Number.isFinite(distance) || distance < LIMITS.cameraMinDistance) {
        throw new BookmarkValidationError(
            `${path}.position and ${path}.target must not coincide (distance must be at least ${LIMITS.cameraMinDistance}).`
        );
    }

    return { position, target };
}

function validateImportedBookmark(value) {
    requireExactKeys(value, ['version', 'name', 'model', 'camera'], 'bookmark');

    const version = requireFiniteNumber(value.version, 'version');
    if (version !== BOOKMARK_VERSION) {
        throw new BookmarkValidationError(`version must be ${BOOKMARK_VERSION}.`);
    }

    const name = validateName(value.name, 'name');
    const model = validateModelPose(value.model, 'model');
    const camera = validateCameraPose(value.camera, 'camera');

    return { version: BOOKMARK_VERSION, name, model, camera };
}

function validateStoredBookmark(value) {
    requireExactKeys(value, ['name', 'model', 'camera'], 'bookmark');
    return {
        name: validateName(value.name, 'name'),
        model: validateModelPose(value.model, 'model'),
        camera: validateCameraPose(value.camera, 'camera')
    };
}

function parseStoredBookmarks(rawValue) {
    if (!rawValue) {
        return [];
    }

    let parsed;
    try {
        parsed = JSON.parse(rawValue);
    } catch {
        return [];
    }

    if (!isPlainObject(parsed) || parsed.version !== BOOKMARK_VERSION || !Array.isArray(parsed.bookmarks)) {
        return [];
    }

    const result = [];
    const seenNames = new Set();

    for (const item of parsed.bookmarks) {
        try {
            const bookmark = validateStoredBookmark(item);
            if (!seenNames.has(bookmark.name)) {
                seenNames.add(bookmark.name);
                result.push(bookmark);
            }
        } catch {
            continue;
        }
    }

    return result;
}

function loadBookmarksFromStorage() {
    try {
        return parseStoredBookmarks(window.localStorage.getItem(STORAGE_KEY));
    } catch {
        return [];
    }
}

function persistBookmarks(nextBookmarks) {
    try {
        window.localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ version: BOOKMARK_VERSION, bookmarks: nextBookmarks })
        );
        return true;
    } catch (error) {
        setError(`Could not save bookmarks to local storage: ${error.message || 'storage unavailable'}.`);
        return false;
    }
}

function setStatus(message) {
    if (dom.error) {
        dom.error.hidden = true;
        dom.error.textContent = '';
    }
    if (dom.status) {
        dom.status.textContent = message;
    }
}

function setError(message) {
    if (dom.status) {
        dom.status.textContent = '';
    }
    if (dom.error) {
        dom.error.textContent = message;
        dom.error.hidden = !message;
    }
}

function clearFeedback() {
    setStatus('');
}

function cacheDom() {
    dom.canvas = document.getElementById('canvas');
    dom.canvasHolder = document.getElementById('canvas-holder');
    canvas = dom.canvas;
    canvasHolder = dom.canvasHolder;
    dom.status = document.getElementById('status');
    dom.error = document.getElementById('error');
    dom.bookmarkForm = document.getElementById('bookmark-form');
    dom.bookmarkName = document.getElementById('bookmark-name');
    dom.bookmarkList = document.getElementById('bookmark-list');
    dom.bookmarkEmpty = document.getElementById('bookmark-empty');
    dom.bookmarkCount = document.getElementById('bookmark-count');
    dom.exportBookmark = document.getElementById('export-bookmark');
    dom.deleteBookmark = document.getElementById('delete-bookmark');
    dom.jsonIo = document.getElementById('json-io');
    dom.importBookmark = document.getElementById('import-bookmark');
    dom.resetPose = document.getElementById('reset-pose');
}

function syncPoseInputs() {
    for (const field of POSE_FIELDS) {
        const input = document.getElementById(field.id);
        if (!input) {
            continue;
        }

        input.value = String(getPoseFieldValue(currentModelPose, field.path));
    }
}

function getPoseFieldValue(pose, path) {
    if (path.length === 1) {
        return pose[path[0]];
    }
    return pose[path[0]][path[1]];
}

function setPoseFieldValue(pose, path, value) {
    if (path.length === 1) {
        pose[path[0]] = value;
    } else {
        pose[path[0]][path[1]] = value;
    }
}

function applyCurrentPoseToMesh() {
    if (!mesh) {
        return;
    }

    mesh.position.set(currentModelPose.position.x, currentModelPose.position.y, currentModelPose.position.z);
    mesh.rotation.order = 'XYZ';
    mesh.rotation.set(
        THREE.MathUtils.degToRad(currentModelPose.rotationDeg.x),
        THREE.MathUtils.degToRad(currentModelPose.rotationDeg.y),
        THREE.MathUtils.degToRad(currentModelPose.rotationDeg.z)
    );
    mesh.scale.setScalar(currentModelPose.scale);
    mesh.updateMatrixWorld(true);
}

function applyModelPose(pose) {
    currentModelPose = cloneModelPose(pose);
    syncPoseInputs();
    applyCurrentPoseToMesh();
    renderScene();
}

function handlePoseFieldEdit(field, rawValue) {
    if (typeof rawValue !== 'string' || rawValue.trim() === '') {
        setError(`${field.label} must be a finite number.`);
        return;
    }

    const value = Number(rawValue);
    if (!Number.isFinite(value)) {
        setError(`${field.label} must be a finite number.`);
        return;
    }

    if (value < field.min || value > field.max) {
        setError(`${field.label} must be between ${field.min} and ${field.max}.`);
        return;
    }

    setPoseFieldValue(currentModelPose, field.path, value);

    clearFeedback();
    applyCurrentPoseToMesh();
    renderScene();
}

function bindPoseInputs() {
    for (const field of POSE_FIELDS) {
        const input = document.getElementById(field.id);
        if (!input) {
            continue;
        }

        const handler = () => handlePoseFieldEdit(field, input.value);
        input.addEventListener('input', handler);
        input.addEventListener('change', handler);
    }

    if (dom.resetPose) {
        dom.resetPose.addEventListener('click', () => {
            applyModelPose(BASELINE_MODEL_POSE);
            setStatus('Model pose reset to the startup baseline.');
        });
    }
}

function getEffectiveArcballTarget() {
    if (controls && controls._gizmos && controls._gizmos.position) {
        return controls._gizmos.position;
    }
    if (controls && controls.target) {
        return controls.target;
    }
    return new THREE.Vector3(
        BASELINE_CAMERA_POSE.target.x,
        BASELINE_CAMERA_POSE.target.y,
        BASELINE_CAMERA_POSE.target.z
    );
}

function captureCameraPose() {
    if (!camera) {
        return cloneCameraPose(BASELINE_CAMERA_POSE);
    }

    if (controls) {
        controls.update();
        if (controls._gizmos && !controls.target.equals(controls._gizmos.position)) {
            controls.target.copy(controls._gizmos.position);
            controls._currentTarget.copy(controls._gizmos.position);
        }
    }

    const target = getEffectiveArcballTarget();
    return {
        position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        target: { x: target.x, y: target.y, z: target.z }
    };
}

function cancelControlAnimation() {
    if (!controls || controls._animationId === undefined || controls._animationId === -1) {
        return;
    }

    window.cancelAnimationFrame(controls._animationId);
    controls._animationId = -1;
}

function applyCameraPose(cameraPose) {
    if (!camera || !controls) {
        return;
    }

    cancelControlAnimation();

    const target = new THREE.Vector3(cameraPose.target.x, cameraPose.target.y, cameraPose.target.z);
    camera.position.set(cameraPose.position.x, cameraPose.position.y, cameraPose.position.z);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    camera.updateMatrix();

    controls.target.copy(target);
    controls._currentTarget.copy(target);
    controls._upState.copy(camera.up);

    if (controls._gizmos) {
        controls._gizmos.position.copy(target);
        controls._gizmos.quaternion.identity();
        controls._gizmos.scale.set(1, 1, 1);
        controls._gizmos.updateMatrix();
        controls._gizmoMatrixState.copy(controls._gizmos.matrix);
    }

    controls._cameraMatrixState.copy(camera.matrix);
    controls._tbRadius = controls.calculateTbRadius(camera);
    controls.update();
    camera.updateMatrix();
    controls.updateMatrixState();
    camera.updateMatrixWorld(true);
    renderScene();
}

function updateBookmarkActions() {
    const hasSelection = selectedBookmarkName !== null && bookmarks.some((bookmark) => bookmark.name === selectedBookmarkName);
    if (dom.exportBookmark) {
        dom.exportBookmark.disabled = !hasSelection;
    }
    if (dom.deleteBookmark) {
        dom.deleteBookmark.disabled = !hasSelection;
    }
}

function renderBookmarkList() {
    if (!dom.bookmarkList || !dom.bookmarkEmpty || !dom.bookmarkCount) {
        return;
    }

    dom.bookmarkList.textContent = '';
    dom.bookmarkCount.textContent = `${bookmarks.length} saved`;

    if (bookmarks.length === 0) {
        dom.bookmarkEmpty.hidden = false;
        dom.bookmarkList.hidden = true;
        selectedBookmarkName = null;
        updateBookmarkActions();
        return;
    }

    dom.bookmarkEmpty.hidden = true;
    dom.bookmarkList.hidden = false;

    for (const bookmark of bookmarks) {
        const listItem = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'bookmark-item';
        button.title = bookmark.name;

        const nameElement = document.createElement('span');
        nameElement.className = 'bookmark-name';
        nameElement.textContent = bookmark.name;

        const metaElement = document.createElement('span');
        metaElement.className = 'bookmark-meta';
        metaElement.setAttribute('aria-hidden', 'true');
        metaElement.textContent = `${bookmark.model.rotationDeg.x}° · ${bookmark.model.scale}×`;

        const isSelected = bookmark.name === selectedBookmarkName;
        button.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        if (isSelected) {
            button.classList.add('selected');
        }

        button.append(nameElement, metaElement);
        button.addEventListener('click', () => selectBookmark(bookmark.name));
        listItem.append(button);
        dom.bookmarkList.append(listItem);
    }

    updateBookmarkActions();
}

function selectBookmark(name) {
    const bookmark = bookmarks.find((candidate) => candidate.name === name);
    if (!bookmark) {
        return;
    }

    selectedBookmarkName = bookmark.name;
    applyModelPose(bookmark.model);
    applyCameraPose(bookmark.camera);
    renderBookmarkList();
    setStatus(`Restored bookmark "${bookmark.name}".`);
}

function saveBookmarkFromForm(event) {
    event.preventDefault();

    let name;
    try {
        name = validateName(dom.bookmarkName.value, 'Bookmark name');
    } catch (error) {
        setError(error.message);
        return;
    }

    const existingIndex = bookmarks.findIndex((bookmark) => bookmark.name === name);
    if (existingIndex !== -1) {
        const confirmed = window.confirm(`A bookmark named "${name}" already exists. Overwrite it?`);
        if (!confirmed) {
            setStatus(`Overwrite of "${name}" canceled.`);
            return;
        }
    }

    let modelPose;
    let cameraPose;
    try {
        modelPose = validateModelPose(cloneModelPose(currentModelPose), 'model');
        cameraPose = validateCameraPose(captureCameraPose(), 'camera');
    } catch (error) {
        setError(`Could not save bookmark: ${error.message}`);
        return;
    }

    const nextBookmarks = bookmarks.map(cloneBookmark);
    const record = { name, model: modelPose, camera: cameraPose };
    if (existingIndex === -1) {
        nextBookmarks.push(record);
    } else {
        nextBookmarks[existingIndex] = record;
    }

    if (!persistBookmarks(nextBookmarks)) {
        return;
    }

    bookmarks = nextBookmarks;
    selectedBookmarkName = name;
    dom.bookmarkName.value = name;
    renderBookmarkList();
    setStatus(existingIndex === -1 ? `Saved bookmark "${name}".` : `Updated bookmark "${name}".`);
}

function deleteSelectedBookmark() {
    if (selectedBookmarkName === null) {
        setError('Select a bookmark to delete.');
        return;
    }

    const bookmark = bookmarks.find((candidate) => candidate.name === selectedBookmarkName);
    if (!bookmark) {
        selectedBookmarkName = null;
        renderBookmarkList();
        setError('Select a bookmark to delete.');
        return;
    }

    const confirmed = window.confirm(`Delete bookmark "${bookmark.name}"?`);
    if (!confirmed) {
        setStatus(`Deletion of "${bookmark.name}" canceled.`);
        return;
    }

    const nextBookmarks = bookmarks
        .filter((candidate) => candidate.name !== bookmark.name)
        .map(cloneBookmark);

    if (!persistBookmarks(nextBookmarks)) {
        return;
    }

    bookmarks = nextBookmarks;
    selectedBookmarkName = null;
    renderBookmarkList();
    setStatus(`Deleted bookmark "${bookmark.name}".`);
}

function buildExportObject(bookmark) {
    return {
        version: BOOKMARK_VERSION,
        name: bookmark.name,
        model: cloneModelPose(bookmark.model),
        camera: cloneCameraPose(bookmark.camera)
    };
}

function exportSelectedBookmark() {
    if (selectedBookmarkName === null) {
        setError('Select a bookmark to export.');
        return;
    }

    const bookmark = bookmarks.find((candidate) => candidate.name === selectedBookmarkName);
    if (!bookmark) {
        selectedBookmarkName = null;
        renderBookmarkList();
        setError('Select a bookmark to export.');
        return;
    }

    const json = JSON.stringify(buildExportObject(bookmark), null, 2);
    dom.jsonIo.value = json;

    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
            navigator.clipboard.writeText(json).catch(() => {});
        } catch {}
    }

    setStatus(`Exported bookmark "${bookmark.name}" JSON.`);
}

function importBookmarkFromJson() {
    const rawValue = dom.jsonIo.value;
    if (rawValue.trim() === '') {
        setError('Import failed: paste bookmark JSON before importing.');
        return;
    }

    let parsed;
    try {
        parsed = JSON.parse(rawValue);
    } catch (error) {
        setError(`Import failed: malformed JSON (${error.message}).`);
        return;
    }

    let imported;
    try {
        imported = validateImportedBookmark(parsed);
    } catch (error) {
        setError(`Import failed: ${error.message || 'invalid bookmark data.'}`);
        return;
    }

    const existingIndex = bookmarks.findIndex((bookmark) => bookmark.name === imported.name);
    if (existingIndex !== -1) {
        const confirmed = window.confirm(`A bookmark named "${imported.name}" already exists. Overwrite it?`);
        if (!confirmed) {
            setStatus(`Import of "${imported.name}" canceled; existing bookmark preserved.`);
            return;
        }
    }

    const nextBookmarks = bookmarks.map(cloneBookmark);
    const record = {
        name: imported.name,
        model: cloneModelPose(imported.model),
        camera: cloneCameraPose(imported.camera)
    };

    if (existingIndex === -1) {
        nextBookmarks.push(record);
    } else {
        nextBookmarks[existingIndex] = record;
    }

    if (!persistBookmarks(nextBookmarks)) {
        return;
    }

    bookmarks = nextBookmarks;
    selectedBookmarkName = imported.name;
    applyModelPose(record.model);
    applyCameraPose(record.camera);
    renderBookmarkList();
    setStatus(
        existingIndex === -1
            ? `Imported bookmark "${imported.name}".`
            : `Imported and updated bookmark "${imported.name}".`
    );
}

function bindBookmarkControls() {
    if (dom.bookmarkForm) {
        dom.bookmarkForm.addEventListener('submit', saveBookmarkFromForm);
    }
    if (dom.exportBookmark) {
        dom.exportBookmark.addEventListener('click', exportSelectedBookmark);
    }
    if (dom.deleteBookmark) {
        dom.deleteBookmark.addEventListener('click', deleteSelectedBookmark);
    }
    if (dom.importBookmark) {
        dom.importBookmark.addEventListener('click', importBookmarkFromJson);
    }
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

function createScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);

    camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1000);
    camera.position.set(
        BASELINE_CAMERA_POSE.position.x,
        BASELINE_CAMERA_POSE.position.y,
        BASELINE_CAMERA_POSE.position.z
    );

    directionalLight = new THREE.DirectionalLight(0xffffff, 1.0);
    directionalLight.position.set(0, 0, 1);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);

    scene.add(ambientLight);
    scene.add(directionalLight);
    scene.add(camera);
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

async function fetchText(url) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Failed to load ${url} (${response.status}).`);
    }
    return response.text();
}

async function loadSTLModel() {
    try {
        const loader = new STLLoader();
        const [geometry, vertexShader, fragmentShader] = await Promise.all([
            loader.loadAsync('./low_drogon-scaled.stl'),
            fetchText('./shader.vert'),
            fetchText('./shader.frag')
        ]);

        material = createMaterial(vertexShader, fragmentShader);
        mesh = new THREE.Mesh(geometry, material);
        mesh.rotation.order = 'XYZ';
        applyCurrentPoseToMesh();
        scene.add(mesh);
        renderScene();
    } catch (error) {
        setError(`Could not load the SketchSphere model: ${error.message || error}`);
    }
}

function renderScene() {
    if (outlineEffect && scene && camera) {
        outlineEffect.render(scene, camera);
    }
}

function resizeRenderer() {
    if (!renderer || !camera || !canvas || !canvasHolder) {
        return;
    }

    const width = Math.max(1, Math.floor(canvas.clientWidth));
    const height = Math.max(1, Math.floor(canvas.clientHeight));

    if (width === lastCanvasWidth && height === lastCanvasHeight) {
        return;
    }

    lastCanvasWidth = width;
    lastCanvasHeight = height;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderScene();
}

function animate() {
    requestAnimationFrame(animate);

    if (controls) {
        controls.update();
        if (controls._gizmos && !controls.target.equals(controls._gizmos.position)) {
            controls.target.copy(controls._gizmos.position);
            controls._currentTarget.copy(controls._gizmos.position);
        }
    }

    if (material && material.uniforms.lightDirection && directionalLight && camera) {
        material.uniforms.lightDirection.value
            .copy(directionalLight.position)
            .sub(camera.position)
            .normalize();
    }

    renderScene();
}

function showRendererError(error) {
    if (!canvasHolder) {
        return;
    }

    const message = document.createElement('p');
    message.style.padding = '24px';
    message.style.color = '#f8fafc';
    const heading = document.createElement('strong');
    heading.textContent = 'Sorry, an error occurred:';
    message.append(heading, document.createElement('br'), document.createTextNode(String(error)));
    canvasHolder.textContent = '';
    canvasHolder.append(message);
}

function init() {
    cacheDom();

    bookmarks = loadBookmarksFromStorage();
    selectedBookmarkName = null;
    renderBookmarkList();
    syncPoseInputs();
    bindPoseInputs();
    bindBookmarkControls();

    try {
        renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true });
        outlineEffect = new OutlineEffect(renderer, {
            defaultColor: new THREE.Color(0x000000),
            defaultAlpha: 0.8,
            defaultThickness: 0.01
        });
    } catch (error) {
        showRendererError(error);
        return;
    }

    createScene();
    createEnvironment();

    controls = new ArcballControls(camera, renderer.domElement);
    controls.enableAnimations = false;
    controls.target.set(
        BASELINE_CAMERA_POSE.target.x,
        BASELINE_CAMERA_POSE.target.y,
        BASELINE_CAMERA_POSE.target.z
    );
    controls.addEventListener('change', renderScene);

    resizeRenderer();

    if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(resizeRenderer);
        observer.observe(dom.canvasHolder);
    }
    window.addEventListener('resize', resizeRenderer);

    loadSTLModel();
    animate();

    window.sketchSpherePoseReview = {
        get scene() { return scene; },
        get camera() { return camera; },
        get renderer() { return renderer; },
        get controls() { return controls; },
        get mesh() { return mesh; },
        getBookmarks: () => bookmarks.map(cloneBookmark),
        getModelPose: () => cloneModelPose(currentModelPose),
        getCameraPose: () => captureCameraPose()
    };
}

init();
