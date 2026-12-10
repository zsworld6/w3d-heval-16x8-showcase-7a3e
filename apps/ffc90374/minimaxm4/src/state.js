import { DEFAULT_POINTS, TETRAHEDRA, computeModel, roundPoint, validateCoordinates } from './geometry.js';

export function createState() {
  return {
    points: DEFAULT_POINTS.map((point) => point.slice()),
    periodic: true,
    visibility: { points: true, tetrahedra: true, links: true },
    selected: 0,
  };
}

export function applyPointEdit(state, pointIndex, raw) {
  const result = validateCoordinates(raw);
  if (!result.ok) return result;
  state.points[pointIndex] = result.values;
  return result;
}

export function resetState(state) {
  state.points = DEFAULT_POINTS.map((point) => point.slice());
  state.periodic = true;
  state.visibility = { points: true, tetrahedra: true, links: true };
  state.selected = 0;
  return state;
}

export function snapshotExport(state) {
  const model = computeModel(state.points, TETRAHEDRA, state.periodic);
  return {
    mode: state.periodic ? 'periodic' : 'non-periodic',
    periodic: state.periodic,
    points: state.points.map((point) => point.slice()),
    tetrahedra: TETRAHEDRA.map((tetrahedron) => tetrahedron.slice()),
    barycenters: model.barycenters.map((barycenter) => roundPoint(barycenter)),
    links: model.links.map((link) => ({
      tetrahedra: [link.a, link.b],
      face: link.face.slice(),
      from: roundPoint(link.from),
      to: roundPoint(link.to),
    })),
  };
}

export function formatExport(data) {
  const formatValue = (value) => {
    if (Array.isArray(value)) {
      const items = value.map((item) => formatValue(item));
      if (value.every((item) => typeof item === 'number')) return `[${items.join(', ')}]`;
      return `[\n${items.map((item) => `    ${item}`).join(',\n')}\n  ]`;
    }
    if (value !== null && typeof value === 'object') {
      const entries = Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${formatValue(item)}`);
      return `{ ${entries.join(', ')} }`;
    }
    return JSON.stringify(value);
  };
  const entries = Object.entries(data).map(([key, value]) => `  ${JSON.stringify(key)}: ${formatValue(value)}`);
  return `{\n${entries.join(',\n')}\n}\n`;
}
