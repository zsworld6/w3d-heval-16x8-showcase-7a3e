export const PROJECT_VERSION = '2.0.0';
export const SUPPORTED_PROJECT_VERSIONS = ['1.0.0', '2.0.0'];
const TERRAIN_TYPES = [
    'continental',
    'island_chain',
    'mountain_range',
    'valley_system',
    'plateau',
    'coastal',
    'desert',
    'volcanic',
    'glacier',
    'canyon'
];
const EROSION_NUMBERS = [
    'rainStrength',
    'evaporationRate',
    'sedimentCapacity',
    'depositionRate',
    'erosionStrength',
    'minSlope',
    'gravity',
    'thermalRate',
    'angleOfRepose',
    'iterations',
    'gridSize',
    'dropletLifetime',
    'dropletSpeed',
    'riverbedErosion'
];
const EROSION_BOOLEANS = [
    'vegetationProtection',
    'coastalErosion'
];
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function hasKey(value, key) {
    return Object.prototype.hasOwnProperty.call(value, key);
}
function finiteNumber(source, key, path, min, max) {
    const value = source[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
        throw new Error(`${path}.${key} must be a finite number between ${min} and ${max}.`);
    }
    return value;
}
function validateConfig(value) {
    if (!isRecord(value)) {
        throw new Error('project.config must be an object.');
    }
    const size = finiteNumber(value, 'size', 'project.config', 1, 20);
    const resolutionValue = finiteNumber(value, 'resolution', 'project.config', 2, 2048);
    if (!Number.isInteger(resolutionValue)) {
        throw new Error('project.config.resolution must be a whole number.');
    }
    const seed = finiteNumber(value, 'seed', 'project.config', -9007199254740991, 9007199254740991);
    if (!Number.isSafeInteger(seed)) {
        throw new Error('project.config.seed must be a whole number.');
    }
    const terrainType = value.terrainType;
    if (typeof terrainType !== 'string' || !TERRAIN_TYPES.includes(terrainType)) {
        throw new Error(`project.config.terrainType must be one of: ${TERRAIN_TYPES.join(', ')}.`);
    }
    if (typeof value.advancedMode !== 'boolean') {
        throw new Error('project.config.advancedMode must be true or false.');
    }
    return {
        size,
        resolution: resolutionValue,
        seed,
        geologicalComplexity: finiteNumber(value, 'geologicalComplexity', 'project.config', 0, 2),
        domainWarping: finiteNumber(value, 'domainWarping', 'project.config', 0, 1),
        reliefAmplitude: finiteNumber(value, 'reliefAmplitude', 'project.config', 0.2, 4),
        featureScale: finiteNumber(value, 'featureScale', 'project.config', 0.1, 3),
        terrainType,
        advancedMode: value.advancedMode
    };
}
function validateErosionConfig(value) {
    if (!isRecord(value)) {
        throw new Error('project.erosionConfig must be an object when present.');
    }
    const result = {};
    for (const key of EROSION_NUMBERS) {
        if (!hasKey(value, key)) {
            throw new Error(`project.erosionConfig.${key} is missing.`);
        }
        result[key] = finiteNumber(value, key, 'project.erosionConfig', -Number.MAX_VALUE, Number.MAX_VALUE);
    }
    for (const key of EROSION_BOOLEANS) {
        if (typeof value[key] !== 'boolean') {
            throw new Error(`project.erosionConfig.${key} must be true or false.`);
        }
        result[key] = value[key];
    }
    return result;
}
function validateGridFlag(source) {
    let found = false;
    let gridVisible = false;
    for (const key of ['gridVisible', 'gridVisibility']) {
        if (!hasKey(source, key))
            continue;
        if (typeof source[key] !== 'boolean') {
            throw new Error(`project.${key} must be true or false.`);
        }
        if (!found) {
            gridVisible = source[key];
            found = true;
        }
    }
    if (!found) {
        throw new Error('project.gridVisible is missing.');
    }
    return gridVisible;
}
export function parseProject(text) {
    if (typeof text !== 'string' || text.trim() === '') {
        throw new Error('The project file is empty.');
    }
    let raw;
    try {
        raw = JSON.parse(text);
    }
    catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(`The project file is not valid JSON (${detail}).`);
    }
    if (!isRecord(raw)) {
        throw new Error('The project file must contain a JSON object.');
    }
    if (typeof raw.version !== 'string') {
        throw new Error('The project version tag is missing or invalid.');
    }
    if (!SUPPORTED_PROJECT_VERSIONS.includes(raw.version)) {
        throw new Error(`Unsupported project version "${raw.version}". Supported versions: ${SUPPORTED_PROJECT_VERSIONS.join(', ')}.`);
    }
    const config = validateConfig(raw.config);
    const expectedLength = config.resolution * config.resolution;
    const heightSource = raw.heightData === undefined ? raw.heights : raw.heightData;
    if (!Array.isArray(heightSource)) {
        throw new Error('project.heightData must be an array of numeric heights.');
    }
    if (heightSource.length !== expectedLength) {
        throw new Error(`project.heightData has ${heightSource.length} heights, but resolution ${config.resolution} requires ${expectedLength}.`);
    }
    const heights = new Float32Array(expectedLength);
    for (let index = 0; index < expectedLength; index++) {
        const height = heightSource[index];
        if (typeof height !== 'number' || !Number.isFinite(height)) {
            throw new Error(`project.heightData[${index}] must be a finite number.`);
        }
        heights[index] = height;
    }
    const gridVisible = validateGridFlag(raw);
    const erosionConfig = raw.erosionConfig === undefined
        ? undefined
        : validateErosionConfig(raw.erosionConfig);
    return {
        version: raw.version,
        config,
        heights,
        gridVisible,
        ...(erosionConfig ? { erosionConfig } : {})
    };
}
export function serializeProject(options) {
    const { config, heights, gridVisible, erosionConfig } = options;
    return JSON.stringify({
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
        heightData: Array.from(heights),
        seed: config.seed,
        gridVisible,
        gridVisibility: gridVisible,
        erosionConfig,
        timestamp: Date.now()
    }, null, 2);
}
