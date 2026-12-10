export function exportHeightmapImage(heights, resolution) {
    if (!heights || heights.length !== resolution * resolution) {
        throw new Error('Height data does not match the terrain resolution.')
    }

    const canvas = document.createElement('canvas')
    canvas.width = resolution
    canvas.height = resolution
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('A 2D canvas is required to export a heightmap.')

    let minimum = Number.POSITIVE_INFINITY
    let maximum = Number.NEGATIVE_INFINITY
    for (let index = 0; index < heights.length; index += 1) {
        if (heights[index] < minimum) minimum = heights[index]
        if (heights[index] > maximum) maximum = heights[index]
    }
    const range = Math.max(maximum - minimum, 0.000001)

    const imageData = context.createImageData(resolution, resolution)
    for (let index = 0; index < heights.length; index += 1) {
        const normalized = Math.max(0, Math.min(1, (heights[index] - minimum) / range))
        const quantized = Math.round(normalized * 255)
        const offset = index * 4
        imageData.data[offset] = quantized
        imageData.data[offset + 1] = quantized
        imageData.data[offset + 2] = quantized
        imageData.data[offset + 3] = 255
    }
    context.putImageData(imageData, 0, 0)

    return canvas.toDataURL('image/png')
}
