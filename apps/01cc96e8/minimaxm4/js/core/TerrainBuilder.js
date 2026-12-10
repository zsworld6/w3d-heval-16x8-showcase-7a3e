import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AdvancedTerrainGenerator, TerrainType } from './AdvancedTerrainGenerator.js';
import { BrushSystem } from './BrushSystem.js';
import { ErosionSystem } from './ErosionSystem.js';
import { TerrainMaterial } from './TerrainMaterial.js';
import { serializeProject } from './ProjectIO.js';

/** Interaction modes of the editor. */
export const EditorMode = Object.freeze({
    ORBIT: 'orbit',
    BRUSH: 'brush'
});

const DEFAULT_CONFIG = Object.freeze({
    size: 5,
    resolution: 256,
    seed: 0,
    geologicalComplexity: 1.0,
    domainWarping: 0.5,
    reliefAmplitude: 2.0,
    featureScale: 1.5,
    terrainType: TerrainType.CONTINENTAL,
    advancedMode: true
});

const REGENERATE_DELAY_MS = 120;

/**
 * Owns the three.js scene, the live terrain mesh and every terrain subsystem.
 *
 * The builder is the single source of truth for the heightfield: procedural
 * generation, erosion, project import and brush strokes all funnel through
 * {@link TerrainBuilder#applyHeights} or {@link TerrainBuilder#replaceTerrainMesh},
 * which keeps exactly one terrain mesh in the scene at all times.
 */
export class TerrainBuilder {
    /**
     * @param {object} options
     * @param {HTMLCanvasElement} options.canvas
     * @param {HTMLElement} [options.container] element the canvas fills
     * @param {string} [options.texturePath]
     * @param {boolean} [options.loadPhotoTextures]
     */
    constructor(options) {
        const { canvas, container } = options;
        if (!canvas) throw new Error('Canvas element not found');

        this.canvas = canvas;
        this.container = container || canvas.parentElement || document.body;

        this.config = { ...DEFAULT_CONFIG, seed: Math.floor(Math.random() * 1000000) };

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(60, 1, 1, 120000);
        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            alpha: false,
            powerPreference: 'high-performance'
        });

        this.controls = new OrbitControls(this.camera, this.canvas);

        this.terrain = null;
        this.quality = {
            level: 0,
            samples: [],
            sampleCount: 0,
            softwareRenderer: this.detectSoftwareRenderer()
        };
        this.terrainMaterial = new TerrainMaterial({
            texturePath: options.texturePath,
            loadPhotoTextures: options.loadPhotoTextures,
            lowCostFiltering: this.quality.softwareRenderer
        });
        this.advancedTerrainGenerator = new AdvancedTerrainGenerator({
            size: this.config.size,
            resolution: this.config.resolution,
            seed: this.config.seed
        });
        this.brushSystem = new BrushSystem();
        this.erosionSystem = new ErosionSystem();
        this.gridHelper = null;

        this.mode = EditorMode.ORBIT;
        this.heightStats = { min: 0, max: 0, mean: 0 };
        this.listeners = new Map();
        this.updateTimeout = null;
        this.disposed = false;
        this.hasFramedTerrain = false;

        this.needsRender = true;
        this.renderedPreviousFrame = false;
        this.lastFrameTime = 0;

        /** Camera elevation (radians) and fit margin used by `resetView`. */
        this.viewElevation = 0.78;
        this.viewMargin = 0.06;

        this.brushSystem.onHeightsChanged = () => {
            this.refreshHeightStats();
            this.updateGridPlacement();
            this.markDirty();
            this.emit('terrain-updated', { source: 'brush' });
        };

        this.brushSystem.onPreviewChanged = () => this.markDirty();
        this.terrainMaterial.onTexturesUpdated = () => this.markDirty();

        this.init();
    }

    // ------------------------------------------------------------------ setup

    init() {
        this.renderer.setClearColor(0x87ceeb, 1);

        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.08;
        this.controls.minDistance = 10;
        this.controls.maxDistance = 20000;
        this.controls.maxPolarAngle = Math.PI / 2 - 0.05;
        this.controls.target.set(0, 0, 0);
        this.controls.addEventListener('change', () => this.markDirty());

        // Software rasterisers cannot afford the full shader; start reduced.
        const compact = window.matchMedia?.('(max-width: 860px)').matches ?? false;
        this.applyQualityLevel(this.quality.softwareRenderer ? 2 : compact ? 1 : 0);

        this.setupSky();
        this.setupGrid();
        this.resize();

        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => this.resize());
            this.resizeObserver.observe(this.container);
        }
        window.addEventListener('resize', this.handleWindowResize);

        this.animate = this.animate.bind(this);
        this.animationFrame = requestAnimationFrame(this.animate);
    }

    handleWindowResize = () => {
        this.resize();
    };

    setupSky() {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');

        const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
        gradient.addColorStop(0.0, '#2f6fb5');
        gradient.addColorStop(0.32, '#6ea8dc');
        gradient.addColorStop(0.47, '#b9d6ee');
        gradient.addColorStop(0.5, '#dbe9f5');
        gradient.addColorStop(0.52, '#9aa7b4');
        gradient.addColorStop(1.0, '#5d6772');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const texture = new THREE.CanvasTexture(canvas);
        texture.mapping = THREE.EquirectangularReflectionMapping;
        texture.colorSpace = THREE.SRGBColorSpace;
        this.scene.background = texture;
        this.skyTexture = texture;
    }

    setupGrid() {
        const previousVisible = this.gridHelper ? this.gridHelper.visible : true;
        this.disposeGrid();
        const size = this.config.size * 1000;
        this.gridWorldSize = size * 1.5;
        const grid = new THREE.GridHelper(this.gridWorldSize, 60, 0xa9b4c2, 0x5c6672);
        grid.userData.role = 'grid';
        if (Array.isArray(grid.material)) {
            grid.material.forEach((material) => {
                material.transparent = true;
                material.opacity = 0.6;
            });
        } else {
            grid.material.transparent = true;
            grid.material.opacity = 0.6;
        }
        grid.visible = previousVisible;
        this.gridHelper = grid;
        this.scene.add(grid);
        this.updateGridPlacement();
        this.markDirty();
    }

    disposeGrid() {
        if (!this.gridHelper) return;
        this.scene.remove(this.gridHelper);
        this.gridHelper.geometry.dispose();
        if (Array.isArray(this.gridHelper.material)) {
            this.gridHelper.material.forEach((material) => material.dispose());
        } else {
            this.gridHelper.material.dispose();
        }
        this.gridHelper = null;
    }

    /** Keeps the reference grid just below the lowest point of the terrain. */
    updateGridPlacement() {
        if (!this.gridHelper) return;
        const offset = this.terrain ? this.terrain.position.y : 0;
        this.gridHelper.position.y = this.heightStats.min + offset - Math.max(1, this.config.size);
    }

    // -------------------------------------------------------------- listeners

    on(event, handler) {
        if (!this.listeners.has(event)) this.listeners.set(event, new Set());
        this.listeners.get(event).add(handler);
        return () => this.listeners.get(event)?.delete(handler);
    }

    emit(event, payload) {
        const handlers = this.listeners.get(event);
        if (!handlers) return;
        for (const handler of handlers) {
            try {
                handler(payload);
            } catch (error) {
                console.error(`Weltbuilder listener for "${event}" failed:`, error);
            }
        }
    }

    // ------------------------------------------------------------- generation

    /** Regenerates the terrain from the procedural noise configuration. */
    generateTerrain() {
        this.cancelPendingRegeneration();

        this.advancedTerrainGenerator.updateConfig({
            size: this.config.size,
            resolution: this.config.resolution,
            seed: this.config.seed,
            geologicalComplexity: this.config.geologicalComplexity,
            domainWarping: this.config.domainWarping,
            reliefAmplitude: this.config.reliefAmplitude,
            featureScale: this.config.featureScale
        });

        const heightData = this.advancedTerrainGenerator.generateTerrain(this.config.terrainType);
        const { mesh, stats } = this.buildTerrainMesh(heightData, this.config);
        this.replaceTerrainMesh(mesh, heightData, stats);

        if (this.gridSizeChanged()) {
            this.setupGrid();
        }

        if (!this.hasFramedTerrain) {
            this.hasFramedTerrain = true;
            this.resetView();
        }

        this.markDirty();
        this.emit('terrain-updated', { source: 'generate' });
        return this.terrain;
    }

    /**
     * Builds a plane mesh whose vertex heights come straight from `heightData`.
     *
     * @param {Float32Array} heightData resolution² heights
     * @param {object} config generation configuration (size/resolution)
     * @returns {{mesh: THREE.Mesh, stats: {min: number, max: number, mean: number}}}
     */
    buildTerrainMesh(heightData, config) {
        const resolution = config.resolution;
        const worldSize = config.size * 1000;

        if (heightData.length !== resolution * resolution) {
            throw new Error(
                `Heightfield length ${heightData.length} does not match resolution ${resolution}×${resolution}.`
            );
        }

        const geometry = new THREE.PlaneGeometry(worldSize, worldSize, resolution - 1, resolution - 1);
        const position = geometry.attributes.position;
        const vertices = position.array;

        let min = Infinity;
        let max = -Infinity;
        let sum = 0;

        for (let i = 0; i < heightData.length; i++) {
            const height = heightData[i];
            vertices[i * 3 + 2] = height;
            if (height < min) min = height;
            if (height > max) max = height;
            sum += height;
        }

        position.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();

        const stats = { min, max, mean: sum / heightData.length };

        const mesh = new THREE.Mesh(geometry, this.terrainMaterial.getMaterial());
        mesh.rotation.x = -Math.PI / 2;
        // Centre the terrain vertically so orbiting feels natural.
        mesh.position.y = -stats.mean;
        mesh.userData.role = 'terrain';

        return { mesh, stats };
    }

    /**
     * Swaps the live terrain mesh, guaranteeing a single terrain mesh in the scene.
     *
     * @param {THREE.Mesh} mesh new terrain mesh
     * @param {Float32Array} heightData heights backing the mesh
     * @param {{min: number, max: number, mean: number}} stats height statistics
     */
    replaceTerrainMesh(mesh, heightData, stats) {
        const previous = this.terrain;

        if (previous) {
            this.scene.remove(previous);
            previous.geometry.dispose();
        }

        // Defensive: never leave a second terrain mesh behind.
        for (const child of [...this.scene.children]) {
            if (child !== mesh && child.userData && child.userData.role === 'terrain') {
                this.scene.remove(child);
                child.geometry?.dispose();
            }
        }

        this.terrain = mesh;
        this.scene.add(mesh);

        this.heightStats = { ...stats };
        this.terrainMaterial.updateHeightRange(stats.min, stats.max);
        this.terrainMaterial.setFog(this.config.size * 1000 * 0.6, this.config.size * 1000 * 3.2);

        this.brushSystem.setTerrain(mesh, heightData, this.config.resolution);
        this.updateGridPlacement();

        this.camera.near = Math.max(1, this.config.size * 1000 * 0.0002);
        this.camera.far = Math.max(60000, this.config.size * 1000 * 24);
        this.camera.updateProjectionMatrix();

        // Never clamp the current camera distance: an import must not move the camera.
        const maxDistance = this.config.size * 1000 * 4;
        this.controls.maxDistance = Math.max(maxDistance, this.camera.position.distanceTo(this.controls.target));
        this.markDirty();
    }

    /**
     * Writes a heightfield into the existing mesh (same resolution) and refreshes
     * normals, shading and the brush system.
     *
     * @param {Float32Array} heightData
     */
    applyHeights(heightData) {
        if (!this.terrain) return;

        const geometry = this.terrain.geometry;
        const position = geometry.attributes.position;
        const vertices = position.array;

        for (let i = 0; i < heightData.length; i++) {
            vertices[i * 3 + 2] = heightData[i];
        }

        position.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();

        this.brushSystem.setTerrain(this.terrain, heightData, this.config.resolution);
        this.refreshHeightStats();
        this.terrainMaterial.updateHeightRange(this.heightStats.min, this.heightStats.max);
        this.updateGridPlacement();
        this.markDirty();
        this.emit('terrain-updated', { source: 'heights' });
    }

    refreshHeightStats() {
        const heights = this.brushSystem.getHeightData();
        if (!heights || heights.length === 0) return this.heightStats;

        let min = Infinity;
        let max = -Infinity;
        let sum = 0;
        for (let i = 0; i < heights.length; i++) {
            const value = heights[i];
            if (value < min) min = value;
            if (value > max) max = value;
            sum += value;
        }

        this.heightStats = { min, max, mean: sum / heights.length };
        return this.heightStats;
    }

    getHeightStats() {
        return { ...this.heightStats };
    }

    /** Live heightfield (post-sculpt, post-erosion). Not a copy. */
    getHeights() {
        return this.brushSystem.getHeightData();
    }

    /** Defensive copy of the live heightfield. */
    getHeightsCopy() {
        return this.brushSystem.getHeightsCopy();
    }

    // ------------------------------------------------------------- project I/O

    /**
     * Serializes the current project: version tag, full generation configuration,
     * grid visibility and the exact live heightfield.
     *
     * @returns {string} JSON document
     */
    exportProject() {
        return serializeProject({
            config: this.getConfig(),
            heights: this.getHeights(),
            gridVisible: this.isGridVisible()
        });
    }

    /**
     * Replaces the live terrain with a validated project.
     *
     * The mesh is rebuilt directly from the serialized heights – no noise is
     * regenerated – and the camera transform and interaction mode are untouched.
     * The project must already have been validated by `ProjectIO.parseProject`.
     *
     * @param {{config: object, heights: Float32Array, gridVisible: boolean}} project
     */
    importProject(project) {
        if (!project || !project.config || !project.heights) {
            throw new Error('importProject requires a validated project object.');
        }

        // Build the replacement mesh first: if anything fails the live terrain,
        // the configuration and the controls are still untouched.
        const { mesh, stats } = this.buildTerrainMesh(project.heights, project.config);

        // A pending slider regeneration would otherwise overwrite the import.
        this.cancelPendingRegeneration();

        this.config = { ...project.config };

        this.advancedTerrainGenerator.updateConfig({
            size: this.config.size,
            resolution: this.config.resolution,
            seed: this.config.seed,
            geologicalComplexity: this.config.geologicalComplexity,
            domainWarping: this.config.domainWarping,
            reliefAmplitude: this.config.reliefAmplitude,
            featureScale: this.config.featureScale
        });

        this.replaceTerrainMesh(mesh, project.heights, stats);

        if (this.gridSizeChanged()) {
            this.setupGrid();
        }
        this.setGridVisible(project.gridVisible);

        this.emit('config-changed', { source: 'import' });
        this.emit('terrain-updated', { source: 'import' });
    }

    gridSizeChanged() {
        return !this.gridHelper || Math.abs(this.gridWorldSize - this.config.size * 1000 * 1.5) > 1;
    }

    // ----------------------------------------------------------------- config

    getConfig() {
        return { ...this.config };
    }

    /**
     * Updates the generation configuration and schedules a regeneration.
     *
     * @param {Partial<typeof DEFAULT_CONFIG>} newConfig
     * @param {{immediate?: boolean}} [options]
     */
    updateConfig(newConfig, options = {}) {
        this.config = { ...this.config, ...newConfig };

        if (newConfig.seed !== undefined) {
            this.advancedTerrainGenerator.setSeed(newConfig.seed);
        }

        this.emit('config-changed', { source: 'controls' });

        this.cancelPendingRegeneration();
        if (options.immediate) {
            this.generateTerrain();
            return;
        }

        this.updateTimeout = setTimeout(() => {
            this.updateTimeout = null;
            try {
                this.generateTerrain();
            } catch (error) {
                console.error('Error generating terrain:', error);
            }
        }, REGENERATE_DELAY_MS);
    }

    cancelPendingRegeneration() {
        if (this.updateTimeout !== null) {
            clearTimeout(this.updateTimeout);
            this.updateTimeout = null;
        }
    }

    randomizeSeed() {
        this.updateConfig({ seed: Math.floor(Math.random() * 1000000) }, { immediate: true });
        return this.config.seed;
    }

    getAdvancedTerrainGenerator() {
        return this.advancedTerrainGenerator;
    }

    // ------------------------------------------------------------------- mode

    setMode(mode) {
        if (mode !== EditorMode.ORBIT && mode !== EditorMode.BRUSH) return;
        this.mode = mode;
        this.controls.enabled = mode === EditorMode.ORBIT;
        this.canvas.style.cursor = mode === EditorMode.ORBIT ? 'grab' : 'crosshair';
        this.brushSystem.setActive(mode === EditorMode.BRUSH);
        this.markDirty();
        this.emit('mode-changed', { mode });
    }

    getMode() {
        return this.mode;
    }

    getBrushSystem() {
        return this.brushSystem;
    }

    getCamera() {
        return this.camera;
    }

    getTerrainMesh() {
        return this.terrain;
    }

    // ------------------------------------------------------------------- grid

    setGridVisible(visible) {
        const next = Boolean(visible);
        if (this.gridHelper) this.gridHelper.visible = next;
        this.markDirty();
        this.emit('grid-changed', { visible: next });
    }

    toggleGrid(visible) {
        const next = visible !== undefined ? Boolean(visible) : !this.isGridVisible();
        this.setGridVisible(next);
        return next;
    }

    isGridVisible() {
        return this.gridHelper ? this.gridHelper.visible : false;
    }

    // ---------------------------------------------------------------- erosion

    applyErosion(erosionConfig) {
        if (!this.terrain) {
            console.warn('No terrain available for erosion');
            return;
        }

        if (erosionConfig) {
            this.erosionSystem.updateConfig(erosionConfig);
        }

        this.erosionSystem.setHeightData(this.brushSystem.getHeightData(), this.config.resolution);
        const eroded = this.erosionSystem.applyErosion();
        this.applyHeights(eroded);
    }

    applyGentleErosion() {
        this.applyErosion({
            rainStrength: 0.01,
            erosionStrength: 0.1,
            iterations: 50,
            thermalRate: 0.05
        });
    }

    createRiver(startX, startY, endX, endY) {
        if (!this.terrain) {
            console.warn('No terrain available for river creation');
            return;
        }

        const worldSize = this.config.size * 1000;
        const toGrid = (value) => ((value / worldSize) + 0.5) * this.config.resolution;

        this.erosionSystem.setHeightData(this.brushSystem.getHeightData(), this.config.resolution);
        this.erosionSystem.createRiverErosion(toGrid(startX), toGrid(startY), toGrid(endX), toGrid(endY));
        const eroded = this.erosionSystem.applyErosion();
        this.applyHeights(eroded);
    }

    getErosionSystem() {
        return this.erosionSystem;
    }

    updateErosionConfig(config) {
        this.erosionSystem.updateConfig(config);
    }

    getErosionConfig() {
        return this.erosionSystem.getConfig();
    }

    // ----------------------------------------------------------------- export

    /**
     * Renders the live heightfield (post-sculpt, post-erosion) as a grayscale PNG.
     *
     * @returns {string} PNG data URL
     */
    exportHeightmap() {
        const heights = this.getHeights();
        const resolution = this.config.resolution;

        if (heights.length !== resolution * resolution) {
            throw new Error('Cannot export heightmap: heightfield does not match the terrain resolution.');
        }

        const canvas = document.createElement('canvas');
        canvas.width = resolution;
        canvas.height = resolution;
        const ctx = canvas.getContext('2d');
        const imageData = ctx.createImageData(resolution, resolution);
        const data = imageData.data;

        const { min, max } = this.refreshHeightStats();
        const range = max - min;

        for (let i = 0; i < heights.length; i++) {
            const normalized = range > 0 ? (heights[i] - min) / range : 0;
            const value = Math.max(0, Math.min(255, Math.floor(normalized * 255)));
            const pixel = i * 4;
            data[pixel] = value;
            data[pixel + 1] = value;
            data[pixel + 2] = value;
            data[pixel + 3] = 255;
        }

        ctx.putImageData(imageData, 0, 0);
        return canvas.toDataURL('image/png');
    }

    // ------------------------------------------------------------------ view

    resize() {
        const width = Math.max(1, this.container.clientWidth);
        const height = Math.max(1, this.container.clientHeight);

        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height, false);
        this.markDirty();
        this.emit('resize', { width, height });
    }

    /**
     * Frames the whole terrain; only ever called on request or at startup.
     *
     * The camera distance is solved iteratively so the terrain bounding box fits
     * the viewport with a margin, whatever the aspect ratio or terrain size is.
     */
    resetView() {
        if (!this.terrain) return;

        const geometry = this.terrain.geometry;
        geometry.computeBoundingBox();
        this.terrain.updateMatrixWorld(true);
        const box = geometry.boundingBox;
        const corners = [];
        for (const x of [box.min.x, box.max.x]) {
            for (const y of [box.min.y, box.max.y]) {
                for (const z of [box.min.z, box.max.z]) {
                    corners.push(new THREE.Vector3(x, y, z).applyMatrix4(this.terrain.matrixWorld));
                }
            }
        }

        const center = new THREE.Vector3(0, 0, 0);
        for (const corner of corners) center.add(corner);
        center.multiplyScalar(1 / corners.length);

        const elevation = this.viewElevation;
        const direction = new THREE.Vector3(0, Math.sin(elevation), Math.cos(elevation));
        const margin = this.viewMargin;
        let distance = this.config.size * 1000;

        this.controls.target.copy(center);

        const projected = new THREE.Vector3();
        for (let iteration = 0; iteration < 8; iteration++) {
            this.camera.position.copy(center).addScaledVector(direction, distance);
            this.camera.lookAt(center);
            this.camera.updateMatrixWorld(true);

            let extent = 0;
            for (const corner of corners) {
                projected.copy(corner).project(this.camera);
                extent = Math.max(extent, Math.abs(projected.x), Math.abs(projected.y));
            }

            const scale = extent / (1 - margin);
            distance *= scale;
            if (Math.abs(scale - 1) < 0.01) break;
        }

        this.camera.position.copy(center).addScaledVector(direction, distance);
        this.camera.lookAt(center);
        this.controls.update();
        this.markDirty();
    }

    // ---------------------------------------------------------------- quality

    /** Flags the scene as changed so the next animation frame redraws it. */
    markDirty() {
        this.needsRender = true;
    }

    detectSoftwareRenderer() {
        try {
            const gl = this.renderer.getContext();
            const info = gl.getExtension('WEBGL_debug_renderer_info');
            const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
            return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
        } catch {
            return false;
        }
    }

    /**
     * Applies a shading/resolution tier.
     *
     * 0 = full detail, 1 = single projection shading at 1x pixels,
     * 2 = no normal maps, 3 = as 2 but rendered at 75% resolution.
     *
     * @param {number} level
     */
    applyQualityLevel(level) {
        const clamped = Math.max(0, Math.min(3, Math.round(level)));
        this.quality.level = clamped;

        const deviceRatio = Math.min(window.devicePixelRatio || 1, 2);
        const pixelRatio = clamped >= 3 ? 0.75 : clamped >= 1 ? 1 : deviceRatio;

        this.renderer.setPixelRatio(pixelRatio);
        this.terrainMaterial.setQualityLevel(clamped >= 2 ? 2 : clamped >= 1 ? 1 : 0);
        this.terrainMaterial.setMicroMacroEnabled(clamped === 0);

        if (this.container) this.resize();
        this.markDirty();
        this.emit('quality-changed', { level: clamped });
    }

    // ------------------------------------------------------------------- loop

    animate() {
        if (this.disposed) return;
        this.animationFrame = requestAnimationFrame(this.animate);

        const now = performance.now();
        const interval = this.lastFrameTime ? now - this.lastFrameTime : 0;
        this.lastFrameTime = now;

        const cameraChanged = this.controls.update();
        const brushChanged = this.brushSystem.update(this.camera);

        // Rendering is on demand: an idle editor costs no GPU time at all.
        if (!this.needsRender && !cameraChanged && !brushChanged) {
            this.renderedPreviousFrame = false;
            return;
        }

        if (this.renderedPreviousFrame) {
            this.trackFrameTime(interval);
        }

        this.renderer.render(this.scene, this.camera);
        this.needsRender = false;
        this.renderedPreviousFrame = true;
    }

    /** Drops shading quality when the device cannot keep up (e.g. software GL). */
    trackFrameTime(interval) {
        const quality = this.quality;
        // Ignore paused tabs and other one-off stalls.
        if (interval <= 0 || interval > 1000) return;

        quality.samples.push(interval);
        if (quality.samples.length < 10) return;

        const average = quality.samples.reduce((total, value) => total + value, 0) / quality.samples.length;
        quality.samples.length = 0;
        quality.sampleCount += 1;

        if (average > 45 && quality.level < 3) {
            this.applyQualityLevel(quality.level + 1);
        }
    }

    dispose() {
        this.disposed = true;
        this.cancelPendingRegeneration();
        cancelAnimationFrame(this.animationFrame);
        window.removeEventListener('resize', this.handleWindowResize);
        this.resizeObserver?.disconnect();

        if (this.terrain) {
            this.scene.remove(this.terrain);
            this.terrain.geometry.dispose();
            this.terrain = null;
        }

        this.disposeGrid();
        this.brushSystem.dispose();
        this.terrainMaterial.dispose();
        this.skyTexture?.dispose();
        this.controls.dispose();
        this.renderer.dispose();
        this.listeners.clear();
    }
}
