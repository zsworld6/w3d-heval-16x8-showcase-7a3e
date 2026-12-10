/**
 * Deterministic keyframe-route player.
 *
 * Each model owns an independent timeline (route, playhead, loop flag, play
 * state). The pose of a model is always a pure function of its route and its
 * playhead: `evaluateRoute(route, time)` is recomputed from scratch on every
 * update, so playback can never drift away from the keyframes.
 *
 * Only `object.position` is ever written — rotation and scale are never touched.
 */

import { evaluateRoute, parseRoute, routeDuration } from './route.js';

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export class RoutePlayer {
  constructor(registry) {
    this.registry = registry;
    this.listeners = new Set();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(type, model) {
    for (const listener of this.listeners) listener(type, model);
  }

  /** Writes the interpolated translation for the model's current playhead. */
  applyPose(model) {
    if (!model || !model.route || model.manual) return;
    const position = evaluateRoute(model.route, model.time);
    model.object.position.set(position[0], position[1], position[2]);
  }

  /** Advances a playing timeline to `now` (milliseconds, performance.now() base). */
  advance(model, now) {
    const duration = routeDuration(model.route);
    let time = model.anchorTime + Math.max(0, now - model.anchorWall) / 1000;
    let finished = false;

    if (time >= duration) {
      if (model.loop && duration > 0) {
        time %= duration;
        model.anchorWall = now;
        model.anchorTime = time;
      } else {
        time = duration;
        model.playing = false;
        finished = true;
      }
    }

    model.time = time;
    return finished;
  }

  /** Called once per rendered frame. */
  update(now = performance.now()) {
    for (const model of this.registry.list()) {
      if (!model.playing || !model.route) continue;
      const finished = this.advance(model, now);
      this.applyPose(model);
      if (finished) this.emit('ended', model);
    }
  }

  play(id) {
    const model = this.registry.get(id);
    if (!model || !model.route) return false;
    const duration = routeDuration(model.route);
    if (!(duration > 0)) return false;

    if (model.time >= duration) model.time = 0;
    model.manual = false;
    model.playing = true;
    model.anchorWall = performance.now();
    model.anchorTime = model.time;
    this.applyPose(model);
    this.emit('play', model);
    return true;
  }

  pause(id) {
    const model = this.registry.get(id);
    if (!model) return false;
    if (model.playing) this.advance(model, performance.now());
    model.playing = false;
    this.applyPose(model);
    this.emit('pause', model);
    return true;
  }

  /** Jumps back to t = 0 and stops. */
  restart(id) {
    const model = this.registry.get(id);
    if (!model) return false;
    model.playing = false;
    model.time = 0;
    model.manual = false;
    this.applyPose(model);
    this.emit('restart', model);
    return true;
  }

  /** Moves the playhead (scrubbing pauses playback so the pose is exact). */
  seek(id, time) {
    const model = this.registry.get(id);
    if (!model) return false;
    const duration = routeDuration(model.route);
    model.playing = false;
    model.manual = false;
    model.time = clamp(Number.isFinite(time) ? time : 0, 0, duration);
    this.applyPose(model);
    this.emit('seek', model);
    return true;
  }

  setLoop(id, value) {
    const model = this.registry.get(id);
    if (!model) return false;
    model.loop = Boolean(value);
    this.emit('loop', model);
    return true;
  }

  /** Marks the model as moved by hand (translation gizmo) until the route resumes. */
  markManual(id) {
    const model = this.registry.get(id);
    if (!model) return false;
    if (model.playing) this.pause(id);
    model.manual = true;
    this.emit('manual', model);
    return true;
  }

  /**
   * Validates route JSON and applies it to one model.
   * On any problem nothing at all is mutated and the error is returned.
   */
  applyRoute(id, text) {
    const model = this.registry.get(id);
    if (!model) {
      return { ok: false, error: 'No model selected: load a model first, then apply a route.' };
    }

    const result = parseRoute(text);
    if (!result.ok) return result;

    model.route = result.route;
    model.manual = false;
    const duration = routeDuration(model.route);
    if (model.time > duration) model.time = duration;
    if (model.playing) {
      model.anchorWall = performance.now();
      model.anchorTime = model.time;
    }
    this.applyPose(model);
    this.emit('route', model);
    return { ok: true, route: result.route };
  }
}
