import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
const up = new THREE.Vector3(0, 1, 0);
const materials = {
  base: metal(0x303b52, 0.52, 0.48),
  rim: metal(0x687a9c, 0.53, 0.35),
  black: metal(0x222c3e, 0.48, 0.62),
  white: metal(0xc3cbd8, 0.45, 0.35),
  foil: metal(0xb47732, 0.64, 0.43),
  gold: metal(0xe4aa56, 0.56, 0.38),
  darkGold: metal(0x65462e, 0.53, 0.51),
  fastener: metal(0xa6b1c1, 0.65, 0.35),
  orange: new THREE.MeshStandardMaterial({ color: 0xf58e4f, emissive: 0x77331a, emissiveIntensity: 0.28 }),
};

function metal(color, metalness, roughness) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness });
}

function mesh(parent, geometry, material, x, y, z) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.castShadow = true;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function box(parent, material, x, y, z, width, height, depth) {
  const object = mesh(parent, boxGeometry, material, x, y, z);
  object.scale.set(width, height, depth);
  return object;
}

function cylinder(parent, material, x, y, z, top, bottom, height, segments = 40) {
  return mesh(parent, new THREE.CylinderGeometry(top, bottom, height, segments), material, x, y, z);
}

function rod(parent, material, start, end, radius, segments = 12) {
  const startPoint = new THREE.Vector3(...start);
  const endPoint = new THREE.Vector3(...end);
  const direction = endPoint.clone().sub(startPoint);
  const center = startPoint.addScaledVector(direction, 0.5);
  const object = cylinder(parent, material, center.x, center.y, center.z, radius, radius, direction.length(), segments);
  object.quaternion.setFromUnitVectors(up, direction.normalize());
  return object;
}

function plinth(scene) {
  cylinder(scene, materials.black, 0, 0.093, 0, 1.48, 1.6, 0.186, 64);
  cylinder(scene, materials.rim, 0, 0.199, 0, 1.53, 1.54, 0.045, 64);
  cylinder(scene, materials.base, 0, 0.31, 0, 1.41, 1.51, 0.195, 64);
  cylinder(scene, materials.rim, 0, 0.411, 0, 1.37, 1.42, 0.047, 64);
  cylinder(scene, materials.base, 0, 0.441, 0, 1.33, 1.36, 0.025, 64);
  cylinder(scene, materials.black, 0, 0.56, 0, 0.54, 0.71, 0.23);
  cylinder(scene, materials.rim, 0, 0.68, 0, 0.59, 0.53, 0.08);
  for (let index = 0; index < 12; index += 1) {
    const angle = index * Math.PI / 6;
    cylinder(scene, materials.fastener, Math.sin(angle) * 1.22, 0.465, Math.cos(angle) * 1.22, 0.033, 0.038, 0.022, 6);
  }
  for (const offset of [-0.16, 0, 0.16]) {
    box(scene, materials.orange, offset, 0.305, 1.465, 0.095, 0.034, 0.018);
  }
}

function satelliteBus(scene) {
  const bus = new THREE.Group();
  bus.position.y = 0.71;
  scene.add(bus);
  const shell = box(bus, materials.foil, 0, 0.85, 0, 1.66, 1.51, 1.43);
  shell.material = [materials.foil, materials.foil, materials.gold, materials.black, materials.gold, materials.foil];
  box(bus, materials.rim, 0, 0.13, 0, 1.84, 0.16, 1.58);
  box(bus, materials.black, 0, 0.23, 0, 1.77, 0.095, 1.52);
  box(bus, materials.black, 0, 1.55, 0, 1.79, 0.15, 1.54);
  box(bus, materials.white, 0, 1.665, 0, 1.88, 0.14, 1.61);
  box(bus, materials.base, 0, 1.746, 0, 1.64, 0.035, 1.36);
  for (const side of [-1, 1]) {
    for (const face of [-1, 1]) {
      box(bus, materials.darkGold, side * 0.827, 0.883, face * 0.712, 0.15, 1.28, 0.13);
      box(bus, materials.fastener, side * 0.862, 0.881, face * 0.735, 0.055, 1.16, 0.066);
      cylinder(bus, materials.fastener, side * 0.78, 1.755, face * 0.667, 0.035, 0.036, 0.03, 6);
    }
    for (let stripe = 0; stripe < 12; stripe += 1) {
      box(bus, stripe % 3 === 0 ? materials.darkGold : materials.foil, 0, 0.34 + stripe * 0.097, side * 0.719, 1.43, 0.013, 0.016);
      box(bus, stripe % 3 === 0 ? materials.darkGold : materials.gold, side * 0.837, 0.34 + stripe * 0.097, 0, 0.016, 0.013, 1.18);
    }
    box(bus, materials.rim, side * 0.92, 1.09, 0.02, 0.15, 0.43, 0.49);
    box(bus, materials.black, side * 1.005, 1.09, 0.02, 0.055, 0.33, 0.38);
  }
  box(bus, materials.black, -0.29, 0.88, 0.77, 0.63, 0.53, 0.11);
  box(bus, materials.rim, -0.29, 0.89, 0.84, 0.53, 0.43, 0.045);
  const sensor = cylinder(bus, materials.black, -0.29, 0.89, 0.916, 0.15, 0.16, 0.116, 28);
  sensor.rotation.x = Math.PI / 2;
  const glass = new THREE.MeshStandardMaterial({ color: 0x597bc9, emissive: 0x142757, emissiveIntensity: 0.75, roughness: 0.2, metalness: 0.35 });
  cylinder(bus, glass, -0.29, 0.89, 0.98, 0.105, 0.105, 0.023, 28).rotation.x = Math.PI / 2;
  box(bus, materials.darkGold, 0.383, 0.88, 0.755, 0.38, 0.61, 0.062);
  for (let slot = 0; slot < 7; slot += 1) {
    box(bus, materials.gold, 0.383, 0.67 + slot * 0.069, 0.793, 0.295, 0.021, 0.026);
  }
  box(bus, materials.white, -0.52, 1.801, -0.2, 0.45, 0.105, 0.63);
  box(bus, materials.rim, -0.52, 1.867, -0.2, 0.29, 0.04, 0.49);
  const dish = new THREE.Group();
  dish.position.set(0.30, 2.08, -0.02);
  dish.rotation.set(0.60, 0, -0.34);
  bus.add(dish);
  cylinder(bus, materials.fastener, 0.30, 1.90, -0.02, 0.076, 0.13, 0.30, 16);
  const profile = Array.from({ length: 15 }, (_, index) => {
    const radius = index * 0.039;
    return new THREE.Vector2(radius, radius * radius * 0.69);
  });
  const reflector = new THREE.MeshStandardMaterial({ color: 0xe5dacc, metalness: 0.55, roughness: 0.35, side: THREE.DoubleSide });
  mesh(dish, new THREE.LatheGeometry(profile, 48), reflector, 0, 0, 0);
  mesh(dish, new THREE.TorusGeometry(0.546, 0.016, 8, 48), materials.white, 0, 0.206, 0).rotation.x = Math.PI / 2;
  for (const angle of [0, 2.094, 4.189]) {
    rod(dish, materials.fastener, [Math.cos(angle) * 0.44, 0.138, Math.sin(angle) * 0.44], [0, 0.38, 0], 0.012);
  }
  cylinder(dish, materials.gold, 0, 0.378, 0, 0.06, 0.043, 0.092, 12);
  rod(bus, materials.fastener, [-0.68, 1.76, -0.61], [-0.79, 2.41, -0.69], 0.018);
  mesh(bus, new THREE.SphereGeometry(0.032, 10, 8), materials.orange, -0.79, 2.41, -0.69);
}

function solarWing(scene, direction) {
  const wing = new THREE.Group();
  wing.name = direction < 0 ? 'wing-left' : 'wing-right';
  scene.add(wing);
  const rail = metal(direction < 0 ? 0x8299c9 : 0xac90bc, 0.56, 0.38);
  const solar = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0.33 });
  const back = metal(direction < 0 ? 0x303f71 : 0x503c6f, 0.47, 0.44);
  const trace = metal(direction < 0 ? 0x7390c8 : 0xa17fb4, 0.48, 0.42);
  const tones = (direction < 0 ? [0x3359ae, 0x3b62b8, 0x4070c6, 0x3051a3, 0x4975c3] : [0x60478f, 0x7154a4, 0x7858aa, 0x644b96, 0x8968b3]).map(value => new THREE.Color(value));
  rod(wing, materials.fastener, [0, 0, -0.18], [0, 0, 0.18], 0.126);
  box(wing, materials.gold, direction * 0.218, 0, 0, 0.37, 0.125, 0.24);
  for (const edge of [-1, 1]) {
    rod(wing, materials.rim, [direction * 0.09, -0.02, 0], [direction * 0.44, -0.02, edge * 0.60], 0.033);
  }
  const columns = 6;
  const rows = 7;
  const tileWidth = 0.221;
  const tileDepth = 0.226;
  const cells = new THREE.InstancedMesh(boxGeometry, solar, columns * rows * 3);
  const detail = new THREE.InstancedMesh(boxGeometry, trace, columns * rows * 3);
  cells.receiveShadow = true;
  wing.add(cells, detail);
  const dummy = new THREE.Object3D();
  let index = 0;
  for (let panel = 0; panel < 3; panel += 1) {
    const center = 1.13 + panel * 1.50;
    box(wing, rail, direction * center, 0, 0, 1.435, 0.087, 1.78);
    box(wing, back, direction * center, 0.039, 0, 1.367, 0.048, 1.698);
    box(wing, materials.black, direction * center, -0.082, 0, 1.409, 0.078, 0.125);
    for (let column = 0; column < columns; column += 1) {
      for (let row = 0; row < rows; row += 1) {
        const x = direction * (center + (column - (columns - 1) / 2) * tileWidth);
        const z = (row - (rows - 1) / 2) * tileDepth;
        dummy.position.set(x, 0.068, z);
        dummy.scale.set(tileWidth - 0.018, 0.017, tileDepth - 0.018);
        dummy.updateMatrix();
        cells.setMatrixAt(index, dummy.matrix);
        cells.setColorAt(index, tones[(column * 7 + row * 3 + panel * 2) % tones.length]);
        dummy.position.set(x + direction * 0.067, 0.078, z);
        dummy.scale.set(0.008, 0.004, tileDepth - 0.037);
        dummy.updateMatrix();
        detail.setMatrixAt(index, dummy.matrix);
        index += 1;
      }
    }
    for (const edge of [-1, 1]) {
      box(wing, rail, direction * center, 0.071, edge * 0.839, 1.377, 0.029, 0.025);
      for (const corner of [-1, 1]) {
        box(wing, materials.fastener, direction * (center + corner * 0.67), 0.081, edge * 0.838, 0.064, 0.026, 0.06);
      }
      if (panel < 2) {
        box(wing, materials.gold, direction * (center + 0.747), 0.011, edge * 0.61, 0.134, 0.092, 0.12);
      }
    }
  }
  cells.instanceMatrix.needsUpdate = true;
  cells.instanceColor.needsUpdate = true;
  detail.instanceMatrix.needsUpdate = true;
  box(wing, materials.gold, direction * 4.85, 0.004, 0, 0.058, 0.092, 0.48);
  return wing;
}

function ground(scene) {
  const grid = new THREE.ShaderMaterial({
    vertexShader: `varying vec3 worldPoint;
      void main() {
        worldPoint = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPoint, 1.0);
      }`,
    fragmentShader: `varying vec3 worldPoint;
      float grid(vec2 point) {
        vec2 line = abs(fract(point - 0.5) - 0.5) / max(fwidth(point), vec2(0.00001));
        return 1.0 - min(min(line.x, line.y), 1.0);
      }
      void main() {
        vec2 point = worldPoint.xz;
        float dist = length(point);
        float fade = 1.0 - smoothstep(4.0, 19.0, dist);
        vec3 color = mix(vec3(0.045, 0.066, 0.12), vec3(0.102, 0.144, 0.244), 1.0 - smoothstep(0.0, 15.0, dist));
        color += vec3(0.09, 0.12, 0.18) * fade * (grid(point) * 0.30 + grid(point / 5.0) * 0.33);
        gl_FragColor = vec4(color, 1.0);
      }`,
  });
  const plane = mesh(scene, new THREE.PlaneGeometry(175, 175), grid, 0, -0.011, 0);
  plane.rotation.x = -Math.PI / 2;
  plane.castShadow = plane.receiveShadow = false;
  const shadow = mesh(scene, new THREE.PlaneGeometry(45, 45), new THREE.ShadowMaterial({ opacity: 0.32 }), 0, -0.006, 0);
  shadow.rotation.x = -Math.PI / 2;
  shadow.castShadow = false;
  for (const radius of [2.04, 2.27]) {
    const points = Array.from({ length: 129 }, (_, index) => {
      const angle = index / 128 * Math.PI * 2;
      return new THREE.Vector3(Math.cos(angle) * radius, -0.002, Math.sin(angle) * radius);
    });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineDashedMaterial({ color: 0x587097, dashSize: radius === 2.04 ? 0.8 : 0.129, gapSize: 0.10, transparent: true, opacity: radius === 2.04 ? 0.65 : 0.42 }));
    line.computeLineDistances();
    scene.add(line);
  }
}

export function createViewport(container, leftTag, rightTag) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Interactive satellite model. Use arrow keys to orbit and plus or minus to zoom.');
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c121f);
  const camera = new THREE.OrthographicCamera(-7, 7, 3.5, -3.5, 0.1, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minZoom = 0.55;
  controls.maxZoom = 3.5;
  controls.minPolarAngle = 0.16;
  controls.maxPolarAngle = Math.PI / 2 - 0.035;
  let dirty = true;
  controls.addEventListener('change', () => { dirty = true; });

  function resetView() {
    controls.enableDamping = false;
    controls.reset();
    camera.position.set(3.8, 7.0, 12.3);
    camera.zoom = 1;
    controls.target.set(0, 1.27, 0);
    camera.updateProjectionMatrix();
    controls.update();
    controls.enableDamping = true;
    dirty = true;
  }
  resetView();
  controls.saveState();

  renderer.domElement.addEventListener('keydown', event => {
    const changes = { ArrowLeft: [-0.09, 0], ArrowRight: [0.09, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] };
    if (changes[event.key]) {
      const [azimuth, polar] = changes[event.key];
      const aim = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      aim.theta += azimuth;
      aim.phi = THREE.MathUtils.clamp(aim.phi + polar, controls.minPolarAngle, controls.maxPolarAngle);
      camera.position.setFromSpherical(aim).add(controls.target);
    } else if (['+', '=', '-'].includes(event.key)) {
      camera.zoom = THREE.MathUtils.clamp(camera.zoom * (event.key === '-' ? 0.9 : 1.11), controls.minZoom, controls.maxZoom);
      camera.updateProjectionMatrix();
      dirty = true;
    } else return;
    event.preventDefault();
    controls.update();
  });

  scene.add(new THREE.HemisphereLight(0xc9d8ff, 0x6f6682, 2.45));
  const key = new THREE.DirectionalLight(0xffe9cf, 3.05);
  key.position.set(-3.5, 8, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 6, bottom: -6, near: 0.5, far: 24 });
  key.shadow.normalBias = 0.025;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9db6ff, 2.4);
  rim.position.set(4, 5, -6);
  scene.add(rim);

  ground(scene);
  plinth(scene);
  satelliteBus(scene);
  const wings = { 'wing-left': solarWing(scene, -1), 'wing-right': solarWing(scene, 1) };
  const tags = [[leftTag, wings['wing-left'], -1], [rightTag, wings['wing-right'], 1]];
  let width = 0;
  let height = 0;
  function resize() {
    width = container.clientWidth;
    height = container.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    const horizontal = Math.max(11.7, 6.1 * aspect);
    camera.left = -horizontal / 2;
    camera.right = horizontal / 2;
    camera.top = horizontal / aspect / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    dirty = true;
  }
  new ResizeObserver(resize).observe(container);
  resize();

  const point = new THREE.Vector3();
  return {
    resetView,
    setWing(name, values) {
      const wing = wings[name];
      wing.position.fromArray(values.position);
      wing.rotation.set(...values.rotation.map(THREE.MathUtils.degToRad));
      wing.scale.setScalar(values.scale);
      dirty = true;
    },
    render() {
      controls.update();
      if (!dirty || !width || !height) return;
      dirty = false;
      renderer.render(scene, camera);
      for (const [tag, wing, side] of tags) {
        wing.localToWorld(point.set(side * 3.52, 0.1, -1.04)).project(camera);
        const offset = width < 540 ? 10 : 23;
        const left = (point.x + 1) * width / 2 + side * offset;
        const top = (1 - point.y) * height / 2 - 4;
        tag.hidden = left < (side < 0 ? 66 : 8) || left > width - (side > 0 ? 66 : 8) || top < 59 || top > height - 47;
        tag.style.left = `${left}px`;
        tag.style.top = `${top}px`;
      }
    },
  };
}
