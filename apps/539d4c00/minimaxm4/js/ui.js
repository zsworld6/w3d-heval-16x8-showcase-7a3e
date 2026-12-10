/**
 * DOM layer: model selector, timeline transport, route editor, loaders,
 * viewport toolbar and toasts. All engine/player state changes flow through
 * here so the controls and the 3D scene can never disagree.
 */

import { THREE } from './lib/three-deps.js';
import {
  DEMO_DEFINITIONS,
  defaultRouteForObject,
  disposeObject,
  isSupportedModel,
  loadModelFromUrl,
  uniqueId,
} from './models.js';
import { describeRoute, formatSeconds, routeDuration, segmentAt, serializeRoute } from './route.js';

function setText(element, text) {
  if (element.__wreText === text) return;
  element.__wreText = text;
  element.textContent = text;
}

function messageOf(error) {
  if (!error) return 'unknown error';
  return error.message ? error.message : String(error);
}

export class EngineUI {
  constructor({ engine, registry, player }) {
    this.engine = engine;
    this.registry = registry;
    this.player = player;

    this.selectedId = null;
    this.playAll = false;
    this.scrubbing = false;
    this.editorDirty = false;

    const byId = (id) => document.getElementById(id);
    this.el = {
      modelSelect: byId('model-select'),
      modelCount: byId('model-count'),
      removeModelBtn: byId('remove-model-btn'),
      loadDemoBtn: byId('load-route-demo'),
      sampleModelBtn: byId('sample-model-btn'),
      fileInput: byId('model-file'),
      urlInput: byId('model-url'),
      loadUrlBtn: byId('load-url-btn'),
      modelsStatus: byId('models-status'),

      routeBadge: byId('route-badge'),
      slider: byId('time-slider'),
      timeReadout: byId('time-readout'),
      segmentReadout: byId('segment-readout'),
      playBtn: byId('play-btn'),
      pauseBtn: byId('pause-btn'),
      restartBtn: byId('restart-btn'),
      loopToggle: byId('loop-toggle'),
      playAllToggle: byId('play-all-toggle'),
      routeJson: byId('route-json'),
      applyRouteBtn: byId('apply-route'),
      revertRouteBtn: byId('revert-route'),
      routeError: byId('route-error'),
      routeSuccess: byId('route-success'),
      transformReadout: byId('transform-readout'),

      skyboxBtn: byId('toggle-skybox'),
      gridBtn: byId('toggle-grid'),
      themeBtn: byId('toggle-theme'),
      screenshotBtn: byId('screenshot-btn'),

      panel: byId('panel'),
      panelToggle: byId('panel-toggle'),
      emptyState: byId('empty-state'),
      bootLoader: byId('boot-loader'),
      toastHost: byId('toast-host'),
    };

    this.bindEvents();
    this.refreshModels();
    this.syncRoutePanel();
  }

  /* ───────────────────────── helpers ───────────────────────── */

  /** Flags the editor as holding edits that have not been applied yet. */
  setEditorDirty(dirty) {
    this.editorDirty = Boolean(dirty);
    this.el.routeJson.dataset.dirty = dirty ? 'true' : 'false';
  }

  currentModel() {
    return this.selectedId ? this.registry.get(this.selectedId) : null;
  }

  toast(message, kind) {
    const host = this.el.toastHost;
    const node = document.createElement('div');
    node.className = kind === 'error' ? 'toast toast--error' : 'toast';
    node.textContent = message;
    host.appendChild(node);
    while (host.children.length > 3) host.firstChild.remove();
    setTimeout(() => node.remove(), 4600);
  }

  setModelsStatus(message, isError = false) {
    const element = this.el.modelsStatus;
    element.textContent = message || '';
    element.classList.toggle('status--error', Boolean(isError));
  }

  showRouteError(message) {
    this.el.routeSuccess.hidden = true;
    this.el.routeSuccess.textContent = '';
    this.el.routeError.textContent = message;
    this.el.routeError.hidden = false;
  }

  showRouteSuccess(message) {
    this.el.routeError.hidden = true;
    this.el.routeError.textContent = '';
    this.el.routeSuccess.textContent = message;
    this.el.routeSuccess.hidden = false;
  }

  clearRouteMessages() {
    this.el.routeError.hidden = true;
    this.el.routeError.textContent = '';
    this.el.routeSuccess.hidden = true;
    this.el.routeSuccess.textContent = '';
  }

  /* ───────────────────────── selection ───────────────────────── */

  refreshModels() {
    const models = this.registry.list();
    const select = this.el.modelSelect;
    select.textContent = '';

    if (models.length === 0) {
      const option = document.createElement('option');
      option.value = '';
      option.textContent = 'No models loaded';
      select.appendChild(option);
      select.disabled = true;
    } else {
      select.disabled = false;
      for (const model of models) {
        const option = document.createElement('option');
        option.value = model.id;
        option.textContent = model.id;
        select.appendChild(option);
      }
    }

    setText(this.el.modelCount, `${models.length} loaded`);
    this.el.emptyState.hidden = models.length > 0;

    const stillValid = this.selectedId && this.registry.has(this.selectedId);
    this.selectModel(stillValid ? this.selectedId : models.length ? models[0].id : null);
  }

  selectModel(id) {
    const model = id ? this.registry.get(id) : null;
    const nextId = model ? model.id : null;
    const changed = nextId !== this.selectedId;
    this.selectedId = nextId;

    this.engine.setSelectedObject(model ? model.object : null);
    if (this.el.modelSelect.value !== (nextId || '')) this.el.modelSelect.value = nextId || '';

    if (changed) {
      this.el.routeJson.value = model ? serializeRoute(model.route) : '';
      this.setEditorDirty(false);
      this.clearRouteMessages();
    }

    this.syncRoutePanel();
    this.updateReadouts();
  }

  /* ───────────────────────── route panel ───────────────────────── */

  syncRoutePanel() {
    const model = this.currentModel();
    const duration = model && model.route ? routeDuration(model.route) : 0;
    const playable = Boolean(model && model.route && duration > 0);

    this.el.slider.disabled = !playable;
    this.el.slider.max = playable ? String(duration) : '1';
    this.el.playBtn.disabled = !playable;
    this.el.pauseBtn.disabled = !playable;
    this.el.restartBtn.disabled = !playable;
    this.el.loopToggle.disabled = !model || !model.route;
    this.el.loopToggle.checked = Boolean(model && model.loop);
    this.el.removeModelBtn.disabled = !model;
  }

  segmentText(model) {
    if (!model || !model.route) return '—';
    const segment = segmentAt(model.route, model.time);
    if (segment.kind === 'between') {
      return `keyframe ${segment.index + 1} → ${segment.index + 2} · ${Math.round(segment.alpha * 100)}%`;
    }
    if (segment.kind === 'before') return 'holding the first keyframe';
    if (segment.kind === 'after') return 'at the last keyframe';
    if (segment.kind === 'single') return 'single keyframe';
    return '—';
  }

  updateReadouts() {
    const model = this.currentModel();
    const duration = model && model.route ? routeDuration(model.route) : 0;
    const time = model ? model.time : 0;

    setText(this.el.timeReadout, `${formatSeconds(time)} s / ${formatSeconds(duration)} s`);
    setText(this.el.segmentReadout, this.segmentText(model));

    if (model && !this.scrubbing) {
      const rounded = Math.round(time * 100) / 100;
      if (Number(this.el.slider.value) !== rounded) this.el.slider.value = String(rounded);
    }

    if (model) {
      const state = model.playing ? 'playing' : model.manual ? 'moved by hand' : 'paused';
      setText(this.el.routeBadge, `${model.id} · ${state}`);
      this.el.routeBadge.classList.toggle('badge--live', model.playing);

      const { position, rotation, scale } = model.object;
      setText(
        this.el.transformReadout,
        `position (${position.x.toFixed(2)}, ${position.y.toFixed(2)}, ${position.z.toFixed(2)}) · ` +
          `rotation (${rotation.x.toFixed(2)}, ${rotation.y.toFixed(2)}, ${rotation.z.toFixed(2)}) · ` +
          `scale (${scale.x.toFixed(2)}, ${scale.y.toFixed(2)}, ${scale.z.toFixed(2)})` +
          (model.manual ? ' · moved by hand' : ''),
      );
    } else {
      setText(this.el.routeBadge, 'No model');
      this.el.routeBadge.classList.remove('badge--live');
      setText(
        this.el.transformReadout,
        'position (0.00, 0.00, 0.00) · rotation (0.00, 0.00, 0.00) · scale (1.00, 1.00, 1.00)',
      );
    }
  }

  /* ───────────────────────── events ───────────────────────── */

  bindEvents() {
    const el = this.el;

    this.registry.subscribe(() => this.refreshModels());

    this.player.subscribe((type) => {
      if (type === 'ended') {
        const model = this.currentModel();
        if (model && !model.playing) this.toast(`${model.id} reached the end of its route.`);
      }
    });

    el.modelSelect.addEventListener('change', () => {
      this.selectModel(el.modelSelect.value || null);
    });

    el.removeModelBtn.addEventListener('click', () => this.removeSelectedModel());
    el.loadDemoBtn.addEventListener('click', () => this.loadRouteDemo());
    el.sampleModelBtn.addEventListener('click', () => {
      this.loadFromUrl('./assets/duck_model.glb', 'duck_model.glb');
    });

    el.fileInput.addEventListener('change', () => {
      this.loadFiles(el.fileInput.files);
      el.fileInput.value = '';
    });

    el.loadUrlBtn.addEventListener('click', () => {
      const url = el.urlInput.value.trim();
      if (!url) {
        this.setModelsStatus('Enter a model URL first.', true);
        return;
      }
      const name = url.split('/').pop().split('?')[0] || url;
      this.loadFromUrl(url, name);
    });

    el.urlInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') el.loadUrlBtn.click();
    });

    el.playBtn.addEventListener('click', () => this.transport('play'));
    el.pauseBtn.addEventListener('click', () => this.transport('pause'));
    el.restartBtn.addEventListener('click', () => this.transport('restart'));

    el.slider.addEventListener('pointerdown', () => {
      this.scrubbing = true;
    });
    const endScrub = () => {
      this.scrubbing = false;
    };
    el.slider.addEventListener('pointerup', endScrub);
    el.slider.addEventListener('pointercancel', endScrub);
    el.slider.addEventListener('change', endScrub);
    el.slider.addEventListener('input', () => {
      const model = this.currentModel();
      if (!model) return;
      this.player.seek(model.id, Number(el.slider.value));
      this.updateReadouts();
    });

    el.loopToggle.addEventListener('change', () => {
      const model = this.currentModel();
      if (!model) return;
      this.player.setLoop(model.id, el.loopToggle.checked);
    });

    el.playAllToggle.addEventListener('change', () => {
      this.playAll = el.playAllToggle.checked;
    });

    el.routeJson.addEventListener('input', () => {
      this.setEditorDirty(true);
    });

    el.applyRouteBtn.addEventListener('click', () => this.applyRouteFromEditor());
    el.revertRouteBtn.addEventListener('click', () => this.revertEditor());

    el.skyboxBtn.addEventListener('click', () => {
      const next = !this.engine.skyboxVisible;
      this.engine.setSkyboxVisible(next);
      el.skyboxBtn.setAttribute('aria-pressed', String(next));
      this.toast(next ? 'Skybox enabled.' : 'Skybox hidden.');
    });

    el.gridBtn.addEventListener('click', () => {
      const next = !this.engine.gridVisible;
      this.engine.setGridVisible(next);
      el.gridBtn.setAttribute('aria-pressed', String(next));
    });

    el.themeBtn.addEventListener('click', () => {
      const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
      const next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      this.engine.setTheme(next);
      this.toast(next === 'dark' ? 'Dark theme.' : 'Light theme.');
    });

    el.screenshotBtn.addEventListener('click', () => this.takeScreenshot());

    el.panelToggle.addEventListener('click', () => {
      const collapsed = el.panel.classList.toggle('panel--collapsed');
      el.panelToggle.setAttribute('aria-expanded', String(!collapsed));
    });

    this.engine.onPick = (object) => {
      if (!object) return;
      const model = this.registry.list().find((entry) => entry.object === object);
      if (model && model.id !== this.selectedId) this.selectModel(model.id);
    };

    this.engine.onDragStart = () => {
      const model = this.currentModel();
      if (model) this.player.markManual(model.id);
      this.syncRoutePanel();
    };
  }

  /* ───────────────────────── transport ───────────────────────── */

  transport(action) {
    const selected = this.currentModel();
    const targets = this.playAll ? this.registry.list() : selected ? [selected] : [];
    if (targets.length === 0) {
      this.toast('No model selected: load a model first.', 'error');
      return;
    }

    let changed = 0;
    for (const model of targets) {
      const ok =
        action === 'play'
          ? this.player.play(model.id)
          : action === 'pause'
            ? this.player.pause(model.id)
            : this.player.restart(model.id);
      if (ok) changed += 1;
    }

    if (action === 'play' && changed === 0) {
      this.toast('This route has no duration to play.', 'error');
    }

    this.syncRoutePanel();
    this.updateReadouts();
  }

  /* ───────────────────────── route editor ───────────────────────── */

  applyRouteFromEditor() {
    const model = this.currentModel();
    const result = this.player.applyRoute(model ? model.id : null, this.el.routeJson.value);

    if (!result.ok) {
      // Nothing was mutated: the model keeps its previous route, time and pose.
      this.showRouteError(result.error);
      return;
    }

    this.setEditorDirty(false);
    const info = describeRoute(result.route);
    this.showRouteSuccess(
      `Route applied to ${model.id}: ${info.keyframes} keyframe${info.keyframes === 1 ? '' : 's'}, ${formatSeconds(
        info.duration,
      )} s.`,
    );
    this.syncRoutePanel();
    this.updateReadouts();
  }

  revertEditor() {
    const model = this.currentModel();
    this.el.routeJson.value = model ? serializeRoute(model.route) : '';
    this.setEditorDirty(false);
    this.clearRouteMessages();
  }

  /* ───────────────────────── loading ───────────────────────── */

  loadRouteDemo() {
    const added = [];
    const skipped = [];

    for (const definition of DEMO_DEFINITIONS) {
      if (this.registry.has(definition.id)) {
        skipped.push(definition.id);
        continue;
      }
      const object = definition.build();
      const model = this.registry.add({
        id: definition.id,
        name: definition.name,
        kind: 'demo',
        object,
        route: definition.defaultRoute(),
      });
      if (!model) continue;
      this.engine.addModel(model);
      this.player.applyPose(model);
      added.push(model.id);
    }

    if (added.length > 0 && !this.selectedId) this.selectModel(added[0]);

    let message;
    if (added.length === 0) {
      message = `Demo models already loaded (${skipped.join(', ')}) — no duplicates created.`;
    } else if (skipped.length === 0) {
      message = `Added ${added.join(' and ')} with default routes.`;
    } else {
      message = `Added ${added.join(', ')}. ${skipped.join(', ')} already loaded.`;
    }

    this.setModelsStatus(message);
    this.toast(message);
    return { added, skipped };
  }

  registerLoadedModel(object, name, kind) {
    const id = uniqueId(name, this.registry);
    const model = this.registry.add({
      id,
      name,
      kind,
      object,
      route: defaultRouteForObject(object),
    });
    if (!model) return null;

    this.engine.addModel(model);
    this.player.applyPose(model);
    this.engine.fitCameraToObject(object);
    this.selectModel(model.id);
    return model;
  }

  async loadFromUrl(url, name) {
    this.setModelsStatus(`Loading ${name}…`);
    try {
      const object = await loadModelFromUrl(url, { name });
      const model = this.registerLoadedModel(object, name, 'url');
      if (model) {
        const message = `Loaded ${name} as "${model.id}".`;
        this.setModelsStatus(message);
        this.toast(message);
      }
    } catch (error) {
      const message = `Could not load ${name}: ${messageOf(error)}`;
      this.setModelsStatus(message, true);
      this.toast(message, 'error');
    }
  }

  async loadFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const blobUrls = new Map();
    for (const file of files) blobUrls.set(file.name.toLowerCase(), URL.createObjectURL(file));

    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      const base = decodeURIComponent(url.split('/').pop().split('?')[0]).toLowerCase();
      return blobUrls.get(base) || url;
    });

    const modelFiles = files.filter((file) => isSupportedModel(file.name));
    if (modelFiles.length === 0) {
      this.setModelsStatus(
        'Unsupported file. Use .glb, .gltf, .obj, .fbx or .splat.',
        true,
      );
      setTimeout(() => {
        for (const url of blobUrls.values()) URL.revokeObjectURL(url);
      }, 1000);
      return;
    }

    this.setModelsStatus(`Loading ${modelFiles.length} file(s)…`);
    const loaded = [];
    const failed = [];

    for (const file of modelFiles) {
      try {
        const object = await loadModelFromUrl(blobUrls.get(file.name.toLowerCase()), {
          name: file.name,
          manager,
        });
        const model = this.registerLoadedModel(object, file.name, 'file');
        if (model) loaded.push(model.id);
      } catch (error) {
        failed.push(`${file.name}: ${messageOf(error)}`);
      }
    }

    setTimeout(() => {
      for (const url of blobUrls.values()) URL.revokeObjectURL(url);
    }, 10000);

    if (failed.length > 0) {
      const message = `Could not load ${failed.join(' · ')}`;
      this.setModelsStatus(message, true);
      this.toast(message, 'error');
    } else if (loaded.length > 0) {
      const message = `Loaded ${loaded.join(', ')}.`;
      this.setModelsStatus(message);
      this.toast(message);
    }
  }

  removeSelectedModel() {
    const model = this.currentModel();
    if (!model) return;
    this.engine.removeModel(model);
    disposeObject(model.object);
    this.selectedId = null;
    this.registry.remove(model.id);
    this.setModelsStatus(`Removed ${model.id}.`);
    this.refreshModels();
  }

  /* ───────────────────────── misc ───────────────────────── */

  async takeScreenshot() {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `web-render-engine-${stamp}.png`;
    try {
      const result = await this.engine.captureScreenshot(filename);
      const message = `Saved ${result.filename} (${Math.max(1, Math.round(result.bytes / 1024))} kB).`;
      this.toast(message);
      if (window.webRenderEngine) window.webRenderEngine.lastScreenshot = result;
      return result;
    } catch (error) {
      const message = `Screenshot failed: ${messageOf(error)}`;
      this.toast(message, 'error');
      return null;
    }
  }

  hideBootLoader() {
    if (this.el.bootLoader) this.el.bootLoader.hidden = true;
  }
}
