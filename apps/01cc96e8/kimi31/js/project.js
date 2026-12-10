export const PROJECT_FORMAT = 'weltbuilder-project'
export const PROJECT_VERSION = '1.0.0'

export const TERRAIN_TYPES = Object.freeze([
  'continental',
  'mountain_range',
  'island_chain',
  'valley_system'
])

export class ProjectValidationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ProjectValidationError'
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function requireFiniteNumber(config, key, minimum, maximum, integer = false) {
  const value = config[key]
  if (typeof value !== 'number' || !Number.isFinite(value) || (integer && !Number.isInteger(value)) || value < minimum || value > maximum) {
    const kind = integer ? 'an integer' : 'a finite number'
    throw new ProjectValidationError(`Invalid config.${key}: expected ${kind} from ${minimum} to ${maximum}.`)
  }
  return value
}

export function serializeProject({ config, heightData, gridVisible }) {
  const project = {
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
    heightData: Array.from(heightData),
    gridVisible
  }
  return JSON.stringify(project)
}

export function parseProject(source) {
  if (typeof source !== 'string' || source.trim().length === 0) {
    throw new ProjectValidationError('The selected file is empty.')
  }

  let project
  try {
    project = JSON.parse(source)
  } catch {
    throw new ProjectValidationError('The selected file is not valid JSON.')
  }

  if (!isRecord(project)) {
    throw new ProjectValidationError('Invalid project: the JSON root must be an object.')
  }
  if (project.format !== undefined && project.format !== PROJECT_FORMAT) {
    throw new ProjectValidationError('Invalid project format. Choose a Weltbuilder project file.')
  }
  if (project.version !== PROJECT_VERSION) {
    throw new ProjectValidationError(`Unsupported project version. This editor supports version ${PROJECT_VERSION}.`)
  }
  if (!isRecord(project.config)) {
    throw new ProjectValidationError('Missing or invalid generation configuration.')
  }

  const config = {
    size: requireFiniteNumber(project.config, 'size', 1, 20),
    resolution: requireFiniteNumber(project.config, 'resolution', 2, 512, true),
    seed: requireFiniteNumber(project.config, 'seed', 0, 999999999, true),
    geologicalComplexity: requireFiniteNumber(project.config, 'geologicalComplexity', 0, 2),
    domainWarping: requireFiniteNumber(project.config, 'domainWarping', 0, 1),
    reliefAmplitude: requireFiniteNumber(project.config, 'reliefAmplitude', 0.2, 4),
    featureScale: requireFiniteNumber(project.config, 'featureScale', 0.1, 3),
    terrainType: project.config.terrainType,
    advancedMode: project.config.advancedMode
  }

  if (!TERRAIN_TYPES.includes(config.terrainType)) {
    throw new ProjectValidationError(`Invalid config.terrainType: expected one of ${TERRAIN_TYPES.join(', ')}.`)
  }
  if (typeof config.advancedMode !== 'boolean') {
    throw new ProjectValidationError('Invalid config.advancedMode: expected a boolean.')
  }
  if (typeof project.gridVisible !== 'boolean') {
    throw new ProjectValidationError('Invalid gridVisible flag: expected a boolean.')
  }
  if (!Array.isArray(project.heightData)) {
    throw new ProjectValidationError('Missing or invalid heightData: expected an array of numeric heights.')
  }

  const expectedLength = config.resolution * config.resolution
  if (project.heightData.length !== expectedLength) {
    throw new ProjectValidationError(`Height array length mismatch: expected ${expectedLength.toLocaleString()} values for a ${config.resolution} × ${config.resolution} mesh, received ${project.heightData.length.toLocaleString()}.`)
  }

  const heightData = new Float64Array(expectedLength)
  for (let index = 0; index < expectedLength; index += 1) {
    const height = project.heightData[index]
    if (typeof height !== 'number' || !Number.isFinite(height)) {
      throw new ProjectValidationError(`Invalid height at index ${index}: every height must be a finite number.`)
    }
    heightData[index] = height
  }

  return { config, heightData, gridVisible: project.gridVisible }
}
