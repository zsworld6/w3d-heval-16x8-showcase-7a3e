import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { seededRandom } from './metaballs.js';

const CAMERA_PRESET = {
  orbit: { position: [1.08, 0.7, 1.42], target: [0, 0, 0] },
  orbitNarrow: { position: [1.4, 0.92, 1.75], target: [0, 0, 0] },
};

export class LabScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x080b10);

    this.clock = new THREE.Clock();
    this.elapsed = 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.78;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.05, 60);
    this.homePreset = window.innerWidth <= 900 ? CAMERA_PRESET.orbitNarrow : CAMERA_PRESET.orbit;
    this.camera.position.fromArray(this.homePreset.position);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.fromArray(this.homePreset.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.8;
    this.controls.panSpeed = 0.6;
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 7;
    this.controls.maxPolarAngle = Math.PI * 0.92;
    this.controls.minPolarAngle = 0.08;
    this.controls.update();

    this.buildEnvironment();
    this.buildStage();
    this.buildStars();

    this.surfaceMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xff8f55,
      roughness: 0.3,
      metalness: 0.05,
      clearcoat: 0.7,
      clearcoatRoughness: 0.24,
      sheen: 0.25,
      sheenColor: new THREE.Color(0xffd2a8),
      sheenRoughness: 0.6,
      side: THREE.DoubleSide,
      envMapIntensity: 0.62,
    });

    this.surface = new THREE.Mesh(new THREE.BufferGeometry(), this.surfaceMaterial);
    this.surface.castShadow = true;
    this.surface.receiveShadow = true;
    this.surface.frustumCulled = false;
    this.scene.add(this.surface);

    this.centerMarkers = this.buildCenterMarkers();
    this.scene.add(this.centerMarkers.group);

    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    this.resize();
  }

  buildEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(this.renderer), 0.04).texture;
    this.scene.environment = this.envMap;
    pmrem.dispose();

    const key = new THREE.DirectionalLight(0xffe2c8, 3.1);
    key.position.set(-3.2, 4.8, 2.9);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 14;
    key.shadow.camera.left = -3.4;
    key.shadow.camera.right = 3.4;
    key.shadow.camera.top = 3.4;
    key.shadow.camera.bottom = -3.4;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0x8bbcff, 1.0);
    fill.position.set(4.4, 0.8, -1.8);
    this.scene.add(fill);

    const rim = new THREE.PointLight(0xff7a3d, 9, 8, 2);
    rim.position.set(1.8, 2.6, -3.4);
    this.scene.add(rim);

    const ambient = new THREE.AmbientLight(0x6f7f96, 0.22);
    this.scene.add(ambient);
  }

  buildStage() {
    this.stage = new THREE.Group();
    this.scene.add(this.stage);

    const floorMaterial = new THREE.MeshStandardMaterial({
      color: 0x0d1117,
      roughness: 0.72,
      metalness: 0.28,
      envMapIntensity: 0.5,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(7.5, 96), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.35;
    floor.receiveShadow = true;
    this.stage.add(floor);

    const gridMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(0x5d7d99) },
        uAccent: { value: new THREE.Color(0xff8a4c) },
        uFade: { value: new THREE.Color(0x080b10) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorld;
        uniform vec3 uColor;
        uniform vec3 uAccent;
        uniform vec3 uFade;

        float gridLine(vec2 p, float scale) {
          vec2 g = abs(fract(p * scale - 0.5) - 0.5) / fwidth(p * scale);
          return 1.0 - min(min(g.x, g.y), 1.0);
        }

        void main() {
          float d = length(vWorld.xz);
          float ring = 1.0 - smoothstep(0.0, 0.035, abs(d - 1.62));
          float major = gridLine(vWorld.xz, 1.0);
          float minor = gridLine(vWorld.xz, 4.0) * 0.35;
          float fade = 1.0 - smoothstep(1.4, 5.6, d);
          float inner = smoothstep(0.35, 1.4, d);
          vec3 color = uColor * (major * 0.55 + minor * 0.25);
          color += uAccent * ring * 0.5;
          float alpha = (color.r + color.g + color.b) * fade;
          alpha += ring * 0.16 * fade;
          gl_FragColor = vec4(color * fade, alpha * 0.55);
        }
      `,
    });
    const grid = new THREE.Mesh(new THREE.PlaneGeometry(14, 14, 1, 1), gridMaterial);
    grid.rotation.x = -Math.PI / 2;
    grid.position.y = -1.34;
    this.stage.add(grid);

    const ringMaterial = new THREE.MeshBasicMaterial({
      color: 0xff8a4c,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.615, 1.625, 160), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -1.335;
    this.stage.add(ring);

    const ringOuterMaterial = new THREE.MeshBasicMaterial({
      color: 0x7f9bb5,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringOuter = new THREE.Mesh(new THREE.RingGeometry(2.62, 2.626, 160), ringOuterMaterial);
    ringOuter.rotation.x = -Math.PI / 2;
    ringOuter.position.y = -1.335;
    this.stage.add(ringOuter);
  }

  buildStars() {
    const rand = seededRandom(9271);
    const count = 1400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);

    const warm = new THREE.Color(0xffb27a);
    const cool = new THREE.Color(0x8fb7d8);
    const white = new THREE.Color(0xdfe8f2);

    for (let i = 0; i < count; i++) {
      const radius = 9 + rand() * 20;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
      positions[i * 3 + 1] = Math.cos(phi) * radius * 0.75;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;

      const pick = rand();
      const color = pick < 0.18 ? warm : pick < 0.55 ? cool : white;
      const intensity = 0.35 + rand() * 0.65;
      colors[i * 3] = color.r * intensity;
      colors[i * 3 + 1] = color.g * intensity;
      colors[i * 3 + 2] = color.b * intensity;
      sizes[i] = 0.5 + rand() * 1.4;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) } },
      vertexShader: /* glsl */ `
        attribute float aSize;
        varying vec3 vColor;
        uniform float uPixelRatio;
        void main() {
          vColor = color;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = aSize * uPixelRatio * (36.0 / -mvPosition.z);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float alpha = smoothstep(0.5, 0.0, d);
          alpha *= alpha;
          gl_FragColor = vec4(vColor, alpha * 0.9);
        }
      `,
      vertexColors: true,
    });

    this.stars = new THREE.Points(geometry, material);
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }

  buildCenterMarkers() {
    const group = new THREE.Group();
    const coreGeometry = new THREE.SphereGeometry(0.016, 10, 8);
    const coreMaterial = new THREE.MeshBasicMaterial({ color: 0xffc08a, depthTest: false, transparent: true, opacity: 0.9 });
    const haloMaterial = new THREE.SpriteMaterial({
      map: this.makeGlowTexture(),
      color: 0xff9a5c,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });

    const markers = [];
    for (let i = 0; i < 5; i++) {
      const core = new THREE.Mesh(coreGeometry, coreMaterial);
      const halo = new THREE.Sprite(haloMaterial);
      halo.scale.setScalar(0.13);
      core.add(halo);
      core.renderOrder = 5;
      halo.renderOrder = 5;
      group.add(core);
      markers.push(core);
    }
    return { group, markers };
  }

  makeGlowTexture() {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,190,140,0.65)');
    gradient.addColorStop(0.6, 'rgba(255,140,80,0.16)');
    gradient.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  /** Replace the surface geometry with a freshly extracted one. */
  setGeometry(geometry) {
    const previous = this.surface.geometry;
    this.surface.geometry = geometry;
    if (previous && previous !== geometry) previous.dispose();
  }

  syncCenterMarkers(centers) {
    const markers = this.centerMarkers.markers;
    for (let i = 0; i < markers.length; i++) {
      const c = centers[i];
      if (!c) continue;
      markers[i].position.set(c.x, c.y, c.z);
      markers[i].visible = true;
    }
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;

    // Lens shift: keep the orbit pivot on the object while placing the object
    // in the unobstructed part of the stage (right of the HUD on desktop,
    // above the control sheet on mobile).
    if (width > 900) {
      this.camera.setViewOffset(width, height, -width * 0.07, 0, width, height);
    } else {
      this.camera.setViewOffset(width, height, 0, height * 0.06, width, height);
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    if (this.stars) {
      this.stars.material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 2);
    }
  }

  resetCamera() {
    const preset = window.innerWidth <= 900 ? CAMERA_PRESET.orbitNarrow : CAMERA_PRESET.orbit;
    this.homePreset = preset;
    this.camera.position.fromArray(preset.position);
    this.controls.target.fromArray(preset.target);
    this.controls.update();
  }

  setView(name) {
    if (name === 'orbit' || name === 'reset') {
      this.resetCamera();
      return;
    }
    const target = new THREE.Vector3(0, 0, 0);
    if (name === 'top') {
      this.camera.position.set(0.001, 2.6, 0.001);
    } else if (name === 'side') {
      this.camera.position.set(2.6, 0.25, 0);
    }
    this.controls.target.copy(target);
    this.controls.update();
  }

  render() {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    window.removeEventListener('resize', this.resize);
    this.controls.dispose();
    this.surface.geometry.dispose();
    this.surfaceMaterial.dispose();
    this.envMap.dispose();
    this.renderer.dispose();
  }
}
