/**
 * Entry point: wires the render engine, the model registry, the route player
 * and the DOM controls together, then starts the frame loop.
 */

import { THREE, threeSource } from './lib/three-deps.js';
import { RenderEngine } from './engine.js';
import { ModelRegistry } from './models.js';
import { RoutePlayer } from './player.js';
import { EngineUI } from './ui.js';
import { evaluateRoute, parseRoute, routeDuration, serializeRoute } from './route.js';

function snapshot(model) {
  const { position, rotation, scale } = model.object;
  return {
    id: model.id,
    name: model.name,
    kind: model.kind,
    route: model.route ? JSON.parse(JSON.stringify(model.route)) : null,
    duration: routeDuration(model.route),
    time: model.time,
    playing: model.playing,
    loop: model.loop,
    manual: model.manual,
    position: [position.x, position.y, position.z],
    rotation: [rotation.x, rotation.y, rotation.z],
    scale: [scale.x, scale.y, scale.z],
  };
}

function boot() {
  const canvas = document.getElementById('scene-canvas');
  const container = document.getElementById('viewport');

  const registry = new ModelRegistry();
  const player = new RoutePlayer(registry);
  const engine = new RenderEngine({ canvas, container, registry });
  const ui = new EngineUI({ engine, registry, player });

  engine.onFrame = () => {
    player.update(performance.now());
    ui.updateReadouts();
  };
  engine.start();
  ui.hideBootLoader();

  // Small inspection API: handy for debugging and for deterministic checks.
  window.webRenderEngine = {
    version: '1.0.0',
    three: { revision: THREE.REVISION, source: threeSource },
    engine,
    registry,
    player,
    ui,
    getModels: () => registry.list().map(snapshot),
    getModel: (id) => {
      const model = registry.get(id);
      return model ? snapshot(model) : null;
    },
    getSelectedId: () => ui.selectedId,
    selectModel: (id) => ui.selectModel(id),
    loadRouteDemo: () => ui.loadRouteDemo(),
    play: (id) => player.play(id ?? ui.selectedId),
    pause: (id) => player.pause(id ?? ui.selectedId),
    restart: (id) => player.restart(id ?? ui.selectedId),
    seek: (id, time) => player.seek(id ?? ui.selectedId, time),
    applyRoute: (id, text) => player.applyRoute(id ?? ui.selectedId, text),
    evaluateRoute,
    parseRoute,
    routeDuration,
    serializeRoute,
    lastScreenshot: null,
  };

  if (window.__wre && window.__wre.boot) window.__wre.boot.booted = true;
  document.documentElement.dataset.engine = 'ready';
}

try {
  boot();
} catch (error) {
  const message = error && error.message ? error.message : String(error);
  console.error('[wre] boot failed', error);
  if (typeof window.__wreShowBootError === 'function') {
    window.__wreShowBootError(`The render engine could not start: ${message}`);
  }
}
