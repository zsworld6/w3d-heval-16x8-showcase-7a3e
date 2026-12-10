import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { ARENA_LIMIT, getStepTarget, isPoseInBounds, normalizeHeading } from "./program.js";

const COLORS = {
  background: 0x101c22,
  floor: 0x192a31,
  route: 0x65d7bf,
  jump: 0xd2e98b,
  complete: 0xa2edb8,
  error: 0xf0806d,
};

function makeStandard(color, roughness = 0.55, metalness = 0.15) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function addMesh(parent, geometry, material, position, rotation = null) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function rounded(width, height, depth, radius = 0.06) {
  return new RoundedBoxGeometry(width, height, depth, 3, radius);
}

export class ArenaScene {
  constructor(canvas, viewport) {
    this.canvas = canvas;
    this.viewport = viewport;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(COLORS.background);
    this.scene.fog = new THREE.Fog(COLORS.background, 22, 48);
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 34;
    this.controls.minPolarAngle = 0.2;
    this.controls.maxPolarAngle = Math.PI * 0.475;
    this.controls.target.set(0, 0.45, 0);
    this.controls.zoomToCursor = true;
    this.userMovedCamera = false;
    this.controls.addEventListener("start", () => { this.userMovedCamera = true; });
    this.routeGroup = new THREE.Group();
    this.scene.add(this.routeGroup);
    this.gridGroup = new THREE.Group();
    this.scene.add(this.gridGroup);
    this.createLights();
    this.createArena();
    this.createRobot();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(viewport);
    this.resize();
    this.resetCamera();
  }

  createLights() {
    const hemisphere = new THREE.HemisphereLight(0xdff8f2, 0x102027, 2.2);
    this.scene.add(hemisphere);
    const key = new THREE.DirectionalLight(0xf2fff8, 3.2);
    key.position.set(4, 11, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -7;
    key.shadow.camera.right = 7;
    key.shadow.camera.top = 7;
    key.shadow.camera.bottom = -7;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 30;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.025;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x55cbbd, 1.9);
    rim.position.set(-7, 5, -6);
    this.scene.add(rim);
    const warmFill = new THREE.PointLight(0xffbc8b, 7, 15, 2);
    warmFill.position.set(4, 4, 4);
    this.scene.add(warmFill);
  }

  createArena() {
    const outside = addMesh(
      this.scene,
      new THREE.PlaneGeometry(160, 160),
      makeStandard(0x101c22, 0.96, 0),
      [0, -0.09, 0],
      [-Math.PI / 2, 0, 0],
    );
    outside.castShadow = false;
    const floor = addMesh(
      this.scene,
      new THREE.PlaneGeometry(9.15, 9.15),
      makeStandard(COLORS.floor, 0.86, 0.08),
      [0, 0, 0],
      [-Math.PI / 2, 0, 0],
    );
    floor.castShadow = false;

    const minorGrid = new THREE.GridHelper(8, 16, 0x2d484e, 0x263e45);
    minorGrid.position.y = 0.012;
    minorGrid.material.transparent = true;
    minorGrid.material.opacity = 0.62;
    this.gridGroup.add(minorGrid);
    const majorGrid = new THREE.GridHelper(8, 8, 0x54817f, 0x385a5e);
    majorGrid.position.y = 0.018;
    majorGrid.material.transparent = true;
    majorGrid.material.opacity = 0.7;
    this.gridGroup.add(majorGrid);

    const axisMaterialX = new THREE.LineBasicMaterial({ color: 0x9b685e, transparent: true, opacity: 0.55 });
    const axisMaterialZ = new THREE.LineBasicMaterial({ color: 0x4b8b89, transparent: true, opacity: 0.7 });
    const xAxis = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-4, 0.024, 0), new THREE.Vector3(4, 0.024, 0),
    ]), axisMaterialX);
    const zAxis = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.024, -4), new THREE.Vector3(0, 0.024, 4),
    ]), axisMaterialZ);
    this.gridGroup.add(xAxis, zAxis);

    for (let value = -ARENA_LIMIT; value <= ARENA_LIMIT; value += 1) {
      this.gridGroup.add(this.createFloorLabel(`${value}`, value, 4.28, 0.32, 0.18));
      this.gridGroup.add(this.createFloorLabel(`${value}`, -4.28, -value, 0.32, 0.18));
    }
    this.gridGroup.add(this.createFloorLabel("X", 4.27, 4.27, 0.28, 0.28, "#c48676"));
    this.gridGroup.add(this.createFloorLabel("Z", -4.27, -4.27, 0.28, 0.28, "#71b5aa"));

    const wallMaterial = makeStandard(0x2b4149, 0.52, 0.35);
    const wallEdgeMaterial = new THREE.LineBasicMaterial({ color: 0x527078, transparent: true, opacity: 0.42 });
    const capMaterial = new THREE.MeshStandardMaterial({
      color: 0x5d9a90,
      emissive: 0x2b766b,
      emissiveIntensity: 0.45,
      roughness: 0.4,
      metalness: 0.35,
    });
    const addWall = (width, depth, x, z, height) => {
      const geometry = new THREE.BoxGeometry(width, height, depth);
      const wall = addMesh(this.scene, geometry, wallMaterial, [x, height / 2, z]);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), wallEdgeMaterial);
      edges.position.copy(wall.position);
      this.scene.add(edges);
      addMesh(this.scene, new THREE.BoxGeometry(width + 0.015, 0.025, depth + 0.015), capMaterial, [x, height + 0.012, z]);
    };
    addWall(9.22, 0.14, 0, -4.55, 0.54);
    addWall(0.14, 9.22, -4.55, 0, 0.54);
    addWall(9.22, 0.14, 0, 4.55, 0.25);
    addWall(0.14, 9.22, 4.55, 0, 0.25);

    const postMaterial = makeStandard(0x38525a, 0.4, 0.55);
    const lampMaterial = new THREE.MeshStandardMaterial({
      color: 0xc8f57a,
      emissive: 0x8dbd45,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    for (const x of [-4.55, 4.55]) {
      for (const z of [-4.55, 4.55]) {
        addMesh(this.scene, rounded(0.2, 0.7, 0.2, 0.025), postMaterial, [x, 0.35, z]);
        addMesh(this.scene, new THREE.BoxGeometry(0.12, 0.06, 0.12), lampMaterial, [x, 0.72, z]);
      }
    }
  }

  createFloorLabel(text, x, z, width, height, color = "#56767b") {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, 128, 64);
    context.fillStyle = color;
    context.font = "500 32px ui-monospace, monospace";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, 64, 33);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const label = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    label.rotation.x = -Math.PI / 2;
    label.position.set(x, 0.028, z);
    return label;
  }

  createRobot() {
    this.robot = new THREE.Group();
    this.robotModel = new THREE.Group();
    this.robot.add(this.robotModel);
    this.scene.add(this.robot);

    const ivory = makeStandard(0xdde8e3, 0.34, 0.22);
    const white = makeStandard(0xf1f4ec, 0.28, 0.18);
    const graphite = makeStandard(0x20343a, 0.3, 0.62);
    const joint = makeStandard(0x4e666a, 0.38, 0.55);
    const teal = new THREE.MeshStandardMaterial({
      color: 0x75efd0,
      emissive: 0x25a88d,
      emissiveIntensity: 1.1,
      roughness: 0.26,
      metalness: 0.2,
    });
    this.eyeMaterial = teal;
    const coral = new THREE.MeshStandardMaterial({
      color: 0xffa174,
      emissive: 0xb44d2e,
      emissiveIntensity: 0.32,
      roughness: 0.38,
      metalness: 0.12,
    });

    for (const side of [-1, 1]) {
      addMesh(this.robotModel, rounded(0.29, 0.17, 0.49, 0.055), ivory, [side * 0.22, 0.13, 0.08]);
      addMesh(this.robotModel, rounded(0.19, 0.36, 0.2, 0.045), joint, [side * 0.22, 0.38, -0.015]);
      addMesh(this.robotModel, new THREE.CylinderGeometry(0.095, 0.095, 0.23, 20), graphite, [side * 0.22, 0.49, 0], [0, 0, Math.PI / 2]);
      addMesh(this.robotModel, new THREE.SphereGeometry(0.135, 24, 16), joint, [side * 0.52, 1.06, 0]);
      addMesh(this.robotModel, rounded(0.18, 0.34, 0.2, 0.055), ivory, [side * 0.55, 0.85, 0.015], [0, 0, side * -0.08]);
      addMesh(this.robotModel, new THREE.SphereGeometry(0.12, 24, 16), graphite, [side * 0.565, 0.62, 0.035]);
      addMesh(this.robotModel, new THREE.CylinderGeometry(0.105, 0.105, 0.08, 24), teal, [side * 0.37, 1.49, 0], [0, 0, Math.PI / 2]);
    }

    addMesh(this.robotModel, rounded(0.52, 0.17, 0.34, 0.055), graphite, [0, 0.57, 0]);
    addMesh(this.robotModel, rounded(0.8, 0.61, 0.57, 0.095), ivory, [0, 0.91, 0]);
    addMesh(this.robotModel, rounded(0.52, 0.34, 0.045, 0.045), graphite, [0, 0.94, 0.292]);
    addMesh(this.robotModel, rounded(0.29, 0.035, 0.025, 0.01), teal, [0, 1.015, 0.323]);
    for (const x of [-0.07, 0, 0.07]) {
      addMesh(this.robotModel, new THREE.SphereGeometry(0.018, 12, 8), x === 0 ? coral : teal, [x, 0.86, 0.326]);
    }
    addMesh(this.robotModel, rounded(0.48, 0.41, 0.17, 0.05), graphite, [0, 0.96, -0.35]);
    addMesh(this.robotModel, rounded(0.23, 0.3, 0.05, 0.025), joint, [0, 0.97, -0.45]);
    addMesh(this.robotModel, new THREE.CylinderGeometry(0.13, 0.15, 0.16, 24), graphite, [0, 1.25, 0]);
    addMesh(this.robotModel, rounded(0.68, 0.45, 0.55, 0.1), white, [0, 1.5, 0]);
    addMesh(this.robotModel, rounded(0.52, 0.275, 0.045, 0.06), graphite, [0, 1.5, 0.286]);
    for (const side of [-1, 1]) {
      addMesh(this.robotModel, rounded(0.09, 0.06, 0.027, 0.018), teal, [side * 0.14, 1.54, 0.319]);
    }
    addMesh(this.robotModel, rounded(0.13, 0.018, 0.02, 0.006), joint, [0, 1.415, 0.318]);
    addMesh(this.robotModel, new THREE.ConeGeometry(0.075, 0.22, 3), coral, [0, 1.39, 0.43], [Math.PI / 2, 0, 0]);
    addMesh(this.robotModel, new THREE.CylinderGeometry(0.018, 0.022, 0.24, 12), joint, [0, 1.81, -0.04]);
    addMesh(this.robotModel, new THREE.SphereGeometry(0.055, 20, 12), teal, [0, 1.95, -0.04]);

    const shadowCanvas = document.createElement("canvas");
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const context = shadowCanvas.getContext("2d");
    const gradient = context.createRadialGradient(64, 64, 6, 64, 64, 62);
    gradient.addColorStop(0, "rgba(0,0,0,0.48)");
    gradient.addColorStop(0.5, "rgba(0,0,0,0.24)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
    this.robotShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.65, 1.65),
      new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, opacity: 0.75 }),
    );
    this.robotShadow.rotation.x = -Math.PI / 2;
    this.robotShadow.position.y = 0.032;
    this.scene.add(this.robotShadow);

    this.robotRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.645, 64),
      new THREE.MeshBasicMaterial({ color: 0x62c7b3, transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.robotRing.rotation.x = -Math.PI / 2;
    this.robotRing.position.y = 0.038;
    this.scene.add(this.robotRing);

    const arrowGeometry = new THREE.BufferGeometry();
    arrowGeometry.setAttribute("position", new THREE.Float32BufferAttribute([
      -0.1, 0, 0.72,
      0, 0, 1.02,
      0.1, 0, 0.72,
    ], 3));
    arrowGeometry.computeVertexNormals();
    this.forwardMarker = new THREE.Mesh(arrowGeometry, new THREE.MeshBasicMaterial({ color: 0xffa174, side: THREE.DoubleSide }));
    this.forwardMarker.position.y = 0.044;
    this.scene.add(this.forwardMarker);
  }

  setRobotPose(pose, lift = 0) {
    this.robot.position.set(pose.x, 0, pose.z);
    this.robot.rotation.y = THREE.MathUtils.degToRad(pose.heading);
    this.robotModel.position.y = lift;
    this.robotShadow.position.x = pose.x;
    this.robotShadow.position.z = pose.z;
    this.robotShadow.scale.setScalar(1 + lift * 0.17);
    this.robotShadow.material.opacity = Math.max(0.22, 0.75 - lift * 0.2);
    this.robotRing.position.x = pose.x;
    this.robotRing.position.z = pose.z;
    this.robotRing.material.opacity = Math.max(0.12, 0.48 - lift * 0.12);
    this.forwardMarker.position.x = pose.x;
    this.forwardMarker.position.z = pose.z;
    this.forwardMarker.rotation.y = THREE.MathUtils.degToRad(pose.heading);
  }

  updateRoute(queue, startPose, { completed = 0, active = -1, error = -1 } = {}) {
    for (const child of [...this.routeGroup.children]) {
      this.routeGroup.remove(child);
      child.geometry?.dispose();
      if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose());
      else child.material?.dispose();
    }
    let pose = { ...startPose };
    queue.forEach((step, index) => {
      const target = getStepTarget(step, pose);
      const isError = index === error;
      const color = isError ? COLORS.error : index < completed ? COLORS.complete : step.type === "jump" ? COLORS.jump : COLORS.route;
      const material = new THREE.LineDashedMaterial({
        color,
        dashSize: step.type === "turn" ? 0.09 : 0.16,
        gapSize: step.type === "turn" ? 0.07 : 0.11,
        transparent: true,
        opacity: isError ? 0.95 : index === active ? 0.95 : index < completed ? 0.82 : 0.5,
        depthWrite: false,
      });
      let points;
      if (step.type === "turn") {
        const segments = Math.max(12, Math.ceil(Math.abs(step.degrees) / 8));
        const startAngle = THREE.MathUtils.degToRad(pose.heading);
        const endAngle = THREE.MathUtils.degToRad(pose.heading + step.degrees);
        points = Array.from({ length: segments + 1 }, (_, pointIndex) => {
          const angle = startAngle + (endAngle - startAngle) * pointIndex / segments;
          return new THREE.Vector3(pose.x + Math.sin(angle) * 0.43, 0.065, pose.z + Math.cos(angle) * 0.43);
        });
      } else if (step.type === "jump") {
        const midpoint = new THREE.Vector3((pose.x + target.x) / 2, 0.85 + step.distance * 0.19, (pose.z + target.z) / 2);
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(pose.x, 0.075, pose.z),
          midpoint,
          new THREE.Vector3(target.x, 0.075, target.z),
        );
        points = curve.getPoints(32);
      } else {
        points = [new THREE.Vector3(pose.x, 0.06, pose.z), new THREE.Vector3(target.x, 0.06, target.z)];
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material);
      line.computeLineDistances();
      this.routeGroup.add(line);
      if (step.type !== "turn") {
        const inBounds = isPoseInBounds(target);
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.11, 0.16, 24),
          new THREE.MeshBasicMaterial({
            color: !inBounds || isError ? COLORS.error : color,
            transparent: true,
            opacity: index < completed ? 0.85 : 0.55,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(target.x, 0.052, target.z);
        this.routeGroup.add(ring);
      }
      pose = target;
    });
  }

  setGridVisible(visible) {
    this.gridGroup.visible = visible;
  }

  resize() {
    const width = Math.max(1, this.viewport.clientWidth);
    const height = Math.max(1, this.viewport.clientHeight);
    const previousAspect = this.camera.aspect;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (Math.abs(previousAspect - this.camera.aspect) > 0.2 && !this.userMovedCamera) this.resetCamera();
  }

  resetCamera() {
    const aspect = Math.max(0.5, this.camera.aspect);
    const distanceScale = aspect < 1.05 ? 1.13 : 1;
    this.camera.position.set(9 * distanceScale, 9.6 * distanceScale, 11 * distanceScale);
    this.controls.target.set(0, 0.45, 0);
    this.camera.lookAt(this.controls.target);
    this.controls.update();
    this.userMovedCamera = false;
  }

  render(time = 0) {
    this.eyeMaterial.emissiveIntensity = 1.05 + Math.sin(time * 0.0018) * 0.12;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
