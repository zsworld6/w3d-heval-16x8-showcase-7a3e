// UI wiring for the Seabed Survey workbench: parameter form, validation,
// rebuild/reset actions, probe readout and the viewport HUD.

import { DEFAULTS, FIELDS, formatRange } from './config.js';
import { rampCss } from './terrain.js';
import { createSurvey } from './scene.js';
import { parseValue } from './validate.js';

const byId = (id) => document.getElementById(id);

/** Fixed-point text without a signed zero. */
function format(value, digits = 2) {
  const rounded = Number(value.toFixed(digits));
  return (Object.is(rounded, -0) ? 0 : rounded).toFixed(digits);
}

function start() {
  const form = byId('params-form');
  const inputs = {};
  for (const field of FIELDS) {
    const input = byId(field);
    inputs[field] = input;
    input.value = String(DEFAULTS[field]);
    byId(`${field}-range`).textContent = formatRange(field);
  }

  const alertBox = byId('validation');
  const alertList = byId('validation-list');
  const status = byId('build-status');
  const statusText = byId('build-status-text');
  const stats = byId('stats');
  const legendBar = byId('legend-bar');
  const legendMin = byId('legend-min');
  const legendMax = byId('legend-max');
  const probeTag = byId('probe-tag');
  const chip = byId('probe-chip');

  let built = null;
  let summary = null;

  let survey;
  try {
    survey = createSurvey({
      canvas: byId('scene'),
      host: byId('viewport'),
      seaTag: byId('sea-tag'),
      probeTag,
      compassRose: byId('compass-rose'),
      onProbe: renderProbe,
    });
  } catch (error) {
    console.error(error);
    byId('fallback').hidden = false;
    byId('rebuild').disabled = true;
    byId('reset').disabled = true;
    stats.textContent = 'WebGL unavailable';
    return;
  }

  function readForm() {
    const values = {};
    const errors = [];
    for (const field of FIELDS) {
      const result = parseValue(field, inputs[field].value);
      if (result.ok) values[field] = result.value;
      else errors.push({ field, message: result.message });
    }
    return { values, errors };
  }

  function showErrors(errors) {
    const invalid = new Set(errors.map((error) => error.field));
    for (const field of FIELDS) {
      if (invalid.has(field)) inputs[field].setAttribute('aria-invalid', 'true');
      else inputs[field].removeAttribute('aria-invalid');
    }
    alertList.replaceChildren(
      ...errors.map((error) => {
        const item = document.createElement('li');
        item.textContent = error.message;
        return item;
      }),
    );
    alertBox.hidden = false;
    status.hidden = true;
  }

  function clearErrors() {
    for (const field of FIELDS) inputs[field].removeAttribute('aria-invalid');
    alertBox.hidden = true;
    status.hidden = false;
  }

  /** Tell the user whether the drawn terrain still matches what is typed in. */
  function refreshStatus() {
    if (!built) return;
    const { values, errors } = readForm();
    if (errors.length) {
      status.hidden = true;
      return;
    }
    status.hidden = false;
    if (FIELDS.some((field) => values[field] !== built[field])) {
      status.dataset.state = 'stale';
      statusText.textContent = 'Inputs changed — rebuild to apply';
    } else if (summary.alias) {
      status.dataset.state = 'warn';
      statusText.textContent = summary.alias;
    } else {
      status.dataset.state = 'synced';
      statusText.textContent = 'Terrain matches inputs';
    }
  }

  function renderProbe(probe) {
    const active = Boolean(probe);
    byId('probe-empty').hidden = active;
    byId('probe-readout').hidden = !active;
    chip.dataset.active = String(active);
    chip.textContent = active ? 'Active' : 'Idle';
    probeTag.hidden = !active;
    if (!active) {
      probeTag.style.visibility = 'hidden';
      return;
    }
    byId('probe-x').textContent = format(probe.x);
    byId('probe-y').textContent = format(probe.y);
    byId('probe-z').textContent = format(probe.z);
    byId('probe-depth').textContent = `${format(probe.depth)} m`;
    byId('probe-slope').textContent = `${format(probe.slope, 1)}°`;
    byId('probe-row').textContent = String(probe.row);
    byId('probe-col').textContent = String(probe.column);
    probeTag.textContent = `${format(probe.x, 1)}, ${format(probe.y, 1)}, ${format(probe.z, 1)} m`;
  }

  /** Replace the terrain with one generated from `values` and clear the probe. */
  function apply(values) {
    built = { ...values };
    summary = survey.rebuild(values);

    const cellsPerWavelength = values.wavelength / summary.cell;
    summary.alias =
      values.amplitude > 0 && cellsPerWavelength < 4
        ? `Swell is undersampled: ${values.wavelength} m spans only ${cellsPerWavelength.toFixed(1)} grid cells`
        : '';
    const flat = summary.yMax - summary.yMin < 1e-6;

    stats.textContent = `${summary.n} × ${summary.n} grid · ${summary.triangles.toLocaleString('en-US')} triangles`;
    legendBar.style.background = flat ? rampCss(0.5) : summary.gradient;
    // The ramp runs from the deepest trough (left) to the highest crest (right).
    legendMin.textContent = flat ? '' : `${format(-summary.yMin, 1)} m`;
    legendMax.textContent = flat ? `Flat seabed at ${format(-summary.yMin, 1)} m deep` : `${format(-summary.yMax, 1)} m`;
    refreshStatus();
  }

  function rebuild(focusInvalid) {
    const { values, errors } = readForm();
    if (errors.length) {
      // Invalid input: report it and leave the current terrain and probe alone.
      showErrors(errors);
      if (focusInvalid) inputs[errors[0].field].focus();
      return;
    }
    clearErrors();
    apply(values);
  }

  function reset() {
    for (const field of FIELDS) inputs[field].value = String(DEFAULTS[field]);
    clearErrors();
    apply({ ...DEFAULTS });
    survey.resetView();
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    rebuild(true);
  });
  byId('reset').addEventListener('click', reset);

  for (const field of FIELDS) {
    inputs[field].addEventListener('input', () => {
      if (!alertBox.hidden) {
        const { errors } = readForm();
        if (errors.length) showErrors(errors);
        else clearErrors();
      }
      refreshStatus();
    });
    inputs[field].addEventListener('change', () => {
      const { errors } = readForm();
      if (errors.length) showErrors(errors);
      else clearErrors();
      refreshStatus();
    });
  }

  if (window.matchMedia('(pointer: coarse)').matches) {
    byId('hint').textContent = 'Drag to orbit · Pinch to zoom · Tap terrain to probe';
    byId('probe-empty-hint').textContent = 'Tap the terrain to sample its nearest vertex.';
  }

  apply({ ...DEFAULTS });
  survey.resetView();
}

start();
