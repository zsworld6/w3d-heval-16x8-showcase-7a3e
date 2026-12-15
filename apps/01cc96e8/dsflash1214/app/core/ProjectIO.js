export const PROJECT_VERSION = '1.0.0'

const TERRAIN_TYPES = new Set([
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
])

export class ProjectValidationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ProjectValidationError'
  }
}

function fail(message) {
  throw new ProjectValidationError(message)
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key)
}

function readNumber(object, key, { min, max, integer = false } = {}) {
  if (!hasOwn(object, key) || object[key] === undefined) {
    fail(`Config field "${key}" is missing.`)
  }

  const value = object[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(`Config field "${key}" must be a finite number.`)
  }

  if (integer && !Number.isSafeInteger(value)) {
    fail(`Config field "${key}" must be a finite integer.`)
  }

  if (min !== undefined && value < min) {
    fail(`Config field "${key}" must be at least ${min}.`)
  }

  if (max !== undefined && value > max) {
    fail(`Config field "${key}" must be at most ${max}.`)
  }

  return value
}

function validateConfig(rawConfig) {
  if (!isRecord(rawConfig)) {
    fail('Project config is missing or is not an object.')
  }

  const terrainType = rawConfig.terrainType
  if (typeof terrainType !== 'string' || !TERRAIN_TYPES.has(terrainType)) {
    fail(`Config field "terrainType" must be one of: ${Array.from(TERRAIN_TYPES).join(', ')}.`)
  }

  if (typeof rawConfig.advancedMode !== 'boolean') {
    fail('Config field "advancedMode" must be a boolean.')
  }

  return {
    size: readNumber(rawConfig, 'size', { min: 1, max: 20 }),
    resolution: readNumber(rawConfig, 'resolution', { min: 2, max: 1024, integer: true }),
    seed: readNumber(rawConfig, 'seed', { integer: true }),
    geologicalComplexity: readNumber(rawConfig, 'geologicalComplexity', { min: 0, max: 2 }),
    domainWarping: readNumber(rawConfig, 'domainWarping', { min: 0, max: 1 }),
    reliefAmplitude: readNumber(rawConfig, 'reliefAmplitude', { min: 0.2, max: 4 }),
    featureScale: readNumber(rawConfig, 'featureScale', { min: 0.1, max: 3 }),
    terrainType,
    advancedMode: rawConfig.advancedMode
  }
}

export function validateProjectData(data) {
  if (!isRecord(data)) {
    fail('Project file must contain a JSON object.')
  }

  if (typeof data.version !== 'string' || data.version.trim() === '') {
    fail('Project is missing a valid version tag.')
  }

  if (data.version !== PROJECT_VERSION) {
    fail(`Unsupported project version "${data.version}". This editor supports version ${PROJECT_VERSION}.`)
  }

  const config = validateConfig(data.config)

  if (data.seed !== undefined) {
    if (typeof data.seed !== 'number' || !Number.isFinite(data.seed) || !Number.isSafeInteger(data.seed)) {
      fail('Project seed must be a finite integer.')
    }
  }

  if (typeof data.gridVisible !== 'boolean') {
    fail('Project field "gridVisible" is missing or is not a boolean.')
  }

  if (!Array.isArray(data.heightData)) {
    fail('Project field "heightData" is missing or is not an array.')
  }

  const expectedLength = config.resolution * config.resolution
  if (data.heightData.length !== expectedLength) {
    fail(`Project height array length ${data.heightData.length} does not match resolution ${config.resolution} (expected ${expectedLength}).`)
  }

  const heightData = new Float64Array(expectedLength)
  for (let index = 0; index < expectedLength; index++) {
    const height = data.heightData[index]
    if (typeof height !== 'number' || !Number.isFinite(height)) {
      fail(`Project height array contains a non-finite or invalid value at index ${index}.`)
    }
    heightData[index] = height
  }

  return {
    version: PROJECT_VERSION,
    config,
    seed: config.seed,
    gridVisible: data.gridVisible,
    heightData
  }
}

export function parseProjectText(text) {
  if (typeof text !== 'string') {
    fail('Project file could not be read.')
  }

  const normalizedText = text.replace(/^\uFEFF/, '')
  if (normalizedText.trim() === '') {
    fail('Project file is empty.')
  }

  let parsed
  try {
    parsed = JSON.parse(normalizedText)
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'invalid JSON syntax'
    fail(`Project file is not valid JSON: ${detail}`)
  }

  return validateProjectData(parsed)
}

export function serializeProject({ config, seed, gridVisible, heightData }) {
  const document = {
    version: PROJECT_VERSION,
    config: {
      size: config.size,
      resolution: config.resolution,
      seed,
      geologicalComplexity: config.geologicalComplexity,
      domainWarping: config.domainWarping,
      reliefAmplitude: config.reliefAmplitude,
      featureScale: config.featureScale,
      terrainType: config.terrainType,
      advancedMode: config.advancedMode
    },
    seed,
    gridVisible,
    heightData: Array.from(heightData)
  }

  return JSON.stringify(document, null, 2)
}
