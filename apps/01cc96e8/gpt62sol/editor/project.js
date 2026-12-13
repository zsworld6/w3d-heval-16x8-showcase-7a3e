import { TerrainType } from './AdvancedTerrainGenerator.js';

export const PROJECT_VERSION = '1.0.0';

export const defaultConfig = Object.freeze({
    size: 5,
    resolution: 256,
    seed: 38417,
    geologicalComplexity: 1,
    domainWarping: 0.5,
    reliefAmplitude: 2,
    featureScale: 1.5,
    terrainType: TerrainType.CONTINENTAL,
    advancedMode: true
});

const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function parseProject(text) {
    text = text.trim();
    if (!text) throw new Error('The project file is empty.');
    let project;
    try {
        project = JSON.parse(text);
    } catch {
        throw new Error('The project file contains malformed JSON.');
    }
    if (!isRecord(project)) throw new Error('The project must be a JSON object.');
    if (project.version !== PROJECT_VERSION) throw new Error(`Unsupported project version. Expected ${PROJECT_VERSION}.`);
    if (!isRecord(project.config)) throw new Error('Missing or invalid terrain configuration.');

    const { config, heightData, gridVisible } = project;
    const ranges = {
        size: [1, 20],
        geologicalComplexity: [0, 2],
        domainWarping: [0, 1],
        reliefAmplitude: [0.2, 4],
        featureScale: [0.1, 3]
    };
    for (const [key, [min, max]] of Object.entries(ranges)) {
        if (!inRange(config[key], min, max)) throw new Error(`Invalid config.${key}: expected a number from ${min} to ${max}.`);
    }
    if (!Number.isInteger(config.resolution) || !inRange(config.resolution, 2, 1024)) {
        throw new Error('Invalid config.resolution: expected a whole number from 2 to 1024.');
    }
    if (!Number.isSafeInteger(config.seed)) throw new Error('Invalid config.seed: expected a safe whole number.');
    if (!Object.values(TerrainType).includes(config.terrainType)) throw new Error('Invalid config.terrainType.');
    if (typeof config.advancedMode !== 'boolean') throw new Error('Invalid config.advancedMode: expected true or false.');
    if (typeof gridVisible !== 'boolean') throw new Error('Invalid gridVisible: expected true or false.');

    const count = config.resolution ** 2;
    if (!Array.isArray(heightData) || heightData.length !== count) {
        throw new Error(`Height array must contain exactly ${count.toLocaleString()} samples.`);
    }
    for (const [index, height] of heightData.entries()) {
        if (!Number.isFinite(height)) throw new Error(`Height sample ${index + 1} must be a finite number.`);
    }

    return {
        config: Object.fromEntries(Object.keys(defaultConfig).map(key => [key, config[key]])),
        heightData: Float64Array.from(heightData),
        gridVisible
    };
}

export function serializeProject(config, heights, gridVisible) {
    const metadata = JSON.stringify({ version: PROJECT_VERSION, config, gridVisible }, null, 2);
    const samples = Array.from(heights, height => {
        if (!Number.isFinite(height)) throw new Error('The terrain contains a non-finite height.');
        return Object.is(height, -0) ? '-0' : String(height);
    });
    return `${metadata.slice(0, -2)},\n  "heightData": [${samples.join(',')}]\n}\n`;
}
