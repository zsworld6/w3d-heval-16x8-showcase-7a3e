import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const palette = {
  amber: '#f5b85d', coral: '#ed8a78', sky: '#7caee7',
  lilac: '#ae9ce5', ice: '#a4d8e1', mint: '#97d3af',
};
const defaults = [
  'lilac', 'lilac', 'sky', 'sky', 'ice', 'amber', 'amber', 'coral',
  'coral', 'lilac', 'lilac', 'sky', 'ice', 'ice', 'mint', 'mint',
  'sky', 'lilac', 'coral', 'coral', 'amber', 'amber', 'mint', 'ice',
];
const count = defaults.length;
const steps = 128;
const tau = 2 * Math.PI;
const get = (id) => document.getElementById(id);
const formatID = (id) => `#${String(id).padStart(2, '0')}`;
const titleCase = (word) => word[0].toUpperCase() + word.slice(1);

function fieldPoint(row, progress) {
  const phase = tau * progress;
  return new THREE.Vector3(
    11.3 * (progress - 0.5) + row * (0.42 + 0.55 * Math.cos(phase / 2)) + 0.14 * Math.sin(phase * 2 + row),
    0.23 + 1.57 * Math.sin(phase + 0.25) - 0.43 * Math.sin(phase * 2 + 0.44)
      + row * (0.72 * Math.cos(phase + 0.3) + 0.60) + 0.47 * row ** 2 * Math.cos(phase * 1.5 - 0.8),
    3.68 * row + 1.08 * Math.cos(phase + 0.4) + 0.85 * row * Math.sin(phase - 0.5)
      + 0.38 * Math.sin(phase * 1.5 + 0.65 * row),
  );
}

function buildRibbon(index) {
  const row = (2 * index) / (count - 1) - 1;
  const variation = Math.sin((index + 42) * 9.73);
  const bands = [-1, -0.80, -0.10, 0.78, 1];
  const points = [];
  const vertices = [];
  const indices = [];
  let length = 0;
  for (let step = 0; step <= steps; step++) {
    const progress = step / steps;
    const center = fieldPoint(row, progress);
    const tangent = fieldPoint(row, progress + 0.001).sub(fieldPoint(row, progress - 0.001)).normalize();
    const across = fieldPoint(row + 0.001, progress).sub(fieldPoint(row - 0.001, progress));
    across.addScaledVector(tangent, -across.dot(tangent)).normalize();
    across.applyAxisAngle(tangent, 0.30 + 0.64 * Math.sin(tau * progress + row * 1.3));
    const width = (0.102 + variation * 0.012) * (0.80 + 0.20 * Math.sin(Math.PI * progress));
    if (step) length += center.distanceTo(points[step - 1]);
    points.push(center);
    bands.forEach((band) => vertices.push(...center.clone().addScaledVector(across, band * width).toArray()));
    if (step < steps) {
      for (let band = 0; band < bands.length - 1; band++) {
        const near = step * bands.length + band;
        const far = near + bands.length;
        indices.push(near, far, near + 1, near + 1, far, far + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vertices.length), 3));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true }));
  mesh.userData.id = index + 1;
  return { mesh, points, length, color: defaults[index], variation };
}

const scene = new THREE.Scene();
const ribbons = defaults.map((_, index) => buildRibbon(index));
const meshes = ribbons.map((ribbon) => ribbon.mesh);
scene.add(...meshes);

const bounds = new THREE.Box3().setFromObject(scene);
const grid = new THREE.Mesh(new THREE.PlaneGeometry(86, 86), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: `varying vec2 gridPoint;
    void main() { gridPoint = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying vec2 gridPoint;
    float lines(vec2 point) {
      vec2 edge = abs(fract(point - 0.5) - 0.5) / max(fwidth(point), vec2(0.0001));
      return 1.0 - min(min(edge.x, edge.y), 1.0);
    }
    void main() {
      float fade = 1.0 - smoothstep(6.0, 28.0, length(gridPoint * vec2(0.8, 1.0)));
      float value = max(lines(gridPoint) * 0.17, lines(gridPoint / 5.0) * 0.29);
      gl_FragColor = vec4(0.34, 0.36, 0.43, value * fade);
    }`,
}));
grid.rotation.x = -Math.PI / 2;
grid.position.y = bounds.min.y - 0.68;
scene.add(grid);

const sceneHost = get('scene');
const input = get('ribbon-input');
const error = get('id-error');
const inspect = get('inspect');
const viewDirection = new THREE.Vector3(0.42, 0.53, 1).normalize();
const defaultTarget = bounds.getCenter(new THREE.Vector3());
const perspective = new THREE.PerspectiveCamera(37, 1, 0.1, 150);
const orthographic = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
let renderer;
let controls;
let renderFrame;
let selected = 7;
let hovered = null;
let isolated = false;
let atDefaultView = true;

const paletteButtons = Object.entries(palette).map(([name, color]) => {
  const button = document.createElement('button');
  const swatch = document.createElement('span');
  button.type = 'button';
  button.className = 'swatch';
  button.dataset.color = name;
  swatch.className = 'swatch-color';
  swatch.style.setProperty('--swatch', color);
  button.append(swatch, titleCase(name));
  button.addEventListener('click', () => {
    if (selected === null) return;
    ribbons[selected - 1].color = name;
    updateUI();
  });
  get('palette').append(button);
  return button;
});

function paintRibbon(ribbon) {
  const id = ribbon.mesh.userData.id;
  const active = id === selected;
  const over = id === hovered;
  const colors = ribbon.mesh.geometry.attributes.color;
  const base = new THREE.Color(palette[ribbon.color]);
  const highlight = new THREE.Color('#fff8e8');
  const pixel = new THREE.Color();
  const shade = [0.55, 1.04, 0.84, 0.66, 0.44];
  for (let step = 0; step <= steps; step++) {
    const progress = step / steps;
    const light = 0.85 + 0.19 * Math.sin(Math.PI * progress) + 0.10 * Math.cos(tau * progress + ribbon.variation);
    shade.forEach((value, band) => {
      pixel.copy(base).multiplyScalar(light * value);
      if (active) pixel.lerp(highlight, band === 0 || band === 4 ? 0.76 : 0.20);
      if (over) pixel.lerp(highlight, active ? 0.20 : 0.47);
      colors.setXYZ(step * shade.length + band, pixel.r, pixel.g, pixel.b);
    });
  }
  colors.needsUpdate = true;
}

function updateUI() {
  const ribbon = selected === null ? null : ribbons[selected - 1];
  get('selected-id').textContent = ribbon ? formatID(selected) : '—';
  get('length').textContent = ribbon ? `${ribbon.length.toFixed(2)} u` : '—';
  const colorDisplay = get('color-name');
  colorDisplay.lastElementChild.textContent = ribbon ? titleCase(ribbon.color) : '—';
  colorDisplay.firstElementChild.hidden = !ribbon;
  colorDisplay.firstElementChild.style.background = ribbon ? palette[ribbon.color] : '';
  const status = get('selection-status');
  status.classList.toggle('empty', !ribbon);
  status.lastElementChild.textContent = ribbon ? 'SELECTED' : 'NO SELECTION';
  for (const button of paletteButtons) {
    button.disabled = !ribbon;
    button.setAttribute('aria-pressed', button.dataset.color === ribbon?.color);
  }
  inspect.disabled = !ribbon || !renderer;
  inspect.setAttribute('aria-checked', isolated);
  get('projection').textContent = isolated ? 'ORTHOGRAPHIC' : 'PERSPECTIVE';
  get('orbit-tips').hidden = isolated;
  get('inspect-tips').hidden = !isolated;
  sceneHost.classList.toggle('inspecting', isolated);
  for (const entry of ribbons) {
    entry.mesh.visible = !isolated || entry.mesh.userData.id === selected;
    paintRibbon(entry);
  }
  renderFrame?.();
}

function setError(message = '') {
  error.hidden = !message;
  error.textContent = message;
  input.setAttribute('aria-invalid', Boolean(message));
}

function select(id) {
  const changed = id !== selected;
  selected = id;
  input.value = id ?? '';
  setError();
  if (isolated && id === null) setIsolated(false);
  else if (isolated && changed) {
    setHover(null);
    frameIsolated();
  }
  updateUI();
}

function setHover(id) {
  if (id === hovered) return;
  const previous = hovered;
  hovered = id;
  get('hover-id').textContent = id === null ? '—' : formatID(id);
  renderer?.domElement.classList.toggle('pickable', id !== null);
  if (previous !== null) paintRibbon(ribbons[previous - 1]);
  if (id !== null) paintRibbon(ribbons[id - 1]);
  renderFrame?.();
}

function resetPerspective() {
  if (!controls) return;
  const right = new THREE.Vector3(0, 1, 0).cross(viewDirection).normalize();
  const up = viewDirection.clone().cross(right);
  const vertical = Math.tan(THREE.MathUtils.degToRad(perspective.fov / 2));
  const horizontal = vertical * perspective.aspect;
  const narrow = perspective.aspect < 1.2;
  const target = defaultTarget.clone().addScaledVector(up, narrow ? -0.31 : -0.48);
  const relative = new THREE.Vector3();
  let distance = 0;
  for (const { points } of ribbons) {
    for (const point of points) {
      relative.copy(point).sub(target);
      distance = Math.max(distance, relative.dot(viewDirection) + Math.max(
        (Math.abs(relative.dot(right)) + 0.16) / (horizontal * (narrow ? 0.92 : 0.90)),
        (Math.abs(relative.dot(up)) + 0.16) / (vertical * 0.82),
      ));
    }
  }
  controls.target.copy(target);
  perspective.position.copy(target).addScaledVector(viewDirection, distance);
  controls.update();
  atDefaultView = true;
  renderFrame?.();
}

function frameIsolated() {
  const box = ribbons[selected - 1].mesh.geometry.boundingBox;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const aspect = perspective.aspect;
  const height = Math.max((size.x + 0.6) / (aspect * 0.82), (size.y + 0.45) / 0.72);
  orthographic.left = -height * aspect / 2;
  orthographic.right = height * aspect / 2;
  orthographic.top = height / 2;
  orthographic.bottom = -height / 2;
  orthographic.position.copy(center).add(new THREE.Vector3(0, 0, 24));
  orthographic.lookAt(center);
  orthographic.updateProjectionMatrix();
}

function setIsolated(value) {
  if (!controls || (value && selected === null)) return;
  isolated = value;
  controls.enabled = !isolated;
  grid.visible = !isolated;
  setHover(null);
  if (isolated) frameIsolated();
  updateUI();
}

get('id-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const value = input.value.trim();
  const id = Number(value);
  if (!/^\d+$/.test(value) || id < 1 || id > count) {
    setError(`Enter a whole-number ID from 1 to ${count}.`);
    return;
  }
  select(id);
});
input.addEventListener('input', () => setError());
get('clear-colors').addEventListener('click', () => {
  ribbons.forEach((ribbon, index) => { ribbon.color = defaults[index]; });
  updateUI();
});
inspect.addEventListener('click', () => setIsolated(!isolated));
get('reset').addEventListener('click', () => {
  if (isolated) setIsolated(false);
  resetPerspective();
  setHover(null);
});
window.addEventListener('keydown', (event) => {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.key.toLowerCase() === 'i' && selected !== null) {
    event.preventDefault();
    setIsolated(!isolated);
  }
});

function initializeViewer() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  sceneHost.append(renderer.domElement);
  controls = new OrbitControls(perspective, renderer.domElement);
  controls.minDistance = 3;
  controls.maxDistance = 75;
  controls.maxPolarAngle = Math.PI * 0.88;
  controls.addEventListener('change', () => {
    atDefaultView = false;
    renderFrame();
  });

  const canvas = renderer.domElement;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pointers = new Set();
  let press = null;
  function pick(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    if (Math.abs(pointer.x) > 1 || Math.abs(pointer.y) > 1) return null;
    const camera = isolated ? orthographic : perspective;
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    const targets = isolated ? [meshes[selected - 1]] : meshes;
    return raycaster.intersectObjects(targets, false)[0]?.object.userData.id ?? null;
  }
  canvas.addEventListener('pointerdown', (event) => {
    pointers.add(event.pointerId);
    if (pointers.size > 1) press = null;
    else if (event.button === 0) press = { x: event.clientX, y: event.clientY, id: event.pointerId };
    if (!canvas.hasPointerCapture(event.pointerId)) canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 5) {
      press = null;
      if (!isolated) canvas.classList.add('dragging');
    }
    if (event.pointerType !== 'touch') setHover(pointers.size ? null : pick(event));
  });
  canvas.addEventListener('pointerup', (event) => {
    pointers.delete(event.pointerId);
    canvas.classList.remove('dragging');
    if (press?.id !== event.pointerId) return;
    press = null;
    const id = pick(event);
    select(id);
    if (event.pointerType !== 'touch') setHover(id);
  });
  canvas.addEventListener('pointerleave', () => setHover(null));
  canvas.addEventListener('pointercancel', (event) => {
    pointers.delete(event.pointerId);
    press = null;
    canvas.classList.remove('dragging');
    setHover(null);
  });
  canvas.addEventListener('wheel', () => setHover(null), { passive: true });

  const axes = ['x', 'y', 'z'].map((name, index) => ({
    path: get(`axis-${name}`), label: get(`axis-label-${name}`),
    direction: new THREE.Vector3().setComponent(index, 1),
  }));
  const inverse = new THREE.Quaternion();
  const projected = new THREE.Vector3();
  let pending = false;
  renderFrame = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      const camera = isolated ? orthographic : perspective;
      renderer.render(scene, camera);
      inverse.copy(camera.quaternion).invert();
      for (const { path, label, direction } of axes) {
        projected.copy(direction).applyQuaternion(inverse);
        const x = projected.x * 22;
        const y = -projected.y * 22;
        label.style.display = Math.hypot(x, y) < 4 ? 'none' : '';
        path.setAttribute('d', `M30 34l${x} ${y}`);
        label.setAttribute('x', 30 + x * 1.36);
        label.setAttribute('y', 34 + y * 1.36);
      }
    });
  };
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = sceneHost;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    perspective.aspect = width / height;
    perspective.updateProjectionMatrix();
    if (atDefaultView) resetPerspective();
    if (isolated) frameIsolated();
    renderFrame();
  };
  resize();
  new ResizeObserver(resize).observe(sceneHost);
}

try {
  initializeViewer();
} catch (exception) {
  get('scene-error').hidden = false;
  console.error(exception);
}
updateUI();
