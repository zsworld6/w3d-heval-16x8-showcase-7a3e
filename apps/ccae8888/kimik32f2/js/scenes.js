import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { ARTWORKS, drawArtwork, createArtworkBackCanvas } from "./artworks.js";

const PALETTES = [
  { name: "01 SOLAR", colors: ["#ff6038", "#9678ff", "#d8ff52", "#e8e6f2", "#f4f0e8"] },
  { name: "02 ULTRAVIOLET", colors: ["#9678ff", "#ff4fa0", "#5ce8ff", "#d9d4ff", "#f1ecff"] },
  { name: "03 ACID", colors: ["#d8ff52", "#2fd6b5", "#ff7847", "#dcefe7", "#f4f0e8"] }
];

const ANGLE_STEP = 0.58;
const Y_SPACING = 1.52;

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));

function makeGlowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, "rgba(255,255,255,.85)");
  gradient.addColorStop(0.18, "rgba(255,255,255,.42)");
  gradient.addColorStop(0.5, "rgba(255,255,255,.12)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

function makeTagTexture(text) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#14111f";
  ctx.beginPath();
  ctx.roundRect(2, 2, 252, 68, 12);
  ctx.fill();
  ctx.strokeStyle = "rgba(216,255,82,.65)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#d8ff52";
  ctx.font = '700 34px "Norb Sans", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 38);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createStudioWorld(canvas, hooks = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: false,
    powerPreference: "high-performance"
  });
  const glContext = renderer.getContext();
  const debugRendererInfo = glContext.getExtension("WEBGL_debug_renderer_info");
  const gpuRendererName = debugRendererInfo
    ? String(glContext.getParameter(debugRendererInfo.UNMASKED_RENDERER_WEBGL))
    : "";
  const isSoftware = /swiftshader|llvmpipe|software|basic render/i.test(gpuRendererName);
  const initialMobile = window.innerWidth <= 640;
  const basePixelRatio = isSoftware
    ? window.innerWidth <= 640
      ? 0.85
      : 0.62
    : Math.min(window.devicePixelRatio || 1, initialMobile ? 1.6 : 1.75);
  let currentPixelRatio = basePixelRatio;
  renderer.setPixelRatio(currentPixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0b0a10, 0.02);
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 120);
  camera.position.set(0, 0, initialMobile ? 13.2 : 11.8);

  if (!isSoftware) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnvironment = new RoomEnvironment(renderer);
    const environmentTarget = pmrem.fromScene(roomEnvironment, 0.04);
    scene.environment = environmentTarget.texture;
    roomEnvironment.dispose();
    pmrem.dispose();
  }

  scene.add(new THREE.HemisphereLight(0xf3edff, 0x1b1328, 1.45));
  const keyLight = new THREE.DirectionalLight(0xfff0e6, 3.2);
  keyLight.position.set(5, 8, 8);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x9678ff, 2.8);
  rimLight.position.set(-7, 3, 4);
  scene.add(rimLight);
  const coralLight = new THREE.PointLight(0xff6038, 34, 28, 2);
  coralLight.position.set(4.5, -2.5, 5);
  scene.add(coralLight);
  const limeLight = new THREE.PointLight(0xd8ff52, 20, 24, 2);
  limeLight.position.set(-4, 4.5, 3);
  limeLight.visible = !isSoftware;
  scene.add(limeLight);

  const glowTexture = makeGlowTexture();
  const roleMaterials = [];
  const paletteTargets = PALETTES[0].colors.map((hex) => new THREE.Color(hex));
  const paletteCurrent = PALETTES[0].colors.map((hex) => new THREE.Color(hex));
  let activePalette = 0;

  const registerMaterial = (material, role) => {
    roleMaterials.push({ material, role });
    material.color.copy(paletteCurrent[role]);
    return material;
  };

  const physical = (color, options = {}) => {
    const params = {
      color,
      metalness: 0.62,
      roughness: 0.2,
      clearcoat: 1,
      clearcoatRoughness: 0.16,
      iridescence: 0.55,
      iridescenceIOR: 1.38,
      envMapIntensity: 1.25,
      ...options
    };
    if (isSoftware) {
      return new THREE.MeshPhongMaterial({
        color: params.color,
        shininess: 78,
        specular: 0x5c5670,
        emissive: params.emissive || 0x000000,
        emissiveIntensity: params.emissiveIntensity ?? 1,
        flatShading: Boolean(params.flatShading)
      });
    }
    return new THREE.MeshPhysicalMaterial(params);
  };

  const makeGlow = (color, scale, opacity = 0.3) => {
    const material = new THREE.SpriteMaterial({
      map: glowTexture,
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(scale, scale, 1);
    return sprite;
  };

  // Hero environment
  const heroGroup = new THREE.Group();
  const heroCluster = new THREE.Group();
  heroGroup.add(heroCluster);
  scene.add(heroGroup);

  const heroGlow = makeGlow(0xff6038, 8.5, 0.32);
  heroGlow.position.set(2.35, 0.45, -1.8);
  heroGroup.add(heroGlow);

  const knotRig = new THREE.Group();
  const mainKnotMaterial = registerMaterial(
    physical(0xff6038, { metalness: 0.68, roughness: 0.18, iridescence: 0.9, iridescenceIOR: 1.5 }),
    0
  );
  const knotMesh = new THREE.Mesh(
    new THREE.TorusKnotGeometry(1.18, 0.34, isSoftware ? 112 : 220, isSoftware ? 22 : 36, 2, 3),
    mainKnotMaterial
  );
  knotRig.add(knotMesh);
  const knotWireMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    wireframe: true,
    transparent: true,
    opacity: 0.075
  });
  const knotWire = new THREE.Mesh(
    isSoftware ? new THREE.TorusKnotGeometry(1.185, 0.345, 56, 10, 2, 3) : knotMesh.geometry,
    knotWireMaterial
  );
  knotWire.scale.setScalar(1.018);
  knotRig.add(knotWire);

  const orbitRings = [];
  [1.95, 2.3, 2.68].forEach((radius, index) => {
    const ringMaterial =
      index === 1
        ? registerMaterial(physical(0xd8ff52, { metalness: 0.8, roughness: 0.2 }), 2)
        : physical(index === 0 ? 0xf4f0e8 : 0x9678ff, { metalness: 0.92, roughness: 0.14 });
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, index === 1 ? 0.018 : 0.013, isSoftware ? 5 : 10, isSoftware ? 96 : 160),
      ringMaterial
    );
    ring.rotation.set(0.8 + index * 0.48, index * 0.65, 0.3 - index * 0.2);
    knotRig.add(ring);
    orbitRings.push(ring);
  });
  heroCluster.add(knotRig);

  const mainHit = {
    isMain: true,
    label: "Norb Core",
    mesh: knotMesh,
    material: mainKnotMaterial,
    hoverAmount: 0,
    role: 0
  };
  knotMesh.userData.shapeItem = mainHit;
  const interactiveMeshes = [knotMesh];
  const floatingShapes = [];

  const shapeConfigs = [
    {
      geometry: new THREE.IcosahedronGeometry(0.62, 0),
      label: "Chrome Polyhedron",
      role: 3,
      metalness: 0.95,
      roughness: 0.12,
      desktop: [-2.9, 1.85, -1.5],
      mobile: [-1.28, -0.7, -1.1],
      scale: 1
    },
    {
      geometry: new THREE.TorusGeometry(0.5, 0.19, isSoftware ? 14 : 24, isSoftware ? 40 : 64),
      label: "Orbit Ring",
      role: 2,
      metalness: 0.55,
      roughness: 0.2,
      desktop: [-0.55, 2.5, -1.3],
      mobile: [1.25, -0.68, -1.3],
      scale: 1
    },
    {
      geometry: new THREE.SphereGeometry(0.6, isSoftware ? 24 : 48, isSoftware ? 16 : 32),
      label: "Iris Sphere",
      role: 1,
      metalness: 0.42,
      roughness: 0.16,
      desktop: [4.75, 2.0, -0.4],
      mobile: [1.42, -1.45, -0.4],
      scale: 1
    },
    {
      geometry: new THREE.CapsuleGeometry(0.28, 0.72, isSoftware ? 5 : 10, isSoftware ? 14 : 24),
      label: "Soft Capsule",
      role: 0,
      metalness: 0.4,
      roughness: 0.24,
      desktop: [4.85, -1.7, 0.7],
      mobile: [-1.3, -2.72, 0.2],
      scale: 1
    },
    {
      geometry: new THREE.OctahedronGeometry(0.64, 0),
      label: "Prism Eight",
      role: 2,
      metalness: 0.68,
      roughness: 0.18,
      desktop: [-4.05, -1.25, -0.5],
      mobile: [1.24, -3.15, -0.5],
      scale: 1
    },
    {
      geometry: new THREE.TorusKnotGeometry(0.38, 0.13, isSoftware ? 56 : 100, isSoftware ? 10 : 16, 3, 2),
      label: "Pocket Knot",
      role: 1,
      metalness: 0.7,
      roughness: 0.17,
      desktop: [0.25, -2.15, 0.4],
      mobile: [-1.02, -3.35, 0.1],
      scale: 1
    },
    {
      geometry: new THREE.DodecahedronGeometry(0.46, 0),
      label: "Carbon Form",
      role: 4,
      metalness: 0.18,
      roughness: 0.3,
      desktop: [2.05, 2.92, -1.8],
      mobile: [-1.08, 1.92, -2.5],
      scale: 0.9
    },
    {
      geometry: new THREE.TorusGeometry(0.72, 0.085, isSoftware ? 10 : 20, isSoftware ? 48 : 80),
      label: "Thin Halo",
      role: 3,
      metalness: 1,
      roughness: 0.12,
      desktop: [5.55, 0.3, -2.2],
      mobile: [1.68, 1.62, -2.4],
      scale: 1
    },
    {
      geometry: new THREE.SphereGeometry(0.32, isSoftware ? 18 : 32, isSoftware ? 14 : 24),
      label: "Coral Satellite",
      role: 0,
      metalness: 0.35,
      roughness: 0.2,
      desktop: [-1.45, 0.72, 1.7],
      mobile: [-1.52, 0.42, -1],
      scale: 1
    },
    {
      geometry: new THREE.ConeGeometry(0.42, 1.06, 5),
      label: "Crystal Cone",
      role: 1,
      metalness: 0.6,
      roughness: 0.2,
      desktop: [3.35, -2.78, -1.2],
      mobile: [0.98, -3.72, -1.8],
      scale: 1
    },
    {
      geometry: new THREE.CylinderGeometry(0.28, 0.5, 0.88, isSoftware ? 14 : 24),
      label: "Spinning Drum",
      role: 2,
      metalness: 0.58,
      roughness: 0.22,
      desktop: [-4.9, 2.85, -2.5],
      mobile: [-1.66, 2.32, -2.8],
      scale: 0.9
    },
    {
      geometry: new THREE.IcosahedronGeometry(0.38, 1),
      label: "Pearl Cluster",
      role: 4,
      metalness: 0.15,
      roughness: 0.18,
      desktop: [1.05, 1.72, 1.8],
      mobile: [1.46, -0.05, -1.6],
      scale: 1
    }
  ];

  shapeConfigs.forEach((config, index) => {
    const material = registerMaterial(
      physical(0xffffff, {
        metalness: config.metalness,
        roughness: config.roughness,
        flatShading: config.geometry.type === "OctahedronGeometry"
      }),
      config.role
    );
    const mesh = new THREE.Mesh(config.geometry, material);
    const item = {
      mesh,
      material,
      role: config.role,
      label: config.label,
      desktop: new THREE.Vector3(...config.desktop),
      mobile: new THREE.Vector3(...config.mobile),
      baseScale: config.scale,
      phase: index * 1.71,
      speed: 0.65 + (index % 4) * 0.14,
      rotX: (index % 3 - 1) * 0.006 + 0.004,
      rotY: 0.005 + (index % 5) * 0.002,
      offset: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      hoverAmount: 0
    };
    mesh.position.copy(config.desktop ? new THREE.Vector3(...config.desktop) : new THREE.Vector3());
    mesh.userData.shapeItem = item;
    heroCluster.add(mesh);
    floatingShapes.push(item);
    interactiveMeshes.push(mesh);
  });

  const dustGeometry = new THREE.BufferGeometry();
  const dustCount = isSoftware ? 240 : 650;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i += 1) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 24;
    dustPositions[i * 3 + 1] = (Math.random() - 0.5) * 14;
    dustPositions[i * 3 + 2] = -2 - Math.random() * 16;
  }
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(
    dustGeometry,
    new THREE.PointsMaterial({ color: 0xf4f0e8, size: 0.026, transparent: true, opacity: 0.48 })
  );
  heroGroup.add(dust);

  const grid = new THREE.GridHelper(38, 38, 0x9678ff, 0x554d70);
  grid.position.y = -4.6;
  grid.material.transparent = true;
  grid.material.opacity = 0.1;
  heroGroup.add(grid);

  // Story sculpture
  const storyGroup = new THREE.Group();
  const storyRig = new THREE.Group();
  storyGroup.add(storyRig);
  scene.add(storyGroup);

  const blobGeometry = new THREE.SphereGeometry(1.48, isSoftware ? 36 : 72, isSoftware ? 26 : 48);
  const blobBasePositions = blobGeometry.attributes.position.array.slice();
  const blobMaterial = physical(0xc9b8ff, {
    metalness: 0.58,
    roughness: 0.16,
    iridescence: 1,
    iridescenceIOR: 1.55,
    envMapIntensity: 1.4
  });
  const blobMesh = new THREE.Mesh(blobGeometry, blobMaterial);
  storyRig.add(blobMesh);
  const blobWire = new THREE.Mesh(
    isSoftware ? new THREE.SphereGeometry(1.495, 20, 14) : blobGeometry,
    new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.065 })
  );
  blobWire.scale.setScalar(1.012);
  storyRig.add(blobWire);

  const storyGlow = makeGlow(0x9678ff, 9, 0.32);
  storyGlow.position.z = -1.5;
  storyRig.add(storyGlow);

  const storyRings = [];
  const storyRingColors = [0xff6038, 0xf4f0e8, 0x9678ff, 0xd8ff52, 0xf4f0e8, 0xff6038];
  storyRingColors.forEach((color, index) => {
    const material = isSoftware
      ? new THREE.MeshBasicMaterial({ color })
      : new THREE.MeshStandardMaterial({
          color,
          metalness: 0.82,
          roughness: 0.2,
          emissive: color,
          emissiveIntensity: index % 2 ? 0.06 : 0.12
        });
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.05 + index * 0.26, index % 3 === 0 ? 0.025 : 0.012, isSoftware ? 5 : 8, isSoftware ? 90 : 150),
      material
    );
    ring.rotation.set(index * 0.63 + 0.3, index * 0.47, index * 0.32);
    storyRig.add(ring);
    storyRings.push(ring);
  });

  const orbitNodeGeometry = new THREE.SphereGeometry(0.085, isSoftware ? 10 : 16, isSoftware ? 8 : 12);
  const orbitNodeMaterials = [0xff6038, 0xd8ff52, 0xf4f0e8, 0x9678ff].map(
    (color) =>
      isSoftware
        ? new THREE.MeshBasicMaterial({ color })
        : new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.2 })
  );
  const orbitNodes = [];
  for (let i = 0; i < 32; i += 1) {
    const y = 1 - (i / 31) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = i * 2.399963;
    const direction = new THREE.Vector3(Math.cos(theta) * radius, y, Math.sin(theta) * radius);
    const node = new THREE.Mesh(orbitNodeGeometry, orbitNodeMaterials[i % orbitNodeMaterials.length]);
    node.userData.direction = direction;
    node.userData.radius = 2.75 + (i % 5) * 0.18;
    storyRig.add(node);
    orbitNodes.push(node);
  }

  // Helix archive
  const archiveGroup = new THREE.Group();
  const helixPosition = new THREE.Group();
  const helixRotator = new THREE.Group();
  helixPosition.add(helixRotator);
  archiveGroup.add(helixPosition);
  scene.add(archiveGroup);

  const frameMaterial = physical(0xe6e1f4, {
    metalness: 0.92,
    roughness: 0.2,
    iridescence: 0.35,
    envMapIntensity: 1.5
  });
  const backingGeometry = new RoundedBoxGeometry(2.2, 2.72, 0.12, 4, 0.05);
  const artPlaneGeometry = new THREE.PlaneGeometry(2.08, 2.6);
  const tagGeometry = new THREE.PlaneGeometry(0.62, 0.175);
  const accentBarGeometry = new THREE.BoxGeometry(0.44, 0.028, 0.025);
  const artCanvases = [];
  const cardGroups = [];
  const cardHitMeshes = [];
  const backCanvas = createArtworkBackCanvas();
  const backTexture = new THREE.CanvasTexture(backCanvas);
  backTexture.colorSpace = THREE.SRGBColorSpace;
  const backMaterial = new THREE.MeshBasicMaterial({ map: backTexture, toneMapped: false });

  ARTWORKS.forEach((meta, index) => {
    const card = new THREE.Group();
    const artCanvas = drawArtwork(document.createElement("canvas"), index);
    artCanvases.push(artCanvas);
    const texture = new THREE.CanvasTexture(artCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const backing = new THREE.Mesh(backingGeometry, frameMaterial);
    card.add(backing);

    const front = new THREE.Mesh(artPlaneGeometry, new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
    front.position.z = 0.064;
    front.userData.cardIndex = index;
    card.add(front);
    cardHitMeshes.push(front);

    const back = new THREE.Mesh(artPlaneGeometry, backMaterial);
    back.position.z = -0.064;
    back.rotation.y = Math.PI;
    card.add(back);

    const accentBar = new THREE.Mesh(accentBarGeometry, new THREE.MeshBasicMaterial({ color: meta.accent }));
    accentBar.position.set(-0.72, 1.43, 0.04);
    card.add(accentBar);

    const tagTexture = makeTagTexture(`N°${String(index + 1).padStart(2, "0")}`);
    const tag = new THREE.Mesh(
      tagGeometry,
      new THREE.MeshBasicMaterial({ map: tagTexture, transparent: true, toneMapped: false })
    );
    tag.position.set(0.66, 1.44, 0.04);
    card.add(tag);

    const glow = makeGlow(meta.accent, 5.2, 0.12);
    glow.position.z = -0.45;
    card.add(glow);

    card.userData.baseScale = 1;
    card.userData.index = index;
    card.userData.hoverAmount = 0;
    card.userData.glow = glow;
    helixRotator.add(card);
    cardGroups.push(card);
  });

  let helixGuides = new THREE.Group();
  helixRotator.add(helixGuides);

  // Contact sculpture environment
  const contactGroup = new THREE.Group();
  scene.add(contactGroup);
  const contactSculpture = new THREE.Group();
  contactGroup.add(contactSculpture);

  const contactKnotMaterial = physical(0x9678ff, {
    metalness: 0.76,
    roughness: 0.17,
    iridescence: 0.85
  });
  const contactKnot = new THREE.Mesh(
    new THREE.TorusKnotGeometry(1.05, 0.29, isSoftware ? 96 : 180, isSoftware ? 18 : 30, 3, 5),
    contactKnotMaterial
  );
  contactSculpture.add(contactKnot);
  const contactRings = [];
  [1.9, 2.35, 2.85].forEach((radius, index) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.016, isSoftware ? 5 : 8, isSoftware ? 96 : 140),
      new THREE.MeshBasicMaterial({
        color: index === 1 ? 0xd8ff52 : index === 0 ? 0xff6038 : 0xb8a5ff,
        transparent: true,
        opacity: 0.52
      })
    );
    ring.rotation.set(index * 0.7 + 0.4, index * 0.8, index * 0.3);
    contactSculpture.add(ring);
    contactRings.push(ring);
  });
  const contactGlow = makeGlow(0x9678ff, 8, 0.28);
  contactGlow.position.z = -1.4;
  contactSculpture.add(contactGlow);

  const contactBubbles = [];
  const bubbleGeometry = new THREE.SphereGeometry(0.32, isSoftware ? 18 : 32, isSoftware ? 14 : 24);
  const bubbleMaterials = [0, 1, 2, 3, 4].map((role) =>
    registerMaterial(physical(0xffffff, { metalness: role === 3 ? 0.95 : 0.45, roughness: 0.16 }), role)
  );
  const bubblePositions = [
    [-5.2, 2.5, -0.5],
    [-1.6, 3.1, -1.8],
    [-4.8, -2.6, 0.4],
    [-1.2, -2.5, 1.2],
    [5.4, 2.7, -1.8],
    [5.7, -2.4, -0.8],
    [3.8, 3.5, -3],
    [-6.1, 0.1, -2.2],
    [1.2, 3.4, -2.8],
    [4.4, -3.4, -2.2]
  ];
  bubblePositions.forEach((pos, index) => {
    const bubble = new THREE.Mesh(bubbleGeometry, bubbleMaterials[index % bubbleMaterials.length]);
    const scale = 0.55 + (index % 4) * 0.28;
    bubble.scale.setScalar(scale);
    bubble.userData.desktop = new THREE.Vector3(...pos);
    bubble.userData.mobile = new THREE.Vector3(pos[0] * 0.31, pos[1] * 0.72, pos[2] - 1.5);
    bubble.userData.phase = index * 1.3;
    bubble.userData.baseScale = scale;
    contactGroup.add(bubble);
    contactBubbles.push(bubble);
  });

  const contactParticleGeometry = new THREE.BufferGeometry();
  const contactParticlePositions = new Float32Array(360 * 3);
  for (let i = 0; i < 360; i += 1) {
    contactParticlePositions[i * 3] = (Math.random() - 0.5) * 20;
    contactParticlePositions[i * 3 + 1] = (Math.random() - 0.5) * 12;
    contactParticlePositions[i * 3 + 2] = -2 - Math.random() * 10;
  }
  contactParticleGeometry.setAttribute("position", new THREE.BufferAttribute(contactParticlePositions, 3));
  const contactParticles = new THREE.Points(
    contactParticleGeometry,
    new THREE.PointsMaterial({ color: 0xd8ff52, size: 0.03, transparent: true, opacity: 0.42 })
  );
  contactGroup.add(contactParticles);

  let isMobile = window.innerWidth <= 640;
  let mobileBlend = isMobile ? 1 : 0;
  let helixRadius = isMobile ? 2.05 : 3.2;

  const rebuildHelixGuides = (radius) => {
    helixRotator.remove(helixGuides);
    helixGuides.traverse((child) => {
      child.geometry?.dispose();
      child.material?.dispose();
    });
    helixGuides = new THREE.Group();
    helixRotator.add(helixGuides);

    const makeHelixLine = (lineRadius, material, stepScale = 1) => {
      const points = [];
      const startIndex = -4 * stepScale;
      const endIndex = (ARTWORKS.length + 4) * stepScale;
      const steps = 900;
      for (let i = 0; i <= steps; i += 1) {
        const itemIndex = startIndex + (i / steps) * (endIndex - startIndex);
        const angle = itemIndex * ANGLE_STEP;
        points.push(new THREE.Vector3(Math.sin(angle) * lineRadius, -itemIndex * Y_SPACING, Math.cos(angle) * lineRadius));
      }
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const line = new THREE.Line(geometry, material);
      if (material.isLineDashedMaterial) line.computeLineDistances();
      return line;
    };

    helixGuides.add(
      makeHelixLine(
        radius + 0.08,
        new THREE.LineBasicMaterial({ color: 0xff6038, transparent: true, opacity: 0.34 })
      )
    );
    helixGuides.add(
      makeHelixLine(
        radius * 0.72,
        new THREE.LineDashedMaterial({
          color: 0x9678ff,
          dashSize: 0.24,
          gapSize: 0.17,
          transparent: true,
          opacity: 0.38
        }),
        1.6
      )
    );

    const dotPositions = [];
    for (let i = 0; i < 180; i += 1) {
      const itemIndex = -3 + (i / 180) * (ARTWORKS.length + 6);
      const angle = itemIndex * ANGLE_STEP;
      dotPositions.push(
        Math.sin(angle) * (radius + 0.08),
        -itemIndex * Y_SPACING,
        Math.cos(angle) * (radius + 0.08)
      );
    }
    const dotGeometry = new THREE.BufferGeometry();
    dotGeometry.setAttribute("position", new THREE.Float32BufferAttribute(dotPositions, 3));
    helixGuides.add(
      new THREE.Points(
        dotGeometry,
        new THREE.PointsMaterial({ color: 0xd8ff52, size: 0.045, transparent: true, opacity: 0.68 })
      )
    );
  };

  const applyResponsiveLayout = () => {
    isMobile = window.innerWidth <= 640;
    helixRadius = isMobile ? 2.05 : window.innerWidth < 960 ? 2.8 : 3.2;
    const cardScale = isMobile ? 0.78 : window.innerWidth < 960 ? 0.88 : 1;
    cardGroups.forEach((card) => card.userData.baseScale = cardScale);
    helixPosition.position.x = isMobile ? 0 : window.innerWidth < 960 ? 1.25 : 1.95;
    helixPosition.position.y = isMobile ? 0.12 : 0.1;
    rebuildHelixGuides(helixRadius);
    contactSculpture.position.set(isMobile ? 0 : -3.2, isMobile ? 2.25 : 0.35, isMobile ? -2.2 : -1.1);
    contactSculpture.scale.setScalar(isMobile ? 0.8 : 1);
  };
  applyResponsiveLayout();
  mobileBlend = isMobile ? 1 : 0;
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2(2, 2);
  const pointerSmooth = new THREE.Vector2(0, 0);
  const pointerTarget = new THREE.Vector2(0, 0);
  let pointerInside = false;
  let hoveredShape = null;
  let hoveredCardIndex = null;
  let hoverSignature = "";
  let latestWeights = { hero: 1, story: 0, archive: 0, contact: 0 };
  let raycastFrame = 0;
  let dragRotX = 0;
  let dragRotY = 0;
  let targetDragRotX = 0;
  let targetDragRotY = 0;
  let dragging = false;
  let pointerDownInfo = null;
  let spinBoost = 0;
  let knotPulse = 0;
  let contactPulse = 0;
  let motionTime = 0;
  let blobFrame = 0;
  let archiveFloat = 0;
  let archiveInitialized = false;
  const bursts = [];
  const ripples = [];
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const X_AXIS = new THREE.Vector3(1, 0, 0);
  const tempVector = new THREE.Vector3();
  const tempVector2 = new THREE.Vector3();
  const tempColor = new THREE.Color();
  const isBlocked = () => Boolean(hooks.isInteractionBlocked?.());
  const isOverControl = (target) =>
    target instanceof Element &&
    Boolean(
      target.closest(
        "a, button, input, textarea, label, form, dialog, .archive-meta, .archive-intro, .contact-copy, .site-footer, .mobile-menu"
      )
    );
  const updatePointerNDC = (clientX, clientY) => {
    pointerNDC.x = (clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
    pointerNDC.y = -(clientY / Math.max(window.innerHeight, 1)) * 2 + 1;
    pointerTarget.set(pointerNDC.x, pointerNDC.y);
  };
  const pointOnZPlane = (clientX, clientY, z = 0) => {
    const ndc = new THREE.Vector2(
      (clientX / Math.max(window.innerWidth, 1)) * 2 - 1,
      -(clientY / Math.max(window.innerHeight, 1)) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);
    const t = Math.abs(raycaster.ray.direction.z) > 0.0001 ? (z - raycaster.ray.origin.z) / raycaster.ray.direction.z : 1;
    return raycaster.ray.origin.clone().addScaledVector(raycaster.ray.direction, Math.max(0, t));
  };
  const emitHover = (info) => {
    const signature = info ? `${info.type}:${info.label}` : "";
    if (signature === hoverSignature) return;
    hoverSignature = signature;
    hooks.onHover?.(info);
  };
  const performRaycast = () => {
    if (!pointerInside || isBlocked()) {
      hoveredShape = null;
      hoveredCardIndex = null;
      emitHover(null);
      return;
    }
    raycaster.setFromCamera(pointerNDC, camera);
    if (latestWeights.hero > 0.58) {
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      hoveredShape = hits.length ? hits[0].object.userData.shapeItem : null;
      hoveredCardIndex = null;
      emitHover(hoveredShape ? { type: "shape", label: hoveredShape.label, sublabel: "Click to scatter" } : null);
    } else if (latestWeights.archive > 0.65) {
      const hits = raycaster.intersectObjects(cardHitMeshes, false);
      hoveredCardIndex = hits.length ? hits[0].object.userData.cardIndex : null;
      hoveredShape = null;
      emitHover(
        hoveredCardIndex !== null
          ? { type: "card", label: ARTWORKS[hoveredCardIndex].title, sublabel: "Click to inspect" }
          : null
      );
    } else {
      hoveredShape = null;
      hoveredCardIndex = null;
      emitHover(null);
    }
  };
  const spawnBurst = (position, color, count = 64, power = 4.5) => {
    if (bursts.length > 12) {
      const oldest = bursts.shift();
      scene.remove(oldest.points);
      oldest.points.geometry.dispose();
      oldest.points.material.dispose();
    }
    const positions = new Float32Array(count * 3);
    const velocities = [];
    for (let i = 0; i < count; i += 1) {
      const direction = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      velocities.push(direction.multiplyScalar(power * (0.35 + Math.random() * 0.85)));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color,
      size: 0.075,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const points = new THREE.Points(geometry, material);
    points.position.copy(position);
    scene.add(points);
    bursts.push({ points, velocities, life: 1 });
  };
  const spawnRipple = (position, color = 0xd8ff52) => {
    const geometry = new THREE.TorusGeometry(0.6, 0.018, 8, 96);
    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const ring = new THREE.Mesh(geometry, material);
    ring.position.copy(position);
    ring.rotation.set((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, 0);
    scene.add(ring);
    ripples.push({ ring, life: 1 });
  };
  const scatterShape = (item) => {
    if (!item) return;
    if (item.isMain) {
      spinBoost += 5.5;
      knotPulse = 1;
      const origin = knotMesh.getWorldPosition(new THREE.Vector3());
      spawnBurst(origin, paletteCurrent[0], 95, 6);
      spawnRipple(origin, paletteCurrent[2]);
      floatingShapes.forEach((shape, index) => {
        const direction = shape.mesh.position
          .clone()
          .sub(knotRig.position)
          .normalize()
          .add(new THREE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, 0.7 + (index % 3)));
        shape.velocity.addScaledVector(direction.normalize(), 6.5 + Math.random() * 4);
      });
      return;
    }
    const direction = new THREE.Vector3(
      item.offset.x * 0.2 + (Math.random() - 0.5) * 1.4,
      0.8 + Math.random() * 0.8,
      0.8 + Math.random() * 0.8
    ).normalize();
    item.velocity.addScaledVector(direction, 9 + Math.random() * 4);
    const worldPosition = item.mesh.getWorldPosition(new THREE.Vector3());
    spawnBurst(worldPosition, paletteCurrent[item.role], 68, 4.6);
    knotPulse = Math.max(knotPulse, 0.45);
  };
  const radialScatter = (clientX, clientY) => {
    const worldPoint = pointOnZPlane(clientX, clientY, 0);
    const localPoint = heroCluster.worldToLocal(worldPoint.clone());
    floatingShapes.forEach((item) => {
      const delta = item.mesh.position.clone().sub(localPoint);
      const distance = Math.max(0.25, delta.length());
      if (distance < 6.5) {
        delta.normalize();
        item.velocity.addScaledVector(delta, (1 - distance / 6.5) * 15 + 2);
        item.velocity.z += 1.5;
      }
    });
    spawnRipple(worldPoint, paletteCurrent[2]);
    spawnBurst(worldPoint, paletteCurrent[0], 36, 2.8);
  };
  const onPointerMove = (event) => {
    pointerInside = true;
    updatePointerNDC(event.clientX, event.clientY);
    if (dragging && pointerDownInfo) {
      const dx = event.clientX - pointerDownInfo.lastX;
      const dy = event.clientY - pointerDownInfo.lastY;
      targetDragRotY += dx * 0.0055;
      targetDragRotX = clamp(targetDragRotX + dy * 0.0035, -0.55, 0.55);
      pointerDownInfo.lastX = event.clientX;
      pointerDownInfo.lastY = event.clientY;
    }
  };
  const onPointerDown = (event) => {
    if (event.button !== 0 || isBlocked()) return;
    updatePointerNDC(event.clientX, event.clientY);
    pointerInside = true;
    pointerDownInfo = {
      x: event.clientX,
      y: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      time: performance.now(),
      overControl: isOverControl(event.target)
    };
    if (event.pointerType === "mouse" && latestWeights.hero > 0.6 && !pointerDownInfo.overControl) {
      dragging = true;
      document.body.classList.add("is-dragging-3d");
    }
  };
  const onPointerUp = (event) => {
    dragging = false;
    document.body.classList.remove("is-dragging-3d");
    if (!pointerDownInfo || isBlocked()) {
      pointerDownInfo = null;
      return;
    }
    const distance = Math.hypot(event.clientX - pointerDownInfo.x, event.clientY - pointerDownInfo.y);
    const elapsed = performance.now() - pointerDownInfo.time;
    const wasControl = pointerDownInfo.overControl || isOverControl(event.target);
    pointerDownInfo = null;
    if (distance > 10 || elapsed > 700 || wasControl) return;
    updatePointerNDC(event.clientX, event.clientY);
    raycaster.setFromCamera(pointerNDC, camera);
    if (latestWeights.hero > 0.58) {
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      if (hits.length) scatterShape(hits[0].object.userData.shapeItem);
      else radialScatter(event.clientX, event.clientY);
      performRaycast();
    } else if (latestWeights.archive > 0.65) {
      const hits = raycaster.intersectObjects(cardHitMeshes, false);
      if (hits.length) hooks.onOpenArtwork?.(hits[0].object.userData.cardIndex);
    }
  };
  const onPointerLeave = () => {
    pointerInside = false;
    dragging = false;
    document.body.classList.remove("is-dragging-3d");
    emitHover(null);
  };
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("pointerup", onPointerUp, { passive: true });
  document.documentElement.addEventListener("mouseleave", onPointerLeave);
  const onResize = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setPixelRatio(currentPixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
    applyResponsiveLayout();
  };
  window.addEventListener("resize", onResize);
  const knotDesktop = new THREE.Vector3(2.38, 0.58, 0.25);
  const knotMobile = new THREE.Vector3(0.12, -1.98, 0.62);
  const storyDesktop = new THREE.Vector3(3.15, 0.05, 0);
  const storyMobile = new THREE.Vector3(0, 1.82, -0.8);
  const updateBursts = (dt) => {
    for (let i = bursts.length - 1; i >= 0; i -= 1) {
      const burst = bursts[i];
      burst.life -= dt * 0.88;
      if (burst.life <= 0) {
        scene.remove(burst.points);
        burst.points.geometry.dispose();
        burst.points.material.dispose();
        bursts.splice(i, 1);
        continue;
      }
      const array = burst.points.geometry.attributes.position.array;
      for (let j = 0; j < burst.velocities.length; j += 1) {
        const velocity = burst.velocities[j];
        array[j * 3] += velocity.x * dt;
        array[j * 3 + 1] += velocity.y * dt;
        array[j * 3 + 2] += velocity.z * dt;
        velocity.multiplyScalar(Math.exp(-1.7 * dt));
        velocity.y -= 0.35 * dt;
      }
      burst.points.geometry.attributes.position.needsUpdate = true;
      burst.points.material.opacity = burst.life * 0.95;
    }
    for (let i = ripples.length - 1; i >= 0; i -= 1) {
      const ripple = ripples[i];
      ripple.life -= dt * 1.15;
      if (ripple.life <= 0) {
        scene.remove(ripple.ring);
        ripple.ring.geometry.dispose();
        ripple.ring.material.dispose();
        ripples.splice(i, 1);
        continue;
      }
      const progress = 1 - ripple.life;
      ripple.ring.scale.setScalar(0.5 + progress * 5.5);
      ripple.ring.material.opacity = ripple.life * 0.8;
      ripple.ring.rotation.z += dt * 0.8;
    }
  };
  const updateBlob = (frameData, dt) => {
    const weights = frameData.chapterWeights || [1, 0, 0];
    const storyP = frameData.storyP || 0;
    const mt = motionTime;
    const amplitude = 0.2 + 0.11 * Math.sin(storyP * Math.PI) + weights[1] * 0.06;
    const positionAttribute = blobGeometry.attributes.position;
    const array = positionAttribute.array;
    for (let i = 0; i < array.length; i += 3) {
      const bx = blobBasePositions[i];
      const by = blobBasePositions[i + 1];
      const bz = blobBasePositions[i + 2];
      const nx = bx / 1.48;
      const ny = by / 1.48;
      const nz = bz / 1.48;
      const wave =
        Math.sin(nx * 3.3 + mt * 1.25 + storyP * 3) *
          Math.cos(ny * 3.2 - mt * 0.85 + storyP * 2) *
          Math.sin(nz * 3.5 + mt * 0.7) +
        0.42 * Math.sin(nx * 6.1 - ny * 4.7 + mt * 1.8 + storyP * 6);
      const scale = 1 + wave * amplitude;
      array[i] = bx * scale;
      array[i + 1] = by * scale;
      array[i + 2] = bz * scale;
    }
    positionAttribute.needsUpdate = true;
    blobFrame += 1;
    if (blobFrame % 2 === 0 || dt === 0) blobGeometry.computeVertexNormals();
    storyRig.position.lerpVectors(storyDesktop, storyMobile, mobileBlend);
    storyRig.scale.setScalar(THREE.MathUtils.lerp(1.08, 0.8, mobileBlend));
    storyRig.rotation.y = mt * 0.12 + storyP * 2.4;
    storyRig.rotation.x = Math.sin(mt * 0.2) * 0.1 + storyP * 0.45;
    storyRings.forEach((ring, index) => {
      ring.rotation.x += (0.0025 + index * 0.0004) * (hooks.isMotionPaused?.() ? 0 : 1);
      ring.rotation.y += (0.003 - index * 0.0004) * (hooks.isMotionPaused?.() ? 0 : 1);
      ring.scale.setScalar(1 + Math.sin(storyP * Math.PI * 2 + index * 0.6) * 0.07);
    });
    orbitNodes.forEach((node, index) => {
      tempVector
        .copy(node.userData.direction)
        .applyAxisAngle(Y_AXIS, mt * 0.26 + storyP * 3.8 + index * 0.02)
        .applyAxisAngle(X_AXIS, storyP * 1.5);
      node.position.copy(tempVector).multiplyScalar(node.userData.radius + Math.sin(mt * 1.2 + index) * 0.12);
    });
    tempColor.setRGB(
      paletteCurrent[0].r * weights[0] + paletteCurrent[1].r * weights[1] + paletteCurrent[2].r * weights[2],
      paletteCurrent[0].g * weights[0] + paletteCurrent[1].g * weights[1] + paletteCurrent[2].g * weights[2],
      paletteCurrent[0].b * weights[0] + paletteCurrent[1].b * weights[1] + paletteCurrent[2].b * weights[2]
    );
    blobMaterial.color.lerp(tempColor, 1 - Math.exp(-dt * 5));
    storyGlow.material.color.copy(blobMaterial.color);
  };
  const renderFrame = (dt, frameData) => {
    const clampedDt = Math.min(dt, 0.04);
    const paused = Boolean(hooks.isMotionPaused?.());
    if (!paused) motionTime += clampedDt;
    const mt = motionTime;
    latestWeights = frameData.weights;
    mobileBlend += ((isMobile ? 1 : 0) - mobileBlend) * (1 - Math.exp(-clampedDt * 7));
    pointerSmooth.lerp(pointerTarget, 1 - Math.exp(-clampedDt * 4));
    const colorFactor = 1 - Math.exp(-clampedDt * 5);
    paletteCurrent.forEach((current, index) => current.lerp(paletteTargets[index], colorFactor));
    roleMaterials.forEach(({ material, role }) => material.color.copy(paletteCurrent[role]));
    contactKnotMaterial.color.copy(paletteCurrent[1]);
    contactGlow.material.color.copy(paletteCurrent[1]);
    heroGroup.visible = latestWeights.hero > 0.012;
    storyGroup.visible = latestWeights.story > 0.012;
    archiveGroup.visible = latestWeights.archive > 0.012;
    contactGroup.visible = latestWeights.contact > 0.012;
    heroGroup.position.y = (1 - latestWeights.hero) * -1.2;
    heroGroup.scale.setScalar(0.9 + latestWeights.hero * 0.1);
    storyGroup.position.y = (1 - latestWeights.story) * -1.3;
    storyGroup.scale.setScalar(0.88 + latestWeights.story * 0.12);
    archiveGroup.position.y = (1 - latestWeights.archive) * -1.4;
    archiveGroup.scale.setScalar(0.92 + latestWeights.archive * 0.08);
    contactGroup.position.y = (1 - latestWeights.contact) * -1.3;
    contactGroup.scale.setScalar(0.88 + latestWeights.contact * 0.12);
    if (heroGroup.visible) {
      knotRig.position.lerpVectors(knotDesktop, knotMobile, mobileBlend);
      heroGlow.position.copy(knotRig.position);
      heroGlow.position.z -= 1.8;
      heroGlow.material.color.copy(paletteCurrent[0]);
      spinBoost *= Math.exp(-3.2 * clampedDt);
      knotPulse *= Math.exp(-4 * clampedDt);
      mainHit.hoverAmount += ((hoveredShape === mainHit ? 1 : 0) - mainHit.hoverAmount) * (1 - Math.exp(-clampedDt * 10));
      knotRig.scale.setScalar(
        THREE.MathUtils.lerp(1, 0.87, mobileBlend) * (1 + mainHit.hoverAmount * 0.09 + knotPulse * 0.08)
      );
      knotMesh.rotation.x = mt * 0.31 + spinBoost * 0.22;
      knotMesh.rotation.y = mt * 0.46 + spinBoost * 0.3;
      knotWire.rotation.copy(knotMesh.rotation);
      mainKnotMaterial.emissive.copy(paletteCurrent[0]);
      mainKnotMaterial.emissiveIntensity = 0.025 + mainHit.hoverAmount * 0.2 + knotPulse * 0.12;
      orbitRings.forEach((ring, index) => {
        ring.rotation.z += paused ? 0 : (index % 2 ? -1 : 1) * clampedDt * (0.22 + index * 0.08);
      });
      targetDragRotY *= Math.exp(-0.12 * clampedDt);
      dragRotX += (targetDragRotX - dragRotX) * (1 - Math.exp(-clampedDt * 8));
      dragRotY += (targetDragRotY - dragRotY) * (1 - Math.exp(-clampedDt * 8));
      heroCluster.rotation.y = dragRotY + Math.sin(mt * 0.18) * 0.1 + pointerSmooth.x * 0.055;
      heroCluster.rotation.x = dragRotX - pointerSmooth.y * 0.04;
      let localPointer = null;
      if (pointerInside && latestWeights.hero > 0.5) {
        raycaster.setFromCamera(pointerNDC, camera);
        const ray = raycaster.ray;
        const t = (0 - ray.origin.z) / ray.direction.z;
        if (t > 0) localPointer = heroCluster.worldToLocal(ray.origin.clone().addScaledVector(ray.direction, t));
      }
      floatingShapes.forEach((item) => {
        item.hoverAmount += ((hoveredShape === item ? 1 : 0) - item.hoverAmount) * (1 - Math.exp(-clampedDt * 11));
        tempVector2.lerpVectors(item.desktop, item.mobile, mobileBlend);
        tempVector2.x += Math.sin(mt * item.speed + item.phase) * 0.13;
        tempVector2.y += Math.cos(mt * item.speed * 1.2 + item.phase) * 0.17;
        tempVector2.z += Math.sin(mt * 0.7 + item.phase) * 0.12;
        if (localPointer) {
          const dx = item.mesh.position.x - localPointer.x;
          const dy = item.mesh.position.y - localPointer.y;
          const distance = Math.hypot(dx, dy);
          const radius = 2.25;
          if (distance < radius && distance > 0.001) {
            const force = (1 - distance / radius) ** 2 * 18 * clampedDt;
            item.velocity.x += (dx / distance) * force;
            item.velocity.y += (dy / distance) * force;
            item.velocity.z += force * 0.25;
          }
        }
        item.velocity.addScaledVector(item.offset, -5.4 * clampedDt);
        item.velocity.multiplyScalar(Math.exp(-3.3 * clampedDt));
        item.offset.addScaledVector(item.velocity, clampedDt);
        item.mesh.position.copy(tempVector2).add(item.offset);
        if (!paused) {
          item.mesh.rotation.x += item.rotX * clampedDt * 8;
          item.mesh.rotation.y += item.rotY * clampedDt * 8;
        }
        item.mesh.scale.setScalar(item.baseScale * (1 + item.hoverAmount * 0.28));
        item.material.emissive.copy(paletteCurrent[item.role]);
        item.material.emissiveIntensity = 0.02 + item.hoverAmount * 0.22;
      });
      dust.rotation.y = mt * 0.014;
    }
    if (storyGroup.visible) updateBlob(frameData, clampedDt);
    if (archiveGroup.visible) {
      const targetArchiveFloat = frameData.archiveFloatTarget || 0;
      if (!archiveInitialized) {
        archiveFloat = targetArchiveFloat;
        archiveInitialized = true;
      } else {
        archiveFloat += (targetArchiveFloat - archiveFloat) * (1 - Math.exp(-clampedDt * 8.5));
      }
      helixRotator.rotation.y = -archiveFloat * ANGLE_STEP;
      helixRotator.position.y = archiveFloat * Y_SPACING;
      helixRotator.rotation.z = Math.sin(mt * 0.25) * 0.012;
      cardGroups.forEach((card, index) => {
        const angle = index * ANGLE_STEP;
        const rel = index - archiveFloat;
        card.position.set(
          Math.sin(angle) * helixRadius,
          -index * Y_SPACING + Math.sin(mt * 1.05 + index * 1.7) * 0.035,
          Math.cos(angle) * helixRadius
        );
        card.rotation.y = angle;
        card.rotation.z = Math.sin(index * 1.7) * 0.018;
        card.userData.hoverAmount +=
          ((hoveredCardIndex === index ? 1 : 0) - card.userData.hoverAmount) * (1 - Math.exp(-clampedDt * 10));
        const focusScale = 1 + Math.exp(-rel * rel * 0.8) * 0.025 + card.userData.hoverAmount * 0.075;
        card.scale.setScalar(card.userData.baseScale * focusScale);
        card.userData.glow.material.opacity = 0.06 + Math.exp(-rel * rel * 0.8) * 0.14 + card.userData.hoverAmount * 0.16;
      });
    }
    if (contactGroup.visible) {
      contactKnot.rotation.x = mt * 0.22;
      contactKnot.rotation.y = mt * 0.33;
      contactRings.forEach((ring, index) => {
        ring.rotation.z = mt * (0.15 + index * 0.05) * (index % 2 ? -1 : 1);
        ring.rotation.x += paused ? 0 : clampedDt * 0.08;
      });
      contactPulse = Math.max(0, contactPulse - clampedDt * 1.25);
      contactBubbles.forEach((bubble) => {
        bubble.position.lerpVectors(bubble.userData.desktop, bubble.userData.mobile, mobileBlend);
        bubble.position.y += Math.sin(mt * 0.85 + bubble.userData.phase) * 0.22 + Math.sin(contactPulse * Math.PI) * 0.65;
        bubble.position.x += Math.cos(mt * 0.6 + bubble.userData.phase) * 0.12;
        bubble.scale.setScalar(bubble.userData.baseScale * (1 + contactPulse * 0.22));
      });
      contactParticles.rotation.y = mt * 0.035;
    }
    updateBursts(clampedDt);
    raycastFrame += 1;
    if (raycastFrame % (isSoftware ? 4 : 2) === 0 || (hoveredShape && pointerInside)) performRaycast();
    const cameraZ =
      latestWeights.hero * (isMobile ? 13.2 : 11.8) +
      latestWeights.story * (isMobile ? 13.0 : 12.0) +
      latestWeights.archive * (isMobile ? 10.8 : 12.4) +
      latestWeights.contact * (isMobile ? 12.8 : 12.5);
    camera.position.x = pointerSmooth.x * (isMobile ? 0.12 : 0.36);
    camera.position.y = pointerSmooth.y * (isMobile ? 0.08 : 0.26);
    camera.position.z += (cameraZ - camera.position.z) * (1 - Math.exp(-clampedDt * 6));
    camera.lookAt(0, 0, 0);
    scene.updateMatrixWorld();
    renderer.render(scene, camera);
    if (window.__norbTimings && !window.__norbTimings.firstWorldRenderEnd) {
      window.__norbTimings.firstWorldRenderEnd = performance.now();
    }
    return archiveFloat;
  };
  storyGroup.visible = false;
  archiveGroup.visible = false;
  contactGroup.visible = false;
  return {
    renderFrame,
    isSoftware,
    prepare() {
      camera.position.set(pointerSmooth.x * (isMobile ? 0.12 : 0.36), pointerSmooth.y * (isMobile ? 0.08 : 0.26), isMobile ? 13.2 : 11.8);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      heroGroup.visible = true;
      storyGroup.visible = false;
      archiveGroup.visible = false;
      contactGroup.visible = false;
      const heroFrame = {
        weights: { hero: 1, story: 0, archive: 0, contact: 0 },
        storyP: 0,
        archiveFloatTarget: 0,
        chapterWeights: [1, 0, 0]
      };
      const drawWarmFrame = () => {
        renderFrame(0.016, heroFrame);
        return true;
      };
      if (typeof renderer.compileAsync === "function") {
        return renderer.compileAsync(heroGroup, camera, scene).then(drawWarmFrame).catch(drawWarmFrame);
      }
      return Promise.resolve(drawWarmFrame());
    },
    warmSection(name) {
      const group =
        name === "story" ? storyGroup : name === "archive" ? archiveGroup : name === "contact" ? contactGroup : null;
      if (!group || typeof renderer.compileAsync !== "function") return Promise.resolve(false);
      return renderer.compileAsync(group, camera, scene)
        .then(() => true)
        .catch(() => false);
    },
    setPalette(index) {
      activePalette = ((index % PALETTES.length) + PALETTES.length) % PALETTES.length;
      PALETTES[activePalette].colors.forEach((hex, roleIndex) => paletteTargets[roleIndex].set(hex));
      coralLight.color.set(PALETTES[activePalette].colors[0]);
      limeLight.color.set(PALETTES[activePalette].colors[2]);
      return PALETTES[activePalette].name;
    },
    pulseContact() {
      contactPulse = 1;
    },
    celebrateContact() {
      contactPulse = 1.8;
      spawnBurst(new THREE.Vector3(0.5, 0.4, 4), paletteCurrent[0], 90, 5.5);
      spawnBurst(new THREE.Vector3(-0.4, 0.8, 4), paletteCurrent[2], 90, 5.5);
      spawnBurst(new THREE.Vector3(0, -0.2, 4), paletteCurrent[1], 90, 5.5);
    },
    getArtCanvas(index) {
      return artCanvases[((index % artCanvases.length) + artCanvases.length) % artCanvases.length];
    },
    getStats() {
      return {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        pixelRatio: +currentPixelRatio.toFixed(2),
        isSoftware
      };
    },
    getLandmarks() {
      const projectObject = (object) => {
        const point = object.getWorldPosition(new THREE.Vector3()).project(camera);
        return {
          x: (point.x * 0.5 + 0.5) * window.innerWidth,
          y: (-point.y * 0.5 + 0.5) * window.innerHeight,
          depth: point.z
        };
      };
      return {
        heroKnot: projectObject(knotRig),
        storyBlob: projectObject(storyRig),
        helixCurrent: projectObject(cardGroups[clamp(Math.round(archiveFloat), 0, cardGroups.length - 1)]),
        contactKnot: projectObject(contactKnot)
      };
    }
  };
}
