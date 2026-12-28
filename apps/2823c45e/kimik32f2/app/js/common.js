import { MeshBasicMaterial, LineBasicMaterial, TextureLoader, Color } from 'three';

export default (Gvo) => {
  Gvo.BlackBasicMaterial = new MeshBasicMaterial({ color: new Color('black') });
  Gvo.BlackLineMaterial = new LineBasicMaterial({ color: new Color('black') });
  Gvo.TextureLoader = new TextureLoader();
};
