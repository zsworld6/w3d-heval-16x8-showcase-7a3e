import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createProjectCanvas, drawProjectArt, makeRoundedPlaneGeometry } from './art.js';

const TAU = Math.PI * 2;

function createDotTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,.8)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function noopController() {
  return {
    resize() {},
    setTargetProgress() {},
    dispose() {},
  };
}

export function initGalleryScene(canvas, container, projects, options = {}) {
  const reducedMotion = Boolean(options.reducedMotion);
  const onActiveChange = options.onActiveChange || (() => {});
  const onCardSelect = options.onCardSelect || (() => {});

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
  renderer.toneMappingExposure = 1.12;

  const gl = renderer.getContext();
  const rendererInfo = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererName = rendererInfo ? String(gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL)) : '';
  const softwareRenderer = /swiftshader|llvmpipe|software/i.test(rendererName);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x08080c, 0.018);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 90);
  camera.position.set(0, 0.12, 10.1);

  const count = projects.length;
  const angleStep = TAU / count;
  const spacing = 0.95;
  const radius = 2.95;
  const maxStep = count - 1;

  const helix = new THREE.Group();
  scene.add(helix);

  const cards = [];
  const allCardMeshes = [];
  const dotTexture = createDotTexture();
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  projects.forEach((project, index) => {
    const card = new THREE.Group();
    const angle = index * angleStep;
    const y = (index - maxStep / 2) * spacing;

    card.position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
    card.rotation.z = Math.sin(index * 1.7) * 0.018;

    const frameGeometry = new RoundedBoxGeometry(2.04, 2.58, 0.16, 2, 0.1);
    const frameMaterial = new THREE.MeshBasicMaterial({
      color: 0x252535,
      toneMapped: false,
    });
    const frame = new THREE.Mesh(frameGeometry, frameMaterial);
    frame.position.z = -0.04;
    card.add(frame);

    const artCanvas = createProjectCanvas(project, index);
    const texture = new THREE.CanvasTexture(artCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = anisotropy;

    const artMaterial = new THREE.MeshBasicMaterial({
      map: texture,
      toneMapped: false,
    });
    const artGeometry = makeRoundedPlaneGeometry(THREE, 1.92, 2.44, 0.085, 8);
    const artPlane = new THREE.Mesh(artGeometry, artMaterial);
    artPlane.position.z = 0.062;
    card.add(artPlane);

    card.userData = {
      index,
      angle,
      baseY: y,
      frameMaterial,
      artMaterial,
      texture,
      canvas: artCanvas,
      currentScale: 1,
      frameBaseColor: new THREE.Color(0x252535),
      frameAccentColor: new THREE.Color(project.accent),
    };

    helix.add(card);
    cards.push(card);
    allCardMeshes.push(frame, artPlane);
  });

  const spinePoints = [];
  const spineSteps = count * 10;
  for (let i = 0; i < spineSteps; i += 1) {
    const t = i / (spineSteps - 1);
    const step = t * maxStep;
    const angle = step * angleStep;
    const y = (step - maxStep / 2) * spacing;
    spinePoints.push(
      new THREE.Vector3(Math.sin(angle) * (radius + 0.3), y, Math.cos(angle) * (radius + 0.3))
    );
  }

  const spineCurve = new THREE.CatmullRomCurve3(spinePoints, false, 'catmullrom', 0.5);
  const spine = new THREE.Mesh(
    new THREE.TubeGeometry(spineCurve, 260, 0.012, 6, false),
    new THREE.MeshBasicMaterial({
      color: 0x8798ff,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
  );
  helix.add(spine);

  if (dotTexture) {
    const spineDotsGeometry = new THREE.BufferGeometry().setFromPoints(
      spineCurve.getPoints(150).filter((_, index) => index % 2 === 0)
    );
    const spineDotsMaterial = new THREE.PointsMaterial({
      color: 0xdcd6ff,
      size: 0.036,
      map: dotTexture,
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const spineDots = new THREE.Points(spineDotsGeometry, spineDotsMaterial);
    helix.add(spineDots);
  }

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0xf2eee5,
    transparent: true,
    opacity: 0.09,
    depthWrite: false,
  });
  [-2.85, 2.85].forEach((ringY) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.48, 0.006, 8, 150), ringMaterial);
    ring.position.y = ringY;
    ring.rotation.x = Math.PI / 2;
    helix.add(ring);
  });

  const ambientCount = 150;
  const ambientPositions = new Float32Array(ambientCount * 3);
  for (let i = 0; i < ambientCount; i += 1) {
    const angle = i * 2.399963;
    const r = 2.5 + (((i * 29) % 100) / 100) * 5.2;
    ambientPositions[i * 3] = Math.cos(angle) * r;
    ambientPositions[i * 3 + 1] = ((((i * 47) % 100) / 100) - 0.5) * 12;
    ambientPositions[i * 3 + 2] = Math.sin(angle) * r - 1.8;
  }
  const ambientGeometry = new THREE.BufferGeometry();
  ambientGeometry.setAttribute('position', new THREE.BufferAttribute(ambientPositions, 3));
  const ambientMaterial = new THREE.PointsMaterial({
    color: 0xcbc7ff,
    size: 0.04,
    map: dotTexture,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const ambientParticles = new THREE.Points(ambientGeometry, ambientMaterial);
  scene.add(ambientParticles);

  const pointer = new THREE.Vector2(0, 0);
  const pointerTarget = new THREE.Vector2(0, 0);
  const raycaster = new THREE.Raycaster();
  const raycasterPointer = new THREE.Vector2();
  let targetProgress = 0;
  let currentProgress = 0;
  let activeIndex = -1;
  let visible = false;
  let lastFrame = performance.now();
  let frameId = 0;
  let offsetY = -0.28;
  let mobile = false;
  let pixelRatioLimit = softwareRenderer ? 0.75 : 1.6;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function damp(current, target, lambda, dt) {
    return current + (target - current) * (1 - Math.exp(-lambda * dt));
  }

  function resize() {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const aspect = width / Math.max(height, 1);
    mobile = width < 760 || aspect < 0.85;

    pixelRatioLimit = softwareRenderer ? 0.75 : mobile ? 1.4 : 1.6;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioLimit));
    renderer.setSize(width, height, false);

    camera.aspect = aspect;
    camera.fov = mobile ? 38 : 36;
    camera.position.z = mobile ? 12.2 : 10.1;
    camera.updateProjectionMatrix();

    helix.position.x = mobile ? 0 : 1.95;
    offsetY = mobile ? -0.58 : -0.28;
  }

  function updateCamera(dt) {
    camera.position.x = damp(camera.position.x, pointer.x * 0.22, 2.5, dt);
    camera.position.y = damp(camera.position.y, 0.12 + pointer.y * 0.15, 2.5, dt);
    camera.lookAt(0, 0, 0);
  }

  function findCardFromHit(object) {
    let node = object;
    while (node && node.userData.index === undefined) node = node.parent;
    return node || null;
  }

  function raycastAt(event, forClick = false) {
    const rect = canvas.getBoundingClientRect();
    raycasterPointer.x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    raycasterPointer.y = -((event.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
    raycaster.setFromCamera(raycasterPointer, camera);
    const hits = raycaster.intersectObjects(allCardMeshes, false);
    const card = hits.length ? findCardFromHit(hits[0].object) : null;
    if (forClick) {
      if (card) onCardSelect(card.userData.index);
      return card;
    }
    const hovering = Boolean(card);
    container.classList.toggle('is-card-hover', hovering);
    canvas.dataset.cardHovered = hovering ? 'true' : 'false';
    return card;
  }

  function handlePointerMove(event) {
    const rect = container.getBoundingClientRect();
    pointerTarget.x = clamp(((event.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1, -1, 1);
    pointerTarget.y = clamp(-((event.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1, -1, 1);

    if (event.target === canvas) {
      raycastAt(event, false);
    } else if (container.classList.contains('is-card-hover')) {
      container.classList.remove('is-card-hover');
      canvas.dataset.cardHovered = 'false';
    }
  }

  function handlePointerLeave() {
    pointerTarget.set(0, 0);
    container.classList.remove('is-card-hover');
    canvas.dataset.cardHovered = 'false';
  }

  function handleClick(event) {
    if (event.target !== canvas) return;
    raycastAt(event, true);
  }

  canvas.addEventListener('click', handleClick);
  container.addEventListener('pointermove', handlePointerMove, { passive: true });
  container.addEventListener('pointerleave', handlePointerLeave, { passive: true });
  canvas.dataset.cardHovered = 'false';

  function setTargetProgress(progress) {
    targetProgress = clamp(progress, 0, 1);
  }

  function animate(now) {
    frameId = requestAnimationFrame(animate);
    const dt = Math.min((now - lastFrame) / 1000, 1);
    lastFrame = now;
    if (!visible) return;

    const time = now * 0.001;
    const motion = reducedMotion ? 0.18 : 1;

    if (activeIndex === -1 || reducedMotion) {
      currentProgress = targetProgress;
    } else {
      currentProgress = damp(currentProgress, targetProgress, 7.2, dt);
    }

    pointer.x = damp(pointer.x, pointerTarget.x, 3.2, dt);
    pointer.y = damp(pointer.y, pointerTarget.y, 3.2, dt);

    const nextActive = Math.round(currentProgress * maxStep);
    if (nextActive !== activeIndex) {
      activeIndex = nextActive;
      onActiveChange(activeIndex);
    }

    helix.rotation.y = -currentProgress * angleStep * maxStep;
    helix.position.y = maxStep / 2 * spacing + offsetY - currentProgress * maxStep * spacing;

    cards.forEach((card) => {
      const data = card.userData;
      const worldAngle = (data.index - currentProgress * maxStep) * angleStep;
      const facing = Math.cos(worldAngle);
      const isActive = data.index === activeIndex;

      card.rotation.y = worldAngle * 0.28 - helix.rotation.y;
      card.rotation.x = Math.sin(worldAngle) * 0.055 + Math.sin(time * 0.6 * motion + data.index) * 0.012;
      card.rotation.z = Math.sin(worldAngle * 0.5) * 0.02;

      const targetScale = (0.9 + Math.max(0, facing) * 0.1) * (isActive ? 1.045 : 1);
      data.currentScale = damp(data.currentScale, targetScale, 7.5, dt);
      card.scale.setScalar(data.currentScale);

      const brightness = 0.58 + Math.max(0, facing) * 0.42;
      data.artMaterial.color.setScalar(brightness);

      const frameShade = 0.64 + Math.max(0, facing) * 0.36;
      data.frameMaterial.color.copy(data.frameBaseColor).multiplyScalar(frameShade);
      if (isActive) data.frameMaterial.color.lerp(data.frameAccentColor, 0.34);
    });

    ambientParticles.rotation.y = time * 0.018 * motion;
    ambientParticles.rotation.z = time * 0.008 * motion;

    updateCamera(dt);
    renderer.render(scene, camera);
  }

  const observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      const wasVisible = visible;
      visible = Boolean(entry && entry.isIntersecting && entry.intersectionRatio > 0.15);
      if (visible && !wasVisible) lastFrame = performance.now();
    },
    { threshold: [0, 0.15, 0.4, 0.75] }
  );
  observer.observe(container);

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  window.addEventListener('resize', resize, { passive: true });

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready
      .then(() => {
        cards.forEach((card) => {
          const data = card.userData;
          drawProjectArt(data.canvas, projects[data.index], data.index);
          data.texture.needsUpdate = true;
        });
      })
      .catch(() => {});
  }

  resize();
  frameId = requestAnimationFrame(animate);

  function dispose() {
    cancelAnimationFrame(frameId);
    observer.disconnect();
    resizeObserver.disconnect();
    window.removeEventListener('resize', resize);
    canvas.removeEventListener('click', handleClick);
    container.removeEventListener('pointermove', handlePointerMove);
    container.removeEventListener('pointerleave', handlePointerLeave);
    scene.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) {
        const list = Array.isArray(object.material) ? object.material : [object.material];
        list.forEach((material) => {
          if (material.map) material.map.dispose();
          material.dispose();
        });
      }
    });
    if (dotTexture) dotTexture.dispose();
    renderer.dispose();
  }

  return { resize, setTargetProgress, dispose };
}
