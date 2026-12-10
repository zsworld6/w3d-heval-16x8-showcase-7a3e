// Contact: the form is a real 3D object. Its fields are extruded plates (CSS 3D) and each
// one owns a small WebGL "key" that floats at its right edge. Hovering or focusing a field
// lifts the plate, changes its colour and makes its key spin up, swell and light up.
// A larger sculpture floats behind the heading and takes on the colour of the active field.

import * as THREE from 'three';
import { clamp, lerp, damp, smoothstep, easeOutBack, easeOutCubic } from './util.js';
import { COLORS } from './materials.js';
import { roundedCone } from './hero.js';

const ACCENTS = [COLORS.lime, COLORS.coral, COLORS.violet, COLORS.ice];
const flat = (geo) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
};

export function createContact({ materials }) {
  const group = new THREE.Group();
  group.name = 'contact';
  group.visible = false;

  const idle = new THREE.Color('#2b2b38');
  const geos = [
    new THREE.SphereGeometry(1, 48, 32),
    new THREE.TorusGeometry(0.76, 0.3, 32, 96),
    flat(new THREE.IcosahedronGeometry(1, 0)),
    roundedCone(),
  ];
  const keys = geos.map((geo, i) => {
    const accent = new THREE.Color(ACCENTS[i]);
    const mat = materials.make('gloss', { color: idle });
    if (materials.tier === 'pbr') mat.emissive = accent.clone();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.setScalar(0.0001);
    group.add(mesh);
    return { mesh, mat, accent, hover: 0, spin: i * 1.3, pos: new THREE.Vector3(), target: new THREE.Vector3(), seed: i * 1.7, ready: false };
  });

  const base = new THREE.Color('#f1eee6');
  const tint = base.clone();
  const wanted = base.clone();
  const sculptMat = materials.make('gloss', { color: base });
  const sculpt = new THREE.Mesh(new THREE.TorusKnotGeometry(1, 0.33, 280, 40, 2, 3), sculptMat);
  sculpt.scale.setScalar(0.0001);
  group.add(sculpt);

  const state = { active: -1, sentT: 0, sent: false, sculptSpin: 0, sculptPos: new THREE.Vector3(), sculptReady: false };

  function setActive(i) {
    state.active = i;
  }

  function send() {
    state.sent = true;
  }

  function reset() {
    state.sent = false;
  }

  /**
   * @param {object} o
   * @param {number} o.contactIn  0..1 while the section scrolls in
   * @param {THREE.Vector3[]} o.keyPoints  world positions of the field keys (z = 0 plane)
   * @param {number} o.keySize    world radius of a key
   * @param {THREE.Vector3} o.sculptPoint
   * @param {number} o.sculptSize
   */
  function update(dt, t, { contactIn, keyPoints, keySize, sculptPoint, sculptSize }) {
    const vis = smoothstep(0.2, 0.9, contactIn);
    group.visible = vis > 0.001;
    if (!group.visible) {
      state.sculptReady = false;
      for (const k of keys) k.ready = false;
      return;
    }
    state.sentT = clamp(state.sentT + (state.sent ? dt / 0.9 : -dt / 0.5));
    const gone = easeOutCubic(state.sentT);

    keys.forEach((k, i) => {
      k.hover = damp(k.hover, i === state.active ? 1 : 0, 9, dt);
      k.spin += dt * (0.7 + k.hover * 7.5);
      k.target.copy(keyPoints[i]);
      if (!k.ready) {
        k.pos.copy(k.target);
        k.ready = true;
      }
      k.pos.lerp(k.target, 1 - Math.exp(-16 * dt));
      const bob = Math.sin(t * 1.3 + k.seed) * keySize * 0.14;
      const fly = gone * gone * (5 + i * 1.4);
      k.mesh.position.set(k.pos.x, k.pos.y + bob + fly, k.pos.z);
      k.mesh.rotation.set(k.spin * 0.6 + k.seed, k.spin, k.seed * 0.5);
      const appear = easeOutBack(clamp((vis - i * 0.08) / 0.6));
      k.mesh.scale.setScalar(Math.max(0.0001, keySize * (1 + k.hover * 0.55) * appear * (1 - gone)));
      k.mat.color.copy(idle).lerp(k.accent, k.hover);
      materials.boost(k.mat, k.hover * 0.6);
    });

    if (state.active >= 0) wanted.copy(base).lerp(keys[state.active].accent, 0.62);
    else wanted.copy(base);
    tint.lerp(wanted, 1 - Math.exp(-5 * dt));
    sculptMat.color.copy(tint);
    state.sculptSpin += dt * (0.24 + (state.active >= 0 ? 0.95 : 0) + gone * 5);
    if (!state.sculptReady) {
      state.sculptPos.copy(sculptPoint);
      state.sculptReady = true;
    }
    state.sculptPos.lerp(sculptPoint, 1 - Math.exp(-10 * dt));
    sculpt.position.set(state.sculptPos.x, state.sculptPos.y + Math.sin(t * 0.6) * sculptSize * 0.05, -0.5);
    sculpt.rotation.set(state.sculptSpin * 0.7, state.sculptSpin, 0.2);
    sculpt.scale.setScalar(Math.max(0.0001, sculptSize * easeOutBack(vis)));
  }

  return { group, keys, sculpt, update, setActive, send, reset, state };
}
