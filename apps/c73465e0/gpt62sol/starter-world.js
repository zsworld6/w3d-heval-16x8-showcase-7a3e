import * as THREE from 'three';

export function makeStarterWorld() {
  function group(name, kind, x = 0, y = 0, z = 0) {
    const object = new THREE.Group();
    object.name = name;
    object.userData.kind = kind;
    object.position.set(x, y, z);
    return object;
  }

  function mesh(parent, name, geometry, color, x, y, z, properties = {}) {
    const object = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: .78, ...properties }));
    object.name = name;
    object.position.set(x, y, z);
    object.castShadow = true;
    object.receiveShadow = true;
    parent.add(object);
    return object;
  }

  const island = group('Island base', 'Terrain');
  const base = mesh(island, 'Ochre soil', new THREE.CylinderGeometry(3.82, 3.22, .53, 10), '#eab391', 0, .30, 0);
  const grass = mesh(island, 'Meadow', new THREE.CylinderGeometry(3.78, 3.82, .20, 10), '#8ccba3', 0, .67, 0);
  base.scale.z = grass.scale.z = .86;
  base.rotation.y = grass.rotation.y = Math.PI / 10;

  const cottage = group('Lavender cottage', 'Building', -.70, .77, -.48);
  mesh(cottage, 'Foundation', new THREE.BoxGeometry(2.32, .14, 1.85), '#dbcdf8', 0, .07, 0);
  mesh(cottage, 'Lavender walls', new THREE.BoxGeometry(2.16, 1.36, 1.72), '#bba0f3', 0, .79, 0);
  const roof = mesh(cottage, 'Gabled roof', new THREE.CylinderGeometry(1, 1, 2.07, 3, 1, false, Math.PI), '#8864d5', 0, 1.80, 0);
  roof.rotation.x = Math.PI / 2;
  roof.scale.set(1.49, 1, .78);
  mesh(cottage, 'Chimney', new THREE.BoxGeometry(.30, .75, .33), '#f0a694', .66, 1.98, -.33);
  mesh(cottage, 'Chimney cap', new THREE.BoxGeometry(.40, .12, .43), '#ffc4b0', .66, 2.38, -.33);
  mesh(cottage, 'Door trim', new THREE.BoxGeometry(.61, .93, .08), '#eadcff', .23, .52, .88);
  mesh(cottage, 'Honey door', new THREE.BoxGeometry(.49, .84, .10), '#efae6b', .23, .49, .91);
  mesh(cottage, 'Door knob', new THREE.SphereGeometry(.035, 12, 8), '#7b537f', .38, .47, .97);
  mesh(cottage, 'Doorstep', new THREE.BoxGeometry(.73, .13, .32), '#e8ddfc', .23, .068, 1.04);

  function windowAt(x, y, z, angle = 0) {
    const windowFrame = group('Window', 'Detail', x, y, z);
    windowFrame.rotation.y = angle;
    cottage.add(windowFrame);
    mesh(windowFrame, 'Frame', new THREE.BoxGeometry(.55, .57, .06), '#f3e9ff', 0, 0, 0);
    mesh(windowFrame, 'Warm glass', new THREE.BoxGeometry(.42, .43, .03), '#ffd79b', 0, 0, .04, { emissive: '#f0a560', emissiveIntensity: .16 });
    mesh(windowFrame, 'Horizontal mullion', new THREE.BoxGeometry(.46, .04, .035), '#f9edff', 0, 0, .06);
    mesh(windowFrame, 'Vertical mullion', new THREE.BoxGeometry(.04, .46, .035), '#f9edff', 0, 0, .06);
  }
  windowAt(-.63, .84, .865);
  windowAt(1.087, .82, -.12, Math.PI / 2);

  const grove = group('Pine grove', 'Nature');
  function pine(x, z, size, colors) {
    const pineTree = group('Pine tree', 'Nature', x, .76, z);
    pineTree.scale.setScalar(size);
    pineTree.rotation.y = x;
    grove.add(pineTree);
    mesh(pineTree, 'Trunk', new THREE.CylinderGeometry(.10, .15, .72, 8), '#9b6a64', 0, .36, 0);
    mesh(pineTree, 'Lower bough', new THREE.ConeGeometry(.63, 1.05, 8), colors[0], 0, .99, 0);
    mesh(pineTree, 'Middle bough', new THREE.ConeGeometry(.51, .95, 8), colors[1], 0, 1.38, 0);
    mesh(pineTree, 'Top bough', new THREE.ConeGeometry(.38, .82, 8), colors[2], 0, 1.76, 0);
  }
  pine(1.69, -1.41, 1.18, ['#389776', '#54ae8d', '#72c3a2']);
  pine(2.61, -.37, .77, ['#409b7e', '#55ad90', '#79c3a6']);
  pine(-2.57, .34, .84, ['#53a984', '#77c295', '#9bd3a5']);

  const pond = group('Little pond', 'Water', 1.48, .77, 1.19);
  const bank = mesh(pond, 'Sandy bank', new THREE.CylinderGeometry(.87, .89, .08, 16), '#d7dfac', 0, .024, 0);
  const water = mesh(pond, 'Blue water', new THREE.CylinderGeometry(.75, .78, .04, 18), '#75c6ea', 0, .071, 0, { roughness: .27 });
  bank.scale.z = water.scale.z = .67;
  for (const [index, [x, z]] of [[-.2, -.12], [.19, .12]].entries()) {
    const ripple = mesh(pond, 'Ripple', new THREE.TorusGeometry(.10 - index * .025, .009, 6, 20), '#d9f7fb', x, .094, z);
    ripple.rotation.x = -Math.PI / 2;
    ripple.scale.x = 1.38;
  }

  const details = group('Path & wildflowers', 'Details');
  for (const [index, [x, z]] of [[-.43, .88], [-.24, 1.34], [-.13, 1.78], [-.34, 2.19], [-.51, 2.57]].entries()) {
    const stone = mesh(details, 'Stepping stone', new THREE.CylinderGeometry(.23, .21, .075, 6), '#efe0ce', x, .797, z);
    stone.scale.z = .72;
    stone.rotation.y = index * .5;
  }
  for (const [x, z, size] of [[-1.69, 1.58, .21], [-1.38, 1.76, .15], [2.49, .89, .16], [2.71, .69, .13], [.55, 2.28, .14], [.74, 2.39, .12]]) {
    mesh(details, 'Flower stem', new THREE.CylinderGeometry(.024, .029, size, 6), '#3d9c76', x, .77 + size / 2, z);
    mesh(details, 'Flower bloom', new THREE.IcosahedronGeometry(size * .48), '#f3a5b9', x, .77 + size, z);
  }
  return [island, cottage, grove, pond, details];
}
