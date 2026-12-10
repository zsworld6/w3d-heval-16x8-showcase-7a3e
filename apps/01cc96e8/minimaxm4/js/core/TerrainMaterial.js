import * as THREE from 'three';

const TERRAIN_LAYERS = ['soil', 'grass', 'rock', 'snow'];

const LAYER_COLORS = {
    soil: ['#6d4a2c', '#8a6238', '#553720'],
    grass: ['#35602a', '#4d7d35', '#2a4a22'],
    rock: ['#6a6862', '#8a877f', '#4d4b47'],
    snow: ['#f4f8fc', '#ffffff', '#dfe8f2']
};

/**
 * Height/slope driven terrain shading.
 *
 * A single `ShaderMaterial` blends soil, grass, rock and snow using the live
 * height range of the heightfield. Because the blending depends on the
 * `minHeight`/`maxHeight` uniforms, replacing the heightfield (generation,
 * sculpting, erosion or project import) immediately re-shades the mesh.
 *
 * Procedural canvas textures are created up front so the material renders on the
 * very first frame; photographic textures are streamed in from disk afterwards
 * and swapped into the uniforms when they arrive. Nothing is ever fetched from
 * the network.
 */
export class TerrainMaterial {
    /**
     * @param {object} [options]
     * @param {string} [options.texturePath] directory holding `<layer>_<kind>.jpg`
     * @param {boolean} [options.loadPhotoTextures] stream photographic textures
     */
    constructor(options = {}) {
        this.texturePath = options.texturePath ?? 'assets/textures/';
        this.loadPhotoTextures = options.loadPhotoTextures ?? true;
        // Software rasterisers pay dearly for anisotropic/trilinear filtering.
        this.lowCostFiltering = options.lowCostFiltering ?? false;
        this.textures = {};
        this.disposed = false;
        /** Called when a streamed texture replaces a procedural fallback. */
        this.onTexturesUpdated = null;

        this.createProceduralTextures();
        this.material = this.createMaterial();

        if (this.loadPhotoTextures) {
            this.loadTextures();
        }
    }

    // ---------------------------------------------------------------- textures

    /** Smooth value noise in the 0..1 range. */
    hashNoise(x, y) {
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        const xf = x - xi;
        const yf = y - yi;
        const u = xf * xf * (3 - 2 * xf);
        const v = yf * yf * (3 - 2 * yf);

        const a = this.hash2(xi, yi);
        const b = this.hash2(xi + 1, yi);
        const c = this.hash2(xi, yi + 1);
        const d = this.hash2(xi + 1, yi + 1);

        return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }

    hash2(x, y) {
        const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
        return value - Math.floor(value);
    }

    /**
     * Shared height field for one layer; the diffuse ramp and the normal map are
     * both derived from it so the fallback textures cost one noise pass each.
     */
    createHeightField(size, offset) {
        const field = new Float32Array(size * size);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const coarse = this.hashNoise(x * 0.03125 + offset, y * 0.03125 + offset * 1.7);
                const medium = this.hashNoise(x * 0.09375 + offset * 2.3, y * 0.09375 + offset * 0.9);
                field[y * size + x] = coarse * 0.62 + medium * 0.38;
            }
        }
        return field;
    }

    createProceduralTextures() {
        const size = 256;
        let offset = 3;
        for (const layer of TERRAIN_LAYERS) {
            const field = this.createHeightField(size, offset);
            this.textures[`${layer}_diffuse`] = this.createProceduralDiffuse(layer, field, size);
            this.textures[`${layer}_normal`] = this.createProceduralNormal(layer, field, size);
            offset += 19;
        }
    }

    createProceduralDiffuse(layer, field, size) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d');
        const imageData = ctx.createImageData(size, size);
        const data = imageData.data;
        const palette = LAYER_COLORS[layer].map((hex) => this.hexToRgb(hex));

        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const index = y * size + x;
                const blend = Math.max(0, Math.min(1, field[index] * 0.88 + this.hash2(x, y) * 0.12));

                const first = blend < 0.5 ? palette[2] : palette[0];
                const second = blend < 0.5 ? palette[0] : palette[1];
                const t = blend < 0.5 ? blend * 2 : (blend - 0.5) * 2;

                const pixel = index * 4;
                data[pixel] = Math.round(first.r + (second.r - first.r) * t);
                data[pixel + 1] = Math.round(first.g + (second.g - first.g) * t);
                data[pixel + 2] = Math.round(first.b + (second.b - first.b) * t);
                data[pixel + 3] = 255;
            }
        }

        ctx.putImageData(imageData, 0, 0);
        const texture = new THREE.CanvasTexture(canvas);
        this.configureTexture(texture, true);
        return texture;
    }

    createProceduralNormal(layer, field, size) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d');
        const imageData = ctx.createImageData(size, size);
        const data = imageData.data;
        const strength = (layer === 'rock' ? 2.4 : layer === 'snow' ? 0.9 : 1.6) * 6;

        for (let y = 0; y < size; y++) {
            const up = ((y + size - 1) % size) * size;
            const down = ((y + 1) % size) * size;
            for (let x = 0; x < size; x++) {
                const left = (x + size - 1) % size;
                const right = (x + 1) % size;

                const dx = (field[y * size + right] - field[y * size + left]) * strength;
                const dy = (field[down + x] - field[up + x]) * strength;
                const length = Math.sqrt(dx * dx + dy * dy + 1);

                const pixel = (y * size + x) * 4;
                data[pixel] = Math.round(((-dx / length) * 0.5 + 0.5) * 255);
                data[pixel + 1] = Math.round(((-dy / length) * 0.5 + 0.5) * 255);
                data[pixel + 2] = Math.round(((1 / length) * 0.5 + 0.5) * 255);
                data[pixel + 3] = 255;
            }
        }

        ctx.putImageData(imageData, 0, 0);
        const texture = new THREE.CanvasTexture(canvas);
        this.configureTexture(texture, false);
        return texture;
    }

    hexToRgb(hex) {
        const clean = hex.replace('#', '');
        const value = parseInt(clean, 16);
        return {
            r: (value >> 16) & 255,
            g: (value >> 8) & 255,
            b: value & 255
        };
    }

    configureTexture(texture, isColor) {
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = this.lowCostFiltering ? 1 : 4;
        if (this.lowCostFiltering) {
            texture.minFilter = THREE.LinearMipmapNearestFilter;
        }
        texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        texture.needsUpdate = true;
    }

    loadTextures() {
        const loader = new THREE.TextureLoader();

        for (const layer of TERRAIN_LAYERS) {
            for (const kind of ['diffuse', 'normal']) {
                const url = `${this.texturePath}${layer}_${kind}.jpg`;
                const key = `${layer}_${kind}`;
                const uniformName = `${layer}${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;

                loader.load(
                    url,
                    (texture) => {
                        if (this.disposed) {
                            texture.dispose();
                            return;
                        }
                        this.configureTexture(texture, kind === 'diffuse');
                        const previous = this.textures[key];
                        this.textures[key] = texture;
                        if (this.material.uniforms[uniformName]) {
                            this.material.uniforms[uniformName].value = texture;
                        }
                        if (previous && previous !== texture) previous.dispose();
                        if (typeof this.onTexturesUpdated === 'function') {
                            this.onTexturesUpdated();
                        }
                    },
                    undefined,
                    () => {
                        // Procedural fallback already in place – nothing to do.
                    }
                );
            }
        }
    }

    // ----------------------------------------------------------------- shaders

    createMaterial() {
        const vertexShader = /* glsl */ `
            varying vec2 vUv;
            varying vec3 vWorldPosition;
            varying vec3 vWorldNormal;
            varying vec3 vViewPosition;
            varying float vHeight;

            void main() {
                vUv = uv;
                vHeight = position.z;
                vWorldNormal = normalize(mat3(modelMatrix) * normal);

                vec4 worldPosition = modelMatrix * vec4(position, 1.0);
                vWorldPosition = worldPosition.xyz;

                vec4 modelViewPosition = modelViewMatrix * vec4(position, 1.0);
                vViewPosition = -modelViewPosition.xyz;

                gl_Position = projectionMatrix * modelViewPosition;
            }
        `;

        const fragmentShader = /* glsl */ `
            uniform sampler2D soilDiffuse;
            uniform sampler2D soilNormal;
            uniform sampler2D grassDiffuse;
            uniform sampler2D grassNormal;
            uniform sampler2D rockDiffuse;
            uniform sampler2D rockNormal;
            uniform sampler2D snowDiffuse;
            uniform sampler2D snowNormal;

            uniform float minHeight;
            uniform float maxHeight;
            uniform float textureScale;
            uniform float detailScale;
            uniform float normalScale;
            uniform bool enableMicroMacro;
            uniform int qualityLevel;
            uniform vec3 sunDirection;
            uniform vec3 sunColor;
            uniform vec3 skyColor;
            uniform vec3 groundColor;
            uniform vec3 fogColor;
            uniform float fogNear;
            uniform float fogFar;
            uniform vec3 soilTint;
            uniform vec3 grassTint;
            uniform vec3 rockTint;
            uniform vec3 snowTint;

            varying vec2 vUv;
            varying vec3 vWorldPosition;
            varying vec3 vWorldNormal;
            varying vec3 vViewPosition;
            varying float vHeight;

            vec3 triplanarWeights(vec3 worldNormal) {
                vec3 weights = max(abs(worldNormal) - 0.2, 0.0);
                weights = pow(weights, vec3(4.0));
                return weights / (weights.x + weights.y + weights.z + 0.00001);
            }

            vec4 sampleTriplanar(sampler2D tex, vec3 position, vec3 weights) {
                vec4 result = vec4(0.0);
                if (weights.x > 0.02) result += texture2D(tex, position.yz) * weights.x;
                if (weights.y > 0.02) result += texture2D(tex, position.xz) * weights.y;
                if (weights.z > 0.02) result += texture2D(tex, position.xy) * weights.z;
                return result;
            }

            vec2 dominantProjection(vec3 position, vec3 weights) {
                if (weights.y >= weights.x && weights.y >= weights.z) return position.xz;
                if (weights.x >= weights.z) return position.yz;
                return position.xy;
            }

            // Quality 0 blends three projections, 1+ picks the dominant axis only.
            vec4 sampleProjected(sampler2D tex, vec3 position, vec3 weights) {
                if (qualityLevel == 0) {
                    return sampleTriplanar(tex, position, weights);
                }
                return texture2D(tex, dominantProjection(position, weights));
            }

            vec4 sampleLayer(sampler2D tex, vec3 macroPosition, vec3 detailPosition, vec3 weights) {
                vec4 color = sampleProjected(tex, macroPosition, weights);
                if (enableMicroMacro && qualityLevel == 0) {
                    vec4 detail = texture2D(tex, dominantProjection(detailPosition, weights));
                    color = mix(color, detail, 0.35);
                }
                return color;
            }

            vec3 detailNormal(sampler2D normalMap, vec3 macroPosition, vec3 weights, vec3 surfaceNormal) {
                if (qualityLevel >= 2) {
                    return surfaceNormal;
                }
                vec4 packed = sampleProjected(normalMap, macroPosition, weights);
                vec3 mapped = normalize(packed.rgb * 2.0 - 1.0);
                mapped.xy *= normalScale;

                vec3 tangent = cross(surfaceNormal, vec3(0.0, 0.0, 1.0));
                if (length(tangent) < 0.1) {
                    tangent = cross(surfaceNormal, vec3(1.0, 0.0, 0.0));
                }
                tangent = normalize(tangent);
                vec3 bitangent = normalize(cross(surfaceNormal, tangent));

                return normalize(mat3(tangent, bitangent, surfaceNormal) * mapped);
            }

            void main() {
                vec3 surfaceNormal = normalize(vWorldNormal);

                // Height based material weights (re-derived whenever the heightfield changes).
                float heightRange = maxHeight - minHeight;
                float normalizedHeight = heightRange > 0.0 ? (vHeight - minHeight) / heightRange : 0.5;
                normalizedHeight = clamp(normalizedHeight, 0.0, 1.0);

                float blendRange = 0.1;
                float snowWeight = smoothstep(0.82 - blendRange, 0.82 + blendRange, normalizedHeight);
                float rockWeight = smoothstep(0.58 - blendRange, 0.58 + blendRange, normalizedHeight) * (1.0 - snowWeight);
                float grassWeight = smoothstep(0.28 - blendRange, 0.28 + blendRange, normalizedHeight) * (1.0 - snowWeight) * (1.0 - rockWeight);
                float soilWeight = smoothstep(0.08 - blendRange, 0.08 + blendRange, normalizedHeight) * (1.0 - snowWeight) * (1.0 - rockWeight) * (1.0 - grassWeight);

                float totalWeight = snowWeight + rockWeight + grassWeight + soilWeight;
                if (totalWeight > 0.0) {
                    snowWeight /= totalWeight;
                    rockWeight /= totalWeight;
                    grassWeight /= totalWeight;
                    soilWeight /= totalWeight;
                } else {
                    soilWeight = 1.0;
                }

                // Steep slopes favour rock.
                float slope = 1.0 - clamp(surfaceNormal.y, 0.0, 1.0);
                float slopeRock = smoothstep(0.32, 0.62, slope) * 0.55;
                rockWeight = rockWeight + slopeRock * (1.0 - rockWeight);
                soilWeight *= (1.0 - slopeRock);
                grassWeight *= (1.0 - slopeRock);
                snowWeight *= (1.0 - slopeRock * 0.6);

                float renormalize = snowWeight + rockWeight + grassWeight + soilWeight;
                snowWeight /= renormalize;
                rockWeight /= renormalize;
                grassWeight /= renormalize;
                soilWeight /= renormalize;

                vec3 weights = triplanarWeights(surfaceNormal);
                vec3 macroPosition = vWorldPosition * textureScale;
                vec3 detailPosition = vWorldPosition * detailScale;

                vec3 albedo = vec3(0.0);
                vec3 blendedNormal = vec3(0.0);

                if (soilWeight > 0.01) {
                    albedo += sampleLayer(soilDiffuse, macroPosition, detailPosition, weights).rgb * soilTint * soilWeight;
                    blendedNormal += detailNormal(soilNormal, macroPosition, weights, surfaceNormal) * soilWeight;
                }
                if (grassWeight > 0.01) {
                    albedo += sampleLayer(grassDiffuse, macroPosition, detailPosition, weights).rgb * grassTint * grassWeight;
                    blendedNormal += detailNormal(grassNormal, macroPosition, weights, surfaceNormal) * grassWeight;
                }
                if (rockWeight > 0.01) {
                    albedo += sampleLayer(rockDiffuse, macroPosition, detailPosition, weights).rgb * rockTint * rockWeight;
                    blendedNormal += detailNormal(rockNormal, macroPosition, weights, surfaceNormal) * rockWeight;
                }
                if (snowWeight > 0.01) {
                    albedo += sampleLayer(snowDiffuse, macroPosition, detailPosition, weights).rgb * snowTint * snowWeight;
                    blendedNormal += detailNormal(snowNormal, macroPosition, weights, surfaceNormal) * snowWeight;
                }

                vec3 shadingNormal = normalize(length(blendedNormal) > 0.0 ? blendedNormal : surfaceNormal);

                vec3 lightDirection = normalize(sunDirection);
                float diffuse = max(dot(shadingNormal, lightDirection), 0.0);
                float skyAmount = 0.5 + 0.5 * shadingNormal.y;
                vec3 ambient = mix(groundColor, skyColor, skyAmount);

                vec3 viewDirection = normalize(-vViewPosition);
                vec3 halfDirection = normalize(lightDirection + viewDirection);
                float specular = pow(max(dot(shadingNormal, halfDirection), 0.0), 48.0) * 0.12 * snowWeight;

                vec3 color = albedo * (ambient + diffuse * sunColor) + specular;

                float fogFactor = smoothstep(fogNear, fogFar, length(vViewPosition));
                color = mix(color, fogColor, fogFactor * 0.75);

                gl_FragColor = vec4(color, 1.0);
                #include <colorspace_fragment>
            }
        `;

        return new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            uniforms: {
                soilDiffuse: { value: this.textures.soil_diffuse },
                soilNormal: { value: this.textures.soil_normal },
                grassDiffuse: { value: this.textures.grass_diffuse },
                grassNormal: { value: this.textures.grass_normal },
                rockDiffuse: { value: this.textures.rock_diffuse },
                rockNormal: { value: this.textures.rock_normal },
                snowDiffuse: { value: this.textures.snow_diffuse },
                snowNormal: { value: this.textures.snow_normal },

                minHeight: { value: 0 },
                maxHeight: { value: 100 },
                textureScale: { value: 0.02 },
                detailScale: { value: 0.2 },
                normalScale: { value: 1.0 },
                enableMicroMacro: { value: true },
                qualityLevel: { value: 0 },

                sunDirection: { value: new THREE.Vector3(0.55, 0.75, 0.35).normalize() },
                sunColor: { value: new THREE.Color(1.0, 0.96, 0.88) },
                skyColor: { value: new THREE.Color(0.42, 0.5, 0.62) },
                groundColor: { value: new THREE.Color(0.2, 0.19, 0.2) },
                fogColor: { value: new THREE.Color(0.62, 0.72, 0.84) },
                fogNear: { value: 3000 },
                fogFar: { value: 16000 },

                // Per layer colour correction so the photo textures read as
                // soil, grass, rock and snow rather than as one brown mass.
                soilTint: { value: new THREE.Vector3(1.0, 0.95, 0.9) },
                grassTint: { value: new THREE.Vector3(0.78, 1.22, 0.72) },
                rockTint: { value: new THREE.Vector3(0.98, 1.0, 1.06) },
                snowTint: { value: new THREE.Vector3(1.35, 1.37, 1.42) }
            },
            side: THREE.DoubleSide
        });
    }

    // ------------------------------------------------------------------- API

    getMaterial() {
        return this.material;
    }

    /** Re-derives the height based shading for the current heightfield. */
    updateHeightRange(minHeight, maxHeight) {
        this.material.uniforms.minHeight.value = minHeight;
        this.material.uniforms.maxHeight.value = maxHeight;
    }

    /**
     * Shading detail tier: 0 = triplanar + normal maps + micro/macro detail,
     * 1 = single projection + normal maps, 2 = single projection, no normal maps.
     */
    setQualityLevel(level) {
        this.material.uniforms.qualityLevel.value = Math.max(0, Math.min(2, Math.round(level)));
    }

    getQualityLevel() {
        return this.material.uniforms.qualityLevel.value;
    }

    setMicroMacroEnabled(enabled) {
        this.material.uniforms.enableMicroMacro.value = Boolean(enabled);
    }

    isMicroMacroEnabled() {
        return this.material.uniforms.enableMicroMacro.value;
    }

    setTextureScale(scale) {
        this.material.uniforms.textureScale.value = scale;
    }

    setDetailScale(scale) {
        this.material.uniforms.detailScale.value = scale;
    }

    setNormalScale(scale) {
        this.material.uniforms.normalScale.value = scale;
    }

    setSunDirection(direction) {
        this.material.uniforms.sunDirection.value.copy(direction).normalize();
    }

    setFog(near, far, color) {
        this.material.uniforms.fogNear.value = near;
        this.material.uniforms.fogFar.value = far;
        if (color) this.material.uniforms.fogColor.value.copy(color);
    }

    dispose() {
        this.disposed = true;
        this.material.dispose();
        Object.values(this.textures).forEach((texture) => texture.dispose());
        this.textures = {};
    }
}
