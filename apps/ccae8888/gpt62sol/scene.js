import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const canvas = document.querySelector('#hero-canvas');
const art = document.querySelector('#hero-art');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 680px)');

function createRenderer() {
  try {
    return new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    return null;
  }
}

const renderer = createRenderer();
if (renderer) run(renderer);

function run(renderer) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.23;

  const room = new RoomEnvironment();
  function softbox(position, width, height, color, gain) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(gain), side: THREE.DoubleSide
    }));
    panel.position.set(...position);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  }
  softbox([-4, 3.3, 4], 4.5, 2.8, '#ead8ff', 7);
  softbox([4.2, .8, 2.5], .85, 7, '#c19bff', 9);
  softbox([3.8, .7, 2.8], .17, 7, '#f3e2ff', 12);
  softbox([1, 2.8, -4], 5, 2, '#9b62ff', 10);
  softbox([-1, -4, 1], 5, 1, '#5628ce', 4);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const reflection = pmrem.fromScene(room, .035);
  pmrem.dispose();
  room.dispose();

  function litScene() {
    const scene = new THREE.Scene();
    scene.environment = reflection.texture;
    scene.add(new THREE.HemisphereLight('#ecdaff', '#3c215d', 1.15));
    const key = new THREE.DirectionalLight('#e8d4ff', 2.3);
    key.position.set(-3, 5, 4);
    scene.add(key);
    const edge = new THREE.DirectionalLight('#a56dff', 2.7);
    edge.position.set(4, 1, -3);
    scene.add(edge);
    return scene;
  }

  const sheen = document.createElement('canvas');
  sheen.width = 512;
  sheen.height = 128;
  const brush = sheen.getContext('2d');
  for (let column = 0; column < sheen.width; column++) {
    const level = Math.round(132 + 35 * Math.sin(column * 1.64) + 18 * Math.sin(column * 3.88));
    brush.fillStyle = `rgb(${level},${level},${level})`;
    brush.fillRect(column, 0, 1, sheen.height);
  }
  const bump = new THREE.CanvasTexture(sheen);
  bump.wrapS = THREE.RepeatWrapping;
  bump.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());

  function alloy(color, properties = {}) {
    return new THREE.MeshPhysicalMaterial({ color, metalness: .82, roughness: .255,
      clearcoat: .48, clearcoatRoughness: .24, envMapIntensity: 1.02, ...properties });
  }

  function ribbonKnot(radius, tube, coils, lobes, detail = 320) {
    const around = 64;
    const vertices = [], coordinates = [], indices = [];
    const point = new THREE.Vector3(), tangent = new THREE.Vector3(), normal = new THREE.Vector3();
    const binormal = new THREE.Vector3(), forward = new THREE.Vector3(), back = new THREE.Vector3();
    const tau = Math.PI * 2;
    function path(angle, target) {
      const distance = radius * (1 + .43 * Math.cos(lobes * angle));
      target.set(distance * Math.cos(coils * angle), distance * Math.sin(coils * angle), radius * .53 * Math.sin(lobes * angle));
    }
    for (let step = 0; step <= detail; step++) {
      const turn = step / detail * tau;
      path(turn, point);
      path(turn + .001, forward);
      path(turn - .001, back);
      tangent.subVectors(forward, back).normalize();
      normal.set(Math.cos(coils * turn), Math.sin(coils * turn), 0);
      normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
      binormal.crossVectors(tangent, normal);
      const width = tube * (1 + .18 * Math.cos(lobes * turn + .9) + .1 * Math.sin((lobes + coils) * turn));
      for (let edge = 0; edge <= around; edge++) {
        const angle = edge / around * tau;
        const pleat = 1 + .036 * Math.cos(angle * 10 + turn * 9) + .018 * Math.cos(angle * 20 + turn * 18);
        const twist = angle + .47 * Math.sin(lobes * turn);
        const across = Math.cos(twist) * width * pleat * 1.12;
        const depth = Math.sin(twist) * width * pleat * .88;
        vertices.push(point.x + normal.x * across + binormal.x * depth,
          point.y + normal.y * across + binormal.y * depth, point.z + normal.z * across + binormal.z * depth);
        coordinates.push(step / detail, edge / around);
        if (step === detail || edge === around) continue;
        const start = step * (around + 1) + edge, next = start + around + 1;
        indices.push(start, start + 1, next, start + 1, next + 1, next);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(coordinates, 2));
    geometry.computeVertexNormals();
    const normals = geometry.attributes.normal;
    function smoothSeam(first, second) {
      normal.fromBufferAttribute(normals, first).add(binormal.fromBufferAttribute(normals, second)).normalize();
      normals.setXYZ(first, normal.x, normal.y, normal.z);
      normals.setXYZ(second, normal.x, normal.y, normal.z);
    }
    for (let step = 0; step <= detail; step++) smoothSeam(step * (around + 1), step * (around + 1) + around);
    for (let edge = 0; edge <= around; edge++) smoothSeam(edge, detail * (around + 1) + edge);
    return geometry;
  }

  function orb(radius, bands, amplitude) {
    const geometry = new THREE.SphereGeometry(radius, 64, 40);
    const positions = geometry.attributes.position;
    const point = new THREE.Vector3();
    for (let index = 0; index < positions.count; index++) {
      point.fromBufferAttribute(positions, index);
      const angle = Math.atan2(point.z, point.x);
      const latitude = Math.asin(THREE.MathUtils.clamp(point.y / radius, -1, 1));
      const wave = Math.cos(angle * bands + latitude * 4) * Math.cos(latitude) ** 2;
      point.multiplyScalar(1 + amplitude * wave);
      positions.setXYZ(index, point.x, point.y, point.z);
    }
    geometry.computeVertexNormals();
    return geometry;
  }

  const scene = litScene();
  const camera = new THREE.OrthographicCamera(-4, 4, 4, -4, .1, 50);
  camera.position.z = 14;
  const sculpture = new THREE.Group();
  const violet = alloy('#a671ff', { bumpMap: bump, bumpScale: .022 });
  const knot = new THREE.Mesh(ribbonKnot(1.66, .59, 2, 3), violet);
  knot.rotation.z = -.15;
  sculpture.add(knot);
  scene.add(sculpture);

  const lime = alloy('#cafa45', { metalness: .52, roughness: .28 });
  const greenOrb = new THREE.Mesh(orb(.36, 10, .075), lime);
  const limeOrbit = new THREE.Mesh(new THREE.TorusGeometry(.54, .008, 8, 80), new THREE.MeshBasicMaterial({ color:'#d6fc85', transparent:true, opacity:.62 }));
  limeOrbit.rotation.set(.79, -.58, .2);
  const satellite = new THREE.Group();
  satellite.add(greenOrb, limeOrbit);
  scene.add(satellite);

  const bubble = new THREE.Mesh(orb(.23, 6, .13), alloy('#d9b7ff', { roughness: .19 }));
  const pebble = new THREE.Mesh(new THREE.IcosahedronGeometry(.125, 1), alloy('#ad7ef8', { roughness: .29, flatShading:true }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.23, .05, 12, 64), alloy('#d3b0ff'));
  scene.add(bubble, ring, pebble);

  let seed = 4427;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const stars = new THREE.BufferGeometry();
  const starPositions = [], starColors = [];
  for (let index = 0; index < 87; index++) {
    starPositions.push((random() - .5) * 9.8, (random() - .5) * 7.15, -1.8 + random() * 3);
    starColors.push(...new THREE.Color(index % 13 ? '#a582da' : '#e6ff9e').toArray());
  }
  stars.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  stars.setAttribute('color', new THREE.Float32BufferAttribute(starColors, 3));
  const cloud = new THREE.Points(stars, new THREE.PointsMaterial({ size: .024, vertexColors: true, transparent: true, opacity: .57 }));
  scene.add(cloud);

  function resize() {
    const width = art.clientWidth, height = art.clientHeight;
    const span = narrow.matches ? 7.25 : Math.max(7.75, 8.9 * height / width);
    const horizontal = span * width / height / 2;
    camera.left = -horizontal;
    camera.right = horizontal;
    camera.top = span / 2;
    camera.bottom = -span / 2;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(width, height, false);
  }

  const pointer = new THREE.Vector2(), turn = new THREE.Vector2();
  let dragging = false, startX = 0, startY = 0, dragged = false;
  let visible = true, frame = 0, last = 0;
  const started = performance.now();

  function draw(now) {
    const time = motion.matches ? 0 : (now - started) / 1000;
    const mobile = narrow.matches;
    const parallax = motion.matches ? 0 : 1;
    const targetX = .22 + turn.y + parallax * (pointer.y * .23 + Math.sin(time * .63) * .11);
    const targetY = -.30 + turn.x + parallax * (pointer.x * .50 + Math.sin(time * .70) * .19);
    sculpture.rotation.x += (targetX - sculpture.rotation.x) * (motion.matches ? 1 : .105);
    sculpture.rotation.y += (targetY - sculpture.rotation.y) * (motion.matches ? 1 : .105);
    sculpture.rotation.z = -.09 + Math.sin(time * .48) * .10;
    sculpture.position.y = Math.sin(time * .96) * .11;
    sculpture.scale.setScalar(mobile ? .92 : 1.04);
    cloud.rotation.y = time * .043;
    satellite.position.set((mobile ? 2.74 : 3.20) + Math.sin(time) * .09, -.93 + Math.sin(time * 1.26) * .16, .65);
    satellite.scale.setScalar(mobile ? .76 : 1);
    satellite.rotation.set(time * .28, time * .33, .13);
    bubble.position.set(mobile ? -2.68 : -3.05, 1.86 + Math.sin(time * .95) * .19, .3);
    bubble.rotation.y = time * .75;
    pebble.position.set(mobile ? 2.13 : 2.59, 2.09 + Math.sin(time * .77) * .16, .25);
    pebble.rotation.set(time * .48, time * .69, .15);
    ring.position.set(mobile ? -2.63 : -3.12, -1.66 + Math.sin(time * 1.23 + 1) * .16, 1.2);
    ring.rotation.set(.82 + time * .39, -.34 + time * .42, -.25);
    renderer.render(scene, camera);
  }

  function animate(now) {
    frame = 0;
    if (now - last > 28) {
      draw(now);
      last = now;
    }
    if (visible && !motion.matches) frame = requestAnimationFrame(animate);
  }

  function wake() {
    if (visible && !motion.matches && !frame) frame = requestAnimationFrame(animate);
    if (visible && motion.matches) draw(performance.now());
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    dragging = true;
    dragged = false;
    startX = event.clientX;
    startY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!event.isPrimary) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, (event.clientY - rect.top) / rect.height * 2 - 1);
    if (dragging) {
      const deltaX = event.clientX - startX, deltaY = event.clientY - startY;
      dragged ||= Math.abs(deltaX) + Math.abs(deltaY) > 2;
      turn.x += deltaX * .009;
      turn.y += deltaY * .008;
      startX = event.clientX;
      startY = event.clientY;
    }
    wake();
  });
  canvas.addEventListener('pointerleave', () => pointer.set(0, 0));
  canvas.addEventListener('pointercancel', () => { dragging = false; });
  canvas.addEventListener('pointerup', () => {
    if (dragging && !dragged) turn.x += Math.PI / 3;
    dragging = false;
    wake();
  });
  document.querySelector('#art-control').addEventListener('click', () => {
    turn.x += Math.PI / 2;
    wake();
  });
  new ResizeObserver(() => { resize(); wake(); }).observe(art);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }).observe(art);
  motion.addEventListener('change', wake);

  resize();
  draw(started);
  art.classList.add('webgl-ready');
  wake();

  const work = document.querySelector('#work');
  const artObserver = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    artObserver.disconnect();
    requestAnimationFrame(makeArchive);
  }, { rootMargin: '220px' });
  artObserver.observe(work);

  function makeArchive() {
    const archive = litScene();
    const view = new THREE.PerspectiveCamera(34, 480 / 315, .1, 35);
    view.position.set(0, 0, 7.1);
    const pieces = [
      [ribbonKnot(1.01, .42, 2, 3, 200), '#b282ff', [.32, -.42, -.29]],
      [orb(1.54, 8, .24), '#cafa43', [.54, .24, .32]],
      [ribbonKnot(.98, .3, 3, 4, 240), '#ff91cd', [-.24, .45, .32]],
      [ribbonKnot(1.14, .46, 1, 3, 200), '#73d5fc', [.72, -.38, .54]],
      [new THREE.TorusKnotGeometry(1.14, .29, 220, 36, 2, 5), '#ffb66a', [.53, -.32, -.29]]
    ];
    const canvases = work.querySelectorAll('.work-image canvas');
    renderer.setPixelRatio(1);
    renderer.setSize(480, 315, false);
    pieces.forEach(([geometry, color, rotation], index) => {
      const material = alloy(color, { bumpMap:bump, bumpScale:.015 });
      const piece = new THREE.Mesh(geometry, material);
      piece.rotation.set(...rotation);
      archive.add(piece);
      renderer.render(archive, view);
      canvases[index].getContext('2d').drawImage(canvas, 0, 0);
      canvases[index].parentElement.classList.add('rendered');
      archive.remove(piece);
      geometry.dispose();
      material.dispose();
    });
    resize();
    if (visible) draw(performance.now());
  }
}
