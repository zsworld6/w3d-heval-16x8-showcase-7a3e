import * as THREE from 'three'

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

export class BrushSystem {
    constructor(scene, camera, canvas, onSculpt) {
        this.scene = scene
        this.camera = camera
        this.canvas = canvas
        this.onSculpt = onSculpt
        this.terrain = null
        this.heights = null
        this.resolution = 0
        this.worldSize = 5000
        this.active = false
        this.pointerDown = false
        this.settings = { size: 10, strength: 0.5, mode: 'raise', mountainPreset: null }
        this.raycaster = new THREE.Raycaster()
        this.pointer = new THREE.Vector2()
        this.preview = new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(
                Array.from({ length: 65 }, (_, index) => {
                    const angle = (index / 64) * Math.PI * 2
                    return new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle))
                })
            ),
            new THREE.LineBasicMaterial({
                color: 0xffb15c,
                transparent: true,
                opacity: 0.9,
                depthTest: false
            })
        )
        this.preview.renderOrder = 10
        this.preview.visible = false
        this.preview.frustumCulled = false
        this.scene.add(this.preview)
        this.boundPointerDown = this.handlePointerDown.bind(this)
        this.boundPointerMove = this.handlePointerMove.bind(this)
        this.boundPointerUp = this.handlePointerUp.bind(this)
        this.boundPointerLeave = this.handlePointerLeave.bind(this)
        this.canvas.addEventListener('pointerdown', this.boundPointerDown)
        this.canvas.addEventListener('pointermove', this.boundPointerMove)
        this.canvas.addEventListener('pointerup', this.boundPointerUp)
        this.canvas.addEventListener('pointercancel', this.boundPointerUp)
        this.canvas.addEventListener('pointerleave', this.boundPointerLeave)
    }

    setTerrain(terrain, heights, resolution, worldSize) {
        this.terrain = terrain
        this.heights = heights
        this.resolution = resolution
        this.worldSize = worldSize
        this.preview.scale.setScalar(Math.max(18, this.settings.size))
        this.preview.visible = false
    }

    setActive(active) {
        this.active = active
        this.canvas.classList.toggle('brush-cursor', active)
        if (!active) {
            this.pointerDown = false
            this.preview.visible = false
        }
    }

    setMode(mode) {
        this.settings.mode = mode
        this.preview.material.color.set(mode === 'mountain' ? 0xffd27a : 0xffb15c)
    }

    setSettings(settings) {
        Object.assign(this.settings, settings)
        this.preview.material.color.set(this.settings.mode === 'mountain' ? 0xffd27a : 0xffb15c)
    }

    applyMountainPreset(presetKey) {
        const presets = {
            alaskan: {
                name: 'Alpine range',
                size: 250,
                strength: 0.8,
                octaves: 8,
                persistence: 0.6,
                frequency: 0.004,
                ridgeSharpness: 2.4,
                type: 'alpine'
            },
            desert: {
                name: 'Desert mesa',
                size: 200,
                strength: 0.6,
                octaves: 6,
                persistence: 0.5,
                frequency: 0.006,
                ridgeSharpness: 1.8,
                type: 'desert'
            }
        }
        if (!presets[presetKey]) return
        this.setSettings({ mode: 'mountain', mountainPreset: presets[presetKey] })
        this.setSettings({ size: presets[presetKey].size, strength: presets[presetKey].strength })
    }

    updatePointer(event) {
        const rect = this.canvas.getBoundingClientRect()
        this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
        this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
    }

    intersectTerrain() {
        if (!this.terrain) return null
        this.raycaster.setFromCamera(this.pointer, this.camera)
        const intersections = this.raycaster.intersectObject(this.terrain, false)
        return intersections.length ? intersections[0] : null
    }

    handlePointerDown(event) {
        if (!this.active || (event.button !== 0 && event.pointerType === 'mouse') || !this.terrain) return
        event.preventDefault()
        this.pointerDown = true
        this.canvas.setPointerCapture?.(event.pointerId)
        this.updatePointer(event)
        this.stroke(event, true)
    }

    handlePointerMove(event) {
        if (!this.active || !this.terrain) return
        this.updatePointer(event)
        const intersection = this.intersectTerrain()
        if (intersection) {
            this.preview.position.copy(intersection.point)
            this.preview.position.y += 2
            this.preview.visible = true
        } else {
            this.preview.visible = false
        }
        if (this.pointerDown) this.stroke(event)
    }

    handlePointerUp(event) {
        if (!this.active) return
        this.pointerDown = false
        if (this.canvas.hasPointerCapture?.(event.pointerId)) {
            this.canvas.releasePointerCapture(event.pointerId)
        }
    }

    handlePointerLeave() {
        if (!this.pointerDown) this.preview.visible = false
    }

    stroke(event, initial = false) {
        const intersection = this.intersectTerrain()
        if (!intersection || !this.heights) return
        const point = intersection.point
        const halfSize = this.worldSize / 2
        const gridX = clamp(((point.x + halfSize) / this.worldSize) * (this.resolution - 1), 0, this.resolution - 1)
        const gridZ = clamp(((point.z + halfSize) / this.worldSize) * (this.resolution - 1), 0, this.resolution - 1)
        const centerX = Math.round(gridX)
        const centerZ = Math.round(gridZ)
        const radius = Math.max(1.25, (this.settings.size / this.worldSize) * (this.resolution - 1))
        const strength = this.settings.strength
        let changed = false

        for (let z = Math.max(0, Math.floor(centerZ - radius)); z <= Math.min(this.resolution - 1, Math.ceil(centerZ + radius)); z += 1) {
            for (let x = Math.max(0, Math.floor(centerX - radius)); x <= Math.min(this.resolution - 1, Math.ceil(centerX + radius)); x += 1) {
                const distance = Math.hypot(x - centerX, z - centerZ)
                if (distance > radius) continue
                const normalized = distance / Math.max(radius, 0.001)
                const falloff = Math.pow(1 - normalized, 2.2)
                const amount = strength * falloff
                const index = z * this.resolution + x
                const current = this.heights[index]
                let next = current

                if (this.settings.mode === 'raise') {
                    next = current + amount * 7.5
                } else if (this.settings.mode === 'lower') {
                    next = current - amount * 7.5
                } else if (this.settings.mode === 'smooth') {
                    let total = 0
                    let weightTotal = 0
                    for (let dz = -2; dz <= 2; dz += 1) {
                        for (let dx = -2; dx <= 2; dx += 1) {
                            const nx = x + dx
                            const nz = z + dz
                            if (nx < 0 || nz < 0 || nx >= this.resolution || nz >= this.resolution) continue
                            const weight = Math.exp(-(dx * dx + dz * dz) * 0.3)
                            total += this.heights[nz * this.resolution + nx] * weight
                            weightTotal += weight
                        }
                    }
                    next = current + ((total / Math.max(weightTotal, 0.001)) - current) * clamp(amount * 0.35, 0, 1)
                } else if (this.settings.mode === 'flatten') {
                    if (initial || !Number.isFinite(this.flattenHeight)) {
                        this.flattenHeight = current
                    }
                    next = current + (this.flattenHeight - current) * clamp(amount * 0.45, 0, 1)
                } else if (this.settings.mode === 'mountain') {
                    next = current + this.mountainHeight(x, z, centerX, centerZ, normalized) * strength * falloff * 34
                }

                this.heights[index] = clamp(next, -2000, 5000)
                changed = true
            }
        }

        if (changed) {
            this.onSculpt(this.heights)
            this.preview.position.set(point.x, point.y + 2, point.z)
        }
    }

    mountainHeight(x, z, centerX, centerZ, normalized) {
        const preset = this.settings.mountainPreset
        if (!preset) return 0
        const nx = (x / this.resolution) * 2 - 1
        const nz = (z / this.resolution) * 2 - 1
        let mountain = 0
        let amplitude = preset.strength * 60
        let frequency = preset.frequency
        for (let octave = 0; octave < preset.octaves; octave += 1) {
            const px = nx * frequency * 10
            const pz = nz * frequency * 10
            let noise
            if (preset.type === 'alpine') {
                const ridge1 = Math.abs(Math.sin(px) * Math.cos(pz * 0.7))
                const ridge2 = Math.abs(Math.cos(px * 1.3) * Math.sin(pz * 1.1))
                noise = Math.pow(1 - (ridge1 + ridge2) * 0.5, preset.ridgeSharpness)
            } else {
                noise = Math.abs(Math.sin(px) * Math.cos(pz) + Math.cos(px * 0.7) * Math.sin(pz * 1.2))
            }
            mountain += noise * amplitude
            amplitude *= preset.persistence
            frequency *= 2
        }
        return mountain * Math.pow(1 - clamp(normalized, 0, 1), 2) * (1 - Math.hypot(x - centerX, z - centerZ) / this.resolution)
    }

    dispose() {
        this.canvas.removeEventListener('pointerdown', this.boundPointerDown)
        this.canvas.removeEventListener('pointermove', this.boundPointerMove)
        this.canvas.removeEventListener('pointerup', this.boundPointerUp)
        this.canvas.removeEventListener('pointercancel', this.boundPointerUp)
        this.canvas.removeEventListener('pointerleave', this.boundPointerLeave)
        this.scene.remove(this.preview)
        this.preview.geometry.dispose()
        this.preview.material.dispose()
    }
}
