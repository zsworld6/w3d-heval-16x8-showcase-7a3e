import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { ROOM, getTopLevelObject } from "./layout.js";

const CAMERA_PRESETS = {
  overview: {
    position: new THREE.Vector3(18, 16, 20),
    target: new THREE.Vector3(0, 1.05, 0),
    fov: 37,
  },
  person: {
    position: new THREE.Vector3(5.7, 1.72, 4.85),
    target: new THREE.Vector3(-0.75, 1.45, -0.75),
    fov: 57,
  },
};

function canvasTexture(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  draw(context, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeBox(width, height, depth, material, x = 0, y = 0, z = 0, radius = 0) {
  const geometry = radius > 0
    ? new RoundedBoxGeometry(width, height, depth, 2, radius)
    : new THREE.BoxGeometry(width, height, depth);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makePlaneLabel(texture, width, height) {
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide });
  material.userData.ownedTexture = texture;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.castShadow = false;
  return mesh;
}

export class GalleryScene {
  constructor(container, layout, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.layout = layout;
    this.nodeObjects = new Map();
    this.selectedId = "display-group";
    this.cameraMode = "overview";
    this.cameraTween = null;
    this.disposed = false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xe2e3dc);
    this.scene.fog = new THREE.Fog(0xe2e3dc, 43, 85);

    this.camera = new THREE.PerspectiveCamera(37, 1, 0.08, 150);
    this.camera.position.copy(CAMERA_PRESETS.overview.position);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.setAttribute("aria-label", "3D gallery viewport");
    this.renderer.domElement.setAttribute("tabindex", "0");
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(CAMERA_PRESETS.overview.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 48;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minPolarAngle = 0.12;
    this.controls.panSpeed = 0.7;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.8;
    this.controls.addEventListener("start", () => { this.cameraTween = null; });
    this.controls.update();

    this.createLighting();
    this.createArchitecture();
    this.dynamicRoot = new THREE.Group();
    this.dynamicRoot.name = "Movable exhibition elements";
    this.scene.add(this.dynamicRoot);
    this.createSelection();
    this.buildDynamicObjects();
    this.applyLayout(layout);
    this.bindPicking();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();
    this.animate = this.animate.bind(this);
    this.animationFrame = requestAnimationFrame(this.animate);
  }

  createLighting() {
    const hemisphere = new THREE.HemisphereLight(0xfffdf4, 0x8a8e81, 1.75);
    this.scene.add(hemisphere);

    const ambient = new THREE.AmbientLight(0xfff8eb, 0.38);
    this.scene.add(ambient);

    const sunlight = new THREE.DirectionalLight(0xfff4df, 3.15);
    sunlight.position.set(7, 16, 10);
    sunlight.castShadow = true;
    sunlight.shadow.mapSize.set(2048, 2048);
    sunlight.shadow.camera.left = -18;
    sunlight.shadow.camera.right = 18;
    sunlight.shadow.camera.top = 18;
    sunlight.shadow.camera.bottom = -18;
    sunlight.shadow.camera.near = 1;
    sunlight.shadow.camera.far = 45;
    sunlight.shadow.bias = -0.00018;
    sunlight.shadow.normalBias = 0.025;
    sunlight.shadow.radius = 4;
    this.scene.add(sunlight);

    const fill = new THREE.DirectionalLight(0xdde7e4, 0.85);
    fill.position.set(-10, 7, 3);
    this.scene.add(fill);
  }

  createArchitecture() {
    const groundMaterial = new THREE.MeshStandardMaterial({ color: 0xdedfd7, roughness: 1 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.26;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.gridGroup = new THREE.Group();
    const outerGrid = new THREE.GridHelper(80, 80, 0xb7bcb0, 0xc4c8bd);
    outerGrid.position.y = -0.245;
    outerGrid.material.transparent = true;
    outerGrid.material.opacity = 0.26;
    this.gridGroup.add(outerGrid);
    this.scene.add(this.gridGroup);

    const slabMaterial = new THREE.MeshStandardMaterial({ color: 0xbebbb0, roughness: 0.94 });
    const floorMaterial = new THREE.MeshStandardMaterial({ color: 0xd8d4c7, roughness: 0.9 });
    const wallMaterial = new THREE.MeshStandardMaterial({ color: 0xe9e5da, roughness: 0.94 });
    const wallSideMaterial = new THREE.MeshStandardMaterial({ color: 0xe3dfd3, roughness: 0.94 });
    const trimMaterial = new THREE.MeshStandardMaterial({ color: 0xd2cec2, roughness: 0.88 });

    const slab = makeBox(ROOM.width + 0.22, 0.25, ROOM.depth + 0.22, slabMaterial, 0, -0.13, 0);
    this.scene.add(slab);
    const floor = makeBox(ROOM.width, 0.055, ROOM.depth, floorMaterial, 0, -0.012, 0);
    floor.castShadow = false;
    this.scene.add(floor);

    const tilePoints = [];
    for (let x = -ROOM.width / 2; x <= ROOM.width / 2; x += 1) {
      tilePoints.push(x, 0.019, -ROOM.depth / 2, x, 0.019, ROOM.depth / 2);
    }
    for (let z = -ROOM.depth / 2; z <= ROOM.depth / 2; z += 1) {
      tilePoints.push(-ROOM.width / 2, 0.019, z, ROOM.width / 2, 0.019, z);
    }
    const tileGeometry = new THREE.BufferGeometry();
    tileGeometry.setAttribute("position", new THREE.Float32BufferAttribute(tilePoints, 3));
    const tileMaterial = new THREE.LineBasicMaterial({ color: 0xa9aa9f, transparent: true, opacity: 0.29 });
    const tileGrid = new THREE.LineSegments(tileGeometry, tileMaterial);
    this.gridGroup.add(tileGrid);

    const rearWall = makeBox(ROOM.width + 0.22, ROOM.height, 0.22, wallMaterial, 0, ROOM.height / 2, -ROOM.depth / 2 - 0.04);
    const leftWall = makeBox(0.22, ROOM.height, ROOM.depth + 0.22, wallSideMaterial, -ROOM.width / 2 - 0.04, ROOM.height / 2, 0);
    this.scene.add(rearWall, leftWall);

    const rearCap = makeBox(ROOM.width + 0.25, 0.055, 0.25, trimMaterial, 0, ROOM.height + 0.025, -ROOM.depth / 2 - 0.04);
    const leftCap = makeBox(0.25, 0.055, ROOM.depth + 0.25, trimMaterial, -ROOM.width / 2 - 0.04, ROOM.height + 0.025, 0);
    this.scene.add(rearCap, leftCap);

    const rearSkirting = makeBox(ROOM.width, 0.13, 0.035, trimMaterial, 0, 0.085, -ROOM.depth / 2 + 0.085);
    const leftSkirting = makeBox(0.035, 0.13, ROOM.depth, trimMaterial, -ROOM.width / 2 + 0.085, 0.085, 0);
    this.scene.add(rearSkirting, leftSkirting);

    const wallJointMaterial = new THREE.MeshBasicMaterial({ color: 0xd4d0c5, transparent: true, opacity: 0.5 });
    [-4, 0, 4].forEach((x) => {
      const seam = makeBox(0.012, ROOM.height - 0.15, 0.009, wallJointMaterial, x, ROOM.height / 2, -ROOM.depth / 2 + 0.078);
      seam.castShadow = false;
      this.scene.add(seam);
    });

    this.addWallGraphics();
    this.addTrackLighting();
  }

  addWallGraphics() {
    const titleTexture = canvasTexture(1200, 400, (context, width, height) => {
      context.clearRect(0, 0, width, height);
      context.fillStyle = "#596057";
      context.font = "500 28px Arial";
      context.letterSpacing = "8px";
      context.fillText("UAE GALLERY  /  EXHIBITION 01", 20, 48);
      context.fillStyle = "#333d37";
      context.font = "400 112px Georgia";
      context.fillText("Form & Memory", 14, 184);
      context.fillStyle = "#9a6d50";
      context.fillRect(20, 231, 116, 5);
      context.fillStyle = "#747c70";
      context.font = "400 25px Arial";
      context.fillText("A STUDY OF PLACE, OBJECT & TIME", 20, 300);
      context.fillStyle = "#93998e";
      context.font = "400 19px Arial";
      context.fillText("CURATED SPATIAL SERIES     —     2026", 20, 350);
    });
    const title = makePlaneLabel(titleTexture, 6.3, 2.1);
    title.position.set(2.6, 2.95, -ROOM.depth / 2 + 0.081);
    this.scene.add(title);

    const artTexture = canvasTexture(600, 760, (context, width, height) => {
      context.fillStyle = "#e7e0d1";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "#aa7254";
      context.fillRect(75, 92, 280, 430);
      context.fillStyle = "#c5b393";
      context.beginPath();
      context.arc(355, 290, 155, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = "#4d5c54";
      context.lineWidth = 10;
      context.beginPath();
      context.moveTo(105, 550);
      context.bezierCurveTo(160, 150, 460, 590, 510, 125);
      context.stroke();
      context.fillStyle = "#515b52";
      context.font = "24px Arial";
      context.fillText("STUDY 03 / TERRA", 76, 660);
      context.fillStyle = "#909083";
      context.font = "18px Arial";
      context.fillText("PIGMENT, GEOMETRY, MEMORY", 76, 700);
    });
    const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x716553, roughness: 0.75 });
    const frame = makeBox(0.075, 2.25, 1.78, frameMaterial, -ROOM.width / 2 + 0.1, 2.65, -2.25);
    this.scene.add(frame);
    const artwork = makePlaneLabel(artTexture, 1.65, 2.1);
    artwork.rotation.y = Math.PI / 2;
    artwork.position.set(-ROOM.width / 2 + 0.145, 2.65, -2.25);
    this.scene.add(artwork);
  }

  addTrackLighting() {
    const railMaterial = new THREE.MeshStandardMaterial({ color: 0x454942, roughness: 0.55, metalness: 0.35 });
    const lampMaterial = new THREE.MeshStandardMaterial({ color: 0x4d5149, roughness: 0.48, metalness: 0.4 });
    const bulbMaterial = new THREE.MeshStandardMaterial({ color: 0xfff6d9, emissive: 0xffe8ad, emissiveIntensity: 0.45 });
    const rearRail = makeBox(10.5, 0.045, 0.055, railMaterial, 0.8, 4.47, -5.25);
    this.scene.add(rearRail);
    [-3.2, -0.7, 1.8, 4.3].forEach((x) => {
      const mount = makeBox(0.045, 0.2, 0.045, railMaterial, x, 4.36, -5.25);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.12, 0.25, 16), lampMaterial);
      lamp.position.set(x, 4.19, -5.21);
      lamp.rotation.x = -0.28;
      lamp.castShadow = true;
      const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.087, 16), bulbMaterial);
      bulb.position.set(x, 4.055, -5.175);
      bulb.rotation.x = Math.PI / 2 - 0.28;
      this.scene.add(mount, lamp, bulb);
    });
  }

  buildDynamicObjects() {
    this.layout.objects.forEach((node) => {
      const object = this.buildNode(node, true);
      this.dynamicRoot.add(object);
    });
  }

  buildNode(node, isTopLevel = false) {
    const group = new THREE.Group();
    group.name = node.name;
    group.userData.nodeId = node.id;
    if (isTopLevel) group.userData.topLevelId = node.id;

    if (node.type === "plinth") this.buildPlinth(group);
    if (node.type === "artifact") this.buildArtifact(group);
    if (node.type === "panel") this.buildPanel(group);
    if (node.type === "bench") this.buildBench(group);

    node.children.forEach((child) => group.add(this.buildNode(child)));
    group.traverse((child) => {
      if (isTopLevel) child.userData.topLevelId = node.id;
    });
    this.nodeObjects.set(node.id, group);
    return group;
  }

  buildPlinth(group) {
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0xe5e0d3, roughness: 0.82 });
    const topMaterial = new THREE.MeshStandardMaterial({ color: 0xeeeade, roughness: 0.76 });
    const revealMaterial = new THREE.MeshStandardMaterial({ color: 0x8f8c80, roughness: 0.88 });
    group.add(makeBox(2.16, 0.075, 1.66, revealMaterial, 0, 0.045, 0));
    group.add(makeBox(2.35, 1.12, 1.85, bodyMaterial, 0, 0.61, 0, 0.018));
    group.add(makeBox(2.38, 0.065, 1.88, topMaterial, 0, 1.195, 0, 0.012));

    const labelTexture = canvasTexture(400, 100, (context) => {
      context.clearRect(0, 0, 400, 100);
      context.fillStyle = "#676c62";
      context.font = "20px Arial";
      context.fillText("01   /   CONTINUUM", 15, 43);
      context.fillStyle = "#9a9b90";
      context.font = "13px Arial";
      context.fillText("BRONZE STUDY, 2026", 15, 72);
    });
    const label = makePlaneLabel(labelTexture, 0.93, 0.23);
    label.position.set(0.56, 0.76, 0.932);
    group.add(label);
  }

  buildArtifact(group) {
    const bronze = new THREE.MeshStandardMaterial({ color: 0x946747, roughness: 0.32, metalness: 0.72 });
    const baseMaterial = new THREE.MeshStandardMaterial({ color: 0x494a42, roughness: 0.5, metalness: 0.45 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.32, 0.085, 32), baseMaterial);
    base.position.y = 1.27;
    base.castShadow = true;
    group.add(base);

    const sculpture = new THREE.Mesh(new THREE.TorusKnotGeometry(0.43, 0.125, 112, 20, 2, 3), bronze);
    sculpture.position.y = 1.96;
    sculpture.scale.set(0.95, 1.25, 0.95);
    sculpture.rotation.set(0.08, 0.2, -0.12);
    sculpture.castShadow = true;
    sculpture.receiveShadow = true;
    group.add(sculpture);
  }

  buildPanel(group) {
    const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x4b5149, roughness: 0.65, metalness: 0.18 });
    const footMaterial = new THREE.MeshStandardMaterial({ color: 0x62675c, roughness: 0.58, metalness: 0.35 });
    group.add(makeBox(0.055, 1.15, 0.055, footMaterial, -0.73, 0.6, 0));
    group.add(makeBox(0.055, 1.15, 0.055, footMaterial, 0.73, 0.6, 0));
    group.add(makeBox(0.49, 0.045, 0.62, footMaterial, -0.73, 0.04, 0.06));
    group.add(makeBox(0.49, 0.045, 0.62, footMaterial, 0.73, 0.04, 0.06));
    group.add(makeBox(2.05, 2.35, 0.12, frameMaterial, 0, 1.72, 0, 0.012));

    const panelTexture = canvasTexture(600, 720, (context, width, height) => {
      context.fillStyle = "#ece9de";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "#7b8575";
      context.font = "18px Arial";
      context.fillText("STILLSPACE  /  STUDY SERIES", 48, 60);
      context.fillStyle = "#a57151";
      context.fillRect(48, 96, 54, 5);
      context.fillStyle = "#354138";
      context.font = "400 66px Georgia";
      context.fillText("The language", 44, 191);
      context.fillText("of form", 44, 264);
      context.fillStyle = "#737d6e";
      context.font = "20px Arial";
      context.fillText("OBJECT 01  —  CONTINUUM", 48, 323);
      context.fillStyle = "#8b9185";
      context.font = "17px Arial";
      context.fillText("An exploration of balance, material", 48, 367);
      context.fillText("and the spaces in between.", 48, 395);

      context.strokeStyle = "#9a765a";
      context.lineWidth = 5;
      context.beginPath();
      context.ellipse(298, 513, 93, 66, -0.35, 0, Math.PI * 2);
      context.stroke();
      context.strokeStyle = "#657265";
      context.lineWidth = 3;
      context.beginPath();
      context.ellipse(298, 513, 58, 103, 0.55, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = "#9ba18f";
      context.fillRect(48, 642, 504, 1);
      context.fillStyle = "#778170";
      context.font = "15px Arial";
      context.fillText("UAE GALLERY     /     EXHIBITION 01     /     2026", 48, 677);
    });
    const face = makePlaneLabel(panelTexture, 1.94, 2.24);
    face.position.set(0, 1.72, 0.065);
    group.add(face);
  }

  buildBench(group) {
    const woodColors = [0xa47c52, 0xad855a, 0xa98055, 0xb28a5e, 0xa67e53];
    for (let index = 0; index < 5; index += 1) {
      const wood = new THREE.MeshStandardMaterial({ color: woodColors[index], roughness: 0.69 });
      const slat = makeBox(3.6, 0.13, 0.19, wood, 0, 0.68, -0.44 + index * 0.22, 0.025);
      group.add(slat);
    }
    const metal = new THREE.MeshStandardMaterial({ color: 0x424941, roughness: 0.48, metalness: 0.55 });
    [-1.28, 1.28].forEach((x) => {
      group.add(makeBox(0.11, 0.61, 0.76, metal, x, 0.325, 0, 0.015));
      group.add(makeBox(0.31, 0.055, 0.91, metal, x, 0.045, 0, 0.012));
    });
    group.add(makeBox(2.65, 0.08, 0.08, metal, 0, 0.31, 0));
  }

  createSelection() {
    this.selectionBox = new THREE.Box3Helper(new THREE.Box3(), 0x829664);
    this.selectionBox.material.transparent = true;
    this.selectionBox.material.opacity = 0.65;
    this.selectionBox.material.depthTest = false;
    this.selectionBox.renderOrder = 8;
    this.scene.add(this.selectionBox);

    const footprintGeometry = new THREE.BufferGeometry();
    footprintGeometry.setAttribute("position", new THREE.Float32BufferAttribute(new Array(15).fill(0), 3));
    this.selectionFootprint = new THREE.Line(footprintGeometry, new THREE.LineBasicMaterial({ color: 0x657c48, transparent: true, opacity: 0.85, depthTest: false }));
    this.selectionFootprint.renderOrder = 9;
    this.scene.add(this.selectionFootprint);
  }

  applyLayout(layout) {
    this.layout = layout;
    const applyNode = (node) => {
      const object = this.nodeObjects.get(node.id);
      if (!object) return;
      object.position.set(node.position.x, 0, node.position.z);
      object.rotation.y = THREE.MathUtils.degToRad(node.rotation);
      object.visible = node.visible;
      node.children.forEach(applyNode);
    };
    layout.objects.forEach(applyNode);
    this.dynamicRoot.updateMatrixWorld(true);
    this.updateSelection();
  }

  setSelected(id) {
    this.selectedId = id;
    this.updateSelection();
  }

  updateSelection() {
    const selectedObject = this.nodeObjects.get(this.selectedId);
    const selectedData = getTopLevelObject(this.layout, this.selectedId);
    if (!selectedObject || !selectedData) {
      this.selectionBox.visible = false;
      this.selectionFootprint.visible = false;
      return;
    }
    selectedObject.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(selectedObject);
    this.selectionBox.box.copy(bounds);
    this.selectionBox.visible = selectedData.visible;
    this.selectionFootprint.visible = selectedData.visible;
    if (bounds.isEmpty()) return;

    const y = 0.045;
    const points = [
      [bounds.min.x - 0.08, y, bounds.min.z - 0.08],
      [bounds.max.x + 0.08, y, bounds.min.z - 0.08],
      [bounds.max.x + 0.08, y, bounds.max.z + 0.08],
      [bounds.min.x - 0.08, y, bounds.max.z + 0.08],
      [bounds.min.x - 0.08, y, bounds.min.z - 0.08],
    ];
    const attribute = this.selectionFootprint.geometry.getAttribute("position");
    points.forEach((point, index) => attribute.setXYZ(index, ...point));
    attribute.needsUpdate = true;
    this.selectionFootprint.geometry.computeBoundingSphere();
  }

  setGrid(visible) {
    this.gridGroup.visible = visible;
  }

  setCamera(mode, immediate = false) {
    const preset = CAMERA_PRESETS[mode];
    if (!preset) return;
    this.cameraMode = mode;
    this.controls.maxPolarAngle = mode === "person" ? Math.PI * 0.54 : Math.PI * 0.495;
    const endPosition = preset.position.clone();
    if (mode === "overview" && this.camera.aspect < 1.15) {
      endPosition.multiplyScalar(1.08);
    }
    if (immediate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.cameraTween = null;
      this.camera.position.copy(endPosition);
      this.controls.target.copy(preset.target);
      this.camera.fov = preset.fov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      return;
    }
    this.cameraTween = {
      startTime: performance.now(),
      duration: 720,
      startPosition: this.camera.position.clone(),
      endPosition,
      startTarget: this.controls.target.clone(),
      endTarget: preset.target.clone(),
      startFov: this.camera.fov,
      endFov: preset.fov,
    };
  }

  resize() {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  bindPicking() {
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerStart = null;
    this.renderer.domElement.addEventListener("pointerdown", (event) => {
      pointerStart = { x: event.clientX, y: event.clientY, button: event.button };
    });
    this.renderer.domElement.addEventListener("pointerup", (event) => {
      if (!pointerStart || pointerStart.button !== 0) return;
      const distance = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
      pointerStart = null;
      if (distance > 5) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, this.camera);
      const intersections = raycaster.intersectObjects(this.dynamicRoot.children, true);
      const hit = intersections.find((intersection) => {
        const id = intersection.object.userData.topLevelId;
        const data = id ? getTopLevelObject(this.layout, id) : null;
        return data?.visible;
      });
      if (hit) {
        const id = hit.object.userData.topLevelId;
        if (id && this.callbacks.onSelect) this.callbacks.onSelect(id);
      }
    });
  }

  animate(time) {
    if (this.disposed) return;
    if (this.cameraTween) {
      const tween = this.cameraTween;
      const rawProgress = Math.min((time - tween.startTime) / tween.duration, 1);
      const progress = rawProgress < 0.5
        ? 4 * rawProgress * rawProgress * rawProgress
        : 1 - Math.pow(-2 * rawProgress + 2, 3) / 2;
      this.camera.position.lerpVectors(tween.startPosition, tween.endPosition, progress);
      this.controls.target.lerpVectors(tween.startTarget, tween.endTarget, progress);
      this.camera.fov = THREE.MathUtils.lerp(tween.startFov, tween.endFov, progress);
      this.camera.updateProjectionMatrix();
      if (rawProgress >= 1) this.cameraTween = null;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.animationFrame = requestAnimationFrame(this.animate);
  }
}
