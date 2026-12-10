/**
 * Selective bloom pipeline ported from the v4-vue demo:
 *   1. everything outside the bloom layer is darkened and rendered into the
 *      bloom composer, which is never drawn to the screen;
 *   2. the final composer renders both scenes, adds the bloom texture through a
 *      stencil masked shader pass and finishes with FXAA and a copy pass.
 */

import { Layers, MeshBasicMaterial, ShaderMaterial, SpriteMaterial, Vector2 } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ClearMaskPass, MaskPass } from 'three/addons/postprocessing/MaskPass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { SCENE } from '../config.js';

function createUnrealBloomPass(width, height) {
  const bloomPass = new UnrealBloomPass(new Vector2(width, height), 1.5, 0.4, 0.85);
  bloomPass.threshold = 0.2;
  bloomPass.strength = 0.5;
  bloomPass.radius = 0;
  return bloomPass;
}

function createShaderPass(bloomComposer) {
  const material = new ShaderMaterial({
    uniforms: {
      baseTexture: { value: null },
      bloomTexture: { value: bloomComposer.renderTarget2.texture },
    },
    vertexShader: document.getElementById('vertexshader').textContent,
    fragmentShader: document.getElementById('fragmentshader').textContent,
    defines: {},
  });
  const shaderPass = new ShaderPass(material, 'baseTexture');
  shaderPass.needsSwap = true;
  return shaderPass;
}

function createFxaaPass(width, height, pixelRatio) {
  const fxaaPass = new ShaderPass(FXAAShader);
  fxaaPass.material.uniforms.resolution.value.set(1 / (width * pixelRatio), 1 / (height * pixelRatio));
  return fxaaPass;
}

export function createComposer(gvonte, { width, height, pixelRatio }) {
  const renderPass = new RenderPass(gvonte.scene, gvonte.camera);
  const renderNormalPass = new RenderPass(gvonte.normalScene, gvonte.camera);

  const bloomComposer = new EffectComposer(gvonte.renderer);
  bloomComposer.renderToScreen = false;
  const bloomPass = createUnrealBloomPass(width, height);
  bloomComposer.addPass(renderPass);
  bloomComposer.addPass(bloomPass);

  const finalComposer = new EffectComposer(gvonte.renderer);
  finalComposer.renderTarget1.stencilBuffer = true;
  finalComposer.renderTarget2.stencilBuffer = true;
  renderPass.clear = false;
  renderNormalPass.clear = false;
  finalComposer.addPass(renderPass);
  finalComposer.addPass(renderNormalPass);

  const clearMaskPass = new ClearMaskPass();
  const maskPass1 = new MaskPass(gvonte.scene, gvonte.camera);
  const shaderPass = createShaderPass(bloomComposer);
  const fxaaPass = createFxaaPass(width, height, pixelRatio);
  finalComposer.addPass(maskPass1);
  finalComposer.addPass(shaderPass);
  finalComposer.addPass(fxaaPass);
  finalComposer.addPass(clearMaskPass);

  const maskPass2 = new MaskPass(gvonte.normalScene, gvonte.camera);
  finalComposer.addPass(maskPass2);
  finalComposer.addPass(clearMaskPass);

  finalComposer.addPass(new ShaderPass(CopyShader));

  const postPasses = [maskPass1, shaderPass, fxaaPass, clearMaskPass, maskPass2];

  const bloomLayer = new Layers();
  bloomLayer.set(SCENE.bloomLayer);
  const materials = {};
  const blackMaterial = new MeshBasicMaterial({ color: 'black' });
  const blackSpriteMaterial = new SpriteMaterial({ color: '#000' });

  const darken = (object) => {
    if (!(object.isMesh || object.isSprite) || bloomLayer.test(object.layers)) return;
    materials[object.uuid] = object.material;
    object.material = object.isSprite ? blackSpriteMaterial : blackMaterial;
  };

  const restore = (object) => {
    if (!materials[object.uuid]) return;
    object.material = materials[object.uuid];
    delete materials[object.uuid];
  };

  return {
    bloomComposer,
    finalComposer,
    bloomPass,
    fxaaPass,
    /**
     * `reduced` skips bloom, masking and FXAA so the very first frame only has
     * to compile the scene materials; the full pipeline runs from the next
     * frame on.
     */
    render({ reduced = false } = {}) {
      for (const pass of postPasses) pass.enabled = !reduced;
      if (!reduced) {
        gvonte.scene.traverse(darken);
        bloomComposer.render();
        gvonte.scene.traverse(restore);
      }
      finalComposer.render();
    },
    setSize(nextWidth, nextHeight) {
      bloomComposer.setSize(nextWidth, nextHeight);
      finalComposer.setSize(nextWidth, nextHeight);
      fxaaPass.material.uniforms.resolution.value.set(
        1 / (nextWidth * pixelRatio),
        1 / (nextHeight * pixelRatio)
      );
    },
  };
}
