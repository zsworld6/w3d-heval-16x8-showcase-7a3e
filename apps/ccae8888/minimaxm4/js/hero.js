// Hero: a full-screen 3D environment of floating abstract shapes.
// - shapes drift on springs, react to the pointer (repulsion + a cursor light),
//   can be hovered (they swell and glow) and clicked (spin kick + ring pulse)
// - scrolling pulls every shape into a single point, where the story's form is born.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TAU, clamp, lerp, damp, smoothstep, easeOutBack, easeOutCubic, easeInOutCubic } from './util.js';
import { COLORS } from './materials.js';

export function makeGlowTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const flat = (geo) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
};

export function roundedCone() {
  const pts = [];
  const n = 44;
  const R = 0.95;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    let r;
    if (t < 0.16) r = R * Math.sqrt(Math.max(0, 1 - Math.pow((0.16 - t) / 0.16, 2)));
    else r = R * Math.pow(Math.max(0, 1 - (t - 0.16) / 0.84), 0.9);
    pts.push(new THREE.Vector2(r, lerp(-1, 1.25, t)));
  }
  return new THREE.LatheGeometry(pts, 72);
}

function springGroup(mat) {
  const pts = [];
  const turns = 3.25;
  for (let i = 0; i <= 120; i++) {
    const f = i / 120;
    const a = f * TAU * turns;
    pts.push(new THREE.Vector3(Math.cos(a) * 0.62, lerp(-1.15, 1.15, f), Math.sin(a) * 0.62));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 340, 0.09, 14, false), mat));
  const capGeo = new THREE.SphereGeometry(0.09, 16, 12);
  const a = new THREE.Mesh(capGeo, mat);
  a.position.copy(pts[0]);
  const b = new THREE.Mesh(capGeo, mat);
  b.position.copy(pts[pts.length - 1]);
  g.add(a, b);
  return g;
}

function stackGroup(mats) {
  const g = new THREE.Group();
  const radii = [1, 0.8, 0.6, 0.4];
  radii.forEach((r, i) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.2, 72), mats[i % mats.length]);
    m.position.y = -0.42 + i * 0.28;
    g.add(m);
  });
  return g;
}

function crossGroup(mat) {
  const g = new THREE.Group();
  const a = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.6, 0.6, 5, 0.22), mat);
  const b = new THREE.Mesh(new RoundedBoxGeometry(0.6, 1.8, 0.6, 5, 0.22), mat);
  g.add(a, b);
  return g;
}

function clusterGroup(mat) {
  const g = new THREE.Group();
  const geo = new THREE.SphereGeometry(0.5, 40, 28);
  [[0, 0, 0], [1.25, 0.5, -0.3], [-0.9, 1.0, 0.4]].forEach((p, i) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...p);
    m.scale.setScalar(1 - i * 0.2);
    g.add(m);
  });
  return g;
}

// d = desktop [nx, ny, z, size], m = mobile portrait [nx, ny, z, size]
const DEFS = [
  { name: 'Torus', mat: 'Chrome', preset: 'chrome', glow: COLORS.lime, build: (m) => new THREE.Mesh(new THREE.TorusGeometry(1, 0.36, 48, 140), m), d: [0.5, 0.18, 0.2, 1.5], m: [0.0, 0.1, 0, 0.78], speed: 0.32 },
  { name: 'Sphere', mat: 'Pearl', preset: 'pearl', glow: COLORS.ice, build: (m) => new THREE.Mesh(new THREE.SphereGeometry(1, 72, 48), m), d: [0.77, -0.12, 1.4, 0.82], m: [-0.62, 0.3, 1.0, 0.42], speed: 0.2 },
  { name: 'Icosahedron', mat: 'Lime matte', preset: 'lime', glow: COLORS.lime, build: (m) => new THREE.Mesh(flat(new THREE.IcosahedronGeometry(1, 0)), m), d: [0.24, 0.62, -1.0, 0.78], m: [0.62, 0.3, -0.6, 0.4], speed: 0.5 },
  { name: 'Soft cube', mat: 'Coral gloss', preset: 'coral', glow: COLORS.coral, build: (m) => new THREE.Mesh(new RoundedBoxGeometry(1.6, 1.6, 1.6, 6, 0.26), m), d: [0.52, 0.62, -0.6, 0.7], m: [-0.52, -0.02, 0.6, 0.44], speed: 0.4 },
  { name: 'Cone', mat: 'Violet satin', preset: 'violet', glow: COLORS.violet, build: (m) => new THREE.Mesh(roundedCone(), m), d: [0.17, -0.44, 1.2, 0.78], m: [0.5, -0.06, 0.8, 0.44], speed: 0.36 },
  { name: 'Capsule', mat: 'Glass', preset: 'glass', glow: COLORS.ice, build: (m) => new THREE.Mesh(new THREE.CapsuleGeometry(0.52, 1.15, 16, 48), m), d: [0.9, 0.34, -1.6, 0.68], m: [0.8, 0.08, -1.2, 0.4], speed: 0.3 },
  { name: 'Trefoil knot', mat: 'Iridescent', preset: 'ice', glow: COLORS.violet, build: (m) => new THREE.Mesh(new THREE.TorusKnotGeometry(0.72, 0.25, 240, 36, 2, 3), m), d: [-0.74, 0.66, -2.0, 0.58], m: [-0.78, 0.1, -1.4, 0.34], speed: 0.45 },
  { name: 'Octahedron', mat: 'Chrome', preset: 'chrome', glow: COLORS.lime, build: (m) => new THREE.Mesh(flat(new THREE.OctahedronGeometry(1, 0)), m), d: [-0.5, 0.84, 0.4, 0.44], m: [0.2, 0.36, 0.5, 0.28], speed: 0.6 },
  { name: 'Orbit ring', mat: 'Lime light', preset: 'lime', glow: COLORS.lime, emissive: true, build: (m) => new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.035, 16, 200), m), d: [0.45, 0.05, -3.5, 2.4], m: [0.0, 0.1, -2.5, 1.1], speed: 0.16 },
  { name: 'Stack', mat: 'Coral / cream', preset: 'coral', glow: COLORS.coral, build: (m, alt) => stackGroup([m, alt]), d: [0.02, 0.82, -1.4, 0.5], m: [-0.28, 0.34, -0.8, 0.3], speed: 0.42 },
  { name: 'Cluster', mat: 'Chrome', preset: 'chrome', glow: COLORS.lime, build: (m) => clusterGroup(m), d: [0.34, -0.72, 1.8, 0.2], m: [0.26, -0.14, 1.2, 0.14], speed: 0.5 },
  { name: 'Spring', mat: 'Chrome', preset: 'chrome', glow: COLORS.ice, build: (m) => springGroup(m), d: [0.86, -0.62, 0.2, 0.6], m: [0.82, -0.14, 0, 0.36], speed: 0.38 },
  { name: 'Cross', mat: 'Violet matte', preset: 'violet', glow: COLORS.violet, build: (m) => crossGroup(m), d: [-0.28, 0.74, -0.8, 0.46], m: [-0.9, 0.0, -1.0, 0.3], speed: 0.46 },
  { name: 'Pebble', mat: 'Lime gloss', preset: 'lime', glow: COLORS.lime, build: (m) => new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m), d: [-0.3, 0.56, 1.5, 0.24], m: [-0.32, 0.36, 1.0, 0.16], speed: 0.3 },
];

export function createHero({ glowTexture, materials }) {
  const group = new THREE.Group();
  group.name = 'hero';
  group.visible = false;

  const pickables = [];
  const shapes = [];
  const tmp = new THREE.Vector3();
  const target = new THREE.Vector3();

  DEFS.forEach((def, i) => {
    const material = materials.make(def.preset);
    if (def.emissive && materials.tier === 'pbr') material.emissive = new THREE.Color(COLORS.lime);
    const alt = def.preset === 'coral' ? materials.make('pearl') : material;
    const built = def.build(material, alt);
    const root = new THREE.Group();
    root.add(built);
    root.rotation.set(i * 1.3, i * 2.1, i * 0.7);
    group.add(root);

    const parts = [];
    built.traverse((o) => {
      if (o.isMesh) {
        o.userData.shapeIndex = i;
        parts.push(o);
        pickables.push(o);
      }
    });
    if (materials.tier === 'pbr' && !def.emissive) material.emissive = new THREE.Color(def.glow);
    if (materials.tier === 'pbr' && alt !== material) alt.emissive = new THREE.Color(def.glow);

    shapes.push({
      index: i,
      def,
      root,
      parts,
      material,
      alt,
      base: new THREE.Vector3(),
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      axis: new THREE.Vector3(Math.sin(i * 2.4), Math.cos(i * 1.7), Math.sin(i * 0.9 + 1)).normalize(),
      speed: def.speed,
      phase: i * 1.37,
      size: 1,
      hover: 0,
      hoverTarget: 0,
      kick: 0,
      delay: (i % 7) * 0.04,
      baseEmissive: def.emissive ? 0.9 : 0,
    });
  });

  // ---- Environment dressing: orbit rings, distant glows, dust -----------------------
  const env = new THREE.Group();
  group.add(env);
  const rings = [];
  const ringSpecs = [
    { r: 7.2, color: COLORS.lime, opacity: 0.3, rot: [1.15, 0.2, 0.3], speed: 0.05 },
    { r: 9.6, color: COLORS.violet, opacity: 0.26, rot: [1.35, -0.5, -0.2], speed: -0.035 },
    { r: 12.4, color: COLORS.ice, opacity: 0.16, rot: [1.0, 0.9, 0.5], speed: 0.025 },
  ];
  ringSpecs.forEach((s) => {
    const m = new THREE.Mesh(
      new THREE.TorusGeometry(s.r, 0.014, 8, 240),
      new THREE.MeshBasicMaterial({ color: s.color, transparent: true, opacity: s.opacity, depthWrite: false })
    );
    m.rotation.set(...s.rot);
    m.userData.speed = s.speed;
    rings.push(m);
    env.add(m);
  });

  const glows = [];
  [
    { color: COLORS.violet, pos: [5.5, 2.2, -9], scale: 17, opacity: 0.34 },
    { color: '#19c2b0', pos: [-4.5, -2.5, -10], scale: 15, opacity: 0.24 },
    { color: COLORS.lime, pos: [2.2, -3.2, -7], scale: 10, opacity: 0.2 },
  ].forEach((g) => {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTexture, color: g.color, transparent: true, opacity: g.opacity, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    s.position.set(...g.pos);
    s.scale.setScalar(g.scale);
    s.userData.base = g.scale;
    s.userData.opacity = g.opacity;
    glows.push(s);
    env.add(s);
  });

  // Click pulses
  const pulses = [];
  const pulseGeo = new THREE.RingGeometry(0.9, 1, 72);
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(
      pulseGeo,
      new THREE.MeshBasicMaterial({ color: COLORS.lime, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    );
    m.visible = false;
    m.userData.life = 0;
    pulses.push(m);
    group.add(m);
  }
  let pulseCursor = 0;

  const state = {
    introT: 0,
    introStarted: false,
    hovered: null,
    converge: new THREE.Vector3(0, 0, 0),
    k: 1,
  };

  function layout(aspect, halfW, halfH) {
    const k = smoothstep(0.62, 1.35, aspect);
    state.k = k;
    for (const s of shapes) {
      const d = s.def.d;
      const m = s.def.m;
      s.base.set(lerp(m[0], d[0], k) * halfW, lerp(m[1], d[1], k) * halfH, lerp(m[2], d[2], k));
      s.size = lerp(m[3], d[3], k);
      s.pos.copy(s.base);
      s.vel.set(0, 0, 0);
    }
    env.scale.setScalar(lerp(0.5, 1, k));
    env.position.set(lerp(0, 2.2, k), lerp(0.8, 0.2, k), 0);
  }

  function startIntro() {
    state.introStarted = true;
    state.introT = 0;
  }

  function replayIntro() {
    state.introT = 0;
    state.introStarted = true;
    for (const s of shapes) {
      s.pos.copy(s.base);
      s.vel.set(0, 0, 0);
      s.kick = 0;
    }
  }

  function setHovered(shape) {
    if (state.hovered === shape) return;
    if (state.hovered) state.hovered.hoverTarget = 0;
    state.hovered = shape;
    if (shape) shape.hoverTarget = 1;
  }

  function kick(shape, camera) {
    shape.kick = 9;
    shape.vel.x += (Math.random() - 0.5) * 3;
    shape.vel.y += (Math.random() - 0.5) * 3;
    const p = pulses[pulseCursor++ % pulses.length];
    p.position.copy(shape.pos);
    p.lookAt(camera.position);
    p.userData.life = 1;
    p.userData.size = shape.size;
    p.visible = true;
  }

  /**
   * @param {object} o
   * @param {number} o.heroP         0 at the top of the page → 1 when the hero has scrolled away
   * @param {THREE.Vector3} o.pointer world-space pointer on the z = 0 plane
   * @param {boolean} o.pointerActive
   */
  function update(dt, t, { heroP, pointer, pointerActive, camera }) {
    if (!state.introStarted) return;
    state.introT += dt;
    const visible = state.introT > 0 && heroP < 0.999;
    group.visible = visible;
    if (!visible) return;

    for (const s of shapes) {
      // gentle drift target
      const ph = s.phase;
      target.set(
        s.base.x + Math.sin(t * 0.5 + ph) * 0.22,
        s.base.y + Math.sin(t * 0.63 + ph * 1.7) * 0.28,
        s.base.z + Math.sin(t * 0.41 + ph * 2.3) * 0.2
      );

      // pointer repulsion
      if (pointerActive) {
        tmp.copy(s.pos).sub(pointer);
        tmp.z = 0;
        const dist = tmp.length();
        const R = 3.6;
        if (dist < R && dist > 0.001) {
          const f = 1 - dist / R;
          s.vel.addScaledVector(tmp.normalize(), f * f * 30 * dt);
          s.kick = Math.max(s.kick, f * 2.2);
        }
      }

      // spring
      s.vel.addScaledVector(tmp.copy(target).sub(s.pos), 7.5 * dt);
      s.vel.multiplyScalar(Math.exp(-3.4 * dt));
      s.pos.addScaledVector(s.vel, dt);

      // hover + kick
      s.hover = damp(s.hover, s.hoverTarget, 9, dt);
      s.kick = damp(s.kick, 0, 1.6, dt);

      // intro
      const ik = clamp((state.introT - s.delay) / 0.7);
      const introScale = ik <= 0 ? 0.0001 : easeOutBack(ik);
      const introZ = (1 - easeOutCubic(ik)) * -15;

      // scroll-out: converge on a point
      const hp = clamp(heroP * 1.18 - s.delay * 0.5);
      const c = easeInOutCubic(smoothstep(0.06, 0.86, hp));
      const shrink = 1 - smoothstep(0.6, 0.98, hp);

      s.root.visible = ik > 0;
      s.root.position.set(lerp(s.pos.x, state.converge.x, c), lerp(s.pos.y, state.converge.y, c), lerp(s.pos.z, state.converge.z, c) + introZ);
      s.root.scale.setScalar(Math.max(0.0001, s.size * introScale * (1 + s.hover * 0.28) * shrink));
      s.root.rotateOnAxis(s.axis, (s.speed + s.kick * 1.4 + s.hover * 1.2) * dt);

      const em = s.baseEmissive + s.hover * 0.6;
      materials.glow(s.material, em);
      if (s.alt !== s.material) materials.glow(s.alt, em);
    }

    env.visible = state.introT > 0.28;
    rings.forEach((r, i) => {
      r.rotation.z += r.userData.speed * dt;
      r.rotation.x += r.userData.speed * 0.6 * dt;
      r.scale.setScalar(1 - smoothstep(0.1, 0.8, heroP) * 0.9);
      r.material.opacity = ringSpecs[i].opacity * (1 - smoothstep(0.3, 0.9, heroP));
    });
    glows.forEach((g) => {
      const o = 1 - smoothstep(0.2, 0.95, heroP);
      g.material.opacity = g.userData.opacity * o;
      g.scale.setScalar(g.userData.base * (0.8 + 0.2 * o));
    });

    for (const p of pulses) {
      if (p.userData.life <= 0) continue;
      p.userData.life = Math.max(0, p.userData.life - dt / 0.75);
      const l = 1 - p.userData.life;
      const sc = p.userData.size * (1 + easeOutCubic(l) * 2.6);
      p.scale.setScalar(sc);
      p.material.opacity = p.userData.life * 0.85;
      if (p.userData.life <= 0) p.visible = false;
    }
  }

  // One representative per shader pipeline: opaque physical, glass, a ring, a glow sprite.
  const warmTargets = [shapes[0].root, shapes[5].root, rings[0], glows[0]];

  return { group, shapes, pickables, layout, update, startIntro, replayIntro, setHovered, kick, state, warmTargets };
}

/** Ambient dust that lives in the whole 3D space (not only the hero). */
export function createDust(glowTexture) {
  const count = 620;
  const positions = new Float32Array(count * 3);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rnd() - 0.5) * 34;
    positions[i * 3 + 1] = (rnd() - 0.5) * 20;
    positions[i * 3 + 2] = -12 + rnd() * 20;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.085,
    map: glowTexture,
    color: 0xffffff,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {
    points,
    update(dt, t, opacity) {
      points.rotation.y = t * 0.012;
      points.position.y = Math.sin(t * 0.2) * 0.3;
      mat.opacity = 0.5 * opacity;
      points.visible = opacity > 0.01;
    },
  };
}
