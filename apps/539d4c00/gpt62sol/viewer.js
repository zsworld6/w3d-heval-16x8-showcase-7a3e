import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const colors = { 'demo-cube': '#b9a4ff', 'demo-pyramid': '#ffc292' };
const skyPaths = {
  dark: './source/public/assets/kloppenheim_02_puresky_2k.hdr',
  light: './source/public/assets/kloofendal_28d_misty_puresky_2k.hdr',
};

function groundGrid() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { tint: { value: new THREE.Color() } },
    vertexShader: `varying vec2 ground;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        ground = world.xz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `uniform vec3 tint;
      varying vec2 ground;
      float grid(float spacing) {
        vec2 cell = ground / spacing;
        vec2 width = max(fwidth(cell), vec2(.0001));
        vec2 line = abs(fract(cell - .5) - .5) / width;
        return 1. - smoothstep(.04, 1.1, min(line.x, line.y));
      }
      void main() {
        float fade = 1. - smoothstep(3., 16., length(ground));
        float detail = 1. - smoothstep(.045, .22, length(fwidth(ground)));
        gl_FragColor = vec4(tint, fade * max(grid(.5) * .35 * detail, grid(2.) * .55));
        #include <colorspace_fragment>
      }`,
  });
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), material);
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = -.045;
  grid.renderOrder = -3;
  return grid;
}

function accentShadow(color) {
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.8), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { tint: { value: new THREE.Color(color) } },
    vertexShader: `varying vec2 point;
      void main() {
        point = uv - .5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `uniform vec3 tint;
      varying vec2 point;
      void main() {
        float power = max(0., 1. - length(point) * 2.);
        gl_FragColor = vec4(tint, power * power * .37);
        #include <colorspace_fragment>
      }`,
  }));
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = -.025;
  plane.renderOrder = -2;
  return plane;
}

export function demoObject(id) {
  const model = new THREE.Group();
  const cube = id === 'demo-cube';
  const shape = cube ? new RoundedBoxGeometry(1.65, 1.65, 1.65, 3, .045) : new THREE.ConeGeometry(1.36, 2.02, 4);
  const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({
    color: cube ? '#9166ed' : '#e68c54',
    roughness: .52,
    metalness: .17,
    flatShading: !cube,
    emissive: cube ? '#342060' : '#512514',
    emissiveIntensity: .38,
  }));
  const edgeShape = cube ? new THREE.BoxGeometry(1.652, 1.652, 1.652) : shape;
  const edges = new THREE.EdgesGeometry(edgeShape);
  if (cube) edgeShape.dispose();
  mesh.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: colors[id], transparent: true, opacity: .82 })));
  mesh.rotation.y = cube ? -.18 : Math.PI / 4;
  mesh.position.y = cube ? .84 : 1.03;
  model.add(mesh);
  return model;
}

function makePath(frames, color) {
  const group = new THREE.Group();
  const points = frames.map(({ position }) => new THREE.Vector3(...position).add(new THREE.Vector3(0, .005, 0)));
  const path = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineDashedMaterial({
    color, transparent: true, opacity: .83, depthWrite: false, dashSize: .12, gapSize: .085,
  }));
  path.computeLineDistances();
  group.add(path);
  const ring = new THREE.RingGeometry(.09, .129, 24);
  const dot = new THREE.CircleGeometry(.045, 16);
  const material = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: .85, depthWrite: false });
  for (const point of points) {
    for (const geometry of [ring, dot]) {
      const node = new THREE.Mesh(geometry, material);
      node.rotation.x = -Math.PI / 2;
      node.position.copy(point);
      group.add(node);
    }
  }
  return group;
}

function axes(container) {
  const directions = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
  const axisColors = ['#ed8ca1', '#82d8ad', '#92affb'];
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 60 60');
  svg.innerHTML = '<circle cx="30" cy="30" r="26" fill="var(--badge-bg)" stroke="var(--line)"/>' +
    axisColors.map((color, index) => `<g><line x1="30" y1="30" stroke="${color}"/><text fill="${color}" text-anchor="middle" dominant-baseline="central">${'XYZ'[index]}</text></g>`).join('') +
    '<circle cx="30" cy="30" r="2.4" fill="var(--muted)" stroke="none"/>';
  container.append(svg);
  const arms = [...svg.querySelectorAll('g')];
  const inverse = new THREE.Quaternion();
  const vector = new THREE.Vector3();
  return (camera) => {
    inverse.copy(camera.quaternion).invert();
    directions.forEach((direction, index) => {
      vector.copy(direction).applyQuaternion(inverse);
      const angle = Math.atan2(vector.y, vector.x);
      const endX = Math.cos(angle);
      const endY = -Math.sin(angle);
      const length = 6 + 8 * Math.hypot(vector.x, vector.y);
      const [line, letter] = arms[index].children;
      line.setAttribute('x2', 30 + endX * length);
      line.setAttribute('y2', 30 + endY * length);
      letter.setAttribute('x', 30 + endX * (length + 7));
      letter.setAttribute('y', 30 + endY * (length + 7));
    });
  };
}

export function createViewer(stage, labelLayer, axisContainer, callbacks) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D scene');
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(39, 1, .02, 2000);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.minDistance = .05;
  orbit.maxDistance = 900;
  orbit.maxPolarAngle = Math.PI * .56;
  const transform = new TransformControls(camera, renderer.domElement);
  transform.setMode('translate');
  transform.setSize(.72);
  transform.addEventListener('dragging-changed', ({ value }) => {
    orbit.enabled = !value;
    if (value) callbacks.beginDrag();
  });
  transform.addEventListener('objectChange', callbacks.translate);
  const grid = groundGrid();
  const daylight = new THREE.HemisphereLight('#e6dfff', '#454069', 2.0);
  const key = new THREE.DirectionalLight('#fff0e3', 3.0);
  key.position.set(-4, 8, 4);
  const rim = new THREE.DirectionalLight('#bba6ff', 2.1);
  rim.position.set(2, 4, -6);
  const preview = new THREE.Group();
  const modelLayer = new THREE.Group();
  scene.add(grid, daylight, key, rim, preview, modelLayer, transform);

  const labels = new Map();
  const paths = new Map();
  const shadows = new Map();
  const hdrs = new Map();
  const drawAxes = axes(axisContainer);
  const projected = new THREE.Vector3();
  let skyRequest = 0;

  function resetView() {
    orbit.target.set(0, .25, -.24);
    camera.position.set(5.75, 5.3, 10.15);
    orbit.update();
  }

  function frame(object) {
    if (!object) return resetView();
    const bounds = new THREE.Box3().setFromObject(object);
    if (bounds.isEmpty()) return resetView();
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    const vertical = THREE.MathUtils.degToRad(camera.getEffectiveFOV() * .5);
    const angle = Math.min(vertical, Math.atan(Math.tan(vertical) * camera.aspect));
    const distance = Math.max(.4, sphere.radius / Math.sin(angle) * 1.2);
    orbit.target.copy(sphere.center);
    camera.position.copy(sphere.center).addScaledVector(new THREE.Vector3(.48, .36, .80).normalize(), distance);
    camera.far = Math.max(2000, distance * 6);
    camera.updateProjectionMatrix();
    orbit.maxDistance = Math.max(900, distance * 4);
    orbit.update();
  }

  function decorate(id, object, parent) {
    const element = document.createElement('span');
    element.className = 'object-label';
    element.style.setProperty('--model-color', colors[id]);
    element.append(document.createElement('i'), id);
    labelLayer.append(element);
    labels.set(object, { element, parent, height: id === 'demo-cube' ? 1.88 : 2.27 });
    const shadow = accentShadow(colors[id]);
    parent.add(shadow);
    shadows.set(object, shadow);
  }

  function setRoute(object, frames) {
    const oldPath = paths.get(object);
    if (oldPath) {
      oldPath.removeFromParent();
      const resources = new Set();
      oldPath.traverse((part) => {
        if (part.geometry) resources.add(part.geometry);
        if (part.material) resources.add(part.material);
      });
      resources.forEach((resource) => resource.dispose());
      paths.delete(object);
    }
    if (!frames) return;
    const path = makePath(frames, colors[object.name] ?? '#81ded0');
    object.parent.add(path);
    paths.set(object, path);
  }

  function add(object, isPreview = false) {
    const parent = isPreview ? preview : modelLayer;
    parent.add(object);
    if (colors[object.name]) decorate(object.name, object, parent);
    if (!isPreview) preview.visible = false;
  }

  function setTheme(theme, sky) {
    grid.material.uniforms.tint.value.set(theme === 'light' ? '#8672aa' : '#787393');
    scene.background = null;
    const request = ++skyRequest;
    if (!sky) return;
    if (!hdrs.has(theme)) {
      const load = new RGBELoader().loadAsync(skyPaths[theme]).then((texture) => {
        texture.mapping = THREE.EquirectangularReflectionMapping;
        return texture;
      }).catch((error) => {
        hdrs.delete(theme);
        throw error;
      });
      hdrs.set(theme, load);
    }
    hdrs.get(theme).then((texture) => {
      if (request === skyRequest) scene.background = texture;
    }).catch(() => {
      if (request === skyRequest) callbacks.skyError();
    });
  }

  function screenshot() {
    const source = renderer.domElement;
    const snapshot = document.createElement('canvas');
    snapshot.width = source.width;
    snapshot.height = source.height;
    const context = snapshot.getContext('2d');
    const styles = getComputedStyle(stage);
    const gradient = context.createRadialGradient(snapshot.width * .48, snapshot.height * .4, 0, snapshot.width * .48, snapshot.height * .4, Math.max(snapshot.width, snapshot.height) * .56);
    gradient.addColorStop(0, styles.getPropertyValue('--stage-top').trim());
    gradient.addColorStop(1, styles.getPropertyValue('--stage-bottom').trim());
    context.fillStyle = gradient;
    context.fillRect(0, 0, snapshot.width, snapshot.height);
    context.drawImage(source, 0, 0);
    snapshot.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'canvas-screenshot.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  let width = 0;
  let height = 0;
  new ResizeObserver(() => {
    width = stage.clientWidth;
    height = stage.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.zoom = Math.min(1, camera.aspect / 1.55);
    camera.updateProjectionMatrix();
  }).observe(stage);

  function render() {
    orbit.update();
    camera.updateMatrixWorld();
    drawAxes(camera);
    for (const [object, { element, parent, height: labelHeight }] of labels) {
      projected.copy(object.position);
      projected.y += labelHeight;
      projected.project(camera);
      element.hidden = !parent.visible || projected.z > 1 || projected.z < -1 || Math.abs(projected.x) > .96 || Math.abs(projected.y) > .83;
      if (!element.hidden) element.style.transform = `translate(${(projected.x * .5 + .5) * width}px, ${(.5 - projected.y * .5) * height}px)`;
      shadows.get(object).position.set(object.position.x, -.025, object.position.z);
    }
    renderer.render(scene, camera);
  }

  resetView();
  return { add, frame, render, resetView, screenshot, setRoute, setTheme,
    select: (object) => object ? transform.attach(object) : transform.detach(),
    showGrid: (visible) => { grid.visible = visible; },
  };
}
