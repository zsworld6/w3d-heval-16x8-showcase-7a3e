import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AdvancedTerrainGenerator, TerrainType } from './AdvancedTerrainGenerator.js';
import { BrushSystem } from './BrushSystem.js';
import { ErosionSystem } from './ErosionSystem.js';
import { AdvancedErosionSystem } from './AdvancedErosionSystem.js';
import { TerrainMaterial } from './TerrainMaterial.js';
import { parseProjectText, serializeProject } from './ProjectIO.js';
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
    gridSize = 0;
    mode = 'orbit';
    noisePreviewCanvas;
    config = {
        size: 5,
        resolution: 256,
        seed: Math.floor(Math.random() * 1000000),
        geologicalComplexity: 1.0,
        domainWarping: 0.5,
        reliefAmplitude: 2.0,
        featureScale: 1.5,
        terrainType: TerrainType.CONTINENTAL,
        advancedMode: true
    };
    updateTimeout = null;
    constructor(canvas){
        this.canvas = canvas;
        this.scene = new THREE.Scene();
        const viewport = this.getViewportSize();
        this.camera = new THREE.PerspectiveCamera(75, viewport.width / viewport.height, 0.1, 10000);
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
        this.noisePreviewCanvas = this.createNoisePreviewCanvas();
        this.init();
    }
    init() {
        const viewport = this.getViewportSize();
        this.renderer.setSize(viewport.width, viewport.height);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.setClearColor(0x87CEEB, 1);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.camera.position.set(0, 800, 600);
        this.camera.lookAt(0, 0, 0);
        this.controls.enableDamping = false;
        this.controls.dampingFactor = 0.05;
        this.controls.minDistance = 10;
        this.controls.maxDistance = 5000;
        this.controls.maxPolarAngle = Math.PI / 2 - 0.1;
        this.controls.target.set(0, 0, 0);
        this.setupSkybox();
        this.setupLights();
        this.setupGrid();
        document.addEventListener('keydown', (event)=>{
            if (event.key === 'Tab') {
                event.preventDefault();
                const currentMode = this.getMode();
                const newMode = currentMode === 'orbit' ? 'brush' : 'orbit';
                this.setMode(newMode);
                const modeToggle = document.getElementById('modeToggle');
                if (modeToggle) {
                    modeToggle.textContent = `Mode: ${newMode.charAt(0).toUpperCase() + newMode.slice(1)}`;
                    modeToggle.style.background = newMode === 'orbit' ? '#0066cc' : '#cc6600';
                }
            }
        });
        this.animate();
    }
    setupSkybox() {
        const textureLoader = new THREE.TextureLoader();
        const skyboxTexture = textureLoader.load('./assets/textures/skybox.png', (texture)=>{
            texture.mapping = THREE.EquirectangularReflectionMapping;
            this.scene.background = texture;
        });
    }
    setupLights() {
        const ambientLight = new THREE.AmbientLight(0x404040, 1.0);
        this.scene.add(ambientLight);
        const hemisphereLight = new THREE.HemisphereLight(0xffffbb, 0x080820, 0.7);
        this.scene.add(hemisphereLight);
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
        const fillLight = new THREE.DirectionalLight(0xc2d1ff, 0.3);
        fillLight.position.set(-50, 100, -50);
        fillLight.castShadow = false;
        this.scene.add(fillLight);
    }
    setupGrid() {
        const wasVisible = this.gridHelper ? this.gridHelper.visible : true;
        if (this.gridHelper) {
            this.scene.remove(this.gridHelper);
            this.gridHelper.geometry.dispose();
            if (Array.isArray(this.gridHelper.material)) {
                this.gridHelper.material.forEach((material)=>material.dispose());
            } else {
                this.gridHelper.material.dispose();
            }
        }
        const gridHelper = new THREE.GridHelper(this.config.size * 1000, 50, 0x888888, 0x444444);
        gridHelper.position.y = -0.1;
        gridHelper.visible = wasVisible;
        this.scene.add(gridHelper);
        this.gridHelper = gridHelper;
        this.gridSize = this.config.size;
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
        canvas.style.pointerEvents = 'none';
        const host = document.getElementById('viewport') || document.body;
        host.appendChild(canvas);
        return canvas;
    }
    updateNoisePreview() {
        const ctx = this.noisePreviewCanvas.getContext('2d');
        const imageData = ctx.createImageData(150, 150);
        const data = imageData.data;
        if (this.terrain && this.brushSystem.getHeightData) {
            const heightData = this.brushSystem.getHeightData();
            const sourceRes = this.config.resolution;
            const scale = sourceRes / 150;
            let min = Infinity;
            let max = -Infinity;
            for(let i = 0; i < heightData.length; i++){
                min = Math.min(min, heightData[i]);
                max = Math.max(max, heightData[i]);
            }
            const range = max - min;
            for(let y = 0; y < 150; y++){
                for(let x = 0; x < 150; x++){
                    const sourceX = Math.min(sourceRes - 1, Math.floor(x * scale));
                    const sourceY = Math.min(sourceRes - 1, Math.floor(y * scale));
                    const sourceIndex = sourceY * sourceRes + sourceX;
                    const height = heightData[sourceIndex] || 0;
                    const normalized = range > 0 ? (height - min) / range : 0.5;
                    const value = Math.floor(Math.max(0, Math.min(1, normalized)) * 255);
                    const index = (y * 150 + x) * 4;
                    data[index] = value;
                    data[index + 1] = value;
                    data[index + 2] = value;
                    data[index + 3] = 255;
                }
            }
        } else {
            for(let y = 0; y < 150; y++){
                for(let x = 0; x < 150; x++){
                    const value = Math.floor(Math.random() * 128 + 64);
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
        let heightData;
        if (this.config.advancedMode) {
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
        } else {
            heightData = this.advancedTerrainGenerator.generateTerrain(this.config.terrainType);
        }
        this.installTerrainMesh(heightData, this.getConfig(), this.isGridVisible(), false);
    }
    getViewportSize() {
        const host = this.canvas.parentElement;
        const width = host && host.clientWidth > 0 ? host.clientWidth : Math.max(1, window.innerWidth - 300);
        const height = host && host.clientHeight > 0 ? host.clientHeight : Math.max(1, window.innerHeight);
        return { width, height };
    }
    prepareTerrainMesh(heightData, config) {
        const geometry = new THREE.PlaneGeometry(config.size * 1000, config.size * 1000, config.resolution - 1, config.resolution - 1);
        const vertices = geometry.attributes.position.array;
        for(let i = 0; i < heightData.length; i++){
            vertices[i * 3 + 2] = heightData[i];
        }
        geometry.attributes.position.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        let minHeight = Infinity;
        let maxHeight = -Infinity;
        let totalHeight = 0;
        for(let i = 0; i < heightData.length; i++){
            const height = heightData[i];
            if (height < minHeight) minHeight = height;
            if (height > maxHeight) maxHeight = height;
            totalHeight += height;
        }
        const avgHeight = totalHeight / heightData.length;
        const material = this.terrainMaterial.getMaterial();
        const mesh = new THREE.Mesh(geometry, material);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = -avgHeight * 0.5;
        mesh.receiveShadow = true;
        return {
            mesh,
            minHeight,
            maxHeight,
            avgHeight
        };
    }
    removeTerrainMesh() {
        if (!this.terrain) return;
        this.scene.remove(this.terrain);
        if (this.terrain.geometry) {
            this.terrain.geometry.dispose();
        }
        this.terrain = null;
    }
    installTerrainMesh(heightData, config, gridVisible, syncGenerator) {
        const prepared = this.prepareTerrainMesh(heightData, config);
        this.removeTerrainMesh();
        this.config = {
            ...config
        };
        if (syncGenerator) {
            this.advancedTerrainGenerator.updateConfig({
                size: this.config.size,
                resolution: this.config.resolution,
                seed: this.config.seed,
                geologicalComplexity: this.config.geologicalComplexity,
                domainWarping: this.config.domainWarping,
                reliefAmplitude: this.config.reliefAmplitude,
                featureScale: this.config.featureScale
            });
            this.advancedTerrainGenerator.setSeed(this.config.seed);
        }
        if (!this.gridHelper || this.gridSize !== this.config.size) {
            this.setupGrid();
        }
        this.terrain = prepared.mesh;
        this.scene.add(this.terrain);
        this.terrainMaterial.updateHeightRange(prepared.minHeight, prepared.maxHeight);
        if (this.gridHelper) {
            this.gridHelper.position.y = -prepared.avgHeight * 0.5 - 0.1;
        }
        this.brushSystem.setTerrain(this.terrain, heightData, this.config.resolution);
        this.brushSystem.setActive(this.mode === 'brush');
        this.toggleGrid(gridVisible);
        this.updateNoisePreview();
    }
    setMode(mode) {
        this.mode = mode;
        this.controls.enabled = mode === 'orbit';
        if (mode === 'orbit') {
            this.canvas.style.cursor = 'grab';
            this.brushSystem.setActive(false);
        } else {
            this.canvas.style.cursor = 'crosshair';
            this.brushSystem.setActive(true);
        }
    }
    getMode() {
        return this.mode;
    }
    updateConfig(newConfig) {
        const oldConfig = {
            ...this.config
        };
        this.config = {
            ...this.config,
            ...newConfig
        };
        if (newConfig.seed !== undefined && newConfig.seed !== oldConfig.seed) {
            this.advancedTerrainGenerator.setSeed(newConfig.seed);
        }
        if (this.updateTimeout) {
            clearTimeout(this.updateTimeout);
        }
        this.updateTimeout = setTimeout(()=>{
            try {
                this.generateTerrain();
            } catch (error) {
                console.error('Error generating terrain:', error);
                this.config = oldConfig;
            } finally{
                this.updateTimeout = null;
            }
        }, 100);
    }
    getConfig() {
        return {
            ...this.config
        };
    }
    getBrushSystem() {
        return this.brushSystem;
    }
    getCamera() {
        return this.camera;
    }
    resize() {
        const { width, height } = this.getViewportSize();
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
    }
    exportHeightmap() {
        return this.advancedTerrainGenerator.exportHeightmapAsImage(this.brushSystem.getHeightData());
    }
    exportProject() {
        return serializeProject({
            config: this.getConfig(),
            seed: this.config.seed,
            gridVisible: this.isGridVisible(),
            heightData: this.brushSystem.getHeightData()
        });
    }
    importProject(projectText) {
        const project = parseProjectText(projectText);
        if (this.updateTimeout) {
            clearTimeout(this.updateTimeout);
            this.updateTimeout = null;
        }
        const cameraPosition = this.camera.position.clone();
        const cameraQuaternion = this.camera.quaternion.clone();
        const cameraZoom = this.camera.zoom;
        const target = this.controls.target.clone();
        const damping = this.controls.enableDamping;
        this.installTerrainMesh(project.heightData, project.config, project.gridVisible, true);
        this.controls.enableDamping = false;
        this.controls.update();
        this.controls.enableDamping = damping;
        this.camera.position.copy(cameraPosition);
        this.camera.quaternion.copy(cameraQuaternion);
        this.camera.zoom = cameraZoom;
        this.controls.target.copy(target);
        this.camera.updateMatrixWorld();
        return project;
    }
    randomizeSeed() {
        this.config.seed = Math.floor(Math.random() * 1000000);
        this.advancedTerrainGenerator.setSeed(this.config.seed);
        this.generateTerrain();
    }
    animate = ()=>{
        requestAnimationFrame(this.animate);
        if (this.mode === 'orbit') {
            this.controls.update();
        }
        this.brushSystem.update(this.camera);
        this.renderer.render(this.scene, this.camera);
    };
    dispose() {
        if (this.updateTimeout) {
            clearTimeout(this.updateTimeout);
            this.updateTimeout = null;
        }
        if (this.terrain) {
            this.scene.remove(this.terrain);
            if (this.terrain.geometry) {
                this.terrain.geometry.dispose();
            }
            this.terrain = null;
        }
        this.terrainMaterial.dispose();
        if (this.noisePreviewCanvas && this.noisePreviewCanvas.parentNode) {
            this.noisePreviewCanvas.parentNode.removeChild(this.noisePreviewCanvas);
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
    applyErosion(erosionConfig) {
        if (!this.terrain) {
            console.warn('No terrain available for erosion');
            return;
        }
        if (erosionConfig) {
            this.erosionSystem.updateConfig(erosionConfig);
        }
        const currentHeightData = this.brushSystem.getHeightData();
        this.erosionSystem.setHeightData(currentHeightData, this.config.resolution);
        const erodedHeightData = this.erosionSystem.applyErosion();
        this.updateTerrainGeometry(erodedHeightData);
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
        const gridStartX = (startX / (this.config.size * 1000) + 0.5) * this.config.resolution;
        const gridStartY = (startY / (this.config.size * 1000) + 0.5) * this.config.resolution;
        const gridEndX = (endX / (this.config.size * 1000) + 0.5) * this.config.resolution;
        const gridEndY = (endY / (this.config.size * 1000) + 0.5) * this.config.resolution;
        const currentHeightData = this.brushSystem.getHeightData();
        this.erosionSystem.setHeightData(currentHeightData, this.config.resolution);
        this.erosionSystem.createRiverErosion(gridStartX, gridStartY, gridEndX, gridEndY);
        const erodedHeightData = this.erosionSystem.applyErosion();
        this.updateTerrainGeometry(erodedHeightData);
        this.brushSystem.setTerrain(this.terrain, erodedHeightData, this.config.resolution);
    }
    getWaterFlowVisualization() {
        return this.erosionSystem.getWaterFlow();
    }
    getSedimentVisualization() {
        return this.erosionSystem.getSedimentMap();
    }
    updateTerrainGeometry(heightData) {
        if (!this.terrain) return;
        const geometry = this.terrain.geometry;
        const vertices = geometry.attributes.position.array;
        for(let i = 0; i < heightData.length; i++){
            vertices[i * 3 + 2] = heightData[i];
        }
        geometry.attributes.position.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        let minHeight = Infinity;
        let maxHeight = -Infinity;
        for(let i = 0; i < heightData.length; i++){
            const height = heightData[i];
            if (height < minHeight) minHeight = height;
            if (height > maxHeight) maxHeight = height;
        }
        this.terrainMaterial.updateHeightRange(minHeight, maxHeight);
    }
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
    applyAdvancedErosion(config) {
        if (!this.terrain) {
            console.warn('No terrain available for advanced erosion');
            return;
        }
        if (config) {
            this.advancedErosionSystem.updateConfig(config);
        }
        const currentHeightData = this.brushSystem.getHeightData();
        this.advancedErosionSystem.setHeightData(currentHeightData, this.config.resolution, this.config.size * 1000);
        const erodedHeightData = this.advancedErosionSystem.applyAdvancedErosion();
        this.updateTerrainGeometry(erodedHeightData);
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
    applyRealisticMountainEvolution() {
        this.applyAdvancedErosion({
            streamPowerLaw: {
                incisionConstant: 2e-6,
                areaExponent: 0.5,
                slopeExponent: 1.0,
                criticalDrainage: 500
            },
            tectonics: {
                upliftRate: 0.5,
                upliftPattern: 'dome',
                faultLines: []
            },
            climate: {
                precipitation: 1500,
                temperature: 5,
                vegetationCover: 0.3,
                seasonality: 0.3
            },
            advanced: {
                enableMeandering: false,
                enableMassWasting: true,
                enableGlacialErosion: false,
                enableChemicalWeathering: true,
                enableKnickpointMigration: true,
                timeStep: 50,
                totalTime: 50000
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
                upliftRate: 0.1,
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
                totalTime: 100000
            }
        });
    }
    applyRealisticDesertEvolution() {
        this.applyAdvancedErosion({
            streamPowerLaw: {
                incisionConstant: 0.5e-6,
                areaExponent: 0.4,
                slopeExponent: 1.2,
                criticalDrainage: 2000
            },
            diffusion: {
                soilDiffusivity: 0.005,
                thermalDiffusivity: 0.002,
                criticalSlope: 45 * Math.PI / 180
            },
            tectonics: {
                upliftRate: 0.05,
                upliftPattern: 'uniform',
                faultLines: []
            },
            climate: {
                precipitation: 200,
                temperature: 25,
                vegetationCover: 0.1,
                seasonality: 0.4
            },
            advanced: {
                enableMeandering: false,
                enableMassWasting: true,
                enableGlacialErosion: false,
                enableChemicalWeathering: false,
                enableKnickpointMigration: false,
                timeStep: 200,
                totalTime: 200000
            }
        });
    }
    applyRealisticCoastalEvolution() {
        this.applyAdvancedErosion({
            streamPowerLaw: {
                incisionConstant: 3e-6,
                areaExponent: 0.6,
                slopeExponent: 0.8,
                criticalDrainage: 200
            },
            tectonics: {
                upliftRate: 0.2,
                upliftPattern: 'ridge',
                faultLines: []
            },
            climate: {
                precipitation: 2000,
                temperature: 12,
                vegetationCover: 0.8,
                seasonality: 0.1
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
                incisionConstant: 5e-6,
                areaExponent: 0.3,
                slopeExponent: 1.5,
                criticalDrainage: 100
            },
            diffusion: {
                soilDiffusivity: 0.02,
                thermalDiffusivity: 0.005,
                criticalSlope: 25 * Math.PI / 180
            },
            tectonics: {
                upliftRate: 0.3,
                upliftPattern: 'ridge',
                faultLines: []
            },
            climate: {
                precipitation: 1000,
                temperature: -2,
                vegetationCover: 0.1,
                seasonality: 0.5
            },
            advanced: {
                enableMeandering: false,
                enableMassWasting: true,
                enableGlacialErosion: true,
                enableChemicalWeathering: false,
                enableKnickpointMigration: false,
                timeStep: 100,
                totalTime: 100000
            }
        });
    }
    addRealisticFaultSystem() {
        const config = this.advancedErosionSystem.getConfig();
        const resolution = this.config.resolution;
        const majorFault = {
            x1: resolution * 0.1,
            y1: resolution * 0.2,
            x2: resolution * 0.9,
            y2: resolution * 0.8,
            offset: 20
        };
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
        config.tectonics.faultLines = [
            majorFault,
            ...secondaryFaults
        ];
        this.advancedErosionSystem.updateConfig(config);
    }
    getAdvancedErosionData() {
        return this.advancedErosionSystem.getErosionResults();
    }
    generateRealisticDrainageNetwork() {
        this.advancedErosionSystem.createRealisticRiverNetwork();
    }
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
        const soilColor = {
            r: 0.4,
            g: 0.3,
            b: 0.15
        };
        const grassColor = {
            r: 0.3,
            g: 0.6,
            b: 0.2
        };
        const rockColor = {
            r: 0.5,
            g: 0.45,
            b: 0.4
        };
        const snowColor = {
            r: 0.9,
            g: 0.95,
            b: 1.0
        };
        const grassStart = 0.1;
        const rockStart = 0.6;
        const snowStart = 0.85;
        const transitionWidth = 0.08;
        let finalColor = {
            ...soilColor
        };
        if (normalizedHeight > grassStart - transitionWidth) {
            const grassBlend = this.smoothstep(grassStart - transitionWidth, grassStart + transitionWidth, normalizedHeight);
            finalColor = this.mixColors(soilColor, grassColor, grassBlend);
        }
        if (normalizedHeight > rockStart - transitionWidth) {
            const rockBlend = this.smoothstep(rockStart - transitionWidth, rockStart + transitionWidth, normalizedHeight);
            finalColor = this.mixColors(finalColor, rockColor, rockBlend);
        }
        if (normalizedHeight > snowStart - transitionWidth) {
            const snowBlend = this.smoothstep(snowStart - transitionWidth, snowStart + transitionWidth, normalizedHeight);
            finalColor = this.mixColors(finalColor, snowColor, snowBlend);
        }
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
