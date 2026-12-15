import { RepeatWrapping } from 'three';

export function publicUrl(path) {
  const value = String(path);
  if (/^(?:data:|blob:|https?:)/i.test(value)) return value;
  const normalized = value.replace(/^\.?\//, '');
  return new URL(`./public/${normalized}`, document.baseURI).href;
}

export function initConfig(object, conf) {
  if (!object || !conf) return;

  const { position, rotation, scale, repeat } = conf;

  if (position) {
    if (typeof position.x !== 'undefined') object.position.x = position.x;
    if (typeof position.y !== 'undefined') object.position.y = position.y;
    if (typeof position.z !== 'undefined') object.position.z = position.z;
  }

  if (rotation) {
    if (typeof rotation.x !== 'undefined') object.rotation.x = rotation.x;
    if (typeof rotation.y !== 'undefined') object.rotation.y = rotation.y;
    if (typeof rotation.z !== 'undefined') object.rotation.z = rotation.z;
  }

  if (scale) {
    if (typeof scale.x !== 'undefined') object.scale.x = scale.x;
    if (typeof scale.y !== 'undefined') object.scale.y = scale.y;
    if (typeof scale.z !== 'undefined') object.scale.z = scale.z;
  }

  if (repeat) {
    if (typeof repeat.x !== 'undefined') {
      object.wrapS = RepeatWrapping;
      object.repeat.x = repeat.x;
    }
    if (typeof repeat.y !== 'undefined') {
      object.wrapT = RepeatWrapping;
      object.repeat.y = repeat.y;
    }
  }
}

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    image.src = url;
  });
}

export async function mergeImages(imageSrc1, imageSrc2, count1, count2) {
  const [image1, image2] = await Promise.all([loadImage(imageSrc1), loadImage(imageSrc2)]);
  const canvas = document.createElement('canvas');
  canvas.width = image1.width * count1 + image2.width * count2;
  canvas.height = Math.max(image1.height, image2.height);

  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);

  let x = 0;
  for (let i = 0; i < count1; i += 1) {
    context.drawImage(image1, x, 0, image1.width, image1.height);
    x += image1.width;
  }
  for (let i = 0; i < count2; i += 1) {
    context.drawImage(image2, x, 0, image2.width, image2.height);
    x += image2.width;
  }

  return canvas;
}

export function computeUV(geometry) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const rangeX = max.x - min.x || 1;
  const rangeY = max.y - min.y || 1;
  const offsetX = -min.x;
  const offsetY = -min.y;
  const uv = geometry.getAttribute('uv');

  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, uv.getX(i) / rangeX + offsetX, uv.getY(i) / rangeY + offsetY);
  }
  uv.needsUpdate = true;
}
