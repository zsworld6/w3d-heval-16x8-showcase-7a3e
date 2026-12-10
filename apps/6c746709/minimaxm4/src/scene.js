// Three.js scene for the Seabed Survey workbench: renderer, lighting, orbit
// controls, the sea-level plane, the seabed mesh and the probe marker.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EXTENT, HALF } from './config.js';
import { buildField, findNearestVertex, rampGradient, rampLinear } from './terrain.js';

const DEG = Math.PI / 180;
const DEFAULT_VIEW = Object.freeze({ azimuth: 35 * DEG, polar: 60 * DEG });
/** Fraction of the half-view the survey block may fill when the camera is framed. */
const FIT_MARGIN = 0.86;
/** Vertical field of view; on taller canvases it widens to keep the horizontal framing. */
const BASE_FOV = 38;
const FOV_LOCK_ASPECT = 1.15;
const PROBE_COLOR = 0xffb23e;
const MARKER_RADIUS = 2;
const DRAG_SLOP = { mouse: 5, touch: 10, pen: 8 };
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function createBackdrop() {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  const gradient = context.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, '#0d3142');
  gradient.addColorStop(0.55, '#071b26');
  gradient.addColorStop(1, '#030a10');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 4, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Vertex positions, depth colours and indices for the seabed surface. */
function buildTerrainGeometry(field) {
  const { n, cell, heights, mean, min, max } = field;
  const positions = new Float32Array(n * n * 3);
  const colors = new Float32Array(n * n * 3);
  const span = max - min;

  for (let j = 0, p = 0; j < n; j++) {
    const z = -HALF + j * cell;
    for (let i = 0; i < n; i++, p += 3) {
      const h = heights[j * n + i];
      positions[p] = -HALF + i * cell;
      positions[p + 1] = mean + h;
      positions[p + 2] = z;
      rampLinear(span > 1e-6 ? (h - min) / span : 0.5, colors, p);
    }
  }

  const cells = n - 1;
  const index = new Uint32Array(cells * cells * 6);
  for (let j = 0, k = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      index[k++] = a;
      index[k++] = c;
      index[k++] = b;
      index[k++] = b;
      index[k++] = c;
      index[k++] = d;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Side walls that turn the height field into a solid block of seabed. */
function buildWallGeometry(field) {
  const { n, cell, mean, baseY } = field;
  const positions = [];
  const edge = (i, j) => ({ x: -HALF + i * cell, y: mean + field.heights[j * n + i], z: -HALF + j * cell });
  // Walk the perimeter clockwise (seen from above) so every wall faces outward.
  const walls = [
    (k) => edge(k, n - 1),
    (k) => edge(n - 1, n - 1 - k),
    (k) => edge(n - 1 - k, 0),
    (k) => edge(0, k),
  ];
  for (const wall of walls) {
    for (let k = 0; k < n - 1; k++) {
      const a = wall(k);
      const b = wall(k + 1);
      positions.push(a.x, a.y, a.z, a.x, baseY, a.z, b.x, b.y, b.z);
      positions.push(b.x, b.y, b.z, a.x, baseY, a.z, b.x, baseY, b.z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Water-column edges from the sea surface down to the block, plus the block's footprint. */
function buildFrameGeometry(field) {
  const { n, cell, mean, baseY } = field;
  const corner = (i, j) => new THREE.Vector3(-HALF + i * cell, mean + field.heights[j * n + i], -HALF + j * cell);
  const corners = [corner(0, n - 1), corner(n - 1, n - 1), corner(n - 1, 0), corner(0, 0)];
  const points = [];
  corners.forEach((current, k) => {
    const next = corners[(k + 1) % 4];
    points.push(new THREE.Vector3(current.x, 0, current.z), current);
    points.push(new THREE.Vector3(current.x, baseY, current.z), new THREE.Vector3(next.x, baseY, next.z));
  });
  return new THREE.BufferGeometry().setFromPoints(points);
}

export function createSurvey({ canvas, host, seaTag, probeTag, compassRose, onProbe = () => {} }) {
  let dirty = true;
  let width = 1;
  let height = 1;
  let field = null;
  let markerScale = 1;
  let probeTagWidth = 0;
  let viewTween = null;
  const probeAnim = { start: -1, duration: 900 };

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = createBackdrop();
  scene.fog = new THREE.Fog(0x061a24, 420, 2400);

  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 1, 5000);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.rotateSpeed = 0.75;
  controls.zoomSpeed = 0.9;
  controls.minDistance = 50;
  controls.maxDistance = 1100;
  controls.minPolarAngle = 4 * DEG;
  controls.maxPolarAngle = 86 * DEG;
  controls.addEventListener('change', () => {
    dirty = true;
  });

  // Lighting: soft sky fill plus a low, warm key light that rakes across the swells.
  scene.add(new THREE.HemisphereLight(0xd6f1ff, 0x1b4656, 1.7));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
  sun.position.set(-137, 161, 115);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x63c2e0, 0.55);
  fill.position.set(160, 60, -140);
  scene.add(fill);

  // Translucent sea-level plane at y = 0, with a survey grid drawn on it.
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(EXTENT, EXTENT),
    new THREE.MeshStandardMaterial({
      color: 0x38b6d6,
      transparent: true,
      opacity: 0.28,
      roughness: 0.32,
      metalness: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.renderOrder = 2;
  scene.add(sea);

  const gridPoints = [];
  const step = EXTENT / 8;
  for (let v = -HALF; v <= HALF + 1e-6; v += step) {
    gridPoints.push(new THREE.Vector3(-HALF, 0, v), new THREE.Vector3(HALF, 0, v));
    gridPoints.push(new THREE.Vector3(v, 0, -HALF), new THREE.Vector3(v, 0, HALF));
  }
  const seaGrid = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(gridPoints),
    new THREE.LineBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.2, depthWrite: false }),
  );
  seaGrid.renderOrder = 3;
  scene.add(seaGrid);

  const rimPoints = [
    new THREE.Vector3(-HALF, 0, -HALF),
    new THREE.Vector3(HALF, 0, -HALF),
    new THREE.Vector3(HALF, 0, HALF),
    new THREE.Vector3(-HALF, 0, HALF),
  ];
  const seaRim = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(rimPoints),
    new THREE.LineBasicMaterial({ color: 0xbff1ff, transparent: true, opacity: 0.7, depthWrite: false }),
  );
  seaRim.renderOrder = 4;
  scene.add(seaRim);

  const frame = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.34, depthWrite: false }),
  );
  frame.renderOrder = 1;
  scene.add(frame);

  // Seabed surface and the solid walls beneath it.
  const terrain = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }),
  );
  terrain.name = 'seabed';
  scene.add(terrain);

  const walls = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshStandardMaterial({ color: 0x2a5d70, roughness: 1, metalness: 0 }),
  );
  scene.add(walls);

  // Probe: a sounding line from the sea surface down to the sampled vertex.
  const probe = new THREE.Group();
  probe.visible = false;
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(MARKER_RADIUS, 28, 18),
    new THREE.MeshBasicMaterial({ color: PROBE_COLOR, transparent: true, depthTest: false, fog: false }),
  );
  dot.renderOrder = 10;
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.3, 1, 10),
    new THREE.MeshBasicMaterial({ color: 0xffc56b, fog: false }),
  );
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(MARKER_RADIUS * 1.15, MARKER_RADIUS * 1.65, 48),
    new THREE.MeshBasicMaterial({ color: PROBE_COLOR, side: THREE.DoubleSide, fog: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  const ping = new THREE.Mesh(
    new THREE.RingGeometry(MARKER_RADIUS * 1.5, MARKER_RADIUS * 1.8, 56),
    new THREE.MeshBasicMaterial({
      color: 0xffd28a,
      transparent: true,
      opacity: 0,
      depthTest: false,
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  ping.rotation.x = -Math.PI / 2;
  ping.renderOrder = 9;
  ping.visible = false;
  probe.add(stem, ring, ping, dot);
  scene.add(probe);

  // Faint ring that previews the vertex under the cursor.
  const hoverRing = new THREE.Mesh(
    new THREE.RingGeometry(MARKER_RADIUS * 0.8, MARKER_RADIUS * 1.05, 40),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.75,
      depthTest: false,
      side: THREE.DoubleSide,
      fog: false,
    }),
  );
  hoverRing.rotation.x = -Math.PI / 2;
  hoverRing.renderOrder = 8;
  hoverRing.visible = false;
  scene.add(hoverRing);

  const seaCorners = rimPoints.map((point) => point.clone());
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const projected = new THREE.Vector3();
  const scratchCamera = new THREE.PerspectiveCamera();
  const scratch = new THREE.Vector3();
  const orbitDirection = new THREE.Vector3();
  // Eight corners of the survey block: four at sea level, four at the base.
  const blockCorners = [];
  for (const x of [-HALF, HALF]) {
    for (const z of [-HALF, HALF]) blockCorners.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 0, z));
  }

  function resize() {
    const nextWidth = host.clientWidth;
    const nextHeight = host.clientHeight;
    if (nextWidth < 1 || nextHeight < 1) return;
    width = nextWidth;
    height = nextHeight;
    renderer.setSize(width, height, false);
    const aspect = width / height;
    camera.aspect = aspect;
    camera.fov =
      aspect >= FOV_LOCK_ASPECT
        ? BASE_FOV
        : (2 * Math.atan((Math.tan((BASE_FOV * DEG) / 2) * FOV_LOCK_ASPECT) / aspect)) / DEG;
    camera.updateProjectionMatrix();
    dirty = true;
  }

  /** Screen-space bounds of the block for a camera `distance` away from `target`. */
  function measure(target, direction, distance) {
    scratchCamera.fov = camera.fov;
    scratchCamera.aspect = camera.aspect;
    scratchCamera.near = camera.near;
    scratchCamera.far = camera.far;
    scratchCamera.updateProjectionMatrix();
    scratchCamera.position.copy(target).addScaledVector(direction, distance);
    scratchCamera.lookAt(target);
    scratchCamera.updateMatrixWorld();
    const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    for (const point of blockCorners) {
      scratch.copy(point).project(scratchCamera);
      bounds.minX = Math.min(bounds.minX, scratch.x);
      bounds.maxX = Math.max(bounds.maxX, scratch.x);
      bounds.minY = Math.min(bounds.minY, scratch.y);
      bounds.maxY = Math.max(bounds.maxY, scratch.y);
    }
    return bounds;
  }

  /** Smallest camera distance along `direction` that keeps the whole block in view. */
  function fitDistance(target, direction) {
    let near = 60;
    let far = 2400;
    for (let pass = 0; pass < 26; pass++) {
      const distance = (near + far) / 2;
      const bounds = measure(target, direction, distance);
      const extent = Math.max(Math.abs(bounds.minX), Math.abs(bounds.maxX), Math.abs(bounds.minY), Math.abs(bounds.maxY));
      if (extent > FIT_MARGIN) near = distance;
      else far = distance;
    }
    return far;
  }

  /** Raise or lower the look-at point until the block sits centred vertically on screen. */
  function centreTarget(target, direction, distance) {
    const worldPerNdc = distance * Math.tan((camera.fov * DEG) / 2);
    for (let pass = 0; pass < 8; pass++) {
      const bounds = measure(target, direction, distance);
      const offset = (bounds.minY + bounds.maxY) / 2;
      if (Math.abs(offset) < 0.002) break;
      target.y += offset * worldPerNdc;
    }
    return target;
  }

  /** Put the camera back at the default three-quarter view, framed on the block. */
  function resetView() {
    viewTween = null;
    // Flush any leftover orbit inertia so the reset pose is exact.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;

    const direction = new THREE.Vector3().setFromSphericalCoords(1, DEFAULT_VIEW.polar, DEFAULT_VIEW.azimuth);
    const target = new THREE.Vector3(0, field.baseY * 0.45, 0);
    let distance = fitDistance(target, direction);
    centreTarget(target, direction, distance);
    distance = fitDistance(target, direction);
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(direction, distance);
    camera.lookAt(target);
    controls.update();
    dirty = true;
  }

  function stepViewTween(now) {
    if (!viewTween) return false;
    const t = Math.min(1, (now - viewTween.start) / viewTween.duration);
    const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    const next = viewTween.from + (viewTween.to - viewTween.from) * eased;
    const delta = next - viewTween.current;
    viewTween.current = next;
    controls.target.y += delta;
    camera.position.y += delta;
    if (t >= 1) viewTween = null;
    return true;
  }

  /** Re-centre the orbit target vertically when the block changes height. */
  function retarget() {
    orbitDirection.copy(camera.position).sub(controls.target);
    const distance = orbitDirection.length();
    orbitDirection.divideScalar(distance);
    const from = controls.target.y;
    const to = centreTarget(new THREE.Vector3(controls.target.x, from, controls.target.z), orbitDirection, distance).y;
    if (Math.abs(to - from) < 0.01) return;
    if (reducedMotion) {
      controls.target.y = to;
      camera.position.y += to - from;
      dirty = true;
      return;
    }
    viewTween = { from, to, current: from, start: performance.now(), duration: 420 };
  }

  function clearProbe() {
    probe.visible = false;
    ping.visible = false;
    probeAnim.start = -1;
    probeTag.style.visibility = 'hidden';
    dirty = true;
    onProbe(null);
  }

  /** Regenerate the mesh from `params`, recompute normals and drop any probe. */
  function rebuild(params) {
    field = buildField(params);
    terrain.geometry.dispose();
    terrain.geometry = buildTerrainGeometry(field);
    walls.geometry.dispose();
    walls.geometry = buildWallGeometry(field);
    frame.geometry.dispose();
    frame.geometry = buildFrameGeometry(field);
    for (let k = 4; k < blockCorners.length; k++) blockCorners[k].y = field.baseY;
    clearProbe();
    retarget();
    dirty = true;
    return {
      n: field.n,
      cell: field.cell,
      vertices: field.vertexCount,
      triangles: field.triangleCount,
      yMin: field.yMin,
      yMax: field.yMax,
      gradient: rampGradient(),
    };
  }

  /** Raycast the seabed block; returns the nearest grid vertex to the hit point. */
  function pick(clientX, clientY) {
    if (!field) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    // The side walls are part of the block too; their nearest vertex is the edge above the hit.
    const [hit] = raycaster.intersectObjects([terrain, walls], false);
    if (!hit) return null;
    const index = findNearestVertex(field, hit.point.x, hit.point.y, hit.point.z);
    const column = index % field.n;
    const row = (index - column) / field.n;
    const [x, y, z] = field.vertex(column, row);
    return { index, row, column, x, y, z };
  }

  function placeProbe(vertex) {
    const normals = terrain.geometry.getAttribute('normal');
    const normal = [normals.getX(vertex.index), normals.getY(vertex.index), normals.getZ(vertex.index)];
    const depth = -vertex.y;

    dot.position.set(vertex.x, vertex.y, vertex.z);
    ring.position.set(vertex.x, 0.08, vertex.z);
    ping.position.set(vertex.x, 0.12, vertex.z);
    stem.position.set(vertex.x, vertex.y / 2, vertex.z);
    stem.scale.set(1, Math.max(depth, 0.001), 1);
    probe.visible = true;
    dirty = true;

    const info = {
      ...vertex,
      depth,
      normal,
      slope: Math.acos(THREE.MathUtils.clamp(normal[1], -1, 1)) / DEG,
    };
    onProbe(info);
    probeTagWidth = probeTag.offsetWidth;

    if (reducedMotion) {
      ping.visible = false;
      dot.scale.setScalar(markerScale);
    } else {
      ping.visible = true;
      probeAnim.start = performance.now();
    }
    return info;
  }

  function probeAt(clientX, clientY) {
    const vertex = pick(clientX, clientY);
    // A click that misses the terrain leaves any existing probe untouched.
    if (vertex) placeProbe(vertex);
    return Boolean(vertex);
  }

  function stepProbeAnim(now) {
    if (probeAnim.start < 0) return false;
    const t = (now - probeAnim.start) / probeAnim.duration;
    if (t >= 1) {
      probeAnim.start = -1;
      ping.visible = false;
      dot.scale.setScalar(markerScale);
      return true;
    }
    const eased = 1 - (1 - t) ** 3;
    ping.scale.setScalar(markerScale * (1 + 3.4 * eased));
    ping.material.opacity = 0.85 * (1 - t);
    dot.scale.setScalar(markerScale * (1 + 0.55 * (1 - t) ** 2));
    return true;
  }

  // Pointer handling: a press that does not travel is a click, anything else is a camera drag.
  const gesture = { pointers: new Set(), active: false, id: -1, x: 0, y: 0, moved: false, multi: false, suppressClick: false };

  canvas.addEventListener('pointerdown', (event) => {
    gesture.pointers.add(event.pointerId);
    gesture.suppressClick = false;
    hideHover();
    if (gesture.pointers.size > 1) {
      gesture.multi = true;
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    gesture.active = true;
    gesture.id = event.pointerId;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    gesture.moved = false;
    gesture.multi = false;
    canvas.dataset.cursor = 'grabbing';
  });

  canvas.addEventListener('pointermove', (event) => {
    if (gesture.active && event.pointerId === gesture.id) {
      const slop = DRAG_SLOP[event.pointerType] ?? 5;
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      if (dx * dx + dy * dy > slop * slop) gesture.moved = true;
      return;
    }
    if (event.pointerType === 'mouse' && event.buttons === 0) queueHover(event.clientX, event.clientY);
  });

  canvas.addEventListener('pointerup', (event) => {
    gesture.pointers.delete(event.pointerId);
    if (!gesture.active || event.pointerId !== gesture.id) return;
    gesture.active = false;
    gesture.suppressClick = true;
    canvas.dataset.cursor = 'grab';
    if (!gesture.moved && !gesture.multi) probeAt(event.clientX, event.clientY);
  });

  canvas.addEventListener('pointercancel', (event) => {
    gesture.pointers.delete(event.pointerId);
    if (event.pointerId !== gesture.id) return;
    gesture.active = false;
    canvas.dataset.cursor = 'grab';
  });

  canvas.addEventListener('pointerleave', () => {
    if (!gesture.active) hideHover();
  });

  // Fallback for clicks that arrive without a pointer sequence (assistive tech, scripted clicks).
  canvas.addEventListener('click', (event) => {
    if (gesture.suppressClick) {
      gesture.suppressClick = false;
      return;
    }
    probeAt(event.clientX, event.clientY);
  });

  let hoverQueued = false;
  let hoverX = 0;
  let hoverY = 0;
  let lastHoverAt = 0;

  function queueHover(x, y) {
    hoverX = x;
    hoverY = y;
    if (hoverQueued) return;
    hoverQueued = true;
    // At most ~30 picks a second: raycasting a dense grid on every frame is wasteful.
    const run = () => {
      if (performance.now() - lastHoverAt < 32) {
        requestAnimationFrame(run);
        return;
      }
      hoverQueued = false;
      lastHoverAt = performance.now();
      const vertex = pick(hoverX, hoverY);
      if (!vertex) {
        hideHover();
        return;
      }
      hoverRing.position.set(vertex.x, vertex.y + 0.25, vertex.z);
      hoverRing.visible = true;
      canvas.dataset.cursor = 'crosshair';
      dirty = true;
    };
    requestAnimationFrame(run);
  }

  function hideHover() {
    if (!hoverRing.visible) return;
    hoverRing.visible = false;
    canvas.dataset.cursor = 'grab';
    dirty = true;
  }

  /**
   * Pin a DOM tag to a world position, hiding it when the point is off screen.
   * `anchorY` is the fraction of the tag that sits on the anchor point:
   * 1 hangs the tag above the point, 0 hangs it below.
   */
  function placeTag(element, point, offsetY, anchorY, minX, maxX) {
    projected.copy(point).project(camera);
    if (projected.z < -1 || projected.z > 1 || Math.abs(projected.x) > 1.02 || Math.abs(projected.y) > 1.02) {
      element.style.visibility = 'hidden';
      return;
    }
    let x = (projected.x * 0.5 + 0.5) * width;
    // Keep the whole tag inside the viewport vertically (30px tall plus a small gap).
    const y = Math.max(anchorY ? 36 : 6, (-projected.y * 0.5 + 0.5) * height + offsetY);
    if (maxX > minX) x = Math.min(maxX, Math.max(minX, x));
    element.style.visibility = 'visible';
    element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, ${-100 * anchorY}%)`;
  }

  function syncOverlays() {
    compassRose.style.transform = `rotate(${controls.getAzimuthalAngle().toFixed(3)}rad)`;

    let far = seaCorners[0];
    let farDistance = -1;
    for (const corner of seaCorners) {
      const distance = corner.distanceToSquared(camera.position);
      if (distance > farDistance) {
        farDistance = distance;
        far = corner;
      }
    }
    // The label hangs just inside the far corner of the plane, clear of the top HUD.
    placeTag(seaTag, far, 10, 0, 0, 0);

    if (probe.visible) {
      const anchor = camera.position.y >= 0 ? ring.position : dot.position;
      const distance = camera.position.distanceTo(anchor);
      const pixelsPerMetre = height / (2 * distance * Math.tan((camera.fov * DEG) / 2));
      // Keep the marker readable on small screens and when zoomed far out.
      markerScale = THREE.MathUtils.clamp(2.5 / pixelsPerMetre, 1, 4.5);
      ring.scale.setScalar(markerScale);
      stem.scale.x = stem.scale.z = markerScale ** 0.6;
      if (probeAnim.start < 0) dot.scale.setScalar(markerScale);
      const half = probeTagWidth / 2 + 6;
      placeTag(probeTag, anchor, -14, 1, half, width - half);
    }
    hoverRing.scale.setScalar(markerScale);
  }

  function renderFrame(now) {
    requestAnimationFrame(renderFrame);
    let active = dirty;
    if (stepViewTween(now)) active = true;
    if (controls.update()) active = true;
    if (stepProbeAnim(now)) active = true;
    if (!active) return;
    dirty = false;
    renderer.render(scene, camera);
    syncOverlays();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  canvas.dataset.cursor = 'grab';
  requestAnimationFrame(renderFrame);

  return { rebuild, resetView };
}
