import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { STORAGE_KEY, serializeWorld, deserializeWorld, saveWorld, loadWorld } from './persistence.js';

const memory = () => { const data = new Map(); return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) }; };
function fixture() {
  const root = new THREE.Group(); root.name = 'Nested world'; root.position.set(1, 2, 3); root.rotation.set(.2, .4, .6, 'ZYX'); root.scale.set(2, 3, 4); root.userData = { id: 'persistent-id', nested: { tags: ['a', null, 2, true] } };
  const holder = new THREE.Object3D(); holder.name = 'Container'; root.add(holder);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(.4, .8, 2, 32, 2, true), new THREE.MeshStandardMaterial({ color: '#78bc9a', roughness: .32, metalness: .6, transparent: true, opacity: .8, side: THREE.DoubleSide }));
  mesh.name = 'Cylinder'; mesh.position.set(3, 2, 1); mesh.castShadow = true;
  mesh.add(new THREE.Mesh(new THREE.SphereGeometry(.3, 16, 12), [new THREE.MeshBasicMaterial({ color: '#ff00ff' })])); holder.add(mesh); return root;
}
test('nested groups, generic objects and mesh children round-trip without reference maps', () => {
  const original = fixture(); const snapshot = serializeWorld([original]); const restored = deserializeWorld(snapshot).objects;
  const again = JSON.parse(serializeWorld(restored)); const before = JSON.parse(snapshot); delete again.savedAt; delete before.savedAt; assert.deepEqual(again, before);
  assert.notEqual(restored[0], original); assert.equal(restored[0].children[0].type, 'Object3D');
});
test('unsupported objects, geometry, textures and unsafe data preserve last valid snapshot', () => {
  const storage = memory(); saveWorld(storage, [fixture()]); const previous = storage.getItem(STORAGE_KEY);
  const unsupported = [new THREE.PointLight(), new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial())];
  const textured = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: new THREE.Texture() })); unsupported.push(textured);
  const modified = new THREE.Mesh(new THREE.BoxGeometry().translate(1, 0, 0), new THREE.MeshStandardMaterial()); unsupported.push(modified);
  const cyclic = fixture(); cyclic.userData.self = cyclic.userData; unsupported.push(cyclic);
  const nonfinite = fixture(); nonfinite.position.x = Infinity; unsupported.push(nonfinite);
  for (const object of unsupported) { assert.throws(() => saveWorld(storage, [object])); assert.equal(storage.getItem(STORAGE_KEY), previous); }
});
test('corrupt snapshots reject as a whole; recovery and empty snapshots work', () => {
  const good = JSON.parse(serializeWorld([fixture()]));
  const cases = ['{', '{}', JSON.stringify({ ...good, version: 42 })];
  const duplicate = structuredClone(good); duplicate.objects.push(structuredClone(duplicate.objects[0])); cases.push(JSON.stringify(duplicate));
  const badChild = structuredClone(good); badChild.objects[0].children[0].children[0].geometry.parameters.height = 'bad'; cases.push(JSON.stringify(badChild));
  const badScale = structuredClone(good); badScale.objects[0].scale = [1, null, 1]; cases.push(JSON.stringify(badScale));
  for (const raw of cases) assert.throws(() => deserializeWorld(raw));
  const storage = memory(); assert.equal(loadWorld(storage), null); saveWorld(storage, []); assert.deepEqual(loadWorld(storage).objects, []); saveWorld(storage, [fixture()]); assert.equal(loadWorld(storage).objects.length, 1);
});
test('storage access and quota errors propagate without fallback or mutation', () => {
  assert.throws(() => saveWorld({ setItem() { throw new Error('QuotaExceededError'); } }, [fixture()]), /Quota/);
  assert.throws(() => loadWorld({ getItem() { throw new Error('SecurityError'); } }), /Security/);
});
