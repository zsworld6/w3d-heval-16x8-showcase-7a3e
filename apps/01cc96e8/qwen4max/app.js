var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// source/src/core/TerrainBuilder.ts
import * as THREE3 from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

// source/src/core/AdvancedNoiseSystem.ts
var AdvancedNoiseSystem = class {
  constructor(seed = Date.now()) {
    __publicField(this, "permutation");
    __publicField(this, "gradients");
    __publicField(this, "seed");
    this.seed = seed;
    this.initializePermutationTable();
    this.initializeGradients();
  }
  initializePermutationTable() {
    this.permutation = new Array(512);
    const p = new Array(256);
    for (let i = 0; i < 256; i++) {
      p[i] = i;
    }
    const random = this.seededRandom(this.seed);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 256; i++) {
      this.permutation[i] = this.permutation[i + 256] = p[i];
    }
  }
  initializeGradients() {
    const grad3 = [
      [1, 1, 0],
      [-1, 1, 0],
      [1, -1, 0],
      [-1, -1, 0],
      [1, 0, 1],
      [-1, 0, 1],
      [1, 0, -1],
      [-1, 0, -1],
      [0, 1, 1],
      [0, -1, 1],
      [0, 1, -1],
      [0, -1, -1]
    ];
    this.gradients = new Float32Array(256 * 3);
    for (let i = 0; i < 256; i++) {
      const gradIndex = i % grad3.length;
      this.gradients[i * 3] = grad3[gradIndex][0];
      this.gradients[i * 3 + 1] = grad3[gradIndex][1];
      this.gradients[i * 3 + 2] = grad3[gradIndex][2];
    }
  }
  seededRandom(seed) {
    let state = seed;
    return () => {
      state = (state * 1664525 + 1013904223) % 4294967296;
      return state / 4294967296;
    };
  }
  fade(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }
  lerp(t, a, b) {
    return a + t * (b - a);
  }
  grad(hash, x, y, z = 0) {
    const h = hash & 15;
    const u = h < 8 ? x : y;
    const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  }
  /**
   * Raw Perlin noise implementation
   */
  perlin(x, y, z = 0) {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const Z = Math.floor(z) & 255;
    x -= Math.floor(x);
    y -= Math.floor(y);
    z -= Math.floor(z);
    const u = this.fade(x);
    const v = this.fade(y);
    const w = this.fade(z);
    const A = this.permutation[X] + Y;
    const AA = this.permutation[A] + Z;
    const AB = this.permutation[A + 1] + Z;
    const B = this.permutation[X + 1] + Y;
    const BA = this.permutation[B] + Z;
    const BB = this.permutation[B + 1] + Z;
    return this.lerp(
      w,
      this.lerp(
        v,
        this.lerp(
          u,
          this.grad(this.permutation[AA], x, y, z),
          this.grad(this.permutation[BA], x - 1, y, z)
        ),
        this.lerp(
          u,
          this.grad(this.permutation[AB], x, y - 1, z),
          this.grad(this.permutation[BB], x - 1, y - 1, z)
        )
      ),
      this.lerp(
        v,
        this.lerp(
          u,
          this.grad(this.permutation[AA + 1], x, y, z - 1),
          this.grad(this.permutation[BA + 1], x - 1, y, z - 1)
        ),
        this.lerp(
          u,
          this.grad(this.permutation[AB + 1], x, y - 1, z - 1),
          this.grad(this.permutation[BB + 1], x - 1, y - 1, z - 1)
        )
      )
    );
  }
  /**
   * Fractal Brownian Motion (fBm)
   */
  fbm(x, y, config) {
    let total = 0;
    let frequency = config.frequency;
    let amplitude = config.amplitude;
    let maxValue = 0;
    if (config.warpStrength > 0) {
      const warpX = this.perlin(x * config.warpFrequency, y * config.warpFrequency) * config.warpStrength;
      const warpY = this.perlin((x + 100) * config.warpFrequency, (y + 100) * config.warpFrequency) * config.warpStrength;
      x += warpX;
      y += warpY;
    }
    for (let i = 0; i < config.octaves; i++) {
      let noise;
      if (config.turbulence) {
        noise = Math.abs(this.perlin(
          (x + config.offset.x) * frequency,
          (y + config.offset.y) * frequency
        ));
      } else {
        noise = this.perlin(
          (x + config.offset.x) * frequency,
          (y + config.offset.y) * frequency
        );
      }
      total += noise * amplitude;
      maxValue += amplitude;
      amplitude *= config.persistence;
      frequency *= config.lacunarity;
    }
    return total / maxValue;
  }
  /**
   * Ridged multifractal noise
   */
  ridgedNoise(x, y, config) {
    let total = 0;
    let frequency = config.frequency;
    let amplitude = config.amplitude;
    let weight = 1;
    for (let i = 0; i < config.octaves; i++) {
      let noise = this.perlin(
        (x + config.offset.x) * frequency,
        (y + config.offset.y) * frequency
      );
      noise = Math.abs(noise);
      noise = config.ridgeOffset - noise;
      noise = noise * noise;
      noise *= weight;
      weight = Math.min(1, noise * config.gain);
      weight = Math.max(0, weight);
      total += noise * amplitude;
      amplitude *= config.persistence;
      frequency *= config.lacunarity;
    }
    return total;
  }
  /**
   * Billow noise (absolute value of fBm)
   */
  billowNoise(x, y, config) {
    let total = 0;
    let frequency = config.frequency;
    let amplitude = config.amplitude;
    let maxValue = 0;
    for (let i = 0; i < config.octaves; i++) {
      const noise = Math.abs(this.perlin(
        (x + config.offset.x) * frequency,
        (y + config.offset.y) * frequency
      ));
      total += noise * amplitude;
      maxValue += amplitude;
      amplitude *= config.persistence;
      frequency *= config.lacunarity;
    }
    return total / maxValue * 2 - 1;
  }
  /**
   * Voronoi/Worley noise
   */
  voronoiNoise(x, y, frequency = 1) {
    const cellX = Math.floor(x * frequency);
    const cellY = Math.floor(y * frequency);
    let minDist = Infinity;
    for (let yi = -1; yi <= 1; yi++) {
      for (let xi = -1; xi <= 1; xi++) {
        const neighborX = cellX + xi;
        const neighborY = cellY + yi;
        const random = this.seededRandom(neighborX * 374761393 + neighborY * 668265263 + this.seed);
        const pointX = neighborX + random();
        const pointY = neighborY + random();
        const dx = x * frequency - pointX;
        const dy = y * frequency - pointY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        minDist = Math.min(minDist, dist);
      }
    }
    return minDist;
  }
  /**
   * Hybrid noise combining multiple techniques
   */
  hybridNoise(x, y, config) {
    const base = this.fbm(x, y, {
      ...config.baseNoise,
      warpStrength: 0,
      warpFrequency: 0,
      turbulence: false
    });
    const detail = this.fbm(x, y, {
      ...config.detailNoise,
      warpStrength: 0,
      warpFrequency: 0,
      turbulence: false
    });
    const warpX = this.fbm(x * 0.5, y * 0.5, {
      ...config.warpNoise,
      warpStrength: 0,
      warpFrequency: 0,
      turbulence: false
    }) * config.warpWeight;
    const warpY = this.fbm((x + 100) * 0.5, (y + 100) * 0.5, {
      ...config.warpNoise,
      warpStrength: 0,
      warpFrequency: 0,
      turbulence: false
    }) * config.warpWeight;
    const warpedDetail = this.fbm(x + warpX, y + warpY, {
      ...config.detailNoise,
      warpStrength: 0,
      warpFrequency: 0,
      turbulence: false
    });
    return base + warpedDetail * config.detailWeight;
  }
  /**
   * Generate noise based on type
   */
  generateNoise(x, y, type, config) {
    switch (type) {
      case "perlin" /* PERLIN */:
        return this.perlin(
          (x + config.offset.x) * config.frequency,
          (y + config.offset.y) * config.frequency
        );
      case "fbm" /* FBM */:
        return this.fbm(x, y, config);
      case "ridged" /* RIDGED */:
        return this.ridgedNoise(x, y, config);
      case "billow" /* BILLOW */:
        return this.billowNoise(x, y, config);
      case "turbulence" /* TURBULENCE */:
        return this.fbm(x, y, { ...config, turbulence: true });
      case "voronoi" /* VORONOI */:
        return this.voronoiNoise(x, y, config.frequency);
      case "hybrid" /* HYBRID */:
        return this.hybridNoise(x, y, config);
      default:
        return this.perlin(
          (x + config.offset.x) * config.frequency,
          (y + config.offset.y) * config.frequency
        );
    }
  }
  /**
   * Multi-scale noise composition
   */
  multiScaleNoise(x, y, layers) {
    let total = 0;
    let totalWeight = 0;
    for (const layer of layers) {
      const noise = this.generateNoise(x, y, layer.type, layer.config);
      total += noise * layer.weight;
      totalWeight += layer.weight;
    }
    return totalWeight > 0 ? total / totalWeight : 0;
  }
  setSeed(seed) {
    this.seed = seed;
    this.initializePermutationTable();
    this.initializeGradients();
  }
  getSeed() {
    return this.seed;
  }
};

// source/src/core/AdvancedTerrainGenerator.ts
var TerrainType = /* @__PURE__ */ ((TerrainType2) => {
  TerrainType2["CONTINENTAL"] = "continental";
  TerrainType2["ISLAND_CHAIN"] = "island_chain";
  TerrainType2["MOUNTAIN_RANGE"] = "mountain_range";
  TerrainType2["VALLEY_SYSTEM"] = "valley_system";
  TerrainType2["PLATEAU"] = "plateau";
  TerrainType2["COASTAL"] = "coastal";
  TerrainType2["DESERT"] = "desert";
  TerrainType2["VOLCANIC"] = "volcanic";
  TerrainType2["GLACIER"] = "glacier";
  TerrainType2["CANYON"] = "canyon";
  return TerrainType2;
})(TerrainType || {});
var AdvancedTerrainGenerator = class {
  constructor(config) {
    __publicField(this, "noiseSystem");
    __publicField(this, "config");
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
      // Redesigned advanced terrain controls
      geologicalComplexity: 1,
      domainWarping: 0.5,
      reliefAmplitude: 2,
      featureScale: 1.5,
      // Legacy terrain controls (deprecated but kept for compatibility)
      heightScale: 1,
      mountainIntensity: 0.8,
      valleyDepth: 0.5,
      // Basic noise compatibility settings (deprecated)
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
        edgeSharpness: 2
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
  generateTerrain(type = "continental" /* CONTINENTAL */) {
    const { resolution } = this.config;
    const heightData = new Float32Array(resolution * resolution);
    const geologicalComplexity = this.config.geologicalComplexity ?? (this.config.mountainIntensity || 0.8);
    const domainWarping = this.config.domainWarping ?? 0.5;
    const reliefAmplitude = this.config.reliefAmplitude ?? (this.config.heightScale || 1);
    const featureScale = this.config.featureScale ?? 1.5;
    const layers = this.getTerrainTypeLayers(type, geologicalComplexity, featureScale);
    const adjustedConfig = { ...this.config };
    adjustedConfig.mountainRanges.ridgeStrength = geologicalComplexity * 0.8;
    adjustedConfig.mountainRanges.peakHeight *= reliefAmplitude * 0.5;
    adjustedConfig.valleys.depth *= (this.config.valleyDepth || 0.5) * reliefAmplitude * 0.3;
    adjustedConfig.valleys.networkDensity = geologicalComplexity * 0.6;
    adjustedConfig.plateaus.height *= reliefAmplitude * 0.4;
    for (let y = 0; y < resolution; y++) {
      for (let x = 0; x < resolution; x++) {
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
        for (const layer of adjustedConfig.layers) {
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
      // 6-10 octaves based on complexity
      frequency: 0.8 / featureScale,
      // Inverse relationship with feature scale
      amplitude: 1,
      persistence: 0.4 + geologicalComplexity * 0.2,
      // More persistent detail at higher complexity
      lacunarity: 2,
      seed: this.config.seed,
      offset: { x: 0, y: 0 }
    };
    const fbmConfig = {
      ...baseConfig,
      warpStrength: 0.2 + geologicalComplexity * 0.2,
      // More warping with complexity
      warpFrequency: 0.5 / featureScale,
      turbulence: false
    };
    const ridgedConfig = {
      ...baseConfig,
      ridgeOffset: 1,
      gain: 1.5 + geologicalComplexity * 0.8,
      // More dramatic ridges with complexity
      threshold: 0
    };
    const amplitudeScale = 1 + geologicalComplexity * 0.5;
    switch (type) {
      case "continental" /* CONTINENTAL */:
        return [
          // Base continental shape with rolling hills
          { type: "fbm" /* FBM */, config: { ...fbmConfig, frequency: 0.2 / featureScale, amplitude: 120 * amplitudeScale, octaves: Math.round(8 + geologicalComplexity) }, weight: 0.6 },
          // Mountain ridges scaled by complexity
          { type: "ridged" /* RIDGED */, config: { ...ridgedConfig, frequency: 0.4 / featureScale, amplitude: 80 * amplitudeScale, gain: 1.5 + geologicalComplexity }, weight: 0.25 },
          // Fine detail that increases with complexity
          { type: "billow" /* BILLOW */, config: { ...baseConfig, frequency: 2 / featureScale, amplitude: 15 * (1 + geologicalComplexity * 0.3), octaves: Math.round(4 + geologicalComplexity) }, weight: 0.15 }
        ];
      case "island_chain" /* ISLAND_CHAIN */:
        return [
          // Volcanic island cores
          { type: "voronoi" /* VORONOI */, config: { frequency: 0.15 / featureScale }, weight: 0.4 },
          // Island terrain detail enhanced by complexity
          { type: "fbm" /* FBM */, config: { ...fbmConfig, frequency: 0.8 / featureScale, amplitude: 60 * amplitudeScale, warpStrength: 0.3 + geologicalComplexity * 0.3 }, weight: 0.4 },
          // Coastal variation
          { type: "turbulence" /* TURBULENCE */, config: { ...fbmConfig, frequency: 1.5 / featureScale, amplitude: 20 * (1 + geologicalComplexity * 0.2), turbulence: true }, weight: 0.2 }
        ];
      case "mountain_range" /* MOUNTAIN_RANGE */:
        return [
          // Primary mountain ridges enhanced by complexity
          { type: "ridged" /* RIDGED */, config: { ...ridgedConfig, frequency: 0.3 / featureScale, amplitude: 300 * amplitudeScale, gain: 2 + geologicalComplexity * 2, octaves: Math.round(8 + geologicalComplexity) }, weight: 0.7 },
          // Secondary ridges and peaks
          { type: "ridged" /* RIDGED */, config: { ...ridgedConfig, frequency: 0.8 / featureScale, amplitude: 150 * amplitudeScale, gain: 1.5 + geologicalComplexity }, weight: 0.2 },
          // Valley floor detail
          { type: "fbm" /* FBM */, config: { ...fbmConfig, frequency: 1.5 / featureScale, amplitude: 30 * (1 + geologicalComplexity * 0.2) }, weight: 0.1 }
        ];
      case "valley_system" /* VALLEY_SYSTEM */:
        return [
          // Gentle rolling base with enhanced warping
          { type: "fbm" /* FBM */, config: { ...fbmConfig, frequency: 0.3 / featureScale, amplitude: 80 * amplitudeScale, warpStrength: 0.3 + geologicalComplexity * 0.2 }, weight: 0.7 },
          // Valley cutting patterns
          { type: "billow" /* BILLOW */, config: { ...baseConfig, frequency: 0.6 / featureScale, amplitude: 40 * amplitudeScale, octaves: Math.round(6 + geologicalComplexity) }, weight: 0.3 }
        ];
      case "plateau" /* PLATEAU */:
        return [
          // Plateau base with sharp edges
          { type: "fbm" /* FBM */, config: { ...fbmConfig, frequency: 0.15 / featureScale, amplitude: 200 * amplitudeScale, octaves: Math.round(4 + geologicalComplexity * 0.5) }, weight: 0.8 },
          // Mesa formations enhanced by complexity
          { type: "ridged" /* RIDGED */, config: { ...ridgedConfig, frequency: 0.5 / featureScale, amplitude: 50 * amplitudeScale, ridgeOffset: 0.8, gain: 1.5 + geologicalComplexity * 0.5 }, weight: 0.2 }
        ];
      case "volcanic" /* VOLCANIC */:
        return [
          // Volcanic peaks and ridges with dramatic complexity scaling
          { type: "ridged" /* RIDGED */, config: { ...ridgedConfig, frequency: 0.4 / featureScale, amplitude: 250 * amplitudeScale, gain: 3 + geologicalComplexity * 2, octaves: Math.round(6 + geologicalComplexity) }, weight: 0.6 },
          // Lava flow patterns
          { type: "voronoi" /* VORONOI */, config: { frequency: 0.3 / featureScale }, weight: 0.2 },
          // Ash and rough terrain enhanced by complexity
          { type: "turbulence" /* TURBULENCE */, config: { ...fbmConfig, frequency: 2 / featureScale, amplitude: 40 * (1 + geologicalComplexity * 0.3), turbulence: true }, weight: 0.2 }
        ];
      case "desert" /* DESERT */:
        return [
          // Sand dune base with enhanced warping
          { type: "fbm" /* FBM */, config: { ...fbmConfig, frequency: 0.4 / featureScale, amplitude: 60 * amplitudeScale, warpStrength: 0.4 + geologicalComplexity * 0.3, octaves: Math.round(6 + geologicalComplexity) }, weight: 0.6 },
          // Rocky outcrops
          { type: "billow" /* BILLOW */, config: { ...baseConfig, frequency: 0.8 / featureScale, amplitude: 30 * amplitudeScale, octaves: Math.round(4 + geologicalComplexity * 0.5) }, weight: 0.25 },
          // Fine sand detail
          { type: "turbulence" /* TURBULENCE */, config: { ...fbmConfig, frequency: 3 / featureScale, amplitude: 8 * (1 + geologicalComplexity * 0.2), turbulence: true }, weight: 0.15 }
        ];
      case "glacier" /* GLACIER */:
        return [
          // Glacial valleys (U-shaped) with complexity enhancement
          { type: "fbm" /* FBM */, config: { ...fbmConfig, frequency: 0.2 / featureScale, amplitude: 150 * amplitudeScale, octaves: Math.round(6 + geologicalComplexity) }, weight: 0.7 },
          // Moraines and ridges
          { type: "ridged" /* RIDGED */, config: { ...ridgedConfig, frequency: 0.6 / featureScale, amplitude: 60 * amplitudeScale, gain: 1.2 + geologicalComplexity * 0.6 }, weight: 0.3 }
        ];
      case "canyon" /* CANYON */:
        return [
          // Deep canyon cutting enhanced by complexity
          { type: "ridged" /* RIDGED */, config: { ...ridgedConfig, frequency: 0.3 / featureScale, amplitude: 200 * amplitudeScale, ridgeOffset: 0.3, gain: 2 + geologicalComplexity * 1 }, weight: 0.8 },
          // Canyon floor variation
          { type: "fbm" /* FBM */, config: { ...fbmConfig, frequency: 1 / featureScale, amplitude: 25 * (1 + geologicalComplexity * 0.2) }, weight: 0.2 }
        ];
      default:
        return [
          { type: "fbm" /* FBM */, config: { ...fbmConfig, amplitude: 100 * amplitudeScale, octaves: Math.round(8 + geologicalComplexity) }, weight: 1 }
        ];
    }
  }
  applyContinentalShelf(x, y, height) {
    return height;
  }
  generateMountainRanges(x, y, featureScale) {
    const { mountainRanges } = this.config;
    let mountainHeight = 0;
    for (let i = 0; i < mountainRanges.count; i++) {
      const ridgeConfig = {
        octaves: 5,
        frequency: (0.5 + i * 0.2) / featureScale,
        // Scale frequency by featureScale
        amplitude: mountainRanges.peakHeight,
        persistence: 0.6,
        lacunarity: 2.1,
        seed: this.config.seed + i,
        offset: { x: i * 50, y: i * 73 },
        ridgeOffset: 1,
        gain: 2.5,
        threshold: 0
      };
      const ridge = this.noiseSystem.ridgedNoise(x, y, ridgeConfig);
      mountainHeight += ridge * mountainRanges.ridgeStrength * (1 / (i + 1));
    }
    return mountainHeight;
  }
  carveValleys(x, y, height, valleyIntensity, featureScale) {
    const { valleys } = this.config;
    const valleyMask = this.noiseSystem.generateNoise(x * (0.3 / featureScale), y * (0.3 / featureScale), "fbm" /* FBM */, {
      octaves: 4,
      frequency: 1 / featureScale,
      // Scale valley network frequency
      amplitude: 1,
      persistence: 0.5,
      lacunarity: 2,
      seed: this.config.seed + 100,
      offset: { x: 0, y: 0 },
      warpStrength: 0.2 * valleyIntensity,
      // More warping with higher intensity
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
    switch (layer.blendMode) {
      case "add":
        return height + layerValue * layer.weight;
      case "multiply":
        return height * (1 + layerValue * layer.weight);
      case "overlay":
        return height < 0.5 ? 2 * height * (layerValue * layer.weight) : 1 - 2 * (1 - height) * (1 - layerValue * layer.weight);
      case "screen":
        return 1 - (1 - height) * (1 - layerValue * layer.weight);
      case "subtract":
        return height - layerValue * layer.weight;
      default:
        return height + layerValue * layer.weight;
    }
  }
  postProcess(heightData) {
    const processed = new Float32Array(heightData.length);
    const resolution = this.config.resolution;
    for (let i = 0; i < heightData.length; i++) {
      const y = Math.floor(i / resolution);
      const x = i % resolution;
      let sum = heightData[i];
      let count = 1;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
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
    this.config = { ...this.config, ...newConfig };
    if (newConfig.seed !== void 0) {
      this.noiseSystem.setSeed(newConfig.seed);
    }
  }
  getConfig() {
    return { ...this.config };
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
    const canvas = document.createElement("canvas");
    canvas.width = resolution;
    canvas.height = resolution;
    const ctx = canvas.getContext("2d");
    const imageData = ctx.createImageData(resolution, resolution);
    const data = imageData.data;
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < heightData.length; i++) {
      min = Math.min(min, heightData[i]);
      max = Math.max(max, heightData[i]);
    }
    const range = max - min;
    for (let i = 0; i < heightData.length; i++) {
      const normalized = range > 0 ? (heightData[i] - min) / range : 0;
      const value = Math.floor(normalized * 255);
      const pixelIndex = i * 4;
      data[pixelIndex] = value;
      data[pixelIndex + 1] = value;
      data[pixelIndex + 2] = value;
      data[pixelIndex + 3] = 255;
    }
    ctx.putImageData(imageData, 0, 0);
    return canvas.toDataURL("image/png");
  }
};

// source/src/core/BrushSystem.ts
import * as THREE from "three";
var MOUNTAIN_PRESETS = {
  alaskan: {
    name: "Alaskan/Everest",
    size: 250,
    strength: 0.8,
    octaves: 8,
    persistence: 0.6,
    frequency: 4e-3,
    ridgeSharpness: 2.4,
    type: "alpine"
  },
  desert: {
    name: "Nevada/New Mexico",
    size: 200,
    strength: 0.6,
    octaves: 6,
    persistence: 0.5,
    frequency: 6e-3,
    ridgeSharpness: 1.8,
    type: "desert"
  }
};
var BrushSystem = class {
  constructor() {
    __publicField(this, "terrain", null);
    __publicField(this, "heightData", null);
    __publicField(this, "originalHeightData", null);
    __publicField(this, "resolution", 0);
    __publicField(this, "terrainSize", 1e3);
    __publicField(this, "brushSettings", {
      size: 10,
      strength: 0.5,
      mode: "raise"
    });
    __publicField(this, "raycaster", new THREE.Raycaster());
    __publicField(this, "mouse", new THREE.Vector2());
    __publicField(this, "isMouseDown", false);
    __publicField(this, "isActive", false);
    // Brush state for better flatten behavior
    __publicField(this, "flattenHeight", 0);
    __publicField(this, "brushStarted", false);
    // Brush preview
    __publicField(this, "brushPreview", null);
    __publicField(this, "scene", null);
  }
  setTerrain(terrain, heightData, resolution) {
    this.terrain = terrain;
    this.heightData = heightData.slice();
    this.originalHeightData = heightData.slice();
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
    const geometry = new THREE.RingGeometry(0, this.brushSettings.size, 32);
    const color = this.brushSettings.mode === "mountain" ? 9127187 : 16737792;
    const material = new THREE.MeshBasicMaterial({
      color,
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
        mode: "mountain",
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
      this.brushPreview.visible = active;
    }
  }
  handleMouseDown(event, camera, canvas) {
    if (!this.isActive) return;
    this.isMouseDown = true;
    this.brushStarted = true;
    this.updateMousePosition(event, canvas);
    if (this.brushSettings.mode === "flatten") {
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
    this.brushStarted = false;
  }
  updateMousePosition(event, canvas) {
    const rect = canvas.getBoundingClientRect();
    this.mouse.x = (event.clientX - rect.left) / rect.width * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }
  updateBrushPreview(camera) {
    if (!this.terrain || !this.brushPreview) return;
    this.raycaster.setFromCamera(this.mouse, camera);
    const intersects = this.raycaster.intersectObject(this.terrain);
    if (intersects.length > 0) {
      const intersect = intersects[0];
      this.brushPreview.position.copy(intersect.point);
      this.brushPreview.position.y += 0.1;
      this.brushPreview.visible = true;
    } else {
      this.brushPreview.visible = false;
    }
  }
  setFlattenHeight(camera) {
    if (!this.terrain || !this.heightData) return;
    this.raycaster.setFromCamera(this.mouse, camera);
    const intersects = this.raycaster.intersectObject(this.terrain);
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
    const intersects = this.raycaster.intersectObject(this.terrain);
    if (intersects.length === 0) return;
    const intersect = intersects[0];
    const worldPosition = intersect.point;
    const halfSize = this.terrainSize / 2;
    const hmapX = Math.floor((worldPosition.x + halfSize) / this.terrainSize * this.resolution);
    const hmapZ = Math.floor((worldPosition.z + halfSize) / this.terrainSize * this.resolution);
    this.modifyHeightmap(hmapX, hmapZ);
    this.updateTerrainMesh();
  }
  modifyHeightmap(centerX, centerZ) {
    if (!this.heightData) return;
    const brushRadius = this.brushSettings.size / this.terrainSize * this.resolution;
    const baseStrength = this.brushSettings.strength * 1.5;
    for (let z = Math.max(0, centerZ - Math.ceil(brushRadius)); z < Math.min(this.resolution, centerZ + Math.ceil(brushRadius)); z++) {
      for (let x = Math.max(0, centerX - Math.ceil(brushRadius)); x < Math.min(this.resolution, centerX + Math.ceil(brushRadius)); x++) {
        const distance = Math.sqrt((x - centerX) ** 2 + (z - centerZ) ** 2);
        if (distance > brushRadius) continue;
        const normalizedDistance = distance / brushRadius;
        const falloff = Math.pow(1 - normalizedDistance, 2.2);
        const effectiveStrength = baseStrength * falloff;
        const index = z * this.resolution + x;
        const currentHeight = this.heightData[index];
        switch (this.brushSettings.mode) {
          case "raise":
            this.heightData[index] = currentHeight + effectiveStrength;
            break;
          case "lower":
            this.heightData[index] = currentHeight - effectiveStrength;
            break;
          case "smooth":
            const smoothedHeight = this.getSmoothedHeight(x, z);
            this.heightData[index] = this.lerp(currentHeight, smoothedHeight, effectiveStrength * 0.3);
            break;
          case "flatten":
            const heightDiff = this.flattenHeight - currentHeight;
            this.heightData[index] = currentHeight + heightDiff * effectiveStrength * 0.4;
            break;
          case "mountain":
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
        this.heightData[index] = Math.max(-2e3, Math.min(5e3, this.heightData[index]));
      }
    }
  }
  generateMountainHeight(x, z, centerX, centerZ, distance, brushRadius) {
    if (!this.brushSettings.mountainPreset) return 0;
    const preset = this.brushSettings.mountainPreset;
    const normalizedDistance = distance / brushRadius;
    const worldX = x / this.resolution * 2 - 1;
    const worldZ = z / this.resolution * 2 - 1;
    let mountainHeight = 0;
    let amplitude = preset.strength * 60;
    let frequency = preset.frequency;
    for (let i = 0; i < preset.octaves; i++) {
      const nx = worldX * frequency * 10;
      const nz = worldZ * frequency * 10;
      let noise = 0;
      if (preset.type === "alpine") {
        const ridge1 = Math.abs(Math.sin(nx) * Math.cos(nz * 0.7));
        const ridge2 = Math.abs(Math.cos(nx * 1.3) * Math.sin(nz * 1.1));
        noise = Math.pow(1 - (ridge1 + ridge2) * 0.5, preset.ridgeSharpness);
      } else {
        const base = Math.sin(nx) * Math.cos(nz) + Math.cos(nx * 0.7) * Math.sin(nz * 1.2);
        noise = Math.abs(base);
      }
      mountainHeight += noise * amplitude;
      amplitude *= preset.persistence;
      frequency *= 2;
    }
    const falloff = Math.pow(1 - Math.min(1, normalizedDistance), 2);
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
  updateTerrainMesh() {
    if (!this.terrain || !this.heightData) return;
    const geometry = this.terrain.geometry;
    const vertices = geometry.attributes.position.array;
    for (let i = 0; i < this.heightData.length; i++) {
      vertices[i * 3 + 2] = this.heightData[i];
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.computeVertexNormals();
    if (this.terrain.material && "uniforms" in this.terrain.material) {
      const minHeight = Math.min(...this.heightData);
      const maxHeight = Math.max(...this.heightData);
      const material = this.terrain.material;
      if (material.uniforms.minHeight && material.uniforms.maxHeight) {
        material.uniforms.minHeight.value = minHeight;
        material.uniforms.maxHeight.value = maxHeight;
      }
    }
  }
  updateTerrainColors() {
    if (!this.terrain || !this.heightData) return;
    const geometry = this.terrain.geometry;
    const colors = geometry.attributes.color.array;
    const minHeight = Math.min(...this.heightData);
    const maxHeight = Math.max(...this.heightData);
    for (let i = 0; i < this.heightData.length; i++) {
      const normalizedHeight = maxHeight > minHeight ? (this.heightData[i] - minHeight) / (maxHeight - minHeight) : 0.5;
      const color = this.calculateTerrainColor(normalizedHeight, this.heightData[i]);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geometry.attributes.color.needsUpdate = true;
  }
  calculateTerrainColor(normalizedHeight, height) {
    const soilColor = { r: 0.4, g: 0.3, b: 0.15 };
    const grassColor = { r: 0.3, g: 0.6, b: 0.2 };
    const rockColor = { r: 0.5, g: 0.45, b: 0.4 };
    const snowColor = { r: 0.9, g: 0.95, b: 1 };
    const grassStart = 0.1;
    const rockStart = 0.6;
    const snowStart = 0.85;
    const transitionWidth = 0.08;
    let finalColor = { ...soilColor };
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
      r: Math.min(1, finalColor.r * lightingFactor),
      g: Math.min(1, finalColor.g * lightingFactor),
      b: Math.min(1, finalColor.b * lightingFactor)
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
    if (this.isActive && !this.isMouseDown) {
      this.updateBrushPreview(camera);
    }
  }
};

// source/src/core/ErosionSystem.ts
var ErosionSystem = class {
  constructor(config) {
    __publicField(this, "heightData");
    __publicField(this, "resolution");
    __publicField(this, "terrain");
    __publicField(this, "config");
    // Cached gradients for performance
    __publicField(this, "gradientX");
    __publicField(this, "gradientY");
    this.config = {
      rainStrength: 0.02,
      evaporationRate: 0.01,
      sedimentCapacity: 4,
      depositionRate: 0.3,
      erosionStrength: 0.3,
      minSlope: 0.01,
      gravity: 4,
      thermalRate: 0.1,
      angleOfRepose: 35,
      // degrees
      iterations: 100,
      gridSize: 256,
      dropletLifetime: 30,
      dropletSpeed: 1,
      vegetationProtection: false,
      riverbedErosion: 1.5,
      coastalErosion: false,
      ...config
    };
    this.heightData = new Float32Array(0);
    this.resolution = 0;
    this.terrain = [];
    this.gradientX = new Float32Array(0);
    this.gradientY = new Float32Array(0);
  }
  setHeightData(heightData, resolution) {
    this.heightData = heightData.slice();
    this.resolution = resolution;
    this.terrain = new Array(resolution * resolution);
    this.gradientX = new Float32Array(resolution * resolution);
    this.gradientY = new Float32Array(resolution * resolution);
    for (let i = 0; i < this.terrain.length; i++) {
      this.terrain[i] = {
        height: this.heightData[i],
        water: 0,
        sediment: 0,
        vegetation: this.config.vegetationProtection ? Math.random() * 0.5 : 0,
        hardness: 0.5 + Math.random() * 0.5
        // Varying rock hardness
      };
    }
    this.calculateGradients();
  }
  applyErosion() {
    console.log("Starting erosion simulation...");
    for (let iter = 0; iter < this.config.iterations; iter++) {
      this.hydraulicErosionStep();
      this.thermalErosionStep();
      if (iter % 10 === 0) {
        this.calculateGradients();
        console.log(`Erosion progress: ${Math.round(iter / this.config.iterations * 100)}%`);
      }
    }
    for (let i = 0; i < this.terrain.length; i++) {
      this.heightData[i] = this.terrain[i].height;
    }
    console.log("Erosion simulation complete");
    return this.heightData;
  }
  hydraulicErosionStep() {
    const dropletsPerStep = Math.max(1, Math.floor(this.resolution / 4));
    for (let d = 0; d < dropletsPerStep; d++) {
      const droplet = {
        x: Math.random() * (this.resolution - 1),
        y: Math.random() * (this.resolution - 1),
        dx: 0,
        dy: 0,
        speed: this.config.dropletSpeed,
        water: this.config.rainStrength,
        sediment: 0,
        lifetime: this.config.dropletLifetime
      };
      this.simulateDroplet(droplet);
    }
  }
  simulateDroplet(droplet) {
    for (let step = 0; step < droplet.lifetime; step++) {
      const oldHeight = this.sampleHeight(droplet.x, droplet.y);
      const gradient = this.sampleGradient(droplet.x, droplet.y);
      droplet.dx = droplet.dx * (1 - this.config.evaporationRate) - gradient.x * this.config.gravity;
      droplet.dy = droplet.dy * (1 - this.config.evaporationRate) - gradient.y * this.config.gravity;
      const vel = Math.sqrt(droplet.dx * droplet.dx + droplet.dy * droplet.dy);
      if (vel > 0) {
        droplet.dx = droplet.dx / vel * droplet.speed;
        droplet.dy = droplet.dy / vel * droplet.speed;
      }
      const newX = droplet.x + droplet.dx;
      const newY = droplet.y + droplet.dy;
      if (newX < 1 || newX >= this.resolution - 1 || newY < 1 || newY >= this.resolution - 1) {
        break;
      }
      const newHeight = this.sampleHeight(newX, newY);
      const heightDiff = newHeight - oldHeight;
      const slope = Math.max(this.config.minSlope, -heightDiff);
      const capacity = Math.max(0, droplet.speed * droplet.water * slope * this.config.sedimentCapacity);
      if (droplet.sediment > capacity || heightDiff > 0) {
        const amountToDeposit = Math.min(
          droplet.sediment,
          (droplet.sediment - capacity) * this.config.depositionRate
        );
        droplet.sediment -= amountToDeposit;
        this.depositSediment(droplet.x, droplet.y, amountToDeposit);
      } else {
        const amountToErode = Math.min(
          (capacity - droplet.sediment) * this.config.erosionStrength,
          -heightDiff
        );
        droplet.sediment += amountToErode;
        this.erodeTerrain(droplet.x, droplet.y, amountToErode);
      }
      droplet.x = newX;
      droplet.y = newY;
      droplet.water *= 1 - this.config.evaporationRate;
      droplet.speed = Math.sqrt(droplet.speed * droplet.speed + Math.max(0, -heightDiff) * this.config.gravity);
      if (droplet.water < 0.01) break;
    }
  }
  thermalErosionStep() {
    const maxAngle = Math.tan(this.config.angleOfRepose * Math.PI / 180);
    const tempHeights = new Float32Array(this.resolution * this.resolution);
    for (let i = 0; i < this.terrain.length; i++) {
      tempHeights[i] = this.terrain[i].height;
    }
    for (let y = 1; y < this.resolution - 1; y++) {
      for (let x = 1; x < this.resolution - 1; x++) {
        const index = y * this.resolution + x;
        const currentHeight = this.terrain[index].height;
        let totalDiff = 0;
        let neighbors = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const neighborIndex = (y + dy) * this.resolution + (x + dx);
            const neighborHeight = this.terrain[neighborIndex].height;
            const heightDiff = currentHeight - neighborHeight;
            const distance = dx === 0 || dy === 0 ? 1 : Math.sqrt(2);
            const slope = heightDiff / distance;
            if (slope > maxAngle) {
              totalDiff += heightDiff - maxAngle * distance;
              neighbors++;
            }
          }
        }
        if (neighbors > 0) {
          const amountToMove = totalDiff / neighbors * this.config.thermalRate;
          tempHeights[index] -= amountToMove;
        }
      }
    }
    for (let i = 0; i < this.terrain.length; i++) {
      this.terrain[i].height = tempHeights[i];
    }
  }
  calculateGradients() {
    for (let y = 1; y < this.resolution - 1; y++) {
      for (let x = 1; x < this.resolution - 1; x++) {
        const index = y * this.resolution + x;
        const heightLeft = this.terrain[y * this.resolution + (x - 1)].height;
        const heightRight = this.terrain[y * this.resolution + (x + 1)].height;
        const heightUp = this.terrain[(y - 1) * this.resolution + x].height;
        const heightDown = this.terrain[(y + 1) * this.resolution + x].height;
        this.gradientX[index] = (heightRight - heightLeft) * 0.5;
        this.gradientY[index] = (heightDown - heightUp) * 0.5;
      }
    }
  }
  sampleHeight(x, y) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(x0 + 1, this.resolution - 1);
    const y1 = Math.min(y0 + 1, this.resolution - 1);
    const fx = x - x0;
    const fy = y - y0;
    const h00 = this.terrain[y0 * this.resolution + x0].height;
    const h10 = this.terrain[y0 * this.resolution + x1].height;
    const h01 = this.terrain[y1 * this.resolution + x0].height;
    const h11 = this.terrain[y1 * this.resolution + x1].height;
    return h00 * (1 - fx) * (1 - fy) + h10 * fx * (1 - fy) + h01 * (1 - fx) * fy + h11 * fx * fy;
  }
  sampleGradient(x, y) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(x0 + 1, this.resolution - 1);
    const y1 = Math.min(y0 + 1, this.resolution - 1);
    const fx = x - x0;
    const fy = y - y0;
    const gx00 = this.gradientX[y0 * this.resolution + x0];
    const gx10 = this.gradientX[y0 * this.resolution + x1];
    const gx01 = this.gradientX[y1 * this.resolution + x0];
    const gx11 = this.gradientX[y1 * this.resolution + x1];
    const gy00 = this.gradientY[y0 * this.resolution + x0];
    const gy10 = this.gradientY[y0 * this.resolution + x1];
    const gy01 = this.gradientY[y1 * this.resolution + x0];
    const gy11 = this.gradientY[y1 * this.resolution + x1];
    return {
      x: gx00 * (1 - fx) * (1 - fy) + gx10 * fx * (1 - fy) + gx01 * (1 - fx) * fy + gx11 * fx * fy,
      y: gy00 * (1 - fx) * (1 - fy) + gy10 * fx * (1 - fy) + gy01 * (1 - fx) * fy + gy11 * fx * fy
    };
  }
  erodeTerrain(x, y, amount) {
    if (amount <= 0) return;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(x0 + 1, this.resolution - 1);
    const y1 = Math.min(y0 + 1, this.resolution - 1);
    const fx = x - x0;
    const fy = y - y0;
    const weights = [
      (1 - fx) * (1 - fy),
      // 00
      fx * (1 - fy),
      // 10
      (1 - fx) * fy,
      // 01
      fx * fy
      // 11
    ];
    const indices = [
      y0 * this.resolution + x0,
      y0 * this.resolution + x1,
      y1 * this.resolution + x0,
      y1 * this.resolution + x1
    ];
    for (let i = 0; i < 4; i++) {
      const cell = this.terrain[indices[i]];
      const erosionAmount = amount * weights[i] * cell.hardness;
      const protection = this.config.vegetationProtection ? cell.vegetation : 0;
      const actualErosion = erosionAmount * (1 - protection * 0.7);
      cell.height -= actualErosion;
    }
  }
  depositSediment(x, y, amount) {
    if (amount <= 0) return;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(x0 + 1, this.resolution - 1);
    const y1 = Math.min(y0 + 1, this.resolution - 1);
    const fx = x - x0;
    const fy = y - y0;
    const weights = [
      (1 - fx) * (1 - fy),
      // 00
      fx * (1 - fy),
      // 10
      (1 - fx) * fy,
      // 01
      fx * fy
      // 11
    ];
    const indices = [
      y0 * this.resolution + x0,
      y0 * this.resolution + x1,
      y1 * this.resolution + x0,
      y1 * this.resolution + x1
    ];
    for (let i = 0; i < 4; i++) {
      this.terrain[indices[i]].height += amount * weights[i];
    }
  }
  updateConfig(newConfig) {
    this.config = { ...this.config, ...newConfig };
  }
  getConfig() {
    return { ...this.config };
  }
  // Advanced erosion patterns
  createRiverErosion(startX, startY, endX, endY) {
    const steps = 100;
    const riverWidth = 3;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = startX + (endX - startX) * t;
      const y = startY + (endY - startY) * t;
      for (let dx = -riverWidth; dx <= riverWidth; dx++) {
        for (let dy = -riverWidth; dy <= riverWidth; dy++) {
          const distance = Math.sqrt(dx * dx + dy * dy);
          if (distance <= riverWidth) {
            const erosionStrength = (1 - distance / riverWidth) * this.config.riverbedErosion;
            this.erodeTerrain(x + dx, y + dy, erosionStrength);
          }
        }
      }
    }
  }
  getWaterFlow() {
    const waterFlow = new Float32Array(this.resolution * this.resolution);
    for (let i = 0; i < this.terrain.length; i++) {
      waterFlow[i] = this.terrain[i].water;
    }
    return waterFlow;
  }
  getSedimentMap() {
    const sedimentMap = new Float32Array(this.resolution * this.resolution);
    for (let i = 0; i < this.terrain.length; i++) {
      sedimentMap[i] = this.terrain[i].sediment;
    }
    return sedimentMap;
  }
};

// source/src/core/AdvancedErosionSystem.ts
var AdvancedErosionSystem = class {
  constructor(config) {
    __publicField(this, "state");
    __publicField(this, "config");
    __publicField(this, "resolution");
    __publicField(this, "cellSize");
    __publicField(this, "drainage");
    // Cached data for performance
    __publicField(this, "flowAccumulation");
    __publicField(this, "knickpoints");
    __publicField(this, "riverNetwork");
    this.config = {
      streamPowerLaw: {
        incisionConstant: 1e-6,
        areaExponent: 0.5,
        slopeExponent: 1,
        criticalDrainage: 1e3
      },
      diffusion: {
        soilDiffusivity: 0.01,
        thermalDiffusivity: 1e-3,
        criticalSlope: 35 * Math.PI / 180
        // radians
      },
      sedimentTransport: {
        grainSizes: [0.1, 1, 10, 100],
        // mm
        transportCapacity: 1,
        depositionRate: 0.1,
        abrasionRate: 1e-3
      },
      tectonics: {
        upliftRate: 0.1,
        // mm/year scaled
        upliftPattern: "uniform",
        faultLines: []
      },
      climate: {
        precipitation: 1e3,
        // mm/year
        temperature: 15,
        // °C
        vegetationCover: 0.5,
        seasonality: 0.2
      },
      advanced: {
        enableMeandering: true,
        enableMassWasting: true,
        enableGlacialErosion: false,
        enableChemicalWeathering: true,
        enableKnickpointMigration: true,
        timeStep: 100,
        // years
        totalTime: 1e4
        // years
      },
      lithology: {
        hardness: [],
        jointSpacing: [],
        solubility: []
      },
      ...config
    };
    this.resolution = 0;
    this.cellSize = 0;
    this.drainage = [];
    this.knickpoints = [];
    this.riverNetwork = [];
    this.state = {
      elevation: new Float32Array(0),
      drainageArea: new Float32Array(0),
      flowDirection: new Float32Array(0),
      streamPower: new Float32Array(0),
      sedimentThickness: new Float32Array(0),
      rockHardness: new Float32Array(0),
      vegetationCover: new Float32Array(0),
      temperature: new Float32Array(0),
      timeEvolved: 0
    };
    this.flowAccumulation = new Float32Array(0);
  }
  setHeightData(heightData, resolution, realWorldSize) {
    this.resolution = resolution;
    this.cellSize = realWorldSize / resolution;
    const numCells = resolution * resolution;
    this.state.elevation = heightData.slice();
    this.state.drainageArea = new Float32Array(numCells);
    this.state.flowDirection = new Float32Array(numCells);
    this.state.streamPower = new Float32Array(numCells);
    this.state.sedimentThickness = new Float32Array(numCells);
    this.state.timeEvolved = 0;
    this.initializeLithology();
    this.drainage = new Array(numCells);
    for (let i = 0; i < numCells; i++) {
      this.drainage[i] = {
        elevation: this.state.elevation[i],
        drainageArea: 0,
        discharge: 0,
        velocity: 0,
        sedimentLoad: new Array(this.config.sedimentTransport.grainSizes.length).fill(0),
        flowDirection: { x: 0, y: 0 },
        streamPower: 0,
        isChannel: false,
        bankHeight: 0,
        meanderAge: 0
      };
    }
    this.flowAccumulation = new Float32Array(numCells);
    this.calculateFlowAccumulation();
    this.identifyChannels();
  }
  initializeLithology() {
    const numCells = this.resolution * this.resolution;
    if (this.config.lithology.hardness.length === 0) {
      this.state.rockHardness = new Float32Array(numCells);
      for (let i = 0; i < numCells; i++) {
        const y = Math.floor(i / this.resolution);
        const x = i % this.resolution;
        const noise1 = this.perlinNoise(x * 0.01, y * 0.01, 42);
        const noise2 = this.perlinNoise(x * 0.05, y * 0.05, 123);
        this.state.rockHardness[i] = 0.3 + 0.4 * noise1 + 0.3 * noise2;
      }
    }
    this.state.vegetationCover = new Float32Array(numCells);
    for (let i = 0; i < numCells; i++) {
      const elevation = this.state.elevation[i];
      const slope = this.calculateLocalSlope(i);
      let vegCover = this.config.climate.vegetationCover;
      vegCover *= Math.max(0, 1 - elevation / 1e3);
      vegCover *= Math.max(0.1, 1 - slope / (45 * Math.PI / 180));
      this.state.vegetationCover[i] = Math.max(0, Math.min(1, vegCover));
    }
    this.state.temperature = new Float32Array(numCells);
    for (let i = 0; i < numCells; i++) {
      const elevation = this.state.elevation[i];
      this.state.temperature[i] = this.config.climate.temperature - elevation * 6.5 / 1e3;
    }
  }
  applyAdvancedErosion() {
    console.log("Starting advanced geomorphological simulation...");
    const iterations = Math.floor(this.config.advanced.totalTime / this.config.advanced.timeStep);
    for (let iter = 0; iter < iterations; iter++) {
      this.applyTectonicUplift();
      this.calculateFlowAccumulation();
      this.identifyChannels();
      this.applyStreamPowerErosion();
      this.applyHillslopeDiffusion();
      if (this.config.advanced.enableChemicalWeathering) {
        this.applyChemicalWeathering();
      }
      if (this.config.advanced.enableMassWasting) {
        this.applyMassWasting();
      }
      if (this.config.advanced.enableMeandering) {
        this.applyRiverMeandering();
      }
      if (this.config.advanced.enableKnickpointMigration) {
        this.migrateKnickpoints();
      }
      this.simulateSedimentTransport();
      this.state.timeEvolved += this.config.advanced.timeStep;
      if (iter % 10 === 0) {
        const progress = Math.round(iter / iterations * 100);
        console.log(`Geomorphological evolution: ${progress}% (${this.state.timeEvolved} years)`);
      }
    }
    console.log(`Simulation complete: ${this.state.timeEvolved} years of evolution`);
    return this.state.elevation;
  }
  calculateFlowAccumulation() {
    const dirs = [
      [-1, -1],
      [0, -1],
      [1, -1],
      [-1, 0],
      [1, 0],
      [-1, 1],
      [0, 1],
      [1, 1]
    ];
    this.flowAccumulation.fill(1);
    this.state.drainageArea.fill(this.cellSize * this.cellSize);
    const cellsWithElevation = [];
    for (let i = 0; i < this.state.elevation.length; i++) {
      cellsWithElevation.push({ index: i, elevation: this.state.elevation[i] });
    }
    cellsWithElevation.sort((a, b) => b.elevation - a.elevation);
    for (const cell of cellsWithElevation) {
      const idx = cell.index;
      const y = Math.floor(idx / this.resolution);
      const x = idx % this.resolution;
      let steepestSlope = 0;
      let steepestDir = -1;
      for (let d = 0; d < dirs.length; d++) {
        const nx = x + dirs[d][0];
        const ny = y + dirs[d][1];
        if (nx >= 0 && nx < this.resolution && ny >= 0 && ny < this.resolution) {
          const nIdx = ny * this.resolution + nx;
          const slope = (this.state.elevation[idx] - this.state.elevation[nIdx]) / (this.cellSize * Math.sqrt(dirs[d][0] * dirs[d][0] + dirs[d][1] * dirs[d][1]));
          if (slope > steepestSlope) {
            steepestSlope = slope;
            steepestDir = d;
          }
        }
      }
      if (steepestDir >= 0) {
        const nx = x + dirs[steepestDir][0];
        const ny = y + dirs[steepestDir][1];
        const nIdx = ny * this.resolution + nx;
        this.flowAccumulation[nIdx] += this.flowAccumulation[idx];
        this.state.drainageArea[nIdx] += this.state.drainageArea[idx];
        this.state.flowDirection[idx] = steepestDir;
        this.drainage[idx].flowDirection = {
          x: dirs[steepestDir][0],
          y: dirs[steepestDir][1]
        };
      }
    }
  }
  identifyChannels() {
    for (let i = 0; i < this.drainage.length; i++) {
      this.drainage[i].isChannel = this.state.drainageArea[i] > this.config.streamPowerLaw.criticalDrainage;
      if (this.drainage[i].isChannel) {
        const precipitationRate = this.config.climate.precipitation / (365 * 24 * 3600);
        this.drainage[i].discharge = this.state.drainageArea[i] * precipitationRate;
      }
    }
  }
  applyStreamPowerErosion() {
    for (let i = 0; i < this.state.elevation.length; i++) {
      if (!this.drainage[i].isChannel) continue;
      const area = this.state.drainageArea[i];
      const slope = this.calculateLocalSlope(i);
      if (slope <= 0) continue;
      const K = this.config.streamPowerLaw.incisionConstant * this.state.rockHardness[i];
      const m = this.config.streamPowerLaw.areaExponent;
      const n = this.config.streamPowerLaw.slopeExponent;
      const streamPower = K * Math.pow(area, m) * Math.pow(slope, n);
      this.state.streamPower[i] = streamPower;
      const climateMultiplier = this.config.climate.precipitation / 1e3;
      const vegetationProtection = 1 - this.state.vegetationCover[i] * 0.8;
      const erosionRate = streamPower * climateMultiplier * vegetationProtection * this.config.advanced.timeStep;
      this.state.elevation[i] -= erosionRate;
      this.drainage[i].elevation = this.state.elevation[i];
    }
  }
  applyHillslopeDiffusion() {
    const newElevation = this.state.elevation.slice();
    for (let y = 1; y < this.resolution - 1; y++) {
      for (let x = 1; x < this.resolution - 1; x++) {
        const idx = y * this.resolution + x;
        const slope = this.calculateLocalSlope(idx);
        let diffusivity = this.config.diffusion.soilDiffusivity;
        diffusivity *= 1 - this.state.vegetationCover[idx] * 0.5;
        if (this.state.temperature[idx] < 5) {
          diffusivity *= 1.5;
        }
        if (slope > this.config.diffusion.criticalSlope) {
          diffusivity += this.config.diffusion.thermalDiffusivity * (slope - this.config.diffusion.criticalSlope);
        }
        const neighbors = [
          this.state.elevation[idx - this.resolution],
          // up
          this.state.elevation[idx + this.resolution],
          // down  
          this.state.elevation[idx - 1],
          // left
          this.state.elevation[idx + 1]
          // right
        ];
        const laplacian = neighbors.reduce((sum, h) => sum + h, 0) - 4 * this.state.elevation[idx];
        newElevation[idx] += diffusivity * laplacian * this.config.advanced.timeStep / (this.cellSize * this.cellSize);
      }
    }
    this.state.elevation = newElevation;
  }
  applyChemicalWeathering() {
    for (let i = 0; i < this.state.elevation.length; i++) {
      const temperature = this.state.temperature[i];
      const precipitation = this.config.climate.precipitation;
      const temperatureEffect = Math.exp((temperature - 15) / 10);
      const precipitationEffect = Math.min(2, precipitation / 1e3);
      const rockSolubility = this.state.rockHardness[i] < 0.5 ? 2 : 0.5;
      const weatheringRate = 1e-8 * temperatureEffect * precipitationEffect * rockSolubility * this.config.advanced.timeStep;
      this.state.elevation[i] -= weatheringRate;
      if (weatheringRate > 0) {
        this.state.vegetationCover[i] = Math.min(1, this.state.vegetationCover[i] + weatheringRate * 1e3);
      }
    }
  }
  applyMassWasting() {
    const criticalSlope = 35 * Math.PI / 180;
    for (let i = 0; i < this.state.elevation.length; i++) {
      const slope = this.calculateLocalSlope(i);
      if (slope > criticalSlope) {
        const y = Math.floor(i / this.resolution);
        const x = i % this.resolution;
        const flowDir = this.drainage[i].flowDirection;
        const targetX = x + flowDir.x;
        const targetY = y + flowDir.y;
        if (targetX >= 0 && targetX < this.resolution && targetY >= 0 && targetY < this.resolution) {
          const targetIdx = targetY * this.resolution + targetX;
          const slopeExcess = slope - criticalSlope;
          const landslideVolume = slopeExcess * this.cellSize * this.cellSize * 0.1;
          this.state.vegetationCover[i] *= 0.5;
          this.state.elevation[i] -= landslideVolume / (this.cellSize * this.cellSize);
          this.state.elevation[targetIdx] += landslideVolume / (this.cellSize * this.cellSize) * 0.8;
        }
      }
    }
  }
  applyTectonicUplift() {
    const upliftRate = this.config.tectonics.upliftRate * this.config.advanced.timeStep / 1e3;
    for (let i = 0; i < this.state.elevation.length; i++) {
      let uplift = upliftRate;
      switch (this.config.tectonics.upliftPattern) {
        case "dome":
          const centerX = this.resolution / 2;
          const centerY = this.resolution / 2;
          const x = i % this.resolution;
          const y = Math.floor(i / this.resolution);
          const distFromCenter = Math.sqrt((x - centerX) ** 2 + (y - centerY) ** 2) / (this.resolution / 2);
          uplift *= Math.max(0, 1 - distFromCenter);
          break;
        case "ridge":
          const ridgeY = this.resolution / 2;
          const currentY = Math.floor(i / this.resolution);
          const distFromRidge = Math.abs(currentY - ridgeY) / (this.resolution / 2);
          uplift *= Math.max(0, 1 - distFromRidge);
          break;
        case "random":
          uplift *= 0.5 + Math.random();
          break;
      }
      this.state.elevation[i] += uplift;
    }
    for (const fault of this.config.tectonics.faultLines) {
      this.applyFaultOffset(fault);
    }
  }
  applyFaultOffset(fault) {
    const dx = fault.x2 - fault.x1;
    const dy = fault.y2 - fault.y1;
    const length = Math.sqrt(dx * dx + dy * dy);
    for (let i = 0; i < this.state.elevation.length; i++) {
      const x = i % this.resolution;
      const y = Math.floor(i / this.resolution);
      const distToFault = Math.abs(dy * x - dx * y + fault.x2 * fault.y1 - fault.y2 * fault.x1) / length;
      if (distToFault < 5) {
        const crossProduct = (x - fault.x1) * dy - (y - fault.y1) * dx;
        const offset = crossProduct > 0 ? fault.offset : -fault.offset;
        this.state.elevation[i] += offset * this.config.advanced.timeStep / 1e3;
      }
    }
  }
  applyRiverMeandering() {
    for (let i = 0; i < this.drainage.length; i++) {
      if (!this.drainage[i].isChannel) continue;
      const discharge = this.drainage[i].discharge;
      if (discharge < 1) continue;
      this.drainage[i].meanderAge += this.config.advanced.timeStep;
      if (this.drainage[i].meanderAge > 1e3) {
        const y = Math.floor(i / this.resolution);
        const x = i % this.resolution;
        const lateralDir = Math.random() > 0.5 ? 1 : -1;
        const perpX = -this.drainage[i].flowDirection.y * lateralDir;
        const perpY = this.drainage[i].flowDirection.x * lateralDir;
        const targetX = x + perpX;
        const targetY = y + perpY;
        if (targetX >= 0 && targetX < this.resolution && targetY >= 0 && targetY < this.resolution) {
          const targetIdx = targetY * this.resolution + targetX;
          const erosionAmount = discharge * 1e-8 * this.config.advanced.timeStep;
          this.state.elevation[targetIdx] -= erosionAmount;
          this.drainage[i].bankHeight += erosionAmount * 0.5;
        }
      }
    }
  }
  migrateKnickpoints() {
    for (let i = 0; i < this.drainage.length; i++) {
      if (!this.drainage[i].isChannel) continue;
      const slope = this.calculateLocalSlope(i);
      if (slope > 0.1) {
        const migrationRate = this.state.streamPower[i] * 1e-6 * this.config.advanced.timeStep;
        for (let j = 0; j < this.drainage.length; j++) {
          const flowDir = this.state.flowDirection[j];
          const y = Math.floor(j / this.resolution);
          const x = j % this.resolution;
          const dirs = [
            [-1, -1],
            [0, -1],
            [1, -1],
            [-1, 0],
            [1, 0],
            [-1, 1],
            [0, 1],
            [1, 1]
          ];
          if (flowDir >= 0 && flowDir < dirs.length) {
            const targetX = x + dirs[flowDir][0];
            const targetY = y + dirs[flowDir][1];
            const targetIdx = targetY * this.resolution + targetX;
            if (targetIdx === i) {
              this.state.elevation[j] -= migrationRate;
            }
          }
        }
      }
    }
  }
  simulateSedimentTransport() {
    for (let i = 0; i < this.drainage.length; i++) {
      if (!this.drainage[i].isChannel) continue;
      const velocity = Math.sqrt(this.drainage[i].discharge / (this.cellSize * 1));
      for (let grainIdx = 0; grainIdx < this.config.sedimentTransport.grainSizes.length; grainIdx++) {
        const grainSize = this.config.sedimentTransport.grainSizes[grainIdx];
        const criticalVelocity = this.calculateCriticalVelocity(grainSize);
        if (velocity > criticalVelocity) {
          const entrainmentRate = (velocity - criticalVelocity) * 1e-3 * this.config.advanced.timeStep;
          this.drainage[i].sedimentLoad[grainIdx] += entrainmentRate;
          this.state.elevation[i] -= entrainmentRate / 10;
        } else if (velocity < criticalVelocity * 0.5) {
          const depositionAmount = this.drainage[i].sedimentLoad[grainIdx] * this.config.sedimentTransport.depositionRate;
          this.drainage[i].sedimentLoad[grainIdx] -= depositionAmount;
          this.state.elevation[i] += depositionAmount / 10;
          this.state.sedimentThickness[i] += depositionAmount / 10;
        }
        this.drainage[i].sedimentLoad[grainIdx] *= 1 - this.config.sedimentTransport.abrasionRate;
      }
    }
  }
  calculateCriticalVelocity(grainSize) {
    if (grainSize < 0.1) return 0.1;
    return 0.01 * Math.sqrt(grainSize);
  }
  calculateLocalSlope(index) {
    const y = Math.floor(index / this.resolution);
    const x = index % this.resolution;
    if (x === 0 || x === this.resolution - 1 || y === 0 || y === this.resolution - 1) {
      return 0;
    }
    const dzdx = (this.state.elevation[index + 1] - this.state.elevation[index - 1]) / (2 * this.cellSize);
    const dzdy = (this.state.elevation[index + this.resolution] - this.state.elevation[index - this.resolution]) / (2 * this.cellSize);
    return Math.sqrt(dzdx * dzdx + dzdy * dzdy);
  }
  perlinNoise(x, y, seed) {
    let value = 0;
    let amplitude = 1;
    let frequency = 1;
    for (let i = 0; i < 4; i++) {
      value += amplitude * Math.sin(frequency * x + seed) * Math.cos(frequency * y + seed * 2);
      amplitude *= 0.5;
      frequency *= 2;
    }
    return (value + 1) / 2;
  }
  updateConfig(newConfig) {
    this.config = { ...this.config, ...newConfig };
  }
  getConfig() {
    return { ...this.config };
  }
  getErosionResults() {
    return {
      elevation: this.state.elevation,
      drainageArea: this.state.drainageArea,
      streamPower: this.state.streamPower,
      sedimentThickness: this.state.sedimentThickness,
      vegetationCover: this.state.vegetationCover,
      timeEvolved: this.state.timeEvolved,
      riverNetwork: this.riverNetwork,
      knickpoints: this.knickpoints
    };
  }
  // Specialized erosion patterns
  simulateGlacialErosion() {
    console.log("Glacial erosion simulation not yet implemented");
  }
  createRealisticRiverNetwork() {
    this.riverNetwork = [];
    for (let i = 0; i < this.drainage.length; i++) {
      if (this.drainage[i].isChannel && this.state.drainageArea[i] > this.config.streamPowerLaw.criticalDrainage * 2) {
        const river = this.traceRiverPath(i);
        if (river.length > 10) {
          this.riverNetwork.push(river);
        }
      }
    }
  }
  traceRiverPath(startIndex) {
    const path = [];
    let currentIndex = startIndex;
    while (currentIndex >= 0 && currentIndex < this.drainage.length) {
      const y = Math.floor(currentIndex / this.resolution);
      const x = currentIndex % this.resolution;
      path.push({ x, y });
      const flowDir = this.state.flowDirection[currentIndex];
      if (flowDir < 0) break;
      const dirs = [
        [-1, -1],
        [0, -1],
        [1, -1],
        [-1, 0],
        [1, 0],
        [-1, 1],
        [0, 1],
        [1, 1]
      ];
      const nextX = x + dirs[flowDir][0];
      const nextY = y + dirs[flowDir][1];
      if (nextX < 0 || nextX >= this.resolution || nextY < 0 || nextY >= this.resolution) break;
      currentIndex = nextY * this.resolution + nextX;
      if (path.length > 1e3) break;
    }
    return path;
  }
};

// source/src/core/TerrainMaterial.ts
import * as THREE2 from "three";
var TerrainMaterial = class {
  constructor() {
    __publicField(this, "material");
    __publicField(this, "textures", {});
    __publicField(this, "noiseTexture");
    this.createNoiseTexture();
    this.loadTextures();
    this.material = this.createAdvancedMaterial();
  }
  createNoiseTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext("2d");
    const imageData = ctx.createImageData(512, 512);
    const data = imageData.data;
    for (let y = 0; y < 512; y++) {
      for (let x = 0; x < 512; x++) {
        let noise = 0;
        let amplitude = 1;
        let frequency = 0.01;
        for (let octave = 0; octave < 4; octave++) {
          noise += this.simpleNoise(x * frequency, y * frequency) * amplitude;
          amplitude *= 0.5;
          frequency *= 2;
        }
        noise = (noise + 1) * 0.5;
        noise = Math.max(0, Math.min(1, noise));
        const value = Math.floor(noise * 255);
        const index = (y * 512 + x) * 4;
        data[index] = value;
        data[index + 1] = value;
        data[index + 2] = value;
        data[index + 3] = 255;
      }
    }
    ctx.putImageData(imageData, 0, 0);
    this.noiseTexture = new THREE2.CanvasTexture(canvas);
    this.noiseTexture.wrapS = THREE2.RepeatWrapping;
    this.noiseTexture.wrapT = THREE2.RepeatWrapping;
    this.noiseTexture.needsUpdate = true;
  }
  simpleNoise(x, y) {
    const a = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return 2 * (a - Math.floor(a)) - 1;
  }
  loadTextures() {
    const loader = new THREE2.TextureLoader();
    this.createFallbackTextures();
    const terrainTypes = ["soil", "grass", "rock", "snow"];
    const textureTypes = ["diffuse", "normal"];
    terrainTypes.forEach((terrain) => {
      textureTypes.forEach((type) => {
        const texturePath = `src/textures/${terrain}_${type}.jpg`;
        loader.load(
          texturePath,
          (texture) => {
            console.log(`Loaded texture: ${texturePath}`);
            this.textures[`${terrain}_${type}`] = texture;
            this.configureTexture(texture);
            if (this.material && this.material.uniforms[`${terrain}${type.charAt(0).toUpperCase() + type.slice(1)}`]) {
              this.material.uniforms[`${terrain}${type.charAt(0).toUpperCase() + type.slice(1)}`].value = texture;
            }
          },
          void 0,
          (error) => {
            console.warn(`Failed to load texture: ${texturePath}, using fallback`);
          }
        );
      });
    });
  }
  createFallbackTextures() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
    this.createNoiseTexture2D(ctx, "#8B4513", "#654321");
    this.textures.soil_diffuse = new THREE2.CanvasTexture(canvas);
    this.configureTexture(this.textures.soil_diffuse);
    this.createNormalTexture2D(ctx);
    this.textures.soil_normal = new THREE2.CanvasTexture(canvas);
    this.configureTexture(this.textures.soil_normal);
    this.createNoiseTexture2D(ctx, "#228B22", "#006400");
    this.textures.grass_diffuse = new THREE2.CanvasTexture(canvas);
    this.configureTexture(this.textures.grass_diffuse);
    this.createNormalTexture2D(ctx);
    this.textures.grass_normal = new THREE2.CanvasTexture(canvas);
    this.configureTexture(this.textures.grass_normal);
    this.createNoiseTexture2D(ctx, "#696969", "#2F4F4F");
    this.textures.rock_diffuse = new THREE2.CanvasTexture(canvas);
    this.configureTexture(this.textures.rock_diffuse);
    this.createNormalTexture2D(ctx);
    this.textures.rock_normal = new THREE2.CanvasTexture(canvas);
    this.configureTexture(this.textures.rock_normal);
    this.createNoiseTexture2D(ctx, "#FFFAFA", "#F0F8FF");
    this.textures.snow_diffuse = new THREE2.CanvasTexture(canvas);
    this.configureTexture(this.textures.snow_diffuse);
    this.createNormalTexture2D(ctx);
    this.textures.snow_normal = new THREE2.CanvasTexture(canvas);
    this.configureTexture(this.textures.snow_normal);
  }
  createNoiseTexture2D(ctx, color1, color2) {
    const imageData = ctx.createImageData(256, 256);
    const data = imageData.data;
    const c1 = this.hexToRgb(color1);
    const c2 = this.hexToRgb(color2);
    for (let i = 0; i < data.length; i += 4) {
      const noise = Math.random();
      const r = Math.floor(c1.r + (c2.r - c1.r) * noise);
      const g = Math.floor(c1.g + (c2.g - c1.g) * noise);
      const b = Math.floor(c1.b + (c2.b - c1.b) * noise);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
    ctx.putImageData(imageData, 0, 0);
  }
  createNormalTexture2D(ctx) {
    ctx.fillStyle = "#8080FF";
    ctx.fillRect(0, 0, 256, 256);
  }
  hexToRgb(hex) {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? {
      r: parseInt(result[1], 16),
      g: parseInt(result[2], 16),
      b: parseInt(result[3], 16)
    } : { r: 128, g: 128, b: 128 };
  }
  configureTexture(texture) {
    texture.wrapS = THREE2.RepeatWrapping;
    texture.wrapT = THREE2.RepeatWrapping;
    texture.minFilter = THREE2.LinearMipmapLinearFilter;
    texture.magFilter = THREE2.LinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
  }
  createAdvancedMaterial() {
    const vertexShader = `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldNormal;
      varying vec3 vPosition;
      varying vec3 vWorldPosition;
      varying vec3 vViewPosition;
      varying mat3 vNormalMatrix;
      varying float vHeight;

      void main() {
        vUv = uv;
        vHeight = position.z;
        vNormal = normalize(normalMatrix * normal);
        // Calculate world-space normal for triplanar mapping
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vPosition = position;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        
        vec4 modelViewPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPosition = -modelViewPosition.xyz;
        vNormalMatrix = normalMatrix;
        
        gl_Position = projectionMatrix * modelViewPosition;
      }
    `;
    const fragmentShader = `
      uniform sampler2D soilDiffuse;
      uniform sampler2D soilNormal;
      uniform sampler2D grassDiffuse;
      uniform sampler2D grassNormal;
      uniform sampler2D rockDiffuse;
      uniform sampler2D rockNormal;
      uniform sampler2D snowDiffuse;
      uniform sampler2D snowNormal;
      uniform sampler2D noiseTexture;

      uniform float minHeight;
      uniform float maxHeight;
      uniform float textureScale;
      uniform float detailScale;
      uniform float normalScale;
      uniform bool enableTriplanar;
      uniform bool enableTextureBombing;
      uniform bool enableMicroMacro;

      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldNormal;
      varying vec3 vPosition;
      varying vec3 vWorldPosition;
      varying vec3 vViewPosition;
      varying mat3 vNormalMatrix;
      varying float vHeight;

      // Advanced triplanar mapping function
      vec4 triplanarMapping(sampler2D tex, vec3 worldPos, vec3 worldNormal, float scale) {
        // Use absolute world-space normal for blending weights
        vec3 blending = abs(worldNormal);
        
        // Apply sharper blending with proper falloff to reduce seams
        blending = max(blending - 0.2, 0.0);
        blending = pow(blending, vec3(4.0));
        blending = blending / (blending.x + blending.y + blending.z + 0.00001);
        
        // Sample textures with world coordinates
        vec3 scaledPos = worldPos * scale;
        
        // X-axis projection (YZ plane)
        vec4 xProjection = texture2D(tex, scaledPos.yz);
        
        // Y-axis projection (XZ plane) 
        vec4 yProjection = texture2D(tex, scaledPos.xz);
        
        // Z-axis projection (XY plane)
        vec4 zProjection = texture2D(tex, scaledPos.xy);
        
        // Blend the projections
        return xProjection * blending.x + yProjection * blending.y + zProjection * blending.z;
      }

      // Texture bombing (micro-detail variation)
      vec4 textureBomb(sampler2D tex, vec2 uv, float scale) {
        // Get noise value at reduced frequency
        vec2 noiseCoord = uv * 0.3;
        vec2 offset = texture2D(noiseTexture, noiseCoord).xy * 2.0 - 1.0;
        
        // Adjust offset based on scale
        offset *= 0.05;
        
        // Apply random offset
        vec2 bombUv = uv * scale + offset;
        
        return texture2D(tex, bombUv);
      }

      // Height-based blend function
      float heightBlend(float height1, float height2, float blend) {
        return smoothstep(height1 - blend, height1 + blend, height2);
      }

      // Combined texture sampling with all techniques
      vec4 getTexture(sampler2D tex, vec3 worldPos, vec3 worldNormal, float scale, vec2 uv) {
        if (enableTriplanar) {
          return triplanarMapping(tex, worldPos, worldNormal, scale);
        } else if (enableTextureBombing) {
          return textureBomb(tex, uv, scale);
        } else {
          return texture2D(tex, uv * scale);
        }
      }

      // Advanced normal mapping
      vec3 getNormal(sampler2D normalMap, vec3 pos, vec3 normal, float scale, vec2 uv) {
        vec4 packedNormal;
        
        if (enableTriplanar) {
          packedNormal = triplanarMapping(normalMap, pos, vWorldNormal, scale);
        } else if (enableTextureBombing) {
          packedNormal = textureBomb(normalMap, uv, scale);
        } else {
          packedNormal = texture2D(normalMap, uv * scale);
        }
        
        vec3 normalFromMap = normalize(packedNormal.rgb * 2.0 - 1.0);
        
        // Calculate tangent space
        vec3 N = normalize(normal);
        vec3 T = normalize(cross(N, vec3(0.0, 0.0, 1.0)));
        if (length(T) < 0.1) {
          T = normalize(cross(N, vec3(1.0, 0.0, 0.0)));
        }
        vec3 B = normalize(cross(N, T));
        mat3 TBN = mat3(T, B, N);
        
        return normalize(TBN * normalFromMap);
      }

      void main() {
        // Normalize height
        float heightRange = maxHeight - minHeight;
        float normalizedHeight = heightRange > 0.0 ? (vHeight - minHeight) / heightRange : 0.5;
        normalizedHeight = clamp(normalizedHeight, 0.0, 1.0);
        
        // Blend factors for material transitions
        float blendRange = 0.1;
        
        // Calculate blend weights
        float snowWeight = heightBlend(0.85, normalizedHeight, blendRange);
        float rockWeight = heightBlend(0.6, normalizedHeight, blendRange) * (1.0 - snowWeight);
        float grassWeight = heightBlend(0.3, normalizedHeight, blendRange) * (1.0 - snowWeight) * (1.0 - rockWeight);
        float soilWeight = heightBlend(0.1, normalizedHeight, blendRange) * (1.0 - snowWeight) * (1.0 - rockWeight) * (1.0 - grassWeight);
        
        // Normalize weights
        float totalWeight = snowWeight + rockWeight + grassWeight + soilWeight;
        if (totalWeight > 0.0) {
          snowWeight /= totalWeight;
          rockWeight /= totalWeight;
          grassWeight /= totalWeight;
          soilWeight /= totalWeight;
        } else {
          soilWeight = 1.0;
        }
        
        // Micro-macro texturing
        vec4 soilColor, grassColor, rockColor, snowColor;
        
        if (enableMicroMacro) {
          // Macro texture (overall appearance)
          vec4 soilMacro = getTexture(soilDiffuse, vWorldPosition, vWorldNormal, textureScale, vUv);
          vec4 grassMacro = getTexture(grassDiffuse, vWorldPosition, vWorldNormal, textureScale, vUv);
          vec4 rockMacro = getTexture(rockDiffuse, vWorldPosition, vWorldNormal, textureScale, vUv);
          vec4 snowMacro = getTexture(snowDiffuse, vWorldPosition, vWorldNormal, textureScale, vUv);
          
          // Detail texture (fine details)
          vec4 soilDetail = getTexture(soilDiffuse, vWorldPosition, vWorldNormal, detailScale, vUv);
          vec4 grassDetail = getTexture(grassDiffuse, vWorldPosition, vWorldNormal, detailScale, vUv);
          vec4 rockDetail = getTexture(rockDiffuse, vWorldPosition, vWorldNormal, detailScale, vUv);
          vec4 snowDetail = getTexture(snowDiffuse, vWorldPosition, vWorldNormal, detailScale, vUv);
          
          // Blend macro and micro details
          float detailBlend = 0.3;
          soilColor = mix(soilMacro, soilDetail, detailBlend);
          grassColor = mix(grassMacro, grassDetail, detailBlend);
          rockColor = mix(rockMacro, rockDetail, detailBlend);
          snowColor = mix(snowMacro, snowDetail, detailBlend);
        } else {
          // Single scale texturing
          soilColor = getTexture(soilDiffuse, vWorldPosition, vWorldNormal, textureScale, vUv);
          grassColor = getTexture(grassDiffuse, vWorldPosition, vWorldNormal, textureScale, vUv);
          rockColor = getTexture(rockDiffuse, vWorldPosition, vWorldNormal, textureScale, vUv);
          snowColor = getTexture(snowDiffuse, vWorldPosition, vWorldNormal, textureScale, vUv);
        }
        
        // Final color blend
        vec4 finalColor = 
          soilColor * soilWeight +
          grassColor * grassWeight +
          rockColor * rockWeight +
          snowColor * snowWeight;
          
        // Slope-based blending for more realism
        float slope = 1.0 - vWorldNormal.y;
        float slopeBlend = 0.4;
        float slopeRockWeight = smoothstep(0.4, 0.7, slope);
        finalColor = mix(finalColor, rockColor, slopeRockWeight * slopeBlend);
        
        // Get blended normal maps
        vec3 soilNormalMap = getNormal(soilNormal, vWorldPosition, vNormal, textureScale, vUv);
        vec3 grassNormalMap = getNormal(grassNormal, vWorldPosition, vNormal, textureScale, vUv);
        vec3 rockNormalMap = getNormal(rockNormal, vWorldPosition, vNormal, textureScale, vUv);
        vec3 snowNormalMap = getNormal(snowNormal, vWorldPosition, vNormal, textureScale, vUv);
        
        vec3 blendedNormal = normalize(
          soilNormalMap * soilWeight +
          grassNormalMap * grassWeight +
          rockNormalMap * rockWeight +
          snowNormalMap * snowWeight
        );
        
        // Enhanced lighting
        vec3 lightDir = normalize(vec3(1.0, 1.0, 0.5));
        float diffuse = max(dot(blendedNormal, lightDir), 0.0);
        vec3 ambient = vec3(0.3);
        
        // Specular reflection
        vec3 viewDir = normalize(vViewPosition);
        vec3 halfDir = normalize(lightDir + viewDir);
        float specular = pow(max(dot(blendedNormal, halfDir), 0.0), 64.0) * 0.2;
        
        // Apply lighting
        vec3 lighting = ambient + diffuse * vec3(1.0) + specular * vec3(1.0);
        vec3 litColor = finalColor.rgb * lighting;
        
        gl_FragColor = vec4(litColor, 1.0);
      }
    `;
    const material = new THREE2.ShaderMaterial({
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
        noiseTexture: { value: this.noiseTexture },
        minHeight: { value: 0 },
        maxHeight: { value: 100 },
        textureScale: { value: 0.1 },
        detailScale: { value: 0.5 },
        normalScale: { value: 1 },
        enableTriplanar: { value: true },
        enableTextureBombing: { value: false },
        enableMicroMacro: { value: true }
      },
      side: THREE2.DoubleSide
    });
    return material;
  }
  getMaterial() {
    return this.material;
  }
  updateHeightRange(minHeight, maxHeight) {
    this.material.uniforms.minHeight.value = minHeight;
    this.material.uniforms.maxHeight.value = maxHeight;
  }
  setTriplanarEnabled(enabled) {
    this.material.uniforms.enableTriplanar.value = enabled;
    this.material.uniforms.enableTextureBombing.value = false;
  }
  setTextureBombingEnabled(enabled) {
    this.material.uniforms.enableTextureBombing.value = enabled;
    this.material.uniforms.enableTriplanar.value = false;
  }
  setMicroMacroEnabled(enabled) {
    this.material.uniforms.enableMicroMacro.value = enabled;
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
  dispose() {
    this.material.dispose();
    this.noiseTexture.dispose();
    Object.values(this.textures).forEach((texture) => texture.dispose());
  }
};

// source/src/core/TerrainBuilder.ts
var PROJECT_VERSION = "1.0.0";
var TerrainBuilder = class {
  constructor(canvas) {
    __publicField(this, "canvas");
    __publicField(this, "scene");
    __publicField(this, "camera");
    __publicField(this, "renderer");
    __publicField(this, "controls");
    __publicField(this, "terrain", null);
    __publicField(this, "terrainMaterial");
    __publicField(this, "advancedTerrainGenerator");
    __publicField(this, "brushSystem");
    __publicField(this, "erosionSystem");
    __publicField(this, "advancedErosionSystem");
    __publicField(this, "gridHelper", null);
    __publicField(this, "mode", "orbit");
    __publicField(this, "noisePreviewCanvas");
    __publicField(this, "config", {
      size: 5,
      // 5km
      resolution: 256,
      // Reduced for better performance
      seed: Math.floor(Math.random() * 1e6),
      // Redesigned advanced terrain controls
      geologicalComplexity: 1,
      domainWarping: 0.5,
      reliefAmplitude: 2,
      featureScale: 1.5,
      terrainType: "continental" /* CONTINENTAL */,
      // Advanced mode settings
      advancedMode: true
    });
    __publicField(this, "updateTimeout", null);
    __publicField(this, "animate", () => {
      requestAnimationFrame(this.animate);
      this.controls.update();
      this.brushSystem.update(this.camera);
      this.renderer.render(this.scene, this.camera);
    });
    this.canvas = canvas;
    this.scene = new THREE3.Scene();
    const viewportSize = this.getViewportSize();
    this.camera = new THREE3.PerspectiveCamera(
      75,
      viewportSize.width / viewportSize.height,
      0.1,
      1e4
    );
    this.renderer = new THREE3.WebGLRenderer({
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
    const viewportSize = this.getViewportSize();
    this.renderer.setSize(viewportSize.width, viewportSize.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(8900331, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE3.PCFSoftShadowMap;
    this.camera.position.set(0, 800, 600);
    this.camera.lookAt(0, 0, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.minDistance = 10;
    this.controls.maxDistance = 5e3;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.1;
    this.controls.target.set(0, 0, 0);
    this.setupSkybox();
    this.setupLights();
    this.setupGrid();
    document.addEventListener("keydown", (event) => {
      if (event.key === "Tab") {
        event.preventDefault();
        const currentMode = this.getMode();
        const newMode = currentMode === "orbit" ? "brush" : "orbit";
        this.setMode(newMode);
        const modeToggle = document.getElementById("modeToggle");
        if (modeToggle) {
          modeToggle.textContent = `Mode: ${newMode.charAt(0).toUpperCase() + newMode.slice(1)}`;
          modeToggle.style.background = newMode === "orbit" ? "#0066cc" : "#cc6600";
        }
      }
    });
    this.animate();
    if (typeof ResizeObserver !== "undefined" && this.canvas.parentElement) {
      const resizeObserver = new ResizeObserver(() => this.resize());
      resizeObserver.observe(this.canvas.parentElement);
    }
  }
  getViewportSize() {
    const parent = this.canvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth - 300;
    const height = parent ? parent.clientHeight : window.innerHeight;
    return {
      width: Math.max(1, width),
      height: Math.max(1, height)
    };
  }
  setupSkybox() {
    const textureLoader = new THREE3.TextureLoader();
    const skyboxTexture = textureLoader.load("src/textures/skybox.png", (texture) => {
      texture.mapping = THREE3.EquirectangularReflectionMapping;
      this.scene.background = texture;
    });
  }
  setupLights() {
    const ambientLight = new THREE3.AmbientLight(4210752, 1);
    this.scene.add(ambientLight);
    const hemisphereLight = new THREE3.HemisphereLight(
      16777147,
      // Sky color
      526368,
      // Ground color
      0.7
      // Intensity
    );
    this.scene.add(hemisphereLight);
    const sunLight = new THREE3.DirectionalLight(16777195, 1);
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
    const fillLight = new THREE3.DirectionalLight(12767743, 0.3);
    fillLight.position.set(-50, 100, -50);
    fillLight.castShadow = false;
    this.scene.add(fillLight);
  }
  setupGrid() {
    const gridHelper = new THREE3.GridHelper(
      this.config.size * 1e3,
      50,
      8947848,
      4473924
    );
    gridHelper.position.y = -0.1;
    this.scene.add(gridHelper);
    this.gridHelper = gridHelper;
  }
  createNoisePreviewCanvas() {
    const canvas = document.createElement("canvas");
    canvas.id = "noisePreview";
    canvas.width = 150;
    canvas.height = 150;
    canvas.style.position = "absolute";
    canvas.style.top = "50px";
    canvas.style.left = "10px";
    canvas.style.border = "2px solid #444";
    canvas.style.borderRadius = "8px";
    canvas.style.zIndex = "1000";
    canvas.style.background = "#222";
    document.body.appendChild(canvas);
    return canvas;
  }
  updateNoisePreview() {
    const ctx = this.noisePreviewCanvas.getContext("2d");
    const imageData = ctx.createImageData(150, 150);
    const data = imageData.data;
    if (this.terrain && this.brushSystem.getHeightData) {
      const heightData = this.brushSystem.getHeightData();
      const sourceRes = this.config.resolution;
      const scale = sourceRes / 150;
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
      for (let y = 0; y < 150; y++) {
        for (let x = 0; x < 150; x++) {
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
    this.buildTerrainFromHeights(heightData);
  }
  buildTerrainFromHeights(heightData) {
    if (this.terrain) {
      this.scene.remove(this.terrain);
      if (this.terrain.geometry) {
        this.terrain.geometry.dispose();
      }
      if (Array.isArray(this.terrain.material)) {
        this.terrain.material.forEach((mat) => mat.dispose());
      } else if (this.terrain.material) {
        this.terrain.material.dispose();
      }
      this.terrain = null;
    }
    const geometry = new THREE3.PlaneGeometry(
      this.config.size * 1e3,
      this.config.size * 1e3,
      this.config.resolution - 1,
      this.config.resolution - 1
    );
    const vertices = geometry.attributes.position.array;
    for (let i = 0; i < heightData.length; i++) {
      vertices[i * 3 + 2] = heightData[i];
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.computeVertexNormals();
    let minHeight = Infinity;
    let maxHeight = -Infinity;
    let heightSum = 0;
    for (let i = 0; i < heightData.length; i++) {
      const height = heightData[i];
      if (height < minHeight) minHeight = height;
      if (height > maxHeight) maxHeight = height;
      heightSum += height;
    }
    this.terrainMaterial.updateHeightRange(minHeight, maxHeight);
    const material = this.terrainMaterial.getMaterial();
    this.terrain = new THREE3.Mesh(geometry, material);
    this.terrain.rotation.x = -Math.PI / 2;
    const avgHeight = heightSum / heightData.length;
    this.terrain.position.y = -avgHeight * 0.5;
    this.terrain.receiveShadow = true;
    this.scene.add(this.terrain);
    if (this.gridHelper) {
      this.gridHelper.position.y = -avgHeight * 0.5 - 0.1;
    }
    this.brushSystem.setTerrain(this.terrain, heightData, this.config.resolution);
    this.updateNoisePreview();
  }
  setMode(mode) {
    this.mode = mode;
    this.controls.enabled = mode === "orbit";
    if (mode === "orbit") {
      this.canvas.style.cursor = "grab";
      this.brushSystem.setActive(false);
    } else {
      this.canvas.style.cursor = "crosshair";
      this.brushSystem.setActive(true);
    }
  }
  getMode() {
    return this.mode;
  }
  updateConfig(newConfig) {
    const oldConfig = { ...this.config };
    this.config = { ...this.config, ...newConfig };
    if (newConfig.seed !== void 0 && newConfig.seed !== oldConfig.seed) {
      this.advancedTerrainGenerator.setSeed(newConfig.seed);
    }
    if (this.updateTimeout) {
      clearTimeout(this.updateTimeout);
    }
    this.updateTimeout = setTimeout(() => {
      try {
        this.generateTerrain();
      } catch (error) {
        console.error("Error generating terrain:", error);
        this.config = oldConfig;
      } finally {
        this.updateTimeout = null;
      }
    }, 100);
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
    const { width, height } = this.getViewportSize();
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }
  exportHeightmap() {
    return this.advancedTerrainGenerator.exportHeightmapAsImage(
      this.brushSystem.getHeightData()
    );
  }
  exportProject() {
    const projectData = {
      version: PROJECT_VERSION,
      config: this.config,
      gridVisible: this.isGridVisible(),
      heightData: Array.from(this.brushSystem.getHeightData()),
      seed: this.advancedTerrainGenerator.getSeed(),
      timestamp: Date.now()
    };
    return JSON.stringify(projectData, null, 2);
  }
  importProject(jsonText) {
    const validated = this.validateProjectFile(jsonText);
    if (this.updateTimeout) {
      clearTimeout(this.updateTimeout);
      this.updateTimeout = null;
    }
    this.config = { ...validated.config };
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
    this.buildTerrainFromHeights(validated.heightData);
    this.toggleGrid(validated.gridVisible);
  }
  validateProjectFile(jsonText) {
    if (typeof jsonText !== "string" || jsonText.trim().length === 0) {
      throw new Error("Project file is empty.");
    }
    let data;
    try {
      data = JSON.parse(jsonText);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Project file is not valid JSON: ${detail}`);
    }
    if (typeof data !== "object" || data === null || Array.isArray(data)) {
      throw new Error("Project file must contain a JSON object.");
    }
    const project = data;
    if (project.version !== PROJECT_VERSION) {
      throw new Error(`Unsupported project version ${JSON.stringify(project.version)}. Expected "${PROJECT_VERSION}".`);
    }
    if (typeof project.config !== "object" || project.config === null || Array.isArray(project.config)) {
      throw new Error('Project is missing a valid "config" object.');
    }
    const config = project.config;
    const requireNumber = (field, min, max, integer) => {
      const value = config[field];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new Error(`Config field "${field}" is missing or not a finite number.`);
      }
      if (integer && !Number.isInteger(value)) {
        throw new Error(`Config field "${field}" must be an integer.`);
      }
      if (value < min || value > max) {
        throw new Error(`Config field "${field}" must be between ${min} and ${max} (got ${value}).`);
      }
      return value;
    };
    const size = requireNumber("size", 1, 20, false);
    const resolution = requireNumber("resolution", 2, 1024, true);
    const seed = requireNumber("seed", Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, true);
    const geologicalComplexity = requireNumber("geologicalComplexity", 0, 2, false);
    const domainWarping = requireNumber("domainWarping", 0, 1, false);
    const reliefAmplitude = requireNumber("reliefAmplitude", 0.2, 4, false);
    const featureScale = requireNumber("featureScale", 0.1, 3, false);
    const terrainType = config.terrainType;
    const validTerrainTypes = Object.values(TerrainType);
    if (typeof terrainType !== "string" || !validTerrainTypes.includes(terrainType)) {
      throw new Error(`Config field "terrainType" is missing or invalid. Expected one of: ${validTerrainTypes.join(", ")}.`);
    }
    if (typeof config.advancedMode !== "boolean") {
      throw new Error('Config field "advancedMode" is missing or not a boolean.');
    }
    if (typeof project.gridVisible !== "boolean") {
      throw new Error('Project field "gridVisible" is missing or not a boolean.');
    }
    if (!Array.isArray(project.heightData)) {
      throw new Error('Project field "heightData" is missing or not an array.');
    }
    const expectedLength = resolution * resolution;
    if (project.heightData.length !== expectedLength) {
      throw new Error(`Height array length mismatch: expected ${expectedLength} values for resolution ${resolution}, got ${project.heightData.length}.`);
    }
    const heightData = new Float32Array(expectedLength);
    for (let i = 0; i < expectedLength; i++) {
      const value = project.heightData[i];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new Error(`Height value at index ${i} is not a finite number.`);
      }
      heightData[i] = value;
    }
    return {
      config: {
        size,
        resolution,
        seed,
        geologicalComplexity,
        domainWarping,
        reliefAmplitude,
        featureScale,
        terrainType,
        advancedMode: config.advancedMode
      },
      heightData,
      gridVisible: project.gridVisible
    };
  }
  randomizeSeed() {
    this.config.seed = Math.floor(Math.random() * 1e6);
    this.advancedTerrainGenerator.setSeed(this.config.seed);
    this.generateTerrain();
  }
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
      if (Array.isArray(this.terrain.material)) {
        this.terrain.material.forEach((mat) => mat.dispose());
      } else if (this.terrain.material) {
        this.terrain.material.dispose();
      }
    }
    this.terrainMaterial.dispose();
    if (this.noisePreviewCanvas && this.noisePreviewCanvas.parentNode) {
      document.body.removeChild(this.noisePreviewCanvas);
    }
    this.controls.dispose();
  }
  toggleGrid(visible) {
    if (this.gridHelper) {
      this.gridHelper.visible = visible !== void 0 ? visible : !this.gridHelper.visible;
    }
  }
  isGridVisible() {
    return this.gridHelper ? this.gridHelper.visible : false;
  }
  // Erosion System Methods
  applyErosion(erosionConfig) {
    if (!this.terrain) {
      console.warn("No terrain available for erosion");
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
      console.warn("No terrain available for river creation");
      return;
    }
    const gridStartX = (startX / (this.config.size * 1e3) + 0.5) * this.config.resolution;
    const gridStartY = (startY / (this.config.size * 1e3) + 0.5) * this.config.resolution;
    const gridEndX = (endX / (this.config.size * 1e3) + 0.5) * this.config.resolution;
    const gridEndY = (endY / (this.config.size * 1e3) + 0.5) * this.config.resolution;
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
    for (let i = 0; i < heightData.length; i++) {
      vertices[i * 3 + 2] = heightData[i];
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.computeVertexNormals();
    let minHeight = Infinity;
    let maxHeight = -Infinity;
    for (let i = 0; i < heightData.length; i++) {
      const height = heightData[i];
      if (height < minHeight) minHeight = height;
      if (height > maxHeight) maxHeight = height;
    }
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
      rainStrength: 5e-3,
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
      riverbedErosion: 2,
      iterations: 120
    });
  }
  // Advanced Erosion System Methods - Ultra Realistic Geomorphology
  applyAdvancedErosion(config) {
    if (!this.terrain) {
      console.warn("No terrain available for advanced erosion");
      return;
    }
    if (config) {
      this.advancedErosionSystem.updateConfig(config);
    }
    const currentHeightData = this.brushSystem.getHeightData();
    this.advancedErosionSystem.setHeightData(currentHeightData, this.config.resolution, this.config.size * 1e3);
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
  // Realistic geological preset erosions
  applyRealisticMountainEvolution() {
    this.applyAdvancedErosion({
      streamPowerLaw: {
        incisionConstant: 2e-6,
        areaExponent: 0.5,
        slopeExponent: 1,
        criticalDrainage: 500
      },
      tectonics: {
        upliftRate: 0.5,
        // active mountain building
        upliftPattern: "dome",
        faultLines: []
      },
      climate: {
        precipitation: 1500,
        temperature: 5,
        // alpine climate
        vegetationCover: 0.3,
        seasonality: 0.3
      },
      advanced: {
        enableMeandering: false,
        // mountains don't have large meandering rivers
        enableMassWasting: true,
        enableGlacialErosion: false,
        enableChemicalWeathering: true,
        enableKnickpointMigration: true,
        timeStep: 50,
        totalTime: 5e4
        // 50,000 years of evolution
      }
    });
  }
  applyRealisticRiverSystemEvolution() {
    this.applyAdvancedErosion({
      streamPowerLaw: {
        incisionConstant: 1e-6,
        areaExponent: 0.5,
        slopeExponent: 1,
        criticalDrainage: 1e3
      },
      tectonics: {
        upliftRate: 0.1,
        // slow, stable region
        upliftPattern: "uniform",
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
        totalTime: 1e5
        // 100,000 years - longer for river development
      }
    });
  }
  applyRealisticDesertEvolution() {
    this.applyAdvancedErosion({
      streamPowerLaw: {
        incisionConstant: 5e-7,
        // limited water erosion
        areaExponent: 0.4,
        slopeExponent: 1.2,
        criticalDrainage: 2e3
        // larger drainage required for channels
      },
      diffusion: {
        soilDiffusivity: 5e-3,
        // limited soil
        thermalDiffusivity: 2e-3,
        // more thermal erosion
        criticalSlope: 45 * Math.PI / 180
        // steeper stable slopes
      },
      tectonics: {
        upliftRate: 0.05,
        // very slow
        upliftPattern: "uniform",
        faultLines: []
      },
      climate: {
        precipitation: 200,
        // arid
        temperature: 25,
        vegetationCover: 0.1,
        seasonality: 0.4
        // high seasonality in desert
      },
      advanced: {
        enableMeandering: false,
        enableMassWasting: true,
        enableGlacialErosion: false,
        enableChemicalWeathering: false,
        // limited chemical weathering
        enableKnickpointMigration: false,
        timeStep: 200,
        totalTime: 2e5
        // long-term arid evolution
      }
    });
  }
  applyRealisticCoastalEvolution() {
    this.applyAdvancedErosion({
      streamPowerLaw: {
        incisionConstant: 3e-6,
        // strong marine erosion
        areaExponent: 0.6,
        slopeExponent: 0.8,
        criticalDrainage: 200
      },
      tectonics: {
        upliftRate: 0.2,
        upliftPattern: "ridge",
        // coastal range
        faultLines: []
      },
      climate: {
        precipitation: 2e3,
        // wet maritime climate
        temperature: 12,
        vegetationCover: 0.8,
        seasonality: 0.1
        // low seasonality in maritime climate
      },
      advanced: {
        enableMeandering: true,
        enableMassWasting: true,
        enableGlacialErosion: false,
        enableChemicalWeathering: true,
        enableKnickpointMigration: true,
        timeStep: 75,
        totalTime: 75e3
      }
    });
  }
  applyRealisticGlacialValleyEvolution() {
    this.applyAdvancedErosion({
      streamPowerLaw: {
        incisionConstant: 5e-6,
        // enhanced by glacial processes
        areaExponent: 0.3,
        // glacial flow is different
        slopeExponent: 1.5,
        criticalDrainage: 100
      },
      diffusion: {
        soilDiffusivity: 0.02,
        // freeze-thaw enhanced
        thermalDiffusivity: 5e-3,
        criticalSlope: 25 * Math.PI / 180
        // glacial oversteepening
      },
      tectonics: {
        upliftRate: 0.3,
        upliftPattern: "ridge",
        faultLines: []
      },
      climate: {
        precipitation: 1e3,
        temperature: -2,
        // below freezing
        vegetationCover: 0.1,
        seasonality: 0.5
        // high seasonal variation
      },
      advanced: {
        enableMeandering: false,
        enableMassWasting: true,
        enableGlacialErosion: true,
        enableChemicalWeathering: false,
        // limited in cold
        enableKnickpointMigration: false,
        timeStep: 100,
        totalTime: 1e5
      }
    });
  }
  // Create realistic fault systems
  addRealisticFaultSystem() {
    const config = this.advancedErosionSystem.getConfig();
    const resolution = this.config.resolution;
    const majorFault = {
      x1: resolution * 0.1,
      y1: resolution * 0.2,
      x2: resolution * 0.9,
      y2: resolution * 0.8,
      offset: 20
      // 20m offset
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
      version: "2.0.0-advanced"
    };
    return JSON.stringify(exportData, null, 2);
  }
  calculateTerrainColor(normalizedHeight, height) {
    const soilColor = { r: 0.4, g: 0.3, b: 0.15 };
    const grassColor = { r: 0.3, g: 0.6, b: 0.2 };
    const rockColor = { r: 0.5, g: 0.45, b: 0.4 };
    const snowColor = { r: 0.9, g: 0.95, b: 1 };
    const grassStart = 0.1;
    const rockStart = 0.6;
    const snowStart = 0.85;
    const transitionWidth = 0.08;
    let finalColor = { ...soilColor };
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
      r: Math.min(1, finalColor.r * lightingFactor),
      g: Math.min(1, finalColor.g * lightingFactor),
      b: Math.min(1, finalColor.b * lightingFactor)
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
      return this.advancedTerrainGenerator.exportHeightmapAsImage(
        this.brushSystem.getHeightData()
      );
    }
    return this.exportHeightmap();
  }
};

// source/src/ui/UIController.ts
var UIController = class {
  constructor(terrainBuilder) {
    __publicField(this, "terrainBuilder");
    __publicField(this, "canvas");
    this.terrainBuilder = terrainBuilder;
    this.canvas = document.getElementById("canvas");
    this.setupEventListeners();
    this.updateUI();
  }
  setupEventListeners() {
    this.setupModeControls();
    const terrainSizeSlider = document.getElementById("terrainSize");
    const geologicalComplexitySlider = document.getElementById("geologicalComplexity");
    const domainWarpingSlider = document.getElementById("domainWarping");
    const reliefAmplitudeSlider = document.getElementById("reliefAmplitude");
    const featureScaleSlider = document.getElementById("featureScale");
    const seedInput = document.getElementById("seed");
    const randomizeSeedBtn = document.getElementById("randomizeSeed");
    terrainSizeSlider.addEventListener("input", () => {
      const value = parseFloat(terrainSizeSlider.value);
      this.terrainBuilder.updateConfig({ size: value });
      this.updateValueDisplay("terrainSizeValue", `${value} km`);
    });
    geologicalComplexitySlider.addEventListener("input", () => {
      const value = parseFloat(geologicalComplexitySlider.value);
      this.terrainBuilder.updateConfig({ geologicalComplexity: value });
      this.updateValueDisplay("geologicalComplexityValue", value.toFixed(1));
    });
    domainWarpingSlider.addEventListener("input", () => {
      const value = parseFloat(domainWarpingSlider.value);
      this.terrainBuilder.updateConfig({ domainWarping: value });
      this.updateValueDisplay("domainWarpingValue", value.toFixed(2));
    });
    reliefAmplitudeSlider.addEventListener("input", () => {
      const value = parseFloat(reliefAmplitudeSlider.value);
      this.terrainBuilder.updateConfig({ reliefAmplitude: value });
      this.updateValueDisplay("reliefAmplitudeValue", `${value.toFixed(1)}x`);
    });
    featureScaleSlider.addEventListener("input", () => {
      const value = parseFloat(featureScaleSlider.value);
      this.terrainBuilder.updateConfig({ featureScale: value });
      this.updateValueDisplay("featureScaleValue", `${value.toFixed(1)}x`);
    });
    seedInput.addEventListener("input", () => {
      const value = parseInt(seedInput.value);
      if (!isNaN(value)) {
        this.terrainBuilder.updateConfig({ seed: value });
        this.updateValueDisplay("seedValue", value.toString());
      }
    });
    randomizeSeedBtn.addEventListener("click", () => {
      this.terrainBuilder.randomizeSeed();
      const newSeed = this.terrainBuilder.getConfig().seed;
      seedInput.value = newSeed.toString();
      this.updateValueDisplay("seedValue", newSeed.toString());
    });
    const brushModes = document.querySelectorAll(".brush-mode");
    const brushSizeSlider = document.getElementById("brushSize");
    const brushStrengthSlider = document.getElementById("brushStrength");
    brushModes.forEach((mode) => {
      mode.addEventListener("click", () => {
        brushModes.forEach((m) => m.classList.remove("active"));
        mode.classList.add("active");
        const brushMode = mode.getAttribute("data-mode");
        this.terrainBuilder.getBrushSystem().setBrushSettings({ mode: brushMode });
      });
    });
    brushSizeSlider.addEventListener("input", () => {
      const value = parseFloat(brushSizeSlider.value);
      this.terrainBuilder.getBrushSystem().setBrushSettings({ size: value });
      this.updateValueDisplay("brushSizeValue", `${value}m`);
    });
    brushStrengthSlider.addEventListener("input", () => {
      const value = parseFloat(brushStrengthSlider.value);
      this.terrainBuilder.getBrushSystem().setBrushSettings({ strength: value });
      this.updateValueDisplay("brushStrengthValue", value.toString());
    });
    const alaskanPresetBtn = document.getElementById("alaskanPreset");
    const desertMountainPresetBtn = document.getElementById("desertMountainPreset");
    alaskanPresetBtn.addEventListener("click", () => {
      this.terrainBuilder.getBrushSystem().applyMountainPreset("alaskan");
      this.updateBrushUI();
    });
    desertMountainPresetBtn.addEventListener("click", () => {
      this.terrainBuilder.getBrushSystem().applyMountainPreset("desert");
      this.updateBrushUI();
    });
    const exportHeightmapBtn = document.getElementById("exportHeightmap");
    const exportProjectBtn = document.getElementById("exportProject");
    exportHeightmapBtn.addEventListener("click", () => {
      this.exportHeightmap();
    });
    exportProjectBtn.addEventListener("click", () => {
      this.exportProject();
    });
    const importProjectBtn = document.getElementById("importProject");
    const importProjectInput = document.getElementById("importProjectFile");
    importProjectBtn.addEventListener("click", () => {
      importProjectInput.click();
    });
    importProjectInput.addEventListener("change", () => {
      const file = importProjectInput.files && importProjectInput.files[0];
      importProjectInput.value = "";
      if (file) {
        this.importProjectFromFile(file);
      }
    });
    const gridToggle = document.getElementById("gridToggle");
    gridToggle.addEventListener("change", () => {
      this.terrainBuilder.toggleGrid(gridToggle.checked);
    });
    this.setupErosionControls();
    this.canvas.addEventListener("mousedown", (event) => {
      this.terrainBuilder.getBrushSystem().handleMouseDown(
        event,
        this.terrainBuilder.getCamera(),
        this.canvas
      );
    });
    this.canvas.addEventListener("mousemove", (event) => {
      this.terrainBuilder.getBrushSystem().handleMouseMove(
        event,
        this.terrainBuilder.getCamera(),
        this.canvas
      );
    });
    this.canvas.addEventListener("mouseup", () => {
      this.terrainBuilder.getBrushSystem().handleMouseUp();
    });
  }
  setupModeControls() {
    let modeToggle = document.getElementById("modeToggle");
    if (!modeToggle) {
      modeToggle = document.createElement("button");
      modeToggle.id = "modeToggle";
      modeToggle.style.padding = "10px 20px";
      modeToggle.style.background = "#0066cc";
      modeToggle.style.color = "white";
      modeToggle.style.border = "none";
      modeToggle.style.borderRadius = "6px";
      modeToggle.style.cursor = "pointer";
      modeToggle.style.fontSize = "14px";
      modeToggle.style.fontWeight = "bold";
      modeToggle.textContent = "Mode: Orbit";
      document.body.appendChild(modeToggle);
    }
    modeToggle.addEventListener("click", () => {
      const currentMode = this.terrainBuilder.getMode();
      const newMode = currentMode === "orbit" ? "brush" : "orbit";
      this.terrainBuilder.setMode(newMode);
      modeToggle.textContent = `Mode: ${newMode.charAt(0).toUpperCase() + newMode.slice(1)}`;
      if (newMode === "orbit") {
        modeToggle.style.background = "#0066cc";
      } else {
        modeToggle.style.background = "#cc6600";
      }
    });
  }
  updateValueDisplay(elementId, value) {
    const element = document.getElementById(elementId);
    if (element) {
      element.textContent = value;
    }
  }
  updateBrushUI() {
    const settings = this.terrainBuilder.getBrushSystem().getBrushSettings();
    const brushModes = document.querySelectorAll(".brush-mode");
    brushModes.forEach((mode) => {
      mode.classList.remove("active");
      if (mode.getAttribute("data-mode") === settings.mode) {
        mode.classList.add("active");
      }
    });
    const brushSizeSlider = document.getElementById("brushSize");
    const brushStrengthSlider = document.getElementById("brushStrength");
    if (brushSizeSlider) {
      brushSizeSlider.value = settings.size.toString();
      this.updateValueDisplay("brushSizeValue", `${settings.size}m`);
    }
    if (brushStrengthSlider) {
      brushStrengthSlider.value = settings.strength.toString();
      this.updateValueDisplay("brushStrengthValue", settings.strength.toString());
    }
  }
  setupErosionControls() {
    const gentleErosionBtn = document.getElementById("gentleErosion");
    const erosionIterationsSlider = document.getElementById("erosionIterations");
    const rainStrengthSlider = document.getElementById("rainStrength");
    const erosionStrengthSlider = document.getElementById("erosionStrength");
    const thermalRateSlider = document.getElementById("thermalRate");
    const applyCustomErosionBtn = document.getElementById("applyCustomErosion");
    const createRiverBtn = document.getElementById("createRiver");
    gentleErosionBtn?.addEventListener("click", () => {
      this.terrainBuilder.applyGentleErosion();
    });
    erosionIterationsSlider?.addEventListener("input", () => {
      const value = parseInt(erosionIterationsSlider.value);
      this.updateValueDisplay("erosionIterationsValue", value.toString());
    });
    rainStrengthSlider?.addEventListener("input", () => {
      const value = parseFloat(rainStrengthSlider.value);
      this.updateValueDisplay("rainStrengthValue", value.toFixed(3));
    });
    erosionStrengthSlider?.addEventListener("input", () => {
      const value = parseFloat(erosionStrengthSlider.value);
      this.updateValueDisplay("erosionStrengthValue", value.toFixed(2));
    });
    thermalRateSlider?.addEventListener("input", () => {
      const value = parseFloat(thermalRateSlider.value);
      this.updateValueDisplay("thermalRateValue", value.toFixed(2));
    });
    applyCustomErosionBtn?.addEventListener("click", () => {
      const config = {
        iterations: erosionIterationsSlider ? parseInt(erosionIterationsSlider.value) : 100,
        rainStrength: rainStrengthSlider ? parseFloat(rainStrengthSlider.value) : 0.02,
        erosionStrength: erosionStrengthSlider ? parseFloat(erosionStrengthSlider.value) : 0.3,
        thermalRate: thermalRateSlider ? parseFloat(thermalRateSlider.value) : 0.1
      };
      this.terrainBuilder.applyErosion(config);
    });
    createRiverBtn?.addEventListener("click", () => {
      const size = this.terrainBuilder.getConfig().size * 1e3;
      const startX = -size * 0.3;
      const startY = size * 0.2;
      const endX = size * 0.3;
      const endY = -size * 0.2;
      this.terrainBuilder.createRiver(startX, startY, endX, endY);
    });
    this.updateErosionUI();
  }
  updateErosionUI() {
    const config = this.terrainBuilder.getErosionConfig();
    const erosionIterationsSlider = document.getElementById("erosionIterations");
    const rainStrengthSlider = document.getElementById("rainStrength");
    const erosionStrengthSlider = document.getElementById("erosionStrength");
    const thermalRateSlider = document.getElementById("thermalRate");
    if (erosionIterationsSlider) {
      erosionIterationsSlider.value = config.iterations.toString();
      this.updateValueDisplay("erosionIterationsValue", config.iterations.toString());
    }
    if (rainStrengthSlider) {
      rainStrengthSlider.value = config.rainStrength.toString();
      this.updateValueDisplay("rainStrengthValue", config.rainStrength.toFixed(3));
    }
    if (erosionStrengthSlider) {
      erosionStrengthSlider.value = config.erosionStrength.toString();
      this.updateValueDisplay("erosionStrengthValue", config.erosionStrength.toFixed(2));
    }
    if (thermalRateSlider) {
      thermalRateSlider.value = config.thermalRate.toString();
      this.updateValueDisplay("thermalRateValue", config.thermalRate.toFixed(2));
    }
  }
  updateUI() {
    const config = this.terrainBuilder.getConfig();
    const terrainSizeSlider = document.getElementById("terrainSize");
    const geologicalComplexitySlider = document.getElementById("geologicalComplexity");
    const domainWarpingSlider = document.getElementById("domainWarping");
    const reliefAmplitudeSlider = document.getElementById("reliefAmplitude");
    const featureScaleSlider = document.getElementById("featureScale");
    const seedInput = document.getElementById("seed");
    const gridToggle = document.getElementById("gridToggle");
    if (terrainSizeSlider) {
      terrainSizeSlider.value = config.size.toString();
      this.updateValueDisplay("terrainSizeValue", `${config.size} km`);
    }
    if (geologicalComplexitySlider) {
      geologicalComplexitySlider.value = config.geologicalComplexity.toString();
      this.updateValueDisplay("geologicalComplexityValue", config.geologicalComplexity.toFixed(1));
    }
    if (domainWarpingSlider) {
      domainWarpingSlider.value = config.domainWarping.toString();
      this.updateValueDisplay("domainWarpingValue", config.domainWarping.toFixed(2));
    }
    if (reliefAmplitudeSlider) {
      reliefAmplitudeSlider.value = config.reliefAmplitude.toString();
      this.updateValueDisplay("reliefAmplitudeValue", `${config.reliefAmplitude.toFixed(1)}x`);
    }
    if (featureScaleSlider) {
      featureScaleSlider.value = config.featureScale.toString();
      this.updateValueDisplay("featureScaleValue", `${config.featureScale.toFixed(1)}x`);
    }
    if (seedInput) {
      seedInput.value = config.seed.toString();
      this.updateValueDisplay("seedValue", config.seed.toString());
    }
    if (gridToggle) {
      gridToggle.checked = this.terrainBuilder.isGridVisible();
    }
    this.updateBrushUI();
    this.updateErosionUI();
  }
  exportHeightmap() {
    try {
      const dataUrl = this.terrainBuilder.exportHeightmap();
      this.downloadFile(dataUrl, "heightmap.png");
    } catch (error) {
      console.error("Failed to export heightmap:", error);
      alert("Failed to export heightmap. Please try again.");
    }
  }
  exportProject() {
    try {
      const projectData = this.terrainBuilder.exportProject();
      const blob = new Blob([projectData], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      this.downloadFile(url, "terrain-project.json");
      URL.revokeObjectURL(url);
      this.showProjectMessage("Project exported.", false);
    } catch (error) {
      console.error("Failed to export project:", error);
      this.showProjectMessage("Failed to export project. Please try again.", true);
    }
  }
  async importProjectFromFile(file) {
    try {
      const text = await file.text();
      this.terrainBuilder.importProject(text);
      this.updateUI();
      this.showProjectMessage(`Imported "${file.name}" successfully.`, false);
    } catch (error) {
      console.error("Failed to import project:", error);
      const detail = error instanceof Error ? error.message : String(error);
      this.showProjectMessage(`Import failed: ${detail}`, true);
    }
  }
  showProjectMessage(message, isError) {
    const messageElement = document.getElementById("projectMessage");
    if (messageElement) {
      messageElement.textContent = message;
      messageElement.style.display = "block";
      messageElement.style.color = isError ? "#ff8080" : "#8fdf8f";
      messageElement.setAttribute("role", isError ? "alert" : "status");
    }
  }
  downloadFile(url, filename) {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
};

// source/src/main.ts
var App = class {
  constructor() {
    __publicField(this, "terrainBuilder");
    __publicField(this, "uiController");
    const canvas = document.getElementById("canvas");
    if (!canvas) {
      throw new Error("Canvas element not found");
    }
    this.terrainBuilder = new TerrainBuilder(canvas);
    this.uiController = new UIController(this.terrainBuilder);
    window.weltbuilder = this;
    this.init();
  }
  getTerrainBuilder() {
    return this.terrainBuilder;
  }
  init() {
    window.addEventListener("resize", () => {
      this.terrainBuilder.resize();
    });
    this.terrainBuilder.generateTerrain();
    console.log("Weltbuilder initialized");
  }
};
document.addEventListener("DOMContentLoaded", () => {
  new App();
});
