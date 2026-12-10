import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ARENA_HALF, headingRadians, jumpHeightAt } from './simulation.js';

const COLORS = {
  stage: 0x0d1719,
  floor: 0x172627,
  cream: 0xe6dfd0,
  creamLight: 0xf1ebde,
  dark: 0x1d2527,
  rubber: 0x121718,
  orange: 0xff5a36,
  orangeDeep: 0xe84324,
  mint: 0x9fe4d1,
  grid: 0x8fc9bb,
  red: 0xe4513b
};

function makeCanvasTexture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  draw(context, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createFloorTexture() {
  return makeCanvasTexture(1024, (context, size) => {
    context.fillStyle = '#172627';
    context.fillRect(0, 0, size, size);

    for (let index = 0; index < 9000; index += 1) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const alpha = Math.random() * 0.028;
      context.fillStyle = Math.random() > 0.45
        ? `rgba(210, 240, 231, ${alpha})`
        : `rgba(0, 0, 0, ${alpha * 1.4})`;
      context.fillRect(x, y, 1.2, 1.2);
    }

    const cell = size / 12;
    context.lineWidth = 1;
    context.strokeStyle = 'rgba(151, 205, 192, 0.075)';
    for (let index = 1; index < 12; index += 1) {
      const position = index * cell;
      context.beginPath();
      context.moveTo(position, 0);
      context.lineTo(position, size);
      context.stroke();
      context.beginPath();
      context.moveTo(0, position);
      context.lineTo(size, position);
      context.stroke();
    }

    context.strokeStyle = 'rgba(151, 205, 192, 0.14)';
    context.lineWidth = 1.5;
    for (let index = 3; index < 12; index += 3) {
      const position = index * cell;
      context.beginPath();
      context.moveTo(position, 0);
      context.lineTo(position, size);
      context.stroke();
      context.beginPath();
      context.moveTo(0, position);
      context.lineTo(size, position);
      context.stroke();
    }

    context.strokeStyle = 'rgba(255, 106, 69, 0.32)';
    context.lineWidth = 2;
    context.strokeRect(7, 7, size - 14, size - 14);

    context.strokeStyle = 'rgba(159, 228, 209, 0.2)';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(size / 2 - 34, size / 2);
    context.lineTo(size / 2 + 34, size / 2);
    context.moveTo(size / 2, size / 2 - 34);
    context.lineTo(size / 2, size / 2 + 34);
    context.stroke();

    context.fillStyle = 'rgba(220, 240, 233, 0.035)';
    context.font = '600 112px "SFMono-Regular", Menlo, monospace';
    context.fillText('01', 58, size - 52);

    context.fillStyle = 'rgba(220, 240, 233, 0.12)';
    context.font = '500 15px "SFMono-Regular", Menlo, monospace';
    context.fillText('ARENA / 12M', size - 178, size - 34);
  });
}

function createRadialTexture(inner, outer) {
  return makeCanvasTexture(128, (context, size) => {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, inner);
    gradient.addColorStop(0.45, inner);
    gradient.addColorStop(1, outer);
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  });
}

function createGlowTexture() {
  return makeCanvasTexture(128, (context, size) => {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.7)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  });
}

function addMesh(parent, geometry, material, position, options = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  if (position) mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = options.castShadow !== false;
  mesh.receiveShadow = options.receiveShadow !== false;
  parent.add(mesh);
  return mesh;
}

function rounded(width, height, depth, radius = 0.06, segments = 4) {
  return new RoundedBoxGeometry(width, height, depth, segments, radius);
}

export class ArenaScene {
  constructor(container) {
    this.container = container;
    this.elapsed = 0;
    this.motionBlend = 0;
    this.jumpBlend = 0;
    this.landingPulse = 0;
    this.previousJumpHeight = 0;
    this.pathGroup = new THREE.Group();
    this.pathVisible = true;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(COLORS.stage, 0.014);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    this.camera.position.set(9.4, 8.1, 11.8);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 0);
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0.72, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 7.5;
    this.controls.maxDistance = 27;
    this.controls.minPolarAngle = 0.28;
    this.controls.maxPolarAngle = 1.43;
    this.controls.rotateSpeed = 0.62;
    this.controls.zoomSpeed = 0.8;
    this.controls.update();

    this.floorTexture = createFloorTexture();
    this.glowTexture = createGlowTexture();
    this.shadowTexture = createRadialTexture('rgba(0,0,0,0.7)', 'rgba(0,0,0,0)');
    this.tealGlowTexture = createRadialTexture('rgba(49,133,119,0.65)', 'rgba(13,23,25,0)');

    this.buildLights();
    this.buildArena();
    this.buildRobot();
    this.buildAtmosphere();
    this.scene.add(this.pathGroup);

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  buildLights() {
    const hemisphere = new THREE.HemisphereLight(0xc7e6dd, 0x071011, 1.15);
    this.scene.add(hemisphere);

    const key = new THREE.DirectionalLight(0xfff0da, 3.1);
    key.position.set(7.5, 12, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -9;
    key.shadow.camera.right = 9;
    key.shadow.camera.top = 9;
    key.shadow.camera.bottom = -9;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 30;
    key.shadow.bias = -0.00035;
    key.shadow.normalBias = 0.025;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x69c7b3, 1.45);
    rim.position.set(-8, 6.5, -6);
    this.scene.add(rim);

    const warm = new THREE.PointLight(0xff6a45, 11, 15, 2);
    warm.position.set(4.5, 2.6, 4.5);
    this.scene.add(warm);

    const cool = new THREE.PointLight(0x5fbca9, 8, 13, 2);
    cool.position.set(-4.5, 3.4, -4.5);
    this.scene.add(cool);
  }

  buildArena() {
    const floorMaterial = new THREE.MeshStandardMaterial({
      map: this.floorTexture,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.12
    });
    const floor = addMesh(
      this.scene,
      new THREE.BoxGeometry(12, 0.14, 12),
      floorMaterial,
      [0, -0.075, 0],
      { castShadow: false, receiveShadow: true }
    );
    floor.receiveShadow = true;

    const ground = addMesh(
      this.scene,
      new THREE.PlaneGeometry(70, 70),
      new THREE.MeshStandardMaterial({ color: 0x0b1415, roughness: 0.96, metalness: 0.05 }),
      [0, -0.17, 0],
      { castShadow: false, receiveShadow: true }
    );
    ground.rotation.x = -Math.PI / 2;

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      new THREE.MeshBasicMaterial({
        map: this.tealGlowTexture,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = -0.15;
    this.scene.add(glow);

    const outerGrid = new THREE.GridHelper(44, 44, 0x24413f, 0x1a2e2e);
    outerGrid.position.y = -0.145;
    outerGrid.material.transparent = true;
    outerGrid.material.opacity = 0.42;
    outerGrid.material.depthWrite = false;
    this.scene.add(outerGrid);

    this.buildFloorGrid();
    this.buildStartPad();
    this.buildWalls();
  }

  buildFloorGrid() {
    const minor = [];
    const major = [];
    for (let index = -6; index <= 6; index += 1) {
      const target = index % 3 === 0 ? major : minor;
      target.push(-ARENA_HALF, 0.012, index, ARENA_HALF, 0.012, index);
      target.push(index, 0.012, -ARENA_HALF, index, 0.012, ARENA_HALF);
    }

    const minorGeometry = new THREE.BufferGeometry();
    minorGeometry.setAttribute('position', new THREE.Float32BufferAttribute(minor, 3));
    const minorLines = new THREE.LineSegments(
      minorGeometry,
      new THREE.LineBasicMaterial({
        color: COLORS.grid,
        transparent: true,
        opacity: 0.12,
        depthWrite: false
      })
    );
    this.scene.add(minorLines);

    const majorGeometry = new THREE.BufferGeometry();
    majorGeometry.setAttribute('position', new THREE.Float32BufferAttribute(major, 3));
    const majorLines = new THREE.LineSegments(
      majorGeometry,
      new THREE.LineBasicMaterial({
        color: COLORS.grid,
        transparent: true,
        opacity: 0.22,
        depthWrite: false
      })
    );
    this.scene.add(majorLines);
  }

  buildStartPad() {
    const pad = new THREE.Group();
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: COLORS.orange,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.66, 0.7, 64), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.018;
    pad.add(ring);

    const inner = new THREE.Mesh(
      new THREE.CircleGeometry(0.62, 48),
      new THREE.MeshBasicMaterial({
        color: 0x0d1819,
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.016;
    pad.add(inner);

    const tickMaterial = new THREE.MeshBasicMaterial({
      color: COLORS.orange,
      transparent: true,
      opacity: 0.72,
      depthWrite: false
    });
    for (let index = 0; index < 4; index += 1) {
      const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.16), tickMaterial);
      tick.rotation.x = -Math.PI / 2;
      tick.rotation.z = (index * Math.PI) / 2;
      tick.position.set(
        Math.sin((index * Math.PI) / 2) * 0.78,
        0.019,
        Math.cos((index * Math.PI) / 2) * 0.78
      );
      pad.add(tick);
    }
    this.scene.add(pad);
  }

  buildWalls() {
    const railMaterial = new THREE.MeshStandardMaterial({
      color: 0x263335,
      roughness: 0.34,
      metalness: 0.72
    });
    const postMaterial = new THREE.MeshStandardMaterial({
      color: 0x314043,
      roughness: 0.3,
      metalness: 0.78
    });
    const glassMaterial = new THREE.MeshStandardMaterial({
      color: 0x9ad8c9,
      roughness: 0.12,
      metalness: 0.4,
      transparent: true,
      opacity: 0.065,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const stripMaterial = new THREE.MeshBasicMaterial({
      color: COLORS.mint,
      transparent: true,
      opacity: 0.45,
      depthWrite: false
    });
    const cornerMaterial = new THREE.MeshStandardMaterial({
      color: COLORS.orange,
      emissive: COLORS.orangeDeep,
      emissiveIntensity: 0.25,
      roughness: 0.36,
      metalness: 0.25
    });

    const half = ARENA_HALF + 0.08;
    const sides = [
      { axis: 'z', position: half, rotation: 0 },
      { axis: 'z', position: -half, rotation: 0 },
      { axis: 'x', position: half, rotation: Math.PI / 2 },
      { axis: 'x', position: -half, rotation: Math.PI / 2 }
    ];

    for (const side of sides) {
      const wall = new THREE.Group();
      wall.rotation.y = side.rotation;
      wall.position.set(side.axis === 'z' ? 0 : side.position, 0, side.axis === 'z' ? side.position : 0);

      addMesh(wall, new THREE.BoxGeometry(12.35, 0.09, 0.16), railMaterial, [0, 0.05, 0]);
      addMesh(wall, new THREE.BoxGeometry(12.35, 0.06, 0.13), railMaterial, [0, 0.63, 0]);
      addMesh(wall, new THREE.BoxGeometry(12, 0.5, 0.025), glassMaterial, [0, 0.34, 0], {
        castShadow: false,
        receiveShadow: false
      });
      addMesh(wall, new THREE.BoxGeometry(11.75, 0.012, 0.018), stripMaterial, [0, 0.598, -0.06], {
        castShadow: false,
        receiveShadow: false
      });

      for (let index = -6; index <= 6; index += 2) {
        const isCorner = Math.abs(index) === 6;
        addMesh(
          wall,
          new THREE.BoxGeometry(isCorner ? 0.12 : 0.075, isCorner ? 0.84 : 0.7, isCorner ? 0.14 : 0.1),
          postMaterial,
          [index, isCorner ? 0.42 : 0.35, 0]
        );
        if (isCorner) {
          addMesh(wall, new THREE.BoxGeometry(0.16, 0.045, 0.18), cornerMaterial, [index, 0.86, 0]);
        }
      }

      this.scene.add(wall);
    }
  }

  buildRobot() {
    this.robotRoot = new THREE.Group();
    this.robotLift = new THREE.Group();
    this.robotBody = new THREE.Group();
    this.robotRoot.add(this.robotLift);
    this.robotLift.add(this.robotBody);
    this.scene.add(this.robotRoot);

    const cream = new THREE.MeshStandardMaterial({
      color: COLORS.cream,
      roughness: 0.42,
      metalness: 0.14
    });
    const creamLight = new THREE.MeshStandardMaterial({
      color: COLORS.creamLight,
      roughness: 0.36,
      metalness: 0.1
    });
    const dark = new THREE.MeshStandardMaterial({
      color: COLORS.dark,
      roughness: 0.4,
      metalness: 0.58
    });
    const rubber = new THREE.MeshStandardMaterial({
      color: COLORS.rubber,
      roughness: 0.82,
      metalness: 0.08
    });
    const orange = new THREE.MeshStandardMaterial({
      color: COLORS.orange,
      emissive: COLORS.orangeDeep,
      emissiveIntensity: 0.16,
      roughness: 0.36,
      metalness: 0.2
    });
    const mint = new THREE.MeshStandardMaterial({
      color: COLORS.mint,
      emissive: COLORS.mint,
      emissiveIntensity: 1.3,
      roughness: 0.24,
      metalness: 0.1
    });
    const visor = new THREE.MeshStandardMaterial({
      color: 0x0c1415,
      roughness: 0.16,
      metalness: 0.68
    });

    this.robotMaterials = { cream, creamLight, dark, rubber, orange, mint, visor };

    addMesh(this.robotBody, rounded(0.58, 0.2, 0.44, 0.07), dark, [0, 0.84, 0]);
    addMesh(this.robotBody, rounded(0.48, 0.13, 0.36, 0.05), orange, [0, 0.78, 0]);

    const torso = addMesh(this.robotBody, rounded(0.92, 0.64, 0.6, 0.12, 5), cream, [0, 1.17, 0]);
    torso.rotation.x = -0.02;

    addMesh(this.robotBody, rounded(0.7, 0.38, 0.08, 0.035), dark, [0, 1.17, -0.305]);
    const core = addMesh(
      this.robotBody,
      new THREE.CylinderGeometry(0.09, 0.09, 0.025, 32),
      mint,
      [0, 1.2, -0.355]
    );
    core.rotation.x = Math.PI / 2;

    for (let index = -1; index <= 1; index += 2) {
      for (let vent = 0; vent < 3; vent += 1) {
        addMesh(
          this.robotBody,
          new THREE.BoxGeometry(0.15, 0.012, 0.012),
          dark,
          [index * 0.23, 1.08 + vent * 0.035, -0.349]
        );
      }
    }

    addMesh(this.robotBody, rounded(0.72, 0.42, 0.18, 0.06), dark, [0, 1.17, 0.34]);
    addMesh(this.robotBody, new THREE.BoxGeometry(0.46, 0.035, 0.02), orange, [0, 1.28, 0.437]);

    const neck = addMesh(this.robotBody, new THREE.CylinderGeometry(0.13, 0.15, 0.12, 20), dark, [0, 1.51, 0]);
    neck.rotation.x = 0.03;

    const head = addMesh(this.robotBody, rounded(0.62, 0.48, 0.55, 0.14, 5), creamLight, [0, 1.73, -0.01]);
    head.rotation.x = -0.03;

    addMesh(this.robotBody, rounded(0.48, 0.27, 0.05, 0.08, 4), visor, [0, 1.74, -0.294]);

    for (const side of [-1, 1]) {
      const eye = addMesh(
        this.robotBody,
        rounded(0.11, 0.075, 0.018, 0.035, 3),
        mint,
        [side * 0.12, 1.755, -0.323]
      );
      eye.castShadow = false;

      const ear = addMesh(
        this.robotBody,
        new THREE.CylinderGeometry(0.095, 0.095, 0.08, 20),
        orange,
        [side * 0.345, 1.73, -0.01]
      );
      ear.rotation.z = Math.PI / 2;

      const earCap = addMesh(
        this.robotBody,
        new THREE.CylinderGeometry(0.055, 0.055, 0.085, 20),
        dark,
        [side * 0.355, 1.73, -0.01]
      );
      earCap.rotation.z = Math.PI / 2;
    }

    const nose = addMesh(
      this.robotBody,
      new THREE.ConeGeometry(0.062, 0.24, 24),
      orange,
      [0, 1.645, -0.39]
    );
    nose.rotation.x = -Math.PI / 2;
    nose.castShadow = true;

    const noseBase = addMesh(
      this.robotBody,
      new THREE.CylinderGeometry(0.075, 0.09, 0.05, 24),
      dark,
      [0, 1.645, -0.325]
    );
    noseBase.rotation.x = Math.PI / 2;

    const antenna = new THREE.Group();
    antenna.position.set(0.13, 1.96, 0.02);
    antenna.rotation.z = -0.08;
    const antennaStem = addMesh(antenna, new THREE.CylinderGeometry(0.012, 0.016, 0.26, 10), dark, [0, 0.13, 0]);
    antennaStem.castShadow = false;
    const antennaTip = addMesh(antenna, new THREE.SphereGeometry(0.045, 16, 12), orange, [0, 0.27, 0]);
    antennaTip.castShadow = false;
    this.robotBody.add(antenna);
    this.antenna = antenna;

    this.armPivots = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.52, 1.36, 0);
      pivot.rotation.z = side * 0.11;

      addMesh(pivot, new THREE.SphereGeometry(0.115, 20, 14), dark, [0, 0, 0]);
      addMesh(pivot, rounded(0.16, 0.34, 0.18, 0.06), cream, [0, -0.19, 0]);
      addMesh(pivot, new THREE.SphereGeometry(0.075, 16, 12), dark, [0, -0.37, 0]);
      addMesh(pivot, rounded(0.145, 0.3, 0.165, 0.055), creamLight, [0, -0.53, -0.015]);
      addMesh(pivot, new THREE.SphereGeometry(0.085, 16, 12), orange, [0, -0.7, -0.02]);
      pivot.rotation.x = side * 0.03;

      this.robotBody.add(pivot);
      this.armPivots.push(pivot);
    }

    this.legPivots = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.23, 0.8, 0);
      addMesh(pivot, new THREE.SphereGeometry(0.11, 18, 12), dark, [0, -0.02, 0]);
      addMesh(pivot, rounded(0.21, 0.27, 0.25, 0.06), cream, [0, -0.16, 0]);
      addMesh(pivot, new THREE.SphereGeometry(0.09, 16, 12), dark, [0, -0.31, 0.01]);
      addMesh(pivot, rounded(0.18, 0.3, 0.2, 0.055), creamLight, [0, -0.47, 0.015]);
      addMesh(pivot, new THREE.CylinderGeometry(0.075, 0.085, 0.08, 16), orange, [0, -0.62, 0.02]);
      addMesh(pivot, rounded(0.3, 0.16, 0.46, 0.07), rubber, [0, -0.71, -0.06]);
      addMesh(pivot, rounded(0.25, 0.07, 0.14, 0.03), orange, [0, -0.675, -0.27]);
      this.robotBody.add(pivot);
      this.legPivots.push(pivot);
    }

    const blob = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 2.2),
      new THREE.MeshBasicMaterial({
        map: this.shadowTexture,
        transparent: true,
        opacity: 0.46,
        depthWrite: false
      })
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.022;
    blob.renderOrder = 2;
    this.scene.add(blob);
    this.blobShadow = blob;

    this.robotRoot.position.set(0, 0, 0);
  }

  buildAtmosphere() {
    const count = 150;
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = (Math.random() - 0.5) * 24;
      positions[index * 3 + 1] = 0.2 + Math.random() * 6.5;
      positions[index * 3 + 2] = (Math.random() - 0.5) * 24;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.particles = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color: 0x9ad8c9,
        size: 0.055,
        map: this.glowTexture,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        alphaTest: 0.01
      })
    );
    this.scene.add(this.particles);
  }

  setRobotPose(pose, jumpHeight = 0, motion = {}) {
    this.robotRoot.position.x = pose.x;
    this.robotRoot.position.z = pose.z;
    this.robotRoot.rotation.y = -headingRadians(pose.heading);
    this.robotLift.position.y = jumpHeight;
    this.motion = motion;
    this.targetMotion = motion;
  }

  setPathVisible(visible) {
    this.pathVisible = visible;
    this.pathGroup.visible = visible;
  }

  setProgramPath(points, endPoint, invalidPoint = null) {
    while (this.pathGroup.children.length) {
      const child = this.pathGroup.children.pop();
      child.geometry?.dispose();
      if (child.material && !child.material.userData.shared) child.material.dispose();
    }

    if (!points || points.length < 2) return;

    const positions = new Float32Array(points.length * 3);
    points.forEach((point, index) => {
      positions[index * 3] = point.x;
      positions[index * 3 + 1] = point.y + 0.035;
      positions[index * 3 + 2] = point.z;
    });

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.LineDashedMaterial({
      color: 0xff805e,
      dashSize: 0.16,
      gapSize: 0.11,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    });
    const line = new THREE.Line(geometry, material);
    line.computeLineDistances();
    line.renderOrder = 3;
    this.pathGroup.add(line);

    const markerMaterial = new THREE.MeshBasicMaterial({
      color: 0xffb39b,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    markerMaterial.userData.shared = true;

    for (let index = 1; index < points.length - 1; index += 1) {
      const point = points[index];
      if (point.y > 0.08) continue;
      const marker = new THREE.Mesh(new THREE.RingGeometry(0.045, 0.075, 16), markerMaterial);
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(point.x, 0.028, point.z);
      marker.renderOrder = 3;
      this.pathGroup.add(marker);
    }

    if (endPoint) {
      const endMaterial = new THREE.MeshBasicMaterial({
        color: COLORS.orange,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.21, 32), endMaterial);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(endPoint.x, 0.03, endPoint.z);
      ring.renderOrder = 4;
      this.pathGroup.add(ring);

      const dot = new THREE.Mesh(
        new THREE.CircleGeometry(0.055, 20),
        new THREE.MeshBasicMaterial({ color: COLORS.orange, depthWrite: false })
      );
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(endPoint.x, 0.031, endPoint.z);
      dot.renderOrder = 4;
      this.pathGroup.add(dot);
    }

    if (invalidPoint) {
      const invalidMaterial = new THREE.MeshBasicMaterial({
        color: COLORS.red,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.25, 32), invalidMaterial);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(invalidPoint.x, 0.033, invalidPoint.z);
      ring.renderOrder = 5;
      this.pathGroup.add(ring);
    }
  }

  pulse(x, z, color = COLORS.orange) {
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.3, 40), material);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.04, z);
    ring.renderOrder = 6;
    this.scene.add(ring);
    const started = performance.now();
    const animate = () => {
      const progress = Math.min(1, (performance.now() - started) / 620);
      const scale = 1 + progress * 3.2;
      ring.scale.setScalar(scale);
      material.opacity = 0.8 * (1 - progress);
      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        this.scene.remove(ring);
        ring.geometry.dispose();
        material.dispose();
      }
    };
    requestAnimationFrame(animate);
  }

  resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;

    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);

    if (!this.initialFramingDone) {
      const distance = aspect < 1.1 ? 1.52 : aspect < 1.35 ? 1.36 : 1.3;
      this.camera.position.set(9.4 * distance, 8.1 * distance, 11.8 * distance);
      this.controls.update();
      this.initialFramingDone = true;
    }
  }

  tick() {
    const delta = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += delta;

    const motion = this.targetMotion || {};
    const intensity = motion.moving || motion.turning || motion.jumping ? 1 : 0;
    this.motionBlend += (intensity - this.motionBlend) * Math.min(1, delta * 9);
    this.jumpBlend += ((motion.jumping ? 1 : 0) - this.jumpBlend) * Math.min(1, delta * 10);

    const jumpHeight = this.robotLift.position.y;
    if (this.previousJumpHeight > 0.08 && jumpHeight <= 0.08) {
      this.landingPulse = 1;
      this.pulse(this.robotRoot.position.x, this.robotRoot.position.z);
    }
    this.previousJumpHeight = jumpHeight;
    this.landingPulse = Math.max(0, this.landingPulse - delta * 3.4);

    const idle = Math.sin(this.elapsed * 1.8) * 0.007;
    const moveBob = Math.sin(this.elapsed * 10.5) * 0.012 * this.motionBlend;
    this.robotBody.position.y = idle + moveBob;
    const squash = this.landingPulse * 0.07;
    this.robotBody.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);

    const armSwing = Math.sin(this.elapsed * 10.5) * 0.26 * this.motionBlend;
    const jumpArm = this.jumpBlend * 0.62;
    this.armPivots[0].rotation.x = -0.03 + armSwing - jumpArm * 0.8;
    this.armPivots[1].rotation.x = 0.03 - armSwing - jumpArm * 0.8;
    this.armPivots[0].rotation.z = -0.11 - jumpArm;
    this.armPivots[1].rotation.z = 0.11 + jumpArm;

    const legTuck = this.jumpBlend * 0.36;
    this.legPivots[0].rotation.x = -legTuck;
    this.legPivots[1].rotation.x = -legTuck;
    this.legPivots[0].rotation.z = -0.015;
    this.legPivots[1].rotation.z = 0.015;

    this.antenna.rotation.z = -0.08 + Math.sin(this.elapsed * 2.4) * 0.045 + this.motionBlend * Math.sin(this.elapsed * 7) * 0.06;
    this.antenna.rotation.x = Math.sin(this.elapsed * 1.7) * 0.025;

    const eyePulse = 1.2 + Math.sin(this.elapsed * 2.8) * 0.12 + this.motionBlend * 0.22;
    this.robotMaterials.mint.emissiveIntensity = eyePulse;
    this.robotMaterials.orange.emissiveIntensity = 0.14 + this.motionBlend * 0.05;

    this.blobShadow.position.x = this.robotRoot.position.x;
    this.blobShadow.position.z = this.robotRoot.position.z;
    this.blobShadow.material.opacity = 0.46 / (1 + jumpHeight * 0.7);
    this.blobShadow.scale.setScalar(1 + jumpHeight * 0.12);

    this.particles.rotation.y = this.elapsed * 0.006;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

export { COLORS };
