export const ROOM = Object.freeze({
  minX: -6.4,
  maxX: 6.4,
  minZ: -4.4,
  maxZ: 4.4,
  width: 12.8,
  depth: 8.8,
  height: 4.2,
});

export const MAX_ROTATION_DEG = 180;
const EPSILON = 1e-6;

export function rotatedFootprint(footprint, rotationY) {
  const radians = (rotationY * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const corners = [
    [footprint.minX, footprint.minZ],
    [footprint.minX, footprint.maxZ],
    [footprint.maxX, footprint.minZ],
    [footprint.maxX, footprint.maxZ],
  ];

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const [x, z] of corners) {
    const rotatedX = x * cos + z * sin;
    const rotatedZ = -x * sin + z * cos;
    minX = Math.min(minX, rotatedX);
    maxX = Math.max(maxX, rotatedX);
    minZ = Math.min(minZ, rotatedZ);
    maxZ = Math.max(maxZ, rotatedZ);
  }

  return { minX, maxX, minZ, maxZ };
}

export function allowedCenterRange(footprint, rotationY) {
  const rotated = rotatedFootprint(footprint, rotationY);
  return {
    minX: ROOM.minX - rotated.minX,
    maxX: ROOM.maxX - rotated.maxX,
    minZ: ROOM.minZ - rotated.minZ,
    maxZ: ROOM.maxZ - rotated.maxZ,
  };
}

export function checkBounds(footprint, x, z, rotationY) {
  const rotated = rotatedFootprint(footprint, rotationY);
  const worldMinX = x + rotated.minX;
  const worldMaxX = x + rotated.maxX;
  const worldMinZ = z + rotated.minZ;
  const worldMaxZ = z + rotated.maxZ;

  if (worldMinX < ROOM.minX - EPSILON || worldMaxX > ROOM.maxX + EPSILON) {
    const limit = worldMinX < ROOM.minX ? ROOM.minX : ROOM.maxX;
    const edge = worldMinX < ROOM.minX ? worldMinX : worldMaxX;
    return {
      axis: 'x',
      message: `X extent ${edge.toFixed(2)} m is outside the room limit of ${limit.toFixed(2)} m.`,
    };
  }

  if (worldMinZ < ROOM.minZ - EPSILON || worldMaxZ > ROOM.maxZ + EPSILON) {
    const limit = worldMinZ < ROOM.minZ ? ROOM.minZ : ROOM.maxZ;
    const edge = worldMinZ < ROOM.minZ ? worldMinZ : worldMaxZ;
    return {
      axis: 'z',
      message: `Z extent ${edge.toFixed(2)} m is outside the room limit of ${limit.toFixed(2)} m.`,
    };
  }

  return null;
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function formatNumber(value) {
  return Number(value).toFixed(2).replace('-', '−');
}

export function describeTransformError(error, range) {
  if (!error) return '';
  if (error.axis === 'x') {
    return `${error.message} Centre X must stay between ${formatNumber(range.minX)} and ${formatNumber(range.maxX)}.`;
  }
  return `${error.message} Centre Z must stay between ${formatNumber(range.minZ)} and ${formatNumber(range.maxZ)}.`;
}

/**
 * Validates a complete layout document without mutating anything.
 * Returns { ok: true, layout } or { ok: false, errors: string[] }.
 */
export function validateLayoutPayload(payload, { footprints, hierarchy }) {
  const errors = [];

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, errors: ['The file must contain a JSON object.'] };
  }
  if (payload.format !== 'atelier-layout') {
    errors.push('Unknown document format. Expected an Atelier Index layout export.');
  }
  if (payload.version !== 1) {
    errors.push('Unsupported layout version. Expected version 1.');
  }
  if (typeof payload.name !== 'string' || !payload.name.trim() || payload.name.length > 80) {
    errors.push('Layout name must be a non-empty string of 80 characters or fewer.');
  }

  const room = payload.room;
  if (!room || typeof room !== 'object' || Array.isArray(room)) {
    errors.push('Room definition is missing or invalid.');
  } else {
    if (!isFiniteNumber(room.width) || Math.abs(room.width - ROOM.width) > EPSILON) {
      errors.push(`Room width must be ${ROOM.width.toFixed(1)} m.`);
    }
    if (!isFiniteNumber(room.depth) || Math.abs(room.depth - ROOM.depth) > EPSILON) {
      errors.push(`Room depth must be ${ROOM.depth.toFixed(1)} m.`);
    }
    if (!isFiniteNumber(room.height) || Math.abs(room.height - ROOM.height) > EPSILON) {
      errors.push(`Room height must be ${ROOM.height.toFixed(1)} m.`);
    }
  }

  if (!Array.isArray(payload.objects)) {
    errors.push('Objects must be an array of top-level gallery elements.');
    return { ok: false, errors };
  }

  const expectedIds = Object.keys(hierarchy);
  if (payload.objects.length !== expectedIds.length) {
    errors.push(`Layout must contain exactly ${expectedIds.length} top-level objects.`);
  }

  const seen = new Set();
  const layout = {};

  payload.objects.forEach((entry, index) => {
    const label = `Object ${index + 1}`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`${label} must be an object.`);
      return;
    }
    if (typeof entry.id !== 'string' || !Object.hasOwn(hierarchy, entry.id)) {
      errors.push(`${label} has an unknown top-level id.`);
      return;
    }
    if (seen.has(entry.id)) {
      errors.push(`${label} duplicates the id "${entry.id}".`);
      return;
    }
    seen.add(entry.id);

    const expected = hierarchy[entry.id];
    if (typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > 60) {
      errors.push(`${expected.name}: name must be a non-empty string.`);
    }
    if (entry.kind !== 'group') {
      errors.push(`${expected.name}: top-level kind must be "group".`);
    }

    const position = entry.position;
    if (!position || typeof position !== 'object' || Array.isArray(position)) {
      errors.push(`${expected.name}: position must be an object with x, y and z.`);
    } else {
      if (!isFiniteNumber(position.x)) errors.push(`${expected.name}: position.x must be a finite number.`);
      if (!isFiniteNumber(position.z)) errors.push(`${expected.name}: position.z must be a finite number.`);
      if (!isFiniteNumber(position.y) || Math.abs(position.y) > EPSILON) {
        errors.push(`${expected.name}: position.y must be 0 for a floor-based object.`);
      }
    }

    if (!isFiniteNumber(entry.rotationY)) {
      errors.push(`${expected.name}: rotationY must be a finite number.`);
    } else if (Math.abs(entry.rotationY) > MAX_ROTATION_DEG + EPSILON) {
      errors.push(`${expected.name}: rotationY must be between −${MAX_ROTATION_DEG}° and ${MAX_ROTATION_DEG}°.`);
    }

    if (typeof entry.visible !== 'boolean') {
      errors.push(`${expected.name}: visible must be true or false.`);
    }

    if (!Array.isArray(entry.children)) {
      errors.push(`${expected.name}: children must be an array.`);
    } else {
      if (entry.children.length !== expected.children.length) {
        errors.push(`${expected.name}: nested hierarchy is incomplete.`);
      }
      entry.children.forEach((child, childIndex) => {
        const expectedChild = expected.children[childIndex];
        if (!child || typeof child !== 'object' || Array.isArray(child)) {
          errors.push(`${expected.name}: child ${childIndex + 1} must be an object.`);
          return;
        }
        if (!expectedChild) return;
        if (child.id !== expectedChild.id || child.name !== expectedChild.name || child.kind !== expectedChild.kind) {
          errors.push(`${expected.name}: nested hierarchy does not match "${expectedChild.name}".`);
        }
      });
    }

    if (isFiniteNumber(entry.rotationY) && position && isFiniteNumber(position.x) && isFiniteNumber(position.z)) {
      const bounds = checkBounds(footprints[entry.id], position.x, position.z, entry.rotationY);
      if (bounds) {
        const range = allowedCenterRange(footprints[entry.id], entry.rotationY);
        errors.push(`${expected.name}: ${describeTransformError(bounds, range)}`);
      }
    }

    if (
      isFiniteNumber(position?.x) &&
      isFiniteNumber(position?.z) &&
      isFiniteNumber(entry.rotationY) &&
      typeof entry.visible === 'boolean'
    ) {
      layout[entry.id] = {
        x: position.x,
        z: position.z,
        rotationY: entry.rotationY,
        visible: entry.visible,
      };
    }
  });

  for (const id of expectedIds) {
    if (!seen.has(id)) errors.push(`Missing top-level object: ${hierarchy[id].name}.`);
  }

  if (errors.length) return { ok: false, errors };
  return { ok: true, layout };
}

export function serializeLayout(state, hierarchy, name) {
  return {
    format: 'atelier-layout',
    version: 1,
    app: 'Atelier Index — Exhibit Layout Studio',
    name,
    savedAt: new Date().toISOString(),
    room: {
      width: ROOM.width,
      depth: ROOM.depth,
      height: ROOM.height,
    },
    objects: Object.keys(hierarchy).map((id) => {
      const item = state[id];
      const meta = hierarchy[id];
      return {
        id,
        name: meta.name,
        kind: 'group',
        visible: item.visible,
        position: { x: item.x, y: 0, z: item.z },
        rotationY: item.rotationY,
        children: meta.children.map((child) => ({ ...child })),
      };
    }),
  };
}
