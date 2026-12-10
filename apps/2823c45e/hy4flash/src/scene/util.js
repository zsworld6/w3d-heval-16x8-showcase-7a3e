import { Vector2 } from 'three';

export function mergeImages(imageSources, repeats) {
  return new Promise((resolve, reject) => {
    const images = [];
    let remaining = imageSources.length;

    const loadNext = (index) => {
      const image = new Image();
      image.onload = () => {
        images[index] = image;
        remaining -= 1;
        if (remaining === 0) {
          paint();
        }
      };
      image.onerror = () => reject(new Error(`Unable to load ${imageSources[index]}`));
      image.src = imageSources[index];
    };

    const paint = () => {
      const [first] = images;
      const totalWidth = images.reduce(
        (sum, image, index) => sum + image.width * repeats[index],
        0
      );
      const canvas = document.createElement('canvas');
      canvas.width = totalWidth;
      canvas.height = first.height;
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);

      let offset = 0;
      images.forEach((image, index) => {
        for (let repeat = 0; repeat < repeats[index]; repeat += 1) {
          context.drawImage(image, offset, 0, image.width, image.height);
          offset += image.width;
        }
      });
      resolve(canvas.toDataURL('image/png'));
    };

    imageSources.forEach((_, index) => loadNext(index));
  });
}

export function computeUV(geometry) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const offset = new Vector2(0 - min.x, 0 - min.y);
  const range = new Vector2(max.x - min.x, max.y - min.y);
  const uvAttribute = geometry.getAttribute('uv');
  const uvArray = uvAttribute.array;
  for (let index = 0; index < uvArray.length; index += 1) {
    uvArray[index] = index % 2
      ? uvArray[index] / range.y + offset.y
      : uvArray[index] / range.x + offset.x;
  }
  uvAttribute.needsUpdate = true;
  geometry.setAttribute('uv', uvAttribute);
}

export function loadFontFace() {
  if (!('FontFace' in window)) {
    return Promise.resolve(false);
  }

  const font = new FontFace('RoomHei3D', 'url(./public/fontFamily/simhei.ttf)');
  return font
    .load()
    .then((loaded) => {
      document.fonts.add(loaded);
      return true;
    })
    .catch(() => false);
}
