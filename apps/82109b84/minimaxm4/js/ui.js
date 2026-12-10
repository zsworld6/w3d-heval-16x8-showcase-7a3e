/**
 * Timeline controls: wires the panel in index.html to the timeline model.
 * The UI never owns state; it reads the model on every change and writes back
 * through the model's own commands.
 */

import { TIMELINE, formatTime, isUnfinishedNumber, parseTimeInput } from './timeline.js';

const KEYBOARD_STEP = 0.1; // seconds per arrow key on the slider
const KEYBOARD_PAGE = 1; // seconds per Page Up / Page Down on the slider
const ECHO_LIMIT = 24; // characters of a rejected entry quoted back in the message

const RANGE = `${TIMELINE.start} and ${TIMELINE.end} seconds`;

function describeRejection(reason, text) {
  const quoted = text.length > ECHO_LIMIT ? `${text.slice(0, ECHO_LIMIT)}…` : text;
  if (reason === 'blank') return `Enter a time between ${RANGE}.`;
  if (reason === 'not-a-number') return `“${quoted}” is not a number. Enter a time between ${RANGE}.`;
  return `${quoted} is outside the timeline. Enter a time between ${RANGE}.`;
}

export function createTimelineUI(timeline, document) {
  const panel = document.getElementById('timeline-panel');
  const slider = document.getElementById('timeline-slider');
  const form = document.getElementById('seek-form');
  const input = document.getElementById('time-input');
  const error = document.getElementById('time-error');
  const fatal = document.getElementById('fatal-error');
  const playButton = document.getElementById('btn-play');
  const playLabel = document.getElementById('btn-play-label');
  const stepBack = document.getElementById('btn-step-back');
  const stepForward = document.getElementById('btn-step-forward');
  const reset = document.getElementById('btn-reset');
  const speed = document.getElementById('speed-select');
  const statusState = document.getElementById('status-state');
  const statusDetail = document.getElementById('status-detail');

  slider.min = String(TIMELINE.start);
  slider.max = String(TIMELINE.end);
  slider.step = String(TIMELINE.quantum);

  // Time field state.
  // `editing`    the field shows text the user typed, which must not be overwritten
  // `unresolved` that text is an unfinished number, judged when the field is committed
  // `syncedText` the text the UI last wrote into the field
  let editing = false;
  let unresolved = false;
  let syncedText = input.value;
  let selectOnMouseUp = false;

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
    input.setAttribute('aria-invalid', 'true');
  }

  function clearError() {
    error.textContent = '';
    error.hidden = true;
    input.setAttribute('aria-invalid', 'false');
  }

  /** Puts the current time into the field, ready to be replaced by typing. */
  function writeField() {
    const text = formatTime(timeline.time);
    input.value = text;
    syncedText = text;
    if (document.activeElement === input) input.select();
  }

  /** Rejects an entry: the scene is untouched and the previous valid time comes back. */
  function reject(raw, reason) {
    showError(describeRejection(reason, raw.trim()));
    editing = false;
    unresolved = false;
    writeField();
  }

  /** Mirrors the model into the panel. */
  function sync() {
    const { time, playing } = timeline;
    const text = formatTime(time);
    const focused = document.activeElement === input;

    if (!editing) {
      // Refresh the field without disturbing a selection or caret the user made.
      const start = input.selectionStart;
      const end = input.selectionEnd;
      input.value = text;
      syncedText = text;
      if (focused) input.setSelectionRange(Math.min(start, text.length), Math.min(end, text.length));
    }
    slider.value = String(time);
    slider.style.setProperty('--progress', `${((time - TIMELINE.start) / (TIMELINE.end - TIMELINE.start)) * 100}%`);
    slider.setAttribute('aria-valuetext', `${text} seconds`);
    speed.value = String(timeline.speed);

    panel.dataset.time = text;
    panel.dataset.playing = String(playing);
    panel.dataset.speed = String(timeline.speed);

    playButton.classList.toggle('is-playing', playing);
    playButton.setAttribute('aria-pressed', String(playing));
    playLabel.textContent = playing ? 'Pause' : 'Play';

    let state = 'Paused';
    if (playing) state = 'Playing';
    else if (time >= TIMELINE.end) state = 'At end';
    statusState.textContent = state;
    statusDetail.textContent = `${timeline.speed}× · ${text} s`;
  }

  /**
   * Validates the field on every keystroke. A valid time seeks at once; an
   * entry that cannot become a valid time is rejected on the spot; a number
   * that is still being typed ("-", "1e") is left until the field is committed.
   */
  function handleInput() {
    editing = true;
    const raw = input.value;
    const result = parseTimeInput(raw);
    if (result.ok) {
      unresolved = false;
      timeline.seek(result.value);
      clearError();
    } else if (isUnfinishedNumber(raw)) {
      unresolved = true;
      clearError();
    } else {
      reject(raw, result.reason);
    }
  }

  /**
   * Commits the field (Enter, Seek or leaving it). A value that was already
   * applied while typing is not applied again, so playback that moved on in
   * the meantime is not pulled back to the typed time.
   */
  function commit() {
    if (unresolved) {
      reject(input.value, 'not-a-number');
      return;
    }
    if (!editing && input.value !== syncedText) {
      // The value changed without an input event, for example from a script.
      const raw = input.value;
      const result = parseTimeInput(raw);
      if (result.ok) {
        timeline.seek(result.value);
        clearError();
      } else {
        reject(raw, result.reason);
        return;
      }
    }
    editing = false;
    writeField();
  }

  input.addEventListener('input', (event) => {
    if (event.isComposing) return;
    handleInput();
  });
  input.addEventListener('change', commit);
  input.addEventListener('blur', commit);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    commit();
  });
  // Focusing the field selects its text so typing replaces the old time. A
  // click moves the caret right after the focus event, so the selection is
  // made again when the button is released.
  input.addEventListener('focus', () => {
    input.select();
    selectOnMouseUp = true;
  });
  input.addEventListener('mouseup', () => {
    if (!selectOnMouseUp) return;
    selectOnMouseUp = false;
    input.select();
  });

  slider.addEventListener('input', () => {
    timeline.seek(Number(slider.value));
    clearError();
  });
  slider.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    let delta = 0;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        delta = -KEYBOARD_STEP;
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        delta = KEYBOARD_STEP;
        break;
      case 'PageDown':
        delta = -KEYBOARD_PAGE;
        break;
      case 'PageUp':
        delta = KEYBOARD_PAGE;
        break;
      default:
        return;
    }
    event.preventDefault();
    timeline.seek(timeline.time + delta);
    clearError();
  });

  playButton.addEventListener('click', () => timeline.toggle());
  stepBack.addEventListener('click', () => {
    timeline.step(-1);
    clearError();
  });
  stepForward.addEventListener('click', () => {
    timeline.step(1);
    clearError();
  });
  reset.addEventListener('click', () => {
    timeline.reset();
    clearError();
  });
  speed.addEventListener('change', () => timeline.setSpeed(Number(speed.value)));

  timeline.subscribe(sync);
  sync();

  return {
    sync,
    clearError,
    showFatal(message) {
      fatal.textContent = message;
      fatal.hidden = false;
    },
  };
}
