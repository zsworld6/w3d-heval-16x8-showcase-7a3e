import * as THREE from 'three';
import { createFaceSurface } from './art.js';

const NAME = [..."NORBSTUDIO"];
const INTRO_END = 800;
const LETTER_INTERVAL = 70;

export function initLoader(sceneApi) {
  const loader = document.getElementById("loader");
  const bar = document.getElementById("loader-bar");
  const percent = document.getElementById("loader-percent");
  const renderer = sceneApi.renderer;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
  const geometry = new THREE.BoxGeometry(2.35, 2.35, 2.35);
  const surfaces = Array.from({ length: 6 }, (_, index) => createFaceSurface(index, renderer.capabilities.getMaxAnisotropy()));
  const cube = new THREE.Mesh(
    geometry,
    surfaces.map((surface) => new THREE.MeshBasicMaterial({ map: surface.texture }))
  );
  scene.add(cube);

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({ color: 0xd8ff3e, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending })
  );
  cube.add(edges);

  const outerWire = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(3.35, 3.35, 3.35)),
    new THREE.LineBasicMaterial({ color: 0x9d8bff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending })
  );
  scene.add(outerWire);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(2.25, 0.008, 6, 140),
    new THREE.MeshBasicMaterial({ color: 0x6ce8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })
  );
  ring.rotation.x = Math.PI * 0.38;
  scene.add(ring);

  const particlePositions = [];
  for (let index = 0; index < 170; index += 1) {
    const angle = index * 2.399963;
    const radius = 1.8 + (index % 17) * 0.13;
    particlePositions.push(Math.cos(angle) * radius, Math.sin(angle) * radius * 0.7, -2 + Math.sin(index) * 2.2);
  }
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute("position", new THREE.Float32BufferAttribute(particlePositions, 3));
  const particles = new THREE.Points(
    particleGeometry,
    new THREE.PointsMaterial({ color: 0xf4f1e8, size: 0.022, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending })
  );
  scene.add(particles);

  function resize() {
    const mobile = window.innerWidth < 700;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.position.z = mobile ? 8.4 : 6.5;
    camera.updateProjectionMatrix();
    cube.scale.setScalar(mobile ? 0.82 : 1);
    outerWire.scale.setScalar(mobile ? 0.78 : 1);
    ring.scale.setScalar(mobile ? 0.8 : 1);
  }

  let letterStep = -1;
  let exiting = false;
  let disposed = false;

  const intro = {
    resize,
    render(targetRenderer, now) {
      const progress = Math.min(now / INTRO_END, 1);
      bar.style.width = `${Math.round(progress * 100)}%`;
      percent.textContent = `${String(Math.round(progress * 100)).padStart(2, "0")}%`;

      const nextLetterStep = Math.floor(now / LETTER_INTERVAL);
      if (nextLetterStep !== letterStep) {
        letterStep = nextLetterStep;
        const offset = letterStep % NAME.length;
        surfaces.forEach((surface, faceIndex) => {
          const sequenceIndex = (faceIndex + offset) % NAME.length;
          surface.draw(NAME[sequenceIndex], sequenceIndex);
        });
      }

      const time = now * 0.001;
      cube.rotation.x = time * 0.78 + Math.sin(time * 1.3) * 0.08;
      cube.rotation.y = time * 1.12;
      cube.rotation.z = time * 0.13;
      outerWire.rotation.x = -time * 0.27;
      outerWire.rotation.y = time * 0.42;
      ring.rotation.z = time * 0.5;
      particles.rotation.z = time * 0.09;
      camera.position.x = Math.sin(time * 0.7) * 0.16;
      camera.position.y = Math.cos(time * 0.5) * 0.1;
      camera.lookAt(0, 0, 0);
      targetRenderer.render(scene, camera);
      if (progress >= 1) finish();
    },
    dispose
  };

  function finish() {
    if (exiting) return;
    exiting = true;
    window.clearTimeout(finishTimer);
    bar.style.width = "100%";
    percent.textContent = "100%";
    loader.classList.add("is-exiting");
    document.body.classList.remove("is-loading");
    document.body.classList.add("is-ready");
    void document.body.offsetHeight;
    requestAnimationFrame(() => sceneApi.setReady());
    window.setTimeout(dispose, 600);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    sceneApi.clearLoader(intro);
    surfaces.forEach((surface) => surface.texture.dispose());
    scene.traverse((object) => {
      object.geometry?.dispose();
      if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
      else object.material?.dispose();
    });
    loader.remove();
  }

  resize();
  sceneApi.setLoader(intro);
  document.body.classList.add("is-cube-ready");
  const finishTimer = window.setTimeout(finish, Math.max(0, INTRO_END - performance.now()));
}
