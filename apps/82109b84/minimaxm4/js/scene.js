/**
 * Scene construction and rendering.
 *
 * Everything the supplied scene contained is built here: the skybox, the
 * monolith, the eight planet spheres with their textures, the Saturn and
 * Uranus rings, the camera, the directional light, OrbitControls and the
 * resize handler. The only addition is a faint orbit guide per planet.
 *
 * Planet transforms are never accumulated. `applyTime` sets them from the
 * simulation time alone, so seeking to a time always reproduces the same
 * transforms no matter what was played before.
 */

import { PLANETS, orbitAngle, spinAngle } from './planets.js';

const DEG = Math.PI / 180;

const SKYBOX_SIZE = 400;
const SKYBOX_FALLBACK = 0x06080d;
// BoxGeometry creates its six material groups in this order: +x, -x, +y, -y, +z, -z.
const SKYBOX_FACES = ['right', 'left', 'up', 'down', 'front', 'back'];

// The supplied scene lit the planets with a directional light of intensity 1.5
// under the legacy light units of its three.js build. This version is
// physically based, where the same brightness needs the intensity scaled by PI.
const LEGACY_LIGHT_SCALE = Math.PI;

// Orbit guides sit a hair below the orbital plane so they never fight with
// Saturn's ring, which lies exactly in that plane.
const ORBIT_GUIDE_OFFSET = -0.02;
const ORBIT_GUIDE_SEGMENTS = 128;

/**
 * Multisample antialiasing is cheap on a GPU but roughly halves the frame
 * rate when WebGL is emulated in software, so it is only asked for when a
 * hardware renderer is in use.
 */
function isSoftwareRenderer() {
  const probe = document.createElement('canvas').getContext('webgl');
  if (!probe) return false;
  const info = probe.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(probe.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  const lose = probe.getExtension('WEBGL_lose_context');
  if (lose) lose.loseContext();
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

export function createSolarSystem({ THREE, OrbitControls, canvas }) {
  const scene = new THREE.Scene();

  // Camera: 75 degree field of view, looking at the monolith from (0, 1, 7).
  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
  camera.position.set(0, 1, 7);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isSoftwareRenderer() });

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.update();

  // Frames are drawn only when something changed, so a paused timeline costs
  // nothing while the page sits idle.
  let needsRender = true;
  function requestRender() {
    needsRender = true;
  }
  controls.addEventListener('change', requestRender);

  /** Loads a bundled colour texture, falling back to a flat colour if it is unreadable. */
  function withTexture(material, url, fallbackColor) {
    const texture = new THREE.TextureLoader().load(
      url,
      requestRender,
      undefined,
      () => {
        material.map = null;
        material.color.setHex(fallbackColor);
        material.needsUpdate = true;
        requestRender();
      },
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    material.map = texture;
    return material;
  }

  // Skybox.
  const skybox = new THREE.Mesh(
    new THREE.BoxGeometry(SKYBOX_SIZE, SKYBOX_SIZE, SKYBOX_SIZE),
    SKYBOX_FACES.map((face) =>
      withTexture(
        new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
        `img/skybox/dispair-ridge_${face}.png`,
        SKYBOX_FALLBACK,
      ),
    ),
  );
  skybox.name = 'skybox';
  scene.add(skybox);

  // Monolith.
  const monolith = new THREE.Mesh(
    new THREE.BoxGeometry(1, 2, 1),
    new THREE.MeshBasicMaterial({ color: 0x000000 }),
  );
  monolith.name = 'monolith';
  scene.add(monolith);

  // Lighting.
  const sunlight = new THREE.DirectionalLight(0xffffff, 1.5 * LEGACY_LIGHT_SCALE);
  sunlight.position.set(1, 1, 1);
  scene.add(sunlight);

  // Planets, their rings and orbit guides.
  const guideMaterial = new THREE.LineBasicMaterial({
    color: 0x9db4d4,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });

  function createRing(planet) {
    const { inner, outer, segments } = planet.ring;
    const geometry = new THREE.RingGeometry(inner, outer, segments);
    // The ring textures are radial strips, so map U across the ring's width.
    const position = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    for (let index = 0; index < position.count; index += 1) {
      const radius = Math.hypot(position.getX(index), position.getY(index));
      uv.setXY(index, (radius - inner) / (outer - inner), 0.5);
    }
    const ring = new THREE.Mesh(
      geometry,
      withTexture(
        new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
        planet.ring.texture,
        planet.ring.fallbackColor,
      ),
    );
    ring.name = `${planet.name}-ring`;
    ring.rotation.x = 90 * DEG;
    return ring;
  }

  function createOrbitGuide(radius) {
    const points = [];
    for (let index = 0; index < ORBIT_GUIDE_SEGMENTS; index += 1) {
      const angle = (index / ORBIT_GUIDE_SEGMENTS) * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(angle) * radius, ORBIT_GUIDE_OFFSET, Math.sin(angle) * radius));
    }
    const guide = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), guideMaterial);
    guide.name = `orbit-${radius}`;
    return guide;
  }

  const bodies = PLANETS.map((planet) => {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(planet.size, 32, 32),
      withTexture(new THREE.MeshPhongMaterial({ color: 0xffffff }), planet.texture, planet.fallbackColor),
    );
    mesh.name = planet.name;
    if (planet.tilt) {
      mesh.rotation.order = planet.tilt.order;
      mesh.rotation[planet.tilt.axis] = planet.tilt.angleDeg * DEG;
    }
    if (planet.ring) mesh.add(createRing(planet));
    scene.add(mesh);
    scene.add(createOrbitGuide(planet.orbitRadius));
    return { planet, mesh };
  });

  const planets = Object.fromEntries(bodies.map(({ planet, mesh }) => [planet.name, mesh]));
  const rings = Object.fromEntries(
    bodies.filter(({ planet }) => planet.ring).map(({ planet, mesh }) => [planet.name, mesh.children[0]]),
  );

  /** Sets every planet's position and axial spin from the simulation time. */
  function applyTime(time) {
    for (const { planet, mesh } of bodies) {
      const angle = orbitAngle(planet, time);
      mesh.position.set(Math.cos(angle) * planet.orbitRadius, 0, Math.sin(angle) * planet.orbitRadius);
      mesh.rotation.y = spinAngle(planet, time);
    }
    requestRender();
  }

  // Viewport handling.
  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    requestRender();
  }
  window.addEventListener('resize', resize);
  resize();

  /** Starts the render loop; `onFrame` receives the seconds since the previous frame. */
  function start(onFrame) {
    let previous = null;
    function frame(timestamp) {
      requestAnimationFrame(frame);
      const now = typeof timestamp === 'number' ? timestamp : performance.now();
      const deltaSeconds = previous === null ? 0 : Math.max(0, (now - previous) / 1000);
      previous = now;
      onFrame(deltaSeconds);
      controls.update();
      if (!needsRender) return;
      needsRender = false;
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  }

  /** Plain-data copy of the current transforms, for inspection and testing. */
  function snapshot() {
    const transform = (object) => ({
      position: object.position.toArray(),
      rotation: [object.rotation.x, object.rotation.y, object.rotation.z],
      quaternion: object.quaternion.toArray(),
    });
    return {
      planets: Object.fromEntries(bodies.map(({ planet, mesh }) => [planet.name, transform(mesh)])),
      rings: Object.fromEntries(Object.entries(rings).map(([name, ring]) => [name, transform(ring)])),
      camera: transform(camera),
    };
  }

  return { scene, camera, renderer, controls, monolith, planets, rings, applyTime, start, snapshot };
}
