export async function createNormalScene(gvonte) {
  const [label1, label2] = await Promise.all([
    gvonte.createSpriteLabel(
      {
        id: 'label1',
        title: '专线网络接入区',
        rows: [
          '区域机器总数：100',
          '高风险漏洞机器总数：10',
          '高风险漏洞机器占比：10%',
        ],
      },
      { position: { x: -65, y: 23 } }
    ),
    gvonte.createSpriteLabel(
      {
        id: 'label2',
        title: '移动网络接入区',
        rows: [
          '区域机器总数：59',
          '低风险漏洞机器总数：5',
          '低风险漏洞机器占比：8%',
        ],
      },
      { position: { x: 36, y: 23 } }
    ),
  ]);

  const beam = gvonte.createLightBeam(100, 56, 2, 'red', {
    scale: { z: 10 },
    rotation: { x: Math.PI / 2 },
    position: { x: -13, y: 3.9, z: -28 },
  });

  const normalSceneGroup = gvonte.createGroup(label1.sprite, label2.sprite, beam);
  normalSceneGroup.name = 'labels-and-alert-beam';

  gvonte.normalSceneGroup = normalSceneGroup;
  gvonte.normalScene.add(normalSceneGroup);

  return {
    normalSceneGroup,
    beam,
    labelSprites: [label1.sprite, label2.sprite],
  };
}

export default createNormalScene;
