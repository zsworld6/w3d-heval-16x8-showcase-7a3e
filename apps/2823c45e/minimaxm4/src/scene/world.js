/**
 * Builds the three scene groups of the machine-room demo: the dedicated-line
 * access zone, the mobile network access zone and the non-bloomed overlay scene
 * (sprite labels plus the alert beam).
 */

const ZONE1_TUBES = [
  { id: 'zone1-tube1', points: [[-15, -5, 0], [15, -5, 0]] },
  { id: 'zone1-tube2', points: [[-15, -5, 15], [15, -5, 15]] },
  { id: 'zone1-tube3', points: [[-15, -5, -20], [15, -5, -20]] },
  {
    id: 'zone1-tube4',
    points: [[-15, -5, 15], [-15, -5, -40], [40, -5, -40], [40, -5, -10], [60, -5, -10]],
  },
  {
    id: 'zone1-tube5',
    points: [[15, -5, 15], [15, -5, -35], [30, -5, -35], [30, -5, 10], [60, -5, 10]],
  },
];

const ZONE2_TUBES = [
  { id: 'zone2-tube1', points: [[0, -5, 10], [15, -5, 0], [56, -5, 0], [71, -5, 10]] },
  { id: 'zone2-tube2', points: [[0, -5, -10], [15, -5, 0], [56, -5, 0], [71, -5, -10]] },
];

async function settle(label, promise) {
  try {
    return await promise;
  } catch (error) {
    console.warn(`[scene] ${label} unavailable: ${error.message}`);
    return null;
  }
}

export async function buildWorld(factory, timings = {}) {
  const tubes = new Map();
  const mark = (name) => {
    timings[name] = performance.now();
  };

  const earth = factory.createEarth({ position: { x: -15, y: -1 } });
  const machine = factory.createMachine(factory.assets.machine, {
    position: { x: 15, z: -20, y: -5 },
  });

  mark('common');
  const zone1Tubes = await Promise.all(
    ZONE1_TUBES.map(async (definition) => {
      const tube = await factory.createTube(definition.id, definition.points);
      tubes.set(tube.id, tube);
      return tube.mesh;
    })
  );

  mark('zone1Tubes');
  const zone1Text = await settle(
    'zone 1 title',
    factory.createText('专线网络接入区', 'rgb(210, 178, 124)', { position: { y: -3, z: 25 } })
  );

  mark('zone1Text');
  const sceneGroup1 = factory.createGroup(
    machine,
    factory.createClone(machine, { position: { x: -15 } }),
    earth,
    factory.createClone(earth, { position: { x: 15, y: -1 } }),
    factory.createClone(machine, {
      rotation: { x: Math.PI / 2 },
      position: { x: -15, y: -1, z: 15 },
    }),
    factory.createClone(machine, {
      rotation: { x: Math.PI / 2 },
      position: { x: 15, y: -1, z: 15 },
    }),
    factory.createFace(50, 60, 4, {
      rotation: { x: Math.PI / 2 },
      position: { x: -25, y: -6.1, z: -30 },
    }),
    ...zone1Tubes,
    ...(zone1Text ? [zone1Text] : [])
  );
  sceneGroup1.name = 'zone1-dedicated-line';
  sceneGroup1.position.x = -60;

  mark('zone1Group');
  const zone2Tubes = await Promise.all(
    ZONE2_TUBES.map(async (definition) => {
      const tube = await factory.createTube(definition.id, definition.points);
      tubes.set(tube.id, tube);
      return tube.mesh;
    })
  );

  mark('zone2Tubes');
  const electronicsMachine = factory.createMachine(factory.assets.electronics, {
    position: { x: 26, y: -5 },
  });

  mark('zone2Machines');
  const computer = await settle(
    'computer model',
    factory.createImportModel(factory.assets.computer, {
      scale: { x: 150, y: 150, z: 150 },
      position: { x: 71, y: -6, z: 15 },
    })
  );

  mark('computer');
  const zone2Text = await settle(
    'zone 2 title',
    factory.createText('移动网络接入区', 'rgb(216, 120, 133)', { position: { x: 39, y: -3, z: 22 } })
  );

  mark('zone2Text');
  const sceneGroup2 = factory.createGroup(
    factory.createClone(earth, { position: { x: 0, z: -10, y: -1 } }),
    factory.createClone(machine, { position: { x: 0, y: -5, z: 10 } }),
    electronicsMachine,
    factory.createClone(electronicsMachine, { position: { x: 45, y: -5 } }),
    ...zone2Tubes,
    ...(computer ? [computer, factory.createClone(computer, { position: { z: -5 } })] : []),
    factory.createFace(100, 56, 2, {
      rotation: { x: Math.PI / 2 },
      position: { x: -13, y: -6.1, z: -28 },
    }),
    ...(zone2Text ? [zone2Text] : [])
  );
  sceneGroup2.name = 'zone2-mobile-network';

  mark('zone2Group');
  const label1 = factory.createSpriteLabel('#label1', { position: { x: -65, y: 23 } });
  const label2 = factory.createSpriteLabel('#label2', { position: { x: 36, y: 23 } });
  const beam = factory.createLightBeam(100, 56, 2, 'red', {
    scale: { z: 10 },
    rotation: { x: Math.PI / 2 },
    position: { x: -13, y: 3.9, z: -28 },
  });
  beam.name = 'alert-beam';

  mark('overlay');
  const normalSceneGroup = factory.createGroup(label1.sprite, label2.sprite, beam);
  normalSceneGroup.name = 'overlay';

  return {
    sceneGroup1,
    sceneGroup2,
    normalSceneGroup,
    tubes,
    beamMaterial: beam.material[1],
    labels: [label1.sprite, label2.sprite],
  };
}
