export async function createSceneGroup1(gvonte) {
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

  const [tube1, tube2, tube3, tube4, tube5, text] = await Promise.all([
    gvonte.createTube({ id: 'zone1-tube-1' }, [-15, -5, 0], [15, -5, 0]),
    gvonte.createTube({ id: 'zone1-tube-2' }, [-15, -5, 15], [15, -5, 15]),
    gvonte.createTube({ id: 'zone1-tube-3' }, [-15, -5, -20], [15, -5, -20]),
    gvonte.createTube(
      { id: 'zone1-tube-4' },
      [-15, -5, 15],
      [-15, -5, -40],
      [40, -5, -40],
      [40, -5, -10],
      [60, -5, -10]
    ),
    gvonte.createTube(
      { id: 'zone1-tube-5' },
      [15, -5, 15],
      [15, -5, -35],
      [30, -5, -35],
      [30, -5, 10],
      [60, -5, 10]
    ),
    gvonte.createText('专线网络接入区', 'rgb(210, 178, 124)', {
      position: { y: -3, z: 25 },
    }),
  ]);

  const sceneGroup1 = gvonte.createGroup(
    machine,
    machine1,
    earth,
    earth1,
    machine2,
    machine3,
    face,
    tube1.mesh,
    tube2.mesh,
    tube3.mesh,
    tube4.mesh,
    tube5.mesh,
    text
  );
  sceneGroup1.name = 'zone-1';
  sceneGroup1.position.x = -60;

  const tubes = [
    { id: 'zone1-tube-1', texture: tube1.texture, mesh: tube1.mesh },
    { id: 'zone1-tube-2', texture: tube2.texture, mesh: tube2.mesh },
    { id: 'zone1-tube-3', texture: tube3.texture, mesh: tube3.mesh },
    { id: 'zone1-tube-4', texture: tube4.texture, mesh: tube4.mesh },
    { id: 'zone1-tube-5', texture: tube5.texture, mesh: tube5.mesh },
  ];

  gvonte.sceneGroup1 = sceneGroup1;
  return { sceneGroup1, tubes };
}

export default createSceneGroup1;
