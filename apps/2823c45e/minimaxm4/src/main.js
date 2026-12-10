/**
 * Entry point: builds the machine-room scene, loads the flow configuration and
 * runs the single render loop that drives the deterministic playback clock.
 */

import { ColorManagement } from 'three';
import { ASSETS, DATA_URL, DEFAULT_TUBES, SCENE, TUBE_IDS } from './config.js';
import { fetchFlowConfig } from './data/flowRates.js';
import { FlowPlayer, computeBeamOpacity } from './player/flowPlayer.js';
import { Gvo } from './scene/gvo.js';
import { SceneFactory } from './scene/factory.js';
import { buildWorld } from './scene/world.js';
import { createComposer } from './scene/composer.js';
import { computeFitPoints, fitCameraToPoints } from './scene/fitCamera.js';
import { ensureLabelFont } from './ui/labels.js';
import { createControls } from './ui/controls.js';

ColorManagement.enabled = false;

const STARTUP_DATA_TIMEOUT_MS = 2500;
const RELOAD_TIMEOUT_MS = 5000;
const MAX_PIXEL_RATIO = 2;

function withTimeout(promise, milliseconds, timeoutValue) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(timeoutValue), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function showFatalError(message) {
  const panel = document.getElementById('stage-error');
  const note = document.getElementById('stage-note');
  const app = document.getElementById('app');
  if (note) note.hidden = true;
  if (panel) {
    panel.textContent = message;
    panel.hidden = false;
  }
  if (app) app.dataset.state = 'error';
}

async function start() {
  const timings = { start: performance.now() };
  const app = document.getElementById('app');
  const frame = document.getElementById('canvas-frame');
  const note = document.getElementById('stage-note');
  const details = document.getElementById('data-details');
  let size = {
    width: frame.clientWidth || window.innerWidth,
    height: frame.clientHeight || window.innerHeight,
  };
  const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);

  if (details) details.open = window.innerWidth > 900;

  const startupRequest = fetchFlowConfig(DATA_URL, TUBE_IDS);
  const fontReady = ensureLabelFont();

  let gvo;
  try {
    gvo = new Gvo(frame, { ...size, pixelRatio });
  } catch (error) {
    showFatalError(`WebGL could not be initialised: ${error.message}`);
    return;
  }

  await fontReady;
  timings.font = performance.now();

  const factory = new SceneFactory(ASSETS);
  const world = await buildWorld(factory, timings);
  gvo.scene.add(world.sceneGroup1, world.sceneGroup2);
  gvo.normalScene.add(world.normalSceneGroup);

  timings.scene = performance.now();
  const composer = createComposer(gvo, { ...size, pixelRatio });
  const player = new FlowPlayer({ tubes: DEFAULT_TUBES.map((tube) => ({ ...tube })) });

  const fitPoints = computeFitPoints([world.sceneGroup1, world.sceneGroup2, world.normalSceneGroup]);
  let userMovedCamera = false;
  gvo.controls.addEventListener('start', () => {
    userMovedCamera = true;
  });

  const fitCamera = () =>
    fitCameraToPoints(gvo.camera, gvo.controls, fitPoints, {
      direction: SCENE.camera.position,
      target: SCENE.camera.target,
    });
  fitCamera();

  const applyFlow = () => {
    for (const row of player.offsets()) {
      const tube = world.tubes.get(row.id);
      if (tube) tube.texture.offset.x = row.offset;
    }
    world.beamMaterial.opacity = computeBeamOpacity(player.elapsed);
  };
  player.subscribe(applyFlow);

  let reloading = false;
  const ui = createControls({
    player,
    onReload: () => {
      void reloadData();
    },
  });

  const applyConfig = (result, phase) => {
    if (!result.ok) {
      const subject = phase === 'startup' ? 'Startup data' : 'Reload';
      const consequence = phase === 'startup' ? 'using built-in defaults' : 'scene and playback unchanged';
      ui.setDataStatus({
        state: 'rejected',
        message: `${subject} rejected: ${result.errors[0]} (${consequence})`,
      });
      return;
    }
    player.applyConfig(result.config.tubes);
    ui.setTubes(player.tubes);
    const verb = phase === 'startup' ? 'Loaded' : 'Reloaded';
    const suffix = phase === 'startup' ? '' : ' - timeline reset to the new initial offsets';
    ui.setDataStatus({
      state: 'ok',
      message: `${verb} ${result.config.tubes.length} tubes from public/data/flow-rates.json${suffix}`,
    });
  };

  const reloadData = async () => {
    if (reloading) return;
    reloading = true;
    ui.setDataStatus({ state: 'loading', message: 'Reloading public/data/flow-rates.json...' });
    const result = await withTimeout(fetchFlowConfig(DATA_URL, TUBE_IDS), RELOAD_TIMEOUT_MS, {
      ok: false,
      errors: ['request timed out'],
    });
    reloading = false;
    applyConfig(result, 'reload');
    ui.sync(true);
  };

  ui.setTubes(player.tubes);

  let startupSettled = false;
  const applyStartup = (result) => {
    if (startupSettled) return;
    startupSettled = true;
    applyConfig(result, 'startup');
    ui.sync(true);
  };
  startupRequest.then(applyStartup);
  setTimeout(() => {
    if (startupSettled) return;
    ui.setDataStatus({
      state: 'pending',
      message: 'Flow data is slow to arrive - using built-in defaults for now',
    });
  }, STARTUP_DATA_TIMEOUT_MS);

  applyFlow();
  timings.config = performance.now();

  let ticks = 0;
  let reducedFrame = true;
  let lastTime = null;
  let fpsFrames = 0;
  let fpsMark = performance.now();

  const frameLoop = (now) => {
    requestAnimationFrame(frameLoop);
    ticks += 1;
    const delta = lastTime === null ? 0 : (now - lastTime) / 1000;
    lastTime = now;
    player.advance(delta);
    applyFlow();
    gvo.controls.update();
    composer.render({ reduced: reducedFrame });
    if (reducedFrame) {
      reducedFrame = false;
      timings.firstFrame = performance.now();
    }
    ui.sync(false);
    fpsFrames += 1;
    if (now - fpsMark >= 500) {
      ui.setFps((fpsFrames * 1000) / (now - fpsMark));
      fpsFrames = 0;
      fpsMark = now;
    }
  };

  const handleResize = () => {
    const width = frame.clientWidth || window.innerWidth;
    const height = frame.clientHeight || window.innerHeight;
    if (width === size.width && height === size.height) return;
    size = { width, height };
    gvo.setSize(width, height);
    composer.setSize(width, height);
    if (!userMovedCamera) fitCamera();
  };

  document.addEventListener('visibilitychange', () => {
    lastTime = null;
  });
  window.addEventListener('resize', handleResize);
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(handleResize).observe(frame);
  }

  const loopId = `loop-${Date.now().toString(36)}`;
  window.flowPlayer = {
    version: '1.0.0',
    loopId,
    debug: { gvo, world, composer, player, fitPoints },
    play: () => {
      player.play();
      ui.sync(true);
    },
    pause: () => {
      player.pause();
      ui.sync(true);
    },
    toggle: () => {
      player.toggle();
      ui.sync(true);
    },
    step: () => {
      player.step();
      ui.sync(true);
    },
    reset: () => {
      player.reset();
      ui.sync(true);
    },
    setDirection: (value) => {
      player.setDirection(value === 'reverse' || value === -1 ? -1 : 1);
      ui.sync(true);
    },
    setSpeed: (value) => {
      player.setSpeed(Number(value));
      ui.sync(true);
    },
    reload: () => reloadData(),
    readPixels: (fractions) => {
      composer.render();
      const gl = gvo.renderer.getContext();
      const width = gl.drawingBufferWidth;
      const height = gl.drawingBufferHeight;
      const buffer = new Uint8Array(4);
      const points = fractions ?? [
        [0.5, 0.5],
        [0.2, 0.5],
        [0.8, 0.5],
        [0.5, 0.2],
        [0.5, 0.8],
        [0.1, 0.1],
        [0.9, 0.9],
      ];
      return {
        width,
        height,
        samples: points.map(([fx, fy]) => {
          const x = Math.min(width - 1, Math.floor(fx * width));
          const y = Math.min(height - 1, Math.floor(fy * height));
          gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
          return { x, y, rgba: Array.from(buffer) };
        }),
      };
    },
    getState: () => ({
      ...player.snapshot(),
      tubes: player.offsets().map((row) => ({
        ...row,
        appliedOffset: world.tubes.get(row.id)?.texture.offset.x ?? null,
      })),
      ticks,
      loopId,
      timings,
      dataStatus: {
        state: app.dataset.dataStatus,
        message: document.getElementById('data-status')?.textContent?.trim() ?? '',
      },
      camera: {
        position: gvo.camera.position.toArray(),
        target: gvo.controls.target.toArray(),
        fov: gvo.camera.fov,
        aspect: gvo.camera.aspect,
        userMoved: userMovedCamera,
      },
      renderer: {
        pixelRatio: gvo.renderer.getPixelRatio(),
        width: size.width,
        height: size.height,
      },
      scene: {
        tubes: world.tubes.size,
        groups: [world.sceneGroup1.name, world.sceneGroup2.name, world.normalSceneGroup.name],
        labels: world.labels.length,
        hasBeam: Boolean(world.beamMaterial),
        bloomLayer: SCENE.bloomLayer,
        orbitControls: Boolean(gvo.controls),
      },
    }),
  };

  timings.ready = performance.now();
  app.dataset.state = 'ready';
  app.dataset.loop = loopId;
  if (note) note.hidden = true;
  requestAnimationFrame(frameLoop);
}

start().catch((error) => {
  console.error(error);
  showFatalError(`The scene could not be started: ${error.message}`);
});
