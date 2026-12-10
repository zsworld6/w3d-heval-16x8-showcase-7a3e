import { Vector2, ShaderMaterial, SpriteMaterial } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { MaskPass, ClearMaskPass } from 'three/addons/postprocessing/MaskPass.js';

export function createComposer(gvo) {
  const renderPass = new RenderPass(gvo.scene, gvo.camera);
  const renderNormalPass = new RenderPass(gvo.normalScene, gvo.camera);

  const bloomComposer = new EffectComposer(gvo.renderer);
  bloomComposer.renderToScreen = false;
  const bloomPass = new UnrealBloomPass(
    new Vector2(window.innerWidth, window.innerHeight),
    1.5,
    0.4,
    0.85
  );
  bloomPass.threshold = 0.2;
  bloomPass.strength = 0.5;
  bloomPass.radius = 0;
  bloomComposer.addPass(renderPass);
  bloomComposer.addPass(bloomPass);

  const finalComposer = new EffectComposer(gvo.renderer);
  finalComposer.renderTarget1.stencilBuffer = true;
  finalComposer.renderTarget2.stencilBuffer = true;
  renderPass.clear = false;
  renderNormalPass.clear = false;
  finalComposer.addPass(renderPass);
  finalComposer.addPass(renderNormalPass);

  const clearMaskPass = new ClearMaskPass();
  const maskPass1 = new MaskPass(gvo.scene, gvo.camera);
  const shaderMaterial = new ShaderMaterial({
    uniforms: {
      baseTexture: { value: null },
      bloomTexture: { value: bloomComposer.renderTarget2.texture },
    },
    vertexShader: document.getElementById('vertexshader').textContent,
    fragmentShader: document.getElementById('fragmentshader').textContent,
    defines: {},
  });
  const shaderPass = new ShaderPass(shaderMaterial, 'baseTexture');
  shaderPass.needsSwap = true;

  const fxaaPass = new ShaderPass(FXAAShader);
  finalComposer.addPass(maskPass1);
  finalComposer.addPass(shaderPass);
  finalComposer.addPass(fxaaPass);
  finalComposer.addPass(clearMaskPass);

  const maskPass2 = new MaskPass(gvo.normalScene, gvo.camera);
  finalComposer.addPass(maskPass2);
  finalComposer.addPass(clearMaskPass);
  finalComposer.addPass(new OutputPass());

  function setSize(width, height) {
    bloomComposer.setSize(width, height);
    finalComposer.setSize(width, height);
    const pixelRatio = gvo.renderer.getPixelRatio();
    fxaaPass.material.uniforms.resolution.value.set(
      1 / (width * pixelRatio),
      1 / (height * pixelRatio)
    );
  }
  setSize(gvo.el.clientWidth, gvo.el.clientHeight);

  return { bloomComposer, finalComposer, setSize };
}

const blackSpriteMaterial = new SpriteMaterial({ color: '#000' });

export function darkenNonBloomed(bloomLayer, materials, blackBasicMaterial) {
  return (obj) => {
    if ((obj.isMesh || obj.isSprite) && bloomLayer.test(obj.layers) === false) {
      materials[obj.uuid] = obj.material;
      obj.material = obj.isSprite ? blackSpriteMaterial : blackBasicMaterial;
    }
  };
}

export function restoreMaterial(materials) {
  return (obj) => {
    if (materials[obj.uuid]) {
      obj.material = materials[obj.uuid];
      delete materials[obj.uuid];
    }
  };
}
