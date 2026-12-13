import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { elements, room } from './layout.js';

const material = (color, roughness = 0.86) => new THREE.MeshStandardMaterial({ color, roughness });

function box(parent, dimensions, position, surface, shadows = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...dimensions), surface);
  mesh.position.set(...position);
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function artTexture(kind) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 768;
  const paint = canvas.getContext('2d');
  const fill = (color, ...bounds) => { paint.fillStyle = color; paint.fillRect(...bounds); };
  const disc = (color, x, y, radius) => { paint.fillStyle = color; paint.beginPath(); paint.arc(x, y, radius, 0, Math.PI * 2); paint.fill(); };
  const text = (value, x, y, size, color, weight = '600') => { paint.fillStyle = color; paint.font = `${weight} ${size}px Arial`; paint.fillText(value, x, y); };
  const arch = (color, x, y, radius, bottom) => {
    paint.beginPath(); paint.arc(x, y, radius, Math.PI, Math.PI * 2); paint.lineTo(x + radius, bottom); paint.lineTo(x - radius, bottom); paint.closePath(); paint.fillStyle = color; paint.fill();
  };
  if (kind === 'horizon') {
    fill('#e5d6b1', 0, 0, 768, 768);
    fill('#344d58', 48, 48, 672, 672);
    disc('#d57c51', 515, 220, 121);
    arch('#7e9d9d', 318, 435, 212, 673);
    arch('#c3b78a', 318, 469, 127, 673);
    arch('#344d58', 318, 515, 54, 673);
    fill('#d9ad72', 98, 673, 571, 10);
  } else if (kind === 'interval') {
    fill('#e5d7bc', 0, 0, 768, 768);
    fill('#986047', 62, 62, 644, 644);
    for (let stripe = 0; stripe < 6; stripe++) arch(stripe % 2 ? '#c88a62' : '#ead5a6', 240 + stripe * 50, 281 + stripe * 50, 81, 654);
    disc('#733f37', 238, 325, 86);
  } else if (kind === 'tempo') {
    fill('#e5d7ba', 0, 0, 768, 768);
    fill('#a4a17b', 52, 52, 664, 664);
    for (let stripe = 0; stripe < 8; stripe++) {
      paint.lineWidth = 10;
      paint.strokeStyle = stripe % 2 ? '#e4cf9b' : '#414e38';
      paint.beginPath(); paint.ellipse(388, 390, 230 - stripe * 20, 267 - stripe * 22, -.43, 0, Math.PI * 2); paint.stroke();
    }
    disc('#cd8658', 385, 390, 55);
  } else if (kind === 'study') {
    fill('#ded2ad', 0, 0, 768, 768);
    fill('#444e37', 38, 38, 692, 692);
    text('F O R M   /   F I E L D', 90, 124, 25, '#e9d9ad');
    fill('#acaa7e', 91, 151, 586, 2);
    arch('#bda471', 377, 363, 203, 587);
    arch('#d9c49a', 377, 379, 137, 587);
    arch('#444e37', 377, 409, 72, 587);
    disc('#b46041', 544, 262, 68);
    text('STUDY  01', 90, 662, 33, '#e9d9ad');
  } else if (kind === 'title') {
    fill('#eee8d8', 0, 0, 768, 768);
    fill('#ac6949', 26, 73, 83, 14);
    text('E X H I B I T I O N   /   0 1', 27, 155, 31, '#735844');
    text('Form in', 19, 326, 130, '#363e32', '700');
    text('balance', 19, 460, 130, '#363e32', '700');
    fill('#aaa28b', 28, 526, 535, 3);
    text('Studies in space and material', 28, 590, 34, '#55594a');
  } else {
    fill('#e2dacf', 0, 0, 768, 768);
    fill('#d0b29e', 62, 62, 644, 644);
    disc('#803e45', 384, 379, 249);
    paint.save(); paint.translate(384, 380); paint.rotate(-.62);
    fill('#db9865', -250, -82, 500, 164);
    fill('#ecce9c', -250, 67, 500, 15);
    paint.restore();
    disc('#3c4240', 384, 379, 69);
  }
  const pixels = paint.getImageData(0, 0, canvas.width, canvas.height);
  let noise = 485;
  for (let offset = 0; offset < pixels.data.length; offset += 4) {
    noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
    const shade = (noise >>> 28) - 8;
    for (let channel = 0; channel < 3; channel++) pixels.data[offset + channel] += shade;
  }
  paint.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function print(parent, position, width, height, kind, frame, turn = 0) {
  const picture = new THREE.Group();
  picture.position.set(...position);
  picture.rotation.y = turn;
  parent.add(picture);
  if (frame) box(picture, [width + 0.068, height + 0.068, 0.055], [0, 0, 0], frame);
  const image = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: artTexture(kind), toneMapped: false }));
  image.position.z = 0.03;
  picture.add(image);
  return picture;
}

function makeFloorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 768;
  const paint = canvas.getContext('2d');
  paint.fillStyle = '#b6afa0';
  paint.fillRect(0, 0, canvas.width, canvas.height);
  const tile = 128;
  for (let row = 0; row < 6; row++) {
    for (let column = 0; column < 8; column++) {
      const shade = (row * 23 + column * 17) % 8;
      paint.fillStyle = `rgb(${210 + shade},${201 + shade},${183 + shade})`;
      paint.fillRect(column * tile + 1, row * tile + 1, tile - 1, tile - 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function architecture(scene) {
  const wall = material('#e5dcc7');
  const fascia = material('#96917c');
  const trim = material('#c2b9a1');
  const oak = material('#5d4532');
  box(scene, [room.width, 0.28, room.depth], [0, -0.14, 0], fascia, false);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(room.width, room.depth), new THREE.MeshStandardMaterial({ map: makeFloorTexture(), roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  box(scene, [12.24, room.height, .20], [-.06, room.height / 2, -4.60], wall);
  box(scene, [.20, room.height, 9.20], [-6.10, room.height / 2, -.10], wall);
  box(scene, [12, .10, .055], [0, .05, -4.469], trim);
  box(scene, [.055, .10, 9], [-5.969, .05, 0], trim);
  print(scene, [-3.55, 2.02, -4.464], 2.86, 2.31, 'horizon', oak);
  print(scene, [-.98, 1.97, -4.464], 1.49, 1.66, 'interval', oak);
  print(scene, [1.06, 1.97, -4.464], 1.56, 1.66, 'tempo', oak);
  print(scene, [4.11, 1.94, -4.47], 2.50, 1.36, 'title');
  print(scene, [-5.96, 1.98, -2.14], 2.44, 2.06, 'orbit', oak, Math.PI / 2);
  print(scene, [-5.96, 1.76, .43], 1.33, 1.25, 'tempo', oak, Math.PI / 2);
  for (const [x, y, z, turn] of [[-1.91, 1.42, -4.46, 0], [.03, 1.42, -4.46, 0], [2.12, 1.42, -4.46, 0], [-5.96, 1.41, -.70, Math.PI / 2]]) {
    const tag = box(scene, [.20, .115, .009], [x, y, z], material('#f8f4e6'), false);
    tag.rotation.y = turn;
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: .16 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -.286;
  ground.receiveShadow = true;
  scene.add(ground);
}

function makeObjects(scene) {
  const display = new THREE.Group();
  const plinth = new THREE.Group();
  const panel = new THREE.Group();
  const bench = new THREE.Group();
  scene.add(display, bench);
  display.add(plinth, panel);

  const limestone = material('#e5d5b9');
  const plinthEdge = material('#d7c8aa');
  box(plinth, [1.24, 1.04, 1.24], [0, .55, 0], limestone);
  box(plinth, [1.30, .055, 1.30], [0, 1.085, 0], plinthEdge);
  box(plinth, [1.17, .06, 1.17], [0, .033, 0], material('#9d927a'));
  const sculpture = new THREE.Mesh(new THREE.TorusGeometry(.364, .132, 32, 88), material('#b74e32', .55));
  sculpture.position.set(0, 1.574, 0);
  sculpture.rotation.set(-.34, .37, -.21);
  sculpture.scale.set(1.00, 1.04, 1.0);
  sculpture.castShadow = true;
  sculpture.receiveShadow = true;
  plinth.add(sculpture);
  const pebble = new THREE.Mesh(new THREE.SphereGeometry(.19, 32, 20), material('#763e32', .59));
  pebble.position.set(.23, 1.28, .24);
  pebble.scale.set(1, .82, 1.16);
  pebble.castShadow = true;
  plinth.add(pebble);

  const olive = material('#4f5940');
  box(panel, [1.86, 2.39, .16], [0, 1.34, 0], olive);
  for (const x of [-.74, .74]) box(panel, [.26, .13, .58], [x, .065, 0], olive);
  print(panel, [0, 1.42, .076], 1.52, 1.82, 'study');

  const benchFrame = material('#494b3e');
  const seat = [material('#81573e'), material('#926448'), material('#a67650')];
  for (const x of [-1.04, 1.04]) {
    box(bench, [.095, .41, .68], [x, .205, 0], benchFrame);
    box(bench, [.25, .065, .72], [x, .033, 0], benchFrame);
  }
  box(bench, [2.21, .080, .44], [0, .392, 0], benchFrame);
  for (let index = 0; index < 4; index++) box(bench, [2.62, .10, .152], [0, .474, (index - 1.5) * .178], seat[index % seat.length]);
  return { display, plinth, panel, bench };
}

function makeOutline(footprint) {
  const [width, depth] = footprint.map(size => size + .11);
  const marks = new THREE.Group();
  const ink = new THREE.MeshBasicMaterial({ color: '#b35232', toneMapped: false });
  const length = .20;
  const thickness = .025;
  for (const sideX of [-1, 1]) for (const sideZ of [-1, 1]) {
    box(marks, [length, .002, thickness], [sideX * (width - length / 2 + thickness / 2), .008, sideZ * depth], ink, false);
    box(marks, [thickness, .002, length], [sideX * width, .008, sideZ * (depth - length / 2 + thickness / 2)], ink, false);
  }
  return marks;
}

export function createGallery(stage) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D gallery. Drag to orbit, scroll to zoom, or use arrow keys to pan.');
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#ebe7dc');
  const hemisphere = new THREE.HemisphereLight('#fff6e6', '#a39a86', 2.02);
  scene.add(hemisphere);
  const sun = new THREE.DirectionalLight('#fff4df', 2.45);
  sun.position.set(-3.4, 10, 5.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: .1, far: 30 });
  sun.shadow.normalBias = .025;
  sun.shadow.bias = -.00015;
  scene.add(sun);
  architecture(scene);
  const objects = makeObjects(scene);
  const outlines = Object.fromEntries(['plinth', 'panel', 'bench'].map(id => {
    const outline = makeOutline(elements[id].footprint);
    objects[id].add(outline);
    return [id, outline];
  }));

  const overview = new THREE.OrthographicCamera(-10, 10, 6, -6, .05, 180);
  const person = new THREE.PerspectiveCamera(55, 1, .06, 180);
  const aspectRatio = () => Math.max(1, stage.clientWidth) / Math.max(1, stage.clientHeight);
  const bounds = [];
  for (const x of [-6.2, 6]) for (const z of [-4.7, 4.5]) {
    bounds.push(new THREE.Vector3(x, -.28, z));
    if (x < -6 || z < -4.5) bounds.push(new THREE.Vector3(x, room.height, z));
  }
  const target = new THREE.Vector3();
  const offset = new THREE.Vector3(12, 10.5, 16);
  overview.position.copy(offset);
  overview.lookAt(target);
  overview.updateMatrixWorld(true);
  const projected = new THREE.Box3().setFromPoints(bounds.map(point => point.clone().applyMatrix4(overview.matrixWorldInverse)));
  const center = projected.getCenter(new THREE.Vector3());
  const size = projected.getSize(new THREE.Vector3());
  target.set(center.x, center.y + .10, 0).applyQuaternion(overview.quaternion);

  let camera = overview;
  let controls;
  const draw = () => renderer.render(scene, camera);

  function resize() {
    const aspect = aspectRatio();
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    const height = Math.max(size.y / .91, size.x / aspect / (aspect < 1.4 ? .93 : .89));
    Object.assign(overview, { left: -height * aspect / 2, right: height * aspect / 2, top: height / 2, bottom: -height / 2 });
    overview.updateProjectionMatrix();
    person.aspect = aspect;
    person.fov = aspect < 1.1 ? 67 : 53;
    person.updateProjectionMatrix();
    draw();
  }

  function setView(mode) {
    controls?.dispose();
    camera = mode === 'person' ? person : overview;
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    if (camera === person) camera.position.set(3.9, 1.66, 4.27);
    else camera.position.copy(target).add(offset);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(camera === person ? new THREE.Vector3(-1.35, 1.52, -2.3) : target);
    controls.maxPolarAngle = Math.PI / 2 - .012;
    controls.minZoom = .55;
    controls.maxZoom = 3.5;
    controls.minDistance = 1.6;
    controls.maxDistance = 37;
    controls.listenToKeyEvents(renderer.domElement);
    controls.addEventListener('change', draw);
    controls.update();
    draw();
  }

  function apply(layout, selected) {
    function update(nodes) {
      for (const node of nodes) {
        const object = objects[node.id];
        object.position.set(node.position.x, 0, node.position.z);
        object.rotation.y = THREE.MathUtils.degToRad(node.rotation);
        object.visible = node.visible;
        if (outlines[node.id]) outlines[node.id].visible = selected === node.id || (selected === 'display' && node.id !== 'bench');
        update(node.children);
      }
    }
    update(layout.elements);
    renderer.shadowMap.needsUpdate = true;
    draw();
  }

  setView('overview');
  resize();
  new ResizeObserver(resize).observe(stage);
  return { apply, setView };
}
