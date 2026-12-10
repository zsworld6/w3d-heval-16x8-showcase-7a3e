export const TUBE_IDS = [
  'dedicated-1',
  'dedicated-2',
  'dedicated-3',
  'dedicated-4',
  'dedicated-5',
  'mobile-1',
  'mobile-2',
];

export const DATA_URL = './public/data/flow-rates.json';

const MAX_RATE = 20;
const MAX_OFFSET = 1000;
const SPEEDS = [0.25, 0.5, 1, 2, 4];
export { SPEEDS };

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function validateFlowData(raw) {
  const errors = [];
  if (!isPlainObject(raw)) {
    return { ok: false, errors: ['Root must be a JSON object.'] };
  }

  let frameRate = 60;
  if (raw.frameRate !== undefined) {
    if (!Number.isInteger(raw.frameRate) || raw.frameRate < 1 || raw.frameRate > 240) {
      errors.push('frameRate must be an integer between 1 and 240.');
    } else {
      frameRate = raw.frameRate;
    }
  }

  const playback = { autoplay: true, direction: 1, speed: 1 };
  if (raw.playback !== undefined) {
    if (!isPlainObject(raw.playback)) {
      errors.push('playback must be an object.');
    } else {
      const { autoplay, direction, speed } = raw.playback;
      if (autoplay !== undefined) {
        if (typeof autoplay !== 'boolean') errors.push('playback.autoplay must be a boolean.');
        else playback.autoplay = autoplay;
      }
      if (direction !== undefined) {
        if (direction !== 'forward' && direction !== 'reverse') {
          errors.push('playback.direction must be "forward" or "reverse".');
        } else {
          playback.direction = direction === 'forward' ? 1 : -1;
        }
      }
      if (speed !== undefined) {
        if (!SPEEDS.includes(speed)) errors.push(`playback.speed must be one of ${SPEEDS.join(', ')}.`);
        else playback.speed = speed;
      }
    }
  }

  const tubes = new Map();
  if (!Array.isArray(raw.tubes)) {
    errors.push('tubes must be an array.');
  } else {
    raw.tubes.forEach((tube, index) => {
      const where = `tubes[${index}]`;
      if (!isPlainObject(tube)) {
        errors.push(`${where} must be an object.`);
        return;
      }
      if (typeof tube.id !== 'string' || !TUBE_IDS.includes(tube.id)) {
        errors.push(`${where}.id must be one of: ${TUBE_IDS.join(', ')}.`);
        return;
      }
      if (tubes.has(tube.id)) {
        errors.push(`${where}.id "${tube.id}" is duplicated.`);
        return;
      }
      if (!isFiniteNumber(tube.rate) || Math.abs(tube.rate) > MAX_RATE) {
        errors.push(`${where}.rate must be a finite number within ±${MAX_RATE}.`);
        return;
      }
      const initialOffset = tube.initialOffset === undefined ? 0 : tube.initialOffset;
      if (!isFiniteNumber(initialOffset) || Math.abs(initialOffset) > MAX_OFFSET) {
        errors.push(`${where}.initialOffset must be a finite number within ±${MAX_OFFSET}.`);
        return;
      }
      tubes.set(tube.id, { id: tube.id, rate: tube.rate, initialOffset });
    });
    TUBE_IDS.forEach((id) => {
      if (!tubes.has(id) && !errors.some((e) => e.includes(`"${id}"`))) {
        errors.push(`Missing tube "${id}".`);
      }
    });
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      version: raw.version ?? null,
      frameRate,
      playback,
      tubes: TUBE_IDS.map((id) => tubes.get(id)),
    },
  };
}

export async function fetchFlowData(url = DATA_URL) {
  let response;
  try {
    response = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
  } catch (err) {
    return { ok: false, errors: [`Network error: ${err.message}`] };
  }
  if (!response.ok) {
    return { ok: false, errors: [`HTTP ${response.status} loading ${url}.`] };
  }
  const text = await response.text();
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    return { ok: false, errors: [`Invalid JSON: ${err.message}`] };
  }
  return validateFlowData(raw);
}
