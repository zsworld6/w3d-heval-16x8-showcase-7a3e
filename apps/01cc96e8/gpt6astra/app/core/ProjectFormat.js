import { TerrainType } from './AdvancedTerrainGenerator.js';
export function parseProject(text) {
    if (!text.trim())
        throw new Error('The project file is empty.');
    let project;
    try {
        project = JSON.parse(text);
    }
    catch {
        throw new Error('The file is not valid JSON.');
    }
    if (!project || typeof project !== 'object' || Array.isArray(project))
        throw new Error('Expected a project object.');
    if (project.version !== '1.0.0')
        throw new Error('Unsupported project version. Expected 1.0.0.');
    const c = project.config;
    if (!c || typeof c !== 'object' || Array.isArray(c))
        throw new Error('Missing generation configuration.');
    const bounds = { size: [1, 20], resolution: [2, 256], geologicalComplexity: [0, 2], domainWarping: [0, 1], reliefAmplitude: [0.2, 4], featureScale: [0.1, 3] };
    for (const [key, [min, max]] of Object.entries(bounds)) {
        if (typeof c[key] !== 'number' || !Number.isFinite(c[key]) || c[key] < min || c[key] > max)
            throw new Error(`Invalid config.${key}: expected a number from ${min} to ${max}.`);
    }
    if (!Number.isInteger(c.resolution))
        throw new Error('Resolution must be an integer.');
    if (!Number.isSafeInteger(c.seed))
        throw new Error('Seed must be a safe integer.');
    if (!Object.values(TerrainType).includes(c.terrainType))
        throw new Error('Invalid terrain type.');
    if (typeof c.advancedMode !== 'boolean')
        throw new Error('Advanced mode must be a boolean.');
    if (typeof project.gridVisible !== 'boolean')
        throw new Error('Grid visibility must be a boolean.');
    if (!Array.isArray(project.heightData) || project.heightData.length !== c.resolution ** 2)
        throw new Error('Height array length must equal resolution squared.');
    if (!project.heightData.every((h) => typeof h === 'number' && Number.isFinite(h) && Number.isFinite(Math.fround(h))))
        throw new Error('Every height must be a finite renderable number.');
    return { config: { ...c }, heightData: project.heightData, gridVisible: project.gridVisible };
}
