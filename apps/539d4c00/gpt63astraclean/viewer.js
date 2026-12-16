import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

export function createViewer(canvas, axes, onSelect, onMove) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 500);
  const orbit = new OrbitControls(camera, canvas);
  orbit.minDistance = 1;
  orbit.maxDistance = 80;
  orbit.maxPolarAngle = Math.PI / 1.6;
  const transform = new TransformControls(camera, canvas);
  transform.setSize(0.82);
  transform.addEventListener('dragging-changed', event => { orbit.enabled = !event.value; });
  transform.addEventListener('objectChange', onMove);
  const models = new THREE.Group();
  const route = new THREE.Group();
  const light = new THREE.DirectionalLight(0xfff9f8, 3.2);
  light.position.set(-4, 9, 5);
  const rim = new THREE.DirectionalLight(0xfff5ff, 1.3);
  rim.position.set(1, 3, -5);
  scene.add(light, rim, new THREE.HemisphereLight(0xffffff, 0xe7dffa, 1.7), models, route, transform);
  const floor = makeGrid();
  scene.add(floor);
  let selected, moving = false, dark = false, sky = false;
  const skies = new Map();
  function background() {
    scene.background = new THREE.Color(dark ? '#191929' : '#f1f2fc');
    floor.material.uniforms.tint.value.set(dark ? '#8685bc' : '#9799c4');
    if (!sky) return;
    const name = dark ? 'kloppenheim_02_puresky_2k' : 'kloofendal_28d_misty_puresky_2k';
    if (!skies.has(name)) {
      skies.set(name, null);
      new RGBELoader().load(`./source/public/assets/${name}.hdr`, texture => {
        texture.mapping = THREE.EquirectangularReflectionMapping;
        skies.set(name, texture);
        background();
      });
    }
    if (skies.get(name)) scene.background = skies.get(name);
  }
  background();

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const mobile = matchMedia('(max-width:780px)').matches;
    const span = Math.max(10.4, width / Math.max(200, height - (mobile ? 135 : 190)) * 6.35);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(span * height / width / 28));
    camera.setViewOffset(width, height, 0, mobile ? 35 : 62, width, height);
    renderer.setSize(width, height, false);
    route.children[0]?.material.resolution.set(width, height);
  }
  new ResizeObserver(resize).observe(canvas);
  function reset() {
    orbit.target.set(0, .3, 0);
    camera.position.set(6.6, 6.7, 11).setLength(14).add(orbit.target);
    orbit.update();
    resize();
  }

  const ray = new THREE.Raycaster();
  ray.params.Points.threshold = .05;
  const down = new THREE.Vector2();
  canvas.addEventListener('pointerdown', event => down.set(event.clientX,event.clientY));
  canvas.addEventListener('pointerup', event => {
    if (event.button !== 0 || transform.axis || down.distanceTo(new THREE.Vector2(event.clientX,event.clientY)) > 4) return;
    const bounds = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((event.clientX - bounds.left) / bounds.width * 2 - 1,
      1 - (event.clientY - bounds.top) / bounds.height * 2), camera);
    let hit = ray.intersectObjects(models.children)[0]?.object;
    if (!hit) return;
    while (hit.parent !== models) hit = hit.parent;
    onSelect(hit.name);
  });

  function translate(enabled) {
    moving = enabled;
    if (moving) transform.attach(selected);
    else transform.detach();
  }

  function select(root, frames, color) {
    selected = root;
    translate(moving);
    route.children.forEach(item => {
      item.material.map?.dispose();
      item.material.dispose();
      if (item.isLine2) item.geometry.dispose();
    });
    route.clear();
    if (!root) return;
    const points = frames.map(frame => new THREE.Vector3(...frame.position));
    const line = new Line2(new LineGeometry().setPositions(frames.flatMap(frame => frame.position)),
      new LineMaterial({ color, dashed:true, linewidth:2.5, dashSize:.095, gapSize:.065 }));
    line.material.resolution.set(canvas.clientWidth, canvas.clientHeight);
    line.computeLineDistances();
    route.add(line);
    for (const point of points) {
      const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: disc(color), transparent:true }));
      marker.scale.setScalar(.22);
      marker.position.copy(point);
      route.add(marker);
    }
  }

  function add(root) {
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(3.9,3.9),
      new THREE.MeshBasicMaterial({map:disc(null),transparent:true,depthWrite:false}));
    shade.rotation.x = -Math.PI / 2;
    shade.raycast = () => {};
    scene.add(shade);
    models.add(root);
    root.userData.shade = shade;
  }

  function remove(root) {
    const shade = root.userData.shade;
    shade.removeFromParent();
    root.removeFromParent();
    root.add(shade);
    root.traverse(child => {
      child.geometry?.dispose();
      if (!child.material) return;
      for (const material of [child.material].flat()) {
        for (const property of Object.values(material)) {
          if (property?.isTexture) property.dispose();
        }
        material.dispose();
      }
    });
  }

  function render() {
    for (const root of models.children) {
      const shade = root.userData.shade;
      shade.position.copy(root.position);
      shade.position.y = -.005;
      shade.material.opacity = .42 / (1 + Math.abs(root.position.y) * 2);
    }
    renderer.render(scene, camera);
    drawAxes(axes, camera);
  }
  function screenshot() {
    render();
    const link = document.createElement('a');
    link.download = 'canvas-screenshot.png';
    link.href = canvas.toDataURL();
    link.click();
  }
  function shape(id, color) {
    const cube = id === 'demo-cube';
    const geometry = cube ? new RoundedBoxGeometry(1.7,1.7,1.7,4,.065) : new THREE.ConeGeometry(1.42,2,4).rotateY(Math.PI/4);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({color,roughness:.65,flatShading:!cube}));
    mesh.position.y = cube ? .85 : 1;
    return mesh;
  }
  return { add, remove, render, reset, select, translate, screenshot, shape,
    grid: enabled => floor.visible = enabled,
    sky: enabled => { sky = enabled; background(); },
    theme: enabled => { dark = enabled; background(); }
  };
}

function makeGrid() {
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide,
    uniforms:{tint:{value:new THREE.Color()}},
    vertexShader:`varying vec3 world;
      void main(){
        world = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
      }`,
    fragmentShader:`varying vec3 world;
      uniform vec3 tint;
      float grid(vec2 coord){
        vec2 dist = abs(fract(coord - .5) - .5) / fwidth(coord);
        return 1. - min(min(dist.x,dist.y),1.);
      }
      void main(){
        vec2 plane = world.xz;
        float fade = 1. - smoothstep(2.,13.,length(plane));
        float lines = grid(plane*2.)*.33 + grid(plane)*.24;
        gl_FragColor = vec4(tint,fade*lines);
        #include <colorspace_fragment>
      }`
  });
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(200,200),material);
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = -.01;
  return grid;
}

function disc(color) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  if (color) {
    context.fillStyle = 'white';
    context.strokeStyle = color;
    context.lineWidth = 19;
    context.beginPath();
    context.arc(64,64,52,0,Math.PI*2);
    context.fill();
    context.stroke();
  } else {
    const gradient = context.createRadialGradient(64,64,0,64,64,64);
    gradient.addColorStop(0,'#1c1045');
    gradient.addColorStop(.45,'#25134699');
    gradient.addColorStop(1,'#29144b00');
    context.fillStyle = gradient;
    context.fillRect(0,0,128,128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const lastView = new THREE.Quaternion();
function drawAxes(svg, camera) {
  if (lastView.equals(camera.quaternion)) return;
  lastView.copy(camera.quaternion);
  const inverse = camera.quaternion.clone().invert();
  svg.innerHTML = ['#ea566b','#19b482','#487ef0'].map((color,index) => {
    const direction = new THREE.Vector3().setComponent(index,30).applyQuaternion(inverse);
    return `<g transform="translate(${direction.x} ${-direction.y})" fill="${color}">
      <path d="M0 0l${-2*direction.x} ${2*direction.y}" stroke="${color}" stroke-width="2"/>
      <circle cx="${-2*direction.x}" cy="${2*direction.y}" r="4"/>
      <circle r="10"/><text fill="white" text-anchor="middle" y="4" font-size="11" font-weight="bold">${'XYZ'[index]}</text></g>`;
  }).join('');
}

export async function loadFile(file) {
  const extension = file.name.split('.').pop().toLowerCase();
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => /^(blob:|data:)/.test(url) ? url : 'data:,');
  let object;
  if (extension === 'obj') {
    const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
    object = new OBJLoader(manager).parse(await file.text());
  } else if (extension === 'fbx') {
    const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
    object = new FBXLoader(manager).parse(await file.arrayBuffer(), '');
  } else if (extension === 'glb' || extension === 'gltf') {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    object = (await new GLTFLoader(manager).parseAsync(await file.arrayBuffer(), '')).scene;
  } else if (extension === 'splat') {
    const { splats } = await import('./splats.js');
    object = splats(await file.arrayBuffer());
  } else throw new Error('Unsupported file');
  const bounds = new THREE.Box3().setFromObject(object);
  const extent = Math.max(...bounds.getSize(new THREE.Vector3()).toArray());
  if (!Number.isFinite(extent) || extent <= 0) throw new Error('Invalid bounds');
  const holder = new THREE.Group();
  const offset = bounds.getCenter(new THREE.Vector3());
  offset.y = bounds.min.y;
  const pivot = new THREE.Group();
  pivot.add(object);
  pivot.position.copy(offset).negate();
  holder.add(pivot);
  holder.scale.setScalar(1.6 / extent);
  return holder;
}
