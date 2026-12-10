import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { TTFLoader } from "three/addons/loaders/TTFLoader.js";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";

export const TUBE_DEFINITIONS = Object.freeze([
  { id: "dedicated-1", zone: "dedicated", points: [[-15, -5, 0], [15, -5, 0]] },
  { id: "dedicated-2", zone: "dedicated", points: [[-15, -5, 15], [15, -5, 15]] },
  { id: "dedicated-3", zone: "dedicated", points: [[-15, -5, -20], [15, -5, -20]] },
  { id: "dedicated-4", zone: "dedicated", points: [[-15, -5, 15], [-15, -5, -40], [40, -5, -40], [40, -5, -10], [60, -5, -10]] },
  { id: "dedicated-5", zone: "dedicated", points: [[15, -5, 15], [15, -5, -35], [30, -5, -35], [30, -5, 10], [60, -5, 10]] },
  { id: "mobile-1", zone: "mobile", points: [[0, -5, 10], [15, -5, 0], [56, -5, 0], [71, -5, 10]] },
  { id: "mobile-2", zone: "mobile", points: [[0, -5, -10], [15, -5, 0], [56, -5, 0], [71, -5, -10]] },
]);

function applyTransform(object, configuration = {}) {
  if (configuration.position) object.position.set(...configuration.position);
  if (configuration.rotation) object.rotation.set(...configuration.rotation);
  if (configuration.scale) object.scale.set(...configuration.scale);
  return object;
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

function createZoneFace(width, height, arc, position) {
  const geometry = new THREE.ShapeGeometry(createArcRect(width, height, arc), 32);
  const material = new THREE.MeshBasicMaterial({
    color: 0x334249,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.82,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(...position);

  const outlinePoints = createArcRect(width, height, arc).getPoints(32);
  const outlineGeometry = new THREE.BufferGeometry().setFromPoints(outlinePoints);
  const outline = new THREE.LineLoop(outlineGeometry, new THREE.LineBasicMaterial({
    color: 0x587079,
    transparent: true,
    opacity: 0.35,
  }));
  outline.position.z = 0.03;
  mesh.add(outline);
  return mesh;
}

function createEarth(texture, position) {
  const material = new THREE.MeshBasicMaterial({ map: texture });
  const earth = new THREE.Mesh(new THREE.SphereGeometry(5, 64, 64), material);
  earth.position.set(...position);
  earth.layers.enable(1);
  return earth;
}

function createMachine(texture, position, rotation = [0, 0, 0]) {
  const geometry = new THREE.CylinderGeometry(5, 5, 2, 64);
  const capMaterial = new THREE.MeshBasicMaterial({ map: texture });
  const sideMaterial = new THREE.MeshBasicMaterial({ color: 0x1296db });
  const machine = new THREE.Mesh(geometry, [sideMaterial, capMaterial, capMaterial]);
  machine.position.set(...position);
  machine.rotation.set(...rotation);
  return machine;
}

function createTubeTexture(brightImage, darkImage) {
  const canvas = document.createElement("canvas");
  canvas.width = brightImage.width + darkImage.width * 7;
  canvas.height = Math.max(brightImage.height, darkImage.height);
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(brightImage, 0, 0);
  let x = brightImage.width;
  for (let index = 0; index < 7; index += 1) {
    context.drawImage(darkImage, x, 0);
    x += darkImage.width;
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createTube(definition, baseTexture) {
  const path = new THREE.CurvePath();
  const points = definition.points.map((point) => new THREE.Vector3(...point));
  for (let index = 0; index < points.length - 1; index += 1) {
    path.curves.push(new THREE.LineCurve3(points[index], points[index + 1]));
  }
  const geometry = new THREE.TubeGeometry(path, 64, 0.3);
  const texture = baseTexture.clone();
  texture.needsUpdate = true;
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(1, 1);
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = definition.id;
  mesh.userData = { id: definition.id, zone: definition.zone, rate: 0, initialOffset: 0 };
  return {
    id: definition.id,
    zone: definition.zone,
    label: definition.id,
    rate: 0,
    initialOffset: 0,
    texture,
    mesh,
  };
}

function createText(font, text, color, position) {
  const geometry = new TextGeometry(text, {
    font,
    size: 3,
    height: 1,
    curveSegments: 12,
    bevelEnabled: false,
  });
  geometry.center();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
  mesh.position.set(...position);
  return mesh;
}

function roundedRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
}

function createZoneLabel(title, statistics, accent, position) {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 400;
  const context = canvas.getContext("2d");
  roundedRect(context, 8, 8, 704, 384, 20);
  context.fillStyle = "rgba(29, 37, 39, 0.92)";
  context.fill();
  context.strokeStyle = "rgba(196, 178, 150, 0.32)";
  context.lineWidth = 2;
  context.stroke();
  roundedRect(context, 8, 8, 704, 102, 20);
  context.fillStyle = accent;
  context.fill();
  context.fillStyle = "rgba(255, 255, 255, 0.96)";
  context.font = '34px "Machine Room", sans-serif';
  context.fillText(title, 48, 73);
  context.font = '25px "Machine Room", sans-serif';
  statistics.forEach((line, index) => {
    context.fillStyle = index === 1 ? "#efd5b4" : "rgba(231, 237, 235, 0.88)";
    context.fillText(line, 48, 166 + index * 70);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.position.set(...position);
  sprite.scale.set(27, 15, 1);
  return sprite;
}

function createLightBeam(texture) {
  const geometry = new THREE.ExtrudeGeometry(createArcRect(100, 56, 2), {
    steps: 32,
    depth: 1,
    bevelEnabled: false,
  });
  const bottomMaterial = new THREE.MeshBasicMaterial({ visible: false });
  const sideMaterial = new THREE.MeshBasicMaterial({
    map: texture,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: true,
    color: 0xff334f,
  });
  const beam = new THREE.Mesh(geometry, [bottomMaterial, sideMaterial]);
  applyTransform(beam, {
    scale: [1, 1, 10],
    rotation: [Math.PI / 2, 0, 0],
    position: [-13, 3.9, -28],
  });
  return { beam, sideMaterial };
}

function createComposers(renderer, scene, overlayScene, camera, width, height) {
  const size = new THREE.Vector2(width, height);
  const bloomComposer = new EffectComposer(renderer);
  bloomComposer.renderToScreen = false;
  bloomComposer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(size, 0.5, 0.1, 0.2);
  bloomComposer.addPass(bloomPass);

  const finalComposer = new EffectComposer(renderer);
  finalComposer.addPass(new RenderPass(scene, camera));
  const overlayPass = new RenderPass(overlayScene, camera);
  overlayPass.clear = false;
  finalComposer.addPass(overlayPass);
  const blendPass = new ShaderPass(new THREE.ShaderMaterial({
    uniforms: {
      baseTexture: { value: null },
      bloomTexture: { value: bloomComposer.renderTarget2.texture },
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
        gl_FragColor = texture2D(baseTexture, vUv) + texture2D(bloomTexture, vUv);
      }
    `,
  }), "baseTexture");
  blendPass.needsSwap = true;
  finalComposer.addPass(blendPass);
  finalComposer.addPass(new OutputPass());
  return { bloomComposer, finalComposer, bloomPass };
}

export async function createMachineRoom(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b171c);
  scene.fog = new THREE.FogExp2(0x0b171c, 0.0022);
  const overlayScene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1200);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;
  renderer.domElement.setAttribute("aria-label", "Orbitable 3D machine-room topology");
  renderer.domElement.setAttribute("role", "img");
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.autoRotate = false;
  controls.minDistance = 35;
  controls.maxDistance = 440;
  controls.maxPolarAngle = Math.PI * 0.49;
  scene.add(new THREE.AmbientLight(0xffffff));
  const alertLight = new THREE.PointLight(0xff223f, 10);
  alertLight.position.set(0, 50, 0);
  scene.add(alertLight);

  const grid = new THREE.GridHelper(250, 50, 0x2d4b52, 0x1b3037);
  grid.position.set(0, -6.35, -8);
  grid.material.transparent = true;
  grid.material.opacity = 0.28;
  grid.material.depthWrite = false;
  scene.add(grid);

  const loader = new THREE.TextureLoader();
  const [earthTexture, moveTexture, electronicsTexture, gradientTexture, brightTube, darkTube, fontData] = await Promise.all([
    loader.loadAsync("./public/3d/earth.png"),
    loader.loadAsync("./public/3d/move.png"),
    loader.loadAsync("./public/3d/electronics.png"),
    loader.loadAsync("./public/3d/gradient.png"),
    loader.loadAsync("./public/3d/2.png"),
    loader.loadAsync("./public/3d/1.png"),
    new TTFLoader().loadAsync("./public/fontFamily/simhei.ttf"),
  ]);
  for (const texture of [earthTexture, moveTexture, electronicsTexture, gradientTexture]) {
    texture.colorSpace = THREE.SRGBColorSpace;
  }
  await document.fonts.load('34px "Machine Room"', "专线网络接入区移动网络接入区");
  const baseTubeTexture = createTubeTexture(brightTube.image, darkTube.image);
  const font = new FontLoader().parse(fontData);

  const dedicatedGroup = new THREE.Group();
  dedicatedGroup.name = "dedicated-network-zone";
  dedicatedGroup.position.x = -60;
  const mobileGroup = new THREE.Group();
  mobileGroup.name = "mobile-network-zone";

  const dedicatedEarth = createEarth(earthTexture, [-15, -1, 0]);
  const dedicatedEarthClone = dedicatedEarth.clone();
  dedicatedEarthClone.position.set(15, -1, 0);
  const dedicatedMachine = createMachine(moveTexture, [15, -5, -20]);
  const dedicatedMachineClone = dedicatedMachine.clone();
  dedicatedMachineClone.position.set(-15, 0, 0);
  const dedicatedMachineLower = dedicatedMachine.clone();
  applyTransform(dedicatedMachineLower, { rotation: [Math.PI / 2, 0, 0], position: [-15, -1, 15] });
  const dedicatedMachineLowerClone = dedicatedMachineLower.clone();
  dedicatedMachineLowerClone.position.set(15, -1, 15);
  dedicatedGroup.add(
    dedicatedEarth,
    dedicatedEarthClone,
    dedicatedMachine,
    dedicatedMachineClone,
    dedicatedMachineLower,
    dedicatedMachineLowerClone,
    createZoneFace(50, 60, 4, [-25, -6.1, -30]),
  );

  const mobileEarth = createEarth(earthTexture, [0, -1, -10]);
  const mobileMachine = createMachine(moveTexture, [0, -5, 10]);
  const electronicsMachine = createMachine(electronicsTexture, [26, -5, 0]);
  const electronicsMachineClone = electronicsMachine.clone();
  electronicsMachineClone.position.set(45, -5, 0);
  mobileGroup.add(
    mobileEarth,
    mobileMachine,
    electronicsMachine,
    electronicsMachineClone,
    createZoneFace(100, 56, 2, [-13, -6.1, -28]),
  );

  const tubes = TUBE_DEFINITIONS.map((definition) => createTube(definition, baseTubeTexture));
  for (const tube of tubes) {
    const group = tube.zone === "dedicated" ? dedicatedGroup : mobileGroup;
    group.add(tube.mesh);
  }

  dedicatedGroup.add(createText(font, "专线网络接入区", "rgb(210, 178, 124)", [0, -3, 25]));
  mobileGroup.add(createText(font, "移动网络接入区", "rgb(216, 120, 133)", [39, -3, 22]));
  scene.add(dedicatedGroup, mobileGroup);

  const dedicatedLabel = createZoneLabel(
    "专线网络接入区",
    ["区域机器总数：100", "高风险漏洞机器总数：10", "高风险漏洞机器占比：10%"],
    "rgba(161, 89, 41, 0.94)",
    [-65, 23, 0],
  );
  const mobileLabel = createZoneLabel(
    "移动网络接入区",
    ["区域机器总数：59", "低风险漏洞机器总数：5", "低风险漏洞机器占比：8%"],
    "rgba(161, 89, 41, 0.94)",
    [36, 23, 0],
  );
  const { beam, sideMaterial } = createLightBeam(gradientTexture);
  overlayScene.add(dedicatedLabel, mobileLabel, beam);

  new GLTFLoader().loadAsync("./public/com/computer.gltf").then((gltf) => {
    const colors = [0x999999, 0x6e6970, 0x7fffd4, 0xffe4c4, 0xfaebd7, 0xa9a9a9, 0x5f9ea0, 0x6495ed];
    gltf.scene.traverse((child) => {
      if (!child.isMesh) return;
      child.material = new THREE.MeshBasicMaterial({ color: colors.pop() ?? 0x8ba2aa });
      if (colors.length === 1) {
        const edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(child.geometry),
          new THREE.LineBasicMaterial({ color: 0xdcdcdc }),
        );
        child.add(edges);
      }
    });
    gltf.scene.scale.set(150, 150, 150);
    gltf.scene.position.set(71, -6, 15);
    const secondComputer = gltf.scene.clone(true);
    secondComputer.position.z = -5;
    mobileGroup.add(gltf.scene, secondComputer);
  }).catch((error) => {
    console.warn("Computer model could not be loaded; the network map remains available.", error);
  });

  const width = Math.max(container.clientWidth, 1);
  const height = Math.max(container.clientHeight, 1);
  const { bloomComposer, finalComposer, bloomPass } = createComposers(renderer, scene, overlayScene, camera, width, height);
  const bloomLayer = new THREE.Layers();
  bloomLayer.set(1);
  const darkMeshMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const darkLineMaterial = new THREE.LineBasicMaterial({ color: 0x000000 });
  const darkSpriteMaterial = new THREE.SpriteMaterial({ color: 0x000000 });
  const originalMaterials = new Map();

  function darkenNonBloomed(object) {
    if (!(object.isMesh || object.isLine || object.isSprite) || bloomLayer.test(object.layers)) return;
    originalMaterials.set(object.uuid, object.material);
    if (object.isSprite) object.material = darkSpriteMaterial;
    else if (object.isLine) object.material = darkLineMaterial;
    else object.material = darkMeshMaterial;
  }

  function restoreMaterial(object) {
    const material = originalMaterials.get(object.uuid);
    if (!material) return;
    object.material = material;
    originalMaterials.delete(object.uuid);
  }

  let userAdjustedCamera = false;
  controls.addEventListener("start", () => {
    userAdjustedCamera = true;
  });

  function fitCamera() {
    const aspect = Math.max(camera.aspect, 0.35);
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const distanceForHeight = 92 / (2 * Math.tan(halfFov));
    const distanceForWidth = 182 / (2 * Math.tan(halfFov) * aspect);
    const distance = Math.max(distanceForHeight, distanceForWidth) * 1.06;
    const target = new THREE.Vector3(-3, -3, -8);
    const viewDirection = new THREE.Vector3(-0.18, 0.48, 1).normalize();
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(viewDirection, distance);
    camera.lookAt(target);
    controls.update();
  }

  function resize() {
    const nextWidth = Math.max(container.clientWidth, 1);
    const nextHeight = Math.max(container.clientHeight, 1);
    renderer.setSize(nextWidth, nextHeight, false);
    camera.aspect = nextWidth / nextHeight;
    camera.updateProjectionMatrix();
    bloomComposer.setSize(nextWidth, nextHeight);
    finalComposer.setSize(nextWidth, nextHeight);
    bloomPass.resolution.set(nextWidth, nextHeight);
    if (!userAdjustedCamera) fitCamera();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  function render(elapsedTime) {
    controls.update();
    sideMaterial.opacity = 0.25 + 0.65 * (0.5 + 0.5 * Math.cos((elapsedTime * Math.PI * 2) / 1.6));
    scene.traverse(darkenNonBloomed);
    bloomComposer.render();
    scene.traverse(restoreMaterial);
    finalComposer.render();
  }

  return {
    scene,
    overlayScene,
    camera,
    renderer,
    controls,
    tubes,
    render,
    resize,
    dispose() {
      resizeObserver.disconnect();
      controls.dispose();
      bloomComposer.dispose();
      finalComposer.dispose();
      renderer.dispose();
    },
  };
}
