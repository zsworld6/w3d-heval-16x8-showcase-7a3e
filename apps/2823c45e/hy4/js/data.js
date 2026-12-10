export const DATA_URL = './public/data/flow-rates.json';

const RATE_KEYS = ['rate', 'ratePerSecond', 'flowRate', 'speed'];
const OFFSET_KEYS = ['initialOffset', 'offset', 'offsetX', 'startOffset'];

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function pick(entry, keys) {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(entry, key)) {
      if (!isNumber(entry[key])) throw new Error(`"${key}" must be a finite number`);
      return entry[key];
    }
  }
  return undefined;
}

function readEntry(value, frameRate, label) {
  if (isNumber(value)) return { rate: value, initialOffset: 0 };
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be a number or an object`);
  }
  if (value.id !== undefined && typeof value.id !== 'string') {
    throw new Error(`${label} has a non-string "id"`);
  }
  let rate = pick(value, RATE_KEYS);
  if (rate === undefined && Object.prototype.hasOwnProperty.call(value, 'ratePerFrame')) {
    if (!isNumber(value.ratePerFrame)) throw new Error('"ratePerFrame" must be a finite number');
    rate = value.ratePerFrame * frameRate;
  }
  if (rate === undefined) throw new Error(`${label} is missing a numeric "rate"`);
  const initialOffset = pick(value, OFFSET_KEYS);
  return {
    rate,
    initialOffset: initialOffset === undefined ? 0 : initialOffset,
    id: value.id,
  };
}

function readFrameRate(root, fallback) {
  if (root === null || typeof root !== 'object' || Array.isArray(root)) return fallback;
  const value = root.frameRate ?? root.fps;
  if (value === undefined) return fallback;
  if (!isNumber(value) || value <= 0) throw new Error('"frameRate" must be a positive finite number');
  return value;
}

function readTubes(root, frameRate, tubeIds) {
  const source = Array.isArray(root)
    ? root
    : (root && typeof root === 'object' ? (root.tubes ?? root.flows) : undefined);
  if (Array.isArray(source)) {
    if (source.length !== tubeIds.length) {
      throw new Error(`expected ${tubeIds.length} tube entries, got ${source.length}`);
    }
    return source.map((entry, index) => ({
      ...readEntry(entry, frameRate, `tubes[${index}]`),
      id: tubeIds[index],
    }));
  }
  if (root && typeof root === 'object' && Array.isArray(root.rates)) {
    const offsets = root.initialOffsets ?? root.offsets ?? [];
    if (!Array.isArray(offsets)) throw new Error('"initialOffsets" must be an array');
    if (root.rates.length !== tubeIds.length) {
      throw new Error(`expected ${tubeIds.length} rates, got ${root.rates.length}`);
    }
    return root.rates.map((rate, index) => ({
      ...readEntry({ rate, initialOffset: offsets[index] ?? 0 }, frameRate, `rates[${index}]`),
      id: tubeIds[index],
    }));
  }
  if (source && typeof source === 'object' && !Array.isArray(source)) {
    const entries = Object.entries(source);
    if (entries.length === 0) throw new Error('"tubes" must not be empty');
    const byId = new Map();
    for (const [id, value] of entries) {
      if (!tubeIds.includes(id)) throw new Error(`unknown tube id "${id}"`);
      byId.set(id, { ...readEntry(value, frameRate, `tubes.${id}`), id });
    }
    return tubeIds.map((id) => byId.get(id)).filter(Boolean);
  }
  throw new Error('expected a "tubes" array with one entry per mesh');
}

export function parseFlowData(text, tubeIds, defaultFrameRate = 60) {
  let root;
  try {
    root = JSON.parse(text);
  } catch (error) {
    throw new Error(`Malformed JSON: ${error.message}`);
  }
  if (root === null || (typeof root !== 'object' && !Array.isArray(root))) {
    throw new Error('Expected a JSON object or array');
  }
  const frameRate = readFrameRate(root, defaultFrameRate);
  const tubes = readTubes(root, frameRate, tubeIds);
  if (tubes.length === 0) throw new Error('No tube rates supplied');
  return { frameRate, tubes };
}

export async function fetchFlowText(url = DATA_URL) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`HTTP ${response.status} while loading ${url}`);
  return response.text();
}
