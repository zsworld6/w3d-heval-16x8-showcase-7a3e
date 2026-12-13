import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const assets = './source/v4-vue/public/';
const routes = {
  'dedicated-core': [[-75, -5, 0], [-45, -5, 0]],
  'dedicated-front': [[-75, -5, 15], [-45, -5, 15]],
  'dedicated-back': [[-75, -5, -20], [-45, -5, -20]],
  'uplink-north': [[-75, -5, 15], [-75, -5, -40], [-20, -5, -40], [-20, -5, -10], [0, -5, -10]],
  'uplink-south': [[-45, -5, 15], [-45, -5, -35], [-30, -5, -35], [-30, -5, 10], [0, -5, 10]],
  'mobile-front': [[0, -5, 10], [15, -5, 0], [56, -5, 0], [71, -5, 10]],
  'mobile-back': [[0, -5, -10], [15, -5, 0], [56, -5, 0], [71, -5, -10]],
};
export const linkIds = Object.keys(routes);

const basic = (color, options) => new THREE.MeshBasicMaterial({ color, ...options });

function roundedRectangle(width, depth, radius) {
  const left = -width / 2;
  const right = width / 2;
  const top = depth / 2;
  const bottom = -depth / 2;
  const shape = new THREE.Shape();
  shape.moveTo(left + radius, bottom);
  shape.lineTo(right - radius, bottom);
  shape.quadraticCurveTo(right, bottom, right, bottom + radius);
  shape.lineTo(right, top - radius);
  shape.quadraticCurveTo(right, top, right - radius, top);
  shape.lineTo(left + radius, top);
  shape.quadraticCurveTo(left, top, left, top - radius);
  shape.lineTo(left, bottom + radius);
  shape.quadraticCurveTo(left, bottom, left + radius, bottom);
  return shape;
}

function buildZone(scene, centerX, centerZ, width, depth, colors) {
  const shape = roundedRectangle(width, depth, 2.5);
  const platform = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 1.8, bevelEnabled: false }), [basic(colors.top), basic(colors.side)]);
  platform.rotation.x = -Math.PI / 2;
  platform.position.set(centerX, -8.2, centerZ);
  scene.add(platform);

  const border = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(roundedRectangle(width - 0.5, depth - 0.5, 2.25).getPoints(8)),
    new THREE.LineBasicMaterial({ color: colors.edge }),
  );
  border.position.z = 1.85;
  platform.add(border);

  const marks = [];
  for (let column = -width / 2 + 5; column < width / 2 - 2; column += 5) {
    for (let row = -depth / 2 + 5; row < depth / 2 - 2; row += 5) {
      marks.push(column, row, 1.84);
    }
  }
  const dots = new THREE.BufferGeometry();
  dots.setAttribute('position', new THREE.Float32BufferAttribute(marks, 3));
  platform.add(new THREE.Points(dots, new THREE.PointsMaterial({ color: colors.edge, opacity: 0.42, transparent: true, size: 1.25, sizeAttenuation: false })));
}

function trailImage() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 8;
  const context = canvas.getContext('2d');
  for (let start = 0; start < canvas.width; start += 128) {
    const gradient = context.createLinearGradient(start, 0, start + 128, 0);
    gradient.addColorStop(0, '#16a9c4');
    gradient.addColorStop(0.40, '#22b9d5');
    gradient.addColorStop(0.64, '#4be5ff');
    gradient.addColorStop(0.78, '#dcffff');
    gradient.addColorStop(0.85, '#dcffff');
    gradient.addColorStop(0.89, '#31c9ee');
    gradient.addColorStop(1, '#16a9c4');
    context.fillStyle = gradient;
    context.fillRect(start, 0, 128, 8);
  }
  return canvas;
}

function createLinks(scene) {
  const image = trailImage();
  const textures = new Map();
  for (const [id, positions] of Object.entries(routes)) {
    const path = new THREE.CurvePath();
    const points = positions.map(position => new THREE.Vector3(...position));
    for (let index = 1; index < points.length; index++) {
      path.add(new THREE.LineCurve3(points[index - 1], points[index]));
    }
    const texture = new THREE.CanvasTexture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(path, 96, 0.43, 8), basic('#fff', { map: texture }));
    mesh.name = id;
    mesh.layers.enable(1);
    scene.add(mesh);
    textures.set(id, texture);
  }
  return textures;
}

function buildBeam(scene) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { intensity: { value: 0.6 } },
    vertexShader: `varying float height;
      void main() { height = position.z / 10.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying float height; uniform float intensity;
      void main() { gl_FragColor = vec4(0.88, 0.19, 0.29, intensity * pow(max(1.0 - height, 0.0), 2.4)); }`,
  });
  const geometry = new THREE.ExtrudeGeometry(roundedRectangle(100, 56, 2.5), { depth: 10, bevelEnabled: false });
  const beam = new THREE.Mesh(geometry, [basic('#000', { visible: false }), material]);
  beam.name = 'alert-beam';
  beam.position.set(37, -6.35, 0);
  beam.rotation.x = -Math.PI / 2;
  beam.renderOrder = 2;
  scene.add(beam);
  return material.uniforms.intensity;
}

async function addDevices(scene) {
  const loader = new THREE.TextureLoader();
  const [earthTexture, machineTexture, electronicsTexture, computer] = await Promise.all([
    loader.loadAsync(`${assets}3d/earth.png`),
    loader.loadAsync(`${assets}3d/move.png`),
    loader.loadAsync(`${assets}3d/electronics.png`),
    new GLTFLoader().loadAsync(`${assets}com/computer.gltf`),
  ]);
  for (const texture of [earthTexture, machineTexture, electronicsTexture]) texture.colorSpace = THREE.SRGBColorSpace;
  const sphere = new THREE.SphereGeometry(5, 40, 28);
  for (const [positionX, positionZ] of [[-75, 0], [-45, 0], [0, -10]]) {
    const earth = new THREE.Mesh(sphere, basic('#fff', { map: earthTexture }));
    earth.position.set(positionX, -1, positionZ);
    earth.layers.enable(1);
    scene.add(earth);
    const ring = new THREE.Mesh(new THREE.RingGeometry(5.6, 5.88, 40), basic('#4c9cb2', { side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(positionX, -6.32, positionZ);
    scene.add(ring);
  }

  const cylinder = new THREE.CylinderGeometry(5, 5, 2.5, 40);
  for (const [positionX, positionZ, upright, electronics] of [
    [-75, -20, false, false], [-45, -20, false, false], [-75, 15, true, false], [-45, 15, true, false],
    [0, 10, false, false], [26, 0, false, true], [45, 0, false, true],
  ]) {
    const cap = basic('#e2f8ff', { map: electronics ? electronicsTexture : machineTexture });
    const mesh = new THREE.Mesh(cylinder, [basic(electronics ? '#6a86ad' : '#208db7'), cap, cap]);
    mesh.position.set(positionX, upright ? -1 : -5, positionZ);
    if (upright) mesh.rotation.x = Math.PI / 2;
    scene.add(mesh);
  }

  const palette = ['#8d99a8', '#7e8494', '#7fffd4', '#ffe4c4', '#faebd7', '#a9a9a9', '#5f9ea0', '#6495ed'];
  computer.scene.traverse(child => {
    if (!child.isMesh) return;
    child.material = basic(palette.pop() ?? '#78889e');
    if (palette.length === 1) {
      child.add(new THREE.LineSegments(new THREE.EdgesGeometry(child.geometry), new THREE.LineBasicMaterial({ color: '#dcdcdc' })));
    }
  });
  computer.scene.scale.setScalar(150);
  computer.scene.position.set(71, -6, 15);
  const second = computer.scene.clone();
  second.position.z = -5;
  scene.add(computer.scene, second);
}

function createComposers(scene, camera, renderer) {
  const bloomLayer = new THREE.Layers();
  bloomLayer.set(1);
  const black = basic('#000');
  const hidden = new Map();
  const bloom = new EffectComposer(renderer);
  bloom.renderToScreen = false;
  bloom.addPass(new RenderPass(scene, camera));
  bloom.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.65, 0.34, 0.33));

  const final = new EffectComposer(renderer);
  final.addPass(new RenderPass(scene, camera));
  final.addPass(new ShaderPass(new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, bloomTexture: { value: bloom.readBuffer.texture } },
    vertexShader: `varying vec2 uvScreen;
      void main() { uvScreen = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D bloomTexture; varying vec2 uvScreen;
      void main() {
        vec4 base = texture2D(tDiffuse, uvScreen);
        vec3 glow = max(texture2D(bloomTexture, uvScreen).rgb - base.rgb, 0.0);
        float alpha = max(base.a, clamp(max(max(glow.r, glow.g), glow.b) * 2.5, 0.0, 1.0));
        gl_FragColor = vec4((base.rgb + glow) / max(alpha, 0.0001), alpha);
        #include <colorspace_fragment>
      }`,
  })));

  return {
    resize(width, height, ratio) {
      bloom.setPixelRatio(ratio * 0.55);
      final.setPixelRatio(ratio);
      bloom.setSize(width, height);
      final.setSize(width, height);
    },
    render() {
      scene.traverse(object => {
        if (!object.material || bloomLayer.test(object.layers)) return;
        hidden.set(object, [object.material, object.visible]);
        if (object.isMesh && object.name !== 'alert-beam') object.material = black;
        else object.visible = false;
      });
      try {
        bloom.render();
      } finally {
        for (const [object, [material, visible]] of hidden) {
          object.material = material;
          object.visible = visible;
        }
        hidden.clear();
      }
      final.render();
    },
  };
}

export async function createRoom(container, labels) {
  const scene = new THREE.Scene();
  buildZone(scene, -60, 0, 50, 60, { top: '#233e4c', side: '#162d3a', edge: '#528b9d' });
  buildZone(scene, 37, 0, 100, 56, { top: '#3b3447', side: '#2a2638', edge: '#986b85' });
  const textures = createLinks(scene);
  const intensity = buildBeam(scene);
  await addDevices(scene);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: false });
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.setAttribute('aria-label', 'Machine room. Drag to orbit and scroll or pinch to zoom.');
  container.append(renderer.domElement);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 550);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.minZoom = 0.55;
  controls.maxZoom = 3;
  controls.maxPolarAngle = Math.PI / 2 - 0.06;
  const composers = createComposers(scene, camera, renderer);
  const projection = new THREE.Vector3();
  const anchors = [new THREE.Vector3(-61, 12, -15), new THREE.Vector3(34, 12, -15)];
  let width;
  let height;
  let dirty = true;
  let previousTime;
  let previousData;
  let previousElapsed;

  function resize() {
    const nextWidth = container.clientWidth;
    const nextHeight = container.clientHeight;
    if (!nextWidth || !nextHeight || (width === nextWidth && height === nextHeight)) return;
    const firstFrame = width === undefined;
    width = nextWidth;
    height = nextHeight;
    const compact = width < 520;
    const aspect = width / height;
    if (firstFrame) {
      controls.target.set(0, 3, -7);
      camera.position.copy(controls.target).add(new THREE.Vector3(...(compact ? [98, 130, 116] : [20, 112, 154])));
      controls.update();
    }
    const halfHeight = Math.max(102 / aspect, compact ? 80 : 41);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    const ratio = Math.min(window.devicePixelRatio, compact ? 1.25 : 1.5);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composers.resize(width, height, ratio);
    dirty = true;
  }

  controls.addEventListener('change', () => { dirty = true; });
  new ResizeObserver(resize).observe(container);
  resize();

  return {
    render(data, { elapsed, flowTime }) {
      if (!dirty && previousTime === flowTime && previousData === data && previousElapsed === elapsed) return;
      if (previousTime !== flowTime || previousData !== data) {
        for (const [id, texture] of textures) {
          const config = data?.get(id);
          texture.offset.x = config ? config.initialOffset - config.rate * flowTime : 0;
        }
      }
      intensity.value = 0.32 + 0.28 * (1 + Math.cos(Math.PI * elapsed)) / 2;
      composers.render();
      if (dirty) {
        labels.forEach((label, index) => {
          projection.copy(anchors[index]).project(camera);
          const margin = label.offsetWidth / 2 + 6;
          const screenX = (1 + projection.x) * width / 2;
          const screenY = (1 - projection.y) * height / 2;
          label.style.left = `${THREE.MathUtils.clamp(screenX, margin, width - margin)}px`;
          label.style.top = `${THREE.MathUtils.clamp(screenY, label.offsetHeight + 9, height - 30)}px`;
          label.style.visibility = projection.z > 1 || projection.z < -1 ? 'hidden' : 'visible';
        });
      }
      dirty = false;
      previousData = data;
      previousTime = flowTime;
      previousElapsed = elapsed;
    },
  };
}
