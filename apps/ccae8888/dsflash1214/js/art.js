const W = 640;
const H = 816;
const TAU = Math.PI * 2;

function rgba(hex, alpha) {
  const value = parseInt(hex.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function rng(seed) {
  let state = (seed * 1337 + 911) >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function circle(ctx, x, y, radius, fill) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
}

function ellipse(ctx, x, y, rx, ry, rotation, fill) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rotation, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
}

function star(ctx, cx, cy, outer, inner, points, color, rotation = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = rotation + (i * Math.PI) / points;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function radial(ctx, cx, cy, r0, r1, stops) {
  const gradient = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
  stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
  return gradient;
}

function linear(ctx, x0, y0, x1, y1, stops) {
  const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
  return gradient;
}

function blob(ctx, cx, cy, radius, fill, random, stretch = 1, rotation = 0) {
  const count = 7;
  const points = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * TAU;
    const localRadius = radius * (0.8 + random() * 0.35);
    points.push({
      x: Math.cos(angle) * localRadius * stretch,
      y: Math.sin(angle) * localRadius,
    });
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.beginPath();
  const last = points[count - 1];
  const first = points[0];
  ctx.moveTo((last.x + first.x) / 2, (last.y + first.y) / 2);
  for (let i = 0; i < count; i += 1) {
    const point = points[i];
    const next = points[(i + 1) % count];
    ctx.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function leaf(ctx, x, y, angle, length, width, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(length * 0.22, -width, length * 0.72, -width * 0.9, length, 0);
  ctx.bezierCurveTo(length * 0.72, width * 0.9, length * 0.22, width, 0, 0);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function grain(ctx, seed, amount = 4800, alpha = 0.06) {
  const random = rng(seed + 90);
  for (let i = 0; i < amount; i += 1) {
    const x = random() * W;
    const y = random() * H;
    const tone = random() > 0.5 ? '255, 255, 255' : '0, 0, 0';
    ctx.fillStyle = `rgba(${tone}, ${(alpha * random()).toFixed(3)})`;
    ctx.fillRect(x, y, random() > 0.8 ? 1.6 : 1, random() > 0.8 ? 1.6 : 1);
  }
}

function drawAura(ctx, project, random) {
  const [lime, coral, blue, cream] = project.palette;
  ctx.fillStyle = radial(ctx, 430, 230, 20, 430, [
    [0, rgba(cream, 0.9)],
    [0.45, rgba(blue, 0.16)],
    [1, rgba(blue, 0)],
  ]);
  ctx.fillRect(0, 0, W, H);

  blob(ctx, 122, 518, 188, lime, random, 1.15, 0.35);
  blob(ctx, 528, 464, 152, blue, random, 1.08, -0.4);
  blob(ctx, 190, 208, 78, coral, random, 1.05, 0.2);

  ctx.save();
  ctx.translate(330, 350);
  for (let i = 0; i < 9; i += 1) {
    const angle = (i / 9) * TAU;
    ctx.save();
    ctx.rotate(angle);
    ellipse(ctx, 150, 0, 156, 48, 0, rgba(coral, 0.95));
    ctx.restore();
  }
  for (let i = 0; i < 9; i += 1) {
    const angle = (i / 9) * TAU + Math.PI / 9;
    ctx.save();
    ctx.rotate(angle);
    ellipse(ctx, 96, 0, 98, 28, 0, rgba(lime, 0.98));
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, TAU);
  ctx.fillStyle = radial(ctx, -28, -32, 4, 118, [
    [0, '#ffffff'],
    [0.24, cream],
    [0.64, blue],
    [1, '#12164f'],
  ]);
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(330, 350, 238, 0, TAU);
  ctx.strokeStyle = rgba(project.fg, 0.25);
  ctx.lineWidth = 2;
  ctx.stroke();

  for (let i = 0; i < 8; i += 1) {
    const angle = i * 0.78 + 0.2;
    const radius = 270 + (i % 2) * 24;
    star(ctx, 330 + Math.cos(angle) * radius, 350 + Math.sin(angle) * radius, i % 3 === 0 ? 12 : 7, 3, 4, i % 2 ? cream : lime);
  }
}

function drawLiquid(ctx, project, random) {
  const [blue, coral, lime, ink] = project.palette;
  circle(ctx, 480, 208, 108, coral);
  circle(ctx, 444, 180, 96, project.bg);
  circle(ctx, 500, 252, 26, lime);

  ctx.save();
  for (let i = 0; i < 14; i += 1) {
    for (let j = 0; j < 9; j += 1) {
      circle(ctx, 66 + i * 19, 124 + j * 19, 2.4, rgba(ink, 0.2 + (i + j) * 0.015));
    }
  }
  ctx.restore();

  const waves = [
    { y: 300, amp: 72, thick: 74, color: blue },
    { y: 390, amp: -56, thick: 56, color: coral },
    { y: 486, amp: 66, thick: 46, color: ink },
    { y: 574, amp: -44, thick: 34, color: lime },
  ];

  waves.forEach((wave, index) => {
    ctx.beginPath();
    ctx.moveTo(-30, wave.y);
    ctx.bezierCurveTo(110, wave.y - wave.amp, 220, wave.y + wave.amp, 346, wave.y - 8);
    ctx.bezierCurveTo(450, wave.y - 72, 560, wave.y + 60, 680, wave.y - 18);
    ctx.lineTo(680, wave.y - 18 + wave.thick);
    ctx.bezierCurveTo(560, wave.y + 60 + wave.thick, 450, wave.y - 72 + wave.thick, 346, wave.y - 8 + wave.thick);
    ctx.bezierCurveTo(220, wave.y + wave.amp + wave.thick, 110, wave.y - wave.amp + wave.thick, -30, wave.y + wave.thick);
    ctx.closePath();
    ctx.fillStyle = wave.color;
    ctx.fill();
    if (index === 0) {
      ctx.strokeStyle = rgba(project.bg, 0.55);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });

  ctx.beginPath();
  ctx.arc(350, 376, 158, -1.3, 1.05);
  ctx.strokeStyle = rgba(blue, 0.42);
  ctx.lineWidth = 2;
  ctx.stroke();

  for (let i = 0; i < 5; i += 1) {
    star(ctx, 86 + i * 44, 628 - (i % 2) * 20, 7, 2, 4, i % 2 ? blue : coral);
  }
}

function drawOrbit(ctx, project, random) {
  const [lime, lilac, coral, white] = project.palette;
  ctx.fillStyle = radial(ctx, 320, 360, 20, 330, [
    [0, rgba('#3d57ff', 0.48)],
    [0.58, rgba('#3d57ff', 0.1)],
    [1, rgba('#3d57ff', 0)],
  ]);
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 90; i += 1) {
    const x = random() * W;
    const y = 80 + random() * 590;
    const radius = random() > 0.88 ? 2.4 : 1.1;
    circle(ctx, x, y, radius, rgba(white, 0.25 + random() * 0.65));
  }

  ctx.save();
  ctx.translate(320, 372);
  const rotations = [-0.58, -0.3, 0.02, 0.3, 0.64, 0.96];
  const colors = [lilac, lime, coral, white, lilac, lime];
  rotations.forEach((rotation, i) => {
    ctx.beginPath();
    ctx.ellipse(0, 0, 264 - i * 34, (264 - i * 34) * (0.3 + i * 0.055), rotation, 0, TAU);
    ctx.strokeStyle = rgba(colors[i], 0.28 + i * 0.09);
    ctx.lineWidth = i === 1 || i === 4 ? 3.2 : 1.4;
    ctx.stroke();
  });
  ctx.restore();

  circle(ctx, 320, 372, 66, radial(ctx, 294, 344, 2, 88, [
    [0, '#f1ffbd'],
    [0.28, lime],
    [0.8, '#588719'],
    [1, '#172d07'],
  ]));
  circle(ctx, 370, 402, 65, rgba('#101017', 0.72));

  circle(ctx, 476, 340, 20, coral);
  circle(ctx, 180, 454, 13, lilac);
  circle(ctx, 412, 220, 9, white);
  circle(ctx, 214, 248, 5, lime);

  for (let i = 0; i < 5; i += 1) {
    star(ctx, 110 + i * 105, 150 + (i % 2) * 38, 8, 2.5, 4, rgba(white, 0.8));
  }
}

function drawSoft(ctx, project, random) {
  const [lilac, cream, blue, lime] = project.palette;
  ctx.fillStyle = linear(ctx, 0, 90, W, 690, [
    [0, rgba('#ffffff', 0.28)],
    [0.55, rgba(project.bg, 0)],
    [1, rgba(blue, 0.16)],
  ]);
  ctx.fillRect(0, 0, W, H);

  ctx.beginPath();
  ctx.arc(330, 388, 246, -0.92, 0.78);
  ctx.strokeStyle = blue;
  ctx.lineWidth = 34;
  ctx.stroke();

  circle(ctx, 458, 226, 112, radial(ctx, 420, 184, 6, 132, [
    [0, '#ffffff'],
    [0.55, cream],
    [1, '#b9a7ff'],
  ]));
  circle(ctx, 458, 226, 112, rgba(blue, 0.04));

  ctx.save();
  ctx.translate(262, 344);
  ctx.rotate(-0.42);
  roundRect(ctx, -192, -80, 384, 160, 80);
  ctx.fillStyle = lilac;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-40, -42, 108, 20, 0, 0, TAU);
  ctx.fillStyle = rgba('#ffffff', 0.28);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(378, 532);
  ctx.rotate(0.3);
  roundRect(ctx, -102, -38, 204, 76, 38);
  ctx.fillStyle = cream;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-18, -19, 58, 10, 0, 0, TAU);
  ctx.fillStyle = rgba('#ffffff', 0.55);
  ctx.fill();
  ctx.restore();

  circle(ctx, 140, 556, 42, lime);
  circle(ctx, 482, 592, 32, blue);

  ctx.save();
  for (let i = 0; i < 7; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      roundRect(ctx, 58 + i * 18, 146 + j * 18, 11, 11, 3);
      ctx.fillStyle = (i + j) % 2 === 0 ? rgba(project.fg, 0.72) : rgba(project.fg, 0.16);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawSolar(ctx, project, random) {
  const [yellow, maroon, orange, pale] = project.palette;
  ctx.fillStyle = radial(ctx, 320, 334, 20, 380, [
    [0, rgba(pale, 0.95)],
    [0.32, rgba(yellow, 0.95)],
    [0.58, rgba(orange, 0.55)],
    [1, rgba(project.bg, 0)],
  ]);
  ctx.fillRect(0, 0, W, H);

  circle(ctx, 320, 334, 242, radial(ctx, 264, 266, 8, 290, [
    [0, '#fff8cc'],
    [0.37, yellow],
    [0.72, orange],
    [1, maroon],
  ]));

  ctx.save();
  ctx.beginPath();
  ctx.arc(320, 334, 242, 0, TAU);
  ctx.clip();
  const bands = [
    [256, 218, 16],
    [300, 310, 22],
    [352, 190, 12],
    [394, 390, 28],
    [448, 252, 18],
    [492, 330, 10],
    [534, 214, 16],
  ];
  bands.forEach(([y, width, height], index) => {
    const x = 320 - width / 2 + (index % 2 === 0 ? 12 : -16);
    roundRect(ctx, x, y, width, height, height / 2);
    ctx.fillStyle = rgba(maroon, 0.9);
    ctx.fill();
  });
  ctx.restore();

  ctx.beginPath();
  ctx.arc(320, 334, 278, 0, TAU);
  ctx.strokeStyle = rgba(pale, 0.55);
  ctx.lineWidth = 2;
  ctx.setLineDash([2, 11]);
  ctx.stroke();
  ctx.setLineDash([]);

  for (let i = 0; i < 13; i += 1) {
    const angle = (i / 13) * TAU;
    const radius = 286 + (i % 2) * 14;
    star(ctx, 320 + Math.cos(angle) * radius, 334 + Math.sin(angle) * radius, i % 3 === 0 ? 9 : 5, 2, 4, pale);
  }

  ctx.beginPath();
  ctx.ellipse(320, 334, 285, 74, -0.22, 0, TAU);
  ctx.strokeStyle = rgba(pale, 0.45);
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawMonolith(ctx, project, random) {
  const [red, blue, lime, ink] = project.palette;
  ctx.fillStyle = linear(ctx, 0, 90, W, 690, [
    [0, rgba('#ffffff', 0.35)],
    [1, rgba('#d5cfc2', 0.25)],
  ]);
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(392, 394);
  ctx.rotate(-0.17);
  ctx.fillStyle = rgba(blue, 0.9);
  ctx.fillRect(-122, -262, 244, 524);
  ctx.restore();

  circle(ctx, 438, 238, 112, red);

  ctx.beginPath();
  ctx.moveTo(136, 646);
  ctx.lineTo(136, 300);
  ctx.arc(238, 300, 102, Math.PI, 0, false);
  ctx.lineTo(340, 646);
  ctx.closePath();
  ctx.moveTo(190, 624);
  ctx.lineTo(190, 300);
  ctx.arc(238, 300, 48, Math.PI, 0, false);
  ctx.lineTo(286, 624);
  ctx.closePath();
  ctx.fillStyle = ink;
  ctx.fill('evenodd');

  for (let i = 0; i < 7; i += 1) {
    ctx.beginPath();
    ctx.moveTo(404 + i * 14, 574);
    ctx.lineTo(404 + i * 14, 632);
    ctx.strokeStyle = rgba(ink, 0.35 + i * 0.08);
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  ctx.fillStyle = lime;
  ctx.fillRect(472, 542, 60, 60);
  circle(ctx, 502, 572, 12, ink);

  ctx.beginPath();
  ctx.moveTo(76, 646);
  ctx.lineTo(566, 646);
  ctx.strokeStyle = rgba(ink, 0.75);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(96, 662);
  ctx.lineTo(546, 662);
  ctx.strokeStyle = rgba(ink, 0.2);
  ctx.lineWidth = 1;
  ctx.stroke();

  for (let i = 0; i < 12; i += 1) {
    circle(ctx, 78 + (i % 6) * 18, 176 + Math.floor(i / 6) * 18, 3, i % 4 === 0 ? red : rgba(ink, 0.6));
  }
}

function drawCloud(ctx, project, random) {
  const [cream, blue, lime, white] = project.palette;
  for (let i = 0; i < 11; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * 64, 98);
    ctx.lineTo(i * 64, 690);
    ctx.strokeStyle = rgba(blue, 0.17);
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  for (let j = 0; j < 10; j += 1) {
    ctx.beginPath();
    ctx.moveTo(0, 104 + j * 64);
    ctx.lineTo(W, 104 + j * 64);
    ctx.strokeStyle = rgba(blue, 0.17);
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  circle(ctx, 520, 196, 106, blue);
  circle(ctx, 520, 196, 74, rgba(white, 0.16));

  const puffs = [
    [236, 392, 102],
    [304, 328, 124],
    [396, 368, 106],
    [452, 426, 78],
    [330, 436, 122],
    [218, 462, 76],
    [112, 492, 58],
  ];
  puffs.forEach(([x, y, r]) => circle(ctx, x + 12, y + 18, r, rgba(blue, 0.16)));
  puffs.forEach(([x, y, r], index) => {
    const gradient = radial(ctx, x - r * 0.25, y - r * 0.35, r * 0.08, r * 1.05, [
      [0, '#ffffff'],
      [0.55, cream],
      [1, index % 2 ? '#d9e7ff' : '#c8dbff'],
    ]);
    circle(ctx, x, y, r, gradient);
  });

  ctx.beginPath();
  ctx.moveTo(84, 574);
  ctx.bezierCurveTo(188, 530, 302, 610, 390, 568);
  ctx.bezierCurveTo(464, 532, 538, 552, 590, 520);
  ctx.strokeStyle = rgba(blue, 0.85);
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 9]);
  ctx.stroke();
  ctx.setLineDash([]);

  circle(ctx, 524, 506, 28, lime);
  circle(ctx, 524, 506, 11, blue);

  ctx.strokeStyle = rgba(blue, 0.7);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(90, 148);
  ctx.lineTo(146, 148);
  ctx.moveTo(118, 120);
  ctx.lineTo(118, 176);
  ctx.stroke();
}

function drawGarden(ctx, project, random) {
  const [lime, magenta, green, cream] = project.palette;
  ctx.fillStyle = radial(ctx, 320, 360, 10, 340, [
    [0, '#244c35'],
    [0.55, '#122f22'],
    [1, project.bg],
  ]);
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 14; i += 1) {
    const angle = (i / 14) * TAU + 0.12;
    leaf(ctx, 320, 362, angle, 236 + (i % 3) * 22, 50, i % 3 === 0 ? rgba(green, 0.6) : rgba('#1d5035', 0.95));
  }
  for (let i = 0; i < 11; i += 1) {
    const angle = (i / 11) * TAU - 0.18;
    leaf(ctx, 320, 362, angle, 188 + (i % 2) * 28, 38, i % 3 === 0 ? magenta : i % 2 === 0 ? lime : green);
  }
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * TAU + 0.35;
    leaf(ctx, 320, 362, angle, 118, 24, i % 2 === 0 ? cream : lime);
  }

  circle(ctx, 320, 362, 64, '#0c2017');
  ctx.beginPath();
  ctx.arc(320, 362, 64, 0, TAU);
  ctx.strokeStyle = lime;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(320, 362, 40, 0, TAU);
  ctx.strokeStyle = rgba(magenta, 0.75);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  circle(ctx, 320, 362, 15, lime);

  for (let i = 0; i < 38; i += 1) {
    const x = random() * W;
    const y = 96 + random() * 580;
    circle(ctx, x, y, 1 + random() * 2.1, rgba(cream, 0.28 + random() * 0.55));
  }

  for (let i = 0; i < 5; i += 1) {
    const x = 86 + i * 112;
    const y = 150 + (i % 2) * 46;
    star(ctx, x, y, 11, 3, 4, i % 2 ? magenta : lime);
  }
}

function drawType(ctx, project, random) {
  const [lime, coral, ink, cream] = project.palette;
  ctx.fillStyle = linear(ctx, 0, 80, W, 700, [
    [0, '#3d59ff'],
    [0.62, project.bg],
    [1, '#1e34cf'],
  ]);
  ctx.fillRect(0, 0, W, H);

  circle(ctx, 486, 252, 122, coral);
  circle(ctx, 486, 252, 78, rgba(cream, 0.16));

  ctx.save();
  ctx.translate(232, 432);
  ctx.rotate(-0.08);
  ctx.font = '800 460px "Syne", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = cream;
  ctx.fillText('N', 0, 0);
  ctx.restore();

  ctx.save();
  ctx.translate(500, 374);
  ctx.rotate(0.1);
  ctx.font = '800 330px "Syne", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = lime;
  ctx.lineWidth = 11;
  ctx.strokeText('O', 0, 0);
  ctx.restore();

  for (let i = 0; i < 7; i += 1) {
    for (let j = 0; j < 4; j += 1) {
      circle(ctx, 86 + i * 17, 150 + j * 17, 4.2, rgba(cream, 0.25 + i * 0.06));
    }
  }

  ctx.save();
  ctx.translate(320, 496);
  ctx.rotate(-0.16);
  ctx.fillStyle = ink;
  ctx.fillRect(-430, -36, 860, 72);
  ctx.beginPath();
  ctx.rect(-430, -36, 860, 72);
  ctx.clip();
  ctx.font = '500 19px "DM Mono", monospace';
  ctx.fillStyle = lime;
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 6; i += 1) {
    ctx.fillText('NORB STUDIO  ✳  KINETIC TYPE  ✳', -400 + i * 280, 0);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(122, 574, 58, 0, TAU);
  ctx.strokeStyle = lime;
  ctx.lineWidth = 3;
  ctx.stroke();
  star(ctx, 122, 574, 30, 9, 8, lime);

  for (let i = 0; i < 5; i += 1) {
    star(ctx, 552 + (i % 2) * 24, 548 + i * 29, 8, 2, 4, i % 2 ? coral : cream);
  }
}

const ART_RENDERERS = {
  aura: drawAura,
  liquid: drawLiquid,
  orbit: drawOrbit,
  soft: drawSoft,
  solar: drawSolar,
  monolith: drawMonolith,
  cloud: drawCloud,
  garden: drawGarden,
  type: drawType,
};

function fitText(ctx, text, maxWidth, startSize, weight, family) {
  let size = startSize;
  do {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  } while (size > 18);
  return size;
}

function drawChrome(ctx, project, index) {
  const { bg, fg, accent, year } = project;

  const topScrim = ctx.createLinearGradient(0, 0, 0, 112);
  topScrim.addColorStop(0, rgba(bg, 0.98));
  topScrim.addColorStop(0.64, rgba(bg, 0.78));
  topScrim.addColorStop(1, rgba(bg, 0));
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, 112);

  ctx.fillStyle = fg;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '500 15px "DM Mono", monospace';
  ctx.fillText('NORB STUDIO®', 36, 50);
  ctx.textAlign = 'right';
  ctx.fillText(`N°0${index + 1} / ${year}`, W - 36, 50);

  ctx.strokeStyle = rgba(fg, 0.28);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(36, 72);
  ctx.lineTo(W - 36, 72);
  ctx.stroke();

  ctx.fillStyle = bg;
  ctx.fillRect(0, 690, W, H - 690);
  ctx.strokeStyle = rgba(fg, 0.32);
  ctx.beginPath();
  ctx.moveTo(36, 690);
  ctx.lineTo(W - 36, 690);
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const title = project.title.toUpperCase();
  fitText(ctx, title, 500, 48, 700, '"Syne", "Arial Black", sans-serif');
  ctx.fillText(title, 36, 756);

  ctx.font = '500 13px "DM Mono", monospace';
  ctx.fillStyle = rgba(fg, 0.66);
  ctx.fillText(`${project.category.toUpperCase()} — ${year}`, 36, 786);

  circle(ctx, 584, 752, 22, accent);
  ctx.fillStyle = fg;
  ctx.font = '700 20px "DM Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('↗', 584, 759);

  ctx.fillStyle = accent;
  ctx.fillRect(0, H - 8, W, 8);
}

export function drawProjectArt(canvas, project, index) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = project.bg;
  ctx.fillRect(0, 0, W, H);

  const random = rng(index + 3);
  const renderer = ART_RENDERERS[project.art] || drawAura;
  renderer(ctx, project, random);
  drawChrome(ctx, project, index);
  grain(ctx, index + 1, 4200, 0.055);
}

export function createProjectCanvas(project, index) {
  const canvas = document.createElement('canvas');
  drawProjectArt(canvas, project, index);
  return canvas;
}

export function drawRoundRectPath(ctx, x, y, w, h, r) {
  roundRect(ctx, x, y, w, h, r);
}

export function makeRoundedPlaneGeometry(THREE, width, height, radius, segments = 8) {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;

  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.absarc(x + width - radius, y + radius, radius, -Math.PI / 2, 0, false);
  shape.lineTo(x + width, y + height - radius);
  shape.absarc(x + width - radius, y + height - radius, radius, 0, Math.PI / 2, false);
  shape.lineTo(x + radius, y + height);
  shape.absarc(x + radius, y + height - radius, radius, Math.PI / 2, Math.PI, false);
  shape.lineTo(x, y + radius);
  shape.absarc(x + radius, y + radius, radius, Math.PI, Math.PI * 1.5, false);
  shape.closePath();

  const geometry = new THREE.ShapeGeometry(shape, segments);
  const position = geometry.attributes.position;
  const uvs = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i += 1) {
    uvs[i * 2] = (position.getX(i) - x) / width;
    uvs[i * 2 + 1] = (position.getY(i) - y) / height;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geometry;
}
