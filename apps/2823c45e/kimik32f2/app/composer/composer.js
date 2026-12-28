import { Vector2, ShaderMaterial, MeshBasicMaterial, LineBasicMaterial } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

const BLOOM_VERTEX_SHADER = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const BLOOM_FRAGMENT_SHADER = `
uniform sampler2D baseTexture;
uniform sampler2D bloomTexture;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(baseTexture, vUv).rgb + texture2D(bloomTexture, vUv).rgb, 1.0);
}
`;

function createUnrealBloomPass(width, height) {
  const bloomPass = new UnrealBloomPass(new Vector2(width, height), 0.9, 0.25, 0.2);
  bloomPass.threshold = 0.2;
  bloomPass.strength = 0.9;
  bloomPass.radius = 0.2;
  return bloomPass;
}

function createShaderPass(bloomComposer) {
  const shaderMaterial = new ShaderMaterial({
    uniforms: {
      baseTexture: { value: null },
      bloomTexture: { value: bloomComposer.renderTarget2.texture },
    },
    vertexShader: BLOOM_VERTEX_SHADER,
    fragmentShader: BLOOM_FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
  });
  const shaderPass = new ShaderPass(shaderMaterial, 'baseTexture');
  shaderPass.needsSwap = true;
  return shaderPass;
}

function createFxaaPass(gvonte) {
  const fxaaPass = new ShaderPass(FXAAShader);
  const pixelRatio = gvonte.renderer.getPixelRatio();
  const width = Math.max(1, gvonte.el.clientWidth);
  const height = Math.max(1, gvonte.el.clientHeight);
  fxaaPass.material.uniforms.resolution.value.set(
    1 / (width * pixelRatio),
    1 / (height * pixelRatio)
  );
  return fxaaPass;
}

function darkenNonBloomed(bloomLayer, materials, blackBasicMaterial) {
  const blackLineMaterial = new LineBasicMaterial({ color: 0x000000 });
  return (obj) => {
    if (bloomLayer.test(obj.layers) === false) {
      if (obj.isMesh) {
        materials[obj.uuid] = obj.material;
        obj.material = blackBasicMaterial;
      } else if (obj.isLine || obj.isLineSegments) {
        materials[obj.uuid] = obj.material;
        obj.material = blackLineMaterial;
      }
    }
  };
}

function restoreMaterial(materials) {
  return (obj) => {
    if (materials[obj.uuid]) {
      obj.material = materials[obj.uuid];
      delete materials[obj.uuid];
    }
  };
}

function createComposer(gvonte) {
  const width = Math.max(1, gvonte.el.clientWidth);
  const height = Math.max(1, gvonte.el.clientHeight);
  const pixelRatio = gvonte.renderer.getPixelRatio();
  const blackMaterial = new MeshBasicMaterial({ color: 0x000000 });

  const bloomLayer = gvonte.createLayer(1);
  const materials = Object.create(null);
  const darkenVisitor = darkenNonBloomed(bloomLayer, materials, blackMaterial);
  const restoreVisitor = restoreMaterial(materials);

  const bloomRenderPass = new RenderPass(gvonte.scene, gvonte.camera);
  const bloomComposer = new EffectComposer(gvonte.renderer);
  bloomComposer.renderToScreen = false;
  bloomComposer.setPixelRatio(pixelRatio);
  bloomComposer.setSize(width, height);
  const bloomPass = createUnrealBloomPass(width * pixelRatio, height * pixelRatio);
  bloomComposer.addPass(bloomRenderPass);
  bloomComposer.addPass(bloomPass);

  const finalComposer = new EffectComposer(gvonte.renderer);
  finalComposer.setPixelRatio(pixelRatio);
  finalComposer.setSize(width, height);

  const renderPass = new RenderPass(gvonte.scene, gvonte.camera);
  renderPass.clear = true;

  const bloomCompositePass = createShaderPass(bloomComposer);

  const renderNormalPass = new RenderPass(gvonte.normalScene, gvonte.camera);
  renderNormalPass.clear = false;
  renderNormalPass.clearDepth = true;

  const outputPass = new OutputPass();
  const fxaaPass = createFxaaPass(gvonte);

  finalComposer.addPass(renderPass);
  finalComposer.addPass(bloomCompositePass);
  finalComposer.addPass(renderNormalPass);
  finalComposer.addPass(outputPass);
  finalComposer.addPass(fxaaPass);

  function render(dt = 0) {
    try {
      gvonte.scene.traverse(darkenVisitor);
      bloomComposer.render(dt);
    } finally {
      gvonte.scene.traverse(restoreVisitor);
    }
    finalComposer.render(dt);
  }

  function setSize(cssWidth, cssHeight) {
    const w = Math.max(1, cssWidth);
    const h = Math.max(1, cssHeight);
    bloomComposer.setSize(w, h);
    finalComposer.setSize(w, h);
    const pr = gvonte.renderer.getPixelRatio();
    fxaaPass.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
  }

  return {
    bloomComposer,
    finalComposer,
    bloomPass,
    fxaaPass,
    outputPass,
    bloomLayer,
    render,
    setSize,
  };
}

export { createComposer, darkenNonBloomed, restoreMaterial };
