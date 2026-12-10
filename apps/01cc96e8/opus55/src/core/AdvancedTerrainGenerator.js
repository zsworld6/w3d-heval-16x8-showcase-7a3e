import { AdvancedNoiseSystem, NoiseType } from './AdvancedNoiseSystem.js';
export var TerrainType = /*#__PURE__*/ function(TerrainType) {
    TerrainType["CONTINENTAL"] = "continental";
    TerrainType["ISLAND_CHAIN"] = "island_chain";
    TerrainType["MOUNTAIN_RANGE"] = "mountain_range";
    TerrainType["VALLEY_SYSTEM"] = "valley_system";
    TerrainType["PLATEAU"] = "plateau";
    TerrainType["COASTAL"] = "coastal";
    TerrainType["DESERT"] = "desert";
    TerrainType["VOLCANIC"] = "volcanic";
    TerrainType["GLACIER"] = "glacier";
    TerrainType["CANYON"] = "canyon";
    return TerrainType;
}({});
export class AdvancedTerrainGenerator {
    noiseSystem;
    config;
    constructor(config){
        this.config = this.getDefaultConfig();
        this.noiseSystem = new AdvancedNoiseSystem(this.config.seed);
        if (config) {
            this.updateConfig(config);
        }
    }
    getDefaultConfig() {
        return {
            size: 5,
            resolution: 512,
            seed: Date.now(),
            geologicalComplexity: 1.0,
            domainWarping: 0.5,
            reliefAmplitude: 2.0,
            featureScale: 1.5,
            heightScale: 1.0,
            mountainIntensity: 0.8,
            valleyDepth: 0.5,
            noiseScale: 0.02,
            amplitude: 50,
            octaves: 4,
            continentalShelf: {
                enabled: false,
                depth: -200,
                falloff: 0.3
            },
            mountainRanges: {
                enabled: true,
                count: 3,
                ridgeStrength: 0.8,
                peakHeight: 300
            },
            valleys: {
                enabled: true,
                depth: 50,
                width: 0.1,
                networkDensity: 0.5
            },
            plateaus: {
                enabled: true,
                height: 100,
                edgeSharpness: 2.0
            },
            coastalFeatures: {
                enabled: true,
                beachWidth: 0.05,
                cliffHeight: 20
            },
            climate: {
                aridZones: true,
                temperateZones: true,
                alpineZones: true
            },
            layers: []
        };
    }
    generateTerrain(type = "continental") {
        const { resolution } = this.config;
        const heightData = new Float32Array(resolution * resolution);
        const geologicalComplexity = this.config.geologicalComplexity ?? (this.config.mountainIntensity || 0.8);
        const domainWarping = this.config.domainWarping ?? 0.5;
        const reliefAmplitude = this.config.reliefAmplitude ?? (this.config.heightScale || 1.0);
        const featureScale = this.config.featureScale ?? 1.5;
        const layers = this.getTerrainTypeLayers(type, geologicalComplexity, featureScale);
        const adjustedConfig = {
            ...this.config
        };
        adjustedConfig.mountainRanges.ridgeStrength = geologicalComplexity * 0.8;
        adjustedConfig.mountainRanges.peakHeight *= reliefAmplitude * 0.5;
        adjustedConfig.valleys.depth *= (this.config.valleyDepth || 0.5) * reliefAmplitude * 0.3;
        adjustedConfig.valleys.networkDensity = geologicalComplexity * 0.6;
        adjustedConfig.plateaus.height *= reliefAmplitude * 0.4;
        for(let y = 0; y < resolution; y++){
            for(let x = 0; x < resolution; x++){
                const index = y * resolution + x;
                const nx = x / (resolution - 1) * 2 - 1;
                const ny = y / (resolution - 1) * 2 - 1;
                const warpStrength = domainWarping * 0.6;
                const warpScale = 0.3 + featureScale * 0.4;
                const warpX = this.noiseSystem.perlin(nx * warpScale + 100, ny * warpScale + 200) * warpStrength;
                const warpY = this.noiseSystem.perlin(nx * warpScale + 300, ny * warpScale + 400) * warpStrength;
                let warpedX = nx + warpX;
                let warpedY = ny + warpY;
                if (domainWarping > 0.7) {
                    const secondaryWarp = (domainWarping - 0.7) * 0.3;
                    const secondaryScale = warpScale * 2;
                    warpedX += this.noiseSystem.perlin(warpedX * secondaryScale + 500, warpedY * secondaryScale + 600) * secondaryWarp;
                    warpedY += this.noiseSystem.perlin(warpedX * secondaryScale + 700, warpedY * secondaryScale + 800) * secondaryWarp;
                }
                let height = this.noiseSystem.multiScaleNoise(warpedX, warpedY, layers);
                if (adjustedConfig.mountainRanges.enabled) {
                    height += this.generateMountainRanges(warpedX, warpedY, featureScale) * geologicalComplexity;
                }
                if (adjustedConfig.valleys.enabled) {
                    height = this.carveValleys(warpedX, warpedY, height, geologicalComplexity * 0.7, featureScale);
                }
                if (adjustedConfig.plateaus.enabled) {
                    height = this.addPlateaus(warpedX, warpedY, height, featureScale);
                }
                if (adjustedConfig.coastalFeatures.enabled) {
                    height = this.addCoastalFeatures(warpedX, warpedY, height, featureScale);
                }
                for (const layer of adjustedConfig.layers){
                    height = this.applyLayer(warpedX, warpedY, height, layer);
                }
                const microDetailFreq = 6 + featureScale * 4;
                const microDetailAmp = (1 + geologicalComplexity) * featureScale * 0.8;
                const microDetail = this.noiseSystem.perlin(warpedX * microDetailFreq, warpedY * microDetailFreq) * microDetailAmp;
                height += microDetail;
                height *= reliefAmplitude;
                heightData[index] = height;
            }
        }
        return this.postProcess(heightData);
    }
    getTerrainTypeLayers(type, geologicalComplexity, featureScale) {
        const baseConfig = {
            octaves: Math.round(6 + geologicalComplexity * 2),
            frequency: 0.8 / featureScale,
            amplitude: 1.0,
            persistence: 0.4 + geologicalComplexity * 0.2,
            lacunarity: 2.0,
            seed: this.config.seed,
            offset: {
                x: 0,
                y: 0
            }
        };
        const fbmConfig = {
            ...baseConfig,
            warpStrength: 0.2 + geologicalComplexity * 0.2,
            warpFrequency: 0.5 / featureScale,
            turbulence: false
        };
        const ridgedConfig = {
            ...baseConfig,
            ridgeOffset: 1.0,
            gain: 1.5 + geologicalComplexity * 0.8,
            threshold: 0.0
        };
        const amplitudeScale = 1.0 + geologicalComplexity * 0.5;
        switch(type){
            case "continental":
                return [
                    {
                        type: NoiseType.FBM,
                        config: {
                            ...fbmConfig,
                            frequency: 0.2 / featureScale,
                            amplitude: 120 * amplitudeScale,
                            octaves: Math.round(8 + geologicalComplexity)
                        },
                        weight: 0.6
                    },
                    {
                        type: NoiseType.RIDGED,
                        config: {
                            ...ridgedConfig,
                            frequency: 0.4 / featureScale,
                            amplitude: 80 * amplitudeScale,
                            gain: 1.5 + geologicalComplexity
                        },
                        weight: 0.25
                    },
                    {
                        type: NoiseType.BILLOW,
                        config: {
                            ...baseConfig,
                            frequency: 2.0 / featureScale,
                            amplitude: 15 * (1 + geologicalComplexity * 0.3),
                            octaves: Math.round(4 + geologicalComplexity)
                        },
                        weight: 0.15
                    }
                ];
            case "island_chain":
                return [
                    {
                        type: NoiseType.VORONOI,
                        config: {
                            frequency: 0.15 / featureScale
                        },
                        weight: 0.4
                    },
                    {
                        type: NoiseType.FBM,
                        config: {
                            ...fbmConfig,
                            frequency: 0.8 / featureScale,
                            amplitude: 60 * amplitudeScale,
                            warpStrength: 0.3 + geologicalComplexity * 0.3
                        },
                        weight: 0.4
                    },
                    {
                        type: NoiseType.TURBULENCE,
                        config: {
                            ...fbmConfig,
                            frequency: 1.5 / featureScale,
                            amplitude: 20 * (1 + geologicalComplexity * 0.2),
                            turbulence: true
                        },
                        weight: 0.2
                    }
                ];
            case "mountain_range":
                return [
                    {
                        type: NoiseType.RIDGED,
                        config: {
                            ...ridgedConfig,
                            frequency: 0.3 / featureScale,
                            amplitude: 300 * amplitudeScale,
                            gain: 2.0 + geologicalComplexity * 2.0,
                            octaves: Math.round(8 + geologicalComplexity)
                        },
                        weight: 0.7
                    },
                    {
                        type: NoiseType.RIDGED,
                        config: {
                            ...ridgedConfig,
                            frequency: 0.8 / featureScale,
                            amplitude: 150 * amplitudeScale,
                            gain: 1.5 + geologicalComplexity
                        },
                        weight: 0.2
                    },
                    {
                        type: NoiseType.FBM,
                        config: {
                            ...fbmConfig,
                            frequency: 1.5 / featureScale,
                            amplitude: 30 * (1 + geologicalComplexity * 0.2)
                        },
                        weight: 0.1
                    }
                ];
            case "valley_system":
                return [
                    {
                        type: NoiseType.FBM,
                        config: {
                            ...fbmConfig,
                            frequency: 0.3 / featureScale,
                            amplitude: 80 * amplitudeScale,
                            warpStrength: 0.3 + geologicalComplexity * 0.2
                        },
                        weight: 0.7
                    },
                    {
                        type: NoiseType.BILLOW,
                        config: {
                            ...baseConfig,
                            frequency: 0.6 / featureScale,
                            amplitude: 40 * amplitudeScale,
                            octaves: Math.round(6 + geologicalComplexity)
                        },
                        weight: 0.3
                    }
                ];
            case "plateau":
                return [
                    {
                        type: NoiseType.FBM,
                        config: {
                            ...fbmConfig,
                            frequency: 0.15 / featureScale,
                            amplitude: 200 * amplitudeScale,
                            octaves: Math.round(4 + geologicalComplexity * 0.5)
                        },
                        weight: 0.8
                    },
                    {
                        type: NoiseType.RIDGED,
                        config: {
                            ...ridgedConfig,
                            frequency: 0.5 / featureScale,
                            amplitude: 50 * amplitudeScale,
                            ridgeOffset: 0.8,
                            gain: 1.5 + geologicalComplexity * 0.5
                        },
                        weight: 0.2
                    }
                ];
            case "volcanic":
                return [
                    {
                        type: NoiseType.RIDGED,
                        config: {
                            ...ridgedConfig,
                            frequency: 0.4 / featureScale,
                            amplitude: 250 * amplitudeScale,
                            gain: 3.0 + geologicalComplexity * 2.0,
                            octaves: Math.round(6 + geologicalComplexity)
                        },
                        weight: 0.6
                    },
                    {
                        type: NoiseType.VORONOI,
                        config: {
                            frequency: 0.3 / featureScale
                        },
                        weight: 0.2
                    },
                    {
                        type: NoiseType.TURBULENCE,
                        config: {
                            ...fbmConfig,
                            frequency: 2.0 / featureScale,
                            amplitude: 40 * (1 + geologicalComplexity * 0.3),
                            turbulence: true
                        },
                        weight: 0.2
                    }
                ];
            case "desert":
                return [
                    {
                        type: NoiseType.FBM,
                        config: {
                            ...fbmConfig,
                            frequency: 0.4 / featureScale,
                            amplitude: 60 * amplitudeScale,
                            warpStrength: 0.4 + geologicalComplexity * 0.3,
                            octaves: Math.round(6 + geologicalComplexity)
                        },
                        weight: 0.6
                    },
                    {
                        type: NoiseType.BILLOW,
                        config: {
                            ...baseConfig,
                            frequency: 0.8 / featureScale,
                            amplitude: 30 * amplitudeScale,
                            octaves: Math.round(4 + geologicalComplexity * 0.5)
                        },
                        weight: 0.25
                    },
                    {
                        type: NoiseType.TURBULENCE,
                        config: {
                            ...fbmConfig,
                            frequency: 3.0 / featureScale,
                            amplitude: 8 * (1 + geologicalComplexity * 0.2),
                            turbulence: true
                        },
                        weight: 0.15
                    }
                ];
            case "glacier":
                return [
                    {
                        type: NoiseType.FBM,
                        config: {
                            ...fbmConfig,
                            frequency: 0.2 / featureScale,
                            amplitude: 150 * amplitudeScale,
                            octaves: Math.round(6 + geologicalComplexity)
                        },
                        weight: 0.7
                    },
                    {
                        type: NoiseType.RIDGED,
                        config: {
                            ...ridgedConfig,
                            frequency: 0.6 / featureScale,
                            amplitude: 60 * amplitudeScale,
                            gain: 1.2 + geologicalComplexity * 0.6
                        },
                        weight: 0.3
                    }
                ];
            case "canyon":
                return [
                    {
                        type: NoiseType.RIDGED,
                        config: {
                            ...ridgedConfig,
                            frequency: 0.3 / featureScale,
                            amplitude: 200 * amplitudeScale,
                            ridgeOffset: 0.3,
                            gain: 2.0 + geologicalComplexity * 1.0
                        },
                        weight: 0.8
                    },
                    {
                        type: NoiseType.FBM,
                        config: {
                            ...fbmConfig,
                            frequency: 1.0 / featureScale,
                            amplitude: 25 * (1 + geologicalComplexity * 0.2)
                        },
                        weight: 0.2
                    }
                ];
            default:
                return [
                    {
                        type: NoiseType.FBM,
                        config: {
                            ...fbmConfig,
                            amplitude: 100 * amplitudeScale,
                            octaves: Math.round(8 + geologicalComplexity)
                        },
                        weight: 1.0
                    }
                ];
        }
    }
    applyContinentalShelf(x, y, height) {
        return height;
    }
    generateMountainRanges(x, y, featureScale) {
        const { mountainRanges } = this.config;
        let mountainHeight = 0;
        for(let i = 0; i < mountainRanges.count; i++){
            const ridgeConfig = {
                octaves: 5,
                frequency: (0.5 + i * 0.2) / featureScale,
                amplitude: mountainRanges.peakHeight,
                persistence: 0.6,
                lacunarity: 2.1,
                seed: this.config.seed + i,
                offset: {
                    x: i * 50,
                    y: i * 73
                },
                ridgeOffset: 1.0,
                gain: 2.5,
                threshold: 0.0
            };
            const ridge = this.noiseSystem.ridgedNoise(x, y, ridgeConfig);
            mountainHeight += ridge * mountainRanges.ridgeStrength * (1.0 / (i + 1));
        }
        return mountainHeight;
    }
    carveValleys(x, y, height, valleyIntensity, featureScale) {
        const { valleys } = this.config;
        const valleyMask = this.noiseSystem.generateNoise(x * (0.3 / featureScale), y * (0.3 / featureScale), NoiseType.FBM, {
            octaves: 4,
            frequency: 1.0 / featureScale,
            amplitude: 1.0,
            persistence: 0.5,
            lacunarity: 2.0,
            seed: this.config.seed + 100,
            offset: {
                x: 0,
                y: 0
            },
            warpStrength: 0.2 * valleyIntensity,
            warpFrequency: 0.5 / featureScale,
            turbulence: false
        });
        const valleyDepth = Math.max(0, -valleyMask) * valleys.depth * valleyIntensity;
        return height - valleyDepth;
    }
    addPlateaus(x, y, height, featureScale) {
        const { plateaus } = this.config;
        const plateauMask = this.noiseSystem.voronoiNoise(x, y, 0.4 / featureScale);
        const smoothedPlateau = Math.pow(Math.max(0, 0.5 - plateauMask), plateaus.edgeSharpness);
        return height + smoothedPlateau * plateaus.height;
    }
    addCoastalFeatures(x, y, height, featureScale) {
        if (height > -5 && height < 5) {
            height = height * 0.3;
        }
        return height;
    }
    applyLayer(x, y, height, layer) {
        let layerValue = this.noiseSystem.generateNoise(x, y, layer.type, layer.config);
        if (layer.maskType && layer.maskConfig) {
            const mask = this.noiseSystem.generateNoise(x, y, layer.maskType, layer.maskConfig);
            layerValue *= Math.max(0, mask);
        }
        switch(layer.blendMode){
            case 'add':
                return height + layerValue * layer.weight;
            case 'multiply':
                return height * (1 + layerValue * layer.weight);
            case 'overlay':
                return height < 0.5 ? 2 * height * (layerValue * layer.weight) : 1 - 2 * (1 - height) * (1 - layerValue * layer.weight);
            case 'screen':
                return 1 - (1 - height) * (1 - layerValue * layer.weight);
            case 'subtract':
                return height - layerValue * layer.weight;
            default:
                return height + layerValue * layer.weight;
        }
    }
    postProcess(heightData) {
        const processed = new Float32Array(heightData.length);
        const resolution = this.config.resolution;
        for(let i = 0; i < heightData.length; i++){
            const y = Math.floor(i / resolution);
            const x = i % resolution;
            let sum = heightData[i];
            let count = 1;
            for(let dy = -1; dy <= 1; dy++){
                for(let dx = -1; dx <= 1; dx++){
                    const nx = x + dx;
                    const ny = y + dy;
                    if (nx >= 0 && nx < resolution && ny >= 0 && ny < resolution && (dx !== 0 || dy !== 0)) {
                        const neighborIndex = ny * resolution + nx;
                        sum += heightData[neighborIndex];
                        count++;
                    }
                }
            }
            const average = sum / count;
            const current = heightData[i];
            if (Math.abs(current - average) > 50) {
                processed[i] = current * 0.7 + average * 0.3;
            } else {
                processed[i] = current;
            }
        }
        return processed;
    }
    updateConfig(newConfig) {
        this.config = {
            ...this.config,
            ...newConfig
        };
        if (newConfig.seed !== undefined) {
            this.noiseSystem.setSeed(newConfig.seed);
        }
    }
    getConfig() {
        return {
            ...this.config
        };
    }
    addLayer(layer) {
        this.config.layers.push(layer);
    }
    removeLayer(index) {
        this.config.layers.splice(index, 1);
    }
    setSeed(seed) {
        this.config.seed = seed;
        this.noiseSystem.setSeed(seed);
    }
    getSeed() {
        return this.config.seed;
    }
    exportHeightmapAsImage(heightData) {
        const { resolution } = this.config;
        const canvas = document.createElement('canvas');
        canvas.width = resolution;
        canvas.height = resolution;
        const ctx = canvas.getContext('2d');
        const imageData = ctx.createImageData(resolution, resolution);
        const data = imageData.data;
        let min = Infinity;
        let max = -Infinity;
        for(let i = 0; i < heightData.length; i++){
            min = Math.min(min, heightData[i]);
            max = Math.max(max, heightData[i]);
        }
        const range = max - min;
        for(let i = 0; i < heightData.length; i++){
            const normalized = range > 0 ? (heightData[i] - min) / range : 0;
            const value = Math.floor(normalized * 255);
            const pixelIndex = i * 4;
            data[pixelIndex] = value;
            data[pixelIndex + 1] = value;
            data[pixelIndex + 2] = value;
            data[pixelIndex + 3] = 255;
        }
        ctx.putImageData(imageData, 0, 0);
        return canvas.toDataURL('image/png');
    }
}
