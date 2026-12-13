import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const standard = (color, roughness = .68, metalness = .14) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const glowing = (color, intensity) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: .5 });
const flat = color => new THREE.MeshBasicMaterial({ color });
const radians = THREE.MathUtils.degToRad;

function mesh(parent, geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.castShadow = shadow;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function box(parent, width, height, depth, material, x = 0, y = 0, z = 0, radius = 0, shadow = true) {
  const geometry = radius ? new RoundedBoxGeometry(width, height, depth, 2, radius) : new THREE.BoxGeometry(width, height, depth);
  return mesh(parent, geometry, material, x, y, z, shadow);
}

function cylinder(parent, radius, length, material, x, y, z, sides = 20) {
  return mesh(parent, new THREE.CylinderGeometry(radius, radius, length, sides), material, x, y, z);
}

function batchMeshes(group) {
  group.updateMatrixWorld(true);
  const inverse = group.matrixWorld.clone().invert();
  const batches = new Map();
  group.traverse(object => {
    if (!object.isMesh || object.material.transparent) return;
    const key = `${object.material.id}:${object.castShadow}:${object.receiveShadow}`;
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(object);
  });
  for (const objects of batches.values()) {
    if (objects.length < 2) continue;
    const geometries = objects.map(object => {
      const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
      return geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, object.matrixWorld));
    });
    const first = objects[0];
    const merged = mesh(group, mergeGeometries(geometries), first.material, 0, 0, 0, first.castShadow);
    merged.receiveShadow = first.receiveShadow;
    for (const object of objects) {
      object.removeFromParent();
      object.geometry.dispose();
    }
    for (const geometry of geometries) geometry.dispose();
  }
}

function label(text, color = '#a0b3c6', width = 256, height = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.font = `bold ${Math.floor(height * .66)}px monospace`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = color;
  context.fillText(text, width / 2, height / 2, width - 8);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
}

function makeArena(scene) {
  const arena = new THREE.Group();
  scene.add(arena);
  const graphite = standard(0x202836);
  const edge = standard(0x4c5868);
  const wall = standard(0x344355);
  const trim = standard(0x718498);
  const edgeDark = standard(0x151d28);
  const gold = standard(0xe19a55);
  const grids = [0x768396, 0x79889a, 0x737e90, 0x7c8999, 0x718093].map(color => standard(color, .86, .07));

  box(arena, 13.05, .43, 13.05, edgeDark, 0, -.31, 0, .12);
  box(arena, 12.84, .18, 12.84, edge, 0, -.16, 0, .07);
  box(arena, 12.4, .09, 12.4, graphite, 0, -.07, 0, .025);
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 12; col++) {
      const surface = (row * 17 + col * 7 + row * col * 3) % grids.length;
      box(arena, .979, .045, .979, grids[surface], col - 5.5, -.0225, row - 5.5, 0, false);
    }
  }

  for (let side = 0; side < 4; side++) {
    const bank = new THREE.Group();
    bank.rotation.y = side * Math.PI / 2;
    arena.add(bank);
    const height = side < 2 ? .40 : .94;
    box(bank, 12.48, height, .27, wall, 0, height / 2 - .015, 6.15, .035);
    box(bank, 12.52, .052, .32, trim, 0, height - .014, 6.15, .014);
    box(bank, 12.28, .048, .012, edgeDark, 0, height * .40, 6.009);
    if (side >= 2) box(bank, 11.5, .024, .012, edge, 0, height * .69, 6.009);
    for (let index = -5; index <= 5; index++) {
      box(bank, .085, height + .065, .34, edge, index * 1.08, height * .50, 6.15, .018);
      box(bank, .044, .026, .013, glowing(index % 5 === 0 ? 0xffa55c : 0x87adbc, .25), index * 1.08 + .14, height * .65, 6.005, .003, false);
      box(bank, .025, .006, .115, trim, index, .004, 5.85, 0, false);
    }
    for (const end of [-1, 1]) {
      for (let index = 0; index < 4; index++) {
        const stripe = box(bank, .097, .015, .29, gold, end * (5.10 + index * .19), height + .018, 6.15, 0, false);
        stripe.rotation.y = -.42;
      }
    }
    if (side < 2) {
      const plate = mesh(bank, new THREE.PlaneGeometry(side === 0 ? 1.94 : 1.24, .23), label(side === 0 ? 'TEST BAY 01' : 'RQS / 01'), 0, .16, 6.294, false);
      plate.receiveShadow = false;
    }
  }

  for (const posX of [-6.16, 6.16]) {
    for (const posZ of [-6.16, 6.16]) {
      const postHeight = posX < 0 || posZ < 0 ? 1.03 : .58;
      box(arena, .48, postHeight, .48, edgeDark, posX, postHeight / 2 - .03, posZ, .045);
      box(arena, .48, .09, .48, edge, posX, postHeight - .043, posZ, .028);
      box(arena, .26, .027, .26, gold, posX, postHeight + .01, posZ, .035);
    }
  }

  const axes = new THREE.Group();
  axes.position.set(-5.22, .015, 4.89);
  arena.add(axes);
  const orange = flat(0xdca279);
  const blue = flat(0x9bc5d2);
  box(axes, .62, .005, .028, orange, .31, 0, 0, 0, false);
  box(axes, .028, .005, .62, blue, 0, 0, .31, 0, false);
  for (const [character, color, posX, posZ] of [['X', '#ffd5a9', .78, 0], ['Z', '#caf4ff', 0, .78]]) {
    mesh(axes, new THREE.PlaneGeometry(.24, .24), label(character, color, 64), posX, .003, posZ, false).rotation.x = -Math.PI / 2;
  }
  const floorID = mesh(arena, new THREE.PlaneGeometry(2.25, .3), label('MOTION LAB', '#415468'), -4.17, .009, 5.42, false);
  floorID.rotation.x = -Math.PI / 2;
  batchMeshes(arena);
}

function makeRobot() {
  const robot = new THREE.Group();
  const ivory = standard(0xe4dfd0, .42, .25);
  const pale = standard(0xf3eee2, .51, .22);
  const navy = standard(0x263142, .63, .32);
  const rubber = standard(0x151c27, .85, .11);
  const tread = standard(0x39485a, .78, .19);
  const metal = standard(0x738598, .4, .54);
  const visor = standard(0x121d2a, .25, .3);
  const orange = standard(0xff9648, .48, .26);
  const bright = glowing(0xff9e48, .64);
  const blue = glowing(0x74f5ea, 1.18);

  box(robot, 1.41, .43, 1.37, navy, 0, .48, 0, .12);
  box(robot, 1.26, .66, 1.33, ivory, 0, .85, -.025, .13);
  box(robot, 1.36, .15, 1.35, orange, 0, .73, -.015, .028);
  box(robot, 1.03, .25, .075, navy, 0, .91, .646, .05);
  box(robot, .27, .075, .028, blue, 0, .935, .69, .015);
  box(robot, 1.04, .12, .20, metal, 0, .49, .69, .04);
  box(robot, .32, .098, .41, orange, 0, .48, .86, .035);
  const arrow = new THREE.Shape();
  arrow.moveTo(-.25, 0);
  arrow.lineTo(.25, 0);
  arrow.lineTo(0, .32);
  arrow.closePath();
  const arrowBody = mesh(robot, new THREE.ExtrudeGeometry(arrow, { depth: .055, bevelEnabled: false }), bright, 0, .53, .94);
  arrowBody.rotation.x = Math.PI / 2;

  for (const side of [-1, 1]) {
    const posX = side * .78;
    box(robot, .40, .52, 1.52, rubber, posX, .29, 0, .19);
    for (let index = -5; index <= 5; index++) {
      for (const posY of [.054, .526]) box(robot, .404, .042, .086, tread, posX, posY, index * .119, .016);
    }
    for (const posZ of [-.727, .727]) {
      for (const posY of [.19, .29, .39]) box(robot, .4, .049, .044, tread, posX, posY, posZ, .014);
    }
    box(robot, .07, .29, 1.17, metal, side * .972, .285, 0, .068);
    for (const posZ of [-.435, 0, .435]) {
      const hub = cylinder(robot, .12, .041, navy, side * 1.018, .282, posZ, 16);
      hub.rotation.z = Math.PI / 2;
      const axle = cylinder(robot, .058, .046, posZ === 0 ? orange : ivory, side * 1.041, .282, posZ, 12);
      axle.rotation.z = Math.PI / 2;
    }
    box(robot, .20, .14, .65, pale, side * .65, 1.015, -.035, .022);
    for (let index = 0; index < 3; index++) box(robot, .043, .035, .063, navy, side * .757, .967, -.16 + index * .13, .01);
    box(robot, .15, .13, .085, pale, side * .46, .58, .70, .024);
  }

  cylinder(robot, .28, .26, navy, 0, 1.23, -.015);
  cylinder(robot, .234, .07, orange, 0, 1.33, -.015);
  box(robot, 1.57, .77, 1.15, pale, 0, 1.70, -.04, .15);
  box(robot, 1.40, .55, .23, navy, 0, 1.68, .485, .11);
  box(robot, 1.23, .38, .11, visor, 0, 1.69, .592, .09);
  for (const side of [-1, 1]) {
    box(robot, .226, .126, .034, blue, side * .281, 1.717, .65, .035);
    box(robot, .123, .028, .016, pale, side * .281, 1.743, .67, .008);
    const ear = cylinder(robot, .243, .126, navy, side * .796, 1.68, -.047, 20);
    ear.rotation.z = Math.PI / 2;
    const cap = cylinder(robot, .19, .08, orange, side * .875, 1.68, -.047, 20);
    cap.rotation.z = Math.PI / 2;
    const bolt = cylinder(robot, .078, .035, metal, side * .923, 1.68, -.047, 12);
    bolt.rotation.z = Math.PI / 2;
  }
  box(robot, .74, .035, .56, ivory, .10, 2.088, -.105, .026);
  for (let index = 0; index < 4; index++) box(robot, .29, .016, .042, navy, .18, 2.113, -.28 + index * .104, .007);
  cylinder(robot, .105, .08, navy, -.52, 2.096, -.35);
  cylinder(robot, .029, .44, metal, -.52, 2.31, -.35);
  mesh(robot, new THREE.SphereGeometry(.09, 16, 12), bright, -.52, 2.55, -.35);
  const badge = mesh(robot, new THREE.PlaneGeometry(.40, .11), label('RQ–01', '#1e2b37'), .17, 2.094, .33, false);
  badge.rotation.x = -Math.PI / 2;
  batchMeshes(robot);
  return robot;
}

export function createScene(viewport) {
  const scene = new THREE.Scene();
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.setAttribute('aria-label', '3D robot and walled arena');
  viewport.prepend(renderer.domElement);

  const camera = new THREE.OrthographicCamera(-10, 10, 7, -7, .1, 95);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = .09;
  orbit.minZoom = .67;
  orbit.maxZoom = 2.5;
  orbit.maxPolarAngle = Math.PI * .475;

  let dirty = true;
  const invalidate = () => { dirty = true; };
  const home = () => {
    orbit.enableDamping = false;
    orbit.update();
    orbit.target.set(0, .18, 0);
    camera.position.set(10.5, 12.6, 16.8);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    orbit.update();
    orbit.enableDamping = true;
    invalidate();
  };
  orbit.addEventListener('change', invalidate);
  home();

  scene.add(new THREE.HemisphereLight(0xc6ddfc, 0x55515a, 2.1));
  const sun = new THREE.DirectionalLight(0xffe1c4, 2.55);
  sun.position.set(-4, 11, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -10;
  sun.shadow.camera.right = sun.shadow.camera.top = 10;
  sun.shadow.camera.far = 31;
  sun.shadow.normalBias = .028;
  sun.shadow.bias = -.00014;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x8bbafb, 1.18);
  rim.position.set(5, 5, -7);
  scene.add(rim);

  makeArena(scene);
  const robot = makeRobot();
  scene.add(robot);
  const pad = new THREE.Group();
  scene.add(pad);
  const marker = flat(0xffb675);
  const halo = mesh(pad, new THREE.RingGeometry(1.12, 1.148, 64), marker, 0, .013, 0, false);
  halo.rotation.x = -Math.PI / 2;
  for (let index = 0; index < 4; index++) {
    const angle = index * Math.PI / 2 + Math.PI / 4;
    const tick = box(pad, .20, .005, .036, marker, Math.cos(angle) * 1.19, .015, Math.sin(angle) * 1.19, 0, false);
    tick.rotation.y = -angle;
  }

  const preview = new THREE.Group();
  scene.add(preview);
  const dashGeometry = new THREE.BoxGeometry(.052, .007, .20);
  const pointGeometry = new THREE.RingGeometry(.105, .15, 20);
  const traceMaterial = flat(0xf9bf84);
  const jumpMaterial = flat(0x9ee1dc);
  const setPath = segments => {
    preview.clear();
    for (const { from, to, type } of segments) {
      const diffX = to.x - from.x;
      const diffZ = to.z - from.z;
      const length = Math.hypot(diffX, diffZ);
      const material = type === 'jump' ? jumpMaterial : traceMaterial;
      if (length < .01) continue;
      for (let offset = .25; offset < length - .12; offset += .32) {
        const tick = mesh(preview, dashGeometry, material, from.x + diffX * offset / length, .011, from.z + diffZ * offset / length, false);
        tick.rotation.y = Math.atan2(diffX, diffZ);
      }
      mesh(preview, pointGeometry, material, to.x, .012, to.z, false).rotation.x = -Math.PI / 2;
    }
    invalidate();
  };

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    const ratio = width / height;
    const span = Math.max(13.75, 19 / ratio);
    camera.left = -span * ratio / 2;
    camera.right = span * ratio / 2;
    camera.top = span / 2;
    camera.bottom = -span / 2;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    invalidate();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(viewport);
  resize();

  renderer.setAnimationLoop(() => {
    orbit.update();
    if (!dirty) return;
    dirty = false;
    renderer.render(scene, camera);
  });

  return {
    home,
    setPath,
    setPose(pose, elevation = 0) {
      robot.position.set(pose.x, elevation, pose.z);
      robot.rotation.y = radians(pose.heading);
      pad.position.set(pose.x, 0, pose.z);
      invalidate();
    }
  };
}
