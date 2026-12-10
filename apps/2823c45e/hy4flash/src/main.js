import Gvo from './scene/Gvo.js';
import installCreateMethods from './scene/create.js';
import { createSceneGroups } from './scene/groups.js';
import { createComposer } from './scene/composer.js';
import { loadFontFace } from './scene/util.js';
import {
  defaultConfig,
  fetchFlowConfig,
  TUBE_IDS,
  wrapUnit,
} from './player/flowData.js';

const elements = {
  frame: document.getElementById('canvas-frame'),
  loading: document.getElementById('loading'),
  playPause: document.getElementById('playPause'),
  playPauseIcon: document.getElementById('playPauseIcon'),
  playPauseText: document.getElementById('playPauseText'),
  step: document.getElementById('step'),
  reset: document.getElementById('reset'),
  direction: document.getElementById('direction'),
  speed: document.getElementById('speed'),
  reloadData: document.getElementById('reloadData'),
  state: document.getElementById('stateValue'),
  frameValue: document.getElementById('frameValue'),
  directionValue: document.getElementById('directionValue'),
  speedValue: document.getElementById('speedValue'),
  rateSummary: document.getElementById('rateSummary'),
  dataMessage: document.getElementById('dataMessage'),
};

function setDataMessage(message, tone = '') {
  elements.dataMessage.textContent = message;
  elements.dataMessage.className = `data-line${tone ? ` ${tone}` : ''}`;
}

async function boot() {
  installCreateMethods(Gvo);

  let initialConfig;
  try {
    initialConfig = await fetchFlowConfig();
  } catch (error) {
    initialConfig = defaultConfig();
    setDataMessage(`Startup data unavailable (${error.message}); using built-in defaults.`, 'error');
  }

  await loadFontFace();

  const gvo = new Gvo(elements.frame);
  const groups = await createSceneGroups(gvo);
  gvo.scene.add(groups.sceneGroupA, groups.sceneGroupB);
  gvo.normalScene.add(groups.normalGroup);

  const composer = createComposer(gvo, Gvo.BlackBasicMaterial);
  const bloomLayer = gvo.createLayer(1);
  const savedMaterials = {};

  const tubes = groups.tubes.map((tube) => ({
    ...tube,
    rate: 0,
    initialOffset: 0,
    offset: 0,
  }));
  const tubesById = new Map(tubes.map((tube) => [tube.id, tube]));

  const player = {
    isPlaying: true,
    direction: 1,
    speed: 1,
    elapsedFrames: 0,
    flowFrames: 0,
    frameRate: initialConfig.frameRate,
    config: initialConfig,
  };

  function updateOffsets() {
    for (const tube of tubes) {
      tube.offset = wrapUnit(tube.initialOffset + tube.rate * player.flowFrames);
      tube.texture.offset.x = tube.offset;
    }
  }

  function updateRateSummary() {
    const rates = TUBE_IDS.map((id) => tubesById.get(id).rate);
    const min = Math.min(...rates);
    const max = Math.max(...rates);
    elements.rateSummary.textContent =
      `${tubes.length} tubes · ${min.toFixed(3)}–${max.toFixed(3)} /frame · ` +
      `${player.frameRate} fps`;
  }

  function applyConfig(config, message) {
    player.config = config;
    player.frameRate = config.frameRate;
    for (const entry of config.tubes) {
      const tube = tubesById.get(entry.id);
      tube.rate = entry.rate;
      tube.initialOffset = entry.initialOffset;
    }
    player.elapsedFrames = 0;
    player.flowFrames = 0;
    updateOffsets();
    updateRateSummary();
    updateStatus();
    if (message) setDataMessage(message, 'success');
  }

  function updateStatus() {
    elements.state.textContent = player.isPlaying ? 'Playing' : 'Paused';
    elements.frameValue.textContent = Math.round(player.elapsedFrames).toLocaleString('en-US');
    elements.directionValue.textContent = player.direction > 0 ? 'Forward' : 'Reverse';
    elements.speedValue.textContent = `${player.speed}×`;
    elements.playPauseIcon.textContent = player.isPlaying ? 'Ⅱ' : '▶';
    elements.playPauseText.textContent = player.isPlaying ? 'Pause' : 'Play';
    elements.playPause.setAttribute('aria-pressed', String(player.isPlaying));
  }

  function setPlaying(next) {
    player.isPlaying = next;
    updateStatus();
  }

  function stepFrame() {
    if (player.isPlaying) setPlaying(false);
    player.elapsedFrames += 1;
    player.flowFrames += player.direction;
    updateOffsets();
    updateStatus();
  }

  function reset() {
    player.elapsedFrames = 0;
    player.flowFrames = 0;
    setPlaying(false);
    updateOffsets();
    updateStatus();
  }

  async function reloadData() {
    try {
      const config = await fetchFlowConfig();
      applyConfig(config, `Loaded ${config.tubes.length} tubes · ${config.source}`);
    } catch (error) {
      setDataMessage(`Reload rejected: ${error.message} Scene unchanged.`, 'error');
    }
  }

  function readState() {
    return {
      playing: player.isPlaying,
      direction: player.direction,
      speed: player.speed,
      frameRate: player.frameRate,
      elapsedFrames: player.elapsedFrames,
      elapsedSeconds: player.elapsedFrames / player.frameRate,
      flowFrames: player.flowFrames,
      playheadFrames: player.flowFrames,
      source: player.config.source,
      tubes: tubes.map((tube) => ({
        id: tube.id,
        rate: tube.rate,
        initialOffset: tube.initialOffset,
        offset: tube.offset,
      })),
    };
  }

  applyConfig(initialConfig, `Loaded ${initialConfig.tubes.length} tubes · ${initialConfig.source}`);

  elements.playPause.addEventListener('click', () => setPlaying(!player.isPlaying));
  elements.step.addEventListener('click', stepFrame);
  elements.reset.addEventListener('click', reset);
  elements.reloadData.addEventListener('click', reloadData);
  elements.direction.addEventListener('change', (event) => {
    player.direction = Number(event.target.value) < 0 ? -1 : 1;
    updateStatus();
  });
  elements.speed.addEventListener('change', (event) => {
    const speed = Number(event.target.value);
    player.speed = Number.isFinite(speed) && speed > 0 ? speed : 1;
    updateStatus();
  });

  window.addEventListener('resize', () => {
    const width = Math.max(elements.frame.clientWidth, 1);
    const height = Math.max(elements.frame.clientHeight, 1);
    gvo.resize(width, height);
    composer.resize(width, height);
  });

  window.flowPlayer = {
    getState: readState,
    play: () => setPlaying(true),
    pause: () => setPlaying(false),
    step: stepFrame,
    reset,
    reloadData,
    setDirection: (direction) => {
      player.direction = direction < 0 ? -1 : 1;
      elements.direction.value = String(player.direction);
      updateStatus();
    },
    setSpeed: (speed) => {
      player.speed = speed > 0 ? speed : 1;
      elements.speed.value = String(player.speed);
      updateStatus();
    },
  };

  let lastTimestamp = null;
  let statusFrame = -1;

  function renderScene() {
    gvo.scene.traverse(composer.darkenNonBloomed(bloomLayer, savedMaterials));
    composer.bloomComposer.render();
    gvo.scene.traverse(composer.restoreMaterial(savedMaterials));
    composer.finalComposer.render();
  }

  function animate(timestamp) {
    requestAnimationFrame(animate);

    const deltaSeconds = lastTimestamp === null ? 0 : Math.min((timestamp - lastTimestamp) / 1000, 0.1);
    lastTimestamp = timestamp;

    if (player.isPlaying && deltaSeconds > 0) {
      const frames = deltaSeconds * player.frameRate;
      player.elapsedFrames += frames;
      player.flowFrames += player.direction * player.speed * frames;
      updateOffsets();
    }

    groups.beam.material[1].opacity = 0.5 + 0.5 * Math.cos((timestamp * Math.PI) / 1000);
    gvo.controls.update();
    renderScene();

    const roundedFrame = Math.round(player.elapsedFrames);
    if (roundedFrame !== statusFrame) {
      statusFrame = roundedFrame;
      elements.frameValue.textContent = roundedFrame.toLocaleString('en-US');
    }
  }

  requestAnimationFrame(animate);
  requestAnimationFrame(() => {
    elements.loading.classList.add('hidden');
    window.setTimeout(() => elements.loading.remove(), 600);
  });
}

boot().catch((error) => {
  console.error(error);
  setDataMessage(`Scene failed to initialize: ${error.message}`, 'error');
  elements.loading.textContent = 'Scene unavailable';
});
