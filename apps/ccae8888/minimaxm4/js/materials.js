// Materials. Two tiers share one interface:
//  - "pbr"    MeshPhysicalMaterial + PMREM environment (real GPUs)
//  - "matcap" MeshMatcapMaterial with matcaps baked on the CPU from the same light rig
//             (software renderers: compiles in a fraction of the time, same studio look)

import * as THREE from 'three';
import { radiance } from './env.js';

export const COLORS = {
  lime: '#d4ff3a',
  coral: '#ff5a3c',
  violet: '#8b6cff',
  ice: '#bfe6ff',
  ink: '#17171f',
  cream: '#f3f1ea',
};

/** Every PBR material shares the same feature set (clearcoat + iridescence) so they share one shader program. */
export function phys(opts) {
  return new THREE.MeshPhysicalMaterial({ clearcoat: 0.001, iridescence: 0.001, ...opts });
}

export const PRESETS = {
  chrome: { color: '#eef0f6', metalness: 1, roughness: 0.07, envMapIntensity: 1.3 },
  pearl: { color: '#f6f2ea', metalness: 0.15, roughness: 0.16, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [180, 520], envMapIntensity: 1.1 },
  lime: { color: COLORS.lime, metalness: 0, roughness: 0.36, clearcoat: 0.7, clearcoatRoughness: 0.2, envMapIntensity: 0.95 },
  coral: { color: COLORS.coral, metalness: 0, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1 },
  violet: { color: '#7b5cff', metalness: 0.35, roughness: 0.26, clearcoat: 0.9, envMapIntensity: 1.15 },
  ink: { color: '#1b1b25', metalness: 0.7, roughness: 0.2, clearcoat: 1, envMapIntensity: 1.35 },
  ice: { color: '#cfe6ff', metalness: 0.85, roughness: 0.14, iridescence: 1, iridescenceIOR: 1.5, envMapIntensity: 1.25 },
  glass: { color: '#cfeaff', metalness: 0, roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.36, envMapIntensity: 1.7, depthWrite: false },
  gloss: { color: '#f1eee6', metalness: 0.15, roughness: 0.16, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [180, 520], envMapIntensity: 1.1 },
};

const MATCAPS = {
  chrome: { albedo: '#eef0f6', metalness: 1, roughness: 0.07, clearcoat: 0 },
  pearl: { albedo: '#f6f2ea', metalness: 0.15, roughness: 0.16, clearcoat: 1 },
  lime: { albedo: COLORS.lime, metalness: 0, roughness: 0.36, clearcoat: 0.7 },
  coral: { albedo: COLORS.coral, metalness: 0, roughness: 0.24, clearcoat: 1 },
  violet: { albedo: '#7b5cff', metalness: 0.35, roughness: 0.26, clearcoat: 0.9 },
  ink: { albedo: '#1b1b25', metalness: 0.7, roughness: 0.2, clearcoat: 1 },
  ice: { albedo: '#cfe6ff', metalness: 0.85, roughness: 0.14, clearcoat: 0.5 },
  glass: { albedo: '#cfeaff', metalness: 0, roughness: 0.04, clearcoat: 1, opacity: 0.3 },
  gloss: { albedo: '#ffffff', metalness: 0.1, roughness: 0.2, clearcoat: 1 },
};

const lin = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

// Soft diffuse rig that mirrors the panels of the environment.
const DIFFUSE = [
  { d: [0, 1, 0], c: [1, 1, 1], w: 0.95 },
  { d: [-1, 0, 0.35], c: lin(COLORS.lime), w: 0.5 },
  { d: [1, 0, -0.3], c: lin(COLORS.violet), w: 0.55 },
  { d: [0.3, -1, 0.6], c: lin(COLORS.coral), w: 0.4 },
  { d: [-0.2, 0.35, -1], c: lin(COLORS.ice), w: 0.4 },
  { d: [0.5, 0.5, 1], c: lin('#fff1dc'), w: 0.45 },
].map((l) => {
  const n = Math.hypot(l.d[0], l.d[1], l.d[2]);
  return { d: [l.d[0] / n, l.d[1] / n, l.d[2] / n], c: l.c, w: l.w };
});

function bakeMatcap({ albedo, metalness = 0, roughness = 0.3, clearcoat = 0, opacity = 1 }, size = 96) {
  const a = lin(albedo);
  const data = new Uint8Array(size * size * 4);
  const spec = [0, 0, 0];
  const coat = [0, 0, 0];
  const f0 = 0.04 + (1 - 0.04) * metalness;
  const blur = 1 + roughness * 7;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let nx = ((x + 0.5) / size) * 2 - 1;
      let ny = ((y + 0.5) / size) * 2 - 1;
      const r2 = nx * nx + ny * ny;
      if (r2 > 0.998) {
        const k = Math.sqrt(0.998 / r2);
        nx *= k;
        ny *= k;
      }
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const rx = 2 * nz * nx;
      const ry = 2 * nz * ny;
      const rz = 2 * nz * nz - 1;

      let dr = 0.16;
      let dg = 0.16;
      let db = 0.18;
      for (let i = 0; i < DIFFUSE.length; i++) {
        const l = DIFFUSE[i];
        const w = (Math.max(0, (nx * l.d[0] + ny * l.d[1] + nz * l.d[2] + 0.3) / 1.3) * l.w) / 1.25;
        dr += l.c[0] * w;
        dg += l.c[1] * w;
        db += l.c[2] * w;
      }

      radiance(rx, ry, rz, spec, blur);
      const fres = Math.pow(1 - nz, 5);
      const F = f0 + (1 - f0) * fres;
      const tint = 1 - metalness;
      let r = a[0] * dr * tint * (1 - F) + spec[0] * 0.5 * F * (tint + a[0] * metalness);
      let g = a[1] * dg * tint * (1 - F) + spec[1] * 0.5 * F * (tint + a[1] * metalness);
      let b = a[2] * db * tint * (1 - F) + spec[2] * 0.5 * F * (tint + a[2] * metalness);
      let alpha = 1;
      if (clearcoat > 0) {
        radiance(rx, ry, rz, coat, 1);
        const Fc = (0.04 + 0.96 * fres) * clearcoat;
        r = r * (1 - Fc) + coat[0] * 0.5 * Fc;
        g = g * (1 - Fc) + coat[1] * 0.5 * Fc;
        b = b * (1 - Fc) + coat[2] * 0.5 * Fc;
        alpha = opacity + (1 - opacity) * Math.min(1, Fc * 2.4 + fres * 0.5);
      } else if (opacity < 1) {
        alpha = opacity + (1 - opacity) * Math.min(1, F * 1.5);
      }
      const k = (y * size + x) * 4;
      data[k] = Math.round(Math.pow(Math.min(1, Math.max(0, r)), 1 / 2.2) * 255);
      data[k + 1] = Math.round(Math.pow(Math.min(1, Math.max(0, g)), 1 / 2.2) * 255);
      data[k + 2] = Math.round(Math.pow(Math.min(1, Math.max(0, b)), 1 / 2.2) * 255);
      data[k + 3] = Math.round(Math.min(1, alpha) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * @param {'pbr'|'matcap'} tier
 */
export function createMaterialFactory(tier = 'pbr') {
  if (tier === 'matcap') {
    const baked = {};
    const get = (preset) => baked[preset] || (baked[preset] = bakeMatcap(MATCAPS[preset] || MATCAPS.gloss));
    return {
      tier,
      /** @param {string} preset  @param {{color?: THREE.ColorRepresentation}} [opts] */
      make(preset, opts = {}) {
        const m = new THREE.MeshMatcapMaterial({ matcap: get(preset) });
        if (opts.color !== undefined) m.color.set(opts.color);
        if (preset === 'glass') {
          m.transparent = true;
          m.depthWrite = false;
        }
        m.userData.base = m.color.clone();
        return m;
      },
      /** Hover / energy glow relative to the material's own colour. */
      glow(m, v) {
        m.color.copy(m.userData.base).multiplyScalar(1 + v * 0.7);
      },
      /** Brighten whatever colour the material currently has (tinted materials). */
      boost(m, v) {
        m.color.multiplyScalar(1 + v * 0.7);
      },
      setLook(m, r, g, b) {
        m.color.setRGB(r, g, b);
      },
    };
  }
  return {
    tier,
    make(preset, opts = {}) {
      return phys({ ...(PRESETS[preset] || PRESETS.gloss), ...opts });
    },
    glow(m, v) {
      m.emissiveIntensity = v;
    },
    boost() {},
    setLook(m, r, g, b, look) {
      m.color.setRGB(r, g, b);
      m.metalness = look.metalness;
      m.roughness = look.roughness;
      m.clearcoat = Math.max(0.001, look.clearcoat);
      m.iridescence = Math.max(0.001, look.iridescence);
      m.envMapIntensity = look.env;
    },
  };
}
