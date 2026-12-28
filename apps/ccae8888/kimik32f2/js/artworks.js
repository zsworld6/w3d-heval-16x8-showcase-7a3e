export const ARTWORKS = [
  {
    title: "Chromatic Fault",
    year: "2026",
    type: "Generative sculpture",
    medium: "GENERATIVE SCULPTURE · 2026",
    accent: "#ff6038",
    desc: "Ribbons of mineral color folding around a gravitational center.",
    longDesc:
      "An exploration of tectonic color: layered ribbons collide and fold around a polished metallic core, balancing mathematical repetition with deliberate imperfections."
  },
  {
    title: "Soft Collision",
    year: "2026",
    type: "Particle choreography",
    medium: "PARTICLE CHOREOGRAPHY · 2026",
    accent: "#a58aff",
    desc: "Luminous bodies negotiating attraction, repulsion and intimacy.",
    longDesc:
      "Two fields of glowing bodies meet in a simulated zero-gravity chamber. Their surfaces behave like liquid glass while invisible springs choreograph every near miss."
  },
  {
    title: "Liquid Chrome No. 04",
    year: "2025",
    type: "Material research",
    medium: "MATERIAL RESEARCH · 2025",
    accent: "#d8ff52",
    desc: "Reflective waves interrupted by a single acid-green body.",
    longDesc:
      "A study in specular rhythm. Machined chrome waves bend like fabric, interrupted by an acidic sphere that refuses to reflect the order around it."
  },
  {
    title: "Solar Bloom",
    year: "2025",
    type: "Kinetic identity",
    medium: "KINETIC IDENTITY · 2025",
    accent: "#ff7847",
    desc: "A mechanical flower unfolding in perpetual warm light.",
    longDesc:
      "Built from a simple radial gesture and pushed into excess, Solar Bloom behaves like a flower engineered in a physics lab — opening, overheating and renewing itself."
  },
  {
    title: "Gravity Study 09",
    year: "2025",
    type: "Spatial experiment",
    medium: "SPATIAL EXPERIMENT · 2025",
    accent: "#ff5c38",
    desc: "A quiet grid pulled out of alignment by an invisible mass.",
    longDesc:
      "The ninth study in our gravity series asks how little is needed to imply weight. A disciplined grid bends toward a void while one buoyant form escapes."
  },
  {
    title: "Synthetic Garden",
    year: "2024",
    type: "Procedural botany",
    medium: "PROCEDURAL BOTANY · 2024",
    accent: "#d8ff52",
    desc: "Impossible flora grown from branching rules and bright pigments.",
    longDesc:
      "No leaves, no chlorophyll — just branching rules, glossy curves and electric pigment. Synthetic Garden imagines botany after biology stops setting the rules."
  },
  {
    title: "Orbital Residue",
    year: "2024",
    type: "Motion study",
    medium: "MOTION STUDY · 2024",
    accent: "#ff8a52",
    desc: "Traces of paths left behind by objects that never collide.",
    longDesc:
      "Every orbit leaves a drawing. Hundreds of tilted trajectories accumulate into an instrument diagram for a planet system that exists only for eleven seconds."
  },
  {
    title: "Fold / Unfold",
    year: "2023",
    type: "Computational origami",
    medium: "COMPUTATIONAL ORIGAMI · 2023",
    accent: "#b8a5ff",
    desc: "Flat color learning how to become architecture.",
    longDesc:
      "A sheet of virtual paper folds through seventy-two instructions, inverting its facets from flat graphic planes into a sharp, luminous piece of architecture."
  },
  {
    title: "Signal / Noise",
    year: "2023",
    type: "Real-time AV system",
    medium: "REAL-TIME AV SYSTEM · 2023",
    accent: "#5ce8ff",
    desc: "Broadcast color torn apart and reassembled by sound.",
    longDesc:
      "An audio-reactive instrument treats color bars like a physical material. Low frequencies stretch the signal while high frequencies tear it into rhythmic fragments."
  },
  {
    title: "Afterlight",
    year: "2022",
    type: "Immersive environment",
    medium: "IMMERSIVE ENVIRONMENT · 2022",
    accent: "#67f0d2",
    desc: "The last light of a synthetic day suspended in deep space.",
    longDesc:
      "Created as the centerpiece of a room-scale installation, Afterlight suspends ribbons of aurora around pearl-like moons — an endless dusk without a horizon."
  }
];

function mulberry32(seed) {
  let value = seed >>> 0;
  return function random() {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function circleGradient(ctx, x, y, radius, stops) {
  const gradient = ctx.createRadialGradient(x - radius * 0.32, y - radius * 0.36, radius * 0.05, x, y, radius);
  stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
  return gradient;
}

function glowCircle(ctx, x, y, radius, color, alpha = 0.7) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = "screen";
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(0.45, color + "88");
  gradient.addColorStop(1, color + "00");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function crosshair(ctx, x, y, size = 10, color = "rgba(255,255,255,.65)") {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - size, y);
  ctx.lineTo(x + size, y);
  ctx.moveTo(x, y - size);
  ctx.lineTo(x, y + size);
  ctx.stroke();
  ctx.restore();
}

function technicalLabel(ctx, text, x, y, color = "rgba(255,255,255,.65)", align = "left") {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = '11px "Norb Mono", monospace';
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function addGrain(ctx, x, y, w, h, seed, count = 3600) {
  const random = mulberry32(seed);
  ctx.save();
  for (let i = 0; i < count; i += 1) {
    const light = random() > 0.48;
    ctx.fillStyle = light ? "rgba(255,255,255,.065)" : "rgba(0,0,0,.075)";
    const size = random() > 0.92 ? 2 : 1;
    ctx.fillRect(x + random() * w, y + random() * h, size, size);
  }
  ctx.restore();
}

function artChromaticFault(ctx, x, y, w, h) {
  const bg = ctx.createLinearGradient(x, y, x + w, y + h);
  bg.addColorStop(0, "#171229");
  bg.addColorStop(0.55, "#2e1d56");
  bg.addColorStop(1, "#101b35");
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  const colors = ["#ff5f38", "#ff9864", "#f4efe4", "#9d80ff", "#ff6f91", "#d8ff52", "#ff5f38"];
  colors.forEach((color, index) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 58 - index * 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - 70, y + 90 + index * 84);
    ctx.bezierCurveTo(
      x + w * 0.85,
      y - 40 + index * 48,
      x + w * 0.05,
      y + h * 0.78 + index * 20,
      x + w + 90,
      y + h - 100 + index * 28
    );
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.24)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  });

  glowCircle(ctx, x + w * 0.57, y + h * 0.47, 185, "#ff7a4d", 0.55);
  ctx.save();
  ctx.fillStyle = circleGradient(ctx, x + w * 0.57, y + h * 0.47, 116, [
    [0, "#ffffff"],
    [0.16, "#f5d4cb"],
    [0.35, "#6c6480"],
    [0.52, "#f8f7ff"],
    [0.68, "#393148"],
    [0.86, "#bfc3d8"],
    [1, "#171421"]
  ]);
  ctx.beginPath();
  ctx.arc(x + w * 0.57, y + h * 0.47, 116, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  for (let i = 0; i < 4; i += 1) {
    ctx.save();
    ctx.translate(x + w * 0.57, y + h * 0.47);
    ctx.rotate(-0.42 + i * 0.24);
    ctx.strokeStyle = i === 1 ? "#d8ff52" : "rgba(255,255,255,.62)";
    ctx.lineWidth = i === 1 ? 2.5 : 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 205 + i * 26, 64 + i * 12, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  crosshair(ctx, x + 44, y + 48, 12);
  crosshair(ctx, x + w - 44, y + h - 48, 12);
  technicalLabel(ctx, "TECTONIC / 001-A", x + 34, y + h - 28);
}

function artSoftCollision(ctx, x, y, w, h) {
  const bg = ctx.createLinearGradient(x, y, x + w, y + h);
  bg.addColorStop(0, "#0c1733");
  bg.addColorStop(1, "#321344");
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  glowCircle(ctx, x + w * 0.36, y + h * 0.4, 240, "#ff4f87", 0.8);
  glowCircle(ctx, x + w * 0.68, y + h * 0.56, 250, "#6a5cff", 0.85);
  glowCircle(ctx, x + w * 0.48, y + h * 0.69, 185, "#5ce8ff", 0.5);

  const spheres = [
    [0.32, 0.36, 92, ["#fff6f8", "#ff9ab8", "#d83678", "#381546"]],
    [0.66, 0.53, 126, ["#ffffff", "#c9b9ff", "#7553ff", "#21164f"]],
    [0.36, 0.71, 68, ["#f5ffff", "#8ff3ff", "#2684a8", "#112a49"]],
    [0.77, 0.27, 44, ["#fffbe8", "#ffe36e", "#ff7b39", "#4b1830"]]
  ];
  spheres.forEach(([px, py, radius, stops]) => {
    const cx = x + w * px;
    const cy = y + h * py;
    ctx.fillStyle = circleGradient(ctx, cx, cy, radius, [
      [0, stops[0]],
      [0.28, stops[1]],
      [0.7, stops[2]],
      [1, stops[3]]
    ]);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.48)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  ctx.strokeStyle = "rgba(255,255,255,.35)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 9; i += 1) {
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.5, 60 + i * 31, i * 0.4, i * 0.4 + Math.PI * 1.2);
    ctx.stroke();
  }
  const random = mulberry32(22);
  ctx.fillStyle = "#fff";
  for (let i = 0; i < 90; i += 1) {
    ctx.globalAlpha = 0.25 + random() * 0.65;
    ctx.beginPath();
    ctx.arc(x + random() * w, y + random() * h, 0.8 + random() * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  technicalLabel(ctx, "ATTRACTION FIELD 0.84", x + 34, y + 44);
}

function artLiquidChrome(ctx, x, y, w, h) {
  ctx.fillStyle = "#090a0f";
  ctx.fillRect(x, y, w, h);
  for (let i = 0; i < 32; i += 1) {
    const baseY = y - 60 + i * 26;
    const gradient = ctx.createLinearGradient(x, baseY - 18, x, baseY + 22);
    gradient.addColorStop(0, "#171923");
    gradient.addColorStop(0.25, "#f9fbff");
    gradient.addColorStop(0.48, "#6f7485");
    gradient.addColorStop(0.66, "#ffffff");
    gradient.addColorStop(0.86, "#2b2f3c");
    gradient.addColorStop(1, "#11131a");
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(x - 40, baseY);
    ctx.bezierCurveTo(
      x + w * 0.28,
      baseY - 115 + Math.sin(i * 0.55) * 45,
      x + w * 0.66,
      baseY + 135 + Math.cos(i * 0.4) * 40,
      x + w + 40,
      baseY - 30
    );
    ctx.stroke();
  }

  glowCircle(ctx, x + w * 0.58, y + h * 0.43, 170, "#d8ff52", 0.45);
  const sx = x + w * 0.58;
  const sy = y + h * 0.43;
  ctx.fillStyle = circleGradient(ctx, sx, sy, 98, [
    [0, "#f7ffd0"],
    [0.24, "#d8ff52"],
    [0.72, "#9bc21b"],
    [1, "#3d4b09"]
  ]);
  ctx.beginPath();
  ctx.arc(sx, sy, 98, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#11140b";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(sx, sy, 112, 0.2, Math.PI * 1.55);
  ctx.stroke();
  crosshair(ctx, sx, sy, 132, "rgba(216,255,82,.8)");
  technicalLabel(ctx, "SPECULAR INDEX 1.62", x + 32, y + 42, "#d8ff52");
}

function artSolarBloom(ctx, x, y, w, h) {
  ctx.fillStyle = "#10152d";
  ctx.fillRect(x, y, w, h);
  const cx = x + w * 0.5;
  const cy = y + h * 0.49;
  glowCircle(ctx, cx, cy, 270, "#ff5b35", 0.55);

  for (let layer = 0; layer < 3; layer += 1) {
    const count = 18 + layer * 6;
    const length = 230 - layer * 48;
    for (let i = 0; i < count; i += 1) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((i / count) * Math.PI * 2 + layer * 0.16);
      const petal = ctx.createLinearGradient(0, 0, 0, -length);
      petal.addColorStop(0, layer === 2 ? "#ffd86b" : "#ff5138");
      petal.addColorStop(0.65, layer === 0 ? "#ff3e63" : "#ff843d");
      petal.addColorStop(1, layer === 2 ? "#f6efe4" : "#ffc75e");
      ctx.fillStyle = petal;
      ctx.globalAlpha = layer === 0 ? 0.72 : 0.88;
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.bezierCurveTo(48, -length * 0.36, 40, -length * 0.86, 0, -length);
      ctx.bezierCurveTo(-40, -length * 0.86, -48, -length * 0.36, 0, -18);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.fillStyle = "#13152c";
  ctx.beginPath();
  ctx.arc(cx, cy, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#d8ff52";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#f4f0e8";
  ctx.beginPath();
  ctx.arc(cx, cy, 13, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 72; i += 1) {
    const angle = (i / 72) * Math.PI * 2;
    const r1 = 272;
    const r2 = i % 6 === 0 ? 290 : 280;
    ctx.strokeStyle = i % 6 === 0 ? "#ff7847" : "rgba(255,255,255,.35)";
    ctx.lineWidth = i % 6 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
    ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
    ctx.stroke();
  }
}

function artGravityStudy(ctx, x, y, w, h) {
  ctx.fillStyle = "#eee8dc";
  ctx.fillRect(x, y, w, h);
  const wellX = x + w * 0.42;
  const wellY = y + h * 0.57;
  ctx.strokeStyle = "rgba(22,20,29,.72)";
  ctx.lineWidth = 1.25;
  for (let i = 0; i <= 26; i += 1) {
    const gx = x + (i / 26) * w;
    ctx.beginPath();
    for (let step = 0; step <= 50; step += 1) {
      const gy = y + (step / 50) * h;
      const dx = wellX - gx;
      const dy = wellY - gy;
      const pull = Math.min(0.8, 9500 / (dx * dx + dy * dy + 4200));
      const px = gx + dx * pull;
      const py = gy + dy * pull * 0.65;
      if (step === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  for (let j = 0; j <= 30; j += 1) {
    const gy = y + (j / 30) * h;
    ctx.beginPath();
    for (let step = 0; step <= 44; step += 1) {
      const gx = x + (step / 44) * w;
      const dx = wellX - gx;
      const dy = wellY - gy;
      const pull = Math.min(0.8, 9500 / (dx * dx + dy * dy + 4200));
      const px = gx + dx * pull;
      const py = gy + dy * pull * 0.65;
      if (step === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  const voidGradient = ctx.createRadialGradient(wellX - 14, wellY - 18, 4, wellX, wellY, 96);
  voidGradient.addColorStop(0, "#050508");
  voidGradient.addColorStop(0.72, "#15121d");
  voidGradient.addColorStop(1, "rgba(21,18,29,0)");
  ctx.fillStyle = voidGradient;
  ctx.beginPath();
  ctx.arc(wellX, wellY, 96, 0, Math.PI * 2);
  ctx.fill();

  const sx = x + w * 0.68;
  const sy = y + h * 0.29;
  ctx.save();
  ctx.filter = "blur(10px)";
  ctx.fillStyle = "rgba(20,16,30,.26)";
  ctx.beginPath();
  ctx.ellipse(sx + 26, sy + 132, 66, 20, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = circleGradient(ctx, sx, sy, 62, [
    [0, "#ffc2ad"],
    [0.24, "#ff6b44"],
    [0.78, "#e33d1f"],
    [1, "#7a1b10"]
  ]);
  ctx.beginPath();
  ctx.arc(sx, sy, 62, 0, Math.PI * 2);
  ctx.fill();
  technicalLabel(ctx, "MASS = 09.42 / ESCAPE VECTOR ↗", x + 28, y + 40, "#17131d");
  crosshair(ctx, sx, sy, 78, "rgba(20,16,28,.7)");
}

function artSyntheticGarden(ctx, x, y, w, h) {
  ctx.fillStyle = "#d8ff52";
  ctx.fillRect(x, y, w, h);
  const stems = [
    { x: 0.14, bend: 0.46, top: 0.16, color: "#191323", width: 30 },
    { x: 0.33, bend: 0.12, top: 0.24, color: "#7657ff", width: 36 },
    { x: 0.53, bend: 0.84, top: 0.12, color: "#ff5c38", width: 28 },
    { x: 0.71, bend: 0.36, top: 0.3, color: "#191323", width: 40 },
    { x: 0.88, bend: 0.62, top: 0.2, color: "#f4efe4", width: 32 }
  ];
  stems.forEach((stem, index) => {
    const sx = x + w * stem.x;
    const sy = y + h + 20;
    const ex = x + w * stem.bend;
    const ey = y + h * stem.top;
    ctx.strokeStyle = stem.color;
    ctx.lineWidth = stem.width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(sx - 90 + index * 30, sy - h * 0.32, ex + 110 - index * 24, ey + h * 0.32, ex, ey);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.38)";
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = stem.color;
    ctx.beginPath();
    ctx.arc(ex, ey, stem.width * 1.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = index % 2 === 0 ? "#d8ff52" : "#f4efe4";
    ctx.beginPath();
    ctx.arc(ex - stem.width * 0.3, ey - stem.width * 0.35, stem.width * 0.42, 0, Math.PI * 2);
    ctx.fill();

    for (let leaf = 0; leaf < 2; leaf += 1) {
      const ly = ey + 120 + leaf * 115;
      const lx = sx + (ex - sx) * (0.3 + leaf * 0.25);
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate((index + leaf) % 2 ? -0.6 : 0.7);
      ctx.fillStyle = stem.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 52, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  });
  technicalLabel(ctx, "SPECIMEN 06 — SYNTHETIC FLORA", x + 28, y + 38, "#191323");
  ctx.strokeStyle = "#191323";
  ctx.strokeRect(x + 20, y + 18, w - 40, h - 36);
}

function artOrbitalResidue(ctx, x, y, w, h) {
  ctx.fillStyle = "#111017";
  ctx.fillRect(x, y, w, h);
  const cx = x + w * 0.53;
  const cy = y + h * 0.5;
  const palette = ["#ff7648", "#9d82ff", "#f4efe4", "#5ce8ff", "#d8ff52"];
  for (let i = 0; i < 36; i += 1) {
    ctx.save();
    ctx.translate(cx + Math.sin(i * 1.7) * 22, cy + Math.cos(i * 1.3) * 18);
    ctx.rotate(-0.62 + i * 0.038);
    ctx.strokeStyle = palette[i % palette.length];
    ctx.globalAlpha = 0.2 + (i % 5) * 0.14;
    ctx.lineWidth = i % 7 === 0 ? 2.4 : 0.9;
    ctx.beginPath();
    ctx.ellipse(0, 0, 96 + i * 6.3, 34 + i * 2.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  glowCircle(ctx, cx - 40, cy - 20, 165, "#ff5c38", 0.65);
  const px = cx - 40;
  const py = cy - 20;
  ctx.fillStyle = circleGradient(ctx, px, py, 74, [
    [0, "#fff4d9"],
    [0.24, "#ffb15e"],
    [0.64, "#ff5c38"],
    [1, "#50152c"]
  ]);
  ctx.beginPath();
  ctx.arc(px, py, 74, 0, Math.PI * 2);
  ctx.fill();

  const random = mulberry32(77);
  for (let i = 0; i < 120; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius = 120 + random() * 160;
    ctx.fillStyle = palette[i % palette.length];
    ctx.beginPath();
    ctx.arc(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius * 0.55, 1.5 + random() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  technicalLabel(ctx, "TRAJECTORY RESIDUE / T+11.00S", x + 28, y + 38, "rgba(244,240,232,.7)");
}

function artFoldUnfold(ctx, x, y, w, h) {
  ctx.fillStyle = "#b8a6ff";
  ctx.fillRect(x, y, w, h);
  const originX = x + w * 0.18;
  const originY = y + h * 0.82;
  const colors = ["#241a78", "#ff6342", "#f5efe4", "#5d43d6", "#19142e", "#8f79ff", "#ff9b7b"];
  const facets = 18;
  for (let i = 0; i < facets; i += 1) {
    const a1 = -Math.PI * 0.62 + (i / facets) * Math.PI * 1.18;
    const a2 = -Math.PI * 0.62 + ((i + 1) / facets) * Math.PI * 1.18;
    const r1 = i % 2 === 0 ? 680 : 510;
    const r2 = i % 2 === 0 ? 520 : 700;
    const p1x = originX + Math.cos(a1) * r1;
    const p1y = originY + Math.sin(a1) * r1;
    const p2x = originX + Math.cos(a2) * r2;
    const p2y = originY + Math.sin(a2) * r2;
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(p1x, p1y);
    ctx.lineTo(x + w * (0.3 + (i / facets) * 0.95), y + h * (0.14 + Math.sin(i * 0.9) * 0.13));
    ctx.lineTo(p2x, p2y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(20,14,44,.28)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = "#f5efe4";
  ctx.beginPath();
  ctx.arc(x + w * 0.72, y + h * 0.29, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#19142e";
  for (let i = 0; i < 20; i += 1) {
    ctx.fillRect(x + w - 96 + i * 3.2, y + h - 92, i % 3 === 0 ? 2 : 1, 44);
  }
  technicalLabel(ctx, "FOLD SEQUENCE 07-B", x + 30, y + 40, "#19142e");
}

function artSignalNoise(ctx, x, y, w, h) {
  const source = document.createElement("canvas");
  source.width = Math.round(w);
  source.height = Math.round(h);
  const sctx = source.getContext("2d");
  const colors = ["#f4f0e8", "#ff5c38", "#ffda44", "#7c5cff", "#48e5d4", "#19142e", "#f4f0e8", "#ff3d8d"];
  const bandWidth = w / colors.length;
  colors.forEach((color, index) => {
    sctx.fillStyle = color;
    sctx.fillRect(index * bandWidth, 0, bandWidth + 1, h);
  });
  const shade = sctx.createLinearGradient(0, 0, w, h);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(0.5, "rgba(20,12,40,.35)");
  shade.addColorStop(1, "rgba(0,0,0,.6)");
  sctx.fillStyle = shade;
  sctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "#0b0a10";
  ctx.fillRect(x, y, w, h);
  for (let row = 0; row < h; row += 6) {
    const offset = Math.sin(row * 0.045) * 48 + Math.sin(row * 0.17) * 18 + (row % 42 === 0 ? 80 : 0);
    ctx.drawImage(source, 0, row, w, 6, x + offset, y + row, w, 6);
  }
  ctx.fillStyle = "rgba(11,10,16,.88)";
  ctx.fillRect(x + 38, y + h * 0.38, w - 76, 112);
  ctx.fillStyle = "#f4f0e8";
  ctx.font = '700 74px "Norb Sans", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("SIGNAL", x + w * 0.5, y + h * 0.38 + 86);
  ctx.textAlign = "left";
  ctx.fillStyle = "#d8ff52";
  for (let row = 0; row < 14; row += 1) {
    for (let col = 0; col < 14; col += 1) {
      if ((row + col) % 3 !== 0) {
        ctx.beginPath();
        ctx.arc(x + 30 + col * 10, y + 28 + row * 10, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function artAfterlight(ctx, x, y, w, h) {
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, "#080b1d");
  bg.addColorStop(0.55, "#1c1742");
  bg.addColorStop(1, "#3d1947");
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  const auroras = [
    ["#5ce8ff", "#5ce8ff22", 0.28, 56],
    ["#d8ff52", "#d8ff5222", 0.46, 44],
    ["#ff6b45", "#ff6b4522", 0.64, 62],
    ["#a58aff", "#a58aff22", 0.77, 40]
  ];
  auroras.forEach(([core, halo, yRatio, width], index) => {
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = halo;
    ctx.lineWidth = width * 2.6;
    ctx.beginPath();
    ctx.moveTo(x - 50, y + h * (yRatio + 0.14));
    ctx.bezierCurveTo(
      x + w * 0.26,
      y + h * (yRatio - 0.24 + index * 0.03),
      x + w * 0.7,
      y + h * (yRatio + 0.2 - index * 0.03),
      x + w + 60,
      y + h * (yRatio - 0.08)
    );
    ctx.stroke();
    ctx.strokeStyle = core;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = width * 0.28;
    ctx.stroke();
    ctx.restore();
  });

  const pearls = [
    [0.27, 0.27, 34],
    [0.74, 0.36, 52],
    [0.58, 0.76, 26]
  ];
  pearls.forEach(([px, py, radius]) => {
    const cx = x + w * px;
    const cy = y + h * py;
    ctx.fillStyle = circleGradient(ctx, cx, cy, radius, [
      [0, "#ffffff"],
      [0.4, "#d8d5ff"],
      [0.8, "#7568a8"],
      [1, "#272242"]
    ]);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.strokeStyle = "rgba(244,240,232,.42)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(x + w * 0.5, y + h * 0.52, 226, 0, Math.PI * 2);
  ctx.stroke();
  const random = mulberry32(101);
  ctx.fillStyle = "#fff";
  for (let i = 0; i < 140; i += 1) {
    ctx.globalAlpha = 0.2 + random() * 0.7;
    ctx.fillRect(x + random() * w, y + random() * h, 1.5, 1.5);
  }
  ctx.globalAlpha = 1;
}

const ART_RENDERERS = [
  artChromaticFault,
  artSoftCollision,
  artLiquidChrome,
  artSolarBloom,
  artGravityStudy,
  artSyntheticGarden,
  artOrbitalResidue,
  artFoldUnfold,
  artSignalNoise,
  artAfterlight
];

export function drawArtwork(canvas, index) {
  const safeIndex = ((index % ARTWORKS.length) + ARTWORKS.length) % ARTWORKS.length;
  const meta = ARTWORKS[safeIndex];
  const width = 640;
  const height = 800;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#f2eee6";
  ctx.fillRect(0, 0, width, height);

  const x = 28;
  const y = 28;
  const w = 584;
  const h = 664;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ART_RENDERERS[safeIndex](ctx, x, y, w, h);
  addGrain(ctx, x, y, w, h, 900 + safeIndex * 37);
  ctx.restore();

  ctx.strokeStyle = "rgba(20,17,28,.18)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  ctx.fillStyle = "#15121d";
  ctx.font = '11px "Norb Mono", monospace';
  ctx.textAlign = "left";
  ctx.fillText("NORB STUDIO  /  ARCHIVE EDITION", x, 720);
  ctx.font = '700 25px "Norb Sans", sans-serif';
  ctx.fillText(meta.title, x, 755);

  ctx.textAlign = "right";
  ctx.fillStyle = meta.accent;
  ctx.font = '700 46px "Norb Sans", sans-serif';
  ctx.fillText(String(safeIndex + 1).padStart(2, "0"), width - x, 754);
  ctx.fillStyle = "#15121d";
  ctx.font = '11px "Norb Mono", monospace';
  ctx.fillText(meta.year, width - x, 720);
  ctx.textAlign = "left";
  return canvas;
}

export function createArtworkBackCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 640;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1a1726";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(244,240,232,.08)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 640; i += 24) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i - 180);
    ctx.stroke();
  }
  ctx.fillStyle = "transparent";
  ctx.strokeStyle = "#ff6038";
  ctx.lineWidth = 3;
  ctx.font = '700 300px "Norb Sans", sans-serif';
  ctx.strokeText("N", 118, 420);
  ctx.fillStyle = "#f4f0e8";
  ctx.font = '700 22px "Norb Sans", sans-serif';
  ctx.fillText("NORB STUDIO®", 36, 582);
  ctx.fillStyle = "#d8ff52";
  ctx.font = '12px "Norb Mono", monospace';
  ctx.fillText("DIGITAL MATTER — ARCHIVE", 36, 606);
  return canvas;
}
