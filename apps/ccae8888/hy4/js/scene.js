import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { works, createArtTexture } from './art.js';

const COLORS = [0xd8ff3e, 0xff715b, 0x9d8bff, 0x6ce8ff, 0xffb43e, 0x74ffb0];
const STORY_WORDS = ["FORM", "FEEL", "FUTURE"];
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const lerp = (start, end, amount) => start + (end - start) * amount;

export function initScene() {
  const canvas = document.getElementById("webgl");
  const heroSection = document.querySelector(".hero");
  const storySection = document.querySelector(".story");
  const gallerySection = document.querySelector(".gallery");
  const contactSection = document.querySelector(".contact");

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (error) {
    return { setReady() {}, scrollToStory() {} };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x07080d, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x07080d, 0.017);
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 14.2);

  const clock = new THREE.Clock();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2(99, 99);
  const mouse = new THREE.Vector2();
  const tempVector = new THREE.Vector3();

  let mobile = window.innerWidth < 900;
  let ready = false;
  let heroFade = 1;
  let storyFade = 0;
  let galleryFade = 0;
  let contactFade = 0;
  let hoveredHero = null;
  let hoveredCard = null;
  let activeStoryStep = -1;
  let shownWorkIndex = -1;
  let infoTimer = null;
  let pinnedWorkIndex = null;
  let lastGalleryProgress = 0;
  let loaderIntro = null;

  scene.add(new THREE.HemisphereLight(0xd9e5ff, 0x151020, 1.25));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(5, 6, 9);
  scene.add(keyLight);
  const limeLight = new THREE.PointLight(0xd8ff3e, 24, 22);
  limeLight.position.set(5, 1, 5);
  scene.add(limeLight);
  const violetLight = new THREE.PointLight(0x9d8bff, 28, 24);
  violetLight.position.set(-5, -3, 4);
  scene.add(violetLight);
  const coralLight = new THREE.PointLight(0xff715b, 18, 18);
  coralLight.position.set(0, 4, -3);
  scene.add(coralLight);

  const starGeometry = new THREE.BufferGeometry();
  const starPositions = [];
  for (let index = 0; index < 450; index += 1) {
    const angle = index * 2.399963;
    const radius = 3 + (index % 47) * 0.29;
    starPositions.push(Math.cos(angle) * radius, Math.sin(angle * 0.73) * 8, -8 + (index % 19) * 0.9);
  }
  starGeometry.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
  const stars = new THREE.Points(
    starGeometry,
    new THREE.PointsMaterial({ color: 0xd9e7ff, size: 0.028, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  scene.add(stars);

  const heroGroup = new THREE.Group();
  const storyGroup = new THREE.Group();
  const galleryGroup = new THREE.Group();
  const contactGroup = new THREE.Group();
  scene.add(heroGroup, storyGroup, galleryGroup, contactGroup);

  function prepareFade(group) {
    group.traverse((object) => {
      const materials = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
      materials.forEach((material) => {
        material.userData.baseOpacity = material.opacity ?? 1;
        material.userData.baseDepthWrite = material.depthWrite;
        material.transparent = true;
      });
    });
    group.visible = false;
  }

  function setFade(group, fade) {
    const value = clamp(fade);
    group.visible = value > 0.008;
    if (!group.visible) return;
    group.traverse((object) => {
      const materials = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
      materials.forEach((material) => {
        material.opacity = material.userData.baseOpacity * value;
        material.depthWrite = value > 0.97 && material.userData.baseDepthWrite;
      });
    });
  }

  /* HERO: interactive floating geometry */
  const heroShapes = [];
  const heroTargets = [];
  const floatingGeometries = [
    () => new THREE.IcosahedronGeometry(0.72, 0),
    () => new THREE.TorusGeometry(0.52, 0.18, 18, 48),
    () => new THREE.OctahedronGeometry(0.68, 0),
    () => new THREE.ConeGeometry(0.48, 1.2, 6),
    () => new THREE.TorusKnotGeometry(0.38, 0.13, 80, 10, 2, 3),
    () => new THREE.DodecahedronGeometry(0.62, 0),
    () => new THREE.CapsuleGeometry(0.28, 0.55, 6, 12),
    () => new THREE.BoxGeometry(0.85, 0.85, 0.85)
  ];

  const heroSpecs = [
    [4.8, 2.7, -0.8, 0.94], [6.7, 0.4, -1.7, 0.72], [3.1, 3.1, -2.6, 0.52],
    [7.4, -2.2, -1.1, 0.74], [5.8, -3.3, 0.6, 0.5], [2.5, -2.6, 0.1, 0.65],
    [8.0, 2.4, -3.0, 0.48], [1.7, 2.5, -2.4, 0.44], [3.4, -0.4, 2.0, 0.38],
    [7.2, 3.5, -2.4, 0.4], [1.1, -3.4, -1.4, 0.35], [6.0, 1.6, 1.2, 0.34],
    [4.2, -3.6, -3.0, 0.36], [8.5, -0.5, -3.5, 0.36], [2.6, 0.4, -3.8, 0.32],
    [5.0, 0.2, 2.8, 0.22]
  ];

  heroSpecs.forEach(([desktopX, desktopY, depth, scale], index) => {
    const color = COLORS[index % COLORS.length];
    const material = new THREE.MeshStandardMaterial({
      color,
      metalness: 0.62,
      roughness: 0.18,
      emissive: color,
      emissiveIntensity: 0.08
    });
    const mesh = new THREE.Mesh(floatingGeometries[index % floatingGeometries.length](), material);
    const wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(mesh.geometry, 18),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    mesh.add(wire);
    mesh.userData = {
      interactive: true,
      baseScale: scale,
      hover: 0,
      impulse: 0,
      desktop: new THREE.Vector3(desktopX, desktopY, depth),
      mobile: new THREE.Vector3(
        (desktopX - 4.6) * 0.37 + (index % 3) * 0.3,
        -3.3 - (desktopY + 3.6) * 0.27,
        depth * 0.42
      ),
      basePosition: new THREE.Vector3(),
      spin: new THREE.Vector3(0.08 + (index % 5) * 0.025, 0.11 + (index % 4) * 0.035, 0.03 + (index % 3) * 0.02),
      phase: index * 0.79,
      colorIndex: index % COLORS.length
    };
    heroShapes.push(mesh);
    heroTargets.push(mesh);
    heroGroup.add(mesh);
  });

  const heroCore = new THREE.Group();
  const coreMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.72, 2),
    new THREE.MeshStandardMaterial({
      color: 0x252640,
      metalness: 0.92,
      roughness: 0.09,
      emissive: 0x242914,
      emissiveIntensity: 0.2,
      transparent: true,
      opacity: 0.88
    })
  );
  const coreWire = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.79, 1),
    new THREE.MeshBasicMaterial({ color: 0xd8ff3e, wireframe: true, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  heroCore.add(coreMesh, coreWire);
  heroCore.userData = { interactive: true, baseScale: 1, hover: 0, impulse: 0, colorIndex: 0, coreMesh };
  heroTargets.push(coreMesh);
  coreMesh.userData.heroCore = heroCore;
  heroGroup.add(heroCore);

  const heroRings = new THREE.Group();
  [2.7, 3.35, 4.15].forEach((radius, index) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.008, 6, 150),
      new THREE.MeshBasicMaterial({
        color: COLORS[index + 2],
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    ring.rotation.set(0.45 + index * 0.42, index * 0.65, index * 0.22);
    ring.userData.radius = radius;
    heroRings.add(ring);
  });
  heroGroup.add(heroRings);

  /* STORY: scroll-reactive iridescent sculpture */
  const storyObject = new THREE.Group();
  const storyGeometry = new THREE.TorusKnotGeometry(2.05, 0.28, 240, 24, 2, 3);
  const storyMesh = new THREE.Mesh(
    storyGeometry,
    new THREE.MeshStandardMaterial({
      color: 0x7773ff,
      metalness: 0.82,
      roughness: 0.12,
      emissive: 0x2b2168,
      emissiveIntensity: 0.32
    })
  );
  const storyWire = new THREE.Mesh(
    new THREE.TorusKnotGeometry(2.12, 0.3, 140, 8, 2, 3),
    new THREE.MeshBasicMaterial({ color: 0x6ce8ff, wireframe: true, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  storyObject.add(storyMesh, storyWire);
  for (let index = 0; index < 3; index += 1) {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(2.65 + index * 0.28, 0.007, 5, 120),
      new THREE.MeshBasicMaterial({ color: COLORS[index], transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    halo.rotation.set(Math.PI / 2 + index * 0.35, index * 0.8, index * 0.2);
    storyObject.add(halo);
  }
  storyGroup.add(storyObject);

  /* GALLERY: vertical 3D helix of original art pieces */
  const helix = new THREE.Group();
  galleryGroup.add(helix);
  const cards = [];
  const galleryTargets = [];
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  const frameGeometry = new RoundedBoxGeometry(1.86, 2.52, 0.07, 3, 0.055);
  const innerGeometry = new RoundedBoxGeometry(1.76, 2.42, 0.08, 3, 0.045);
  const artGeometry = new THREE.PlaneGeometry(1.64, 2.28);
  const helixAngleStep = 0.82;

  works.forEach((work, index) => {
    const card = new THREE.Group();
    const accent = new THREE.Color(work.a);
    const outerFrame = new THREE.Mesh(
      frameGeometry,
      new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.88 })
    );
    const innerFrame = new THREE.Mesh(
      innerGeometry,
      new THREE.MeshStandardMaterial({ color: 0x0b0c13, metalness: 0.8, roughness: 0.3 })
    );
    innerFrame.position.z = -0.018;
    const texture = createArtTexture(index, anisotropy);
    const front = new THREE.Mesh(artGeometry, new THREE.MeshBasicMaterial({ map: texture, side: THREE.FrontSide }));
    front.position.z = 0.042;
    const back = new THREE.Mesh(artGeometry, new THREE.MeshBasicMaterial({ map: texture, side: THREE.FrontSide }));
    back.position.z = -0.043;
    back.rotation.y = Math.PI;
    card.add(outerFrame, innerFrame, front, back);
    front.userData.workIndex = index;
    back.userData.workIndex = index;
    galleryTargets.push(front, back);
    card.userData = { index, hover: 0, impulse: 0, baseScale: 1, phase: index * 0.63 };
    cards.push(card);
    helix.add(card);
  });

  const helixCurvePoints = [];
  const helixLineGeometry = new THREE.BufferGeometry();
  const helixLine = new THREE.Line(
    helixLineGeometry,
    new THREE.LineBasicMaterial({ color: 0xd8ff3e, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  helix.add(helixLine);

  const helixCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 11.5, 8),
    new THREE.MeshBasicMaterial({ color: 0x6ce8ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  helix.add(helixCore);

  /* CONTACT: sculptural companion for the 3D form */
  const contactObject = new THREE.Group();
  const contactMesh = new THREE.Mesh(
    new THREE.TorusKnotGeometry(1.25, 0.25, 180, 20, 3, 5),
    new THREE.MeshStandardMaterial({
      color: 0xb7ff4c,
      metalness: 0.7,
      roughness: 0.18,
      emissive: 0x253800,
      emissiveIntensity: 0.22
    })
  );
  const contactWire = new THREE.Mesh(
    new THREE.TorusKnotGeometry(1.33, 0.27, 100, 6, 3, 5),
    new THREE.MeshBasicMaterial({ color: 0x6ce8ff, wireframe: true, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  contactObject.add(contactMesh, contactWire);
  for (let index = 0; index < 4; index += 1) {
    const satellite = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14 + index * 0.025, 0),
      new THREE.MeshBasicMaterial({ color: COLORS[index], transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending })
    );
    const angle = index * Math.PI * 0.5;
    satellite.position.set(Math.cos(angle) * 2.1, Math.sin(angle) * 1.55, Math.sin(angle * 2) * 0.7);
    satellite.userData.angle = angle;
    contactObject.add(satellite);
  }
  contactGroup.add(contactObject);

  [heroGroup, storyGroup, galleryGroup, contactGroup].forEach(prepareFade);

  function updateLayout() {
    mobile = window.innerWidth < 900;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.fov = mobile ? 48 : 45;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    loaderIntro?.resize();

    heroShapes.forEach((mesh) => {
      const position = mobile ? mesh.userData.mobile : mesh.userData.desktop;
      mesh.userData.basePosition.copy(position);
      mesh.position.copy(position);
      mesh.userData.baseScale = (mobile ? 0.72 : 1) * heroSpecs[heroShapes.indexOf(mesh)][3];
      mesh.scale.setScalar(mesh.userData.baseScale);
    });

    heroCore.position.set(mobile ? 0.6 : 4.65, mobile ? -3.65 : 0.1, mobile ? -1.4 : -0.25);
    heroCore.scale.setScalar(mobile ? 0.72 : 1);
    heroRings.position.copy(heroCore.position);
    heroRings.scale.setScalar(mobile ? 0.6 : 1);

    storyObject.position.set(mobile ? 0.7 : 4.2, mobile ? 0.4 : 0, mobile ? -3.2 : -0.7);
    storyObject.scale.setScalar(mobile ? 0.7 : 1);

    const radius = mobile ? 2.15 : 3.75;
    const verticalStep = mobile ? 0.76 : 0.86;
    const cardScale = mobile ? 0.72 : 1;
    cards.forEach((card, index) => {
      const angle = index * helixAngleStep;
      const height = (index - (cards.length - 1) / 2) * verticalStep;
      card.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
      card.rotation.y = Math.PI / 2 - angle;
      card.userData.baseScale = cardScale;
      card.scale.setScalar(cardScale);
    });

    helixCurvePoints.length = 0;
    for (let index = 0; index <= 160; index += 1) {
      const amount = index / 160;
      const angle = amount * (cards.length - 1) * helixAngleStep;
      const height = (amount * (cards.length - 1) - (cards.length - 1) / 2) * verticalStep;
      helixCurvePoints.push(new THREE.Vector3(Math.cos(angle) * radius * 1.16, height, Math.sin(angle) * radius * 1.16));
    }
    helixLineGeometry.setFromPoints(helixCurvePoints);

    contactObject.position.set(mobile ? 1.5 : 0.7, mobile ? -1.4 : 1.1, mobile ? -4.2 : -2.4);
    contactObject.scale.setScalar(mobile ? 0.68 : 1);
  }

  function sectionMetrics(element) {
    const rect = element.getBoundingClientRect();
    const travel = Math.max(rect.height - window.innerHeight, 1);
    const progress = clamp(-rect.top / travel);
    const enter = clamp((window.innerHeight - rect.top) / (window.innerHeight * 0.72));
    const exit = clamp(rect.bottom / (window.innerHeight * 0.72));
    return { progress, visible: Math.min(enter, exit) };
  }

  function setStoryStep(step) {
    if (step === activeStoryStep) return;
    activeStoryStep = step;
    document.querySelectorAll(".story-chapter").forEach((chapter, index) => {
      chapter.classList.toggle("is-active", index === step);
    });
    document.querySelectorAll("[data-story-step]").forEach((button, index) => {
      button.classList.toggle("is-active", index === step);
    });
    const word = document.getElementById("story-word");
    word.classList.remove("is-changing");
    void word.offsetWidth;
    word.textContent = STORY_WORDS[step];
    word.classList.add("is-changing");
  }

  function setGalleryInfo(index, force = false) {
    if (index === shownWorkIndex && !force) return;
    shownWorkIndex = index;
    const info = document.querySelector(".gallery__info");
    info.classList.add("is-changing");
    window.clearTimeout(infoTimer);
    infoTimer = window.setTimeout(() => {
      document.getElementById("gallery-index").textContent = String(index + 1).padStart(2, "0");
      document.getElementById("gallery-title").textContent = works[index].title;
      document.getElementById("gallery-medium").textContent = works[index].medium;
      info.classList.remove("is-changing");
    }, 170);
  }

  function frontCardIndex() {
    let bestIndex = 0;
    let bestScore = -Infinity;
    helix.updateMatrixWorld(true);
    cards.forEach((card, index) => {
      card.getWorldPosition(tempVector);
      const score = tempVector.z - Math.abs(card.position.y + helix.position.y) * 0.18;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    });
    return bestIndex;
  }

  function raycast(targets) {
    if (!targets.length || pointer.x > 2) return null;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(targets, false);
    return hits.length ? hits[0].object : null;
  }

  function handlePointerMove(event) {
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
    mouse.x = pointer.x;
    mouse.y = pointer.y;
  }

  function handlePointerLeave() {
    pointer.set(99, 99);
    mouse.set(0, 0);
  }

  function handleClick(event) {
    if (!ready || event.target.closest("a, button, input, textarea, label")) return;
    if (heroFade > 0.55) {
      const hit = raycast(heroTargets);
      if (hit) {
        const shape = hit.userData.heroCore || hit;
        shape.userData.impulse = 1;
        shape.userData.colorIndex = (shape.userData.colorIndex + 1) % COLORS.length;
        const responsiveMaterial = shape.userData.coreMesh?.material ?? shape.material;
        if (responsiveMaterial?.emissive) {
          responsiveMaterial.emissive.setHex(COLORS[shape.userData.colorIndex]);
        }
      }
    }
    if (galleryFade > 0.55) {
      const hit = raycast(galleryTargets);
      if (hit) {
        const index = hit.userData.workIndex;
        cards[index].userData.impulse = 1;
        pinnedWorkIndex = index;
        setGalleryInfo(index, true);
      }
    }
  }

  function scrollToStory(step) {
    const travel = storySection.offsetHeight - window.innerHeight;
    const target = storySection.offsetTop + travel * ((step + 0.5) / 3);
    window.scrollTo({ top: target, behavior: "smooth" });
  }

  function animate() {
    requestAnimationFrame(animate);
    if (loaderIntro && !ready) {
      loaderIntro.render(renderer, performance.now());
      return;
    }
    if (!ready) return;
    const delta = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;
    const heroMetrics = sectionMetrics(heroSection);
    const storyMetrics = sectionMetrics(storySection);
    const galleryMetrics = sectionMetrics(gallerySection);
    const contactMetrics = sectionMetrics(contactSection);

    heroFade = Math.pow(heroMetrics.visible, 0.7) * (1 - heroMetrics.progress * 0.15);
    storyFade = Math.pow(storyMetrics.visible, 0.7);
    galleryFade = Math.pow(galleryMetrics.visible, 0.7);
    contactFade = Math.pow(contactMetrics.visible, 0.7);
    setFade(heroGroup, heroFade);
    setFade(storyGroup, storyFade);
    setFade(galleryGroup, galleryFade);
    setFade(contactGroup, contactFade);

    const baseCameraZ = mobile ? 15.8 : 14.2;
    camera.position.x = lerp(camera.position.x, mouse.x * (mobile ? 0.12 : 0.38), 0.045);
    camera.position.y = lerp(camera.position.y, -mouse.y * (mobile ? 0.08 : 0.24), 0.045);
    camera.position.z = lerp(camera.position.z, baseCameraZ, 0.05);
    camera.lookAt(0, 0, 0);
    stars.rotation.y = elapsed * 0.011;
    stars.rotation.z = Math.sin(elapsed * 0.08) * 0.04;

    if (heroFade > 0.5 && ready) {
      const heroHit = raycast(heroTargets);
      hoveredHero = heroHit ? heroHit.userData.heroCore || heroHit : null;
      document.body.style.cursor = heroHit ? "pointer" : "";
    } else {
      hoveredHero = null;
    }

    heroShapes.forEach((mesh) => {
      const data = mesh.userData;
      data.hover = lerp(data.hover, hoveredHero === mesh ? 1 : 0, 0.12);
      data.impulse *= 0.94;
      mesh.rotation.x += data.spin.x * delta * (1 + data.hover * 2.4 + data.impulse * 4);
      mesh.rotation.y += data.spin.y * delta * (1 + data.hover * 2.4 + data.impulse * 4);
      mesh.rotation.z += data.spin.z * delta;
      const floatY = Math.sin(elapsed * 0.65 + data.phase) * 0.24;
      const floatX = Math.cos(elapsed * 0.48 + data.phase) * 0.18;
      mesh.position.x = lerp(mesh.position.x, data.basePosition.x + floatX + mouse.x * data.hover * 0.35, 0.08);
      mesh.position.y = lerp(mesh.position.y, data.basePosition.y + floatY + mouse.y * data.hover * 0.2, 0.08);
      mesh.position.z = lerp(mesh.position.z, data.basePosition.z + Math.sin(elapsed * 0.4 + data.phase) * 0.2 + data.hover * 0.5, 0.08);
      const scale = data.baseScale * (1 + data.hover * 0.28 + data.impulse * 0.22);
      mesh.scale.setScalar(lerp(mesh.scale.x, scale, 0.15));
      mesh.material.emissiveIntensity = lerp(mesh.material.emissiveIntensity, 0.08 + data.hover * 0.65 + data.impulse * 0.7, 0.12);
    });

    heroCore.userData.hover = lerp(heroCore.userData.hover, hoveredHero === heroCore ? 1 : 0, 0.1);
    heroCore.userData.impulse *= 0.94;
    coreMesh.rotation.y += delta * (0.16 + heroCore.userData.impulse * 2);
    coreMesh.rotation.x += delta * 0.07;
    coreWire.rotation.y -= delta * 0.11;
    coreWire.rotation.z += delta * 0.05;
    heroCore.scale.setScalar((mobile ? 0.72 : 1) * (1 + Math.sin(elapsed * 1.1) * 0.025 + heroCore.userData.hover * 0.09 + heroCore.userData.impulse * 0.14));
    heroRings.children.forEach((ring, index) => {
      ring.rotation.z += delta * (0.035 + index * 0.012) * (index % 2 ? -1 : 1);
      ring.rotation.y += delta * 0.018;
    });

    const storyProgress = storyMetrics.progress;
    document.getElementById("story-progress-fill").style.width = `${storyProgress * 100}%`;
    setStoryStep(Math.min(2, Math.floor(storyProgress * 3)));
    storyObject.rotation.y = storyProgress * Math.PI * 1.8 + elapsed * 0.07;
    storyObject.rotation.x = 0.35 + storyProgress * 1.1 + Math.sin(elapsed * 0.4) * 0.08;
    storyObject.rotation.z = Math.sin(storyProgress * Math.PI * 2) * 0.22;
    storyObject.scale.setScalar((mobile ? 0.7 : 1) * (0.92 + Math.sin(storyProgress * Math.PI) * 0.12));
    storyMesh.material.emissiveIntensity = 0.22 + Math.sin(storyProgress * Math.PI * 3) * 0.16;

    const galleryProgress = galleryMetrics.progress;
    helix.rotation.y = -galleryProgress * Math.PI * 2.35 + elapsed * 0.018 + mouse.x * 0.045;
    helix.rotation.z = Math.sin(galleryProgress * Math.PI * 2) * 0.035;
    helix.position.y = (0.5 - galleryProgress) * (mobile ? 1.2 : 1.8);
    helixLine.rotation.y = Math.sin(elapsed * 0.2) * 0.05;
    document.getElementById("gallery-progress-fill").style.width = `${galleryProgress * 100}%`;
    document.getElementById("gallery-percent").textContent = String(Math.round(galleryProgress * 100)).padStart(2, "0");

    if (Math.abs(galleryProgress - lastGalleryProgress) > 0.025) pinnedWorkIndex = null;
    lastGalleryProgress = galleryProgress;

    if (galleryFade > 0.55 && ready) {
      const hit = raycast(galleryTargets);
      hoveredCard = hit ? cards[hit.userData.workIndex] : null;
      if (hit) document.body.style.cursor = "pointer";
      else if (!heroFade || heroFade < 0.5) document.body.style.cursor = "";
    } else {
      hoveredCard = null;
    }

    cards.forEach((card, index) => {
      const data = card.userData;
      data.hover = lerp(data.hover, hoveredCard === card || pinnedWorkIndex === index ? 1 : 0, 0.12);
      data.impulse *= 0.92;
      card.rotation.z = Math.sin(elapsed * 0.55 + data.phase) * 0.025;
      const scale = data.baseScale * (1 + data.hover * 0.14 + data.impulse * 0.12);
      card.scale.setScalar(lerp(card.scale.x, scale, 0.13));
    });

    const currentWork = pinnedWorkIndex ?? (hoveredCard ? hoveredCard.userData.index : frontCardIndex());
    setGalleryInfo(currentWork);

    contactObject.rotation.y = elapsed * 0.12 + contactMetrics.progress * 1.2 + mouse.x * 0.12;
    contactObject.rotation.x = 0.25 + Math.sin(elapsed * 0.35) * 0.12 - mouse.y * 0.08;
    contactMesh.rotation.z += delta * 0.12;
    contactWire.rotation.z -= delta * 0.08;
    contactObject.children.forEach((child) => {
      if (child.userData.angle !== undefined) {
        child.position.y = Math.sin(child.userData.angle + elapsed * 0.7) * 1.55;
        child.rotation.x += delta * 0.7;
        child.rotation.y += delta * 0.5;
      }
    });

    renderer.render(scene, camera);
  }

  updateLayout();
  setStoryStep(0);
  setGalleryInfo(0);
  window.addEventListener("resize", updateLayout);
  window.addEventListener("pointermove", handlePointerMove, { passive: true });
  window.addEventListener("pointerleave", handlePointerLeave);
  window.addEventListener("click", handleClick);
  animate();

  return {
    renderer,
    setReady() { ready = true; },
    setLoader(intro) { loaderIntro = intro; },
    clearLoader(intro) { if (loaderIntro === intro) loaderIntro = null; },
    scrollToStory
  };
}
