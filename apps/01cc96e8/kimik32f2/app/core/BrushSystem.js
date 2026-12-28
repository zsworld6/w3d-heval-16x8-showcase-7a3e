import * as THREE from 'three';
// Mountain presets for different mountain types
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
    originalHeightData = null;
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
    // Brush state for better flatten behavior
    flattenHeight = 0;
    brushStarted = false;
    // Brush preview
    brushPreview = null;
    scene = null;
    setTerrain(terrain, heightData, resolution) {
        this.terrain = terrain;
        this.heightData = new Float64Array(heightData.length);
        for (let i = 0; i < heightData.length; i++) {
            this.heightData[i] = heightData[i];
        }
        this.originalHeightData = this.heightData.slice(); // Keep original for reference
        this.resolution = resolution;
        this.scene = terrain.parent;
        // Calculate terrain size from geometry
        const geometry = terrain.geometry;
        this.terrainSize = geometry.parameters.width;
        this.createBrushPreview();
        this.updateTerrainMesh();
    }
    createBrushPreview() {
        if (this.brushPreview) {
            this.brushPreview.parent?.remove(this.brushPreview);
            this.brushPreview.geometry.dispose();
            this.brushPreview.material.dispose();
        }
        const geometry = new THREE.RingGeometry(0, this.brushSettings.size, 32);
        // Different color for mountain mode
        const color = this.brushSettings.mode === 'mountain' ? 0x8B4513 : 0xff6600;
        const material = new THREE.MeshBasicMaterial({
            color: color,
            transparent: true,
            opacity: 0.4,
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
        this.brushSettings = { ...this.brushSettings, ...settings };
        if ((settings.size || settings.mode) && this.brushPreview) {
            this.createBrushPreview();
        }
    }
    getBrushSettings() {
        return { ...this.brushSettings };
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
        return this.heightData || new Float64Array(0);
    }
    dispose() {
        if (this.brushPreview) {
            this.brushPreview.parent?.remove(this.brushPreview);
            this.brushPreview.geometry.dispose();
            this.brushPreview.material.dispose();
            this.brushPreview = null;
        }
        this.isMouseDown = false;
        this.isActive = false;
    }
    setActive(active) {
        this.isActive = active;
        if (this.brushPreview) {
            this.brushPreview.visible = active;
        }
    }
    handleMouseDown(event, camera, canvas) {
        if (!this.isActive)
            return;
        this.isMouseDown = true;
        this.brushStarted = true;
        this.updateMousePosition(event, canvas);
        // For flatten mode, set the target height based on the center point
        if (this.brushSettings.mode === 'flatten') {
            this.setFlattenHeight(camera);
        }
        this.applyBrush(camera);
    }
    handleMouseMove(event, camera, canvas) {
        if (!this.isActive)
            return;
        this.updateMousePosition(event, canvas);
        this.updateBrushPreview(camera);
        if (this.isMouseDown) {
            this.applyBrush(camera);
        }
    }
    handleMouseUp() {
        this.isMouseDown = false;
        this.brushStarted = false;
    }
    updateMousePosition(event, canvas) {
        const rect = canvas.getBoundingClientRect();
        this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    }
    updateBrushPreview(camera) {
        if (!this.terrain || !this.brushPreview)
            return;
        this.raycaster.setFromCamera(this.mouse, camera);
        const intersects = this.raycaster.intersectObject(this.terrain);
        if (intersects.length > 0) {
            const intersect = intersects[0];
            this.brushPreview.position.copy(intersect.point);
            this.brushPreview.position.y += 0.1; // Slightly above terrain
            this.brushPreview.visible = true;
        }
        else {
            this.brushPreview.visible = false;
        }
    }
    setFlattenHeight(camera) {
        if (!this.terrain || !this.heightData)
            return;
        this.raycaster.setFromCamera(this.mouse, camera);
        const intersects = this.raycaster.intersectObject(this.terrain);
        if (intersects.length === 0)
            return;
        const intersect = intersects[0];
        const worldPosition = intersect.point;
        // Convert world position to heightmap coordinates
        const halfSize = this.terrainSize / 2;
        const hmapX = Math.floor(((worldPosition.x + halfSize) / this.terrainSize) * this.resolution);
        const hmapZ = Math.floor(((worldPosition.z + halfSize) / this.terrainSize) * this.resolution);
        // Clamp coordinates
        const clampedX = Math.max(0, Math.min(this.resolution - 1, hmapX));
        const clampedZ = Math.max(0, Math.min(this.resolution - 1, hmapZ));
        // Set flatten height to the height at the center point where the mouse clicked
        const index = clampedZ * this.resolution + clampedX;
        this.flattenHeight = this.heightData[index];
    }
    applyBrush(camera) {
        if (!this.terrain || !this.heightData)
            return;
        this.raycaster.setFromCamera(this.mouse, camera);
        const intersects = this.raycaster.intersectObject(this.terrain);
        if (intersects.length === 0)
            return;
        const intersect = intersects[0];
        const worldPosition = intersect.point;
        // Convert world position to heightmap coordinates
        const halfSize = this.terrainSize / 2;
        const hmapX = Math.floor(((worldPosition.x + halfSize) / this.terrainSize) * this.resolution);
        const hmapZ = Math.floor(((worldPosition.z + halfSize) / this.terrainSize) * this.resolution);
        // Apply brush effect
        this.modifyHeightmap(hmapX, hmapZ);
        this.updateTerrainMesh();
    }
    modifyHeightmap(centerX, centerZ) {
        if (!this.heightData)
            return;
        const brushRadius = (this.brushSettings.size / this.terrainSize) * this.resolution;
        const baseStrength = this.brushSettings.strength * 1.5; // Base strength multiplier
        for (let z = Math.max(0, centerZ - Math.ceil(brushRadius)); z < Math.min(this.resolution, centerZ + Math.ceil(brushRadius)); z++) {
            for (let x = Math.max(0, centerX - Math.ceil(brushRadius)); x < Math.min(this.resolution, centerX + Math.ceil(brushRadius)); x++) {
                const distance = Math.sqrt((x - centerX) ** 2 + (z - centerZ) ** 2);
                if (distance > brushRadius)
                    continue;
                // Improved falloff with smoother curve
                const normalizedDistance = distance / brushRadius;
                const falloff = Math.pow(1 - normalizedDistance, 2.2); // Smooth, more natural falloff
                const effectiveStrength = baseStrength * falloff;
                const index = z * this.resolution + x;
                const currentHeight = this.heightData[index];
                switch (this.brushSettings.mode) {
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
                        // Move towards the flatten height with improved interpolation
                        const heightDiff = this.flattenHeight - currentHeight;
                        this.heightData[index] = currentHeight + heightDiff * effectiveStrength * 0.4;
                        break;
                    case 'mountain':
                        if (this.brushSettings.mountainPreset) {
                            const mountainHeight = this.generateMountainHeight(x, z, centerX, centerZ, distance, brushRadius);
                            // Gentle mountain building with proper scaling
                            if (mountainHeight > 0.1) { // Only apply if meaningful height
                                const blendFactor = effectiveStrength * 0.4; // Reduced blend factor
                                const newHeight = currentHeight + mountainHeight * blendFactor;
                                // Smooth blending - allow small decreases for natural terrain flow
                                const heightDifference = newHeight - currentHeight;
                                if (heightDifference > -2) { // Prevent major lowering, allow minor adjustments
                                    this.heightData[index] = newHeight;
                                }
                                else {
                                    this.heightData[index] = currentHeight; // Keep original if too much lowering
                                }
                            }
                        }
                        break;
                }
                // Clamp height values to reasonable bounds - greatly increased range
                this.heightData[index] = Math.max(-2000, Math.min(5000, this.heightData[index]));
            }
        }
    }
    generateMountainHeight(x, z, centerX, centerZ, distance, brushRadius) {
        if (!this.brushSettings.mountainPreset)
            return 0;
        const preset = this.brushSettings.mountainPreset;
        const normalizedDistance = distance / brushRadius;
        // Convert to world coordinates for consistent noise
        const worldX = (x / this.resolution) * 2.0 - 1.0;
        const worldZ = (z / this.resolution) * 2.0 - 1.0;
        // Base mountain height using multiple noise layers
        let mountainHeight = 0;
        let amplitude = preset.strength * 60;
        let frequency = preset.frequency;
        for (let i = 0; i < preset.octaves; i++) {
            // Use proper sine/cosine noise for mountain generation
            const nx = worldX * frequency * 10;
            const nz = worldZ * frequency * 10;
            let noise = 0;
            if (preset.type === 'alpine') {
                // Sharp alpine ridges
                const ridge1 = Math.abs(Math.sin(nx) * Math.cos(nz * 0.7));
                const ridge2 = Math.abs(Math.cos(nx * 1.3) * Math.sin(nz * 1.1));
                noise = Math.pow(1.0 - (ridge1 + ridge2) * 0.5, preset.ridgeSharpness);
            }
            else {
                // Desert mesa formations
                const base = Math.sin(nx) * Math.cos(nz) + Math.cos(nx * 0.7) * Math.sin(nz * 1.2);
                noise = Math.abs(base);
            }
            mountainHeight += noise * amplitude;
            amplitude *= preset.persistence;
            frequency *= 2.0;
        }
        // Apply smooth distance falloff
        const falloff = Math.pow(1.0 - Math.min(1.0, normalizedDistance), 2.0);
        return mountainHeight * falloff;
    }
    getSmoothedHeight(x, z) {
        if (!this.heightData)
            return 0;
        let totalHeight = 0;
        let totalWeight = 0;
        // Sample a 5x5 neighborhood with gaussian-like weighting
        for (let dz = -2; dz <= 2; dz++) {
            for (let dx = -2; dx <= 2; dx++) {
                const nx = x + dx;
                const nz = z + dz;
                if (nx >= 0 && nx < this.resolution && nz >= 0 && nz < this.resolution) {
                    const distance = Math.sqrt(dx * dx + dz * dz);
                    const weight = Math.exp(-distance * distance * 0.3); // Gaussian-like weight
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
    updateTerrainMesh() {
        if (!this.terrain || !this.heightData)
            return;
        const geometry = this.terrain.geometry;
        const positionAttribute = geometry.attributes.position;
        const vertices = positionAttribute.array;
        // Update vertex heights (Z coordinate before rotation)
        for (let i = 0; i < this.heightData.length && i * 3 + 2 < vertices.length; i++) {
            vertices[i * 3 + 2] = this.heightData[i];
        }
        positionAttribute.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        // Update material height range for texture splatting
        if (this.terrain.material && 'uniforms' in this.terrain.material) {
            let minHeight = Infinity;
            let maxHeight = -Infinity;
            for (let i = 0; i < this.heightData.length; i++) {
                const value = this.heightData[i];
                if (value < minHeight)
                    minHeight = value;
                if (value > maxHeight)
                    maxHeight = value;
            }
            const material = this.terrain.material;
            if (material.uniforms.minHeight && material.uniforms.maxHeight) {
                material.uniforms.minHeight.value = minHeight;
                material.uniforms.maxHeight.value = maxHeight;
            }
        }
    }
    updateTerrainColors() {
        if (!this.terrain || !this.heightData)
            return;
        const geometry = this.terrain.geometry;
        if (!geometry.attributes.color)
            return;
        // Update vertex colors based on new heights
        const colors = geometry.attributes.color.array;
        const minHeight = Math.min(...this.heightData);
        const maxHeight = Math.max(...this.heightData);
        for (let i = 0; i < this.heightData.length; i++) {
            const normalizedHeight = maxHeight > minHeight ?
                (this.heightData[i] - minHeight) / (maxHeight - minHeight) : 0.5;
            const color = this.calculateTerrainColor(normalizedHeight, this.heightData[i]);
            colors[i * 3] = color.r; // R
            colors[i * 3 + 1] = color.g; // G
            colors[i * 3 + 2] = color.b; // B
        }
        geometry.attributes.color.needsUpdate = true;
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
    update(camera) {
        // Update brush preview if active but not brushing
        if (this.isActive && !this.isMouseDown) {
            this.updateBrushPreview(camera);
        }
    }
}
