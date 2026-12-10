import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_POINTS,
  TETRAHEDRA,
  buildFaceAdjacency,
  centroid,
  computeModel,
  incidentTetrahedra,
  isInsideUnitCube,
  minImageDelta,
  parseCoordinate,
  signedVolume,
  tetrahedronVertices,
  validateCoordinates,
} from '../src/geometry.js';
import { applyPointEdit, createState, formatExport, resetState, snapshotExport } from '../src/state.js';

const close = (actual, expected, tolerance = 1e-12) =>
  Math.abs(actual - expected) <= tolerance;

const closePoint = (actual, expected, tolerance = 1e-12) =>
  actual.length === expected.length && actual.every((value, axis) => close(value, expected[axis], tolerance));

test('default points are distinct and inside the closed unit cube', () => {
  const seen = new Set();
  DEFAULT_POINTS.forEach((point) => {
    assert.equal(point.length, 3);
    assert.ok(isInsideUnitCube(point), `point ${point} is outside the cube`);
    const key = point.map((value) => value.toFixed(9)).join(',');
    assert.ok(!seen.has(key), `duplicate point ${point}`);
    seen.add(key);
  });
});

test('minimum image keeps displacements within half a cell', () => {
  assert.ok(close(minImageDelta(0.6), -0.4));
  assert.ok(close(minImageDelta(-0.6), 0.4));
  assert.ok(close(minImageDelta(0.4), 0.4));
  assert.ok(close(minImageDelta(1.25), 0.25));
  assert.ok(close(minImageDelta(-1.25), -0.25));
  assert.equal(minImageDelta(0), 0);
  assert.equal(minImageDelta(1), 0);
  assert.equal(minImageDelta(0.5), -0.5);
  assert.equal(minImageDelta(-0.5), -0.5);
});

test('every tetrahedron is non-degenerate in both modes', () => {
  for (const periodic of [true, false]) {
    const model = computeModel(DEFAULT_POINTS, TETRAHEDRA, periodic);
    model.vertices.forEach((vertices, index) => {
      assert.ok(Math.abs(signedVolume(vertices)) > 1e-4, `tetrahedron ${index} is degenerate`);
    });
  }
});

test('periodic vertices are minimum images relative to the first vertex', () => {
  TETRAHEDRA.forEach((tetrahedron) => {
    const drawn = tetrahedronVertices(DEFAULT_POINTS, tetrahedron, true);
    const anchor = DEFAULT_POINTS[tetrahedron[0]];
    assert.deepEqual(drawn[0], anchor);
    tetrahedron.forEach((pointIndex, position) => {
      if (position === 0) return;
      const stored = DEFAULT_POINTS[pointIndex];
      const expected = anchor.map((value, axis) => value + minImageDelta(stored[axis] - value));
      assert.ok(closePoint(drawn[position], expected));
      drawn[position].forEach((value, axis) => {
        assert.ok(Math.abs(value - anchor[axis]) <= 0.5 + 1e-12);
      });
    });
  });
});

test('periodic mode draws the wrapped half of the cell one cell to the right', () => {
  const model = computeModel(DEFAULT_POINTS, TETRAHEDRA, true);
  const drawnByPoint = new Map();
  model.vertices.forEach((vertices, index) => {
    TETRAHEDRA[index].forEach((pointIndex, position) => {
      drawnByPoint.set(pointIndex, vertices[position]);
    });
  });
  const shifted = [];
  drawnByPoint.forEach((drawn, pointIndex) => {
    const stored = DEFAULT_POINTS[pointIndex];
    if (closePoint(drawn, stored)) return;
    shifted.push(pointIndex);
    assert.ok(closePoint(drawn, [stored[0] + 1, stored[1], stored[2]]), `point ${pointIndex} was not unwrapped along x`);
  });
  assert.deepEqual(shifted.sort((a, b) => a - b), [1, 4, 6, 7, 8, 9]);
});

test('non-periodic vertices are the stored positions', () => {
  const model = computeModel(DEFAULT_POINTS, TETRAHEDRA, false);
  model.vertices.forEach((vertices, index) => {
    assert.deepEqual(vertices, TETRAHEDRA[index].map((pointIndex) => [...DEFAULT_POINTS[pointIndex]]));
  });
});

test('barycenters are the centroids of the drawn tetrahedra', () => {
  const periodic = computeModel(DEFAULT_POINTS, TETRAHEDRA, true);
  const direct = computeModel(DEFAULT_POINTS, TETRAHEDRA, false);
  periodic.barycenters.forEach((barycenter, index) => {
    assert.ok(closePoint(barycenter, centroid(periodic.vertices[index])));
  });
  direct.barycenters.forEach((barycenter, index) => {
    assert.ok(closePoint(barycenter, centroid(direct.vertices[index])));
    assert.ok(isInsideUnitCube(barycenter));
  });
  assert.ok(periodic.barycenters.some((barycenter) => !isInsideUnitCube(barycenter)));
  assert.ok(periodic.barycenters.some((barycenter) => isInsideUnitCube(barycenter)));
});

test('face adjacency pairs tetrahedra that share exactly three vertices', () => {
  const pairs = buildFaceAdjacency(TETRAHEDRA);
  assert.equal(pairs.length, 15);
  const seen = new Set();
  pairs.forEach(({ a, b, face }) => {
    assert.ok(a < b);
    const shared = TETRAHEDRA[a].filter((vertex) => TETRAHEDRA[b].includes(vertex));
    assert.equal(shared.length, 3);
    assert.deepEqual([...shared].sort((p, q) => p - q), face);
    const key = `${a}-${b}`;
    assert.ok(!seen.has(key));
    seen.add(key);
  });
});

test('periodic links follow the minimum image between barycenters', () => {
  const periodic = computeModel(DEFAULT_POINTS, TETRAHEDRA, true);
  const direct = computeModel(DEFAULT_POINTS, TETRAHEDRA, false);
  periodic.links.forEach((link, index) => {
    const from = periodic.barycenters[link.a];
    const other = periodic.barycenters[link.b];
    link.to.forEach((value, axis) => {
      const delta = value - link.from[axis];
      assert.ok(close(delta, minImageDelta(other[axis] - from[axis])));
      assert.ok(Math.abs(delta) <= 0.5 + 1e-12);
    });
    assert.ok(closePoint(link.from, from));
    assert.ok(close(link.length, Math.hypot(...link.to.map((value, axis) => value - link.from[axis]))));
    assert.equal(link.crossesBoundary, !isInsideUnitCube(link.from) || !isInsideUnitCube(link.to));
  });
  assert.ok(periodic.links.some((link) => link.crossesBoundary));
  assert.ok(periodic.links.some((link) => !link.crossesBoundary));
  direct.links.forEach((link) => {
    assert.deepEqual(link.to, direct.barycenters[link.b]);
    assert.equal(link.crossesBoundary, false);
  });
  assert.equal(periodic.links.length, direct.links.length);
});

test('editing a point reshapes only its incident tetrahedra', () => {
  const before = computeModel(DEFAULT_POINTS, TETRAHEDRA, true);
  const points = DEFAULT_POINTS.map((point) => point.slice());
  const edited = 3;
  points[edited] = [0.5, 0.4, 0.6];
  const after = computeModel(points, TETRAHEDRA, true);
  const incident = incidentTetrahedra(TETRAHEDRA, edited);
  assert.deepEqual(incident, [8, 9, 10]);
  after.vertices.forEach((vertices, index) => {
    if (incident.includes(index)) assert.notDeepEqual(vertices, before.vertices[index]);
    else assert.deepEqual(vertices, before.vertices[index]);
  });
  after.barycenters.forEach((barycenter, index) => {
    if (incident.includes(index)) assert.notDeepEqual(barycenter, before.barycenters[index]);
    else assert.deepEqual(barycenter, before.barycenters[index]);
  });
  after.links.forEach((link, index) => {
    const touched = incident.includes(link.a) || incident.includes(link.b);
    if (touched) assert.notDeepEqual(link, before.links[index]);
    else assert.deepEqual(link, before.links[index]);
  });
});

test('coordinate parsing accepts numbers in the closed unit cube', () => {
  const accepted = [
    ['0', 0],
    ['1', 1],
    ['0.5', 0.5],
    [' 0.25 ', 0.25],
    ['+0.5', 0.5],
    ['.5', 0.5],
    ['1e-1', 0.1],
    ['0.000', 0],
    ['1.000', 1],
    ['-0', 0],
  ];
  accepted.forEach(([raw, expected]) => {
    const result = parseCoordinate(raw, 'X');
    assert.equal(result.ok, true, `${raw} should be accepted`);
    assert.equal(result.value, expected);
    assert.ok(Object.is(result.value, expected) || result.value === expected);
  });
});

test('coordinate parsing rejects non-numeric and out-of-cube input', () => {
  const rejected = [
    ['', 'required'],
    ['   ', 'required'],
    ['abc', 'must be a number'],
    ['1,5', 'must be a number'],
    ['0x1', 'must be a number'],
    ['1 2', 'must be a number'],
    ['--1', 'must be a number'],
    ['1e', 'must be a number'],
    ['NaN', 'must be a number'],
    ['Infinity', 'must be a number'],
    ['1e400', 'finite'],
    ['-0.0000001', 'outside'],
    ['1.0000001', 'outside'],
    ['1.5', 'outside'],
    ['-1', 'outside'],
    ['42', 'outside'],
  ];
  rejected.forEach(([raw, fragment]) => {
    const result = parseCoordinate(raw, 'Y');
    assert.equal(result.ok, false, `${raw} should be rejected`);
    assert.ok(result.error.startsWith('Y '), result.error);
    assert.ok(result.error.includes(fragment), `${raw}: ${result.error}`);
    assert.equal(result.value, undefined);
  });
});

test('validation reports every invalid field', () => {
  const result = validateCoordinates(['abc', '0.5', '2']);
  assert.equal(result.ok, false);
  assert.equal(result.values, null);
  assert.deepEqual(Object.keys(result.errors), ['x', 'z']);
  assert.ok(result.message.includes('X must be a number'));
  assert.ok(result.message.includes('Z = 2 is outside the unit cube [0, 1].'));
  const valid = validateCoordinates(['0', '0.5', '1']);
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.values, [0, 0.5, 1]);
  assert.equal(valid.message, '');
});

test('invalid edits leave the state and the export unchanged', () => {
  const state = createState();
  const before = JSON.stringify(snapshotExport(state));
  const model = computeModel(state.points, TETRAHEDRA, state.periodic);
  const result = applyPointEdit(state, 2, ['abc', '0.5', '1.5']);
  assert.equal(result.ok, false);
  assert.equal(JSON.stringify(snapshotExport(state)), before);
  assert.deepEqual(state.points[2], [...DEFAULT_POINTS[2]]);
  assert.deepEqual(computeModel(state.points, TETRAHEDRA, state.periodic), model);
});

test('valid edits update the point and the export', () => {
  const state = createState();
  const result = applyPointEdit(state, 2, ['0.25', '0.5', '0.75']);
  assert.equal(result.ok, true);
  assert.deepEqual(state.points[2], [0.25, 0.5, 0.75]);
  const exported = snapshotExport(state);
  assert.deepEqual(exported.points[2], [0.25, 0.5, 0.75]);
  const model = computeModel(state.points, TETRAHEDRA, state.periodic);
  exported.barycenters.forEach((barycenter, index) => {
    assert.ok(closePoint(barycenter, model.barycenters[index], 1e-9));
  });
});

test('reset restores defaults and visibility flags', () => {
  const state = createState();
  const initial = JSON.stringify(snapshotExport(state));
  applyPointEdit(state, 5, ['0.1', '0.2', '0.3']);
  state.periodic = false;
  state.visibility = { points: false, tetrahedra: false, links: false };
  state.selected = 4;
  resetState(state);
  assert.equal(state.periodic, true);
  assert.deepEqual(state.visibility, { points: true, tetrahedra: true, links: true });
  assert.equal(state.selected, 0);
  assert.deepEqual(state.points, DEFAULT_POINTS.map((point) => [...point]));
  assert.equal(JSON.stringify(snapshotExport(state)), initial);
});

test('formatted export parses back to the same document', () => {
  const state = createState();
  const data = snapshotExport(state);
  const text = formatExport(data);
  assert.deepEqual(JSON.parse(text), data);
  assert.ok(text.split('\n').length < 80);
  assert.ok(text.includes('"points": [\n    [0.78, 0.55, 0.4],'));
});

test('export carries the mode, points, tetrahedra, barycenters and links', () => {
  const state = createState();
  const periodic = snapshotExport(state);
  assert.deepEqual(Object.keys(periodic), ['mode', 'periodic', 'points', 'tetrahedra', 'barycenters', 'links']);
  assert.equal(periodic.mode, 'periodic');
  assert.equal(periodic.periodic, true);
  assert.equal(periodic.points.length, DEFAULT_POINTS.length);
  assert.equal(periodic.tetrahedra.length, TETRAHEDRA.length);
  assert.equal(periodic.barycenters.length, TETRAHEDRA.length);
  assert.equal(periodic.links.length, 15);
  periodic.links.forEach((link) => {
    assert.equal(link.tetrahedra.length, 2);
    assert.equal(link.face.length, 3);
    assert.equal(link.from.length, 3);
    assert.equal(link.to.length, 3);
  });
  state.periodic = false;
  const direct = snapshotExport(state);
  assert.equal(direct.mode, 'non-periodic');
  assert.equal(direct.periodic, false);
  assert.notDeepEqual(direct.barycenters, periodic.barycenters);
  assert.notDeepEqual(direct.links, periodic.links);
});
