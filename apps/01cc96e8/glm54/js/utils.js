export const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

export const lerp = (a, b, t) => a + (b - a) * t

export const smoothstep = (edge0, edge1, value) => {
    const t = clamp((value - edge0) / (edge1 - edge0), 0, 1)
    return t * t * (3 - 2 * t)
}

export const fract = (value) => value - Math.floor(value)

export function hash2(x, y, seed = 0) {
    let hash = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177)
    hash ^= hash >>> 16
    return (hash >>> 0) / 4294967295
}

export function valueNoise(x, y, seed = 0) {
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const tx = x - x0
    const ty = y - y0
    const sx = tx * tx * (3 - 2 * tx)
    const sy = ty * ty * (3 - 2 * ty)
    const a = hash2(x0, y0, seed)
    const b = hash2(x0 + 1, y0, seed)
    const c = hash2(x0, y0 + 1, seed)
    const d = hash2(x0 + 1, y0 + 1, seed)
    return lerp(lerp(a, b, sx), lerp(c, d, sx), sy)
}

export function fbm(x, y, octaves = 5, seed = 0, lacunarity = 2, gain = 0.5) {
    let total = 0
    let amplitude = 1
    let frequency = 1
    let normalization = 0
    for (let octave = 0; octave < octaves; octave += 1) {
        total += valueNoise(x * frequency, y * frequency, seed + octave * 1013) * amplitude
        normalization += amplitude
        amplitude *= gain
        frequency *= lacunarity
    }
    return total / normalization
}

export function ridgedNoise(x, y, octaves = 5, seed = 0) {
    let total = 0
    let amplitude = 0.55
    let frequency = 1
    let normalization = 0
    let weight = 1
    for (let octave = 0; octave < octaves; octave += 1) {
        const noise = 1 - Math.abs(valueNoise(x * frequency, y * frequency, seed + octave * 1619) * 2 - 1)
        weight = clamp(noise * 1.6, 0, 1)
        total += noise * noise * weight * amplitude
        normalization += amplitude
        amplitude *= 0.5
        frequency *= 2.03
    }
    return total / normalization
}

export function mulberry32(seed) {
    let state = seed >>> 0
    return () => {
        state = (state + 0x6D2B79F5) >>> 0
        let value = state
        value = Math.imul(value ^ (value >>> 15), value | 1)
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296
    }
}

export function formatNumber(value, digits = 2) {
    return Number.isFinite(value) ? value.toFixed(digits) : '—'
}

export function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.rel = 'noopener'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}
