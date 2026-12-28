export class UIController {
    terrainBuilder;
    canvas;
    importToken = 0;
    constructor(terrainBuilder) {
        this.terrainBuilder = terrainBuilder;
        this.canvas = document.getElementById('canvas');
        this.setupEventListeners();
        this.updateUI();
    }
    setupEventListeners() {
        this.setupModeControls();
        const terrainSizeSlider = document.getElementById('terrainSize');
        const geologicalComplexitySlider = document.getElementById('geologicalComplexity');
        const domainWarpingSlider = document.getElementById('domainWarping');
        const reliefAmplitudeSlider = document.getElementById('reliefAmplitude');
        const featureScaleSlider = document.getElementById('featureScale');
        const seedInput = document.getElementById('seed');
        const randomizeSeedBtn = document.getElementById('randomizeSeed');
        const terrainTypeSelect = document.getElementById('terrainType');
        terrainSizeSlider?.addEventListener('input', () => {
            const value = parseFloat(terrainSizeSlider.value);
            if (!Number.isFinite(value))
                return;
            this.terrainBuilder.updateConfig({ size: value });
            this.updateValueDisplay('terrainSizeValue', `${value} km`);
        });
        geologicalComplexitySlider?.addEventListener('input', () => {
            const value = parseFloat(geologicalComplexitySlider.value);
            if (!Number.isFinite(value))
                return;
            this.terrainBuilder.updateConfig({ geologicalComplexity: value });
            this.updateValueDisplay('geologicalComplexityValue', this.formatControlValue(value, 1));
        });
        domainWarpingSlider?.addEventListener('input', () => {
            const value = parseFloat(domainWarpingSlider.value);
            if (!Number.isFinite(value))
                return;
            this.terrainBuilder.updateConfig({ domainWarping: value });
            this.updateValueDisplay('domainWarpingValue', this.formatControlValue(value, 2));
        });
        reliefAmplitudeSlider?.addEventListener('input', () => {
            const value = parseFloat(reliefAmplitudeSlider.value);
            if (!Number.isFinite(value))
                return;
            this.terrainBuilder.updateConfig({ reliefAmplitude: value });
            this.updateValueDisplay('reliefAmplitudeValue', `${this.formatControlValue(value, 1)}x`);
        });
        featureScaleSlider?.addEventListener('input', () => {
            const value = parseFloat(featureScaleSlider.value);
            if (!Number.isFinite(value))
                return;
            this.terrainBuilder.updateConfig({ featureScale: value });
            this.updateValueDisplay('featureScaleValue', `${this.formatControlValue(value, 1)}x`);
        });
        seedInput?.addEventListener('input', () => {
            const value = Number(seedInput.value);
            if (seedInput.value.trim() !== '' && Number.isSafeInteger(value)) {
                this.terrainBuilder.updateConfig({ seed: value });
                this.updateValueDisplay('seedValue', value.toString());
            }
        });
        randomizeSeedBtn?.addEventListener('click', () => {
            this.terrainBuilder.randomizeSeed();
            this.updateUI();
        });
        terrainTypeSelect?.addEventListener('change', () => {
            this.terrainBuilder.setTerrainType(terrainTypeSelect.value);
            this.updateUI();
        });
        const brushModes = document.querySelectorAll('.brush-mode');
        const brushSizeSlider = document.getElementById('brushSize');
        const brushStrengthSlider = document.getElementById('brushStrength');
        brushModes.forEach(mode => {
            mode.addEventListener('click', () => {
                brushModes.forEach(item => item.classList.remove('active'));
                mode.classList.add('active');
                const brushMode = mode.getAttribute('data-mode');
                this.terrainBuilder.getBrushSystem().setBrushSettings({ mode: brushMode });
            });
        });
        brushSizeSlider?.addEventListener('input', () => {
            const value = parseFloat(brushSizeSlider.value);
            if (!Number.isFinite(value))
                return;
            this.terrainBuilder.getBrushSystem().setBrushSettings({ size: value });
            this.updateValueDisplay('brushSizeValue', `${value}m`);
        });
        brushStrengthSlider?.addEventListener('input', () => {
            const value = parseFloat(brushStrengthSlider.value);
            if (!Number.isFinite(value))
                return;
            this.terrainBuilder.getBrushSystem().setBrushSettings({ strength: value });
            this.updateValueDisplay('brushStrengthValue', value.toString());
        });
        document.getElementById('alaskanPreset')?.addEventListener('click', () => {
            this.terrainBuilder.getBrushSystem().applyMountainPreset('alaskan');
            this.updateBrushUI();
        });
        document.getElementById('desertMountainPreset')?.addEventListener('click', () => {
            this.terrainBuilder.getBrushSystem().applyMountainPreset('desert');
            this.updateBrushUI();
        });
        document.getElementById('exportHeightmap')?.addEventListener('click', () => {
            this.exportHeightmap();
        });
        document.getElementById('exportProject')?.addEventListener('click', () => {
            this.exportProject();
        });
        const importProjectBtn = document.getElementById('importProject');
        let importProjectInput = document.getElementById('importProjectInput');
        if (!importProjectInput) {
            importProjectInput = document.createElement('input');
            importProjectInput.type = 'file';
            importProjectInput.id = 'importProjectInput';
            importProjectInput.accept = '.json,application/json';
            importProjectInput.hidden = true;
            (document.getElementById('export-panel') || document.body).appendChild(importProjectInput);
        }
        importProjectBtn?.addEventListener('click', () => {
            importProjectInput.click();
        });
        importProjectInput.addEventListener('change', () => {
            const file = importProjectInput.files?.[0];
            if (file) {
                void this.importProjectFile(file);
            }
        });
        const gridToggle = document.getElementById('gridToggle');
        gridToggle?.addEventListener('change', () => {
            this.terrainBuilder.toggleGrid(gridToggle.checked);
        });
        gridToggle?.addEventListener('input', () => {
            this.terrainBuilder.toggleGrid(gridToggle.checked);
        });
        this.setupErosionControls();
        this.canvas.addEventListener('mousedown', (event) => {
            this.terrainBuilder.getBrushSystem().handleMouseDown(event, this.terrainBuilder.getCamera(), this.canvas);
        });
        this.canvas.addEventListener('mousemove', (event) => {
            this.terrainBuilder.getBrushSystem().handleMouseMove(event, this.terrainBuilder.getCamera(), this.canvas);
        });
        this.canvas.addEventListener('mouseup', () => {
            this.terrainBuilder.getBrushSystem().handleMouseUp();
        });
        this.canvas.addEventListener('mouseleave', () => {
            this.terrainBuilder.getBrushSystem().handleMouseUp();
        });
    }
    setupModeControls() {
        let modeToggle = document.getElementById('modeToggle');
        if (!modeToggle) {
            modeToggle = document.createElement('button');
            modeToggle.type = 'button';
            modeToggle.id = 'modeToggle';
            modeToggle.className = 'mode-toggle';
            (document.getElementById('viewport') || document.body).appendChild(modeToggle);
        }
        modeToggle.addEventListener('click', () => {
            const currentMode = this.terrainBuilder.getMode();
            const newMode = currentMode === 'orbit' ? 'brush' : 'orbit';
            this.terrainBuilder.setMode(newMode);
        });
    }
    async importProjectFile(file) {
        const token = ++this.importToken;
        try {
            const text = await file.text();
            if (token !== this.importToken)
                return false;
            return this.importProjectFromText(text);
        }
        catch (error) {
            if (token === this.importToken) {
                const detail = error instanceof Error ? error.message : String(error);
                this.showImportStatus(`Import failed: could not read file (${detail})`, true);
            }
            return false;
        }
        finally {
            const input = document.getElementById('importProjectInput');
            if (input && token === this.importToken) {
                input.value = '';
            }
        }
    }
    importProjectFromText(text) {
        try {
            this.terrainBuilder.importProject(text);
            this.updateUI();
            this.showImportStatus('Project imported successfully.', false);
            window.dispatchEvent(new CustomEvent('weltbuilder:projectimported', {
                detail: {
                    config: this.terrainBuilder.getConfig(),
                    gridVisible: this.terrainBuilder.isGridVisible(),
                    heightCount: this.terrainBuilder.getBrushSystem().getHeightData().length
                }
            }));
            return true;
        }
        catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            this.showImportStatus(`Import failed: ${detail}`, true);
            return false;
        }
    }
    importProject(text) {
        return this.importProjectFromText(text);
    }
    showImportStatus(message, isError) {
        let element = document.getElementById('importStatus');
        if (!element) {
            element = document.createElement('div');
            element.id = 'importStatus';
            (document.getElementById('export-panel') || document.body).appendChild(element);
        }
        element.textContent = message;
        element.className = `project-status ${isError ? 'error' : 'success'}`;
        element.dataset.state = isError ? 'error' : 'success';
        element.setAttribute('role', isError ? 'alert' : 'status');
        document.body.dataset.importState = isError ? 'error' : 'success';
        if (isError) {
            document.body.dataset.importError = message;
        }
        else {
            delete document.body.dataset.importError;
        }
    }
    updateValueDisplay(elementId, value) {
        const element = document.getElementById(elementId);
        if (element) {
            element.textContent = value;
        }
    }
    setRangeControl(slider, value, displayId, displayText) {
        if (!slider.dataset.baseStep) {
            slider.dataset.baseStep = slider.getAttribute('step') || '1';
        }
        slider.setAttribute('step', slider.dataset.baseStep);
        slider.value = value.toString();
        if (Number(slider.value) !== value) {
            slider.setAttribute('step', 'any');
            slider.value = value.toString();
        }
        this.updateValueDisplay(displayId, displayText);
    }
    formatControlValue(value, digits) {
        const fixed = value.toFixed(digits);
        return Number(fixed) === value ? fixed : String(value);
    }
    updateBrushUI() {
        const settings = this.terrainBuilder.getBrushSystem().getBrushSettings();
        const brushModes = document.querySelectorAll('.brush-mode');
        brushModes.forEach(mode => {
            const isActive = mode.getAttribute('data-mode') === settings.mode;
            mode.classList.toggle('active', isActive);
            mode.setAttribute('aria-pressed', isActive.toString());
        });
        const brushSizeSlider = document.getElementById('brushSize');
        const brushStrengthSlider = document.getElementById('brushStrength');
        if (brushSizeSlider) {
            brushSizeSlider.value = settings.size.toString();
            this.updateValueDisplay('brushSizeValue', `${settings.size}m`);
        }
        if (brushStrengthSlider) {
            brushStrengthSlider.value = settings.strength.toString();
            this.updateValueDisplay('brushStrengthValue', settings.strength.toString());
        }
    }
    setupErosionControls() {
        document.getElementById('gentleErosion')?.addEventListener('click', () => {
            this.terrainBuilder.applyGentleErosion();
            this.updateErosionUI();
        });
        const erosionIterationsSlider = document.getElementById('erosionIterations');
        const rainStrengthSlider = document.getElementById('rainStrength');
        const erosionStrengthSlider = document.getElementById('erosionStrength');
        const thermalRateSlider = document.getElementById('thermalRate');
        erosionIterationsSlider?.addEventListener('input', () => {
            this.updateValueDisplay('erosionIterationsValue', erosionIterationsSlider.value);
        });
        rainStrengthSlider?.addEventListener('input', () => {
            this.updateValueDisplay('rainStrengthValue', parseFloat(rainStrengthSlider.value).toFixed(3));
        });
        erosionStrengthSlider?.addEventListener('input', () => {
            this.updateValueDisplay('erosionStrengthValue', parseFloat(erosionStrengthSlider.value).toFixed(2));
        });
        thermalRateSlider?.addEventListener('input', () => {
            this.updateValueDisplay('thermalRateValue', parseFloat(thermalRateSlider.value).toFixed(2));
        });
        document.getElementById('applyCustomErosion')?.addEventListener('click', () => {
            const config = {
                iterations: erosionIterationsSlider ? parseInt(erosionIterationsSlider.value, 10) : 100,
                rainStrength: rainStrengthSlider ? parseFloat(rainStrengthSlider.value) : 0.02,
                erosionStrength: erosionStrengthSlider ? parseFloat(erosionStrengthSlider.value) : 0.3,
                thermalRate: thermalRateSlider ? parseFloat(thermalRateSlider.value) : 0.1
            };
            this.terrainBuilder.applyErosion(config);
            this.updateErosionUI();
        });
        document.getElementById('createRiver')?.addEventListener('click', () => {
            const size = this.terrainBuilder.getConfig().size * 1000;
            this.terrainBuilder.createRiver(-size * 0.3, size * 0.2, size * 0.3, -size * 0.2);
            this.updateErosionUI();
        });
        this.updateErosionUI();
    }
    updateErosionUI() {
        const config = this.terrainBuilder.getErosionConfig();
        const erosionIterationsSlider = document.getElementById('erosionIterations');
        const rainStrengthSlider = document.getElementById('rainStrength');
        const erosionStrengthSlider = document.getElementById('erosionStrength');
        const thermalRateSlider = document.getElementById('thermalRate');
        if (erosionIterationsSlider) {
            erosionIterationsSlider.value = config.iterations.toString();
            this.updateValueDisplay('erosionIterationsValue', config.iterations.toString());
        }
        if (rainStrengthSlider) {
            rainStrengthSlider.value = config.rainStrength.toString();
            this.updateValueDisplay('rainStrengthValue', config.rainStrength.toFixed(3));
        }
        if (erosionStrengthSlider) {
            erosionStrengthSlider.value = config.erosionStrength.toString();
            this.updateValueDisplay('erosionStrengthValue', config.erosionStrength.toFixed(2));
        }
        if (thermalRateSlider) {
            thermalRateSlider.value = config.thermalRate.toString();
            this.updateValueDisplay('thermalRateValue', config.thermalRate.toFixed(2));
        }
    }
    updateUI() {
        const config = this.terrainBuilder.getConfig();
        const terrainSizeSlider = document.getElementById('terrainSize');
        const geologicalComplexitySlider = document.getElementById('geologicalComplexity');
        const domainWarpingSlider = document.getElementById('domainWarping');
        const reliefAmplitudeSlider = document.getElementById('reliefAmplitude');
        const featureScaleSlider = document.getElementById('featureScale');
        const seedInput = document.getElementById('seed');
        const terrainTypeSelect = document.getElementById('terrainType');
        const gridToggle = document.getElementById('gridToggle');
        if (terrainSizeSlider) {
            this.setRangeControl(terrainSizeSlider, config.size, 'terrainSizeValue', `${config.size} km`);
        }
        if (geologicalComplexitySlider) {
            this.setRangeControl(geologicalComplexitySlider, config.geologicalComplexity, 'geologicalComplexityValue', this.formatControlValue(config.geologicalComplexity, 1));
        }
        if (domainWarpingSlider) {
            this.setRangeControl(domainWarpingSlider, config.domainWarping, 'domainWarpingValue', this.formatControlValue(config.domainWarping, 2));
        }
        if (reliefAmplitudeSlider) {
            this.setRangeControl(reliefAmplitudeSlider, config.reliefAmplitude, 'reliefAmplitudeValue', `${this.formatControlValue(config.reliefAmplitude, 1)}x`);
        }
        if (featureScaleSlider) {
            this.setRangeControl(featureScaleSlider, config.featureScale, 'featureScaleValue', `${this.formatControlValue(config.featureScale, 1)}x`);
        }
        if (seedInput) {
            seedInput.value = config.seed.toString();
            this.updateValueDisplay('seedValue', config.seed.toString());
        }
        if (terrainTypeSelect) {
            terrainTypeSelect.value = config.terrainType;
        }
        if (gridToggle) {
            gridToggle.checked = this.terrainBuilder.isGridVisible();
        }
        const mode = this.terrainBuilder.getMode();
        const modeToggle = document.getElementById('modeToggle');
        if (modeToggle) {
            modeToggle.textContent = `Mode: ${mode.charAt(0).toUpperCase() + mode.slice(1)}`;
            modeToggle.style.background = mode === 'orbit' ? '#0066cc' : '#cc6600';
        }
        this.updateBrushUI();
        this.updateErosionUI();
    }
    refreshUI() {
        this.updateUI();
    }
    exportHeightmap() {
        try {
            const dataUrl = this.terrainBuilder.exportHeightmap();
            this.downloadFile(dataUrl, 'heightmap.png');
        }
        catch (error) {
            console.error('Failed to export heightmap:', error);
            this.showImportStatus('Heightmap export failed. Please try again.', true);
        }
    }
    exportProject() {
        try {
            const projectData = this.terrainBuilder.exportProject();
            const blob = new Blob([projectData], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            try {
                this.downloadFile(url, 'terrain-project.json');
            }
            finally {
                setTimeout(() => URL.revokeObjectURL(url), 5000);
            }
            const parsed = JSON.parse(projectData);
            window.__lastExportedProject = parsed;
            window.dispatchEvent(new CustomEvent('weltbuilder:projectexported', { detail: parsed }));
        }
        catch (error) {
            console.error('Failed to export project:', error);
            this.showImportStatus('Project export failed. Please try again.', true);
        }
    }
    downloadFile(url, filename) {
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
    }
}
