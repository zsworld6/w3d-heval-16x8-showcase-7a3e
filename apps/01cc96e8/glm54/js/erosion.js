import { clamp } from './utils.js'

export const DEFAULT_EROSION_CONFIG = Object.freeze({
    iterations: 100,
    rainStrength: 0.02,
    erosionStrength: 0.3,
    thermalRate: 0.1,
    evaporationRate: 0.012,
    sedimentCapacity: 4,
    depositionRate: 0.28,
    minSlope: 0.01,
    gravity: 4,
    angleOfRepose: 35,
    dropletLifetime: 30,
    dropletSpeed: 1
})

function sampleGrid(grid, resolution, x, y) {
    const x0 = clamp(Math.floor(x), 0, resolution - 1)
    const y0 = clamp(Math.floor(y), 0, resolution - 1)
    const x1 = Math.min(x0 + 1, resolution - 1)
    const y1 = Math.min(y0 + 1, resolution - 1)
    const tx = clamp(x - x0, 0, 1)
    const ty = clamp(y - y0, 0, 1)
    const bottom = grid[y0 * resolution + x0] * (1 - tx) + grid[y0 * resolution + x1] * tx
    const top = grid[y1 * resolution + x0] * (1 - tx) + grid[y1 * resolution + x1] * tx
    return bottom * (1 - ty) + top * ty
}

function gradientAt(grid, resolution, x, y) {
    const xIndex = clamp(Math.floor(x), 0, resolution - 2)
    const yIndex = clamp(Math.floor(y), 0, resolution - 2)
    const index = yIndex * resolution + xIndex
    return {
        x: (grid[index + 1] - grid[index]) * 0.5 + (grid[index + resolution + 1] - grid[index + resolution]) * 0.5,
        y: (grid[index + resolution] - grid[index]) * 0.5 + (grid[index + resolution + 1] - grid[index + 1]) * 0.5
    }
}

function randomFactory(seed) {
    let state = seed >>> 0
    return () => {
        state = (state + 0x6D2B79F5) >>> 0
        let value = state
        value = Math.imul(value ^ (value >>> 15), value | 1)
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296
    }
}

function simulateDroplet(heights, resolution, config, random) {
    let x = 1 + random() * (resolution - 3)
    let y = 1 + random() * (resolution - 3)
    let directionX = 0
    let directionY = 0
    let speed = config.dropletSpeed
    let water = config.rainStrength
    let sediment = 0

    for (let step = 0; step < config.dropletLifetime; step += 1) {
        const nodeX = Math.floor(x)
        const nodeY = Math.floor(y)
        const cellX = x - nodeX
        const cellY = y - nodeY
        const index = nodeY * resolution + nodeX
        const gradient = gradientAt(heights, resolution, x, y)

        directionX = directionX * (1 - config.evaporationRate) - gradient.x * config.gravity
        directionY = directionY * (1 - config.evaporationRate) - gradient.y * config.gravity
        const length = Math.hypot(directionX, directionY)
        if (length > 0.0001) {
            directionX = (directionX / length) * speed
            directionY = (directionY / length) * speed
        }

        const nextX = x + directionX
        const nextY = y + directionY
        if (nextX < 1 || nextX >= resolution - 2 || nextY < 1 || nextY >= resolution - 2) break

        const currentHeight = sampleGrid(heights, resolution, x, y)
        const nextHeight = sampleGrid(heights, resolution, nextX, nextY)
        const heightDifference = nextHeight - currentHeight
        const capacity = Math.max(-heightDifference, config.minSlope) * speed * water * config.sedimentCapacity

        if (sediment > capacity || heightDifference > 0) {
            const amountToDeposit = heightDifference > 0
                ? Math.min(heightDifference, sediment)
                : (sediment - capacity) * config.depositionRate
            sediment -= amountToDeposit

            const weights = [
                (1 - cellX) * (1 - cellY),
                cellX * (1 - cellY),
                (1 - cellX) * cellY,
                cellX * cellY
            ]
            const offsets = [0, 1, resolution, resolution + 1]
            for (let corner = 0; corner < 4; corner += 1) {
                heights[index + offsets[corner]] += amountToDeposit * weights[corner]
            }
        } else {
            const amountToErode = Math.min(
                (capacity - sediment) * config.erosionStrength,
                -heightDifference * 0.72
            )
            const weights = [
                (1 - cellX) * (1 - cellY),
                cellX * (1 - cellY),
                (1 - cellX) * cellY,
                cellX * cellY
            ]
            const offsets = [0, 1, resolution, resolution + 1]
            for (let corner = 0; corner < 4; corner += 1) {
                const eroded = Math.min(
                    Math.max(heights[index + offsets[corner]] - (currentHeight - 30), 0),
                    amountToErode * weights[corner]
                )
                heights[index + offsets[corner]] -= eroded
                sediment += eroded
            }
        }

        speed = Math.sqrt(Math.max(0, speed * speed + (-heightDifference) * config.gravity))
        water *= 1 - config.evaporationRate
        if (water < 0.00002) break
        x = nextX
        y = nextY
    }
}

function thermalStep(heights, resolution, config) {
    const slopeThreshold = Math.tan((config.angleOfRepose * Math.PI) / 180)
    const difference = new Float64Array(heights.length)
    for (let y = 0; y < resolution - 1; y += 1) {
        for (let x = 0; x < resolution - 1; x += 1) {
            const index = y * resolution + x
            const height = heights[index]
            const right = heights[index + 1]
            const down = heights[index + resolution]
            const rightDifference = height - right
            const downDifference = height - down
            if (rightDifference > slopeThreshold) {
                const transfer = (rightDifference - slopeThreshold) * 0.24 * config.thermalRate
                difference[index] -= transfer
                difference[index + 1] += transfer
            }
            if (downDifference > slopeThreshold) {
                const transfer = (downDifference - slopeThreshold) * 0.24 * config.thermalRate
                difference[index] -= transfer
                difference[index + resolution] += transfer
            }
        }
    }
    for (let index = 0; index < heights.length; index += 1) {
        heights[index] += difference[index]
    }
}

export function applyErosion(source, resolution, config, seed = 1337) {
    const heights = Float64Array.from(source)
    const random = randomFactory(seed + config.iterations * 17)
    const dropletsPerIteration = Math.max(48, Math.floor(resolution * 0.75))
    const workingConfig = { ...DEFAULT_EROSION_CONFIG, ...config }

    for (let iteration = 0; iteration < workingConfig.iterations; iteration += 1) {
        for (let droplet = 0; droplet < dropletsPerIteration; droplet += 1) {
            simulateDroplet(heights, resolution, workingConfig, random)
        }
        if (iteration % 3 === 0) thermalStep(heights, resolution, workingConfig)
    }

    return heights
}

export function carveRiver(source, resolution, config, seed = 4242) {
    const heights = Float64Array.from(source)
    const random = randomFactory(seed)
    const points = []
    const steps = Math.max(48, Math.floor(resolution * 0.72))
    let x = resolution * (0.16 + random() * 0.12)
    let y = resolution * (0.12 + random() * 0.15)
    const endX = resolution * (0.68 + random() * 0.17)
    const endY = resolution * (0.72 + random() * 0.16)
    const bendPhase = random() * Math.PI * 2

    for (let step = 0; step <= steps; step += 1) {
        const t = step / steps
        const bend = Math.sin(t * Math.PI * 2.4 + bendPhase) * resolution * 0.075 * Math.sin(t * Math.PI)
        points.push({
            x: x + (endX - x) * t + bend,
            y: y + (endY - y) * t + Math.cos(t * Math.PI * 1.7 + bendPhase) * resolution * 0.035
        })
    }

    for (let index = 0; index < points.length - 1; index += 1) {
        const start = points[index]
        const end = points[index + 1]
        const segmentSteps = Math.max(1, Math.ceil(Math.hypot(end.x - start.x, end.y - start.y)))
        for (let segment = 0; segment < segmentSteps; segment += 1) {
            const t = segment / segmentSteps
            const centerX = start.x + (end.x - start.x) * t
            const centerY = start.y + (end.y - start.y) * t
            const radius = resolution * (0.007 + Math.sin(t * Math.PI) * 0.003)
            const x0 = Math.max(0, Math.floor(centerX - radius - 2))
            const x1 = Math.min(resolution - 1, Math.ceil(centerX + radius + 2))
            const y0 = Math.max(0, Math.floor(centerY - radius - 2))
            const y1 = Math.min(resolution - 1, Math.ceil(centerY + radius + 2))
            for (let py = y0; py <= y1; py += 1) {
                for (let px = x0; px <= x1; px += 1) {
                    const distance = Math.hypot(px - centerX, py - centerY)
                    if (distance > radius * 1.7) continue
                    const influence = Math.pow(clamp(1 - distance / (radius * 1.7), 0, 1), 1.7)
                    const currentIndex = py * resolution + px
                    const depth = (2.4 + Math.sin(t * Math.PI) * 5.5) * influence
                    heights[currentIndex] -= depth
                    if (influence > 0.4 && px > 1 && py > 1 && px < resolution - 2 && py < resolution - 2) {
                        heights[currentIndex - 1] += depth * 0.08
                        heights[currentIndex + 1] += depth * 0.08
                        heights[currentIndex - resolution] += depth * 0.08
                        heights[currentIndex + resolution] += depth * 0.08
                    }
                }
            }
        }
    }

    const smooth = new Float64Array(heights.length)
    for (let index = 0; index < heights.length; index += 1) {
        const x = index % resolution
        const y = Math.floor(index / resolution)
        if (x === 0 || y === 0 || x === resolution - 1 || y === resolution - 1) {
            smooth[index] = heights[index]
        } else {
            smooth[index] = heights[index] * 0.72 +
                (heights[index - 1] + heights[index + 1] + heights[index - resolution] + heights[index + resolution]) * 0.07
        }
    }

    return applyErosion(smooth, resolution, {
        ...config,
        iterations: Math.max(12, Math.min(24, Math.round(config.iterations * 0.18))),
        rainStrength: 0.026
    }, seed + 88)
}
