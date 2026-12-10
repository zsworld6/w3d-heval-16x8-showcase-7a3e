const ASSETS = './public/';

const LABELS = [
  {
    title: '专线网络接入区',
    lines: ['区域机器总数：100', '高风险漏洞机器总数：10', '高风险漏洞机器占比：10%'],
    accent: 'rgba(161, 89, 41, 0.95)',
  },
  {
    title: '移动网络接入区',
    lines: ['区域机器总数：59', '低风险漏洞机器总数：5', '低风险漏洞机器占比：8%'],
    accent: 'rgba(161, 89, 41, 0.95)',
  },
];

export async function createSceneGroups(gvo) {
  const earth = gvo.createEarth({ position: { x: -15, y: -1 } });
  const machine = gvo.createMachine(`${ASSETS}images/3d/move.png`, {
    position: { x: 15, y: -5, z: -20 },
  });

  const earthA = gvo.createClone(earth, { position: { x: 15, y: -1 } });
  const machineA = gvo.createClone(machine, { position: { x: -15 } });
  const machineB = gvo.createClone(machine, {
    rotation: { x: Math.PI / 2 },
    position: { x: -15, y: -1, z: 15 },
  });
  const machineC = gvo.createClone(machine, {
    rotation: { x: Math.PI / 2 },
    position: { x: 15, y: -1, z: 15 },
  });
  const faceA = gvo.createFace(50, 60, 4, {
    rotation: { x: Math.PI / 2 },
    position: { x: -25, y: -6.1, z: -30 },
  });

  const tubeA1 = await gvo.createTube('a-uplink', [-15, -5, 0], [15, -5, 0]);
  const tubeA2 = await gvo.createTube('a-backbone', [-15, -5, 15], [15, -5, 15]);
  const tubeA3 = await gvo.createTube('a-mobile', [-15, -5, -20], [15, -5, -20]);
  const tubeA4 = await gvo.createTube(
    'a-ring-west',
    [-15, -5, 15],
    [-15, -5, -40],
    [40, -5, -40],
    [40, -5, -10],
    [60, -5, -10]
  );
  const tubeA5 = await gvo.createTube(
    'a-ring-east',
    [15, -5, 15],
    [15, -5, -35],
    [30, -5, -35],
    [30, -5, 10],
    [60, -5, 10]
  );

  const textA = await gvo.createText('专线网络接入区', 'rgb(210, 178, 124)', {
    position: { y: -3, z: 25 },
  });
  const sceneGroupA = gvo.createGroup(
    machine,
    machineA,
    earth,
    earthA,
    machineB,
    machineC,
    faceA,
    tubeA1.mesh,
    tubeA2.mesh,
    tubeA3.mesh,
    tubeA4.mesh,
    tubeA5.mesh,
    textA
  );
  sceneGroupA.position.x = -60;

  const earthB = gvo.createClone(earth, { position: { x: 0, y: -1, z: -10 } });
  const machineB1 = gvo.createClone(machine, { position: { x: 0, y: -5, z: 10 } });
  const electronics = gvo.createMachine(`${ASSETS}images/3d/electronics.png`, {
    position: { x: 26, y: -5 },
  });
  const electronicsClone = gvo.createClone(electronics, { position: { x: 45, y: -5 } });
  const computer = await gvo.createImportModel(`${ASSETS}com/computer.gltf`, {
    scale: { x: 150, y: 150, z: 150 },
    position: { x: 71, y: -6, z: 15 },
  }).catch(() => null);
  const computerClone = computer
    ? gvo.createClone(computer, { position: { z: -5 } })
    : null;

  const tubeB1 = await gvo.createTube(
    'b-uplink',
    [0, -5, 10],
    [15, -5, 0],
    [56, -5, 0],
    [71, -5, 10]
  );
  const tubeB2 = await gvo.createTube(
    'b-backbone',
    [0, -5, -10],
    [15, -5, 0],
    [56, -5, 0],
    [71, -5, -10]
  );
  const faceB = gvo.createFace(100, 56, 2, {
    rotation: { x: Math.PI / 2 },
    position: { x: -13, y: -6.1, z: -28 },
  });
  const textB = await gvo.createText('移动网络接入区', 'rgb(216, 120, 133)', {
    position: { x: 39, y: -3, z: 22 },
  });
  const sceneGroupB = gvo.createGroup(
    earthB,
    machineB1,
    electronics,
    electronicsClone,
    tubeB1.mesh,
    tubeB2.mesh,
    computer,
    computerClone,
    faceB,
    textB
  );

  const labelA = gvo.createSpriteText(LABELS[0], { position: { x: -65, y: 23 } });
  const labelB = gvo.createSpriteText(LABELS[1], { position: { x: 36, y: 23 } });
  const beam = gvo.createLightBeam(100, 56, 2, 'red', {
    scale: { z: 10 },
    rotation: { x: Math.PI / 2 },
    position: { x: -13, y: 3.9, z: -28 },
  });
  const normalGroup = gvo.createGroup(labelA.sprite, labelB.sprite, beam);

  return {
    sceneGroupA,
    sceneGroupB,
    normalGroup,
    beam,
    tubes: [tubeA1, tubeA2, tubeA3, tubeA4, tubeA5, tubeB1, tubeB2],
  };
}
