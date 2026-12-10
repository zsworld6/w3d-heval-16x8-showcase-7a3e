import * as THREE from 'three';

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const viewport = document.querySelector('#viewport');
const themeToggle = document.querySelector('#theme-toggle');
const themeLabel = document.querySelector('#theme-label');
const screenshotButton = document.querySelector('#screenshot-button');
const loadDemoButton = document.querySelector('#load-demo-button');
const browseModelButton = document.querySelector('#browse-model-button');
const modelFileInput = document.querySelector('#model-file-input');
const sourceStatus = document.querySelector('#source-status');
const modelCount = document.querySelector('#model-count');
const modelSelect = document.querySelector('#model-select');
const selectedModelBadge = document.querySelector('#selected-model-badge');
const routeJson = document.querySelector('#route-json');
const applyRouteButton = document.querySelector('#apply-route-button');
const routeFeedback = document.querySelector('#route-feedback');
const timeSlider = document.querySelector('#time-slider');
const timeReadout = document.querySelector('#time-readout');
const playState = document.querySelector('#play-state');
const startTime = document.querySelector('#start-time');
const endTime = document.querySelector('#end-time');
const playButton = document.querySelector('#play-button');
const pauseButton = document.querySelector('#pause-button');
const restartButton = document.querySelector('#restart-button');
const keyframeCount = document.querySelector('#keyframe-count');
const toast = document.querySelector('#toast');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
    46,
    window.innerWidth / window.innerHeight,
    0.08,
    180,
);
camera.position.set(5.7, 4.25, 7.4);

const renderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.03;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

const orbitControls = new OrbitControls(camera, renderer.domElement);
orbitControls.target.set(0, 0.78, 0);
orbitControls.enableDamping = true;
orbitControls.dampingFactor = 0.075;
orbitControls.enablePan = true;
orbitControls.minDistance = 2.3;
orbitControls.maxDistance = 29;
orbitControls.maxPolarAngle = Math.PI / 2.03;
orbitControls.update();

const transformControls = new TransformControls(camera, renderer.domElement);
transformControls.setMode('translate');
transformControls.setSpace('world');
transformControls.setSize(0.82);
scene.add(transformControls);

transformControls.addEventListener('dragging-changed', (event) => {
    orbitControls.enabled = !event.value;
    const model = getSelectedModel();
    if (model && event.value) {
        model.playing = false;
        updatePlaybackUI();
    }
});

const hemisphereLight = new THREE.HemisphereLight(0xeaf6ff, 0x1b2030, 1.35);
scene.add(hemisphereLight);

const keyLight = new THREE.DirectionalLight(0xffe1c2, 2.45);
keyLight.position.set(6.5, 10, 4.5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1536, 1536);
keyLight.shadow.camera.left = -11;
keyLight.shadow.camera.right = 11;
keyLight.shadow.camera.top = 11;
keyLight.shadow.camera.bottom = -11;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 30;
keyLight.shadow.bias = -0.00035;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x73e5ff, 1.6);
rimLight.position.set(-7, 5.8, -5);
scene.add(rimLight);

const warmLight = new THREE.PointLight(0xff9c55, 12, 24, 2);
warmLight.position.set(-4.1, 2.2, 4.8);
scene.add(warmLight);

const groundMaterial = new THREE.MeshStandardMaterial({
    color: 0x101827,
    roughness: 0.9,
    metalness: 0.04,
    transparent: true,
    opacity: 0.76,
});
const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), groundMaterial);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.014;
ground.receiveShadow = true;
scene.add(ground);

const gridGroup = new THREE.Group();
scene.add(gridGroup);

const routePreviewGroup = new THREE.Group();
scene.add(routePreviewGroup);

const modelRoot = new THREE.Group();
scene.add(modelRoot);

const models = [];
let selectedModelId = null;
let toastTimer = 0;
let environmentRequest = 0;
let isLoadingModel = false;
const environmentCache = new Map();

const demoSpecs = [
    {
        id: 'demo-cube',
        label: 'Demo cube',
        accent: 0xffb15f,
        route: {
            duration: 8,
            keyframes: [
                { time: 0, position: [-2.45, 0, -0.45] },
                { time: 2.6, position: [-0.8, 0.52, 0.35] },
                { time: 5.15, position: [1.15, 0, 0.12] },
                { time: 8, position: [2.45, 0.38, -0.58] },
            ],
        },
        create: createDemoCube,
    },
    {
        id: 'demo-pyramid',
        label: 'Demo pyramid',
        accent: 0x63e6d0,
        route: {
            duration: 8,
            keyframes: [
                { time: 0, position: [2.5, 0, 1.1] },
                { time: 2.2, position: [0.9, 0.7, 0.76] },
                { time: 5.55, position: [-1.35, 0, 0.94] },
                { time: 8, position: [-2.45, 0.36, 0.18] },
            ],
        },
        create: createDemoPyramid,
    },
];

function createDemoCube() {
    const root = new THREE.Group();
    const geometry = new RoundedBoxGeometry(1.08, 1.08, 1.08, 5, 0.09);
    const material = new THREE.MeshStandardMaterial({
        color: 0xffa25c,
        roughness: 0.32,
        metalness: 0.16,
        emissive: 0x2a1205,
        emissiveIntensity: 0.45,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = 0.54;
    mesh.rotation.y = Math.PI * 0.14;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);

    const edgeMaterial = new THREE.LineBasicMaterial({
        color: 0xffd9ad,
        transparent: true,
        opacity: 0.25,
    });
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 28), edgeMaterial);
    edge.position.copy(mesh.position);
    edge.rotation.copy(mesh.rotation);
    root.add(edge);
    return root;
}

function createDemoPyramid() {
    const root = new THREE.Group();
    const geometry = new THREE.ConeGeometry(0.92, 1.68, 4, 1);
    const material = new THREE.MeshStandardMaterial({
        color: 0x58d9c5,
        roughness: 0.3,
        metalness: 0.35,
        emissive: 0x05201d,
        emissiveIntensity: 0.8,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = 0.84;
    mesh.rotation.y = Math.PI / 4;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);

    const edgeMaterial = new THREE.LineBasicMaterial({
        color: 0xb7fff3,
        transparent: true,
        opacity: 0.42,
    });
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 18), edgeMaterial);
    edge.position.copy(mesh.position);
    edge.rotation.copy(mesh.rotation);
    root.add(edge);
    return root;
}

function cloneRoute(route) {
    return {
        duration: route.duration,
        keyframes: route.keyframes.map((keyframe) => ({
            time: keyframe.time,
            position: [...keyframe.position],
        })),
    };
}

function defaultRouteForLocalModel() {
    return {
        duration: 6,
        keyframes: [
            { time: 0, position: [0, 0, 0] },
            { time: 3, position: [0, 0.28, 0] },
            { time: 6, position: [0, 0, 0] },
        ],
    };
}

function makeUniqueId(baseId) {
    const normalized =
        baseId
            .toLowerCase()
            .replace(/\.[^.]+$/, '')
            .replace(/[^a-z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'model';
    const used = new Set(models.map((model) => model.id));
    if (!used.has(normalized)) return normalized;

    let suffix = 2;
    while (used.has(`${normalized}-${suffix}`)) suffix += 1;
    return `${normalized}-${suffix}`;
}

function addModel({ id, label, root, accent, route, sourceName = '' }) {
    const model = {
        id,
        label,
        root,
        accent,
        route: cloneRoute(route),
        time: 0,
        playing: false,
        sourceName,
    };
    root.userData.modelId = id;
    root.position.fromArray(route.keyframes[0].position);
    edgeMaterialForRoot(root, accent);
    modelRoot.add(root);
    models.push(model);
    return model;
}

function edgeMaterialForRoot(root, accent) {
    root.traverse((child) => {
        if (child.isMesh && child.material instanceof THREE.MeshStandardMaterial) {
            child.userData.baseEmissive = child.material.emissive.clone();
        }
    });
    root.userData.accent = accent;
}

function addRouteDemo({ announce = true } = {}) {
    const existingIds = new Set(models.map((model) => model.id));
    const added = [];

    for (const spec of demoSpecs) {
        if (existingIds.has(spec.id)) continue;
        const root = spec.create();
        const model = addModel({
            id: spec.id,
            label: spec.label,
            root,
            accent: spec.accent,
            route: spec.route,
        });
        added.push(model);
        existingIds.add(spec.id);
    }

    refreshModelUI(added[0]?.id ?? selectedModelId);
    if (added.length > 0) {
        setSourceStatus(`${added.length} demo route${added.length === 1 ? '' : 's'} ready`);
        if (announce) {
            showToast(`Loaded ${added.map((model) => model.id).join(' + ')}`);
        }
    } else {
        setSourceStatus('Demo routes are already loaded');
        if (announce) showToast('Demo routes are already loaded');
    }
}

function getSelectedModel() {
    return models.find((model) => model.id === selectedModelId) ?? null;
}

function rebuildModelSelect(preferredId = selectedModelId) {
    modelSelect.innerHTML = '';

    if (models.length === 0) {
        const option = document.createElement('option');
        option.textContent = 'No models loaded';
        option.value = '';
        modelSelect.append(option);
        modelSelect.disabled = true;
        selectedModelId = null;
        return;
    }

    for (const model of models) {
        const option = document.createElement('option');
        option.value = model.id;
        option.textContent = `${model.id} · ${model.route.duration.toFixed(2)}s`;
        modelSelect.append(option);
    }

    const nextId = models.some((model) => model.id === preferredId)
        ? preferredId
        : models[models.length - 1].id;
    selectedModelId = nextId;
    modelSelect.value = nextId;
    modelSelect.disabled = false;
}

function refreshModelUI(preferredId = selectedModelId) {
    rebuildModelSelect(preferredId);
    modelCount.textContent = `${models.length} model${models.length === 1 ? '' : 's'}`;
    syncSelectedModel();
}

function selectModel(id) {
    if (!models.some((model) => model.id === id)) return;
    selectedModelId = id;
    modelSelect.value = id;
    syncSelectedModel();
}

function syncSelectedModel() {
    const model = getSelectedModel();
    clearRouteFeedback();

    if (!model) {
        selectedModelBadge.textContent = 'No model';
        routeJson.value = '';
        routeJson.disabled = true;
        applyRouteButton.disabled = true;
        transformControls.detach();
        rebuildRoutePreview(null);
        updatePlaybackUI();
        return;
    }

    routeJson.disabled = false;
    applyRouteButton.disabled = false;
    selectedModelBadge.textContent = model.id;
    routeJson.value = routeToJSON(model.route);
    transformControls.attach(model.root);
    rebuildRoutePreview(model);
    updatePlaybackUI();
}

function routeToJSON(route) {
    return JSON.stringify(route, null, 2);
}

function updateModelCountOnly() {
    modelCount.textContent = `${models.length} model${models.length === 1 ? '' : 's'}`;
}

function updateModelOptionLabel(model) {
    const option = Array.from(modelSelect.options).find((entry) => entry.value === model.id);
    if (option) option.textContent = `${model.id} · ${model.route.duration.toFixed(2)}s`;
}

function sampleRoute(route, time) {
    const keyframes = route.keyframes;
    if (time <= keyframes[0].time) return keyframes[0].position;
    const last = keyframes[keyframes.length - 1];
    if (time >= last.time) return last.position;

    for (let index = 0; index < keyframes.length - 1; index += 1) {
        const current = keyframes[index];
        const next = keyframes[index + 1];
        if (time < current.time || time > next.time) continue;

        const span = next.time - current.time;
        const alpha = span <= 0 ? 0 : (time - current.time) / span;
        return [
            current.position[0] + (next.position[0] - current.position[0]) * alpha,
            current.position[1] + (next.position[1] - current.position[1]) * alpha,
            current.position[2] + (next.position[2] - current.position[2]) * alpha,
        ];
    }
    return last.position;
}

function applyModelPosition(model) {
    const position = sampleRoute(model.route, model.time);
    model.root.position.set(position[0], position[1], position[2]);
}

function updateTimelineUI(updateSlider = true) {
    const model = getSelectedModel();
    if (!model) {
        timeReadout.textContent = '0.00s / 0.00s';
        endTime.textContent = '0s';
        timeSlider.max = '0';
        timeSlider.value = '0';
        timeSlider.style.setProperty('--fill', '0%');
        timeSlider.disabled = true;
        keyframeCount.textContent = '0 keyframes';
        return;
    }

    const duration = model.route.duration;
    const progress = duration > 0 ? Math.min(1, Math.max(0, model.time / duration)) : 0;
    timeReadout.textContent = `${model.time.toFixed(2)}s / ${duration.toFixed(2)}s`;
    endTime.textContent = `${duration.toFixed(duration % 1 === 0 ? 0 : 1)}s`;
    timeSlider.max = String(duration);
    timeSlider.disabled = false;
    if (updateSlider) timeSlider.value = String(Math.min(model.time, duration));
    timeSlider.style.setProperty('--fill', `${(progress * 100).toFixed(2)}%`);
    keyframeCount.textContent = `${model.route.keyframes.length} keyframe${model.route.keyframes.length === 1 ? '' : 's'}`;
    playState.textContent = model.playing ? 'PLAYING' : 'PAUSED';
    playState.classList.toggle('is-playing', model.playing);
    playButton.classList.toggle('is-active', model.playing);
    playButton.setAttribute('aria-pressed', String(model.playing));
}

function updatePlaybackUI() {
    updateTimelineUI(true);
}

function parsePosition(position, keyframeIndex) {
    let values;

    if (Array.isArray(position) && position.length === 3) {
        values = position;
    } else if (
        position &&
        typeof position === 'object' &&
        !Array.isArray(position) &&
        position.x !== undefined &&
        position.y !== undefined &&
        position.z !== undefined
    ) {
        values = [position.x, position.y, position.z];
    } else {
        throw new Error(
            `Keyframe ${keyframeIndex + 1}: position must be [x, y, z] or { x, y, z }.`,
        );
    }

    if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) {
        throw new Error(`Keyframe ${keyframeIndex + 1}: position values must be finite numbers.`);
    }

    return values.map(Number);
}

function validateRouteJSON(text) {
    let route;
    try {
        route = JSON.parse(text);
    } catch (error) {
        throw new Error(`Invalid JSON: ${error.message}`);
    }

    if (!route || typeof route !== 'object' || Array.isArray(route)) {
        throw new Error('Route must be a JSON object.');
    }

    if (typeof route.duration !== 'number' || !Number.isFinite(route.duration) || route.duration <= 0) {
        throw new Error('duration must be a positive finite number.');
    }

    if (!Array.isArray(route.keyframes) || route.keyframes.length < 2) {
        throw new Error('keyframes must contain at least two keyframes.');
    }

    const keyframes = route.keyframes.map((keyframe, index) => {
        if (!keyframe || typeof keyframe !== 'object' || Array.isArray(keyframe)) {
            throw new Error(`Keyframe ${index + 1} must be an object.`);
        }

        if (
            typeof keyframe.time !== 'number' ||
            !Number.isFinite(keyframe.time) ||
            keyframe.time < 0 ||
            keyframe.time > route.duration
        ) {
            throw new Error(
                `Keyframe ${index + 1}: time must be a finite number between 0 and duration.`,
            );
        }

        return {
            time: keyframe.time,
            position: parsePosition(keyframe.position, index),
        };
    });

    keyframes.sort((a, b) => a.time - b.time);
    for (let index = 1; index < keyframes.length; index += 1) {
        if (keyframes[index].time === keyframes[index - 1].time) {
            throw new Error('Keyframe times must be unique.');
        }
    }

    return {
        duration: route.duration,
        keyframes,
    };
}

function setRouteFeedback(message, type = '') {
    routeFeedback.textContent = message;
    routeFeedback.classList.toggle('is-error', type === 'error');
    routeFeedback.classList.toggle('is-success', type === 'success');
    routeJson.setAttribute('aria-invalid', String(type === 'error'));
}

function clearRouteFeedback() {
    routeFeedback.textContent = '';
    routeFeedback.classList.remove('is-error', 'is-success');
    routeJson.removeAttribute('aria-invalid');
}

function applyRouteFromEditor() {
    const model = getSelectedModel();
    if (!model) {
        setRouteFeedback('Load a model before applying a route.', 'error');
        return;
    }

    let route;
    try {
        route = validateRouteJSON(routeJson.value);
    } catch (error) {
        setRouteFeedback(`Route not applied — ${error.message}`, 'error');
        return;
    }

    model.route = cloneRoute(route);
    model.time = 0;
    model.playing = false;
    applyModelPosition(model);
    routeJson.value = routeToJSON(model.route);
    updateModelOptionLabel(model);
    setRouteFeedback(`Route applied to ${model.id}.`, 'success');
    rebuildRoutePreview(model);
    updatePlaybackUI();
    showToast(`Applied route to ${model.id}`);
}

function rebuildRoutePreview(model) {
    while (routePreviewGroup.children.length > 0) {
        const child = routePreviewGroup.children.pop();
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
    }

    if (!model) return;

    const color = model.accent;
    const points = model.route.keyframes.map(
        (keyframe) => new THREE.Vector3(...keyframe.position).add(new THREE.Vector3(0, 0.035, 0)),
    );
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
    });
    const line = new THREE.Line(geometry, material);
    line.renderOrder = 2;
    routePreviewGroup.add(line);

    const markerGeometry = new THREE.SphereGeometry(0.065, 12, 12);
    const markerMaterial = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
    });
    for (const point of points) {
        const marker = new THREE.Mesh(markerGeometry, markerMaterial);
        marker.position.copy(point);
        marker.renderOrder = 2;
        routePreviewGroup.add(marker);
    }
}

function refreshGrid() {
    while (gridGroup.children.length > 0) {
        const child = gridGroup.children.pop();
        child.geometry?.dispose();
        if (Array.isArray(child.material)) {
            child.material.forEach((material) => material.dispose());
        } else {
            child.material?.dispose();
        }
    }

    const dark = document.body.dataset.theme === 'dark';
    const fine = new THREE.GridHelper(
        40,
        80,
        dark ? 0x9fd8e8 : 0x435f75,
        dark ? 0x546177 : 0x8296a8,
    );
    fine.material.transparent = true;
    fine.material.opacity = dark ? 0.25 : 0.28;
    fine.material.depthWrite = false;
    gridGroup.add(fine);

    const sections = new THREE.GridHelper(
        40,
        8,
        dark ? 0xbdefff : 0x2d485c,
        dark ? 0x8495ad : 0x637d91,
    );
    sections.position.y = 0.002;
    sections.material.transparent = true;
    sections.material.opacity = dark ? 0.47 : 0.38;
    sections.material.depthWrite = false;
    gridGroup.add(sections);
}

function applyTheme(theme, { persist = true } = {}) {
    document.body.dataset.theme = theme;
    themeLabel.textContent = theme === 'dark' ? 'Dark' : 'Light';
    themeToggle.setAttribute(
        'aria-label',
        `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`,
    );
    groundMaterial.color.set(theme === 'dark' ? 0x101827 : 0xdce6ef);
    groundMaterial.opacity = theme === 'dark' ? 0.76 : 0.68;
    refreshGrid();
    loadEnvironment(theme);
    if (persist) showToast(`${theme === 'dark' ? 'Dark' : 'Light'} theme`);
}

async function loadEnvironment(theme) {
    const requestId = ++environmentRequest;
    const fileName =
        theme === 'dark'
            ? 'kloppenheim_02_puresky_2k.hdr'
            : 'kloofendal_28d_misty_puresky_2k.hdr';
    const path = `./assets/${fileName}`;

    try {
        let texture = environmentCache.get(path);
        if (!texture) {
            texture = await new RGBELoader().setDataType(THREE.HalfFloatType).loadAsync(path);
            texture.mapping = THREE.EquirectangularReflectionMapping;
            environmentCache.set(path, texture);
        }
        if (requestId !== environmentRequest) return;

        scene.background = texture;
        scene.environment = texture;
        scene.backgroundBlurriness = theme === 'dark' ? 0.04 : 0.08;
        scene.backgroundIntensity = theme === 'dark' ? 0.9 : 1.02;
    } catch (error) {
        if (requestId !== environmentRequest) return;
        console.warn('Could not load HDR skybox:', error);
        scene.background = new THREE.Color(theme === 'dark' ? 0x0a1220 : 0xdbe8f3);
        scene.environment = null;
    }
}

function setSourceStatus(message, type = '') {
    sourceStatus.textContent = message;
    sourceStatus.classList.toggle('is-error', type === 'error');
}

function showToast(message, type = '') {
    window.clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.toggle('is-error', type === 'error');
    toast.classList.add('is-visible');
    toastTimer = window.setTimeout(() => {
        toast.classList.remove('is-visible');
    }, 3200);
}

function normalizeLoadedObject(object) {
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z);

    if (Number.isFinite(maxDimension) && maxDimension > 0) {
        const scale = 1.9 / maxDimension;
        object.scale.multiplyScalar(scale);
        object.updateMatrixWorld(true);
    }

    box.setFromObject(object);
    const center = box.getCenter(new THREE.Vector3());
    object.position.x -= center.x;
    object.position.z -= center.z;
    object.position.y -= box.min.y;
    object.updateMatrixWorld(true);

    object.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.receiveShadow = true;
        if (Array.isArray(child.material)) {
            child.material.forEach((material) => {
                if ('envMapIntensity' in material) material.envMapIntensity = 1.1;
            });
        } else if (child.material && 'envMapIntensity' in child.material) {
            child.material.envMapIntensity = 1.1;
        }
    });
}

async function loadLocalModel(file) {
    if (!file || isLoadingModel) return;

    const extension = file.name.split('.').pop()?.toLowerCase();
    const supported = new Set(['glb', 'gltf', 'obj', 'fbx']);
    if (!extension || !supported.has(extension)) {
        setSourceStatus('Unsupported file. Choose .glb, .gltf, .obj, or .fbx.', 'error');
        showToast('Unsupported model file', 'error');
        modelFileInput.value = '';
        return;
    }

    isLoadingModel = true;
    browseModelButton.disabled = true;
    setSourceStatus(`Loading ${file.name}…`);
    const objectUrl = URL.createObjectURL(file);

    try {
        let loadedObject;
        if (extension === 'glb' || extension === 'gltf') {
            const gltf = await new GLTFLoader().loadAsync(objectUrl);
            loadedObject = gltf.scene;
        } else if (extension === 'obj') {
            loadedObject = await new OBJLoader().loadAsync(objectUrl);
        } else {
            loadedObject = await new FBXLoader().loadAsync(objectUrl);
        }

        if (!loadedObject) throw new Error('The loader returned an empty scene.');
        normalizeLoadedObject(loadedObject);

        const root = new THREE.Group();
        root.add(loadedObject);
        const id = makeUniqueId(file.name);
        const label = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        const accent = 0x9db8ff;
        const model = addModel({
            id,
            label,
            root,
            accent,
            route: defaultRouteForLocalModel(),
            sourceName: file.name,
        });

        refreshModelUI(model.id);
        updateModelCountOnly();
        applyModelPosition(model);
        setSourceStatus(`Loaded ${file.name} as ${model.id}`);
        showToast(`Loaded ${file.name}`);
    } catch (error) {
        console.error(error);
        const reason = error?.message ? `: ${error.message}` : '';
        setSourceStatus(`Could not load ${file.name}${reason}`, 'error');
        showToast(`Could not load ${file.name}`, 'error');
    } finally {
        URL.revokeObjectURL(objectUrl);
        isLoadingModel = false;
        browseModelButton.disabled = false;
        modelFileInput.value = '';
    }
}

function restartSelectedTimeline() {
    const model = getSelectedModel();
    if (!model) return;
    model.time = 0;
    model.playing = false;
    applyModelPosition(model);
    updatePlaybackUI();
    showToast(`${model.id} reset to 0.00s`);
}

function playSelectedTimeline() {
    const model = getSelectedModel();
    if (!model) return;
    if (model.time >= model.route.duration) model.time = 0;
    model.playing = true;
    applyModelPosition(model);
    updatePlaybackUI();
}

function pauseSelectedTimeline() {
    const model = getSelectedModel();
    if (!model) return;
    model.playing = false;
    updatePlaybackUI();
}

function scrubSelectedTimeline(value) {
    const model = getSelectedModel();
    if (!model) return;
    model.playing = false;
    model.time = Math.min(model.route.duration, Math.max(0, Number(value)));
    applyModelPosition(model);
    updatePlaybackUI();
}

function takeScreenshot() {
    renderer.render(scene, camera);
    renderer.domElement.toBlob((blob) => {
        if (!blob) {
            showToast('Screenshot could not be captured', 'error');
            return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `web-render-engine-${Date.now()}.png`;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast('Screenshot captured');
    }, 'image/png');
}

function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
}

themeToggle.addEventListener('click', () => {
    applyTheme(document.body.dataset.theme === 'dark' ? 'light' : 'dark');
});

screenshotButton.addEventListener('click', takeScreenshot);
loadDemoButton.addEventListener('click', () => addRouteDemo());
browseModelButton.addEventListener('click', () => modelFileInput.click());
modelFileInput.addEventListener('change', () => {
    const file = modelFileInput.files?.[0];
    if (file) loadLocalModel(file);
});
modelSelect.addEventListener('change', () => selectModel(modelSelect.value));
applyRouteButton.addEventListener('click', applyRouteFromEditor);
timeSlider.addEventListener('input', () => scrubSelectedTimeline(timeSlider.value));
playButton.addEventListener('click', playSelectedTimeline);
pauseButton.addEventListener('click', pauseSelectedTimeline);
restartButton.addEventListener('click', restartSelectedTimeline);
window.addEventListener('resize', onResize);

const clock = new THREE.Clock();

function animate() {
    const delta = Math.min(clock.getDelta(), 0.08);
    let selectedAdvanced = false;

    for (const model of models) {
        if (!model.playing) continue;

        const isSelected = model.id === selectedModelId;
        model.time = Math.min(model.route.duration, model.time + delta);
        if (model.time >= model.route.duration) model.playing = false;
        applyModelPosition(model);

        if (isSelected) selectedAdvanced = true;
    }

    if (selectedAdvanced) updateTimelineUI();

    orbitControls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
}

window.webRenderEngine = {
    getModels: () =>
        models.map((model) => ({
            id: model.id,
            label: model.label,
            time: model.time,
            playing: model.playing,
            route: cloneRoute(model.route),
            position: model.root.position.toArray(),
            rotation: model.root.rotation.toArray(),
            scale: model.root.scale.toArray(),
        })),
    getSelectedModelId: () => selectedModelId,
    sampleRoute,
};

applyTheme('dark', { persist: false });
addRouteDemo({ announce: false });
setSourceStatus('Demo routes ready · edit a route or load a model');
animate();
