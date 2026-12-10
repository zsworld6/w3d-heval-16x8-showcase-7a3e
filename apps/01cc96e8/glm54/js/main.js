import { TerrainApp } from './terrain-app.js'
import { PROJECT_VERSION } from './project-codec.js'
import { clamp, downloadBlob, formatNumber } from './utils.js'

const $ = (id) => document.getElementById(id)

const UI = {
    status: $('status'),
    statusText: $('statusText'),
    canvas: $('canvas'),
    modeToggle: $('modeToggle'),
    modeToggleText: $('modeToggleText'),
    fitView: $('fitView'),
    controls: $('controls'),
    terrainSize: $('terrainSize'),
    terrainSizeValue: $('terrainSizeValue'),
    terrainType: $('terrainType'),
    geologicalComplexity: $('geologicalComplexity'),
    geologicalComplexityValue: $('geologicalComplexityValue'),
    domainWarping: $('domainWarping'),
    domainWarpingValue: $('domainWarpingValue'),
    reliefAmplitude: $('reliefAmplitude'),
    reliefAmplitudeValue: $('reliefAmplitudeValue'),
    featureScale: $('featureScale'),
    featureScaleValue: $('featureScaleValue'),
    seed: $('seed'),
    seedValue: $('seedValue'),
    randomizeSeed: $('randomizeSeed'),
    gridToggle: $('gridToggle'),
    resolutionBadge: $('resolutionBadge'),
    brushSize: $('brushSize'),
    brushSizeValue: $('brushSizeValue'),
    brushStrength: $('brushStrength'),
    brushStrengthValue: $('brushStrengthValue'),
    erosionIterations: $('erosionIterations'),
    erosionIterationsValue: $('erosionIterationsValue'),
    rainStrength: $('rainStrength'),
    rainStrengthValue: $('rainStrengthValue'),
    erosionStrength: $('erosionStrength'),
    erosionStrengthValue: $('erosionStrengthValue'),
    thermalRate: $('thermalRate'),
    thermalRateValue: $('thermalRateValue'),
    applyCustomErosion: $('applyCustomErosion'),
    exportProject: $('exportProject'),
    importProject: $('importProject'),
    projectFileInput: $('projectFileInput'),
    exportHeightmap: $('exportHeightmap'),
    toast: $('toast'),
    toastIcon: $('toastIcon'),
    toastTitle: $('toastTitle'),
    toastMessage: $('toastMessage')
}

class WeltbuilderApp {
    constructor() {
        this.terrainApp = new TerrainApp(UI.canvas)
        this.generationTimer = null
        this.toastTimer = null
        this.pendingFiles = null
        this.bindControls()
        this.syncUI()
        this.terrainApp.frameView()
        window.__weltbuilder = {
            app: this.terrainApp,
            ui: this,
            version: PROJECT_VERSION,
            importProject: (text) => this.terrainApp.importProject(text),
            exportProject: () => this.terrainApp.exportProject()
        }
    }

    bindControls() {
        UI.modeToggle.addEventListener('click', () => {
            const brushActive = this.terrainApp.toggleMode()
            this.updateModeUI(brushActive)
        })

        document.addEventListener('keydown', (event) => {
            const target = event.target
            const isTyping = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
            if (event.key === 'Tab' && !isTyping) {
                event.preventDefault()
                const brushActive = this.terrainApp.toggleMode()
                this.updateModeUI(brushActive)
            }
            if (event.key === 'Escape' && this.terrainApp.mode === 'brush') {
                this.updateModeUI(this.terrainApp.setMode('orbit'))
            }
        })

        UI.fitView.addEventListener('click', () => this.terrainApp.frameView())

        UI.terrainSize.addEventListener('input', () => {
            const value = Number(UI.terrainSize.value)
            this.terrainApp.setConfig({ size: value })
            UI.terrainSizeValue.textContent = `${value} km`
            UI.resolutionBadge.textContent = `${this.terrainApp.config.resolution}²`
            this.scheduleGeneration()
        })

        UI.terrainType.addEventListener('change', () => {
            const type = UI.terrainType.value
            this.terrainApp.setConfig({ terrainType: type })
            this.updateTerrainTypeUI(type)
            this.scheduleGeneration()
        })

        const bindRange = (input, output, key, format, apply) => {
            input.addEventListener('input', () => {
                const value = Number(input.value)
                this.terrainApp.setConfig({ [key]: value })
                output.textContent = format(value)
                if (apply) apply(value)
            })
        }

        bindRange(UI.geologicalComplexity, UI.geologicalComplexityValue, 'geologicalComplexity', (value) => formatNumber(value, 1), () => this.scheduleGeneration())
        bindRange(UI.domainWarping, UI.domainWarpingValue, 'domainWarping', (value) => formatNumber(value, 2), () => this.scheduleGeneration())
        bindRange(UI.reliefAmplitude, UI.reliefAmplitudeValue, 'reliefAmplitude', (value) => `${formatNumber(value, 1)}×`, () => this.scheduleGeneration())
        bindRange(UI.featureScale, UI.featureScaleValue, 'featureScale', (value) => `${formatNumber(value, 1)}×`, () => this.scheduleGeneration())

        UI.seed.addEventListener('input', () => {
            const value = Number.parseInt(UI.seed.value, 10)
            if (!Number.isFinite(value)) return
            this.terrainApp.setConfig({ seed: value })
            UI.seedValue.textContent = value.toString()
            this.scheduleGeneration()
        })

        UI.randomizeSeed.addEventListener('click', () => {
            const value = Math.floor(Math.random() * 2147483647)
            this.terrainApp.setConfig({ seed: value })
            UI.seed.value = value.toString()
            UI.seedValue.textContent = value.toString()
            this.generateNow()
        })

        UI.gridToggle.addEventListener('change', () => {
            this.terrainApp.setGridVisible(UI.gridToggle.checked)
        })

        document.querySelectorAll('.brush-mode').forEach((button) => {
            button.addEventListener('click', () => {
                const mode = button.dataset.mode
                this.terrainApp.brush.setSettings({
                    mode,
                    mountainPreset: mode === 'mountain'
                        ? (this.terrainApp.brush.settings.mountainPreset || {
                            name: 'Alpine range', size: 250, strength: 0.8, octaves: 8, persistence: 0.6,
                            frequency: 0.004, ridgeSharpness: 2.4, type: 'alpine'
                          })
                        : null
                })
                document.querySelectorAll('.brush-mode').forEach((item) => item.classList.toggle('active', item === button))
            })
        })

        UI.brushSize.addEventListener('input', () => {
            const value = Number(UI.brushSize.value)
            this.terrainApp.brush.setSettings({ size: value })
            this.terrainApp.updateBrushPreviewGeometry()
            UI.brushSizeValue.textContent = `${formatNumber(value, 0)} m`
        })

        UI.brushStrength.addEventListener('input', () => {
            const value = Number(UI.brushStrength.value)
            this.terrainApp.brush.setSettings({ strength: value })
            UI.brushStrengthValue.textContent = formatNumber(value, 2)
        })

        $('alaskanPreset').addEventListener('click', () => {
            this.terrainApp.brush.applyMountainPreset('alaskan')
            this.updateBrushUI()
            this.updateModeUI(this.terrainApp.setMode('brush'))
        })

        $('desertMountainPreset').addEventListener('click', () => {
            this.terrainApp.brush.applyMountainPreset('desert')
            this.updateBrushUI()
            this.updateModeUI(this.terrainApp.setMode('brush'))
        })

        const bindErosionRange = (input, output, key, digits) => {
            input.addEventListener('input', () => {
                const value = Number(input.value)
                this.terrainApp.erosionConfig = { ...this.terrainApp.erosionConfig, [key]: value }
                output.textContent = formatNumber(value, digits)
            })
        }

        bindErosionRange(UI.erosionIterations, UI.erosionIterationsValue, 'iterations', 0)
        bindErosionRange(UI.rainStrength, UI.rainStrengthValue, 'rainStrength', 3)
        bindErosionRange(UI.erosionStrength, UI.erosionStrengthValue, 'erosionStrength', 2)
        bindErosionRange(UI.thermalRate, UI.thermalRateValue, 'thermalRate', 2)

        UI.applyCustomErosion.addEventListener('click', () => {
            UI.applyCustomErosion.disabled = true
            window.setTimeout(() => {
                try {
                    this.terrainApp.applyErosion(this.terrainApp.erosionConfig)
                    this.showToast('Erosion applied', 'The terrain now reflects your custom water and thermal settings.', 'success')
                } catch (error) {
                    this.showToast('Erosion failed', error.message, 'error')
                } finally {
                    UI.applyCustomErosion.disabled = false
                }
            }, 30)
        })

        $('gentleErosion').addEventListener('click', () => {
            this.terrainApp.applyErosion({
                iterations: 50,
                rainStrength: 0.01,
                erosionStrength: 0.1,
                thermalRate: 0.05
            })
            this.syncErosionUI()
            this.showToast('Gentle rain applied', 'Softened slopes and smoothed the terrain surface.', 'success')
        })

        $('createRiver').addEventListener('click', () => {
            this.terrainApp.carveRiver()
            this.showToast('River carved', 'A winding channel is now visible across the terrain.', 'success')
        })

        UI.exportProject.addEventListener('click', () => {
            try {
                const json = this.terrainApp.exportProject()
                downloadBlob(new Blob([json], { type: 'application/json' }), 'weltbuilder-project.json')
                this.showToast('Project exported', 'All sculpted heights and settings are saved losslessly.', 'success')
            } catch (error) {
                this.showToast('Export failed', error.message, 'error')
            }
        })

        UI.importProject.addEventListener('click', () => {
            UI.projectFileInput.value = ''
            UI.projectFileInput.click()
        })

        UI.projectFileInput.addEventListener('change', async () => {
            const file = UI.projectFileInput.files?.[0]
            if (!file) return
            await this.importFile(file)
            UI.projectFileInput.value = ''
        })

        UI.exportHeightmap.addEventListener('click', () => {
            try {
                const dataUrl = this.terrainApp.exportHeightmap()
                downloadBlob(dataUrlToBlob(dataUrl), 'weltbuilder-heightmap.png')
                this.showToast('Heightmap exported', 'A grayscale PNG was saved from the current terrain.', 'success')
            } catch (error) {
                this.showToast('Heightmap export failed', error.message, 'error')
            }
        })
    }

    scheduleGeneration() {
        window.clearTimeout(this.generationTimer)
        this.generationTimer = window.setTimeout(() => this.generateNow(), 180)
    }

    generateNow() {
        UI.status.classList.remove('is-error')
        UI.terrainApp.generate()
        UI.statusText.textContent = this.statusForMode()
    }

    updateModeUI(brushActive) {
        UI.modeToggle.classList.toggle('mode-brush', brushActive)
        UI.modeToggle.classList.toggle('mode-orbit', !brushActive)
        UI.modeToggle.setAttribute('aria-pressed', String(brushActive))
        UI.modeToggleText.textContent = brushActive ? 'Brush Mode' : 'Orbit Mode'
        UI.status.classList.toggle('is-brush', brushActive)
        UI.statusText.textContent = this.statusForMode()
    }

    statusForMode() {
        return this.terrainApp.mode === 'brush'
            ? 'Brush mode · Click and drag on the terrain to sculpt · Esc to orbit'
            : 'Orbit mode · Drag to rotate · Scroll to zoom · Tab to sculpt'
    }

    updateTerrainTypeUI(activeType) {
        UI.terrainType.value = activeType
    }

    updateBrushUI() {
        const settings = this.terrainApp.brush.settings
        UI.brushSize.value = settings.size
        UI.brushStrength.value = String(settings.strength)
        UI.brushSizeValue.textContent = `${formatNumber(settings.size, 0)} m`
        UI.brushStrengthValue.textContent = formatNumber(settings.strength, 2)
        document.querySelectorAll('.brush-mode').forEach((button) => {
            button.classList.toggle('active', button.dataset.mode === settings.mode)
        })
        this.terrainApp.updateBrushPreviewGeometry()
    }

    syncErosionUI() {
        const config = this.terrainApp.erosionConfig
        UI.erosionIterations.value = config.iterations
        UI.rainStrength.value = config.rainStrength
        UI.erosionStrength.value = config.erosionStrength
        UI.thermalRate.value = config.thermalRate
        UI.erosionIterationsValue.textContent = formatNumber(config.iterations, 0)
        UI.rainStrengthValue.textContent = formatNumber(config.rainStrength, 3)
        UI.erosionStrengthValue.textContent = formatNumber(config.erosionStrength, 2)
        UI.thermalRateValue.textContent = formatNumber(config.thermalRate, 2)
    }

    syncUI() {
        const config = this.terrainApp.config
        UI.resolutionBadge.textContent = `${config.resolution}²`
        UI.terrainSize.value = config.size
        UI.terrainSizeValue.textContent = `${config.size} km`
        UI.geologicalComplexity.value = config.geologicalComplexity
        UI.geologicalComplexityValue.textContent = formatNumber(config.geologicalComplexity, 1)
        UI.domainWarping.value = config.domainWarping
        UI.domainWarpingValue.textContent = formatNumber(config.domainWarping, 2)
        UI.reliefAmplitude.value = config.reliefAmplitude
        UI.reliefAmplitudeValue.textContent = `${formatNumber(config.reliefAmplitude, 1)}×`
        UI.featureScale.value = config.featureScale
        UI.featureScaleValue.textContent = `${formatNumber(config.featureScale, 1)}×`
        UI.seed.value = config.seed
        UI.seedValue.textContent = config.seed.toString()
        UI.gridToggle.checked = this.terrainApp.gridVisible
        this.updateTerrainTypeUI(config.terrainType)
        this.updateBrushUI()
        this.syncErosionUI()
        this.updateModeUI(this.terrainApp.mode === 'brush')
    }

    async importFile(file) {
        if (file.size === 0) {
            this.showToast('Import failed', 'That project file is empty. Choose a valid Weltbuilder JSON project.', 'error')
            return
        }
        let text
        try {
            text = await file.text()
        } catch (error) {
            this.showToast('Import failed', `The project file could not be read: ${error.message}`, 'error')
            return
        }
        this.importText(text, file.name)
    }

    importText(text, filename = 'project') {
        try {
            const project = this.terrainApp.importProject(text)
            window.clearTimeout(this.generationTimer)
            this.generationTimer = null
            this.syncUI()
            this.updateModeUI(this.terrainApp.mode === 'brush')
            UI.status.classList.remove('is-error')
            UI.statusText.textContent = `Imported ${filename} · ${project.config.resolution}² heights · ${project.config.terrainType.replaceAll('_', ' ')}`
            this.showToast('Project imported', `${filename} restored ${project.heights.length.toLocaleString()} exact height values.`, 'success')
            return true
        } catch (error) {
            UI.status.classList.add('is-error')
            UI.statusText.textContent = `Import rejected · ${error.message}`
            this.showToast('Import failed', error.message, 'error')
            return false
        }
    }

    showToast(title, message, type = 'success') {
        window.clearTimeout(this.toastTimer)
        UI.toastTitle.textContent = title
        UI.toastMessage.textContent = message
        UI.toastIcon.textContent = type === 'error' ? '!' : '✓'
        UI.toast.classList.toggle('error', type === 'error')
        UI.toast.hidden = false
        this.toastTimer = window.setTimeout(() => {
            UI.toast.hidden = true
        }, type === 'error' ? 6000 : 3600)
    }
}

function dataUrlToBlob(dataUrl) {
    const [header, data] = dataUrl.split(',')
    const mime = /data:(.*?);base64/.exec(header)?.[1] || 'image/png'
    const binary = atob(data)
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index)
    }
    return new Blob([bytes], { type: mime })
}

new WeltbuilderApp()
