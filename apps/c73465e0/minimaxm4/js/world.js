/**
 * The 3D world: scene graph, environment, picking, transform controls and
 * glTF export. Everything here runs without a network connection and degrades
 * gracefully when WebGL is unavailable - the scene graph, the object tools and
 * the persistence layer keep working so a world can still be saved and loaded.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { disposeObjectTree } from './persistence.js';

export const PRIMITIVES = {
  cube: { label: 'Cube', color: 0xff5fa2, geometry: () => new THREE.BoxGeometry(1, 1, 1) },
  sphere: { label: 'Sphere', color: 0x4cc9f0, geometry: () => new THREE.SphereGeometry(0.6, 32, 20) },
  cylinder: { label: 'Cylinder', color: 0xffc857, geometry: () => new THREE.CylinderGeometry(0.5, 0.5, 1.2, 32) },
  cone: { label: 'Cone', color: 0x7bd88f, geometry: () => new THREE.ConeGeometry(0.6, 1.2, 32) },
  torus: { label: 'Torus', color: 0xb388ff, geometry: () => new THREE.TorusGeometry(0.6, 0.22, 16, 48) },
  torusKnot: { label: 'Torus Knot', color: 0xff8a5c, geometry: () => new THREE.TorusKnotGeometry(0.5, 0.16, 96, 12) },
  capsule: { label: 'Capsule', color: 0xf78fb3, geometry: () => new THREE.CapsuleGeometry(0.4, 0.8, 8, 16) },
  plane: { label: 'Plane', color: 0x90e0ef, geometry: () => new THREE.PlaneGeometry(1.6, 1.6) },
  icosahedron: { label: 'Icosahedron', color: 0x64dfdf, geometry: () => new THREE.IcosahedronGeometry(0.65, 0) },
};

export const TRANSFORM_MODES = ['translate', 'rotate', 'scale'];

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 topColor;
  uniform vec3 midColor;
  uniform vec3 horizonColor;
  uniform vec3 groundColor;
  uniform vec3 sunDirection;
  uniform vec3 sunColor;
  varying vec3 vDirection;
  void main() {
    vec3 dir = normalize(vDirection);
    float height = dir.y;
    vec3 sky = mix(horizonColor, midColor, smoothstep(0.0, 0.22, height));
    sky = mix(sky, topColor, smoothstep(0.18, 0.85, height));
    vec3 color = mix(sky, groundColor, smoothstep(0.0, -0.2, height));
    float sun = max(dot(dir, normalize(sunDirection)), 0.0);
    color += sunColor * (pow(sun, 900.0) * 2.5 + pow(sun, 48.0) * 0.22);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

const GRID_VERTEX = /* glsl */ `
  varying vec3 vWorldPosition;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const GRID_FRAGMENT = /* glsl */ `
  uniform float cellSize;
  uniform float sectionSize;
  uniform vec3 color;
  uniform float fadeDistance;
  varying vec3 vWorldPosition;
  float gridLine(vec2 coord, float size, float thickness) {
    vec2 scaled = coord / size;
    vec2 lines = abs(fract(scaled - 0.5) - 0.5) / fwidth(scaled);
    return 1.0 - clamp(min(lines.x, lines.y) / thickness, 0.0, 1.0);
  }
  void main() {
    vec2 coord = vWorldPosition.xz;
    float minor = gridLine(coord, cellSize, 1.0);
    float major = gridLine(coord, sectionSize, 1.6);
    float distanceToCamera = length(vWorldPosition - cameraPosition);
    float fade = 1.0 - smoothstep(fadeDistance * 0.2, fadeDistance, distanceToCamera);
    float alpha = max(minor * 0.3, major * 0.66) * fade;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

export function isWorldObject(object) {
  return Boolean(object && object.userData && object.userData.isUserCreated === true);
}

export function getObjectId(object) {
  if (!object) return '';
  const fromUserData = object.userData ? object.userData.id : undefined;
  return typeof fromUserData === 'string' && fromUserData ? fromUserData : object.uuid;
}

export function getObjectName(object) {
  if (!object) return '';
  const fromUserData = object.userData ? object.userData.name : undefined;
  if (typeof fromUserData === 'string' && fromUserData.trim()) return fromUserData;
  if (typeof object.name === 'string' && object.name.trim()) return object.name;
  return '';
}

export function describeObjectType(object) {
  if (!object) return 'Object';
  if (object.isMesh) return 'Mesh';
  if (object.isGroup) return 'Group';
  if (object.type) return object.type;
  return 'Object3D';
}

function escapeForRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function createSkyDome() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x2f6fd0) },
      midColor: { value: new THREE.Color(0x8fbdf0) },
      horizonColor: { value: new THREE.Color(0xe3eff8) },
      groundColor: { value: new THREE.Color(0xcbdce8) },
      sunDirection: { value: new THREE.Vector3(0.55, 0.42, 0.45).normalize() },
      sunColor: { value: new THREE.Color(0xfff3d2) },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), material);
  dome.name = 'EnvironmentSky';
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  dome.userData.isEnvironment = true;
  return dome;
}

function createGrid() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    extensions: { derivatives: true },
    uniforms: {
      cellSize: { value: 1 },
      sectionSize: { value: 10 },
      color: { value: new THREE.Color(0x27364a) },
      fadeDistance: { value: 150 },
    },
    vertexShader: GRID_VERTEX,
    fragmentShader: GRID_FRAGMENT,
  });
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), material);
  grid.rotation.x = -Math.PI / 2;
  grid.name = 'EnvironmentGrid';
  grid.renderOrder = -5;
  grid.userData.isEnvironment = true;
  return grid;
}

function createShadowCatcher() {
  const catcher = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.ShadowMaterial({ opacity: 0.22 }),
  );
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = 0.002;
  catcher.receiveShadow = true;
  catcher.name = 'EnvironmentShadowCatcher';
  catcher.renderOrder = -4;
  catcher.userData.isEnvironment = true;
  return catcher;
}

function createLights() {
  const group = new THREE.Group();
  group.name = 'EnvironmentLights';
  group.userData.isEnvironment = true;

  const ambient = new THREE.AmbientLight(0xffffff, 1.0);
  const hemisphere = new THREE.HemisphereLight(0xffffff, 0x8fa3c8, 0.6);
  const sun = new THREE.DirectionalLight(0xfff2d9, 3.0);
  sun.position.set(12, 18, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.camera.left = -26;
  sun.shadow.camera.right = 26;
  sun.shadow.camera.top = 26;
  sun.shadow.camera.bottom = -26;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  const fill = new THREE.DirectionalLight(0x9db4ff, 1.0);
  fill.position.set(-10, 8, -7);

  group.add(ambient, hemisphere, sun, fill);
  return group;
}

function createRenderer(canvas) {
  try {
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    return renderer;
  } catch (error) {
    return null;
  }
}

export function createWorld({ canvas, onWebglError } = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
  camera.position.set(9.5, 6.5, 13.5);

  const sky = createSkyDome();
  const grid = createGrid();
  const shadowCatcher = createShadowCatcher();
  scene.add(sky, grid, shadowCatcher, createLights());

  const state = {
    renderer: null,
    visible: true,
    selected: null,
    mode: 'translate',
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    frame: 0,
    gizmoBusy: false,
  };

  const listeners = { change: new Set(), selection: new Set(), transform: new Set() };
  const emit = (type, payload) => listeners[type].forEach((listener) => listener(payload));
  const on = (type, listener) => {
    listeners[type].add(listener);
    return () => listeners[type].delete(listener);
  };

  const renderer = createRenderer(canvas);
  state.renderer = renderer;
  if (!renderer && typeof onWebglError === 'function') onWebglError();

  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.08;
  orbit.target.set(0, 1, 0);
  orbit.maxPolarAngle = Math.PI * 0.495;
  orbit.minDistance = 2;
  orbit.maxDistance = 140;
  orbit.update();

  const transform = new TransformControls(camera, canvas);
  transform.setSize(0.85);
  transform.setMode(state.mode);
  scene.add(transform);
  transform.addEventListener('dragging-changed', (event) => {
    orbit.enabled = !event.value;
    if (event.value) state.gizmoBusy = true;
  });
  transform.addEventListener('objectChange', () => emit('transform', state.selected));

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function getWorldRoots() {
    const roots = [];
    scene.traverse((object) => {
      if (!isWorldObject(object)) return;
      let ancestor = object.parent;
      while (ancestor) {
        if (isWorldObject(ancestor)) return;
        ancestor = ancestor.parent;
      }
      roots.push(object);
    });
    return roots;
  }

  function countNodes(roots) {
    let nodes = 0;
    let meshes = 0;
    roots.forEach((root) => {
      root.traverse((object) => {
        nodes += 1;
        if (object.isMesh) meshes += 1;
      });
    });
    return { nodes, meshes };
  }

  function getStats() {
    const roots = getWorldRoots();
    const { nodes, meshes } = countNodes(roots);
    return { roots: roots.length, nodes, meshes };
  }

  function uniqueName(base) {
    const pattern = new RegExp(`^${escapeForRegExp(base)} (\\d+)$`);
    let highest = 0;
    scene.traverse((object) => {
      const name = getObjectName(object);
      const match = pattern.exec(name);
      if (match) highest = Math.max(highest, Number(match[1]));
    });
    return `${base} ${highest + 1}`;
  }

  function nextPlacement() {
    const count = getWorldRoots().length;
    if (count === 0) return { x: 0, z: 0 };
    const angle = count * 2.399963229728653;
    const radius = 2.4 * Math.sqrt(count);
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
  }

  function placeOnGround(object, placement) {
    const spot = placement || nextPlacement();
    object.position.set(spot.x, object.position.y, spot.z);
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    if (Number.isFinite(box.min.y)) object.position.y -= box.min.y;
    object.updateMatrixWorld(true);
  }

  function markAsWorldObject(object, name) {
    object.userData.isUserCreated = true;
    object.userData.name = name;
    object.userData.id = getObjectId(object);
    object.name = name;
  }

  function buildMesh(geometry, color, name) {
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.1 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    markAsWorldObject(mesh, name);
    return mesh;
  }

  function ensureStableId(object) {
    const id = object.userData ? object.userData.id : undefined;
    if (typeof id !== 'string' || id.trim().length === 0) object.userData.id = object.uuid;
  }

  function addObject(object, options = {}) {
    if (!object || object.isObject3D !== true) throw new Error('Only THREE.Object3D instances can be added to the world.');
    if (options.name && !getObjectName(object)) markAsWorldObject(object, options.name);
    if (!isWorldObject(object)) markAsWorldObject(object, uniqueName('Object'));
    ensureStableId(object);
    if (options.place !== false) placeOnGround(object, options.placement);
    scene.add(object);
    if (options.select !== false) select(object);
    emit('change', { reason: 'add', object });
    return object;
  }

  function addPrimitive(kind) {
    const definition = PRIMITIVES[kind];
    if (!definition) throw new Error(`Unknown primitive "${kind}".`);
    const mesh = buildMesh(definition.geometry(), definition.color, uniqueName(definition.label));
    return addObject(mesh);
  }

  function addGroup() {
    const name = uniqueName('Group');
    const group = new THREE.Group();
    markAsWorldObject(group, name);
    const parts = [
      { geometry: new THREE.BoxGeometry(0.7, 0.7, 0.7), color: 0x4cc9f0, name: 'Block', position: [0, 0.35, 0] },
      { geometry: new THREE.SphereGeometry(0.38, 24, 16), color: 0xffc857, name: 'Ball', position: [0.85, 0.38, 0] },
      { geometry: new THREE.CylinderGeometry(0.16, 0.16, 1.1, 20), color: 0x7bd88f, name: 'Pillar', position: [-0.75, 0.55, 0] },
    ];
    parts.forEach((part) => {
      const mesh = buildMesh(part.geometry, part.color, `${name} ${part.name}`);
      delete mesh.userData.isUserCreated;
      mesh.position.set(part.position[0], part.position[1], part.position[2]);
      group.add(mesh);
    });
    return addObject(group);
  }

  function addObject3D() {
    const name = uniqueName('Object3D');
    const holder = new THREE.Object3D();
    markAsWorldObject(holder, name);
    const inner = new THREE.Group();
    inner.name = `${name} Inner`;
    inner.userData.name = inner.name;
    const mesh = buildMesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), 0xb388ff, `${name} Cube`);
    delete mesh.userData.isUserCreated;
    mesh.position.set(0, 0.3, 0);
    inner.add(mesh);
    inner.position.set(0, 0, 0);
    holder.add(inner);
    return addObject(holder);
  }

  function addSketchObject(spec) {
    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
    const width = clamp(spec.width, 0.4, 4);
    const height = clamp(spec.height, 0.4, 4);
    const depth = clamp(Math.min(width, height), 0.3, 4);
    let geometry;
    if (spec.shape === 'sphere') geometry = new THREE.SphereGeometry(Math.max(width, height) / 2, 32, 20);
    else if (spec.shape === 'cone') geometry = new THREE.ConeGeometry(width / 2, height, 32);
    else if (spec.shape === 'cylinder') geometry = new THREE.CylinderGeometry(width / 2, width / 2, height, 32);
    else geometry = new THREE.BoxGeometry(width, height, depth);
    const color = new THREE.Color(spec.color || '#6366f1');
    const mesh = buildMesh(geometry, color.getHex(), uniqueName('Sketch'));
    return addObject(mesh);
  }

  async function importGltf(arrayBuffer, fileName) {
    const loader = new GLTFLoader();
    const gltf = await new Promise((resolve, reject) => {
      loader.parse(arrayBuffer, '', resolve, (error) => {
        reject(error instanceof Error ? error : new Error(String(error && error.message ? error.message : error)));
      });
    });
    const model = gltf.scene || (Array.isArray(gltf.scenes) ? gltf.scenes[0] : null);
    if (!model || model.isObject3D !== true) throw new Error('The file does not contain a 3D scene.');
    model.traverse((entry) => {
      if (!entry.isMesh) return;
      entry.castShadow = true;
      entry.receiveShadow = true;
      const materials = Array.isArray(entry.material) ? entry.material : [entry.material];
      materials.forEach((material) => {
        if (!material) return;
        material.side = THREE.DoubleSide;
        material.needsUpdate = true;
      });
    });
    const base = (fileName || 'Imported Model').replace(/\.(gltf|glb)$/i, '').trim() || 'Imported Model';
    model.userData.isUserCreated = true;
    model.userData.name = uniqueName(base);
    model.name = model.userData.name;
    ensureStableId(model);
    return addObject(model, { placement: nextPlacement() });
  }

  function select(object) {
    const target = object && object.isObject3D === true ? object : null;
    if (state.selected === target) return;
    state.selected = target;
    if (target && target.parent) transform.attach(target);
    else transform.detach();
    emit('selection', target);
  }

  function removeObject(object) {
    if (!object || !object.parent) return false;
    if (state.selected === object) select(null);
    else if (state.selected && isDescendantOf(state.selected, object)) select(null);
    object.parent.remove(object);
    disposeObjectTree(object);
    emit('change', { reason: 'remove', object });
    return true;
  }

  function isDescendantOf(object, ancestor) {
    let current = object ? object.parent : null;
    while (current) {
      if (current === ancestor) return true;
      current = current.parent;
    }
    return false;
  }

  function clearWorld() {
    const roots = getWorldRoots();
    select(null);
    roots.forEach((root) => {
      if (root.parent) root.parent.remove(root);
      disposeObjectTree(root);
    });
    emit('change', { reason: 'clear' });
    return roots.length;
  }

  /**
   * Replaces the world contents with freshly built objects. Callers must pass
   * objects that were built and validated up front, so a failed load never
   * leaves the scene half replaced.
   */
  function applyWorld(objects) {
    if (!Array.isArray(objects)) return { ok: false, error: 'No objects were provided.' };
    for (const object of objects) {
      if (!object || object.isObject3D !== true) return { ok: false, error: 'Only THREE.Object3D instances can be applied.' };
    }
    const previous = getWorldRoots();
    const previousSelection = state.selected;
    select(null);
    try {
      previous.forEach((root) => {
        if (root.parent) root.parent.remove(root);
      });
      objects.forEach((object) => scene.add(object));
    } catch (error) {
      objects.forEach((object) => {
        if (object.parent) object.parent.remove(object);
        disposeObjectTree(object);
      });
      previous.forEach((root) => scene.add(root));
      if (previousSelection && previousSelection.parent) select(previousSelection);
      return { ok: false, error: error.message || String(error) };
    }
    previous.forEach((root) => disposeObjectTree(root));
    emit('change', { reason: 'load' });
    return { ok: true, removed: previous.length, added: objects.length };
  }

  function setTransformMode(mode) {
    if (!TRANSFORM_MODES.includes(mode)) return;
    state.mode = mode;
    transform.setMode(mode);
    emit('transform', state.selected);
  }

  function cycleTransformMode() {
    const index = TRANSFORM_MODES.indexOf(state.mode);
    setTransformMode(TRANSFORM_MODES[(index + 1) % TRANSFORM_MODES.length]);
  }

  function pick(clientX, clientY, preferChild) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(getWorldRoots(), true);
    if (hits.length === 0) return null;
    const hit = hits[0].object;
    if (preferChild) return hit;
    let current = hit;
    while (current) {
      if (isWorldObject(current)) return current;
      current = current.parent;
    }
    return null;
  }

  function focusObject(object) {
    if (!object) return;
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) return;
    orbit.target.copy(box.getCenter(new THREE.Vector3()));
    orbit.update();
  }

  function resetView() {
    camera.position.set(9.5, 6.5, 13.5);
    orbit.target.set(0, 1, 0);
    orbit.update();
  }

  function resize() {
    const host = canvas.parentElement || canvas;
    const rect = host.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    if (state.renderer) state.renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const { top, right, bottom, left } = state.insets;
    if (top || right || bottom || left) {
      camera.setViewOffset(width, height, (right - left) / 2, (bottom - top) / 2, width, height);
    } else {
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
  }

  function setInsets(insets) {
    state.insets = { top: 0, right: 0, bottom: 0, left: 0, ...insets };
    resize();
  }

  function setVisible(visible) {
    state.visible = Boolean(visible);
    if (state.visible) resize();
  }

  function renderFrame() {
    if (!state.renderer || !state.visible) return;
    sky.position.copy(camera.position);
    orbit.update();
    state.renderer.render(scene, camera);
  }

  function start() {
    if (state.frame) return;
    const loop = () => {
      state.frame = requestAnimationFrame(loop);
      renderFrame();
    };
    state.frame = requestAnimationFrame(loop);
  }

  function stop() {
    if (!state.frame) return;
    cancelAnimationFrame(state.frame);
    state.frame = 0;
  }

  function cloneForExport(object) {
    return object.clone(true);
  }

  /**
   * Exports only user-created objects, matching the original Vibe Draw export:
   * a temporary scene is filled with clones and written as a .gltf JSON file.
   */
  function exportGltf() {
    return new Promise((resolve, reject) => {
      const exportScene = new THREE.Scene();
      const roots = getWorldRoots();
      try {
        roots.forEach((root) => exportScene.add(cloneForExport(root)));
      } catch (error) {
        reject(new Error(`Could not copy the world for export (${error.message}).`));
        return;
      }
      if (exportScene.children.length === 0) {
        reject(new Error('No user-created objects found to export.'));
        return;
      }
      const exporter = new GLTFExporter();
      exporter.parse(
        exportScene,
        (gltf) => {
          const json = JSON.stringify(gltf);
          resolve({ gltf, json, objectCount: exportScene.children.length });
        },
        (error) => {
          const message = error && error.message ? error.message : String(error);
          reject(new Error(message));
        },
        { binary: false },
      );
    });
  }

  function downloadGltf(json, fileName = 'scene.gltf') {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  canvas.addEventListener('pointerdown', () => {
    state.gizmoBusy = false;
  }, true);

  let pointerDown = null;
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    pointerDown = { x: event.clientX, y: event.clientY, shift: event.shiftKey };
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!pointerDown) return;
    const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
    const preferChild = pointerDown.shift || event.shiftKey;
    pointerDown = null;
    if (moved > 6 || state.gizmoBusy) return;
    select(pick(event.clientX, event.clientY, preferChild));
  });
  canvas.addEventListener('dblclick', (event) => {
    const hit = pick(event.clientX, event.clientY, false);
    if (hit) {
      select(hit);
      focusObject(hit);
    }
  });

  resize();

  return {
    scene,
    camera,
    orbit,
    transform,
    get renderer() { return state.renderer; },
    get webglAvailable() { return Boolean(state.renderer); },
    get selected() { return state.selected; },
    get transformMode() { return state.mode; },
    on,
    start,
    stop,
    renderFrame,
    resize,
    setInsets,
    setVisible,
    getWorldRoots,
    getStats,
    addObject,
    addPrimitive,
    addGroup,
    addObject3D,
    addSketchObject,
    importGltf,
    removeObject,
    clearWorld,
    applyWorld,
    select,
    focusObject,
    resetView,
    setTransformMode,
    cycleTransformMode,
    uniqueName,
    exportGltf,
    downloadGltf,
  };
}
