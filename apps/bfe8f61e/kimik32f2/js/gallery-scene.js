import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const CAMERA_BOOKMARKS = Object.freeze({
  overview: Object.freeze({
    position: Object.freeze([11.4, 8.8, 14.4]),
    target: Object.freeze([-0.2, 1.0, -0.2]),
    fov: 40,
  }),
  person: Object.freeze({
    position: Object.freeze([3.1, 1.65, 6.4]),
    target: Object.freeze([-0.2, 1.1, -1.0]),
    fov: 54,
  }),
});

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

function toTexture(canvas, maxAnisotropy, repeat = null) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  }
  texture.needsUpdate = true;
  return texture;
}

function createOakFloorTexture(maxAnisotropy) {
  const { canvas, ctx } = makeCanvas(1024, 1024);
  ctx.fillStyle = '#d8c3a5';
  ctx.fillRect(0, 0, 1024, 1024);

  const richPalette = ['#cbb089', '#c4a77e', '#d0b78e', '#bea078', '#ccb28b', '#c6ab84', '#d3bb94'];
  const rows = 32;
  const rowH = 1024 / rows;
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let r = 0; r < rows; r += 1) {
    const y = r * rowH;
    const offset = (r % 3) * 170 + rand() * 60;
    let x = -offset;
    while (x < 1024) {
      const len = 280 + rand() * 130;
      ctx.fillStyle = richPalette[Math.floor(rand() * richPalette.length)];
      ctx.fillRect(x, y, len, rowH);

      for (let g = 0; g < 18; g += 1) {
        const gy = y + 3 + rand() * (rowH - 6);
        ctx.strokeStyle = rand() > 0.5 ? 'rgba(125, 90, 52, 0.07)' : 'rgba(255, 248, 232, 0.12)';
        ctx.lineWidth = 0.7 + rand() * 1.2;
        ctx.beginPath();
        ctx.moveTo(Math.max(0, x), gy);
        ctx.bezierCurveTo(x + len * 0.3, gy + (rand() - 0.5) * 3, x + len * 0.7, gy + (rand() - 0.5) * 3, Math.min(1024, x + len), gy);
        ctx.stroke();
      }

      ctx.strokeStyle = 'rgba(112, 82, 48, 0.34)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(x + 0.7, y + 0.7, len - 1.4, rowH - 1.4);
      x += len;
    }
  }

  return toTexture(canvas, maxAnisotropy, [2, 2]);
}

function createWalnutTexture(maxAnisotropy) {
  const { canvas, ctx } = makeCanvas(512, 128);
  ctx.fillStyle = '#8c5c39';
  ctx.fillRect(0, 0, 512, 128);
  let seed = 7;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    return (seed & 0xffff) / 0x10000;
  };
  for (let i = 0; i < 90; i += 1) {
    const y = rand() * 128;
    ctx.strokeStyle = rand() > 0.45 ? 'rgba(74, 42, 22, 0.18)' : 'rgba(178, 126, 82, 0.18)';
    ctx.lineWidth = 0.8 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(160, y + (rand() - 0.5) * 8, 340, y + (rand() - 0.5) * 8, 512, y);
    ctx.stroke();
  }
  return toTexture(canvas, maxAnisotropy);
}

function createPanelPosterTexture(maxAnisotropy) {
  const { canvas, ctx } = makeCanvas(1024, 768);
  ctx.fillStyle = '#f6f0e4';
  ctx.fillRect(0, 0, 1024, 768);

  ctx.strokeStyle = 'rgba(38, 44, 56, 0.24)';
  ctx.lineWidth = 2;
  ctx.strokeRect(34, 34, 956, 700);

  ctx.fillStyle = '#5a606b';
  ctx.font = '600 21px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('EXHIBITION SERIES   /   GALLERY 01', 72, 92);
  ctx.textAlign = 'right';
  ctx.fillText('NO. 04', 952, 92);
  ctx.textAlign = 'left';

  // Modernist geometric composition.
  ctx.fillStyle = '#1f3a7a';
  ctx.fillRect(108, 140, 306, 352);

  ctx.fillStyle = '#2c4c9c';
  ctx.fillRect(140, 172, 110, 288);

  ctx.fillStyle = '#c85734';
  ctx.beginPath();
  ctx.arc(568, 296, 172, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#d9a13d';
  ctx.beginPath();
  ctx.arc(770, 492, 108, Math.PI, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f6f0e4';
  ctx.beginPath();
  ctx.arc(424, 232, 62, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(29, 35, 46, 0.62)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(92, 504);
  ctx.lineTo(930, 126);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(568, 296, 192, -0.4, 1.35);
  ctx.stroke();

  ctx.fillStyle = '#1d232e';
  ctx.fillRect(72, 548, 880, 3);

  ctx.fillStyle = '#1d232e';
  ctx.font = 'bold 66px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('FORM & SPACE', 70, 626);

  ctx.fillStyle = '#464d59';
  ctx.font = '27px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('Balance, Mass & Negative Space in Contemporary Form', 72, 670);

  ctx.fillStyle = '#757a84';
  ctx.font = '17px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('Curatorial study collection  ·  Plinth & panel installation  ·  Room 01', 72, 704);
  ctx.textAlign = 'right';
  ctx.fillText('2026', 952, 704);
  ctx.textAlign = 'left';

  return toTexture(canvas, maxAnisotropy);
}

function createLeftWallArtTexture(maxAnisotropy) {
  const { canvas, ctx } = makeCanvas(512, 640);
  ctx.fillStyle = '#eadfcd';
  ctx.fillRect(0, 0, 512, 640);

  ctx.fillStyle = '#c85734';
  ctx.beginPath();
  ctx.moveTo(96, 530);
  ctx.lineTo(96, 230);
  ctx.arc(256, 230, 160, Math.PI, 0);
  ctx.lineTo(416, 530);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#22304f';
  ctx.beginPath();
  ctx.arc(316, 300, 92, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#eadfcd';
  ctx.beginPath();
  ctx.arc(316, 300, 52, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#232a35';
  ctx.fillRect(96, 552, 320, 10);

  ctx.fillStyle = '#d9a13d';
  ctx.fillRect(120, 112, 60, 60);

  return toTexture(canvas, maxAnisotropy);
}

function createWallTitleTexture(maxAnisotropy) {
  const { canvas, ctx } = makeCanvas(2048, 512);
  ctx.fillStyle = '#f2eee6';
  ctx.fillRect(0, 0, 2048, 512);

  ctx.fillStyle = '#232a35';
  ctx.font = 'bold 176px "Helvetica Neue", Arial, sans-serif';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '6px';
  ctx.fillText('FORM & SPACE', 34, 236);

  ctx.fillStyle = '#5c616b';
  ctx.font = '600 54px "Helvetica Neue", Arial, sans-serif';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '4px';
  ctx.fillText('GALLERY 01   ·   CONTEMPORARY FORM STUDIES', 40, 348);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

  ctx.fillStyle = '#bf4e2c';
  ctx.fillRect(42, 394, 180, 12);

  return toTexture(canvas, maxAnisotropy);
}

function createPlacardTexture(maxAnisotropy) {
  const { canvas, ctx } = makeCanvas(256, 160);
  ctx.fillStyle = '#faf9f6';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#2a303b';
  ctx.fillRect(22, 24, 150, 13);
  ctx.fillStyle = '#8b8f98';
  ctx.fillRect(22, 52, 205, 6);
  ctx.fillRect(22, 68, 190, 6);
  ctx.fillRect(22, 84, 200, 6);
  ctx.fillRect(22, 114, 110, 6);
  return toTexture(canvas, maxAnisotropy);
}

function createApronTexture() {
  const { canvas, ctx } = makeCanvas(512, 512);
  const gradient = ctx.createRadialGradient(256, 256, 40, 256, 256, 256);
  gradient.addColorStop(0, '#c8c2b6');
  gradient.addColorStop(0.55, '#bab4a7');
  gradient.addColorStop(1, '#a49e92');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 512);
  return toTexture(canvas, 1);
}

export function isObjectVisibleInHierarchy(obj) {
  let current = obj;
  while (current) {
    if (!current.visible) return false;
    current = current.parent;
  }
  return true;
}

export function applyCameraBookmark(name, camera, controls) {
  const bookmark = CAMERA_BOOKMARKS[name];
  if (!bookmark) return false;
  camera.fov = bookmark.fov;
  if (controls) {
    const prevDamping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    camera.position.set(...bookmark.position);
    controls.target.set(...bookmark.target);
    controls.update();
    controls.enableDamping = prevDamping;
  } else {
    camera.position.set(...bookmark.position);
    camera.lookAt(...bookmark.target);
  }
  camera.updateProjectionMatrix();
  return true;
}

export function createGalleryScene(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe7e3da);
  scene.fog = new THREE.Fog(0xd8d3c8, 42, 95);

  const width = Math.max(container.clientWidth, 1);
  const height = Math.max(container.clientHeight, 1);

  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 180);
  applyCameraBookmark('overview', camera, null);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-label', '3D open gallery room viewport');
  container.prepend(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.set(...CAMERA_BOOKMARKS.overview.target);
  controls.minDistance = 1.2;
  controls.maxDistance = 36;
  controls.maxPolarAngle = Math.PI * 0.494;
  controls.update();

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment(renderer);
  const envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envRenderTarget.texture;
  roomEnv.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
  });
  pmrem.dispose();

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

  // Studio ground apron beneath the room model.
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(95, 95),
    new THREE.MeshStandardMaterial({ map: createApronTexture(), roughness: 0.95, metalness: 0, envMapIntensity: 0.12 })
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.163;
  apron.receiveShadow = true;
  scene.add(apron);

  // Lighting.
  const hemi = new THREE.HemisphereLight(0xfdf9f1, 0x8f8678, 0.42);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff3df, 2.6);
  keyLight.position.set(8.5, 13.5, 10.5);
  keyLight.target.position.set(0, 0, 0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -11;
  keyLight.shadow.camera.right = 11;
  keyLight.shadow.camera.top = 11;
  keyLight.shadow.camera.bottom = -11;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 42;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);
  scene.add(keyLight.target);

  const fillLight = new THREE.DirectionalLight(0xdce7ff, 0.34);
  fillLight.position.set(-8, 8, 10);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffe8cc, 0.28);
  rimLight.position.set(-2, 7, -9);
  scene.add(rimLight);

  const spotPlinth = new THREE.SpotLight(0xffe9cc, 42, 15, 0.56, 0.68, 1.6);
  spotPlinth.position.set(1.6, 4.4, 2.6);
  spotPlinth.target.position.set(-0.9, 1.1, -1.9);
  scene.add(spotPlinth);
  scene.add(spotPlinth.target);

  const spotWallArt = new THREE.SpotLight(0xfff0d8, 28, 12, 0.5, 0.7, 1.6);
  spotWallArt.position.set(-1.6, 4.1, -0.2);
  spotWallArt.target.position.set(-4.95, 2.2, -1.65);
  scene.add(spotWallArt);
  scene.add(spotWallArt.target);

  // Shared materials.
  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0xf2eee6,
    roughness: 0.88,
    metalness: 0,
    envMapIntensity: 0.18,
  });
  const baseboardMaterial = new THREE.MeshStandardMaterial({
    color: 0xe4dfd3,
    roughness: 0.7,
    metalness: 0,
    envMapIntensity: 0.2,
  });
  const plinthMaterial = new THREE.MeshStandardMaterial({
    color: 0xf8f6f1,
    roughness: 0.68,
    metalness: 0,
    envMapIntensity: 0.24,
  });
  const darkMetalMaterial = new THREE.MeshStandardMaterial({
    color: 0x2c3036,
    roughness: 0.42,
    metalness: 0.65,
    envMapIntensity: 0.6,
  });
  const bronzeMaterial = new THREE.MeshStandardMaterial({
    color: 0xbe8a52,
    roughness: 0.24,
    metalness: 0.9,
    envMapIntensity: 1.05,
  });
  const floorMaterial = new THREE.MeshStandardMaterial({
    map: createOakFloorTexture(maxAnisotropy),
    roughness: 0.6,
    metalness: 0.02,
    envMapIntensity: 0.22,
  });
  const walnutMaterial = new THREE.MeshStandardMaterial({
    map: createWalnutTexture(maxAnisotropy),
    roughness: 0.48,
    metalness: 0.02,
    envMapIntensity: 0.4,
  });

  const layoutRoot = new THREE.Group();
  layoutRoot.name = 'ExhibitLayoutRoot';
  layoutRoot.userData.isLayoutRoot = true;
  scene.add(layoutRoot);

  const objectMap = {};

  function registerLayoutObject(obj, id, name, topLevel) {
    obj.name = name;
    obj.userData.layoutId = id;
    obj.userData.topLevel = topLevel;
    objectMap[id] = obj;
  }

  function addDecor(parent, mesh) {
    mesh.userData.decorOnly = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  // 1. Ground floor (top-level Mesh).
  const floorGeo = new THREE.BoxGeometry(10, 0.16, 10);
  floorGeo.translate(0, -0.08, 0);
  const floor = new THREE.Mesh(floorGeo, floorMaterial);
  floor.position.set(0, 0, 0);
  floor.receiveShadow = true;
  floor.castShadow = true;
  registerLayoutObject(floor, 'floor', 'Ground Floor', true);
  layoutRoot.add(floor);

  const inlayMaterial = new THREE.MeshStandardMaterial({
    color: 0xb39354,
    roughness: 0.36,
    metalness: 0.72,
    envMapIntensity: 0.7,
  });
  const frontInlay = addDecor(floor, new THREE.Mesh(new THREE.BoxGeometry(9.86, 0.004, 0.035), inlayMaterial));
  frontInlay.position.set(0, 0.002, 4.93);
  const backInlay = addDecor(floor, new THREE.Mesh(new THREE.BoxGeometry(9.86, 0.004, 0.035), inlayMaterial));
  backInlay.position.set(0, 0.002, -4.93);
  const leftInlay = addDecor(floor, new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.004, 9.86), inlayMaterial));
  leftInlay.position.set(-4.93, 0.002, 0);
  const rightInlay = addDecor(floor, new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.004, 9.86), inlayMaterial));
  rightInlay.position.set(4.93, 0.002, 0);

  // 2. Rear walls group with back and left walls.
  const rearWalls = new THREE.Group();
  rearWalls.position.set(0, 0, 0);
  registerLayoutObject(rearWalls, 'rear-walls', 'Rear Walls', true);
  layoutRoot.add(rearWalls);

  const backWallGeo = new THREE.BoxGeometry(10.2, 4, 0.2);
  backWallGeo.translate(0, 0, -0.1);
  const backWall = new THREE.Mesh(backWallGeo, wallMaterial);
  backWall.position.set(0, 2, -4.95);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  registerLayoutObject(backWall, 'back-wall', 'Back Wall', false);
  rearWalls.add(backWall);

  const backBaseboard = addDecor(backWall, new THREE.Mesh(new THREE.BoxGeometry(9.92, 0.12, 0.024), baseboardMaterial));
  backBaseboard.position.set(0, -1.94, 0.011);
  backBaseboard.castShadow = false;
  backBaseboard.receiveShadow = true;

  const wallTitlePlane = addDecor(
    backWall,
    new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 1.1),
      new THREE.MeshStandardMaterial({
        map: createWallTitleTexture(maxAnisotropy),
        roughness: 0.88,
        metalness: 0,
        envMapIntensity: 0.25,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    )
  );
  wallTitlePlane.position.set(-1.2, 1.05, 0.002);
  wallTitlePlane.castShadow = false;
  wallTitlePlane.receiveShadow = true;

  const leftWallGeo = new THREE.BoxGeometry(0.2, 4, 10.2);
  leftWallGeo.translate(-0.1, 0, 0);
  const leftWall = new THREE.Mesh(leftWallGeo, wallMaterial);
  leftWall.position.set(-4.95, 2, -0.05);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  registerLayoutObject(leftWall, 'left-wall', 'Left Wall', false);
  rearWalls.add(leftWall);

  const leftBaseboard = addDecor(leftWall, new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.12, 9.92), baseboardMaterial));
  leftBaseboard.position.set(0.011, -1.94, 0);
  leftBaseboard.castShadow = false;
  leftBaseboard.receiveShadow = true;

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.5, metalness: 0.2 });
  const frame = addDecor(leftWall, new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.69, 1.38), frameMat));
  frame.position.set(0.024, 0.35, -1.6);

  const leftArt = addDecor(
    leftWall,
    new THREE.Mesh(
      new THREE.PlaneGeometry(1.24, 1.55),
      new THREE.MeshStandardMaterial({ map: createLeftWallArtTexture(maxAnisotropy), roughness: 0.75, envMapIntensity: 0.2 })
    )
  );
  leftArt.rotation.y = Math.PI / 2;
  leftArt.position.set(0.051, 0.35, -1.6);
  leftArt.castShadow = false;

  const placard = addDecor(
    leftWall,
    new THREE.Mesh(
      new THREE.PlaneGeometry(0.26, 0.1625),
      new THREE.MeshStandardMaterial({ map: createPlacardTexture(maxAnisotropy), roughness: 0.8, envMapIntensity: 0.2 })
    )
  );
  placard.rotation.y = Math.PI / 2;
  placard.position.set(0.003, 0.02, -0.65);
  placard.castShadow = false;

  // 3. Nested plinth/panel group.
  const plinthPanelGroup = new THREE.Group();
  plinthPanelGroup.position.set(-1.15, 0, -1.35);
  registerLayoutObject(plinthPanelGroup, 'plinth-panel-group', 'Plinth & Panel Group', true);
  layoutRoot.add(plinthPanelGroup);

  const plinthGeo = new RoundedBoxGeometry(1.3, 1.05, 1.3, 3, 0.018);
  plinthGeo.translate(0, 0.525, 0);
  const plinth = new THREE.Mesh(plinthGeo, plinthMaterial);
  plinth.position.set(-0.5, 0, 0.3);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  registerLayoutObject(plinth, 'plinth', 'Plinth', false);
  plinthPanelGroup.add(plinth);

  const plinthShadowGap = addDecor(plinth, new THREE.Mesh(new THREE.BoxGeometry(1.17, 0.028, 1.17), darkMetalMaterial));
  plinthShadowGap.position.set(0, 0.014, 0);

  const sculptureBase = addDecor(plinth, new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.04, 48), darkMetalMaterial));
  sculptureBase.position.set(0, 1.07, 0);

  const sculpture = addDecor(plinth, new THREE.Mesh(new THREE.TorusKnotGeometry(0.265, 0.088, 180, 32, 2, 3), bronzeMaterial));
  sculpture.position.set(0, 1.44, 0);
  sculpture.rotation.set(0.6, 0.4, 0.2);

  const panel = new THREE.Mesh(new RoundedBoxGeometry(1.85, 1.42, 0.06, 2, 0.012), plinthMaterial);
  panel.position.set(0.78, 1.52, -0.95);
  panel.castShadow = true;
  panel.receiveShadow = true;
  registerLayoutObject(panel, 'panel', 'Panel', false);
  plinthPanelGroup.add(panel);

  const poster = addDecor(
    panel,
    new THREE.Mesh(
      new THREE.PlaneGeometry(1.773, 1.33),
      new THREE.MeshStandardMaterial({
        map: createPanelPosterTexture(maxAnisotropy),
        roughness: 0.62,
        metalness: 0,
        envMapIntensity: 0.28,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    )
  );
  poster.position.set(0, 0, 0.0312);
  poster.castShadow = false;
  poster.receiveShadow = true;

  for (const sx of [-0.68, 0.68]) {
    const post = addDecor(panel, new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.52, 0.045), darkMetalMaterial));
    post.position.set(sx, -0.76, -0.05);
    const foot = addDecor(panel, new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.28), darkMetalMaterial));
    foot.position.set(sx, -1.507, -0.02);
  }

  // 4. Bench (top-level Group).
  const bench = new THREE.Group();
  bench.position.set(2.05, 0, 1.55);
  registerLayoutObject(bench, 'bench', 'Bench', true);
  layoutRoot.add(bench);

  const slatZ = [-0.225, -0.075, 0.075, 0.225];
  for (const z of slatZ) {
    const slat = addDecor(bench, new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.065, 0.128, 2, 0.012), walnutMaterial));
    slat.position.set(0, 0.415, z);
    slat.castShadow = true;
    slat.receiveShadow = true;
  }

  for (const z of [-0.19, 0.19]) {
    const rail = addDecor(bench, new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.05, 0.05), darkMetalMaterial));
    rail.position.set(0, 0.355, z);
  }

  for (const x of [-0.88, 0.88]) {
    for (const z of [-0.24, 0.24]) {
      const leg = addDecor(bench, new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.34, 0.055), darkMetalMaterial));
      leg.position.set(x, 0.17, z);
    }
    const footBar = addDecor(bench, new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.04, 0.53), darkMetalMaterial));
    footBar.position.set(x, 0.02, 0);
  }

  // Selection highlight box lives outside the layout hierarchy.
  const selectionBox = new THREE.BoxHelper(objectMap['plinth-panel-group'], 0xc84b27);
  selectionBox.material.depthTest = true;
  selectionBox.material.transparent = true;
  selectionBox.material.opacity = 0.9;
  selectionBox.renderOrder = 10;
  scene.add(selectionBox);

  function updateSelectionHighlight(obj) {
    if (!obj) {
      selectionBox.visible = false;
      return;
    }
    selectionBox.setFromObject(obj);
    selectionBox.visible = isObjectVisibleInHierarchy(obj);
  }

  function resize() {
    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  resize();

  return {
    scene,
    camera,
    renderer,
    controls,
    layoutRoot,
    objectMap,
    selectionBox,
    updateSelectionHighlight,
    resize,
    applyBookmark(name) {
      return applyCameraBookmark(name, camera, controls);
    },
  };
}
