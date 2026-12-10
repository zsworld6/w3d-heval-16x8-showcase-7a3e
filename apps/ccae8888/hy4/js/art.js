import * as THREE from 'three';

export const works = [
  { title: "Chromatic Drift", medium: "Generative motion study · 2025", bg: "#111426", a: "#d8ff3e", b: "#ff715b", c: "#8b7bff" },
  { title: "Soft Collision", medium: "Material experiment · 2025", bg: "#1b1018", a: "#ff715b", b: "#ffd6c2", c: "#9d8bff" },
  { title: "Signal Garden", medium: "Real-time sculpture · 2024", bg: "#081a1c", a: "#6ce8ff", b: "#d8ff3e", c: "#3776ff" },
  { title: "Afterimage", medium: "Kinetic identity · 2025", bg: "#171126", a: "#9d8bff", b: "#ff8dd0", c: "#6ce8ff" },
  { title: "Liquid Logic", medium: "Shader study · 2024", bg: "#0b1325", a: "#4aa8ff", b: "#d8ff3e", c: "#ff715b" },
  { title: "Solar Fold", medium: "Abstract film still · 2025", bg: "#21130c", a: "#ffb43e", b: "#ff715b", c: "#d8ff3e" },
  { title: "Quiet Machine", medium: "3D object series · 2024", bg: "#10151b", a: "#cbd8e8", b: "#6ce8ff", c: "#9d8bff" },
  { title: "Velvet Static", medium: "Type & texture · 2025", bg: "#1a0e20", a: "#ff8dd0", b: "#9d8bff", c: "#ff715b" },
  { title: "Orbital Bloom", medium: "Interactive installation · 2025", bg: "#0a1e19", a: "#74ffb0", b: "#d8ff3e", c: "#6ce8ff" },
  { title: "False Horizon", medium: "World building · 2024", bg: "#191627", a: "#ff715b", b: "#ffbd77", c: "#9d8bff" },
  { title: "Glass Assembly", medium: "Physical / digital hybrid · 2025", bg: "#0c1825", a: "#6ce8ff", b: "#c4d4ff", c: "#d8ff3e" },
  { title: "New Matter", medium: "Studio archive · 2026", bg: "#14151a", a: "#d8ff3e", b: "#6ce8ff", c: "#ff715b" }
];

const faceAccents = ["#d8ff3e", "#ff715b", "#6ce8ff", "#9d8bff", "#ffb43e", "#74ffb0"];

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let next = value;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext("2d") };
}

function drawTrackedText(ctx, text, x, y, spacing, align = "left") {
  const characters = [...text];
  const widths = characters.map((character) => ctx.measureText(character).width);
  const total = widths.reduce((sum, width) => sum + width, 0) + spacing * (characters.length - 1);
  let cursor = align === "right" ? x - total : align === "center" ? x - total / 2 : x;
  characters.forEach((character, index) => {
    ctx.fillText(character, cursor, y);
    cursor += widths[index] + spacing;
  });
}

function addPosterFrame(ctx, width, height, palette, index, title) {
  ctx.save();
  ctx.globalAlpha = 0.65;
  ctx.strokeStyle = "rgba(255,255,255,.22)";
  ctx.lineWidth = 1;
  ctx.strokeRect(23, 23, width - 46, height - 46);
  ctx.strokeStyle = palette.a;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.moveTo(23, 78);
  ctx.lineTo(23, 23);
  ctx.lineTo(78, 23);
  ctx.moveTo(width - 78, height - 23);
  ctx.lineTo(width - 23, height - 23);
  ctx.lineTo(width - 23, height - 78);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,.76)";
  ctx.font = "600 15px 'Space Grotesk', Arial, sans-serif";
  drawTrackedText(ctx, `NORB STUDIO / ${String(index + 1).padStart(2, "0")}`, 48, 62, 2);
  drawTrackedText(ctx, "ARCHIVE", width - 48, 62, 2, "right");

  ctx.fillStyle = "rgba(8,9,14,.72)";
  ctx.fillRect(23, height - 142, width - 46, 119);
  ctx.fillStyle = palette.a;
  ctx.fillRect(48, height - 114, 30, 2);
  ctx.fillStyle = "#f4f1e8";
  const titleSize = Math.min(30, (width - 96) / (title.length * 0.62));
  ctx.font = `700 ${titleSize}px 'Space Grotesk', Arial, sans-serif`;
  ctx.fillText(title.toUpperCase(), 48, height - 72);
  ctx.fillStyle = "rgba(244,241,232,.56)";
  ctx.font = "600 12px 'Space Grotesk', Arial, sans-serif";
  drawTrackedText(ctx, "GENERATIVE STUDY — 3D / MOTION", 48, height - 47, 2);
  ctx.restore();
}

function drawGrain(ctx, width, height, random, count = 1700) {
  ctx.save();
  for (let index = 0; index < count; index += 1) {
    const alpha = 0.018 + random() * 0.07;
    ctx.fillStyle = random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    const size = random() > 0.92 ? 2.2 : 1;
    ctx.fillRect(random() * width, random() * height, size, size);
  }
  ctx.strokeStyle = "rgba(255,255,255,.025)";
  ctx.lineWidth = 1;
  for (let y = 0; y < height; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();
}

function compositionRings(ctx, width, height, palette, random) {
  const centerX = width * (0.38 + random() * 0.25);
  const centerY = height * 0.43;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (let index = 16; index > 0; index -= 1) {
    const radius = 28 + index * 23 + random() * 8;
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, radius, radius * (0.82 + index * 0.015), random() * 0.3, 0, Math.PI * 2);
    ctx.lineWidth = 3 + (index % 4) * 4;
    ctx.strokeStyle = [palette.a, palette.b, palette.c][index % 3];
    ctx.globalAlpha = 0.18 + (index % 5) * 0.09;
    ctx.stroke();
  }
  const gradient = ctx.createRadialGradient(centerX - 30, centerY - 40, 4, centerX, centerY, 170);
  gradient.addColorStop(0, "#fff");
  gradient.addColorStop(0.17, palette.b);
  gradient.addColorStop(0.65, palette.c);
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 165, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function compositionBlocks(ctx, width, height, palette, random) {
  const colors = [palette.a, palette.b, palette.c, "#f4f1e8"];
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  for (let index = 0; index < 9; index += 1) {
    const x = 65 + random() * (width - 260);
    const y = 100 + random() * (height - 320);
    const blockWidth = 85 + random() * 140;
    const blockHeight = 40 + random() * 140;
    const depth = 25 + random() * 38;
    const gradient = ctx.createLinearGradient(x, y, x + blockWidth, y + blockHeight);
    gradient.addColorStop(0, colors[index % colors.length]);
    gradient.addColorStop(1, "rgba(10,12,20,.55)");
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + blockWidth, y - depth * 0.35);
    ctx.lineTo(x + blockWidth, y + blockHeight - depth * 0.35);
    ctx.lineTo(x, y + blockHeight);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.4)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "rgba(0,0,0,.35)";
    ctx.beginPath();
    ctx.moveTo(x, y + blockHeight);
    ctx.lineTo(x + blockWidth, y + blockHeight - depth * 0.35);
    ctx.lineTo(x + blockWidth + depth, y + blockHeight - depth);
    ctx.lineTo(x + depth, y + blockHeight + depth * 0.25);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function compositionRibbons(ctx, width, height, palette, random) {
  const colors = [palette.a, palette.b, palette.c];
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (let index = 0; index < 12; index += 1) {
    const startY = 70 + index * 32 + random() * 25;
    const gradient = ctx.createLinearGradient(0, startY, width, startY + 180);
    gradient.addColorStop(0, colors[index % 3]);
    gradient.addColorStop(0.5, colors[(index + 1) % 3]);
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.beginPath();
    ctx.moveTo(-60, startY);
    ctx.bezierCurveTo(width * 0.25, startY - 170 + random() * 220, width * 0.6, startY + 180 - random() * 260, width + 60, startY + random() * 120);
    ctx.lineWidth = 10 + random() * 46;
    ctx.lineCap = "round";
    ctx.strokeStyle = gradient;
    ctx.globalAlpha = 0.24 + random() * 0.42;
    ctx.stroke();
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = "rgba(255,255,255,.35)";
  ctx.lineWidth = 1;
  for (let index = 0; index < 6; index += 1) {
    ctx.beginPath();
    ctx.moveTo(-60, 100 + index * 75);
    ctx.bezierCurveTo(width * 0.3, 20 + index * 85, width * 0.7, 300 + index * 50, width + 60, 90 + index * 74);
    ctx.stroke();
  }
  ctx.restore();
}

function compositionGridOrb(ctx, width, height, palette, random) {
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,.12)";
  ctx.lineWidth = 1;
  for (let x = 30; x < width - 20; x += 34) {
    ctx.beginPath();
    ctx.moveTo(x, 30);
    ctx.lineTo(x, height - 150);
    ctx.stroke();
  }
  for (let y = 30; y < height - 145; y += 34) {
    ctx.beginPath();
    ctx.moveTo(30, y);
    ctx.lineTo(width - 30, y);
    ctx.stroke();
  }
  const centerX = width * 0.52;
  const centerY = height * 0.42;
  const gradient = ctx.createRadialGradient(centerX - 50, centerY - 60, 10, centerX, centerY, 190);
  gradient.addColorStop(0, "#fff");
  gradient.addColorStop(0.2, palette.a);
  gradient.addColorStop(0.62, palette.c);
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 190, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
  ctx.lineWidth = 2;
  for (let index = 0; index < 8; index += 1) {
    ctx.strokeStyle = index % 2 ? palette.b : "rgba(255,255,255,.65)";
    ctx.globalAlpha = 0.5 + random() * 0.4;
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, 55 + index * 19, 180 - index * 12, index * 0.22, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function createArtTexture(index, anisotropy = 1) {
  const palette = works[index];
  const width = 384;
  const height = 525;
  const { canvas, ctx } = createCanvas(width, height);
  const random = seededRandom(104729 * (index + 1));

  const base = ctx.createLinearGradient(0, 0, width, height);
  base.addColorStop(0, palette.bg);
  base.addColorStop(0.55, "#080910");
  base.addColorStop(1, palette.c);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width * random(), height * random(), 0, width * 0.5, height * 0.45, width);
  glow.addColorStop(0, `${palette.a}66`);
  glow.addColorStop(0.6, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const compositions = [compositionRings, compositionBlocks, compositionRibbons, compositionGridOrb];
  compositions[index % compositions.length](ctx, width, height, palette, random);

  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.strokeStyle = palette.a;
  ctx.lineWidth = 1;
  for (let index2 = 0; index2 < 7; index2 += 1) {
    const y = 95 + index2 * 70;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y + (random() - 0.5) * 30);
    ctx.stroke();
  }
  ctx.restore();

  drawGrain(ctx, width, height, random, 600);
  addPosterFrame(ctx, width, height, palette, index, palette.title);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createFaceSurface(faceIndex, anisotropy = 1) {
  const size = 256;
  const designSize = 512;
  const { canvas, ctx } = createCanvas(size, size);
  const accent = faceAccents[faceIndex];
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;

  function draw(letter, sequenceIndex) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.scale(size / designSize, size / designSize);
    const base = ctx.createLinearGradient(0, 0, designSize, designSize);
    base.addColorStop(0, "#111525");
    base.addColorStop(0.55, "#090b13");
    base.addColorStop(1, "#17162a");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, designSize, designSize);

    const halo = ctx.createRadialGradient(256, 220, 10, 256, 256, 340);
    halo.addColorStop(0, `${accent}30`);
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, designSize, designSize);

    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,.075)";
    ctx.lineWidth = 1;
    for (let offset = -designSize; offset < designSize * 2; offset += 32) {
      ctx.beginPath();
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset + designSize, designSize);
      ctx.stroke();
    }
    ctx.strokeStyle = `${accent}bb`;
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, designSize - 48, designSize - 48);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,.6)";
    ctx.font = "600 16px 'Space Grotesk', Arial, sans-serif";
    drawTrackedText(ctx, `FACE 0${faceIndex + 1}`, 48, 68, 3);
    drawTrackedText(ctx, `${String(sequenceIndex + 1).padStart(2, "0")} / 10`, designSize - 48, 68, 3, "right");

    const letterGradient = ctx.createLinearGradient(140, 110, 390, 390);
    letterGradient.addColorStop(0, "#ffffff");
    letterGradient.addColorStop(0.55, accent);
    letterGradient.addColorStop(1, "#f4f1e8");
    ctx.fillStyle = letterGradient;
    ctx.font = "900 310px 'Archivo Black', 'Arial Black', Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(letter, 256, 250);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = accent;
    ctx.fillRect(48, 420, 416, 1);
    ctx.fillStyle = "rgba(244,241,232,.9)";
    ctx.font = "600 21px 'Space Grotesk', Arial, sans-serif";
    drawTrackedText(ctx, "NORB STUDIO", 48, 458, 7);
    ctx.restore();
    ctx.restore();
    texture.needsUpdate = true;
  }

  draw("N", faceIndex);
  return { texture, draw };
}
