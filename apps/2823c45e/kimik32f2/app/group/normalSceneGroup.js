export default async (gvonte) => {
  const { sprite: spriteText1 } = await gvonte.createSpriteText('#label1', {
    position: { x: -65, y: 23 },
  });
  const { sprite: spriteText2 } = await gvonte.createSpriteText('#label2', {
    position: { x: 36, y: 23 },
  });
  const beam = gvonte.createLightBeam(100, 56, 2, 'red', {
    scale: { z: 10 },
    rotation: { x: Math.PI / 2 },
    position: { x: -13, y: 3.9, z: -28 },
  });

  const normalSceneGroup = gvonte.createGroup(spriteText1, spriteText2, beam);
  normalSceneGroup.name = 'normalSceneGroup';

  const updateAlertBeam = (elapsedSeconds) => {
    const opacity = 0.5 + 0.5 * Math.cos(Math.PI * elapsedSeconds);
    if (beam.material && beam.material[1]) {
      beam.material[1].opacity = opacity;
    }
  };
  updateAlertBeam(0);

  gvonte.normalSceneGroup = normalSceneGroup;
  gvonte.alertBeam = beam;
  gvonte.updateAlertBeam = updateAlertBeam;

  return { normalSceneGroup, beam, sprites: [spriteText1, spriteText2], updateAlertBeam };
};
