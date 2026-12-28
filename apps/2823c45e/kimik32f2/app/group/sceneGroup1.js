const TUBE_SPECS = [
  {
    id: 'group1-tube-1',
    label: '专线网络接入区 · 管道 1',
    aliases: ['tube1', 'tube-1', 'g1-tube-1', 'zone1-tube-1'],
    points: [[-15, -5, 0], [15, -5, 0]],
  },
  {
    id: 'group1-tube-2',
    label: '专线网络接入区 · 管道 2',
    aliases: ['tube2', 'tube-2', 'g1-tube-2', 'zone1-tube-2'],
    points: [[-15, -5, 15], [15, -5, 15]],
  },
  {
    id: 'group1-tube-3',
    label: '专线网络接入区 · 管道 3',
    aliases: ['tube3', 'tube-3', 'g1-tube-3', 'zone1-tube-3'],
    points: [[-15, -5, -20], [15, -5, -20]],
  },
  {
    id: 'group1-tube-4',
    label: '专线网络接入区 · 管道 4',
    aliases: ['tube4', 'tube-4', 'g1-tube-4', 'zone1-tube-4'],
    points: [[-15, -5, 15], [15, -5, 15], [40, -5, -40], [40, -5, -10], [60, -5, -10]],
  },
  {
    id: 'group1-tube-5',
    label: '专线网络接入区 · 管道 5',
    aliases: ['tube5', 'tube-5', 'g1-tube-5', 'zone1-tube-5'],
    points: [[15, -5, 15], [15, -5, -35], [30, -5, -35], [30, -5, 10], [60, -5, 10]],
  },
];

export default async (gvonte) => {
  const { earth, machine } = gvonte.groupCommon;
  const earth1 = gvonte.createClone(earth, { position: { x: 15, y: -1 } });
  const machine1 = gvonte.createClone(machine, { position: { x: -15 } });
  const machine2 = gvonte.createClone(machine, {
    rotation: { x: Math.PI / 2 },
    position: { x: -15, y: -1, z: 15 },
  });
  const machine3 = gvonte.createClone(machine, {
    rotation: { x: Math.PI / 2 },
    position: { x: 15, y: -1, z: 15 },
  });
  const face = gvonte.createFace(50, 60, 4, {
    rotation: { x: Math.PI / 2 },
    position: { x: -25, y: -6.1, z: -30 },
  });
  face.name = 'zone1-floor';

  const builtTubes = await Promise.all(TUBE_SPECS.map((spec) => gvonte.createTube(...spec.points)));
  const tubes = TUBE_SPECS.map((spec, index) => {
    const { texture, mesh } = builtTubes[index];
    mesh.name = spec.id;
    mesh.userData.flowTube = true;
    mesh.userData.tubeId = spec.id;
    mesh.userData.tubeLabel = spec.label;
    mesh.userData.group = 1;
    return { id: spec.id, label: spec.label, aliases: spec.aliases, texture, mesh };
  });

  const text = await gvonte.createText('专线网络接入区', 'rgb(210, 178, 124)', {
    position: { y: -3, z: 25 },
  });
  text.name = 'zone1-title';

  const sceneGroup1 = gvonte.createGroup(
    machine,
    machine1,
    earth,
    earth1,
    machine2,
    machine3,
    face,
    ...tubes.map((tube) => tube.mesh),
    text
  );
  sceneGroup1.position.x = -60;
  sceneGroup1.name = 'sceneGroup1';

  gvonte.sceneGroup1 = sceneGroup1;
  gvonte.sceneGroup1Tubes = tubes;
  return { sceneGroup1, tubes };
};
