"use strict";

import * as THREE from "three";
import { OutlineEffect } from "three/addons/effects/OutlineEffect.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { ArcballControls } from "three/addons/controls/ArcballControls.js";

const STORAGE_KEY = "sketchsphere.pose-review.v1";
const SCHEMA_VERSION = 1;
const BASELINE_POSE = {
    position: { x: 0, y: -1, z: 0 },
    rotationDeg: { x: -90, y: 0, z: 0 },
    scale: 0.04
};
const BASELINE_CAMERA = {
    position: { x: 0, y: 0, z: 5 },
    target: { x: 0, y: 0, z: 0 }
};
const LIMITS = {
    position: { min: -1000, max: 1000 },
    rotationDeg: { min: -36000, max: 36000 },
    scale: { min: 0.0001, max: 1000 },
    camera: { min: -100000, max: 100000 }
};
const CAMERA_EPSILON = 0.000001;

let scene;
let camera;
let renderer;
let canvas;
let directionalLight;
let controls;
let material;
let outlineEffect;
let modelMesh;
let currentPose = clonePose(BASELINE_POSE);
let bookmarks = [];
let selectedBookmarkName = "";
let dom = {};

function clonePose(pose) {
    return {
        position: { x: pose.position.x, y: pose.position.y, z: pose.position.z },
        rotationDeg: { x: pose.rotationDeg.x, y: pose.rotationDeg.y, z: pose.rotationDeg.z },
        scale: pose.scale
    };
}

function cloneCamera(cameraPose) {
    return {
        position: { x: cameraPose.position.x, y: cameraPose.position.y, z: cameraPose.position.z },
        target: { x: cameraPose.target.x, y: cameraPose.target.y, z: cameraPose.target.z }
    };
}

function cloneBookmark(bookmark) {
    return {
        version: SCHEMA_VERSION,
        name: bookmark.name,
        model: clonePose(bookmark.model),
        camera: cloneCamera(bookmark.camera)
    };
}

function assetUrl(path) {
    return new URL(path, import.meta.url).href;
}

async function loadFile(filePath) {
    const response = await fetch(filePath);
    if (!response.ok) {
        throw new Error(`Unable to load ${filePath} (${response.status}).`);
    }
    return response.text();
}

function setSceneStatus(message, isError = false) {
    if (!dom.sceneStatus) return;
    dom.sceneStatus.textContent = message;
    dom.sceneStatus.classList.toggle("is-error", isError);
}

function setFeedback(message, type = "info") {
    if (!dom.feedback) return;
    dom.feedback.textContent = message;
    dom.feedback.className = `feedback is-${type}`;
}

function createScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);

    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 1000);
    camera.position.set(
        BASELINE_CAMERA.position.x,
        BASELINE_CAMERA.position.y,
        BASELINE_CAMERA.position.z
    );

    directionalLight = new THREE.DirectionalLight(0xffffff, 1.0);
    directionalLight.position.set(0, 0, 1);
    camera.add(directionalLight);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
    scene.add(ambientLight);
    scene.add(directionalLight);
    scene.add(camera);
}

function createEnvironment() {
    const loader = new THREE.CubeTextureLoader();
    const textureCube = loader.load([
        assetUrl("./SantaMariaDeiMiracoli/posx.jpg"),
        assetUrl("./SantaMariaDeiMiracoli/negx.jpg"),
        assetUrl("./SantaMariaDeiMiracoli/posy.jpg"),
        assetUrl("./SantaMariaDeiMiracoli/negy.jpg"),
        assetUrl("./SantaMariaDeiMiracoli/posz.jpg"),
        assetUrl("./SantaMariaDeiMiracoli/negz.jpg")
    ]);
    scene.background = textureCube;
}

function createMaterial(vertShader, fragShader) {
    const uniforms = {
        lightDirection: { value: new THREE.Vector3(1, 1, 1).normalize() },
        viewPosition: { value: camera.position },
        lightPosition: { type: "v4", value: new THREE.Vector4(0, 0, 1, 0) }
    };

    return new THREE.ShaderMaterial({
        vertexShader: vertShader,
        fragmentShader: fragShader,
        uniforms
    });
}

function animate() {
    requestAnimationFrame(animate);

    if (controls) controls.update();

    if (material && material.uniforms && material.uniforms.lightDirection) {
        const lightDirection = directionalLight.position.clone().sub(camera.position).normalize();
        material.uniforms.lightDirection.value = lightDirection;
    }

    renderer.render(scene, camera);
    outlineEffect.render(scene, camera);
}

function applyModelPose(pose) {
    if (!modelMesh) return;

    modelMesh.position.set(pose.position.x, pose.position.y, pose.position.z);
    modelMesh.rotation.set(
        THREE.MathUtils.degToRad(pose.rotationDeg.x),
        THREE.MathUtils.degToRad(pose.rotationDeg.y),
        THREE.MathUtils.degToRad(pose.rotationDeg.z),
        "XYZ"
    );
    modelMesh.scale.set(pose.scale, pose.scale, pose.scale);
    modelMesh.updateMatrix();
}

function applyPose(pose) {
    currentPose = clonePose(pose);
    applyModelPose(currentPose);
    updatePoseInputs();
}

function loadSTLModel() {
    const loader = new STLLoader();
    loader.load(
        assetUrl("./low_drogon-scaled.stl"),
        async geometry => {
            try {
                const [vertexShaderSource, fragmentShaderSource] = await Promise.all([
                    loadFile(assetUrl("./shader.vert")),
                    loadFile(assetUrl("./shader.frag"))
                ]);
                material = createMaterial(vertexShaderSource, fragmentShaderSource);
                modelMesh = new THREE.Mesh(geometry, material);
                modelMesh.name = "SketchSphere_STL_Model";
                applyModelPose(currentPose);
                scene.add(modelMesh);
                setSceneStatus("Model ready");
            } catch (error) {
                setSceneStatus("Model unavailable", true);
                setFeedback(`The local model could not be prepared: ${error.message}`, "error");
            }
        },
        undefined,
        error => {
            setSceneStatus("Model unavailable", true);
            setFeedback(`The local STL could not be loaded: ${error.message || "unknown error"}`, "error");
        }
    );
}

function resizeRenderer() {
    if (!renderer || !camera || !canvas) return;
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
}

function requireObject(value, path) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
        throw new Error(`${path} must be an object.`);
    }
}

function requireFields(value, fields, path) {
    requireObject(value, path);
    const actualFields = Object.keys(value);
    const missing = fields.filter(field => !Object.prototype.hasOwnProperty.call(value, field));
    const extra = actualFields.filter(field => !fields.includes(field));
    if (missing.length || extra.length) {
        const details = [];
        if (missing.length) details.push(`missing ${missing.join(", ")}`);
        if (extra.length) details.push(`unexpected ${extra.join(", ")}`);
        throw new Error(`${path} has invalid fields (${details.join("; ")}). Expected exactly ${fields.join(", ")}.`);
    }
}

function readNumber(value, path, limits) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new Error(`${path} must be a finite number.`);
    }
    if (value < limits.min || value > limits.max) {
        throw new Error(`${path} must be between ${limits.min} and ${limits.max}.`);
    }
    return value;
}

function readVector(value, path, limits) {
    requireFields(value, ["x", "y", "z"], path);
    return {
        x: readNumber(value.x, `${path}.x`, limits),
        y: readNumber(value.y, `${path}.y`, limits),
        z: readNumber(value.z, `${path}.z`, limits)
    };
}

function validateBookmarkPayload(payload) {
    requireFields(payload, ["version", "name", "model", "camera"], "Bookmark");
    if (payload.version !== SCHEMA_VERSION) {
        throw new Error(`Bookmark.version must be ${SCHEMA_VERSION}.`);
    }
    if (typeof payload.name !== "string" || payload.name.trim().length === 0) {
        throw new Error("Bookmark.name must be a non-empty string.");
    }

    requireFields(payload.model, ["position", "rotationDeg", "scale"], "Bookmark.model");
    const model = {
        position: readVector(payload.model.position, "Bookmark.model.position", LIMITS.position),
        rotationDeg: readVector(payload.model.rotationDeg, "Bookmark.model.rotationDeg", LIMITS.rotationDeg),
        scale: readNumber(payload.model.scale, "Bookmark.model.scale", LIMITS.scale)
    };

    requireFields(payload.camera, ["position", "target"], "Bookmark.camera");
    const cameraPose = {
        position: readVector(payload.camera.position, "Bookmark.camera.position", LIMITS.camera),
        target: readVector(payload.camera.target, "Bookmark.camera.target", LIMITS.camera)
    };
    const distance = Math.hypot(
        cameraPose.position.x - cameraPose.target.x,
        cameraPose.position.y - cameraPose.target.y,
        cameraPose.position.z - cameraPose.target.z
    );
    if (!Number.isFinite(distance) || distance <= CAMERA_EPSILON) {
        throw new Error("Bookmark.camera.position and Bookmark.camera.target must not coincide.");
    }

    return {
        version: SCHEMA_VERSION,
        name: payload.name.trim(),
        model,
        camera: cameraPose
    };
}

function getSelectedBookmark() {
    return bookmarks.find(bookmark => bookmark.name === selectedBookmarkName) || null;
}

function commitState(nextBookmarks, nextSelectedName) {
    const nextState = {
        version: SCHEMA_VERSION,
        selectedName: nextSelectedName || null,
        bookmarks: nextBookmarks.map(cloneBookmark)
    };
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch (error) {
        setFeedback(`Bookmarks could not be saved locally: ${error.message}`, "error");
        return false;
    }
    bookmarks = nextBookmarks.map(cloneBookmark);
    selectedBookmarkName = nextSelectedName || "";
    renderBookmarkUI();
    return true;
}

function loadStoredState() {
    let raw;
    try {
        raw = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
        setFeedback(`Local bookmarks are unavailable: ${error.message}`, "error");
        renderBookmarkUI();
        return;
    }
    if (!raw) {
        renderBookmarkUI();
        return;
    }

    try {
        const stored = JSON.parse(raw);
        const storedBookmarks = Array.isArray(stored) ? stored : stored.bookmarks;
        if (!Array.isArray(storedBookmarks)) {
            throw new Error("stored bookmarks must be an array");
        }
        const loaded = storedBookmarks.map(bookmark => {
            if (bookmark && bookmark.version === undefined) {
                return validateBookmarkPayload({ version: SCHEMA_VERSION, ...bookmark });
            }
            return validateBookmarkPayload(bookmark);
        });
        const names = new Set();
        for (const bookmark of loaded) {
            if (names.has(bookmark.name)) throw new Error("bookmark names must be unique");
            names.add(bookmark.name);
        }
        bookmarks = loaded;
        const storedSelection = !Array.isArray(stored) && typeof stored.selectedName === "string"
            ? stored.selectedName
            : "";
        selectedBookmarkName = names.has(storedSelection) ? storedSelection : "";
    } catch (error) {
        bookmarks = [];
        selectedBookmarkName = "";
        setFeedback(`Stored bookmarks were ignored: ${error.message}.`, "error");
    }
    renderBookmarkUI();
}

function renderBookmarkUI() {
    if (!dom.bookmarkSelect) return;

    dom.bookmarkSelect.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "No bookmark selected";
    dom.bookmarkSelect.appendChild(placeholder);

    for (const bookmark of bookmarks) {
        const option = document.createElement("option");
        option.value = bookmark.name;
        option.textContent = bookmark.name;
        dom.bookmarkSelect.appendChild(option);
    }
    dom.bookmarkSelect.value = selectedBookmarkName;
    dom.bookmarkCount.textContent = String(bookmarks.length);

    const hasSelection = Boolean(getSelectedBookmark());
    dom.applyBookmark.disabled = !hasSelection;
    dom.exportBookmark.disabled = !hasSelection;
    dom.deleteBookmark.disabled = !hasSelection;

    dom.bookmarkList.replaceChildren();
    for (const bookmark of bookmarks) {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "bookmark-item";
        item.dataset.bookmarkName = bookmark.name;
        item.setAttribute("aria-label", `Apply bookmark ${bookmark.name}`);
        if (bookmark.name === selectedBookmarkName) item.classList.add("is-selected");

        const name = document.createElement("span");
        name.className = "bookmark-item-name";
        name.textContent = bookmark.name;
        const arrow = document.createElement("span");
        arrow.className = "bookmark-item-arrow";
        arrow.textContent = "↗";
        item.append(name, arrow);
        item.addEventListener("click", () => {
            dom.bookmarkSelect.value = bookmark.name;
            applyBookmark(bookmark);
        });
        dom.bookmarkList.appendChild(item);
    }
}

function updatePoseInputs() {
    if (!dom.poseInputs) return;
    for (const input of dom.poseInputs) {
        const field = input.dataset.poseField;
        let value;
        if (field === "scale") {
            value = currentPose.scale;
        } else {
            const [group, axis] = field.split(".");
            value = currentPose[group][axis];
        }
        input.value = String(value);
        input.setCustomValidity("");
    }
}

function getInputLimits(field) {
    if (field === "scale") return LIMITS.scale;
    return LIMITS[field.split(".")[0]];
}

function handlePoseInput(event) {
    const input = event.currentTarget;
    const field = input.dataset.poseField;
    const value = input.valueAsNumber;
    if (!input.value.trim() || !Number.isFinite(value)) {
        input.setCustomValidity("Enter a finite number.");
        return;
    }

    try {
        readNumber(value, field, getInputLimits(field));
    } catch (error) {
        input.setCustomValidity(error.message);
        return;
    }

    input.setCustomValidity("");
    if (field === "scale") {
        currentPose.scale = value;
    } else {
        const [group, axis] = field.split(".");
        currentPose[group][axis] = value;
    }
    applyModelPose(currentPose);
    dom.poseState.textContent = "Unsaved pose edits";
}

function handlePoseCommit(event) {
    const input = event.currentTarget;
    try {
        if (!input.value.trim() || !Number.isFinite(input.valueAsNumber)) {
            throw new Error("Enter a finite number.");
        }
        readNumber(input.valueAsNumber, input.dataset.poseField, getInputLimits(input.dataset.poseField));
        input.setCustomValidity("");
    } catch (error) {
        updatePoseInputs();
        setFeedback("That pose value was invalid; the last valid pose is still active.", "error");
    }
}

function captureCamera() {
    if (!camera) return cloneCamera(BASELINE_CAMERA);
    if (controls) controls.update();
    return {
        position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        target: controls
            ? { x: controls.target.x, y: controls.target.y, z: controls.target.z }
            : cloneCamera(BASELINE_CAMERA).target
    };
}

function syncControlTarget() {
    if (!controls || !controls._gizmos) return;
    const orbitCenter = controls._gizmos.position;
    if (!controls.target.equals(orbitCenter)) {
        controls.target.copy(orbitCenter);
        controls._currentTarget.copy(orbitCenter);
    }
}

function restoreCamera(cameraPose) {
    if (!camera) return;

    if (controls) {
        if (controls._animationId !== undefined && controls._animationId !== -1) {
            cancelAnimationFrame(controls._animationId);
            controls._animationId = -1;
        }
        controls.reset();
    }

    camera.up.set(0, 1, 0);
    camera.position.set(cameraPose.position.x, cameraPose.position.y, cameraPose.position.z);
    if (!controls) {
        camera.lookAt(new THREE.Vector3(cameraPose.target.x, cameraPose.target.y, cameraPose.target.z));
        camera.updateMatrix();
        return;
    }

    controls.target.set(cameraPose.target.x, cameraPose.target.y, cameraPose.target.z);
    camera.lookAt(controls.target);
    camera.updateMatrix();
    controls.setCamera(camera);
    controls.update();
    controls.saveState();
}

function applyBookmark(bookmark, options = {}) {
    if (!bookmark) return false;
    const { persist = true, announce = true } = options;

    applyPose(bookmark.model);
    restoreCamera(bookmark.camera);
    selectedBookmarkName = bookmark.name;
    dom.bookmarkName.value = bookmark.name;
    dom.poseState.textContent = `Bookmark · ${bookmark.name}`;

    if (persist && !commitState(bookmarks, bookmark.name)) return false;
    renderBookmarkUI();
    if (announce) setFeedback(`Applied “${bookmark.name}”. Model pose and camera restored.`, "success");
    return true;
}

function saveBookmark() {
    const name = dom.bookmarkName.value.trim();
    if (!name) {
        setFeedback("Enter a non-empty bookmark name before saving.", "error");
        dom.bookmarkName.focus();
        return;
    }

    const existingIndex = bookmarks.findIndex(bookmark => bookmark.name === name);
    if (existingIndex !== -1 && !window.confirm(`Overwrite the bookmark “${name}” with the current pose and camera?`)) {
        setFeedback("Overwrite cancelled. The saved bookmark was not changed.", "info");
        return;
    }

    let bookmark;
    try {
        bookmark = validateBookmarkPayload({
            version: SCHEMA_VERSION,
            name,
            model: clonePose(currentPose),
            camera: captureCamera()
        });
    } catch (error) {
        setFeedback(`This view cannot be saved: ${error.message}`, "error");
        return;
    }

    const nextBookmarks = bookmarks.map(cloneBookmark);
    if (existingIndex === -1) nextBookmarks.push(bookmark);
    else nextBookmarks[existingIndex] = bookmark;
    if (!commitState(nextBookmarks, name)) return;

    dom.bookmarkName.value = name;
    dom.poseState.textContent = `Bookmark · ${name}`;
    setFeedback(existingIndex === -1 ? `Saved “${name}”.` : `Overwrote “${name}”.`, "success");
}

function deleteSelectedBookmark() {
    const bookmark = getSelectedBookmark();
    if (!bookmark) {
        setFeedback("Select a bookmark to delete.", "error");
        return;
    }
    if (!window.confirm(`Delete the bookmark “${bookmark.name}”? This cannot be undone.`)) {
        setFeedback("Delete cancelled. The bookmark was kept.", "info");
        return;
    }

    const nextBookmarks = bookmarks.filter(item => item.name !== bookmark.name);
    if (!commitState(nextBookmarks, "")) return;
    dom.bookmarkName.value = "";
    setFeedback(`Deleted “${bookmark.name}”. The current scene was left unchanged.`, "success");
}

function exportSelectedBookmark() {
    const bookmark = getSelectedBookmark();
    if (!bookmark) {
        setFeedback("Select a bookmark before exporting JSON.", "error");
        return;
    }
    dom.poseJson.value = JSON.stringify(cloneBookmark(bookmark), null, 2);
    setFeedback(`Exported “${bookmark.name}” as JSON.`, "success");
}

function importBookmark() {
    const source = dom.poseJson.value.trim();
    if (!source) {
        setFeedback("Paste a bookmark JSON payload before importing.", "error");
        return;
    }

    let parsed;
    try {
        parsed = JSON.parse(source);
    } catch (error) {
        setFeedback(`Malformed JSON: ${error.message}`, "error");
        return;
    }

    let imported;
    try {
        imported = validateBookmarkPayload(parsed);
    } catch (error) {
        setFeedback(`Import rejected: ${error.message}`, "error");
        return;
    }

    const existingIndex = bookmarks.findIndex(bookmark => bookmark.name === imported.name);
    if (existingIndex !== -1 && !window.confirm(`A bookmark named “${imported.name}” exists. Overwrite it with the imported pose and camera?`)) {
        setFeedback("Import cancelled. The existing bookmark and scene were not changed.", "info");
        return;
    }

    const nextBookmarks = bookmarks.map(cloneBookmark);
    if (existingIndex === -1) nextBookmarks.push(imported);
    else nextBookmarks[existingIndex] = imported;
    if (!commitState(nextBookmarks, imported.name)) return;

    applyBookmark(imported, { persist: false, announce: false });
    dom.poseJson.value = JSON.stringify(cloneBookmark(imported), null, 2);
    setFeedback(`Imported and applied “${imported.name}”.`, "success");
}

function resetPose() {
    applyPose(BASELINE_POSE);
    dom.poseState.textContent = "Baseline startup pose";
    setFeedback("Baseline pose restored. Camera and bookmarks were left unchanged.", "success");
}

function bindUI() {
    dom.poseInputs.forEach(input => {
        input.addEventListener("input", handlePoseInput);
        input.addEventListener("change", handlePoseCommit);
    });
    dom.resetPose.addEventListener("click", resetPose);
    dom.saveBookmark.addEventListener("click", saveBookmark);
    dom.bookmarkName.addEventListener("keydown", event => {
        if (event.key === "Enter") saveBookmark();
    });
    dom.bookmarkSelect.addEventListener("change", () => {
        const name = dom.bookmarkSelect.value;
        if (!name) {
            if (commitState(bookmarks, "")) {
                dom.bookmarkName.value = "";
                setFeedback("Bookmark selection cleared. The scene was left unchanged.", "info");
            }
            return;
        }
        const bookmark = bookmarks.find(item => item.name === name);
        if (bookmark) applyBookmark(bookmark);
    });
    dom.applyBookmark.addEventListener("click", () => applyBookmark(getSelectedBookmark()));
    dom.deleteBookmark.addEventListener("click", deleteSelectedBookmark);
    dom.exportBookmark.addEventListener("click", exportSelectedBookmark);
    dom.importJson.addEventListener("click", importBookmark);
    dom.clearJson.addEventListener("click", () => {
        dom.poseJson.value = "";
        setFeedback("JSON editor cleared. Bookmarks and the scene were not changed.", "info");
    });
}

function exposeScene() {
    window.sketchSphere = {
        storageKey: STORAGE_KEY,
        baselinePose: clonePose(BASELINE_POSE),
        get scene() { return scene; },
        get camera() { return camera; },
        get renderer() { return renderer; },
        get controls() { return controls; },
        get mesh() { return modelMesh; },
        getPose: () => clonePose(currentPose),
        getCamera: () => captureCamera(),
        getBookmarks: () => bookmarks.map(cloneBookmark),
        applyBookmark: name => {
            const bookmark = bookmarks.find(item => item.name === String(name).trim());
            return applyBookmark(bookmark);
        }
    };
}

function init() {
    const byId = id => document.getElementById(id);
    dom = {
        sceneStatus: byId("scene-status"),
        feedback: byId("feedback"),
        poseInputs: Array.from(document.querySelectorAll("[data-pose-field]")),
        poseState: byId("pose-state"),
        resetPose: byId("reset-pose"),
        bookmarkName: byId("bookmark-name"),
        saveBookmark: byId("save-bookmark"),
        bookmarkSelect: byId("bookmark-select"),
        bookmarkCount: byId("bookmark-count"),
        bookmarkList: byId("bookmark-list"),
        applyBookmark: byId("apply-bookmark"),
        exportBookmark: byId("export-bookmark"),
        deleteBookmark: byId("delete-bookmark"),
        poseJson: byId("pose-json"),
        importJson: byId("import-json"),
        clearJson: byId("clear-json")
    };
    bindUI();
    loadStoredState();
    updatePoseInputs();

    canvas = byId("canvas");
    try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight), false);
        outlineEffect = new OutlineEffect(renderer, {
            defaultColor: new THREE.Color(0x000000),
            defaultAlpha: 0.8,
            defaultThickness: 0.01
        });
    } catch (error) {
        setSceneStatus("WebGL unavailable", true);
        setFeedback(`The 3D viewer could not start: ${error.message}`, "error");
        exposeScene();
        return;
    }

    createScene();
    createEnvironment();
    controls = new ArcballControls(camera, renderer.domElement);
    controls.addEventListener("change", syncControlTarget);
    exposeScene();

    const selected = getSelectedBookmark();
    if (selected) applyBookmark(selected, { persist: false, announce: false });
    else applyPose(BASELINE_POSE);

    loadSTLModel();
    resizeRenderer();
    window.addEventListener("resize", resizeRenderer, false);
    animate();
}

init();
