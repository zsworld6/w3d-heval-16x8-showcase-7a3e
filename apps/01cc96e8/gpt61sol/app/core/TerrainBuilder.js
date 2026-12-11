import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AdvancedTerrainGenerator, TerrainType } from './AdvancedTerrainGenerator.js';
import { BrushSystem } from './BrushSystem.js';
import { ErosionSystem } from './ErosionSystem.js';
import { AdvancedErosionSystem } from './AdvancedErosionSystem.js';
import { TerrainMaterial } from './TerrainMaterial.js';
export class TerrainBuilder {
    constructor(canvas) {
        this.terrain = null;
        this.gridHelper = null;
        this.mode = 'orbit';
        this.config = {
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
        this.updateTimeout = null;
        this.animate = () => {
            requestAnimationFrame(this.animate);
            this.controls.update();
            this.brushSystem.update(this.camera);
            this.renderer.render(this.scene, this.camera);
        };
        this.canvas = canvas;
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(75, (window.innerWidth - 300) / window.innerHeight, 0.1, 10000);
        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            alpha: false
        });
        this.controls = new OrbitControls(this.camera, this.canvas);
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
    }
    init() {
        // Renderer setup
        this.renderer.setSize(window.innerWidth - 300, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.setClearColor(0x87CEEB, 1);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        // Camera setup - positioned for bird's eye view of entire terrain
        this.camera.position.set(3200, 2900, 3600);
        this.camera.lookAt(0, 0, 0);
        // Controls setup
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.minDistance = 10;
        this.controls.maxDistance = 5000;
        this.controls.maxPolarAngle = Math.PI / 2 - 0.1;
        this.controls.target.set(0, 0, 0);
        // Scene setup
        this.setupSkybox();
        this.setupLights();
        this.setupGrid();
        // Add Tab key listener for mode switching
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Tab') {
                event.preventDefault();
                const currentMode = this.getMode();
                const newMode = currentMode === 'orbit' ? 'brush' : 'orbit';
                this.setMode(newMode);
                // Update the mode toggle button if it exists
                const modeToggle = document.getElementById('modeToggle');
                if (modeToggle) {
                    modeToggle.textContent = `Mode: ${newMode.charAt(0).toUpperCase() + newMode.slice(1)}`;
                    modeToggle.style.background = newMode === 'orbit' ? '#0066cc' : '#cc6600';
                }
            }
        });
        // Start render loop
        this.animate();
    }
    setupSkybox() {
        this.scene.background = new THREE.Color(0x171e22);
        return;
        // Load the skybox texture
        const textureLoader = new THREE.TextureLoader();
        const skyboxTexture = textureLoader.load('src/textures/skybox.png', (texture) => {
            // Set the background texture once it's loaded
            texture.mapping = THREE.EquirectangularReflectionMapping;
            this.scene.background = texture;
            // Remove environment mapping to prevent skybox from affecting terrain lighting
            // this.scene.environment = texture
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
        canvas.style.position = 'absolute';
        canvas.style.top = '50px';
        canvas.style.left = '10px';
        canvas.style.border = '2px solid #444';
        canvas.style.borderRadius = '8px';
        canvas.style.zIndex = '1000';
        canvas.style.background = '#222';
        document.body.appendChild(canvas);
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
    generateTerrain(importedHeights) {
        // Remove existing terrain with proper cleanup
        if (this.terrain) {
            this.scene.remove(this.terrain);
            // Dispose geometry
            if (this.terrain.geometry) {
                this.terrain.geometry.dispose();
            }
            // Dispose materials
            if (Array.isArray(this.terrain.material)) {
                this.terrain.material.forEach((mat) => mat.dispose());
            }
            this.terrain = null;
        }
        let heightData;
        if (importedHeights) {
            heightData = importedHeights;
        }
        else if (this.config.advancedMode) {
            // Use advanced terrain generator
            this.advancedTerrainGenerator.updateConfig({
                size: this.config.size,
                resolution: this.config.resolution,
                seed: this.config.seed,
                geologicalComplexity: this.config.geologicalComplexity,
                domainWarping: this.config.domainWarping,
                reliefAmplitude: this.config.reliefAmplitude,
                featureScale: this.config.featureScale
            });
            heightData = this.advancedTerrainGenerator.generateTerrain(this.config.terrainType);
        }
        else {
            // Basic mode not supported anymore - use advanced with default settings
            heightData = this.advancedTerrainGenerator.generateTerrain(this.config.terrainType);
        }
        // Create terrain geometry
        const geometry = new THREE.PlaneGeometry(this.config.size * 1000, this.config.size * 1000, this.config.resolution - 1, this.config.resolution - 1);
        // Apply height data to vertices
        const vertices = geometry.attributes.position.array;
        for (let i = 0; i < heightData.length; i++) {
            vertices[i * 3 + 2] = heightData[i]; // Z coordinate (height)
        }
        geometry.attributes.position.needsUpdate = true;
        geometry.computeVertexNormals();
        // Update height range for terrain material
        const minHeight = heightData.reduce((a, b) => Math.min(a, b), Infinity);
        const maxHeight = heightData.reduce((a, b) => Math.max(a, b), -Infinity);
        this.terrainMaterial.updateHeightRange(minHeight, maxHeight);
        // Get the material
        const material = this.terrainMaterial.getMaterial();
        // Create mesh
        this.terrain = new THREE.Mesh(geometry, material);
        this.terrain.rotation.x = -Math.PI / 2;
        // Center the terrain properly relative to the grid
        // Calculate the average height to center the terrain vertically
        const avgHeight = heightData.reduce((sum, h) => sum + h, 0) / heightData.length;
        this.terrain.position.y = -avgHeight * 0.5; // Center terrain around average height
        this.terrain.receiveShadow = true;
        this.scene.add(this.terrain);
        // Update grid position to align with terrain center
        if (this.gridHelper) {
            this.gridHelper.position.y = -avgHeight * 0.5 - 0.1; // Slightly below terrain center
        }
        // Update brush system
        this.brushSystem.setTerrain(this.terrain, heightData, this.config.resolution);
        // Update noise preview to match current mode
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
        if (this.updateTimeout) {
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
    resize() {
        const width = document.getElementById('viewport').clientWidth;
        const height = document.getElementById('viewport').clientHeight;
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
    }
    exportHeightmap() {
        return this.advancedTerrainGenerator.exportHeightmapAsImage(this.brushSystem.getHeightData());
    }
    exportProject() {
        const projectData = {
            config: this.config,
            heightData: Array.from(this.brushSystem.getHeightData()),
            gridVisible: this.isGridVisible(),
            seed: this.advancedTerrainGenerator.getSeed(),
            timestamp: Date.now(),
            version: '1.0.0'
        };
        return JSON.stringify(projectData, null, 2);
    }
    importProject(text) {
        if (!text.trim())
            throw new Error('The project file is empty.');
        let data;
        try {
            data = JSON.parse(text);
        }
        catch {
            throw new Error('The file is not valid JSON.');
        }
        if (!data || data.version !== '1.0.0')
            throw new Error('Unsupported project version. Expected 1.0.0.');
        const c = data.config;
        if (!c || typeof c !== 'object')
            throw new Error('Missing generation configuration.');
        const ranges = { size: [1, 20], resolution: [2, 512], geologicalComplexity: [0, 2], domainWarping: [0, 1], reliefAmplitude: [0.2, 4], featureScale: [0.1, 3] };
        for (const [key, [min, max]] of Object.entries(ranges)) {
            if (typeof c[key] !== 'number' || !Number.isFinite(c[key]) || c[key] < min || c[key] > max)
                throw new Error(`Invalid configuration: ${key}.`);
        }
        if (!Number.isInteger(c.resolution) || !Number.isSafeInteger(c.seed) || typeof c.advancedMode !== 'boolean' || !Object.values(TerrainType).includes(c.terrainType))
            throw new Error('Invalid resolution, seed, terrain type, or advanced mode.');
        if (typeof data.gridVisible !== 'boolean')
            throw new Error('Grid visibility must be a boolean.');
        if (!Array.isArray(data.heightData) || data.heightData.length !== c.resolution * c.resolution)
            throw new Error('Height array length must equal resolution squared.');
        if (!data.heightData.every((h) => typeof h === 'number' && Number.isFinite(h) && Number.isFinite(Math.fround(h))))
            throw new Error('Every height must be a finite terrain number.');
        const heights = new Float64Array(data.heightData);
        if (this.updateTimeout !== null)
            clearTimeout(this.updateTimeout);
        this.updateTimeout = null;
        this.config = { ...c };
        this.advancedTerrainGenerator.updateConfig(this.config);
        this.advancedTerrainGenerator.setSeed(c.seed);
        this.brushSystem.handleMouseUp();
        this.generateTerrain(heights);
        if (this.gridHelper) {
            this.gridHelper.scale.setScalar(c.size / 5);
        }
        this.toggleGrid(data.gridVisible);
    }
    randomizeSeed() {
        this.config.seed = Math.floor(Math.random() * 1000000);
        this.advancedTerrainGenerator.setSeed(this.config.seed);
        this.generateTerrain();
    }
    dispose() {
        // Clear any pending update timeouts
        if (this.updateTimeout) {
            clearTimeout(this.updateTimeout);
            this.updateTimeout = null;
        }
        // Clean up terrain
        if (this.terrain) {
            this.scene.remove(this.terrain);
            if (this.terrain.geometry) {
                this.terrain.geometry.dispose();
            }
            if (Array.isArray(this.terrain.material)) {
                this.terrain.material.forEach((mat) => mat.dispose());
            }
            else if (this.terrain.material) {
                this.terrain.material.dispose();
            }
        }
        // Clean up terrain material
        this.terrainMaterial.dispose();
        // Clean up preview canvas
        if (this.noisePreviewCanvas && this.noisePreviewCanvas.parentNode) {
            document.body.removeChild(this.noisePreviewCanvas);
        }
        this.controls.dispose();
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
        const vertices = geometry.attributes.position.array;
        // Update vertex heights
        for (let i = 0; i < heightData.length; i++) {
            vertices[i * 3 + 2] = heightData[i]; // Z coordinate (height)
        }
        geometry.attributes.position.needsUpdate = true;
        geometry.computeVertexNormals();
        // Update height range for terrain material
        const minHeight = heightData.reduce((a, b) => Math.min(a, b), Infinity);
        const maxHeight = heightData.reduce((a, b) => Math.max(a, b), -Infinity);
        this.terrainMaterial.updateHeightRange(minHeight, maxHeight);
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
