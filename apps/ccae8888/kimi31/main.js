import * as THREE from "three";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const lerp = (start, end, amount) => start + (end - start) * amount;
const pad = (value) => String(value).padStart(2, "0");

const body = document.body;
const loader = document.getElementById("loader");
const loaderCount = document.getElementById("loader-count");
const loaderProgress = document.getElementById("loader-progress");
const loaderStartedAt = performance.now();
const loaderDuration = reducedMotion ? 120 : 1000;
let loaderComplete = false;

function finishLoader() {
  if (loaderComplete) return;
  loaderComplete = true;
  loaderCount.textContent = "100";
  loaderProgress.style.transform = "scaleX(1)";
  loader.classList.add("is-complete");
  loader.setAttribute("aria-hidden", "true");
  body.classList.remove("is-loading");
  body.classList.add("is-ready");
}

function updateLoader(now) {
  const progress = clamp((now - loaderStartedAt) / loaderDuration);
  const eased = 1 - Math.pow(1 - progress, 3);
  loaderCount.textContent = String(Math.round(eased * 100)).padStart(3, "0");
  loaderProgress.style.transform = `scaleX(${eased})`;
  if (progress < 1) {
    requestAnimationFrame(updateLoader);
  } else {
    finishLoader();
  }
}

requestAnimationFrame(updateLoader);
window.setTimeout(finishLoader, 1800);

const cursor = document.getElementById("cursor");
const cursorTarget = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
const cursorPosition = { ...cursorTarget };
const finePointer = window.matchMedia("(pointer: fine)").matches;

if (finePointer) {
  window.addEventListener("pointermove", (event) => {
    cursorTarget.x = event.clientX;
    cursorTarget.y = event.clientY;
    cursor.classList.add("is-visible");
  });
  document.documentElement.addEventListener("mouseleave", () => cursor.classList.remove("is-visible"));
  document.querySelectorAll("a, button, input, textarea, .form-field").forEach((element) => {
    element.addEventListener("pointerenter", () => cursor.classList.add("is-hovering"));
    element.addEventListener("pointerleave", () => cursor.classList.remove("is-hovering"));
  });
  document.querySelectorAll(".magnetic").forEach((element) => {
    element.addEventListener("pointermove", (event) => {
      const bounds = element.getBoundingClientRect();
      const x = (event.clientX - bounds.left - bounds.width / 2) * 0.12;
      const y = (event.clientY - bounds.top - bounds.height / 2) * 0.12;
      element.style.translate = `${x}px ${y}px`;
    });
    element.addEventListener("pointerleave", () => {
      element.style.translate = "0 0";
    });
  });
}

function createRenderer(canvas, pixelRatio = 1.7) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixelRatio));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  return renderer;
}

function createMatcapTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  const base = context.createRadialGradient(190, 150, 8, 256, 256, 285);
  base.addColorStop(0, "#ffffff");
  base.addColorStop(0.1, "#e9deff");
  base.addColorStop(0.25, "#b9a5ff");
  base.addColorStop(0.43, "#59416f");
  base.addColorStop(0.58, "#17131d");
  base.addColorStop(0.7, "#6d4c94");
  base.addColorStop(0.82, "#e4d5ff");
  base.addColorStop(0.92, "#8d6fb1");
  base.addColorStop(1, "#17131d");
  context.fillStyle = base;
  context.fillRect(0, 0, 512, 512);
  const glow = context.createLinearGradient(0, 80, 512, 430);
  glow.addColorStop(0, "rgba(216,255,98,.7)");
  glow.addColorStop(0.26, "rgba(185,165,255,0)");
  glow.addColorStop(0.62, "rgba(255,96,56,.42)");
  glow.addColorStop(1, "rgba(185,165,255,0)");
  context.globalCompositeOperation = "screen";
  context.fillStyle = glow;
  context.fillRect(0, 0, 512, 512);
  context.globalCompositeOperation = "source-over";
  context.strokeStyle = "rgba(255,255,255,.7)";
  context.lineWidth = 15;
  context.beginPath();
  context.arc(215, 195, 150, 3.5, 5.25);
  context.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createHero() {
  const canvas = document.getElementById("hero-canvas");
  const section = document.getElementById("top");
  const renderer = createRenderer(canvas);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x11110f, 0.026);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 80);
  camera.position.set(0, 0.15, 11);

  const world = new THREE.Group();
  scene.add(world);

  const sculpture = new THREE.Group();
  world.add(sculpture);

  const matcap = createMatcapTexture();
  const knotMaterial = new THREE.MeshMatcapMaterial({
    color: 0xe3d7ff,
    matcap,
  });
  const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(1.63, 0.49, 240, 48, 2, 3), knotMaterial);
  knot.rotation.set(0.52, -0.38, 0.12);
  sculpture.add(knot);

  const innerOrb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.82, 5),
    new THREE.MeshMatcapMaterial({
      color: 0x5d4c73,
      matcap,
    }),
  );
  innerOrb.scale.set(1, 1.25, 0.85);
  sculpture.add(innerOrb);

  const orbitMaterial = new THREE.MeshBasicMaterial({
    color: 0xd8ff62,
    transparent: true,
    opacity: 0.48,
  });
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(2.85, 0.018, 8, 180), orbitMaterial);
  orbit.rotation.set(1.12, 0.22, -0.35);
  world.add(orbit);

  const secondOrbit = new THREE.Mesh(
    new THREE.TorusGeometry(3.22, 0.009, 6, 180),
    new THREE.MeshBasicMaterial({ color: 0xc8c1d4, transparent: true, opacity: 0.2 }),
  );
  secondOrbit.rotation.set(0.5, 1.1, 0.35);
  world.add(secondOrbit);

  const greenMaterial = new THREE.MeshStandardMaterial({
    color: 0xd8ff62,
    metalness: 0.25,
    roughness: 0.2,
  });
  const greenTorus = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.19, 32, 100), greenMaterial);
  greenTorus.position.set(-2.2, 1.65, 0.3);
  greenTorus.rotation.set(0.55, 0.4, -0.3);
  world.add(greenTorus);

  const orangeGeometry = new THREE.IcosahedronGeometry(0.76, 4);
  const orangePositions = orangeGeometry.attributes.position;
  const vertex = new THREE.Vector3();
  for (let index = 0; index < orangePositions.count; index += 1) {
    vertex.fromBufferAttribute(orangePositions, index);
    const distortion = 1 + 0.11 * Math.sin(vertex.x * 4.2 + vertex.y * 2.5) * Math.cos(vertex.z * 3.8);
    vertex.multiplyScalar(distortion);
    orangePositions.setXYZ(index, vertex.x, vertex.y, vertex.z);
  }
  orangeGeometry.computeVertexNormals();
  const orangeOrb = new THREE.Mesh(
    orangeGeometry,
    new THREE.MeshStandardMaterial({
      color: 0xff6038,
      metalness: 0.08,
      roughness: 0.24,
    }),
  );
  orangeOrb.position.set(2.15, 1.6, 0.65);
  world.add(orangeOrb);

  const glassOrb = new THREE.Mesh(
    new THREE.SphereGeometry(0.43, 48, 32),
    new THREE.MeshPhongMaterial({
      color: 0xe6deff,
      shininess: 120,
      specular: 0xffffff,
      transparent: true,
      opacity: 0.72,
    }),
  );
  glassOrb.position.set(-2.05, -1.75, 0.8);
  world.add(glassOrb);

  const capsule = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.22, 0.75, 12, 24),
    new THREE.MeshMatcapMaterial({
      color: 0xece8df,
      matcap,
    }),
  );
  capsule.position.set(2.65, -1.65, 0.1);
  capsule.rotation.z = -0.65;
  world.add(capsule);

  const tinyCube = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.42, 0.42),
    new THREE.MeshStandardMaterial({ color: 0xb9a5ff, metalness: 0.5, roughness: 0.2 }),
  );
  tinyCube.position.set(-2.75, -0.35, -0.5);
  world.add(tinyCube);

  const floaters = [greenTorus, orangeOrb, glassOrb, capsule, tinyCube];
  floaters.forEach((object, index) => {
    object.userData.basePosition = object.position.clone();
    object.userData.offset = index * 1.37;
    object.userData.speed = 0.55 + index * 0.07;
  });

  const particleCount = 420;
  const particlePositions = new Float32Array(particleCount * 3);
  for (let index = 0; index < particleCount; index += 1) {
    particlePositions[index * 3] = (Math.random() - 0.5) * 24;
    particlePositions[index * 3 + 1] = (Math.random() - 0.5) * 14;
    particlePositions[index * 3 + 2] = -Math.random() * 9 + 1;
  }
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
  const particles = new THREE.Points(
    particleGeometry,
    new THREE.PointsMaterial({
      color: 0xbdb5ca,
      size: 0.018,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    }),
  );
  scene.add(particles);

  const grid = new THREE.GridHelper(28, 36, 0x454039, 0x2d2a26);
  grid.position.set(0, -3.65, -1.5);
  grid.material.transparent = true;
  grid.material.opacity = 0.32;
  scene.add(grid);

  scene.add(new THREE.AmbientLight(0xcac1dc, 0.75));
  const keyLight = new THREE.DirectionalLight(0xffffff, 3.2);
  keyLight.position.set(-3, 5, 6);
  scene.add(keyLight);
  const violetLight = new THREE.PointLight(0x8a54ff, 32, 18, 1.6);
  violetLight.position.set(4, 1, 4);
  scene.add(violetLight);
  const acidLight = new THREE.PointLight(0xd8ff62, 24, 16, 1.7);
  acidLight.position.set(-4, -2, 3);
  scene.add(acidLight);

  const pointerTarget = new THREE.Vector2();
  const pointer = new THREE.Vector2();
  const raycaster = new THREE.Raycaster();
  const dragRotation = { x: 0, y: 0 };
  let dragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let pulse = 0;
  let visible = true;

  function updatePointer(event) {
    const bounds = canvas.getBoundingClientRect();
    pointerTarget.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    pointerTarget.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
  }

  canvas.addEventListener("pointermove", (event) => {
    updatePointer(event);
    if (dragging) {
      dragRotation.y += (event.clientX - lastPointerX) * 0.006;
      dragRotation.x += (event.clientY - lastPointerY) * 0.004;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
    }
  });

  canvas.addEventListener("pointerdown", (event) => {
    updatePointer(event);
    pulse = 1;
    raycaster.setFromCamera(pointerTarget, camera);
    const intersections = raycaster.intersectObjects([knot, ...floaters], false);
    if (intersections.length) intersections[0].object.userData.hit = 1;
    if (event.pointerType === "mouse") {
      dragging = true;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    }
  });

  canvas.addEventListener("pointerup", (event) => {
    dragging = false;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointercancel", () => {
    dragging = false;
  });
  canvas.addEventListener("pointerleave", () => {
    if (!dragging) pointerTarget.set(0, 0);
  });

  function resize() {
    const width = section.clientWidth;
    const height = section.clientHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (width <= 700) {
      world.position.set(0.15, -0.65, 0);
      world.scale.setScalar(0.78);
      camera.position.z = 11.8;
    } else {
      world.position.set(width < 1100 ? 2.15 : 2.65, 0.05, 0);
      world.scale.setScalar(width < 1100 ? 0.9 : 1);
      camera.position.z = 11;
    }
  }

  function render(time, delta) {
    if (!visible || document.hidden) return;
    const motionTime = reducedMotion ? 0 : time;
    pointer.lerp(pointerTarget, 0.045);
    camera.position.x = pointer.x * 0.18;
    camera.position.y = 0.15 + pointer.y * 0.12;
    camera.lookAt(0, 0, 0);

    world.rotation.y = lerp(world.rotation.y, pointer.x * 0.11 + dragRotation.y, 0.06);
    world.rotation.x = lerp(world.rotation.x, -pointer.y * 0.065 + dragRotation.x, 0.06);
    knot.rotation.x = 0.52 + motionTime * 0.075;
    knot.rotation.y = -0.38 + motionTime * 0.12;
    knot.rotation.z = 0.12 + Math.sin(motionTime * 0.35) * 0.1;
    innerOrb.rotation.y = -motionTime * 0.16;
    innerOrb.rotation.x = motionTime * 0.09;
    orbit.rotation.z = -0.35 + motionTime * 0.055;
    secondOrbit.rotation.z = 0.35 - motionTime * 0.04;
    particles.rotation.y = motionTime * 0.006;

    pulse = Math.max(0, pulse - delta * 1.5);
    const pulseScale = 1 + Math.sin((1 - pulse) * Math.PI) * pulse * 0.11;
    sculpture.scale.setScalar(pulseScale);

    floaters.forEach((object, index) => {
      const base = object.userData.basePosition;
      const offset = object.userData.offset;
      const speed = object.userData.speed;
      object.position.x = base.x + Math.sin(motionTime * speed + offset) * 0.15 + pointer.x * (index % 2 ? 0.12 : -0.1);
      object.position.y = base.y + Math.cos(motionTime * speed * 0.8 + offset) * 0.19 + pointer.y * 0.08;
      object.rotation.x += reducedMotion ? 0 : delta * (0.12 + index * 0.025);
      object.rotation.y += reducedMotion ? 0 : delta * (0.18 - index * 0.012);
      object.userData.hit = Math.max(0, (object.userData.hit || 0) - delta * 1.8);
      const hitScale = 1 + Math.sin((1 - object.userData.hit) * Math.PI) * object.userData.hit * 0.3;
      object.scale.setScalar(hitScale);
    });

    renderer.render(scene, camera);
  }

  resize();
  return {
    render,
    resize,
    setVisible(value) {
      visible = value;
    },
  };
}

const artworks = [
  { title: "Soft Collision", type: "3D / ART DIRECTION", year: "2026" },
  { title: "Synthetic Bloom", type: "DIGITAL SCULPTURE", year: "2025" },
  { title: "Liquid Memory", type: "MOTION / CGI", year: "2025" },
  { title: "After Nature", type: "FILM / ENVIRONMENT", year: "2024" },
  { title: "Playground 01", type: "INTERACTIVE / WEBGL", year: "2026" },
  { title: "Chromatic Bodies", type: "IDENTITY / 3D", year: "2025" },
  { title: "Lucid Objects", type: "ART DIRECTION", year: "2024" },
  { title: "Otherworldly", type: "IMMERSIVE / CGI", year: "2026" },
];

function randomGenerator(seed) {
  let state = seed * 9301 + 49297;
  return () => {
    state = (state * 233280 + 49297) % 2147483647;
    return state / 2147483647;
  };
}

function radialFill(context, x, y, radius, colors) {
  const gradient = context.createRadialGradient(x - radius * 0.32, y - radius * 0.38, radius * 0.04, x, y, radius);
  colors.forEach((color, index) => gradient.addColorStop(index / (colors.length - 1), color));
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
}

function createArtworkTexture(index) {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 800;
  const context = canvas.getContext("2d");
  const random = randomGenerator(index + 11);
  const palettes = [
    ["#a997ed", "#f2eaff", "#61458e", "#ff653e"],
    ["#15231d", "#d8ff62", "#627f45", "#f0f5d9"],
    ["#ff613b", "#191714", "#f3c8ac", "#a68cff"],
    ["#263d70", "#b8a2ff", "#d8ff62", "#f0e9ff"],
    ["#e9e3d7", "#ff6038", "#7356ca", "#191714"],
    ["#18151c", "#ff5d85", "#a68cff", "#ff703f"],
    ["#d8ff62", "#1d2119", "#f1eee6", "#8c72d9"],
    ["#5e438c", "#e9dfff", "#ff6038", "#b9a5ff"],
  ];
  const palette = palettes[index];
  const background = context.createLinearGradient(0, 0, 640, 800);
  background.addColorStop(0, palette[0]);
  background.addColorStop(1, index % 2 ? palette[0] : palette[2]);
  context.fillStyle = background;
  context.fillRect(0, 0, 640, 800);

  if (index === 0) {
    context.strokeStyle = "rgba(25,18,35,.16)";
    context.lineWidth = 1;
    for (let x = 40; x < 640; x += 50) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, 800);
      context.stroke();
    }
    for (let y = 40; y < 800; y += 50) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(640, y);
      context.stroke();
    }
    radialFill(context, 260, 355, 190, ["#ffffff", "#d9c9ff", "#8a65bd", "#32243f"]);
    radialFill(context, 425, 420, 135, ["#f4eaff", "#b9a5ff", "#604482", "#201929"]);
    radialFill(context, 160, 535, 65, ["#ffd4c5", "#ff6038", "#8c2415"]);
    context.strokeStyle = "rgba(245,240,255,.75)";
    context.lineWidth = 3;
    context.beginPath();
    context.ellipse(320, 400, 255, 85, -0.35, 0, Math.PI * 2);
    context.stroke();
  } else if (index === 1) {
    for (let petal = 0; petal < 12; petal += 1) {
      context.save();
      context.translate(320, 390);
      context.rotate((petal / 12) * Math.PI * 2);
      const gradient = context.createLinearGradient(0, -40, 0, -240);
      gradient.addColorStop(0, "#334b2a");
      gradient.addColorStop(0.55, "#d8ff62");
      gradient.addColorStop(1, "#f2ffce");
      context.fillStyle = gradient;
      context.beginPath();
      context.ellipse(0, -128, 46, 135, 0.25, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    radialFill(context, 320, 390, 100, ["#f8ffdf", "#d8ff62", "#647d38", "#172019"]);
    context.strokeStyle = "rgba(216,255,98,.25)";
    for (let ring = 1; ring < 5; ring += 1) {
      context.beginPath();
      context.arc(320, 390, 150 + ring * 45, 0, Math.PI * 2);
      context.stroke();
    }
  } else if (index === 2) {
    context.lineCap = "round";
    for (let ribbon = 0; ribbon < 7; ribbon += 1) {
      context.strokeStyle = ribbon % 2 ? "#f4c8ad" : "#1b1715";
      context.lineWidth = 38 + ribbon * 3;
      context.beginPath();
      context.moveTo(-40 + ribbon * 105, 100);
      context.bezierCurveTo(160 + ribbon * 30, 230, -30 + ribbon * 110, 420, 100 + ribbon * 90, 680);
      context.stroke();
    }
    radialFill(context, 390, 365, 112, ["#ffffff", "#c8b4ff", "#6d529b", "#22182e"]);
    context.strokeStyle = "#f5e8de";
    context.lineWidth = 2;
    context.strokeRect(55, 90, 530, 600);
  } else if (index === 3) {
    radialFill(context, 440, 240, 105, ["#f5ffdc", "#d8ff62", "#8da345"]);
    const layers = ["#9f88e8", "#7357b0", "#4c3b7b", "#242043"];
    layers.forEach((color, layer) => {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, 450 + layer * 70);
      for (let x = 0; x <= 640; x += 40) {
        const y = 380 + layer * 80 + Math.sin(x * 0.012 + layer * 1.8) * (80 - layer * 10) + random() * 30;
        context.lineTo(x, y);
      }
      context.lineTo(640, 800);
      context.lineTo(0, 800);
      context.closePath();
      context.fill();
    });
    context.fillStyle = "rgba(230,220,255,.7)";
    for (let star = 0; star < 45; star += 1) {
      context.fillRect(random() * 640, random() * 360, 2, 2);
    }
  } else if (index === 4) {
    context.fillStyle = "#d7d0c4";
    for (let y = 110; y < 690; y += 80) {
      for (let x = 45; x < 610; x += 80) {
        if ((x + y) % 160 === 0) context.fillRect(x, y, 78, 78);
      }
    }
    const blocks = [
      [120, 190, 185, "#ff6038"],
      [330, 145, 115, "#7356ca"],
      [365, 430, 170, "#191714"],
      [105, 500, 105, "#d8ff62"],
    ];
    blocks.forEach(([x, y, size, color]) => {
      context.fillStyle = "rgba(20,15,20,.25)";
      context.fillRect(x + 18, y + 20, size, size);
      context.fillStyle = color;
      context.fillRect(x, y, size, size);
      context.strokeStyle = "rgba(255,255,255,.5)";
      context.strokeRect(x + 12, y + 12, size - 24, size - 24);
    });
    radialFill(context, 290, 380, 80, ["#ffffff", "#ffbb9f", "#ff6038", "#802311"]);
  } else if (index === 5) {
    context.lineCap = "round";
    const colors = ["#ff5d85", "#a68cff", "#ff703f", "#eee5ff"];
    colors.forEach((color, line) => {
      context.strokeStyle = color;
      context.lineWidth = 65 - line * 8;
      context.beginPath();
      context.moveTo(-70, 230 + line * 85);
      context.bezierCurveTo(170, 20 + line * 120, 330, 720 - line * 80, 710, 290 + line * 45);
      context.stroke();
    });
    radialFill(context, 330, 385, 88, ["#ffffff", "#d8caff", "#8c6fc2", "#211729"]);
    context.strokeStyle = "rgba(255,255,255,.4)";
    context.lineWidth = 1;
    context.beginPath();
    context.ellipse(320, 390, 260, 135, 0.55, 0, Math.PI * 2);
    context.stroke();
  } else if (index === 6) {
    context.strokeStyle = "rgba(25,30,20,.25)";
    context.lineWidth = 1;
    for (let line = 0; line < 12; line += 1) {
      context.beginPath();
      context.moveTo(320, 350);
      context.lineTo(line * 70 - 100, 760);
      context.stroke();
    }
    for (let line = 0; line < 9; line += 1) {
      const y = 390 + line * line * 5;
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(640, y);
      context.stroke();
    }
    context.lineWidth = 65;
    context.strokeStyle = "#171a14";
    context.beginPath();
    context.ellipse(315, 360, 175, 115, -0.3, 0, Math.PI * 2);
    context.stroke();
    context.lineWidth = 3;
    context.strokeStyle = "#f1eee6";
    context.beginPath();
    context.ellipse(315, 350, 177, 115, -0.3, Math.PI, Math.PI * 1.85);
    context.stroke();
    radialFill(context, 450, 210, 62, ["#ffffff", "#b9a5ff", "#49346f"]);
    radialFill(context, 160, 520, 42, ["#ffccbc", "#ff6038", "#7e2112"]);
  } else {
    const portal = context.createLinearGradient(170, 150, 470, 620);
    portal.addColorStop(0, "#f3eaff");
    portal.addColorStop(0.45, "#b9a5ff");
    portal.addColorStop(1, "#ff6038");
    context.fillStyle = portal;
    context.beginPath();
    context.moveTo(150, 650);
    context.lineTo(150, 330);
    context.arc(320, 330, 170, Math.PI, 0);
    context.lineTo(490, 650);
    context.closePath();
    context.fill();
    context.fillStyle = "#24172f";
    context.beginPath();
    context.moveTo(210, 650);
    context.lineTo(210, 355);
    context.arc(320, 355, 110, Math.PI, 0);
    context.lineTo(430, 650);
    context.closePath();
    context.fill();
    radialFill(context, 320, 460, 76, ["#ffffff", "#d8ff62", "#7c9447", "#243117"]);
    for (let orb = 0; orb < 9; orb += 1) {
      radialFill(context, 70 + random() * 500, 120 + random() * 540, 7 + random() * 17, ["#fff", "#ff9c7e", "#ff6038"]);
    }
  }

  context.globalCompositeOperation = "source-over";
  context.fillStyle = "rgba(255,255,255,.035)";
  for (let grain = 0; grain < 1400; grain += 1) {
    context.fillRect(random() * 640, random() * 800, 1.5, 1.5);
  }
  context.strokeStyle = "rgba(255,255,255,.55)";
  context.lineWidth = 1;
  context.strokeRect(18, 18, 604, 764);
  context.fillStyle = index === 0 || index === 3 || index === 4 || index === 6 ? "#17151a" : "#f3efe7";
  context.font = "14px monospace";
  context.fillText(`NORB® / ARTIFACT ${pad(index + 1)}`, 35, 48);
  context.textAlign = "right";
  context.fillText(artworks[index].year, 605, 48);
  context.textAlign = "left";
  context.font = "bold 25px Arial";
  context.fillText(artworks[index].title.toUpperCase(), 35, 744);
  context.font = "12px monospace";
  context.fillText(artworks[index].type, 35, 768);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createGallery() {
  const canvas = document.getElementById("gallery-canvas");
  const section = document.getElementById("work");
  const renderer = createRenderer(canvas, 1.55);
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x11110f, 13, 24);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
  camera.position.set(0, 0, 12.5);
  const root = new THREE.Group();
  scene.add(root);
  const cards = [];
  const radius = 3.55;
  const verticalSpacing = 1.58;
  let position = 0;
  let targetPosition = 0;
  let activeIndex = -1;
  let visible = false;
  let mobile = false;

  artworks.forEach((artwork, index) => {
    const group = new THREE.Group();
    const backingMaterial = new THREE.MeshBasicMaterial({
      color: 0xd9d4cb,
      transparent: true,
      side: THREE.DoubleSide,
    });
    const backing = new THREE.Mesh(new THREE.BoxGeometry(2.76, 3.43, 0.07), backingMaterial);
    backing.position.z = -0.055;
    group.add(backing);

    const material = new THREE.MeshBasicMaterial({
      map: createArtworkTexture(index),
      transparent: true,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const card = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 3.32), material);
    group.add(card);

    const edgeMaterial = new THREE.LineBasicMaterial({ color: 0xf4f0e8, transparent: true, opacity: 0.65 });
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2.77, 3.44, 0.08)), edgeMaterial);
    edges.position.z = -0.05;
    group.add(edges);
    root.add(group);
    cards.push({ group, material, backingMaterial, edgeMaterial });
  });

  const helixPointCount = 360;
  const helixPositions = new Float32Array(helixPointCount * 3);
  const helixGeometry = new THREE.BufferGeometry();
  helixGeometry.setAttribute("position", new THREE.BufferAttribute(helixPositions, 3));
  const helix = new THREE.Line(
    helixGeometry,
    new THREE.LineBasicMaterial({ color: 0x9a87c7, transparent: true, opacity: 0.28 }),
  );
  root.add(helix);

  const starCount = 260;
  const starPositions = new Float32Array(starCount * 3);
  for (let index = 0; index < starCount; index += 1) {
    starPositions[index * 3] = (Math.random() - 0.5) * 21;
    starPositions[index * 3 + 1] = (Math.random() - 0.5) * 16;
    starPositions[index * 3 + 2] = (Math.random() - 0.5) * 12 - 2;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  const stars = new THREE.Points(
    starGeometry,
    new THREE.PointsMaterial({ color: 0xb9a5ff, size: 0.022, transparent: true, opacity: 0.45 }),
  );
  scene.add(stars);

  const title = document.getElementById("gallery-title");
  const type = document.getElementById("gallery-type");
  const year = document.getElementById("gallery-year");
  const count = document.getElementById("gallery-count");
  const indexLabel = document.getElementById("gallery-index");
  const dotsContainer = document.getElementById("gallery-dots");

  artworks.forEach((artwork, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "gallery-dot";
    button.setAttribute("aria-label", `View ${artwork.title}`);
    button.addEventListener("click", () => scrollToArtwork(index));
    dotsContainer.appendChild(button);
  });
  const dots = [...dotsContainer.children];

  function updateCaption(index) {
    if (index === activeIndex) return;
    activeIndex = index;
    const artwork = artworks[index];
    title.textContent = artwork.title;
    type.textContent = artwork.type;
    year.textContent = artwork.year;
    count.textContent = `${pad(index + 1)} — ${pad(artworks.length)}`;
    indexLabel.textContent = pad(index + 1);
    dots.forEach((dot, dotIndex) => {
      dot.classList.toggle("is-active", dotIndex === index);
      dot.setAttribute("aria-current", dotIndex === index ? "true" : "false");
    });
  }

  function scrollToArtwork(index) {
    const scrollArea = document.getElementById("work-scroll");
    const available = scrollArea.offsetHeight - window.innerHeight;
    const top = scrollArea.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({
      top: top + (index / (artworks.length - 1)) * available,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }

  document.getElementById("gallery-prev").addEventListener("click", () => {
    scrollToArtwork(clamp(Math.round(targetPosition) - 1, 0, artworks.length - 1));
  });
  document.getElementById("gallery-next").addEventListener("click", () => {
    scrollToArtwork(clamp(Math.round(targetPosition) + 1, 0, artworks.length - 1));
  });

  function resize() {
    const width = section.clientWidth;
    const height = window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    mobile = width <= 700;
    if (mobile) {
      root.position.set(0, -0.35, 0);
      root.scale.setScalar(0.8);
      camera.position.z = 13.2;
    } else {
      root.position.set(width < 1100 ? 2.25 : 2.65, 0, 0);
      root.scale.setScalar(width < 1100 ? 0.9 : 1);
      camera.position.z = 12.5;
    }
  }

  function render(time, delta, progress) {
    targetPosition = progress * (artworks.length - 1);
    if (!visible || document.hidden) return;
    position = reducedMotion ? targetPosition : lerp(position, targetPosition, 1 - Math.pow(0.001, delta));
    updateCaption(clamp(Math.round(position), 0, artworks.length - 1));

    cards.forEach((card, index) => {
      const relative = index - position;
      const angle = relative * 0.84;
      const sine = Math.sin(angle);
      const cosine = Math.cos(angle);
      card.group.position.set(sine * radius, relative * verticalSpacing, cosine * radius);
      card.group.rotation.y = angle;
      card.group.rotation.z = reducedMotion ? 0 : Math.sin(time * 0.45 + index) * 0.012;
      const closeness = clamp(1 - Math.abs(relative) * 0.16, 0.78, 1);
      card.group.scale.setScalar(closeness);
      const fade = clamp(0.22 + (cosine + 1) * 0.39, 0.18, 1);
      card.material.opacity = fade;
      card.backingMaterial.opacity = fade;
      card.edgeMaterial.opacity = fade * 0.62;
    });

    for (let index = 0; index < helixPointCount; index += 1) {
      const relative = -2.5 + (index / (helixPointCount - 1)) * (artworks.length + 4);
      const angle = relative * 0.84;
      helixPositions[index * 3] = Math.sin(angle) * radius;
      helixPositions[index * 3 + 1] = relative * verticalSpacing;
      helixPositions[index * 3 + 2] = Math.cos(angle) * radius;
    }
    helixGeometry.attributes.position.needsUpdate = true;
    stars.rotation.y = reducedMotion ? 0 : time * 0.008;
    renderer.render(scene, camera);
  }

  resize();
  updateCaption(0);
  return {
    render,
    resize,
    setVisible(value) {
      visible = value;
    },
  };
}

let hero;
let gallery;

try {
  hero = createHero();
} catch (error) {
  console.warn("The interactive hero could not be initialized.", error);
}

try {
  gallery = createGallery();
} catch (error) {
  console.warn("The 3D gallery could not be initialized.", error);
}

const storySection = document.getElementById("story-scroll");
const storyStage = document.getElementById("story-stage");
const storyChapters = [...document.querySelectorAll(".story-chapter")];
const storyProgressBar = document.getElementById("story-progress");
const storyCounter = document.getElementById("story-counter");
const storyWatermark = document.getElementById("story-watermark");
const storyOrbit = document.getElementById("story-orbit");
const workSection = document.getElementById("work-scroll");
const storyColors = [
  [241, 239, 232],
  [255, 96, 56],
  [185, 165, 255],
];
let storyPhase = 0;
let targetStoryPhase = 0;
let workProgress = 0;
let activeStoryChapter = -1;

function sectionProgress(section) {
  const bounds = section.getBoundingClientRect();
  const distance = section.offsetHeight - window.innerHeight;
  return clamp(-bounds.top / Math.max(distance, 1));
}

function updateScrollTargets() {
  targetStoryPhase = sectionProgress(storySection) * 2;
  workProgress = sectionProgress(workSection);
}

function updateStory(delta) {
  storyPhase = reducedMotion ? targetStoryPhase : lerp(storyPhase, targetStoryPhase, 1 - Math.pow(0.0005, delta));
  const lower = Math.min(Math.floor(storyPhase), 1);
  const blend = clamp(storyPhase - lower);
  const color = storyColors[lower].map((channel, index) => Math.round(lerp(channel, storyColors[lower + 1][index], blend)));
  storyStage.style.backgroundColor = `rgb(${color.join(",")})`;
  storyProgressBar.style.transform = `scaleX(${storyPhase / 2})`;
  storyOrbit.style.transform = `rotate(${storyPhase * 38}deg) rotateX(${storyPhase * 9}deg)`;

  storyChapters.forEach((chapter, index) => {
    const distance = index - storyPhase;
    const opacity = clamp(1 - Math.abs(distance));
    chapter.style.opacity = opacity;
    chapter.style.transform = `translate3d(0, ${distance * 70}px, 0)`;
  });

  const nearest = clamp(Math.round(storyPhase), 0, 2);
  if (nearest !== activeStoryChapter) {
    activeStoryChapter = nearest;
    storyChapters.forEach((chapter, index) => chapter.classList.toggle("is-active", index === nearest));
    storyCounter.textContent = `${pad(nearest + 1)} / 03`;
    storyWatermark.textContent = storyChapters[nearest].dataset.word;
  }
}

const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.target.id === "top") hero?.setVisible(entry.isIntersecting);
      if (entry.target.id === "work") gallery?.setVisible(entry.isIntersecting);
    });
  },
  { rootMargin: "100px" },
);
observer.observe(document.getElementById("top"));
observer.observe(document.getElementById("work"));

let scrollDirty = true;
window.addEventListener("scroll", () => {
  scrollDirty = true;
}, { passive: true });
window.addEventListener("resize", () => {
  hero?.resize();
  gallery?.resize();
  scrollDirty = true;
});

const form = document.getElementById("contact-form");
const formStatus = document.getElementById("form-status");
const submitButton = form.querySelector(".submit-button");
const submitLabel = submitButton.querySelector("span");

if (finePointer) {
  form.addEventListener("pointermove", (event) => {
    if (window.innerWidth <= 700) return;
    const bounds = form.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;
    form.style.setProperty("--form-rx", `${(0.5 - y) * 5}deg`);
    form.style.setProperty("--form-ry", `${(x - 0.5) * 6}deg`);
  });
  form.addEventListener("pointerleave", () => {
    form.style.setProperty("--form-rx", "1.5deg");
    form.style.setProperty("--form-ry", "-3deg");
  });
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  form.reset();
  formStatus.textContent = "TRANSMISSION RECEIVED — WE’LL BE IN TOUCH WITHIN 48 HOURS.";
  submitLabel.textContent = "Orbiting successfully";
  submitButton.disabled = true;
  window.setTimeout(() => {
    submitLabel.textContent = "Send it into orbit";
    submitButton.disabled = false;
  }, 4000);
});

let previousTime = performance.now();

function animate(now) {
  const delta = Math.min((now - previousTime) / 1000, 0.2) || 0.016;
  previousTime = now;
  const time = now / 1000;
  if (scrollDirty) {
    updateScrollTargets();
    scrollDirty = false;
  }
  updateStory(delta);
  if (now - loaderStartedAt > 180) {
    hero?.render(time, delta);
  }
  gallery?.render(time, delta, workProgress);
  if (finePointer) {
    cursorPosition.x = lerp(cursorPosition.x, cursorTarget.x, 0.18);
    cursorPosition.y = lerp(cursorPosition.y, cursorTarget.y, 0.18);
    cursor.style.left = `${cursorPosition.x}px`;
    cursor.style.top = `${cursorPosition.y}px`;
  }
  requestAnimationFrame(animate);
}

updateScrollTargets();
requestAnimationFrame(animate);
