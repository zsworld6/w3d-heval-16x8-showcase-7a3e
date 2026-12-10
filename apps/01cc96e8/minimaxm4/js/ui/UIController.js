import { EditorMode } from '../core/TerrainBuilder.js';
import { parseProject, ProjectValidationError } from '../core/ProjectIO.js';

const PREVIEW_SIZE = 150;

/**
 * Binds the DOM controls to a {@link TerrainBuilder}.
 *
 * Every listener is attached exactly once in the constructor, so importing a
 * project (or any other state change) can never register duplicate handlers.
 */
export class UIController {
    /**
     * @param {import('../core/TerrainBuilder.js').TerrainBuilder} terrainBuilder
     */
    constructor(terrainBuilder) {
        this.terrainBuilder = terrainBuilder;
        this.canvas = document.getElementById('canvas');
        this.previewCanvas = document.getElementById('heightPreview');
        this.previewContext = this.previewCanvas ? this.previewCanvas.getContext('2d') : null;
        this.previewFrame = null;
        this.listenersAttached = false;
        this.importToken = 0;

        this.setupEventListeners();
        this.updateUI();
        this.updateStatus();
        this.renderHeightPreview();

        this.terrainBuilder.on('terrain-updated', () => this.schedulePreviewRender());
        this.terrainBuilder.on('grid-changed', ({ visible }) => this.syncGridToggle(visible));
        this.terrainBuilder.on('mode-changed', () => this.syncModeControls());
        this.terrainBuilder.on('config-changed', ({ source }) => {
            if (source === 'import') {
                this.updateUI();
                this.updateStatus();
            }
        });
    }

    // -------------------------------------------------------------- listeners

    setupEventListeners() {
        if (this.listenersAttached) return;
        this.listenersAttached = true;

        this.setupModeControls();
        this.setupGenerationControls();
        this.setupBrushControls();
        this.setupErosionControls();
        this.setupProjectControls();
        this.setupCanvasControls();
    }

    setupModeControls() {
        const modeToggle = document.getElementById('modeToggle');
        const resetView = document.getElementById('resetView');

        modeToggle?.addEventListener('click', () => {
            const next = this.terrainBuilder.getMode() === EditorMode.ORBIT ? EditorMode.BRUSH : EditorMode.ORBIT;
            this.terrainBuilder.setMode(next);
        });

        resetView?.addEventListener('click', () => {
            this.terrainBuilder.resetView();
        });

        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Tab' || event.defaultPrevented) return;
            const target = event.target;
            if (target instanceof HTMLElement) {
                const tag = target.tagName;
                if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON' || target.isContentEditable) {
                    return;
                }
            }
            event.preventDefault();
            const next = this.terrainBuilder.getMode() === EditorMode.ORBIT ? EditorMode.BRUSH : EditorMode.ORBIT;
            this.terrainBuilder.setMode(next);
        });
    }

    setupGenerationControls() {
        const bindRange = (id, apply) => {
            const element = document.getElementById(id);
            element?.addEventListener('input', () => apply(parseFloat(element.value)));
        };

        bindRange('terrainSize', (value) => {
            this.terrainBuilder.updateConfig({ size: value });
            this.updateValueDisplay('terrainSizeValue', `${value} km`);
        });

        bindRange('geologicalComplexity', (value) => {
            this.terrainBuilder.updateConfig({ geologicalComplexity: value });
            this.updateValueDisplay('geologicalComplexityValue', value.toFixed(1));
        });

        bindRange('domainWarping', (value) => {
            this.terrainBuilder.updateConfig({ domainWarping: value });
            this.updateValueDisplay('domainWarpingValue', value.toFixed(2));
        });

        bindRange('reliefAmplitude', (value) => {
            this.terrainBuilder.updateConfig({ reliefAmplitude: value });
            this.updateValueDisplay('reliefAmplitudeValue', `${value.toFixed(1)}x`);
        });

        bindRange('featureScale', (value) => {
            this.terrainBuilder.updateConfig({ featureScale: value });
            this.updateValueDisplay('featureScaleValue', `${value.toFixed(1)}x`);
        });

        const resolutionSelect = document.getElementById('terrainResolution');
        resolutionSelect?.addEventListener('change', () => {
            const value = parseInt(resolutionSelect.value, 10);
            if (Number.isInteger(value) && value >= 2) {
                this.terrainBuilder.updateConfig({ resolution: value });
            }
        });

        const terrainTypeSelect = document.getElementById('terrainType');
        terrainTypeSelect?.addEventListener('change', () => {
            this.terrainBuilder.updateConfig({ terrainType: terrainTypeSelect.value });
        });

        const seedInput = document.getElementById('seed');
        seedInput?.addEventListener('input', () => {
            const value = Number(seedInput.value);
            if (Number.isInteger(value) && value >= 0) {
                this.terrainBuilder.updateConfig({ seed: value });
                this.updateValueDisplay('seedValue', String(value));
            }
        });

        const randomizeSeed = document.getElementById('randomizeSeed');
        randomizeSeed?.addEventListener('click', () => {
            const seed = this.terrainBuilder.randomizeSeed();
            if (seedInput) seedInput.value = String(seed);
            this.updateValueDisplay('seedValue', String(seed));
        });

        const gridToggle = document.getElementById('gridToggle');
        gridToggle?.addEventListener('change', () => {
            this.terrainBuilder.setGridVisible(gridToggle.checked);
        });
    }

    setupBrushControls() {
        const brushModes = document.querySelectorAll('.brush-mode');
        brushModes.forEach((mode) => {
            const activate = () => {
                brushModes.forEach((other) => other.classList.remove('active'));
                mode.classList.add('active');
                const brushMode = mode.getAttribute('data-mode');
                this.terrainBuilder.getBrushSystem().setBrushSettings({ mode: brushMode });
            };

            mode.addEventListener('click', activate);
            mode.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    activate();
                }
            });
        });

        const brushSize = document.getElementById('brushSize');
        brushSize?.addEventListener('input', () => {
            const value = parseFloat(brushSize.value);
            this.terrainBuilder.getBrushSystem().setBrushSettings({ size: value });
            this.updateValueDisplay('brushSizeValue', `${value}m`);
        });

        const brushStrength = document.getElementById('brushStrength');
        brushStrength?.addEventListener('input', () => {
            const value = parseFloat(brushStrength.value);
            this.terrainBuilder.getBrushSystem().setBrushSettings({ strength: value });
            this.updateValueDisplay('brushStrengthValue', value.toFixed(1));
        });

        document.getElementById('alaskanPreset')?.addEventListener('click', () => {
            this.terrainBuilder.getBrushSystem().applyMountainPreset('alaskan');
            this.updateBrushUI();
        });

        document.getElementById('desertMountainPreset')?.addEventListener('click', () => {
            this.terrainBuilder.getBrushSystem().applyMountainPreset('desert');
            this.updateBrushUI();
        });
    }

    setupErosionControls() {
        document.getElementById('gentleErosion')?.addEventListener('click', () => {
            this.terrainBuilder.applyGentleErosion();
            this.updateErosionUI();
            this.schedulePreviewRender();
        });

        document.getElementById('createRiver')?.addEventListener('click', () => {
            const size = this.terrainBuilder.getConfig().size * 1000;
            this.terrainBuilder.createRiver(-size * 0.3, size * 0.2, size * 0.3, -size * 0.2);
            this.schedulePreviewRender();
        });

        const bindRange = (id, displayId, format) => {
            const element = document.getElementById(id);
            element?.addEventListener('input', () => {
                this.updateValueDisplay(displayId, format(parseFloat(element.value)));
            });
        };

        bindRange('erosionIterations', 'erosionIterationsValue', (value) => String(Math.round(value)));
        bindRange('rainStrength', 'rainStrengthValue', (value) => value.toFixed(3));
        bindRange('erosionStrength', 'erosionStrengthValue', (value) => value.toFixed(2));
        bindRange('thermalRate', 'thermalRateValue', (value) => value.toFixed(2));

        document.getElementById('applyCustomErosion')?.addEventListener('click', () => {
            const read = (id, fallback) => {
                const element = document.getElementById(id);
                const value = element ? parseFloat(element.value) : NaN;
                return Number.isFinite(value) ? value : fallback;
            };

            this.terrainBuilder.applyErosion({
                iterations: Math.round(read('erosionIterations', 100)),
                rainStrength: read('rainStrength', 0.02),
                erosionStrength: read('erosionStrength', 0.3),
                thermalRate: read('thermalRate', 0.1)
            });
            this.updateErosionUI();
            this.schedulePreviewRender();
        });
    }

    setupProjectControls() {
        const importButton = document.getElementById('importProject');
        const fileInput = document.getElementById('importProjectInput');

        importButton?.addEventListener('click', () => {
            // Always open a fresh chooser, even for the file that was imported last.
            if (fileInput) fileInput.value = '';
            fileInput?.click();
        });

        fileInput?.addEventListener('change', () => {
            const file = fileInput.files && fileInput.files[0];
            if (!file) return;
            this.importProjectFile(file);
            fileInput.value = '';
        });

        document.getElementById('exportProject')?.addEventListener('click', () => {
            this.exportProject();
        });

        document.getElementById('exportHeightmap')?.addEventListener('click', () => {
            this.exportHeightmap();
        });
    }

    setupCanvasControls() {
        if (!this.canvas) return;

        const brushSystem = () => this.terrainBuilder.getBrushSystem();
        const camera = () => this.terrainBuilder.getCamera();

        this.canvas.addEventListener('pointerdown', (event) => {
            if (this.terrainBuilder.getMode() !== EditorMode.BRUSH) return;
            if (event.button !== 0) return;
            try {
                this.canvas.setPointerCapture(event.pointerId);
            } catch {
                // Pointer capture is a nicety, not a requirement.
            }
            brushSystem().handlePointerDown(event, camera(), this.canvas);
        });

        this.canvas.addEventListener('pointermove', (event) => {
            brushSystem().handlePointerMove(event, camera(), this.canvas);
        });

        const endStroke = () => {
            brushSystem().handlePointerUp();
            this.schedulePreviewRender();
        };

        this.canvas.addEventListener('pointerup', endStroke);
        this.canvas.addEventListener('pointercancel', endStroke);
        this.canvas.addEventListener('pointerleave', endStroke);
        window.addEventListener('blur', () => brushSystem().handlePointerUp());
    }

    // ------------------------------------------------------------ project I/O

    /**
     * Reads, validates and applies a project file.
     *
     * The file is validated completely before anything is mutated: a rejected
     * file leaves the terrain, the controls and the grid exactly as they were.
     *
     * @param {File} file
     */
    async importProjectFile(file) {
        // Only the most recent import may touch the editor state.
        const token = ++this.importToken;

        let text;
        try {
            text = await this.readFileText(file);
        } catch (error) {
            if (token !== this.importToken) return;
            this.setProjectMessage(`Import failed: the file could not be read (${error.message}).`, 'error');
            console.warn('Failed to read project file:', error);
            return;
        }

        if (token !== this.importToken) return;

        let project;
        try {
            project = parseProject(text);
        } catch (error) {
            if (token !== this.importToken) return;
            const message = error instanceof ProjectValidationError
                ? error.message
                : `unexpected error (${error.message})`;
            this.setProjectMessage(`Import failed: ${message}`, 'error');
            // A rejected file is an expected outcome, not an application fault.
            console.warn(`Rejected project file: ${message}`);
            return;
        }

        try {
            this.terrainBuilder.importProject(project);
        } catch (error) {
            if (token !== this.importToken) return;
            this.setProjectMessage(`Import failed: ${error.message}`, 'error');
            console.error('Failed to apply project:', error);
            return;
        }

        this.updateUI();
        this.updateStatus();
        this.renderHeightPreview();

        const { resolution, seed } = project.config;
        this.setProjectMessage(
            `Imported ${resolution}×${resolution} project (seed ${seed}, grid ${project.gridVisible ? 'on' : 'off'}).`,
            'success'
        );
    }

    readFileText(file) {
        if (typeof file.text === 'function') {
            return file.text();
        }
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error || new Error('read error'));
            reader.readAsText(file);
        });
    }

    exportProject() {
        try {
            const json = this.terrainBuilder.exportProject();
            this.downloadFile(
                new Blob([json], { type: 'application/json' }),
                'terrain-project.json'
            );
            const { resolution } = this.terrainBuilder.getConfig();
            this.setProjectMessage(
                `Exported ${resolution}×${resolution} project (${(json.length / 1024).toFixed(0)} kB).`,
                'success'
            );
        } catch (error) {
            console.error('Failed to export project:', error);
            this.setProjectMessage(`Export failed: ${error.message}`, 'error');
        }
    }

    exportHeightmap() {
        try {
            const dataUrl = this.terrainBuilder.exportHeightmap();
            this.downloadDataUrl(dataUrl, 'heightmap.png');
            this.setProjectMessage('Exported heightmap.png.', 'success');
        } catch (error) {
            console.error('Failed to export heightmap:', error);
            this.setProjectMessage(`Export failed: ${error.message}`, 'error');
        }
    }

    downloadFile(blob, filename) {
        const url = URL.createObjectURL(blob);
        this.triggerDownload(url, filename);
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    }

    downloadDataUrl(dataUrl, filename) {
        this.triggerDownload(dataUrl, filename);
    }

    triggerDownload(url, filename) {
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    setProjectMessage(message, state = 'info') {
        const element = document.getElementById('projectMessage');
        if (!element) return;
        element.textContent = message;
        element.dataset.state = state;
        element.setAttribute('role', state === 'error' ? 'alert' : 'status');
    }

    // ------------------------------------------------------------------- sync

    updateValueDisplay(elementId, value) {
        const element = document.getElementById(elementId);
        if (element) element.textContent = value;
    }

    /** Pushes the live builder state into every control. */
    updateUI() {
        const config = this.terrainBuilder.getConfig();

        const setRange = (id, value, displayId, formatted) => {
            const element = document.getElementById(id);
            if (element) element.value = String(value);
            if (displayId) this.updateValueDisplay(displayId, formatted);
        };

        setRange('terrainSize', config.size, 'terrainSizeValue', `${config.size} km`);
        setRange('geologicalComplexity', config.geologicalComplexity, 'geologicalComplexityValue', config.geologicalComplexity.toFixed(1));
        setRange('domainWarping', config.domainWarping, 'domainWarpingValue', config.domainWarping.toFixed(2));
        setRange('reliefAmplitude', config.reliefAmplitude, 'reliefAmplitudeValue', `${config.reliefAmplitude.toFixed(1)}x`);
        setRange('featureScale', config.featureScale, 'featureScaleValue', `${config.featureScale.toFixed(1)}x`);

        const seedInput = document.getElementById('seed');
        if (seedInput) seedInput.value = String(config.seed);
        this.updateValueDisplay('seedValue', String(config.seed));

        const terrainTypeSelect = document.getElementById('terrainType');
        if (terrainTypeSelect) terrainTypeSelect.value = config.terrainType;

        this.syncResolutionSelect(config.resolution);
        this.syncGridToggle(this.terrainBuilder.isGridVisible());

        this.updateBrushUI();
        this.updateErosionUI();
    }

    /** Adds a temporary option when an imported resolution is not in the list. */
    syncResolutionSelect(resolution) {
        const select = document.getElementById('terrainResolution');
        if (!select) return;

        const value = String(resolution);
        const exists = Array.from(select.options).some((option) => option.value === value);
        if (!exists) {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = `${value} × ${value}`;
            option.dataset.imported = 'true';
            select.appendChild(option);
        }
        select.value = value;
    }

    syncGridToggle(visible) {
        const gridToggle = document.getElementById('gridToggle');
        if (gridToggle) gridToggle.checked = Boolean(visible);
    }

    syncModeControls() {
        const mode = this.terrainBuilder.getMode();
        const modeToggle = document.getElementById('modeToggle');
        if (modeToggle) {
            modeToggle.textContent = `Mode: ${mode === EditorMode.ORBIT ? 'Orbit' : 'Brush'}`;
            modeToggle.dataset.mode = mode;
        }
        this.updateStatus();
    }

    updateStatus() {
        const status = document.getElementById('status');
        const modeLabel = document.getElementById('statusMode');
        const detail = document.getElementById('statusDetail');
        if (!status || !modeLabel || !detail) return;

        const mode = this.terrainBuilder.getMode();
        status.dataset.mode = mode;
        if (mode === EditorMode.BRUSH) {
            modeLabel.textContent = 'Brush mode';
            detail.textContent = ' — drag on the terrain to sculpt, Tab returns to orbit';
        } else {
            modeLabel.textContent = 'Orbit mode';
            detail.textContent = ' — drag to rotate, scroll to zoom, right-drag to pan';
        }
    }

    updateBrushUI() {
        const settings = this.terrainBuilder.getBrushSystem().getBrushSettings();

        document.querySelectorAll('.brush-mode').forEach((mode) => {
            mode.classList.toggle('active', mode.getAttribute('data-mode') === settings.mode);
        });

        const brushSize = document.getElementById('brushSize');
        if (brushSize) {
            brushSize.value = String(settings.size);
            this.updateValueDisplay('brushSizeValue', `${settings.size}m`);
        }

        const brushStrength = document.getElementById('brushStrength');
        if (brushStrength) {
            brushStrength.value = String(settings.strength);
            this.updateValueDisplay('brushStrengthValue', Number(settings.strength).toFixed(1));
        }
    }

    updateErosionUI() {
        const config = this.terrainBuilder.getErosionConfig();

        const setSlider = (id, value, displayId, formatted) => {
            const element = document.getElementById(id);
            if (element) element.value = String(value);
            if (displayId) this.updateValueDisplay(displayId, formatted);
        };

        setSlider('erosionIterations', config.iterations, 'erosionIterationsValue', String(config.iterations));
        setSlider('rainStrength', config.rainStrength, 'rainStrengthValue', config.rainStrength.toFixed(3));
        setSlider('erosionStrength', config.erosionStrength, 'erosionStrengthValue', config.erosionStrength.toFixed(2));
        setSlider('thermalRate', config.thermalRate, 'thermalRateValue', config.thermalRate.toFixed(2));
    }

    // ---------------------------------------------------------------- preview

    schedulePreviewRender() {
        if (this.previewFrame !== null) return;
        this.previewFrame = requestAnimationFrame(() => {
            this.previewFrame = null;
            this.renderHeightPreview();
        });
    }

    /** Draws the live heightfield (post-sculpt, post-erosion) into the preview. */
    renderHeightPreview() {
        const ctx = this.previewContext;
        if (!ctx) return;

        const heights = this.terrainBuilder.getHeights();
        const resolution = this.terrainBuilder.getConfig().resolution;
        const imageData = ctx.createImageData(PREVIEW_SIZE, PREVIEW_SIZE);
        const data = imageData.data;

        if (!heights || heights.length === 0) {
            ctx.putImageData(imageData, 0, 0);
            return;
        }

        const stats = this.terrainBuilder.getHeightStats();
        const range = stats.max - stats.min;
        const scale = resolution / PREVIEW_SIZE;

        for (let y = 0; y < PREVIEW_SIZE; y++) {
            for (let x = 0; x < PREVIEW_SIZE; x++) {
                const sourceX = Math.min(resolution - 1, Math.floor(x * scale));
                const sourceY = Math.min(resolution - 1, Math.floor(y * scale));
                const height = heights[sourceY * resolution + sourceX] ?? 0;
                const normalized = range > 0 ? (height - stats.min) / range : 0.5;
                const value = Math.floor(Math.max(0, Math.min(1, normalized)) * 255);
                const index = (y * PREVIEW_SIZE + x) * 4;
                data[index] = value;
                data[index + 1] = value;
                data[index + 2] = value;
                data[index + 3] = 255;
            }
        }

        ctx.putImageData(imageData, 0, 0);

        const statsElement = document.getElementById('heightStats');
        if (statsElement) {
            statsElement.innerHTML =
                `Min: ${stats.min.toFixed(1)}<br>Max: ${stats.max.toFixed(1)}<br>` +
                `Mean: ${stats.mean.toFixed(1)}<br>${resolution}×${resolution}`;
        }
    }
}
