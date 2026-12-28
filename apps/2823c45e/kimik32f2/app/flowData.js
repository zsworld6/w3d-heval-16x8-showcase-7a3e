export const FLOW_DATA_URL = './public/data/flow-rates.json';

export const FALLBACK_FLOW_CONFIG = {
  version: 1,
  tubes: [
    { id: 'group1-tube-1', rate: 1.32, offset: 0 },
    { id: 'group1-tube-2', rate: 1.2, offset: 0.125 },
    { id: 'group1-tube-3', rate: 1.14, offset: 0.25 },
    { id: 'group1-tube-4', rate: 1.32, offset: 0.375 },
    { id: 'group1-tube-5', rate: 1.2, offset: 0.5 },
    { id: 'group2-tube-1', rate: 1.32, offset: 0.625 },
    { id: 'group2-tube-2', rate: 1.2, offset: 0.75 },
  ],
};

export class FlowDataError extends Error {
  constructor(message) {
    super(message);
    this.name = 'FlowDataError';
  }
}

export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function validateFlowData(raw) {
  if (!isPlainObject(raw)) {
    throw new FlowDataError('Root value must be a JSON object');
  }

  let rawTubes;
  if (Array.isArray(raw.tubes)) {
    rawTubes = raw.tubes;
  } else if (isPlainObject(raw.tubes)) {
    rawTubes = Object.entries(raw.tubes).map(([key, value]) =>
      isPlainObject(value) ? { ...value, id: value.id !== undefined ? value.id : key } : value
    );
  } else {
    throw new FlowDataError('Expected a non-empty "tubes" array');
  }

  if (rawTubes.length === 0) {
    throw new FlowDataError('"tubes" must not be empty');
  }

  const tubes = rawTubes.map((entry, index) => {
    if (!isPlainObject(entry)) {
      throw new FlowDataError(`Tube entry at index ${index} must be an object`);
    }

    let id = null;
    if (entry.id !== undefined && entry.id !== null) {
      if (typeof entry.id !== 'string' || entry.id.trim().length === 0) {
        throw new FlowDataError(`Invalid tube id at index ${index}: expected a non-empty string`);
      }
      id = entry.id;
    }

    const rawRate = entry.rate !== undefined ? entry.rate : entry.flowRate;
    if (typeof rawRate !== 'number' || !Number.isFinite(rawRate) || rawRate < 0) {
      throw new FlowDataError(
        `Invalid rate for tube at index ${index}: expected a non-negative finite number`
      );
    }

    const rawOffset = entry.offset !== undefined ? entry.offset : entry.initialOffset;
    if (typeof rawOffset !== 'number' || !Number.isFinite(rawOffset)) {
      throw new FlowDataError(
        `Invalid offset for tube at index ${index}: expected a finite number`
      );
    }

    return { id, rate: rawRate, offset: rawOffset };
  });

  return {
    version: typeof raw.version === 'number' && Number.isFinite(raw.version) ? raw.version : 1,
    tubes,
  };
}

export function parseFlowData(text) {
  if (typeof text !== 'string') {
    throw new FlowDataError('Flow data payload must be text');
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new FlowDataError(`Invalid JSON: ${error.message}`);
  }
  return validateFlowData(parsed);
}

export async function fetchFlowData(url = FLOW_DATA_URL, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') {
    throw new FlowDataError('fetch is not available');
  }
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
  } catch (error) {
    throw new FlowDataError(`Network error loading flow-rates.json: ${error.message}`);
  }
  if (!response || !response.ok) {
    const status = response ? response.status : 'unknown';
    throw new FlowDataError(`Failed to load flow-rates.json (HTTP ${status})`);
  }
  const text = await response.text();
  return parseFlowData(text);
}

export function planConfigAssignments(rawConfig, tubeDescriptors) {
  const entries = Array.isArray(rawConfig)
    ? validateFlowData({ tubes: rawConfig }).tubes
    : validateFlowData(rawConfig).tubes;

  const aliasMap = new Map();
  tubeDescriptors.forEach((tube, index) => {
    if (tube.id !== undefined && tube.id !== null) {
      aliasMap.set(String(tube.id), index);
    }
    (tube.aliases || []).forEach((alias) => {
      const key = String(alias);
      if (!aliasMap.has(key)) {
        aliasMap.set(key, index);
      }
    });
  });

  const usedTargets = new Set();
  const assignments = entries.map((entry, index) => {
    let targetIndex = -1;
    if (entry.id !== null && aliasMap.has(entry.id)) {
      targetIndex = aliasMap.get(entry.id);
    } else if (index < tubeDescriptors.length) {
      targetIndex = index;
    } else {
      throw new FlowDataError(`Unknown tube "${entry.id}" at index ${index}`);
    }

    if (usedTargets.has(targetIndex)) {
      throw new FlowDataError(`Duplicate configuration for tube "${tubeDescriptors[targetIndex].id}"`);
    }
    usedTargets.add(targetIndex);

    return {
      index: targetIndex,
      id: tubeDescriptors[targetIndex].id,
      rate: entry.rate,
      offset: entry.offset,
    };
  });

  return assignments;
}
