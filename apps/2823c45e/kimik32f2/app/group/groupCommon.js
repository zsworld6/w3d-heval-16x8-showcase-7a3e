export default (gvonte) => {
  const earth = gvonte.createEarth({ position: { x: -15, y: -1 } });
  earth.name = 'earth-shared';
  const machine = gvonte.createMachine('public/3d/move.png', {
    position: { x: 15, z: -20, y: -5 },
  });
  machine.name = 'machine-shared';
  gvonte.groupCommon = { earth, machine };
  return { earth, machine };
};
