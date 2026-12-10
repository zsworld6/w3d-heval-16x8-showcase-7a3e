import * as THREE from 'three';

/**
 * Large, specialised brushes used by the "Mountain Presets" buttons.
 * Sizes are expressed in metres, the same unit as the terrain mesh.
 */
export const MOUNTAIN_PRESETS = Object.freeze({
    alaskan: Object.freeze({
        name: 'Alaskan/Everest',
        size: 250,
        strength: 0.8,
        octaves: 8,
        persistence: 0.6,
        frequency: 0.004,
        ridgeSharpness: 2.4,
        type: 'alpine'
    }),
    desert: Object.freeze({
        name: 'Nevada/New Mexico',
        size: 200,
        strength: 0.6,
        octaves: 6,
        persistence: 0.5,
        frequency: 0.006,
        ridgeSharpness: 1.8,
        type: 'desert'
    })
});

const MIN_HEIGHT = -2000;
const MAX_HEIGHT = 5000;

/**
 * Interactive sculpting for a single terrain mesh.
 *
 * The brush system owns the authoritative heightfield: it keeps a `Float32Array`
 * copy of the heights that is written straight into the mesh vertices after every
 * stroke. Terrain generation, erosion and project import all hand a fresh array to
 * {@link BrushSystem#setTerrain}, so strokes always edit whatever terrain is live.
 */
export class BrushSystem {
    constructor() {
        this.terrain = null;
        this.heightData = null;
        this.resolution = 0;
        this.terrainSize = 1000;
        this.heightScale = 1;

        this.brushSettings = {
            size: 150,
            strength: 0.8,
            mode: 'raise',
            mountainPreset: undefined
        };

        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
        this.isPointerDown = false;
        this.isActive = false;

        this.flattenHeight = 0;

        this.brushPreview = null;
        this.scene = null;

        this.onHeightsChanged = null;
        this.onPreviewChanged = null;
        this.previewDirty = true;
        this.lastCameraMatrix = new Float32Array(16);
    }

    /**
     * Binds the brush to a terrain mesh and its heightfield.
     *
     * @param {THREE.Mesh} terrain mesh whose geometry stores heights in local Z
     * @param {Float32Array} heightData heights to sculpt (copied)
     * @param {number} resolution vertices per side
     */
    setTerrain(terrain, heightData, resolution) {
        this.terrain = terrain;
        this.heightData = heightData.slice();
        this.resolution = resolution;
        this.scene = terrain.parent;

        const geometry = terrain.geometry;
        if (geometry.parameters && typeof geometry.parameters.width === 'number') {
            this.terrainSize = geometry.parameters.width;
        } else {
            geometry.computeBoundingBox();
            this.terrainSize = geometry.boundingBox.max.x - geometry.boundingBox.min.x;
        }

        const range = this.computeHeightRange(this.heightData);
        // Brush deltas are authored for a ~50 unit relief; scale them to the live
        // terrain so strokes stay visible on tall imported or generated terrains.
        this.heightScale = Math.min(200, Math.max(1, range / 50));

        this.createBrushPreview();
        this.previewDirty = true;
    }

    /** @returns {number} difference between the highest and lowest height */
    computeHeightRange(heights) {
        if (!heights || heights.length === 0) return 0;
        let min = Infinity;
        let max = -Infinity;
        for (let i = 0; i < heights.length; i++) {
            const value = heights[i];
            if (value < min) min = value;
            if (value > max) max = value;
        }
        return max - min;
    }

    createBrushPreview() {
        if (this.brushPreview) {
            this.scene?.remove(this.brushPreview);
            this.brushPreview.geometry.dispose();
            this.brushPreview.material.dispose();
            this.brushPreview = null;
        }

        const geometry = new THREE.RingGeometry(0, Math.max(1, this.brushSettings.size), 48);
        const color = this.brushSettings.mode === 'mountain' ? 0x8b4513 : 0xff7a1a;
        const material = new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.45,
            side: THREE.DoubleSide,
            depthTest: false
        });

        this.brushPreview = new THREE.Mesh(geometry, material);
        this.brushPreview.rotation.x = -Math.PI / 2;
        this.brushPreview.visible = this.isActive;
        this.brushPreview.renderOrder = 10;
        this.brushPreview.userData.role = 'brush-preview';

        if (this.scene) {
            this.scene.add(this.brushPreview);
        }
    }

    setBrushSettings(settings) {
        const previousSize = this.brushSettings.size;
        const previousMode = this.brushSettings.mode;
        this.brushSettings = { ...this.brushSettings, ...settings };

        if ((settings.size !== undefined && settings.size !== previousSize) ||
            (settings.mode !== undefined && settings.mode !== previousMode)) {
            this.createBrushPreview();
            this.previewDirty = true;
        }
    }

    getBrushSettings() {
        return { ...this.brushSettings };
    }

    applyMountainPreset(presetKey) {
        const preset = MOUNTAIN_PRESETS[presetKey];
        if (!preset) return false;
        this.setBrushSettings({
            mode: 'mountain',
            size: preset.size,
            strength: preset.strength,
            mountainPreset: preset
        });
        return true;
    }

    /** Live heightfield (not a copy) – callers must not mutate it. */
    getHeightData() {
        return this.heightData || new Float32Array(0);
    }

    /** Defensive copy of the live heightfield. */
    getHeightsCopy() {
        return this.heightData ? this.heightData.slice() : new Float32Array(0);
    }

    getResolution() {
        return this.resolution;
    }

    getTerrainSize() {
        return this.terrainSize;
    }

    setActive(active) {
        this.isActive = active;
        this.previewDirty = true;
        if (this.brushPreview) {
            this.brushPreview.visible = active;
        }
        if (!active) {
            this.isPointerDown = false;
        }
    }

    handlePointerDown(event, camera, canvas) {
        if (!this.isActive) return;
        this.isPointerDown = true;
        this.updatePointerPosition(event, canvas);

        if (this.brushSettings.mode === 'flatten') {
            this.setFlattenHeight(camera);
        }

        this.applyBrush(camera);
    }

    handlePointerMove(event, camera, canvas) {
        if (!this.isActive) return;
        this.updatePointerPosition(event, canvas);
        this.updateBrushPreview(camera);

        if (this.isPointerDown) {
            this.applyBrush(camera);
        }
    }

    handlePointerUp() {
        this.isPointerDown = false;
    }

    updatePointerPosition(event, canvas) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        this.previewDirty = true;
    }

    updateBrushPreview(camera) {
        if (!this.terrain || !this.brushPreview) return;

        this.raycaster.setFromCamera(this.mouse, camera);
        const intersects = this.raycaster.intersectObject(this.terrain, false);

        if (intersects.length > 0) {
            this.brushPreview.position.copy(intersects[0].point);
            this.brushPreview.position.y += 0.5;
            this.brushPreview.visible = true;
        } else {
            this.brushPreview.visible = false;
        }

        if (typeof this.onPreviewChanged === 'function') {
            this.onPreviewChanged();
        }
    }

    setFlattenHeight(camera) {
        if (!this.terrain || !this.heightData) return;

        const hit = this.raycastTerrain(camera);
        if (!hit) return;

        const { hmapX, hmapZ } = this.worldToHeightmap(hit);
        const clampedX = Math.max(0, Math.min(this.resolution - 1, hmapX));
        const clampedZ = Math.max(0, Math.min(this.resolution - 1, hmapZ));
        this.flattenHeight = this.heightData[clampedZ * this.resolution + clampedX];
    }

    raycastTerrain(camera) {
        this.raycaster.setFromCamera(this.mouse, camera);
        const intersects = this.raycaster.intersectObject(this.terrain, false);
        return intersects.length > 0 ? intersects[0].point : null;
    }

    worldToHeightmap(worldPosition) {
        const halfSize = this.terrainSize / 2;
        const hmapX = Math.floor(((worldPosition.x + halfSize) / this.terrainSize) * this.resolution);
        const hmapZ = Math.floor(((worldPosition.z + halfSize) / this.terrainSize) * this.resolution);
        return { hmapX, hmapZ };
    }

    applyBrush(camera) {
        if (!this.terrain || !this.heightData) return;

        const hit = this.raycastTerrain(camera);
        if (!hit) return;

        const { hmapX, hmapZ } = this.worldToHeightmap(hit);
        this.modifyHeightmap(hmapX, hmapZ);
        this.updateTerrainMesh();
    }

    modifyHeightmap(centerX, centerZ) {
        if (!this.heightData) return;

        const brushRadius = Math.max(0.5, (this.brushSettings.size / this.terrainSize) * this.resolution);
        const baseStrength = this.brushSettings.strength * 1.5;

        const minZ = Math.max(0, Math.floor(centerZ - brushRadius));
        const maxZ = Math.min(this.resolution - 1, Math.ceil(centerZ + brushRadius));
        const minX = Math.max(0, Math.floor(centerX - brushRadius));
        const maxX = Math.min(this.resolution - 1, Math.ceil(centerX + brushRadius));

        for (let z = minZ; z <= maxZ; z++) {
            for (let x = minX; x <= maxX; x++) {
                const distance = Math.sqrt((x - centerX) ** 2 + (z - centerZ) ** 2);
                if (distance > brushRadius) continue;

                const normalizedDistance = distance / brushRadius;
                const falloff = Math.pow(1 - normalizedDistance, 2.2);
                const effectiveStrength = baseStrength * falloff;

                const index = z * this.resolution + x;
                const currentHeight = this.heightData[index];

                switch (this.brushSettings.mode) {
                    case 'raise':
                        this.heightData[index] = currentHeight + effectiveStrength * this.heightScale;
                        break;

                    case 'lower':
                        this.heightData[index] = currentHeight - effectiveStrength * this.heightScale;
                        break;

                    case 'smooth': {
                        const smoothedHeight = this.getSmoothedHeight(x, z);
                        this.heightData[index] = this.lerp(currentHeight, smoothedHeight, effectiveStrength * 0.3);
                        break;
                    }

                    case 'flatten': {
                        const heightDiff = this.flattenHeight - currentHeight;
                        this.heightData[index] = currentHeight + heightDiff * Math.min(1, effectiveStrength * 0.4);
                        break;
                    }

                    case 'mountain': {
                        if (!this.brushSettings.mountainPreset) break;
                        const mountainHeight = this.generateMountainHeight(x, z, centerX, centerZ, distance, brushRadius);
                        if (mountainHeight > 0.1) {
                            const blendFactor = effectiveStrength * 0.4;
                            const newHeight = currentHeight + mountainHeight * blendFactor;
                            // Allow small decreases for natural flow, never major lowering.
                            this.heightData[index] = newHeight - currentHeight > -2 ? newHeight : currentHeight;
                        }
                        break;
                    }

                    default:
                        break;
                }

                this.heightData[index] = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, this.heightData[index]));
            }
        }
    }

    generateMountainHeight(x, z, centerX, centerZ, distance, brushRadius) {
        const preset = this.brushSettings.mountainPreset;
        if (!preset) return 0;

        const normalizedDistance = distance / brushRadius;
        const worldX = (x / this.resolution) * 2.0 - 1.0;
        const worldZ = (z / this.resolution) * 2.0 - 1.0;

        let mountainHeight = 0;
        let amplitude = preset.strength * 60 * (this.heightScale / 4);
        let frequency = preset.frequency;

        for (let i = 0; i < preset.octaves; i++) {
            const nx = worldX * frequency * 10;
            const nz = worldZ * frequency * 10;

            let noise = 0;
            if (preset.type === 'alpine') {
                const ridge1 = Math.abs(Math.sin(nx) * Math.cos(nz * 0.7));
                const ridge2 = Math.abs(Math.cos(nx * 1.3) * Math.sin(nz * 1.1));
                noise = Math.pow(1.0 - (ridge1 + ridge2) * 0.5, preset.ridgeSharpness);
            } else {
                const base = Math.sin(nx) * Math.cos(nz) + Math.cos(nx * 0.7) * Math.sin(nz * 1.2);
                noise = Math.abs(base);
            }

            mountainHeight += noise * amplitude;
            amplitude *= preset.persistence;
            frequency *= 2.0;
        }

        const falloff = Math.pow(1.0 - Math.min(1.0, normalizedDistance), 2.0);
        return mountainHeight * falloff;
    }

    getSmoothedHeight(x, z) {
        if (!this.heightData) return 0;

        let totalHeight = 0;
        let totalWeight = 0;

        for (let dz = -2; dz <= 2; dz++) {
            for (let dx = -2; dx <= 2; dx++) {
                const nx = x + dx;
                const nz = z + dz;

                if (nx >= 0 && nx < this.resolution && nz >= 0 && nz < this.resolution) {
                    const distance = Math.sqrt(dx * dx + dz * dz);
                    const weight = Math.exp(-distance * distance * 0.3);
                    totalHeight += this.heightData[nz * this.resolution + nx] * weight;
                    totalWeight += weight;
                }
            }
        }

        return totalWeight > 0 ? totalHeight / totalWeight : this.heightData[z * this.resolution + x];
    }

    lerp(a, b, t) {
        return a + (b - a) * Math.max(0, Math.min(1, t));
    }

    /** Writes the live heightfield back into the mesh and refreshes normals/shading. */
    updateTerrainMesh() {
        if (!this.terrain || !this.heightData) return;

        const geometry = this.terrain.geometry;
        const position = geometry.attributes.position;
        const vertices = position.array;

        let minHeight = Infinity;
        let maxHeight = -Infinity;

        for (let i = 0; i < this.heightData.length; i++) {
            const height = this.heightData[i];
            vertices[i * 3 + 2] = height;
            if (height < minHeight) minHeight = height;
            if (height > maxHeight) maxHeight = height;
        }

        position.needsUpdate = true;
        geometry.computeVertexNormals();

        const material = this.terrain.material;
        if (material && material.uniforms && material.uniforms.minHeight && material.uniforms.maxHeight) {
            material.uniforms.minHeight.value = minHeight;
            material.uniforms.maxHeight.value = maxHeight;
        }

        if (typeof this.onHeightsChanged === 'function') {
            this.onHeightsChanged(this.heightData, minHeight, maxHeight);
        }
    }

    /**
     * Called every frame; only re-raycasts when something actually changed.
     *
     * @returns {boolean} true when the brush preview was moved
     */
    update(camera) {
        if (!this.isActive || this.isPointerDown) return false;
        if (!this.previewDirty && !this.cameraMoved(camera)) return false;
        this.previewDirty = false;
        this.storeCameraMatrix(camera);
        this.updateBrushPreview(camera);
        return true;
    }

    cameraMoved(camera) {
        const elements = camera.matrixWorld.elements;
        for (let i = 0; i < 16; i++) {
            if (this.lastCameraMatrix[i] !== elements[i]) return true;
        }
        return false;
    }

    storeCameraMatrix(camera) {
        this.lastCameraMatrix.set(camera.matrixWorld.elements);
    }

    dispose() {
        if (this.brushPreview) {
            this.scene?.remove(this.brushPreview);
            this.brushPreview.geometry.dispose();
            this.brushPreview.material.dispose();
            this.brushPreview = null;
        }
        this.terrain = null;
        this.heightData = null;
        this.onHeightsChanged = null;
        this.onPreviewChanged = null;
    }
}
