import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AdvancedTerrainGenerator, TerrainType } from './AdvancedTerrainGenerator.js';
import { BrushSystem } from './BrushSystem.js';
import { ErosionSystem } from './ErosionSystem.js';
import { AdvancedErosionSystem } from './AdvancedErosionSystem.js';
import { TerrainMaterial } from './TerrainMaterial.js';
import { PROJECT_VERSION, parseAndValidateProject, validateProjectObject } from './ProjectFormat.js';
export class TerrainBuilder {
    canvas;
    scene;
    camera;
    renderer;
    controls;
    terrain = null;
    terrainMaterial;
    advancedTerrainGenerator;
    brushSystem;
    erosionSystem;
    advancedErosionSystem;
    gridHelper = null;
    gridBaseSize;
    mode = 'orbit';
    noisePreviewCanvas;
    config = {
        size: 5, // 5km
        resolution: 256, // Reduced for better performance
        seed: Math.floor(Math.random() * 1000000),
        // Redesigned advanced terrain controls
        geologicalComplexity: 1.0,
        domainWarping: 0.5,
        reliefAmplitude: 2.0,
        featureScale: 1.5,
        terrainType: TerrainType.CONTINENTAL,
        // Advanced mode settings
        advancedMode: true
    };
    updateTimeout = null;
    resizeObserver = null;
    animationFrameId = 0;
    skyboxTexture = null;
    keydownHandler = (event) => {
        if (event.key !== 'Tab')
            return;
        const target = event.target;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
            return;
        }
        event.preventDefault();
        this.setMode(this.mode === 'orbit' ? 'brush' : 'orbit');
    };
    constructor(canvas) {
        this.canvas = canvas;
        this.scene = new THREE.Scene();
        const viewport = canvas.parentElement;
        const initialWidth = Math.max(1, viewport?.clientWidth || window.innerWidth - 320);
        const initialHeight = Math.max(1, viewport?.clientHeight || window.innerHeight);
        this.camera = new THREE.PerspectiveCamera(75, initialWidth / initialHeight, 0.5, 60000);
        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            alpha: false
        });
        this.controls = new OrbitControls(this.camera, this.canvas);
        this.gridBaseSize = this.config.size * 1000;
        this.terrainMaterial = new TerrainMaterial();
        this.advancedTerrainGenerator = new AdvancedTerrainGenerator({
            size: this.config.size,
            resolution: this.config.resolution,
            seed: this.config.seed
        });
        this.brushSystem = new BrushSystem();
        this.erosionSystem = new ErosionSystem();
        this.advancedErosionSystem = new AdvancedErosionSystem();
        // Create noise preview canvas
        this.noisePreviewCanvas = this.createNoisePreviewCanvas();
        this.init();
        if (viewport && typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => this.resize());
            this.resizeObserver.observe(viewport);
        }
    }
    init() {
        // Renderer setup
        this.resize();
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.setClearColor(0x87CEEB, 1);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        // Camera setup - positioned for bird's eye view of entire terrain
        this.camera.position.set(0, 3600, 4200);
        this.camera.lookAt(0, 0, 0);
        // Controls setup
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.minDistance = 10;
        this.controls.maxDistance = 30000;
        this.controls.maxPolarAngle = Math.PI / 2 - 0.1;
        this.controls.target.set(0, 0, 0);
        // Scene setup
        this.setupSkybox();
        this.setupLights();
        this.setupGrid();
        document.addEventListener('keydown', this.keydownHandler);
        this.setMode(this.mode);
        // Start render loop
        this.animate();
    }
    setupSkybox() {
        const textureLoader = new THREE.TextureLoader();
        const skyboxUrl = new URL('../textures/skybox.png', import.meta.url).href;
        textureLoader.load(skyboxUrl, (texture) => {
            texture.mapping = THREE.EquirectangularReflectionMapping;
            texture.colorSpace = THREE.SRGBColorSpace;
            this.skyboxTexture = texture;
            this.scene.background = texture;
        });
    }
    setupLights() {
        // Enhanced ambient light for better global illumination
        const ambientLight = new THREE.AmbientLight(0x404040, 1.0);
        this.scene.add(ambientLight);
        // Add hemisphere light for more natural global illumination
        const hemisphereLight = new THREE.HemisphereLight(0xffffbb, // Sky color
        0x080820, // Ground color
        0.7 // Intensity
        );
        this.scene.add(hemisphereLight);
        // Primary directional light (sun)
        const sunLight = new THREE.DirectionalLight(0xffffeb, 1.0);
        sunLight.position.set(100, 200, 50);
        sunLight.castShadow = true;
        sunLight.shadow.mapSize.width = 2048;
        sunLight.shadow.mapSize.height = 2048;
        sunLight.shadow.camera.near = 0.5;
        sunLight.shadow.camera.far = 500;
        sunLight.shadow.camera.left = -200;
        sunLight.shadow.camera.right = 200;
        sunLight.shadow.camera.top = 200;
        sunLight.shadow.camera.bottom = -200;
        this.scene.add(sunLight);
        // Secondary fill light to soften shadows
        const fillLight = new THREE.DirectionalLight(0xc2d1ff, 0.3);
        fillLight.position.set(-50, 100, -50);
        fillLight.castShadow = false;
        this.scene.add(fillLight);
    }
    setupGrid() {
        const gridHelper = new THREE.GridHelper(this.config.size * 1000, 50, 0x888888, 0x444444);
        gridHelper.position.y = -0.1;
        this.scene.add(gridHelper);
        this.gridHelper = gridHelper;
    }
    createNoisePreviewCanvas() {
        const canvas = document.createElement('canvas');
        canvas.width = 150;
        canvas.height = 150;
        canvas.id = 'noisePreview';
        canvas.className = 'noise-preview';
        canvas.title = 'Current heightfield preview';
        const container = document.getElementById('viewport') || this.canvas.parentElement || document.body;
        container.appendChild(canvas);
        return canvas;
    }
    updateNoisePreview() {
        const ctx = this.noisePreviewCanvas.getContext('2d');
        const imageData = ctx.createImageData(150, 150);
        const data = imageData.data;
        // If we have terrain data, sample from it directly for accurate preview
        if (this.terrain && this.brushSystem.getHeightData) {
            const heightData = this.brushSystem.getHeightData();
            const sourceRes = this.config.resolution;
            const scale = sourceRes / 150;
            // Find min/max for proper normalization
            let min = Infinity;
            let max = -Infinity;
            for (let i = 0; i < heightData.length; i++) {
                min = Math.min(min, heightData[i]);
                max = Math.max(max, heightData[i]);
            }
            const range = max - min;
            for (let y = 0; y < 150; y++) {
                for (let x = 0; x < 150; x++) {
                    const sourceX = Math.min(sourceRes - 1, Math.floor(x * scale));
                    const sourceY = Math.min(sourceRes - 1, Math.floor(y * scale));
                    const sourceIndex = sourceY * sourceRes + sourceX;
                    const height = heightData[sourceIndex] || 0;
                    // Normalize height for display
                    const normalized = range > 0 ? (height - min) / range : 0.5;
                    const value = Math.floor(Math.max(0, Math.min(1, normalized)) * 255);
                    const index = (y * 150 + x) * 4;
                    data[index] = value;
                    data[index + 1] = value;
                    data[index + 2] = value;
                    data[index + 3] = 255;
                }
            }
        }
        else {
            // Simple fallback preview
            for (let y = 0; y < 150; y++) {
                for (let x = 0; x < 150; x++) {
                    const value = Math.floor(Math.random() * 128 + 64); // Random gray pattern
                    const index = (y * 150 + x) * 4;
                    data[index] = value;
                    data[index + 1] = value;
                    data[index + 2] = value;
                    data[index + 3] = 255;
                }
            }
        }
        ctx.putImageData(imageData, 0, 0);
    }
    generateTerrain() {
        if (this.updateTimeout !== null) {
            clearTimeout(this.updateTimeout);
            this.updateTimeout = null;
        }
        this.syncGeneratorConfig();
        const heightData = this.advancedTerrainGenerator.generateTerrain(this.config.terrainType);
        this.mountTerrain(heightData);
    }
    syncGeneratorConfig() {
        this.advancedTerrainGenerator.updateConfig({
            size: this.config.size,
            resolution: this.config.resolution,
            seed: this.config.seed,
            geologicalComplexity: this.config.geologicalComplexity,
            domainWarping: this.config.domainWarping,
            reliefAmplitude: this.config.reliefAmplitude,
            featureScale: this.config.featureScale
        });
    }
    computeHeightStats(heightData) {
        let min = Infinity;
        let max = -Infinity;
        let sum = 0;
        for (let i = 0; i < heightData.length; i++) {
            const value = heightData[i];
            if (value < min)
                min = value;
            if (value > max)
                max = value;
            sum += value;
        }
        return {
            min: heightData.length > 0 ? min : 0,
            max: heightData.length > 0 ? max : 0,
            average: heightData.length > 0 ? sum / heightData.length : 0
        };
    }
    buildTerrainGeometry(heightData) {
        const geometry = new THREE.PlaneGeometry(this.config.size * 1000, this.config.size * 1000, this.config.resolution - 1, this.config.resolution - 1);
        // Apply height data to vertices
        const positionAttribute = geometry.attributes.position;
        const vertices = positionAttribute.array;
        const count = Math.min(heightData.length, Math.floor(vertices.length / 3));
        for (let i = 0; i < count; i++) {
            vertices[i * 3 + 2] = heightData[i];
        }
        positionAttribute.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        return geometry;
    }
    disposeTerrainMesh() {
        if (!this.terrain)
            return;
        this.scene.remove(this.terrain);
        this.terrain.geometry.dispose();
        this.terrain = null;
    }
    mountTerrain(heightData) {
        // Construct and compute all geometry data before replacing the live mesh.
        const geometry = this.buildTerrainGeometry(heightData);
        const stats = this.computeHeightStats(heightData);
        const material = this.terrainMaterial.getMaterial();
        const nextTerrain = new THREE.Mesh(geometry, material);
        nextTerrain.name = 'terrain';
        nextTerrain.userData.isTerrain = true;
        nextTerrain.rotation.x = -Math.PI / 2;
        nextTerrain.position.y = -stats.average * 0.5;
        nextTerrain.receiveShadow = true;
        this.disposeTerrainMesh();
        this.terrain = nextTerrain;
        this.scene.add(this.terrain);
        this.terrainMaterial.updateHeightRange(stats.min, stats.max);
        if (this.gridHelper) {
            this.gridHelper.position.y = -stats.average * 0.5 - 0.1;
            const gridScale = (this.config.size * 1000) / this.gridBaseSize;
            this.gridHelper.scale.set(gridScale, 1, gridScale);
        }
        this.brushSystem.setTerrain(this.terrain, heightData, this.config.resolution);
        this.updateNoisePreview();
    }
    setMode(mode) {
        this.mode = mode;
        this.controls.enabled = mode === 'orbit';
        if (mode === 'orbit') {
            this.canvas.style.cursor = 'grab';
            this.brushSystem.setActive(false);
        }
        else {
            this.canvas.style.cursor = 'crosshair';
            this.brushSystem.setActive(true);
        }
        const modeToggle = document.getElementById('modeToggle');
        if (modeToggle) {
            modeToggle.textContent = `Mode: ${mode.charAt(0).toUpperCase() + mode.slice(1)}`;
            modeToggle.classList.toggle('brush-active', mode === 'brush');
            modeToggle.style.background = mode === 'orbit' ? '#0066cc' : '#cc6600';
        }
        const status = document.getElementById('status');
        if (status) {
            status.textContent = mode === 'orbit'
                ? 'Orbit Mode: Drag to rotate, wheel to zoom | Brush Mode: Click and drag to sculpt'
                : 'Brush Mode: Click and drag to sculpt | Orbit Mode: Drag to rotate, wheel to zoom';
        }
    }
    getMode() {
        return this.mode;
    }
    updateConfig(newConfig) {
        // Update config immediately for UI responsiveness
        const oldConfig = { ...this.config };
        this.config = { ...this.config, ...newConfig };
        // Update seeds if changed
        if (newConfig.seed !== undefined && newConfig.seed !== oldConfig.seed) {
            this.advancedTerrainGenerator.setSeed(newConfig.seed);
        }
        // Clear existing timeout
        if (this.updateTimeout !== null) {
            clearTimeout(this.updateTimeout);
        }
        // Debounce terrain regeneration to avoid excessive updates
        this.updateTimeout = setTimeout(() => {
            try {
                this.generateTerrain();
            }
            catch (error) {
                console.error('Error generating terrain:', error);
                // Revert to old config on error
                this.config = oldConfig;
            }
            finally {
                this.updateTimeout = null;
            }
        }, 100); // Reduced to 100ms for more responsive updates
    }
    getConfig() {
        return { ...this.config };
    }
    getBrushSystem() {
        return this.brushSystem;
    }
    getCamera() {
        return this.camera;
    }
    getScene() {
        return this.scene;
    }
    getTerrain() {
        return this.terrain;
    }
    getRenderer() {
        return this.renderer;
    }
    getControls() {
        return this.controls;
    }
    resize() {
        const viewport = this.canvas.parentElement;
        const width = Math.max(1, Math.floor(viewport?.clientWidth || window.innerWidth - 320));
        const height = Math.max(1, Math.floor(viewport?.clientHeight || window.innerHeight));
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height, false);
    }
    exportHeightmap() {
        return this.advancedTerrainGenerator.exportHeightmapAsImage(this.brushSystem.getHeightData());
    }
    exportProject() {
        return JSON.stringify(this.getProjectData());
    }
    getProjectData() {
        const config = { ...this.config };
        const projectData = {
            version: PROJECT_VERSION,
            config,
            heightData: Array.from(this.brushSystem.getHeightData()),
            gridVisible: this.isGridVisible(),
            seed: config.seed,
            timestamp: Date.now()
        };
        return projectData;
    }
    importProject(projectSource) {
        // Full validation runs before touching timers, config, scene, camera, or controls.
        const project = typeof projectSource === 'string'
            ? parseAndValidateProject(projectSource)
            : validateProjectObject(projectSource);
        const cameraPosition = this.camera.position.clone();
        const cameraQuaternion = this.camera.quaternion.clone();
        const controlsTarget = this.controls.target.clone();
        const controlsEnabled = this.controls.enabled;
        const dampingEnabled = this.controls.enableDamping;
        const mode = this.mode;
        // Consume residual orbit/pan/zoom damping deltas so the camera stays at its saved transform.
        this.controls.enableDamping = false;
        this.controls.update();
        this.controls.enableDamping = dampingEnabled;
        if (this.updateTimeout !== null) {
            clearTimeout(this.updateTimeout);
            this.updateTimeout = null;
        }
        this.config = { ...project.config };
        this.syncGeneratorConfig();
        this.erosionSystem.updateConfig({ gridSize: project.config.resolution });
        this.mountTerrain(project.heights);
        this.toggleGrid(project.gridVisible);
        // Import never changes navigation or brush mode; restore camera state explicitly.
        this.mode = mode;
        this.camera.position.copy(cameraPosition);
        this.camera.quaternion.copy(cameraQuaternion);
        this.controls.target.copy(controlsTarget);
        this.controls.enabled = controlsEnabled;
        return true;
    }
    importProjectJSON(projectJson) {
        return this.importProject(projectJson);
    }
    loadProject(projectJson) {
        return this.importProject(projectJson);
    }
    randomizeSeed() {
        this.config.seed = Math.floor(Math.random() * 1000000);
        this.advancedTerrainGenerator.setSeed(this.config.seed);
        this.generateTerrain();
    }
    animate = () => {
        this.animationFrameId = requestAnimationFrame(this.animate);
        this.controls.update();
        this.brushSystem.update(this.camera);
        this.renderer.render(this.scene, this.camera);
    };
    dispose() {
        if (this.updateTimeout !== null) {
            clearTimeout(this.updateTimeout);
            this.updateTimeout = null;
        }
        cancelAnimationFrame(this.animationFrameId);
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        document.removeEventListener('keydown', this.keydownHandler);
        this.disposeTerrainMesh();
        this.brushSystem.dispose();
        if (this.gridHelper) {
            this.scene.remove(this.gridHelper);
            this.gridHelper.geometry.dispose();
            const materials = Array.isArray(this.gridHelper.material) ? this.gridHelper.material : [this.gridHelper.material];
            materials.forEach(material => material.dispose());
            this.gridHelper = null;
        }
        this.terrainMaterial.dispose();
        this.skyboxTexture?.dispose();
        this.skyboxTexture = null;
        if (this.noisePreviewCanvas && this.noisePreviewCanvas.parentNode) {
            this.noisePreviewCanvas.parentNode.removeChild(this.noisePreviewCanvas);
        }
        this.controls.dispose();
        this.renderer.dispose();
    }
    toggleGrid(visible) {
        if (this.gridHelper) {
            this.gridHelper.visible = visible !== undefined ? visible : !this.gridHelper.visible;
        }
    }
    isGridVisible() {
        return this.gridHelper ? this.gridHelper.visible : false;
    }
    // Erosion System Methods
    applyErosion(erosionConfig) {
        if (!this.terrain) {
            console.warn('No terrain available for erosion');
            return;
        }
        // Update erosion config if provided
        if (erosionConfig) {
            this.erosionSystem.updateConfig(erosionConfig);
        }
        // Get current height data from brush system
        const currentHeightData = this.brushSystem.getHeightData();
        // Apply erosion
        this.erosionSystem.setHeightData(currentHeightData, this.config.resolution);
        const erodedHeightData = this.erosionSystem.applyErosion();
        // Update terrain with eroded data
        this.updateTerrainGeometry(erodedHeightData);
        // Update brush system with new height data
        this.brushSystem.setTerrain(this.terrain, erodedHeightData, this.config.resolution);
        this.updateNoisePreview();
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
    createRiver(startX, startY, endX, endY) {
        if (!this.terrain) {
            console.warn('No terrain available for river creation');
            return;
        }
        // Convert world coordinates to grid coordinates
        const gridStartX = ((startX / (this.config.size * 1000)) + 0.5) * this.config.resolution;
        const gridStartY = ((startY / (this.config.size * 1000)) + 0.5) * this.config.resolution;
        const gridEndX = ((endX / (this.config.size * 1000)) + 0.5) * this.config.resolution;
        const gridEndY = ((endY / (this.config.size * 1000)) + 0.5) * this.config.resolution;
        // Apply river erosion
        const currentHeightData = this.brushSystem.getHeightData();
        this.erosionSystem.setHeightData(currentHeightData, this.config.resolution);
        this.erosionSystem.createRiverErosion(gridStartX, gridStartY, gridEndX, gridEndY);
        // Get updated height data and update terrain
        const erodedHeightData = this.erosionSystem.applyErosion();
        this.updateTerrainGeometry(erodedHeightData);
        // Update brush system
        this.brushSystem.setTerrain(this.terrain, erodedHeightData, this.config.resolution);
        this.updateNoisePreview();
    }
    getWaterFlowVisualization() {
        return this.erosionSystem.getWaterFlow();
    }
    getSedimentVisualization() {
        return this.erosionSystem.getSedimentMap();
    }
    updateTerrainGeometry(heightData) {
        if (!this.terrain)
            return;
        const geometry = this.terrain.geometry;
        const positionAttribute = geometry.attributes.position;
        const vertices = positionAttribute.array;
        const count = Math.min(heightData.length, Math.floor(vertices.length / 3));
        // Update vertex heights
        for (let i = 0; i < count; i++) {
            vertices[i * 3 + 2] = heightData[i];
        }
        positionAttribute.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        const stats = this.computeHeightStats(heightData);
        this.terrainMaterial.updateHeightRange(stats.min, stats.max);
    }
    // Preset erosion configurations
    applyGentleErosion() {
        this.applyErosion({
            rainStrength: 0.01,
            erosionStrength: 0.1,
            iterations: 50,
            thermalRate: 0.05
        });
    }
    applyModerateErosion() {
        this.applyErosion({
            rainStrength: 0.02,
            erosionStrength: 0.3,
            iterations: 100,
            thermalRate: 0.1
        });
    }
    applyIntenseErosion() {
        this.applyErosion({
            rainStrength: 0.04,
            erosionStrength: 0.5,
            iterations: 200,
            thermalRate: 0.2
        });
    }
    applyDesertErosion() {
        this.applyErosion({
            rainStrength: 0.005,
            erosionStrength: 0.1,
            thermalRate: 0.3,
            angleOfRepose: 45,
            iterations: 150
        });
    }
    applyTropicalErosion() {
        this.applyErosion({
            rainStrength: 0.06,
            erosionStrength: 0.4,
            vegetationProtection: true,
            riverbedErosion: 2.0,
            iterations: 120
        });
    }
    // Advanced Erosion System Methods - Ultra Realistic Geomorphology
    applyAdvancedErosion(config) {
        if (!this.terrain) {
            console.warn('No terrain available for advanced erosion');
            return;
        }
        // Update config if provided
        if (config) {
            this.advancedErosionSystem.updateConfig(config);
        }
        // Get current height data
        const currentHeightData = this.brushSystem.getHeightData();
        // Apply advanced geomorphological erosion
        this.advancedErosionSystem.setHeightData(currentHeightData, this.config.resolution, this.config.size * 1000);
        const erodedHeightData = this.advancedErosionSystem.applyAdvancedErosion();
        // Update terrain with eroded data
        this.updateTerrainGeometry(erodedHeightData);
        // Update brush system with new height data
        this.brushSystem.setTerrain(this.terrain, erodedHeightData, this.config.resolution);
        this.updateNoisePreview();
    }
    getAdvancedErosionSystem() {
        return this.advancedErosionSystem;
    }
    updateAdvancedErosionConfig(config) {
        this.advancedErosionSystem.updateConfig(config);
    }
    getAdvancedErosionConfig() {
        return this.advancedErosionSystem.getConfig();
    }
    // Realistic geological preset erosions
    applyRealisticMountainEvolution() {
        this.applyAdvancedErosion({
            streamPowerLaw: {
                incisionConstant: 2e-6,
                areaExponent: 0.5,
                slopeExponent: 1.0,
                criticalDrainage: 500
            },
            tectonics: {
                upliftRate: 0.5, // active mountain building
                upliftPattern: 'dome',
                faultLines: []
            },
            climate: {
                precipitation: 1500,
                temperature: 5, // alpine climate
                vegetationCover: 0.3,
                seasonality: 0.3
            },
            advanced: {
                enableMeandering: false, // mountains don't have large meandering rivers
                enableMassWasting: true,
                enableGlacialErosion: false,
                enableChemicalWeathering: true,
                enableKnickpointMigration: true,
                timeStep: 50,
                totalTime: 50000 // 50,000 years of evolution
            }
        });
    }
    applyRealisticRiverSystemEvolution() {
        this.applyAdvancedErosion({
            streamPowerLaw: {
                incisionConstant: 1e-6,
                areaExponent: 0.5,
                slopeExponent: 1.0,
                criticalDrainage: 1000
            },
            tectonics: {
                upliftRate: 0.1, // slow, stable region
                upliftPattern: 'uniform',
                faultLines: []
            },
            climate: {
                precipitation: 1200,
                temperature: 15,
                vegetationCover: 0.7,
                seasonality: 0.2
            },
            advanced: {
                enableMeandering: true,
                enableMassWasting: false,
                enableGlacialErosion: false,
                enableChemicalWeathering: true,
                enableKnickpointMigration: true,
                timeStep: 100,
                totalTime: 100000 // 100,000 years - longer for river development
            }
        });
    }
    applyRealisticDesertEvolution() {
        this.applyAdvancedErosion({
            streamPowerLaw: {
                incisionConstant: 0.5e-6, // limited water erosion
                areaExponent: 0.4,
                slopeExponent: 1.2,
                criticalDrainage: 2000 // larger drainage required for channels
            },
            diffusion: {
                soilDiffusivity: 0.005, // limited soil
                thermalDiffusivity: 0.002, // more thermal erosion
                criticalSlope: 45 * Math.PI / 180 // steeper stable slopes
            },
            tectonics: {
                upliftRate: 0.05, // very slow
                upliftPattern: 'uniform',
                faultLines: []
            },
            climate: {
                precipitation: 200, // arid
                temperature: 25,
                vegetationCover: 0.1,
                seasonality: 0.4 // high seasonality in desert
            },
            advanced: {
                enableMeandering: false,
                enableMassWasting: true,
                enableGlacialErosion: false,
                enableChemicalWeathering: false, // limited chemical weathering
                enableKnickpointMigration: false,
                timeStep: 200,
                totalTime: 200000 // long-term arid evolution
            }
        });
    }
    applyRealisticCoastalEvolution() {
        this.applyAdvancedErosion({
            streamPowerLaw: {
                incisionConstant: 3e-6, // strong marine erosion
                areaExponent: 0.6,
                slopeExponent: 0.8,
                criticalDrainage: 200
            },
            tectonics: {
                upliftRate: 0.2,
                upliftPattern: 'ridge', // coastal range
                faultLines: []
            },
            climate: {
                precipitation: 2000, // wet maritime climate
                temperature: 12,
                vegetationCover: 0.8,
                seasonality: 0.1 // low seasonality in maritime climate
            },
            advanced: {
                enableMeandering: true,
                enableMassWasting: true,
                enableGlacialErosion: false,
                enableChemicalWeathering: true,
                enableKnickpointMigration: true,
                timeStep: 75,
                totalTime: 75000
            }
        });
    }
    applyRealisticGlacialValleyEvolution() {
        this.applyAdvancedErosion({
            streamPowerLaw: {
                incisionConstant: 5e-6, // enhanced by glacial processes
                areaExponent: 0.3, // glacial flow is different
                slopeExponent: 1.5,
                criticalDrainage: 100
            },
            diffusion: {
                soilDiffusivity: 0.02, // freeze-thaw enhanced
                thermalDiffusivity: 0.005,
                criticalSlope: 25 * Math.PI / 180 // glacial oversteepening
            },
            tectonics: {
                upliftRate: 0.3,
                upliftPattern: 'ridge',
                faultLines: []
            },
            climate: {
                precipitation: 1000,
                temperature: -2, // below freezing
                vegetationCover: 0.1,
                seasonality: 0.5 // high seasonal variation
            },
            advanced: {
                enableMeandering: false,
                enableMassWasting: true,
                enableGlacialErosion: true,
                enableChemicalWeathering: false, // limited in cold
                enableKnickpointMigration: false,
                timeStep: 100,
                totalTime: 100000
            }
        });
    }
    // Create realistic fault systems
    addRealisticFaultSystem() {
        const config = this.advancedErosionSystem.getConfig();
        const resolution = this.config.resolution;
        // Add a major fault line across the terrain
        const majorFault = {
            x1: resolution * 0.1,
            y1: resolution * 0.2,
            x2: resolution * 0.9,
            y2: resolution * 0.8,
            offset: 20 // 20m offset
        };
        // Add some secondary faults
        const secondaryFaults = [
            {
                x1: resolution * 0.3,
                y1: resolution * 0.1,
                x2: resolution * 0.7,
                y2: resolution * 0.6,
                offset: -8
            },
            {
                x1: resolution * 0.1,
                y1: resolution * 0.7,
                x2: resolution * 0.4,
                y2: resolution * 0.9,
                offset: 5
            }
        ];
        config.tectonics.faultLines = [majorFault, ...secondaryFaults];
        this.advancedErosionSystem.updateConfig(config);
    }
    // Get advanced erosion data for visualization
    getAdvancedErosionData() {
        return this.advancedErosionSystem.getErosionResults();
    }
    // Create realistic drainage networks
    generateRealisticDrainageNetwork() {
        this.advancedErosionSystem.createRealisticRiverNetwork();
    }
    // Export advanced erosion data
    exportAdvancedErosionData() {
        const results = this.advancedErosionSystem.getErosionResults();
        const exportData = {
            config: this.config,
            erosionConfig: this.advancedErosionSystem.getConfig(),
            elevation: Array.from(results.elevation),
            drainageArea: Array.from(results.drainageArea),
            streamPower: Array.from(results.streamPower),
            sedimentThickness: Array.from(results.sedimentThickness),
            vegetationCover: Array.from(results.vegetationCover),
            timeEvolved: results.timeEvolved,
            riverNetwork: results.riverNetwork,
            knickpoints: results.knickpoints,
            timestamp: Date.now(),
            version: '2.0.0-advanced'
        };
        return JSON.stringify(exportData, null, 2);
    }
    calculateTerrainColor(normalizedHeight, height) {
        // Define terrain height thresholds and colors
        const soilColor = { r: 0.4, g: 0.3, b: 0.15 }; // Brown soil
        const grassColor = { r: 0.3, g: 0.6, b: 0.2 }; // Green grass
        const rockColor = { r: 0.5, g: 0.45, b: 0.4 }; // Gray rock
        const snowColor = { r: 0.9, g: 0.95, b: 1.0 }; // White snow
        // Height thresholds (normalized 0-1)
        const grassStart = 0.1; // Grass starts above soil level
        const rockStart = 0.6; // Rock starts at higher elevations
        const snowStart = 0.85; // Snow appears at highest peaks
        // Transition smoothness
        const transitionWidth = 0.08;
        let finalColor = { ...soilColor };
        // Soil to Grass transition
        if (normalizedHeight > grassStart - transitionWidth) {
            const grassBlend = this.smoothstep(grassStart - transitionWidth, grassStart + transitionWidth, normalizedHeight);
            finalColor = this.mixColors(soilColor, grassColor, grassBlend);
        }
        // Grass to Rock transition
        if (normalizedHeight > rockStart - transitionWidth) {
            const rockBlend = this.smoothstep(rockStart - transitionWidth, rockStart + transitionWidth, normalizedHeight);
            finalColor = this.mixColors(finalColor, rockColor, rockBlend);
        }
        // Rock to Snow transition
        if (normalizedHeight > snowStart - transitionWidth) {
            const snowBlend = this.smoothstep(snowStart - transitionWidth, snowStart + transitionWidth, normalizedHeight);
            finalColor = this.mixColors(finalColor, snowColor, snowBlend);
        }
        // Add slight height-based lighting variation
        const lightingFactor = 0.85 + normalizedHeight * 0.3;
        return {
            r: Math.min(1.0, finalColor.r * lightingFactor),
            g: Math.min(1.0, finalColor.g * lightingFactor),
            b: Math.min(1.0, finalColor.b * lightingFactor)
        };
    }
    smoothstep(edge0, edge1, x) {
        const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
        return t * t * (3 - 2 * t);
    }
    mixColors(color1, color2, factor) {
        return {
            r: color1.r + (color2.r - color1.r) * factor,
            g: color1.g + (color2.g - color1.g) * factor,
            b: color1.b + (color2.b - color1.b) * factor
        };
    }
    // Advanced Terrain Methods
    setAdvancedMode(advanced) {
        this.config.advancedMode = advanced;
        this.generateTerrain();
    }
    isAdvancedMode() {
        return this.config.advancedMode;
    }
    setTerrainType(type) {
        this.config.terrainType = type;
        if (this.config.advancedMode) {
            this.generateTerrain();
        }
    }
    getTerrainType() {
        return this.config.terrainType;
    }
    getAdvancedTerrainGenerator() {
        return this.advancedTerrainGenerator;
    }
    exportAdvancedHeightmap() {
        if (this.config.advancedMode && this.terrain) {
            return this.advancedTerrainGenerator.exportHeightmapAsImage(this.brushSystem.getHeightData());
        }
        return this.exportHeightmap();
    }
}
