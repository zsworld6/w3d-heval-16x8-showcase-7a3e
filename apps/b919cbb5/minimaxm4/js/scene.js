// Procedural Three.js scene: ground, pedestal, satellite bus and the two
// editable solar wings. Everything is built from primitives at runtime.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const RAD = Math.PI / 180;

const BUS = { width: 1.5, height: 1.3, depth: 1.3, centerY: 1.75 };
const WING = { yoke: 0.3, panel: 0.7, gap: 0.05, height: 1.1, thickness: 0.035, panels: 3 };
const WING_LENGTH = WING.yoke + WING.panels * WING.panel + (WING.panels - 1) * WING.gap;
const VIEW = { azimuth: 22 * RAD, polar: 71 * RAD, margin: 0.84 };

const WING_STYLE = {
  'wing-left': { cell: 0x2f6df6, cellAlt: 0x1f4fc4, frame: 0xdbe4f0, side: -1 },
  'wing-right': { cell: 0xf97316, cellAlt: 0xd9560a, frame: 0xf2d27c, side: 1 },
};

const UP = new THREE.Vector3(0, 1, 0);

function lit(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

function box(width, height, depth, material, x = 0, y = 0, z = 0) {
  const mesh = lit(new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material));
  mesh.position.set(x, y, z);
  return mesh;
}

function cylinder(radiusTop, radiusBottom, height, material, x = 0, y = 0, z = 0, segments = 40) {
  const mesh = lit(new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material));
  mesh.position.set(x, y, z);
  return mesh;
}

function strut(from, to, radius, material) {
  const direction = new THREE.Vector3().subVectors(to, from);
  const length = direction.length();
  const mesh = lit(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 10), material));
  mesh.position.copy(from).addScaledVector(direction, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
  return mesh;
}

function makeGround() {
  const group = new THREE.Group();
  group.name = 'ground';

  const plane = lit(
    new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ color: 0x0d131f, roughness: 0.95, metalness: 0.02, envMapIntensity: 0.25 }),
    ),
    false,
    true,
  );
  plane.rotation.x = -Math.PI / 2;
  group.add(plane);

  const grid = new THREE.GridHelper(48, 48, 0x33466b, 0x1d2942);
  grid.position.y = 0.006;
  grid.material.transparent = true;
  grid.material.opacity = 0.75;
  grid.material.depthWrite = false;
  group.add(grid);

  const pad = lit(
    new THREE.Mesh(
      new THREE.CircleGeometry(2.4, 72),
      new THREE.MeshStandardMaterial({ color: 0x18212f, roughness: 0.82, metalness: 0.15, envMapIntensity: 0.3 }),
    ),
    false,
    true,
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.012;
  group.add(pad);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(2.4, 2.46, 96),
    new THREE.MeshBasicMaterial({ color: 0x5ee6ff, transparent: true, opacity: 0.5, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.018;
  group.add(ring);

  return group;
}

function makePedestal() {
  const group = new THREE.Group();
  group.name = 'pedestal';

  const body = new THREE.MeshStandardMaterial({ color: 0x52647f, metalness: 0.7, roughness: 0.42, envMapIntensity: 0.5 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x5f7190, metalness: 0.8, roughness: 0.4, envMapIntensity: 0.45 });

  group.add(cylinder(0.98, 1.08, 0.18, body, 0, 0.09, 0, 56));
  group.add(cylinder(0.62, 0.8, 0.62, body, 0, 0.49, 0, 56));
  group.add(cylinder(0.76, 0.66, 0.1, trim, 0, 0.85, 0, 56));
  group.add(cylinder(0.42, 0.52, 0.2, trim, 0, 1.0, 0, 40));

  const glow = new THREE.Mesh(
    new THREE.TorusGeometry(0.765, 0.014, 10, 96),
    new THREE.MeshBasicMaterial({ color: 0x5ee6ff }),
  );
  glow.rotation.x = Math.PI / 2;
  glow.position.y = 0.905;
  group.add(glow);

  return group;
}

function makeBus() {
  const group = new THREE.Group();
  group.name = 'satellite-bus';

  const foilA = new THREE.MeshStandardMaterial({ color: 0xd8a93a, metalness: 0.88, roughness: 0.34, envMapIntensity: 0.55 });
  const foilB = new THREE.MeshStandardMaterial({ color: 0xc3942a, metalness: 0.88, roughness: 0.48, envMapIntensity: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c2434, metalness: 0.55, roughness: 0.5, envMapIntensity: 0.35 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xa3b0c4, metalness: 0.9, roughness: 0.3, envMapIntensity: 0.5 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe6edf6, metalness: 0.3, roughness: 0.5, envMapIntensity: 0.4 });

  const halfW = BUS.width / 2;
  const halfH = BUS.height / 2;
  const halfD = BUS.depth / 2;
  const top = BUS.centerY + halfH;
  const skin = 0.03;
  const panelW = halfW - 0.035;
  const panelH = halfH - 0.035;

  group.add(box(BUS.width - 2 * skin, BUS.height - 2 * skin, BUS.depth - 2 * skin, dark, 0, BUS.centerY, 0));

  // Quilted foil blankets on the four side faces and the top face.
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      const y = BUS.centerY + (b * halfH) / 2;
      group.add(box(panelW, panelH, skin, a * b > 0 ? foilA : foilB, (a * halfW) / 2, y, halfD - skin / 2));
      group.add(box(panelW, panelH, skin, a * b > 0 ? foilB : foilA, (a * halfW) / 2, y, -(halfD - skin / 2)));
      group.add(box(skin, panelH, panelW, a * b > 0 ? foilB : foilA, a * (halfW - skin / 2), y, (a * halfD) / 2));
      group.add(box(panelW, skin, panelW, a * b > 0 ? foilA : foilB, (a * halfW) / 2, top - skin / 2, (b * halfD) / 2));
    }
  }

  // Instrument deck on the front face.
  group.add(box(0.62, 0.42, 0.05, dark, -0.3, BUS.centerY + 0.22, halfD + 0.025));
  const lensBarrel = cylinder(0.1, 0.1, 0.08, steel, -0.4, BUS.centerY + 0.24, halfD + 0.09, 28);
  lensBarrel.rotation.x = Math.PI / 2;
  group.add(lensBarrel);
  const lens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.074, 0.074, 0.012, 28),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, metalness: 0.2, roughness: 0.15, emissive: 0x0ea5e9, emissiveIntensity: 0.6 }),
  );
  lens.rotation.x = Math.PI / 2;
  lens.position.set(-0.4, BUS.centerY + 0.24, halfD + 0.136);
  group.add(lens);
  group.add(box(0.24, 0.2, 0.05, steel, 0.38, BUS.centerY - 0.3, halfD + 0.025));
  for (let i = 0; i < 4; i += 1) {
    group.add(box(0.5, 0.03, 0.02, steel, 0.32, BUS.centerY + 0.06 + i * 0.075, halfD + 0.01));
  }

  // Radiator on the back face.
  group.add(box(0.95, 0.66, 0.03, white, 0, BUS.centerY, -(halfD + 0.015)));

  // High-gain dish on a short mast.
  const dish = new THREE.Group();
  const profile = [];
  for (let i = 0; i <= 14; i += 1) {
    const r = (0.46 * i) / 14;
    profile.push(new THREE.Vector2(r, r * r));
  }
  const reflector = lit(
    new THREE.Mesh(
      new THREE.LatheGeometry(profile, 40),
      new THREE.MeshStandardMaterial({ color: 0xe6edf6, metalness: 0.55, roughness: 0.4, side: THREE.DoubleSide, envMapIntensity: 0.45 }),
    ),
  );
  dish.add(reflector);
  dish.add(cylinder(0.012, 0.012, 0.3, steel, 0, 0.15, 0, 10));
  dish.add(cylinder(0.045, 0.02, 0.06, steel, 0, 0.31, 0, 16));
  dish.position.set(0.3, top + 0.3, 0.05);
  dish.rotation.x = 0.6;
  group.add(dish);
  group.add(cylinder(0.035, 0.035, 0.3, steel, 0.3, top + 0.15, 0.05, 14));

  // Star tracker and whip antenna.
  group.add(box(0.26, 0.2, 0.26, dark, -0.42, top + 0.1, -0.25));
  group.add(cylinder(0.012, 0.012, 0.8, steel, -0.42, top + 0.6, -0.25, 8));
  const tip = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xfbbf24, emissiveIntensity: 0.8, roughness: 0.4 }),
  );
  tip.position.set(-0.42, top + 1.0, -0.25);
  group.add(tip);

  // Wing hinge mounts on the bus sides.
  for (const side of [-1, 1]) {
    const mount = cylinder(0.05, 0.05, 0.2, steel, side * 0.75, BUS.centerY, 0, 20);
    mount.rotation.z = Math.PI / 2;
    group.add(mount);
  }

  return group;
}

function makeWing(id) {
  const style = WING_STYLE[id];
  const side = style.side;
  const group = new THREE.Group();
  group.name = id;

  const frameMaterial = new THREE.MeshStandardMaterial({ color: style.frame, metalness: 0.85, roughness: 0.35, envMapIntensity: 0.55 });
  const substrate = new THREE.MeshStandardMaterial({ color: 0x121a29, metalness: 0.3, roughness: 0.65, envMapIntensity: 0.3 });
  const cellMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.5,
    roughness: 0.3,
    envMapIntensity: 0.6,
    emissive: style.cell,
    emissiveIntensity: 0.16,
  });

  // Hinge barrel on the wing root and the yoke that carries the panels.
  group.add(cylinder(0.06, 0.06, 0.26, frameMaterial, 0, 0, 0, 20));
  const root = new THREE.Vector3(0, 0, 0);
  for (const sy of [-1, 1]) {
    group.add(strut(root, new THREE.Vector3(side * WING.yoke, sy * 0.34, 0), 0.018, frameMaterial));
  }
  group.add(box(0.03, 0.74, 0.03, frameMaterial, side * WING.yoke, 0, 0));

  const margin = 0.045;
  const cellGap = 0.02;
  const columns = 3;
  const rows = 4;
  const innerW = WING.panel - 2 * margin;
  const innerH = WING.height - 2 * margin;
  const cellW = (innerW - (columns - 1) * cellGap) / columns;
  const cellH = (innerH - (rows - 1) * cellGap) / rows;
  const cellGeometry = new THREE.BoxGeometry(cellW, cellH, 0.008);
  const cells = new THREE.InstancedMesh(cellGeometry, cellMaterial, WING.panels * columns * rows * 2);
  const toneA = new THREE.Color(style.cell);
  const toneB = new THREE.Color(style.cellAlt);
  const matrix = new THREE.Matrix4();
  let instance = 0;

  for (let p = 0; p < WING.panels; p += 1) {
    const centerX = side * (WING.yoke + WING.panel / 2 + p * (WING.panel + WING.gap));
    group.add(box(WING.panel, WING.height, WING.thickness, substrate, centerX, 0, 0));

    const edge = 0.022;
    const frameDepth = WING.thickness + 0.016;
    group.add(box(WING.panel + edge, edge, frameDepth, frameMaterial, centerX, WING.height / 2, 0));
    group.add(box(WING.panel + edge, edge, frameDepth, frameMaterial, centerX, -WING.height / 2, 0));
    group.add(box(edge, WING.height + edge, frameDepth, frameMaterial, centerX - side * (WING.panel / 2), 0, 0));
    group.add(box(edge, WING.height + edge, frameDepth, frameMaterial, centerX + side * (WING.panel / 2), 0, 0));

    for (const face of [1, -1]) {
      for (let c = 0; c < columns; c += 1) {
        for (let r = 0; r < rows; r += 1) {
          const x = centerX - innerW / 2 + cellW / 2 + c * (cellW + cellGap);
          const y = -innerH / 2 + cellH / 2 + r * (cellH + cellGap);
          const z = face * (WING.thickness / 2 + 0.004);
          matrix.makeTranslation(x, y, z);
          cells.setMatrixAt(instance, matrix);
          cells.setColorAt(instance, (c + r) % 2 === 0 ? toneA : toneB);
          instance += 1;
        }
      }
    }

    if (p < WING.panels - 1) {
      const hingeX = side * (WING.yoke + (p + 1) * WING.panel + p * WING.gap + WING.gap / 2);
      for (const sy of [-1, 1]) {
        group.add(cylinder(0.022, 0.022, 0.14, frameMaterial, hingeX, sy * 0.36, 0, 12));
      }
    }
  }
  cells.instanceMatrix.needsUpdate = true;
  cells.instanceColor.needsUpdate = true;
  cells.castShadow = true;
  cells.receiveShadow = true;
  group.add(cells);

  // Selection outline, shown only while this wing is selected.
  const outline = new THREE.Group();
  const outlineMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const pad = 0.09;
  const bar = 0.02;
  const spanX = WING_LENGTH + pad;
  const spanY = WING.height + 2 * pad;
  outline.add(box(spanX, bar, bar, outlineMaterial, (side * spanX) / 2, spanY / 2, 0));
  outline.add(box(spanX, bar, bar, outlineMaterial, (side * spanX) / 2, -spanY / 2, 0));
  outline.add(box(bar, spanY, bar, outlineMaterial, 0, 0, 0));
  outline.add(box(bar, spanY, bar, outlineMaterial, side * spanX, 0, 0));
  outline.traverse((child) => {
    child.castShadow = false;
    child.receiveShadow = false;
  });
  outline.visible = false;
  group.add(outline);

  group.userData = {
    outline,
    cellMaterial,
    tip: new THREE.Vector3(side * WING_LENGTH, 0, 0),
    corners: [-0.08, side * (WING_LENGTH + 0.04)].flatMap((x) =>
      [-1, 1].flatMap((y) => [-1, 1].map((z) => new THREE.Vector3(x, y * (WING.height / 2 + 0.1), z * 0.05))),
    ),
  };
  return group;
}

export function createSceneView({ canvas, stage, labels }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060a14);
  scene.fog = new THREE.Fog(0x060a14, 22, 64);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment(renderer);
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  pmrem.dispose();

  scene.add(makeGround());
  scene.add(makePedestal());
  scene.add(makeBus());

  const wings = {};
  for (const id of Object.keys(WING_STYLE)) {
    wings[id] = makeWing(id);
    scene.add(wings[id]);
  }

  scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x1a2030, 0.55));

  const key = new THREE.DirectionalLight(0xffffff, 3.0);
  key.position.set(7, 11, 8);
  key.target.position.set(0, 1.5, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -7;
  key.shadow.camera.right = 7;
  key.shadow.camera.top = 7;
  key.shadow.camera.bottom = -7;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 40;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.03;
  scene.add(key, key.target);

  const fill = new THREE.DirectionalLight(0x7aa7ff, 0.9);
  fill.position.set(-8, 4, 4);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffc48a, 1.2);
  rim.position.set(-4, 6, -9);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 2.5;
  controls.maxDistance = 45;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;

  let dirty = true;
  let userMoved = false;
  let fitPoses = [];
  const projected = new THREE.Vector3();

  controls.addEventListener('start', () => {
    userMoved = true;
  });
  controls.addEventListener('change', () => {
    dirty = true;
  });

  function setWingTransform(id, transform) {
    const wing = wings[id];
    if (!wing || !transform) return;
    wing.position.fromArray(transform.position);
    wing.rotation.set(transform.rotation[0] * RAD, transform.rotation[1] * RAD, transform.rotation[2] * RAD);
    wing.scale.setScalar(transform.scale);
    dirty = true;
  }

  function setSelection(id) {
    for (const [wingId, wing] of Object.entries(wings)) {
      const selected = wingId === id;
      wing.userData.outline.visible = selected;
      wing.userData.cellMaterial.emissiveIntensity = selected ? 0.3 : 0.16;
    }
    dirty = true;
  }

  function updateLabels() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    for (const [id, wing] of Object.entries(wings)) {
      const element = labels[id];
      if (!element) continue;
      projected.copy(wing.userData.tip).applyMatrix4(wing.matrixWorld).project(camera);
      const inFront = projected.z > -1 && projected.z < 1;
      const halfWidth = (element.offsetWidth || 80) / 2;
      const x = THREE.MathUtils.clamp((projected.x * 0.5 + 0.5) * width, halfWidth + 6, width - halfWidth - 6);
      const y = THREE.MathUtils.clamp((-projected.y * 0.5 + 0.5) * height - 14, 30, height - 8);
      element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      element.style.opacity = inFront ? '1' : '0';
    }
  }

  // Frames the whole assembly for every keyframe pose so the camera never
  // crops a wing while the timeline is scrubbed.
  function fit() {
    const points = [];
    for (const [id, wing] of Object.entries(wings)) {
      const poses = fitPoses.filter((pose) => pose.id === id);
      for (const pose of poses) {
        const matrix = new THREE.Matrix4().compose(
          new THREE.Vector3().fromArray(pose.position),
          new THREE.Quaternion().setFromEuler(
            new THREE.Euler(pose.rotation[0] * RAD, pose.rotation[1] * RAD, pose.rotation[2] * RAD),
          ),
          new THREE.Vector3().setScalar(pose.scale),
        );
        for (const corner of wing.userData.corners) points.push(corner.clone().applyMatrix4(matrix));
      }
    }
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(angle) * 1.08, 0, Math.sin(angle) * 1.08));
    }
    points.push(new THREE.Vector3(-0.75, 2.4, -0.65), new THREE.Vector3(0.75, 2.4, 0.65));
    points.push(new THREE.Vector3(0.5, 3.05, 0.3), new THREE.Vector3(-0.42, 3.45, -0.25));

    const target = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
    const direction = new THREE.Vector3().setFromSphericalCoords(1, VIEW.polar, VIEW.azimuth);
    const right = new THREE.Vector3().crossVectors(UP, direction).normalize();
    const cameraUp = new THREE.Vector3().crossVectors(direction, right).normalize();
    const tanV = Math.tan((camera.fov * RAD) / 2) * VIEW.margin;
    const tanH = tanV * camera.aspect;

    let distance = 0;
    const offset = new THREE.Vector3();
    for (const point of points) {
      offset.subVectors(point, target);
      const depth = offset.dot(direction);
      distance = Math.max(distance, Math.abs(offset.dot(right)) / tanH + depth, Math.abs(offset.dot(cameraUp)) / tanV + depth);
    }

    camera.position.copy(target).addScaledVector(direction, distance);
    controls.target.copy(target);
    camera.lookAt(target);
    controls.update();
    dirty = true;
  }

  function resize() {
    const width = Math.max(1, stage.clientWidth);
    const height = Math.max(1, stage.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (!userMoved) fit();
    dirty = true;
  }

  function update() {
    const moved = controls.update();
    if (!dirty && !moved) return false;
    dirty = false;
    renderer.render(scene, camera);
    updateLabels();
    return true;
  }

  function project(point) {
    const vector = new THREE.Vector3().fromArray(point).project(camera);
    return { x: vector.x, y: vector.y, z: vector.z };
  }

  return {
    renderer,
    scene,
    camera,
    controls,
    setWingTransform,
    setSelection,
    setFitPoses(poses) {
      fitPoses = poses;
    },
    fit,
    resize,
    update,
    project,
    resetView() {
      userMoved = false;
      fit();
    },
  };
}
