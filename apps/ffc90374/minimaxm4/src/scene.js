import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { buildFaceAdjacency } from './geometry.js';

const POINT_RADIUS = 0.032;
const BARYCENTER_RADIUS = 0.017;
const AXIS_LENGTH = 1.16;
const AXIS_LABEL_OFFSET = 1.28;
const CONE_HEIGHT = 0.07;
const TETRA_FACES = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]];
const TETRA_EDGES = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
const IMAGE_EPSILON = 1e-9;

const COLORS = {
  wall: 0x1b2640,
  grid: 0x5b6b8a,
  cell: 0xa9bbdd,
  axes: { X: 0xff6b6b, Y: 0x51cf66, Z: 0x4dabf7 },
  point: 0xff9f45,
  pointImage: 0xffb877,
  pointGlow: 0x6a2f00,
  tetra: [0x7d6bff, 0x9470ff, 0xab78ff, 0xc481ff],
  tetraEdge: 0xc4c9ff,
  barycenter: 0xffffff,
  link: 0x22d3ee,
};

const VIEW = {
  fov: 38,
  center: new THREE.Vector3(0.58, 0.52, 0.52),
  direction: new THREE.Vector3(0.4913, 0.3746, 0.7863).normalize(),
};

function createLineSet(capacity, material, dashed = false) {
  const array = new Float32Array(capacity * 6);
  const geometry = new LineSegmentsGeometry();
  geometry.setPositions(array);
  const object = new LineSegments2(geometry, material);
  object.frustumCulled = false;
  let distances = null;
  let distanceBuffer = null;
  if (dashed) {
    object.computeLineDistances();
    distanceBuffer = geometry.attributes.instanceDistanceStart.data;
    distances = distanceBuffer.array;
  }
  geometry.instanceCount = 0;
  return {
    object,
    geometry,
    array,
    buffer: geometry.attributes.instanceStart.data,
    distances,
    distanceBuffer,
  };
}

function writeSegment(lineSet, index, start, end) {
  const offset = index * 6;
  lineSet.array[offset] = start[0];
  lineSet.array[offset + 1] = start[1];
  lineSet.array[offset + 2] = start[2];
  lineSet.array[offset + 3] = end[0];
  lineSet.array[offset + 4] = end[1];
  lineSet.array[offset + 5] = end[2];
}

function commitLineSet(lineSet, count) {
  lineSet.geometry.instanceCount = count;
  lineSet.buffer.needsUpdate = true;
}

function createLabel(text, className) {
  const element = document.createElement('span');
  element.className = className;
  element.textContent = text;
  return new CSS2DObject(element);
}

function collectImages(points, vertices, tetrahedra) {
  const seen = new Set();
  const images = [];
  vertices.forEach((tetraVertices, tetraIndex) => {
    tetrahedra[tetraIndex].forEach((pointIndex, position) => {
      const drawn = tetraVertices[position];
      const stored = points[pointIndex];
      const drift =
        Math.abs(drawn[0] - stored[0]) + Math.abs(drawn[1] - stored[1]) + Math.abs(drawn[2] - stored[2]);
      if (drift < IMAGE_EPSILON) return;
      const key = `${pointIndex}:${Math.round(drawn[0] * 1e6)},${Math.round(drawn[1] * 1e6)},${Math.round(drawn[2] * 1e6)}`;
      if (seen.has(key)) return;
      seen.add(key);
      images.push({ index: pointIndex, position: drawn });
    });
  });
  return images;
}

export function createWorkbenchScene({ canvas, container, labelLayer, tetrahedra, pointCount, onSelect }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(VIEW.fov, 1, 0.05, 80);
  const labelRenderer = new CSS2DRenderer({ element: labelLayer });

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false;
  controls.minDistance = 1.1;
  controls.maxDistance = 16;
  controls.rotateSpeed = 0.9;
  controls.zoomSpeed = 0.9;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a4763, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.position.set(2.4, 3.6, 2.2);
  scene.add(sun);

  const lineMaterials = [];
  const makeLineMaterial = (options) => {
    const material = new LineMaterial(options);
    lineMaterials.push(material);
    return material;
  };

  const cellGroup = new THREE.Group();
  cellGroup.name = 'unit-cell';
  scene.add(cellGroup);

  const wallGeometry = new THREE.PlaneGeometry(1, 1);
  const wallMaterial = new THREE.MeshBasicMaterial({
    color: COLORS.wall,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  [
    { position: [0, 0.5, 0.5], rotation: [0, Math.PI / 2, 0] },
    { position: [0.5, 0, 0.5], rotation: [-Math.PI / 2, 0, 0] },
    { position: [0.5, 0.5, 0], rotation: [0, 0, 0] },
  ].forEach(({ position, rotation }) => {
    const wall = new THREE.Mesh(wallGeometry, wallMaterial);
    wall.position.set(position[0], position[1], position[2]);
    wall.rotation.set(rotation[0], rotation[1], rotation[2]);
    wall.renderOrder = 0;
    cellGroup.add(wall);
  });

  const gridSegments = [];
  for (const step of [0.25, 0.5, 0.75]) {
    gridSegments.push([[0, step, 0], [1, step, 0]], [[step, 0, 0], [step, 1, 0]]);
    gridSegments.push([[step, 0, 0], [step, 0, 1]], [[0, 0, step], [1, 0, step]]);
    gridSegments.push([[0, step, 0], [0, step, 1]], [[0, 0, step], [0, 1, step]]);
  }
  const grid = createLineSet(
    gridSegments.length,
    makeLineMaterial({ color: COLORS.grid, linewidth: 1, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  gridSegments.forEach(([start, end], index) => writeSegment(grid, index, start, end));
  commitLineSet(grid, gridSegments.length);
  grid.object.renderOrder = 1;
  cellGroup.add(grid.object);

  const corners = [
    [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
    [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
  ];
  const cellEdges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  const wireframe = createLineSet(
    cellEdges.length,
    makeLineMaterial({ color: COLORS.cell, linewidth: 1.4, transparent: true, opacity: 0.62, depthWrite: false }),
  );
  cellEdges.forEach(([a, b], index) => writeSegment(wireframe, index, corners[a], corners[b]));
  commitLineSet(wireframe, cellEdges.length);
  wireframe.object.renderOrder = 1;
  cellGroup.add(wireframe.object);

  const coneGeometry = new THREE.ConeGeometry(0.021, CONE_HEIGHT, 24);
  const axisDirections = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };
  const axisRotations = { X: [0, 0, -Math.PI / 2], Y: [0, 0, 0], Z: [Math.PI / 2, 0, 0] };
  Object.entries(axisDirections).forEach(([name, direction]) => {
    const color = COLORS.axes[name];
    const axis = createLineSet(1, makeLineMaterial({ color, linewidth: 3 }));
    writeSegment(axis, 0, [0, 0, 0], direction.map((value) => value * AXIS_LENGTH));
    commitLineSet(axis, 1);
    cellGroup.add(axis.object);

    const cone = new THREE.Mesh(coneGeometry, new THREE.MeshBasicMaterial({ color }));
    cone.rotation.set(axisRotations[name][0], axisRotations[name][1], axisRotations[name][2]);
    cone.position.set(
      direction[0] * (AXIS_LENGTH + CONE_HEIGHT / 2),
      direction[1] * (AXIS_LENGTH + CONE_HEIGHT / 2),
      direction[2] * (AXIS_LENGTH + CONE_HEIGHT / 2),
    );
    cellGroup.add(cone);

    const label = createLabel(name, `label-axis label-axis-${name.toLowerCase()}`);
    label.position.set(
      direction[0] * AXIS_LABEL_OFFSET,
      direction[1] * AXIS_LABEL_OFFSET,
      direction[2] * AXIS_LABEL_OFFSET,
    );
    cellGroup.add(label);
  });

  const cellLabel = createLabel('unit cube', 'label-note');
  cellLabel.position.set(0, 1.05, 1.05);
  cellGroup.add(cellLabel);

  const pointsGroup = new THREE.Group();
  pointsGroup.name = 'points';
  scene.add(pointsGroup);

  const pointGeometry = new THREE.SphereGeometry(POINT_RADIUS, 32, 20);
  const pointMaterial = new THREE.MeshStandardMaterial({
    color: COLORS.point,
    roughness: 0.38,
    metalness: 0.05,
    emissive: COLORS.pointGlow,
    emissiveIntensity: 0.45,
  });
  const imageMaterial = new THREE.MeshStandardMaterial({
    color: COLORS.pointImage,
    roughness: 0.5,
    metalness: 0,
    emissive: COLORS.pointGlow,
    emissiveIntensity: 0.2,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  const hitGeometry = new THREE.SphereGeometry(POINT_RADIUS * 1.9, 12, 8);
  const hitMaterial = new THREE.MeshBasicMaterial({ visible: false });

  function createPointNode(labelText, className, material, pickable) {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(pointGeometry, material);
    mesh.renderOrder = 5;
    group.add(mesh);
    const label = createLabel(labelText, className);
    label.position.set(0, POINT_RADIUS + 0.03, 0);
    group.add(label);
    let hit = null;
    if (pickable) {
      hit = new THREE.Mesh(hitGeometry, hitMaterial);
      group.add(hit);
    }
    pointsGroup.add(group);
    return { group, mesh, label, hit, pointIndex: -1 };
  }

  const pointNodes = [];
  for (let index = 0; index < pointCount; index += 1) {
    pointNodes.push(createPointNode(`P${index}`, 'label-point', pointMaterial, true));
  }
  const imageNodes = [];
  for (let index = 0; index < tetrahedra.length * 3; index += 1) {
    const node = createPointNode('', 'label-point label-image', imageMaterial, false);
    node.group.visible = false;
    node.label.visible = false;
    imageNodes.push(node);
  }

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(POINT_RADIUS * 1.75, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, depthWrite: false }),
  );
  halo.renderOrder = 6;
  pointsGroup.add(halo);

  const tetraCount = tetrahedra.length;
  const facePositions = new Float32Array(tetraCount * 12 * 3);
  const faceColors = new Float32Array(tetraCount * 12 * 3);
  const faceGeometry = new THREE.BufferGeometry();
  faceGeometry.setAttribute('position', new THREE.BufferAttribute(facePositions, 3));
  faceGeometry.setAttribute('color', new THREE.BufferAttribute(faceColors, 3));
  const tint = new THREE.Color();
  for (let tetra = 0; tetra < tetraCount; tetra += 1) {
    tint.set(COLORS.tetra[tetra % COLORS.tetra.length]);
    for (let vertex = 0; vertex < 12; vertex += 1) {
      const offset = (tetra * 12 + vertex) * 3;
      faceColors[offset] = tint.r;
      faceColors[offset + 1] = tint.g;
      faceColors[offset + 2] = tint.b;
    }
  }
  const faceMaterial = new THREE.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const faceMesh = new THREE.Mesh(faceGeometry, faceMaterial);
  faceMesh.frustumCulled = false;
  faceMesh.renderOrder = 2;
  const edgeMaterial = makeLineMaterial({
    color: COLORS.tetraEdge,
    linewidth: 1.25,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const tetraEdges = createLineSet(tetraCount * TETRA_EDGES.length, edgeMaterial);
  tetraEdges.object.renderOrder = 3;
  const tetrahedraGroup = new THREE.Group();
  tetrahedraGroup.name = 'tetrahedra';
  tetrahedraGroup.add(faceMesh, tetraEdges.object);
  scene.add(tetrahedraGroup);

  const barycenterGeometry = new THREE.SphereGeometry(BARYCENTER_RADIUS, 20, 14);
  const barycenterMaterial = new THREE.MeshStandardMaterial({
    color: COLORS.barycenter,
    roughness: 0.45,
    metalness: 0,
    emissive: COLORS.barycenter,
    emissiveIntensity: 0.55,
  });
  const barycenterGroup = new THREE.Group();
  barycenterGroup.name = 'barycenters';
  const barycenterNodes = [];
  for (let index = 0; index < tetraCount; index += 1) {
    const marker = new THREE.Mesh(barycenterGeometry, barycenterMaterial);
    marker.renderOrder = 4;
    barycenterGroup.add(marker);
    barycenterNodes.push(marker);
  }
  scene.add(barycenterGroup);

  const linkCapacity = buildFaceAdjacency(tetrahedra).length;
  const linkMaterial = makeLineMaterial({ color: COLORS.link, linewidth: 2.6 });
  const crossingMaterial = makeLineMaterial({
    color: COLORS.link,
    linewidth: 2.6,
    dashed: true,
    dashSize: 0.02,
    gapSize: 0.014,
  });
  const solidLinks = createLineSet(linkCapacity, linkMaterial);
  const crossingLinks = createLineSet(linkCapacity, crossingMaterial, true);
  solidLinks.object.renderOrder = 4;
  crossingLinks.object.renderOrder = 4;
  const linksGroup = new THREE.Group();
  linksGroup.name = 'dual-links';
  linksGroup.add(solidLinks.object, crossingLinks.object);
  scene.add(linksGroup);

  let selectedIndex = 0;
  let detailScale = 1;
  let needsRender = true;
  let userMovedCamera = false;

  function applyPointScale() {
    pointNodes.forEach((node, index) => {
      node.mesh.scale.setScalar((index === selectedIndex ? 1.25 : 1) * detailScale);
      node.label.element.classList.toggle('is-selected', index === selectedIndex);
    });
    barycenterNodes.forEach((marker) => marker.scale.setScalar(detailScale));
  }

  function update(model, state) {
    const showPoints = state.visibility.points;
    pointsGroup.visible = showPoints;
    tetrahedraGroup.visible = state.visibility.tetrahedra;
    linksGroup.visible = state.visibility.links;

    state.points.forEach((point, index) => {
      const node = pointNodes[index];
      node.group.position.set(point[0], point[1], point[2]);
      node.label.visible = showPoints;
    });

    const images = collectImages(state.points, model.vertices, tetrahedra);
    imageNodes.forEach((node, index) => {
      const image = images[index];
      if (!image) {
        node.group.visible = false;
        node.label.visible = false;
        return;
      }
      node.group.visible = true;
      node.label.visible = showPoints;
      node.group.position.set(image.position[0], image.position[1], image.position[2]);
      if (node.pointIndex !== image.index) {
        node.pointIndex = image.index;
        node.label.element.textContent = `P${image.index}′`;
      }
    });

    model.vertices.forEach((vertices, tetra) => {
      TETRA_FACES.forEach((face, faceIndex) => {
        face.forEach((vertexIndex, corner) => {
          const offset = ((tetra * 4 + faceIndex) * 3 + corner) * 3;
          const vertex = vertices[vertexIndex];
          facePositions[offset] = vertex[0];
          facePositions[offset + 1] = vertex[1];
          facePositions[offset + 2] = vertex[2];
        });
      });
      TETRA_EDGES.forEach((edge, edgeIndex) => {
        writeSegment(tetraEdges, tetra * TETRA_EDGES.length + edgeIndex, vertices[edge[0]], vertices[edge[1]]);
      });
    });
    faceGeometry.attributes.position.needsUpdate = true;
    faceGeometry.computeVertexNormals();
    commitLineSet(tetraEdges, tetraCount * TETRA_EDGES.length);

    model.barycenters.forEach((barycenter, index) => {
      barycenterNodes[index].position.set(barycenter[0], barycenter[1], barycenter[2]);
    });

    let solid = 0;
    let crossing = 0;
    model.links.forEach((link) => {
      if (link.crossesBoundary) {
        writeSegment(crossingLinks, crossing, link.from, link.to);
        crossingLinks.distances[crossing * 2] = 0;
        crossingLinks.distances[crossing * 2 + 1] = link.length;
        crossing += 1;
      } else {
        writeSegment(solidLinks, solid, link.from, link.to);
        solid += 1;
      }
    });
    commitLineSet(solidLinks, solid);
    commitLineSet(crossingLinks, crossing);
    crossingLinks.distanceBuffer.needsUpdate = true;

    const selected = state.points[state.selected];
    halo.position.set(selected[0], selected[1], selected[2]);
    halo.scale.setScalar(detailScale);
    pointsGroup.updateMatrixWorld(true);
    needsRender = true;
  }

  function setSelected(index) {
    selectedIndex = index;
    applyPointScale();
    needsRender = true;
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pickTargets = pointNodes.map((node) => node.hit);

  function pick(clientX, clientY) {
    const box = canvas.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return -1;
    pointer.x = ((clientX - box.left) / box.width) * 2 - 1;
    pointer.y = -((clientY - box.top) / box.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickTargets, false);
    return hits.length > 0 ? hits[0].object.userData.pointIndex : -1;
  }

  pointNodes.forEach((node, index) => {
    node.hit.userData.pointIndex = index;
  });

  let press = null;
  canvas.addEventListener('pointerdown', (event) => {
    press = { x: event.clientX, y: event.clientY, id: event.pointerId, button: event.button };
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!press || press.id !== event.pointerId) return;
    const travelled = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    const primary = press.button === 0;
    press = null;
    if (!primary || travelled > 5) return;
    const index = pick(event.clientX, event.clientY);
    if (index >= 0 && typeof onSelect === 'function') onSelect(index);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.buttons !== 0) return;
    canvas.style.cursor = pick(event.clientX, event.clientY) >= 0 ? 'pointer' : '';
  });

  const contentPoints = [];
  for (const x of [0, 1]) {
    for (const y of [0, 1]) {
      for (const z of [0, 1]) contentPoints.push(new THREE.Vector3(x, y, z));
    }
  }
  contentPoints.push(
    new THREE.Vector3(AXIS_LABEL_OFFSET, 0, 0),
    new THREE.Vector3(0, AXIS_LABEL_OFFSET, 0),
    new THREE.Vector3(0, 0, AXIS_LABEL_OFFSET),
  );

  const forward = VIEW.direction.clone().negate();
  const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();
  const scratch = new THREE.Vector3();
  const target = new THREE.Vector3();

  function projectBounds(distance, shiftX, shiftY) {
    target.copy(VIEW.center).addScaledVector(right, shiftX).addScaledVector(up, shiftY);
    camera.position.copy(target).addScaledVector(VIEW.direction, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    contentPoints.forEach((point) => {
      scratch.copy(point).project(camera);
      bounds.minX = Math.min(bounds.minX, scratch.x);
      bounds.maxX = Math.max(bounds.maxX, scratch.x);
      bounds.minY = Math.min(bounds.minY, scratch.y);
      bounds.maxY = Math.max(bounds.maxY, scratch.y);
    });
    return bounds;
  }

  function measureInsets() {
    const box = container.getBoundingClientRect();
    const top = container.querySelector('.hud-mode');
    const bottom = container.querySelector('.legend');
    return {
      top: top ? Math.max(0, top.getBoundingClientRect().bottom - box.top) : 0,
      bottom: bottom ? Math.max(0, box.bottom - bottom.getBoundingClientRect().top) : 0,
    };
  }

  function frameCamera() {
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    const insets = measureInsets();
    const pad = 14;
    const safe = {
      minX: -1 + (2 * pad) / width,
      maxX: 1 - (2 * pad) / width,
      minY: -1 + (2 * (insets.bottom + pad)) / height,
      maxY: 1 - (2 * (insets.top + pad)) / height,
    };
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    let low = 1.2;
    let high = 30;
    let best = { distance: high, shiftX: 0, shiftY: 0 };
    for (let step = 0; step < 30; step += 1) {
      const distance = (low + high) / 2;
      const plain = projectBounds(distance, 0, 0);
      const halfHeight = distance * tanV;
      const halfWidth = halfHeight * camera.aspect;
      const shiftX = ((plain.minX + plain.maxX) / 2 - (safe.minX + safe.maxX) / 2) * halfWidth;
      const shiftY = ((plain.minY + plain.maxY) / 2 - (safe.minY + safe.maxY) / 2) * halfHeight;
      const shifted = projectBounds(distance, shiftX, shiftY);
      const fits =
        shifted.minX >= safe.minX &&
        shifted.maxX <= safe.maxX &&
        shifted.minY >= safe.minY &&
        shifted.maxY <= safe.maxY;
      if (fits) {
        high = distance;
        best = { distance, shiftX, shiftY };
      } else {
        low = distance;
      }
    }
    projectBounds(best.distance, best.shiftX, best.shiftY);
    controls.target.copy(target);
    controls.update();
    needsRender = true;
  }

  function resize() {
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const compact = width < 640;
    container.classList.toggle('is-compact', compact);
    detailScale = compact ? 1.35 : 1;
    linkMaterial.linewidth = compact ? 2.2 : 2.6;
    crossingMaterial.linewidth = compact ? 2.2 : 2.6;
    edgeMaterial.linewidth = compact ? 1 : 1.25;
    applyPointScale();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    labelRenderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    lineMaterials.forEach((material) => material.resolution.set(width, height));
    if (!userMovedCamera) frameCamera();
    needsRender = true;
  }

  controls.addEventListener('start', () => {
    userMovedCamera = true;
  });
  controls.addEventListener('change', () => {
    needsRender = true;
  });

  const observer = new ResizeObserver(() => resize());
  observer.observe(container);

  function frame() {
    requestAnimationFrame(frame);
    const moved = controls.update();
    if (!moved && !needsRender) return;
    needsRender = false;
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  }

  function describe() {
    const types = {};
    let objects = 0;
    scene.traverse((object) => {
      objects += 1;
      types[object.type] = (types[object.type] || 0) + 1;
    });
    return {
      objects,
      types,
      visible: {
        points: pointsGroup.visible,
        tetrahedra: tetrahedraGroup.visible,
        links: linksGroup.visible,
      },
      images: imageNodes.filter((node) => node.group.visible).length,
      imagePoints: imageNodes.filter((node) => node.group.visible).map((node) => node.group.position.toArray()),
      points: pointNodes.map((node) => node.group.position.toArray()),
      barycenters: barycenterNodes.map((marker) => marker.position.toArray()),
      faces: Array.from(facePositions),
      solidLinks: solidLinks.geometry.instanceCount,
      crossingLinks: crossingLinks.geometry.instanceCount,
      solidSegments: Array.from(solidLinks.array),
      crossingSegments: Array.from(crossingLinks.array),
      render: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles },
    };
  }

  applyPointScale();
  resize();
  requestAnimationFrame(frame);

  return {
    update,
    setSelected,
    resize,
    describe,
    camera,
    controls,
    renderer,
    scene,
    project: (point) => {
      scratch.set(point[0], point[1], point[2]).project(camera);
      return [scratch.x, scratch.y, scratch.z];
    },
  };
}
