import { MeshBasicMaterial, ShaderMaterial, SpriteMaterial, Vector2 } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { MaskPass, ClearMaskPass } from 'three/addons/postprocessing/MaskPass.js';

const VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  }
`;

const FRAGMENT_SHADER = `
  uniform sampler2D baseTexture;
  uniform sampler2D bloomTexture;
  varying vec2 vUv;
  void main() {
    gl_FragColor = ( texture2D( baseTexture, vUv ) + vec4( 1.0 ) * texture2D( bloomTexture, vUv ) );
  }
`;

const blackBasicMaterial = new MeshBasicMaterial({ color: 'black' });

function darkenNonBloomed(bloomLayer, materials) {
  return (object) => {
    if ((object.isMesh || object.isSprite) && !bloomLayer.test(object.layers)) {
      materials[object.uuid] = object.material;
      object.material = object.isSprite
        ? new SpriteMaterial({ color: '#000' })
        : blackBasicMaterial;
    }
  };
}

function restoreMaterial(materials) {
  return (object) => {
    if (materials[object.uuid]) {
      object.material = materials[object.uuid];
      delete materials[object.uuid];
    }
  };
}

export function createComposer(viewer) {
  const { renderer, scene, normalScene, camera, bloomLayer } = viewer;
  const size = renderer.getSize(new Vector2());

  const bloomComposer = new EffectComposer(renderer);
  bloomComposer.renderToScreen = false;
  const bloomRenderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new Vector2(size.x, size.y), 1.5, 0.4, 0.85);
  bloomPass.threshold = 0.2;
  bloomPass.strength = 0.5;
  bloomPass.radius = 0;
  bloomComposer.addPass(bloomRenderPass);
  bloomComposer.addPass(bloomPass);

  const finalComposer = new EffectComposer(renderer);
  finalComposer.renderTarget1.stencilBuffer = true;
  finalComposer.renderTarget2.stencilBuffer = true;
  const renderPass = new RenderPass(scene, camera);
  const renderNormalPass = new RenderPass(normalScene, camera);
  renderPass.clear = false;
  renderNormalPass.clear = false;
  finalComposer.addPass(renderPass);
  finalComposer.addPass(renderNormalPass);

  const clearMaskPass = new ClearMaskPass();
  const shaderMaterial = new ShaderMaterial({
    uniforms: {
      baseTexture: { value: null },
      bloomTexture: { value: bloomComposer.renderTarget2.texture },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
  });
  const shaderPass = new ShaderPass(shaderMaterial, 'baseTexture');
  shaderPass.needsSwap = true;
  const fxaaPass = new ShaderPass(FXAAShader);

  finalComposer.addPass(new MaskPass(scene, camera));
  finalComposer.addPass(shaderPass);
  finalComposer.addPass(fxaaPass);
  finalComposer.addPass(clearMaskPass);
  finalComposer.addPass(new MaskPass(normalScene, camera));
  finalComposer.addPass(clearMaskPass);
  finalComposer.addPass(new ShaderPass(CopyShader));

  const materials = {};
  let bloomDirty = true;
  function readyToBloom() {
    scene.traverse(darkenNonBloomed(bloomLayer, materials));
    bloomComposer.render();
    scene.traverse(restoreMaterial(materials));
    bloomDirty = false;
  }

  function render() {
    if (bloomDirty) readyToBloom();
    finalComposer.render();
  }

  function setSize(width, height, pixelRatio) {
    bloomComposer.setSize(Math.max(1, Math.round(width / 2)), Math.max(1, Math.round(height / 2)));
    finalComposer.setSize(width, height);
    fxaaPass.material.uniforms.resolution.value.set(
      1 / (width * pixelRatio),
      1 / (height * pixelRatio)
    );
    bloomDirty = true;
  }
  setSize(size.x, size.y, renderer.getPixelRatio());
  viewer.controls.addEventListener('change', () => { bloomDirty = true; });

  return { bloomComposer, finalComposer, readyToBloom, render, setSize };
}
