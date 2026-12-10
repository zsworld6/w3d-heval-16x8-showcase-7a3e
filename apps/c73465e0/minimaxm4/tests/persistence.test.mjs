/**
 * Contract tests for the offline world persistence layer.
 *
 * Run with:  node tests/persistence.test.mjs
 * (needs ./node_modules/three, i.e. `npm ci` first; no browser required)
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as P from '../js/persistence.js';

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}
globalThis.localStorage = new MemoryStorage();

let passed = 0;
function test(name, fn) {
  try { fn(); passed += 1; console.log(`  ok  ${name}`); }
  catch (err) { console.error(`FAIL  ${name}\n${err.stack}`); process.exitCode = 1; }
}

function makeMesh(geometry, color = 0xff00aa, name = 'Mesh') {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.2 }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = { isUserCreated: true, name };
  mesh.position.set(1, 2, 3);
  mesh.rotation.set(0.1, 0.2, 0.3);
  mesh.scale.set(1.5, 1.5, 1.5);
  return mesh;
}

function makeWorld() {
  const cube = makeMesh(new THREE.BoxGeometry(1, 2, 3), 0xff5fa2, 'Cube');
  const group = new THREE.Group();
  group.userData = { isUserCreated: true, name: 'Group' };
  group.position.set(-2, 0.5, 0);
  const sphere = makeMesh(new THREE.SphereGeometry(0.7, 24, 16), 0x4cc9f0, 'Sphere');
  sphere.userData.isUserCreated = false;
  group.add(sphere);
  group.add(makeMesh(new THREE.TorusGeometry(0.5, 0.2, 12, 32), 0xffc857, 'Torus'));
  const empty = new THREE.Object3D();
  empty.userData = { isUserCreated: true, name: 'Empty', nested: { deep: [1, 'two', true, null] } };
  empty.add(makeMesh(new THREE.ConeGeometry(0.4, 1, 16), 0x7bd88f, 'Cone'));
  return [cube, group, empty];
}

test('serializes meshes, groups and Object3D hierarchies', () => {
  const roots = makeWorld();
  const { ok, snapshot, problems } = P.serializeWorld(roots);
  assert.equal(ok, true, JSON.stringify(problems));
  assert.equal(snapshot.format, 'vibe-draw-world');
  assert.equal(snapshot.version, 1);
  assert.equal(snapshot.objects.length, 3);
  const [cube, group, empty] = snapshot.objects;
  assert.equal(cube.type, 'mesh');
  assert.equal(cube.name, 'Cube');
  assert.deepEqual(cube.position, [1, 2, 3]);
  assert.deepEqual(cube.rotation, [0.1, 0.2, 0.3]);
  assert.deepEqual(cube.scale, [1.5, 1.5, 1.5]);
  assert.deepEqual(cube.transform.position, [1, 2, 3]);
  assert.equal(cube.geometry.type, 'BoxGeometry');
  assert.deepEqual(cube.geometry.parameters, { width: 1, height: 2, depth: 3, widthSegments: 1, heightSegments: 1, depthSegments: 1 });
  assert.equal(cube.material.type, 'MeshStandardMaterial');
  assert.equal(cube.material.properties.color, '#ff5fa2');
  assert.equal(cube.material.properties.roughness, 0.4);
  assert.equal(cube.material.color, '#ff5fa2');
  assert.equal(cube.userData.isUserCreated, true);
  assert.equal(group.type, 'group');
  assert.equal(group.children.length, 2);
  assert.equal(group.children[0].name, 'Sphere');
  assert.equal(empty.type, 'object');
  assert.equal(empty.children.length, 1);
  assert.equal(empty.children[0].type, 'mesh');
  assert.deepEqual(empty.userData.nested, { deep: [1, 'two', true, null] });
  assert.ok(snapshot.savedAt);
  assert.equal(snapshot.nodeCount, 6);
  assert.ok(JSON.stringify(snapshot).length > 100);
});

test('round-trips through validate + build', () => {
  const roots = makeWorld();
  const { snapshot } = P.serializeWorld(roots);
  const validated = P.validateSnapshot(JSON.parse(JSON.stringify(snapshot)));
  assert.equal(validated.ok, true, JSON.stringify(validated.errors));
  const built = P.buildWorldObjects(validated.snapshot);
  assert.equal(built.ok, true);
  assert.equal(built.objects.length, 3);
  const [cube, group, empty] = built.objects;
  assert.equal(cube.uuid, roots[0].uuid, 'uuid is preserved');
  assert.deepEqual(cube.userData, roots[0].userData, 'userData round-trips verbatim');
  assert.equal(cube.name, 'Cube');
  assert.equal(cube.userData.name, 'Cube');
  assert.deepEqual(cube.position.toArray(), [1, 2, 3]);
  assert.deepEqual(cube.scale.toArray(), [1.5, 1.5, 1.5]);
  assert.equal(cube.geometry.type, 'BoxGeometry');
  assert.equal(cube.geometry.parameters.width, 1);
  assert.equal(cube.material.type, 'MeshStandardMaterial');
  assert.equal(cube.material.color.getHexString(), 'ff5fa2');
  assert.equal(cube.castShadow, true);
  assert.equal(group.children.length, 2);
  assert.equal(group.children[0].geometry.type, 'SphereGeometry');
  assert.equal(empty.type, 'Object3D');
  assert.equal(empty.children[0].geometry.type, 'ConeGeometry');
  assert.deepEqual(empty.userData.nested, { deep: [1, 'two', true, null] });
  // re-serializing the restored world produces the same nodes
  const again = P.serializeWorld(built.objects);
  assert.equal(again.ok, true, JSON.stringify(again.problems));
  assert.deepEqual(again.snapshot.objects, snapshot.objects);
});

test('aborts on unsupported objects and reports them', () => {
  const cases = [
    ['light', () => { const l = new THREE.PointLight(0xffffff); l.userData = { isUserCreated: true, name: 'Lamp' }; return l; }, /PointLight/],
    ['camera', () => { const c = new THREE.PerspectiveCamera(); c.userData = { isUserCreated: true, name: 'Cam' }; return c; }, /PerspectiveCamera/],
    ['skinned mesh', () => { const m = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); m.userData = { isUserCreated: true, name: 'Skin' }; return m; }, /SkinnedMesh/],
    ['instanced mesh', () => { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), 3); m.userData = { isUserCreated: true, name: 'Inst' }; return m; }, /InstancedMesh/],
    ['custom buffer geometry', () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0], 3)); return makeMesh(g, 0xffffff, 'Custom'); }, /not a supported primitive/],
    ['modified geometry', () => { const g = new THREE.BoxGeometry(1,1,1); g.attributes.position.setX(0, 99); return makeMesh(g, 0xffffff, 'Edited'); }, /modified after creation/],
    ['textured material', () => { const m = makeMesh(new THREE.BoxGeometry(), 0xffffff, 'Textured'); m.material.map = new THREE.Texture(); return m; }, /texture/],
    ['shader material', () => { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.ShaderMaterial()); m.userData = { isUserCreated: true, name: 'Shader' }; return m; }, /not a supported material/],
    ['function in userData', () => { const m = makeMesh(new THREE.BoxGeometry(), 0xffffff, 'Fn'); m.userData.handler = () => {}; return m; }, /not JSON-safe/],
    ['class instance in userData', () => { const m = makeMesh(new THREE.BoxGeometry(), 0xffffff, 'Cls'); m.userData.color = new THREE.Color(1,0,0); return m; }, /not JSON-safe/],
    ['unsupported child', () => { const g = new THREE.Group(); g.userData = { isUserCreated: true, name: 'Group' }; g.add(new THREE.PointLight()); return g; }, /PointLight/],
  ];
  for (const [label, make, pattern] of cases) {
    const object = make();
    const result = P.serializeWorld([object]);
    assert.equal(result.ok, false, `${label} should abort`);
    assert.equal(result.snapshot, null, `${label} must not produce a snapshot`);
    assert.ok(result.problems.length >= 1, `${label} must report problems`);
    assert.match(result.problems[0].reason, pattern, `${label}: ${result.problems[0].reason}`);
    console.log(`      ${label}: ${result.problems[0].name} -> ${result.problems[0].reason}`);
  }
});

test('save aborts without overwriting a valid snapshot', () => {
  const storage = globalThis.localStorage;
  storage.map.clear();
  const roots = makeWorld();
  const saved = P.saveWorld(roots);
  assert.equal(saved.ok, true);
  const stored = storage.getItem(P.STORAGE_KEY);
  assert.ok(stored);
  roots.push(new THREE.PointLight(0xffffff));
  roots[roots.length - 1].userData = { isUserCreated: true, name: 'Lamp' };
  const aborted = P.saveWorld(roots);
  assert.equal(aborted.ok, false);
  assert.equal(aborted.reason, 'unsupported');
  assert.equal(storage.getItem(P.STORAGE_KEY), stored, 'previous snapshot untouched');
  assert.ok(P.describeProblems(aborted.problems).includes('Lamp'));
});

test('loadWorld: missing, corrupt and valid', () => {
  const storage = globalThis.localStorage;
  storage.map.clear();
  assert.equal(P.loadWorld().reason, 'missing');
  storage.setItem(P.STORAGE_KEY, '{not json');
  const corrupt = P.loadWorld();
  assert.equal(corrupt.ok, false);
  assert.equal(corrupt.reason, 'corrupt');
  assert.equal(corrupt.objects.length, 0);
  const roots = makeWorld();
  P.saveWorld(roots);
  const loaded = P.loadWorld();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.objects.length, 3);
  assert.equal(loaded.objects[0].name, 'Cube');
});

test('rejects corrupt snapshots without building objects', () => {
  const { snapshot } = P.serializeWorld(makeWorld());
  const mutations = [
    ['wrong format', (s) => { s.format = 'other'; }],
    ['wrong version', (s) => { s.version = 99; }],
    ['objects not array', (s) => { s.objects = {}; }],
    ['missing id', (s) => { delete s.objects[0].id; }],
    ['duplicate id', (s) => { s.objects[1].id = s.objects[0].id; }],
    ['bad type', (s) => { s.objects[0].type = 'light'; }],
    ['bad position', (s) => { s.objects[0].position = [1, 2]; }],
    ['non finite position', (s) => { s.objects[0].position = [1, 2, null]; }],
    ['mismatched transform', (s) => { s.objects[0].transform.position = [9, 9, 9]; }],
    ['unknown geometry', (s) => { s.objects[0].geometry.type = 'BufferGeometry'; }],
    ['missing geometry parameter', (s) => { delete s.objects[0].geometry.parameters.width; }],
    ['extra geometry parameter', (s) => { s.objects[0].geometry.parameters.bogus = 1; }],
    ['unknown material', (s) => { s.objects[0].material.type = 'ShaderMaterial'; }],
    ['unknown material property', (s) => { s.objects[0].material.properties.bogus = 1; }],
    ['bad color', (s) => { s.objects[0].material.properties.color = 'red'; }],
    ['color mismatch', (s) => { s.objects[0].material.color = '#000000'; }],
    ['group with geometry', (s) => { s.objects[1].geometry = { type: 'BoxGeometry', parameters: {} }; }],
    ['mesh without material', (s) => { delete s.objects[0].material; }],
    ['children not array', (s) => { s.objects[1].children = {}; }],
    ['userData not object', (s) => { s.objects[0].userData = [1, 2]; }],
    ['bad child', (s) => { s.objects[1].children[0].scale = ['a', 'b', 'c']; }],
    ['bad rotation order', (s) => { s.objects[0].transform.rotationOrder = 'QQQ'; }],
  ];
  for (const [label, mutate] of mutations) {
    const copy = JSON.parse(JSON.stringify(snapshot));
    mutate(copy);
    const result = P.validateSnapshot(copy);
    assert.equal(result.ok, false, `${label} should be rejected`);
    assert.ok(result.errors.length > 0, `${label} should report errors`);
    assert.equal(result.snapshot, null);
    console.log(`      ${label}: ${result.errors[0]}`);
  }
  assert.equal(P.validateSnapshot(null).ok, false);
  assert.equal(P.validateSnapshot('nope').ok, false);
  assert.equal(P.validateSnapshot([]).ok, false);
});

test('accepts minimal hand written snapshots', () => {
  const minimal = {
    format: 'vibe-draw-world',
    version: 1,
    objects: [
      {
        id: 'obj-1',
        type: 'mesh',
        position: [0, 1, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        geometry: { type: 'BoxGeometry', parameters: { width: 1, height: 1, depth: 1, widthSegments: 1, heightSegments: 1, depthSegments: 1 } },
        material: { type: 'MeshBasicMaterial', properties: { color: '#00ff00' } },
      },
    ],
  };
  const validated = P.validateSnapshot(minimal);
  assert.equal(validated.ok, true, JSON.stringify(validated.errors));
  const built = P.buildWorldObjects(validated.snapshot);
  assert.equal(built.ok, true);
  assert.equal(built.objects[0].material.color.getHexString(), '00ff00');
  assert.equal(built.objects[0].name, '');
  assert.equal(built.objects[0].userData.isUserCreated, true, 'roots are marked as world objects');
});

test('multi material meshes round-trip', () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), [
    new THREE.MeshStandardMaterial({ color: 0x111111 }),
    new THREE.MeshBasicMaterial({ color: 0x222222 }),
  ]);
  mesh.userData = { isUserCreated: true, name: 'Multi' };
  const { ok, snapshot, problems } = P.serializeWorld([mesh]);
  assert.equal(ok, true, JSON.stringify(problems));
  assert.equal(Array.isArray(snapshot.objects[0].material), true);
  const built = P.buildWorldObjects(P.validateSnapshot(snapshot).snapshot);
  assert.equal(built.objects[0].material.length, 2);
  assert.equal(built.objects[0].material[1].type, 'MeshBasicMaterial');
});

test('every supported primitive round-trips', () => {
  const geometries = [
    new THREE.BoxGeometry(1, 2, 3, 2, 2, 2),
    new THREE.SphereGeometry(0.5, 24, 12, 0, Math.PI, 0, Math.PI / 2),
    new THREE.CylinderGeometry(0.2, 0.4, 1, 12, 2, true, 0, Math.PI),
    new THREE.ConeGeometry(0.3, 1.2, 8, 1, false, 0.2, 4),
    new THREE.TorusGeometry(0.6, 0.2, 10, 20, Math.PI),
    new THREE.TorusKnotGeometry(0.5, 0.15, 40, 6, 2, 3),
    new THREE.PlaneGeometry(2, 3, 2, 3),
    new THREE.CircleGeometry(1, 12, 0.1, 3),
    new THREE.RingGeometry(0.3, 1, 12, 2, 0, 4),
    new THREE.CapsuleGeometry(0.4, 1, 6, 10),
    new THREE.IcosahedronGeometry(0.7, 1),
    new THREE.OctahedronGeometry(0.7, 0),
    new THREE.DodecahedronGeometry(0.7, 0),
    new THREE.TetrahedronGeometry(0.7, 0),
  ];
  const roots = geometries.map((geometry, index) => makeMesh(geometry, 0x123456 + index, `G${index}`));
  const serialized = P.serializeWorld(roots);
  assert.equal(serialized.ok, true, JSON.stringify(serialized.problems));
  const built = P.buildWorldObjects(P.validateSnapshot(serialized.snapshot).snapshot);
  assert.equal(built.ok, true);
  assert.equal(built.objects.length, geometries.length);
  const again = P.serializeWorld(built.objects);
  assert.equal(again.ok, true, JSON.stringify(again.problems));
  assert.deepEqual(again.snapshot.objects.map((o) => o.geometry), serialized.snapshot.objects.map((o) => o.geometry));
});

test('every supported material round-trips', () => {
  const materials = [
    new THREE.MeshBasicMaterial({ color: 0xff0000 }),
    new THREE.MeshLambertMaterial({ color: 0x00ff00, emissive: 0x0000ff, flatShading: true }),
    new THREE.MeshPhongMaterial({ color: 0x00ff00, specular: 0x333333, shininess: 80 }),
    new THREE.MeshStandardMaterial({ color: 0x00ff00, roughness: 0.2, metalness: 0.8, side: THREE.DoubleSide }),
    new THREE.MeshPhysicalMaterial({ color: 0x00ff00, clearcoat: 0.5, transmission: 0.2, ior: 1.7 }),
    new THREE.MeshToonMaterial({ color: 0x00ff00 }),
  ];
  const roots = materials.map((material, index) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
    mesh.userData = { isUserCreated: true, name: `M${index}` };
    return mesh;
  });
  const serialized = P.serializeWorld(roots);
  assert.equal(serialized.ok, true, JSON.stringify(serialized.problems));
  const built = P.buildWorldObjects(P.validateSnapshot(serialized.snapshot).snapshot);
  assert.equal(built.ok, true);
  built.objects.forEach((object, index) => {
    assert.equal(object.material.type, materials[index].type);
    assert.equal(object.material.color.getHexString(), materials[index].color.getHexString());
  });
  assert.equal(built.objects[3].material.side, THREE.DoubleSide);
  assert.equal(built.objects[4].material.clearcoat, 0.5);
});

test('storage failures are reported', () => {
  const original = globalThis.localStorage;
  globalThis.localStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  assert.equal(P.loadWorld().reason, 'storage-unavailable');
  assert.equal(P.saveWorld(makeWorld()).reason, 'storage-unavailable');
  assert.equal(P.clearSnapshotText().ok, false);
  globalThis.localStorage = original;
});

console.log(`\n${passed} tests passed`);
