import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  Color,
  AmbientLight,
  PointLight,
  MeshBasicMaterial,
  Layers,
  Clock,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildWorld } from './js/scene-builder.js';
import { createComposer, darkenNonBloomed, restoreMaterial } from './js/composer.js';
import { FlowPlayback } from './js/playback.js';
import { loadFlowData, DEFAULT_FLOW_DATA, FLOW_DATA_URL } from './js/flow-data.js';

const ui = {
  playPause: document.getElementById('play-pause'),
  step: document.getElementById('step'),
  reset: document.getElementById('reset'),
  direction: document.getElementById('direction'),
  speed: document.getElementById('speed'),
  reload: document.getElementById('reload'),
  state: document.getElementById('playback-state'),
  clock: document.getElementById('playback-clock'),
  dataStatus: document.getElementById('data-status'),
  tableBody: document.getElementById('data-table-body'),
  loading: document.getElementById('loading'),
};

function setDataStatus(message, kind) {
  ui.dataStatus.textContent = message;
  ui.dataStatus.className = kind || '';
}

function renderDataTable(data) {
  ui.tableBody.textContent = '';
  for (const tube of data.tubes) {
    const row = document.createElement('tr');
    for (const value of [tube.id, tube.rate, tube.initialOffset]) {
      const cell = document.createElement('td');
      cell.textContent = String(value);
      row.appendChild(cell);
    }
    ui.tableBody.appendChild(row);
  }
}

async function init() {
  const el = document.getElementById('canvas-frame');
  const width = el.clientWidth;
  const height = el.clientHeight;

  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);
  renderer.autoClear = false;
  el.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color('rgb(25, 35, 39)');
  const normalScene = new Scene();

  const camera = new PerspectiveCamera(75, width / height, 0.1, 1000);
  camera.position.set(-20, 40, 90);
  if (camera.aspect < 1.2) {
    camera.position.multiplyScalar(Math.min(1.2 / camera.aspect, 2.6));
  }

  scene.add(new AmbientLight(0xffffff));
  const pointLight = new PointLight(0xff0000, 10);
  pointLight.position.set(0, 50, 0);
  scene.add(pointLight);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, -5);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 15;
  controls.maxDistance = 600;
  controls.autoRotate = false;
  controls.update();

  const { tubes, beamMaterial } = await buildWorld(scene, normalScene);
  const playback = new FlowPlayback(tubes);

  try {
    const data = await loadFlowData();
    playback.configure(data);
    renderDataTable(data);
    setDataStatus(`Loaded ${data.tubes.length} tubes from ${FLOW_DATA_URL}.`, 'ok');
  } catch (error) {
    playback.configure(DEFAULT_FLOW_DATA);
    renderDataTable(DEFAULT_FLOW_DATA);
    setDataStatus(`Startup load failed (${error.message}); using built-in defaults.`, 'error');
  }
  playback.play();

  const gvo = { el, renderer, scene, normalScene, camera };
  const { bloomComposer, finalComposer, setSize } = createComposer(gvo);
  const bloomLayer = new Layers();
  bloomLayer.set(1);
  const materials = {};
  const blackBasicMaterial = new MeshBasicMaterial({ color: 'black' });

  function syncControls() {
    ui.playPause.textContent = playback.playing ? 'Pause' : 'Play';
    ui.playPause.setAttribute('aria-pressed', String(playback.playing));
    ui.step.disabled = playback.playing;
    ui.state.textContent = playback.playing ? 'Playing' : 'Paused';
    ui.direction.value = playback.direction;
    ui.speed.value = String(playback.speed);
  }

  ui.playPause.addEventListener('click', () => {
    if (playback.playing) {
      playback.pause();
    } else {
      playback.play();
    }
    syncControls();
  });
  ui.step.addEventListener('click', () => {
    playback.step();
    syncControls();
  });
  ui.reset.addEventListener('click', () => {
    playback.reset();
    syncControls();
  });
  ui.direction.addEventListener('change', () => {
    playback.setDirection(ui.direction.value);
    syncControls();
  });
  ui.speed.addEventListener('change', () => {
    playback.setSpeed(Number.parseFloat(ui.speed.value));
    syncControls();
  });
  ui.reload.addEventListener('click', async () => {
    ui.reload.disabled = true;
    setDataStatus('Reloading flow data…');
    try {
      const data = await loadFlowData();
      playback.configure(data);
      renderDataTable(data);
      setDataStatus(
        `Reloaded ${data.tubes.length} tubes; offsets re-applied and playback time reset to 0.`,
        'ok'
      );
    } catch (error) {
      setDataStatus(
        `Reload rejected: ${error.message}. Active scene and playback are unchanged.`,
        'error'
      );
    } finally {
      ui.reload.disabled = false;
      syncControls();
    }
  });

  window.addEventListener('keydown', (event) => {
    const tag = event.target.tagName;
    if (tag === 'BUTTON' || tag === 'SELECT' || tag === 'INPUT' || tag === 'SUMMARY') {
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      ui.playPause.click();
    } else if (event.key === 's') {
      ui.step.click();
    } else if (event.key === 'r') {
      ui.reset.click();
    }
  });

  window.addEventListener('resize', () => {
    const nextWidth = el.clientWidth;
    const nextHeight = el.clientHeight;
    camera.aspect = nextWidth / nextHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(nextWidth, nextHeight);
    setSize(nextWidth, nextHeight);
  });

  syncControls();

  const clock = new Clock();
  let firstFrame = true;
  function animate() {
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.25);
    playback.update(delta);
    beamMaterial.opacity = 0.675 + 0.325 * Math.cos(Math.PI * playback.elapsed);
    controls.update();

    scene.traverse(darkenNonBloomed(bloomLayer, materials, blackBasicMaterial));
    bloomComposer.render();
    scene.traverse(restoreMaterial(materials));
    finalComposer.render();

    ui.clock.textContent = `t = ${playback.elapsed.toFixed(2)} s`;
    if (firstFrame) {
      firstFrame = false;
      ui.loading.remove();
    }
  }
  animate();

  window.__flowDemo = { playback, tubes, scene, normalScene, camera, renderer, controls };
}

init().catch((error) => {
  ui.loading.textContent = `Failed to start the demo: ${error.message}`;
  ui.loading.classList.add('error');
  console.error(error);
});
