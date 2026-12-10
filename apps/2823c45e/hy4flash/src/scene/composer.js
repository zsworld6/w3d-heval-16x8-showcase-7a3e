import { ShaderMaterial, SpriteMaterial, Vector2 } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

export function createComposer(gvo, blackMaterial) {
  const width = Math.max(gvo.el.clientWidth, 1);
  const height = Math.max(gvo.el.clientHeight, 1);
  const pixelRatio = gvo.renderer.getPixelRatio();

  const bloomComposer = new EffectComposer(gvo.renderer);
  bloomComposer.renderToScreen = false;
  bloomComposer.addPass(new RenderPass(gvo.scene, gvo.camera));

  const bloomPass = new UnrealBloomPass(new Vector2(width, height), 1.5, 0.4, 0.85);
  bloomPass.threshold = 0.2;
  bloomPass.strength = 0.5;
  bloomPass.radius = 0;
  bloomComposer.addPass(bloomPass);

  const finalComposer = new EffectComposer(gvo.renderer);
  finalComposer.renderTarget1.stencilBuffer = true;
  finalComposer.renderTarget2.stencilBuffer = true;
  finalComposer.addPass(new RenderPass(gvo.scene, gvo.camera));

  const normalPass = new RenderPass(gvo.normalScene, gvo.camera);
  normalPass.clear = false;
  finalComposer.addPass(normalPass);

  const mixMaterial = new ShaderMaterial({
    uniforms: {
      baseTexture: { value: null },
      bloomTexture: { value: bloomComposer.renderTarget2.texture },
    },
    vertexShader: document.getElementById('vertexshader').textContent.trim(),
    fragmentShader: document.getElementById('fragmentshader').textContent.trim(),
    defines: {},
  });
  const mixPass = new ShaderPass(mixMaterial, 'baseTexture');
  mixPass.needsSwap = true;
  finalComposer.addPass(mixPass);
  finalComposer.addPass(new OutputPass());

  const fxaaPass = new ShaderPass(FXAAShader);
  finalComposer.addPass(fxaaPass);

  function resize(nextWidth, nextHeight) {
    bloomComposer.setSize(nextWidth, nextHeight);
    finalComposer.setSize(nextWidth, nextHeight);
    const ratio = gvo.renderer.getPixelRatio();
    fxaaPass.material.uniforms.resolution.value.x = 1 / (nextWidth * ratio);
    fxaaPass.material.uniforms.resolution.value.y = 1 / (nextHeight * ratio);
  }

  resize(width, height);
  fxaaPass.material.uniforms.resolution.value.x = 1 / (width * pixelRatio);
  fxaaPass.material.uniforms.resolution.value.y = 1 / (height * pixelRatio);

  return {
    bloomComposer,
    finalComposer,
    resize,
    darkenNonBloomed: (bloomLayer, materials) => (object) => {
      if ((object.isMesh || object.isSprite) && !bloomLayer.test(object.layers)) {
        materials[object.uuid] = object.material;
        object.material = object.isSprite
          ? new SpriteMaterial({ color: '#000' })
          : blackMaterial;
      }
    },
    restoreMaterial: (materials) => (object) => {
      if (materials[object.uuid]) {
        object.material = materials[object.uuid];
        delete materials[object.uuid];
      }
    },
  };
}
