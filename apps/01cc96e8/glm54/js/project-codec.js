/**
 * Weltbuilder project schema (version 1.0.0):
 * {
 *   version: '1.0.0',
 *   config: { size, resolution, seed, geologicalComplexity, domainWarping,
 *             reliefAmplitude, featureScale, terrainType, advancedMode },
 *   seed: number,                      // mirror of config.seed for compatibility
 *   heightData: number[],              // exact current heights, row-major
 *   gridVisible: boolean,
 *   timestamp: number,                 // ms since epoch
 *   exportedAt: string                 // ISO timestamp
 * }
 */
export const PROJECT_VERSION = '1.0.0'

export const CONFIG_FIELDS = Object.freeze({
    size: { type: 'number', min: 1, max: 20, integer: true },
    resolution: { type: 'number', min: 16, max: 512, integer: true },
    seed: { type: 'integer', min: -2147483648, max: 2147483647 },
    geologicalComplexity: { type: 'number', min: 0, max: 2 },
    domainWarping: { type: 'number', min: 0, max: 1 },
    reliefAmplitude: { type: 'number', min: 0.2, max: 4 },
    featureScale: { type: 'number', min: 0.1, max: 3 },
    terrainType: { type: 'enum', values: [
        'continental', 'island_chain', 'mountain_range', 'valley_system', 'plateau',
        'coastal', 'desert', 'volcanic', 'glacier', 'canyon'
    ] },
    advancedMode: { type: 'boolean' }
})

export class ProjectValidationError extends Error {
    constructor(message) {
        super(message)
        this.name = 'ProjectValidationError'
    }
}

function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validateConfig(config) {
    if (!isRecord(config)) {
        throw new ProjectValidationError('Project configuration is missing or invalid.')
    }

    const validated = {}
    for (const [field, rules] of Object.entries(CONFIG_FIELDS)) {
        if (!(field in config)) {
            throw new ProjectValidationError(`Configuration field "${field}" is missing.`)
        }
        const value = config[field]
        if (rules.type === 'boolean') {
            if (typeof value !== 'boolean') {
                throw new ProjectValidationError(`Configuration field "${field}" must be true or false.`)
            }
            validated[field] = value
            continue
        }
        if (rules.type === 'enum') {
            if (typeof value !== 'string' || !rules.values.includes(value)) {
                throw new ProjectValidationError(`Configuration field "${field}" has an unsupported value.`)
            }
            validated[field] = value
            continue
        }

        const numberLabel = rules.integer ? 'an integer' : 'a number'
        if (typeof value !== 'number' || !Number.isFinite(value)) {
            throw new ProjectValidationError(`Configuration field "${field}" must be ${numberLabel}.`)
        }
        if (rules.integer && !Number.isInteger(value)) {
            throw new ProjectValidationError(`Configuration field "${field}" must be an integer.`)
        }
        if (value < rules.min || value > rules.max) {
            throw new ProjectValidationError(`Configuration field "${field}" is outside its supported range.`)
        }
        validated[field] = value
    }

    return validated
}

export function serializeProject(config, heights, options = {}) {
    if (!(heights instanceof Float32Array) && !(heights instanceof Float64Array) && !Array.isArray(heights)) {
        throw new TypeError('Height data must be a numeric array.')
    }
    if (heights.length === 0) {
        throw new RangeError('Cannot export an empty height array.')
    }
    for (let index = 0; index < heights.length; index += 1) {
        if (!Number.isFinite(heights[index])) {
            throw new RangeError(`Height value at index ${index} is not finite.`)
        }
    }

    const gridVisible = options.gridVisible
    if (typeof gridVisible !== 'boolean') {
        throw new TypeError('Grid visibility must be a boolean.')
    }

    const project = {
        version: PROJECT_VERSION,
        config: { ...config },
        seed: config.seed,
        heightData: Array.from(heights),
        gridVisible,
        timestamp: options.timestamp || Date.now(),
        exportedAt: options.exportedAt || new Date().toISOString()
    }

    return JSON.stringify(project, null, 2)
}

export function deserializeProject(source) {
    if (typeof source !== 'string') {
        throw new ProjectValidationError('Project file could not be read.')
    }
    if (source.trim().length === 0) {
        throw new ProjectValidationError('Project file is empty.')
    }

    let parsed
    try {
        parsed = JSON.parse(source)
    } catch (error) {
        throw new ProjectValidationError(`Project file contains malformed JSON: ${error.message}`)
    }

    if (!isRecord(parsed)) {
        throw new ProjectValidationError('Project file must contain a JSON object.')
    }
    if (!('version' in parsed)) {
        throw new ProjectValidationError('Project file is missing its version tag.')
    }
    if (typeof parsed.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(parsed.version)) {
        throw new ProjectValidationError('Project version tag is invalid.')
    }
    if (parsed.version !== PROJECT_VERSION) {
        throw new ProjectValidationError(`Unsupported project version "${parsed.version}". Expected version ${PROJECT_VERSION}.`)
    }

    if (!('config' in parsed)) {
        throw new ProjectValidationError('Project file is missing its generation configuration.')
    }
    const config = validateConfig(parsed.config)
    const expectedLength = config.resolution * config.resolution

    if (!('heightData' in parsed)) {
        throw new ProjectValidationError('Project file is missing its height array.')
    }
    if (!Array.isArray(parsed.heightData)) {
        throw new ProjectValidationError('Project height data must be an array.')
    }
    if (parsed.heightData.length !== expectedLength) {
        throw new ProjectValidationError(
            `Height array length does not match the ${config.resolution} × ${config.resolution} configuration. ` +
            `Expected ${expectedLength} values, found ${parsed.heightData.length}.`
        )
    }

    const heights = new Float64Array(parsed.heightData.length)
    for (let index = 0; index < parsed.heightData.length; index += 1) {
        const height = parsed.heightData[index]
        if (typeof height !== 'number' || !Number.isFinite(height)) {
            throw new ProjectValidationError(`Height value at index ${index} must be a finite number.`)
        }
        heights[index] = height
    }

    if (!('gridVisible' in parsed)) {
        throw new ProjectValidationError('Project file is missing the grid visibility flag.')
    }
    if (typeof parsed.gridVisible !== 'boolean') {
        throw new ProjectValidationError('Project grid visibility flag must be true or false.')
    }

    return {
        version: PROJECT_VERSION,
        config,
        heights,
        gridVisible: parsed.gridVisible,
        exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null
    }
}

export function parseVersion(version) {
    if (typeof version !== 'string') return null
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version)
    if (!match) return null
    return match.slice(1).map(Number)
}
