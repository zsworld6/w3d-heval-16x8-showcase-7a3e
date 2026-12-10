// Shared constants for the Seabed Survey workbench.

/** World size of the survey block, in metres. */
export const EXTENT = 200;
export const HALF = EXTENT / 2;

/** Distance between sea level (y = 0) and the highest crest the terrain can reach. */
export const CLEARANCE = 8;

/** Thickness of solid crust drawn below the deepest trough. */
export const CRUST = 6;

export const DEFAULTS = Object.freeze({
  amplitude: 12,
  wavelength: 100,
  phase: 30,
  resolution: 128,
});

export const FIELDS = Object.freeze(['amplitude', 'wavelength', 'phase', 'resolution']);

export const LIMITS = Object.freeze({
  amplitude: { label: 'Amplitude', min: 0, max: 40, unit: 'm', integer: false },
  wavelength: { label: 'Wavelength', min: 10, max: 400, unit: 'm', integer: false },
  phase: { label: 'Phase', min: 0, max: 360, unit: '°', integer: false },
  resolution: { label: 'Grid resolution', min: 8, max: 256, unit: '', integer: true },
});

/** Human-readable range, e.g. "0 – 40 m" or "0 – 360°". */
export function formatRange(field) {
  const { min, max, unit } = LIMITS[field];
  const suffix = unit === '°' ? '°' : unit ? ` ${unit}` : '';
  return `${min} – ${max}${suffix}`;
}
