import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ══════════════════════════════════════════════════════════
   NORB STUDIO — 3D layer
   A hand-built set of small worlds: loader cube, hero garden,
   helix gallery and a contact instrument. Everything is
   generated from geometry and shaders — no image assets.
   ══════════════════════════════════════════════════════════ */

const INK = 0x121110;
const PAPER = 0xefece4;
const ACCENT = 0xe04a2b;
const LILAC = 0xb9b4e8;
const ACID = 0xd9e84a;

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (current, target, lambda, dt) => lerp(current, target, 1 - Math.exp(-lambda * dt));

export function createLoader(canvas, countEl, barEl) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(440, 440, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  camera.position.set(0, 0.35, 7.6);

  const key = new THREE.DirectionalLight(0xfff6ea, 5.0);
  key.position.set(5, 8, 7);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xff7a52, 3.6);
  rim.position.set(-7, 3, -5);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xcfc9f2, 1.6);
  fill.position.set(3, -6, 4);
  scene.add(fill);
  scene.add(new THREE.AmbientLight(0xfff3e6, 0.55));

  const group = new THREE.Group();
  scene.add(group);

  /* ── the name, repeating across every face ──────────── */
  const NAME = 'NORBSTUDIO';
  const LETTER_COLORS = [0xefece4, 0xe04a2b, 0xefece4, 0xb9b4e8, 0xd9e84a, 0xefece4];

  // right-handed bases: local X (right), Y (up), Z (out of face)
  const FACE_AXES = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]],    // +Z
    [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],  // -Z
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],   // +Y
    [[1, 0, 0], [0, 0, 1], [0, -1, 0]],   // -Y
    [[0, 0, -1], [0, 1, 0], [1, 0, 0]],   // +X
    [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],   // -X
  ];

  const cubeSize = 3.5;
  const faceGeo = new THREE.PlaneGeometry(cubeSize, cubeSize);
  const faceMat = new THREE.MeshStandardMaterial({
    color: 0x191715, roughness: 0.34, metalness: 0.42,
  });
  const letterPlanes = [];

  for (let f = 0; f < 6; f++) {
    const [x, y, z] = FACE_AXES[f];
    const xAxis = new THREE.Vector3(...x);
    const yAxis = new THREE.Vector3(...y);
    const zAxis = new THREE.Vector3(...z);
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis)
    );

    const face = new THREE.Mesh(faceGeo, faceMat);
    face.quaternion.copy(quaternion);
    face.position.copy(zAxis).multiplyScalar(cubeSize / 2);
    group.add(face);

    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const letterMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const letter = new THREE.Mesh(new THREE.PlaneGeometry(cubeSize * 0.92, cubeSize * 0.92), letterMat);
    letter.quaternion.copy(quaternion);
    letter.position.copy(zAxis).multiplyScalar(cubeSize / 2 + 0.012);
    letter.userData.ctx = c.getContext('2d');
    letter.userData.tex = tex;
    group.add(letter);
    letterPlanes.push(letter);
  }

  let step = 0;
  function paintFaces() {
    letterPlanes.forEach((plane, f) => {
      const char = NAME[(f + step) % NAME.length];
      const colorHex = LETTER_COLORS[(f + step) % LETTER_COLORS.length];
      const ctx = plane.userData.ctx;
      ctx.clearRect(0, 0, 256, 256);
      ctx.fillStyle = '#' + colorHex.toString(16).padStart(6, '0');
      ctx.font = '800 190px "Syne", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(char, 128, 134);
      plane.userData.tex.needsUpdate = true;
    });
  }
  paintFaces();
  if (document.fonts) {
    document.fonts.load('800 190px "Syne"').then(paintFaces).catch(() => {});
  }

  const cage = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(cubeSize * 1.34, cubeSize * 1.34, cubeSize * 1.34)),
    new THREE.LineBasicMaterial({ color: 0x121110, transparent: true, opacity: 0.18 })
  );
  scene.add(cage);

  const ringGeo = new THREE.TorusGeometry(4.1, 0.007, 6, 180);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x121110, transparent: true, opacity: 0.28 }));
  ring.rotation.x = Math.PI / 2.1;
  scene.add(ring);
  const ring2 = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x121110, transparent: true, opacity: 0.14 }));
  ring2.rotation.x = Math.PI / 1.58;
  ring2.rotation.y = 0.6;
  scene.add(ring2);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(2.7, 64),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, map: glowTexture('rgba(0,0,0,0.55)', 'rgba(0,0,0,0)') })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -2.55;
  scene.add(shadow);

  const state = { progress: 0, intro: 0 };
  const clock = new THREE.Clock();
  let raf = 0;
  let running = true;
  let lastStep = 0;

  function frameLoop() {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    state.intro = damp(state.intro, 1, 3.6, dt);
    const spin = t * 0.6;
    group.rotation.set(spin * 0.5, spin, spin * 0.24);
    const s = 0.5 + state.intro * 0.5;
    group.scale.setScalar(s);
    cage.rotation.set(-spin * 0.28, -spin * 0.5, spin * 0.16);
    ring.rotation.z = t * 0.12;
    ring2.rotation.z = -t * 0.09;
    shadow.material.opacity = 0.13 + Math.sin(t * 0.8) * 0.03;
    shadow.scale.setScalar(0.85 + Math.sin(t * 0.8) * 0.05);

    if (t - lastStep > 0.8) {
      lastStep = t;
      step++;
      paintFaces();
      letterPlanes.forEach(p => p.scale.setScalar(0.82));
    }
    letterPlanes.forEach(p => {
      p.scale.x = damp(p.scale.x, 1, 9, dt);
      p.scale.y = p.scale.x;
    });

    renderer.render(scene, camera);
    raf = requestAnimationFrame(frameLoop);
  }

  function start() {
    clock.start();
    frameLoop();
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    renderer.dispose();
    scene.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
  }

  return {
    start, stop,
    setProgress(value) {
      state.progress = value;
      const pct = Math.round(value * 100);
      if (countEl) countEl.textContent = String(pct).padStart(3, '0');
      if (barEl) barEl.style.transform = `scaleX(${value})`;
    },
  };
}

/* ── shared helpers ─────────────────────────────────────── */
const pointerState = { x: 0, y: 0, tx: 0, ty: 0, active: false };

export function trackPointer(element = window) {
  const onMove = (e) => {
    const x = e.touches ? e.touches[0].clientX : e.clientX;
    const y = e.touches ? e.touches[0].clientY : e.clientY;
    pointerState.tx = (x / window.innerWidth) * 2 - 1;
    pointerState.ty = (y / window.innerHeight) * 2 - 1;
    pointerState.active = true;
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('touchstart', onMove, { passive: true });
  return pointerState;
}

function makeCanvasTexture(draw, size = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function glowTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  return makeCanvasTexture((ctx, size) => {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.25, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }, 128);
}

/* ══════════════════════════════════════════════════════════
   HERO — a tactile garden of impossible objects
   ══════════════════════════════════════════════════════════ */
export function createHero(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80);
  camera.position.set(0, 0.4, 12);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment(renderer);
  const envMap = pmrem.fromScene(envScene, 0.04).texture;
  scene.environment = envMap;

  const key = new THREE.DirectionalLight(0xfff6ea, 3.4);
  key.position.set(5, 8, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -9; key.shadow.camera.right = 9;
  key.shadow.camera.top = 9; key.shadow.camera.bottom = -9;
  key.shadow.radius = 8;
  key.shadow.bias = -0.0006;
  scene.add(key);

  const rim = new THREE.DirectionalLight(0xff8a63, 2.4);
  rim.position.set(-7, 3, -4);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xb9b4e8, 1.6);
  fill.position.set(0, -6, 4);
  scene.add(fill);
  scene.add(new THREE.HemisphereLight(0xfffdf7, 0x6b665e, 0.5));

  const fog = new THREE.Fog(0xefece4, 15, 34);
  scene.fog = fog;

  const world = new THREE.Group();
  scene.add(world);
  world.position.x = 2.6;

  const materials = {
    clay: new THREE.MeshPhysicalMaterial({ color: 0xe7e1d5, roughness: 0.62, metalness: 0.02, clearcoat: 0.25, clearcoatRoughness: 0.7 }),
    ink: new THREE.MeshPhysicalMaterial({ color: INK, roughness: 0.3, metalness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.4 }),
    accent: new THREE.MeshPhysicalMaterial({ color: ACCENT, roughness: 0.34, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
    lilac: new THREE.MeshPhysicalMaterial({ color: LILAC, roughness: 0.42, metalness: 0.1, clearcoat: 0.35 }),
    acid: new THREE.MeshStandardMaterial({ color: ACID, roughness: 0.38, metalness: 0.12 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xf5f2ea, roughness: 0.12, metalness: 1, envMapIntensity: 1.5 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.05, metalness: 0, transmission: 0.92, thickness: 1.2,
      ior: 1.42, transparent: true, opacity: 1, clearcoat: 1, envMapIntensity: 1.2,
      attenuationColor: new THREE.Color(0xdcd8f5), attenuationDistance: 2.5,
    }),
    mirror: new THREE.MeshStandardMaterial({ color: 0xd8d4c9, roughness: 0.08, metalness: 1, envMapIntensity: 1.8 }),
  };

  const pickables = [];
  const shapes = [];
  const addShape = (mesh, opts = {}) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.base = {
      x: mesh.position.x, y: mesh.position.y, z: mesh.position.z,
      rx: mesh.rotation.x, ry: mesh.rotation.y, rz: mesh.rotation.z,
      amp: opts.amp ?? 0.18, speed: opts.speed ?? 1, phase: opts.phase ?? Math.random() * Math.PI * 2,
      spin: opts.spin ?? 0.12,
    };
    mesh.userData.float = opts.float !== false;
    mesh.userData.pickable = opts.pickable !== false;
    if (mesh.userData.pickable) pickables.push(mesh);
    world.add(mesh);
    shapes.push(mesh);
    return mesh;
  };

  // 1 — monumental chrome torus, the anchor
  const torus = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.46, 64, 160), materials.chrome);
  torus.position.set(0.4, 0.3, -0.6);
  torus.rotation.set(0.5, -0.35, 0.2);
  addShape(torus, { amp: 0.12, speed: 0.7, phase: 0.4, spin: 0.05 });

  // 2 — a floating glass orb
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.82, 64, 64), materials.glass);
  orb.position.set(-2.5, 1.7, 1.2);
  addShape(orb, { amp: 0.3, speed: 1.1, phase: 1.2, spin: 0 });

  // 3 — a coral capsule
  const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 1.5, 12, 32), materials.accent);
  capsule.position.set(2.1, 2.1, 0.6);
  capsule.rotation.set(0.2, 0, -0.7);
  addShape(capsule, { amp: 0.24, speed: 0.9, phase: 2.4, spin: 0.16 });

  // 4 — lilac dodecahedron
  const dodeca = new THREE.Mesh(new THREE.DodecahedronGeometry(0.8, 0), materials.lilac);
  dodeca.position.set(2.6, -0.9, 1.4);
  addShape(dodeca, { amp: 0.2, speed: 1.3, phase: 3.1, spin: 0.22 });

  // 5 — ink cylinder standing upright
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 2.6, 48), materials.ink);
  column.position.set(-1.9, -1.8, 0.4);
  addShape(column, { amp: 0.1, speed: 0.8, phase: 0.8, spin: 0.03 });

  // 6 — acid cone
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.15, 48), materials.acid);
  cone.position.set(0.1, -2.3, 1.8);
  cone.rotation.z = 2.4;
  addShape(cone, { amp: 0.22, speed: 1.4, phase: 4.2, spin: 0.12 });

  // 7 — paper torus knot
  const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.5, 0.16, 128, 20, 2, 3), materials.clay);
  knot.position.set(-0.9, 3.1, 0.1);
  addShape(knot, { amp: 0.26, speed: 1.05, phase: 5.1, spin: 0.28 });

  // 8 — small chrome sphere orbiting the anchor
  const satellite = new THREE.Mesh(new THREE.SphereGeometry(0.26, 32, 32), materials.chrome);
  satellite.position.set(2.5, 1.4, 1.1);
  addShape(satellite, { amp: 0.18, speed: 1.5, phase: 1.9, spin: 0 });

  // 9 — clay cube, slightly off-axis
  const cube = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.15, 1.15), materials.clay);
  cube.position.set(-3.1, -0.2, 1.6);
  cube.rotation.set(0.3, 0.6, 0.1);
  addShape(cube, { amp: 0.16, speed: 0.75, phase: 2.8, spin: 0.09 });

  // 10 — thin accent ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.055, 24, 100), materials.accent);
  ring.position.set(1.1, 0.9, 2.1);
  addShape(ring, { amp: 0.3, speed: 1.25, phase: 0.2, spin: 0.3 });

  // 11 — glass lens
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.52, 48, 48, 0, Math.PI * 2, 0, Math.PI * 0.5), materials.glass);
  lens.position.set(-3.6, 1.5, -1.4);
  lens.rotation.x = Math.PI;
  addShape(lens, { amp: 0.2, speed: 0.65, phase: 3.6, spin: 0.04 });

  // ground — a huge soft disc that catches shadows
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(22, 96),
    new THREE.MeshStandardMaterial({ color: 0xe9e4d9, roughness: 0.95, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -3.4;
  ground.receiveShadow = true;
  scene.add(ground);

  // distant floating dust
  const dustGeo = new THREE.BufferGeometry();
  const dustCount = 220;
  const dustPositions = new Float32Array(dustCount * 3);
  const rand = seededRandom(7);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (rand() - 0.5) * 22;
    dustPositions[i * 3 + 1] = (rand() - 0.5) * 13;
    dustPositions[i * 3 + 2] = (rand() - 0.5) * 14 - 3;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xffffff, size: 0.055, map: glowTexture(), transparent: true, opacity: 0.7,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  scene.add(dust);

  // a soft coral sun far behind
  const sunTex = glowTexture('rgba(224,74,43,1)', 'rgba(224,74,43,0)');
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  sun.scale.set(12, 12, 1);
  sun.position.set(-6, 4.5, -14);
  scene.add(sun);

  const pointer = trackPointer();
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  let hovered = null;
  let down = false;
  let targetScale = 1;

  function onPointerMove(e) {
    pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
  }
  function onPointerDown() { down = true; }
  function onPointerUp() { down = false; }

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });

  const state = { scroll: 0, visible: true };
  const clock = new THREE.Clock();
  let raf = 0;
  let running = true;
  let width = 1, height = 1;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, Math.floor(rect.width));
    height = Math.max(1, Math.floor(rect.height));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const mobile = width < 900;
    camera.position.set(0, mobile ? 0.9 : 0.55, mobile ? 15.5 : 11.6);
    world.position.x = mobile ? 0 : 2.6;
    world.position.y = mobile ? 2.35 : 0;
    world.scale.setScalar(mobile ? 0.78 : 1);
    column.position.z = mobile ? -1.8 : 0.4;
    cone.position.z = mobile ? -1.4 : 1.8;
    cube.position.z = mobile ? -0.6 : 1.6;
    camera.lookAt(mobile ? new THREE.Vector3(0, 0.8, 0) : new THREE.Vector3(1.4, 0.25, 0));
  }

  function frameLoop() {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    if (state.visible) {
      pointer.x = damp(pointer.x, pointer.tx, 4, dt);
      pointer.y = damp(pointer.y, pointer.ty, 4, dt);

      world.rotation.y = pointer.x * 0.16 + Math.sin(t * 0.1) * 0.03;
      world.rotation.x = pointer.y * 0.07;
      world.position.y = damp(world.position.y, (width < 900 ? 2.35 : 0) + pointer.y * -0.15 + Math.sin(t * 0.32) * 0.05, 3, dt);

      shapes.forEach((mesh, i) => {
        const b = mesh.userData.base;
        if (mesh.userData.float) {
          mesh.position.y = b.y + Math.sin(t * b.speed + b.phase) * b.amp;
          mesh.position.x = b.x + Math.cos(t * b.speed * 0.7 + b.phase) * b.amp * 0.35;
        }
        mesh.rotation.y = b.ry + t * b.spin + pointer.x * 0.05;
        mesh.rotation.x = b.rx + Math.sin(t * b.speed * 0.8 + b.phase) * 0.06 + pointer.y * 0.04;
        const hoveredScale = mesh === hovered ? 1.22 : 1;
        const target = hoveredScale * (down && mesh === hovered ? 1.1 : 1);
        mesh.scale.x = damp(mesh.scale.x, target, 6, dt);
        mesh.scale.y = damp(mesh.scale.x, target, 6, dt);
        mesh.scale.z = damp(mesh.scale.x, target, 6, dt);
        mesh.position.z = b.z + (mesh === hovered ? 0.6 : 0);
      });

      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(pickables, false);
      const nextHovered = hits.length ? hits[0].object : null;
      if (nextHovered !== hovered) {
        hovered = nextHovered;
        document.body.classList.toggle('cursor-hover', !!hovered);
        canvas.style.cursor = hovered ? 'pointer' : 'grab';
      }

      dust.rotation.y = t * 0.01;
      sun.material.opacity = 0.45 + Math.sin(t * 0.5) * 0.08;
      key.position.x = 5 + pointer.x * 2;
      key.position.y = 8 + pointer.y * 1.5;

      renderer.render(scene, camera);
    }
    raf = requestAnimationFrame(frameLoop);
  }

  function start() {
    resize();
    clock.start();
    frameLoop();
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    renderer.dispose();
    scene.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
    pmrem.dispose();
    envScene.dispose?.();
    envMap.dispose();
  }

  return { start, stop, state, resize, renderer, scene, camera, pointer };
}

/* ══════════════════════════════════════════════════════════
   GALLERY — ten artworks arranged on a descending helix
   ══════════════════════════════════════════════════════════ */
export const GALLERY_WORKS = [
  { title: 'Chromatic Relic', meta: 'Generative sculpture — 2025' },
  { title: 'Soft Machine', meta: 'Rigid-body study — 2025' },
  { title: 'A Quiet Orbit', meta: 'Realtime installation — 2024' },
  { title: 'Second Skin', meta: 'Material research — 2024' },
  { title: 'The Long Now', meta: 'Film / title sequence — 2024' },
  { title: 'Garden of Static', meta: 'Immersive world — 2023' },
  { title: 'Object 09', meta: 'Product film — 2023' },
  { title: 'Field Notes', meta: 'Generative print series — 2023' },
  { title: 'Haptic Bloom', meta: 'Interactive sculpture — 2022' },
  { title: 'Afterlight', meta: 'Brand world — 2022' },
];

/* Ten distinct compositional "prints", painted procedurally. */
function paintArtwork(ctx, size, index) {
  const rand = seededRandom(index * 131 + 17);
  const palettes = [
    ['#e04a2b', '#f6c9b4', '#1a1512', '#efe7d8'],
    ['#b9b4e8', '#f4f1e6', '#221d33', '#e04a2b'],
    ['#d9e84a', '#121110', '#efe7d8', '#b9b4e8'],
    ['#efece4', '#e04a2b', '#b9b4e8', '#1a1512'],
    ['#1a1512', '#e04a2b', '#efe7d8', '#6b665e'],
    ['#f2b48c', '#e04a2b', '#1a1512', '#f6e6d6'],
    ['#e8e2d5', '#121110', '#d9e84a', '#b9b4e8'],
    ['#b9b4e8', '#e04a2b', '#121110', '#f4f1e6'],
    ['#2c2a28', '#e6e0d4', '#b9b4e8', '#e04a2b'],
    ['#e04a2b', '#121110', '#f2b48c', '#efe7d8'],
  ];
  const pal = palettes[index % palettes.length];
  const [bg, a, b, c] = pal;
  const w = size, h = size;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const cx = w * (0.36 + rand() * 0.28);
  const cy = h * (0.32 + rand() * 0.3);

  ctx.save();
  if (index % 5 === 0) {
    // concentric arcs
    for (let i = 9; i >= 0; i--) {
      ctx.beginPath();
      ctx.fillStyle = i % 3 === 0 ? b : (i % 3 === 1 ? a : c);
      ctx.globalAlpha = 0.92;
      ctx.arc(cx, cy, w * 0.045 * (i + 1), Math.PI * (0.05 + rand() * 0.1), Math.PI * (1.05 + rand() * 0.35));
      ctx.fill();
    }
  } else if (index % 5 === 1) {
    // diagonal bands
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.42 + rand() * 0.2);
    for (let i = -6; i < 14; i++) {
      ctx.fillStyle = i % 4 === 0 ? c : (i % 4 === 1 ? a : (i % 4 === 2 ? b : c));
      ctx.globalAlpha = i % 4 === 3 ? 0.35 : 0.95;
      ctx.fillRect(-w, i * h * 0.11 - h * 0.5, w * 2, h * 0.085);
    }
  } else if (index % 5 === 2) {
    // dot field + big disc
    for (let y = 0; y < 14; y++) {
      for (let x = 0; x < 14; x++) {
        const d = Math.hypot(x - 7, y - 7) / 9;
        ctx.beginPath();
        ctx.fillStyle = d < 0.5 ? b : c;
        ctx.globalAlpha = 0.55 + (1 - d) * 0.45;
        ctx.arc(w * 0.09 + x * w * 0.064, h * 0.09 + y * h * 0.064, w * 0.016 * (1 + (1 - d) * 1.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.fillStyle = a;
    ctx.arc(cx, cy, w * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (index % 5 === 3) {
    // stacked planes
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.fillStyle = i % 2 ? a : (i % 3 === 0 ? b : c);
      ctx.globalAlpha = 0.9;
      const inset = i * w * 0.055;
      ctx.moveTo(w * 0.12 + inset, h * 0.86 - inset);
      ctx.lineTo(w * 0.88 - inset, h * 0.14 + inset);
      ctx.lineTo(w * 0.9 - inset, h * 0.26 + inset);
      ctx.lineTo(w * 0.2 + inset, h * 0.92 - inset);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // radial burst + horizon
    ctx.translate(cx, cy);
    for (let i = 0; i < 26; i++) {
      ctx.rotate(Math.PI * 2 / 26);
      ctx.beginPath();
      ctx.fillStyle = i % 3 === 0 ? c : (i % 3 === 1 ? a : b);
      ctx.globalAlpha = 0.85;
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, w * (0.24 + rand() * 0.16), -0.06, 0.06);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
  ctx.globalAlpha = 1;

  // a solid ground bar for contrast
  ctx.fillStyle = b;
  ctx.globalAlpha = 0.9;
  ctx.fillRect(0, h * 0.9, w, h * 0.1);
  ctx.globalAlpha = 1;

  // hairline frame + print marks
  ctx.strokeStyle = 'rgba(255,255,255,.55)';
  ctx.lineWidth = Math.max(2, size * 0.006);
  ctx.strokeRect(w * 0.06, h * 0.06, w * 0.88, h * 0.88);
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.font = `600 ${Math.round(size * 0.028)}px "Manrope", system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText('NORB STUDIO', w * 0.06, h * 0.045);
  ctx.textAlign = 'right';
  ctx.fillText('N° ' + String(index + 1).padStart(2, '0'), w * 0.94, h * 0.045);
  ctx.textAlign = 'left';
  ctx.fillText('EDITION 1 / 1', w * 0.06, h * 0.965);

  // grain
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.09)';
    ctx.fillRect(rand() * w, rand() * h, 2, 2);
  }
  // vignette
  const g = ctx.createRadialGradient(w / 2, h / 2, size * 0.25, w / 2, h / 2, size * 0.72);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,.28)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export function createGallery(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f0e0d);
  scene.fog = new THREE.Fog(0x0f0e0d, 20, 40);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 90);
  camera.position.set(0, 0, 14.6);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  scene.environmentIntensity = 0.55;

  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const key = new THREE.DirectionalLight(0xfff1e0, 3.6);
  key.position.set(5, 8, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -12; key.shadow.camera.right = 12;
  key.shadow.camera.top = 12; key.shadow.camera.bottom = -12;
  key.shadow.bias = -0.0008;
  scene.add(key);
  const coral = new THREE.PointLight(0xe04a2b, 30, 22, 2);
  coral.position.set(-6, -2, 5);
  scene.add(coral);
  const lilac = new THREE.PointLight(0x8f86d9, 26, 24, 2);
  lilac.position.set(6, 4, -3);
  scene.add(lilac);
  const front = new THREE.PointLight(0xfff6e8, 40, 26, 2);
  front.position.set(0, 0, 9);
  scene.add(front);

  const works = GALLERY_WORKS;
  const group = new THREE.Group();
  scene.add(group);
  const items = [];

  const frameMat = new THREE.MeshPhysicalMaterial({ color: 0xded7c9, roughness: 0.42, metalness: 0.18, clearcoat: 0.5, clearcoatRoughness: 0.4 });
  const frameSideMat = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.5, metalness: 0.4 });

  const artTextures = works.map((w, i) => makeCanvasTexture((ctx, size) => paintArtwork(ctx, size, i), 512));

  const CARD_W = 2.42, CARD_H = 3.2, CARD_D = 0.14;
  const cardGeo = new THREE.BoxGeometry(CARD_W, CARD_H, CARD_D);

  works.forEach((work, i) => {
    const holder = new THREE.Group();
    const angle = (i / works.length) * Math.PI * 2;
    const radius = 5.0;
    const y = -i * 1.9;
    holder.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    holder.rotation.y = -angle + Math.PI / 2;

    const frame = new THREE.Mesh(cardGeo, [frameSideMat, frameSideMat, frameSideMat, frameSideMat, frameMat, frameMat]);
    frame.castShadow = true;
    frame.receiveShadow = true;
    holder.add(frame);

    const artMat = new THREE.MeshStandardMaterial({ map: artTextures[i], roughness: 0.72, metalness: 0.04, side: THREE.DoubleSide });
    const art = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W - 0.24, CARD_H - 0.26), artMat);
    art.position.z = CARD_D / 2 + 0.006;
    holder.add(art);

    const artBack = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W - 0.24, CARD_H - 0.26), artMat);
    artBack.position.z = -CARD_D / 2 - 0.006;
    artBack.rotation.y = Math.PI;
    holder.add(artBack);

    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(cardGeo),
      new THREE.LineBasicMaterial({ color: 0x8d857a, transparent: true, opacity: 0.5 })
    );
    holder.add(edge);

    // floating companion object
    const objMat = new THREE.MeshPhysicalMaterial({
      color: [0xe04a2b, 0xb9b4e8, 0xd9e84a, 0xe7e1d5, 0x121110][i % 5],
      roughness: 0.3, metalness: 0.25, clearcoat: 0.6,
    });
    let geo;
    if (i % 5 === 0) geo = new THREE.TorusGeometry(0.3, 0.1, 16, 40);
    else if (i % 5 === 1) geo = new THREE.IcosahedronGeometry(0.34, 0);
    else if (i % 5 === 2) geo = new THREE.TorusKnotGeometry(0.2, 0.07, 64, 10, 2, 3);
    else if (i % 5 === 3) geo = new THREE.SphereGeometry(0.3, 24, 24);
    else geo = new THREE.BoxGeometry(0.46, 0.46, 0.46);
    const obj = new THREE.Mesh(geo, objMat);
    obj.position.set(1.6, 0.85, 0.55);
    obj.castShadow = true;
    holder.add(obj);

    group.add(holder);
    items.push({ holder, frame, obj, work, angle, index: i });
  });

  // the spine the helix wraps around
  const spineMat = new THREE.MeshStandardMaterial({ color: 0x241f1c, emissive: 0xe04a2b, emissiveIntensity: 0.9, roughness: 0.5, metalness: 0.4 });
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 24, 12), spineMat);
  spine.position.y = -6;
  scene.add(spine);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(16, 72),
    new THREE.MeshBasicMaterial({ color: 0x14110f, transparent: true, opacity: 0.95 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -19;
  scene.add(floor);

  // dust in the volume
  const dustGeo = new THREE.BufferGeometry();
  const dustCount = 260;
  const dustPositions = new Float32Array(dustCount * 3);
  const rand = seededRandom(31);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (rand() - 0.5) * 16;
    dustPositions[i * 3 + 1] = (rand() - 0.5) * 20;
    dustPositions[i * 3 + 2] = (rand() - 0.5) * 16;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: 0xf6efe2, size: 0.05, map: glowTexture(), transparent: true, opacity: 0.5,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  scene.add(dust);

  const state = { progress: 0, visible: true };
  const clock = new THREE.Clock();
  let raf = 0;
  let running = true;
  let width = 1, height = 1;
  let lastActive = -1;

  const galleryCount = document.getElementById('gallery-count');
  const galleryTitle = document.getElementById('gallery-title');
  const galleryMeta = document.getElementById('gallery-meta');
  const galleryBar = document.getElementById('gallery-bar');

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, Math.floor(rect.width));
    height = Math.max(1, Math.floor(rect.height));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const mobile = width < 700;
    camera.position.set(0, mobile ? 0.2 : 0, mobile ? 18 : 14.6);
    group.scale.setScalar(mobile ? 0.78 : 1);
    camera.lookAt(0, mobile ? 0.2 : 0, 0);
  }

  function setActive(index) {
    if (index === lastActive) return;
    lastActive = index;
    if (galleryTitle) galleryTitle.textContent = works[index].title;
    if (galleryMeta) galleryMeta.textContent = works[index].meta;
    if (galleryCount) galleryCount.textContent = String(index + 1).padStart(2, '0') + ' / ' + String(works.length).padStart(2, '0');
  }

  function frameLoop() {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    if (state.visible) {
      const p = state.progress;
      const perItem = Math.PI * 2 / items.length;
      // rotate so that the card matching the scroll fraction faces the camera
      const rotation = perItem * (items.length - 1) * p - Math.PI / 2;
      group.rotation.y = rotation;
      // lift the helix so the active card sits just above centre
      group.position.y = 1.9 * (items.length - 1) * p + 0.55;

      // world angle of a card is (local angle - group rotation)
      let best = 0, bestDist = Infinity;
      items.forEach((item) => {
        const world = item.angle - rotation;
        const d = Math.abs(Math.atan2(Math.sin(world - Math.PI / 2), Math.cos(world - Math.PI / 2)));
        if (d < bestDist) { bestDist = d; best = item.index; }
      });
      setActive(best);

      items.forEach((item, i) => {
        const world = item.angle - rotation;
        const d = Math.abs(Math.atan2(Math.sin(world - Math.PI / 2), Math.cos(world - Math.PI / 2)));
        const focus = Math.pow(1 - clamp(d / Math.PI, 0, 1), 1.5);
        item.holder.scale.setScalar(lerp(0.8, 1.12, focus));
        item.obj.rotation.x = t * 0.5 + i;
        item.obj.rotation.y = t * 0.7 + i * 2;
        item.obj.position.y = 0.85 + Math.sin(t * 0.8 + i) * 0.16;
        item.obj.position.z = 0.55 + focus * 0.35;
      });

      dust.rotation.y = t * 0.012;
      camera.position.x = Math.sin(t * 0.14) * 0.22;
      camera.position.y = (width < 700 ? 0.2 : 0) + Math.cos(t * 0.11) * 0.08;
      camera.lookAt(0, width < 700 ? 0.2 : 0, 0);

      if (galleryBar) galleryBar.style.transform = `translateY(${p * 733}%)`;

      renderer.render(scene, camera);
    }
    raf = requestAnimationFrame(frameLoop);
  }

  function start() {
    resize();
    clock.start();
    frameLoop();
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    renderer.dispose();
    scene.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
    pmrem.dispose();
    envScene.dispose?.();
  }

  return { start, stop, state, resize, setActive };
}

/* ══════════════════════════════════════════════════════════
   CONTACT — a tactile instrument behind the form
   ══════════════════════════════════════════════════════════ */
export function createContact(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 60);
  camera.position.set(0, 0, 12.5);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;

  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const key = new THREE.DirectionalLight(0xfff4e8, 3.6);
  key.position.set(-4, 6, 6);
  scene.add(key);
  const rim = new THREE.PointLight(0xe04a2b, 20, 18, 2);
  rim.position.set(6, 3, -2);
  scene.add(rim);
  const cool = new THREE.PointLight(0x8f86d9, 16, 18, 2);
  cool.position.set(-7, -4, 2);
  scene.add(cool);

  const mat = {
    accent: new THREE.MeshPhysicalMaterial({ color: ACCENT, roughness: 0.32, metalness: 0.05, clearcoat: 0.6 }),
    lilac: new THREE.MeshPhysicalMaterial({ color: LILAC, roughness: 0.4, metalness: 0.12, clearcoat: 0.35 }),
    clay: new THREE.MeshPhysicalMaterial({ color: 0xe7e1d5, roughness: 0.6, metalness: 0.02, clearcoat: 0.3 }),
    ink: new THREE.MeshStandardMaterial({ color: INK, roughness: 0.25, metalness: 0.55 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xf5f2ea, roughness: 0.1, metalness: 1, envMapIntensity: 1.4 }),
  };

  const shapes = [];
  const clusters = [];

  function buildCluster(scale) {
    const g = new THREE.Group();
    g.scale.setScalar(scale);
    const add = (mesh, pos, opts = {}) => {
      mesh.position.set(...pos);
      mesh.userData = {
        base: [...pos],
        phase: opts.phase ?? Math.random() * 6,
        speed: opts.speed ?? 1,
        amp: opts.amp ?? 0.2,
        spin: opts.spin ?? 0.2,
      };
      g.add(mesh);
      shapes.push(mesh);
      return mesh;
    };
    add(new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.24, 32, 120), mat.accent), [0, 0, 0], { amp: 0.16, speed: 0.7, spin: 0.12, phase: 0 });
    add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 48, 48), mat.chrome), [-1.5, 1.15, 0.6], { amp: 0.26, speed: 1.1, spin: 0, phase: 1 });
    add(new THREE.Mesh(new THREE.TorusKnotGeometry(0.32, 0.1, 100, 16, 2, 3), mat.lilac), [1.35, 1.05, -0.3], { amp: 0.22, speed: 1.3, spin: 0.3, phase: 2 });
    add(new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.95, 8, 24), mat.clay), [-1.4, -1.3, 0.5], { amp: 0.18, speed: 0.9, spin: 0.12, phase: 3 });
    add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), mat.ink), [1.5, -1.05, 0.7], { amp: 0.24, speed: 1.2, spin: 0.2, phase: 4 });
    add(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 16, 80), mat.accent), [0.45, 1.85, 1.1], { amp: 0.28, speed: 1.4, spin: 0.4, phase: 5 });
    scene.add(g);
    clusters.push(g);
    return g;
  }

  const clusterA = buildCluster(1);
  const clusterB = buildCluster(0.62);

  const state = { focus: 0, visible: true };
  const clock = new THREE.Clock();
  let raf = 0;
  let running = true;
  let width = 1, height = 1;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, Math.floor(rect.width));
    height = Math.max(1, Math.floor(rect.height));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const mobile = width < 900;
    if (mobile) {
      clusterA.position.set(0.4, 4.9, -2.2);
      clusterA.scale.setScalar(0.52);
      clusterB.position.set(-2.6, -6.2, -3);
      clusterB.scale.setScalar(0.36);
    } else {
      clusterA.position.set(6.9, 3.9, -2.6);
      clusterA.scale.setScalar(0.72);
      clusterB.position.set(-6.6, -3.9, -3.2);
      clusterB.scale.setScalar(0.5);
    }
  }

  function frameLoop() {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    const rect = canvas.getBoundingClientRect();
    const inView = rect.bottom > -200 && rect.top < window.innerHeight + 200;
    if (inView && state.visible) {
      shapes.forEach((s, i) => {
        const b = s.userData.base;
        s.position.y = b[1] + Math.sin(t * s.userData.speed + s.userData.phase) * s.userData.amp;
        s.position.x = b[0] + Math.cos(t * s.userData.speed * 0.6 + s.userData.phase) * s.userData.amp * 0.4;
        s.rotation.y = t * s.userData.spin + i;
        s.rotation.x = Math.sin(t * 0.4 + i) * 0.3;
      });
      clusterA.rotation.y = Math.sin(t * 0.12) * 0.16 + state.focus * 0.22;
      clusterB.rotation.y = -Math.sin(t * 0.1) * 0.2 - state.focus * 0.16;
      clusterA.position.z = -2.6 + state.focus * -0.7;
      renderer.render(scene, camera);
    }
    raf = requestAnimationFrame(frameLoop);
  }

  function start() {
    resize();
    clock.start();
    frameLoop();
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    renderer.dispose();
    scene.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(m => m.dispose());
      }
    });
    pmrem.dispose();
    envScene.dispose?.();
  }

  return { start, stop, state, resize };
}

/* ══════════════════════════════════════════════════════════
   Shared utilities
   ══════════════════════════════════════════════════════════ */
export function createScrambleText(el, chars = 'NORBSTUDIO✳◦', duration = 900) {
  if (!el) return () => {};
  const original = el.textContent;
  let frame = 0;
  let timer;
  return () => {
    clearInterval(timer);
    let start = performance.now();
    timer = setInterval(() => {
      const p = (performance.now() - start) / duration;
      el.textContent = original.split('').map((ch, i) => {
        if (ch === ' ') return ' ';
        if (i / original.length < p) return ch;
        return chars[Math.floor(Math.random() * chars.length)];
      }).join('');
      if (p >= 1) { el.textContent = original; clearInterval(timer); }
    }, 40);
  };
}
