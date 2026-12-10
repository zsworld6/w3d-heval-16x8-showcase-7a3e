// Strict parsing of the parameter form. Anything that is not a plain decimal
// number inside the documented range is rejected so the current terrain can be kept.

import { LIMITS } from './config.js';

// Plain decimals, optionally in scientific notation ("12", "-3.5", ".5", "1e2").
const NUMERIC = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function rangeText(spec) {
  const suffix = spec.unit === '°' ? '°' : spec.unit ? ` ${spec.unit}` : '';
  return `between ${spec.min} and ${spec.max}${suffix}`;
}

function fail(message) {
  return { ok: false, message };
}

/**
 * @param {keyof typeof LIMITS} field
 * @param {string} raw value straight from the input element
 * @returns {{ok: true, value: number} | {ok: false, message: string}}
 */
export function parseValue(field, raw) {
  const spec = LIMITS[field];
  const text = String(raw ?? '').trim();
  const range = rangeText(spec);

  if (text === '') return fail(`${spec.label} is required — enter a number ${range}.`);
  if (!NUMERIC.test(text)) return fail(`${spec.label} must be a number ${range}.`);

  const value = Number(text);
  if (!Number.isFinite(value)) return fail(`${spec.label} must be a number ${range}.`);
  if (spec.integer && !Number.isInteger(value)) {
    return fail(`${spec.label} must be a whole number ${range}.`);
  }
  if (value < spec.min || value > spec.max) {
    return fail(`${spec.label} must be ${range}.`);
  }
  return { ok: true, value };
}
