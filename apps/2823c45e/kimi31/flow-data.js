export class FlowDataError extends Error {
  constructor(message) {
    super(message);
    this.name = "FlowDataError";
  }
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function validateFlowData(payload, expectedIds) {
  if (!isRecord(payload)) {
    throw new FlowDataError("The root value must be a JSON object.");
  }
  if (payload.version !== 1) {
    throw new FlowDataError("Only flow data schema version 1 is supported.");
  }
  if (!Array.isArray(payload.tubes)) {
    throw new FlowDataError("The tubes field must be an array.");
  }

  const requiredIds = new Set(expectedIds);
  if (payload.tubes.length !== requiredIds.size) {
    throw new FlowDataError(`Expected ${requiredIds.size} tube configurations; received ${payload.tubes.length}.`);
  }

  const seen = new Set();
  const tubes = payload.tubes.map((entry, index) => {
    if (!isRecord(entry)) {
      throw new FlowDataError(`Tube configuration ${index + 1} must be an object.`);
    }
    if (typeof entry.id !== "string" || !requiredIds.has(entry.id)) {
      throw new FlowDataError(`Tube configuration ${index + 1} has an unknown or invalid id.`);
    }
    if (seen.has(entry.id)) {
      throw new FlowDataError(`Duplicate tube id: ${entry.id}.`);
    }
    if (!Number.isFinite(entry.rate) || entry.rate < 0) {
      throw new FlowDataError(`Tube ${entry.id} requires a finite, non-negative rate.`);
    }
    if (!Number.isFinite(entry.initialOffset)) {
      throw new FlowDataError(`Tube ${entry.id} requires a finite initialOffset.`);
    }
    if (entry.label !== undefined && (typeof entry.label !== "string" || !entry.label.trim())) {
      throw new FlowDataError(`Tube ${entry.id} has an invalid label.`);
    }
    seen.add(entry.id);
    return {
      id: entry.id,
      rate: entry.rate,
      initialOffset: entry.initialOffset,
      label: entry.label?.trim() || entry.id,
    };
  });

  for (const id of requiredIds) {
    if (!seen.has(id)) {
      throw new FlowDataError(`Missing configuration for tube ${id}.`);
    }
  }

  return Object.freeze({
    version: 1,
    tubes: Object.freeze(tubes.map((tube) => Object.freeze(tube))),
  });
}

export async function fetchFlowData(url, expectedIds, fetchImplementation = fetch) {
  let response;
  try {
    response = await fetchImplementation(url, { cache: "no-store" });
  } catch {
    throw new FlowDataError("Unable to reach flow-rates.json. Check the connection and retry.");
  }
  if (!response.ok) {
    throw new FlowDataError(`Unable to load flow-rates.json (HTTP ${response.status}).`);
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new FlowDataError("flow-rates.json contains malformed JSON.");
  }
  return validateFlowData(payload, expectedIds);
}
