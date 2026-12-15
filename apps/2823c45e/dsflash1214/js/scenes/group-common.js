export function createGroupCommon(gvonte) {
  const earth = gvonte.createEarth({ position: { x: -15, y: -1 } });
  const machine = gvonte.createMachine('3d/move.png', {
    position: { x: 15, z: -20, y: -5 },
  });
  gvonte.groupCommon = { earth, machine };
  return gvonte.groupCommon;
}

export default createGroupCommon;
