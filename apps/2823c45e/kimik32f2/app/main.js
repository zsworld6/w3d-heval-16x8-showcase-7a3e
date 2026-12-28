import { Vector3, MathUtils } from 'three';
import Gvo from './gvo.js';
import commonFn from './js/common.js';
import createFn from './js/create.js';
import groupCommonFn from './group/groupCommon.js';
import sceneGroup1Fn from './group/sceneGroup1.js';
import sceneGroup2Fn from './group/sceneGroup2.js';
import normalSceneGroupFn from './group/normalSceneGroup.js';
import { createComposer } from './composer/composer.js';
import {
  FLOW_DATA_URL,
  FALLBACK_FLOW_CONFIG,
  fetchFlowData,
  validateFlowData,
} from './flowData.js';
import { FlowPlayer, DEFAULT_STEP_SECONDS } from './flowPlayer.js';

const SCENE_FIT_POINTS = [
  [-85, -6.1, -30], [-35, -6.1, -30], [-85, -6.1, 30], [-35, -6.1, 30],
  [-13, -6.1, -28], [87, -6.1, -28], [-13, -6.1, 28], [87, -6.1, 28],
  [-65, 23, 0], [-38, 23, 0], [-65, 38, 0], [-38, 38, 0],
  [36, 23, 0], [63, 23, 0], [36, 38, 0], [63, 38, 0],
  [-70, -4.5, 25], [-50, -4.5, 25], [29, -4.5, 22], [49, -4.5, 22],
  [-20, -5, -40], [0, -5, -40], [76, -0.6, 15], [76, -0.6, -13],
];

function frameSceneCamera(camera, controls, width, height) {
  const aspect = Math.max(0.1, width / Math.max(1, height));
  camera.aspect = aspect;
  camera.fov = 75;

  const isPortrait = aspect < 1;
  const dir = (isPortrait
    ? new Vector3(-0.06, 0.95, 1)
    : new Vector3(-0.14, 0.48, 1)
  ).normalize();
  const worldUp = new Vector3(0, 1, 0);
  const right = new Vector3().crossVectors(worldUp, dir).normalize();
  const upCam = new Vector3().crossVectors(dir, right).normalize();

  const minPt = new Vector3(Infinity, Infinity, Infinity);
  const maxPt = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const pt of SCENE_FIT_POINTS) {
    minPt.min(new Vector3(...pt));
    maxPt.max(new Vector3(...pt));
  }
  const center = new Vector3().addVectors(minPt, maxPt).multiplyScalar(0.5);

  const xLimit = isPortrait ? 0.94 : 0.88;
  let yBottomLimit = -0.86;
  let yTopLimit = 0.84;
  if (isPortrait) {
    const panelEl = document.getElementById('player-controls');
    const panelBottom = panelEl ? panelEl.getBoundingClientRect().bottom : 0;
    const freeTopPx = Math.min(height * 0.5, panelBottom + 28);
    yTopLimit = Math.max(0.15, 1 - (2 * freeTopPx) / Math.max(1, height));
    yBottomLimit = -0.86;
  }
  const cY = (yTopLimit + yBottomLimit) / 2;

  const tanHalfV = Math.tan(MathUtils.degToRad(camera.fov * 0.5));
  const tanHalfH = tanHalfV * aspect;

  const corners = SCENE_FIT_POINTS.map(([x, y, z]) => {
    const rel = new Vector3(x - center.x, y - center.y, z - center.z);
    return { rx: rel.dot(right), ry: rel.dot(upCam), rz: rel.dot(dir) };
  });

  let dist = 1;
  for (const c of corners) {
    const dHoriz = c.rz + Math.abs(c.rx) / (xLimit * tanHalfH);
    const dTop = (c.ry / (yTopLimit * tanHalfV) + c.rz) / (1 - cY / yTopLimit);
    const dBottom = (c.ry / (yBottomLimit * tanHalfV) + c.rz) / (1 - cY / yBottomLimit);
    dist = Math.max(dist, dHoriz, dTop, dBottom);
  }
  dist *= 1.03;
  const s = -cY * tanHalfV * dist;

  const target = center.clone().addScaledVector(upCam, s);
  camera.position.copy(target).addScaledVector(dir, dist);
  camera.up.set(0, 1, 0);
  camera.near = 0.1;
  camera.far = Math.max(2000, dist * 5);
  camera.zoom = 1;
  camera.lookAt(target);
  camera.updateProjectionMatrix();

  controls.target.copy(target);
  controls.update();
}

async function init() {
  const container = document.getElementById('canvas-frame');
  const controlsEl = document.getElementById('player-controls');
  const playPauseBtn = document.getElementById('play-pause-btn');
  const stepBtn = document.getElementById('step-btn');
  const resetBtn = document.getElementById('reset-btn');
  const forwardBtn = document.getElementById('dir-forward-btn');
  const reverseBtn = document.getElementById('dir-reverse-btn');
  const speedInput = document.getElementById('speed');
  const reloadBtn = document.getElementById('reload-data-btn');
  const playbackStateEl = document.getElementById('playback-state');
  const elapsedTimeEl = document.getElementById('elapsed-time');
  const statusEl = document.getElementById('data-status');

  const initialConfigPromise = fetchFlowData(FLOW_DATA_URL).then(
    (config) => ({ ok: true, config }),
    (error) => ({ ok: false, error })
  );

  commonFn(Gvo);
  createFn(Gvo);

  const width = Math.max(1, container.clientWidth || window.innerWidth);
  const height = Math.max(1, container.clientHeight || window.innerHeight);
  const gvonte = new Gvo(container, {
    rendererOption: { alpha: true, antialias: true },
    cameraOption: [75, width / height, 0.1, 2000],
  });

  groupCommonFn(gvonte);
  const [group1Result, group2Result, normalResult] = await Promise.all([
    sceneGroup1Fn(gvonte),
    sceneGroup2Fn(gvonte),
    normalSceneGroupFn(gvonte),
  ]);

  gvonte.scene.add(group1Result.sceneGroup1);
  gvonte.scene.add(group2Result.sceneGroup2);
  gvonte.normalScene.add(normalResult.normalSceneGroup);

  const tubeDescriptors = [...group1Result.tubes, ...group2Result.tubes];
  tubeDescriptors.forEach((tube, index) => {
    tube.texture.offset.set(0, 0);
    tube.mesh.userData.tubeIndex = index;
  });

  let composerHandle = null;
  let frameCount = 0;
  let rafHandle = null;
  let lastTimestamp = null;
  let beamElapsed = 0;

  function setDataStatus(message, type = 'info') {
    statusEl.textContent = message;
    statusEl.dataset.status = type;
    document.body.dataset.flowDataStatus = type;
  }

  const player = new FlowPlayer({
    tubes: tubeDescriptors,
    stepSeconds: DEFAULT_STEP_SECONDS,
    initialPlaying: true,
    onChange: (reason) => {
      syncUi(reason);
      if (composerHandle) composerHandle.render(0);
    },
  });

  function syncUi() {
    const state = player.getState();
    playPauseBtn.textContent = state.playing ? 'Pause' : 'Play';
    playPauseBtn.dataset.action = state.playing ? 'pause' : 'play';
    playPauseBtn.dataset.state = state.playing ? 'playing' : 'paused';

    playbackStateEl.textContent = state.playing ? 'Playing' : 'Paused';
    playbackStateEl.dataset.state = state.playing ? 'playing' : 'paused';
    controlsEl.dataset.playing = String(state.playing);
    document.body.dataset.playing = String(state.playing);

    elapsedTimeEl.textContent = `${state.elapsedTime.toFixed(2)} s`;

    const isForward = state.direction === 'forward';
    forwardBtn.classList.toggle('active', isForward);
    forwardBtn.setAttribute('aria-pressed', String(isForward));
    reverseBtn.classList.toggle('active', !isForward);
    reverseBtn.setAttribute('aria-pressed', String(!isForward));
    controlsEl.dataset.direction = state.direction;

    if (document.activeElement !== speedInput) {
      speedInput.value = String(state.speed);
    }
  }

  const initialResult = await initialConfigPromise;
  if (initialResult.ok) {
    try {
      player.applyConfig(initialResult.config);
      setDataStatus(`Loaded flow-rates.json (${initialResult.config.tubes.length} tubes)`, 'success');
    } catch (error) {
      player.applyConfig(FALLBACK_FLOW_CONFIG);
      setDataStatus(`Invalid startup data, using defaults: ${error.message}`, 'error');
    }
  } else {
    player.applyConfig(FALLBACK_FLOW_CONFIG);
    setDataStatus(`Using default rates: ${initialResult.error.message}`, 'error');
  }

  composerHandle = createComposer(gvonte);
  frameSceneCamera(gvonte.camera, gvonte.controls, width, height);

  let userInteractedWithCamera = false;
  gvonte.controls.addEventListener('start', () => {
    userInteractedWithCamera = true;
  });

  function renderFrame(dt = 0) {
    if (composerHandle) composerHandle.render(dt);
  }

  function tick(now) {
    rafHandle = requestAnimationFrame(tick);
    const dt =
      lastTimestamp === null
        ? 0
        : Math.min(Math.max((now - lastTimestamp) / 1000, 0), 0.25);
    lastTimestamp = now;
    frameCount += 1;

    beamElapsed += dt;
    gvonte.updateAlertBeam(beamElapsed);
    player.tick(dt);

    gvonte.stats.update();
    elapsedTimeEl.textContent = `${player.elapsedPlaybackTime.toFixed(2)} s`;
    renderFrame(dt);
  }

  let reloadInFlight = null;
  function reloadData() {
    if (reloadInFlight) return reloadInFlight;
    reloadInFlight = (async () => {
      setDataStatus('Reloading flow-rates.json…', 'loading');
      try {
        const config = await fetchFlowData(FLOW_DATA_URL);
        player.applyConfig(config);
        setDataStatus(
          `Reloaded flow-rates.json (${config.tubes.length} tubes)`,
          'success'
        );
        return { ok: true, state: player.getState() };
      } catch (error) {
        const message = error && error.message ? error.message : String(error);
        setDataStatus(`Reload rejected: ${message}`, 'error');
        return { ok: false, error: message, state: player.getState() };
      }
    })().finally(() => {
      reloadInFlight = null;
    });
    return reloadInFlight;
  }

  playPauseBtn.addEventListener('click', () => {
    player.togglePlay();
  });
  stepBtn.addEventListener('click', () => {
    player.step();
  });
  resetBtn.addEventListener('click', () => {
    player.reset();
  });
  forwardBtn.addEventListener('click', () => {
    player.setDirection('forward');
  });
  reverseBtn.addEventListener('click', () => {
    player.setDirection('reverse');
  });

  function handleSpeedEvent(isCommit) {
    if (player.setSpeed(speedInput.value)) {
      if (isCommit) speedInput.value = String(player.speed);
    } else if (isCommit) {
      speedInput.value = String(player.speed);
    }
  }
  speedInput.addEventListener('input', () => handleSpeedEvent(false));
  speedInput.addEventListener('change', () => handleSpeedEvent(true));
  reloadBtn.addEventListener('click', () => {
    reloadData();
  });

  window.addEventListener('resize', () => {
    const w = Math.max(1, container.clientWidth || window.innerWidth);
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    gvonte.camera.aspect = w / h;
    gvonte.camera.updateProjectionMatrix();
    gvonte.renderer.setSize(w, h);
    composerHandle.setSize(w, h);
    if (!userInteractedWithCamera) {
      frameSceneCamera(gvonte.camera, gvonte.controls, w, h);
    }
    renderFrame(0);
  });

  syncUi();
  renderFrame(0);
  rafHandle = requestAnimationFrame(tick);

  const api = {
    player,
    tubes: player.tubes,
    scene: gvonte.scene,
    normalScene: gvonte.normalScene,
    camera: gvonte.camera,
    renderer: gvonte.renderer,
    controls: gvonte.controls,
    composer: composerHandle,
    gvonte,
    dataUrl: FLOW_DATA_URL,
    play() {
      player.play();
      return player.getState();
    },
    pause() {
      player.pause();
      return player.getState();
    },
    togglePlay() {
      player.togglePlay();
      return player.getState();
    },
    step() {
      return player.step();
    },
    reset() {
      return player.reset();
    },
    setDirection(direction) {
      return player.setDirection(direction);
    },
    setSpeed(speed) {
      const ok = player.setSpeed(speed);
      if (ok) speedInput.value = String(player.speed);
      return ok;
    },
    reloadData,
    applyConfig(config) {
      const validated = validateFlowData(config);
      player.applyConfig(validated);
      return player.getState();
    },
    getState() {
      return player.getState();
    },
    getDiagnostics() {
      return {
        frameCount,
        activeLoops: rafHandle !== null ? 1 : 0,
        rafScheduled: rafHandle !== null,
        cameraZoom: gvonte.camera.zoom,
      };
    },
    get frameCount() {
      return frameCount;
    },
    get playing() {
      return player.playing;
    },
    get direction() {
      return player.direction;
    },
    get speed() {
      return player.speed;
    },
    get offsets() {
      return player.getState().offsets;
    },
  };

  window.flowPlayer = api;
  window.gvonte = gvonte;
}

init().catch((error) => {
  console.error('Failed to initialize network flow player:', error);
  const statusEl = document.getElementById('data-status');
  if (statusEl) {
    statusEl.textContent = `Initialization error: ${error.message}`;
    statusEl.dataset.status = 'error';
  }
  window.__flowPlayerInitError = String(error && error.stack ? error.stack : error);
});
