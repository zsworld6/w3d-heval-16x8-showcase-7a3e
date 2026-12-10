import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ViewHelper } from 'three/addons/helpers/ViewHelper.js';

import { advanceTimeline, createTimeline, routeToJSON, sampleRoute, validateRoute } from './route-player.js';

const refs = {
    viewport: document.getElementById('viewport'),
    loadDemo: document.getElementById('load-demo'),
    themeToggle: document.getElementById('theme-toggle'),
    screenshot: document.getElementById('screenshot'),
    dropzone: document.getElementById('dropzone'),
    fileInput: document.getElementById('file-input'),
    modelSelect: document.getElementById('model-select'),
    modelCount: document.getElementById('model-count'),
    modelMeta: document.getElementById('model-meta'),
    routeStatus: document.getElementById('route-status'),
    routeJson: document.getElementById('route-json'),
    routeError: document.getElementById('route-error'),
    applyRoute: document.getElementById('apply-route'),
    gridToggle: document.getElementById('grid-toggle'),
    resetView: document.getElementById('reset-view'),
    sceneTitle: document.getElementById('scene-title'),
    sceneStatus: document.getElementById('scene-status'),
    playbackModel: document.getElementById('playback-model'),
    playbackState: document.getElementById('playback-state'),
    timeReadout: document.getElementById('time-readout'),
    timeSlider: document.getElementById('time-slider'),
    play: document.getElementById('play'),
    pause: document.getElementById('pause'),
    restart: document.getElementById('restart'),
    toast: document.getElementById('toast'),
    modeButtons: [...document.querySelectorAll('[data-mode]')],
};

const DEFAULT_CUBE_ROUTE = {
    keyframes: [
        { time: 0, position: [-2.4, 0.7, 0] },
        { time: 2, position: [0, 1.8, -1.2] },
        { time: 4, position: [2.4, 0.7, 0] },
        { time: 6, position: [-2.4, 0.7, 0] },
    ],
};

const DEFAULT_PYRAMID_ROUTE = {
    keyframes: [
        { time: 0, position: [2.4, 0.8, 0.6] },
        { time: 2.5, position: [0, 2.4, 1.4] },
        { time: 5, position: [-2.4, 0.8, 0.6] },
        { time: 8, position: [2.4, 0.8, 0.6] },
    ],
};

const models = new Map();
let selectedId = null;
let theme = localStorage.getItem('wre-theme') === 'light' ? 'light' : 'dark';
let navigationMode = 'orbit';
let gridVisible = true;
let toastTimer = 0;
let themeRequest = 0;
let selectionHelper = null;
let grid = null;
let currentEnvironment = null;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
refs.viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1017);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
camera.position.set(5, 3.4, 7);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 0.9, 0);
orbit.enableDamping = true;
orbit.dampingFactor = 0.08;
orbit.enablePan = true;
orbit.minDistance = 1;
orbit.maxDistance = 40;
orbit.maxPolarAngle = Math.PI / 1.6;
orbit.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
orbit.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

const hemisphere = new THREE.HemisphereLight(0xffffff, 0x334455, 0.6);
scene.add(hemisphere);

const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
keyLight.position.set(5, 8, 4);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -9;
keyLight.shadow.camera.right = 9;
keyLight.shadow.camera.top = 9;
keyLight.shadow.camera.bottom = -9;
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 30;
keyLight.shadow.bias = -0.0004;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x99bbff, 0.55);
fillLight.position.set(-5, 3, -4);
scene.add(fillLight);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.22 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const transform = new TransformControls(camera, renderer.domElement);
transform.setMode('translate');
transform.setSize(0.85);
transform.visible = false;
scene.add(transform);

transform.addEventListener('dragging-changed', (event) => {
    orbit.enabled = !event.value;
    if (event.value) {
        const model = models.get(selectedId);
        if (model) {
            model.timeline.playing = false;
            updatePlaybackUI();
            updateModelMeta();
        }
    }
});

transform.addEventListener('objectChange', () => {
    updateModelMeta();
    selectionHelper?.update();
});

const viewHelper = new ViewHelper(camera, renderer.domElement);
const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
const hdrCache = new Map();

let pointerStart = null;
renderer.domElement.addEventListener('pointerdown', (event) => {
    pointerStart = { x: event.clientX, y: event.clientY };
});
renderer.domElement.addEventListener('pointerup', (event) => {
    if (!pointerStart || renderer.domElement.offsetWidth < 900) return;
    const movement = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
    pointerStart = null;
    if (movement > 5) return;
    if (viewHelper.handleClick(event)) orbit.enabled = false;
});

function routeDuration(route) {
    return route.keyframes[route.keyframes.length - 1].time;
}

function selectedModel() {
    return models.get(selectedId) ?? null;
}

function toast(message, isError = false) {
    refs.toast.textContent = message;
    refs.toast.hidden = false;
    refs.toast.classList.toggle('error', isError);
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
        refs.toast.hidden = true;
    }, 2800);
}

function slugify(name) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'model';
}

function uniqueId(name) {
    const base = slugify(name);
    let candidate = base;
    let suffix = 2;
    while (models.has(candidate)) {
        candidate = `${base}-${suffix}`;
        suffix += 1;
    }
    return candidate;
}

function prepareObject(object, fit = true) {
    const wrapper = new THREE.Group();

    if (fit) {
        const box = new THREE.Box3().setFromObject(object);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const maxDimension = Math.max(size.x, size.y, size.z) || 1;
        const scale = 2.2 / maxDimension;
        const inner = new THREE.Group();
        inner.add(object);
        inner.scale.setScalar(scale);
        inner.position.copy(center).multiplyScalar(-scale);
        wrapper.add(inner);
    } else {
        wrapper.add(object);
    }

    wrapper.traverse((child) => {
        if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
        }
    });

    return wrapper;
}

function parseSplat(buffer) {
    const count = Math.floor(buffer.byteLength / 32);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const view = new DataView(buffer);

    for (let index = 0; index < count; index += 1) {
        const offset = index * 32;
        positions[index * 3] = view.getFloat32(offset, true);
        positions[index * 3 + 1] = view.getFloat32(offset + 4, true);
        positions[index * 3 + 2] = view.getFloat32(offset + 8, true);
        colors[index * 3] = view.getUint8(offset + 24) / 255;
        colors[index * 3 + 1] = view.getUint8(offset + 25) / 255;
        colors[index * 3 + 2] = view.getUint8(offset + 26) / 255;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
        size: 0.045,
        vertexColors: true,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
    });

    return new THREE.Points(geometry, material);
}

function createDemoCube() {
    const geometry = new RoundedBoxGeometry(1.15, 1.15, 1.15, 4, 0.12);
    const material = new THREE.MeshPhysicalMaterial({
        color: 0x39c6b5,
        roughness: 0.28,
        metalness: 0.15,
        clearcoat: 0.6,
        clearcoatRoughness: 0.25,
    });
    const mesh = new THREE.Mesh(geometry, material);
    const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry, 30),
        new THREE.LineBasicMaterial({ color: 0xbffff5, transparent: true, opacity: 0.35 }),
    );
    mesh.add(edges);
    return prepareObject(mesh, false);
}

function createDemoPyramid() {
    const geometry = new THREE.ConeGeometry(0.85, 1.5, 4, 1);
    geometry.rotateY(Math.PI / 4);
    const material = new THREE.MeshPhysicalMaterial({
        color: 0xf2a93b,
        roughness: 0.35,
        metalness: 0.1,
        clearcoat: 0.4,
        clearcoatRoughness: 0.3,
    });
    const mesh = new THREE.Mesh(geometry, material);
    const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry, 20),
        new THREE.LineBasicMaterial({ color: 0xffe3b0, transparent: true, opacity: 0.4 }),
    );
    mesh.add(edges);
    return prepareObject(mesh, false);
}

function addModel(model) {
    models.set(model.id, model);
    scene.add(model.object);
    if (model.route) model.object.position.fromArray(sampleRoute(model.route, 0));
    refreshModelSelector();
}

function refreshModelSelector() {
    refs.modelSelect.innerHTML = '';

    if (models.size === 0) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = 'No models loaded';
        refs.modelSelect.append(option);
        refs.modelSelect.disabled = true;
    } else {
        refs.modelSelect.disabled = false;
        for (const model of models.values()) {
            const option = document.createElement('option');
            option.value = model.id;
            option.textContent = `${model.name} · ${model.id}`;
            refs.modelSelect.append(option);
        }
        refs.modelSelect.value = selectedId ?? models.keys().next().value;
    }

    refs.modelCount.textContent = `${models.size} model${models.size === 1 ? '' : 's'}`;
}

function templateFor(model) {
    const position = model.object.position.toArray().map((component) => Number(component.toFixed(2)));
    return JSON.stringify(
        {
            keyframes: [
                { time: 0, position },
                { time: 4, position: [position[0] + 2, position[1] + 0.6, position[2]] },
            ],
        },
        null,
        2,
    );
}

function setSelectionHelper(object) {
    if (selectionHelper) {
        scene.remove(selectionHelper);
        selectionHelper.geometry.dispose();
        selectionHelper.material.dispose();
        selectionHelper = null;
    }

    if (!object) return;

    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#57d6c4';
    selectionHelper = new THREE.BoxHelper(object, new THREE.Color(accent));
    selectionHelper.material.transparent = true;
    selectionHelper.material.opacity = 0.5;
    scene.add(selectionHelper);
}

function selectModel(id) {
    const model = models.get(id);
    if (!model) return;

    selectedId = id;
    refs.modelSelect.value = id;
    transform.detach();

    if (navigationMode === 'translate') {
        transform.attach(model.object);
        transform.visible = true;
    } else {
        transform.visible = false;
    }

    setSelectionHelper(model.object);
    refs.routeJson.value = model.route ? routeToJSON(model.route) : templateFor(model);
    clearRouteError();
    updateRouteStatus();
    updateModelMeta();
    updatePlaybackUI();
    updateSceneBadge();
}

function updateRouteStatus() {
    const model = selectedModel();
    if (!model) {
        refs.routeStatus.textContent = 'No model';
        return;
    }

    refs.routeStatus.textContent = model.route
        ? `${routeDuration(model.route).toFixed(2)} s · ${model.route.keyframes.length} keys`
        : 'No route';
}

function updateModelMeta() {
    const model = selectedModel();
    if (!model) {
        refs.modelMeta.innerHTML = '<dt>Status</dt><dd>Load a model to begin</dd>';
        return;
    }

    const position = model.object.position;
    const routeText = model.route ? `${routeDuration(model.route).toFixed(2)} s` : 'none';
    refs.modelMeta.innerHTML = `
        <dt>Type</dt><dd>${model.type}</dd>
        <dt>Position</dt><dd>${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)}</dd>
        <dt>Route</dt><dd>${routeText}</dd>
        <dt>Timeline</dt><dd>${model.timeline.playing ? 'playing' : 'paused'}</dd>
    `;
}

function updatePlaybackUI() {
    const model = selectedModel();
    const route = model?.route ?? null;
    const timeline = model?.timeline ?? null;
    const duration = timeline?.duration ?? 0;
    const time = timeline?.time ?? 0;
    const playing = Boolean(timeline?.playing);

    refs.playbackModel.textContent = model ? model.id : 'No model';
    refs.timeReadout.textContent = `${time.toFixed(2)} / ${duration.toFixed(2)} s`;
    refs.timeSlider.max = String(duration);
    refs.timeSlider.value = String(time);
    refs.timeSlider.disabled = !route || duration <= 0;
    refs.timeSlider.style.setProperty('--progress', duration > 0 ? `${(time / duration) * 100}%` : '0%');
    refs.playbackState.textContent = playing ? 'Playing' : 'Paused';
    refs.playbackState.classList.toggle('playing', playing);
    refs.play.disabled = !route || duration <= 0 || playing;
    refs.pause.disabled = !route || !playing;
    refs.restart.disabled = !route || duration <= 0;
}

function updateSceneBadge(playingCount = 0) {
    const model = selectedModel();
    refs.sceneTitle.textContent = model ? model.name : 'Empty scene';
    refs.sceneStatus.textContent =
        models.size === 0
            ? 'Load a model or the route demo'
            : `${models.size} model${models.size === 1 ? '' : 's'} · ${playingCount > 0 ? `${playingCount} playing` : 'ready'}`;
}

function showRouteError(message) {
    refs.routeError.textContent = message;
    refs.routeError.hidden = false;
    refs.routeJson.setAttribute('aria-invalid', 'true');
}

function clearRouteError() {
    refs.routeError.textContent = '';
    refs.routeError.hidden = true;
    refs.routeJson.removeAttribute('aria-invalid');
}

function applyRoute() {
    const model = selectedModel();
    if (!model) {
        showRouteError('Select a model before applying a route.');
        return;
    }

    let parsed;
    try {
        parsed = JSON.parse(refs.routeJson.value);
    } catch (error) {
        showRouteError(`Invalid JSON: ${error.message}`);
        return;
    }

    const result = validateRoute(parsed);
    if (!result.ok) {
        showRouteError(result.error);
        return;
    }

    model.route = result.route;
    model.timeline = createTimeline(result.duration);
    model.object.position.fromArray(sampleRoute(model.route, 0));
    clearRouteError();
    updateRouteStatus();
    updateModelMeta();
    updatePlaybackUI();
    selectionHelper?.update();
    toast(`Route applied to ${model.id}`);
}

function applyRoutePosition(model) {
    if (!model.route) return;
    model.object.position.fromArray(sampleRoute(model.route, model.timeline.time));
}

function playSelected() {
    const model = selectedModel();
    if (!model?.route || model.timeline.duration <= 0) return;
    if (model.timeline.time >= model.timeline.duration) model.timeline.time = 0;
    model.timeline.playing = true;
    applyRoutePosition(model);
    updatePlaybackUI();
    updateModelMeta();
}

function pauseSelected() {
    const model = selectedModel();
    if (!model) return;
    model.timeline.playing = false;
    updatePlaybackUI();
    updateModelMeta();
}

function restartSelected() {
    const model = selectedModel();
    if (!model?.route || model.timeline.duration <= 0) return;
    model.timeline.time = 0;
    model.timeline.playing = model.timeline.playing && model.timeline.duration > 0;
    applyRoutePosition(model);
    updatePlaybackUI();
    updateModelMeta();
}

function scrubSelected(value) {
    const model = selectedModel();
    if (!model?.route) return;
    model.timeline.playing = false;
    model.timeline.time = THREE.MathUtils.clamp(Number(value), 0, model.timeline.duration);
    applyRoutePosition(model);
    updatePlaybackUI();
    updateModelMeta();
    selectionHelper?.update();
}

function loadDemo() {
    let added = 0;

    if (!models.has('demo-cube')) {
        const result = validateRoute(DEFAULT_CUBE_ROUTE);
        addModel({
            id: 'demo-cube',
            name: 'Demo cube',
            type: 'demo',
            object: createDemoCube(),
            route: result.route,
            timeline: createTimeline(result.duration),
        });
        added += 1;
    }

    if (!models.has('demo-pyramid')) {
        const result = validateRoute(DEFAULT_PYRAMID_ROUTE);
        addModel({
            id: 'demo-pyramid',
            name: 'Demo pyramid',
            type: 'demo',
            object: createDemoPyramid(),
            route: result.route,
            timeline: createTimeline(result.duration),
        });
        added += 1;
    }

    selectModel('demo-cube');
    resetView();
    toast(added > 0 ? 'Route demo loaded' : 'Route demo already loaded');
}

async function loadFile(file) {
    const extension = file.name.split('.').pop()?.toLowerCase();
    const supported = ['glb', 'gltf', 'obj', 'fbx', 'splat'];
    if (!supported.includes(extension)) {
        toast(`Unsupported format: ${file.name}`, true);
        return;
    }

    const url = URL.createObjectURL(file);

    try {
        let object;
        if (extension === 'glb' || extension === 'gltf') {
            const gltf = await new GLTFLoader().loadAsync(url);
            object = gltf.scene;
        } else if (extension === 'obj') {
            object = await new OBJLoader().loadAsync(url);
        } else if (extension === 'fbx') {
            object = await new FBXLoader().loadAsync(url);
        } else {
            object = parseSplat(await file.arrayBuffer());
        }

        const wrapper = prepareObject(object);
        const id = uniqueId(file.name.replace(/\.[^.]+$/, ''));
        addModel({
            id,
            name: file.name,
            type: extension,
            object: wrapper,
            route: null,
            timeline: createTimeline(0),
        });
        selectModel(id);
        toast(`Loaded ${file.name}`);
    } catch (error) {
        toast(`Could not load ${file.name}: ${error.message}`, true);
    } finally {
        URL.revokeObjectURL(url);
    }
}

function rebuildGrid() {
    if (grid) {
        scene.remove(grid);
        grid.geometry.dispose();
        grid.material.dispose();
    }

    const centerColor = theme === 'dark' ? 0x57d6c4 : 0x0f9d8f;
    const lineColor = theme === 'dark' ? 0x2a3644 : 0xb9c6d4;
    grid = new THREE.GridHelper(40, 40, centerColor, lineColor);
    grid.material.transparent = true;
    grid.material.opacity = theme === 'dark' ? 0.34 : 0.5;
    grid.position.y = 0.002;
    grid.visible = gridVisible;
    scene.add(grid);
}

async function applyTheme(nextTheme) {
    theme = nextTheme;
    document.documentElement.dataset.theme = nextTheme;
    localStorage.setItem('wre-theme', nextTheme);
    refs.themeToggle.setAttribute('aria-label', nextTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    renderer.toneMappingExposure = nextTheme === 'dark' ? 1 : 1.1;
    hemisphere.intensity = nextTheme === 'dark' ? 0.55 : 0.8;
    keyLight.intensity = nextTheme === 'dark' ? 2 : 2.4;
    scene.background = new THREE.Color(nextTheme === 'dark' ? 0x0b1017 : 0xdfe7ee);
    rebuildGrid();
    setSelectionHelper(selectedModel()?.object ?? null);

    const request = ++themeRequest;
    const path =
        nextTheme === 'dark'
            ? './assets/kloppenheim_02_puresky_2k.hdr'
            : './assets/kloofendal_28d_misty_puresky_2k.hdr';

    try {
        let texture = hdrCache.get(path);
        if (!texture) {
            texture = await new RGBELoader().loadAsync(path);
            texture.mapping = THREE.EquirectangularReflectionMapping;
            hdrCache.set(path, texture);
        }

        if (request !== themeRequest) return;

        scene.background = texture;
        scene.backgroundIntensity = nextTheme === 'dark' ? 0.55 : 0.9;
        scene.backgroundBlurriness = 0;
        const environment = pmrem.fromEquirectangular(texture).texture;
        if (currentEnvironment) currentEnvironment.dispose();
        currentEnvironment = environment;
        scene.environment = environment;
    } catch (error) {
        if (request === themeRequest) toast('Skybox unavailable; using studio background.', true);
    }
}

function setNavigationMode(nextMode) {
    navigationMode = nextMode;
    refs.modeButtons.forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.mode === nextMode));
    });

    if (nextMode === 'pan') {
        orbit.mouseButtons.LEFT = THREE.MOUSE.PAN;
        orbit.touches.ONE = THREE.TOUCH.PAN;
    } else {
        orbit.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
        orbit.touches.ONE = THREE.TOUCH.ROTATE;
    }
    orbit.mouseButtons.RIGHT = THREE.MOUSE.PAN;

    const model = selectedModel();
    if (nextMode === 'translate' && model) {
        transform.attach(model.object);
        transform.visible = true;
    } else {
        transform.detach();
        transform.visible = false;
    }
}

function resetView() {
    camera.position.set(5, 3.4, 7);
    orbit.target.set(0, 0.9, 0);
    orbit.update();
}

function takeScreenshot() {
    renderer.render(scene, camera);
    if (renderer.domElement.offsetWidth >= 900) viewHelper.render(renderer);

    renderer.domElement.toBlob((blob) => {
        if (!blob) {
            toast('Screenshot failed.', true);
            return;
        }

        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `web-render-engine-${Date.now()}.png`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast('Screenshot saved');
    }, 'image/png');
}

function resize() {
    const width = refs.viewport.clientWidth;
    const height = refs.viewport.clientHeight;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
}

let lastFrame = performance.now();

function animate(now) {
    requestAnimationFrame(animate);
    const delta = Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;

    let playingCount = 0;
    for (const model of models.values()) {
        if (model.route && model.timeline.playing) {
            advanceTimeline(model.timeline, delta);
            applyRoutePosition(model);
            if (model.id === selectedId) {
                updatePlaybackUI();
                updateModelMeta();
            }
        }
        if (model.timeline.playing) playingCount += 1;
    }

    if (viewHelper.animating) {
        viewHelper.update(delta);
        orbit.target.copy(viewHelper.center);
        if (!viewHelper.animating) orbit.enabled = true;
    }

    orbit.update();
    selectionHelper?.update();
    viewHelper.center.copy(orbit.target);
    renderer.render(scene, camera);
    if (renderer.domElement.offsetWidth >= 900) viewHelper.render(renderer);
    updateSceneBadge(playingCount);
}

refs.loadDemo.addEventListener('click', loadDemo);
refs.themeToggle.addEventListener('click', () => applyTheme(theme === 'dark' ? 'light' : 'dark'));
refs.screenshot.addEventListener('click', takeScreenshot);
refs.applyRoute.addEventListener('click', applyRoute);
refs.play.addEventListener('click', playSelected);
refs.pause.addEventListener('click', pauseSelected);
refs.restart.addEventListener('click', restartSelected);
refs.timeSlider.addEventListener('input', (event) => scrubSelected(event.target.value));
refs.modelSelect.addEventListener('change', (event) => selectModel(event.target.value));
refs.resetView.addEventListener('click', resetView);
refs.gridToggle.addEventListener('click', () => {
    gridVisible = !gridVisible;
    if (grid) grid.visible = gridVisible;
    refs.gridToggle.setAttribute('aria-pressed', String(gridVisible));
});
refs.modeButtons.forEach((button) => {
    button.addEventListener('click', () => setNavigationMode(button.dataset.mode));
});
refs.fileInput.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (file) loadFile(file);
    event.target.value = '';
});

['dragenter', 'dragover'].forEach((eventName) => {
    refs.dropzone.addEventListener(eventName, (event) => {
        event.preventDefault();
        refs.dropzone.classList.add('dragover');
    });
});
['dragleave', 'drop'].forEach((eventName) => {
    refs.dropzone.addEventListener(eventName, (event) => {
        event.preventDefault();
        refs.dropzone.classList.remove('dragover');
    });
});
refs.dropzone.addEventListener('drop', (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (file) loadFile(file);
});
refs.viewport.addEventListener('dragover', (event) => event.preventDefault());
refs.viewport.addEventListener('drop', (event) => {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0];
    if (file) loadFile(file);
});

new ResizeObserver(resize).observe(refs.viewport);

async function initialize() {
    resize();
    setNavigationMode('orbit');
    rebuildGrid();
    updatePlaybackUI();
    updateModelMeta();
    updateSceneBadge();
    requestAnimationFrame(animate);
    applyTheme(theme);

    try {
        const gltf = await new GLTFLoader().loadAsync('./assets/duck_model.glb');
        const wrapper = prepareObject(gltf.scene);
        wrapper.position.set(0, 0.9, -2.8);
        addModel({
            id: 'sample-duck',
            name: 'Sample duck',
            type: 'glb',
            object: wrapper,
            route: null,
            timeline: createTimeline(0),
        });
        selectModel('sample-duck');
        toast('Sample duck loaded · try Load route demo');
    } catch (error) {
        refreshModelSelector();
        updatePlaybackUI();
        updateSceneBadge();
        toast('Could not load the sample duck.', true);
    }
}

window.__WRE__ = {
    models,
    renderer,
    scene,
    camera,
    orbit,
    transform,
    sampleRoute,
    validateRoute,
    loadDemo,
    selectModel,
    applyRoute,
    get selectedId() {
        return selectedId;
    },
    get theme() {
        return theme;
    },
};

initialize();
