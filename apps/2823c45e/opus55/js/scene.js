import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { MaskPass, ClearMaskPass } from 'three/addons/postprocessing/MaskPass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

// The original demo was authored for three r119 without colour management.
THREE.ColorManagement.enabled = false;

const ASSETS = './assets';
const BLOOM_LAYER = 1;
const CAMERA_HOME = new THREE.Vector3(-20, 40, 90);
const BLACK = new THREE.MeshBasicMaterial({ color: 'black' });
const BLACK_SPRITE = new THREE.SpriteMaterial({ color: '#000' });

const textureLoader = new THREE.TextureLoader();

function applyConfig(object, conf = {}) {
  for (const key of ['position', 'rotation', 'scale']) {
    if (!conf[key]) continue;
    for (const axis of ['x', 'y', 'z']) {
      if (conf[key][axis] !== undefined) object[key][axis] = conf[key][axis];
    }
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

function loadTexture(src) {
  return new Promise((resolve, reject) => {
    textureLoader.load(src, resolve, undefined, () => reject(new Error(`Failed to load ${src}`)));
  });
}

// Tube pattern: one bright segment (2.png) followed by seven dim segments (1.png).
async function createTubeCanvas() {
  const [bright, dim] = await Promise.all([
    loadImage(`${ASSETS}/img/2.png`),
    loadImage(`${ASSETS}/img/1.png`),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = bright.width + dim.width * 7;
  canvas.height = bright.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let x = 0;
  ctx.drawImage(bright, x, 0);
  x += bright.width;
  for (let i = 0; i < 7; i++) {
    ctx.drawImage(dim, x, 0);
    x += dim.width;
  }
  return canvas;
}

function createArcRect(width, height, arc) {
  const shape = new THREE.Shape();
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

function normaliseUV(geometry) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const uv = geometry.getAttribute('uv');
  const pos = geometry.getAttribute('position');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (pos.getX(i) - min.x) / (max.x - min.x), (pos.getY(i) - min.y) / (max.y - min.y));
  }
  uv.needsUpdate = true;
}

function createFace(width, height, arc, conf) {
  const mesh = new THREE.Mesh(
    new THREE.ShapeGeometry(createArcRect(width, height, arc), 64),
    new THREE.MeshBasicMaterial({ color: 'rgb(159, 161, 162)', side: THREE.DoubleSide, transparent: true, opacity: 1 })
  );
  applyConfig(mesh, conf);
  return mesh;
}

function createEarth(texture, conf) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(5, 64, 64), new THREE.MeshBasicMaterial({ map: texture }));
  applyConfig(mesh, conf);
  mesh.layers.enable(BLOOM_LAYER);
  return mesh;
}

function createMachine(texture, conf) {
  const top = new THREE.MeshBasicMaterial({ map: texture });
  const side = new THREE.MeshBasicMaterial({ color: '#1296DB' });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 2, 64), [side, top, top]);
  applyConfig(mesh, conf);
  return mesh;
}

function cloneWith(object, conf) {
  const copy = object.clone();
  applyConfig(copy, conf);
  return copy;
}

function createTube(id, tubeCanvas, points) {
  const path = new THREE.CurvePath();
  const vectors = points.map((p) => new THREE.Vector3(...p));
  for (let i = 0; i < vectors.length - 1; i++) path.curves.push(new THREE.LineCurve3(vectors[i], vectors[i + 1]));
  const texture = new THREE.CanvasTexture(tubeCanvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.x = 1;
  const mesh = new THREE.Mesh(
    new THREE.TubeGeometry(path, 64, 0.3),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true })
  );
  mesh.name = `tube:${id}`;
  return { id, mesh, texture };
}

function createText(font, text, color, conf) {
  const geometry = new TextGeometry(text, { font, size: 3, height: 1, curveSegments: 16 });
  geometry.center();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
  applyConfig(mesh, conf);
  return mesh;
}

function drawLabelCanvas(title, lines) {
  const scale = 3;
  const width = 270;
  const headH = 34;
  const lineH = 30;
  const bodyH = 14 + lines.length * lineH;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = (headH + bodyH) * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(161, 89, 41, 0.8)';
  ctx.fillRect(0, 0, width, headH);
  ctx.fillStyle = 'rgba(72, 58, 46, 0.8)';
  ctx.fillRect(0, headH, width, bodyH);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.font = '17px "simhei", "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.fillText(title, 20, headH / 2);
  ctx.font = '15px "simhei", "Microsoft YaHei", "PingFang SC", sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, 20, headH + 7 + lineH * (i + 0.5)));
  return canvas;
}

function createSpriteLabel(title, lines, conf) {
  const canvas = drawLabelCanvas(title, lines);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, opacity: 0.8 }));
  const geometry = new THREE.ShapeGeometry(createArcRect((15 * canvas.width) / canvas.height, 15, 2.5), 64);
  normaliseUV(geometry);
  sprite.geometry = geometry;
  applyConfig(sprite, conf);
  return sprite;
}

function createLightBeam(gradient, width, height, arc, color, conf) {
  const geometry = new THREE.ExtrudeGeometry(createArcRect(width, height, arc), { steps: 64, depth: 1, bevelEnabled: false });
  const caps = new THREE.MeshBasicMaterial({ visible: false });
  const side = new THREE.MeshBasicMaterial({ map: gradient, side: THREE.DoubleSide, transparent: true, opacity: 1, depthWrite: true, color });
  const mesh = new THREE.Mesh(geometry, [caps, side]);
  applyConfig(mesh, conf);
  return mesh;
}

async function loadFont() {
  const json = await new Promise((resolve, reject) => {
    new TTFLoader().load(`${ASSETS}/font/simhei.ttf`, resolve, undefined, reject);
  });
  return new Font(json);
}

async function loadCanvasFont() {
  try {
    const face = new FontFace('simhei', `url(${ASSETS}/font/simhei.ttf)`);
    document.fonts.add(await face.load());
  } catch (err) {
    console.warn('Label font unavailable, using system font.', err);
  }
}

async function loadComputer(conf) {
  const gltf = await new GLTFLoader().loadAsync(`${ASSETS}/model/computer.gltf`);
  const colors = ['#999', 'rgb(110, 105, 112)', '#7fffd4', '#ffe4c4', '#faebd7', '#a9a9a9', '#5f9ea0', '#6495ed'];
  gltf.scene.traverse((child) => {
    if (!child.isMesh) return;
    child.material = new THREE.MeshBasicMaterial({ color: colors.pop() });
    if (colors.length === 1) {
      child.add(new THREE.LineSegments(new THREE.EdgesGeometry(child.geometry), new THREE.LineBasicMaterial({ color: '#dcdcdc' })));
    }
  });
  applyConfig(gltf.scene, conf);
  return gltf.scene;
}

const BLEND_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const BLEND_FRAGMENT = `
uniform sampler2D baseTexture;
uniform sampler2D bloomTexture;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(baseTexture, vUv) + vec4(1.0) * texture2D(bloomTexture, vUv);
}`;

function createComposers(renderer, scene, normalScene, camera, width, height) {
  const renderPass = new RenderPass(scene, camera);
  const renderNormalPass = new RenderPass(normalScene, camera);

  const bloomComposer = new EffectComposer(renderer);
  bloomComposer.renderToScreen = false;
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.5, 0, 0.2);
  bloomComposer.addPass(renderPass);
  bloomComposer.addPass(bloomPass);

  const target = new THREE.WebGLRenderTarget(width * renderer.getPixelRatio(), height * renderer.getPixelRatio(), {
    type: THREE.HalfFloatType,
    stencilBuffer: true,
  });
  const finalComposer = new EffectComposer(renderer, target);
  renderPass.clear = false;
  renderNormalPass.clear = false;
  finalComposer.addPass(renderPass);
  finalComposer.addPass(renderNormalPass);

  const blendPass = new ShaderPass(
    new THREE.ShaderMaterial({
      uniforms: { baseTexture: { value: null }, bloomTexture: { value: bloomComposer.renderTarget2.texture } },
      vertexShader: BLEND_VERTEX,
      fragmentShader: BLEND_FRAGMENT,
    }),
    'baseTexture'
  );
  blendPass.needsSwap = true;
  const fxaaPass = new ShaderPass(FXAAShader);
  const clearMaskPass = new ClearMaskPass();

  finalComposer.addPass(new MaskPass(scene, camera));
  finalComposer.addPass(blendPass);
  finalComposer.addPass(fxaaPass);
  finalComposer.addPass(clearMaskPass);
  finalComposer.addPass(new MaskPass(normalScene, camera));
  finalComposer.addPass(clearMaskPass);
  finalComposer.addPass(new ShaderPass(CopyShader));

  function setSize(w, h) {
    bloomComposer.setSize(w, h);
    finalComposer.setSize(w, h);
    const ratio = renderer.getPixelRatio();
    fxaaPass.material.uniforms.resolution.value.set(1 / (w * ratio), 1 / (h * ratio));
  }
  setSize(width, height);
  return { bloomComposer, finalComposer, setSize };
}

function homeCameraPosition(aspect) {
  const position = CAMERA_HOME.clone();
  const reference = 16 / 10;
  if (aspect < reference) position.multiplyScalar(Math.min(reference / aspect, 3.2) * 0.92);
  return position;
}

export async function createMachineRoom(container) {
  const width = container.clientWidth;
  const height = container.clientHeight;

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.autoClear = false;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('rgb(25, 35, 39)');
  const normalScene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 1000);
  camera.position.copy(homeCameraPosition(width / height));

  scene.add(new THREE.AmbientLight(0xffffff));
  const pointLight = new THREE.PointLight(0xff0000, 10);
  pointLight.position.set(0, 50, 0);
  scene.add(pointLight);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.autoRotate = false;

  const [earthTexture, moveTexture, electronicsTexture, gradientTexture, tubeCanvas, font, computer1] = await Promise.all([
    loadTexture(`${ASSETS}/img/earth.png`),
    loadTexture(`${ASSETS}/img/move.png`),
    loadTexture(`${ASSETS}/img/electronics.png`),
    loadTexture(`${ASSETS}/img/gradient.png`),
    createTubeCanvas(),
    loadFont(),
    loadComputer({ scale: { x: 150, y: 150, z: 150 }, position: { x: 71, y: -6, z: 15 } }),
    loadCanvasFont(),
  ]);

  const tubes = [];

  // Dedicated-line access zone
  const earth = createEarth(earthTexture, { position: { x: -15, y: -1 } });
  const machine = createMachine(moveTexture, { position: { x: 15, z: -20, y: -5 } });
  const dedicated = [
    createTube('dedicated-1', tubeCanvas, [[-15, -5, 0], [15, -5, 0]]),
    createTube('dedicated-2', tubeCanvas, [[-15, -5, 15], [15, -5, 15]]),
    createTube('dedicated-3', tubeCanvas, [[-15, -5, -20], [15, -5, -20]]),
    createTube('dedicated-4', tubeCanvas, [[-15, -5, 15], [-15, -5, -40], [40, -5, -40], [40, -5, -10], [60, -5, -10]]),
    createTube('dedicated-5', tubeCanvas, [[15, -5, 15], [15, -5, -35], [30, -5, -35], [30, -5, 10], [60, -5, 10]]),
  ];
  tubes.push(...dedicated);
  const group1 = new THREE.Group();
  group1.name = 'zone:dedicated';
  group1.add(
    machine,
    cloneWith(machine, { position: { x: -15 } }),
    earth,
    cloneWith(earth, { position: { x: 15, y: -1 } }),
    cloneWith(machine, { rotation: { x: Math.PI / 2 }, position: { x: -15, y: -1, z: 15 } }),
    cloneWith(machine, { rotation: { x: Math.PI / 2 }, position: { x: 15, y: -1, z: 15 } }),
    createFace(50, 60, 4, { rotation: { x: Math.PI / 2 }, position: { x: -25, y: -6.1, z: -30 } }),
    ...dedicated.map((t) => t.mesh),
    createText(font, '专线网络接入区', 'rgb(210, 178, 124)', { position: { y: -3, z: 25 } })
  );
  group1.position.x = -60;

  // Mobile-network access zone
  const electronics = createMachine(electronicsTexture, { position: { x: 26, y: -5 } });
  const mobile = [
    createTube('mobile-1', tubeCanvas, [[0, -5, 10], [15, -5, 0], [56, -5, 0], [71, -5, 10]]),
    createTube('mobile-2', tubeCanvas, [[0, -5, -10], [15, -5, 0], [56, -5, 0], [71, -5, -10]]),
  ];
  tubes.push(...mobile);
  const group2 = new THREE.Group();
  group2.name = 'zone:mobile';
  group2.add(
    cloneWith(earth, { position: { x: 0, z: -10, y: -1 } }),
    cloneWith(machine, { position: { x: 0, y: -5, z: 10 } }),
    electronics,
    cloneWith(electronics, { position: { x: 45, y: -5 } }),
    ...mobile.map((t) => t.mesh),
    computer1,
    cloneWith(computer1, { position: { z: -5 } }),
    createFace(100, 56, 2, { rotation: { x: Math.PI / 2 }, position: { x: -13, y: -6.1, z: -28 } }),
    createText(font, '移动网络接入区', 'rgb(216, 120, 133)', { position: { x: 39, y: -3, z: 22 } })
  );
  scene.add(group1, group2);

  // Labels and alert beam (rendered without bloom)
  const label1 = createSpriteLabel('专线网络接入区', ['区域机器总数：100', '高风险漏洞机器总数：10', '高风险漏洞机器占比：10%'], { position: { x: -65, y: 23 } });
  const label2 = createSpriteLabel('移动网络接入区', ['区域机器总数：59', '低风险漏洞机器总数：5', '低风险漏洞机器占比：8%'], { position: { x: 36, y: 23 } });
  const beam = createLightBeam(gradientTexture, 100, 56, 2, 'red', {
    scale: { z: 10 },
    rotation: { x: Math.PI / 2 },
    position: { x: -13, y: 3.9, z: -28 },
  });
  beam.name = 'alert-beam';
  normalScene.add(label1, label2, beam);

  const composers = createComposers(renderer, scene, normalScene, camera, width, height);
  const bloomLayer = new THREE.Layers();
  bloomLayer.set(BLOOM_LAYER);
  const savedMaterials = new Map();

  function darken(obj) {
    if ((obj.isMesh || obj.isSprite) && !bloomLayer.test(obj.layers)) {
      savedMaterials.set(obj, obj.material);
      obj.material = obj.isSprite ? BLACK_SPRITE : BLACK;
    }
  }
  function restore(obj) {
    const material = savedMaterials.get(obj);
    if (material) obj.material = material;
  }

  function render() {
    controls.update();
    scene.traverse(darken);
    composers.bloomComposer.render();
    scene.traverse(restore);
    savedMaterials.clear();
    composers.finalComposer.render();
  }

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composers.setSize(w, h);
  }

  return {
    tubes,
    setBeamOpacity(value) {
      beam.material[1].opacity = value;
    },
    render,
    resize,
    three: { renderer, scene, normalScene, camera, controls },
  };
}
