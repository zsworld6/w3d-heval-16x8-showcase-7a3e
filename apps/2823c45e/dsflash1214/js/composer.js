import {
  Layers,
  LineBasicMaterial,
  MeshBasicMaterial,
  ShaderMaterial,
  SpriteMaterial,
  Vector2,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { MaskPass, ClearMaskPass } from 'three/addons/postprocessing/MaskPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

export function createComposer(gvonte) {
  const size = gvonte.renderer.getSize(new Vector2());

  const bloomRenderPass = new RenderPass(gvonte.scene, gvonte.camera);
  const bloomPass = new UnrealBloomPass(new Vector2(size.x, size.y), 0.5, 0, 0.2);
  bloomPass.threshold = 0.2;
  bloomPass.strength = 0.5;
  bloomPass.radius = 0;

  const bloomComposer = new EffectComposer(gvonte.renderer);
  bloomComposer.renderToScreen = false;
  bloomComposer.addPass(bloomRenderPass);
  bloomComposer.addPass(bloomPass);

  const renderPass = new RenderPass(gvonte.scene, gvonte.camera);
  const renderNormalPass = new RenderPass(gvonte.normalScene, gvonte.camera);
  renderPass.clear = true;
  renderNormalPass.clear = false;

  const finalComposer = new EffectComposer(gvonte.renderer);
  finalComposer.renderTarget1.stencilBuffer = true;
  finalComposer.renderTarget2.stencilBuffer = true;

  const maskPass = new MaskPass(gvonte.scene, gvonte.camera);
  const compositeMaterial = new ShaderMaterial({
    uniforms: {
      baseTexture: { value: null },
      bloomTexture: { value: bloomComposer.renderTarget2.texture },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D baseTexture;
      uniform sampler2D bloomTexture;
      varying vec2 vUv;

      void main() {
        vec4 base = texture2D(baseTexture, vUv);
        vec3 bloom = texture2D(bloomTexture, vUv).rgb;
        gl_FragColor = vec4(base.rgb + bloom, base.a);
      }
    `,
  });
  const compositePass = new ShaderPass(compositeMaterial, 'baseTexture');
  compositePass.needsSwap = true;

  const fxaaPass = new ShaderPass(FXAAShader);
  const clearMaskPass = new ClearMaskPass();
  const outputPass = new OutputPass();

  finalComposer.addPass(renderPass);
  finalComposer.addPass(renderNormalPass);
  finalComposer.addPass(maskPass);
  finalComposer.addPass(compositePass);
  finalComposer.addPass(fxaaPass);
  finalComposer.addPass(clearMaskPass);
  finalComposer.addPass(outputPass);

  function resize(width, height, pixelRatio) {
    bloomComposer.setPixelRatio(pixelRatio);
    bloomComposer.setSize(width, height);
    finalComposer.setPixelRatio(pixelRatio);
    finalComposer.setSize(width, height);
    fxaaPass.material.uniforms.resolution.value.set(
      1 / Math.max(1, width * pixelRatio),
      1 / Math.max(1, height * pixelRatio)
    );
  }

  return { bloomComposer, finalComposer, bloomPass, resize };
}

export function darkenNonBloomed(bloomLayer, materials, blackMaterials = {}) {
  const blackMesh = blackMaterials.mesh || new MeshBasicMaterial({ color: 0x000000 });
  const blackSprite = blackMaterials.sprite || new SpriteMaterial({ color: '#000' });
  const blackLine = blackMaterials.line || new LineBasicMaterial({ color: '#000' });

  return (object) => {
    if (bloomLayer.test(object.layers)) return;

    if (object.isMesh) {
      materials[object.uuid] = object.material;
      object.material = blackMesh;
    } else if (object.isSprite) {
      materials[object.uuid] = object.material;
      object.material = blackSprite;
    } else if (object.isLine) {
      materials[object.uuid] = object.material;
      object.material = blackLine;
    }
  };
}

export function restoreMaterial(materials) {
  return (object) => {
    if (materials[object.uuid]) {
      object.material = materials[object.uuid];
      delete materials[object.uuid];
    }
  };
}

export function createSelectiveBloomRenderer(gvonte, bloomComposer, finalComposer) {
  const bloomLayer = new Layers();
  bloomLayer.set(1);

  const materials = {};
  const blackMaterials = {
    mesh: new MeshBasicMaterial({ color: 0x000000 }),
    sprite: new SpriteMaterial({ color: '#000' }),
    line: new LineBasicMaterial({ color: '#000' }),
  };
  const darken = darkenNonBloomed(bloomLayer, materials, blackMaterials);
  const restore = restoreMaterial(materials);

  return function renderWithSelectiveBloom(deltaSeconds) {
    gvonte.scene.traverse(darken);
    bloomComposer.render(deltaSeconds);
    gvonte.scene.traverse(restore);
    finalComposer.render(deltaSeconds);
  };
}
