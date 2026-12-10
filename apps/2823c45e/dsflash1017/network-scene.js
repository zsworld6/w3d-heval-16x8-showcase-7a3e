import {
  AmbientLight,
  Box3,
  CanvasTexture,
  Color,
  CurvePath,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  Layers,
  LineBasicMaterial,
  LineCurve3,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PointLight,
  RepeatWrapping,
  Scene,
  Shape,
  ShaderMaterial,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { MaskPass, ClearMaskPass } from 'three/addons/postprocessing/MaskPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

const ASSET_ROOT = './public';
const FIXED_FRAME_SECONDS = 1 / 60;
const textureLoader = new TextureLoader();
let zoneFontPromise;

const bloomCompositeShader = {
  uniforms: {
    baseTexture: { value: null },
    bloomTexture: { value: null },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D baseTexture;
    uniform sampler2D bloomTexture;
    varying vec2 vUv;
    void main() {
      gl_FragColor = texture2D(baseTexture, vUv) + vec4(1.0) * texture2D(bloomTexture, vUv);
    }
  `,
};

function setTransform(object, conf = {}) {
  const { position, rotation, scale } = conf;
  if (position) {
    if (position.x !== undefined) object.position.x = position.x;
    if (position.y !== undefined) object.position.y = position.y;
    if (position.z !== undefined) object.position.z = position.z;
  }
  if (rotation) {
    if (rotation.x !== undefined) object.rotation.x = rotation.x;
    if (rotation.y !== undefined) object.rotation.y = rotation.y;
    if (rotation.z !== undefined) object.rotation.z = rotation.z;
  }
  if (scale) {
    if (scale.x !== undefined) object.scale.x = scale.x;
    if (scale.y !== undefined) object.scale.y = scale.y;
    if (scale.z !== undefined) object.scale.z = scale.z;
  }
}

function makeTexture(path) {
  const texture = textureLoader.load(path);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function createArcRect(width, height, arc) {
  const shape = new Shape();
  const w = width - arc;
  const h = height - arc;
  shape.moveTo(w, height);
  shape.arc(0, -arc, arc, Math.PI / 2, 0, true);
  shape.lineTo(width, arc);
  shape.arc(-arc, 0, arc, 0, (3 * Math.PI) / 2, true);
  shape.lineTo(arc, 0);
  shape.arc(0, arc, arc, (3 * Math.PI) / 2, Math.PI, true);
  shape.lineTo(0, h);
  shape.arc(arc, 0, arc, Math.PI, Math.PI / 2, true);
  shape.lineTo(w, height);
  return shape;
}

function createFace(width, height, arc, conf) {
  const geometry = new ShapeGeometry(createArcRect(width, height, arc), 32);
  const material = new MeshBasicMaterial({
    color: 'rgb(159, 161, 162)',
    side: DoubleSide,
    transparent: true,
    opacity: 1,
  });
  const mesh = new Mesh(geometry, material);
  setTransform(mesh, conf);
  return mesh;
}

function createPath(points) {
  const vectors = points.map((point) => new Vector3(...point));
  const path = new CurvePath();
  for (let i = 0; i < vectors.length - 1; i += 1) {
    path.curves.push(new LineCurve3(vectors[i], vectors[i + 1]));
  }
  return path;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load image: ${src}`));
    image.src = src;
  });
}

async function createFlowTextureBase() {
  const [head, tail] = await Promise.all([
    loadImage(`${ASSET_ROOT}/3d/2.png`),
    loadImage(`${ASSET_ROOT}/3d/1.png`),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = head.width + tail.width * 7;
  canvas.height = Math.max(head.height, tail.height);
  const context = canvas.getContext('2d');
  context.drawImage(head, 0, 0, head.width, head.height);
  for (let index = 0; index < 7; index += 1) {
    context.drawImage(
      tail,
      head.width + index * tail.width,
      0,
      tail.width,
      tail.height
    );
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.repeat.set(1, 1);
  texture.needsUpdate = true;
  return texture;
}

function cloneFlowTexture(baseTexture) {
  const texture = baseTexture.clone();
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.repeat.set(1, 1);
  texture.offset.set(0, 0);
  texture.needsUpdate = true;
  return texture;
}

function createEarth() {
  const geometry = new SphereGeometry(5, 48, 48);
  const material = new MeshBasicMaterial({
    map: makeTexture(`${ASSET_ROOT}/3d/earth.png`),
  });
  const mesh = new Mesh(geometry, material);
  mesh.position.set(-15, -1, 0);
  mesh.layers.enable(1);
  return mesh;
}

function createMachine(path) {
  const geometry = new CylinderGeometry(5, 5, 2, 64);
  const faceMaterial = new MeshBasicMaterial({ map: makeTexture(path) });
  const sideMaterial = new MeshBasicMaterial({ color: '#1296DB' });
  return new Mesh(geometry, [sideMaterial, faceMaterial, faceMaterial]);
}

function cloneObject(object, conf) {
  const clone = object.clone();
  setTransform(clone, conf);
  return clone;
}

function loadComputer() {
  return new Promise((resolve) => {
    const loader = new GLTFLoader();
    loader.load(
      `${ASSET_ROOT}/model/com/computer.gltf`,
      (gltf) => {
        const colors = [
          '#aeb5ba',
          'rgb(110, 105, 112)',
          '#7fffd4',
          '#ffe4c4',
          '#faebd7',
          '#a9a9a9',
          '#5f9ea0',
          '#6495ed',
        ];
        let index = 0;
        gltf.scene.traverse((child) => {
          if (!child.isMesh) return;
          child.material = new MeshBasicMaterial({
            color: colors[index % colors.length],
          });
          index += 1;
          child.add(
            new LineSegments(
              new EdgesGeometry(child.geometry),
              new LineBasicMaterial({ color: '#dcdcdc' })
            )
          );
        });
        setTransform(gltf.scene, {
          scale: { x: 150, y: 150, z: 150 },
          position: { x: 71, y: -6, z: 15 },
        });
        resolve(gltf.scene);
      },
      undefined,
      () => resolve(null)
    );
  });
}

function loadZoneFont() {
  if (!zoneFontPromise) {
    zoneFontPromise = new Promise((resolve, reject) => {
      new TTFLoader().load(
        `${ASSET_ROOT}/fontFamily/simhei.ttf`,
        (data) => resolve(new Font(data)),
        undefined,
        reject
      );
    });
  }
  return zoneFontPromise;
}

async function createZoneText(text, color, position) {
  try {
    const font = await loadZoneFont();
    const geometry = new TextGeometry(text, {
      font,
      size: 3,
      height: 1,
      curveSegments: 12,
      bevelEnabled: false,
    });
    geometry.center();
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ color }));
    mesh.position.copy(position);
    return mesh;
  } catch {
    return null;
  }
}

function createLightBeam() {
  const geometry = new ExtrudeGeometry(createArcRect(100, 56, 2), {
    steps: 32,
    depth: 1,
    bevelEnabled: false,
  });
  const hiddenMaterial = new MeshBasicMaterial({ visible: false });
  const sideMaterial = new MeshBasicMaterial({
    map: makeTexture(`${ASSET_ROOT}/3d/gradient.png`),
    side: DoubleSide,
    transparent: true,
    opacity: 1,
    depthWrite: true,
    color: 'red',
  });
  const beam = new Mesh(geometry, [hiddenMaterial, sideMaterial]);
  setTransform(beam, {
    scale: { z: 10 },
    rotation: { x: Math.PI / 2 },
    position: { x: -13, y: 3.9, z: -28 },
  });
  return { beam, sideMaterial };
}

function createRenderer(container) {
  const renderer = new WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.autoClear = false;
  renderer.setClearColor(0x10191d, 1);
  container.appendChild(renderer.domElement);
  return renderer;
}

function createComposer(renderer, scene, normalScene, camera) {
  const size = renderer.getSize(new Vector2());
  const bloomComposer = new EffectComposer(renderer);
  bloomComposer.renderToScreen = false;

  const bloomBasePass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new Vector2(size.x, size.y),
    1.35,
    0.35,
    0.2
  );
  bloomPass.strength = 0.72;
  bloomPass.radius = 0.24;
  bloomPass.threshold = 0.18;
  bloomComposer.addPass(bloomBasePass);
  bloomComposer.addPass(bloomPass);

  const finalComposer = new EffectComposer(renderer);
  finalComposer.renderTarget1.stencilBuffer = true;
  finalComposer.renderTarget2.stencilBuffer = true;

  const finalBasePass = new RenderPass(scene, camera);
  const finalNormalPass = new RenderPass(normalScene, camera);
  finalNormalPass.clear = false;
  finalComposer.addPass(finalBasePass);
  finalComposer.addPass(finalNormalPass);

  const bloomMask = new MaskPass(scene, camera);
  finalComposer.addPass(bloomMask);

  const compositeMaterial = new ShaderMaterial({
    uniforms: {
      baseTexture: { value: null },
      bloomTexture: { value: bloomComposer.renderTarget2.texture },
    },
    vertexShader: bloomCompositeShader.vertexShader,
    fragmentShader: bloomCompositeShader.fragmentShader,
  });
  const compositePass = new ShaderPass(compositeMaterial, 'baseTexture');
  compositePass.needsSwap = true;
  finalComposer.addPass(compositePass);

  const fxaaPass = new ShaderPass(FXAAShader);
  fxaaPass.material.uniforms.resolution.value.set(
    1 / (size.x * renderer.getPixelRatio()),
    1 / (size.y * renderer.getPixelRatio())
  );
  finalComposer.addPass(fxaaPass);
  finalComposer.addPass(new ClearMaskPass());

  const normalMask = new MaskPass(normalScene, camera);
  finalComposer.addPass(normalMask);
  finalComposer.addPass(new ClearMaskPass());
  finalComposer.addPass(new ShaderPass(CopyShader));

  return { bloomComposer, finalComposer, bloomPass, fxaaPass };
}

function fitCameraToScene(camera, controls, scene) {
  const bounds = new Box3().setFromObject(scene);
  if (bounds.isEmpty()) return;

  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const fov = (camera.fov * Math.PI) / 180;
  const distanceForHeight = size.y / (2 * Math.tan(fov / 2));
  const distanceForWidth = size.x / (2 * Math.tan(fov / 2) * camera.aspect);
  const distance =
    Math.max(distanceForHeight, distanceForWidth) * 1.14 + size.z * 0.45;

  const viewDirection = new Vector3(-0.18, 0.42, 1).normalize();
  camera.position.copy(center).addScaledVector(viewDirection, distance);
  camera.near = Math.max(0.1, distance / 1200);
  camera.far = distance * 8 + 500;
  camera.updateProjectionMatrix();

  controls.target.copy(center);
  controls.target.y += 0.5;
  controls.minDistance = Math.max(8, distance * 0.32);
  controls.maxDistance = Math.max(80, distance * 3.4);
  controls.update();
}

export async function createNetworkScene(container) {
  const renderer = createRenderer(container);
  const scene = new Scene();
  scene.background = new Color('rgb(25, 35, 39)');

  const normalScene = new Scene();
  const camera = new PerspectiveCamera(
    75,
    container.clientWidth / container.clientHeight,
    0.1,
    2000
  );

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.8;
  controls.autoRotate = false;

  scene.add(new AmbientLight(0xffffff));
  const pointLight = new PointLight(0xff0000, 10);
  pointLight.position.set(0, 50, 0);
  scene.add(pointLight);

  const [flowTextureBase, computer1] = await Promise.all([
    createFlowTextureBase(),
    loadComputer(),
  ]);

  const tubeBindings = new Map();
  function createTube(id, ...points) {
    if (tubeBindings.has(id)) {
      throw new Error(`Duplicate tube binding: ${id}`);
    }
    const geometry = new TubeGeometry(createPath(points), 64, 0.3, 8, false);
    const texture = cloneFlowTexture(flowTextureBase);
    const material = new MeshBasicMaterial({ map: texture, transparent: true });
    const mesh = new Mesh(geometry, material);
    tubeBindings.set(id, { mesh, texture });
    return mesh;
  }

  const earth = createEarth();
  const machine = createMachine(`${ASSET_ROOT}/3d/move.png`);
  machine.position.set(15, -5, -20);

  const earth1 = cloneObject(earth, { position: { x: 15, y: -1 } });
  const machine1 = cloneObject(machine, { position: { x: -15, y: -5, z: -20 } });
  const machine2 = cloneObject(machine, {
    rotation: { x: Math.PI / 2 },
    position: { x: -15, y: -1, z: 15 },
  });
  const machine3 = cloneObject(machine, {
    rotation: { x: Math.PI / 2 },
    position: { x: 15, y: -1, z: 15 },
  });
  const face1 = createFace(50, 60, 4, {
    rotation: { x: Math.PI / 2 },
    position: { x: -25, y: -6.1, z: -30 },
  });
  const zoneText1 = await createZoneText(
    '专线网络接入区',
    'rgb(210, 178, 124)',
    new Vector3(0, -3, 25)
  );

  const sceneGroup1 = new Group();
  sceneGroup1.add(
    machine,
    machine1,
    earth,
    earth1,
    machine2,
    machine3,
    face1,
    createTube('line-1', [-15, -5, 0], [15, -5, 0]),
    createTube('line-2', [-15, -5, 15], [15, -5, 15]),
    createTube('line-3', [-15, -5, -20], [15, -5, -20]),
    createTube(
      'line-4',
      [-15, -5, 15],
      [-15, -5, -40],
      [40, -5, -40],
      [40, -5, -10],
      [60, -5, -10]
    ),
    createTube(
      'line-5',
      [15, -5, 15],
      [15, -5, -35],
      [30, -5, -35],
      [30, -5, 10],
      [60, -5, 10]
    )
  );
  if (zoneText1) sceneGroup1.add(zoneText1);
  sceneGroup1.position.x = -60;

  const earth2 = cloneObject(earth, { position: { x: 0, z: -10, y: -1 } });
  const machine4 = cloneObject(machine, { position: { x: 0, y: -5, z: 10 } });
  const machine5 = createMachine(`${ASSET_ROOT}/3d/electronics.png`);
  machine5.position.set(26, -5, 0);
  const machine6 = cloneObject(machine5, { position: { x: 45, y: -5, z: 0 } });
  const computer2 = computer1
    ? cloneObject(computer1, { position: { x: 71, y: -6, z: -5 } })
    : null;
  const face2 = createFace(100, 56, 2, {
    rotation: { x: Math.PI / 2 },
    position: { x: -13, y: -6.1, z: -28 },
  });
  const zoneText2 = await createZoneText(
    '移动网络接入区',
    'rgb(216, 120, 133)',
    new Vector3(39, -3, 22)
  );

  const sceneGroup2 = new Group();
  sceneGroup2.add(
    earth2,
    machine4,
    machine5,
    machine6,
    createTube(
      'mobile-1',
      [0, -5, 10],
      [15, -5, 0],
      [56, -5, 0],
      [71, -5, 10]
    ),
    createTube(
      'mobile-2',
      [0, -5, -10],
      [15, -5, 0],
      [56, -5, 0],
      [71, -5, -10]
    ),
    face2
  );
  if (computer1) sceneGroup2.add(computer1);
  if (computer2) sceneGroup2.add(computer2);
  if (zoneText2) sceneGroup2.add(zoneText2);
  scene.add(sceneGroup1, sceneGroup2);

  const { beam, sideMaterial: beamSideMaterial } = createLightBeam();
  normalScene.add(beam);

  fitCameraToScene(camera, controls, scene);

  const { bloomComposer, finalComposer, bloomPass, fxaaPass } = createComposer(
    renderer,
    scene,
    normalScene,
    camera
  );

  const bloomLayer = new Layers();
  bloomLayer.set(1);
  const blackBasicMaterial = new MeshBasicMaterial({ color: 0x000000 });
  const hiddenMaterials = {};

  function darkenNonBloomed(object) {
    if (!(object.isMesh || object.isSprite)) return;
    if (bloomLayer.test(object.layers)) return;
    hiddenMaterials[object.uuid] = object.material;
    object.material = blackBasicMaterial;
  }

  function restoreMaterials(object) {
    if (!hiddenMaterials[object.uuid]) return;
    object.material = hiddenMaterials[object.uuid];
    delete hiddenMaterials[object.uuid];
  }

  const labelTargets = [
    {
      element: document.getElementById('zone-label-1'),
      position: new Vector3(-63, 27, 14),
    },
    {
      element: document.getElementById('zone-label-2'),
      position: new Vector3(39, 27, 14),
    },
  ].filter((target) => target.element);

  const projected = new Vector3();
  function updateLabelPositions() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    const deck = document.getElementById('control-deck');
    const topbar = document.querySelector('.topbar');
    const deckTop = deck ? deck.getBoundingClientRect().top - 12 : height - 130;
    const topSafe = topbar
      ? topbar.getBoundingClientRect().bottom + 12
      : width < 700
        ? 110
        : 92;
    const bottomSafe = Math.max(topSafe + 120, Math.min(height - 24, deckTop));

    for (const target of labelTargets) {
      projected.copy(target.position).project(camera);
      const visible = projected.z > -1 && projected.z < 1;
      target.element.classList.toggle('is-offscreen', !visible);
      if (!visible) continue;

      const elementWidth = target.element.offsetWidth || 220;
      const halfWidth = Math.min(elementWidth / 2 + 12, width / 2 - 8);
      const x = Math.min(
        Math.max((projected.x * 0.5 + 0.5) * width, halfWidth),
        width - halfWidth
      );
      const y = Math.min(
        Math.max((-projected.y * 0.5 + 0.5) * height, topSafe),
        bottomSafe
      );
      target.element.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`;
    }
  }

  function resize() {
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    bloomComposer.setSize(width, height);
    finalComposer.setSize(width, height);
    bloomPass.resolution.set(width, height);
    fxaaPass.material.uniforms.resolution.value.set(
      1 / (width * renderer.getPixelRatio()),
      1 / (height * renderer.getPixelRatio())
    );
    updateLabelPositions();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);

  function render(deltaSeconds, wallSeconds) {
    const pulse = 0.48 + 0.52 * (0.5 + 0.5 * Math.sin(wallSeconds * 2.6));
    beamSideMaterial.opacity = pulse;

    controls.update();
    scene.traverse(darkenNonBloomed);
    bloomComposer.render(deltaSeconds);
    scene.traverse(restoreMaterials);
    finalComposer.render(deltaSeconds);
    updateLabelPositions();
  }

  return {
    scene,
    normalScene,
    camera,
    renderer,
    controls,
    tubeBindings,
    render,
    resize,
    fitCamera: () => fitCameraToScene(camera, controls, scene),
    constants: { FIXED_FRAME_SECONDS },
  };
}
