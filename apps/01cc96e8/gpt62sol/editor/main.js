import { TerrainBuilder } from './TerrainBuilder.js';

const byId = id => document.getElementById(id);
const canvas = byId('canvas');
const terrain = new TerrainBuilder(canvas);
const generation = [
    { id: 'terrainSize', key: 'size', label: 'Terrain size', min: 1, max: 20, step: 1, unit: ' km' },
    { id: 'geologicalComplexity', label: 'Geological complexity', min: 0, max: 2, step: 0.1, digits: 1 },
    { id: 'domainWarping', label: 'Domain warping', min: 0, max: 1, step: 0.05, digits: 2 },
    { id: 'reliefAmplitude', label: 'Relief amplitude', min: 0.2, max: 4, step: 0.1, digits: 1, unit: '×' },
    { id: 'featureScale', label: 'Feature scale', min: 0.1, max: 3, step: 0.1, digits: 1, unit: '×' }
];
const brushes = [
    { id: 'brushSize', key: 'size', label: 'Brush size', min: 1, max: 500, step: 1, unit: ' m' },
    { id: 'brushStrength', key: 'strength', label: 'Brush strength', min: 0.1, max: 2, step: 0.1, digits: 1 }
];
const erosion = [
    { id: 'erosionIterations', key: 'iterations', label: 'Iterations', min: 10, max: 500, step: 10 },
    { id: 'rainStrength', label: 'Rain strength', min: 0.001, max: 0.1, step: 0.001, digits: 3 },
    { id: 'erosionStrength', label: 'Erosion strength', min: 0.1, max: 1, step: 0.05, digits: 2 },
    { id: 'thermalRate', label: 'Thermal rate', min: 0.01, max: 0.5, step: 0.01, digits: 2 }
];

function paintSlider(field) {
    const value = field.input.valueAsNumber;
    field.input.style.setProperty('--fill', `${(value - field.min) / (field.max - field.min) * 100}%`);
    const rounded = value.toFixed(field.digits ?? 0);
    field.output.value = `${Number(rounded) === value ? rounded : value}${field.unit ?? ''}`;
}

function setupSliders(container, fields, values, onInput) {
    for (const field of fields) {
        field.key ??= field.id;
        const row = document.createElement('div');
        row.className = 'slider';
        row.innerHTML = `<div class="slider-caption"><label for="${field.id}">${field.label}</label><output for="${field.id}" id="${field.id}Value"></output></div><input type="range" id="${field.id}" min="${field.min}" max="${field.max}" step="${field.step}">`;
        field.input = row.querySelector('input');
        field.output = row.querySelector('output');
        field.input.addEventListener('input', () => {
            paintSlider(field);
            onInput?.(field.key, field.input.valueAsNumber);
        });
        byId(container).append(row);
    }
    syncSliders(fields, values);
}

function syncSliders(fields, values) {
    for (const field of fields) {
        const value = values[field.key];
        field.input.step = field.step;
        field.input.value = value;
        if (field.input.valueAsNumber !== value) {
            field.input.step = 'any';
            field.input.value = value;
        }
        paintSlider(field);
    }
}

function showMessage(text, error = false) {
    const message = byId('projectMessage');
    message.classList.toggle('error', error);
    message.textContent = text;
    message.hidden = !text;
}

function updateMetrics() {
    const { size, resolution } = terrain.config;
    byId('dimensions').textContent = `${size} × ${size} km`;
    byId('resolution').textContent = `${resolution} × ${resolution}`;
    let min = Infinity;
    let max = -Infinity;
    for (const height of terrain.brushes.getHeightData()) {
        min = Math.min(min, height);
        max = Math.max(max, height);
    }
    const format = number => Math.abs(number) >= 1e6 ? number.toExponential(1) : Math.round(number).toLocaleString('en-US');
    byId('elevation').textContent = `${format(min)}–${format(max)} m`;
}

let pendingConfig = {};
let generationTimer;
function generate() {
    clearTimeout(generationTimer);
    if (!Object.keys(pendingConfig).length) return;
    terrain.generate({ ...terrain.config, ...pendingConfig });
    pendingConfig = {};
    showMessage('');
    updateMetrics();
}

function scheduleGeneration(key, value) {
    pendingConfig[key] = value;
    clearTimeout(generationTimer);
    generationTimer = setTimeout(generate, 150);
}

function syncGeneration() {
    syncSliders(generation, terrain.config);
    byId('seed').value = terrain.config.seed;
    byId('seedValue').value = terrain.config.seed;
    byId('gridToggle').checked = terrain.grid.visible;
    updateMetrics();
}

setupSliders('generationSliders', generation, terrain.config, scheduleGeneration);
for (const field of generation) {
    field.input.addEventListener('change', () => {
        if (field.input.valueAsNumber !== terrain.config[field.key]) pendingConfig[field.key] = field.input.valueAsNumber;
        paintSlider(field);
        generate();
    });
}
setupSliders('brushSliders', brushes, terrain.brushes.getBrushSettings(), (key, value) => {
    terrain.brushes.setBrushSettings({ [key]: value });
    terrain.needsRender = true;
});
setupSliders('erosionSliders', erosion, terrain.erosion.getConfig());
syncGeneration();

byId('seed').addEventListener('change', event => {
    const value = event.target.valueAsNumber;
    if (!Number.isSafeInteger(value)) {
        event.target.value = terrain.config.seed;
        return;
    }
    pendingConfig.seed = value;
    generate();
    syncGeneration();
});
byId('randomizeSeed').addEventListener('click', () => {
    pendingConfig.seed = Math.floor(Math.random() * 1_000_000);
    generate();
    syncGeneration();
});
byId('gridToggle').addEventListener('change', event => terrain.setGrid(event.target.checked));

const tabs = [...document.querySelectorAll('[data-panel]')];
function showPanel(panel) {
    for (const tab of tabs) {
        const selected = tab.dataset.panel === panel;
        tab.setAttribute('aria-pressed', selected);
        byId(`${tab.dataset.panel}-panel`).hidden = !selected;
    }
}
for (const tab of tabs) tab.addEventListener('click', () => showPanel(tab.dataset.panel));

function setMode(mode) {
    terrain.setMode(mode);
    byId('orbitMode').setAttribute('aria-pressed', mode === 'orbit');
    byId('brushMode').setAttribute('aria-pressed', mode === 'brush');
    byId('status').innerHTML = mode === 'orbit' ? 'Drag to orbit <span>·</span> Scroll to zoom' : 'Press and drag to sculpt';
    if (mode === 'brush') showPanel('sculpt');
}
byId('orbitMode').addEventListener('click', () => setMode('orbit'));
byId('brushMode').addEventListener('click', () => setMode('brush'));
canvas.addEventListener('keydown', event => {
    if (event.key.toLowerCase() === 'b') setMode(terrain.mode === 'orbit' ? 'brush' : 'orbit');
});

const brushButtons = [...document.querySelectorAll('.brush-mode')];
function syncBrushes() {
    const settings = terrain.brushes.getBrushSettings();
    for (const button of brushButtons) button.setAttribute('aria-pressed', button.dataset.mode === settings.mode);
    syncSliders(brushes, settings);
    terrain.needsRender = true;
}
for (const button of brushButtons) {
    button.addEventListener('click', () => {
        const mode = button.dataset.mode;
        if (mode === 'mountain' && !terrain.brushes.getBrushSettings().mountainPreset) terrain.brushes.applyMountainPreset('alaskan');
        else terrain.brushes.setBrushSettings({ mode });
        setMode('brush');
        syncBrushes();
    });
}
for (const [id, preset] of [['alaskanPreset', 'alaskan'], ['desertMountainPreset', 'desert']]) {
    byId(id).addEventListener('click', () => {
        terrain.brushes.applyMountainPreset(preset);
        setMode('brush');
        syncBrushes();
    });
}

let drawingPointer = null;
canvas.addEventListener('pointerdown', event => {
    if (terrain.mode !== 'brush' || !event.isPrimary || event.button !== 0) return;
    drawingPointer = event.pointerId;
    canvas.setPointerCapture(drawingPointer);
    terrain.brushes.handleMouseDown(event, terrain.camera, canvas);
});
canvas.addEventListener('pointermove', event => {
    if (terrain.mode !== 'brush' || !event.isPrimary) return;
    terrain.brushes.handleMouseMove(event, terrain.camera, canvas);
    terrain.needsRender = true;
});
function finishStroke(event) {
    if (event.pointerId !== drawingPointer) return;
    drawingPointer = null;
    terrain.brushes.handleMouseUp();
    updateMetrics();
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, finishStroke);
canvas.addEventListener('pointerleave', () => {
    if (terrain.brushes.brushPreview) terrain.brushes.brushPreview.visible = false;
    terrain.needsRender = true;
});

const readErosion = () => Object.fromEntries(erosion.map(({ key, input }) => [key, input.valueAsNumber]));
function erode(settings, river = false) {
    try {
        terrain.applyErosion(settings, river);
        updateMetrics();
        showMessage('');
    } catch (error) {
        showMessage(`Erosion failed: ${error.message}`, true);
    }
}
byId('applyCustomErosion').addEventListener('click', () => erode(readErosion()));
byId('gentleErosion').addEventListener('click', () => erode({ iterations: 50, rainStrength: 0.01, erosionStrength: 0.1, thermalRate: 0.05 }));
byId('createRiver').addEventListener('click', () => erode(readErosion(), true));

const fileInput = byId('projectFile');
byId('importProject').addEventListener('click', () => fileInput.click());
let latestSelection = 0;
fileInput.addEventListener('change', async () => {
    const [file] = fileInput.files;
    fileInput.value = '';
    if (!file) return;
    const selection = ++latestSelection;
    try {
        const text = await file.text();
        if (selection !== latestSelection) return;
        terrain.importProject(text);
        clearTimeout(generationTimer);
        pendingConfig = {};
        syncGeneration();
        showMessage(`Imported ${file.name}.`);
    } catch (error) {
        if (selection === latestSelection) showMessage(`Import failed: ${error.message}`, true);
    }
});

function download(url, filename) {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
}
byId('exportProject').addEventListener('click', () => {
    try {
        const blob = new Blob([terrain.exportProject()], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        download(url, 'terrain-project.json');
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
        showMessage(`Export failed: ${error.message}`, true);
    }
});
byId('exportHeightmap').addEventListener('click', () => download(terrain.exportHeightmap(), 'heightmap.png'));
