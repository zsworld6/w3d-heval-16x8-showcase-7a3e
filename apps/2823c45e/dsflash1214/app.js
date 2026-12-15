import Gvo from './js/gvo.js';
import { installCommon } from './js/common.js';
import { installCreators } from './js/create.js';
import { createComposer, createSelectiveBloomRenderer } from './js/composer.js';
import {
  DEFAULT_FLOW_DATA,
  FLOW_DATA_PATH,
  fetchFlowData,
  validateFlowData,
} from './js/flow-data.js';
import { FlowPlayer } from './js/player.js';
import { createGroupCommon } from './js/scenes/group-common.js';
import { createSceneGroup1 } from './js/scenes/group-1.js';
import { createSceneGroup2 } from './js/scenes/group-2.js';
import { createNormalScene } from './js/scenes/normal-scene.js';

const dom = {
  app: document.getElementById('app'),
  canvasFrame: document.getElementById('canvas-frame'),
  loadingOverlay: document.getElementById('loading-overlay'),
  loadingText: document.querySelector('#loading-overlay .loading-card span:last-child'),
  dataNotice: document.getElementById('data-notice'),
  playPauseButton: document.getElementById('play-pause-button'),
  playPauseIcon: document.getElementById('play-pause-icon'),
  playPauseLabel: document.getElementById('play-pause-label'),
  stepButton: document.getElementById('step-button'),
  resetButton: document.getElementById('reset-button'),
  directionForward: document.getElementById('direction-forward'),
  directionReverse: document.getElementById('direction-reverse'),
  speedRange: document.getElementById('speed-range'),
  speedValue: document.getElementById('speed-value'),
  reloadButton: document.getElementById('reload-data-button'),
  statusChip: document.getElementById('status-chip'),
  playbackStatus: document.getElementById('playback-status'),
  elapsedReadout: document.getElementById('elapsed-readout'),
  directionReadout: document.getElementById('direction-readout'),
  speedReadout: document.getElementById('speed-readout'),
};

function formatElapsed(seconds) {
  const tenths = Math.floor(Math.max(0, seconds) * 10);
  const minutes = Math.floor(tenths / 600);
  const remainder = (tenths % 600) / 10;
  return `${String(minutes).padStart(2, '0')}:${remainder.toFixed(1).padStart(4, '0')}`;
}

function formatSpeed(speed) {
  return `${speed.toFixed(2)}×`;
}

function setNotice(message, tone = 'success') {
  if (!message) {
    dom.dataNotice.hidden = true;
    dom.dataNotice.textContent = '';
    return;
  }
  dom.dataNotice.hidden = false;
  dom.dataNotice.dataset.tone = tone;
  dom.dataNotice.textContent = message;
}

async function bootstrap() {
  installCommon(Gvo);
  installCreators(Gvo);

  const startupFlowPromise = fetchFlowData(FLOW_DATA_PATH)
    .then((config) => ({ config, error: null }))
    .catch((error) => ({ config: validateFlowData(DEFAULT_FLOW_DATA), error }));

  const gvo = new Gvo(dom.canvasFrame, {
    rendererOption: { alpha: true, antialias: true },
    cameraOption: [
      75,
      Math.max(1, dom.canvasFrame.clientWidth) / Math.max(1, dom.canvasFrame.clientHeight),
      0.1,
      1000,
    ],
  });

  createGroupCommon(gvo);

  const [normalScene, zone1, zone2, startupFlow] = await Promise.all([
    createNormalScene(gvo),
    createSceneGroup1(gvo),
    createSceneGroup2(gvo),
    startupFlowPromise,
  ]);

  gvo.scene.add(zone1.sceneGroup1);
  gvo.scene.add(zone2.sceneGroup2);

  let activeConfig = startupFlow.config;
  const tubes = [...zone1.tubes, ...zone2.tubes];
  const player = new FlowPlayer({
    tubes,
    config: activeConfig,
    playing: true,
    direction: 'forward',
    speed: 1,
  });

  const composer = createComposer(gvo);
  const renderWithSelectiveBloom = createSelectiveBloomRenderer(
    gvo,
    composer.bloomComposer,
    composer.finalComposer
  );

  const initialSize = gvo.resize();
  composer.resize(initialSize.width, initialSize.height, initialSize.pixelRatio);

  function updateLabelScale() {
    const aspect = Math.max(1, dom.canvasFrame.clientWidth) / Math.max(1, dom.canvasFrame.clientHeight);
    const scale = aspect < 0.72 ? 1.3 : 1;
    normalScene.labelSprites.forEach((sprite) => sprite.scale.setScalar(scale));
  }

  function updateUI() {
    const playing = player.playing;
    const isForward = player.direction === 'forward';

    dom.playPauseLabel.textContent = playing ? 'Pause' : 'Play';
    dom.playPauseIcon.textContent = playing ? 'Ⅱ' : '▶';
    dom.playPauseButton.dataset.state = playing ? 'playing' : 'paused';
    dom.playPauseButton.setAttribute('aria-label', playing ? 'Pause network flow' : 'Play network flow');

    dom.statusChip.dataset.playing = String(playing);
    dom.playbackStatus.textContent = playing ? 'Playing' : 'Paused';
    dom.elapsedReadout.textContent = formatElapsed(player.elapsedSeconds);
    dom.directionReadout.textContent = isForward ? 'Forward' : 'Reverse';

    dom.directionForward.classList.toggle('is-active', isForward);
    dom.directionReverse.classList.toggle('is-active', !isForward);
    dom.directionForward.setAttribute('aria-pressed', String(isForward));
    dom.directionReverse.setAttribute('aria-pressed', String(!isForward));

    const speedText = formatSpeed(player.speed);
    dom.speedReadout.textContent = speedText;
    dom.speedValue.textContent = speedText;
    if (document.activeElement !== dom.speedRange) {
      dom.speedRange.value = String(player.speed);
    }

    dom.app.dataset.playing = String(playing);
    dom.app.dataset.direction = player.direction;
  }

  function updateAlertBeam(elapsedSeconds) {
    const wave = 0.5 + 0.5 * Math.cos((elapsedSeconds * Math.PI * 2) / 3);
    normalScene.beam.material[1].opacity = 0.5 + 0.5 * wave;
  }

  let reloadInFlight = false;
  async function reloadFlowData() {
    if (reloadInFlight) return false;
    reloadInFlight = true;
    dom.reloadButton.disabled = true;
    dom.reloadButton.textContent = 'Reloading…';

    try {
      const nextConfig = await fetchFlowData(FLOW_DATA_PATH);
      activeConfig = nextConfig;
      player.reloadConfig(nextConfig);
      updateUI();
      setNotice(`Data reloaded · ${nextConfig.tubes.length} tubes · flow-rates.json`, 'success');
      return true;
    } catch (error) {
      setNotice(
        `Reload rejected — active scene and playback unchanged. ${error.message}`,
        'error'
      );
      return false;
    } finally {
      dom.reloadButton.disabled = false;
      dom.reloadButton.textContent = 'Reload Data';
      reloadInFlight = false;
    }
  }

  dom.playPauseButton.addEventListener('click', () => {
    player.toggle();
    updateUI();
  });

  dom.stepButton.addEventListener('click', () => {
    player.step();
    updateUI();
  });

  dom.resetButton.addEventListener('click', () => {
    player.reset();
    updateAlertBeam(player.elapsedSeconds);
    updateUI();
  });

  dom.directionForward.addEventListener('click', () => {
    player.setDirection('forward');
    updateUI();
  });

  dom.directionReverse.addEventListener('click', () => {
    player.setDirection('reverse');
    updateUI();
  });

  dom.speedRange.addEventListener('input', (event) => {
    const speed = Number.parseFloat(event.target.value);
    if (Number.isFinite(speed) && speed > 0) {
      player.setSpeed(speed);
      updateUI();
    }
  });

  dom.reloadButton.addEventListener('click', reloadFlowData);

  function handleResize() {
    const size = gvo.resize();
    composer.resize(size.width, size.height, size.pixelRatio);
    updateLabelScale();
    updateUI();
  }
  window.addEventListener('resize', handleResize);

  if (startupFlow.error) {
    setNotice(
      `Startup flow data rejected — using built-in defaults. ${startupFlow.error.message}`,
      'error'
    );
  } else {
    setNotice(`Data loaded · ${activeConfig.tubes.length} tubes · flow-rates.json`, 'success');
  }

  window.__networkFlowPlayer = {
    getState() {
      return {
        ...player.getState(),
        config: activeConfig.tubes.map((tube) => ({ ...tube })),
      };
    },
    getOffsets() {
      return player.getOffsets();
    },
    getConfig() {
      return activeConfig.tubes.map((tube) => ({ ...tube }));
    },
    getScene() {
      return {
        scene: gvo.scene,
        normalScene: gvo.normalScene,
        camera: gvo.camera,
        controls: gvo.controls,
        renderer: gvo.renderer,
        bloomComposer: composer.bloomComposer,
        finalComposer: composer.finalComposer,
        beam: normalScene.beam,
        labelSprites: normalScene.labelSprites,
        tubes,
      };
    },
    play() {
      player.play();
      updateUI();
    },
    pause() {
      player.pause();
      updateUI();
    },
    toggle() {
      player.toggle();
      updateUI();
    },
    step() {
      player.step();
      updateUI();
    },
    reset() {
      player.reset();
      updateAlertBeam(player.elapsedSeconds);
      updateUI();
    },
    setDirection(direction) {
      player.setDirection(direction);
      updateUI();
    },
    setSpeed(speed) {
      const value = Number(speed);
      if (Number.isFinite(value) && value > 0) {
        player.setSpeed(value);
        updateUI();
      }
    },
    reloadData: reloadFlowData,
  };

  updateLabelScale();
  updateAlertBeam(player.elapsedSeconds);
  updateUI();

  let lastTimestamp = performance.now();
  let lastReadoutUpdate = 0;
  let hasRendered = false;

  function renderFrame(timestamp) {
    const deltaSeconds = Math.max(0, (timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;

    if (player.playing) {
      player.advance(deltaSeconds);
    }

    updateAlertBeam(player.elapsedSeconds);
    gvo.controls.update();
    renderWithSelectiveBloom(deltaSeconds);

    if (timestamp - lastReadoutUpdate > 80) {
      updateUI();
      lastReadoutUpdate = timestamp;
    }

    if (!hasRendered) {
      hasRendered = true;
      document.body.dataset.ready = 'true';
      dom.app.dataset.ready = 'true';
      dom.loadingOverlay.classList.add('is-hidden');
      window.dispatchEvent(new CustomEvent('network-flow-ready'));
    }
  }

  lastTimestamp = performance.now();
  gvo.renderer.setAnimationLoop(renderFrame);
}

bootstrap().catch((error) => {
  console.error('Failed to initialise network flow player:', error);
  document.body.dataset.ready = 'error';
  if (dom.loadingText) {
    dom.loadingText.textContent = 'Unable to initialise WebGL scene.';
  }
  setNotice(`Initialisation failed: ${error.message}`, 'error');
});
