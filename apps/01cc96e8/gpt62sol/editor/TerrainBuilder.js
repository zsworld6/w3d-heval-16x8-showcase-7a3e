import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AdvancedTerrainGenerator } from './AdvancedTerrainGenerator.js';
import { BrushSystem } from './BrushSystem.js';
import { ErosionSystem } from './ErosionSystem.js';
import { createTerrainMaterial } from './TerrainMaterial.js';
import { defaultConfig, parseProject, serializeProject } from './project.js';

const VERTICAL_SCALE = 1.55;
const PREVIEW_HEIGHT_LIMIT = 1e12;

export class TerrainBuilder {
    config = { ...defaultConfig };
    mode = 'orbit';
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, 1, 10, 85000);
    material = createTerrainMaterial();
    skirtMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    brushes = new BrushSystem();
    erosion = new ErosionSystem();
    grid = new THREE.GridHelper(1, 60, 0x526057, 0x39443d);
    terrain = null;
    needsRender = true;

    constructor(canvas) {
        this.canvas = canvas;
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
        this.controls = new OrbitControls(this.camera, canvas);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.12;
        this.controls.minDistance = 80;
        this.controls.maxDistance = 42000;
        this.controls.maxPolarAngle = Math.PI / 2 - 0.045;
        this.controls.target.set(0, 1850, 0);
        this.camera.position.copy(this.controls.target).add(new THREE.Vector3(4000, 4100, 5300));
        this.controls.update();

        this.grid.material.transparent = true;
        this.grid.material.opacity = 0.47;
        this.scene.add(this.grid);
        this.brushes.onTerrainChange = () => this.refreshSurface();
        this.generate();
        this.setMode(this.mode);
        new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
        this.resize();
        this.animate();
    }

    resize() {
        const { clientWidth: width, clientHeight: height } = this.canvas.parentElement;
        if (!width || !height) return;
        this.renderer.setSize(width, height, false);
        this.camera.aspect = width / height;
        this.camera.fov = THREE.MathUtils.clamp(44 / this.camera.aspect, 39, 67);
        this.camera.updateProjectionMatrix();
        this.needsRender = true;
    }

    animate = () => {
        requestAnimationFrame(this.animate);
        if (this.controls.update() || this.needsRender) {
            this.renderer.render(this.scene, this.camera);
            this.needsRender = false;
        }
    };

    generate(config = this.config) {
        const generator = new AdvancedTerrainGenerator({ ...config, seed: config.seed >>> 0 });
        const heights = generator.generateTerrain(config.terrainType);
        this.replaceTerrain(config, Float64Array.from(heights), this.grid.visible);
    }

    createSkirt(resolution) {
        const last = resolution - 1;
        const edges = Array.from({ length: last }, (_, index) => index)
            .flatMap(index => [index, index * resolution + last, last * resolution + last - index, (last - index) * resolution]);
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(edges.length * 18);
        const colors = new Float32Array(positions.length);
        const top = new THREE.Color().setRGB(0.22, 0.25, 0.20, THREE.SRGBColorSpace);
        const bottom = new THREE.Color().setRGB(0.10, 0.13, 0.12, THREE.SRGBColorSpace);
        for (let index = 0; index < positions.length / 3; index++) {
            (index % 6 === 0 || index % 6 === 1 || index % 6 === 3 ? top : bottom).toArray(colors, index * 3);
        }
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        const skirt = new THREE.Mesh(geometry, this.skirtMaterial);
        skirt.frustumCulled = false;
        skirt.userData.edges = edges;
        return skirt;
    }

    replaceTerrain(config, heights, gridVisible) {
        const { size, resolution } = config;
        const previous = this.terrain;
        const terrain = new THREE.Mesh(new THREE.PlaneGeometry(size * 1000, size * 1000, resolution - 1, resolution - 1), this.material);
        terrain.name = 'Terrain surface';
        terrain.rotation.x = -Math.PI / 2;
        terrain.scale.z = VERTICAL_SCALE;
        terrain.add(this.createSkirt(resolution));
        this.config = { ...config };
        this.terrain = terrain;
        this.scene.add(terrain);
        terrain.updateMatrixWorld(true);
        this.brushes.setTerrain(terrain, heights, resolution);
        if (previous) {
            this.scene.remove(previous);
            previous.geometry.dispose();
            previous.children[0].geometry.dispose();
        }
        this.grid.scale.setScalar(size * 2950);
        this.grid.visible = gridVisible;
        this.refreshSurface();
    }

    refreshSurface() {
        const { geometry } = this.terrain;
        const heights = this.brushes.getHeightData();
        const position = geometry.attributes.position;
        let magnitude = 0;
        for (const height of heights) magnitude = Math.max(magnitude, Math.abs(height));
        const previewScale = Math.max(1, magnitude / PREVIEW_HEIGHT_LIMIT);
        let min = Infinity;
        let max = -Infinity;
        for (let index = 0; index < heights.length; index++) {
            position.setZ(index, heights[index] / previewScale);
            const height = position.getZ(index);
            min = Math.min(min, height);
            max = Math.max(max, height);
        }
        position.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        this.material.uniforms.minHeight.value = min;
        this.material.uniforms.maxHeight.value = max;

        const floor = min - 140;
        this.grid.position.y = floor * VERTICAL_SCALE - 6;
        const [skirt] = this.terrain.children;
        const edges = skirt.userData.edges;
        const skirtPosition = skirt.geometry.attributes.position;
        const resolution = this.config.resolution;
        const last = resolution - 1;
        for (let index = 0; index < last; index++) {
            for (let side = 0; side < 4; side++) {
                const edge = index * 4 + side;
                const first = edges[edge];
                const second = index + 1 === last ? edges[(side + 1) % 4] : edges[edge + 4];
                const vertex = edge * 6;
                const x1 = position.getX(first), y1 = position.getY(first), z1 = position.getZ(first);
                const x2 = position.getX(second), y2 = position.getY(second), z2 = position.getZ(second);
                skirtPosition.setXYZ(vertex, x1, y1, z1);
                skirtPosition.setXYZ(vertex + 1, x2, y2, z2);
                skirtPosition.setXYZ(vertex + 2, x1, y1, floor);
                skirtPosition.setXYZ(vertex + 3, x2, y2, z2);
                skirtPosition.setXYZ(vertex + 4, x2, y2, floor);
                skirtPosition.setXYZ(vertex + 5, x1, y1, floor);
            }
        }
        skirtPosition.needsUpdate = true;
        this.needsRender = true;
    }

    setMode(mode) {
        this.mode = mode;
        this.controls.enabled = mode === 'orbit';
        this.brushes.handleMouseUp();
        this.brushes.setActive(mode === 'brush');
        this.canvas.dataset.mode = mode;
        this.needsRender = true;
    }

    setGrid(visible) {
        this.grid.visible = visible;
        this.needsRender = true;
    }

    importProject(text) {
        const { config, heightData, gridVisible } = parseProject(text);
        this.replaceTerrain(config, heightData, gridVisible);
    }

    exportProject() {
        return serializeProject(this.config, this.brushes.getHeightData(), this.grid.visible);
    }

    applyErosion(settings, river = false) {
        const { resolution } = this.config;
        this.erosion.updateConfig(settings);
        this.erosion.setHeightData(this.brushes.getHeightData(), resolution);
        if (river) this.erosion.createRiverErosion(resolution * 0.2, resolution * 0.7, resolution * 0.8, resolution * 0.3);
        const heights = this.erosion.applyErosion();
        if (!heights.every(Number.isFinite)) throw new Error('Erosion produced heights outside the numeric range.');
        this.brushes.setTerrain(this.terrain, heights, resolution);
        this.refreshSurface();
    }

    exportHeightmap() {
        const image = document.createElement('canvas');
        image.width = image.height = this.config.resolution;
        const context = image.getContext('2d');
        const pixels = context.createImageData(image.width, image.height);
        const heights = this.brushes.getHeightData();
        let min = Infinity;
        let max = -Infinity;
        for (const height of heights) {
            min = Math.min(min, height);
            max = Math.max(max, height);
        }
        const scale = Number.isFinite(max - min) ? 1 : Math.max(Math.abs(min), Math.abs(max));
        const range = max / scale - min / scale;
        for (let index = 0; index < heights.length; index++) {
            const shade = range ? Math.round((heights[index] / scale - min / scale) / range * 255) : 0;
            const offset = index * 4;
            pixels.data[offset] = pixels.data[offset + 1] = pixels.data[offset + 2] = shade;
            pixels.data[offset + 3] = 255;
        }
        context.putImageData(pixels, 0, 0);
        return image.toDataURL('image/png');
    }
}
