const TUBE_SPECS = [
  {
    id: 'group2-tube-1',
    label: '移动网络接入区 · 管道 1',
    aliases: ['tube6', 'tube-6', 'g2-tube-1', 'zone2-tube-1'],
    points: [[0, -5, 10], [15, -5, 0], [56, -5, 0], [71, -5, 10]],
  },
  {
    id: 'group2-tube-2',
    label: '移动网络接入区 · 管道 2',
    aliases: ['tube7', 'tube-7', 'g2-tube-2', 'zone2-tube-2'],
    points: [[0, -5, -10], [15, -5, 0], [56, -5, 0], [71, -5, -10]],
  },
];

export default async (gvonte) => {
  const { earth, machine } = gvonte.groupCommon;
  const earth1 = gvonte.createClone(earth, {
    position: { x: 0, z: -10, y: -1 },
  });
  const machine1 = gvonte.createClone(machine, {
    position: { x: 0, y: -5, z: 10 },
  });
  const machine2 = gvonte.createMachine('public/3d/electronics.png', {
    position: { x: 26, y: -5 },
  });
  const machine3 = gvonte.createClone(machine2, {
    position: { x: 45, y: -5 },
  });
  const computer1 = await gvonte.createImportModel('public/model/com/computer.gltf', {
    scale: { x: 150, y: 150, z: 150 },
    position: { x: 71, y: -6, z: 15 },
  });
  computer1.name = 'computer-1';
  const computer2 = gvonte.createClone(computer1, {
    position: { z: -5 },
  });
  computer2.name = 'computer-2';

  const builtTubes = await Promise.all(TUBE_SPECS.map((spec) => gvonte.createTube(...spec.points)));
  const tubes = TUBE_SPECS.map((spec, index) => {
    const { texture, mesh } = builtTubes[index];
    mesh.name = spec.id;
    mesh.userData.flowTube = true;
    mesh.userData.tubeId = spec.id;
    mesh.userData.tubeLabel = spec.label;
    mesh.userData.group = 2;
    return { id: spec.id, label: spec.label, aliases: spec.aliases, texture, mesh };
  });

  const face = gvonte.createFace(100, 56, 2, {
    rotation: { x: Math.PI / 2 },
    position: { x: -13, y: -6.1, z: -28 },
  });
  face.name = 'zone2-floor';

  const text = await gvonte.createText('移动网络接入区', 'rgb(216, 120, 133)', {
    position: { x: 39, y: -3, z: 22 },
  });
  text.name = 'zone2-title';

  const sceneGroup2 = gvonte.createGroup(
    earth1,
    machine1,
    machine2,
    machine3,
    ...tubes.map((tube) => tube.mesh),
    computer1,
    computer2,
    face,
    text
  );
  sceneGroup2.name = 'sceneGroup2';

  gvonte.sceneGroup2 = sceneGroup2;
  gvonte.sceneGroup2Tubes = tubes;
  return { sceneGroup2, tubes };
};
