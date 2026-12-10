// Robot Queue Studio - three.js stage: gridded walled arena, procedural robot
// with a forward nose marker, orbit controls and the on-floor plan preview.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ARENA_HALF, WALL_OFFSET, boundaryExit } from './model.js';

const DEG = Math.PI / 180;
const WALL_INNER = ARENA_HALF + WALL_OFFSET; // inner face of the walls
const GRID_EDGE = ARENA_HALF + 0.5; // outer edge of the outermost cells
const WALL_THICKNESS = 0.18;
const WALL_HEIGHT = 1;
const PLINTH_HEIGHT = 0.5;
const APRON = 0.5; // floor strip outside the walls that carries the labels
const PLINTH_SIZE = WALL_INNER * 2 + APRON * 2;
const ROBOT_SCALE = 1.3;
const WHEEL_RADIUS = 0.14 * ROBOT_SCALE;
const HALF_TRACK = 0.32 * ROBOT_SCALE;

// Camera: azimuth is measured from +Z towards +X, elevation above the floor.
const VIEW_AZIMUTH = 25 * DEG;
const VIEW_ELEVATION = 36 * DEG;
const VIEW_DIRECTION = new THREE.Vector3(
  Math.sin(VIEW_AZIMUTH) * Math.cos(VIEW_ELEVATION),
  Math.sin(VIEW_ELEVATION),
  Math.cos(VIEW_AZIMUTH) * Math.cos(VIEW_ELEVATION),
);
const FIT_MARGIN = 0.94;
const FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const COLORS = {
  background: 0x0b1020,
  ground: 0x0e1528,
  plinth: 0x1a2340,
  move: 0x4fd1ff,
  jump: 0xc084fc,
  turn: 0xfbbf24,
  reject: 0xff5d5d,
  marker: 0xff8a3d,
};

function makeFloorTexture(renderer) {
  const size = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  // Drawn once, then uploaded as a texture: keep it CPU-backed so the upload needs no GPU readback.
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const unit = size / PLINTH_SIZE; // pixels per world unit
  const px = (value) => (value + PLINTH_SIZE / 2) * unit;

  // Apron around the walls; it carries the coordinate labels.
  g.fillStyle = '#1b2542';
  g.fillRect(0, 0, size, size);

  // Margin between the grid and the walls.
  g.fillStyle = '#44557a';
  g.fillRect(px(-WALL_INNER), px(-WALL_INNER), WALL_INNER * 2 * unit, WALL_INNER * 2 * unit);

  // Cells.
  for (let cx = -ARENA_HALF; cx <= ARENA_HALF; cx++) {
    for (let cz = -ARENA_HALF; cz <= ARENA_HALF; cz++) {
      const even = (((cx + cz) % 2) + 2) % 2 === 0;
      g.fillStyle = even ? '#566a8f' : '#4d6084';
      g.fillRect(px(cx - 0.5), px(cz - 0.5), unit + 1, unit + 1);
    }
  }

  // Grid lines.
  g.strokeStyle = 'rgba(205, 222, 255, 0.3)';
  g.lineWidth = Math.max(2, unit * 0.018);
  g.beginPath();
  for (let i = 0; i <= ARENA_HALF * 2 + 1; i++) {
    const u = px(-GRID_EDGE + i);
    g.moveTo(u, px(-GRID_EDGE));
    g.lineTo(u, px(GRID_EDGE));
    g.moveTo(px(-GRID_EDGE), u);
    g.lineTo(px(GRID_EDGE), u);
  }
  g.stroke();

  // Frame under the walls.
  g.strokeStyle = 'rgba(127, 216, 255, 0.9)';
  g.lineWidth = unit * 0.035;
  g.strokeRect(px(-WALL_INNER), px(-WALL_INNER), WALL_INNER * 2 * unit, WALL_INNER * 2 * unit);

  // Start marker on the origin cell.
  g.strokeStyle = 'rgba(255, 138, 61, 0.8)';
  g.lineWidth = unit * 0.035;
  g.beginPath();
  g.arc(px(0), px(0), unit * 0.3, 0, Math.PI * 2);
  g.stroke();

  // Axis arrows through the origin: +X and +Z.
  g.strokeStyle = 'rgba(215, 228, 255, 0.6)';
  g.fillStyle = 'rgba(215, 228, 255, 0.7)';
  g.lineWidth = unit * 0.035;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(px(0), px(0));
  g.lineTo(px(1.45), px(0));
  g.moveTo(px(0), px(0));
  g.lineTo(px(0), px(1.45));
  g.stroke();
  g.beginPath();
  g.moveTo(px(1.62), px(0));
  g.lineTo(px(1.42), px(-0.1));
  g.lineTo(px(1.42), px(0.1));
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(px(0), px(1.62));
  g.lineTo(px(-0.1), px(1.42));
  g.lineTo(px(0.1), px(1.42));
  g.closePath();
  g.fill();
  g.font = `italic 700 ${Math.round(unit * 0.3)}px ${FONT_STACK}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('x', px(1.88), px(0));
  g.fillText('z', px(0), px(1.9));

  // Coordinate labels: x runs along the near (+Z) edge, z along the +X edge.
  g.fillStyle = '#a9bbdf';
  g.font = `600 ${Math.round(unit * 0.28)}px ${FONT_STACK}`;
  const labelOffset = WALL_INNER + APRON / 2;
  for (let i = -ARENA_HALF; i <= ARENA_HALF; i++) {
    g.fillText(String(i), px(i), px(labelOffset));
    g.save();
    g.translate(px(labelOffset), px(i));
    g.rotate(-Math.PI / 2);
    g.fillText(String(i), 0, 0);
    g.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function buildArena(renderer) {
  const group = new THREE.Group();
  const side = new THREE.MeshStandardMaterial({ color: COLORS.plinth, roughness: 0.7, metalness: 0.2 });
  const top = new THREE.MeshStandardMaterial({ map: makeFloorTexture(renderer), roughness: 0.82, metalness: 0 });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(PLINTH_SIZE, PLINTH_HEIGHT, PLINTH_SIZE), [
    side,
    side,
    top,
    side,
    side,
    side,
  ]);
  plinth.position.y = -PLINTH_HEIGHT / 2;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshStandardMaterial({ color: COLORS.ground, roughness: 1, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -PLINTH_HEIGHT;
  ground.receiveShadow = true;
  group.add(ground);
  return group;
}

function buildWalls() {
  const group = new THREE.Group();
  const length = WALL_INNER * 2 + WALL_THICKNESS * 2;
  const offset = WALL_INNER + WALL_THICKNESS / 2;
  const glass = new THREE.MeshStandardMaterial({
    color: 0x7fd8ff,
    transparent: true,
    opacity: 0.22,
    roughness: 0.15,
    metalness: 0.1,
    emissive: 0x1b6fa8,
    emissiveIntensity: 0.35,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rail = new THREE.MeshStandardMaterial({
    color: 0x9fe6ff,
    emissive: 0x3fc8ff,
    emissiveIntensity: 1.1,
    roughness: 0.3,
    metalness: 0.1,
  });
  const post = new THREE.MeshStandardMaterial({ color: 0x2a3552, roughness: 0.5, metalness: 0.6 });

  for (const [sx, sz, alongX] of [
    [0, 1, true],
    [0, -1, true],
    [1, 0, false],
    [-1, 0, false],
  ]) {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? length : WALL_THICKNESS, WALL_HEIGHT, alongX ? WALL_THICKNESS : length),
      glass,
    );
    wall.position.set(sx * offset, WALL_HEIGHT / 2, sz * offset);
    wall.renderOrder = 10; // translucent: paint after every floor decal
    group.add(wall);

    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(
        alongX ? length : WALL_THICKNESS + 0.06,
        0.05,
        alongX ? WALL_THICKNESS + 0.06 : length,
      ),
      rail,
    );
    cap.position.set(sx * offset, WALL_HEIGHT + 0.025, sz * offset);
    group.add(cap);
  }

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.3, WALL_HEIGHT + 0.2, 0.3), post);
      pillar.position.set(sx * offset, (WALL_HEIGHT + 0.2) / 2, sz * offset);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      group.add(pillar);
    }
  }
  return group;
}

// The robot is built facing +X. The orange cone on the head is the forward
// nose marker; the ring and chevron on the floor repeat the heading from above.
function buildRobot() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(ROBOT_SCALE);
  root.add(body);

  const shell = new THREE.MeshStandardMaterial({ color: 0xf2f5fa, roughness: 0.42, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x232a38, roughness: 0.6, metalness: 0.4 });
  const arm = new THREE.MeshStandardMaterial({ color: 0x8793a8, roughness: 0.45, metalness: 0.5 });
  const accent = new THREE.MeshStandardMaterial({
    color: 0xff7a1a,
    roughness: 0.35,
    metalness: 0.1,
    emissive: 0xff5a00,
    emissiveIntensity: 0.55,
  });
  const visor = new THREE.MeshStandardMaterial({
    color: 0x0b1b2b,
    roughness: 0.2,
    metalness: 0.3,
    emissive: 0x35d0ff,
    emissiveIntensity: 0.9,
  });
  const eye = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe8fbff, emissiveIntensity: 1.6 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x141820, roughness: 0.85, metalness: 0.2 });
  const hub = new THREE.MeshStandardMaterial({ color: 0x9aa7b8, roughness: 0.3, metalness: 0.8 });
  const beacon = new THREE.MeshStandardMaterial({
    color: 0xff5a36,
    emissive: 0xff3b1f,
    emissiveIntensity: 1.2,
    roughness: 0.4,
  });

  const add = (geometry, material, x, y, z, parent = body) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // Running gear: a housing and two wheels on each side.
  const wheels = [];
  for (const side of [-1, 1]) {
    add(new RoundedBoxGeometry(0.78, 0.2, 0.08, 3, 0.03), dark, 0, 0.17, side * 0.24);
    for (const wx of [-0.22, 0.22]) {
      const wheel = new THREE.Group();
      wheel.position.set(wx, 0.14, side * 0.32);
      const tread = add(new THREE.CylinderGeometry(0.14, 0.14, 0.09, 24), tire, 0, 0, 0, wheel);
      tread.rotation.x = Math.PI / 2;
      const cap = add(new THREE.CylinderGeometry(0.075, 0.075, 0.11, 16), hub, 0, 0, 0, wheel);
      cap.rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.22, 0.04, 0.12), hub, 0, 0, 0, wheel);
      body.add(wheel);
      wheels.push({ group: wheel, side });
    }
  }

  add(new RoundedBoxGeometry(0.74, 0.16, 0.46, 3, 0.05), dark, 0, 0.21, 0);
  add(new RoundedBoxGeometry(0.5, 0.5, 0.46, 4, 0.09), shell, 0, 0.56, 0);
  add(new THREE.BoxGeometry(0.51, 0.045, 0.47), accent, 0, 0.37, 0);
  add(new THREE.BoxGeometry(0.02, 0.15, 0.24), visor, 0.255, 0.6, 0);
  add(new THREE.CylinderGeometry(0.08, 0.1, 0.08, 16), dark, 0, 0.85, 0);

  // Oversized head so the face and nose still read when the arena is small on screen.
  const head = new THREE.Group();
  head.position.set(-0.02, 1.09, 0);
  body.add(head);
  add(new RoundedBoxGeometry(0.56, 0.4, 0.5, 4, 0.11), shell, 0, 0, 0, head);
  add(new THREE.BoxGeometry(0.02, 0.17, 0.4), visor, 0.285, 0.04, 0, head);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.02, 0.07, 0.075), eye, 0.296, 0.04, side * 0.105, head);
    const ear = add(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 16), dark, 0, 0, side * 0.27, head);
    ear.rotation.x = Math.PI / 2;
  }

  // Forward nose marker.
  const nose = add(new THREE.ConeGeometry(0.11, 0.32, 24), accent, 0.42, -0.11, 0, head);
  nose.rotation.z = -Math.PI / 2;
  add(new THREE.SphereGeometry(0.036, 12, 12), eye, 0.58, -0.11, 0, head);

  add(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 8), dark, -0.12, 0.33, 0.1, head);
  add(new THREE.SphereGeometry(0.05, 16, 16), beacon, -0.12, 0.48, 0.1, head);

  for (const side of [-1, 1]) {
    add(new RoundedBoxGeometry(0.12, 0.32, 0.11, 2, 0.045), arm, 0.02, 0.57, side * 0.3);
    add(new THREE.SphereGeometry(0.062, 14, 14), dark, 0.02, 0.38, side * 0.3);
  }

  // Heading marker that stays on the floor while the body jumps.
  const markerMaterial = new THREE.MeshBasicMaterial({
    color: COLORS.marker,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const marker = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.54, 0.6, 56), markerMaterial);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  ring.renderOrder = 4;
  const chevronShape = new THREE.Shape();
  chevronShape.moveTo(0.62, -0.13);
  chevronShape.lineTo(0.78, 0);
  chevronShape.lineTo(0.62, 0.13);
  chevronShape.closePath();
  const chevron = new THREE.Mesh(new THREE.ShapeGeometry(chevronShape), markerMaterial);
  chevron.rotation.x = -Math.PI / 2;
  chevron.position.y = 0.03;
  chevron.renderOrder = 4;
  marker.add(ring, chevron);

  return { root, body, wheels, marker, markerMaterial, beacon };
}

function buildPreview() {
  const group = new THREE.Group();
  const make = (color) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  const mats = { move: make(COLORS.move), jump: make(COLORS.jump), turn: make(COLORS.turn), reject: make(COLORS.reject) };
  const jumpRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.31, 40), make(COLORS.jump));
  jumpRing.rotation.x = -Math.PI / 2;
  jumpRing.position.y = 0.03;
  jumpRing.renderOrder = 3;
  jumpRing.visible = false;
  group.add(jumpRing);
  return { group, mats, jumpRing };
}

export function createStage({ canvas, container }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // No tone mapping: the lights are tuned so an up-facing surface is lit at
  // about 1.0, which keeps the authored colours predictable.

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.background);
  scene.fog = new THREE.Fog(COLORS.background, 48, 130);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 400);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.screenSpacePanning = false;
  controls.minDistance = 3;
  controls.maxDistance = 120;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.target.set(0, 0.35, 0);

  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const shadowSize = small ? 1024 : 2048;

  scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x1a2238, 1.0));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(6.5, 12, 4.5);
  key.castShadow = true;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  key.shadow.camera.left = -9.5;
  key.shadow.camera.right = 9.5;
  key.shadow.camera.top = 9.5;
  key.shadow.camera.bottom = -9.5;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 34;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x8fb4ff, 0.5);
  fill.position.set(-7, 6, -5);
  scene.add(fill);

  scene.add(buildArena(renderer));
  scene.add(buildWalls());
  const robot = buildRobot();
  scene.add(robot.root, robot.marker);
  const preview = buildPreview();
  scene.add(preview.group);

  // Camera fitting: pull back along the view direction until the whole arena
  // sits inside the frame, then slide the image so it is centred vertically.
  const fitPoints = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      fitPoints.push(new THREE.Vector3((sx * PLINTH_SIZE) / 2, 0, (sz * PLINTH_SIZE) / 2));
      fitPoints.push(
        new THREE.Vector3(sx * (WALL_INNER + WALL_THICKNESS), WALL_HEIGHT + 0.1, sz * (WALL_INNER + WALL_THICKNESS)),
      );
    }
  }
  const scratch = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const round = (value, digits) => Number(value.toFixed(digits));
  let viewWidth = 1;
  let viewHeight = 1;

  const fits = (distance) => {
    camera.position.copy(controls.target).addScaledVector(VIEW_DIRECTION, distance);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld(true);
    for (const point of fitPoints) {
      scratch.copy(point).project(camera);
      if (scratch.z > 1 || Math.abs(scratch.x) > FIT_MARGIN || Math.abs(scratch.y) > FIT_MARGIN) return false;
    }
    return true;
  };

  const fitCamera = () => {
    camera.clearViewOffset();
    let near = 3;
    let far = 200;
    for (let i = 0; i < 30; i++) {
      const mid = (near + far) / 2;
      if (fits(mid)) far = mid;
      else near = mid;
    }
    fits(far);
    let top = Infinity;
    let bottom = -Infinity;
    for (const point of fitPoints) {
      scratch.copy(point).project(camera);
      const y = (1 - scratch.y) * 0.5 * viewHeight;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    const limit = ((1 - FIT_MARGIN) / 2) * viewHeight;
    let shift = (top + bottom) / 2 - viewHeight / 2;
    shift = Math.min(Math.max(shift, bottom - (viewHeight - limit)), top - limit);
    camera.setViewOffset(viewWidth, viewHeight, 0, Math.round(shift), viewWidth, viewHeight);
    controls.update();
  };

  let userMoved = false;
  controls.addEventListener('start', () => {
    userMoved = true;
  });

  const resize = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    viewWidth = width;
    viewHeight = height;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (!userMoved) fitCamera();
  };

  function setPose(pose, extras = {}) {
    const { lift = 0, pitch = 0, squash = 0 } = extras;
    const yaw = -pose.heading * DEG;
    robot.root.position.set(pose.x, 0, pose.z);
    robot.root.rotation.y = yaw;
    robot.body.position.y = lift;
    robot.body.rotation.z = pitch;
    robot.body.scale.set(
      ROBOT_SCALE * (1 + squash * 0.5),
      ROBOT_SCALE * (1 - squash),
      ROBOT_SCALE * (1 + squash * 0.5),
    );
    robot.marker.position.set(pose.x, 0, pose.z);
    robot.marker.rotation.y = yaw;
  }

  // forward: distance rolled; turnDegrees: positive is clockwise from above,
  // which drives the wheels on opposite sides in opposite directions.
  function rollWheels(forward, turnDegrees) {
    const roll = forward / WHEEL_RADIUS;
    const turn = (turnDegrees * DEG * HALF_TRACK) / WHEEL_RADIUS;
    for (const wheel of robot.wheels) {
      wheel.group.rotation.z -= roll;
      wheel.group.rotation.z += wheel.side * turn;
    }
  }

  function addStrip(from, to, material, width) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dz);
    if (length < 1e-6) return;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(length, 0.012, width), material);
    strip.position.set((from.x + to.x) / 2, 0.012, (from.z + to.z) / 2);
    strip.rotation.y = Math.atan2(-dz, dx);
    strip.renderOrder = 1;
    preview.group.add(strip);
  }

  function addArc(from, to, height, material) {
    const points = [];
    const samples = 24;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      points.push(
        new THREE.Vector3(
          from.x + (to.x - from.x) * t,
          0.05 + 4 * height * t * (1 - t),
          from.z + (to.z - from.z) * t,
        ),
      );
    }
    const arc = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 48, 0.04, 8, false),
      material,
    );
    arc.renderOrder = 1;
    preview.group.add(arc);
  }

  function addTurnArc(from, degrees, material) {
    const start = -from.heading * DEG;
    const end = -(from.heading + degrees) * DEG;
    const arc = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 0.9, 48, 1, Math.min(start, end), Math.abs(end - start)),
      material,
    );
    arc.rotation.x = -Math.PI / 2;
    arc.position.set(from.x, 0.022, from.z);
    arc.renderOrder = 2;
    preview.group.add(arc);
  }

  function addDot(pose, material) {
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), material);
    dot.rotation.x = -Math.PI / 2;
    dot.position.set(pose.x, 0.026, pose.z);
    dot.renderOrder = 2;
    preview.group.add(dot);
  }

  function addRejection(rejected, material) {
    const radians = rejected.from.heading * DEG;
    const dx = Math.cos(radians);
    const dz = Math.sin(radians);
    const exit = boundaryExit(rejected.from, dx, dz);
    const total = exit.distance + 0.4;
    const at = (d) => ({ x: rejected.from.x + dx * d, z: rejected.from.z + dz * d });
    for (let start = 0.2; start < total; start += 0.32) {
      addStrip(at(start), at(Math.min(start + 0.18, total)), material, 0.09);
    }
    const cross = at(exit.distance + 0.22);
    for (const angle of [Math.PI / 4, -Math.PI / 4]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.014, 0.08), material);
      bar.position.set(cross.x, 0.028, cross.z);
      bar.rotation.y = angle;
      bar.renderOrder = 3;
      preview.group.add(bar);
    }
  }

  function setPreview(plan) {
    for (const child of [...preview.group.children]) {
      if (child === preview.jumpRing) continue;
      preview.group.remove(child);
      child.geometry.dispose();
    }
    if (!plan) return;
    for (const entry of plan.steps) {
      const type = entry.step.type;
      if (type === 'move') addStrip(entry.from, entry.to, preview.mats.move, 0.09);
      else if (type === 'jump') addArc(entry.from, entry.to, entry.arcHeight, preview.mats.jump);
      else addTurnArc(entry.from, entry.step.degrees, preview.mats.turn);
      addDot(entry.to, preview.mats[type]);
    }
    if (plan.rejected) addRejection(plan.rejected, preview.mats.reject);
  }

  function setJumpTarget(pose) {
    preview.jumpRing.visible = Boolean(pose);
    if (pose) preview.jumpRing.position.set(pose.x, 0.03, pose.z);
  }

  let frames = 0;
  function render(timeMs) {
    const t = timeMs / 1000;
    controls.update();
    robot.beacon.emissiveIntensity = 1.15 + 0.65 * Math.sin(t * 4.2);
    robot.markerMaterial.opacity = 0.78 + 0.16 * Math.sin(t * 3.1);
    if (preview.jumpRing.visible) {
      const scale = 1 + 0.07 * Math.sin(t * 11);
      preview.jumpRing.scale.set(scale, scale, 1);
    }
    renderer.render(scene, camera);
    frames += 1;
  }

  // Numbers for debugging and automated checks (no pixels involved).
  const stats = () => {
    robot.root.updateMatrixWorld(true);
    forward.set(1, 0, 0).transformDirection(robot.root.matrixWorld);
    const toPixels = (point) => {
      scratch.copy(point).project(camera);
      return [Math.round((scratch.x * 0.5 + 0.5) * viewWidth), Math.round((1 - scratch.y) * 0.5 * viewHeight)];
    };
    const corners = {
      far: toPixels(new THREE.Vector3(-PLINTH_SIZE / 2, 0, -PLINTH_SIZE / 2)),
      near: toPixels(new THREE.Vector3(PLINTH_SIZE / 2, 0, PLINTH_SIZE / 2)),
      left: toPixels(new THREE.Vector3(-PLINTH_SIZE / 2, 0, PLINTH_SIZE / 2)),
      right: toPixels(new THREE.Vector3(PLINTH_SIZE / 2, 0, -PLINTH_SIZE / 2)),
    };
    const foot = toPixels(new THREE.Vector3(0, 0, 0));
    const crown = toPixels(new THREE.Vector3(0, 1.62 * ROBOT_SCALE, 0));
    const nose = toPixels(new THREE.Vector3(0.56 * ROBOT_SCALE, 0.98 * ROBOT_SCALE, 0));
    return {
      frames,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      camera: camera.position.toArray().map((value) => round(value, 3)),
      nose: forward.toArray().map((value) => round(value, 4)),
      lift: round(robot.body.position.y, 4),
      planDecals: preview.group.children.length - 1,
      corners,
      robotPixels: { foot, crown, nose, height: Math.round(Math.abs(foot[1] - crown[1])) },
    };
  };

  resize();
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(container);
  window.addEventListener('resize', resize);

  return { setPose, rollWheels, setPreview, setJumpTarget, resize, render, stats };
}
