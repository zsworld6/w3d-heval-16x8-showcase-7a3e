import { TerrainType } from './AdvancedTerrainGenerator.js';
export const PROJECT_VERSION = '1.0.0';
const TERRAIN_TYPES = new Set(Object.values(TerrainType));
const MAX_FLOAT32 = 3.4028234663852886e38;
function fail(message) {
    throw new Error(message);
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function readBoundedNumber(config, key, min, max) {
    const value = config[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
        fail(`Invalid config field "${key}": expected a finite number between ${min} and ${max}.`);
    }
    return value;
}
export function validateProjectObject(candidate) {
    if (!isRecord(candidate)) {
        fail('Project JSON must be an object.');
    }
    if (typeof candidate.version !== 'string' || candidate.version !== PROJECT_VERSION) {
        fail(`Unsupported project version: expected "${PROJECT_VERSION}".`);
    }
    if (!isRecord(candidate.config)) {
        fail('Project is missing a valid generation config object.');
    }
    const rawConfig = candidate.config;
    const size = readBoundedNumber(rawConfig, 'size', 1, 20);
    const geologicalComplexity = readBoundedNumber(rawConfig, 'geologicalComplexity', 0, 2);
    const domainWarping = readBoundedNumber(rawConfig, 'domainWarping', 0, 1);
    const reliefAmplitude = readBoundedNumber(rawConfig, 'reliefAmplitude', 0.2, 4);
    const featureScale = readBoundedNumber(rawConfig, 'featureScale', 0.1, 3);
    const resolution = rawConfig.resolution;
    if (typeof resolution !== 'number' || !Number.isInteger(resolution) || resolution < 2 || resolution > 1024) {
        fail('Invalid config field "resolution": expected an integer between 2 and 1024.');
    }
    const seed = rawConfig.seed;
    if (typeof seed !== 'number' || !Number.isSafeInteger(seed)) {
        fail('Invalid config field "seed": expected a safe integer.');
    }
    const terrainType = rawConfig.terrainType;
    if (typeof terrainType !== 'string' || !TERRAIN_TYPES.has(terrainType)) {
        fail('Invalid config field "terrainType": expected a supported terrain type.');
    }
    const advancedMode = rawConfig.advancedMode;
    if (typeof advancedMode !== 'boolean') {
        fail('Invalid config field "advancedMode": expected a boolean.');
    }
    const expectedLength = resolution * resolution;
    const rawHeights = candidate.heightData;
    if (!Array.isArray(rawHeights)) {
        fail('Project heightData must be an array of numbers.');
    }
    if (rawHeights.length !== expectedLength) {
        fail(`Height-array length mismatch: expected ${expectedLength} values for resolution ${resolution}, but found ${rawHeights.length}.`);
    }
    const heights = new Float64Array(expectedLength);
    for (let i = 0; i < expectedLength; i++) {
        const height = rawHeights[i];
        if (typeof height !== 'number' || !Number.isFinite(height) || Math.abs(height) > MAX_FLOAT32) {
            fail(`Invalid height at index ${i}: heights must be finite numbers.`);
        }
        heights[i] = height;
    }
    const gridVisible = candidate.gridVisible;
    if (typeof gridVisible !== 'boolean') {
        fail('Project gridVisible flag must be a boolean.');
    }
    return {
        version: candidate.version,
        config: {
            size,
            resolution,
            seed,
            geologicalComplexity,
            domainWarping,
            reliefAmplitude,
            featureScale,
            terrainType: terrainType,
            advancedMode
        },
        heights,
        gridVisible
    };
}
export function parseAndValidateProject(text) {
    if (typeof text !== 'string' || text.trim().length === 0) {
        fail('Project file is empty.');
    }
    const normalizedText = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    if (normalizedText.trim().length === 0) {
        fail('Project file is empty.');
    }
    let parsed;
    try {
        parsed = JSON.parse(normalizedText);
    }
    catch (error) {
        const detail = error instanceof Error ? error.message : 'invalid syntax';
        fail(`Malformed JSON: ${detail}`);
    }
    return validateProjectObject(parsed);
}
