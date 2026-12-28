import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ARENA_HALF, ARENA_SIZE } from './queue-engine.js';

const COLORS = {
  background: 0x0a131d,
  mint: 0x5ce6c5,
  cyan: 0x58c7ff,
  amber: 0xffaa4c,
  coral: 0xff6678,
};

function roundedRectPath(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function createFloorTexture(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 1536;
  const ctx = canvas.getContext('2d');
  const cell = canvas.width / ARENA_SIZE;

  for (let z = 0; z < ARENA_SIZE; z += 1) {
    for (let x = 0; x < ARENA_SIZE; x += 1) {
      ctx.fillStyle = (x + z) % 2 === 0 ? '#142433' : '#172837';
      ctx.fillRect(x * cell, z * cell, cell, cell);
    }
  }

  for (let i = 0; i <= ARENA_SIZE * 2; i += 1) {
    const position = (i * cell) / 2;
    ctx.beginPath();
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(116, 186, 205, 0.27)' : 'rgba(116, 186, 205, 0.08)';
    ctx.lineWidth = i % 2 === 0 ? 2 : 1;
    ctx.moveTo(position, 0);
    ctx.lineTo(position, canvas.height);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, position);
    ctx.lineTo(canvas.width, position);
    ctx.stroke();
  }

  for (let i = 0; i <= ARENA_SIZE; i += 3) {
    const position = i * cell;
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(118, 220, 207, 0.24)';
    ctx.lineWidth = 3;
    ctx.moveTo(position, 0);
    ctx.lineTo(position, canvas.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, position);
    ctx.lineTo(canvas.width, position);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(92, 230, 197, 0.62)';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  ctx.fillStyle = 'rgba(178, 222, 231, 0.48)';
  ctx.font = '600 25px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = -4; i <= 4; i += 2) {
    const px = ((i + ARENA_HALF) / ARENA_SIZE) * canvas.width;
    ctx.fillText(String(i), px, 24);
    ctx.fillText(String(i), 24, px);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function createTextSprite(text, options = {}) {
  const {
    width = 256,
    height = 96,
    background = 'rgba(12, 24, 35, 0.86)',
    border = 'rgba(92, 230, 197, 0.55)',
    color = '#d9f7f1',
    fontSize = 40,
    scale = [1.35, 0.5],
  } = options;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  roundedRectPath(ctx, 4, 4, width - 8, height - 8, Math.min(28, height / 3));
  ctx.fillStyle = background;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = border;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, height / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(scale[0], scale[1], 1);
  return sprite;
}

function createStepBadge(index, isOutOfBounds) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  ctx.arc(64, 64, 55, 0, Math.PI * 2);
  ctx.fillStyle = isOutOfBounds ? '#3b1923' : '#102b32';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = isOutOfBounds ? '#ff6678' : '#5ce6c5';
  ctx.stroke();
  ctx.fillStyle = '#f2fffc';
  ctx.font = '700 54px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(index + 1), 64, 67);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(0.46, 0.46, 1);
  return sprite;
}

function createLine(points, color, dashed = true, opacity = 0.9) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = dashed
    ? new THREE.LineDashedMaterial({
      color,
      dashSize: 0.24,
      gapSize: 0.14,
      transparent: true,
      opacity,
      depthWrite: false,
    })
    : new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const line = new THREE.Line(geometry, material);
  if (dashed) line.computeLineDistances();
  return line;
}

function buildRobot() {
  const robotRoot = new THREE.Group();
  robotRoot.name = 'programmable-robot';
  const hopGroup = new THREE.Group();
  robotRoot.add(hopGroup);

  const bodyPaint = new THREE.MeshStandardMaterial({ color: 0xdce8ed, roughness: 0.34, metalness: 0.28 });
  const tealPaint = new THREE.MeshStandardMaterial({ color: 0x2db9ad, roughness: 0.32, metalness: 0.38 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1c2b39, roughness: 0.38, metalness: 0.62 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0e161f, roughness: 0.84, metalness: 0.12 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x071522, roughness: 0.18, metalness: 0.55 });
  const eyeGlow = new THREE.MeshStandardMaterial({
    color: 0x8ffff0,
    emissive: 0x43e8d0,
    emissiveIntensity: 2.1,
    roughness: 0.2,
  });
  const noseMaterial = new THREE.MeshStandardMaterial({
    color: 0xffa63f,
    emissive: 0xff6500,
    emissiveIntensity: 0.62,
    roughness: 0.25,
    metalness: 0.2,
  });

  const addMesh = (geometry, material, position, parent = hopGroup) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  addMesh(new RoundedBoxGeometry(1.06, 0.32, 1.18, 4, 0.09), darkMetal, [0, 0.4, 0]);
  addMesh(new RoundedBoxGeometry(0.88, 0.42, 0.94, 4, 0.11), bodyPaint, [0, 0.76, -0.02]);

  for (const side of [-1, 1]) {
    addMesh(new RoundedBoxGeometry(0.2, 0.42, 1.2, 3, 0.06), rubber, [side * 0.57, 0.3, 0]);
    addMesh(new RoundedBoxGeometry(0.06, 0.25, 0.74, 3, 0.025), tealPaint, [side * 0.45, 0.76, -0.02]);
  }

  const wheels = [];
  const wheelGeometry = new THREE.CylinderGeometry(0.17, 0.17, 0.23, 24);
  wheelGeometry.rotateZ(Math.PI / 2);
  const hubGeometry = new THREE.CylinderGeometry(0.075, 0.075, 0.245, 20);
  hubGeometry.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    for (const z of [-0.39, 0, 0.39]) {
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(side * 0.58, 0.29, z);
      const tire = new THREE.Mesh(wheelGeometry, rubber);
      tire.castShadow = true;
      const hub = new THREE.Mesh(hubGeometry, tealPaint);
      wheelGroup.add(tire, hub);
      hopGroup.add(wheelGroup);
      wheels.push(wheelGroup);
    }
  }

  addMesh(new RoundedBoxGeometry(0.66, 0.24, 0.07, 3, 0.025), glass, [0, 0.78, 0.455]);
  for (const x of [-0.17, 0.17]) {
    const eye = addMesh(new THREE.SphereGeometry(0.058, 20, 14), eyeGlow, [x, 0.79, 0.49]);
    eye.scale.set(1.2, 0.82, 0.55);
  }

  addMesh(new RoundedBoxGeometry(0.78, 0.1, 0.12, 2, 0.03), darkMetal, [0, 0.31, 0.58]);
  const stripeMaterial = new THREE.MeshStandardMaterial({ color: 0xffa63f, emissive: 0x8c3b00, emissiveIntensity: 0.2 });
  for (const x of [-0.25, -0.08, 0.08, 0.25]) {
    const stripe = addMesh(new THREE.BoxGeometry(0.08, 0.06, 0.012), stripeMaterial, [x, 0.31, 0.646]);
    stripe.rotation.z = -0.25;
  }

  addMesh(new THREE.CylinderGeometry(0.26, 0.3, 0.14, 32), darkMetal, [0, 1.04, -0.04]);
  addMesh(new THREE.CylinderGeometry(0.2, 0.23, 0.13, 32), tealPaint, [0, 1.15, -0.04]);
  const lens = addMesh(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 24), eyeGlow, [0, 1.15, 0.17]);
  lens.rotation.x = Math.PI / 2;

  addMesh(new THREE.CylinderGeometry(0.016, 0.022, 0.42, 10), darkMetal, [-0.25, 1.25, -0.3]);
  addMesh(new THREE.SphereGeometry(0.048, 16, 12), eyeGlow, [-0.25, 1.47, -0.3]);

  addMesh(new THREE.BoxGeometry(0.36, 0.06, 0.04), eyeGlow, [0, 0.65, -0.5]);

  const noseGeometry = new THREE.ConeGeometry(0.18, 0.44, 32);
  noseGeometry.rotateX(Math.PI / 2);
  const noseCone = addMesh(noseGeometry, noseMaterial, [0, 0.57, 0.79]);
  noseCone.name = 'forward-nose-marker';

  const collar = addMesh(new THREE.TorusGeometry(0.185, 0.03, 12, 32), darkMetal, [0, 0.57, 0.58]);
  collar.name = 'nose-collar';
  const noseTip = addMesh(new THREE.SphereGeometry(0.048, 16, 12), noseMaterial, [0, 0.57, 1.015]);

  const markerLight = new THREE.PointLight(0xff9d3f, 0.65, 2.4, 2);
  markerLight.position.set(0, 0.72, 1.05);
  hopGroup.add(markerLight);

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shadowCtx = shadowCanvas.getContext('2d');
  const gradient = shadowCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  gradient.addColorStop(0.65, 'rgba(0, 0, 0, 0.25)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  shadowCtx.fillStyle = gradient;
  shadowCtx.fillRect(0, 0, 128, 128);
  const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
  const blobShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.95, 2.15),
    new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, opacity: 0.85 }),
  );
  blobShadow.rotation.x = -Math.PI / 2;
  blobShadow.position.y = 0.018;
  robotRoot.add(blobShadow);

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: COLORS.mint,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const selectionRing = new THREE.Mesh(new THREE.RingGeometry(0.88, 0.94, 64), ringMaterial);
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.025;
  robotRoot.add(selectionRing);

  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 0.2);
  arrowShape.lineTo(-0.2, -0.08);
  arrowShape.lineTo(-0.09, -0.08);
  arrowShape.lineTo(0, 0.04);
  arrowShape.lineTo(0.09, -0.08);
  arrowShape.lineTo(0.2, -0.08);
  arrowShape.closePath();
  const arrowGeometry = new THREE.ShapeGeometry(arrowShape);
  arrowGeometry.rotateX(Math.PI / 2);
  const floorArrow = new THREE.Mesh(
    arrowGeometry,
    new THREE.MeshBasicMaterial({ color: COLORS.amber, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false }),
  );
  floorArrow.position.set(0, 0.032, 1.26);
  robotRoot.add(floorArrow);

  return {
    robotRoot,
    hopGroup,
    wheels,
    noseCone,
    noseTip,
    noseMaterial,
    selectionRing,
    ringMaterial,
    blobShadow,
  };
}

function buildArena(scene, renderer) {
  const arenaGroup = new THREE.Group();
  arenaGroup.name = 'walled-grid-arena';
  scene.add(arenaGroup);

  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(110, 110),
    new THREE.MeshStandardMaterial({ color: 0x0b1520, roughness: 0.96, metalness: 0.05 }),
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.receiveShadow = true;
  outerGround.position.y = -0.31;
  scene.add(outerGround);

  const outerGrid = new THREE.GridHelper(90, 45, 0x1d3a4b, 0x132a38);
  outerGrid.position.y = -0.3;
  outerGrid.material.transparent = true;
  outerGrid.material.opacity = 0.32;
  scene.add(outerGrid);

  const plinth = new THREE.Mesh(
    new RoundedBoxGeometry(ARENA_SIZE + 0.85, 0.3, ARENA_SIZE + 0.85, 4, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x132332, roughness: 0.48, metalness: 0.58 }),
  );
  plinth.position.y = -0.16;
  plinth.receiveShadow = true;
  arenaGroup.add(plinth);

  const floorTexture = createFloorTexture(renderer);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA_SIZE, ARENA_SIZE),
    new THREE.MeshStandardMaterial({ map: floorTexture, roughness: 0.78, metalness: 0.12 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.002;
  floor.receiveShadow = true;
  floor.name = 'arena-floor';
  arenaGroup.add(floor);

  const gridHelper = new THREE.GridHelper(ARENA_SIZE, ARENA_SIZE, 0x68b9c2, 0x3b7082);
  gridHelper.position.y = 0.011;
  gridHelper.material.transparent = true;
  gridHelper.material.opacity = 0.2;
  gridHelper.material.depthWrite = false;
  gridHelper.name = 'arena-grid';
  arenaGroup.add(gridHelper);

  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0x2c879c,
    roughness: 0.24,
    metalness: 0.25,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const railMaterial = new THREE.MeshStandardMaterial({
    color: 0x4eb9c1,
    emissive: 0x164d55,
    emissiveIntensity: 0.55,
    roughness: 0.3,
    metalness: 0.62,
  });
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0x234354, roughness: 0.36, metalness: 0.68 });
  const postCapMaterial = new THREE.MeshBasicMaterial({ color: 0x73ead4 });

  const wallOffset = ARENA_HALF + 0.08;
  const wallLength = ARENA_SIZE + 0.32;
  for (const side of [-1, 1]) {
    const horizontalWall = new THREE.Mesh(new THREE.BoxGeometry(wallLength, 0.56, 0.12), wallMaterial);
    horizontalWall.position.set(0, 0.28, side * wallOffset);
    horizontalWall.name = 'arena-wall';
    arenaGroup.add(horizontalWall);

    const horizontalRail = new THREE.Mesh(new THREE.BoxGeometry(wallLength + 0.12, 0.065, 0.16), railMaterial);
    horizontalRail.position.set(0, 0.585, side * wallOffset);
    horizontalRail.castShadow = true;
    arenaGroup.add(horizontalRail);

    const verticalWall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.56, wallLength), wallMaterial);
    verticalWall.position.set(side * wallOffset, 0.28, 0);
    verticalWall.name = 'arena-wall';
    arenaGroup.add(verticalWall);

    const verticalRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.065, wallLength + 0.12), railMaterial);
    verticalRail.position.set(side * wallOffset, 0.585, 0);
    verticalRail.castShadow = true;
    arenaGroup.add(verticalRail);
  }

  for (let coordinate = -ARENA_HALF; coordinate <= ARENA_HALF; coordinate += 3) {
    for (const side of [-1, 1]) {
      for (const position of [
        [coordinate, 0.34, side * wallOffset],
        [side * wallOffset, 0.34, coordinate],
      ]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.68, 0.13), postMaterial);
        post.position.set(position[0], position[1], position[2]);
        post.castShadow = true;
        arenaGroup.add(post);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.025, 0.085), postCapMaterial);
        cap.position.set(position[0], 0.69, position[2]);
        arenaGroup.add(cap);
      }
    }
  }

  const originRing = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.48, 48),
    new THREE.MeshBasicMaterial({ color: 0x7aa9b7, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }),
  );
  originRing.rotation.x = -Math.PI / 2;
  originRing.position.y = 0.018;
  arenaGroup.add(originRing);

  const labels = [
    ['+Z · 0°', [0, 0.98, ARENA_HALF + 0.55]],
    ['−Z', [0, 0.98, -ARENA_HALF - 0.55]],
    ['+X · 90°', [ARENA_HALF + 0.65, 0.98, 0]],
    ['−X', [-ARENA_HALF - 0.65, 0.98, 0]],
  ];
  for (const [text, position] of labels) {
    const sprite = createTextSprite(text, {
      background: 'rgba(10, 24, 34, 0.78)',
      border: 'rgba(96, 186, 202, 0.35)',
      color: '#9ccbd3',
      fontSize: 32,
      scale: [1.5, 0.5],
    });
    sprite.position.set(...position);
    arenaGroup.add(sprite);
  }

  return { arenaGroup, floor };
}

export function createStudioScene(container, canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
  } catch (error) {
    return createFallbackScene(container, canvas, error);
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.background);
  scene.fog = new THREE.FogExp2(COLORS.background, 0.018);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 160);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.minDistance = 6.5;
  controls.maxDistance = 38;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = Math.PI * 0.465;
  controls.screenSpacePanning = false;

  const hemisphere = new THREE.HemisphereLight(0xc8eeff, 0x172433, 1.75);
  scene.add(hemisphere);

  const keyLight = new THREE.DirectionalLight(0xfff3df, 2.8);
  keyLight.position.set(8, 16, 10);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -10;
  keyLight.shadow.camera.right = 10;
  keyLight.shadow.camera.top = 10;
  keyLight.shadow.camera.bottom = -10;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 42;
  keyLight.shadow.bias = -0.00035;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x5ee8d2, 1.35);
  rimLight.position.set(-9, 8, -7);
  scene.add(rimLight);

  const fillLight = new THREE.PointLight(0x4cb8ff, 18, 28, 2);
  fillLight.position.set(-6, 5, 7);
  scene.add(fillLight);

  const arena = buildArena(scene, renderer);
  const robot = buildRobot();
  scene.add(robot.robotRoot);

  const previewGroup = new THREE.Group();
  previewGroup.name = 'queue-trajectory-preview';
  scene.add(previewGroup);

  const defaultCameraPosition = new THREE.Vector3(10.8, 11.6, 13.4);
  const defaultTarget = new THREE.Vector3(0, 0.25, 0);
  let isTopView = false;

  function resetCamera() {
    isTopView = false;
    camera.position.copy(defaultCameraPosition);
    controls.target.copy(defaultTarget);
    controls.update();
  }

  function setTopView(enabled) {
    isTopView = enabled;
    if (isTopView) {
      camera.position.set(0, 21.5, 0.02);
      controls.target.set(0, 0, 0);
    } else {
      resetCamera();
      return;
    }
    controls.update();
  }

  resetCamera();

  function resize() {
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  function clearPreview() {
    while (previewGroup.children.length > 0) {
      const child = previewGroup.children[0];
      previewGroup.remove(child);
      child.traverse((object) => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) {
            if (material.map) material.map.dispose();
            material.dispose();
          }
        }
      });
    }
  }

  function updatePreview(preview) {
    clearPreview();
    preview.forEach((entry, index) => {
      if (!entry.plan) return;
      const { instruction } = entry;
      const color = !entry.inBounds ? COLORS.coral : instruction.type === 'turn'
        ? COLORS.amber
        : instruction.type === 'jump'
          ? COLORS.cyan
          : COLORS.mint;

      if (instruction.type === 'turn') {
        const points = [];
        const radius = 1.12;
        for (let step = 0; step <= 28; step += 1) {
          const t = step / 28;
          const heading = entry.start.heading + instruction.degrees * t;
          const radians = (heading * Math.PI) / 180;
          points.push(new THREE.Vector3(
            entry.start.x + Math.sin(radians) * radius,
            0.055,
            entry.start.z + Math.cos(radians) * radius,
          ));
        }
        previewGroup.add(createLine(points, color, true, 0.82));
      } else {
        const floorPoints = entry.plan.samples.map((sample) => new THREE.Vector3(sample.x, 0.045, sample.z));
        previewGroup.add(createLine(floorPoints, color, true, entry.inBounds ? 0.72 : 0.9));

        if (instruction.type === 'jump') {
          const arcPoints = entry.plan.samples.map((sample) => {
            const y = 0.07 + 4 * entry.plan.arcHeight * sample.t * (1 - sample.t);
            return new THREE.Vector3(sample.x, y, sample.z);
          });
          previewGroup.add(createLine(arcPoints, color, true, 0.92));
        }
      }

      const endpoint = new THREE.Mesh(
        new THREE.RingGeometry(0.13, 0.2, 28),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      endpoint.rotation.x = -Math.PI / 2;
      endpoint.position.set(entry.end.x, 0.052, entry.end.z);
      previewGroup.add(endpoint);

      if (instruction.type !== 'turn') {
        const badge = createStepBadge(index, !entry.inBounds);
        const offsetX = instruction.type === 'jump' ? 0.28 : 0;
        badge.position.set(entry.end.x + offsetX, 0.3, entry.end.z);
        previewGroup.add(badge);
      }
    });
  }

  function updateRobot(pose, height = 0, pitch = 0, wheelAngle = 0) {
    renderer.shadowMap.needsUpdate = true;
    robot.robotRoot.position.set(pose.x, 0, pose.z);
    robot.robotRoot.rotation.y = (pose.heading * Math.PI) / 180;
    robot.hopGroup.position.y = height;
    robot.hopGroup.rotation.x = pitch;
    robot.blobShadow.scale.setScalar(Math.max(0.62, 1 - height * 0.13));
    robot.blobShadow.material.opacity = Math.max(0.28, 0.85 - height * 0.2);
    for (const wheel of robot.wheels) {
      wheel.rotation.x = wheelAngle;
    }
  }

  function render(timeSeconds = 0) {
    robot.ringMaterial.opacity = 0.34 + Math.sin(timeSeconds * 2.4) * 0.1;
    robot.noseMaterial.emissiveIntensity = 0.58 + Math.sin(timeSeconds * 3.2) * 0.12;
    controls.update();
    renderer.render(scene, camera);
  }

  return {
    isFallback: false,
    renderer,
    scene,
    camera,
    controls,
    robot,
    arena,
    updateRobot,
    updatePreview,
    render,
    resize,
    resetCamera,
    setTopView,
    get isTopView() {
      return isTopView;
    },
    dispose() {
      resizeObserver.disconnect();
      controls.dispose();
      clearPreview();
      renderer.dispose();
    },
  };
}

function createFallbackScene(container, canvas, error) {
  const context2d = canvas.getContext('2d');
  let currentPose = { x: 0, z: 0, heading: 0 };
  let currentPreview = [];

  function draw() {
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context2d?.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (!context2d) return;
    context2d.fillStyle = '#0a131d';
    context2d.fillRect(0, 0, width, height);
    const size = Math.min(width, height) * 0.78;
    const scale = size / ARENA_SIZE;
    const cx = width / 2;
    const cy = height / 2;
    context2d.strokeStyle = '#31586d';
    context2d.lineWidth = 1;
    for (let i = 0; i <= ARENA_SIZE; i += 1) {
      const p = -size / 2 + i * scale;
      context2d.beginPath();
      context2d.moveTo(cx + p, cy - size / 2);
      context2d.lineTo(cx + p, cy + size / 2);
      context2d.stroke();
      context2d.beginPath();
      context2d.moveTo(cx - size / 2, cy + p);
      context2d.lineTo(cx + size / 2, cy + p);
      context2d.stroke();
    }
    context2d.strokeStyle = '#5ce6c5';
    context2d.lineWidth = 3;
    context2d.strokeRect(cx - size / 2, cy - size / 2, size, size);

    for (const entry of currentPreview) {
      context2d.strokeStyle = entry.inBounds ? '#5ce6c5' : '#ff6678';
      context2d.setLineDash([6, 5]);
      context2d.beginPath();
      context2d.moveTo(cx + entry.start.x * scale, cy + entry.start.z * scale);
      context2d.lineTo(cx + entry.end.x * scale, cy + entry.end.z * scale);
      context2d.stroke();
    }
    context2d.setLineDash([]);

    const rx = cx + currentPose.x * scale;
    const ry = cy + currentPose.z * scale;
    context2d.fillStyle = '#2db9ad';
    context2d.beginPath();
    context2d.arc(rx, ry, 15, 0, Math.PI * 2);
    context2d.fill();
    const radians = (currentPose.heading * Math.PI) / 180;
    context2d.strokeStyle = '#ffaa4c';
    context2d.lineWidth = 5;
    context2d.beginPath();
    context2d.moveTo(rx, ry);
    context2d.lineTo(rx + Math.sin(radians) * 30, ry + Math.cos(radians) * 30);
    context2d.stroke();
  }

  const observer = new ResizeObserver(draw);
  observer.observe(container);
  draw();

  return {
    isFallback: true,
    error,
    robot: { robotRoot: { position: { x: 0, y: 0, z: 0 } } },
    updateRobot(pose) {
      currentPose = { ...pose };
      this.robot.robotRoot.position.x = pose.x;
      this.robot.robotRoot.position.z = pose.z;
    },
    updatePreview(preview) {
      currentPreview = preview;
      draw();
    },
    render() {
      draw();
    },
    resize: draw,
    resetCamera() {},
    setTopView() {},
    isTopView: false,
    dispose() {
      observer.disconnect();
    },
  };
}
