import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const RIBBON_COUNT = 18;
export const COLORS = {
  amber: 0xffb43a,
  coral: 0xff6f61,
  sky: 0x4cc9ff,
  lilac: 0xb692ff,
  ice: 0xcdeeff,
  mint: 0x4fe3b0,
};

const PALETTE = ['amber', 'coral', 'sky', 'lilac', 'ice', 'mint'];
export const DEFAULT_COLOR_BY_ID = id => PALETTE[(id - 1) % PALETTE.length];

const HOME_DIRECTION = new THREE.Vector3(0.62, 0.44, 0.66).normalize();
const INSPECT_DIRECTION = new THREE.Vector3(1, 0.17, 0.3).normalize();
const INSPECT_DISTANCE = 42;
const WORLD_UP = new THREE.Vector3(0, 1, 0);

function mulberry32(seed) {
  return function random() {
    let value = (seed += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(min, max, value) {
  const t = Math.min(1, Math.max(0, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

function createPolyline(id) {
  const random = mulberry32(0x51ee7 + id * 7919);
  const columns = 6;
  const rows = 3;
  const column = (id - 1) % columns;
  const row = Math.floor((id - 1) / columns);
  const spacingX = 4.8;
  const spacingZ = 6.6;
  const phase = random() * Math.PI * 2;
  const bend = 0.75 + random() * 0.7;
  const lift = 0.9 + random() * 1.5;
  const span = 7.4 + random() * 2.4;
  const points = [];
  const steps = 120;
  const centerX = (column - (columns - 1) / 2) * spacingX + (row - 1) * 0.9;
  const centerZ = (row - 1) * spacingZ;

  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const angle = -0.95 + t * 1.9;
    const envelope = Math.sin(Math.PI * t);
    const x = centerX
      + Math.sin(angle * bend + phase) * 2.35 * envelope
      + Math.sin(t * 5.3 + phase * 0.7) * 0.42 * envelope;
    const z = centerZ
      + (t - 0.5) * span
      + Math.cos(t * 4.1 + phase) * 0.5 * envelope;
    const y = 0.32
      + lift * Math.pow(envelope, 1.3)
      + Math.sin(t * 7.4 + phase * 1.7) * 0.38 * envelope
      + smoothstep(0.08, 0.5, t) * (1 - smoothstep(0.62, 0.96, t)) * 0.6;
    points.push(new THREE.Vector3(x, y, z));
  }

  return points;
}

function polylineLength(points) {
  let length = 0;
  for (let index = 1; index < points.length; index += 1) {
    length += points[index].distanceTo(points[index - 1]);
  }
  return length;
}

function createRibbonGeometry(points, twistPhase, twistTurns) {
  const ringCount = points.length;
  const halfWidth = 0.17;
  const halfThickness = 0.05;
  const positions = new Float32Array(ringCount * 4 * 3);
  const indices = [];
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const baseSide = new THREE.Vector3();
  const baseNormal = new THREE.Vector3();

  for (let index = 0; index < ringCount; index += 1) {
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(ringCount - 1, index + 1)];
    tangent.subVectors(next, previous).normalize();
    baseSide.crossVectors(tangent, WORLD_UP);
    if (baseSide.lengthSq() < 1e-8) baseSide.set(1, 0, 0);
    else baseSide.normalize();
    baseNormal.crossVectors(baseSide, tangent).normalize();

    const twist = twistPhase + (index / (ringCount - 1)) * Math.PI * 2 * twistTurns;
    const cos = Math.cos(twist);
    const sin = Math.sin(twist);
    side.copy(baseSide).multiplyScalar(cos).addScaledVector(baseNormal, sin);
    normal.copy(baseNormal).multiplyScalar(cos).addScaledVector(baseSide, -sin);

    const point = points[index];
    for (let corner = 0; corner < 4; corner += 1) {
      const widthSign = corner === 0 || corner === 3 ? 1 : -1;
      const thicknessSign = corner < 2 ? 1 : -1;
      const offset = (index * 4 + corner) * 3;
      positions[offset] = point.x + side.x * halfWidth * widthSign + normal.x * halfThickness * thicknessSign;
      positions[offset + 1] = point.y + side.y * halfWidth * widthSign + normal.y * halfThickness * thicknessSign;
      positions[offset + 2] = point.z + side.z * halfWidth * widthSign + normal.z * halfThickness * thicknessSign;
    }

    if (index < ringCount - 1) {
      const current = index * 4;
      const following = (index + 1) * 4;
      for (let corner = 0; corner < 4; corner += 1) {
        const nextCorner = (corner + 1) % 4;
        indices.push(
          current + corner, following + corner, current + nextCorner,
          current + nextCorner, following + corner, following + nextCorner,
        );
      }
    }
  }

  const last = (ringCount - 1) * 4;
  indices.push(0, 1, 2, 0, 2, 3);
  indices.push(last, last + 2, last + 1, last, last + 3, last + 2);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function makeRadialTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(56, 116, 152, 0.24)');
  gradient.addColorStop(0.45, 'rgba(28, 62, 88, 0.1)');
  gradient.addColorStop(1, 'rgba(4, 8, 14, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function roundRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

function makeLabelSprite(text) {
  const width = 160;
  const height = 72;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = 'rgba(8, 14, 22, 0.92)';
  roundRect(context, 34, 14, 92, 44, 13);
  context.fill();
  context.strokeStyle = 'rgba(160, 214, 240, 0.3)';
  context.lineWidth = 2;
  roundRect(context, 34, 14, 92, 44, 13);
  context.stroke();
  context.fillStyle = 'rgba(232, 245, 255, 0.96)';
  context.font = '600 26px ui-monospace, SFMono-Regular, Consolas, monospace';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, width / 2, height / 2 + 1);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    opacity: 0.9,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.3, 1.04, 1);
  sprite.renderOrder = 5;
  return sprite;
}

function createGrid() {
  const group = new THREE.Group();
  const major = [];
  const minor = [];
  const size = 46;

  for (let index = -size; index <= size; index += 1) {
    const target = index % 5 === 0 ? major : minor;
    target.push(index, 0, -size, index, 0, size, -size, 0, index, size, 0, index);
  }

  const build = (points, color, opacity) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const material = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
    });
    const lines = new THREE.LineSegments(geometry, material);
    lines.renderOrder = -1;
    return lines;
  };

  group.add(build(minor, 0x22303f, 0.34));
  group.add(build(major, 0x31485c, 0.46));
  return group;
}

function createFloorGlow() {
  const geometry = new THREE.PlaneGeometry(70, 70);
  const material = new THREE.MeshBasicMaterial({
    map: makeRadialTexture(),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.03;
  mesh.renderOrder = -2;
  return mesh;
}

export class RibbonScene {
  constructor(canvas, { onSelect, onHover } = {}) {
    this.canvas = canvas;
    this.onSelect = onSelect;
    this.onHover = onHover;
    this.ribbons = [];
    this.ribbonGroup = new THREE.Group();
    this.selectedId = null;
    this.hoveredId = null;
    this.inspectMode = false;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDown = null;
    this.width = 1;
    this.height = 1;
    this.flight = null;
    this.clock = new THREE.Clock();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05070b);
    this.scene.fog = new THREE.FogExp2(0x05070b, 0.008);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(this.renderer), 0.04).texture;
    pmrem.dispose();

    this.perspectiveCamera = new THREE.PerspectiveCamera(34, 1, 0.1, 400);
    this.perspectiveCamera.position.set(0, 1, 0).addScaledVector(HOME_DIRECTION, 50);
    this.perspectiveCamera.lookAt(0, 1, 0);
    this.orthoCamera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 300);
    this.camera = this.perspectiveCamera;

    this.controls = new OrbitControls(this.perspectiveCamera, canvas);
    this.controls.target.set(0, 1, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.85;
    this.controls.panSpeed = 0.7;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 260;
    this.controls.maxPolarAngle = Math.PI * 0.472;
    this.controls.minPolarAngle = 0.1;
    this.controls.screenSpacePanning = false;

    this.setupLights();
    this.scene.add(createFloorGlow());
    this.scene.add(createGrid());
    this.scene.add(this.ribbonGroup);

    for (let id = 1; id <= RIBBON_COUNT; id += 1) this.ribbons.push(this.createRibbon(id));

    this.fieldBox = new THREE.Box3();
    for (const ribbon of this.ribbons) this.fieldBox.union(ribbon.geometry.boundingBox);
    this.fieldBox.expandByScalar(0.35);

    this.homeTarget = this.fieldBox.getCenter(new THREE.Vector3());
    this.homePosition = new THREE.Vector3();

    this.boundPointerMove = event => this.handlePointerMove(event);
    this.boundPointerDown = event => this.handlePointerDown(event);
    this.boundPointerUp = event => this.handlePointerUp(event);
    this.boundPointerLeave = () => this.clearHover();
    this.boundResize = () => this.resize();
    canvas.addEventListener('pointermove', this.boundPointerMove);
    canvas.addEventListener('pointerdown', this.boundPointerDown);
    canvas.addEventListener('pointerup', this.boundPointerUp);
    canvas.addEventListener('pointerleave', this.boundPointerLeave);
    window.addEventListener('resize', this.boundResize);

    this.resize();
    this.resetCamera();
    this.renderer.setAnimationLoop(() => this.render());
  }

  createRibbon(id) {
    const points = createPolyline(id);
    const random = mulberry32(0x9e37 + id * 104729);
    const geometry = createRibbonGeometry(points, random() * Math.PI * 2, 0.85 + random() * 0.7);
    const colorName = DEFAULT_COLOR_BY_ID(id);
    const baseColor = new THREE.Color(COLORS[colorName]);
    const material = new THREE.MeshPhysicalMaterial({
      color: baseColor,
      emissive: baseColor.clone().multiplyScalar(0.1),
      emissiveIntensity: 0.45,
      metalness: 0.05,
      roughness: 0.38,
      clearcoat: 0.5,
      clearcoatRoughness: 0.3,
      side: THREE.DoubleSide,
      envMapIntensity: 0.65,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.ribbonId = id;
    mesh.userData.colorName = colorName;
    mesh.userData.length = polylineLength(points);

    const bounds = geometry.boundingBox;
    const center = bounds.getCenter(new THREE.Vector3());
    const haloMaterial = new THREE.MeshBasicMaterial({
      color: COLORS.sky,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Mesh(geometry, haloMaterial);
    const haloScale = 1.32;
    halo.scale.setScalar(haloScale);
    halo.position.copy(center).multiplyScalar(1 - haloScale);
    halo.visible = false;
    halo.renderOrder = 3;
    mesh.add(halo);

    const label = makeLabelSprite(String(id).padStart(2, '0'));
    label.position.copy(points[Math.floor(points.length / 2)]).add(new THREE.Vector3(0, 1.25, 0));
    label.visible = false;
    mesh.add(label);

    this.ribbonGroup.add(mesh);
    return {
      id,
      mesh,
      points,
      geometry,
      material,
      halo,
      haloMaterial,
      label,
      baseColorHex: COLORS[colorName],
      baseEmissive: material.emissive.clone(),
    };
  }

  setupLights() {
    const key = new THREE.DirectionalLight(0xeaf4ff, 1.9);
    key.position.set(-8, 16, 10);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0x6f9dff, 1.1);
    fill.position.set(14, 8, -9);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xa477ff, 1.3);
    rim.position.set(-2, 10, -16);
    this.scene.add(rim);

    const warm = new THREE.PointLight(0xff9a4d, 14, 40, 2);
    warm.position.set(-10, 5, 12);
    this.scene.add(warm);

    this.scene.add(new THREE.AmbientLight(0x4c6076, 0.7));
  }

  availableRect() {
    const panel = document.querySelector('.panel');
    const panelRect = panel ? panel.getBoundingClientRect() : null;
    if (this.width > 900) {
      return {
        x0: 30,
        y0: 46,
        x1: (panelRect?.left ?? this.width - 320) - 48,
        y1: this.height - 48,
      };
    }
    return {
      x0: 14,
      y0: 76,
      x1: this.width - 14,
      y1: Math.max(140, (panelRect?.top ?? this.height * 0.57) - 12),
    };
  }

  computeViewOffsets() {
    const rect = this.availableRect();
    this.viewOffsetX = this.width / 2 - (rect.x0 + rect.x1) / 2;
    this.viewOffsetY = this.height / 2 - (rect.y0 + rect.y1) / 2;
  }

  applyViewOffset(camera) {
    camera.setViewOffset(this.width, this.height, this.viewOffsetX, this.viewOffsetY, this.width, this.height);
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height, false);
    this.computeViewOffsets();
    this.perspectiveCamera.aspect = this.width / this.height;
    this.applyViewOffset(this.perspectiveCamera);
    this.applyViewOffset(this.orthoCamera);
    if (this.inspectMode) this.frameInspect(this.selectedId, false);
    else this.resetOrthoFrustum();
  }

  resetOrthoFrustum() {
    const halfHeight = 22;
    const halfWidth = halfHeight * (this.width / this.height);
    this.setOrthoFrustum(-halfWidth, halfWidth, halfHeight, -halfHeight);
  }

  setOrthoFrustum(left, right, top, bottom) {
    this.orthoCamera.left = left;
    this.orthoCamera.right = right;
    this.orthoCamera.top = top;
    this.orthoCamera.bottom = bottom;
    this.orthoCamera.updateProjectionMatrix();
  }

  currentOrthoFrustum() {
    return {
      left: this.orthoCamera.left,
      right: this.orthoCamera.right,
      top: this.orthoCamera.top,
      bottom: this.orthoCamera.bottom,
    };
  }

  fitHomeView() {
    const camera = this.perspectiveCamera;
    const rect = this.availableRect();
    const rectWidth = rect.x1 - rect.x0;
    const rectHeight = rect.y1 - rect.y0;
    const rectCenterX = (rect.x0 + rect.x1) / 2;
    const rectCenterY = (rect.y0 + rect.y1) / 2;
    const corners = [];
    const box = this.fieldBox;
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
      }
    }

    const measure = () => {
      camera.updateMatrixWorld(true);
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      let left = Infinity;
      let right = -Infinity;
      let top = Infinity;
      let bottom = -Infinity;
      for (const corner of corners) {
        const projected = corner.clone().project(camera);
        const x = ((projected.x + 1) / 2) * this.width;
        const y = ((1 - projected.y) / 2) * this.height;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      return {
        left, right, top, bottom,
        width: right - left,
        height: bottom - top,
        centerX: (left + right) / 2,
        centerY: (top + bottom) / 2,
      };
    };

    const place = distance => {
      camera.position.copy(this.homeTarget).addScaledVector(HOME_DIRECTION, distance);
      camera.lookAt(this.homeTarget);
    };

    let distance = 34;
    for (let iteration = 0; iteration < 20; iteration += 1) {
      place(distance);
      const bounds = measure();
      const scale = Math.max(bounds.width / (rectWidth * 0.93), bounds.height / (rectHeight * 0.93));
      if (Math.abs(scale - 1) < 0.003) break;
      distance *= Math.min(1.7, Math.max(0.65, scale));
    }

    place(distance);
    const bounds = measure();
    this.viewOffsetX += bounds.centerX - rectCenterX;
    this.viewOffsetY += bounds.centerY - rectCenterY;
    this.applyViewOffset(camera);
    place(distance);
    return distance;
  }

  resetCamera() {
    if (this.inspectMode) this.exitInspect();
    this.flight = null;
    this.controls.enabled = true;
    this.computeViewOffsets();
    const distance = this.fitHomeView();
    this.homePosition.copy(this.perspectiveCamera.position);
    this.controls.target.copy(this.homeTarget);
    this.controls.update();
    this.camera = this.perspectiveCamera;
    return distance;
  }

  setPointerFromEvent(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  pick(event) {
    this.setPointerFromEvent(event);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const meshes = this.ribbons.filter(ribbon => ribbon.mesh.visible).map(ribbon => ribbon.mesh);
    const hits = this.raycaster.intersectObjects(meshes, false);
    return hits.length ? hits[0].object.userData.ribbonId : null;
  }

  handlePointerMove(event) {
    if (this.inspectMode) {
      this.clearHover();
      return;
    }
    if (event.pointerType === 'touch' || this.pointerDown) return;
    const id = this.pick(event);
    if (id !== this.hoveredId) {
      this.hoveredId = id;
      this.updateHighlights();
      if (this.onHover) this.onHover(id, event.clientX, event.clientY);
    } else if (id && this.onHover) {
      this.onHover(id, event.clientX, event.clientY);
    }
    this.canvas.style.cursor = id ? 'pointer' : 'grab';
  }

  handlePointerDown(event) {
    if (event.button !== 0) return;
    this.pointerDown = { x: event.clientX, y: event.clientY };
  }

  handlePointerUp(event) {
    if (!this.pointerDown || event.button !== 0) {
      this.pointerDown = null;
      return;
    }
    const distance = Math.hypot(event.clientX - this.pointerDown.x, event.clientY - this.pointerDown.y);
    this.pointerDown = null;
    if (distance > 6) return;
    const id = this.pick(event);
    if (this.onSelect) this.onSelect(id);
  }

  clearHover() {
    this.canvas.style.cursor = this.inspectMode ? 'default' : 'grab';
    if (this.hoveredId === null) return;
    this.hoveredId = null;
    this.updateHighlights();
    if (this.onHover) this.onHover(null);
  }

  updateHighlights() {
    for (const ribbon of this.ribbons) {
      const selected = ribbon.id === this.selectedId;
      const hovered = ribbon.id === this.hoveredId;
      ribbon.label.visible = selected && !this.inspectMode;
      ribbon.halo.visible = (selected || hovered) && !this.inspectMode;
      ribbon.haloMaterial.color.set(selected ? 0x9ce8ff : 0xd6f2ff);
      ribbon.haloMaterial.opacity = selected ? 0.12 : hovered ? 0.08 : 0;
      ribbon.material.emissive.copy(ribbon.baseEmissive);
      ribbon.material.emissiveIntensity = selected ? 1.15 : hovered ? 0.9 : 0.45;
    }
  }

  select(id) {
    this.selectedId = id;
    this.updateHighlights();
    if (this.inspectMode && id !== null) {
      for (const ribbon of this.ribbons) ribbon.mesh.visible = ribbon.id === id;
      this.frameInspect(id, true, 1.08);
    } else if (this.inspectMode && id === null) {
      this.exitInspect();
    }
  }

  setColor(id, colorName) {
    const ribbon = this.ribbons[id - 1];
    if (!ribbon || !COLORS[colorName]) return;
    const color = new THREE.Color(COLORS[colorName]);
    ribbon.material.color.copy(color);
    ribbon.material.emissive.copy(color).multiplyScalar(0.1);
    ribbon.baseEmissive.copy(ribbon.material.emissive);
    ribbon.baseColorHex = COLORS[colorName];
    ribbon.mesh.userData.colorName = colorName;
    this.updateHighlights();
  }

  hasCustomColors() {
    return this.ribbons.some(ribbon => ribbon.mesh.userData.colorName !== DEFAULT_COLOR_BY_ID(ribbon.id));
  }

  resetColors() {
    for (const ribbon of this.ribbons) this.setColor(ribbon.id, DEFAULT_COLOR_BY_ID(ribbon.id));
  }

  toggleInspect(force) {
    if (this.inspectMode && force !== true) this.exitInspect();
    else if (!this.inspectMode && (force === true || this.selectedId !== null)) this.enterInspect();
  }

  enterInspect() {
    if (this.selectedId === null) return;
    this.inspectMode = true;
    this.clearHover();
    this.controls.enabled = false;
    this.savedPerspective = {
      position: this.perspectiveCamera.position.clone(),
      target: this.controls.target.clone(),
    };
    this.resetOrthoFrustum();
    this.camera = this.orthoCamera;
    this.orthoCamera.position.copy(this.perspectiveCamera.position);
    this.orthoCamera.lookAt(this.controls.target);
    this.orthoCamera.userData.target = this.controls.target.clone();
    this.orthoCamera.updateMatrixWorld(true);
    for (const ribbon of this.ribbons) ribbon.mesh.visible = ribbon.id === this.selectedId;
    this.canvas.style.cursor = 'default';
    this.frameInspect(this.selectedId, true, 1.22);
  }

  exitInspect() {
    if (!this.inspectMode) return;
    this.inspectMode = false;
    this.flight = null;
    this.controls.enabled = true;
    this.camera = this.perspectiveCamera;
    for (const ribbon of this.ribbons) ribbon.mesh.visible = true;
    if (this.savedPerspective) {
      this.perspectiveCamera.position.copy(this.savedPerspective.position);
      this.controls.target.copy(this.savedPerspective.target);
      this.savedPerspective = null;
    }
    this.controls.update();
    this.resetOrthoFrustum();
    this.updateHighlights();
    this.canvas.style.cursor = 'grab';
  }

  frameInspect(id, animate = true, zoomFrom = 1) {
    const ribbon = this.ribbons[id - 1];
    if (!ribbon) return;
    const bounds = ribbon.geometry.boundingBox;
    const center = bounds.getCenter(new THREE.Vector3());
    const camera = this.orthoCamera;
    camera.position.copy(center).addScaledVector(INSPECT_DIRECTION, INSPECT_DISTANCE);
    camera.lookAt(center);
    camera.updateMatrixWorld(true);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

    let halfWidth = 0;
    let halfHeight = 0;
    const view = new THREE.Vector3();
    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          view.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
          halfWidth = Math.max(halfWidth, Math.abs(view.x));
          halfHeight = Math.max(halfHeight, Math.abs(view.y));
        }
      }
    }

    const rect = this.availableRect();
    const availableWidth = Math.max(80, rect.x1 - rect.x0);
    const availableHeight = Math.max(80, rect.y1 - rect.y0);
    const margin = 1.35;
    const pixelsPerUnit = Math.min(
      availableWidth / (2 * halfWidth * margin),
      availableHeight / (2 * halfHeight * margin),
    );
    const frustumWidth = this.width / pixelsPerUnit;
    const frustumHeight = this.height / pixelsPerUnit;
    const target = {
      left: -frustumWidth / 2,
      right: frustumWidth / 2,
      top: frustumHeight / 2,
      bottom: -frustumHeight / 2,
    };
    camera.userData.target = center.clone();

    if (!animate) {
      this.setOrthoFrustum(target.left, target.right, target.top, target.bottom);
      return;
    }

    const start = this.currentOrthoFrustum();
    this.flight = {
      elapsed: 0,
      duration: 0.45,
      startFrustum: {
        left: target.left * zoomFrom,
        right: target.right * zoomFrom,
        top: target.top * zoomFrom,
        bottom: target.bottom * zoomFrom,
      },
      endFrustum: target,
    };
  }

  updateFlight(delta) {
    if (!this.flight) return;
    const flight = this.flight;
    flight.elapsed += delta;
    const progress = Math.min(1, flight.elapsed / flight.duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const mix = (from, to) => from + (to - from) * eased;
    this.setOrthoFrustum(
      mix(flight.startFrustum.left, flight.endFrustum.left),
      mix(flight.startFrustum.right, flight.endFrustum.right),
      mix(flight.startFrustum.top, flight.endFrustum.top),
      mix(flight.startFrustum.bottom, flight.endFrustum.bottom),
    );
    if (progress >= 1) this.flight = null;
  }

  render() {
    const delta = Math.min(0.05, this.clock.getDelta());
    if (this.controls.enabled) this.controls.update();
    this.updateFlight(delta);
    const focus = this.camera === this.orthoCamera
      ? this.orthoCamera.userData.target || this.controls.target
      : this.controls.target;
    const distance = Math.max(24, this.camera.position.distanceTo(focus));
    this.scene.fog.density = 0.5 / distance;
    this.renderer.render(this.scene, this.camera);
  }
}
