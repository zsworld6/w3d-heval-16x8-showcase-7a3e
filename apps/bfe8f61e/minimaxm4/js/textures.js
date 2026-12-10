import * as THREE from 'three';

const FONT = '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif';
const PALETTE = Object.freeze({
  paper: '#f6f2e9',
  cream: '#f1e9d8',
  sand: '#d9c3a0',
  terracotta: '#c9573f',
  ochre: '#e2a94b',
  teal: '#1f5f66',
  navy: '#1c2a48',
  blush: '#e8b8a2',
  sage: '#93a88f',
  charcoal: '#2b2b30',
});

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function colourTexture(canvas, anisotropy) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

function drawPlanks() {
  const size = 1024;
  const rows = 16;
  const rowHeight = size / rows;
  const plankLength = size / 2;
  const canvas = makeCanvas(size, size);
  const g = canvas.getContext('2d');
  const random = mulberry32(20261210);
  const base = [176, 140, 98];
  for (let row = 0; row < rows; row++) {
    const y = row * rowHeight;
    const offset = Math.floor(random() * plankLength);
    for (let x = -offset; x < size; x += plankLength) {
      const tone = 0.9 + random() * 0.18;
      const warmth = (random() - 0.5) * 12;
      const fill = `rgb(${Math.round(base[0] * tone + warmth)}, ${Math.round(base[1] * tone)}, ${Math.round(base[2] * tone - warmth)})`;
      const grain = [];
      for (let index = 0; index < 16; index++) {
        grain.push({
          x: random() * plankLength,
          y: 3 + random() * (rowHeight - 6),
          w: plankLength * (0.2 + random() * 0.8),
          h: 1 + random() * 1.6,
          a: 0.025 + random() * 0.05,
        });
      }
      for (const shift of x < 0 ? [0, size] : [0]) {
        g.save();
        g.translate(x + shift, y);
        g.fillStyle = fill;
        g.fillRect(0, 0, plankLength, rowHeight);
        for (const streak of grain) {
          g.fillStyle = `rgba(74, 48, 22, ${streak.a})`;
          g.fillRect(streak.x, streak.y, streak.w, streak.h);
        }
        g.fillStyle = 'rgba(58, 38, 18, 0.5)';
        g.fillRect(0, 0, 2, rowHeight);
        g.restore();
      }
    }
    g.fillStyle = 'rgba(58, 38, 18, 0.42)';
    g.fillRect(0, y, size, 2);
  }
  return canvas;
}

function drawGroundFade() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const g = canvas.getContext('2d');
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(0.34, '#ffffff');
  gradient.addColorStop(0.62, '#6e6e6e');
  gradient.addColorStop(0.86, '#161616');
  gradient.addColorStop(1, '#000000');
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  return canvas;
}

function addPaperGrain(g, width, height, random) {
  for (let index = 0; index < 900; index++) {
    const shade = random() > 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${0.015 + random() * 0.03})`;
    g.fillRect(random() * width, random() * height, 1 + random() * 2, 1 + random() * 2);
  }
}

const PAINTERS = {
  hills(g, w, h) {
    g.fillStyle = PALETTE.cream;
    g.fillRect(0, 0, w, h);
    g.fillStyle = PALETTE.ochre;
    g.beginPath();
    g.arc(w * 0.7, h * 0.38, h * 0.2, 0, Math.PI * 2);
    g.fill();
    const layers = [
      [PALETTE.blush, 0.62, 0.36, 0.72, 0.46],
      [PALETTE.teal, 0.82, 0.6, 0.92, 0.66],
      [PALETTE.navy, 0.97, 0.82, 1.04, 0.84],
    ];
    for (const [colour, start, first, second, end] of layers) {
      g.fillStyle = colour;
      g.beginPath();
      g.moveTo(0, h * start);
      g.bezierCurveTo(w * 0.28, h * first, w * 0.56, h * second, w, h * end);
      g.lineTo(w, h);
      g.lineTo(0, h);
      g.closePath();
      g.fill();
    }
  },
  fields(g, w, h) {
    g.fillStyle = PALETTE.paper;
    g.fillRect(0, 0, w, h);
    const bands = [
      [PALETTE.navy, 0.07, 0.3],
      [PALETTE.terracotta, 0.36, 0.26],
      [PALETTE.ochre, 0.65, 0.28],
    ];
    for (const [colour, top, height] of bands) {
      g.fillStyle = colour;
      g.fillRect(w * 0.1, h * top, w * 0.8, h * height);
    }
    g.fillStyle = PALETTE.cream;
    g.beginPath();
    g.arc(w * 0.62, h * 0.3, w * 0.2, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = PALETTE.charcoal;
    g.lineWidth = Math.max(2, w * 0.008);
    g.beginPath();
    g.moveTo(w * 0.1, h * 0.955);
    g.lineTo(w * 0.9, h * 0.955);
    g.stroke();
  },
  rings(g, w, h) {
    g.fillStyle = PALETTE.paper;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.84;
    const discs = [
      [0.3, 0.52, 0.34, PALETTE.terracotta],
      [0.52, 0.42, 0.29, PALETTE.ochre],
      [0.7, 0.6, 0.27, PALETTE.teal],
    ];
    for (const [x, y, r, colour] of discs) {
      g.fillStyle = colour;
      g.beginPath();
      g.arc(w * x, h * y, h * r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    g.strokeStyle = PALETTE.navy;
    g.lineWidth = Math.max(2, w * 0.007);
    g.beginPath();
    g.arc(w * 0.52, h * 0.5, h * 0.4, 0, Math.PI * 2);
    g.stroke();
  },
  stripes(g, w, h, random) {
    g.fillStyle = PALETTE.cream;
    g.fillRect(0, 0, w, h);
    const colours = [PALETTE.sage, PALETTE.sand, PALETTE.terracotta, PALETTE.paper, PALETTE.teal, PALETTE.blush];
    let x = w * 0.08;
    while (x < w * 0.92) {
      const width = w * (0.05 + random() * 0.09);
      g.fillStyle = colours[Math.floor(random() * colours.length)];
      g.fillRect(x, h * 0.08, Math.min(width, w * 0.92 - x), h * 0.84);
      x += width;
    }
    g.fillStyle = PALETTE.navy;
    g.beginPath();
    g.arc(w * 0.4, h * 0.36, w * 0.17, 0, Math.PI * 2);
    g.fill();
  },
  grid(g, w, h, random) {
    g.fillStyle = PALETTE.paper;
    g.fillRect(0, 0, w, h);
    const colours = [PALETTE.terracotta, PALETTE.ochre, PALETTE.teal, PALETTE.navy, PALETTE.blush, PALETTE.sage, PALETTE.sand];
    const columns = 4;
    const rows = 5;
    const cell = Math.min((w * 0.84) / columns, (h * 0.84) / rows);
    const left = (w - cell * columns) / 2;
    const top = (h - cell * rows) / 2;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const colour = colours[Math.floor(random() * colours.length)];
        const x = left + column * cell;
        const y = top + row * cell;
        g.fillStyle = colour;
        if (random() > 0.72) {
          g.beginPath();
          g.arc(x + cell / 2, y + cell / 2, cell * 0.4, 0, Math.PI * 2);
          g.fill();
        } else {
          g.fillRect(x + cell * 0.08, y + cell * 0.08, cell * 0.84, cell * 0.84);
        }
      }
    }
  },
};

function drawFramedArt(widthMetres, heightMetres, painter, seed, pixelsPerMetre) {
  const width = Math.round(widthMetres * pixelsPerMetre);
  const height = Math.round(heightMetres * pixelsPerMetre);
  const frame = Math.round(0.04 * pixelsPerMetre);
  const mat = Math.round(0.085 * pixelsPerMetre);
  const canvas = makeCanvas(width, height);
  const g = canvas.getContext('2d');
  const random = mulberry32(seed);
  g.fillStyle = '#3a2a20';
  g.fillRect(0, 0, width, height);
  g.fillStyle = '#4a372a';
  g.fillRect(frame * 0.35, frame * 0.35, width - frame * 0.7, height - frame * 0.7);
  g.fillStyle = PALETTE.paper;
  g.fillRect(frame, frame, width - frame * 2, height - frame * 2);
  g.strokeStyle = 'rgba(40, 30, 20, 0.28)';
  g.lineWidth = 2;
  g.strokeRect(frame + 1, frame + 1, width - frame * 2 - 2, height - frame * 2 - 2);
  const artWidth = width - (frame + mat) * 2;
  const artHeight = height - (frame + mat) * 2;
  g.save();
  g.beginPath();
  g.rect(frame + mat, frame + mat, artWidth, artHeight);
  g.clip();
  g.translate(frame + mat, frame + mat);
  PAINTERS[painter](g, artWidth, artHeight, random);
  addPaperGrain(g, artWidth, artHeight, random);
  g.restore();
  g.strokeStyle = 'rgba(40, 30, 20, 0.22)';
  g.lineWidth = 2;
  g.strokeRect(frame + mat, frame + mat, artWidth, artHeight);
  return canvas;
}

function drawPanel() {
  const width = 600;
  const height = 649;
  const canvas = makeCanvas(width, height);
  const g = canvas.getContext('2d');
  g.fillStyle = '#f4efe4';
  g.fillRect(0, 0, width, height);
  g.fillStyle = PALETTE.terracotta;
  g.fillRect(48, 50, 72, 7);
  g.fillStyle = PALETTE.charcoal;
  g.font = `600 22px ${FONT}`;
  if ('letterSpacing' in g) g.letterSpacing = '4px';
  g.fillText('EXHIBIT 01', 48, 98);
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.fillStyle = PALETTE.ochre;
  g.beginPath();
  g.arc(190, 268, 118, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = PALETTE.teal;
  g.beginPath();
  g.arc(392, 268, 118, -Math.PI / 2, Math.PI / 2);
  g.closePath();
  g.fill();
  g.strokeStyle = PALETTE.navy;
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(291, 150);
  g.lineTo(291, 386);
  g.stroke();
  g.fillStyle = PALETTE.terracotta;
  g.beginPath();
  g.arc(291, 268, 24, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = PALETTE.charcoal;
  g.font = `700 50px ${FONT}`;
  g.fillText('Plinth & Panel', 48, 480);
  g.fillStyle = '#6c6a65';
  g.font = `400 23px ${FONT}`;
  g.fillText('Mixed media on board', 48, 524);
  g.fillText('170 × 100 × 262 cm', 48, 558);
  g.fillStyle = 'rgba(43, 43, 48, 0.25)';
  g.fillRect(48, 584, width - 96, 2);
  g.fillStyle = PALETTE.charcoal;
  g.font = `600 17px ${FONT}`;
  g.fillText('GALLERY 01 · EAST ROOM', 48, 616);
  return canvas;
}

function drawBackdrop(canvas, centreX, centreY) {
  const size = canvas.width;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const radius = size * 0.78;
  const gradient = g.createRadialGradient(centreX, centreY, 0, centreX, centreY, radius);
  gradient.addColorStop(0, '#343a44');
  gradient.addColorStop(0.42, '#22262d');
  gradient.addColorStop(1, '#0c0d10');
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  const image = g.getImageData(0, 0, size, size);
  const random = mulberry32(7);
  for (let index = 0; index < image.data.length; index += 4) {
    const noise = (random() - 0.5) * 3;
    image.data[index] += noise;
    image.data[index + 1] += noise;
    image.data[index + 2] += noise;
  }
  g.putImageData(image, 0, 0);
}

export function createTextures(renderer) {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const plankCanvas = drawPlanks();
  const planks = colourTexture(plankCanvas, anisotropy);
  planks.wrapS = THREE.RepeatWrapping;
  planks.wrapT = THREE.RepeatWrapping;
  planks.repeat.set(2.6, 2.1);

  const benchWood = colourTexture(plankCanvas, anisotropy);
  benchWood.wrapS = THREE.RepeatWrapping;
  benchWood.wrapT = THREE.RepeatWrapping;
  benchWood.repeat.set(1.2, 0.33);

  const groundFade = new THREE.CanvasTexture(drawGroundFade());

  const backdropCanvas = makeCanvas(512, 512);
  drawBackdrop(backdropCanvas, 256, 256);
  const backdrop = new THREE.CanvasTexture(backdropCanvas);
  backdrop.colorSpace = THREE.SRGBColorSpace;

  return {
    planks,
    benchWood,
    groundFade,
    backdrop,
    panel: colourTexture(drawPanel(), anisotropy),
    art: {
      artBackLeft: colourTexture(drawFramedArt(1.7, 1.15, 'hills', 11, 520), anisotropy),
      artBackCenter: colourTexture(drawFramedArt(1.1, 1.5, 'fields', 23, 520), anisotropy),
      artBackRight: colourTexture(drawFramedArt(1.7, 1.15, 'rings', 37, 520), anisotropy),
      artSideLeft: colourTexture(drawFramedArt(1.0, 1.3, 'stripes', 41, 520), anisotropy),
      artSideRight: colourTexture(drawFramedArt(1.0, 1.3, 'grid', 53, 520), anisotropy),
    },
    paintBackdrop(centreX, centreY) {
      drawBackdrop(backdropCanvas, centreX, centreY);
      backdrop.needsUpdate = true;
    },
  };
}
