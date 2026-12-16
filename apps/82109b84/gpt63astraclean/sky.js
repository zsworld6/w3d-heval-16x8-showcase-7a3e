import { MathUtils } from 'three';

export function drawSky(canvas) {
  const width = canvas.width = 2048;
  const height = canvas.height = 1280;
  const context = canvas.getContext('2d');
  const random = MathUtils.seededRandom;
  random(8201);
  const field = Float32Array.from({ length: 65536 }, () => random());
  const smooth = value => value * value * (3 - 2 * value);
  const mix = MathUtils.lerp;

  function noise(horizontal, vertical) {
    const column = Math.floor(horizontal);
    const row = Math.floor(vertical);
    const offset = column + row * 256;
    const blend = smooth(horizontal - column);
    return mix(
      mix(field[offset & 65535], field[(offset + 1) & 65535], blend),
      mix(field[(offset + 256) & 65535], field[(offset + 257) & 65535], blend),
      smooth(vertical - row)
    );
  }

  const clouds = context.createImageData(width, height);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const horizontal = column / width - 0.5;
      const vertical = row / height - 0.48;
      let haze = 0;
      let grain = 0.47;
      for (let scale = 4; scale < 2800; scale *= 2) {
        haze += grain * noise(horizontal * scale, vertical * scale * 0.7);
        grain *= 0.58;
      }
      const distance = vertical + horizontal * 0.5 + (haze - 0.53) * 0.34;
      const band = Math.exp(-Math.abs(distance) * 8);
      const glow = Math.exp(-12 * horizontal ** 2 - 22 * vertical ** 2);
      const dust = (0.13 + band) * haze ** 4 * 185 + glow * 19 + random() * 2;
      const index = (row * width + column) * 4;
      clouds.data[index] = 2 + dust * 0.51;
      clouds.data[index + 1] = 5 + dust * 0.93;
      clouds.data[index + 2] = 14 + dust * 1.77;
      clouds.data[index + 3] = 255;
    }
  }
  context.putImageData(clouds, 0, 0);

  for (let index = 0; index < 11700; index++) {
    const left = random() * width;
    const top = random() * height;
    const brightness = random() ** 6;
    const radius = 0.34 + brightness * 0.95;
    if (brightness > 0.965) {
      const flare = context.createRadialGradient(left, top, 0, left, top, 10);
      flare.addColorStop(0, '#cbe8ff');
      flare.addColorStop(0.2, '#71aeff69');
      flare.addColorStop(1, '#3678ff00');
      context.fillStyle = flare;
      context.fillRect(left - 10, top - 10, 20, 20);
    }
    context.fillStyle = `rgba(218,231,255,${0.27 + brightness * 0.73})`;
    context.beginPath();
    context.arc(left, top, radius, 0, Math.PI * 2);
    context.fill();
  }
}
