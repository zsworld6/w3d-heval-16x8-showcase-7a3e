import * as THREE from 'three';
export const MOUNTAIN_PRESETS = {
    alaskan: {
        name: 'Alaskan/Everest',
        size: 250,
        strength: 0.8,
        octaves: 8,
        persistence: 0.6,
        frequency: 0.004,
        ridgeSharpness: 2.4,
        type: 'alpine'
    },
    desert: {
        name: 'Nevada/New Mexico',
        size: 200,
        strength: 0.6,
        octaves: 6,
        persistence: 0.5,
        frequency: 0.006,
        ridgeSharpness: 1.8,
        type: 'desert'
    }
};
export class BrushSystem {
    terrain = null;
    heightData = null;
    resolution = 0;
    terrainSize = 1000;
    brushSettings = {
        size: 10,
        strength: 0.5,
        mode: 'raise'
    };
    raycaster = new THREE.Raycaster();
    mouse = new THREE.Vector2();
    isMouseDown = false;
    isActive = false;
    flattenHeight = 0;
    brushPreview = null;
    scene = null;
    setTerrain(terrain, heightData, resolution) {
        this.handleMouseUp();
        this.terrain = terrain;
        this.heightData = heightData;
        this.resolution = resolution;
        this.scene = terrain.parent;
        const geometry = terrain.geometry;
        this.terrainSize = geometry.parameters.width;
        this.createBrushPreview();
    }
    createBrushPreview() {
        if (this.brushPreview) {
            this.scene?.remove(this.brushPreview);
            this.brushPreview.geometry.dispose();
            this.brushPreview.material.dispose();
        }
        const geometry = new THREE.RingGeometry(this.brushSettings.size * 0.90, this.brushSettings.size, 48);
        const color = this.brushSettings.mode === 'mountain' ? 0xeac39a : 0xd8efa3;
        const material = new THREE.MeshBasicMaterial({
            color: color,
            transparent: true,
            opacity: 0.8,
            side: THREE.DoubleSide
        });
        this.brushPreview = new THREE.Mesh(geometry, material);
        this.brushPreview.rotation.x = -Math.PI / 2;
        this.brushPreview.visible = false;
        if (this.scene) {
            this.scene.add(this.brushPreview);
        }
    }
    setBrushSettings(settings) {
        this.brushSettings = {
            ...this.brushSettings,
            ...settings
        };
        if ((settings.size || settings.mode) && this.brushPreview) {
            this.createBrushPreview();
        }
    }
    getBrushSettings() {
        return {
            ...this.brushSettings
        };
    }
    applyMountainPreset(presetKey) {
        const preset = MOUNTAIN_PRESETS[presetKey];
        if (preset) {
            this.setBrushSettings({
                mode: 'mountain',
                size: preset.size,
                strength: preset.strength,
                mountainPreset: preset
            });
        }
    }
    getHeightData() {
        return this.heightData || new Float32Array(0);
    }
    setActive(active) {
        this.isActive = active;
        if (this.brushPreview) {
            this.brushPreview.visible = false;
        }
    }
    handleMouseDown(event, camera, canvas) {
        if (!this.isActive) return;
        this.isMouseDown = true;
        this.updateMousePosition(event, canvas);
        if (this.brushSettings.mode === 'flatten') {
            this.setFlattenHeight(camera);
        }
        this.applyBrush(camera);
    }
    handleMouseMove(event, camera, canvas) {
        if (!this.isActive) return;
        this.updateMousePosition(event, canvas);
        this.updateBrushPreview(camera);
        if (this.isMouseDown) {
            this.applyBrush(camera);
        }
    }
    handleMouseUp() {
        this.isMouseDown = false;
    }
    updateMousePosition(event, canvas) {
        const rect = canvas.getBoundingClientRect();
        this.mouse.x = (event.clientX - rect.left) / rect.width * 2 - 1;
        this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    }
    updateBrushPreview(camera) {
        if (!this.terrain || !this.brushPreview) return;
        this.raycaster.setFromCamera(this.mouse, camera);
        const intersects = this.raycaster.intersectObject(this.terrain, false);
        if (intersects.length > 0) {
            const intersect = intersects[0];
            this.brushPreview.position.copy(intersect.point);
            this.brushPreview.position.y += 4;
            this.brushPreview.visible = true;
        } else {
            this.brushPreview.visible = false;
        }
    }
    setFlattenHeight(camera) {
        if (!this.terrain || !this.heightData) return;
        this.raycaster.setFromCamera(this.mouse, camera);
        const intersects = this.raycaster.intersectObject(this.terrain, false);
        if (intersects.length === 0) return;
        const intersect = intersects[0];
        const worldPosition = intersect.point;
        const halfSize = this.terrainSize / 2;
        const hmapX = Math.floor((worldPosition.x + halfSize) / this.terrainSize * this.resolution);
        const hmapZ = Math.floor((worldPosition.z + halfSize) / this.terrainSize * this.resolution);
        const clampedX = Math.max(0, Math.min(this.resolution - 1, hmapX));
        const clampedZ = Math.max(0, Math.min(this.resolution - 1, hmapZ));
        const index = clampedZ * this.resolution + clampedX;
        this.flattenHeight = this.heightData[index];
    }
    applyBrush(camera) {
        if (!this.terrain || !this.heightData) return;
        this.raycaster.setFromCamera(this.mouse, camera);
        const intersects = this.raycaster.intersectObject(this.terrain, false);
        if (intersects.length === 0) return;
        const intersect = intersects[0];
        const worldPosition = intersect.point;
        const halfSize = this.terrainSize / 2;
        const hmapX = Math.round((worldPosition.x + halfSize) / this.terrainSize * (this.resolution - 1));
        const hmapZ = Math.round((worldPosition.z + halfSize) / this.terrainSize * (this.resolution - 1));
        this.modifyHeightmap(hmapX, hmapZ);
        this.onTerrainChange?.();
    }
    modifyHeightmap(centerX, centerZ) {
        if (!this.heightData) return;
        const brushRadius = this.brushSettings.size / this.terrainSize * this.resolution;
        const baseStrength = this.brushSettings.strength * 1.5;
        for(let z = Math.max(0, centerZ - Math.ceil(brushRadius)); z < Math.min(this.resolution, centerZ + Math.ceil(brushRadius)); z++){
            for(let x = Math.max(0, centerX - Math.ceil(brushRadius)); x < Math.min(this.resolution, centerX + Math.ceil(brushRadius)); x++){
                const distance = Math.sqrt((x - centerX) ** 2 + (z - centerZ) ** 2);
                if (distance >= brushRadius) continue;
                const normalizedDistance = distance / brushRadius;
                const falloff = Math.pow(1 - normalizedDistance, 2.2);
                const effectiveStrength = baseStrength * falloff;
                const index = z * this.resolution + x;
                const currentHeight = this.heightData[index];
                switch(this.brushSettings.mode){
                    case 'raise':
                        this.heightData[index] = currentHeight + effectiveStrength;
                        break;
                    case 'lower':
                        this.heightData[index] = currentHeight - effectiveStrength;
                        break;
                    case 'smooth':
                        const smoothedHeight = this.getSmoothedHeight(x, z);
                        this.heightData[index] = this.lerp(currentHeight, smoothedHeight, effectiveStrength * 0.3);
                        break;
                    case 'flatten':
                        const heightDiff = this.flattenHeight - currentHeight;
                        this.heightData[index] = currentHeight + heightDiff * effectiveStrength * 0.4;
                        break;
                    case 'mountain':
                        if (this.brushSettings.mountainPreset) {
                            const mountainHeight = this.generateMountainHeight(x, z, centerX, centerZ, distance, brushRadius);
                            if (mountainHeight > 0.1) {
                                const blendFactor = effectiveStrength * 0.4;
                                const newHeight = currentHeight + mountainHeight * blendFactor;
                                const heightDifference = newHeight - currentHeight;
                                if (heightDifference > -2) {
                                    this.heightData[index] = newHeight;
                                } else {
                                    this.heightData[index] = currentHeight;
                                }
                            }
                        }
                        break;
                }
                if (!Number.isFinite(this.heightData[index])) this.heightData[index] = currentHeight;
            }
        }
    }
    generateMountainHeight(x, z, centerX, centerZ, distance, brushRadius) {
        if (!this.brushSettings.mountainPreset) return 0;
        const preset = this.brushSettings.mountainPreset;
        const normalizedDistance = distance / brushRadius;
        const worldX = x / this.resolution * 2.0 - 1.0;
        const worldZ = z / this.resolution * 2.0 - 1.0;
        let mountainHeight = 0;
        let amplitude = preset.strength * 60;
        let frequency = preset.frequency;
        for(let i = 0; i < preset.octaves; i++){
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
        for(let dz = -2; dz <= 2; dz++){
            for(let dx = -2; dx <= 2; dx++){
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
}
