import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { ELEMENTS, ELEMENT_BY_ID, ROOM } from './model.js';
import { createTextures } from './textures.js';

const ACCENT = 0xf2b25c;
const DANGER = 0xff6b61;
const TWEEN_MS = 900;
const FLASH_MS = 700;
const FIT_POINTS = [
  [-5.2, 0, 4.2], [5.2, 0, 4.2], [-5.2, 0, -4.2], [5.2, 0, -4.2],
  [-5.2, -0.25, 4.2], [5.2, -0.25, 4.2],
  [-5.2, 3.4, -4.2], [5.2, 3.4, -4.2],
  [-5.2, 3.4, -0.6], [5.2, 3.4, -0.6],
].map((point) => new THREE.Vector3(...point));

const BOOKMARKS = Object.freeze({
  overview: {
    target: new THREE.Vector3(0, 1.2, 0),
    direction: new THREE.Vector3(0.22, 0.56, 0.8).normalize(),
    fov: { landscape: 42, portrait: 50 },
  },
  person: {
    position: new THREE.Vector3(3.2, 1.62, 3.7),
    target: new THREE.Vector3(-0.8, 1.0, -2.2),
    fov: { landscape: 52, portrait: 70 },
  },
});

function standardMaterial(color, roughness, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });
}

function boxMesh(name, size, position, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
  mesh.name = name;
  mesh.position.set(position[0], position[1], position[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildFloor(textures) {
  const floor = new THREE.Group();
  floor.name = 'floor';
  const edge = standardMaterial(0xb8b2a6, 0.9);
  const top = standardMaterial(0xffffff, 0.66, { map: textures.planks });
  const slab = boxMesh('floorSlab', [10.4, 0.25, 8.4], [0, -0.125, 0], [edge, edge, top, edge, edge, edge]);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(22, 96),
    standardMaterial(0x3d4046, 1, { alphaMap: textures.groundFade, transparent: true, depthWrite: false }),
  );
  ground.name = 'ground';
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.25;
  ground.receiveShadow = true;
  ground.userData.unpickable = true;
  floor.add(slab, ground);
  return floor;
}

function buildRearWalls(textures) {
  const walls = new THREE.Group();
  walls.name = 'rearWalls';
  const plaster = standardMaterial(0xf2efe8, 0.93);
  const frame = standardMaterial(0x3a2a20, 0.6);
  const hang = (name, width, height, position, rotationY) => {
    const face = standardMaterial(0xffffff, 0.78, { map: textures.art[name] });
    const art = boxMesh(name, [width, height, 0.05], position, [frame, frame, frame, frame, face, frame]);
    art.rotation.y = rotationY;
    return art;
  };
  walls.add(
    boxMesh('backWall', [10.4, 3.4, 0.2], [0, 1.7, -4.1], plaster),
    boxMesh('leftWall', [0.2, 3.4, 3.6], [-5.1, 1.7, -2.4], plaster),
    boxMesh('rightWall', [0.2, 3.4, 3.6], [5.1, 1.7, -2.4], plaster),
    hang('artBackLeft', 1.7, 1.15, [-3, 1.62, -3.974], 0),
    hang('artBackCenter', 1.1, 1.5, [0, 1.66, -3.974], 0),
    hang('artBackRight', 1.7, 1.15, [3, 1.62, -3.974], 0),
    hang('artSideLeft', 1.0, 1.3, [-4.974, 1.62, -2.3], Math.PI / 2),
    hang('artSideRight', 1.0, 1.3, [4.974, 1.62, -2.3], -Math.PI / 2),
  );
  return walls;
}

function buildExhibit(textures) {
  const exhibit = new THREE.Group();
  exhibit.name = 'exhibit';
  const stone = standardMaterial(0xe9e5dc, 0.72);
  const metal = standardMaterial(0x3a3d43, 0.55, { metalness: 0.2 });
  const boardEdge = standardMaterial(0xd8d2c5, 0.8);
  const boardFace = standardMaterial(0xffffff, 0.8, { map: textures.panel });
  const panel = new THREE.Group();
  panel.name = 'panel';
  panel.position.set(0, 0.95, -0.32);
  panel.add(
    boxMesh('panelFoot', [1.54, 0.07, 0.18], [0, 0.035, 0], metal),
    boxMesh('panelBoard', [1.48, 1.6, 0.05], [0, 0.87, 0], [boardEdge, boardEdge, boardEdge, boardEdge, boardFace, boardEdge]),
  );
  exhibit.add(boxMesh('plinth', [1.7, 0.95, 1.0], [0, 0.475, 0], stone), panel);
  return exhibit;
}

function buildBench(textures) {
  const bench = new THREE.Group();
  bench.name = 'bench';
  const walnut = standardMaterial(0x8f7158, 0.6);
  const seatTop = standardMaterial(0xa3928c, 0.58, { map: textures.benchWood });
  const metal = standardMaterial(0x35383d, 0.55, { metalness: 0.2 });
  bench.add(
    boxMesh('benchSeat', [2.4, 0.1, 0.66], [0, 0.45, 0], [walnut, walnut, seatTop, walnut, walnut, walnut]),
    boxMesh('benchLegLeft', [0.1, 0.4, 0.56], [-0.95, 0.2, 0], metal),
    boxMesh('benchLegRight', [0.1, 0.4, 0.56], [0.95, 0.2, 0], metal),
  );
  return bench;
}

function geometryTag(geometry) {
  if (geometry.type === 'BoxGeometry') return 'box';
  if (geometry.type === 'CircleGeometry') return 'circle';
  return geometry.type;
}

function verifyStructure(roots) {
  const problems = [];
  const compare = (spec, object, path) => {
    if (!object) {
      problems.push(`${path}: missing object`);
      return;
    }
    if (spec.type === 'mesh' && !object.isMesh) problems.push(`${path}: expected a mesh`);
    if (spec.type === 'group' && !object.isGroup) problems.push(`${path}: expected a group`);
    if (spec.type === 'mesh' && object.isMesh && geometryTag(object.geometry) !== spec.geometry) {
      problems.push(`${path}: geometry ${geometryTag(object.geometry)} does not match ${spec.geometry}`);
    }
    if (spec.type !== 'group') {
      if (object.children.length > 0) problems.push(`${path}: mesh should not have children`);
      return;
    }
    if (object.children.length !== spec.children.length) {
      problems.push(`${path}: expected ${spec.children.length} children, found ${object.children.length}`);
      return;
    }
    spec.children.forEach((child, index) => compare(child, object.children[index], `${path}/${child.id}`));
  };
  for (const element of ELEMENTS) compare(element, roots.get(element.id), element.id);
  return problems;
}

function measureFootprint(root) {
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relative = new THREE.Matrix4();
  const box = new THREE.Box3();
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    if (!object.isMesh || object.userData.unpickable) return;
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    box.union(object.geometry.boundingBox.clone().applyMatrix4(relative.multiplyMatrices(inverse, object.matrixWorld)));
  });
  return { minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z };
}

function verifyFootprints(roots) {
  const problems = [];
  for (const element of ELEMENTS) {
    const measured = measureFootprint(roots.get(element.id));
    for (const key of ['minX', 'maxX', 'minZ', 'maxZ']) {
      if (Math.abs(measured[key] - element.footprint[key]) > 1e-6) {
        problems.push(`${element.id}: footprint ${key} ${measured[key]} does not match ${element.footprint[key]}`);
      }
    }
  }
  return problems;
}

export function createStage(canvas, callbacks = {}) {
  const onPick = callbacks.onPick || (() => {});
  const onUserCamera = callbacks.onUserCamera || (() => {});
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const size = { width: 1, height: 1 };
  let dirty = true;
  let tween = null;
  let activeBookmark = null;
  let selectedId = null;
  let flashTimer = 0;
  let safeNdc = { minX: -1, maxX: 1, minY: -1, maxY: 1 };

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.4;

  const scene = new THREE.Scene();
  const textures = createTextures(renderer);
  scene.background = textures.backdrop;

  const camera = new THREE.PerspectiveCamera(BOOKMARKS.overview.fov.landscape, 1, 0.1, 400);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 0.9;
  controls.minDistance = 0.6;
  controls.maxDistance = 90;
  controls.maxPolarAngle = THREE.MathUtils.degToRad(89);
  controls.target.copy(BOOKMARKS.overview.target);

  const hemi = new THREE.HemisphereLight(0xfff7ec, 0x9c8f7e, 1.6);
  const sun = new THREE.DirectionalLight(0xfff0dc, 3.0);
  sun.position.set(-5.5, 10, 7.5);
  sun.target.position.set(0, 0, -0.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -9;
  sun.shadow.camera.right = 9;
  sun.shadow.camera.top = 9;
  sun.shadow.camera.bottom = -9;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 34;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const rig = new THREE.Group();
  rig.name = 'studioRig';
  rig.add(hemi, sun, sun.target);
  scene.add(rig);

  const roots = new Map([
    ['floor', buildFloor(textures)],
    ['rearWalls', buildRearWalls(textures)],
    ['exhibit', buildExhibit(textures)],
    ['bench', buildBench(textures)],
  ]);
  for (const [id, root] of roots) {
    root.userData.elementId = id;
    scene.add(root);
  }
  const structureProblems = [...verifyStructure(roots), ...verifyFootprints(roots)];
  if (structureProblems.length > 0) console.error('Scene definition mismatch:', structureProblems.join('; '));

  const lineMaterials = [];
  const makeLineMaterial = (options) => {
    const material = new LineMaterial({
      color: ACCENT,
      linewidth: 2,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      ...options,
    });
    lineMaterials.push(material);
    return material;
  };

  const inset = 0.02;
  const guideY = 0.012;
  const boundsMaterial = makeLineMaterial({ linewidth: 1.6, dashed: true, dashSize: 0.22, gapSize: 0.16, opacity: 0.85 });
  const boundsLine = new LineSegments2(
    new LineSegmentsGeometry().setPositions([
      ROOM.minX + inset, guideY, ROOM.minZ + inset, ROOM.maxX - inset, guideY, ROOM.minZ + inset,
      ROOM.maxX - inset, guideY, ROOM.minZ + inset, ROOM.maxX - inset, guideY, ROOM.maxZ - inset,
      ROOM.maxX - inset, guideY, ROOM.maxZ - inset, ROOM.minX + inset, guideY, ROOM.maxZ - inset,
      ROOM.minX + inset, guideY, ROOM.maxZ - inset, ROOM.minX + inset, guideY, ROOM.minZ + inset,
    ]),
    boundsMaterial,
  );
  boundsLine.computeLineDistances();
  boundsLine.visible = false;
  boundsLine.renderOrder = 2;

  const outlineMaterial = makeLineMaterial({ linewidth: 2.6 });
  const outline = new LineSegments2(new LineSegmentsGeometry().setPositions([0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1]), outlineMaterial);
  outline.renderOrder = 3;
  const fillMaterial = new THREE.MeshBasicMaterial({
    color: ACCENT,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    toneMapped: false,
  });
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fillMaterial);
  fill.rotation.x = -Math.PI / 2;
  fill.renderOrder = 1;
  const footprint = new THREE.Group();
  footprint.visible = false;
  footprint.add(fill, outline);
  rig.add(boundsLine, footprint);

  function syncSelection() {
    if (!selectedId) {
      footprint.visible = false;
      boundsLine.visible = false;
      return;
    }
    const root = roots.get(selectedId);
    const element = ELEMENT_BY_ID[selectedId];
    footprint.position.set(root.position.x, 0, root.position.z);
    footprint.rotation.y = root.rotation.y;
    footprint.visible = root.visible;
    boundsLine.visible = root.visible && !element.fixed;
  }

  function rebuildFootprint() {
    if (!selectedId) return;
    const { minX, maxX, minZ, maxZ } = ELEMENT_BY_ID[selectedId].footprint;
    const margin = 0.05;
    const x0 = minX - margin;
    const x1 = maxX + margin;
    const z0 = minZ - margin;
    const z1 = maxZ + margin;
    outline.geometry.dispose();
    outline.geometry = new LineSegmentsGeometry().setPositions([
      x0, guideY, z0, x1, guideY, z0,
      x1, guideY, z0, x1, guideY, z1,
      x1, guideY, z1, x0, guideY, z1,
      x0, guideY, z1, x0, guideY, z0,
    ]);
    fill.position.set((x0 + x1) / 2, 0.008, (z0 + z1) / 2);
    fill.scale.set(x1 - x0, z1 - z0, 1);
  }

  function select(id) {
    selectedId = ELEMENT_BY_ID[id] ? id : null;
    rebuildFootprint();
    syncSelection();
    dirty = true;
  }

  function setLayout(layout) {
    for (const element of ELEMENTS) {
      const root = roots.get(element.id);
      const value = layout[element.id];
      root.position.set(value.x, 0, value.z);
      root.rotation.set(0, THREE.MathUtils.degToRad(value.rotation), 0);
      root.visible = value.visible;
    }
    syncSelection();
    dirty = true;
  }

  function readLayout() {
    const layout = {};
    for (const element of ELEMENTS) {
      const root = roots.get(element.id);
      layout[element.id] = {
        x: root.position.x,
        z: root.position.z,
        rotation: THREE.MathUtils.radToDeg(root.rotation.y),
        visible: root.visible,
      };
    }
    return layout;
  }

  function flashBounds() {
    for (const material of [boundsMaterial, outlineMaterial, fillMaterial]) material.color.setHex(DANGER);
    window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => {
      for (const material of [boundsMaterial, outlineMaterial, fillMaterial]) material.color.setHex(ACCENT);
      dirty = true;
    }, FLASH_MS);
    dirty = true;
  }

  const seen = { position: new THREE.Vector3(), target: new THREE.Vector3() };

  function rememberCamera() {
    seen.position.copy(camera.position);
    seen.target.copy(controls.target);
  }

  function syncControls() {
    controls.update();
    rememberCamera();
  }

  function trackCamera() {
    controls.update();
    const moved =
      camera.position.distanceToSquared(seen.position) > 1e-10 ||
      controls.target.distanceToSquared(seen.target) > 1e-10;
    if (moved && activeBookmark !== null) {
      activeBookmark = null;
      onUserCamera();
    }
    rememberCamera();
    return moved;
  }

  controls.addEventListener('start', () => {
    tween = null;
  });

  const probe = new THREE.PerspectiveCamera();
  const scratch = new THREE.Vector3();
  const scratchPosition = new THREE.Vector3();

  function projectFit(position, target, fov = camera.fov) {
    probe.copy(camera);
    probe.fov = fov;
    probe.updateProjectionMatrix();
    probe.position.copy(position);
    probe.lookAt(target);
    probe.updateMatrixWorld(true);
    const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    for (const point of FIT_POINTS) {
      scratch.copy(point).project(probe);
      bounds.minX = Math.min(bounds.minX, scratch.x);
      bounds.maxX = Math.max(bounds.maxX, scratch.x);
      bounds.minY = Math.min(bounds.minY, scratch.y);
      bounds.maxY = Math.max(bounds.maxY, scratch.y);
    }
    return bounds;
  }

  function fits(direction, target, distance, fov) {
    scratchPosition.copy(target).addScaledVector(direction, distance);
    const bounds = projectFit(scratchPosition, target, fov);
    return (
      bounds.minX >= safeNdc.minX &&
      bounds.maxX <= safeNdc.maxX &&
      bounds.minY >= safeNdc.minY &&
      bounds.maxY <= safeNdc.maxY
    );
  }

  function fitDistance(direction, target, fov) {
    let low = 1;
    let high = 160;
    for (let step = 0; step < 32; step++) {
      const middle = (low + high) / 2;
      if (fits(direction, target, middle, fov)) high = middle;
      else low = middle;
    }
    return high;
  }

  function frameOverview(fov) {
    const { direction } = BOOKMARKS.overview;
    const target = BOOKMARKS.overview.target.clone();
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const position = new THREE.Vector3();
    let distance = fitDistance(direction, target, fov);
    for (let pass = 0; pass < 6; pass++) {
      position.copy(target).addScaledVector(direction, distance);
      const bounds = projectFit(position, target, fov);
      const offsetX = (bounds.minX + bounds.maxX) / 2 - (safeNdc.minX + safeNdc.maxX) / 2;
      const offsetY = (bounds.minY + bounds.maxY) / 2 - (safeNdc.minY + safeNdc.maxY) / 2;
      if (Math.abs(offsetX) < 1e-4 && Math.abs(offsetY) < 1e-4) break;
      right.setFromMatrixColumn(probe.matrixWorld, 0);
      up.setFromMatrixColumn(probe.matrixWorld, 1);
      const halfHeight = distance * Math.tan(THREE.MathUtils.degToRad(probe.fov) / 2);
      target.addScaledVector(right, offsetX * halfHeight * probe.aspect);
      target.addScaledVector(up, offsetY * halfHeight);
      distance = fitDistance(direction, target, fov);
    }
    return { position: target.clone().addScaledVector(direction, distance), target };
  }

  function fovFor(name) {
    return size.width < size.height ? BOOKMARKS[name].fov.portrait : BOOKMARKS[name].fov.landscape;
  }

  function setFov(fov) {
    if (camera.fov === fov) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  function stepTween(now) {
    if (!tween) return false;
    const progress = Math.min(1, (now - tween.start) / tween.duration);
    const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
    camera.position.lerpVectors(tween.fromPosition, tween.toPosition, eased);
    controls.target.lerpVectors(tween.fromTarget, tween.toTarget, eased);
    setFov(THREE.MathUtils.lerp(tween.fromFov, tween.toFov, eased));
    camera.lookAt(controls.target);
    if (progress >= 1) {
      tween = null;
      syncControls();
    }
    dirty = true;
    return true;
  }

  function goToBookmark(name, options = {}) {
    const bookmark = BOOKMARKS[name];
    if (!bookmark) return;
    activeBookmark = name;
    const toFov = fovFor(name);
    const view = name === 'overview'
      ? frameOverview(toFov)
      : { position: bookmark.position.clone(), target: bookmark.target.clone() };
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    if (options.instant || reducedMotion) {
      tween = null;
      camera.position.copy(view.position);
      controls.target.copy(view.target);
      setFov(toFov);
      camera.lookAt(view.target);
      syncControls();
    } else {
      tween = {
        fromPosition: camera.position.clone(),
        fromTarget: controls.target.clone(),
        toPosition: view.position,
        toTarget: view.target,
        fromFov: camera.fov,
        toFov,
        start: performance.now(),
        duration: TWEEN_MS,
      };
    }
    dirty = true;
  }

  function resize(width, height, safe) {
    if (width < 2 || height < 2) return;
    size.width = width;
    size.height = height;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = activeBookmark ? fovFor(activeBookmark) : fovFor('overview');
    const centreX = (safe.left + safe.right) / 2;
    const centreY = (safe.top + safe.bottom) / 2;
    camera.setViewOffset(width, height, -(centreX - width / 2), -(centreY - height / 2), width, height);
    const margin = 0.05;
    const minX = (safe.left / width) * 2 - 1 + margin;
    const maxX = (safe.right / width) * 2 - 1 - margin;
    const minY = 1 - (safe.bottom / height) * 2 + margin;
    const maxY = 1 - (safe.top / height) * 2 - margin;
    safeNdc = {
      minX: Math.min(minX, (minX + maxX) / 2 - 0.05),
      maxX: Math.max(maxX, (minX + maxX) / 2 + 0.05),
      minY: Math.min(minY, (minY + maxY) / 2 - 0.05),
      maxY: Math.max(maxY, (minY + maxY) / 2 + 0.05),
    };
    for (const material of lineMaterials) material.resolution.set(width, height);
    textures.paintBackdrop((centreX / width) * 512, (centreY / height) * 512);
    if (activeBookmark === 'overview') goToBookmark('overview', { instant: true });
    dirty = true;
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const activePointers = new Set();
  let press = null;

  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    scene.updateMatrixWorld();
    for (const hit of raycaster.intersectObjects([...roots.values()], true)) {
      let object = hit.object;
      let shown = true;
      while (object && object !== scene) {
        if (!object.visible || object.userData.unpickable) shown = false;
        object = object.parent;
      }
      if (!shown) continue;
      let root = hit.object;
      while (root.parent && root.parent !== scene) root = root.parent;
      return root.userData.elementId || null;
    }
    return null;
  }

  canvas.addEventListener('pointerdown', (event) => {
    activePointers.add(event.pointerId);
    press = activePointers.size === 1 ? { x: event.clientX, y: event.clientY, time: performance.now() } : null;
  });
  canvas.addEventListener('pointerup', (event) => {
    activePointers.delete(event.pointerId);
    if (!press) return;
    const travelled = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    const quick = performance.now() - press.time < 600;
    press = null;
    if (travelled > 6 || !quick) return;
    const id = pick(event.clientX, event.clientY);
    if (id) onPick(id);
  });
  canvas.addEventListener('pointercancel', (event) => {
    activePointers.delete(event.pointerId);
    press = null;
  });

  function frame(now) {
    requestAnimationFrame(frame);
    const tweening = stepTween(now);
    if (!tweening && trackCamera()) dirty = true;
    if (dirty) {
      renderer.render(scene, camera);
      dirty = false;
    }
  }
  requestAnimationFrame(frame);

  return {
    setLayout,
    readLayout,
    select,
    goToBookmark,
    flashBounds,
    resize,
    getState() {
      return {
        layout: readLayout(),
        selectedId,
        bookmark: activeBookmark,
        tweening: tween !== null,
        camera: {
          position: camera.position.toArray(),
          target: controls.target.toArray(),
          fov: camera.fov,
        },
      };
    },
    renderNow() {
      renderer.render(scene, camera);
    },
    getRendererInfo() {
      return { ...renderer.info.render, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures };
    },
    projectFitPoints() {
      return projectFit(camera.position, controls.target);
    },
    pickAt(clientX, clientY) {
      return pick(clientX, clientY);
    },
    projectPoint(point) {
      const rect = canvas.getBoundingClientRect();
      scratch.set(point[0], point[1], point[2]).project(camera);
      return {
        x: rect.left + ((scratch.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - scratch.y) / 2) * rect.height,
        depth: scratch.z,
      };
    },
  };
}
