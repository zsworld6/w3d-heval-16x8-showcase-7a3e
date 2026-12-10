export const SCHEMA = "stillspace.exhibit-layout";
export const SCHEMA_VERSION = 1;
export const ROOM = Object.freeze({ width: 16, depth: 12, height: 4.8 });
export const ROOM_BOUNDS = Object.freeze({ minX: -7.8, maxX: 7.8, minZ: -5.8, maxZ: 5.8 });
export const ROTATION_LIMIT = 180;

const NODE_TEMPLATES = [
  {
    id: "display-group",
    type: "group",
    children: [
      {
        id: "central-plinth",
        type: "plinth",
        children: [
          { id: "artifact-no-01", type: "artifact", children: [] },
        ],
      },
      { id: "interpretation-panel", type: "panel", children: [] },
    ],
  },
  { id: "bench", type: "bench", children: [] },
];

const FOOTPRINTS = Object.freeze({
  plinth: { width: 2.35, depth: 1.85 },
  artifact: { width: 1.3, depth: 1.3 },
  panel: { width: 2.05, depth: 0.72 },
  bench: { width: 3.6, depth: 1.15 },
});

const DEFAULT_LAYOUT = {
  schema: SCHEMA,
  version: SCHEMA_VERSION,
  name: "UAE Gallery — Exhibition 01",
  room: { ...ROOM },
  objects: [
    {
      id: "display-group",
      name: "Plinth & panel",
      type: "group",
      position: { x: -1.15, z: -0.35 },
      rotation: 0,
      visible: true,
      children: [
        {
          id: "central-plinth",
          name: "Central plinth",
          type: "plinth",
          position: { x: -0.65, z: 0.35 },
          rotation: 0,
          visible: true,
          children: [
            {
              id: "artifact-no-01",
              name: "Artifact No. 01",
              type: "artifact",
              position: { x: 0, z: 0 },
              rotation: 15,
              visible: true,
              children: [],
            },
          ],
        },
        {
          id: "interpretation-panel",
          name: "Interpretation panel",
          type: "panel",
          position: { x: 2.15, z: -0.65 },
          rotation: -8,
          visible: true,
          children: [],
        },
      ],
    },
    {
      id: "bench",
      name: "Gallery bench",
      type: "bench",
      position: { x: 3.65, z: 3.25 },
      rotation: -12,
      visible: true,
      children: [],
    },
  ],
};

export class LayoutValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "LayoutValidationError";
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function createDefaultLayout() {
  return clone(DEFAULT_LAYOUT);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requirePlainObject(value, path) {
  if (!isPlainObject(value)) {
    throw new LayoutValidationError(`${path} must be an object.`);
  }
}

function requireString(value, path, maxLength = 80) {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maxLength) {
    throw new LayoutValidationError(`${path} must be a non-empty string of ${maxLength} characters or fewer.`);
  }
  return value.trim();
}

function requireFiniteNumber(value, path) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new LayoutValidationError(`${path} must be a finite number.`);
  }
  return value;
}

function cleanNumber(value) {
  const rounded = Math.round(value * 10000) / 10000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function validatePosition(position, path, isTopLevel) {
  requirePlainObject(position, path);
  const x = requireFiniteNumber(position.x, `${path}.x`);
  const z = requireFiniteNumber(position.z, `${path}.z`);
  if (!isTopLevel && (Math.abs(x) > 24 || Math.abs(z) > 24)) {
    throw new LayoutValidationError(`${path} exceeds the supported local coordinate range of ±24 m.`);
  }
  return { x: cleanNumber(x), z: cleanNumber(z) };
}

function validateRotation(rotation, path) {
  requireFiniteNumber(rotation, path);
  if (rotation < -ROTATION_LIMIT || rotation > ROTATION_LIMIT) {
    throw new LayoutValidationError(`${path} must be between −180° and 180°; received ${rotation}.`);
  }
  return cleanNumber(rotation);
}

function validateNode(node, template, path, isTopLevel = false) {
  requirePlainObject(node, path);
  if (node.id !== template.id) {
    throw new LayoutValidationError(`${path}.id must be “${template.id}”; received ${JSON.stringify(node.id)}.`);
  }
  if (node.type !== template.type) {
    throw new LayoutValidationError(`${path}.type must be “${template.type}” for ${template.id}.`);
  }
  if (typeof node.visible !== "boolean") {
    throw new LayoutValidationError(`${path}.visible must be true or false.`);
  }
  if (!Array.isArray(node.children)) {
    throw new LayoutValidationError(`${path}.children must be an array.`);
  }
  if (node.children.length !== template.children.length) {
    throw new LayoutValidationError(`${path}.children must contain exactly ${template.children.length} element(s) for the supported gallery hierarchy.`);
  }

  const childrenById = new Map();
  node.children.forEach((child, index) => {
    requirePlainObject(child, `${path}.children[${index}]`);
    if (typeof child.id !== "string") {
      throw new LayoutValidationError(`${path}.children[${index}].id must be a string.`);
    }
    if (childrenById.has(child.id)) {
      throw new LayoutValidationError(`${path}.children contains duplicate id “${child.id}”.`);
    }
    childrenById.set(child.id, child);
  });

  const children = template.children.map((childTemplate) => {
    if (!childrenById.has(childTemplate.id)) {
      throw new LayoutValidationError(`${path}.children is missing required element “${childTemplate.id}”.`);
    }
    const child = childrenById.get(childTemplate.id);
    return validateNode(child, childTemplate, `${path}.children[id=${childTemplate.id}]`);
  });

  return {
    id: template.id,
    name: requireString(node.name, `${path}.name`),
    type: template.type,
    position: validatePosition(node.position, `${path}.position`, isTopLevel),
    rotation: validateRotation(node.rotation, `${path}.rotation`),
    visible: node.visible,
    children,
  };
}

function ownCorners(node) {
  const footprint = FOOTPRINTS[node.type];
  if (!footprint) return [];
  const halfWidth = footprint.width / 2;
  const halfDepth = footprint.depth / 2;
  return [
    { x: -halfWidth, z: -halfDepth },
    { x: halfWidth, z: -halfDepth },
    { x: halfWidth, z: halfDepth },
    { x: -halfWidth, z: halfDepth },
  ];
}

function rotatePoint(point, degrees) {
  const radians = degrees * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  return {
    x: point.x * cosine + point.z * sine,
    z: -point.x * sine + point.z * cosine,
  };
}

function localFootprintPoints(node) {
  const points = ownCorners(node);
  node.children.forEach((child) => {
    localFootprintPoints(child).forEach((point) => {
      const rotated = rotatePoint(point, child.rotation);
      points.push({ x: rotated.x + child.position.x, z: rotated.z + child.position.z });
    });
  });
  return points;
}

export function getNodeBounds(node) {
  const points = localFootprintPoints(node).map((point) => {
    const rotated = rotatePoint(point, node.rotation);
    return { x: rotated.x + node.position.x, z: rotated.z + node.position.z };
  });
  if (points.length === 0) {
    throw new LayoutValidationError(`Element “${node.id}” has no measurable footprint.`);
  }
  return points.reduce((bounds, point) => ({
    minX: Math.min(bounds.minX, point.x),
    maxX: Math.max(bounds.maxX, point.x),
    minZ: Math.min(bounds.minZ, point.z),
    maxZ: Math.max(bounds.maxZ, point.z),
  }), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity });
}

export function getObjectLimits(node) {
  const positionedClone = clone(node);
  positionedClone.position = { x: 0, z: 0 };
  const bounds = getNodeBounds(positionedClone);
  return {
    x: { min: ROOM_BOUNDS.minX - bounds.minX, max: ROOM_BOUNDS.maxX - bounds.maxX },
    z: { min: ROOM_BOUNDS.minZ - bounds.minZ, max: ROOM_BOUNDS.maxZ - bounds.maxZ },
  };
}

function formatBound(value) {
  return value.toFixed(2);
}

function validateTopLevelBounds(node, path) {
  const bounds = getNodeBounds(node);
  const tolerance = 0.00001;
  if (
    bounds.minX < ROOM_BOUNDS.minX - tolerance ||
    bounds.maxX > ROOM_BOUNDS.maxX + tolerance ||
    bounds.minZ < ROOM_BOUNDS.minZ - tolerance ||
    bounds.maxZ > ROOM_BOUNDS.maxZ + tolerance
  ) {
    throw new LayoutValidationError(
      `${path} (“${node.name}”) extends outside the room. Its footprint occupies x ${formatBound(bounds.minX)}…${formatBound(bounds.maxX)} m and z ${formatBound(bounds.minZ)}…${formatBound(bounds.maxZ)} m; allowed room bounds are x −7.80…7.80 m and z −5.80…5.80 m.`,
    );
  }
}

export function validateLayout(input) {
  requirePlainObject(input, "Layout");
  if (input.schema !== SCHEMA) {
    throw new LayoutValidationError(`Layout.schema must be “${SCHEMA}”.`);
  }
  if (input.version !== SCHEMA_VERSION) {
    throw new LayoutValidationError(`Layout.version must be ${SCHEMA_VERSION}.`);
  }
  requirePlainObject(input.room, "Layout.room");
  ["width", "depth", "height"].forEach((dimension) => {
    const value = requireFiniteNumber(input.room[dimension], `Layout.room.${dimension}`);
    if (value !== ROOM[dimension]) {
      throw new LayoutValidationError(`Layout.room.${dimension} must be ${ROOM[dimension]} m for this gallery.`);
    }
  });
  if (!Array.isArray(input.objects)) {
    throw new LayoutValidationError("Layout.objects must be an array.");
  }
  if (input.objects.length !== NODE_TEMPLATES.length) {
    throw new LayoutValidationError(`Layout.objects must contain exactly ${NODE_TEMPLATES.length} top-level elements.`);
  }

  const objectsById = new Map();
  input.objects.forEach((object, index) => {
    requirePlainObject(object, `Layout.objects[${index}]`);
    if (typeof object.id !== "string") {
      throw new LayoutValidationError(`Layout.objects[${index}].id must be a string.`);
    }
    if (objectsById.has(object.id)) {
      throw new LayoutValidationError(`Layout.objects contains duplicate top-level id “${object.id}”.`);
    }
    objectsById.set(object.id, object);
  });

  const objects = NODE_TEMPLATES.map((template) => {
    if (!objectsById.has(template.id)) {
      throw new LayoutValidationError(`Layout.objects is missing required top-level element “${template.id}”.`);
    }
    const object = validateNode(objectsById.get(template.id), template, `Layout.objects[id=${template.id}]`, true);
    validateTopLevelBounds(object, `Layout.objects[id=${template.id}]`);
    return object;
  });

  return {
    schema: SCHEMA,
    version: SCHEMA_VERSION,
    name: requireString(input.name, "Layout.name"),
    room: { ...ROOM },
    objects,
  };
}

export function getTopLevelObject(layout, id) {
  return layout.objects.find((object) => object.id === id);
}

export function countDescendants(node) {
  return node.children.reduce((total, child) => total + 1 + countDescendants(child), 0);
}

export function tryValidateStoredLayout(input) {
  try {
    return validateLayout(input);
  } catch {
    return null;
  }
}
