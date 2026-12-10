export const DATA_URL = new URL('../../public/data/flow-rates.json', import.meta.url);

export const TUBE_IDS = [
  'a-uplink',
  'a-backbone',
  'a-mobile',
  'a-ring-west',
  'a-ring-east',
  'b-uplink',
  'b-backbone',
];

const MAX_RATE = 1;
const MAX_FRAME_RATE = 240;

function defaultConfig() {
  const rates = [0.022, 0.02, 0.019, 0.022, 0.02, 0.022, 0.02];
  const offsets = [0, 0.18, 0.34, 0.52, 0.69, 0.11, 0.46];
  return {
    version: 1,
    frameRate: 60,
    source: 'built-in defaults',
    tubes: TUBE_IDS.map((id, index) => ({
      id,
      label: id,
      rate: rates[index],
      initialOffset: offsets[index],
    })),
  };
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function wrapUnit(value) {
  return ((value % 1) + 1) % 1;
}

export function validateFlowData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Root value must be a JSON object.');
  }

  const frameRate = data.frameRate;
  if (!finiteNumber(frameRate) || frameRate <= 0 || frameRate > MAX_FRAME_RATE) {
    throw new Error('frameRate must be a positive number no greater than 240.');
  }

  const tubes = data.tubes;
  if (!Array.isArray(tubes) || tubes.length !== TUBE_IDS.length) {
    throw new Error(`tubes must contain exactly ${TUBE_IDS.length} entries.`);
  }

  const seen = new Set();
  const normalized = tubes.map((tube, index) => {
    if (!tube || typeof tube !== 'object' || Array.isArray(tube)) {
      throw new Error(`tubes[${index}] must be an object.`);
    }

    const id = tube.id;
    if (typeof id !== 'string' || !TUBE_IDS.includes(id)) {
      throw new Error(`tubes[${index}].id is unknown: ${String(id)}.`);
    }
    if (seen.has(id)) {
      throw new Error(`Duplicate tube id: ${id}.`);
    }
    seen.add(id);

    const rawOffset = tube.initialOffset !== undefined ? tube.initialOffset : tube.offset;
    if (!finiteNumber(tube.rate) || tube.rate < 0 || tube.rate > MAX_RATE) {
      throw new Error(`tubes[${index}].rate must be a number between 0 and 1.`);
    }
    if (!finiteNumber(rawOffset)) {
      throw new Error(`tubes[${index}].initialOffset must be a finite number.`);
    }

    return {
      id,
      label: typeof tube.label === 'string' ? tube.label : id,
      rate: tube.rate,
      initialOffset: wrapUnit(rawOffset),
    };
  });

  for (const id of TUBE_IDS) {
    if (!seen.has(id)) {
      throw new Error(`Missing tube configuration for ${id}.`);
    }
  }

  return {
    version: finiteNumber(data.version) ? data.version : 1,
    frameRate,
    source: typeof data.source === 'string' ? data.source : DATA_URL.pathname,
    tubes: normalized,
  };
}

export async function fetchFlowConfig() {
  const response = await fetch(DATA_URL, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} while reading flow data.`);
  }

  let raw;
  try {
    raw = await response.json();
  } catch (error) {
    throw new Error('Flow data is not valid JSON.');
  }

  return validateFlowData(raw);
}

export { defaultConfig };
