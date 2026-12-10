/**
 * The three.js side of the app: renderer, scene, camera, orbit/pan navigation,
 * translation gizmo, ground grid, HDRI skybox, theme colours and screenshots.
 */

import { THREE, OrbitControls, TransformControls, RGBELoader } from './lib/three-deps.js';

const THEME = {
  light: {
    background: 0xdbe4ef,
    cell: 0x94a3b8,
    section: 0x1e293b,
    sky: './assets/kloofendal_28d_misty_puresky_2k.hdr',
    gradient: ['#3b82c4', '#9ec5ea', '#e2ecf6', '#b9c6d4', '#8b99ab'],
  },
  dark: {
    background: 0x0b1220,
    cell: 0x475569,
    section: 0xe2e8f0,
    sky: './assets/kloppenheim_02_puresky_2k.hdr',
    gradient: ['#070b16', '#16203a', '#2b3a55', '#1b2433', '#0b1220'],
  },
};

/** Colour with the sRGB values stored as-is, for shaders that write them straight out. */
function rawColor(hex) {
  return new THREE.Color().setRGB(
    ((hex >> 16) & 255) / 255,
    ((hex >> 8) & 255) / 255,
    (hex & 255) / 255,
  );
}

function makeSkyGradient(theme) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
  const stops = THEME[theme].gradient;
  const positions = [0, 0.42, 0.5, 0.56, 1];
  stops.forEach((color, index) => gradient.addColorStop(positions[index], color));
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.name = `fallback-sky-${theme}`;
  return texture;
}

function makeLabelSprite(text, colorHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const context = canvas.getContext('2d');
  context.fillStyle = `#${colorHex.toString(16).padStart(6, '0')}`;
  context.beginPath();
  context.arc(48, 48, 42, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#ffffff';
  context.font = '700 50px system-ui, -apple-system, "Segoe UI", sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, 48, 51);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, depthTest: false, depthWrite: false, toneMapped: false }),
  );
  sprite.scale.set(0.46, 0.46, 1);
  return sprite;
}

export class RenderEngine {
  constructor({ canvas, container, registry }) {
    this.canvas = canvas;
    this.container = container;
    this.registry = registry;

    this.theme = 'light';
    this.skyboxVisible = true;
    this.gridVisible = true;
    this.running = false;
    this.rafId = 0;
    this.onFrame = null;
    this.onPick = null;
    this.onDragStart = null;
    this.width = 1;
    this.height = 1;
    this.skyTextures = { light: null, dark: null };
    this.skyRequests = { light: null, dark: null };
    this.fallbackSky = { light: makeSkyGradient('light'), dark: makeSkyGradient('dark') };
    this.pointerDown = null;
    this.dragging = false;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 4000);
    this.camera.position.set(0, 2.6, 9.5);

    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;
    this.orbit.enablePan = true;
    this.orbit.screenSpacePanning = true;
    this.orbit.minDistance = 0.5;
    this.orbit.maxDistance = 80;
    this.orbit.maxPolarAngle = Math.PI / 1.6;
    this.orbit.target.set(0, 0.8, 0);
    this.orbit.update();

    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x334155, 0.55);
    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.7);
    this.keyLight.position.set(6, 11, 7);
    this.scene.add(this.hemiLight, this.keyLight);

    this.buildGrid();
    this.buildGizmo();
    this.buildTransformControls();
    this.raycaster = new THREE.Raycaster();

    this.applyTheme();
    this.resize();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', () => this.resize());

    canvas.addEventListener('pointerdown', (event) => {
      this.pointerDown = { x: event.clientX, y: event.clientY, time: performance.now() };
    });
    canvas.addEventListener('pointerup', (event) => {
      const start = this.pointerDown;
      this.pointerDown = null;
      if (!start || this.dragging) return;
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
      if (moved > 5 || performance.now() - start.time > 700) return;
      const hit = this.pick(event);
      if (this.onPick) this.onPick(hit);
    });
  }

  /* ───────────── scene pieces ───────────── */

  buildGrid() {
    const colors = THEME[this.theme];
    this.gridMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uCellColor: { value: rawColor(colors.cell) },
        uSectionColor: { value: rawColor(colors.section) },
        uCellSize: { value: 0.5 },
        uSectionSize: { value: 5 },
        uFadeDistance: { value: 46 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vCoord;
        varying float vDistance;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vCoord = world.xz;
          vDistance = distance(world.xyz, cameraPosition);
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uCellColor;
        uniform vec3 uSectionColor;
        uniform float uCellSize;
        uniform float uSectionSize;
        uniform float uFadeDistance;
        varying vec2 vCoord;
        varying float vDistance;

        void main() {
          vec2 derivative = max(fwidth(vCoord), vec2(0.0001));

          vec2 cellOffset = abs(fract(vCoord / uCellSize - 0.5) - 0.5) * uCellSize / derivative;
          float cell = 1.0 - clamp(min(cellOffset.x, cellOffset.y), 0.0, 1.0);

          vec2 sectionOffset = abs(fract(vCoord / uSectionSize - 0.5) - 0.5) * uSectionSize / derivative;
          float section = 1.0 - clamp(min(sectionOffset.x, sectionOffset.y) / 1.7, 0.0, 1.0);

          float fade = clamp((uFadeDistance - vDistance) / (uFadeDistance * 0.7), 0.0, 1.0);
          float alpha = max(cell * 0.5, section * 0.9) * fade;
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(mix(uCellColor, uSectionColor, section), alpha);
        }
      `,
    });
    if (!this.renderer.capabilities.isWebGL2) {
      this.gridMaterial.extensions.derivatives = true;
    }

    // The plane follows the camera (snapped to the section size) so the grid stays
    // effectively infinite while only the visible radius is ever rasterised.
    this.grid = new THREE.Mesh(new THREE.PlaneGeometry(110, 110, 22, 22), this.gridMaterial);
    this.grid.rotation.x = -Math.PI / 2;
    this.grid.position.y = 0.005;
    this.grid.name = 'ground-grid';
    this.grid.renderOrder = -1;
    this.grid.frustumCulled = false;
    this.scene.add(this.grid);
  }

  /** Keeps the infinite grid centred under the camera without moving its lines. */
  followCamera() {
    const section = this.gridMaterial.uniforms.uSectionSize.value;
    this.grid.position.x = Math.round(this.camera.position.x / section) * section;
    this.grid.position.z = Math.round(this.camera.position.z / section) * section;
  }

  buildGizmo() {
    this.gizmoScene = new THREE.Scene();
    this.gizmoCamera = new THREE.PerspectiveCamera(40, 1, 0.1, 20);

    const axes = [
      { direction: [1, 0, 0], color: 0xef4444, label: 'X' },
      { direction: [0, 1, 0], color: 0x22c55e, label: 'Y' },
      { direction: [0, 0, 1], color: 0x3b82f6, label: 'Z' },
    ];

    for (const axis of axes) {
      const material = new THREE.MeshBasicMaterial({ color: axis.color, toneMapped: false });
      const geometry = new THREE.CylinderGeometry(0.04, 0.04, 0.92, 12);
      geometry.translate(0, 0.46, 0);
      const shaft = new THREE.Mesh(geometry, material);
      shaft.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(...axis.direction),
      );
      this.gizmoScene.add(shaft);

      const label = makeLabelSprite(axis.label, axis.color);
      label.position.set(...axis.direction).multiplyScalar(1.2);
      this.gizmoScene.add(label);
    }
  }

  buildTransformControls() {
    this.transform = new TransformControls(this.camera, this.canvas);
    this.transform.setMode('translate');
    this.transform.setSize(0.8);
    this.transform.addEventListener('dragging-changed', (event) => {
      this.dragging = event.value;
      this.orbit.enabled = !event.value;
      if (event.value && this.onDragStart) this.onDragStart();
    });
    this.scene.add(this.transform);
  }

  /* ───────────── models ───────────── */

  addModel(model) {
    this.scene.add(model.object);
    this.updateSplatScale();
  }

  removeModel(model) {
    if (this.transform.object === model.object) this.transform.detach();
    this.scene.remove(model.object);
  }

  setSelectedObject(object) {
    if (object) {
      this.transform.attach(object);
    } else {
      this.transform.detach();
    }
  }

  pick(event) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const roots = this.registry.list().map((model) => model.object);
    const hits = this.raycaster.intersectObjects(roots, true);
    for (const hit of hits) {
      if (hit.object.isLine || hit.object.isLineSegments) continue;
      let node = hit.object;
      while (node) {
        if (roots.includes(node)) return node;
        node = node.parent;
      }
    }
    return null;
  }

  fitCameraToObject(object) {
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(sphere.radius, 0.001);
    const distance = (radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2))) * 1.15;

    this.orbit.target.copy(sphere.center);
    this.camera.position
      .copy(sphere.center)
      .add(new THREE.Vector3(0.55, 0.45, 1).normalize().multiplyScalar(distance));
    this.camera.near = Math.max(0.01, distance / 500);
    this.camera.far = Math.max(4000, distance * 100);
    this.camera.updateProjectionMatrix();
    this.orbit.maxDistance = Math.max(80, distance * 6);
    this.orbit.update();
  }

  /* ───────────── theme / skybox / grid ───────────── */

  setTheme(theme) {
    if (theme !== 'light' && theme !== 'dark') return;
    this.theme = theme;
    this.applyTheme();
  }

  applyTheme() {
    const colors = THEME[this.theme];
    this.gridMaterial.uniforms.uCellColor.value.copy(rawColor(colors.cell));
    this.gridMaterial.uniforms.uSectionColor.value.copy(rawColor(colors.section));
    this.applyBackground();
    this.loadSky(this.theme);
  }

  applyBackground() {
    const colors = THEME[this.theme];
    const sky = this.skyTextures[this.theme] || this.fallbackSky[this.theme];
    this.scene.environment = sky;
    this.scene.background = this.skyboxVisible ? sky : new THREE.Color(colors.background);
  }

  loadSky(theme) {
    if (this.skyTextures[theme] || this.skyRequests[theme]) return;
    const url = THEME[theme].sky;
    this.skyRequests[theme] = new RGBELoader().load(
      url,
      (texture) => {
        texture.mapping = THREE.EquirectangularReflectionMapping;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = false;
        texture.name = `sky-${theme}`;
        this.skyTextures[theme] = texture;
        this.skyRequests[theme] = null;
        if (this.theme === theme) this.applyBackground();
      },
      undefined,
      (error) => {
        this.skyRequests[theme] = null;
        console.warn(`[wre] skybox "${url}" could not be loaded, keeping the gradient sky.`, error);
      },
    );
  }

  setSkyboxVisible(visible) {
    this.skyboxVisible = Boolean(visible);
    this.applyBackground();
  }

  setGridVisible(visible) {
    this.gridVisible = Boolean(visible);
    this.grid.visible = this.gridVisible;
  }

  /* ───────────── frame loop ───────────── */

  resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.updateSplatScale();
  }

  updateSplatScale() {
    const scale =
      (this.height * this.renderer.getPixelRatio() * 0.5) /
      Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) *
      2.5;
    for (const model of this.registry.list()) {
      const material = model.object.userData && model.object.userData.splatMaterial;
      if (material) material.uniforms.uScale.value = scale;
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    const tick = () => {
      if (!this.running) return;
      this.rafId = requestAnimationFrame(tick);
      this.frame();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  frame() {
    if (this.onFrame) this.onFrame(performance.now());
    this.orbit.update();
    this.followCamera();
    this.renderOnce();
  }

  renderOnce() {
    this.followCamera();
    this.renderer.setViewport(0, 0, this.width, this.height);
    this.renderer.setScissorTest(false);
    this.renderer.autoClear = true;
    this.renderer.render(this.scene, this.camera);

    // Orientation gizmo in the bottom-right corner (same viewport, scissored).
    const size = this.width < 700 ? 72 : 104;
    const margin = 14;
    const x = Math.max(0, this.width - size - margin);
    const y = margin;
    this.renderer.autoClear = false;
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(x, y, size, size);
    this.renderer.setViewport(x, y, size, size);
    this.renderer.clearDepth();
    this.gizmoCamera.quaternion.copy(this.camera.quaternion);
    this.renderer.render(this.gizmoScene, this.gizmoCamera);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, this.width, this.height);
    this.renderer.autoClear = true;
  }

  async captureScreenshot(filename) {
    this.renderOnce();
    const blob = await new Promise((resolve) => this.canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The browser could not encode the canvas as PNG.');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return { filename, bytes: blob.size, width: this.width, height: this.height };
  }

  dispose() {
    this.stop();
    this.resizeObserver.disconnect();
    this.orbit.dispose();
    this.transform.dispose();
    this.renderer.dispose();
  }
}
