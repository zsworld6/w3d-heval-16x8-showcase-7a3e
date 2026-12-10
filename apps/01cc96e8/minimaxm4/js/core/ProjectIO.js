import { TerrainType } from './AdvancedTerrainGenerator.js';

/** Marker written into every exported project file. */
export const PROJECT_FORMAT = 'weltbuilder-project';

/** Version tag written by {@link serializeProject}. */
export const PROJECT_VERSION = '2.0.0';

/**
 * Version tags this editor can read. Older files are still accepted as long as
 * they carry the complete generation configuration and the grid flag.
 */
export const SUPPORTED_VERSIONS = Object.freeze(['1.0.0', '2.0.0']);

/** Keys accepted for the serialized heightfield (`heightData` is canonical). */
export const HEIGHT_KEYS = Object.freeze(['heightData', 'heights']);

/** Keys accepted for the grid visibility flag (`gridVisible` is canonical). */
export const GRID_KEYS = Object.freeze(['gridVisible', 'showGrid']);

const MIN_RESOLUTION = 2;
const MAX_RESOLUTION = 1024;

/**
 * Every field of the generation configuration, with the ranges the editor UI
 * can actually represent. Import rejects anything outside of these bounds so a
 * restored project can always be shown faithfully in the controls.
 */
export const CONFIG_SCHEMA = Object.freeze([
    { key: 'size', label: 'Size (km)', type: 'number', min: 1, max: 20 },
    { key: 'resolution', label: 'Resolution', type: 'integer', min: MIN_RESOLUTION, max: MAX_RESOLUTION },
    { key: 'seed', label: 'Seed', type: 'integer', min: 0, max: 4294967295 },
    { key: 'geologicalComplexity', label: 'Geological Complexity', type: 'number', min: 0, max: 2 },
    { key: 'domainWarping', label: 'Domain Warping', type: 'number', min: 0, max: 1 },
    { key: 'reliefAmplitude', label: 'Relief Amplitude', type: 'number', min: 0.2, max: 4 },
    { key: 'featureScale', label: 'Feature Scale', type: 'number', min: 0.1, max: 3 },
    { key: 'terrainType', label: 'Terrain Type', type: 'enum', values: Object.values(TerrainType) },
    { key: 'advancedMode', label: 'Advanced Mode', type: 'boolean' }
]);

/** Thrown for every rejected project file; the message is user facing. */
export class ProjectValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = 'ProjectValidationError';
    }
}

function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function describeValue(value) {
    if (value === undefined) return 'nothing';
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'an array';
    if (typeof value === 'string') return `the string ${JSON.stringify(value)}`;
    if (typeof value === 'number') return `the number ${value}`;
    if (typeof value === 'boolean') return `the boolean ${value}`;
    return `a ${typeof value}`;
}

function formatBounds(field) {
    if (field.type === 'enum') return `one of ${field.values.join(', ')}`;
    if (field.type === 'boolean') return 'true or false';
    const range = `${field.min} to ${field.max}`;
    return field.type === 'integer' ? `an integer from ${range}` : `a number from ${range}`;
}

/**
 * Validates one configuration field and returns its normalized value.
 *
 * @param {object} config parsed `config` object
 * @param {object} field entry of {@link CONFIG_SCHEMA}
 * @returns {number|string|boolean}
 */
function validateConfigField(config, field) {
    const value = config[field.key];

    if (value === undefined) {
        throw new ProjectValidationError(`Missing generation setting "config.${field.key}" (${field.label}).`);
    }

    if (field.type === 'boolean') {
        if (typeof value !== 'boolean') {
            throw new ProjectValidationError(
                `Invalid generation setting "config.${field.key}": expected true or false but found ${describeValue(value)}.`
            );
        }
        return value;
    }

    if (field.type === 'enum') {
        if (typeof value !== 'string' || !field.values.includes(value)) {
            throw new ProjectValidationError(
                `Invalid generation setting "config.${field.key}": expected ${formatBounds(field)} but found ${describeValue(value)}.`
            );
        }
        return value;
    }

    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new ProjectValidationError(
            `Invalid generation setting "config.${field.key}": expected ${formatBounds(field)} but found ${describeValue(value)}.`
        );
    }

    if (field.type === 'integer' && !Number.isInteger(value)) {
        throw new ProjectValidationError(
            `Invalid generation setting "config.${field.key}": expected ${formatBounds(field)} but found the non-integer ${value}.`
        );
    }

    if (value < field.min || value > field.max) {
        throw new ProjectValidationError(
            `Invalid generation setting "config.${field.key}": ${value} is outside the supported range (${field.min} to ${field.max}).`
        );
    }

    return value;
}

/**
 * Validates the complete generation configuration.
 *
 * @param {unknown} config
 * @returns {object} a fresh config object containing exactly the schema fields
 */
export function validateConfig(config) {
    if (!isPlainObject(config)) {
        throw new ProjectValidationError(
            `Missing or invalid "config" object: expected a JSON object but found ${describeValue(config)}.`
        );
    }

    const validated = {};
    for (const field of CONFIG_SCHEMA) {
        validated[field.key] = validateConfigField(config, field);
    }
    return validated;
}

function readFlag(data, keys, label) {
    for (const key of keys) {
        if (data[key] !== undefined) return { key, value: data[key] };
    }
    return { key: keys[0], value: undefined };
}

/**
 * Validates an already parsed project document.
 *
 * Nothing outside of this function is touched: it either returns a fully
 * validated, freshly allocated project or throws {@link ProjectValidationError}.
 *
 * @param {unknown} data parsed JSON document
 * @returns {{version: string, config: object, heights: Float32Array, gridVisible: boolean, timestamp: unknown}}
 */
export function validateProjectData(data) {
    if (!isPlainObject(data)) {
        throw new ProjectValidationError(
            `Invalid project file: the root must be a JSON object but found ${describeValue(data)}.`
        );
    }

    const version = data.version;
    if (typeof version !== 'string' || version.trim() === '') {
        throw new ProjectValidationError(
            `Missing "version" tag: expected one of ${SUPPORTED_VERSIONS.join(', ')} but found ${describeValue(version)}.`
        );
    }
    if (!SUPPORTED_VERSIONS.includes(version)) {
        throw new ProjectValidationError(
            `Unsupported project version "${version}". This editor reads version ${SUPPORTED_VERSIONS.join(' or ')}.`
        );
    }

    const config = validateConfig(data.config);

    const { key: heightKey, value: rawHeights } = readFlag(data, HEIGHT_KEYS);
    if (!Array.isArray(rawHeights)) {
        throw new ProjectValidationError(
            `Missing or invalid height array "${heightKey}": expected an array of numbers but found ${describeValue(rawHeights)}.`
        );
    }

    const expectedLength = config.resolution * config.resolution;
    if (rawHeights.length !== expectedLength) {
        throw new ProjectValidationError(
            `Height array length mismatch: "${heightKey}" holds ${rawHeights.length} values but resolution ` +
            `${config.resolution}×${config.resolution} requires ${expectedLength}.`
        );
    }

    const heights = new Float32Array(expectedLength);
    for (let i = 0; i < rawHeights.length; i++) {
        const value = rawHeights[i];
        if (typeof value !== 'number') {
            throw new ProjectValidationError(
                `Invalid height at index ${i}: expected a finite number but found ${describeValue(value)}.`
            );
        }
        if (!Number.isFinite(value)) {
            throw new ProjectValidationError(
                `Invalid height at index ${i}: ${value} is not a finite number.`
            );
        }
        heights[i] = value;
        if (!Number.isFinite(heights[i])) {
            throw new ProjectValidationError(
                `Invalid height at index ${i}: ${value} is out of range for 32-bit terrain heights.`
            );
        }
    }

    const { key: gridKey, value: gridVisible } = readFlag(data, GRID_KEYS);
    if (typeof gridVisible !== 'boolean') {
        throw new ProjectValidationError(
            gridVisible === undefined
                ? `Missing grid visibility flag "${gridKey}": expected true or false.`
                : `Invalid grid visibility flag "${gridKey}": expected true or false but found ${describeValue(gridVisible)}.`
        );
    }

    return {
        version,
        config,
        heights,
        gridVisible,
        timestamp: data.timestamp
    };
}

/**
 * Reads and validates the raw text of a project file.
 *
 * @param {string} text file contents
 * @returns {{version: string, config: object, heights: Float32Array, gridVisible: boolean, timestamp: unknown}}
 */
export function parseProject(text) {
    if (typeof text !== 'string') {
        throw new ProjectValidationError('The selected file could not be read as text.');
    }

    const trimmed = text.replace(/^\uFEFF/, '').trim();
    if (trimmed.length === 0) {
        throw new ProjectValidationError('The selected file is empty.');
    }

    let data;
    try {
        data = JSON.parse(trimmed);
    } catch (error) {
        throw new ProjectValidationError(`Malformed JSON: ${error.message}`);
    }

    return validateProjectData(data);
}

/**
 * Builds the JSON document written by "Export Project".
 *
 * The heightfield is written as exact IEEE-754 numbers taken from the live
 * heightfield – never regenerated noise and never rounded for display.
 *
 * @param {object} options
 * @param {object} options.config full generation configuration
 * @param {Float32Array|number[]} options.heights live post-sculpt/erosion heights
 * @param {boolean} options.gridVisible current grid visibility
 * @param {number} [options.timestamp] export time in milliseconds
 * @returns {string} pretty printed JSON
 */
export function serializeProject({ config, heights, gridVisible, timestamp = Date.now() }) {
    if (!config || typeof config !== 'object') {
        throw new ProjectValidationError('Cannot export: the terrain configuration is unavailable.');
    }
    if (!heights || typeof heights.length !== 'number') {
        throw new ProjectValidationError('Cannot export: the terrain heightfield is unavailable.');
    }

    const exportedConfig = {};
    for (const field of CONFIG_SCHEMA) {
        exportedConfig[field.key] = config[field.key];
    }

    // Numbers are written exactly as IEEE-754 doubles (the float32 heights widen
    // losslessly), so an export -> import round trip is bit identical.
    const numbers = Array.from(heights);
    for (let i = 0; i < numbers.length; i++) {
        if (!Number.isFinite(numbers[i])) {
            throw new ProjectValidationError(`Cannot export: height at index ${i} is not a finite number.`);
        }
    }

    const header = {
        format: PROJECT_FORMAT,
        version: PROJECT_VERSION,
        timestamp,
        gridVisible: Boolean(gridVisible),
        seed: exportedConfig.seed,
        config: exportedConfig
    };

    // Metadata is pretty printed, the heightfield stays on a single compact line
    // so the file stays readable without inflating it by megabytes of whitespace.
    const prettyHeader = JSON.stringify(header, null, 2);
    const withoutClosingBrace = prettyHeader.slice(0, -1).trimEnd();
    return `${withoutClosingBrace},\n  "heightData": [${numbers.join(',')}]\n}\n`;
}
