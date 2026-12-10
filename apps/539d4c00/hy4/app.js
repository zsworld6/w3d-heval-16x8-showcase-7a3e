import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';

const byId = (id) => document.getElementById(id);

const ui = {
    canvas: byId('viewer-canvas'),
    renderStatusText: byId('render-status-text'),
    themeSwitch: byId('theme-switch'),
    themeLabel: byId('theme-label'),
    screenshotButton: byId('screenshot-button'),
    loadRouteDemo: byId('load-route-demo'),
    modelSelector: byId('model-selector'),
    selectedName: byId('selected-name'),
    modelCount: byId('model-count'),
    modelFile: byId('model-file'),
    loadSampleDuck: byId('load-sample-duck'),
    loadStatus: byId('load-status'),
    translateToggle: byId('translate-toggle'),
    translateX: byId('translate-x'),
    translateY: byId('translate-y'),
    translateZ: byId('translate-z'),
    orbitMode: byId('orbit-mode'),
    panMode: byId('pan-mode'),
    resetView: byId('reset-view'),
    gridToggle: byId('grid-toggle'),
    skyboxSelector: byId('skybox-selector'),
    consoleModel: byId('console-model'),
    playState: byId('play-state'),
    playButton: byId('play-button'),
    pauseButton: byId('pause-button'),
    restartButton: byId('restart-button'),
    timeSlider: byId('time-slider'),
    timeReadout: byId('time-readout'),
    routeDuration: byId('route-duration'),
    routeJson: byId('route-json'),
    applyRoute: byId('apply-route'),
    routeError: byId('route-error'),
    statusMessage: byId('status-message'),
};

const INITIAL_ROUTE_TEXT = ui.routeJson.value;

const state = {
    models: [],
    selectedId: null,
    theme: 'dark',
    skyboxMode: 'studio',
    navigationMode: 'orbit',
    gridVisible: true,
    translateEnabled: true,
    webglAvailable: true,
};

const DEFAULT_ROUTES = {
    'demo-cube': [
        { t: 0, position: [-2.8, 0.8, 0] },
        { t: 2, position: [-1.4, 1.35, -1.2] },
        { t: 4, position: [0, 0.8, 0.9] },
        { t: 6, position: [1.4, 1.35, 1.2] },
        { t: 8, position: [2.8, 0.8, 0] },
    ],
    'demo-pyramid': [
        { t: 0, position: [2.6, 0.78, 0] },
        { t: 1.5, position: [1.3, 0.78, -1.5] },
        { t: 3, position: [-0.6, 0.78, 1.4] },
        { t: 6, position: [-2.6, 0.78, 0] },
    ],
};

const DEMO_SPECS = [
    { id: 'demo-cube', name: 'demo-cube', type: 'cube', color: 0x53c9f2 },
    { id: 'demo-pyramid', name: 'demo-pyramid', type: 'pyramid', color: 0xb69bff },
];

const HDR_FILES = {
    day: './assets/kloofendal_28d_misty_puresky_2k.hdr',
    night: './assets/kloppenheim_02_puresky_2k.hdr',
};

const CAMERA_HOME = new THREE.Vector3(7.5, 5.2, 9.5);
const TARGET_HOME = new THREE.Vector3(0, 0.9, 0);

let renderer;
try {
    renderer = new THREE.WebGLRenderer({
        canvas: ui.canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    if (renderer.shadowMap) renderer.shadowMap.enabled = true;
} catch (error) {
    state.webglAvailable = false;
    renderer = {
        domElement: ui.canvas,
        setPixelRatio() {},
        setSize() {},
        render() {},
        dispose() {},
    };
    console.warn('WebGL unavailable; controls remain available in canvas fallback mode.', error);
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 300);
camera.position.copy(CAMERA_HOME);

const hemisphereLight = new THREE.HemisphereLight(0xb6e4ff, 0x14203a, 1.7);
const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
keyLight.position.set(6, 10, 8);
const rimLight = new THREE.PointLight(0xb69bff, 32, 36);
rimLight.position.set(-6, 4, -6);
scene.add(hemisphereLight, keyLight, rimLight);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.enablePan = true;
controls.screenSpacePanning = true;
controls.minDistance = 2;
controls.maxDistance = 40;
controls.maxPolarAngle = Math.PI / 1.85;
controls.target.copy(TARGET_HOME);
controls.update();

const transformControls = new TransformControls(camera, renderer.domElement);
transformControls.setMode('translate');
transformControls.setSize(0.72);
transformControls.enabled = true;
scene.add(transformControls);

const selectionHelper = new THREE.BoxHelper(new THREE.Object3D(), 0x77e0ff);
selectionHelper.material.depthTest = false;
selectionHelper.material.transparent = true;
selectionHelper.material.opacity = 0.9;
selectionHelper.visible = false;
scene.add(selectionHelper);

const routePathGroup = new THREE.Group();
routePathGroup.name = 'Keyframe route path';
scene.add(routePathGroup);

const ambientDecor = new THREE.Group();
ambientDecor.name = 'Route preview guides';
scene.add(ambientDecor);

let grid = null;
let proceduralSky = null;
let skyboxRequest = 0;
const hdrCache = new Map();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const pointerStart = new THREE.Vector2();
let lastFrame = performance.now();

function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
}

function cloneRoute(route) {
    return route.map((keyframe) => ({ t: keyframe.t, position: [...keyframe.position] }));
}

function normalizeSamplingRoute(input) {
    const raw = extractKeyframes(input);
    if (!Array.isArray(raw)) return [];
    return raw
        .map((frame, index) => {
            if (!frame || typeof frame !== 'object' || Array.isArray(frame)) return null;
            const t = Number(frame.t ?? frame.time ?? frame.at ?? frame.timestamp ?? frame.frame);
            const positionValue =
                frame.position ??
                frame.p ??
                frame.translation ??
                frame.translate ??
                frame.pos ??
                ('x' in frame || 'y' in frame || 'z' in frame
                    ? { x: frame.x, y: frame.y, z: frame.z }
                    : undefined);
            if (!Number.isFinite(t) || positionValue === undefined) return null;
            return { t, position: parseVector(positionValue, index) };
        })
        .filter(Boolean)
        .sort((a, b) => a.t - b.t);
}

function isCanonicalRoute(route) {
    return (
        Array.isArray(route) &&
        route.every(
            (frame) =>
                frame &&
                typeof frame.t === 'number' &&
                Array.isArray(frame.position) &&
                frame.position.length === 3,
        )
    );
}

function sampleRoute(input, time) {
    const route = isCanonicalRoute(input) ? input : normalizeSamplingRoute(input);
    if (route.length === 0) return [0, 0, 0];
    const first = route[0];
    const last = route[route.length - 1];
    if (time <= first.t) return [...first.position];
    if (time >= last.t) return [...last.position];
    for (let index = 1; index < route.length; index += 1) {
        const before = route[index - 1];
        const after = route[index];
        if (time <= after.t) {
            const span = after.t - before.t;
            const alpha = span === 0 ? 0 : (time - before.t) / span;
            return before.position.map((value, axis) => value + (after.position[axis] - value) * alpha);
        }
    }
    return [...last.position];
}

function getModel(id) {
    return state.models.find((model) => model.id === id) || null;
}

function getSelected() {
    return getModel(state.selectedId);
}

function resolveModel(reference) {
    if (typeof reference === 'string') return getModel(reference);
    if (reference && typeof reference === 'object') return getModel(reference.id || reference.modelId);
    return getSelected();
}

function applyRoutePosition(model) {
    const position = sampleRoute(model.route, model.time);
    model.object.position.set(position[0], position[1], position[2]);
    model.needsSample = false;
}

function markModelObject(object, id) {
    object.userData.modelId = id;
    object.traverse((child) => {
        child.userData.modelId = id;
        if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
        }
    });
}

function createDemoObject(spec) {
    const root = new THREE.Group();
    root.name = spec.id;
    const content = new THREE.Group();
    content.name = `${spec.id}-content`;

    if (spec.type === 'cube') {
        const geometry = new THREE.BoxGeometry(1.1, 1.1, 1.1);
        const material = new THREE.MeshStandardMaterial({
            color: spec.color,
            metalness: 0.34,
            roughness: 0.29,
            emissive: 0x0c6d8a,
            emissiveIntensity: 0.22,
        });
        content.add(new THREE.Mesh(geometry, material));
        content.add(
            new THREE.LineSegments(
                new THREE.EdgesGeometry(geometry),
                new THREE.LineBasicMaterial({ color: 0xd4f7ff, transparent: true, opacity: 0.8 }),
            ),
        );
        root.rotation.set(0.22, 0.48, 0.06);
    } else {
        const geometry = new THREE.ConeGeometry(0.86, 1.5, 4);
        geometry.rotateY(Math.PI / 4);
        const material = new THREE.MeshStandardMaterial({
            color: spec.color,
            metalness: 0.28,
            roughness: 0.34,
            emissive: 0x4c2c92,
            emissiveIntensity: 0.2,
        });
        content.add(new THREE.Mesh(geometry, material));
        content.add(
            new THREE.LineSegments(
                new THREE.EdgesGeometry(geometry),
                new THREE.LineBasicMaterial({ color: 0xf0e8ff, transparent: true, opacity: 0.75 }),
            ),
        );
        root.rotation.set(0, 0.48, 0);
    }

    root.scale.set(1, 1, 1);
    root.add(content);
    markModelObject(root, spec.id);
    return root;
}

function addModel({ id, name, type, root, route }) {
    if (getModel(id)) return getModel(id);
    const canonical = cloneRoute(route);
    const duration = canonical.length ? canonical[canonical.length - 1].t : 0;
    const model = {
        id,
        name,
        type,
        object: root,
        route: canonical,
        duration,
        time: 0,
        playing: false,
        needsSample: false,
    };
    root.position.fromArray(sampleRoute(canonical, 0));
    scene.add(root);
    state.models.push(model);
    updateModelCount();
    selectModel(id, { announce: false });
    return model;
}

function loadRouteDemo() {
    const added = [];
    for (const spec of DEMO_SPECS) {
        if (getModel(spec.id)) continue;
        const root = createDemoObject(spec);
        addModel({
            id: spec.id,
            name: spec.name,
            type: spec.type,
            root,
            route: DEFAULT_ROUTES[spec.id],
        });
        added.push(spec.id);
    }
    if (added.length === 0) {
        selectModel('demo-cube', { announce: false });
        setStatus('Route demo already loaded; demo IDs were not duplicated.');
    } else {
        selectModel('demo-cube', { announce: false });
        setStatus(`Loaded ${added.join(' + ')} with default routes.`);
    }
    clearRouteError();
    return getState();
}

function getExtension(filename) {
    const match = /\.([a-z0-9]+)$/i.exec(filename);
    return match ? match[1].toLowerCase() : '';
}

function uniqueId(baseName) {
    const base = (baseName || 'model')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'model';
    let id = base;
    let counter = 2;
    while (getModel(id)) {
        id = `${base}-${counter}`;
        counter += 1;
    }
    return id;
}

function normalizeLoadedObject(object, id) {
    const content = new THREE.Group();
    content.name = `${id}-content`;
    content.add(object);
    const box = new THREE.Box3().setFromObject(content);
    if (!box.isEmpty()) {
        const size = box.getSize(new THREE.Vector3());
        const maxDimension = Math.max(size.x, size.y, size.z);
        if (Number.isFinite(maxDimension) && maxDimension > 0) content.scale.setScalar(1.8 / maxDimension);
        box.setFromObject(content);
        const center = box.getCenter(new THREE.Vector3());
        content.position.set(-center.x, -box.min.y, -center.z);
    }
    return content;
}

function createDefaultLoadedRoute(index) {
    const offset = ((index % 3) - 1) * 1.8;
    return [
        { t: 0, position: [offset, 0.06, 0.8] },
        { t: 2, position: [offset + 1.4, 0.06, 0] },
        { t: 4, position: [offset, 0.06, -1.5] },
        { t: 6, position: [offset - 1.4, 0.06, 0] },
        { t: 8, position: [offset, 0.06, 0.8] },
    ];
}

function addLoadedModel(object, id, name, type) {
    const root = new THREE.Group();
    root.name = id;
    root.rotation.set(0, 0, 0);
    root.scale.set(1, 1, 1);
    root.add(normalizeLoadedObject(object, id));
    markModelObject(root, id);
    const model = addModel({
        id,
        name,
        type,
        root,
        route: createDefaultLoadedRoute(state.models.length),
    });
    if (model) setStatus(`Added ${id} with an independent editable route.`);
    clearRouteError();
    return model;
}

function parseObjectFromBuffer(extension, buffer) {
    const text = () => new TextDecoder().decode(buffer);
    switch (extension) {
        case 'glb':
            return new GLTFLoader().parseAsync(buffer, '').then((gltf) => gltf.scene);
        case 'gltf':
            return new GLTFLoader().parseAsync(text(), '').then((gltf) => gltf.scene);
        case 'obj':
            return Promise.resolve(new OBJLoader().parse(text()));
        case 'fbx':
            return Promise.resolve(new FBXLoader().parse(buffer, ''));
        case 'stl': {
            const geometry = new STLLoader().parse(buffer);
            if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
            const mesh = new THREE.Mesh(
                geometry,
                new THREE.MeshStandardMaterial({ color: 0x8ed8f8, metalness: 0.15, roughness: 0.48 }),
            );
            const group = new THREE.Group();
            group.add(mesh);
            return Promise.resolve(group);
        }
        case 'ply': {
            const geometry = new PLYLoader().parse(buffer);
            const hasColors = Boolean(geometry.getAttribute('color'));
            if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
            const object = geometry.index
                ? new THREE.Mesh(
                      geometry,
                      new THREE.MeshStandardMaterial({
                          color: hasColors ? 0xffffff : 0x8ed8f8,
                          vertexColors: hasColors,
                          metalness: 0.12,
                          roughness: 0.5,
                      }),
                  )
                : new THREE.Points(
                      geometry,
                      new THREE.PointsMaterial({
                          color: hasColors ? 0xffffff : 0x8ed8f8,
                          vertexColors: hasColors,
                          size: 0.045,
                          sizeAttenuation: true,
                      }),
                  );
            const group = new THREE.Group();
            group.add(object);
            return Promise.resolve(group);
        }
        default:
            return Promise.reject(new Error(`Unsupported model format: .${extension || 'unknown'}`));
    }
}

async function handleFileInput(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const extension = getExtension(file.name);
    setLoadStatus(`Loading ${file.name}…`);
    try {
        const buffer = await file.arrayBuffer();
        const object = await parseObjectFromBuffer(extension, buffer);
        const baseName = file.name.replace(/\.[^.]+$/, '');
        const id = uniqueId(baseName);
        addLoadedModel(object, id, file.name, extension);
        setLoadStatus(`${file.name} loaded with an editable route.`);
    } catch (error) {
        const message = `Could not load ${file.name}: ${error.message || error}`;
        setLoadStatus(message, true);
        setStatus(message, { error: true });
    } finally {
        event.target.value = '';
    }
}

async function loadSampleDuck() {
    if (getModel('sample-duck')) {
        selectModel('sample-duck');
        setStatus('Sample GLB already loaded; ID was not duplicated.');
        return getState();
    }
    setLoadStatus('Loading sample GLB…');
    try {
        const response = await fetch('./assets/duck_model.glb');
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const buffer = await response.arrayBuffer();
        const gltf = await new GLTFLoader().parseAsync(buffer, '');
        addLoadedModel(gltf.scene, 'sample-duck', 'duck_model.glb', 'glb');
        setLoadStatus('Sample GLB loaded offline.');
    } catch (error) {
        const message = `Could not load sample GLB: ${error.message || error}`;
        setLoadStatus(message, true);
        setStatus(message, { error: true });
    }
    return getState();
}

function setStatus(message, { error = false } = {}) {
    ui.statusMessage.textContent = message;
    ui.statusMessage.classList.toggle('is-error', error);
}

function setLoadStatus(message, error = false) {
    ui.loadStatus.textContent = message;
    ui.loadStatus.classList.toggle('is-error', error);
}

function showRouteError(message) {
    ui.routeError.textContent = message;
    ui.routeError.hidden = false;
    ui.routeJson.setAttribute('aria-invalid', 'true');
    setStatus(message, { error: true });
}

function clearRouteError() {
    ui.routeError.hidden = true;
    ui.routeError.textContent = '';
    ui.routeJson.setAttribute('aria-invalid', 'false');
}

function extractKeyframes(parsed) {
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object') {
        for (const key of ['keyframes', 'route', 'frames', 'points']) {
            if (Array.isArray(parsed[key])) return parsed[key];
        }
    }
    return null;
}

function parseVector(value, index) {
    let components;
    if (Array.isArray(value)) {
        components = value.slice(0, 3);
    } else if (value && typeof value === 'object') {
        components = [value.x ?? value.X, value.y ?? value.Y, value.z ?? value.Z];
    } else {
        throw new Error(`Invalid keyframes: keyframe ${index} needs a "position" array or {x, y, z} object.`);
    }
    if (components.length !== 3) {
        throw new Error(`Invalid keyframes: keyframe ${index} position needs exactly three coordinates.`);
    }
    const position = components.map((component) => {
        if (typeof component !== 'number' && typeof component !== 'string') return Number.NaN;
        if (typeof component === 'string' && component.trim() === '') return Number.NaN;
        return Number(component);
    });
    if (!position.every(Number.isFinite)) {
        throw new Error(`Invalid keyframes: keyframe ${index} position must contain finite x, y, z numbers.`);
    }
    return position;
}

function parseRouteText(text) {
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch (error) {
        throw new Error(`Invalid JSON: ${error.message}`);
    }
    const raw = extractKeyframes(parsed);
    if (!Array.isArray(raw) || raw.length === 0) {
        throw new Error('Invalid keyframes: expected a non-empty array or an object with a "keyframes" array.');
    }
    const seenTimes = new Set();
    const route = raw.map((frame, index) => {
        if (!frame || typeof frame !== 'object' || Array.isArray(frame)) {
            throw new Error(`Invalid keyframes: keyframe ${index} must be an object.`);
        }
        const timeValue = frame.t ?? frame.time ?? frame.at ?? frame.timestamp ?? frame.frame;
        if (typeof timeValue !== 'number' && typeof timeValue !== 'string') {
            throw new Error(`Invalid keyframes: keyframe ${index} needs a finite non-negative "t".`);
        }
        const t = Number(timeValue);
        if (!Number.isFinite(t) || t < 0) {
            throw new Error(`Invalid keyframes: keyframe ${index} needs a finite non-negative "t".`);
        }
        if (seenTimes.has(t)) {
            throw new Error(`Invalid keyframes: duplicate time ${t} at keyframe ${index}.`);
        }
        seenTimes.add(t);
        const rawPosition =
            frame.position ??
            frame.p ??
            frame.translation ??
            frame.translate ??
            frame.pos ??
            frame.value ??
            ('x' in frame || 'y' in frame || 'z' in frame
                ? { x: frame.x, y: frame.y, z: frame.z }
                : undefined);
        return { t, position: parseVector(rawPosition, index) };
    });
    route.sort((a, b) => a.t - b.t);
    return { route, duration: route[route.length - 1].t };
}

function applyRouteFromEditor() {
    const model = getSelected();
    if (!model) {
        showRouteError('Invalid keyframes: load or select a model before applying a route.');
        return false;
    }
    let candidate;
    try {
        candidate = parseRouteText(ui.routeJson.value);
    } catch (error) {
        showRouteError(error.message);
        return false;
    }
    model.route = candidate.route;
    model.duration = candidate.duration;
    model.time = clamp(model.time, 0, model.duration);
    model.playing = false;
    applyRoutePosition(model);
    clearRouteError();
    updateRoutePath();
    syncAllUI();
    setStatus(`Route applied to ${model.id}: ${model.route.length} keyframes / ${model.duration.toFixed(2)} s.`);
    return true;
}

function serializeModel(model) {
    const route = cloneRoute(model.route);
    return {
        id: model.id,
        name: model.name,
        type: model.type,
        route,
        keyframes: cloneRoute(model.route),
        duration: model.duration,
        time: model.time,
        playing: model.playing,
        position: model.object.position.toArray(),
        rotation: [model.object.rotation.x, model.object.rotation.y, model.object.rotation.z],
        scale: [model.object.scale.x, model.object.scale.y, model.object.scale.z],
    };
}

function getState() {
    const models = state.models.map(serializeModel);
    return {
        models,
        modelsById: Object.fromEntries(models.map((model) => [model.id, model])),
        selectedId: state.selectedId,
        selectedModelId: state.selectedId,
        theme: state.theme,
        skyboxMode: state.skyboxMode,
        navigationMode: state.navigationMode,
        gridVisible: state.gridVisible,
        translateEnabled: state.translateEnabled,
        webglAvailable: state.webglAvailable,
    };
}

function updateModelCount() {
    const count = state.models.length;
    ui.modelCount.textContent = `${count} ${count === 1 ? 'model' : 'models'}`;
}

function updateModelSelector() {
    ui.modelSelector.replaceChildren();
    if (state.models.length === 0) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = 'No models loaded';
        ui.modelSelector.append(option);
    } else {
        for (const model of state.models) {
            const option = document.createElement('option');
            option.value = model.id;
            option.textContent = model.id;
            option.dataset.modelId = model.id;
            ui.modelSelector.append(option);
        }
    }
    ui.modelSelector.value = state.selectedId || '';
}

function updateSelectedMeta() {
    const model = getSelected();
    ui.selectedName.textContent = model ? `${model.name} · ${model.type}` : 'No model selected';
    ui.consoleModel.textContent = model ? model.id : 'No model selected';
}

function updateTransportState() {
    const model = getSelected();
    const playing = Boolean(model && model.playing);
    ui.playState.textContent = playing ? 'Playing' : 'Paused';
    ui.playButton.classList.toggle('is-active', playing);
    ui.pauseButton.classList.toggle('is-active', !model || !playing);
}

function syncTimelineUI({ updateSlider = true } = {}) {
    const model = getSelected();
    const duration = model ? model.duration : 8;
    const time = model ? model.time : 0;
    ui.timeSlider.min = '0';
    ui.timeSlider.max = String(duration);
    ui.timeSlider.step = '0.01';
    if (updateSlider) ui.timeSlider.value = String(clamp(time, 0, duration));
    const progress = duration > 0 ? clamp(time / duration, 0, 1) * 100 : 0;
    ui.timeSlider.style.setProperty('--range-progress', `${progress}%`);
    ui.timeReadout.textContent = `${time.toFixed(2)} s / ${duration.toFixed(2)} s`;
    ui.timeReadout.dataset.time = String(time);
    ui.timeReadout.dataset.duration = String(duration);
    ui.routeDuration.textContent = `${duration.toFixed(2)} s`;
    updateTransportState();
}

function syncRouteEditor() {
    const model = getSelected();
    ui.routeJson.value = model ? JSON.stringify(model.route, null, 2) : INITIAL_ROUTE_TEXT;
}

function updateTranslationFields() {
    const model = getSelected();
    const position = model ? model.object.position : new THREE.Vector3();
    const active = document.activeElement;
    const fields = [
        [ui.translateX, position.x],
        [ui.translateY, position.y],
        [ui.translateZ, position.z],
    ];
    for (const [field, value] of fields) {
        if (field !== active) field.value = value.toFixed(2);
    }
}

function updateSelectionAttachment() {
    const model = getSelected();
    if (model && state.translateEnabled) {
        transformControls.attach(model.object);
        transformControls.setMode('translate');
        transformControls.enabled = true;
    } else {
        transformControls.detach();
    }
}

function clearGroup(group) {
    for (const child of [...group.children]) {
        group.remove(child);
        if (child.geometry) child.geometry.dispose();
        if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose());
        else if (child.material) child.material.dispose();
    }
}

function updateRoutePath() {
    clearGroup(routePathGroup);
    const model = getSelected();
    if (!model || model.route.length < 2) return;
    const points = model.route.map((keyframe) => new THREE.Vector3(...keyframe.position));
    const lineColor = state.theme === 'dark' ? 0x77e0ff : 0x008fbd;
    const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({ color: lineColor, transparent: true, opacity: 0.72, depthWrite: false }),
    );
    routePathGroup.add(line);
    routePathGroup.add(
        new THREE.Points(
            new THREE.BufferGeometry().setFromPoints(points),
            new THREE.PointsMaterial({
                color: state.theme === 'dark' ? 0xffc27a : 0xd06a00,
                size: 0.12,
                sizeAttenuation: true,
                transparent: true,
                opacity: 0.95,
                depthWrite: false,
            }),
        ),
    );
}

function updateSelectionHelper() {
    const model = getSelected();
    if (!model) {
        selectionHelper.visible = false;
        return;
    }
    selectionHelper.setFromObject(model.object);
    selectionHelper.material.color.set(state.theme === 'dark' ? 0x77e0ff : 0x008fbd);
    selectionHelper.visible = true;
}

function syncAllUI() {
    updateModelSelector();
    updateModelCount();
    updateSelectedMeta();
    syncTimelineUI();
    syncRouteEditor();
    updateTranslationFields();
    updateSelectionAttachment();
    updateRoutePath();
    updateSelectionHelper();
}

function selectModel(id, { announce = true } = {}) {
    const model = getModel(id);
    state.selectedId = model ? model.id : null;
    if (model) model.needsSample = true;
    syncAllUI();
    clearRouteError();
    if (announce && model) setStatus(`${model.id} selected · ${model.duration.toFixed(2)} s timeline.`);
    return model;
}

function play(reference) {
    const model = resolveModel(reference);
    if (!model) {
        setStatus('Load or select a model before playing a route.', { error: true });
        return false;
    }
    if (model.time >= model.duration) model.time = 0;
    model.playing = true;
    applyRoutePosition(model);
    syncTimelineUI();
    updateTransportState();
    setStatus(`Playing ${model.id} from ${model.time.toFixed(2)} s.`);
    return true;
}

function pause(reference) {
    const model = resolveModel(reference);
    if (!model) return false;
    model.playing = false;
    applyRoutePosition(model);
    syncTimelineUI();
    updateTransportState();
    setStatus(`${model.id} paused at ${model.time.toFixed(2)} s.`);
    return true;
}

function restart(reference) {
    const model = resolveModel(reference);
    if (!model) return false;
    model.time = 0;
    applyRoutePosition(model);
    syncTimelineUI();
    updateTranslationFields();
    updateSelectionHelper();
    setStatus(`${model.id} restarted at 0.00 s.`);
    return true;
}

function seek(value, reference, { announce = false } = {}) {
    const model = reference ? getModel(reference) : getSelected();
    if (!model) return false;
    const time = Number(value);
    if (!Number.isFinite(time)) return false;
    model.playing = false;
    model.time = clamp(time, 0, model.duration);
    applyRoutePosition(model);
    syncTimelineUI();
    updateTranslationFields();
    updateSelectionHelper();
    if (announce) setStatus(`${model.id} scrubbed to ${model.time.toFixed(2)} s.`);
    return true;
}

function buildGrid() {
    if (grid) {
        scene.remove(grid);
        grid.geometry.dispose();
        grid.material.dispose();
    }
    const primary = state.theme === 'dark' ? 0x9ecbff : 0x26456d;
    const secondary = state.theme === 'dark' ? 0x435a7d : 0x8aa3c2;
    grid = new THREE.GridHelper(40, 80, primary, secondary);
    grid.name = 'Infinite-style grid';
    grid.position.y = 0.005;
    grid.material.transparent = true;
    grid.material.opacity = state.theme === 'dark' ? 0.38 : 0.42;
    grid.visible = state.gridVisible;
    scene.add(grid);
}

function buildAmbientDecor() {
    const palettes = [
        { id: 'demo-cube', color: 0x77e0ff },
        { id: 'demo-pyramid', color: 0xb69bff },
    ];
    for (const palette of palettes) {
        const route = DEFAULT_ROUTES[palette.id];
        const keyframePoints = route.map(
            (keyframe) => new THREE.Vector3(keyframe.position[0], 0.04, keyframe.position[2]),
        );
        const curve = new THREE.CatmullRomCurve3(keyframePoints);
        ambientDecor.add(
            new THREE.Line(
                new THREE.BufferGeometry().setFromPoints(curve.getPoints(90)),
                new THREE.LineBasicMaterial({
                    color: palette.color,
                    transparent: true,
                    opacity: 0.4,
                    depthWrite: false,
                }),
            ),
        );
        ambientDecor.add(
            new THREE.Points(
                new THREE.BufferGeometry().setFromPoints(keyframePoints),
                new THREE.PointsMaterial({
                    color: palette.color,
                    size: 0.11,
                    sizeAttenuation: true,
                    transparent: true,
                    opacity: 0.78,
                    depthWrite: false,
                }),
            ),
        );
    }
    const originMarker = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.19, 1),
        new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.32 }),
    );
    originMarker.position.set(0, 0.24, 0);
    ambientDecor.add(originMarker);
}

function makeSkyTexture(theme) {
    const width = 1024;
    const height = 512;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    const dark = theme === 'dark';
    const gradient = context.createLinearGradient(0, 0, 0, height);
    if (dark) {
        gradient.addColorStop(0, '#060a18');
        gradient.addColorStop(0.36, '#142347');
        gradient.addColorStop(0.58, '#3b4f7c');
        gradient.addColorStop(0.75, '#7c7396');
        gradient.addColorStop(1, '#11172d');
    } else {
        gradient.addColorStop(0, '#75bcf0');
        gradient.addColorStop(0.42, '#b6dcf7');
        gradient.addColorStop(0.62, '#f0e5d3');
        gradient.addColorStop(0.82, '#c8d8e8');
        gradient.addColorStop(1, '#8fa7c4');
    }
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);

    if (dark) {
        context.fillStyle = 'rgba(230, 241, 255, 0.7)';
        for (let index = 0; index < 110; index += 1) {
            const x = ((index * 73) % 997) / 997 * width;
            const y = ((index * 137) % 421) / 421 * height * 0.48;
            const radius = index % 9 === 0 ? 1.4 : 0.7;
            context.beginPath();
            context.arc(x, y, radius, 0, Math.PI * 2);
            context.fill();
        }
    }

    const sunX = width * (dark ? 0.73 : 0.68);
    const sunY = height * (dark ? 0.55 : 0.49);
    const glow = context.createRadialGradient(sunX, sunY, 0, sunX, sunY, dark ? 190 : 230);
    glow.addColorStop(0, dark ? 'rgba(255, 197, 158, 0.55)' : 'rgba(255, 250, 220, 0.9)');
    glow.addColorStop(0.25, dark ? 'rgba(168, 141, 214, 0.25)' : 'rgba(255, 224, 166, 0.3)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);

    const horizon = context.createLinearGradient(0, height * 0.52, 0, height * 0.76);
    horizon.addColorStop(0, 'rgba(255, 255, 255, 0)');
    horizon.addColorStop(0.5, dark ? 'rgba(145, 128, 190, 0.12)' : 'rgba(255, 238, 202, 0.25)');
    horizon.addColorStop(1, 'rgba(255, 255, 255, 0)');
    context.fillStyle = horizon;
    context.fillRect(0, height * 0.52, width, height * 0.24);

    const texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.name = `${theme}-studio-skybox`;
    return texture;
}

function setSceneBackground(texture, environment = false) {
    scene.background = texture;
    scene.environment = environment ? texture : null;
}

function refreshProceduralSky() {
    if (proceduralSky) proceduralSky.dispose();
    proceduralSky = makeSkyTexture(state.theme);
    if (state.skyboxMode === 'studio') setSceneBackground(proceduralSky);
}

async function setSkybox(mode, { announce = true } = {}) {
    if (!['studio', 'day', 'night'].includes(mode)) return false;
    const request = ++skyboxRequest;
    state.skyboxMode = mode;
    ui.skyboxSelector.value = mode;
    if (mode === 'studio') {
        setSceneBackground(proceduralSky);
        if (announce) setStatus('Studio gradient skybox active.');
        return true;
    }
    try {
        let texture = hdrCache.get(mode);
        if (!texture) {
            if (announce) setStatus(`Loading ${mode} HDRI skybox…`);
            texture = await new RGBELoader().loadAsync(HDR_FILES[mode]);
            texture.mapping = THREE.EquirectangularReflectionMapping;
            texture.name = `${mode}-hdri-skybox`;
            hdrCache.set(mode, texture);
        }
        if (request !== skyboxRequest) return false;
        setSceneBackground(texture, true);
        if (announce) setStatus(`${mode === 'day' ? 'Day' : 'Night'} HDRI skybox loaded offline.`);
    } catch (error) {
        if (request !== skyboxRequest) return false;
        setSceneBackground(proceduralSky);
        const message = `HDR skybox unavailable; using offline studio gradient.`;
        setStatus(message, { error: true });
    }
    return true;
}

function updateLights() {
    if (state.theme === 'dark') {
        hemisphereLight.color.set(0xb6e4ff);
        hemisphereLight.groundColor.set(0x14203a);
        hemisphereLight.intensity = 1.7;
        keyLight.intensity = 2.1;
        rimLight.intensity = 32;
    } else {
        hemisphereLight.color.set(0xffffff);
        hemisphereLight.groundColor.set(0xa9b9d1);
        hemisphereLight.intensity = 2.1;
        keyLight.intensity = 2.4;
        rimLight.intensity = 18;
    }
}

function setTheme(theme, { announce = true } = {}) {
    state.theme = theme === 'light' ? 'light' : 'dark';
    document.body.dataset.theme = state.theme;
    ui.themeLabel.textContent = state.theme === 'dark' ? 'Dark' : 'Light';
    ui.themeSwitch.setAttribute('aria-label', `Switch theme (currently ${state.theme})`);
    ui.themeSwitch.querySelector('.theme-symbol').textContent = state.theme === 'dark' ? '☾' : '☀';
    updateLights();
    buildGrid();
    refreshProceduralSky();
    updateRoutePath();
    updateSelectionHelper();
    if (state.skyboxMode !== 'studio') {
        void setSkybox(state.theme === 'dark' ? 'night' : 'day', { announce: false });
    } else {
        setSceneBackground(proceduralSky);
    }
    if (announce) setStatus(`${state.theme === 'dark' ? 'Dark' : 'Light'} theme active.`);
    return state.theme;
}

function toggleTheme() {
    return setTheme(state.theme === 'dark' ? 'light' : 'dark');
}

function setNavigationMode(mode, announce = true) {
    state.navigationMode = mode === 'pan' ? 'pan' : 'orbit';
    controls.mouseButtons.LEFT = state.navigationMode === 'pan' ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
    controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    controls.touches.ONE = state.navigationMode === 'pan' ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    controls.enablePan = true;
    const orbit = state.navigationMode === 'orbit';
    ui.orbitMode.classList.toggle('is-active', orbit);
    ui.panMode.classList.toggle('is-active', !orbit);
    ui.orbitMode.setAttribute('aria-pressed', String(orbit));
    ui.panMode.setAttribute('aria-pressed', String(!orbit));
    if (announce) setStatus(`${orbit ? 'Orbit' : 'Pan'} navigation active; right-drag always pans.`);
    return state.navigationMode;
}

function setTranslateEnabled(enabled) {
    state.translateEnabled = Boolean(enabled);
    ui.translateToggle.classList.toggle('is-on', state.translateEnabled);
    ui.translateToggle.setAttribute('aria-pressed', String(state.translateEnabled));
    ui.translateToggle.textContent = `Translate gizmo: ${state.translateEnabled ? 'On' : 'Off'}`;
    updateSelectionAttachment();
    setStatus(`Translate gizmo ${state.translateEnabled ? 'enabled' : 'disabled'}.`);
    return state.translateEnabled;
}

function setGridVisible(visible) {
    state.gridVisible = Boolean(visible);
    if (grid) grid.visible = state.gridVisible;
    ui.gridToggle.classList.toggle('is-on', state.gridVisible);
    ui.gridToggle.setAttribute('aria-pressed', String(state.gridVisible));
    ui.gridToggle.textContent = `Grid: ${state.gridVisible ? 'On' : 'Off'}`;
    setStatus(`Grid ${state.gridVisible ? 'shown' : 'hidden'}.`);
    return state.gridVisible;
}

function resetView() {
    camera.position.copy(CAMERA_HOME);
    controls.target.copy(TARGET_HOME);
    controls.update();
    setStatus('Camera view reset.');
}

function captureScreenshot() {
    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const anchor = document.createElement('a');
    anchor.href = dataUrl;
    anchor.download = 'web-render-engine.png';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setStatus('Screenshot saved as web-render-engine.png.');
    return dataUrl;
}

function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
}

function onCanvasPointerDown(event) {
    pointerStart.set(event.clientX, event.clientY);
}

function onCanvasPointerUp(event) {
    if (transformControls.dragging) return;
    if (Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(state.models.map((model) => model.object), true);
    for (const hit of hits) {
        let node = hit.object;
        while (node && !node.userData.modelId) node = node.parent;
        if (node && node.userData.modelId) {
            selectModel(node.userData.modelId);
            return;
        }
    }
}

function animate(now) {
    requestAnimationFrame(animate);
    const delta = Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;
    ambientDecor.visible = state.models.length === 0;
    let timelineChanged = false;
    for (const model of state.models) {
        if (model.playing && !transformControls.dragging) {
            model.time = Math.min(model.time + delta, model.duration);
            if (model.time >= model.duration) model.playing = false;
            applyRoutePosition(model);
            if (model === getSelected()) timelineChanged = true;
        } else if (model.needsSample) {
            applyRoutePosition(model);
            if (model === getSelected()) timelineChanged = true;
        }
    }
    if (timelineChanged) {
        syncTimelineUI();
        updateTranslationFields();
    }
    controls.update();
    updateSelectionHelper();
    renderer.render(scene, camera);
}

ui.loadRouteDemo.addEventListener('click', loadRouteDemo);
ui.modelSelector.addEventListener('change', (event) => selectModel(event.target.value));
ui.modelFile.addEventListener('change', handleFileInput);
ui.loadSampleDuck.addEventListener('click', loadSampleDuck);
ui.themeSwitch.addEventListener('click', toggleTheme);
ui.screenshotButton.addEventListener('click', captureScreenshot);
ui.playButton.addEventListener('click', () => play());
ui.pauseButton.addEventListener('click', () => pause());
ui.restartButton.addEventListener('click', () => restart());
ui.applyRoute.addEventListener('click', applyRouteFromEditor);
ui.resetView.addEventListener('click', resetView);
ui.orbitMode.addEventListener('click', () => setNavigationMode('orbit'));
ui.panMode.addEventListener('click', () => setNavigationMode('pan'));
ui.gridToggle.addEventListener('click', () => setGridVisible(!state.gridVisible));
ui.translateToggle.addEventListener('click', () => setTranslateEnabled(!state.translateEnabled));
ui.skyboxSelector.addEventListener('change', (event) => void setSkybox(event.target.value));

ui.timeSlider.addEventListener('input', (event) => seek(event.target.value, null, { announce: false }));
ui.timeSlider.addEventListener('change', (event) => seek(event.target.value, null, { announce: true }));

for (const [field, axis] of [
    [ui.translateX, 'x'],
    [ui.translateY, 'y'],
    [ui.translateZ, 'z'],
]) {
    field.addEventListener('input', () => {
        const model = getSelected();
        if (!model) return;
        const value = Number(field.value);
        if (!Number.isFinite(value)) return;
        model.playing = false;
        model.needsSample = false;
        model.object.position[axis] = value;
        syncTimelineUI();
        updateTransportState();
        setStatus(`${model.id} translated on ${axis.toUpperCase()} to ${value.toFixed(2)}; timeline paused.`);
    });
}

transformControls.addEventListener('dragging-changed', (event) => {
    controls.enabled = !event.value;
    const model = getSelected();
    if (event.value && model) {
        model.playing = false;
        model.needsSample = false;
        syncTimelineUI();
        setStatus(`Translating ${model.id}; timeline paused.`);
    }
    if (!event.value) updateTranslationFields();
});

transformControls.addEventListener('objectChange', () => {
    const model = getSelected();
    if (!model) return;
    model.playing = false;
    model.needsSample = false;
    updateTranslationFields();
    syncTimelineUI();
});

renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
renderer.domElement.addEventListener('pointerup', onCanvasPointerUp);
window.addEventListener('resize', resize);

const api = {
    getState,
    getModels: () => getState().models,
    getModel: (id) => {
        const model = getModel(id);
        return model ? serializeModel(model) : null;
    },
    loadRouteDemo,
    loadDemoModels: loadRouteDemo,
    addDemoModels: loadRouteDemo,
    addModel,
    loadSampleDuck,
    selectModel,
    play,
    pause,
    restart,
    seek,
    applyRoute: applyRouteFromEditor,
    applyRouteText: (text) => {
        ui.routeJson.value = text;
        return applyRouteFromEditor();
    },
    parseRouteText,
    sampleRoute,
    setTheme,
    toggleTheme,
    setSkybox,
    setNavigationMode,
    setTranslateEnabled,
    setGridVisible,
    resetView,
    captureScreenshot,
    scene,
    camera,
    renderer,
    controls,
    transformControls,
};
Object.defineProperty(api, 'state', { get: getState, enumerable: true });
Object.defineProperty(api, 'models', { get: () => getState().models, enumerable: true });

window.WebRenderEngine = api;
window.__WRE__ = api;
window.__ROUTE_PLAYER__ = api;
window.__WEB_RENDER_ENGINE__ = api;
window.renderEngine = api;
window.THREE = THREE;
window.scene = scene;
window.camera = camera;
window.renderer = renderer;
Object.defineProperty(window, '__APP_STATE__', { get: getState, configurable: true });

setTheme('dark', { announce: false });
setNavigationMode('orbit', false);
buildAmbientDecor();
syncAllUI();
resize();
ui.renderStatusText.textContent = state.webglAvailable ? 'WebGL ready' : 'Canvas fallback';
setStatus('Ready. Load the route demo or a local model to begin.');
requestAnimationFrame(animate);
