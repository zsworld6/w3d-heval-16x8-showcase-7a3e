export const room = Object.freeze({ width: 12, depth: 9, height: 3.6 });

export const elements = Object.freeze({
  display: { type: 'group', label: 'Display assembly', detail: 'Group · 2 nested objects' },
  plinth: { type: 'plinth', label: 'Plinth', detail: 'Nested object · positions relative to assembly', footprint: [0.65, 0.65] },
  panel: { type: 'panel', label: 'Artwork panel', detail: 'Nested object · positions relative to assembly', footprint: [0.93, 0.29] },
  bench: { type: 'bench', label: 'Gallery bench', detail: 'Standalone object · floor level', footprint: [1.31, 0.36] },
});

const element = (id, x, z, rotation, children = []) => ({ id, type: elements[id].type, position: { x, z }, rotation, visible: true, children });

export function defaultLayout() {
  return { version: 1, elements: [
    element('display', -0.65, 0.65, 0, [element('plinth', -0.88, 0.82, -12), element('panel', 0.8, -0.9, -13)]),
    element('bench', 3.08, 1.68, -9),
  ] };
}

function hasKeys(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function checkFootprint(expected, transform) {
  const footprint = elements[expected.id].footprint;
  const cosine = Math.cos(transform.angle);
  const sine = Math.sin(transform.angle);
  const halfWidth = footprint ? Math.abs(cosine) * footprint[0] + Math.abs(sine) * footprint[1] : 0;
  const halfDepth = footprint ? Math.abs(sine) * footprint[0] + Math.abs(cosine) * footprint[1] : 0;
  if (Math.abs(transform.x) + halfWidth > room.width / 2 + 1e-9 || Math.abs(transform.z) + halfDepth > room.depth / 2 + 1e-9) {
    throw new Error(`${elements[expected.id].label} would extend outside the ${room.width} × ${room.depth} m room.`);
  }
}

function validateLevel(nodes, expectedNodes, parent) {
  if (!Array.isArray(nodes) || nodes.length !== expectedNodes.length) throw new Error('The scene hierarchy does not match this gallery.');
  return expectedNodes.map(expected => {
    const node = nodes.find(candidate => candidate?.id === expected.id);
    const label = elements[expected.id].label;
    if (!node) throw new Error(`${label} is missing or in the wrong group.`);
    if (!hasKeys(node, ['id', 'type', 'position', 'rotation', 'visible', 'children']) || node.type !== expected.type) {
      throw new Error(`${label} has an invalid element type or fields.`);
    }
    if (!hasKeys(node.position, ['x', 'z']) || !Number.isFinite(node.position.x) || !Number.isFinite(node.position.z)) {
      throw new Error(`${label} needs finite numeric X and Z positions.`);
    }
    if (!Number.isFinite(node.rotation) || Math.abs(node.rotation) > 180) throw new Error(`${label} rotation must be between −180° and 180°.`);
    if (typeof node.visible !== 'boolean') throw new Error(`${label} visibility must be true or false.`);
    const { x, z } = node.position;
    const cosine = Math.cos(parent.angle);
    const sine = Math.sin(parent.angle);
    const transform = { x: parent.x + x * cosine + z * sine, z: parent.z - x * sine + z * cosine, angle: parent.angle + node.rotation * Math.PI / 180 };
    checkFootprint(expected, transform);
    return { id: expected.id, type: expected.type, position: { x, z }, rotation: node.rotation, visible: node.visible, children: validateLevel(node.children, expected.children, transform) };
  });
}

export function validateLayout(value) {
  if (!hasKeys(value, ['version', 'elements']) || value.version !== 1) throw new Error('Expected a version 1 gallery layout.');
  return { version: 1, elements: validateLevel(value.elements, defaultLayout().elements, { x: 0, z: 0, angle: 0 }) };
}

export function findElement(nodes, id) {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findElement(node.children, id);
    if (found) return found;
  }
  return undefined;
}
