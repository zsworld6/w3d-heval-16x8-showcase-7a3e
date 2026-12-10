import { TerrainType } from './AdvancedTerrainGenerator.js';

export const PROJECT_FORMAT = 'weltbuilder-project';
export const PROJECT_VERSION = '2.0.0';

const NUMERIC_FIELDS = {
    size: { min: 1, max: 20 },
    geologicalComplexity: { min: 0, max: 2 },
    domainWarping: { min: 0, max: 1 },
    reliefAmplitude: { min: 0.2, max: 4 },
    featureScale: { min: 0.1, max: 3 }
};
const MIN_RESOLUTION = 2;
const MAX_RESOLUTION = 1024;

export class ProjectValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = 'ProjectValidationError';
    }
}

function fail(message) {
    throw new ProjectValidationError(message);
}

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function serializeProject(config, heightData, gridVisible) {
    return JSON.stringify({
        format: PROJECT_FORMAT,
        version: PROJECT_VERSION,
        config: {
            size: config.size,
            resolution: config.resolution,
            seed: config.seed,
            geologicalComplexity: config.geologicalComplexity,
            domainWarping: config.domainWarping,
            reliefAmplitude: config.reliefAmplitude,
            featureScale: config.featureScale,
            terrainType: config.terrainType,
            advancedMode: config.advancedMode
        },
        gridVisible: gridVisible,
        heights: Array.from(heightData)
    });
}

export function parseProject(text) {
    if (typeof text !== 'string' || text.trim() === '') {
        fail('The selected file is empty.');
    }
    let data;
    try {
        data = JSON.parse(text);
    } catch (error) {
        fail(`The file is not valid JSON (${error.message}).`);
    }
    if (!isPlainObject(data)) {
        fail('The project file must contain a JSON object.');
    }
    if (data.version !== PROJECT_VERSION) {
        const found = data.version === undefined ? 'missing' : JSON.stringify(data.version);
        fail(`Unsupported project version: ${found}. Expected "${PROJECT_VERSION}".`);
    }
    if ('format' in data && data.format !== PROJECT_FORMAT) {
        fail(`Unknown project format ${JSON.stringify(data.format)}.`);
    }

    const rawConfig = data.config;
    if (!isPlainObject(rawConfig)) {
        fail('Missing or invalid "config" object.');
    }
    const config = {};
    for (const [key, range] of Object.entries(NUMERIC_FIELDS)) {
        const value = rawConfig[key];
        if (typeof value !== 'number' || !Number.isFinite(value)) {
            fail(`Config field "${key}" is missing or not a finite number.`);
        }
        if (value < range.min || value > range.max) {
            fail(`Config field "${key}" (${value}) is outside the allowed range ${range.min}–${range.max}.`);
        }
        config[key] = value;
    }
    const resolution = rawConfig.resolution;
    if (!Number.isInteger(resolution) || resolution < MIN_RESOLUTION || resolution > MAX_RESOLUTION) {
        fail(`Config field "resolution" must be an integer between ${MIN_RESOLUTION} and ${MAX_RESOLUTION}.`);
    }
    config.resolution = resolution;
    if (!Number.isSafeInteger(rawConfig.seed)) {
        fail('Config field "seed" is missing or not an integer.');
    }
    config.seed = rawConfig.seed;
    if (!Object.values(TerrainType).includes(rawConfig.terrainType)) {
        fail(`Config field "terrainType" is missing or unknown (${JSON.stringify(rawConfig.terrainType)}).`);
    }
    config.terrainType = rawConfig.terrainType;
    if (typeof rawConfig.advancedMode !== 'boolean') {
        fail('Config field "advancedMode" must be true or false.');
    }
    config.advancedMode = rawConfig.advancedMode;

    if (typeof data.gridVisible !== 'boolean') {
        fail('Field "gridVisible" must be true or false.');
    }

    const heights = data.heights;
    if (!Array.isArray(heights)) {
        fail('Missing "heights" array.');
    }
    const expected = resolution * resolution;
    if (heights.length !== expected) {
        fail(`Height array has ${heights.length} values but resolution ${resolution} requires ${expected}.`);
    }
    const heightData = new Float32Array(expected);
    for (let i = 0; i < expected; i++) {
        const value = heights[i];
        if (typeof value !== 'number' || !Number.isFinite(value)) {
            fail(`Height at index ${i} is not a finite number.`);
        }
        heightData[i] = value;
        if (!Number.isFinite(heightData[i])) {
            fail(`Height at index ${i} (${value}) is out of range.`);
        }
    }

    return { config, heightData, gridVisible: data.gridVisible };
}
