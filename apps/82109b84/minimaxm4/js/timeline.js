/**
 * Deterministic timeline model.
 *
 * One simulation time value (seconds) drives the whole scene. Nothing in this
 * module reads the wall clock: callers advance the model with an explicit
 * delta, and every stored time sits on a fixed grid, so the same commands
 * always produce the same state.
 */

export const TIMELINE = Object.freeze({
  start: 0, // seconds, inclusive
  end: 120, // seconds, inclusive
  step: 0.5, // seconds moved by Step Back / Step Forward
  quantum: 0.001, // seconds; every stored time is snapped to this grid
  defaultSpeed: 1, // playback rate selected on load and by Reset
  speeds: Object.freeze([0.25, 0.5, 1, 2, 4, 8, 16]),
});

const GRID = Math.round(1 / TIMELINE.quantum);
const DECIMALS = Math.max(0, Math.round(-Math.log10(TIMELINE.quantum)));

// Optional sign, digits with an optional fraction, optional exponent.
const NUMERIC = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
// Every prefix of a number in that form: a sign, a partly typed mantissa, or
// a complete mantissa with a partly typed exponent ("-", ".", "1e", "1e-").
const NUMBER_PREFIX = /^[+-]?(?:(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d*)?|\d*\.?)$/;

export function clampTime(time) {
  if (time < TIMELINE.start) return TIMELINE.start;
  if (time > TIMELINE.end) return TIMELINE.end;
  return time;
}

/** Snaps a time to the timeline grid and clamps it to the timeline. */
export function quantizeTime(time) {
  const snapped = Math.round(clampTime(time) * GRID) / GRID;
  return snapped === 0 ? 0 : snapped; // normalise -0
}

/** Formats a time for display. Parsing the result returns the same time. */
export function formatTime(time) {
  return time.toFixed(DECIMALS);
}

/**
 * Validates text typed into the time field.
 * @returns {{ok: true, value: number} | {ok: false, reason: 'blank' | 'not-a-number' | 'out-of-range'}}
 */
export function parseTimeInput(raw) {
  const text = String(raw ?? '').trim();
  if (text === '') return { ok: false, reason: 'blank' };
  if (!NUMERIC.test(text)) return { ok: false, reason: 'not-a-number' };

  const value = Number(text);
  if (!Number.isFinite(value)) return { ok: false, reason: 'not-a-number' };
  if (value < TIMELINE.start || value > TIMELINE.end) return { ok: false, reason: 'out-of-range' };

  return { ok: true, value: quantizeTime(value) };
}

/**
 * True for text that is not a number yet but can still become one, such as
 * "-" on the way to "-5" or "1e" on the way to "1e3".
 */
export function isUnfinishedNumber(raw) {
  const text = String(raw ?? '').trim();
  return text !== '' && !NUMERIC.test(text) && NUMBER_PREFIX.test(text);
}

/**
 * Creates the timeline state machine.
 * Subscribers are notified synchronously after every state change, so a seek
 * updates the scene before the call returns.
 */
export function createTimeline() {
  const state = { time: TIMELINE.start, playing: false, speed: TIMELINE.defaultSpeed };
  const listeners = new Set();

  function notify(reason) {
    for (const listener of listeners) listener(state, reason);
  }

  return {
    get time() {
      return state.time;
    },
    get playing() {
      return state.playing;
    },
    get speed() {
      return state.speed;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Jumps to a time; clamped to the timeline. Playback state is unchanged. */
    seek(time) {
      state.time = quantizeTime(time);
      notify('seek');
    },

    /** Pauses and moves by one fixed step; clamped at both endpoints. */
    step(direction) {
      state.playing = false;
      state.time = quantizeTime(state.time + Math.sign(direction) * TIMELINE.step);
      notify('step');
    },

    /** Starts playback. Returns false when already playing or at the end. */
    play() {
      if (state.playing || state.time >= TIMELINE.end) return false;
      state.playing = true;
      notify('play');
      return true;
    },

    pause() {
      if (!state.playing) return false;
      state.playing = false;
      notify('pause');
      return true;
    },

    toggle() {
      return state.playing ? this.pause() : this.play();
    },

    /** Selects one of TIMELINE.speeds. Returns false for unknown speeds. */
    setSpeed(speed) {
      if (!TIMELINE.speeds.includes(speed)) return false;
      state.speed = speed;
      notify('speed');
      return true;
    },

    /** Advances by `deltaSeconds` of real time scaled by the speed; stops at the end. */
    advance(deltaSeconds) {
      if (!state.playing || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
      const next = state.time + deltaSeconds * state.speed;
      if (next >= TIMELINE.end) {
        state.time = TIMELINE.end;
        state.playing = false;
        notify('end');
        return;
      }
      state.time = quantizeTime(next);
      notify('tick');
    },

    /** Pauses and restores the start time and the default speed. */
    reset() {
      state.time = TIMELINE.start;
      state.playing = false;
      state.speed = TIMELINE.defaultSpeed;
      notify('reset');
    },
  };
}
