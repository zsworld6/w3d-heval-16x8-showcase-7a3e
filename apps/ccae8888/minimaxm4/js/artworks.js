// Generative artworks for the helix gallery. Each piece is drawn once onto a 2D canvas
// (deterministically, from a seed) and used as the texture of a floating print.

import { TAU, clamp, lerp, mulberry32, makeNoise2D, hexToRgb, mixRgb, rgba } from './util.js';

const DISPLAY = '"Bricolage Grotesque", "Helvetica Neue", Helvetica, Arial, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

function signature(g, W, H, index, dark) {
  g.save();
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 0.74;
  g.fillStyle = dark ? '#f3f1ea' : '#0b0b10';
  g.font = `500 ${Math.round(W * 0.027)}px ${MONO}`;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.fillText('NORB STUDIO', W * 0.05, H * 0.955);
  g.textAlign = 'right';
  g.fillText(`${String(index + 1).padStart(2, '0')} / 10`, W * 0.95, H * 0.955);
  g.restore();
}

function aurora(g, W, H, rnd) {
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#03051a');
  bg.addColorStop(0.6, '#08123c');
  bg.addColorStop(1, '#04050d');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  g.fillStyle = '#ffffff';
  for (let i = 0; i < 150; i++) {
    g.globalAlpha = 0.2 + rnd() * 0.6;
    const r = rnd() < 0.9 ? 1.2 : 2.4;
    g.fillRect(rnd() * W, rnd() * H * 0.7, r, r);
  }
  g.globalAlpha = 1;

  g.globalCompositeOperation = 'lighter';
  const cols = ['#3dffb0', '#b6ff3a', '#6a5cff', '#22d3ff'].map(hexToRgb);
  for (let i = 0; i < 42; i++) {
    const col = cols[i % cols.length];
    const baseY = H * (0.3 + 0.52 * rnd());
    const amp = H * (0.015 + 0.05 * rnd());
    const f1 = 0.8 + rnd() * 1.6;
    const f2 = 2 + rnd() * 2;
    const p1 = rnd() * TAU;
    const p2 = rnd() * TAU;
    const tall = H * (0.16 + 0.2 * rnd());
    const grad = g.createLinearGradient(0, baseY - tall, 0, baseY + H * 0.03);
    grad.addColorStop(0, rgba(col, 0));
    grad.addColorStop(0.72, rgba(col, 0.14));
    grad.addColorStop(1, rgba(col, 0));
    g.fillStyle = grad;
    const y = (x) => baseY + Math.sin((x / W) * TAU * f1 + p1) * amp + Math.sin((x / W) * TAU * f2 + p2) * amp * 0.35;
    const top = (x) => y(x) - tall * (0.65 + 0.35 * Math.sin((x / W) * 11 + p2));
    g.beginPath();
    g.moveTo(-10, y(-10));
    for (let x = -10; x <= W + 10; x += 10) g.lineTo(x, y(x));
    for (let x = W + 10; x >= -10; x -= 10) g.lineTo(x, top(x));
    g.closePath();
    g.fill();
  }
  const gl = g.createRadialGradient(W * 0.5, H * 0.96, 0, W * 0.5, H * 0.96, W * 0.85);
  gl.addColorStop(0, 'rgba(61,255,176,0.34)');
  gl.addColorStop(1, 'rgba(61,255,176,0)');
  g.fillStyle = gl;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
}

function softMachines(g, W, H) {
  g.fillStyle = '#f1ebe1';
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'multiply';
  const orbs = [
    [0.5, 0.4, 0.4, '#ff5a3c'],
    [0.34, 0.58, 0.3, '#ffb199'],
    [0.68, 0.6, 0.32, '#ff8f6b'],
    [0.52, 0.26, 0.22, '#ffd9a8'],
    [0.5, 0.7, 0.26, '#ff6f91'],
  ];
  for (const [x, y, r, c] of orbs) {
    const rgb = hexToRgb(c);
    const gr = g.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * W);
    gr.addColorStop(0, rgba(rgb, 0.95));
    gr.addColorStop(0.6, rgba(rgb, 0.7));
    gr.addColorStop(1, rgba(rgb, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }
  g.globalCompositeOperation = 'source-over';
  g.strokeStyle = '#16130f';
  g.lineWidth = W * 0.004;
  for (let k = 0; k < 6; k++) {
    g.beginPath();
    g.arc(W * 0.5, H * 0.46, W * (0.1 + k * 0.07), -0.4 + k * 0.5, 2.2 + k * 0.5);
    g.stroke();
  }
  g.fillStyle = '#16130f';
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 9; c++) {
      g.beginPath();
      g.arc(W * (0.12 + c * 0.035), H * (0.84 + r * 0.022), W * 0.005, 0, TAU);
      g.fill();
    }
  }
  g.beginPath();
  g.arc(W * 0.72, H * 0.24, W * 0.09, 0, TAU);
  g.fill();
}

function tessellate(g, W, H, rnd, noise) {
  g.fillStyle = '#efe9dc';
  g.fillRect(0, 0, W, H);
  const s = W / 5;
  const hgt = s * 0.866;
  const rows = Math.ceil(H / hgt) + 1;
  const pal = ['#14131a', '#d4ff3a', '#7a5cff', '#ff5a3c', '#efe9dc', '#14131a'];
  for (let r = 0; r < rows; r++) {
    for (let c = -1; c < 6; c++) {
      for (let up = 0; up < 2; up++) {
        const x0 = c * s + (r % 2 ? s / 2 : 0);
        const y0 = r * hgt;
        g.beginPath();
        if (up === 0) {
          g.moveTo(x0, y0 + hgt);
          g.lineTo(x0 + s, y0 + hgt);
          g.lineTo(x0 + s / 2, y0);
        } else {
          g.moveTo(x0, y0);
          g.lineTo(x0 + s, y0);
          g.lineTo(x0 + s / 2, y0 + hgt);
        }
        g.closePath();
        const n = noise(c * 0.42 + up * 0.2 + 7.3, r * 0.42 + 3.1) + (rnd() - 0.5) * 0.2;
        g.fillStyle = pal[Math.floor(clamp(n) * pal.length)];
        g.fill();
      }
    }
  }
}

function echo(g, W, H) {
  g.fillStyle = '#07070b';
  g.fillRect(0, 0, W, H);
  const cx = W * 0.5;
  const cy = H * 0.46;
  const c1 = hexToRgb('#ffffff');
  const c2 = hexToRgb('#8b6cff');
  const c3 = hexToRgb('#d4ff3a');
  for (let i = 1; i <= 54; i++) {
    const r = i * W * 0.02;
    const t = i / 54;
    const col = t < 0.5 ? mixRgb(c1, c2, t * 2) : mixRgb(c2, c3, (t - 0.5) * 2);
    g.strokeStyle = rgba(col, 0.92);
    g.lineWidth = i % 6 === 0 ? W * 0.008 : W * 0.0026;
    g.beginPath();
    for (let a = 0; a <= TAU + 0.01; a += 0.02) {
      const rr = r * (1 + 0.07 * Math.sin(3 * a + i * 0.24) + 0.035 * Math.sin(7 * a - i * 0.13));
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr * 1.12;
      if (a === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.fillStyle = '#d4ff3a';
  g.beginPath();
  g.arc(cx, cy, W * 0.024, 0, TAU);
  g.fill();
}

function monolith(g, W, H, rnd) {
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#ff7a4a');
  bg.addColorStop(1, '#6a3cff');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#d4ff3a';
  g.beginPath();
  g.arc(W * 0.7, H * 0.24, W * 0.24, 0, TAU);
  g.fill();

  const u = W * 0.105;
  const c30 = Math.cos(Math.PI / 6);
  const ox = W * 0.5;
  const oy = H * 0.6;
  const iso = (x, y, z) => [ox + (x - z) * c30 * u, oy + (x + z) * 0.5 * u - y * u];
  const blocks = [];
  for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) blocks.push({ x, z, h: 1 + Math.floor(rnd() * 5) });
  blocks.sort((a, b) => a.x + a.z - (b.x + b.z));
  const quad = (pts, color) => {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
    g.fill();
  };
  for (const { x, z, h } of blocks) {
    quad([iso(x, h, z + 1), iso(x + 1, h, z + 1), iso(x + 1, 0, z + 1), iso(x, 0, z + 1)], '#2a2a3c');
    quad([iso(x + 1, h, z + 1), iso(x + 1, h, z), iso(x + 1, 0, z), iso(x + 1, 0, z + 1)], '#14141c');
    quad([iso(x, h, z), iso(x + 1, h, z), iso(x + 1, h, z + 1), iso(x, h, z + 1)], '#f3f1ea');
  }
}

function liquid(g, W, H, rnd, noise) {
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1a0d3a');
  bg.addColorStop(1, '#07060f');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  const ramp = ['#d4ff3a', '#22d3ff', '#b06cff', '#ff5a3c'].map(hexToRgb);
  for (let i = 0; i < 4200; i++) {
    let x = rnd() * W;
    let y = rnd() * H;
    const t = rnd();
    const ci = Math.min(2, Math.floor(t * 3));
    const col = mixRgb(ramp[ci], ramp[ci + 1], t * 3 - ci);
    g.strokeStyle = rgba(col, 0.5);
    g.lineWidth = 0.8 + rnd() * 1.6;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 30; s++) {
      const a = noise(x * 0.0026, y * 0.0026) * TAU * 2.4;
      x += Math.cos(a) * 9;
      y += Math.sin(a) * 9;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
}

function orbit(g, W, H) {
  g.fillStyle = '#f3eee3';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#14131a';
  g.beginPath();
  g.arc(W * 0.38, H * 0.36, W * 0.25, 0, TAU);
  g.fill();
  g.fillStyle = '#d4ff3a';
  g.beginPath();
  g.arc(W * 0.66, H * 0.68, W * 0.2, Math.PI, TAU);
  g.fill();
  g.fillStyle = '#ff5a3c';
  g.beginPath();
  g.arc(W * 0.72, H * 0.2, W * 0.07, 0, TAU);
  g.fill();
  g.fillStyle = '#7a5cff';
  g.beginPath();
  g.moveTo(0, H);
  g.arc(0, H, W * 0.34, -Math.PI / 2, 0);
  g.closePath();
  g.fill();

  g.strokeStyle = '#14131a';
  g.lineWidth = W * 0.004;
  const cx = W * 0.38;
  const cy = H * 0.36;
  for (const rot of [-0.42, 0.66]) {
    g.beginPath();
    g.ellipse(cx, cy, W * 0.44, W * 0.15, rot, 0, TAU);
    g.stroke();
  }
  const sat = (rot, a) => {
    const x = Math.cos(a) * W * 0.44;
    const y = Math.sin(a) * W * 0.15;
    return [cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)];
  };
  for (const [rot, a, r, col] of [[-0.42, 0.9, 0.03, '#ff5a3c'], [-0.42, 3.9, 0.018, '#14131a'], [0.66, 2.3, 0.036, '#7a5cff'], [0.66, 5.6, 0.016, '#14131a']]) {
    const [x, y] = sat(rot, a);
    g.fillStyle = col;
    g.beginPath();
    g.arc(x, y, W * r, 0, TAU);
    g.fill();
  }
  g.lineWidth = W * 0.003;
  g.beginPath();
  g.moveTo(W * 0.88, H * 0.1);
  g.lineTo(W * 0.88, H * 0.9);
  g.stroke();
  for (let i = 0; i < 6; i++) {
    g.fillStyle = i % 2 ? '#14131a' : '#ff5a3c';
    g.beginPath();
    g.arc(W * 0.88, H * (0.14 + i * 0.14), W * 0.014, 0, TAU);
    g.fill();
  }
}

function bloom(g, W, H) {
  const cx = W / 2;
  const cy = H * 0.47;
  const bg = g.createRadialGradient(cx, cy, 0, cx, cy, H * 0.75);
  bg.addColorStop(0, '#22164f');
  bg.addColorStop(1, '#05050c');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  const cols = ['#d4ff3a', '#22d3ff', '#8b6cff'].map(hexToRgb);
  for (let ring = 0; ring < 3; ring++) {
    const n = [36, 54, 72][ring];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + ring * 0.1;
      const len = H * [0.2, 0.3, 0.4][ring] * (0.86 + 0.14 * Math.sin(i * 2.4));
      const rgb = cols[ring];
      g.save();
      g.translate(cx, cy);
      g.rotate(a);
      const grad = g.createLinearGradient(0, 0, len, 0);
      grad.addColorStop(0, rgba(rgb, 0));
      grad.addColorStop(0.35, rgba(rgb, 0.5));
      grad.addColorStop(1, rgba(rgb, 0));
      g.strokeStyle = grad;
      g.lineWidth = W * (0.03 - ring * 0.006);
      g.beginPath();
      g.moveTo(W * 0.03, 0);
      g.quadraticCurveTo(len * 0.5, -W * 0.07, len, 0);
      g.stroke();
      g.restore();
    }
  }
  const core = g.createRadialGradient(cx, cy, 0, cx, cy, W * 0.2);
  core.addColorStop(0, 'rgba(255,255,255,0.95)');
  core.addColorStop(0.3, 'rgba(212,255,58,0.6)');
  core.addColorStop(1, 'rgba(212,255,58,0)');
  g.fillStyle = core;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
}

function paper(g, W, H) {
  g.fillStyle = '#f6e7d7';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff7e6';
  g.beginPath();
  g.arc(W * 0.66, H * 0.2, W * 0.13, 0, TAU);
  g.fill();
  const cols = ['#ffd2b0', '#ffab85', '#ff7a59', '#e2473a', '#9a2552', '#3a1252'];
  for (let k = 0; k < 6; k++) {
    const y0 = H * (0.3 + k * 0.115);
    const amp = H * (0.035 - k * 0.003);
    const f = 1 + k * 0.35;
    const ph = k * 1.9;
    g.save();
    g.shadowColor = 'rgba(40,0,30,0.45)';
    g.shadowBlur = W * 0.06;
    g.shadowOffsetY = -W * 0.012;
    g.fillStyle = cols[k];
    g.beginPath();
    g.moveTo(-20, H + 20);
    g.lineTo(-20, y0);
    for (let x = -20; x <= W + 20; x += 12) {
      g.lineTo(x, y0 + Math.sin((x / W) * TAU * f + ph) * amp + Math.sin((x / W) * TAU * f * 2.1 + ph * 1.3) * amp * 0.4);
    }
    g.lineTo(W + 20, H + 20);
    g.closePath();
    g.fill();
    g.restore();
  }
  g.save();
  g.translate(W * 0.3, H * 0.2);
  g.rotate(0.5);
  g.fillStyle = '#14131a';
  g.fillRect(-W * 0.06, -W * 0.06, W * 0.12, W * 0.12);
  g.restore();
  g.fillStyle = '#d4ff3a';
  g.beginPath();
  g.arc(W * 0.3, H * 0.2, W * 0.025, 0, TAU);
  g.fill();
}

function norbCube(g, W, H) {
  g.fillStyle = '#d4ff3a';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(11,11,16,0.14)';
  g.lineWidth = 2;
  const step = W / 12;
  for (let x = 0; x <= W; x += step) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
  }
  for (let y = 0; y <= H; y += step) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  const s = W * 0.3;
  const c30 = Math.cos(Math.PI / 6);
  const M = [W * 0.5, H * 0.5];
  const a = [-s * c30, -s * 0.5];
  const b = [s * c30, -s * 0.5];
  const c = [0, s];
  const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
  const quad = (pts, color) => {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
    g.fill();
  };
  quad([M, add(M, a), add(add(M, a), b), add(M, b)], '#eeff9c');
  quad([M, add(M, a), add(add(M, a), c), add(M, c)], '#14141c');
  quad([M, add(M, b), add(add(M, b), c), add(M, c)], '#2a2a3c');

  const letter = (ch, ex, ey, origin, color) => {
    g.save();
    g.setTransform(ex[0] / 100, ex[1] / 100, ey[0] / 100, ey[1] / 100, origin[0], origin[1]);
    g.fillStyle = color;
    g.font = `800 78px ${DISPLAY}`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillText(ch, 50, 82);
    g.restore();
  };
  letter('R', b, [-a[0], -a[1]], add(M, a), '#14141c');
  letter('N', [-a[0], -a[1]], c, add(add(M, a), c), '#d4ff3a');
  letter('O', b, c, add(M, c), '#f3f1ea');
}

export const WORKS = [
  { title: 'Aurora Engine', year: '2025', medium: 'Real-time installation', desc: 'A living light sculpture driven by solar wind data, rendered live for a 14-metre atrium screen.', draw: aurora, seed: 11, dark: true },
  { title: 'Soft Machines', year: '2025', medium: 'Generative sculpture', desc: 'Blobs that breathe, collide and settle — a study in soft-body motion for a fragrance launch.', draw: softMachines, seed: 23, dark: false },
  { title: 'Tessellate No. 4', year: '2024', medium: 'Algorithmic print', desc: 'One noise function, six colours and a triangular grid: a 400-edition print series.', draw: tessellate, seed: 37, dark: false },
  { title: 'Echo Chamber', year: '2024', medium: 'Sound-reactive film', desc: 'Every ring is a voice. A film whose geometry is drawn by its own soundtrack in real time.', draw: echo, seed: 41, dark: true },
  { title: 'Monolith Studies', year: '2024', medium: '3D identity', desc: 'A modular city of blocks that assembles itself into the identity of an architecture biennale.', draw: monolith, seed: 53, dark: true },
  { title: 'Liquid Index', year: '2023', medium: 'Flow-field series', desc: 'Four thousand lines follow an invisible current — stills from a year-long generative diary.', draw: liquid, seed: 67, dark: true },
  { title: 'Orbit Study', year: '2023', medium: 'Motion system', desc: 'A Bauhaus-inspired motion language for a music festival: planets, orbits and a lot of rhythm.', draw: orbit, seed: 71, dark: false },
  { title: 'Night Bloom', year: '2023', medium: 'Shader sketch', desc: 'A flower that only opens after midnight — a WebGL sketch that became a stage visual.', draw: bloom, seed: 83, dark: true },
  { title: 'Paper Gravity', year: '2022', medium: 'Interactive poster', desc: 'Layered paper dunes that tilt with your phone: a poster series for a design conference.', draw: paper, seed: 97, dark: false },
  { title: 'Norb Cube', year: '2021', medium: 'The origin piece', desc: 'The first thing we ever rendered: one cube, three letters and a promise to keep spinning.', draw: norbCube, seed: 101, dark: false },
];

export function renderArtwork(index, W, H) {
  const w = WORKS[index];
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  w.draw(g, W, H, mulberry32(w.seed), makeNoise2D(w.seed * 7 + 1));
  signature(g, W, H, index, w.dark);
  return c;
}
