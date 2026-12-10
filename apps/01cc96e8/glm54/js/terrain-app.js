import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { BrushSystem } from './brush.js'
import { applyErosion, carveRiver, DEFAULT_EROSION_CONFIG } from './erosion.js'
import { exportHeightmapImage } from './heightmap.js'
import { deserializeProject, serializeProject } from './project-codec.js'
import { DEFAULT_CONFIG, generateTerrain, terrainHeightStats } from './terrain-generator.js'
import { clamp, downloadBlob } from './utils.js'

const HEIGHT_UNIT_SCALE = 0.32

function createSkyDome() {
    const geometry = new THREE.SphereGeometry(7000, 32, 18)
    const material = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
            topColor: { value: new THREE.Color(0x7da5bd) },
            horizonColor: { value: new THREE.Color(0xd7e3e7) },
            bottomColor: { value: new THREE.Color(0xdce4e4) }
        },
        vertexShader: `
            varying vec3 vWorldPosition;
            void main() {
                vec4 worldPosition = modelMatrix * vec4(position, 1.0);
                vWorldPosition = worldPosition.xyz;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform vec3 topColor;
            uniform vec3 horizonColor;
            uniform vec3 bottomColor;
            varying vec3 vWorldPosition;
            void main() {
                float h = normalize(vWorldPosition + vec3(0.0, 1200.0, 0.0)).y;
                vec3 color = mix(horizonColor, topColor, smoothstep(0.0, 0.52, h));
                color = mix(bottomColor, color, smoothstep(-0.22, 0.04, h));
                gl_FragColor = vec4(color, 1.0);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }
        `
    })
    const sky = new THREE.Mesh(geometry, material)
    sky.name = 'sky-dome'
    sky.frustumCulled = false
    return sky
}

function createTerrainMaterial() {
    return new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.93,
        metalness: 0,
        flatShading: false,
        side: THREE.FrontSide
    })
}

function colorForHeight(height, minimum, maximum, slope) {
    const range = Math.max(maximum - minimum, 0.0001)
    const normalized = clamp((height - minimum) / range, 0, 1)
    const base = new THREE.Color(0x7a8c62)
    const grass = new THREE.Color(0x83986a)
    const forest = new THREE.Color(0x5f7552)
    const rock = new THREE.Color(0x9a9284)
    const darkRock = new THREE.Color(0x77736b)
    const snow = new THREE.Color(0xeef1f2)
    let color = base.clone().lerp(grass, smoothstep(0.08, 0.34, normalized))
    color.lerp(forest, smoothstep(0.22, 0.48, normalized) * 0.28)
    color.lerp(rock, smoothstep(0.5, 0.78, normalized + slope * 0.2))
    color.lerp(darkRock, smoothstep(0.72, 0.9, normalized) * (0.24 + slope * 0.34))
    color.lerp(snow, smoothstep(0.93, 1.0, normalized) * (1 - clamp(slope - 0.55, 0, 1) * 0.9))
    return color
}

function smoothstep(edge0, edge1, value) {
    const t = clamp((value - edge0) / Math.max(edge1 - edge0, 0.0001), 0, 1)
    return t * t * (3 - 2 * t)
}

export class TerrainApp {
    constructor(canvas) {
        this.canvas = canvas
        this.config = { ...DEFAULT_CONFIG }
        this.heights = null
        this.mode = 'orbit'
        this.gridVisible = true
        this.erosionConfig = { ...DEFAULT_EROSION_CONFIG }
        this.erosionSeed = 1337
        this.scene = new THREE.Scene()
        this.scene.fog = new THREE.Fog(0xdfe8eb, 7000, 17000)
        this.camera = new THREE.PerspectiveCamera(42, 1, 1, 15000)
        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
            alpha: false,
            powerPreference: 'high-performance'
        })
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
        this.renderer.outputColorSpace = THREE.SRGBColorSpace
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping
        this.renderer.toneMappingExposure = 1.1
        this.renderer.shadowMap.enabled = true
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
        this.renderer.setClearColor(0xdce6ea, 1)

        this.sky = createSkyDome()
        this.scene.add(this.sky)
        this.setupLights()
        this.setupGrid()

        this.controls = new OrbitControls(this.camera, canvas)
        this.controls.enableDamping = true
        this.controls.dampingFactor = 0.065
        this.controls.screenSpacePanning = false
        this.controls.minDistance = 320
        this.controls.maxDistance = 14000
        this.controls.maxPolarAngle = Math.PI * 0.472
        this.controls.minPolarAngle = 0.08
        this.controls.target.set(0, 0, 0)
        this.camera.position.set(4700, 3400, 4700)
        this.camera.lookAt(0, 0, 0)

        this.brush = new BrushSystem(this.scene, this.camera, canvas, (heights) => {
            this.applyHeightsToMesh(heights, { recenter: false })
            this.updateBrushPreviewGeometry()
        })
        this.terrainGroup = new THREE.Group()
        this.terrainGroup.name = 'terrain-group'
        this.scene.add(this.terrainGroup)
        this.terrain = null
        this.terrainMaterial = createTerrainMaterial()
        this.terrainGeometry = null

        this.resize = this.resize.bind(this)
        this.animate = this.animate.bind(this)
        window.addEventListener('resize', this.resize)
        this.resize()
        this.generate()
        this.animate()
    }

    setupLights() {
        const hemiLight = new THREE.HemisphereLight(0xf2f7ff, 0x8a8069, 1.5)
        this.scene.add(hemiLight)
        const sun = new THREE.DirectionalLight(0xfff2dd, 2.35)
        sun.position.set(-2800, 4300, 2100)
        sun.castShadow = true
        sun.shadow.mapSize.set(2048, 2048)
        sun.shadow.camera.near = 100
        sun.shadow.camera.far = 10000
        sun.shadow.camera.left = -3600
        sun.shadow.camera.right = 3600
        sun.shadow.camera.top = 3600
        sun.shadow.camera.bottom = -3600
        sun.shadow.bias = -0.0005
        sun.shadow.normalBias = 1.4
        this.sun = sun
        this.scene.add(sun)
        const rim = new THREE.DirectionalLight(0x9ec8ee, 0.45)
        rim.position.set(2600, 1700, -2900)
        this.scene.add(rim)
    }

    setupGrid() {
        this.gridGroup = new THREE.Group()
        this.gridGroup.name = 'reference-grid'
        const lineMaterial = new THREE.LineBasicMaterial({
            color: 0x445566,
            transparent: true,
            opacity: 0.28,
            depthWrite: false
        })
        this.gridLines = new THREE.LineSegments(new THREE.BufferGeometry(), lineMaterial)
        this.gridGroup.add(this.gridLines)
        this.majorGridLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
            color: 0x6f8294,
            transparent: true,
            opacity: 0.4,
            depthWrite: false
        }))
        this.gridGroup.add(this.majorGridLines)
        this.scene.add(this.gridGroup)
    }

    updateGridGeometry() {
        const size = this.config.size * 1000
        const half = size / 2
        const divisions = 20
        const step = size / divisions
        const minor = []
        const major = []
        for (let index = 0; index <= divisions; index += 1) {
            const position = -half + index * step
            const target = index % 5 === 0 ? major : minor
            target.push(-half, 0, position, half, 0, position)
            target.push(position, 0, -half, position, 0, half)
        }
        this.gridLines.geometry.dispose()
        this.gridLines.geometry = new THREE.BufferGeometry()
        this.gridLines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(minor, 3))
        this.majorGridLines.geometry.dispose()
        this.majorGridLines.geometry = new THREE.BufferGeometry()
        this.majorGridLines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(major, 3))
        this.gridGroup.visible = this.gridVisible
    }

    generate() {
        this.heights = generateTerrain(this.config)
        this.rebuildTerrain()
        this.applyHeightsToMesh(this.heights, { recenter: true })
    }

    rebuildTerrain() {
        this.verticalOffset = -terrainHeightStats(this.heights).average
        if (this.terrain) {
            this.terrainGroup.remove(this.terrain)
            this.terrain.geometry.dispose()
        }
        this.terrainMaterial.dispose()
        this.terrainMaterial = createTerrainMaterial()
        const size = this.config.size * 1000
        const geometry = new THREE.PlaneGeometry(size, size, this.config.resolution - 1, this.config.resolution - 1)
        geometry.rotateX(-Math.PI / 2)
        geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.config.resolution * this.config.resolution * 3), 3))
        this.terrainGeometry = geometry
        this.terrain = new THREE.Mesh(geometry, this.terrainMaterial)
        this.terrain.name = 'terrain-mesh'
        this.terrain.receiveShadow = true
        this.terrain.castShadow = true
        this.terrainGroup.add(this.terrain)
        this.brush.setTerrain(this.terrain, this.heights, this.config.resolution, size)
        this.updateGridGeometry()
        this.updateSunCoverage(size)
    }

    updateSunCoverage(size) {
        const span = size * 0.78
        const sunCamera = this.sun.shadow.camera
        sunCamera.left = -span
        sunCamera.right = span
        sunCamera.top = span
        sunCamera.bottom = -span
        sunCamera.near = size * 0.05
        sunCamera.far = size * 3.4
        sunCamera.updateProjectionMatrix()
        this.sun.position.set(-size * 0.62, size * 0.94, size * 0.46)
        this.sun.target.position.set(0, 0, 0)
        this.sun.target.updateMatrixWorld()
    }

    applyHeightsToMesh(heights = this.heights, { recenter = false } = {}) {
        if (!this.terrain || !heights) return
        const position = this.terrainGeometry.attributes.position
        const colors = this.terrainGeometry.attributes.color
        const stats = terrainHeightStats(heights)
        if (recenter) {
            this.verticalOffset = -stats.average
        }
        const verticalOffset = this.verticalOffset || 0
        const slope = new Float32Array(heights.length)
        const resolution = this.config.resolution

        for (let index = 0; index < heights.length; index += 1) {
            position.array[index * 3 + 1] = heights[index] * HEIGHT_UNIT_SCALE + verticalOffset * HEIGHT_UNIT_SCALE
        }
        position.needsUpdate = true
        this.terrainGeometry.computeVertexNormals()
        this.terrainGeometry.attributes.normal.needsUpdate = true

        const normals = this.terrainGeometry.attributes.normal
        for (let index = 0; index < heights.length; index += 1) {
            slope[index] = 1 - Math.abs(normals.getY(index))
            const color = colorForHeight(heights[index], stats.minimum, stats.maximum, slope[index])
            colors.setXYZ(index, color.r, color.g, color.b)
        }
        colors.needsUpdate = true
        this.terrainGeometry.computeBoundingSphere()
        this.terrainGeometry.computeBoundingBox()
        this.terrainMaterial.vertexColors = true
        this.terrainMaterial.needsUpdate = true

        this.gridGroup.position.y = verticalOffset * HEIGHT_UNIT_SCALE - 1.5
        if (recenter) {
            this.terrainGroup.position.y = 0
        }
        this.currentStats = stats
    }

    updateBrushPreviewGeometry() {
        if (!this.brush.preview) return
        this.brush.preview.scale.setScalar(Math.max(18, this.brush.settings.size))
    }

    setMode(mode) {
        this.mode = mode
        const brushActive = mode === 'brush'
        this.controls.enabled = !brushActive
        this.brush.setActive(brushActive)
        this.canvas.classList.toggle('brush-cursor', brushActive)
        return brushActive
    }

    toggleMode() {
        return this.setMode(this.mode === 'orbit' ? 'brush' : 'orbit')
    }

    setGridVisible(visible) {
        this.gridVisible = Boolean(visible)
        this.gridGroup.visible = this.gridVisible
    }

    getConfig() {
        return { ...this.config }
    }

    setConfig(config) {
        this.config = { ...this.config, ...config }
    }

    applyErosion(config) {
        this.erosionConfig = { ...this.erosionConfig, ...config }
        this.heights = applyErosion(this.heights, this.config.resolution, this.erosionConfig, this.erosionSeed)
        this.erosionSeed += 97
        this.applyHeightsToMesh(this.heights)
        this.brush.setTerrain(this.terrain, this.heights, this.config.resolution, this.config.size * 1000)
    }

    carveRiver() {
        this.heights = carveRiver(this.heights, this.config.resolution, this.erosionConfig, this.erosionSeed + 51)
        this.erosionSeed += 113
        this.applyHeightsToMesh(this.heights)
        this.brush.setTerrain(this.terrain, this.heights, this.config.resolution, this.config.size * 1000)
    }

    exportProject() {
        return serializeProject(this.getConfig(), this.heights, { gridVisible: this.gridVisible })
    }

    importProject(rawProject) {
        const project = deserializeProject(rawProject)
        const configChanged = project.config.size !== this.config.size || project.config.resolution !== this.config.resolution
        const importedSeed = project.config.seed
        this.config = { ...project.config }
        this.gridVisible = project.gridVisible
        this.erosionSeed = importedSeed + 1337
        this.brush.setActive(false)
        this.heights = Float64Array.from(project.heights)
        if (configChanged) {
            this.rebuildTerrain()
        }
        this.applyHeightsToMesh(this.heights, { recenter: true })
        this.brush.setTerrain(this.terrain, this.heights, this.config.resolution, this.config.size * 1000)
        this.updateGridGeometry()
        this.brush.setActive(this.mode === 'brush')
        this.brush.setSettings({
            mode: this.brush.settings.mode,
            size: Math.min(this.brush.settings.size, this.config.size * 1000),
            strength: this.brush.settings.strength,
            mountainPreset: this.brush.settings.mountainPreset
        })
        this.brush.setMode(this.brush.settings.mode)
        this.brush.pointerDown = false
        this.brush.setActive(this.mode === 'brush')
        return project
    }

    exportHeightmap() {
        return exportHeightmapImage(this.heights, this.config.resolution)
    }

    frameView() {
        const size = this.config.size * 1000
        this.controls.target.set(0, 0, 0)
        const direction = new THREE.Vector3(0.9, 0.58, 0.9).normalize()
        const relief = this.currentStats
            ? (this.currentStats.maximum - this.currentStats.minimum) * HEIGHT_UNIT_SCALE
            : 0
        const corners = []
        for (const x of [-size / 2, size / 2]) {
            for (const z of [-size / 2, size / 2]) {
                for (const y of [-relief / 2, relief / 2]) {
                    corners.push(new THREE.Vector3(x, y, z))
                }
            }
        }

        let distance = size * 1.5
        for (let iteration = 0; iteration < 6; iteration += 1) {
            this.camera.position.copy(direction).multiplyScalar(distance)
            this.camera.lookAt(this.controls.target)
            this.camera.updateMatrixWorld(true)
            let extent = 0
            for (const corner of corners) {
                const projected = corner.clone().project(this.camera)
                extent = Math.max(extent, Math.abs(projected.x), Math.abs(projected.y))
            }
            if (!Number.isFinite(extent) || extent < 0.0001) break
            const nextDistance = distance * (extent / 0.82)
            if (Math.abs(nextDistance - distance) < distance * 0.002) {
                distance = nextDistance
                break
            }
            distance = nextDistance
        }

        this.camera.position.copy(direction).multiplyScalar(distance)
        this.camera.lookAt(this.controls.target)
        this.camera.updateMatrixWorld(true)
        this.controls.update()
    }

    resize() {
        const viewport = this.canvas.parentElement
        const width = Math.max(1, viewport.clientWidth)
        const height = Math.max(1, viewport.clientHeight)
        this.camera.aspect = width / height
        this.camera.updateProjectionMatrix()
        this.renderer.setSize(width, height, false)
    }

    animate() {
        requestAnimationFrame(this.animate)
        this.controls.update()
        this.sky.position.copy(this.camera.position)
        this.renderer.render(this.scene, this.camera)
    }

    dispose() {
        window.removeEventListener('resize', this.resize)
        this.brush.dispose()
        this.controls.dispose()
        this.renderer.dispose()
    }
}
