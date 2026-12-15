import { MeshBasicMaterial, TextureLoader } from 'three';

export function installCommon(Gvo) {
  Gvo.TextureLoader = new TextureLoader();
  Gvo.BlackBasicMaterial = new MeshBasicMaterial({ color: 0x000000 });
}

export default installCommon;
