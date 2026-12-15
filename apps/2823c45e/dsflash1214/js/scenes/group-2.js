export async function createSceneGroup2(gvonte) {
  const { earth, machine } = gvonte.groupCommon;
  const earth1 = gvonte.createClone(earth, {
    position: { x: 0, z: -10, y: -1 },
  });
  const machine1 = gvonte.createClone(machine, {
    position: { x: 0, y: -5, z: 10 },
  });
  const machine2 = gvonte.createMachine('3d/electronics.png', {
    position: { x: 26, y: -5 },
  });
  const machine3 = gvonte.createClone(machine2, {
    position: { x: 45, y: -5 },
  });

  const [computer1, tube1, tube2, text] = await Promise.all([
    gvonte.createImportModel('com/computer.gltf', {
      scale: { x: 150, y: 150, z: 150 },
      position: { x: 71, y: -6, z: 15 },
    }),
    gvonte.createTube(
      { id: 'zone2-tube-1' },
      [0, -5, 10],
      [15, -5, 0],
      [56, -5, 0],
      [71, -5, 10]
    ),
    gvonte.createTube(
      { id: 'zone2-tube-2' },
      [0, -5, -10],
      [15, -5, 0],
      [56, -5, 0],
      [71, -5, -10]
    ),
    gvonte.createText('移动网络接入区', 'rgb(216, 120, 133)', {
      position: { x: 39, y: -3, z: 22 },
    }),
  ]);
  const computer2 = gvonte.createClone(computer1, { position: { z: -5 } });
  const face = gvonte.createFace(100, 56, 2, {
    rotation: { x: Math.PI / 2 },
    position: { x: -13, y: -6.1, z: -28 },
  });

  const sceneGroup2 = gvonte.createGroup(
    earth1,
    machine1,
    machine2,
    machine3,
    tube1.mesh,
    tube2.mesh,
    computer1,
    computer2,
    face,
    text
  );
  sceneGroup2.name = 'zone-2';

  const tubes = [
    { id: 'zone2-tube-1', texture: tube1.texture, mesh: tube1.mesh },
    { id: 'zone2-tube-2', texture: tube2.texture, mesh: tube2.mesh },
  ];

  gvonte.sceneGroup2 = sceneGroup2;
  return { sceneGroup2, tubes };
}

export default createSceneGroup2;
