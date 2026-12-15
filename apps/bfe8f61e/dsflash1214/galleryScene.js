import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  ELEMENT_ORDER,
  ELEMENT_SPECS,
  ROOM,
} from './layoutStore.js';

const ACCENT_COLOR = 0xd05f3d;

export const CAMERA_BOOKMARKS = Object.freeze({
  overview: Object.freeze({
    id: 'overview',
    label: 'Overview',
    position: Object.freeze({ x: 12.66, y: 16.29, z: 15.09 }),
    target: Object.freeze({ x: 0, y: 0.9, z: -0.3 }),
    fov: 38,
  }),
  person: Object.freeze({
    id: 'person',
    label: 'Person',
    position: Object.freeze({ x: 4.25, y: 1.62, z: 3.45 }),
    target: Object.freeze({ x: -0.8, y: 1.32, z: -1.22 }),
    fov: 55,
  }),
});

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (1664525 * value + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function roundedRectPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawSpacedText(ctx, text, x, y, spacing) {
  let cursor = x;
  for (const character of text) {
    ctx.fillText(character, cursor, y);
    cursor += ctx.measureText(character).width + spacing;
  }
  return cursor;
}

function makeTextureFromCanvas(canvas, renderer, { srgb = true, repeat = null } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) {
    texture.colorSpace = THREE.SRGBColorSpace;
  }
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  }
  texture.needsUpdate = true;
  return texture;
}

function createFloorTexture(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 828;
  const ctx = canvas.getContext('2d');
  const random = seededRandom(8421);

  ctx.fillStyle = '#d7d0c4';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const clouds = [
    'rgba(247, 242, 233, 0.18)',
    'rgba(171, 160, 144, 0.10)',
    'rgba(203, 183, 154, 0.08)',
    'rgba(122, 115, 104, 0.055)',
  ];
  for (let index = 0; index < 28; index += 1) {
    ctx.fillStyle = clouds[index % clouds.length];
    ctx.beginPath();
    ctx.ellipse(
      random() * canvas.width,
      random() * canvas.height,
      90 + random() * 250,
      70 + random() * 190,
      random() * Math.PI,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  const chips = ['#8f8677', '#b6ac9c', '#ece6db', '#c7aa86', '#f4f0e8', '#a49a8b', '#d0bda2'];
  for (let index = 0; index < 2300; index += 1) {
    const radius = 0.7 + random() ** 2 * 3.8;
    ctx.globalAlpha = 0.18 + random() * 0.34;
    ctx.fillStyle = chips[Math.floor(random() * chips.length)];
    ctx.beginPath();
    if (random() > 0.42) {
      ctx.ellipse(
        random() * canvas.width,
        random() * canvas.height,
        radius * (0.7 + random() * 0.7),
        radius * 0.55,
        random() * Math.PI,
        0,
        Math.PI * 2,
      );
    } else {
      ctx.arc(random() * canvas.width, random() * canvas.height, radius, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = 'rgba(74, 67, 56, 0.16)';
  ctx.lineWidth = 1.5;
  for (let meter = -5; meter <= 5; meter += 1) {
    const x = ((meter + ROOM.width / 2) / ROOM.width) * canvas.width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let meter = -4; meter <= 4; meter += 1) {
    const y = ((meter + ROOM.depth / 2) / ROOM.depth) * canvas.height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(255, 251, 243, 0.32)';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  return makeTextureFromCanvas(canvas, renderer);
}

function createPlasterTexture(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  const random = seededRandom(2193);

  ctx.fillStyle = '#e7e1d7';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < 560; index += 1) {
    const light = random() > 0.48;
    ctx.fillStyle = light
      ? `rgba(255, 250, 241, ${0.015 + random() * 0.03})`
      : `rgba(109, 99, 85, ${0.012 + random() * 0.025})`;
    ctx.beginPath();
    ctx.arc(
      random() * canvas.width,
      random() * canvas.height,
      1.5 + random() * 14,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  return makeTextureFromCanvas(canvas, renderer, { repeat: [2.4, 1.3] });
}

function createFabricBumpTexture(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const random = seededRandom(773);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < 2500; index += 1) {
    const shade = Math.floor(92 + random() * 72);
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.28)`;
    const size = random() > 0.8 ? 3 : 2;
    ctx.fillRect(random() * canvas.width, random() * canvas.height, size, size);
  }
  for (let y = 0; y < canvas.height; y += 5) {
    ctx.fillStyle = 'rgba(52, 52, 52, 0.11)';
    ctx.fillRect(0, y, canvas.width, 1);
  }

  return makeTextureFromCanvas(canvas, renderer, { srgb: false, repeat: [9, 9] });
}

function createWoodTexture(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const random = seededRandom(4459);

  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, '#b98f62');
  gradient.addColorStop(0.52, '#aa7d50');
  gradient.addColorStop(1, '#c19869');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let index = 0; index < 46; index += 1) {
    const baseY = random() * canvas.height;
    const amplitude = 1.2 + random() * 5.2;
    const frequency = 0.012 + random() * 0.026;
    const phase = random() * Math.PI * 2;
    const dark = random() > 0.44;
    ctx.strokeStyle = dark
      ? `rgba(63, 38, 20, ${0.045 + random() * 0.1})`
      : `rgba(246, 216, 174, ${0.04 + random() * 0.09})`;
    ctx.lineWidth = 0.5 + random() * 2.1;
    ctx.beginPath();
    for (let x = 0; x <= canvas.width; x += 12) {
      const y = baseY + Math.sin(x * frequency + phase) * amplitude;
      if (x === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }

  for (let index = 0; index < 3; index += 1) {
    const cx = 70 + random() * 360;
    const cy = 22 + random() * 84;
    for (let ring = 0; ring < 4; ring += 1) {
      ctx.strokeStyle = `rgba(57, 34, 18, ${0.085 - ring * 0.015})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 12 + ring * 9, 4 + ring * 3, random() * 0.5 - 0.25, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  return makeTextureFromCanvas(canvas, renderer);
}

function addPaperGrain(ctx, width, height, seed, strength = 0.08) {
  const random = seededRandom(seed);
  for (let index = 0; index < 1250; index += 1) {
    const light = random() > 0.5;
    ctx.fillStyle = light
      ? `rgba(255, 250, 240, ${random() * strength})`
      : `rgba(42, 37, 30, ${random() * strength * 0.55})`;
    const size = random() > 0.86 ? 2 : 1;
    ctx.fillRect(random() * width, random() * height, size, size);
  }
}

function createMainArtworkTexture(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 886;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#efe6d7';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#2f5f9f';
  ctx.beginPath();
  ctx.moveTo(38, 858);
  ctx.lineTo(38, 500);
  ctx.arc(142, 500, 104, Math.PI, 0, false);
  ctx.lineTo(246, 858);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#d8a34a';
  roundedRectPath(ctx, 358, 382, 106, 468, 8);
  ctx.fill();

  ctx.fillStyle = '#c65b3d';
  ctx.beginPath();
  ctx.arc(332, 230, 158, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#f2e8d8';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(332, 230, 92, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#272824';
  ctx.beginPath();
  ctx.arc(90, 185, 44, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#252622';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(52, 70);
  ctx.lineTo(465, 778);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(247, 238, 224, 0.9)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(38, 390);
  ctx.lineTo(474, 390);
  ctx.stroke();

  ctx.fillStyle = '#262723';
  ctx.fillRect(50, 758, 120, 90);

  addPaperGrain(ctx, canvas.width, canvas.height, 992, 0.075);
  return makeTextureFromCanvas(canvas, renderer);
}

function createCompanionArtworkTexture(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 716;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#d6a047';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#2e5d9c';
  ctx.beginPath();
  ctx.moveTo(48, 636);
  ctx.lineTo(48, 230);
  ctx.arc(124, 230, 76, Math.PI, 0, false);
  ctx.lineTo(200, 636);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#efe5d4';
  ctx.beginPath();
  ctx.arc(270, 286, 84, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#c65b3d';
  roundedRectPath(ctx, 206, 468, 118, 164, 8);
  ctx.fill();

  ctx.strokeStyle = '#252622';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(326, 48);
  ctx.lineTo(326, 652);
  ctx.stroke();

  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(42, 606);
  ctx.lineTo(338, 606);
  ctx.stroke();

  addPaperGrain(ctx, canvas.width, canvas.height, 1576, 0.07);
  return makeTextureFromCanvas(canvas, renderer);
}

function createPosterTexture(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 450;
  const ctx = canvas.getContext('2d');
  ctx.scale(0.75, 0.75);

  ctx.fillStyle = '#f2ece2';
  ctx.fillRect(0, 0, 1024, 600);

  ctx.fillStyle = '#2f5f9f';
  ctx.fillRect(54, 54, 312, 492);
  ctx.fillStyle = '#d6a047';
  ctx.beginPath();
  ctx.arc(210, 294, 108, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c65b3d';
  ctx.beginPath();
  ctx.arc(210, 294, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f2ece2';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(210, 294, 82, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#c65b3d';
  ctx.fillRect(424, 78, 34, 34);

  ctx.fillStyle = '#626059';
  ctx.font = '600 18px "Helvetica Neue", Arial, sans-serif';
  drawSpacedText(ctx, 'GALLERY 01 / WINTER PROGRAMME', 478, 103, 2.2);

  ctx.fillStyle = '#22231f';
  ctx.font = '400 104px Georgia, "Times New Roman", serif';
  ctx.fillText('Quiet', 412, 248);
  ctx.fillText('Forms', 412, 348);

  ctx.strokeStyle = '#b8ad9c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(426, 392);
  ctx.lineTo(930, 392);
  ctx.stroke();

  ctx.fillStyle = '#3c3c37';
  ctx.font = '400 27px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('Plinth, panel and pause —', 426, 446);
  ctx.fillText('a study in spatial balance.', 426, 484);

  ctx.fillStyle = '#79756d';
  ctx.font = '600 17px "Helvetica Neue", Arial, sans-serif';
  drawSpacedText(ctx, '15 DEC — 28 FEB', 426, 552, 1.6);

  ctx.strokeStyle = '#c9c0b1';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, 1024 - 56, 600 - 56);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  addPaperGrain(ctx, canvas.width, canvas.height, 388, 0.055);
  return makeTextureFromCanvas(canvas, renderer);
}

function createPlaqueTexture(renderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#262722';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = 'rgba(187, 154, 95, 0.72)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.fillStyle = '#c65b3d';
  ctx.fillRect(26, 24, 9, 44);

  ctx.fillStyle = '#f3ede2';
  ctx.font = '600 32px "Helvetica Neue", Arial, sans-serif';
  drawSpacedText(ctx, 'QUIET FORMS', 52, 62, 2);
  ctx.fillStyle = '#c5a46a';
  ctx.font = '600 15px "Helvetica Neue", Arial, sans-serif';
  drawSpacedText(ctx, 'STUDY 04  /  MIXED MEDIA', 52, 99, 1.2);
  ctx.fillStyle = 'rgba(243, 237, 226, 0.62)';
  ctx.font = '400 14px Georgia, "Times New Roman", serif';
  ctx.fillText('Plinth, panel & pause', 52, 130);

  return makeTextureFromCanvas(canvas, renderer);
}

function makeMaterial(options) {
  return new THREE.MeshStandardMaterial(options);
}

function setShadows(object, cast = true, receive = true) {
  object.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return object;
}

function addRoundedBox(parent, size, position, radius, material, name) {
  const geometry = new RoundedBoxGeometry(size[0], size[1], size[2], 3, radius);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(position[0], position[1], position[2]);
  if (name) {
    mesh.name = name;
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addBox(parent, size, position, material, name) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
  mesh.position.set(position[0], position[1], position[2]);
  if (name) {
    mesh.name = name;
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export class GalleryScene {
  constructor(canvas, { onSelect = null, onCameraChange = null } = {}) {
    this.canvas = canvas;
    this.onSelect = onSelect;
    this.onCameraChange = onCameraChange;
    this.selectedId = null;
    this.activeBookmark = 'overview';
    this.transition = null;
    this.pointerDown = null;
    this.isDragging = false;
    this.disposed = false;
    this.needsRender = true;
    this.viewportWidth = 0;
    this.viewportHeight = 0;
    this.pixelRatio = 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: true,
    });
    this.renderer.setPixelRatio(this.getRenderPixelRatio());
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.08, 80);
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    this.buildMaterials();
    this.buildArchitecture();
    this.buildLayoutObjects();
    this.buildSelectionHelpers();
    this.buildLighting();
    this.buildControls();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(canvas.parentElement);
    this.handleResize();
    this.bindPointerEvents();
    this.applyCameraBookmark('overview', false);
    this.renderer.render(this.scene, this.camera);
    this.needsRender = false;

    this.renderer.setAnimationLoop(() => this.tick());
  }

  getRenderPixelRatio() {
    const deviceRatio = window.devicePixelRatio || 1;
    const supersample = deviceRatio < 1.25 ? 1.25 : 1;
    return Math.min(deviceRatio * supersample, 1.5);
  }

  getEffectiveFov(baseFov) {
    const aspect = this.camera.aspect || 1;
    if (aspect >= 1) {
      return baseFov;
    }
    const halfRadians = THREE.MathUtils.degToRad(baseFov / 2);
    return Math.min(78, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(halfRadians) / aspect)));
  }

  buildMaterials() {
    const floorTexture = createFloorTexture(this.renderer);
    const plasterTexture = createPlasterTexture(this.renderer);
    const fabricBump = createFabricBumpTexture(this.renderer);
    const woodTexture = createWoodTexture(this.renderer);
    const mainArtworkTexture = createMainArtworkTexture(this.renderer);
    const companionArtworkTexture = createCompanionArtworkTexture(this.renderer);
    const posterTexture = createPosterTexture(this.renderer);
    const plaqueTexture = createPlaqueTexture(this.renderer);

    this.textures = [
      floorTexture,
      plasterTexture,
      fabricBump,
      woodTexture,
      mainArtworkTexture,
      companionArtworkTexture,
      posterTexture,
      plaqueTexture,
    ];

    this.materials = {
      floorTop: makeMaterial({ map: floorTexture, roughness: 0.74, metalness: 0.02 }),
      floorSlab: makeMaterial({ color: 0x3a3934, roughness: 0.76, metalness: 0.08 }),
      foundation: makeMaterial({ color: 0x252622, roughness: 0.78, metalness: 0.08 }),
      wall: makeMaterial({ map: plasterTexture, roughness: 0.95, metalness: 0 }),
      wallCap: makeMaterial({ color: 0x30312d, roughness: 0.64, metalness: 0.1 }),
      wallSeam: makeMaterial({ color: 0xc8c0b3, roughness: 0.92 }),
      trim: makeMaterial({ color: 0x70695e, roughness: 0.64, metalness: 0.1 }),
      plinthStep: makeMaterial({ color: 0x2c2d29, roughness: 0.5, metalness: 0.12 }),
      plinthBody: makeMaterial({ color: 0xd8cfbf, roughness: 0.82, metalness: 0.01 }),
      plinthCap: makeMaterial({ color: 0x252622, roughness: 0.4, metalness: 0.16 }),
      frame: makeMaterial({ color: 0x302a24, roughness: 0.44, metalness: 0.16 }),
      mat: makeMaterial({ color: 0xf0e9dd, roughness: 0.9 }),
      artworkMain: makeMaterial({ map: mainArtworkTexture, roughness: 0.92 }),
      artworkCompanion: makeMaterial({ map: companionArtworkTexture, roughness: 0.92 }),
      poster: makeMaterial({ map: posterTexture, roughness: 0.9 }),
      plaqueFace: makeMaterial({ map: plaqueTexture, roughness: 0.62, metalness: 0.06 }),
      wood: makeMaterial({ map: woodTexture, roughness: 0.58, metalness: 0 }),
      steel: makeMaterial({ color: 0x2b2c28, roughness: 0.38, metalness: 0.3 }),
      cushion: makeMaterial({
        color: 0xe6ddd0,
        roughness: 0.98,
        bumpMap: fabricBump,
        bumpScale: 0.018,
      }),
      accentCushion: makeMaterial({
        color: 0xc76845,
        roughness: 0.96,
        bumpMap: fabricBump,
        bumpScale: 0.018,
      }),
      track: makeMaterial({ color: 0x262723, roughness: 0.48, metalness: 0.22 }),
      lampGlow: new THREE.MeshBasicMaterial({ color: 0xffe4bd, toneMapped: false }),
    };
  }

  buildArchitecture() {
    const architecture = new THREE.Group();
    architecture.name = 'galleryRoom';
    this.scene.add(architecture);
    this.architecture = architecture;

    const floor = new THREE.Group();
    floor.name = 'floor';
    architecture.add(floor);

    addRoundedBox(floor, [11.24, 0.28, 9.12], [0, -0.3, 0], 0.055, this.materials.foundation, 'foundationSlab');
    addRoundedBox(floor, [10.48, 0.17, 8.48], [0, -0.085, 0], 0.022, this.materials.floorSlab, 'floorSlab');

    const floorTop = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.width, ROOM.depth), this.materials.floorTop);
    floorTop.name = 'floorSurface';
    floorTop.rotation.x = -Math.PI / 2;
    floorTop.position.y = 0.003;
    floorTop.receiveShadow = true;
    floor.add(floorTop);

    const inlayGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-5.08, 0.018, -4.08),
      new THREE.Vector3(5.08, 0.018, -4.08),
      new THREE.Vector3(5.08, 0.018, 4.08),
      new THREE.Vector3(-5.08, 0.018, 4.08),
    ]);
    const inlay = new THREE.LineLoop(
      inlayGeometry,
      new THREE.LineBasicMaterial({ color: 0x948875, transparent: true, opacity: 0.38, toneMapped: false }),
    );
    inlay.name = 'floorInlay';
    floor.add(inlay);

    const rearWalls = new THREE.Group();
    rearWalls.name = 'rearWalls';
    architecture.add(rearWalls);

    const wallHeight = ROOM.height;
    const wallCenterY = wallHeight / 2;

    const backWall = new THREE.Group();
    backWall.name = 'backWall';
    rearWalls.add(backWall);
    addBox(backWall, [10.96, wallHeight, 0.28], [0, wallCenterY, -4.34], this.materials.wall, 'backWallShell');

    const leftWall = new THREE.Group();
    leftWall.name = 'leftWall';
    rearWalls.add(leftWall);
    addBox(leftWall, [0.28, wallHeight, 3.9], [-5.34, wallCenterY, -2.53], this.materials.wall, 'leftWallShell');

    const rightWall = new THREE.Group();
    rightWall.name = 'rightWall';
    rearWalls.add(rightWall);
    addBox(rightWall, [0.28, wallHeight, 3.9], [5.34, wallCenterY, -2.53], this.materials.wall, 'rightWallShell');

    addBox(rearWalls, [11.08, 0.075, 0.38], [0, wallHeight + 0.0375, -4.34], this.materials.wallCap, 'backWallCap');
    addBox(rearWalls, [0.38, 0.075, 4.05], [-5.34, wallHeight + 0.0375, -2.53], this.materials.wallCap, 'leftWallCap');
    addBox(rearWalls, [0.38, 0.075, 4.05], [5.34, wallHeight + 0.0375, -2.53], this.materials.wallCap, 'rightWallCap');

    addBox(rearWalls, [10.4, 0.12, 0.025], [0, 0.06, -4.187], this.materials.trim, 'backBaseboard');
    addBox(rearWalls, [0.025, 0.12, 3.62], [-5.187, 0.06, -2.39], this.materials.trim, 'leftBaseboard');
    addBox(rearWalls, [0.025, 0.12, 3.62], [5.187, 0.06, -2.39], this.materials.trim, 'rightBaseboard');

    for (const seamX of [-2.65, 0, 2.65]) {
      addBox(rearWalls, [0.014, 4.18, 0.008], [seamX, 2.18, -4.194], this.materials.wallSeam);
    }

    const posterFrame = addBox(
      backWall,
      [2.34, 1.43, 0.038],
      [2.55, 2.77, -4.176],
      this.materials.frame,
      'posterFrame',
    );
    posterFrame.receiveShadow = true;

    const poster = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.29), this.materials.poster);
    poster.name = 'poster';
    poster.position.set(2.55, 2.77, -4.154);
    poster.receiveShadow = true;
    backWall.add(poster);

    this.buildTrackLighting(backWall);

    setShadows(architecture, true, true);
    floorTop.castShadow = false;
    poster.castShadow = false;
  }

  buildTrackLighting(parent) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 7.4, 16), this.materials.track);
    rail.name = 'trackRail';
    rail.rotation.z = Math.PI / 2;
    rail.position.set(-0.1, 4.36, -3.92);
    rail.castShadow = true;
    parent.add(rail);

    const lampPositions = [-2.65, -0.1, 2.45];
    for (let index = 0; index < lampPositions.length; index += 1) {
      const x = lampPositions[index];
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 12), this.materials.track);
      stem.position.set(x, 4.27, -3.92);
      stem.castShadow = true;
      parent.add(stem);

      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.072, 0.22, 20), this.materials.track);
      can.position.set(x, 4.13, -3.84);
      can.rotation.x = index === 1 ? 0.42 : 0.3;
      can.rotation.z = index === 0 ? -0.18 : index === 2 ? 0.18 : 0;
      can.castShadow = true;
      parent.add(can);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.062, 20), this.materials.lampGlow);
      lens.position.set(0, -0.112, 0);
      lens.rotation.x = Math.PI / 2;
      can.add(lens);
    }
  }

  buildLayoutObjects() {
    this.layoutRoot = new THREE.Group();
    this.layoutRoot.name = 'layoutRoot';
    this.scene.add(this.layoutRoot);
    this.objectGroups = {};

    this.objectGroups.plinthPanelGroup = this.buildPlinthPanelGroup();
    this.objectGroups.bench = this.buildBench();

    for (const id of ELEMENT_ORDER) {
      const group = this.objectGroups[id];
      const initial = ELEMENT_SPECS[id].defaultState;
      group.userData.elementId = id;
      group.traverse((child) => {
        child.userData.elementId = id;
      });
      group.position.set(initial.x, 0, initial.z);
      group.rotation.y = THREE.MathUtils.degToRad(initial.rotation);
      group.visible = initial.visible;
      group.updateMatrixWorld(true);
      setShadows(group, true, true);
      this.layoutRoot.add(group);
    }
  }

  buildPlinthPanelGroup() {
    const group = new THREE.Group();
    group.name = 'plinthPanelGroup';

    const plinthGroup = new THREE.Group();
    plinthGroup.name = 'plinthGroup';
    group.add(plinthGroup);

    addRoundedBox(plinthGroup, [2.25, 0.18, 1.28], [0, 0.09, 0], 0.026, this.materials.plinthStep, 'plinthStep');
    addRoundedBox(plinthGroup, [1.34, 0.82, 0.94], [0, 0.58, 0], 0.018, this.materials.plinthBody, 'plinthBody');
    addRoundedBox(plinthGroup, [1.4, 0.065, 1], [0, 1.015, 0], 0.012, this.materials.plinthCap, 'plinthCap');

    const plaque = new THREE.Group();
    plaque.name = 'plinthPlaque';
    plaque.position.set(0, 0.58, 0.481);
    plinthGroup.add(plaque);
    addRoundedBox(plaque, [0.58, 0.19, 0.028], [0, 0, 0], 0.008, this.materials.plinthCap, 'plaqueBody');
    const plaqueFace = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.169), this.materials.plaqueFace);
    plaqueFace.position.set(0, 0, 0.015);
    plaqueFace.castShadow = false;
    plaqueFace.receiveShadow = true;
    plaque.add(plaqueFace);

    const panelGroup = new THREE.Group();
    panelGroup.name = 'panelGroup';
    group.add(panelGroup);

    const mainPanel = new THREE.Group();
    mainPanel.name = 'mainPanel';
    mainPanel.position.set(0, 1.048, -0.06);
    panelGroup.add(mainPanel);

    const mainPanelFrame = new THREE.Group();
    mainPanelFrame.name = 'mainPanelFrame';
    mainPanel.add(mainPanelFrame);
    addRoundedBox(mainPanelFrame, [1.02, 1.64, 0.085], [0, 0.82, 0], 0.014, this.materials.frame, 'mainFrame');
    addBox(mainPanelFrame, [0.92, 1.54, 0.024], [0, 0.82, 0.046], this.materials.mat, 'mainMat');

    const mainPanelArtwork = new THREE.Group();
    mainPanelArtwork.name = 'mainPanelArtwork';
    mainPanel.add(mainPanelArtwork);
    const mainArt = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 1.42), this.materials.artworkMain);
    mainArt.position.set(0, 0.82, 0.061);
    mainArt.castShadow = false;
    mainArt.receiveShadow = true;
    mainPanelArtwork.add(mainArt);

    const companionPanel = new THREE.Group();
    companionPanel.name = 'companionPanel';
    companionPanel.position.set(1.08, 0, -0.13);
    companionPanel.rotation.y = -0.22;
    panelGroup.add(companionPanel);

    const companionBase = new THREE.Group();
    companionBase.name = 'companionBase';
    companionPanel.add(companionBase);
    addRoundedBox(companionBase, [0.74, 0.16, 0.52], [0, 0.08, 0], 0.018, this.materials.plinthStep, 'companionPlinth');

    const companionFrame = new THREE.Group();
    companionFrame.name = 'companionFrame';
    companionPanel.add(companionFrame);
    addRoundedBox(companionFrame, [0.58, 0.96, 0.074], [0, 0.64, 0], 0.012, this.materials.frame, 'companionOuter');
    addBox(companionFrame, [0.51, 0.88, 0.02], [0, 0.64, 0.04], this.materials.mat, 'companionMat');

    const companionArtwork = new THREE.Group();
    companionArtwork.name = 'companionArtwork';
    companionPanel.add(companionArtwork);
    const companionArt = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.82), this.materials.artworkCompanion);
    companionArt.position.set(0, 0.64, 0.053);
    companionArt.castShadow = false;
    companionArt.receiveShadow = true;
    companionArtwork.add(companionArt);

    return group;
  }

  buildBench() {
    const group = new THREE.Group();
    group.name = 'bench';

    const benchFrame = new THREE.Group();
    benchFrame.name = 'benchFrame';
    group.add(benchFrame);

    addRoundedBox(benchFrame, [2.74, 0.11, 0.76], [0, 0.43, 0], 0.026, this.materials.wood, 'benchSeat');
    addBox(benchFrame, [2.5, 0.06, 0.62], [0, 0.35, 0], this.materials.plinthCap, 'benchApron');

    const benchLegs = new THREE.Group();
    benchLegs.name = 'benchLegs';
    benchFrame.add(benchLegs);
    const legCoordinates = [
      ['legFrontLeft', -1.08, 0.26],
      ['legFrontRight', 1.08, 0.26],
      ['legBackLeft', -1.08, -0.26],
      ['legBackRight', 1.08, -0.26],
    ];
    for (const [name, x, z] of legCoordinates) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.35, 18), this.materials.steel);
      leg.name = name;
      leg.position.set(x, 0.175, z);
      leg.castShadow = true;
      leg.receiveShadow = true;
      benchLegs.add(leg);
    }
    for (const x of [-1.08, 1.08]) {
      const sled = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.66, 16), this.materials.steel);
      sled.position.set(x, 0.025, 0);
      sled.rotation.x = Math.PI / 2;
      sled.castShadow = true;
      benchLegs.add(sled);
    }

    const benchCushions = new THREE.Group();
    benchCushions.name = 'benchCushions';
    group.add(benchCushions);
    addRoundedBox(benchCushions, [1.25, 0.15, 0.68], [-0.64, 0.56, 0], 0.056, this.materials.cushion, 'leftCushion');
    addRoundedBox(benchCushions, [1.25, 0.15, 0.68], [0.64, 0.56, 0], 0.056, this.materials.cushion, 'rightCushion');
    const accent = addRoundedBox(
      benchCushions,
      [0.46, 0.105, 0.42],
      [1.02, 0.686, 0],
      0.046,
      this.materials.accentCushion,
      'accentCushion',
    );
    accent.rotation.y = 0.18;

    return group;
  }

  buildSelectionHelpers() {
    this.selectionOverlay = new THREE.Group();
    this.selectionOverlay.name = 'selectionOverlay';
    this.scene.add(this.selectionOverlay);

    this.selectionBox = new THREE.BoxHelper(new THREE.Object3D(), ACCENT_COLOR);
    this.selectionBox.material.transparent = true;
    this.selectionBox.material.opacity = 0.9;
    this.selectionBox.material.depthTest = true;
    this.selectionBox.material.toneMapped = false;
    this.selectionBox.renderOrder = 5;
    this.selectionBox.visible = false;
    this.selectionOverlay.add(this.selectionBox);

    const footprintGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-1, 0, -1),
      new THREE.Vector3(1, 0, -1),
      new THREE.Vector3(1, 0, 1),
      new THREE.Vector3(-1, 0, 1),
    ]);
    this.selectionFootprint = new THREE.LineLoop(
      footprintGeometry,
      new THREE.LineBasicMaterial({
        color: ACCENT_COLOR,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.selectionFootprint.name = 'selectionFootprint';
    this.selectionFootprint.position.y = 0.022;
    this.selectionFootprint.visible = false;
    this.selectionFootprint.renderOrder = 4;
    this.selectionOverlay.add(this.selectionFootprint);
  }

  buildLighting() {
    this.hemisphereLight = new THREE.HemisphereLight(0xfff8ee, 0x8e8372, 1.24);
    this.scene.add(this.hemisphereLight);

    this.keyLight = new THREE.DirectionalLight(0xfff0dc, 2.35);
    this.keyLight.position.set(6.8, 11.2, 8.4);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.left = -8.5;
    this.keyLight.shadow.camera.right = 8.5;
    this.keyLight.shadow.camera.top = 8.5;
    this.keyLight.shadow.camera.bottom = -8.5;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 32;
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.normalBias = 0.026;
    this.keyLight.shadow.radius = 3;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xc6d8ee, 0.58);
    this.rimLight.position.set(-8, 6.5, -2.5);
    this.scene.add(this.rimLight);

    this.exhibitSpot = new THREE.SpotLight(0xffd9b2, 46, 12, 0.44, 0.84, 2);
    this.exhibitSpot.position.set(-1.8, 4.22, 0.2);
    this.exhibitSpot.target.position.set(-1.3, 1.15, -1.1);
    this.scene.add(this.exhibitSpot, this.exhibitSpot.target);

    this.benchSpot = new THREE.SpotLight(0xffe4c6, 27, 10, 0.46, 0.9, 2);
    this.benchSpot.position.set(1.7, 4.22, 1.5);
    this.benchSpot.target.position.set(1.55, 0.4, 1);
    this.scene.add(this.benchSpot, this.benchSpot.target);

    this.wallWash = new THREE.SpotLight(0xffe8cc, 28, 9, 0.62, 1, 2);
    this.wallWash.position.set(1.8, 4.28, -2.2);
    this.wallWash.target.position.set(2.3, 2.65, -4.2);
    this.scene.add(this.wallWash, this.wallWash.target);
  }

  buildControls() {
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.rotateSpeed = 0.56;
    this.controls.zoomSpeed = 0.76;
    this.controls.panSpeed = 0.62;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 36;
    this.controls.minPolarAngle = 0.2;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.018;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener('start', () => {
      this.isDragging = true;
      this.canvas.style.cursor = 'grabbing';
      this.transition = null;
      if (this.activeBookmark !== null) {
        this.activeBookmark = null;
        this.onCameraChange?.(null);
      }
    });
    this.controls.addEventListener('end', () => {
      this.isDragging = false;
      this.canvas.style.cursor = 'grab';
    });
    this.controls.addEventListener('change', () => {
      this.needsRender = true;
    });
  }

  bindPointerEvents() {
    this.canvas.style.cursor = 'grab';

    this.handlePointerDown = (event) => {
      if (event.button !== 0) {
        return;
      }
      this.pointerDown = { x: event.clientX, y: event.clientY, time: performance.now() };
    };

    this.handlePointerUp = (event) => {
      if (event.button !== 0 || !this.pointerDown) {
        return;
      }
      const distance = Math.hypot(event.clientX - this.pointerDown.x, event.clientY - this.pointerDown.y);
      const elapsed = performance.now() - this.pointerDown.time;
      this.pointerDown = null;
      if (distance <= 6 && elapsed < 600) {
        const hitId = this.pickElement(event.clientX, event.clientY);
        if (hitId) {
          this.onSelect?.(hitId);
        }
      }
    };

    this.handlePointerMove = (event) => {
      if (this.isDragging || this.pointerDown) {
        return;
      }
      const hitId = this.pickElement(event.clientX, event.clientY);
      this.canvas.style.cursor = hitId ? 'pointer' : 'grab';
    };

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
  }

  pickElement(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return null;
    }
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const visibleGroups = ELEMENT_ORDER.map((id) => this.objectGroups[id]).filter((group) => group.visible);
    const intersections = this.raycaster.intersectObjects(visibleGroups, true);
    if (intersections.length === 0) {
      return null;
    }
    let current = intersections[0].object;
    while (current) {
      if (current.userData?.elementId) {
        return current.userData.elementId;
      }
      current = current.parent;
    }
    return null;
  }

  setState(state) {
    for (const id of ELEMENT_ORDER) {
      this.setElementState(id, state[id]);
    }
  }

  setElementState(id, elementState) {
    const group = this.objectGroups[id];
    if (!group || !elementState) {
      return;
    }
    const targetRotation = THREE.MathUtils.degToRad(elementState.rotation);
    const targetVisible = Boolean(elementState.visible);
    const changed = (
      Math.abs(group.position.x - elementState.x) > 1e-9 ||
      Math.abs(group.position.z - elementState.z) > 1e-9 ||
      Math.abs(group.rotation.y - targetRotation) > 1e-9 ||
      group.visible !== targetVisible
    );
    group.position.set(elementState.x, 0, elementState.z);
    group.rotation.y = targetRotation;
    group.visible = targetVisible;
    group.updateMatrixWorld(true);
    if (changed) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.needsRender = true;
    if (this.selectedId === id) {
      this.updateSelectionHelpers(id, elementState);
    }
  }

  setSelected(id) {
    this.selectedId = id && this.objectGroups[id] ? id : null;
    this.refreshSelectionHelpers();
    this.needsRender = true;
  }

  refreshSelectionHelpers() {
    if (!this.selectedId) {
      this.selectionBox.visible = false;
      this.selectionFootprint.visible = false;
      return;
    }
    const group = this.objectGroups[this.selectedId];
    const { x, z, rotation, visible } = {
      x: group.position.x,
      z: group.position.z,
      rotation: THREE.MathUtils.radToDeg(group.rotation.y),
      visible: group.visible,
    };
    this.updateSelectionHelpers(this.selectedId, { x, z, rotation, visible });
  }

  updateSelectionHelpers(id, elementState) {
    if (this.selectedId !== id) {
      return;
    }
    const group = this.objectGroups[id];
    const shouldShow = Boolean(group && group.visible && elementState.visible);
    this.selectionBox.visible = shouldShow;
    this.selectionFootprint.visible = shouldShow;
    if (!shouldShow) {
      return;
    }

    group.updateMatrixWorld(true);
    this.selectionBox.object = group;
    this.selectionBox.update();

    const footprint = ELEMENT_SPECS[id].footprint;
    this.selectionFootprint.position.set(elementState.x, 0.024, elementState.z);
    this.selectionFootprint.rotation.y = THREE.MathUtils.degToRad(elementState.rotation);
    this.selectionFootprint.scale.set(footprint.halfX + 0.075, 1, footprint.halfZ + 0.075);
  }

  applyCameraBookmark(name, animate = true) {
    const bookmark = CAMERA_BOOKMARKS[name];
    if (!bookmark) {
      return;
    }
    const goal = {
      position: new THREE.Vector3(bookmark.position.x, bookmark.position.y, bookmark.position.z),
      target: new THREE.Vector3(bookmark.target.x, bookmark.target.y, bookmark.target.z),
      fov: this.getEffectiveFov(bookmark.fov),
    };

    this.activeBookmark = name;
    this.onCameraChange?.(name);

    if (!animate) {
      this.camera.position.copy(goal.position);
      this.controls.target.copy(goal.target);
      this.camera.fov = goal.fov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.needsRender = true;
      return;
    }

    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = true;

    this.transition = {
      startedAt: performance.now(),
      duration: 760,
      fromPosition: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      fromFov: this.camera.fov,
      toPosition: goal.position,
      toTarget: goal.target,
      toFov: goal.fov,
      name,
    };
  }

  updateCameraTransition() {
    const transition = this.transition;
    if (!transition) {
      return;
    }
    const progress = Math.min((performance.now() - transition.startedAt) / transition.duration, 1);
    const eased = progress < 0.5
      ? 4 * progress ** 3
      : 1 - (-2 * progress + 2) ** 3 / 2;
    this.camera.position.lerpVectors(transition.fromPosition, transition.toPosition, eased);
    this.controls.target.lerpVectors(transition.fromTarget, transition.toTarget, eased);
    this.camera.fov = THREE.MathUtils.lerp(transition.fromFov, transition.toFov, eased);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.controls.target);

    if (progress >= 1) {
      this.transition = null;
      this.camera.position.copy(transition.toPosition);
      this.controls.target.copy(transition.toTarget);
      this.camera.fov = transition.toFov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.needsRender = true;
    }
  }

  getActiveBookmark() {
    return this.activeBookmark;
  }

  handleResize() {
    const container = this.canvas.parentElement;
    if (!container) {
      return;
    }
    const rect = container.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const pixelRatio = this.getRenderPixelRatio();
    if (
      width === this.viewportWidth &&
      height === this.viewportHeight &&
      pixelRatio === this.pixelRatio
    ) {
      return;
    }
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.pixelRatio = pixelRatio;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    if (this.activeBookmark) {
      const bookmark = CAMERA_BOOKMARKS[this.activeBookmark];
      if (bookmark) {
        this.camera.fov = this.getEffectiveFov(bookmark.fov);
      }
    }
    this.camera.updateProjectionMatrix();
    this.needsRender = true;
  }

  tick() {
    if (this.disposed) {
      return;
    }
    if (this.transition) {
      this.updateCameraTransition();
      this.needsRender = true;
    } else {
      if (this.controls.update()) {
        this.needsRender = true;
      }
    }

    if (this.needsRender) {
      this.renderer.render(this.scene, this.camera);
      this.needsRender = false;
    }
  }

  dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver?.disconnect();
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.controls?.dispose();
    this.scene.traverse((object) => {
      if (object.geometry) {
        object.geometry.dispose();
      }
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          material.dispose();
        }
      }
    });
    for (const texture of this.textures || []) {
      texture.dispose();
    }
    this.renderer.dispose();
  }
}
