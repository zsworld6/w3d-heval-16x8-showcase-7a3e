import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const PALETTE = ['#b9a7ff', '#c8ff43', '#f2eee5', '#ff6b4a', '#5068ff', '#b9a7ff'].map(
  (hex) => new THREE.Color(hex)
);

function createDotTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.3, 'rgba(255,255,255,.8)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function applyKnotGradient(geometry) {
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const segments = PALETTE.length - 1;

  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const phase = Math.atan2(y, x) / (Math.PI * 2) + 0.5 + z * 0.055 + y * 0.035;
    const normalized = ((phase % 1) + 1) % 1;
    const scaled = normalized * segments;
    const index = Math.min(Math.floor(scaled), segments - 1);
    const mix = scaled - index;
    const a = PALETTE[index];
    const b = PALETTE[index + 1];

    colors[i * 3] = a.r + (b.r - a.r) * mix;
    colors[i * 3 + 1] = a.g + (b.g - a.g) * mix;
    colors[i * 3 + 2] = a.b + (b.b - a.b) * mix;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function noopController() {
  return { resize() {}, setPaused() {}, dispose() {} };
}

export function initHeroScene(canvas, container, options = {}) {
  const reducedMotion = Boolean(options.reducedMotion);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch (error) {
    return noopController();
  }

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const gl = renderer.getContext();
  const rendererInfo = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererName = rendererInfo ? String(gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL)) : '';
  const softwareRenderer = /swiftshader|llvmpipe|software/i.test(rendererName);
  const maxPixelRatio = softwareRenderer ? 0.65 : 1.6;

  function createHeroMaterial(parameters) {
    if (!softwareRenderer) return new THREE.MeshPhysicalMaterial(parameters);
    const standard = { ...parameters };
    delete standard.clearcoat;
    delete standard.clearcoatRoughness;
    delete standard.iridescence;
    delete standard.iridescenceIOR;
    delete standard.iridescenceThicknessRange;
    if (typeof standard.metalness === 'number') standard.metalness = Math.min(standard.metalness, 0.55);
    if (typeof standard.roughness === 'number') standard.roughness = Math.max(standard.roughness, 0.18);
    return new THREE.MeshStandardMaterial(standard);
  }

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x09090d, 0.022);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 90);
  camera.position.set(0, 0, 13.5);

  let environmentTarget = null;
  if (!softwareRenderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environmentScene = new RoomEnvironment();
    environmentTarget = pmrem.fromScene(environmentScene, 0.04);
    scene.environment = environmentTarget.texture;
    pmrem.dispose();
  }

  const hemisphere = new THREE.HemisphereLight(0xffffff, 0x111126, softwareRenderer ? 1.7 : 1.1);
  scene.add(hemisphere);

  const keyLight = new THREE.DirectionalLight(0xfff5e8, softwareRenderer ? 2.75 : 2.25);
  keyLight.position.set(4.5, 5.5, 7.5);
  scene.add(keyLight);

  const limeLight = new THREE.PointLight(0xc8ff43, softwareRenderer ? 68 : 58, 24, 2);
  limeLight.position.set(-4.5, 2.2, 4);
  scene.add(limeLight);

  const coralLight = new THREE.PointLight(0xff6b4a, softwareRenderer ? 78 : 65, 22, 2);
  coralLight.position.set(4.5, -3.2, 3.5);
  scene.add(coralLight);

  const blueLight = new THREE.PointLight(0x334cff, softwareRenderer ? 94 : 82, 26, 2);
  blueLight.position.set(0, 1.5, -5);
  scene.add(blueLight);

  const sculpture = new THREE.Group();
  scene.add(sculpture);

  const shapes = [];
  const hitMeshes = [];
  const dotTexture = createDotTexture();

  function register(mesh, settings = {}) {
    mesh.userData.basePosition = mesh.position.clone();
    mesh.userData.baseRotation = mesh.rotation.clone();
    mesh.userData.baseScale = mesh.scale.x;
    mesh.userData.currentScale = mesh.scale.x;
    mesh.userData.hoverAmount = settings.hoverAmount ?? 1.13;
    mesh.userData.floatAmp = settings.amp ?? 0.14;
    mesh.userData.floatSpeed = settings.speed ?? 0.8;
    mesh.userData.phase = settings.phase ?? shapes.length * 1.17;
    mesh.userData.spin = settings.spin ?? 0.09;
    mesh.userData.hovered = false;
    sculpture.add(mesh);
    shapes.push(mesh);
    hitMeshes.push(mesh);
    return mesh;
  }

  const knotGeometry = new THREE.TorusKnotGeometry(1.08, 0.32, 200, 32, 2, 3);
  applyKnotGradient(knotGeometry);
  const knotMaterial = createHeroMaterial({
    vertexColors: true,
    metalness: 0.86,
    roughness: 0.14,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    iridescence: 0.95,
    iridescenceIOR: 1.45,
    iridescenceThicknessRange: [110, 560],
    envMapIntensity: 1.55,
  });
  const knot = new THREE.Mesh(knotGeometry, knotMaterial);
  knot.position.set(0, 0.14, 0.28);
  knot.rotation.set(0.46, -0.28, 0.08);
  register(knot, { amp: 0.16, speed: 0.72, spin: 0.18, phase: 0.3, hoverAmount: 1.09 });

  const limeRingGeometry = new THREE.TorusGeometry(1.95, 0.062, 20, 150);
  const limeRingMaterial = createHeroMaterial({
    color: 0xc8ff43,
    metalness: 0.28,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    emissive: 0x2c3d00,
    emissiveIntensity: 0.42,
    envMapIntensity: 1.25,
  });
  const limeRing = new THREE.Mesh(limeRingGeometry, limeRingMaterial);
  limeRing.position.set(0.15, -0.08, -0.46);
  limeRing.rotation.set(1.02, 0.28, 0.34);
  register(limeRing, { amp: 0.1, speed: 0.58, spin: 0.12, phase: 1.9, hoverAmount: 1.05 });

  const chromeMaterial = createHeroMaterial({
    color: 0xffffff,
    metalness: 1,
    roughness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.7,
  });
  const chromeSphere = new THREE.Mesh(new THREE.SphereGeometry(0.72, 64, 64), chromeMaterial);
  chromeSphere.position.set(-1.68, -1.03, 1.08);
  register(chromeSphere, { amp: 0.17, speed: 0.9, spin: 0.06, phase: 2.6, hoverAmount: 1.15 });

  const coralMaterial = createHeroMaterial({
    color: 0xff6b4a,
    metalness: 0.12,
    roughness: 0.2,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.25,
  });
  const coralCube = new THREE.Mesh(new RoundedBoxGeometry(1.06, 1.06, 1.06, 5, 0.22), coralMaterial);
  coralCube.position.set(1.57, -1.15, 1.05);
  coralCube.rotation.set(-0.22, 0.55, 0.16);
  register(coralCube, { amp: 0.15, speed: 0.78, spin: 0.13, phase: 4.1, hoverAmount: 1.14 });

  const lilacMaterial = createHeroMaterial({
    color: 0xc7b9ff,
    metalness: 0.22,
    roughness: 0.07,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.84,
    envMapIntensity: 1.55,
  });
  const lilacGem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1), lilacMaterial);
  lilacGem.position.set(-1.32, 1.44, 1.12);
  lilacGem.rotation.set(0.32, 0.2, 0.12);
  register(lilacGem, { amp: 0.19, speed: 0.84, spin: 0.15, phase: 3.4, hoverAmount: 1.16 });

  const blueMaterial = createHeroMaterial({
    color: 0x334cff,
    metalness: 0.68,
    roughness: 0.14,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.4,
  });
  const blueOrb = new THREE.Mesh(new THREE.SphereGeometry(0.34, 40, 40), blueMaterial);
  blueOrb.position.set(-2.28, 0.72, -0.06);
  register(blueOrb, { amp: 0.18, speed: 1.02, spin: 0.1, phase: 5.2, hoverAmount: 1.2 });

  const limeOrbMaterial = createHeroMaterial({
    color: 0xc8ff43,
    metalness: 0.22,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.25,
  });
  const limeOrb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 36, 36), limeOrbMaterial);
  limeOrb.position.set(2.05, 1.7, 0.55);
  register(limeOrb, { amp: 0.2, speed: 1.08, spin: 0.12, phase: 0.9, hoverAmount: 1.22 });

  const miniTorus = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.12, 18, 64), chromeMaterial);
  miniTorus.position.set(2.28, 0.34, 1.35);
  miniTorus.rotation.set(0.8, 0.28, 0.52);
  register(miniTorus, { amp: 0.16, speed: 0.94, spin: 0.17, phase: 2.1, hoverAmount: 1.18 });

  const smallCoral = new THREE.Mesh(new THREE.SphereGeometry(0.18, 28, 28), coralMaterial);
  smallCoral.position.set(0.74, 2.14, 1.25);
  register(smallCoral, { amp: 0.22, speed: 1.15, spin: 0.1, phase: 4.8, hoverAmount: 1.25 });

  const orbitCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.48, 2.06, -0.35),
    new THREE.Vector3(-1.48, 2.4, 0.18),
    new THREE.Vector3(-0.4, 2.16, -0.18),
    new THREE.Vector3(0.7, 2.45, 0.24),
    new THREE.Vector3(1.72, 2.12, -0.1),
    new THREE.Vector3(2.46, 1.54, 0.14),
  ]);
  const orbitTube = new THREE.Mesh(
    new THREE.TubeGeometry(orbitCurve, 96, 0.025, 6, false),
    createHeroMaterial({
      color: 0xb9a7ff,
      metalness: 0.68,
      roughness: 0.16,
      clearcoat: 1,
      envMapIntensity: 1.4,
    })
  );
  register(orbitTube, { amp: 0.08, speed: 0.54, spin: 0.03, phase: 1.2, hoverAmount: 1.02 });

  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(3.42, 0.007, 8, 150),
    new THREE.MeshBasicMaterial({ color: 0xf2eee5, transparent: true, opacity: 0.1, depthWrite: false })
  );
  outerRing.position.set(0, 0, -2.5);
  outerRing.rotation.set(1.12, 0.2, 0.32);
  sculpture.add(outerRing);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.72, 0.006, 8, 140),
    new THREE.MeshBasicMaterial({ color: 0xc8ff43, transparent: true, opacity: 0.12, depthWrite: false })
  );
  innerRing.position.set(0.1, 0.2, -1.8);
  innerRing.rotation.set(0.55, 1.18, 0.18);
  sculpture.add(innerRing);

  const particleCount = 190;
  const particlePositions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i += 1) {
    const angle = i * 2.399963;
    const radius = 2.3 + ((i * 37) % 100) / 100 * 2.8;
    const height = (((i * 53) % 100) / 100 - 0.5) * 4.9;
    particlePositions[i * 3] = Math.cos(angle) * radius;
    particlePositions[i * 3 + 1] = height;
    particlePositions[i * 3 + 2] = Math.sin(angle) * radius - 0.7;
  }
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
  const particleMaterial = new THREE.PointsMaterial({
    color: 0xded8ff,
    size: 0.045,
    map: dotTexture,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const particles = new THREE.Points(particleGeometry, particleMaterial);
  sculpture.add(particles);

  const pointer = new THREE.Vector2(0, 0);
  const raycaster = new THREE.Raycaster();
  const pointerTarget = new THREE.Vector2(0, 0);
  let hoveredMesh = null;
  let inside = false;
  let pointerDirty = false;
  let isDragging = false;
  let dragMoved = 0;
  let dragX = 0;
  let dragY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let dragSpin = 0;
  let dragTilt = 0;
  let pulse = 0;
  let clickSpin = 0;
  let visible = true;
  let paused = false;
  let lastFrame = performance.now();
  let frameId = 0;
  let raycastClock = 0;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function damp(current, target, lambda, dt) {
    return current + (target - current) * (1 - Math.exp(-lambda * dt));
  }

  function setPointerFromEvent(event) {
    const rect = container.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    const y = -((event.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
    pointerTarget.set(clamp(x, -1, 1), clamp(y, -1, 1));
    pointer.set(pointerTarget.x, pointerTarget.y);
    inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
  }

  function handlePointerMove(event) {
    setPointerFromEvent(event);
    pointerDirty = true;

    if (isDragging) {
      const dx = event.clientX - lastPointerX;
      const dy = event.clientY - lastPointerY;
      dragMoved += Math.abs(dx) + Math.abs(dy);
      dragX += dx * 0.006;
      dragY += dy * 0.0035;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
    }
  }

  function handlePointerDown(event) {
    if (event.target.closest && event.target.closest('a, button, input, textarea, select')) return;
    setPointerFromEvent(event);
    isDragging = true;
    dragMoved = 0;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
  }

  function handlePointerUp(event) {
    if (!isDragging) return;
    isDragging = false;
    if (dragMoved < 9 && !(event.target.closest && event.target.closest('a, button, input, textarea, select'))) {
      pulse = 1;
      clickSpin += 0.48;
    }
  }

  function handlePointerLeave() {
    inside = false;
    isDragging = false;
    pointerTarget.set(0, 0);
    pointerDirty = true;
    hoveredMesh = null;
    shapes.forEach((shape) => {
      shape.userData.hovered = false;
    });
    container.classList.remove('is-sculpting');
    canvas.dataset.hovered = 'false';
  }

  container.addEventListener('pointermove', handlePointerMove, { passive: true });
  container.addEventListener('pointerdown', handlePointerDown, { passive: true });
  window.addEventListener('pointerup', handlePointerUp, { passive: true });
  container.addEventListener('pointerleave', handlePointerLeave, { passive: true });

  function resize() {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const aspect = width / Math.max(height, 1);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width < 700 ? Math.min(1.4, maxPixelRatio) : maxPixelRatio));
    renderer.setSize(width, height, false);
    camera.aspect = aspect;
    camera.position.z = 13.5;

    if (aspect < 0.85) {
      sculpture.position.set(0.18, 2.14, 0);
      sculpture.scale.setScalar(0.63);
    } else if (aspect < 1.35) {
      sculpture.position.set(2.55, 0.26, 0);
      sculpture.scale.setScalar(0.82);
    } else {
      sculpture.position.set(3.35, 0.08, 0);
      sculpture.scale.setScalar(1);
    }

    camera.updateProjectionMatrix();
  }

  function performRaycast() {
    if (!inside || isDragging) {
      if (hoveredMesh) {
        hoveredMesh.userData.hovered = false;
        hoveredMesh = null;
        container.classList.remove('is-sculpting');
        canvas.dataset.hovered = 'false';
      }
      return;
    }

    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(hitMeshes, false);
    const next = hits.length ? hits[0].object : null;

    if (next !== hoveredMesh) {
      if (hoveredMesh) hoveredMesh.userData.hovered = false;
      hoveredMesh = next;
      if (hoveredMesh) hoveredMesh.userData.hovered = true;
      container.classList.toggle('is-sculpting', Boolean(hoveredMesh));
      canvas.dataset.hovered = hoveredMesh ? 'true' : 'false';
    }
  }

  function animate(now) {
    frameId = requestAnimationFrame(animate);
    const dt = Math.min((now - lastFrame) / 1000, 0.5);
    lastFrame = now;
    if (!visible || paused) return;

    const motion = reducedMotion ? 0.18 : 1;
    const time = now * 0.001;
    const animationTime = time * motion;
    const hoverStrength = 0.1;

    pointer.set(
      damp(pointer.x, inside ? pointerTarget.x : 0, 4.5, dt),
      damp(pointer.y, inside ? pointerTarget.y : 0, 4.5, dt)
    );

    dragSpin = damp(dragSpin, dragX, isDragging ? 8 : 1.4, dt);
    dragTilt = damp(dragTilt, dragY, isDragging ? 8 : 1.4, dt);
    clickSpin = damp(clickSpin, 0, 2.3, dt);
    pulse = Math.max(0, pulse - dt * 1.15);

    decorationRotate(outerRing, innerRing, particles, animationTime);

    shapes.forEach((shape) => {
      const data = shape.userData;
      const fx = Math.cos(animationTime * data.floatSpeed * 0.72 + data.phase) * data.floatAmp * 0.42;
      const fy = Math.sin(animationTime * data.floatSpeed + data.phase) * data.floatAmp;
      const zDrift = Math.sin(animationTime * data.floatSpeed * 0.6 + data.phase * 1.4) * data.floatAmp * 0.35;

      shape.position.x = data.basePosition.x + fx + pointer.x * 0.075;
      shape.position.y = data.basePosition.y + fy + pointer.y * 0.075;
      shape.position.z = data.basePosition.z + zDrift;

      shape.rotation.x =
        data.baseRotation.x +
        Math.sin(animationTime * data.floatSpeed * 0.55 + data.phase) * 0.1 +
        (data.hovered ? pointer.y * 0.26 : 0);
      shape.rotation.y =
        data.baseRotation.y +
        animationTime * data.spin * (data.hovered ? 2.4 : 1) +
        (data.hovered ? pointer.x * 0.36 : 0) +
        pulse * 0.26;
      shape.rotation.z = data.baseRotation.z + Math.cos(animationTime * data.floatSpeed * 0.64 + data.phase) * 0.06;

      const targetScale =
        data.baseScale * (data.hovered ? data.hoverAmount : 1) * (1 + pulse * 0.075 * (0.5 + Math.sin(data.phase) * 0.5));
      data.currentScale = damp(data.currentScale, targetScale, 11, dt);
      shape.scale.setScalar(data.currentScale);
    });

    sculpture.rotation.y = damp(
      sculpture.rotation.y,
      pointer.x * 0.19 + dragSpin + clickSpin + Math.sin(animationTime * 0.28) * 0.07,
      3.6,
      dt
    );
    sculpture.rotation.x = damp(
      sculpture.rotation.x,
      -pointer.y * 0.11 + dragTilt + Math.cos(animationTime * 0.24) * 0.025,
      3.6,
      dt
    );
    sculpture.rotation.z = damp(sculpture.rotation.z, -pointer.x * 0.025, 3, dt);

    raycaster.params.Points.threshold = 0;
    raycastClock += dt;
    if (pointerDirty || raycastClock > 0.065) {
      raycastClock = 0;
      pointerDirty = false;
      performRaycast();
    }

    renderer.render(scene, camera);
  }

  function decorationRotate(ringA, ringB, particleSystem, time) {
    ringA.rotation.z = 0.32 + time * 0.045;
    ringB.rotation.y = 1.18 - time * 0.055;
    particleSystem.rotation.y = time * 0.025;
    particleSystem.rotation.z = time * 0.012;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      const wasVisible = visible;
      visible = Boolean(entry && entry.isIntersecting && entry.intersectionRatio > 0.08);
      if (visible && !wasVisible) lastFrame = performance.now();
    },
    { threshold: [0, 0.08, 0.25] }
  );
  observer.observe(container);

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  window.addEventListener('resize', resize, { passive: true });

  canvas.dataset.hovered = 'false';
  resize();
  frameId = requestAnimationFrame(animate);

  function dispose() {
    cancelAnimationFrame(frameId);
    observer.disconnect();
    resizeObserver.disconnect();
    window.removeEventListener('resize', resize);
    container.removeEventListener('pointermove', handlePointerMove);
    container.removeEventListener('pointerdown', handlePointerDown);
    window.removeEventListener('pointerup', handlePointerUp);
    container.removeEventListener('pointerleave', handlePointerLeave);
    scene.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) {
        const list = Array.isArray(object.material) ? object.material : [object.material];
        list.forEach((material) => material.dispose());
      }
    });
    if (dotTexture) dotTexture.dispose();
    if (environmentTarget) environmentTarget.dispose();
    renderer.dispose();
  }

  function setPaused(value) {
    paused = Boolean(value);
    lastFrame = performance.now();
  }

  return { resize, setPaused, dispose };
}
