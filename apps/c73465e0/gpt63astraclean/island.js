import * as T from 'three'

export function group(name, parent, x = 0, y = 0, z = 0) {
  const root = new T.Group()
  root.name = name
  root.position.set(x, y, z)
  parent?.add(root)
  return root
}
export function part(parent, geometry, color, x, y, z) {
  const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ color, flatShading: true, roughness: 0.87 }))
  mesh.castShadow = mesh.receiveShadow = true
  mesh.position.set(x, y, z)
  parent?.add(mesh)
  return mesh
}
function box(parent, color, x, y, z, width, height, depth) {
  return part(parent, new T.BoxGeometry(width, height, depth), color, x, y, z)
}
function rock(parent, color, x, y, z, radius, stretch = 1) {
  const stone = part(parent, new T.DodecahedronGeometry(radius), color, x, y, z)
  stone.rotation.y = x * 7
  stone.scale.y = stretch
  return stone
}
function cyl(parent, color, x, y, z, top, bottom, height, sides = 10) {
  return part(parent, new T.CylinderGeometry(top, bottom, height, sides), color, x, y, z)
}
const wood = 0x84442b,
  beam = 0x653329,
  cream = 0xffe6a3
function terrain() {
  const land = group('Floating island')
  cyl(land, 0x92cf44, 0, -0.17, 0, 3.55, 3.46, 0.34, 14)
  cyl(land, 0x64ac39, 0, -0.41, 0, 3.46, 3.34, 0.14, 14)
  cyl(land, 0xb36a3c, 0, -0.83, 0, 3.35, 2.95, 0.72, 14)
  cyl(land, 0x754239, 0, -1.55, 0, 2.98, 1.34, 0.85, 14)
  for (let index = 0; index < 17; index++) {
    const angle = (index * 2 * Math.PI) / 17,
      size = 0.66 + 0.21 * Math.sin(index * 31)
    const shade = [0x95513a, 0x874737, 0xa65a38, 0x714039][index % 4]
    rock(land, shade, 2.34 * Math.sin(angle), -1.18, 2.34 * Math.cos(angle), size, 1.19)
    rock(land, 0x693e39, 1.26 * Math.sin(angle), -1.76, 1.26 * Math.cos(angle), size, 0.96)
  }
  rock(land, 0x63373a, 0, -1.93, 0, 1.04, 0.89)
  for (const [x, y, z, size] of [
    [-2.8, -1.95, 1.6, 0.15],
    [2.65, -2, 0.7, 0.21],
    [1.8, -2.62, 1, 0.1],
    [-1.3, -2.65, 0.3, 0.14],
  ])
    rock(land, 0x885249, x, y, z, size)
  return land
}
function cabin() {
  const home = group('Cozy cabin', null, -0.36, 0, -0.32)
  box(home, beam, 0, 0.12, 0, 2.55, 0.24, 2.2)
  box(home, cream, 0, 1, 0, 2.4, 1.75, 2.08)
  const gable = cyl(home, cream, 0, 2.29, 0, 0.85, 0.85, 2.08, 3)
  gable.rotation.x = -Math.PI / 2
  gable.scale.x = 1.65
  for (const sign of [-1, 1]) {
    for (const end of [-1, 1]) box(home, wood, sign * 1.17, 1, end * 1.02, 0.13, 1.82, 0.14)
    const angle = (-sign * Math.PI) / 4
    box(home, beam, sign * 0.74, 2.405, 0, 2.17, 0.18, 2.65).rotation.z = angle
    for (let index = 0; index < 6; index++) {
      const offset = index * 0.252
      box(
        home,
        index % 2 ? 0xed5021 : 0xf45c27,
        sign * (1.46 - offset),
        1.89 + offset,
        0,
        0.42,
        0.165,
        2.7,
      ).rotation.z = angle
    }
    box(home, 0xffac55, sign * 0.76, 2.46, 1.37, 2.22, 0.11, 0.08).rotation.z = angle
  }
  box(home, 0xc7381d, 0, 3.29, 0, 0.24, 0.18, 2.79)
  box(home, 0x8e5142, 0.79, 2.96, -0.55, 0.39, 1.36, 0.41)
  box(home, beam, 0.79, 3.65, -0.55, 0.5, 0.16, 0.52)
  for (const [offset, height, size] of [
    [0, 3.99, 0.16],
    [0.09, 4.35, 0.22],
    [0.37, 4.73, 0.27],
  ])
    rock(home, 0xfff9eb, 0.79 + offset, height, -0.55, size)
  box(home, wood, -0.42, 0.84, 1.08, 0.88, 1.48, 0.13)
  box(home, 0x16797c, -0.42, 0.81, 1.16, 0.68, 1.34, 0.09)
  box(home, 0xffda73, -0.42, 1.16, 1.22, 0.42, 0.4, 0.04)
  rock(home, 0xffae22, -0.21, 0.7, 1.25, 0.065)
  for (let step = 0; step < 2; step++)
    box(home, 0xb87743, -0.42, 0.075 + step * 0.125, 1.57 - step * 0.25, 1.14, 0.15, 0.37)
  function windowAt(x, y, z, angle, size) {
    const frame = group('Window', home, x, y, z)
    frame.rotation.y = angle
    frame.scale.setScalar(size)
    box(frame, wood, 0, 0, 0, 0.85, 0.9, 0.13)
    box(frame, 0x56baca, 0, 0, 0.07, 0.69, 0.74, 0.05)
    box(frame, 0xfff5ce, 0, 0, 0.11, 0.055, 0.74, 0.04)
    box(frame, 0xfff5ce, 0, 0, 0.11, 0.69, 0.055, 0.04)
    box(frame, wood, 0, -0.44, 0.08, 0.97, 0.09, 0.24)
  }
  windowAt(0.57, 1, 1.07, 0, 0.87)
  windowAt(1.217, 0.98, 0.12, Math.PI / 2, 1.14)
  cyl(home, wood, 0, 2.31, 1.09, 0.295, 0.295, 0.12, 12).rotation.x = Math.PI / 2
  cyl(home, 0x67c7d7, 0, 2.31, 1.17, 0.212, 0.212, 0.06, 12).rotation.x = Math.PI / 2
  box(home, wood, 0, 2.31, 1.21, 0.04, 0.45, 0.04)
  box(home, wood, 0, 2.31, 1.21, 0.45, 0.04, 0.04)
  return home
}
export function pine(parent, x, z, size) {
  const tree = group('Pine tree', parent, x, 0, z)
  tree.scale.setScalar(size)
  cyl(tree, wood, 0, 0.54, 0, 0.115, 0.18, 1.08, 7)
  for (const [index, color] of [0x117453, 0x16945d, 0x32b867].entries()) {
    cyl(tree, color, 0, 1.23 + index * 0.58, 0, 0, 0.86 - index * 0.135, 1.44, 8).rotation.y = index * 0.33
  }
  return tree
}
function garden() {
  const garden = group('Garden')
  for (const [x, z, radius] of [
    [-0.74, 1.67, 0.33],
    [-0.47, 2.12, 0.31],
    [-0.23, 2.57, 0.35],
    [-0.34, 3.04, 0.29],
  ])
    rock(garden, 0xf5d3a0, x, 0.04, z, radius, 0.21).scale.x = 1.33
  for (const [x, z, radius] of [
    [-2.34, 1.13, 0.53],
    [-1.82, 1.11, 0.36],
    [-2.81, 0.93, 0.34],
    [1.35, 0.58, 0.35],
    [2.51, 0.5, 0.51],
    [2.95, 0.34, 0.28],
    [-1.72, -1.92, 0.49],
    [0.68, 2.86, 0.27],
  ]) {
    rock(garden, 0x50ac39, x, 0.14, z, radius)
    rock(garden, 0x78be2c, x + 0.23, 0.12, z + 0.15, radius * 0.79)
  }
  for (const [x, z, size] of [
    [-2.6, 1.73, 0.32],
    [-2.21, 1.9, 0.2],
    [2.93, 1.33, 0.27],
    [2.7, 1.48, 0.16],
    [0.84, 2.54, 0.18],
  ])
    rock(garden, 0x939698, x, 0.07, z, size, 0.91)
  const fence = group('Fence', garden, 1.98, 0, 1.91)
  fence.rotation.y = 0.79
  for (const position of [-0.9, -0.3, 0.3, 0.9]) {
    box(fence, 0xc68445, position, 0.34, 0, 0.15, 0.68, 0.15)
    cyl(fence, 0xe5ac61, position, 0.74, 0, 0, 0.105, 0.12, 4).rotation.y = Math.PI / 4
  }
  for (const height of [0.21, 0.49]) box(fence, 0xe4a460, 0, height, 0.04, 2.2, 0.12, 0.1)
  for (let index = 0; index < 44; index++) {
    const angle = index * 2.39,
      radius = 2.23 + (index % 5) * 0.26
    const x = Math.sin(angle) * radius,
      z = Math.cos(angle) * radius
    if (z > 0 && x > -1.13 && x < 0.18) continue
    const height = 0.13 + (index % 3) * 0.06
    cyl(garden, 0x469832, x, height / 2, z, 0.014, 0.026, height, 5)
    rock(garden, [0xffffff, 0xffb400, 0xff6945][index % 3], x, height, z, 0.093, 0.82)
  }
  for (const [x, z, size] of [
    [-1.65, 2.14, 1],
    [-1.37, 2.25, 0.65],
    [1.02, 1.27, 0.76],
  ]) {
    cyl(garden, 0xffebc2, x, 0.15 * size, z, 0.06 * size, 0.09 * size, 0.3 * size)
    cyl(garden, 0xf24722, x, 0.33 * size, z, 0.085 * size, 0.21 * size, 0.18 * size)
  }
  return garden
}
export function starterWorld() {
  const forest = group('Pine trees')
  pine(forest, -2.44, -0.06, 1.06)
  pine(forest, -2.1, -1.62, 1.32)
  pine(forest, 1.84, -1.42, 1.23)
  pine(forest, 2.55, -0.37, 0.79)
  return [cabin(), forest, garden(), terrain()]
}
