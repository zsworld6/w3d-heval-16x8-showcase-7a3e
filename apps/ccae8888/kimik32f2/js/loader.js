import * as THREE from "three";

function makeFaceTexture(letter, background, foreground, tag) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = foreground;
  ctx.globalAlpha = 0.2;
  ctx.lineWidth = 2;
  for (let i = 64; i < 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.strokeRect(24, 24, 464, 464);

  ctx.fillStyle = foreground;
  ctx.font = '700 330px "Norb Sans", Arial, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(letter, 256, 270);

  ctx.font = '18px "Norb Mono", monospace';
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("NORB® STUDIO", 46, 70);
  ctx.textAlign = "right";
  ctx.fillText(tag, 466, 462);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeWordTexture(text, color = "#f4f0e8") {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 512, 96);
  ctx.fillStyle = color;
  ctx.font = '700 44px "Norb Sans", Arial, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 50);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function startLoader({ onReveal, onComplete } = {}) {
  const loader = document.getElementById("loader");
  const canvas = document.getElementById("loader-canvas");
  const percentEl = document.getElementById("loader-percent");
  const barEl = document.getElementById("loader-bar");
  const labelEl = document.getElementById("loader-label");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const exitDelay = reducedMotion ? 120 : Math.max(120, 1400 - performance.now());
  const completeDelay = reducedMotion ? 280 : Math.max(exitDelay + 120, 2050 - performance.now());
  const progressDuration = reducedMotion ? 180 : exitDelay;
  const startTime = performance.now();
  const disposables = [];
  let renderer = null;
  let isSoftware = false;
  let frameId = 0;
  let disposed = false;
  let revealed = false;
  let lastLabel = "";

  const labels = [
    [0.34, "Polishing polygons"],
    [0.66, "Mixing impossible colors"],
    [0.9, "Bending spacetime"],
    [1.01, "Welcome to Norb"]
  ];

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: "high-performance"
    });
    const gl = renderer.getContext();
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const gpuName = debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)) : "";
    isSoftware = /swiftshader|llvmpipe|software|basic render/i.test(gpuName);
    renderer.setPixelRatio(isSoftware ? 0.8 : Math.min(window.devicePixelRatio || 1, 1.6));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    document.body.classList.add("loader-webgl");

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(0, 0, 10.6);

    scene.add(new THREE.AmbientLight(0xffffff, 1.55));
    const keyLight = new THREE.DirectionalLight(0xffffff, 3.8);
    keyLight.position.set(4, 6, 7);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0xff6038, 34, 22, 2);
    rimLight.position.set(-5, 2, 5);
    scene.add(rimLight);
    const violetLight = new THREE.PointLight(0x9678ff, 30, 22, 2);
    violetLight.position.set(5, -3, 3);
    scene.add(violetLight);

    const root = new THREE.Group();
    scene.add(root);

    const faceSpecs = [
      ["O", "#ff6038", "#110e18", "FACE / 02"],
      ["B", "#171421", "#d8ff52", "FACE / 04"],
      ["S", "#d8ff52", "#110e18", "FACE / 05"],
      ["T", "#7b5cff", "#ffffff", "FACE / 06"],
      ["N", "#f4f0e8", "#111018", "FACE / 01"],
      ["R", "#ff7a52", "#111018", "FACE / 03"]
    ];
    const faceMaterials = faceSpecs.map(([letter, bg, fg, tag]) => {
      const texture = makeFaceTexture(letter, bg, fg, tag);
      disposables.push(texture);
      const material = isSoftware
        ? new THREE.MeshBasicMaterial({ map: texture })
        : new THREE.MeshStandardMaterial({ map: texture, roughness: 0.25, metalness: 0.2 });
      disposables.push(material);
      return material;
    });

    const cubeGeometry = new THREE.BoxGeometry(1.76, 1.76, 1.76);
    disposables.push(cubeGeometry);
    const cube = new THREE.Mesh(cubeGeometry, faceMaterials);
    root.add(cube);

    const edgeGeometry = new THREE.EdgesGeometry(cubeGeometry);
    const edgeMaterial = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 });
    disposables.push(edgeGeometry, edgeMaterial);
    cube.add(new THREE.LineSegments(edgeGeometry, edgeMaterial));

    const textTextureA = makeWordTexture("NORB STUDIO", "#f4f0e8");
    const textTextureB = makeWordTexture("NORB STUDIO", "#d8ff52");
    disposables.push(textTextureA, textTextureB);
    const wordGeometry = new THREE.PlaneGeometry(1.16, 0.22);
    disposables.push(wordGeometry);
    const belt = new THREE.Group();
    belt.rotation.z = -0.17;
    root.add(belt);
    for (let i = 0; i < 18; i += 1) {
      const angle = (i / 18) * Math.PI * 2;
      const material = new THREE.MeshBasicMaterial({
        map: i % 5 === 0 ? textTextureB : textTextureA,
        transparent: true,
        opacity: i % 5 === 0 ? 1 : 0.86,
        depthWrite: false
      });
      disposables.push(material);
      const plane = new THREE.Mesh(wordGeometry, material);
      plane.position.set(Math.sin(angle) * 2.82, Math.sin(angle * 3) * 0.06, Math.cos(angle) * 2.82);
      plane.rotation.y = angle;
      belt.add(plane);
    }

    const ringMaterials = [0xff6038, 0x9678ff, 0xd8ff52].map(
      (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.58 })
    );
    ringMaterials.forEach((material) => disposables.push(material));
    const rings = ringMaterials.map((material, index) => {
      const geometry = new THREE.TorusGeometry(2.65 + index * 0.22, 0.011, 8, 140);
      disposables.push(geometry);
      const ring = new THREE.Mesh(geometry, material);
      ring.rotation.set(1.1 + index * 0.42, index * 0.7, index * 0.3);
      root.add(ring);
      return ring;
    });

    const particleCount = 220;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 3.5 + Math.random() * 5.5;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 9;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 8;
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particleMaterial = new THREE.PointsMaterial({
      color: 0xd8ff52,
      size: 0.035,
      transparent: true,
      opacity: 0.7
    });
    disposables.push(particleGeometry, particleMaterial);
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    const resize = () => {
      if (!renderer || disposed) return;
      const width = window.innerWidth;
      const height = window.innerHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(height, 1);
      camera.position.z = width < 640 ? 11.4 : 10.6;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);
    disposables.push({ dispose: () => window.removeEventListener("resize", resize) });

    let lastDrawWall = -100;
    const render = () => {
      if (disposed || revealed) return;
      const wallNow = performance.now();
      frameId = requestAnimationFrame(render);
      if (isSoftware && wallNow - lastDrawWall < 32) return;
      lastDrawWall = wallNow;
      const elapsed = (wallNow - startTime) / 1000;
      const t = reducedMotion ? elapsed * 0.3 : elapsed;
      cube.rotation.x = -0.38 + t * 1.22;
      cube.rotation.y = 0.58 + t * 1.65;
      cube.rotation.z = Math.sin(t * 1.3) * 0.16;
      root.rotation.z = Math.sin(t * 0.8) * 0.07;
      belt.rotation.y = -t * 1.15;
      belt.rotation.x = Math.sin(t * 0.7) * 0.12;
      rings.forEach((ring, index) => {
        ring.rotation.z += 0.006 + index * 0.002;
        ring.rotation.y += 0.003 * (index % 2 ? -1 : 1);
      });
      particles.rotation.y = t * 0.08;
      renderer.render(scene, camera);
    };
    frameId = requestAnimationFrame(render);
  } catch (error) {
    document.body.classList.remove("loader-webgl");
    console.warn("Loader 3D fallback active:", error);
  }

  const updateProgress = (now) => {
    if (revealed) return;
    const raw = Math.min(1, (now - startTime) / progressDuration);
    const eased = 1 - Math.pow(1 - raw, 2.1);
    const percent = Math.min(100, Math.floor(eased * 100));
    const percentText = String(percent).padStart(2, "0");
    if (percentEl.textContent !== percentText) percentEl.textContent = percentText;
    barEl.style.transform = `scaleX(${eased.toFixed(4)})`;
    const current = labels.find(([limit]) => raw < limit)?.[1] || labels[labels.length - 1][1];
    if (current !== lastLabel) {
      labelEl.textContent = current;
      lastLabel = current;
    }
    if (raw < 1) requestAnimationFrame(updateProgress);
  };
  requestAnimationFrame(updateProgress);

  const cleanupScene = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frameId);
    disposables.forEach((item) => item.dispose?.());
    if (renderer) {
      renderer.dispose();
    }
  };

  const reveal = () => {
    if (revealed) return;
    revealed = true;
    percentEl.textContent = "100";
    barEl.style.transform = "scaleX(1)";
    cancelAnimationFrame(frameId);
    document.body.classList.add("is-loaded");
    loader.classList.add("is-leaving");
    onReveal?.();
  };

  const complete = () => {
    reveal();
    loader.classList.add("is-complete");
    loader.setAttribute("aria-hidden", "true");
    document.body.classList.add("hero-settled");
    window.setTimeout(cleanupScene, 1250);
    onComplete?.();
  };

  window.setTimeout(reveal, exitDelay);
  window.setTimeout(complete, completeDelay);
}
