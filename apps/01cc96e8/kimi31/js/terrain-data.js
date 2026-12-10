function hash2D(x, y, seed) {
  let value = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed | 0, 1442695041)
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295
}

function smoothstep(edge0, edge1, value) {
  const amount = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
  return amount * amount * (3 - 2 * amount)
}

function noise2D(x, y, seed) {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const tx = x - x0
  const ty = y - y0
  const sx = tx * tx * (3 - 2 * tx)
  const sy = ty * ty * (3 - 2 * ty)
  const a = hash2D(x0, y0, seed)
  const b = hash2D(x0 + 1, y0, seed)
  const c = hash2D(x0, y0 + 1, seed)
  const d = hash2D(x0 + 1, y0 + 1, seed)
  const top = a + (b - a) * sx
  const bottom = c + (d - c) * sx
  return (top + (bottom - top) * sy) * 2 - 1
}

function fbm(x, y, seed, octaves) {
  let amplitude = 0.5
  let frequency = 1
  let total = 0
  let normalizer = 0
  for (let octave = 0; octave < octaves; octave += 1) {
    total += noise2D(x * frequency, y * frequency, seed + octave * 1013) * amplitude
    normalizer += amplitude
    amplitude *= 0.5
    frequency *= 2.03
  }
  return total / normalizer
}

function ridged(x, y, seed, octaves) {
  let amplitude = 0.55
  let frequency = 1
  let total = 0
  let normalizer = 0
  for (let octave = 0; octave < octaves; octave += 1) {
    const ridge = 1 - Math.abs(noise2D(x * frequency, y * frequency, seed + octave * 719))
    total += ridge * ridge * amplitude
    normalizer += amplitude
    amplitude *= 0.52
    frequency *= 2.08
  }
  return total / normalizer
}

export function generateHeightData(config) {
  const { resolution, seed, geologicalComplexity, domainWarping, reliefAmplitude, featureScale, terrainType } = config
  const heights = new Float64Array(resolution * resolution)
  const octaves = Math.max(3, Math.round(4 + geologicalComplexity * 2))
  const frequency = 1.55 / featureScale

  for (let row = 0; row < resolution; row += 1) {
    const v = (row / (resolution - 1)) * 2 - 1
    for (let column = 0; column < resolution; column += 1) {
      const u = (column / (resolution - 1)) * 2 - 1
      const warpX = fbm(u * 1.35 + 17.2, v * 1.35 - 8.4, seed + 101, 3) * domainWarping * 0.52
      const warpY = fbm(u * 1.35 - 4.7, v * 1.35 + 12.9, seed + 307, 3) * domainWarping * 0.52
      const x = (u + warpX) * frequency
      const y = (v + warpY) * frequency
      const base = fbm(x * 1.3, y * 1.3, seed + 43, octaves)
      const mountains = ridged(x * 1.85 + 8, y * 1.85 - 3, seed + 79, octaves)
      const radial = Math.sqrt(u * u * 0.82 + v * v * 1.08)
      const coast = 1 - smoothstep(0.58, 1.24, radial)
      let height

      if (terrainType === 'mountain_range') {
        const spine = Math.pow(mountains, 2.25)
        height = -72 + coast * (92 + base * 72 + spine * 390) * reliefAmplitude
      } else if (terrainType === 'island_chain') {
        const islandA = Math.exp(-((u + 0.4) ** 2 * 7 + (v + 0.18) ** 2 * 10))
        const islandB = Math.exp(-((u - 0.32) ** 2 * 13 + (v - 0.25) ** 2 * 8))
        const islandC = Math.exp(-((u - 0.08) ** 2 * 24 + (v + 0.48) ** 2 * 22))
        const islands = Math.max(islandA, islandB, islandC)
        height = -92 + islands * (115 + base * 85 + mountains * 165) * reliefAmplitude
      } else if (terrainType === 'valley_system') {
        const valleyPath = u + Math.sin(v * 3.1 + seed * 0.0001) * 0.18
        const valley = Math.exp(-valleyPath * valleyPath * 19)
        const uplands = Math.max(0, base * 65 + mountains * 190) * reliefAmplitude
        height = -58 + coast * (90 + uplands - valley * (115 + uplands * 0.68))
      } else {
        const foothills = (base + 0.3) * 68
        const alpine = Math.pow(Math.max(0, mountains - 0.2), 2.1) * 245
        height = -82 + coast * (96 + foothills + alpine) * reliefAmplitude
      }

      const detail = noise2D(x * 13.5, y * 13.5, seed + 997) * geologicalComplexity * 3.2 * coast
      heights[row * resolution + column] = height + detail
    }
  }
  return heights
}

export function erodeHeightData(heights, resolution, settings) {
  const { iterations, rainStrength, erosionStrength, thermalRate } = settings
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const source = heights.slice()
    for (let row = 1; row < resolution - 1; row += 1) {
      for (let column = 1; column < resolution - 1; column += 1) {
        const index = row * resolution + column
        const current = source[index]
        const neighbors = [index - 1, index + 1, index - resolution, index + resolution]
        let lowestIndex = neighbors[0]
        for (let neighbor = 1; neighbor < neighbors.length; neighbor += 1) {
          if (source[neighbors[neighbor]] < source[lowestIndex]) lowestIndex = neighbors[neighbor]
        }
        const downhill = Math.max(0, current - source[lowestIndex])
        const average = neighbors.reduce((sum, neighbor) => sum + source[neighbor], 0) / 4
        const sediment = Math.min(downhill * 0.018 * erosionStrength, 1.8)
        const thermal = (average - current) * thermalRate * 0.014
        heights[index] = current - sediment + thermal + rainStrength * 0.0015
        heights[lowestIndex] += sediment * 0.52
      }
    }
  }
  return heights
}

export function carveRiver(heights, resolution, worldSize, seed) {
  for (let row = 1; row < resolution - 1; row += 1) {
    const v = row / (resolution - 1)
    const riverCenter = 0.5 + Math.sin(v * 9 + seed * 0.00007) * 0.075 + Math.sin(v * 21) * 0.018
    const width = 0.012 + v * 0.009
    for (let column = 1; column < resolution - 1; column += 1) {
      const u = column / (resolution - 1)
      const distance = Math.abs(u - riverCenter)
      if (distance > width * 3.2) continue
      const influence = Math.exp(-(distance * distance) / (width * width * 0.8))
      const index = row * resolution + column
      const target = -10 + (1 - v) * 18
      const carved = Math.min(heights[index], target + distance * worldSize * 0.24)
      heights[index] += (carved - heights[index]) * influence * 0.92
    }
  }
  return heights
}
