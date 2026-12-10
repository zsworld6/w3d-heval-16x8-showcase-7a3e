import * as THREE from 'three';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const lerp = (a, b, amount) => a + (b - a) * amount;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(pointer: fine)').matches;

function runLoader() {
  const loader = document.getElementById('loader');
  const percentage = document.getElementById('loaderPct');
  const faces = [...document.querySelectorAll('.cube-face span')];
  const letters = 'NORBSTUDIO';
  const duration = 1550;
  const startedAt = performance.now();
  let lastLetterAt = 0;
  let letterOffset = 0;

  const update = () => {
    const now = performance.now();
    const progress = clamp((now - startedAt) / duration, 0, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    percentage.textContent = String(Math.round(eased * 100)).padStart(3, '0');
    if (now - lastLetterAt > 130) {
      letterOffset = (letterOffset + 1) % letters.length;
      faces.forEach((face, index) => {
        face.textContent = letters[(letterOffset + index) % letters.length];
      });
      lastLetterAt = now;
    }
  };

  const ticker = window.setInterval(update, 90);
  update();
  window.setTimeout(() => {
    window.clearInterval(ticker);
    percentage.textContent = '100';
    document.body.classList.remove('is-loading');
    document.body.classList.add('is-loaded');
    loader.classList.add('is-done');
    window.setTimeout(() => loader.remove(), 900);
  }, duration + 100);
}

function createHeroScene() {
  const canvas = document.getElementById('webgl');
  if (!canvas) return;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: true,
      powerPreference: 'high-performance'
    });
  } catch (error) {
    console.warn('WebGL is unavailable in this browser.', error);
    canvas.remove();
    return;
  }

  const getRenderScale = () => window.innerWidth < 761 ? 0.76 : 0.56;
  let renderScale = getRenderScale();
  renderer.setPixelRatio(1);
  renderer.setSize(Math.round(window.innerWidth * renderScale), Math.round(window.innerHeight * renderScale), false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x07070b, 0.027);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 8.5);

  const heroGroup = new THREE.Group();
  scene.add(heroGroup);

  const sculpture = new THREE.Group();
  heroGroup.add(sculpture);

  const crystalGeometry = new THREE.IcosahedronGeometry(1.34, 1);
  const crystalPositions = crystalGeometry.attributes.position;
  const vertex = new THREE.Vector3();
  for (let index = 0; index < crystalPositions.count; index += 1) {
    vertex.fromBufferAttribute(crystalPositions, index);
    const distortion = 1 + Math.sin(vertex.x * 3.7 + vertex.y * 2.9) * Math.cos(vertex.z * 4.1) * 0.075;
    vertex.multiplyScalar(distortion);
    crystalPositions.setXYZ(index, vertex.x, vertex.y, vertex.z);
  }
  crystalGeometry.computeVertexNormals();

  const crystalMaterial = new THREE.ShaderMaterial({
    uniforms: {
      colorA: { value: new THREE.Color(0x0a0910) },
      colorB: { value: new THREE.Color(0x6f55e8) },
      colorC: { value: new THREE.Color(0xd7ff5e) },
      time: { value: 0 }
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDirection;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vViewDirection = normalize(cameraPosition - worldPosition.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 colorA;
      uniform vec3 colorB;
      uniform vec3 colorC;
      uniform float time;
      varying vec3 vNormal;
      varying vec3 vViewDirection;
      void main() {
        float facing = abs(dot(normalize(vNormal), normalize(vViewDirection)));
        float rim = pow(1.0 - facing, 2.15);
        float band = smoothstep(-0.65, 0.9, vNormal.y * 0.75 + vNormal.x * 0.35);
        vec3 base = mix(colorA, colorB, band * 0.74);
        float pulse = 0.94 + sin(time * 1.35 + vNormal.y * 4.0) * 0.055;
        vec3 color = mix(base, colorC, rim * 0.78) * pulse;
        gl_FragColor = vec4(color, 1.0);
      }
    `
  });
  const crystal = new THREE.Mesh(crystalGeometry, crystalMaterial);
  sculpture.add(crystal);

  const wireShell = new THREE.Mesh(
    crystalGeometry.clone(),
    new THREE.MeshBasicMaterial({
      color: 0x8c71ff,
      wireframe: true,
      transparent: true,
      opacity: 0.19,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  wireShell.scale.setScalar(1.055);
  sculpture.add(wireShell);

  const knot = new THREE.Mesh(
    new THREE.TorusKnotGeometry(1.5, 0.052, 240, 12, 2, 3),
    new THREE.MeshBasicMaterial({
      color: 0xb49dff,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending
    })
  );
  knot.rotation.set(0.42, -0.2, 0.65);
  sculpture.add(knot);

  const innerGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.38, 28, 28),
    new THREE.MeshBasicMaterial({
      color: 0xcfff71,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  sculpture.add(innerGlow);

  const halo = new THREE.Group();
  const haloMaterial = new THREE.MeshBasicMaterial({
    color: 0x69f7dc,
    transparent: true,
    opacity: 0.2,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const haloGeometry = new THREE.TorusGeometry(2.08, 0.008, 8, 220);
  for (let index = 0; index < 3; index += 1) {
    const ring = new THREE.Mesh(haloGeometry, haloMaterial.clone());
    ring.rotation.set(index * 1.04 + 0.25, index * 0.62, index * 0.38);
    ring.material.color.set(index === 1 ? 0x8c71ff : 0x69f7dc);
    ring.material.opacity = 0.16 + index * 0.025;
    halo.add(ring);
  }
  sculpture.add(halo);

  const shards = [];
  const palette = [0xd7ff5e, 0x69f7dc, 0x8c71ff, 0xff725e];
  const shardConfigs = [
    { type: 'octa', position: [-2.75, 1.55, 0.9], size: 0.34, color: 0 },
    { type: 'tetra', position: [-2.05, -1.75, 1.55], size: 0.3, color: 2 },
    { type: 'torus', position: [2.9, 1.95, 0.45], size: 0.28, color: 1 },
    { type: 'box', position: [3.55, -0.75, 1.15], size: 0.24, color: 3 },
    { type: 'icosa', position: [2.35, -1.95, 1.85], size: 0.25, color: 0 },
    { type: 'octa', position: [-3.65, 0.1, -0.6], size: 0.22, color: 1 },
    { type: 'tetra', position: [1.95, 2.55, 0.55], size: 0.27, color: 2 },
    { type: 'box', position: [-1.65, 2.15, 1.05], size: 0.2, color: 1 },
    { type: 'torus', position: [-1.15, -2.35, 0.25], size: 0.32, color: 3 },
    { type: 'icosa', position: [3.8, 0.85, -1.1], size: 0.34, color: 0 },
    { type: 'tetra', position: [-3.15, -1.1, -1.55], size: 0.4, color: 0 },
    { type: 'octa', position: [0.65, 2.7, -1.2], size: 0.23, color: 3 }
  ];

  shardConfigs.forEach((config, index) => {
    let geometry;
    if (config.type === 'octa') geometry = new THREE.OctahedronGeometry(config.size, 0);
    if (config.type === 'tetra') geometry = new THREE.TetrahedronGeometry(config.size, 0);
    if (config.type === 'torus') geometry = new THREE.TorusGeometry(config.size * 0.8, config.size * 0.28, 12, 32);
    if (config.type === 'box') geometry = new THREE.BoxGeometry(config.size * 1.25, config.size * 1.25, config.size * 1.25);
    if (config.type === 'icosa') geometry = new THREE.IcosahedronGeometry(config.size, 0);

    const color = palette[config.color];
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ color })
    );
    group.add(mesh);

    if (index % 3 === 0) {
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry),
        new THREE.LineBasicMaterial({
          color,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending
        })
      );
      edges.scale.setScalar(1.22);
      group.add(edges);
    }

    group.position.set(...config.position);
    group.rotation.set(index * 0.43, index * 0.71, index * 0.27);
    group.userData.base = new THREE.Vector3(...config.position);
    group.userData.phase = index * 0.79;
    group.userData.speed = 0.32 + (index % 4) * 0.06;
    group.userData.spin = 0.12 + (index % 5) * 0.035;
    heroGroup.add(group);
    shards.push(group);
  });

  const particleCount = window.innerWidth < 760 ? 260 : 620;
  const particlePositions = new Float32Array(particleCount * 3);
  const particleColors = new Float32Array(particleCount * 3);
  const colorHelper = new THREE.Color();
  for (let index = 0; index < particleCount; index += 1) {
    const stride = index * 3;
    particlePositions[stride] = (Math.random() - 0.5) * 16;
    particlePositions[stride + 1] = (Math.random() - 0.5) * 10;
    particlePositions[stride + 2] = (Math.random() - 0.5) * 8 - 1;
    colorHelper.set(palette[index % palette.length]);
    particleColors[stride] = colorHelper.r;
    particleColors[stride + 1] = colorHelper.g;
    particleColors[stride + 2] = colorHelper.b;
  }

  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
  particleGeometry.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));
  const particles = new THREE.Points(
    particleGeometry,
    new THREE.PointsMaterial({
      size: 0.026,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  scene.add(particles);

  const pointer = new THREE.Vector2();
  const pointerSmooth = new THREE.Vector2();
  let scrollProgress = 0;

  const getHeroPosition = () => {
    if (window.innerWidth < 761) return { x: 0.35, y: 1.08, scale: 0.64 };
    if (window.innerWidth < 1050) return { x: 1.15, y: 0.45, scale: 0.82 };
    return { x: 1.82, y: 0.1, scale: 1 };
  };

  let heroPosition = getHeroPosition();
  heroGroup.position.set(heroPosition.x, heroPosition.y, 0);
  heroGroup.scale.setScalar(heroPosition.scale);

  window.addEventListener('pointermove', (event) => {
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
  }, { passive: true });

  const onScroll = () => {
    scrollProgress = clamp(window.scrollY / Math.max(window.innerHeight, 1), 0, 1.4);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const onResize = () => {
    renderScale = getRenderScale();
    renderer.setPixelRatio(1);
    renderer.setSize(Math.round(window.innerWidth * renderScale), Math.round(window.innerHeight * renderScale), false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    heroPosition = getHeroPosition();
  };
  window.addEventListener('resize', onResize, { passive: true });

  const clock = new THREE.Clock();

  const render = () => {
    const elapsed = clock.getElapsedTime();
    pointerSmooth.lerp(pointer, 0.045);

    const scrollLift = scrollProgress * 2.35;
    const targetX = heroPosition.x + pointerSmooth.x * 0.16;
    const targetY = heroPosition.y - pointerSmooth.y * 0.09 + scrollLift;
    heroGroup.position.x = lerp(heroGroup.position.x, targetX, 0.045);
    heroGroup.position.y = lerp(heroGroup.position.y, targetY, 0.065);
    heroGroup.scale.setScalar(lerp(heroGroup.scale.x, heroPosition.scale * (1 - scrollProgress * 0.1), 0.06));
    heroGroup.rotation.z = scrollProgress * 0.08;

    sculpture.rotation.y = elapsed * 0.19 + pointerSmooth.x * 0.13;
    sculpture.rotation.x = Math.sin(elapsed * 0.24) * 0.12 - pointerSmooth.y * 0.08;
    crystal.rotation.y = elapsed * -0.08;
    wireShell.rotation.y = elapsed * 0.11;
    knot.rotation.z = elapsed * 0.26;
    knot.rotation.y = elapsed * -0.17;
    crystalMaterial.uniforms.time.value = elapsed;
    innerGlow.scale.setScalar(0.92 + Math.sin(elapsed * 1.8) * 0.1);
    halo.rotation.x = elapsed * 0.09;
    halo.rotation.y = elapsed * -0.065;

    shards.forEach((shard) => {
      const { base, phase, speed, spin } = shard.userData;
      shard.position.x = base.x + Math.sin(elapsed * speed + phase) * 0.22;
      shard.position.y = base.y + Math.cos(elapsed * speed * 0.83 + phase) * 0.28;
      shard.position.z = base.z + Math.sin(elapsed * speed * 0.64 + phase) * 0.18;
      shard.rotation.x += spin * 0.004;
      shard.rotation.y += spin * 0.006;
    });

    particles.rotation.y = elapsed * 0.008;
    particles.rotation.z = Math.sin(elapsed * 0.05) * 0.025;

    renderer.render(scene, camera);
    if (!document.body.classList.contains('webgl-ready')) document.body.classList.add('webgl-ready');
    requestAnimationFrame(render);
  };

  requestAnimationFrame(render);
}

function buildHelix() {
  const helix = document.getElementById('helix');
  const pin = document.querySelector('.work__pin');
  const viewport = document.querySelector('.helix-viewport');
  const activeNumber = document.getElementById('activeNumber');
  if (!helix || !pin || !viewport || !activeNumber) return;

  const works = [
    { tag: 'VOLUMETRIC STUDY', title: 'Chroma<br><em>Field</em>', year: '2026' },
    { tag: 'ART DIRECTION', title: 'Synthetic<br><em>Bloom</em>', year: '2025' },
    { tag: 'IDENTITY SYSTEM', title: 'Heat<br><em>Signature</em>', year: '2026' },
    { tag: 'SPATIAL OBJECT', title: 'Mono<br><em>Loop</em>', year: '2024' },
    { tag: 'REALTIME WORLD', title: 'Tidal<br><em>Memory</em>', year: '2025' },
    { tag: 'MOTION STUDY', title: 'Solar<br><em>Ritual</em>', year: '2026' },
    { tag: 'MATERIAL STUDY', title: 'Null<br><em>Point</em>', year: '2024' },
    { tag: 'GENERATIVE FORM', title: 'Violet<br><em>Signal</em>', year: '2025' },
    { tag: 'CAMPAIGN WORLD', title: 'Moss<br><em>Portal</em>', year: '2026' },
    { tag: 'KINETIC TYPE', title: 'After<br><em>Image</em>', year: '2025' }
  ];

  helix.innerHTML = works.map((work, index) => `
    <article class="art-card" data-index="${index}">
      <div class="art-card__inner">
        <div class="art-card__visual art-${index + 1}"></div>
        <div class="art-card__meta"><span>${String(index + 1).padStart(2, '0')} / ${work.tag}</span><span>${work.year}</span></div>
        <div class="art-card__title">${work.title}</div>
      </div>
    </article>
  `).join('');

  const cards = [...helix.querySelectorAll('.art-card')];
  let dragRotation = 0;
  let dragging = false;
  let lastPointerX = 0;

  const update = () => {
    const mobile = window.innerWidth <= 760;
    const radius = mobile ? 158 : 350;
    const spacing = mobile ? 55 : 86;
    const stickyHeight = window.innerHeight;
    const travel = Math.max(1, pin.offsetHeight - stickyHeight);
    const progress = clamp(-pin.getBoundingClientRect().top / travel, 0, 1);
    const rotation = 18 + progress * 520 + dragRotation;

    cards.forEach((card, index) => {
      const angle = index * 36;
      const y = (index - (cards.length - 1) / 2) * spacing;
      const tilt = Math.sin((angle + rotation) * Math.PI / 180) * 2.4;
      card.style.transform = `rotateY(${angle}deg) translateZ(${radius}px) translateY(${y}px) rotateZ(${tilt}deg)`;
    });

    helix.style.transform = `rotateX(-8deg) rotateY(${rotation}deg)`;

    let activeIndex = 0;
    let closestToFront = -2;
    cards.forEach((card, index) => {
      const angle = (index * 36 + rotation) % 360;
      const facing = Math.cos(angle * Math.PI / 180);
      if (facing > closestToFront) {
        closestToFront = facing;
        activeIndex = index;
      }
    });

    cards.forEach((card, index) => card.classList.toggle('is-active', index === activeIndex));
    activeNumber.textContent = String(activeIndex + 1).padStart(2, '0');
  };

  viewport.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse') return;
    dragging = true;
    lastPointerX = event.clientX;
    viewport.setPointerCapture(event.pointerId);
  });

  viewport.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    dragRotation += (event.clientX - lastPointerX) * 0.24;
    lastPointerX = event.clientX;
    update();
  });

  const stopDragging = () => {
    dragging = false;
  };

  viewport.addEventListener('pointerup', stopDragging);
  viewport.addEventListener('pointercancel', stopDragging);
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update, { passive: true });
  update();
}

function setupInterface() {
  const cursor = document.getElementById('cursor');
  if (cursor && finePointer) {
    let visible = false;
    window.addEventListener('pointermove', (event) => {
      if (!visible) {
        cursor.style.opacity = '1';
        visible = true;
      }
      cursor.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
    }, { passive: true });

    document.querySelectorAll('a, button, .art-card').forEach((element) => {
      element.addEventListener('pointerenter', () => cursor.classList.add('is-active'));
      element.addEventListener('pointerleave', () => cursor.classList.remove('is-active'));
    });
  }

  const meter = document.getElementById('scrollMeter');
  const updateScrollMeter = () => {
    if (!meter) return;
    const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    meter.style.height = `${clamp(window.scrollY / scrollable, 0, 1) * 100}%`;
  };
  window.addEventListener('scroll', updateScrollMeter, { passive: true });
  updateScrollMeter();

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -7% 0px' });

  document.querySelectorAll('.reveal').forEach((element) => {
    if (!element.closest('.hero')) observer.observe(element);
  });

  const magnetic = document.querySelector('.magnetic');
  if (magnetic && finePointer) {
    magnetic.addEventListener('pointermove', (event) => {
      const rect = magnetic.getBoundingClientRect();
      const x = (event.clientX - rect.left - rect.width / 2) * 0.16;
      const y = (event.clientY - rect.top - rect.height / 2) * 0.22;
      magnetic.style.transform = `translate(${x}px, ${y}px)`;
    });
    magnetic.addEventListener('pointerleave', () => {
      magnetic.style.transform = 'translate(0, 0)';
    });
  }

  const formStage = document.getElementById('formStage');
  const formPanel = formStage ? formStage.querySelector('.contact-form') : null;
  const edgeOne = formStage ? formStage.querySelector('.form-stage__edge--one') : null;
  const edgeTwo = formStage ? formStage.querySelector('.form-stage__edge--two') : null;

  if (formStage && formPanel && finePointer) {
    formStage.addEventListener('pointermove', (event) => {
      const rect = formStage.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      formPanel.style.transform = `rotateY(${-6 + x * 9}deg) rotateX(${2.5 - y * 7}deg) translateZ(12px)`;
      if (edgeOne) edgeOne.style.transform = `translate3d(${12 + x * 8}px, ${12 + y * 8}px, -28px) rotate(${2 + x * 2}deg)`;
      if (edgeTwo) edgeTwo.style.transform = `translate3d(${-9 - x * 6}px, ${-9 - y * 6}px, -38px) rotate(${-1.5 - x * 1.4}deg)`;
    });

    formStage.addEventListener('pointerleave', () => {
      formPanel.style.transform = '';
      if (edgeOne) edgeOne.style.transform = '';
      if (edgeTwo) edgeTwo.style.transform = '';
    });
  }

  const contactForm = document.getElementById('contactForm');
  const formNote = document.getElementById('formNote');
  if (contactForm && formNote) {
    contactForm.addEventListener('submit', (event) => {
      event.preventDefault();
      formNote.textContent = 'Transmission received. We will make contact within 2 working days.';
      const buttonLabel = contactForm.querySelector('.submit-btn > span:first-child');
      if (buttonLabel) buttonLabel.textContent = 'Transmission sent ✓';
    });
  }

  const localTime = document.getElementById('localTime');
  const updateClock = () => {
    if (!localTime) return;
    const time = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dubai',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(new Date());
    localTime.textContent = `${time} GST`;
  };
  updateClock();
  window.setInterval(updateClock, 1000);
}

runLoader();
setupInterface();
buildHelix();

if (!reducedMotion) {
  window.setTimeout(() => {
    requestAnimationFrame(createHeroScene);
  }, 1150);
} else {
  document.body.classList.add('reduced-motion');
}
