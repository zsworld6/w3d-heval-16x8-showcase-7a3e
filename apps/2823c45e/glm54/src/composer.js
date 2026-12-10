import {
  MeshBasicMaterial,
  SpriteMaterial,
  Vector2,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

const BLOOM_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BLOOM_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D baseTexture;
  uniform sampler2D bloomTexture;
  varying vec2 vUv;
  void main() {
    gl_FragColor = texture2D(baseTexture, vUv) + vec4(1.0) * texture2D(bloomTexture, vUv);
  }
`;

const BLOOM_MATERIAL = {
  uniforms: {
    baseTexture: { value: null },
    bloomTexture: { value: null },
  },
  vertexShader: BLOOM_VERTEX_SHADER,
  fragmentShader: BLOOM_FRAGMENT_SHADER,
};

export function createComposer(scene, camera, renderer) {
  const resolution = renderer.getDrawingBufferSize(new Vector2());

  const bloomComposer = new EffectComposer(renderer);
  bloomComposer.renderToScreen = false;

  const bloomRenderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(resolution.clone(), 0.55, 0.5, 0.42);
  bloomComposer.addPass(bloomRenderPass);
  bloomComposer.addPass(bloomPass);

  const finalComposer = new EffectComposer(renderer);
  finalComposer.addPass(new RenderPass(scene, camera));

  const mixPass = new ShaderPass(BLOOM_MATERIAL, 'baseTexture');
  mixPass.uniforms.bloomTexture.value = bloomComposer.renderTarget2.texture;
  mixPass.needsSwap = true;
  finalComposer.addPass(mixPass);

  const fxaaPass = new ShaderPass(FXAAShader);
  finalComposer.addPass(fxaaPass);

  const outputPass = new OutputPass();
  finalComposer.addPass(outputPass);

  function setSize(width, height) {
    bloomComposer.setSize(width, height);
    finalComposer.setSize(width, height);
    const pixelRatio = renderer.getPixelRatio();
    fxaaPass.material.uniforms.resolution.value.set(1 / (width * pixelRatio), 1 / (height * pixelRatio));
  }

  const size = renderer.getSize(new Vector2());
  setSize(size.x, size.y);

  return {
    bloomComposer,
    finalComposer,
    bloomPass,
    setSize,
    dispose() {
      bloomComposer.dispose();
      finalComposer.dispose();
      bloomPass.dispose();
      mixPass.dispose();
      fxaaPass.dispose();
      outputPass.dispose();
    },
  };
}

export function createDarkeningMaterials() {
  return {
    mesh: new MeshBasicMaterial({ color: '#000000' }),
    sprite: new SpriteMaterial({ color: '#000000' }),
  };
}

export function darkenNonBloomed(bloomLayer, materials, darkening) {
  return (object) => {
    if ((object.isMesh || object.isSprite) && !bloomLayer.test(object.layers)) {
      materials.set(object.uuid, object.material);
      object.material = object.isSprite ? darkening.sprite : darkening.mesh;
    }
  };
}

export function restoreMaterial(materials) {
  return (object) => {
    if (materials.has(object.uuid)) {
      object.material = materials.get(object.uuid);
      materials.delete(object.uuid);
    }
  };
}
