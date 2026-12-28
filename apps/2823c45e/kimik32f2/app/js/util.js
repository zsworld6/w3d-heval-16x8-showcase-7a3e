export function assetUrl(relativePath) {
  return new URL(relativePath, document.baseURI).href;
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (event) => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

let mergedTubeCanvasPromise = null;

export function loadMergedTubeCanvas(src1, src2, a = 1, b = 7) {
  if (!mergedTubeCanvasPromise) {
    mergedTubeCanvasPromise = (async () => {
      const [img1, img2] = await Promise.all([loadImage(src1), loadImage(src2)]);
      const canvas = document.createElement('canvas');
      canvas.width = img1.width * a + img2.width * b;
      canvas.height = img1.height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      let x = 0;
      for (let i = 0; i < a; i++) {
        ctx.drawImage(img1, x, 0, img1.width, img1.height);
        x += img1.width;
      }
      for (let i = 0; i < b; i++) {
        ctx.drawImage(img2, x, 0, img2.width, img2.height);
        x += img2.width;
      }
      return canvas;
    })();
  }
  return mergedTubeCanvasPromise;
}

export function computeUV(geometry) {
  geometry.computeBoundingBox();
  const { max, min } = geometry.boundingBox;
  const offsetX = -min.x;
  const offsetY = -min.y;
  const rangeX = max.x - min.x || 1;
  const rangeY = max.y - min.y || 1;
  const uvAttr = geometry.getAttribute('uv');
  if (!uvAttr) return;
  for (let i = 0; i < uvAttr.array.length; i += 2) {
    uvAttr.array[i] = (uvAttr.array[i] + offsetX) / rangeX;
    uvAttr.array[i + 1] = (uvAttr.array[i + 1] + offsetY) / rangeY;
  }
  uvAttr.needsUpdate = true;
}
