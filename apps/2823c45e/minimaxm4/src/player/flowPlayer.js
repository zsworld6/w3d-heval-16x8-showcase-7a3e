/**
 * Deterministic playback clock for the tube flow.
 *
 * The player owns a single playback clock (`elapsed`, in seconds) and a signed
 * travel accumulator (`travel` = integral of direction x speed over that clock).
 * Tube texture offsets are a pure function of the active configuration and the
 * travel value, so pausing freezes them, stepping advances exactly one frame and
 * resetting restores the configured initial offsets.
 */

import { PLAYBACK } from '../config.js';

const BEAM_PERIOD_SECONDS = 2;
const BEAM_MIN_OPACITY = 0.35;

/** Texture offset of one tube for a given travel value. */
export function computeTubeOffset(tube, travel) {
  return tube.offset - tube.rate * travel;
}

/** Alert-beam opacity for a given playback time (never fully transparent). */
export function computeBeamOpacity(elapsed) {
  const wave = Math.cos((2 * Math.PI * elapsed) / BEAM_PERIOD_SECONDS);
  return (1 + BEAM_MIN_OPACITY) / 2 + ((1 - BEAM_MIN_OPACITY) / 2) * wave;
}

function clampSpeed(speed) {
  const { min, max } = PLAYBACK.speed;
  if (!Number.isFinite(speed)) return PLAYBACK.speed.initial;
  return Math.min(max, Math.max(min, speed));
}

export class FlowPlayer {
  constructor({ tubes, playing = true, direction = 1, speed = PLAYBACK.speed.initial } = {}) {
    this.tubes = tubes;
    this.playing = playing;
    this.direction = direction >= 0 ? 1 : -1;
    this.speed = clampSpeed(speed);
    this.elapsed = 0;
    this.travel = 0;
    this.frames = 0;
    this.listeners = new Set();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    for (const listener of this.listeners) listener(this);
  }

  /** Advances the playback clock by a real-time delta; ignored while paused. */
  advance(deltaSeconds) {
    if (!this.playing) return false;
    const delta = Math.min(Math.max(deltaSeconds, 0), PLAYBACK.maxFrameSeconds);
    if (delta === 0) return false;
    this.elapsed += delta;
    this.travel += delta * this.speed * this.direction;
    this.frames += 1;
    this.emit();
    return true;
  }

  /** Pauses and advances exactly one fixed frame. */
  step() {
    this.playing = false;
    this.elapsed += PLAYBACK.stepSeconds;
    this.travel += PLAYBACK.stepSeconds * this.speed * this.direction;
    this.frames += 1;
    this.emit();
  }

  /** Restores the initial offsets and pauses. */
  reset() {
    this.playing = false;
    this.elapsed = 0;
    this.travel = 0;
    this.frames = 0;
    this.emit();
  }

  play() {
    if (this.playing) return;
    this.playing = true;
    this.emit();
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    this.emit();
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  setDirection(direction) {
    const next = direction >= 0 ? 1 : -1;
    if (next === this.direction) return;
    this.direction = next;
    this.emit();
  }

  setSpeed(speed) {
    const next = clampSpeed(speed);
    if (next === this.speed) return;
    this.speed = next;
    this.emit();
  }

  /**
   * Swaps in a validated configuration. Playback mode, direction and speed are
   * preserved; the timeline restarts at the new initial offsets.
   */
  applyConfig(tubes) {
    this.tubes = tubes;
    this.elapsed = 0;
    this.travel = 0;
    this.frames = 0;
    this.emit();
  }

  offsets() {
    return this.tubes.map((tube) => ({
      id: tube.id,
      label: tube.label,
      rate: tube.rate,
      initialOffset: tube.offset,
      offset: computeTubeOffset(tube, this.travel),
    }));
  }

  snapshot() {
    return {
      playing: this.playing,
      direction: this.direction > 0 ? 'forward' : 'reverse',
      speed: this.speed,
      elapsed: this.elapsed,
      travel: this.travel,
      frames: this.frames,
      tubes: this.offsets(),
    };
  }
}
