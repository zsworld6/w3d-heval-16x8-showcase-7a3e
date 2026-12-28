import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

import {
    DEMO_MODEL_SPECS,
    RouteValidationError,
    createDefaultRoute,
    formatRoute,
    parseRouteJson,
    sampleRoutePosition,
    validateRoute,
} from './route-utils.js';

const $ = (id) => document.getElementById(id);
const dom = {
    viewport: $('viewport'),
    themeToggle: $('theme-toggle'),
    themeIconUse: $('theme-icon-use'),
    themeLabel: $('theme-label'),
    screenshotButton: $('screenshot-button'),
    loadRouteDemo: $('load-route-demo'),
    modelSelector: $('model-selector'),
    modelCount: $('model-count'),
    modelList: $('model-list'),
    selectedSource: $('selected-source'),
    browseModels: $('browse-models'),
    localModelInput: $('local-model-input'),
    loadSplatSample: $('load-splat-sample'),
    loadDuckSample: $('load-duck-sample'),
    modelUrlInput: $('model-url-input'),
    loadUrlButton: $('load-url-button'),
    importStatus: $('import-status'),
    sceneToolsDetails: $('scene-tools-details'),
    modeTranslate: $('mode-translate'),
    modeOrbit: $('mode-orbit'),
    transformModeLabel: $('transform-mode-label'),
    posX: $('pos-x'),
    posY: $('pos-y'),
    posZ: $('pos-z'),
    rotationReadout: $('rotation-readout'),
    scaleReadout: $('scale-readout'),
    resetCamera: $('reset-camera'),
    axisGizmo: $('axis-gizmo'),
    playStateBadge: $('play-state-badge'),
    routeColorDot: $('route-color-dot'),
    routeModelName: $('route-model-name'),
    routeDurationBadge: $('route-duration-badge'),
    timeSlider: $('time-slider'),
    currentTime: $('current-time'),
    durationValue: $('duration-value'),
    midTimeLabel: $('mid-time-label'),
    maxTimeLabel: $('max-time-label'),
    playButton: $('play-button'),
    pauseButton: $('pause-button'),
    restartButton: $('restart-button'),
    loopToggle: $('loop-toggle'),
    routeJson: $('route-json'),
    keyframeCount: $('keyframe-count'),
    routeError: $('route-error'),
    applyRoute: $('apply-route'),
    showRoutes: $('show-routes'),
    routeStatus: $('route-status'),
    toastRegion: $('toast-region'),
};

if (window.matchMedia('(max-width: 820px)').matches) {
    dom.sceneToolsDetails.removeAttribute('open');
}

const ACCENT_PALETTE = ['#8b9dff', '#f5c451', '#e879f9', '#60a5fa', '#ff7a59', '#2dd4bf'];
const SUPPORTED_MODEL_EXTENSIONS = new Set(['glb', 'gltf', 'obj', 'fbx', 'stl', 'splat']);
const assetUrl = (relativePath) => new URL(relativePath, document.baseURI).href;

const state = {
    models: [],
    modelMap: new Map(),
    selectedId: null,
    theme: 'dark',
    mode: 'translate',
    showPaths: true,
};

let scene = null;
let camera = null;
let renderer = null;
let orbitControls = null;
let transformControls = null;
let modelsGroup = null;
let routeHelpersGroup = null;
let gridGroup = null;
let stageRings = null;
let hemisphereLight = null;
let keyLight = null;
let fillLight = null;
let gridColors = [];
let webglError = null;

const skyCache = new Map();
const pmremTargets = new Map();
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const axisContext = dom.axisGizmo.getContext('2d');

function getSelectedRecord() {
    return state.selectedId ? state.modelMap.get(state.selectedId) ?? null : null;
}

function extensionOf(name) {
    const clean = String(name).split(/[?#]/)[0];
    const dot = clean.lastIndexOf('.');
    return dot >= 0 ? clean.slice(dot + 1).toLowerCase() : '';
}

function baseName(name) {
    const clean = String(name).split(/[?#]/)[0].split(/[\\/]/).pop() || 'model';
    const extension = extensionOf(clean);
    return extension ? clean.slice(0, -(extension.length + 1)) : clean;
}

function uniqueId(preferred) {
    const clean =
        String(preferred || 'model')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'model';
    const reservedDemoId = DEMO_MODEL_SPECS.some((spec) => spec.id === clean);
    if (!reservedDemoId && !state.modelMap.has(clean)) return clean;
    let suffix = 2;
    while (state.modelMap.has(`${clean}-${suffix}`)) suffix += 1;
    return `${clean}-${suffix}`;
}

function setImportStatus(message, isError = false) {
    dom.importStatus.textContent = message;
    dom.importStatus.classList.toggle('is-error', isError);
}

function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    dom.toastRegion.append(toast);
    window.setTimeout(() => {
        toast.classList.add('is-leaving');
        window.setTimeout(() => toast.remove(), 260);
    }, 2400);
}

function showRouteError(message) {
    dom.routeError.textContent = message;
    dom.routeError.hidden = false;
    dom.routeJson.setAttribute('aria-invalid', 'true');
    dom.routeStatus.classList.remove('is-success');
    dom.routeStatus.textContent = 'Route unchanged — fix the error and apply again.';
}

function clearRouteError() {
    dom.routeError.textContent = '';
    dom.routeError.hidden = true;
    dom.routeJson.removeAttribute('aria-invalid');
}

function createPrimitiveVisual(kind, accent) {
    const root = new THREE.Group();
    const assembly = new THREE.Group();
    let geometry;
    let material;

    if (kind === 'cube') {
        geometry = new RoundedBoxGeometry(1.16, 1.16, 1.16, 4, 0.11);
        material = new THREE.MeshStandardMaterial({
            color: accent,
            roughness: 0.27,
            metalness: 0.14,
            envMapIntensity: 0.85,
        });
        assembly.rotation.y = 0.34;
        assembly.rotation.x = 0.06;
    } else {
        geometry = new THREE.ConeGeometry(1.02, 1.5, 4, 1);
        geometry.rotateY(Math.PI / 4);
        material = new THREE.MeshStandardMaterial({
            color: accent,
            roughness: 0.3,
            metalness: 0.12,
            envMapIntensity: 0.85,
        });
        assembly.rotation.y = 0.2;
    }

    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry, 28),
        new THREE.LineBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.34,
        }),
    );
    mesh.add(edges);
    assembly.add(mesh);
    root.add(assembly);
    return root;
}

function normalizeContent(content, targetMaxDimension = 2) {
    const wrapper = new THREE.Group();
    wrapper.add(content);
    wrapper.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(content);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z);

    if (!box.isEmpty() && Number.isFinite(maxDimension) && maxDimension > 1e-7) {
        content.position.sub(center);
        const scale = targetMaxDimension / maxDimension;
        wrapper.scale.setScalar(scale);
        wrapper.updateMatrixWorld(true);
        wrapper.traverse((child) => {
            const materials = child.material
                ? Array.isArray(child.material)
                    ? child.material
                    : [child.material]
                : [];
            for (const material of materials) {
                if (material.userData?.meanSplatScale) {
                    material.uniforms.uWorldPointSize.value =
                        material.userData.meanSplatScale * scale * 0.82;
                }
            }
        });
        return { wrapper, halfHeight: (size.y * scale) / 2 };
    }

    return { wrapper, halfHeight: 0.8 };
}

function styleLoadedObject(object) {
    object.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.receiveShadow = true;
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) {
            if (material && 'envMapIntensity' in material) material.envMapIntensity = 0.75;
        }
    });
}

function createSplatPoints(buffer) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 64 || buffer.byteLength % 32 !== 0) {
        throw new Error('Invalid .splat file: expected 32-byte splat records.');
    }
    const count = buffer.byteLength / 32;
    const view = new DataView(buffer);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const rawScales = new Float32Array(count);
    let scaleTotal = 0;

    for (let index = 0; index < count; index += 1) {
        const offset = index * 32;
        for (let axis = 0; axis < 3; axis += 1) {
            const coordinate = view.getFloat32(offset + axis * 4, true);
            positions[index * 3 + axis] = Number.isFinite(coordinate) ? coordinate : 0;
            const scale = view.getFloat32(offset + (axis + 3) * 4, true);
            if (Number.isFinite(scale) && scale > 0) {
                rawScales[index] += scale;
            }
        }
        rawScales[index] /= 3;
        scaleTotal += rawScales[index];
        colors[index * 3] = view.getUint8(offset + 24) / 255;
        colors[index * 3 + 1] = view.getUint8(offset + 25) / 255;
        colors[index * 3 + 2] = view.getUint8(offset + 26) / 255;
    }

    const meanScale = scaleTotal / count || 0.01;
    for (let index = 0; index < count; index += 1) {
        sizes[index] = THREE.MathUtils.clamp(rawScales[index] / meanScale, 0.35, 3.2);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.computeBoundingSphere();

    const material = new THREE.ShaderMaterial({
        uniforms: {
            uWorldPointSize: { value: meanScale },
            uViewportHeight: { value: window.innerHeight },
            uPixelRatio: { value: renderer ? renderer.getPixelRatio() : 1 },
        },
        vertexShader: `
            attribute vec3 aColor;
            attribute float aSize;
            uniform float uWorldPointSize;
            uniform float uViewportHeight;
            uniform float uPixelRatio;
            varying vec3 vColor;
            void main() {
                vColor = aColor;
                vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                gl_Position = projectionMatrix * mvPosition;
                float depth = max(0.25, -mvPosition.z);
                gl_PointSize = clamp(aSize * uWorldPointSize * uViewportHeight * uPixelRatio / depth, 1.15, 18.0);
            }
        `,
        fragmentShader: `
            varying vec3 vColor;
            void main() {
                vec2 uv = gl_PointCoord - vec2(0.5);
                float radius = length(uv) * 2.0;
                if (radius > 1.0) discard;
                float softEdge = 1.0 - smoothstep(0.55, 1.0, radius);
                vec3 linearColor = pow(max(vColor, vec3(0.0)), vec3(2.2));
                gl_FragColor = vec4(linearColor, softEdge * 0.92);
                #include <colorspace_fragment>
            }
        `,
        transparent: true,
        depthWrite: true,
    });
    material.userData.meanSplatScale = meanScale;

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return points;
}

function buildRouteHelper(record) {
    if (!scene || !routeHelpersGroup) return;
    if (record.helper) {
        routeHelpersGroup.remove(record.helper);
        disposeObjectTree(record.helper);
    }

    const helper = new THREE.Group();
    helper.name = `route-helper-${record.id}`;
    helper.userData.routeHelperFor = record.id;
    const points = record.route.map((keyframe) => new THREE.Vector3(...keyframe.position));
    const lineMaterial = new THREE.LineDashedMaterial({
        color: new THREE.Color(record.accent),
        dashSize: 0.22,
        gapSize: 0.12,
        transparent: true,
        opacity: record.id === state.selectedId ? 0.95 : 0.4,
        depthWrite: false,
    });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), lineMaterial);
    line.computeLineDistances();
    helper.add(line);

    const dotGeometry = new THREE.SphereGeometry(0.068, 14, 10);
    const dotMaterial = new THREE.MeshBasicMaterial({
        color: new THREE.Color(record.accent),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
    });
    for (let index = 0; index < points.length; index += 1) {
        const dot = new THREE.Mesh(dotGeometry, dotMaterial);
        dot.position.copy(points[index]);
        dot.scale.setScalar(index === 0 ? 1.45 : 1);
        helper.add(dot);
    }

    helper.visible = state.showPaths;
    routeHelpersGroup.add(helper);
    record.helper = helper;
    refreshHelperSelection();
}

function refreshHelperSelection() {
    for (const record of state.models) {
        if (!record.helper) continue;
        const selected = record.id === state.selectedId;
        record.helper.traverse((child) => {
            if (child.isLine) child.material.opacity = selected ? 0.96 : 0.34;
        });
    }
}

function disposeObjectTree(object) {
    const geometries = new Set();
    const materials = new Set();
    object.traverse((child) => {
        if (child.geometry) geometries.add(child.geometry);
        if (child.material) {
            const list = Array.isArray(child.material) ? child.material : [child.material];
            list.forEach((material) => materials.add(material));
        }
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
}

function applyTimelinePosition(record) {
    const [x, y, z] = sampleRoutePosition(record.route, record.timeline.time);
    record.root.position.set(x, y, z);
}

function registerModel({
    id,
    name,
    kind,
    source,
    accent,
    visual,
    route,
    initialPosition,
    select = true,
}) {
    const cleanId =
        source === 'demo' && id && !state.modelMap.has(id)
            ? id
            : uniqueId(id || name);
    const cleanRoute = validateRoute(route);
    const root = new THREE.Group();
    root.name = cleanId;
    root.userData.modelId = cleanId;
    root.add(visual);

    const record = {
        id: cleanId,
        name: name || cleanId,
        kind,
        source: source || 'local',
        accent: accent || ACCENT_PALETTE[state.models.length % ACCENT_PALETTE.length],
        root,
        route: cleanRoute,
        helper: null,
        listElement: null,
        listTimeElement: null,
        timeline: {
            time: 0,
            duration: cleanRoute[cleanRoute.length - 1].time,
            playing: false,
            loop: true,
        },
    };

    root.position.fromArray(initialPosition || cleanRoute[0].position);
    applyTimelinePosition(record);
    state.models.push(record);
    state.modelMap.set(record.id, record);
    if (modelsGroup) modelsGroup.add(root);
    buildRouteHelper(record);

    renderModelControls();
    if (select || !state.selectedId) selectModel(record.id);
    else refreshModelListStates();
    return record;
}

function addDemoPrimitive(spec) {
    const visual = createPrimitiveVisual(spec.kind, spec.accent);
    return registerModel({
        id: spec.id,
        name: spec.name,
        kind: spec.kind,
        source: 'demo',
        accent: spec.accent,
        visual,
        route: spec.route.map((keyframe) => ({
            time: keyframe.time,
            position: [...keyframe.position],
        })),
        initialPosition: spec.route[0].position,
        select: false,
    });
}

function loadRouteDemo() {
    let addedCount = 0;
    for (const spec of DEMO_MODEL_SPECS) {
        if (!state.modelMap.has(spec.id)) {
            addDemoPrimitive(spec);
            addedCount += 1;
        }
    }

    const selected = getSelectedRecord();
    if (
        addedCount > 0 ||
        !selected ||
        (selected.id !== 'demo-cube' && selected.id !== 'demo-pyramid')
    ) {
        selectModel('demo-cube');
    }

    dom.routeStatus.classList.add('is-success');
    dom.routeStatus.textContent = `Demo ready: demo-cube and demo-pyramid have independent routes.`;
    showToast(
        addedCount > 0
            ? `Added ${addedCount === 2 ? 'demo-cube and demo-pyramid' : `${addedCount} demo model`} without duplicate IDs.`
            : 'Demo models are already loaded — no duplicate IDs added.',
    );
    return DEMO_MODEL_SPECS.map((spec) => state.modelMap.get(spec.id));
}

function renderModelControls() {
    const currentValue = state.selectedId || '';
    dom.modelSelector.replaceChildren();

    if (state.models.length === 0) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = 'No models loaded';
        dom.modelSelector.append(option);
        dom.modelSelector.disabled = true;
    } else {
        for (const record of state.models) {
            const option = document.createElement('option');
            option.value = record.id;
            option.textContent = record.id;
            option.title = record.name;
            dom.modelSelector.append(option);
        }
        dom.modelSelector.disabled = false;
        dom.modelSelector.value = currentValue || state.models[0].id;
    }

    dom.modelCount.textContent = `${state.models.length} ${state.models.length === 1 ? 'model' : 'models'}`;
    dom.modelList.replaceChildren();

    for (const record of state.models) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'model-item';
        item.dataset.modelId = record.id;
        item.setAttribute('aria-label', `Select ${record.id}`);
        item.style.setProperty('--item-color', record.accent);
        item.title = `${record.name} — click to select`;

        const dot = document.createElement('span');
        dot.className = 'model-color-dot';
        dot.setAttribute('aria-hidden', 'true');
        const label = document.createElement('span');
        label.className = 'model-item-name';
        label.textContent = record.id;
        const time = document.createElement('span');
        time.className = 'model-item-time';
        time.textContent = `${record.timeline.time.toFixed(2)}s`;

        item.append(dot, label, time);
        item.addEventListener('click', () => selectModel(record.id));
        dom.modelList.append(item);
        record.listElement = item;
        record.listTimeElement = time;
    }

    refreshModelListStates();
}

function refreshModelListStates() {
    for (const record of state.models) {
        if (!record.listElement) continue;
        const selected = record.id === state.selectedId;
        record.listElement.classList.toggle('is-selected', selected);
        record.listElement.setAttribute('aria-current', selected ? 'true' : 'false');
        if (record.listTimeElement) {
            record.listTimeElement.textContent = `${record.timeline.time.toFixed(2)}s`;
        }
        const progress = record.timeline.duration > 0
            ? record.timeline.time / record.timeline.duration
            : 0;
        record.listElement.style.setProperty('--model-progress', progress.toFixed(4));
    }
}

function selectModel(id) {
    const record = state.modelMap.get(id);
    if (!record) return false;

    state.selectedId = record.id;
    dom.modelSelector.value = record.id;
    dom.routeJson.value = formatRoute(record.route);
    clearRouteError();
    dom.routeModelName.textContent = record.name;
    dom.routeColorDot.style.setProperty('--item-color', record.accent);
    dom.routeColorDot.style.backgroundColor = record.accent;

    const sourceLabels = {
        demo: 'Demo route',
        sample: 'Bundled asset',
        local: 'Local model',
        url: 'URL model',
    };
    dom.selectedSource.textContent = sourceLabels[record.source] || 'Loaded model';
    dom.keyframeCount.textContent = `${record.route.length} keyframes`;
    dom.loopToggle.checked = record.timeline.loop;
    dom.routeStatus.classList.remove('is-success');
    dom.routeStatus.textContent = `${record.id} · t = 0…${record.timeline.duration.toFixed(2)} s`;

    syncAttachment();
    syncTransportUI(record);
    updateInspector(record);
    refreshModelListStates();
    refreshHelperSelection();
    return true;
}

function syncTimeUI(record) {
    const { time, duration } = record.timeline;
    dom.currentTime.textContent = time.toFixed(2);
    dom.durationValue.textContent = duration.toFixed(2);
    dom.routeDurationBadge.textContent = `${duration.toFixed(2)} s`;
    dom.timeSlider.max = String(duration);
    dom.timeSlider.value = String(time);
    dom.midTimeLabel.textContent = `${(duration / 2).toFixed(duration < 10 ? 1 : 0)}s`;
    dom.maxTimeLabel.textContent = `${Number(duration.toFixed(2))}s`;
    const percent = duration > 0 ? Math.min(100, Math.max(0, (time / duration) * 100)) : 0;
    dom.timeSlider.style.setProperty('--progress', `${percent.toFixed(2)}%`);
}

function syncTransportUI(record = getSelectedRecord()) {
    const hasModel = Boolean(record);
    dom.timeSlider.disabled = !hasModel;
    dom.playButton.disabled = !hasModel;
    dom.pauseButton.disabled = !hasModel;
    dom.restartButton.disabled = !hasModel;
    dom.loopToggle.disabled = !hasModel;
    dom.applyRoute.disabled = !hasModel;
    dom.routeJson.disabled = !hasModel;
    dom.posX.disabled = !hasModel;
    dom.posY.disabled = !hasModel;
    dom.posZ.disabled = !hasModel;

    const playing = Boolean(record?.timeline.playing);
    dom.playStateBadge.textContent = playing ? 'Playing' : 'Paused';
    dom.playStateBadge.classList.toggle('is-playing', playing);
    dom.playButton.classList.toggle('is-playing', playing);
    dom.playButton.setAttribute('aria-pressed', String(playing));

    if (record) syncTimeUI(record);
    else {
        dom.currentTime.textContent = '0.00';
        dom.durationValue.textContent = '0.00';
        dom.routeDurationBadge.textContent = '0.00 s';
        dom.timeSlider.max = '1';
        dom.timeSlider.value = '0';
        dom.timeSlider.style.setProperty('--progress', '0%');
        dom.routeModelName.textContent = 'No model selected';
        dom.keyframeCount.textContent = '0 keys';
        dom.rotationReadout.textContent = '0°, 0°, 0°';
        dom.scaleReadout.textContent = '1, 1, 1';
    }
}

function updateInspector(record = getSelectedRecord()) {
    if (!record) return;
    const position = record.root.position;
    const focusedElement = document.activeElement;
    if (focusedElement !== dom.posX) dom.posX.value = position.x.toFixed(3);
    if (focusedElement !== dom.posY) dom.posY.value = position.y.toFixed(3);
    if (focusedElement !== dom.posZ) dom.posZ.value = position.z.toFixed(3);

    const degrees = [record.root.rotation.x, record.root.rotation.y, record.root.rotation.z].map(
        (radians) => Math.round(THREE.MathUtils.radToDeg(radians)),
    );
    dom.rotationReadout.textContent = `${degrees.join('°, ')}°`;
    dom.scaleReadout.textContent = [record.root.scale.x, record.root.scale.y, record.root.scale.z]
        .map((value) => Number(value.toFixed(2)))
        .join(', ');
}

function playSelected() {
    const record = getSelectedRecord();
    if (!record) return false;
    if (record.timeline.time >= record.timeline.duration) record.timeline.time = 0;
    record.timeline.playing = true;
    applyTimelinePosition(record);
    syncTransportUI(record);
    refreshModelListStates();
    return true;
}

function pauseSelected() {
    const record = getSelectedRecord();
    if (!record) return false;
    record.timeline.playing = false;
    syncTransportUI(record);
    refreshModelListStates();
    return true;
}

function restartSelected() {
    const record = getSelectedRecord();
    if (!record) return false;
    record.timeline.playing = false;
    record.timeline.time = 0;
    applyTimelinePosition(record);
    syncTransportUI(record);
    updateInspector(record);
    refreshModelListStates();
    return true;
}

function seekSelected(seconds, pause = true) {
    const record = getSelectedRecord();
    if (!record || !Number.isFinite(seconds)) return false;
    record.timeline.time = THREE.MathUtils.clamp(seconds, 0, record.timeline.duration);
    if (pause) record.timeline.playing = false;
    applyTimelinePosition(record);
    syncTimeUI(record);
    if (pause) syncTransportUI(record);
    updateInspector(record);
    refreshModelListStates();
    return true;
}

function applyRouteFromText(text = dom.routeJson.value) {
    let nextRoute;
    try {
        nextRoute = parseRouteJson(text);
    } catch (error) {
        const detail =
            error instanceof RouteValidationError
                ? error.message
                : `Invalid route: ${error.message || String(error)}`;
        showRouteError(detail);
        return false;
    }

    const record = getSelectedRecord();
    if (!record) {
        showRouteError('Load or select a model before applying a route.');
        return false;
    }

    record.route = nextRoute;
    record.timeline.duration = nextRoute[nextRoute.length - 1].time;
    record.timeline.time = 0;
    record.timeline.playing = false;
    applyTimelinePosition(record);
    buildRouteHelper(record);

    dom.routeJson.value = formatRoute(nextRoute);
    dom.keyframeCount.textContent = `${nextRoute.length} keyframes`;
    clearRouteError();
    syncTransportUI(record);
    updateInspector(record);
    refreshModelListStates();
    dom.routeStatus.classList.add('is-success');
    dom.routeStatus.textContent = `Applied ${nextRoute.length} keyframes to ${record.id}; timeline reset to 0 s.`;
    showToast(`Route applied to ${record.id}`);
    return true;
}

function syncAttachment() {
    if (!transformControls) return;
    const record = getSelectedRecord();
    if (record && state.mode === 'translate') transformControls.attach(record.root);
    else transformControls.detach();
}

function setInteractionMode(mode) {
    state.mode = mode === 'orbit' ? 'orbit' : 'translate';
    const translating = state.mode === 'translate';
    dom.modeTranslate.classList.toggle('is-active', translating);
    dom.modeOrbit.classList.toggle('is-active', !translating);
    dom.modeTranslate.setAttribute('aria-pressed', String(translating));
    dom.modeOrbit.setAttribute('aria-pressed', String(!translating));
    dom.transformModeLabel.textContent = translating ? 'Translate' : 'Orbit / pan';
    syncAttachment();
}

function applyManualPosition() {
    const record = getSelectedRecord();
    if (!record) return;
    const values = [Number(dom.posX.value), Number(dom.posY.value), Number(dom.posZ.value)];
    if (!values.every((value) => Number.isFinite(value))) return;
    record.timeline.playing = false;
    record.root.position.set(values[0], values[1], values[2]);
    syncTransportUI(record);
    refreshModelListStates();
    updateInspector(record);
}

function applyTheme(theme) {
    state.theme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = state.theme;
    dom.themeLabel.textContent = state.theme === 'dark' ? 'Dark theme' : 'Light theme';
    dom.themeIconUse.setAttribute('href', state.theme === 'dark' ? '#icon-sun' : '#icon-moon');
    dom.themeToggle.setAttribute('aria-pressed', String(state.theme === 'dark'));

    if (!scene) return;
    if (hemisphereLight) {
        hemisphereLight.intensity = state.theme === 'dark' ? 1.35 : 1.7;
        hemisphereLight.color.set(state.theme === 'dark' ? 0xd8ecff : 0xffffff);
        hemisphereLight.groundColor.set(state.theme === 'dark' ? 0x26323e : 0x8b969d);
    }
    if (keyLight) keyLight.intensity = state.theme === 'dark' ? 2.5 : 2.8;
    if (fillLight) fillLight.intensity = state.theme === 'dark' ? 0.65 : 0.55;
    if (renderer) renderer.toneMappingExposure = state.theme === 'dark' ? 1.04 : 1.0;

    buildGrid(state.theme);
    loadSky(state.theme).catch(() => {
        scene.background = new THREE.Color(state.theme === 'dark' ? 0x23384a : 0xc4d9e8);
    });
}

function buildGrid(theme) {
    if (!scene) return;
    if (gridGroup) {
        scene.remove(gridGroup);
        disposeObjectTree(gridGroup);
    }
    gridGroup = new THREE.Group();
    const dark = theme === 'dark';
    const fine = new THREE.GridHelper(44, 88, dark ? 0x5c748b : 0x718292, dark ? 0x33475b : 0x9aa8b4);
    fine.material.transparent = true;
    fine.material.opacity = dark ? 0.43 : 0.48;
    fine.material.depthWrite = false;
    fine.position.y = 0.001;
    gridGroup.add(fine);

    const major = new THREE.GridHelper(44, 11, dark ? 0x88a3ba : 0x5e7182, dark ? 0x88a3ba : 0x5e7182);
    major.material.transparent = true;
    major.material.opacity = dark ? 0.4 : 0.34;
    major.material.depthWrite = false;
    major.position.y = 0.003;
    gridGroup.add(major);

    const ringMaterial = new THREE.MeshBasicMaterial({
        color: dark ? 0x7fa1ba : 0x58758d,
        transparent: true,
        opacity: dark ? 0.12 : 0.13,
        side: THREE.DoubleSide,
        depthWrite: false,
    });
    stageRings = new THREE.Group();
    for (const radius of [2.5, 4.5, 6.5]) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(radius, radius + 0.018, 128), ringMaterial);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.004;
        stageRings.add(ring);
    }
    gridGroup.add(stageRings);
    scene.add(gridGroup);
}

async function ensureSky(theme) {
    const fileName =
        theme === 'dark' ? 'kloppenheim_02_puresky_2k.hdr' : 'kloofendal_28d_misty_puresky_2k.hdr';
    if (!skyCache.has(theme)) {
        skyCache.set(
            theme,
            new RGBELoader().loadAsync(assetUrl(`./source/public/assets/${fileName}`)).then((texture) => {
                texture.mapping = THREE.EquirectangularReflectionMapping;
                const pmrem = new THREE.PMREMGenerator(renderer);
                pmrem.compileEquirectangularShader();
                const target = pmrem.fromEquirectangular(texture);
                pmrem.dispose();
                skyCache.set(`${theme}-background`, texture);
                pmremTargets.set(theme, target);
                return { texture, environment: target.texture };
            }),
        );
    }
    return skyCache.get(theme);
}

async function loadSky(theme) {
    if (!scene || !renderer) return;
    const resources = await ensureSky(theme);
    if (state.theme !== theme) return;
    scene.background = resources.texture;
    scene.environment = resources.environment;
    scene.backgroundIntensity = theme === 'dark' ? 0.84 : 1.02;
    scene.backgroundBlurriness = 0.025;
}

function frameCamera() {
    if (!camera || !orbitControls) return;
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const portraitFactor = aspect < 0.85 ? Math.min(1.9, 0.88 / Math.max(aspect, 0.4)) : 1;
    orbitControls.target.set(0, 0.85, -0.2);
    camera.position.set(7.8 * portraitFactor, 5.6 * portraitFactor, 9.4 * portraitFactor);
    camera.lookAt(orbitControls.target);
    orbitControls.update();
}

function drawAxisGizmo() {
    if (!camera || !axisContext) return;
    const context = axisContext;
    context.clearRect(0, 0, 128, 128);
    const inverse = camera.quaternion.clone().invert();
    const axes = [
        { vector: new THREE.Vector3(1, 0, 0), label: 'X', color: '#ff6f6f' },
        { vector: new THREE.Vector3(0, 1, 0), label: 'Y', color: '#5de0ae' },
        { vector: new THREE.Vector3(0, 0, 1), label: 'Z', color: '#69b7ff' },
    ].map((entry) => ({
        ...entry,
        vector: entry.vector.applyQuaternion(inverse),
    }));
    axes.sort((a, b) => a.vector.z - b.vector.z);

    context.lineWidth = 4;
    context.lineCap = 'round';
    for (const entry of axes) {
        const x = 64 + entry.vector.x * 40;
        const y = 64 - entry.vector.y * 40;
        context.strokeStyle = entry.color;
        context.beginPath();
        context.moveTo(64, 64);
        context.lineTo(x, y);
        context.stroke();
        context.fillStyle = entry.color;
        context.beginPath();
        context.arc(x, y, 11, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#111923';
        context.font = 'bold 13px system-ui, sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(entry.label, x, y + 0.5);
    }
    context.fillStyle = state.theme === 'dark' ? '#d9e6f2' : '#33475b';
    context.beginPath();
    context.arc(64, 64, 5, 0, Math.PI * 2);
    context.fill();
}

function initThree() {
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(state.theme === 'dark' ? 0x5f778b : 0xc7d9e6, 0.009);

    camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.05, 180);
    renderer = new THREE.WebGLRenderer({
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.id = 'render-canvas';
    renderer.domElement.setAttribute('aria-label', '3D scene canvas');
    dom.viewport.append(renderer.domElement);

    modelsGroup = new THREE.Group();
    modelsGroup.name = 'loaded-models';
    scene.add(modelsGroup);

    routeHelpersGroup = new THREE.Group();
    routeHelpersGroup.name = 'route-helpers';
    scene.add(routeHelpersGroup);

    hemisphereLight = new THREE.HemisphereLight(0xd8ecff, 0x26323e, 1.35);
    scene.add(hemisphereLight);

    keyLight = new THREE.DirectionalLight(0xfff2de, 2.5);
    keyLight.position.set(5.5, 10, 6.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -9;
    keyLight.shadow.camera.right = 9;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 35;
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);

    fillLight = new THREE.PointLight(0x8fd8ff, 0.65, 28);
    fillLight.position.set(-6, 5, -4);
    scene.add(fillLight);

    const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(48, 48),
        new THREE.ShadowMaterial({ opacity: 0.2 }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.004;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    buildGrid(state.theme);

    orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = true;
    orbitControls.dampingFactor = 0.08;
    orbitControls.enablePan = true;
    orbitControls.screenSpacePanning = true;
    orbitControls.minDistance = 1.2;
    orbitControls.maxDistance = 42;
    orbitControls.maxPolarAngle = Math.PI * 0.49;
    orbitControls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
    };
    orbitControls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
    };

    transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setMode('translate');
    transformControls.setSize(0.88);
    transformControls.setSpace('world');
    transformControls.addEventListener('dragging-changed', (event) => {
        if (orbitControls) orbitControls.enabled = !event.value;
        if (event.value && getSelectedRecord()) pauseSelected();
    });
    transformControls.addEventListener('objectChange', () => {
        const record = getSelectedRecord();
        if (record) updateInspector(record);
    });
    scene.add(transformControls);

    frameCamera();

    let pointerStart = null;
    renderer.domElement.addEventListener('pointerdown', (event) => {
        pointerStart = { x: event.clientX, y: event.clientY };
    });
    renderer.domElement.addEventListener('pointerup', (event) => {
        if (!pointerStart || transformControls?.dragging || !modelsGroup) return;
        const distance = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
        pointerStart = null;
        if (distance > 5) return;

        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(modelsGroup.children, true);
        for (const hit of hits) {
            let node = hit.object;
            while (node && !node.userData?.modelId) node = node.parent;
            if (node?.userData?.modelId) {
                selectModel(node.userData.modelId);
                break;
            }
        }
    });

    window.addEventListener('resize', handleResize);
    applyTheme(state.theme);
    window.setTimeout(() => {
        loadSky('light').catch(() => {});
    }, 1600);
}

function handleResize() {
    if (!camera || !renderer) return;
    camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    for (const record of state.models) {
        record.root.traverse((child) => {
            if (child.material?.uniforms?.uViewportHeight) {
                child.material.uniforms.uViewportHeight.value = window.innerHeight;
                child.material.uniforms.uPixelRatio.value = renderer.getPixelRatio();
            }
        });
    }
}

async function parseGltf(data, path, files = []) {
    const manager = new THREE.LoadingManager();
    const blobUrls = new Map();
    if (files.length) {
        for (const file of files) {
            const url = URL.createObjectURL(file);
            blobUrls.set(file.name, url);
        }
        manager.setURLModifier((url) => {
            if (/^(data:|blob:)/i.test(url)) return url;
            let decoded = url;
            try {
                decoded = decodeURIComponent(url);
            } catch {
                // Keep original URL when it is not percent-encoded.
            }
            const fileName = decoded.split(/[?#]/)[0].split('/').pop();
            return blobUrls.get(fileName) || url;
        });
    }

    try {
        const gltf = await new Promise((resolve, reject) => {
            new GLTFLoader(manager).parse(data, path, resolve, reject);
        });
        return gltf.scene || gltf.scenes?.[0];
    } finally {
        window.setTimeout(() => {
            for (const url of blobUrls.values()) URL.revokeObjectURL(url);
        }, 5000);
    }
}

async function loadObjectFromFiles(primaryFile, allFiles) {
    const extension = extensionOf(primaryFile.name);
    if (extension === 'glb') {
        const sceneObject = await parseGltf(await primaryFile.arrayBuffer(), '', allFiles);
        if (!sceneObject) throw new Error('The GLB file did not contain a scene.');
        return sceneObject;
    }
    if (extension === 'gltf') {
        const text = await primaryFile.text();
        const sceneObject = await parseGltf(text, '', allFiles);
        if (!sceneObject) throw new Error('The glTF file did not contain a scene.');
        return sceneObject;
    }
    if (extension === 'obj') {
        const manager = new THREE.LoadingManager();
        const materialFile = allFiles.find((file) => extensionOf(file.name) === 'mtl');
        const object = new OBJLoader(manager).parse(await primaryFile.text());
        if (materialFile) {
            const materials = new MTLLoader(manager).parse(await materialFile.text(), '');
            materials.preload();
            object.setMaterials(materials);
        }
        return object;
    }
    if (extension === 'fbx') {
        return new FBXLoader().parse(await primaryFile.arrayBuffer(), '');
    }
    if (extension === 'stl') {
        const geometry = new STLLoader().parse(await primaryFile.arrayBuffer());
        geometry.computeVertexNormals();
        return new THREE.Mesh(
            geometry,
            new THREE.MeshStandardMaterial({ color: 0x8b9dff, roughness: 0.42, metalness: 0.15 }),
        );
    }
    if (extension === 'splat') {
        return createSplatPoints(await primaryFile.arrayBuffer());
    }
    throw new Error(`Unsupported model format .${extension}.`);
}

async function loadObjectFromUrl(url) {
    const extension = extensionOf(url);
    if (!SUPPORTED_MODEL_EXTENSIONS.has(extension)) {
        throw new Error('URL must point to a .glb, .gltf, .obj, .fbx, .stl, or .splat model.');
    }
    if (extension === 'glb' || extension === 'gltf') {
        const gltf = await new GLTFLoader().loadAsync(url);
        return gltf.scene || gltf.scenes?.[0];
    }
    if (extension === 'obj') return new OBJLoader().loadAsync(url);
    if (extension === 'fbx') return new FBXLoader().loadAsync(url);
    if (extension === 'stl') {
        const geometry = await new STLLoader().loadAsync(url);
        geometry.computeVertexNormals();
        return new THREE.Mesh(
            geometry,
            new THREE.MeshStandardMaterial({ color: 0x2dd4bf, roughness: 0.42, metalness: 0.15 }),
        );
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not fetch model (${response.status}).`);
    return createSplatPoints(await response.arrayBuffer());
}

function registerLoadedVisual(rawObject, { name, preferredId, source, spawn, accent }) {
    if (!rawObject) throw new Error('No renderable object was found in the model.');
    const targetSize = extensionOf(name) === 'splat' ? 2.8 : 2.05;
    const { wrapper, halfHeight } = normalizeContent(rawObject, targetSize);
    styleLoadedObject(wrapper);
    const index = state.models.length;
    const origin = spawn
        ? [spawn[0], halfHeight + 0.05, spawn[2]]
        : [
              ((index % 4) - 1.5) * 2.2,
              halfHeight + 0.06,
              1.9 - Math.floor(index / 4) * 2,
          ];
    const recordAccent = accent || ACCENT_PALETTE[index % ACCENT_PALETTE.length];
    return registerModel({
        id: preferredId || baseName(name),
        name,
        kind: extensionOf(name) || 'model',
        source,
        accent: recordAccent,
        visual: wrapper,
        route: createDefaultRoute(origin, index),
        initialPosition: origin,
        select: false,
    });
}

async function importLocalFiles(fileList) {
    const files = Array.from(fileList || []);
    const primaryFiles = files.filter((file) =>
        SUPPORTED_MODEL_EXTENSIONS.has(extensionOf(file.name)),
    );
    if (!primaryFiles.length) {
        setImportStatus('Choose a .glb, .gltf, .obj, .fbx, .stl, or .splat file.', true);
        return [];
    }

    const added = [];
    setImportStatus(`Loading ${primaryFiles.length === 1 ? primaryFiles[0].name : `${primaryFiles.length} models`}…`);
    for (const file of primaryFiles) {
        try {
            const object = await loadObjectFromFiles(file, files);
            const record = registerLoadedVisual(object, {
                name: file.name,
                preferredId: baseName(file.name),
                source: 'local',
            });
            added.push(record);
        } catch (error) {
            setImportStatus(`Could not load ${file.name}: ${error.message || String(error)}`, true);
            showToast(`Failed to load ${file.name}`);
        }
    }

    if (added.length) {
        selectModel(added[0].id);
        setImportStatus(
            `Loaded ${added.length === 1 ? added[0].name : `${added.length} local models`} with a default route.`,
        );
        showToast(`${added.length === 1 ? added[0].name : `${added.length} models`} added to the scene`);
    }
    return added;
}

async function importModelUrl(url, options = {}) {
    const trimmed = String(url || '').trim();
    if (!trimmed) {
        setImportStatus('Enter a local or relative model URL first.', true);
        return null;
    }
    const resolved = options.allowRelative ? new URL(trimmed, document.baseURI).href : trimmed;
    const name = options.name || decodeURIComponent(resolved.split(/[?#]/)[0].split('/').pop() || 'model');
    setImportStatus(`Loading ${name}…`);
    try {
        const object = await loadObjectFromUrl(resolved);
        const record = registerLoadedVisual(object, {
            name,
            preferredId: options.preferredId || baseName(name),
            source: options.source || 'url',
            spawn: options.spawn,
            accent: options.accent,
        });
        if (options.select !== false || !state.selectedId) selectModel(record.id);
        setImportStatus(`Loaded ${name} offline-ready in the scene.`);
        return record;
    } catch (error) {
        const message = `Could not load ${name}: ${error.message || String(error)}`;
        setImportStatus(message, true);
        if (!options.silent) showToast(message);
        throw error;
    }
}

function downloadScreenshot() {
    if (!renderer || !scene || !camera) {
        showToast('Screenshot unavailable because WebGL did not start.');
        return;
    }
    renderer.render(scene, camera);
    renderer.domElement.toBlob((blob) => {
        if (!blob) {
            showToast('Could not encode the canvas screenshot.');
            return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'web-render-engine.png';
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);
        showToast('Screenshot saved as web-render-engine.png');
    }, 'image/png');
}

function bindUiEvents() {
    dom.loadRouteDemo.addEventListener('click', loadRouteDemo);
    dom.modelSelector.addEventListener('change', () => selectModel(dom.modelSelector.value));
    dom.playButton.addEventListener('click', playSelected);
    dom.pauseButton.addEventListener('click', pauseSelected);
    dom.restartButton.addEventListener('click', restartSelected);

    dom.timeSlider.addEventListener('input', () => {
        seekSelected(Number(dom.timeSlider.value), true);
    });

    dom.loopToggle.addEventListener('change', () => {
        const record = getSelectedRecord();
        if (record) record.timeline.loop = dom.loopToggle.checked;
    });

    dom.applyRoute.addEventListener('click', () => applyRouteFromText());
    dom.routeJson.addEventListener('keydown', (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
            event.preventDefault();
            applyRouteFromText();
        }
    });

    dom.showRoutes.addEventListener('change', () => {
        state.showPaths = dom.showRoutes.checked;
        if (routeHelpersGroup) routeHelpersGroup.visible = state.showPaths;
    });

    dom.modeTranslate.addEventListener('click', () => setInteractionMode('translate'));
    dom.modeOrbit.addEventListener('click', () => setInteractionMode('orbit'));
    for (const input of [dom.posX, dom.posY, dom.posZ]) {
        input.addEventListener('change', applyManualPosition);
    }

    dom.themeToggle.addEventListener('click', () => {
        applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    });
    dom.screenshotButton.addEventListener('click', downloadScreenshot);
    dom.resetCamera.addEventListener('click', frameCamera);

    dom.browseModels.addEventListener('click', () => {
        dom.sceneToolsDetails.open = true;
        dom.localModelInput.click();
    });
    dom.localModelInput.addEventListener('change', async () => {
        const files = Array.from(dom.localModelInput.files || []);
        if (files.length) await importLocalFiles(files);
        dom.localModelInput.value = '';
    });

    dom.loadUrlButton.addEventListener('click', () => {
        importModelUrl(dom.modelUrlInput.value, { allowRelative: true }).catch(() => {});
    });
    dom.modelUrlInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            importModelUrl(dom.modelUrlInput.value, { allowRelative: true }).catch(() => {});
        }
    });

    dom.loadDuckSample.addEventListener('click', () => {
        importModelUrl(assetUrl('./source/public/assets/duck_model.glb'), {
            name: 'duck_model.glb',
            source: 'sample',
        }).catch(() => {});
    });
    dom.loadSplatSample.addEventListener('click', async () => {
        setImportStatus('Loading bundled Nike splat…');
        try {
            const response = await fetch(assetUrl('./source/public/nike.splat'));
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const object = createSplatPoints(await response.arrayBuffer());
            const record = registerLoadedVisual(object, {
                name: 'nike.splat',
                preferredId: 'nike-splat',
                source: 'sample',
            });
            selectModel(record.id);
            setImportStatus('Loaded bundled nike.splat offline with an independent route.');
            showToast('Bundled Nike splat loaded offline');
        } catch (error) {
            setImportStatus(`Could not load splat sample: ${error.message || String(error)}`, true);
        }
    });

    document.addEventListener('keydown', (event) => {
        const tag = document.activeElement?.tagName;
        if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'SUMMARY'].includes(tag)) return;
        if (document.activeElement?.isContentEditable) return;
        if (event.code === 'Space') {
            event.preventDefault();
            const record = getSelectedRecord();
            if (record?.timeline.playing) pauseSelected();
            else playSelected();
        } else if (event.key.toLowerCase() === 'r' && !event.ctrlKey && !event.metaKey) {
            restartSelected();
        }
    });

    window.addEventListener('dragover', (event) => {
        if (event.dataTransfer?.types?.includes('Files')) {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
        }
    });
    window.addEventListener('drop', (event) => {
        if (!event.dataTransfer?.files?.length) return;
        event.preventDefault();
        importLocalFiles(event.dataTransfer.files);
    });
}

let lastFrameTime = performance.now();
let lastAxisDraw = 0;

function animate(now) {
    window.requestAnimationFrame(animate);
    const deltaSeconds = Math.min(0.1, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    const selected = getSelectedRecord();

    for (const record of state.models) {
        if (!record.timeline.playing) continue;
        const duration = record.timeline.duration;
        let nextTime = record.timeline.time + deltaSeconds;
        let stopped = false;
        if (nextTime >= duration) {
            if (record.timeline.loop && duration > 0) {
                nextTime %= duration;
            } else {
                nextTime = duration;
                record.timeline.playing = false;
                stopped = true;
            }
        }
        record.timeline.time = nextTime;
        applyTimelinePosition(record);

        if (record.listTimeElement) {
            record.listTimeElement.textContent = `${nextTime.toFixed(2)}s`;
            const progress = duration > 0 ? nextTime / duration : 0;
            record.listElement?.style.setProperty('--model-progress', progress.toFixed(4));
        }
        if (record === selected) {
            syncTimeUI(record);
            updateInspector(record);
            if (stopped) syncTransportUI(record);
        }
    }

    if (orbitControls) orbitControls.update();
    if (renderer && scene && camera) {
        renderer.render(scene, camera);
        if (now - lastAxisDraw > 50) {
            drawAxisGizmo();
            lastAxisDraw = now;
        }
    }
}

bindUiEvents();
syncTransportUI();

try {
    initThree();
} catch (error) {
    webglError = error;
    setImportStatus(`WebGL unavailable (${error.message || String(error)}). Controls remain usable.`, true);
}

window.__webRenderEngine = {
    loadRouteDemo,
    selectModel,
    applyRoute: (text) => applyRouteFromText(text),
    play: playSelected,
    pause: pauseSelected,
    restart: restartSelected,
    seek: (seconds) => seekSelected(seconds, true),
    getModelPosition(id) {
        const record = state.modelMap.get(id);
        return record ? record.root.position.toArray() : null;
    },
    getState() {
        return {
            theme: state.theme,
            mode: state.mode,
            selectedId: state.selectedId,
            models: state.models.map((record) => ({
                id: record.id,
                name: record.name,
                route: record.route.map((keyframe) => ({
                    time: keyframe.time,
                    position: [...keyframe.position],
                })),
                time: record.timeline.time,
                duration: record.timeline.duration,
                playing: record.timeline.playing,
                loop: record.timeline.loop,
                position: record.root.position.toArray(),
                rotation: [
                    record.root.rotation.x,
                    record.root.rotation.y,
                    record.root.rotation.z,
                ],
                scale: record.root.scale.toArray(),
            })),
        };
    },
    get scene() {
        return scene;
    },
    get camera() {
        return camera;
    },
    get renderer() {
        return renderer;
    },
    webglError,
};

window.requestAnimationFrame(animate);

importModelUrl(assetUrl('./source/public/assets/duck_model.glb'), {
    name: 'duck_model.glb',
    preferredId: 'duck-model',
    source: 'sample',
    select: false,
    spawn: [-0.1, 0.72, 0.75],
    accent: '#f5c451',
    silent: true,
}).catch(() => {
    setImportStatus('Bundled GLB could not be loaded. Local file upload is still available.', true);
});
