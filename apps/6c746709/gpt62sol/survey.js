import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const form = document.querySelector('#terrain-form');
const fields = Array.from(form.querySelectorAll('input'));
const validation = document.querySelector('#validation');
const meshDetail = document.querySelector('#mesh-detail');
const host = document.querySelector('#scene');
const probeStatus = document.querySelector('#probe-status');
const axes = ['x', 'y', 'z'];
const outputs = axes.map(axis => document.querySelector(`#probe-${axis}`));

const width = 28;
const depth = 24;
const seaWidth = 30.4;
const seaDepth = 26.4;
const palette = ['#224565', '#246e91', '#319f9d', '#81cdb0', '#d1eecb'].map(color => new THREE.Color(color));
const formatter = new Intl.NumberFormat('en-US');

function readSettings() {
  return Object.fromEntries(fields.map(field => [field.name, field.valueAsNumber]));
}

function clearValidation() {
  validation.hidden = true;
  validation.textContent = '';
  fields.forEach(field => {
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
  });
}

function validate() {
  clearValidation();
  const bad = fields.find(field => !field.validity.valid || !Number.isFinite(field.valueAsNumber));
  if (!bad) return true;

  const name = bad.labels[0].firstElementChild.firstChild.textContent;
  const kind = bad.step === '1' ? 'a whole number' : 'a number';
  validation.textContent = `${name} must be ${kind} from ${bad.min} to ${bad.max}.`;
  validation.hidden = false;
  bad.setAttribute('aria-invalid', 'true');
  bad.setAttribute('aria-describedby', 'validation');
  bad.focus();
  return false;
}

function heightAt(x, z, amplitude, frequency, radians) {
  const u = x * .87 + z * .49;
  const v = z * .87 - x * .49;
  const bend = u + 1.8 * Math.sin(v * .24);
  const trough = Math.exp(-((bend - .3) ** 2) / 12);
  const shelf = Math.exp(-((bend - 5.3) ** 2) / 15);
  const swell = Math.sin(frequency * (u + .27 * v) + radians) * .40
    + Math.cos(frequency * (.43 * u - .87 * v) - radians * .7) * .29;
  const ridges = Math.sin(frequency * (1.78 * u + .63 * v) + radians + Math.cos(v * .46)) * .15
    + Math.cos(frequency * (1.21 * u - 2.11 * v) - radians) * .10;
  const grain = Math.sin(x * 2.3 + z * 1.2) * Math.cos(z * 1.7 - x * .51) * .055;
  const shape = Math.tanh(swell + ridges + grain + .59 * shelf - .77 * trough);
  return -.48 - amplitude * (1 - .91 * shape);
}

function makeSurface({ resolution, amplitude, wavelength, phase }) {
  const surface = new THREE.PlaneGeometry(width, depth, resolution - 1, resolution - 1);
  surface.rotateX(-Math.PI / 2);
  const positions = surface.attributes.position;
  const colors = new Float32Array(positions.count * 3);
  const color = new THREE.Color();
  const frequency = 2 * Math.PI / wavelength;
  const radians = THREE.MathUtils.degToRad(phase);

  for (let index = 0; index < positions.count; index++) {
    const elevation = heightAt(positions.getX(index), positions.getZ(index), amplitude, frequency, radians);
    positions.setY(index, elevation);
    const relief = amplitude ? 1 - (-elevation - .48) / (amplitude * 2) : .81;
    const shade = THREE.MathUtils.clamp((relief - .10) * 1.23, 0, 1) * (palette.length - 1);
    const stop = Math.min(Math.floor(shade), palette.length - 2);
    color.copy(palette[stop]).lerp(palette[stop + 1], shade - stop).toArray(colors, index * 3);
  }

  surface.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  surface.computeVertexNormals();
  surface.computeBoundingBox();
  surface.computeBoundingSphere();
  return surface;
}

function makeWalls(surface, resolution, bottom) {
  const border = [];
  const end = resolution - 1;
  for (let step = 0; step < end; step++) border.push(step);
  for (let step = 0; step < end; step++) border.push(step * resolution + end);
  for (let step = end; step > 0; step--) border.push(end * resolution + step);
  for (let step = end; step > 0; step--) border.push(step * resolution);

  const positions = [];
  const colors = [];
  const faces = [];
  const vertices = surface.attributes.position;
  const surfaceColors = surface.attributes.color;
  const rock = new THREE.Color('#162f42');
  const foot = new THREE.Color('#0f2737');
  const color = new THREE.Color();
  border.forEach((index, offset) => {
    const x = vertices.getX(index);
    const z = vertices.getZ(index);
    positions.push(x, vertices.getY(index), z, x, bottom, z);
    color.fromBufferAttribute(surfaceColors, index).lerp(rock, .55);
    colors.push(color.r, color.g, color.b, foot.r, foot.g, foot.b);
    const top = offset * 2;
    const next = ((offset + 1) % border.length) * 2;
    faces.push(top, next, top + 1, next, next + 1, top + 1);
  });

  const walls = new THREE.BufferGeometry();
  walls.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  walls.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  walls.setIndex(faces);
  walls.computeVertexNormals();
  return walls;
}

function outline(halfWidth, halfDepth, elevation, color, opacity) {
  const points = [[-halfWidth, -halfDepth], [halfWidth, -halfDepth], [halfWidth, halfDepth], [-halfWidth, halfDepth]];
  return new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(points.map(([x, z]) => new THREE.Vector3(x, elevation, z))),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
  );
}

function setupScene() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    document.querySelector('#scene-error').hidden = false;
    document.querySelector('#mesh-status').textContent = 'WEBGL UNAVAILABLE';
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', '3D seabed terrain beneath the sea-level plane');
  host.append(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(37, 1, .1, 260);
  const direction = new THREE.Vector3(.89, .83, 1.15).normalize();
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = .13;
  controls.enablePan = false;
  controls.minDistance = 17;
  controls.maxDistance = 150;
  controls.maxPolarAngle = Math.PI * .495;

  scene.add(new THREE.HemisphereLight('#c4edff', '#40586e', 1.55));
  const key = new THREE.DirectionalLight('#e1ffe9', 2.0);
  key.position.set(-12, 18, 2);
  scene.add(key);
  const fill = new THREE.DirectionalLight('#68aefe', .85);
  fill.position.set(8, 4, -13);
  scene.add(fill);

  const surfaceMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .83 });
  surfaceMaterial.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float surveyHeight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nsurveyHeight = position.y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float surveyHeight;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float level = surveyHeight / 0.42;
        float lineDist = abs(fract(level + 0.5) - 0.5);
        float feather = clamp(fwidth(level), 0.014, 0.16);
        float line = 1.0 - smoothstep(feather * 0.32, feather * 1.30 + 0.018, lineDist);
        float major = 1.0 - step(0.5, mod(floor(level + 0.5), 4.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.62 + vec3(0.15, 0.28, 0.27), line * (0.30 + 0.29 * major));`);
  };
  const wallMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .94 });
  const surface = new THREE.Mesh(undefined, surfaceMaterial);
  const walls = new THREE.Mesh(undefined, wallMaterial);
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshBasicMaterial({ color: '#102737', side: THREE.DoubleSide }));
  slab.rotation.x = -Math.PI / 2;
  scene.add(surface, walls, slab);

  const halfWidth = seaWidth / 2;
  const halfDepth = seaDepth / 2;
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(seaWidth, seaDepth), new THREE.MeshBasicMaterial({ color: '#4babc7', transparent: true, opacity: .115, side: THREE.DoubleSide, depthWrite: false }));
  sea.rotation.x = -Math.PI / 2;
  sea.renderOrder = 2;
  scene.add(sea);

  const gridPositions = [];
  for (let x = -12; x <= 12; x += 4) gridPositions.push(x, .011, -halfDepth, x, .011, halfDepth);
  for (let z = -12; z <= 12; z += 4) gridPositions.push(-halfWidth, .011, z, halfWidth, .011, z);
  const grid = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(gridPositions, 3)),
    new THREE.LineBasicMaterial({ color: '#7ed7e0', transparent: true, opacity: .20, depthWrite: false })
  );
  const seaEdge = outline(halfWidth, halfDepth, .013, '#84d9e6', .66);
  grid.renderOrder = 3;
  seaEdge.renderOrder = 3;
  scene.add(grid, seaEdge);

  const frame = outline(width / 2, depth / 2, 0, '#5497ab', .54);
  scene.add(frame);
  const guides = new THREE.LineSegments(undefined, new THREE.LineDashedMaterial({ color: '#6ca7b9', transparent: true, opacity: .52, dashSize: .23, gapSize: .25, depthWrite: false }));
  scene.add(guides);

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(54, 48), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: 'varying vec2 coords; void main() { coords = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 coords; void main() { float radius = length((coords - 0.5) * 2.0); gl_FragColor = vec4(0.015, 0.047, 0.07, (1.0 - smoothstep(0.25, 1.0, radius)) * 0.6); }'
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = -1;
  scene.add(shadow);

  const marker = new THREE.Group();
  const markerDot = new THREE.Mesh(new THREE.SphereGeometry(.22, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffd4a0' }));
  const markerStem = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, .65, 8), new THREE.MeshBasicMaterial({ color: '#ff9e73' }));
  const markerRing = new THREE.Mesh(new THREE.TorusGeometry(.32, .027, 8, 28), new THREE.MeshBasicMaterial({ color: '#ff9e73' }));
  markerDot.position.y = .72;
  markerStem.position.y = .325;
  markerRing.rotation.x = -Math.PI / 2;
  markerRing.position.y = .035;
  marker.add(markerDot, markerStem, markerRing);
  marker.visible = false;
  scene.add(marker);

  const axisDisplay = axes.map((axis, index) => ({
    basis: new THREE.Vector3().setComponent(index, 1),
    line: document.querySelector(`#axis-${axis}`),
    label: document.querySelector(`#axis-label-${axis}`)
  }));
  const orientation = new THREE.Quaternion();
  const projected = new THREE.Vector3();
  const center = new THREE.Vector3();
  let request = null;
  let initialDistance = 0;
  let bottom = -7;

  function invalidate() {
    if (request === null) request = requestAnimationFrame(draw);
  }

  function draw() {
    request = null;
    controls.update();
    renderer.render(scene, camera);
    orientation.copy(camera.quaternion).invert();
    for (const { basis, line, label } of axisDisplay) {
      projected.copy(basis).applyQuaternion(orientation);
      line.setAttribute('x2', 32 + projected.x * 21);
      line.setAttribute('y2', 35 - projected.y * 21);
      label.setAttribute('x', 32 + projected.x * 30);
      label.setAttribute('y', 35 - projected.y * 30);
    }
  }

  controls.addEventListener('change', invalidate);

  function fitDistance() {
    const fitCamera = camera.clone();
    const limitX = camera.aspect < 1.32 ? .91 : .88;
    const limitY = camera.aspect < 1.32 ? .68 : .79;
    let near = 18;
    let far = 180;
    for (let iteration = 0; iteration < 16; iteration++) {
      const distance = (near + far) / 2;
      fitCamera.position.copy(center).addScaledVector(direction, distance);
      fitCamera.lookAt(center);
      fitCamera.updateMatrixWorld(true);
      let fits = true;
      for (const x of [-halfWidth, halfWidth]) {
        for (const y of [bottom, 0]) {
          for (const z of [-halfDepth, halfDepth]) {
            projected.set(x, y, z).project(fitCamera);
            if (Math.abs(projected.x) > limitX || Math.abs(projected.y) > limitY) fits = false;
          }
        }
      }
      if (fits) far = distance;
      else near = distance;
    }
    return far;
  }

  function frameView(reset = false) {
    center.set(0, bottom * .46, 0);
    const distance = fitDistance();
    if (reset || !initialDistance) {
      controls.enableDamping = false;
      controls.update();
      controls.target.copy(center);
      camera.position.copy(center).addScaledVector(direction, distance);
      camera.lookAt(center);
      controls.enableDamping = true;
    } else {
      camera.position.sub(controls.target).multiplyScalar(distance / initialDistance).add(center);
      controls.target.copy(center);
    }
    initialDistance = distance;
    controls.update();
    invalidate();
  }

  function resize() {
    const { clientWidth, clientHeight } = host;
    if (!clientWidth || !clientHeight) return;
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(clientWidth, clientHeight, false);
    frameView();
  }

  function selectVertex(vertex) {
    marker.visible = Boolean(vertex);
    for (const [index, output] of outputs.entries()) {
      const value = vertex?.[axes[index]];
      output.value = value === undefined ? '—' : (Math.abs(value) < .005 ? 0 : value).toFixed(2);
    }
    if (vertex) marker.position.copy(vertex);
    probeStatus.classList.toggle('active', Boolean(vertex));
    probeStatus.lastChild.textContent = vertex ? ' Vertex selected' : ' No vertex selected';
    invalidate();
  }

  function rebuild(settings, reset = false) {
    const nextSurface = makeSurface(settings);
    bottom = nextSurface.boundingBox.min.y - .72;
    const nextWalls = makeWalls(nextSurface, settings.resolution, bottom);
    surface.geometry.dispose();
    walls.geometry.dispose();
    surface.geometry = nextSurface;
    walls.geometry = nextWalls;
    slab.position.y = bottom;
    shadow.position.y = bottom - .52;
    frame.position.y = bottom + .014;

    const corners = [];
    for (const x of [-halfWidth, halfWidth]) {
      for (const z of [-halfDepth, halfDepth]) corners.push(x, 0, z, x, bottom, z);
    }
    guides.geometry.dispose();
    guides.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    guides.computeLineDistances();
    meshDetail.innerHTML = `${settings.resolution} × ${settings.resolution} GRID <b>/</b> ${formatter.format(nextSurface.attributes.position.count)} VERTICES`;
    selectVertex(null);
    frameView(reset);
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const candidate = new THREE.Vector3();
  const nearest = new THREE.Vector3();

  function probe(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    if (Math.abs(pointer.x) > 1 || Math.abs(pointer.y) > 1) return;
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    const [hit] = raycaster.intersectObject(surface, false);
    if (!hit) return;

    const vertices = surface.geometry.attributes.position;
    let minimum = Infinity;
    for (let index = 0; index < vertices.count; index++) {
      candidate.fromBufferAttribute(vertices, index);
      const distance = candidate.distanceToSquared(hit.point);
      if (distance < minimum) {
        minimum = distance;
        nearest.copy(candidate);
      }
    }
    selectVertex(nearest);
  }

  const pointers = new Set();
  let gesture = null;
  canvas.addEventListener('pointerdown', event => {
    pointers.add(event.pointerId);
    if (pointers.size > 1) gesture = null;
    else if (event.button === 0 && event.isPrimary) {
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }
  });
  function checkMovement(event) {
    if (gesture?.id !== event.pointerId) return;
    const threshold = event.pointerType === 'touch' ? 7 : 4;
    if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > threshold) gesture = null;
  }
  canvas.addEventListener('pointermove', checkMovement);
  canvas.addEventListener('pointerup', event => {
    checkMovement(event);
    if (gesture?.id === event.pointerId) probe(event);
    cancelPointer(event);
  });
  function cancelPointer(event) {
    pointers.delete(event.pointerId);
    if (gesture?.id === event.pointerId) gesture = null;
  }
  canvas.addEventListener('pointercancel', cancelPointer);
  canvas.addEventListener('lostpointercapture', cancelPointer);

  rebuild(readSettings(), true);
  resize();
  new ResizeObserver(resize).observe(host);
  return { rebuild };
}

const workbench = setupScene();
form.addEventListener('submit', event => {
  event.preventDefault();
  if (validate()) workbench?.rebuild(readSettings());
});
document.querySelector('#reset-button').addEventListener('click', () => {
  form.reset();
  clearValidation();
  workbench?.rebuild(readSettings(), true);
});
