import { clamp, fbm, ridgedNoise, smoothstep, valueNoise } from './utils.js'

export const TERRAIN_TYPES = Object.freeze([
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

export const DEFAULT_CONFIG = Object.freeze({
    size: 5,
    resolution: 256,
    seed: 123456,
    geologicalComplexity: 1,
    domainWarping: 0.5,
    reliefAmplitude: 2,
    featureScale: 1.5,
    terrainType: 'continental',
    advancedMode: true
})

function warpCoordinates(x, y, amount, seed) {
    if (amount <= 0) return { x, y }
    const warpX = fbm(x * 1.7 + 13.1, y * 1.7 - 7.4, 3, seed + 71) - 0.5
    const warpY = fbm(x * 1.7 - 21.7, y * 1.7 + 9.2, 3, seed + 149) - 0.5
    return {
        x: x + warpX * amount * 0.52,
        y: y + warpY * amount * 0.52
    }
}

function distanceToCenter(x, y) {
    const dx = x - 0.5
    const dy = y - 0.5
    return Math.sqrt(dx * dx + dy * dy)
}

function continental(x, y, nx, ny, seed, complexity) {
    const base = fbm(x * 1.65, y * 1.65, 5, seed + 11)
    const ridge = ridgedNoise(x * 2.45 + 4.3, y * 2.45 - 8.1, 6, seed + 29)
    const detail = fbm(x * 8.5, y * 8.5, 4, seed + 53)
    const mask = smoothstep(0.38, 0.72, fbm(nx * 1.15 + 3.7, ny * 1.15 - 1.9, 3, seed + 83))
    const valleys = smoothstep(0.52, 0.82, fbm(nx * 1.35 + 17.2, ny * 1.35 + 6.4, 3, seed + 97))
    const mountains = Math.pow(ridge, 1.25) * mask * (0.55 + complexity * 0.25)
    return 0.22 + base * 0.38 + mountains * 0.66 + detail * (0.05 + complexity * 0.035) - valleys * 0.12
}

function mountainRange(x, y, nx, ny, seed, complexity) {
    const ridge = ridgedNoise(x * 2.05 + 2.4, y * 2.05 + 7.7, 7, seed + 31)
    const secondary = ridgedNoise(x * 4.4 - 6.1, y * 4.4 + 2.3, 5, seed + 67)
    const base = fbm(x * 1.4, y * 1.4, 4, seed + 13)
    const foothills = smoothstep(0.2, 0.8, fbm(nx * 1.4 + 8.4, ny * 1.4 - 4.2, 3, seed + 89))
    return 0.16 + Math.pow(ridge, 1.15) * (0.62 + complexity * 0.14) + secondary * 0.22 * foothills + base * 0.2
}

function islandChain(x, y, nx, ny, seed, complexity) {
    const base = fbm(x * 1.8, y * 1.8, 5, seed + 19)
    const ridge = ridgedNoise(x * 3.3 + 1.2, y * 3.3 - 4.8, 5, seed + 41)
    const distance = distanceToCenter(nx, ny)
    const islands = 1 - smoothstep(0.18, 0.63, distance + (base - 0.5) * 0.22)
    const detail = fbm(x * 10, y * 10, 3, seed + 73)
    return 0.04 + (base * 0.42 + ridge * 0.48 + detail * 0.06) * islands * (0.75 + complexity * 0.15)
}

function valleySystem(x, y, nx, ny, seed, complexity) {
    const base = fbm(x * 1.55, y * 1.55, 5, seed + 23)
    const ridge = ridgedNoise(x * 2.7, y * 2.7, 5, seed + 59)
    const valleyField = Math.abs(fbm(nx * 2.2 + 5.1, ny * 2.2 - 3.3, 4, seed + 101) - 0.5) * 2
    const valleys = smoothstep(0.18, 0.7, valleyField)
    return 0.24 + base * 0.4 + ridge * 0.28 * (0.7 + complexity * 0.2) - valleys * 0.24
}

function plateau(x, y, nx, ny, seed, complexity) {
    const base = fbm(x * 1.5, y * 1.5, 5, seed + 37)
    const ridge = ridgedNoise(x * 3.1 + 3.8, y * 3.1 + 1.1, 4, seed + 79)
    const steps = Math.floor((base * 0.8 + ridge * 0.2) * 6) / 6
    const detail = fbm(x * 9, y * 9, 3, seed + 113)
    return 0.2 + steps * 0.62 + ridge * 0.14 + detail * 0.05 * complexity
}

function coastal(x, y, nx, ny, seed, complexity) {
    const base = fbm(x * 1.6, y * 1.6, 5, seed + 43)
    const ridge = ridgedNoise(x * 2.8 - 2.2, y * 2.8 + 6.6, 5, seed + 91)
    const ocean = smoothstep(0.48, 0.94, nx + (base - 0.5) * 0.16)
    const detail = fbm(x * 8, y * 8, 4, seed + 131)
    return 0.3 + base * 0.34 + ridge * 0.24 * (0.65 + complexity * 0.2) + detail * 0.05 - ocean * 0.58
}

function desert(x, y, nx, ny, seed, complexity) {
    const base = fbm(x * 1.35, y * 1.35, 4, seed + 47)
    const dunes = Math.sin((nx * 7.5 + base * 3.4 + Math.sin(ny * 4.2) * 0.4) * Math.PI) * 0.5 + 0.5
    const ridge = ridgedNoise(x * 2.2 + 8.3, y * 2.2 - 1.7, 4, seed + 103)
    const detail = fbm(x * 11, y * 11, 3, seed + 137)
    return 0.2 + base * 0.3 + dunes * (0.2 + complexity * 0.04) + ridge * 0.2 + detail * 0.04
}

function volcanic(x, y, nx, ny, seed, complexity) {
    const distance = distanceToCenter(nx, ny)
    const cone = Math.pow(clamp(1 - distance * 2.25, 0, 1), 1.35)
    const crater = smoothstep(0.1, 0.2, distance) * (1 - smoothstep(0.2, 0.3, distance))
    const ridge = ridgedNoise(x * 3.4, y * 3.4, 5, seed + 61)
    const base = fbm(x * 1.7, y * 1.7, 4, seed + 17)
    return 0.12 + cone * (0.72 + complexity * 0.12) - crater * 0.13 + ridge * 0.22 + base * 0.18
}

function glacier(x, y, nx, ny, seed, complexity) {
    const base = fbm(x * 1.45, y * 1.45, 5, seed + 53)
    const ridge = ridgedNoise(x * 2.5 + 4.9, y * 2.5 - 3.6, 5, seed + 109)
    const valleyField = Math.abs(fbm(nx * 1.9 - 7.3, ny * 1.9 + 2.8, 4, seed + 151) - 0.5) * 2
    const uValley = smoothstep(0.12, 0.52, valleyField)
    return 0.24 + base * 0.34 + ridge * 0.42 * (0.65 + complexity * 0.2) - uValley * 0.3
}

function canyon(x, y, nx, ny, seed, complexity) {
    const base = fbm(x * 1.4, y * 1.4, 4, seed + 71)
    const canyonField = Math.abs(fbm(nx * 1.7 + 11.4, ny * 1.7 - 5.2, 4, seed + 163) - 0.5) * 2
    const canyonMask = smoothstep(0.08, 0.34, canyonField)
    const strata = Math.floor((base * 0.7 + 0.15) * 8) / 8
    const detail = fbm(x * 7, y * 7, 3, seed + 179)
    return 0.34 + strata * 0.52 + detail * 0.04 - canyonMask * 0.36 * (0.7 + complexity * 0.15)
}

const GENERATORS = {
    continental,
    mountain_range: mountainRange,
    island_chain: islandChain,
    valley_system: valleySystem,
    plateau,
    coastal,
    desert,
    volcanic,
    glacier,
    canyon
}

export function generateTerrain(config) {
    const resolution = config.resolution
    const heights = new Float64Array(resolution * resolution)
    const generator = GENERATORS[config.terrainType] || continental
    const complexity = clamp(config.geologicalComplexity, 0, 2)
    const scale = config.featureScale > 0 ? config.featureScale : 1
    const seed = config.seed | 0
    const heightScale = (config.terrainType === 'desert' ? 520 : 980) * config.reliefAmplitude

    for (let row = 0; row < resolution; row += 1) {
        const ny = row / (resolution - 1)
        for (let column = 0; column < resolution; column += 1) {
            const nx = column / (resolution - 1)
            const warped = warpCoordinates(nx, ny, config.domainWarping, seed)
            const x = warped.x * (1.55 / scale)
            const y = warped.y * (1.55 / scale)
            const raw = generator(x, y, nx, ny, seed, complexity)
            const index = row * resolution + column
            heights[index] = (raw - 0.34) * heightScale
        }
    }

    return heights
}

export function terrainHeightStats(heights) {
    let minimum = Number.POSITIVE_INFINITY
    let maximum = Number.NEGATIVE_INFINITY
    let total = 0
    for (let index = 0; index < heights.length; index += 1) {
        const height = heights[index]
        if (height < minimum) minimum = height
        if (height > maximum) maximum = height
        total += height
    }
    return {
        minimum,
        maximum,
        average: heights.length ? total / heights.length : 0
    }
}

export { valueNoise }
