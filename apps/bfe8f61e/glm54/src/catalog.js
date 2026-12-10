export const OBJECT_SPECS = Object.freeze({
  'plinth-assembly': {
    name: 'Plinth assembly',
    kind: 'group',
    color: '#c8f169',
    summary: 'Group · 4 children',
    footprint: { minX: -1.03, maxX: 1.03, minZ: -0.62, maxZ: 0.5 },
    children: [
      { id: 'plinth-base', name: 'Plinth base', kind: 'solid' },
      { id: 'display-panel', name: 'Display panel', kind: 'solid' },
      { id: 'artwork', name: 'Artwork', kind: 'artwork' },
      { id: 'sculpture', name: 'Sculpture', kind: 'solid' },
    ],
  },
  'wall-panels': {
    name: 'Wall panels',
    kind: 'group',
    color: '#d8d2c4',
    summary: 'Group · 3 children',
    footprint: { minX: -1.68, maxX: 1.68, minZ: -0.3, maxZ: 0.3 },
    children: [
      { id: 'display-wall', name: 'Display wall', kind: 'solid' },
      { id: 'artwork-left', name: 'Left artwork', kind: 'artwork' },
      { id: 'artwork-right', name: 'Right artwork', kind: 'artwork' },
    ],
  },
  'gallery-bench': {
    name: 'Gallery bench',
    kind: 'group',
    color: '#b98350',
    summary: 'Group · 2 children',
    footprint: { minX: -1.22, maxX: 1.22, minZ: -0.38, maxZ: 0.38 },
    children: [
      { id: 'seat', name: 'Oak seat', kind: 'solid' },
      { id: 'frame', name: 'Steel frame', kind: 'solid' },
    ],
  },
  'lighting-rig': {
    name: 'Lighting rig',
    kind: 'group',
    color: '#5d5d57',
    summary: 'Group · 2 children',
    footprint: { minX: -1.08, maxX: 1.08, minZ: -0.42, maxZ: 0.42 },
    children: [
      { id: 'fixture-left', name: 'Left fixture', kind: 'fixture' },
      { id: 'fixture-right', name: 'Right fixture', kind: 'fixture' },
    ],
  },
});

export const DEFAULT_LAYOUT = Object.freeze({
  'plinth-assembly': { x: 0, z: -1.2, rotationY: 0, visible: true },
  'wall-panels': { x: -3.9, z: -3.75, rotationY: 0, visible: true },
  'gallery-bench': { x: 3.55, z: 0.15, rotationY: -14, visible: true },
  'lighting-rig': { x: 2.2, z: 1.55, rotationY: 0, visible: true },
});

export const OBJECT_ORDER = Object.freeze(Object.keys(OBJECT_SPECS));

export function cloneLayout(layout) {
  const copy = {};
  for (const id of OBJECT_ORDER) {
    copy[id] = { ...layout[id] };
  }
  return copy;
}

export function layoutsMatch(a, b) {
  return OBJECT_ORDER.every((id) => {
    const left = a[id];
    const right = b[id];
    return left && right &&
      left.x === right.x &&
      left.z === right.z &&
      left.rotationY === right.rotationY &&
      left.visible === right.visible;
  });
}
