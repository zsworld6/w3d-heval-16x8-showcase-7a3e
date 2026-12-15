import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import {
    DEMO_CUBE_ROUTE,
    DEMO_PYRAMID_ROUTE,
    RouteValidationError,
    cloneRoute,
    createDefaultRoute,
    formatRoute,
    parseRouteText,
    sampleRoutePosition,
} from './js/route.js';

const SUPPORTED_EXTENSIONS = new Set(['glb', 'gltf', 'obj', 'fbx', 'splat']);
const RESERVED_DEMO_IDS = new Set(['demo-cube', 'demo-pyramid']);
const SKY_PATHS = {
    light: './assets/kloofendal_28d_misty_puresky_2k.hdr',
    dark: './assets/kloppenheim_02_puresky_2k.hdr',
};

const dom = {
    viewport: document.getElementById('viewport'),
    emptyState: document.getElementById('empty-state'),
    themeToggle: document.getElementById('theme-toggle'),
    screenshotButton: document.getElementById('screenshot-button'),
    loadDemoButton: document.getElementById('load-demo-button'),
    modelSelect: document.getElementById('model-select'),
    modelCount: document.getElementById('model-count'),
    modelSource: document.getElementById('model-source'),
    modelPosition: document.getElementById('model-position'),
    modelFile: document.getElementById('model-file'),
    loadSampleButton: document.getElementById('load-sample-button'),
    timeSlider: document.getElementById('time-slider'),
    timeReadout: document.getElementById('time-readout'),
    durationReadout: document.getElementById('duration-readout'),
    durationTick: document.getElementById('duration-tick'),
    timelineModelLabel: document.getElementById('timeline-model-label'),
    playbackStatus: document.getElementById('playback-status'),
    playButton: document.getElementById('play-button'),
    pauseButton: document.getElementById('pause-button'),
    restartButton: document.getElementById('restart-button'),
    routeJson: document.getElementById('route-json'),
    applyRouteButton: document.getElementById('apply-route-button'),
    routeError: document.getElementById('route-error'),
    dropOverlay: document.getElementById('drop-overlay'),
    toast: document.getElementById('toast'),
};

const state = {
    theme: 'light',
    activeModelId: null,
    models: [],
    modelIds: new Set(),
    isMobile: window.innerWidth <= 760,
    hasUserInteracted: false,
    dragDepth: 0,
    toastTimer: null,
    skyCache: new Map(),
    fallbackSkyCache: new Map(),
};

const scene = new THREE.Scene();
scene.background = new THREE.Color('#bdd4e8');
scene.backgroundIntensity = 0.9;

const camera = new THREE.PerspectiveCamera(
    44,
    window.innerWidth / window.innerHeight,
    0.1,
    200,
);
camera.position.set(6.1, 3.3, 10.6);

const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.setAttribute('aria-label', '3D model viewport');
renderer.domElement.tabIndex = 0;
dom.viewport.appendChild(renderer.domElement);

const hemisphereLight = new THREE.HemisphereLight(0xffffff, 0x7d8da5, 1.3);
scene.add(hemisphereLight);

const keyLight = new THREE.DirectionalLight(0xfff6eb, 2.9);
keyLight.position.set(6, 10, 7);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 36;
keyLight.shadow.camera.left = -9;
keyLight.shadow.camera.right = 9;
keyLight.shadow.camera.top = 9;
keyLight.shadow.camera.bottom = -9;
keyLight.shadow.bias = -0.00025;
keyLight.shadow.normalBias = 0.025;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xa6c6ff, 0.8);
rimLight.position.set(-7, 5, -6);
scene.add(rimLight);

const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 46),
    new THREE.ShadowMaterial({ color: 0x13223a, opacity: 0.2 }),
);
shadowPlane.rotation.x = -Math.PI / 2;
shadowPlane.position.y = 0;
shadowPlane.receiveShadow = true;
scene.add(shadowPlane);

let grid = null;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.enablePan = true;
controls.screenSpacePanning = true;
controls.minDistance = 1.2;
controls.maxDistance = 42;
controls.maxPolarAngle = Math.PI / 2 - 0.015;
controls.target.set(0, 0.72, 0);
controls.addEventListener('start', () => {
    state.hasUserInteracted = true;
});
controls.update();

const transform = new TransformControls(camera, renderer.domElement);
transform.setMode('translate');
transform.setSize(0.76);
transform.setSpace('world');
transform.detach();
scene.add(transform);

transform.addEventListener('dragging-changed', (event) => {
    controls.enabled = !event.value;
    if (event.value) {
        const model = getActiveModel();
        if (model && model.playing) {
            model.playing = false;
            syncTimelineUI(model);
            updatePlaybackStatus(model);
        }
    }
});

transform.addEventListener('objectChange', () => {
    const model = getActiveModel();
    if (model) {
        updateModelMeta(model);
    }
});

function getModel(id) {
    return state.models.find((model) => model.id === id) || null;
}

function getActiveModel() {
    return state.activeModelId ? getModel(state.activeModelId) : null;
}

function updateThemeChrome(theme) {
    const isDark = theme === 'dark';
    dom.themeToggle.setAttribute(
        'aria-label',
        isDark ? 'Switch to light theme' : 'Switch to dark theme',
    );
    dom.themeToggle.title = isDark ? 'Switch to light theme' : 'Switch to dark theme';
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
        metaThemeColor.setAttribute('content', isDark ? '#0e192b' : '#e8eef7');
    }
}

function refreshGrid(theme) {
    if (grid) {
        scene.remove(grid);
        grid.geometry.dispose();
        grid.material.dispose();
    }

    const isDark = theme === 'dark';
    grid = new THREE.GridHelper(
        32,
        64,
        isDark ? 0xc8d8f0 : 0x4c607d,
        isDark ? 0x637b9f : 0x8096b2,
    );
    grid.position.y = 0.008;
    grid.material.transparent = true;
    grid.material.opacity = isDark ? 0.5 : 0.46;
    grid.material.depthWrite = false;
    grid.material.toneMapped = false;
    scene.add(grid);
}

function createFallbackSkyTexture(theme) {
    if (state.fallbackSkyCache.has(theme)) {
        return state.fallbackSkyCache.get(theme);
    }

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const context = canvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, 0, canvas.height);

    if (theme === 'dark') {
        gradient.addColorStop(0, '#071120');
        gradient.addColorStop(0.52, '#1b3354');
        gradient.addColorStop(1, '#314662');
    } else {
        gradient.addColorStop(0, '#7caedb');
        gradient.addColorStop(0.55, '#c7dceb');
        gradient.addColorStop(1, '#eef3f8');
    }

    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    state.fallbackSkyCache.set(theme, texture);
    return texture;
}

function loadSky(theme) {
    if (state.skyCache.has(theme)) {
        return state.skyCache.get(theme);
    }

    const promise = (async () => {
        const loader = new RGBELoader();
        const texture = await loader.loadAsync(SKY_PATHS[theme]);
        texture.mapping = THREE.EquirectangularReflectionMapping;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        const pmremGenerator = new THREE.PMREMGenerator(renderer);
        pmremGenerator.compileEquirectangularShader();
        const environmentTarget = pmremGenerator.fromEquirectangular(texture);
        pmremGenerator.dispose();
        return { texture, environmentMap: environmentTarget.texture };
    })();

    state.skyCache.set(theme, promise);
    promise.catch(() => state.skyCache.delete(theme));
    return promise;
}

async function applySky(theme) {
    const isDark = theme === 'dark';
    scene.background = new THREE.Color(isDark ? '#15243a' : '#c6d9eb');
    scene.backgroundIntensity = isDark ? 0.64 : 0.9;

    try {
        const sky = await loadSky(theme);
        if (state.theme !== theme) {
            return;
        }
        scene.background = sky.texture;
        scene.backgroundIntensity = isDark ? 0.64 : 0.9;
        scene.environment = sky.environmentMap;
    } catch (error) {
        console.warn('Skybox could not be loaded; using offline gradient.', error);
        if (state.theme === theme) {
            scene.background = createFallbackSkyTexture(theme);
            scene.environment = null;
        }
    }
}

function applySceneTheme(theme) {
    state.theme = theme;
    document.documentElement.dataset.theme = theme;
    document.body.dataset.theme = theme;
    document.body.classList.toggle('theme-dark', theme === 'dark');
    document.body.classList.toggle('theme-light', theme === 'light');

    const isDark = theme === 'dark';
    renderer.toneMappingExposure = isDark ? 0.82 : 0.92;
    hemisphereLight.color.set(isDark ? 0x93addb : 0xffffff);
    hemisphereLight.groundColor.set(isDark ? 0x101827 : 0x7a879a);
    hemisphereLight.intensity = isDark ? 1.08 : 1.3;
    keyLight.color.set(isDark ? 0xdce8ff : 0xfff6eb);
    keyLight.intensity = isDark ? 2.45 : 2.9;
    rimLight.color.set(isDark ? 0x7caeff : 0xa6c6ff);
    rimLight.intensity = isDark ? 1.35 : 0.8;
    shadowPlane.material.opacity = isDark ? 0.34 : 0.2;

    refreshGrid(theme);
    updateThemeChrome(theme);
    void applySky(theme);
}

function showToast(message, kind = 'info', duration = 2600) {
    window.clearTimeout(state.toastTimer);
    dom.toast.textContent = message;
    dom.toast.dataset.kind = kind;
    dom.toast.hidden = false;
    state.toastTimer = window.setTimeout(() => {
        dom.toast.hidden = true;
    }, duration);
}

function showRouteError(message) {
    dom.routeError.textContent = message;
    dom.routeError.hidden = false;
    dom.routeJson.setAttribute('aria-invalid', 'true');
}

function clearRouteError() {
    dom.routeError.textContent = '';
    dom.routeError.hidden = true;
    dom.routeJson.removeAttribute('aria-invalid');
}

function updateModelCount() {
    dom.modelCount.textContent = `${state.models.length} loaded`;
    dom.emptyState.hidden = state.models.length > 0;
}

function rebuildModelSelector() {
    const currentId =
        state.activeModelId && getModel(state.activeModelId) ? state.activeModelId : null;
    dom.modelSelect.replaceChildren();

    if (state.models.length === 0) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = 'No models loaded';
        dom.modelSelect.appendChild(option);
        dom.modelSelect.value = '';
        state.activeModelId = null;
        return;
    }

    for (const model of state.models) {
        const option = document.createElement('option');
        option.value = model.id;
        option.textContent = model.id;
        dom.modelSelect.appendChild(option);
    }

    const nextId = currentId || state.models[0].id;
    dom.modelSelect.value = nextId;
    state.activeModelId = nextId;
}

function registerModel(model) {
    state.models.push(model);
    state.modelIds.add(model.id);
    rebuildModelSelector();
    updateModelCount();
}

function updateModelMeta(model) {
    if (!model) {
        dom.modelSource.textContent = 'No model selected';
        dom.modelPosition.textContent = 'Position —';
        return;
    }

    dom.modelSource.textContent =
        model.name && model.name !== model.id ? `${model.id} · ${model.name}` : model.id;
    const position = model.object.position;
    dom.modelPosition.textContent = `Position ${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)}`;
}

function updatePlaybackStatus(model) {
    const isPlaying = Boolean(model && model.playing);
    dom.playbackStatus.textContent = isPlaying ? 'Playing' : 'Paused';
    dom.playbackStatus.dataset.state = isPlaying ? 'playing' : 'paused';
    dom.playButton.classList.toggle('is-active', isPlaying);
}

function syncTimelineUI(model) {
    if (!model) {
        dom.timeSlider.min = '0';
        dom.timeSlider.max = '1';
        dom.timeSlider.step = '0.01';
        dom.timeSlider.value = '0';
        dom.timeSlider.style.setProperty('--progress', '0%');
        dom.timeReadout.textContent = '0.00 s';
        dom.durationReadout.textContent = '0.00 s';
        dom.durationTick.textContent = '0 s';
        dom.timelineModelLabel.textContent = 'No selection';
        updateModelMeta(null);
        updatePlaybackStatus(null);
        return;
    }

    const duration = model.route.duration;
    const currentTime = Math.min(Math.max(model.currentTime, 0), duration);
    const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

    dom.timeSlider.min = '0';
    dom.timeSlider.max = String(duration);
    dom.timeSlider.step = '0.01';
    dom.timeSlider.value = String(currentTime);
    dom.timeSlider.style.setProperty('--progress', `${progress}%`);
    dom.timeReadout.textContent = `${currentTime.toFixed(2)} s`;
    dom.durationReadout.textContent = `${duration.toFixed(2)} s`;
    dom.durationTick.textContent = `${Number.isInteger(duration) ? duration : duration.toFixed(1)} s`;
    dom.timelineModelLabel.textContent = model.id;
    updateModelMeta(model);
    updatePlaybackStatus(model);
}

function applyModelRoute(model, time) {
    const [x, y, z] = sampleRoutePosition(model.route, time);
    model.object.position.set(x, y, z);
}

function selectModel(id) {
    const model = getModel(id);
    if (!model) {
        return;
    }

    state.activeModelId = id;
    dom.modelSelect.value = id;
    dom.routeJson.value = formatRoute(model.route);
    clearRouteError();
    transform.detach();
    transform.attach(model.object);
    syncTimelineUI(model);
    renderFrame();
}

function makeUniqueId(base, reserveDemoIds = true) {
    const normalizedBase = base || 'model';
    let candidate = normalizedBase;
    let suffix = 2;

    while (
        state.modelIds.has(candidate) ||
        (reserveDemoIds && RESERVED_DEMO_IDS.has(candidate))
    ) {
        candidate = `${normalizedBase}-${suffix}`;
        suffix += 1;
    }

    return candidate;
}

function slugifyFileName(fileName) {
    const withoutExtension = fileName.replace(/\.[^.]+$/, '');
    const slug = withoutExtension
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return slug || 'model';
}

function buildDemoCube() {
    const object = new THREE.Group();
    object.name = 'demo-cube';
    object.userData.modelId = 'demo-cube';

    const geometry = new RoundedBoxGeometry(1.34, 1.34, 1.34, 3, 0.13);
    const material = new THREE.MeshStandardMaterial({
        color: 0x2f7df6,
        metalness: 0.34,
        roughness: 0.24,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    object.add(mesh);

    const edgeGeometry = new THREE.EdgesGeometry(geometry, 38);
    const edges = new THREE.LineSegments(
        edgeGeometry,
        new THREE.LineBasicMaterial({
            color: 0xcadfff,
            transparent: true,
            opacity: 0.58,
            toneMapped: false,
        }),
    );
    object.add(edges);
    return object;
}

function buildDemoPyramid() {
    const object = new THREE.Group();
    object.name = 'demo-pyramid';
    object.userData.modelId = 'demo-pyramid';

    const geometry = new THREE.ConeGeometry(1.0, 1.42, 4, 1, false);
    geometry.rotateY(Math.PI / 4);
    const material = new THREE.MeshStandardMaterial({
        color: 0xf0a43a,
        metalness: 0.24,
        roughness: 0.3,
        flatShading: true,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    object.add(mesh);

    const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry, 24),
        new THREE.LineBasicMaterial({
            color: 0xffe2a8,
            transparent: true,
            opacity: 0.56,
            toneMapped: false,
        }),
    );
    object.add(edges);
    return object;
}

function createDemoModel(id, route, object) {
    const model = {
        id,
        name: id,
        object,
        route: cloneRoute(route),
        currentTime: 0,
        playing: false,
    };
    applyModelRoute(model, 0);
    scene.add(object);
    registerModel(model);
    return model;
}

function ensureDemoRouteModels() {
    const added = [];

    if (!getModel('demo-cube')) {
        createDemoModel('demo-cube', DEMO_CUBE_ROUTE, buildDemoCube());
        added.push('demo-cube');
    }
    if (!getModel('demo-pyramid')) {
        createDemoModel('demo-pyramid', DEMO_PYRAMID_ROUTE, buildDemoPyramid());
        added.push('demo-pyramid');
    }

    selectModel('demo-cube');
    showToast(
        added.length > 0
            ? `Demo routes loaded: ${added.join(' + ')}`
            : 'Demo routes are already loaded',
    );
}

function configureLoadedMaterials(root) {
    root.traverse((node) => {
        if (node.isMesh) {
            node.castShadow = true;
            node.receiveShadow = true;
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            for (const material of materials) {
                if (material && material.map) {
                    material.map.colorSpace = THREE.SRGBColorSpace;
                }
            }
        }
    });
}

function createLoadedModelWrapper(loadedRoot, label) {
    if (!loadedRoot) {
        throw new Error(`${label} did not produce a 3D object.`);
    }

    configureLoadedMaterials(loadedRoot);
    loadedRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(loadedRoot);

    if (box.isEmpty()) {
        throw new Error(`${label} does not contain visible geometry.`);
    }

    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z);
    const fitScale = maxDimension > 0 ? 2.35 / maxDimension : 1;

    const inner = new THREE.Group();
    inner.add(loadedRoot);
    inner.scale.setScalar(fitScale);
    inner.position.set(-center.x * fitScale, -box.min.y * fitScale, -center.z * fitScale);

    const wrapper = new THREE.Group();
    wrapper.add(inner);
    return wrapper;
}

function parseGltf(data, resourcePath = './assets/') {
    return new Promise((resolve, reject) => {
        const loader = new GLTFLoader();
        loader.parse(
            data,
            resourcePath,
            (gltf) => resolve(gltf.scene),
            (error) =>
                reject(
                    error instanceof Error
                        ? error
                        : new Error(error?.message || 'Unable to parse glTF model.'),
                ),
        );
    });
}

function parseSplatBuffer(buffer) {
    const rowLength = 32;
    const count = Math.floor(buffer.byteLength / rowLength);
    if (count === 0) {
        throw new Error('Splat file contains no splats.');
    }

    const view = new DataView(buffer);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 4);
    const scales = new Float32Array(count);

    for (let index = 0; index < count; index += 1) {
        const offset = index * rowLength;
        const positionIndex = index * 3;
        positions[positionIndex] = view.getFloat32(offset, true);
        positions[positionIndex + 1] = view.getFloat32(offset + 4, true);
        positions[positionIndex + 2] = view.getFloat32(offset + 8, true);

        const rawScaleX = view.getFloat32(offset + 12, true);
        const rawScaleY = view.getFloat32(offset + 16, true);
        const rawScaleZ = view.getFloat32(offset + 20, true);
        const scaleX = Number.isFinite(rawScaleX) ? Math.exp(Math.min(rawScaleX, 4)) : 0.01;
        const scaleY = Number.isFinite(rawScaleY) ? Math.exp(Math.min(rawScaleY, 4)) : 0.01;
        const scaleZ = Number.isFinite(rawScaleZ) ? Math.exp(Math.min(rawScaleZ, 4)) : 0.01;
        scales[index] = Math.max(0.001, Math.max(scaleX, scaleY, scaleZ));

        const colorIndex = index * 4;
        colors[colorIndex] = view.getUint8(offset + 24) / 255;
        colors[colorIndex + 1] = view.getUint8(offset + 25) / 255;
        colors[colorIndex + 2] = view.getUint8(offset + 26) / 255;
        colors[colorIndex + 3] = view.getUint8(offset + 27) / 255;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('splatColor', new THREE.BufferAttribute(colors, 4));
    geometry.setAttribute('splatScale', new THREE.BufferAttribute(scales, 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    const material = new THREE.ShaderMaterial({
        uniforms: {
            pixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        },
        vertexShader: `
            attribute vec4 splatColor;
            attribute float splatScale;
            varying vec4 vSplatColor;
            uniform float pixelRatio;

            void main() {
                vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
                gl_Position = projectionMatrix * viewPosition;
                float scaledSize = splatScale * 420.0 * pixelRatio / max(1.0, -viewPosition.z);
                gl_PointSize = clamp(scaledSize, 1.4, 26.0);
                vSplatColor = splatColor;
            }
        `,
        fragmentShader: `
            varying vec4 vSplatColor;

            void main() {
                vec2 centered = gl_PointCoord - vec2(0.5);
                float distanceSquared = dot(centered, centered);
                if (distanceSquared > 0.25) discard;
                float falloff = smoothstep(0.25, 0.025, distanceSquared);
                float alpha = falloff * vSplatColor.a;
                if (alpha < 0.025) discard;
                gl_FragColor = vec4(vSplatColor.rgb, alpha);
            }
        `,
        transparent: true,
        depthWrite: false,
        depthTest: true,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return points;
}

async function parseModelFile(file) {
    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    if (!SUPPORTED_EXTENSIONS.has(extension)) {
        throw new Error(`Unsupported file format ".${extension || 'unknown'}".`);
    }

    if (extension === 'glb') {
        const buffer = await file.arrayBuffer();
        return parseGltf(buffer, '');
    }
    if (extension === 'gltf') {
        const text = await file.text();
        return parseGltf(text, '');
    }
    if (extension === 'obj') {
        const text = await file.text();
        return new OBJLoader().parse(text);
    }
    if (extension === 'fbx') {
        const buffer = await file.arrayBuffer();
        return new FBXLoader().parse(buffer, '');
    }

    const buffer = await file.arrayBuffer();
    return parseSplatBuffer(buffer);
}

function addLoadedModel(loadedRoot, baseId, fileName) {
    const id = makeUniqueId(baseId);
    const object = createLoadedModelWrapper(loadedRoot, fileName);
    object.name = id;
    object.userData.modelId = id;

    const route = createDefaultRoute([0, 0, 0]);
    const model = {
        id,
        name: fileName,
        object,
        route,
        currentTime: 0,
        playing: false,
    };
    applyModelRoute(model, 0);
    scene.add(object);
    registerModel(model);
    selectModel(id);
    showToast(`Loaded ${fileName} as ${id}`);
}

async function loadFiles(fileList) {
    const files = Array.from(fileList);
    if (files.length === 0) {
        return;
    }

    for (const file of files) {
        showToast(`Loading ${file.name}…`);
        try {
            const loadedRoot = await parseModelFile(file);
            addLoadedModel(loadedRoot, slugifyFileName(file.name), file.name);
        } catch (error) {
            console.error('Model load failed', error);
            const message = error instanceof Error ? error.message : 'Unknown loading error.';
            showToast(`Could not load ${file.name}: ${message}`, 'error', 4200);
        }
    }

    dom.modelFile.value = '';
}

async function loadSampleModel() {
    dom.loadSampleButton.disabled = true;
    showToast('Loading offline sample model…');
    try {
        const response = await fetch('./assets/duck_model.glb');
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const buffer = await response.arrayBuffer();
        const loadedRoot = await parseGltf(buffer, './assets/');
        addLoadedModel(loadedRoot, 'duck-model', 'duck_model.glb');
    } catch (error) {
        console.error('Sample model load failed', error);
        const message = error instanceof Error ? error.message : 'Unknown loading error.';
        showToast(`Could not load sample model: ${message}`, 'error', 4200);
    } finally {
        dom.loadSampleButton.disabled = false;
    }
}

function playActiveModel() {
    const model = getActiveModel();
    if (!model) {
        showToast('Load or select a model before playing a route.');
        return;
    }

    if (model.currentTime >= model.route.duration - 0.0001) {
        model.currentTime = 0;
    }
    model.playing = true;
    applyModelRoute(model, model.currentTime);
    syncTimelineUI(model);
    renderFrame();
}

function pauseActiveModel() {
    const model = getActiveModel();
    if (!model) {
        return;
    }
    model.playing = false;
    syncTimelineUI(model);
}

function restartActiveModel() {
    const model = getActiveModel();
    if (!model) {
        return;
    }
    model.playing = false;
    model.currentTime = 0;
    applyModelRoute(model, 0);
    syncTimelineUI(model);
    renderFrame();
}

function scrubActiveModel(time) {
    const model = getActiveModel();
    if (!model || !Number.isFinite(time)) {
        return;
    }
    model.playing = false;
    model.currentTime = Math.min(Math.max(time, 0), model.route.duration);
    applyModelRoute(model, model.currentTime);
    syncTimelineUI(model);
    renderFrame();
}

function applyRouteFromEditor() {
    const text = dom.routeJson.value;
    let normalizedRoute;

    try {
        normalizedRoute = parseRouteText(text);
    } catch (error) {
        const message =
            error instanceof RouteValidationError ? error.message : 'The route could not be read.';
        showRouteError(message);
        return;
    }

    const model = getActiveModel();
    if (!model) {
        showRouteError('Load or select a model before applying a route.');
        return;
    }

    model.route = normalizedRoute;
    model.currentTime = 0;
    model.playing = false;
    applyModelRoute(model, 0);
    clearRouteError();
    syncTimelineUI(model);
    renderFrame();
    showToast(`Route applied to ${model.id}`);
}

function takeScreenshot() {
    renderFrame();
    const canvas = renderer.domElement;

    if (typeof canvas.toBlob === 'function') {
        canvas.toBlob((blob) => {
            if (!blob) {
                showToast('Screenshot failed.', 'error');
                return;
            }
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'web-render-engine.png';
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            showToast('Screenshot saved');
        }, 'image/png');
        return;
    }

    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = 'web-render-engine.png';
    link.click();
}

function configureViewportCamera(force = false) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const mobile = width <= 760;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;

    if (force || mobile !== state.isMobile || !state.hasUserInteracted) {
        state.isMobile = mobile;
        camera.fov = mobile ? 46 : 44;
        camera.position.set(mobile ? 0.8 : 6.1, mobile ? 4.2 : 3.3, mobile ? 16.4 : 10.6);
        controls.target.set(0, mobile ? 0.25 : 0.72, 0);
        controls.update();
    }

    camera.updateProjectionMatrix();
}

function renderFrame() {
    renderer.render(scene, camera);
}

let lastFrameTime = performance.now();

function animate(now) {
    window.requestAnimationFrame(animate);
    const deltaSeconds = Math.min(Math.max((now - lastFrameTime) / 1000, 0), 0.1);
    lastFrameTime = now;

    let activeModelChanged = false;
    for (const model of state.models) {
        if (!model.playing) {
            continue;
        }

        model.currentTime = Math.min(model.currentTime + deltaSeconds, model.route.duration);
        applyModelRoute(model, model.currentTime);

        if (model.currentTime >= model.route.duration - 0.000001) {
            model.currentTime = model.route.duration;
            model.playing = false;
        }

        if (model.id === state.activeModelId) {
            activeModelChanged = true;
        }
    }

    if (activeModelChanged) {
        syncTimelineUI(getActiveModel());
    }

    controls.update();
    renderer.render(scene, camera);
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPosition = null;

renderer.domElement.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || transform.axis) {
        pointerDownPosition = null;
        return;
    }
    pointerDownPosition = { x: event.clientX, y: event.clientY };
});

renderer.domElement.addEventListener('pointerup', (event) => {
    if (!pointerDownPosition || event.button !== 0) {
        pointerDownPosition = null;
        return;
    }

    const distance = Math.hypot(
        event.clientX - pointerDownPosition.x,
        event.clientY - pointerDownPosition.y,
    );
    pointerDownPosition = null;
    if (distance > 5 || transform.dragging) {
        return;
    }

    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const intersections = raycaster.intersectObjects(
        state.models.map((model) => model.object),
        true,
    );

    if (intersections.length === 0) {
        return;
    }

    let target = intersections[0].object;
    while (target && !target.userData.modelId) {
        target = target.parent;
    }
    if (target && target.userData.modelId) {
        selectModel(target.userData.modelId);
    }
});

dom.themeToggle.addEventListener('click', () => {
    const nextTheme = state.theme === 'light' ? 'dark' : 'light';
    applySceneTheme(nextTheme);
    showToast(nextTheme === 'dark' ? 'Dark theme and night sky' : 'Light theme and day sky');
});

dom.screenshotButton.addEventListener('click', takeScreenshot);
dom.loadDemoButton.addEventListener('click', ensureDemoRouteModels);
dom.loadSampleButton.addEventListener('click', loadSampleModel);

dom.modelFile.addEventListener('change', () => {
    void loadFiles(dom.modelFile.files);
});

dom.modelSelect.addEventListener('change', () => {
    if (dom.modelSelect.value) {
        selectModel(dom.modelSelect.value);
    }
});

dom.timeSlider.addEventListener('input', () => {
    scrubActiveModel(Number(dom.timeSlider.value));
});

dom.playButton.addEventListener('click', playActiveModel);
dom.pauseButton.addEventListener('click', pauseActiveModel);
dom.restartButton.addEventListener('click', restartActiveModel);
dom.applyRouteButton.addEventListener('click', applyRouteFromEditor);
dom.routeJson.addEventListener('input', clearRouteError);

window.addEventListener('dragenter', (event) => {
    if (!Array.from(event.dataTransfer?.types || []).includes('Files')) {
        return;
    }
    event.preventDefault();
    state.dragDepth += 1;
    dom.dropOverlay.hidden = false;
});

window.addEventListener('dragover', (event) => {
    if (!Array.from(event.dataTransfer?.types || []).includes('Files')) {
        return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
});

window.addEventListener('dragleave', (event) => {
    if (!Array.from(event.dataTransfer?.types || []).includes('Files')) {
        return;
    }
    state.dragDepth = Math.max(0, state.dragDepth - 1);
    if (state.dragDepth === 0) {
        dom.dropOverlay.hidden = true;
    }
});

window.addEventListener('drop', (event) => {
    if (!event.dataTransfer?.files?.length) {
        return;
    }
    event.preventDefault();
    state.dragDepth = 0;
    dom.dropOverlay.hidden = true;
    void loadFiles(event.dataTransfer.files);
});

window.addEventListener('resize', () => configureViewportCamera(false));

applySceneTheme('light');
configureViewportCamera(true);
syncTimelineUI(null);
updateModelCount();
loadSky('light')
    .then(() => loadSky('dark'))
    .catch(() => undefined);
window.requestAnimationFrame(animate);

window.__routePlayer = {
    getState() {
        return {
            theme: state.theme,
            activeModelId: state.activeModelId,
            models: state.models.map((model) => ({
                id: model.id,
                position: model.object.position.toArray(),
                rotation: [
                    model.object.rotation.x,
                    model.object.rotation.y,
                    model.object.rotation.z,
                ],
                scale: model.object.scale.toArray(),
                route: cloneRoute(model.route),
                currentTime: model.currentTime,
                playing: model.playing,
            })),
        };
    },
    selectModel,
    play: playActiveModel,
    pause: pauseActiveModel,
    restart: restartActiveModel,
    setTime: scrubActiveModel,
    applyRoute: applyRouteFromEditor,
};
