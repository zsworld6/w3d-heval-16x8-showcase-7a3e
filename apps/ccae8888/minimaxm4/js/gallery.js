// Gallery: ten art pieces arranged on a vertical 3D helix (a spiral staircase of prints).
// Scrolling rotates the helix and travels down its axis, so one piece at a time comes
// to the front; the caption on the left follows the active piece.

import * as THREE from 'three';
import { WORKS, renderArtwork } from './artworks.js';
import { TAU, clamp, lerp, damp, smoothstep, easeOutBack, easeOutCubic, easeInOutCubic } from './util.js';
import { COLORS } from './materials.js';

const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
const DISPLAY = '"Bricolage Grotesque", "Helvetica Neue", Helvetica, Arial, sans-serif';

function makeBackTexture() {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 512;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#0e0e14';
  g.fillRect(0, 0, 384, 512);
  g.strokeStyle = 'rgba(243,241,234,0.22)';
  g.lineWidth = 2;
  g.strokeRect(22, 22, 340, 468);
  g.fillStyle = '#d4ff3a';
  g.font = `800 120px ${DISPLAY}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('N', 192, 236);
  g.fillStyle = 'rgba(243,241,234,0.7)';
  g.font = `500 17px ${MONO}`;
  g.fillText('NORB STUDIO — ARCHIVE', 192, 340);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGallery({ renderer, reducedMotion, canvases, materials }) {
  const N = WORKS.length;
  const STEP = TAU / N;
  const group = new THREE.Group();
  group.name = 'gallery';
  group.visible = false;
  const helix = new THREE.Group();
  group.add(helix);

  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const geo = new THREE.BoxGeometry(1, 4 / 3, 0.045);
  // Software renderers get unlit "lightbox" prints; real GPUs get lit, slightly glossy ones.
  const lit = materials.tier === 'pbr';
  const sideMat = lit
    ? new THREE.MeshStandardMaterial({ color: 0x0d0d13, roughness: 0.35, metalness: 0.6 })
    : new THREE.MeshBasicMaterial({ color: 0x0d0d13 });
  const backMat = lit
    ? new THREE.MeshStandardMaterial({ map: makeBackTexture(), roughness: 0.6, metalness: 0.1 })
    : new THREE.MeshBasicMaterial({ map: makeBackTexture() });

  const pieces = WORKS.map((work, i) => {
    const tex = new THREE.CanvasTexture(canvases[i]);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    if (!lit) {
      // Software renderers: skip mipmap generation (a large share of the upload cost).
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.anisotropy = 1;
    }
    const front = lit
      ? new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.45, metalness: 0 })
      : new THREE.MeshBasicMaterial({ map: tex });
    const mesh = new THREE.Mesh(geo, [sideMat, sideMat, sideMat, sideMat, front, backMat]);
    mesh.userData.pieceIndex = i;
    helix.add(mesh);
    return { mesh, front, index: i, focus: 0 };
  });
  const pickables = pieces.map((p) => p.mesh);

  // The helix itself: a thin lime thread through every piece, plus a node per level.
  const threadPts = [];
  for (let s = -3; s <= N + 2; s += 0.05) {
    threadPts.push(new THREE.Vector3(Math.sin(s * STEP) * 0.56, -s, Math.cos(s * STEP) * 0.56));
  }
  const threadGroup = new THREE.Group();
  helix.add(threadGroup);
  const thread = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(threadPts), 900, 0.0075, 6, false),
    new THREE.MeshBasicMaterial({ color: COLORS.lime, transparent: true, opacity: 0.55 })
  );
  threadGroup.add(thread);
  const nodeGeo = new THREE.SphereGeometry(0.05, 16, 12);
  const nodeMat = new THREE.MeshBasicMaterial({ color: COLORS.lime });
  const nodes = pieces.map((p) => {
    const m = new THREE.Mesh(nodeGeo, nodeMat);
    m.userData.index = p.index;
    helix.add(m);
    return m;
  });

  const L = { R: 3.9, pitch: 1.75, w: 2.6, cx: 0, cy: 0 };
  const state = { activeF: 0, active: 0, parallax: 0 };

  function layout(aspect, halfW, halfH) {
    const k = smoothstep(0.62, 1.35, aspect);
    L.R = lerp(2.0, 3.9, k);
    L.pitch = lerp(1.5, 1.75, k);
    L.w = lerp(2.4, 2.6, k);
    L.cx = lerp(0, 0.26, k) * halfW;
    L.cy = lerp(0.2, 0, k) * halfH;
    threadGroup.scale.set(L.R, L.pitch, L.R);
  }

  function update(dt, t, { worksIn, worksP, contactIn, px }) {
    const intro = smoothstep(0.22, 1, worksIn);
    const out = smoothstep(0.02, 0.6, contactIn);
    group.visible = intro > 0.001 && out < 0.999;
    if (!group.visible) return;

    const activeF = clamp(worksP) * (N - 1);
    state.activeF = activeF;
    state.active = Math.round(activeF);
    state.parallax = damp(state.parallax, px * 0.07, 3, dt);

    const spinIn = (1 - easeOutCubic(intro)) * -1.5;
    const spinOut = easeInOutCubic(out) * 2.2;
    helix.rotation.y = -activeF * STEP + spinIn + spinOut + state.parallax + (reducedMotion ? 0 : Math.sin(t * 0.3) * 0.035);
    helix.position.set(L.cx, L.cy + activeF * L.pitch, 0);

    for (const p of pieces) {
      const i = p.index;
      const theta = i * STEP;
      const f = clamp(1 - Math.abs(i - activeF));
      p.focus = damp(p.focus, smoothstep(0.35, 1, f), 8, dt);
      const appear = clamp((intro - i * 0.035) / 0.55);
      const vanish = clamp(1 - (out - i * 0.03) / 0.45);
      const scale = L.w * (appear <= 0 ? 0.0001 : easeOutBack(appear)) * Math.max(0.0001, vanish) * lerp(0.88, 1.04, p.focus);
      const radius = 1 + p.focus * 0.1 + (1 - easeOutCubic(appear)) * 1.3 + (1 - vanish) * 1.6;
      p.mesh.position.set(Math.sin(theta) * L.R * radius, -i * L.pitch, Math.cos(theta) * L.R * radius);
      p.mesh.rotation.y = theta;
      p.mesh.scale.setScalar(Math.max(0.0001, scale));
      const bright = lerp(0.42, 1, p.focus);
      p.front.color.setScalar(bright);
      if (lit) p.front.emissiveIntensity = lerp(0.1, 0.34, p.focus);
      nodes[i].position.set(Math.sin(theta) * L.R * 0.56, -i * L.pitch, Math.cos(theta) * L.R * 0.56);
      nodes[i].scale.setScalar(lerp(0.8, 1.9, p.focus));
    }
    thread.material.opacity = 0.55 * intro * (1 - out);
  }

  return { group, pieces, pickables, layout, update, state, count: N };
}
