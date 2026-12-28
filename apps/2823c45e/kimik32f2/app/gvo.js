import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  Color,
  AmbientLight,
  PointLight,
  SRGBColorSpace,
  NoToneMapping,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import Stats from 'three/addons/libs/stats.module.js';

class Gvo {
  constructor(el, threeOption = {}, lightOption) {
    this.initThree(el, threeOption);
    this.initLight(lightOption);
    this.customInit();
    this.initControls();
    this.initStats();
  }

  customInit() {
    this.normalScene = new Scene();
    this.scene.background = new Color('rgb(25, 35, 39)');
    this.camera.position.set(-20, 40, 90);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.el.clientWidth, this.el.clientHeight);
    this.renderer.autoClear = false;
    this.pointLight = new PointLight(0xff0000, 10);
    this.pointLight.position.set(0, 50, 0);
    this.scene.add(this.pointLight);
  }

  initThree(el, { cameraOption, rendererOption } = {}) {
    this.el = el;
    this.scene = new Scene();
    if (Array.isArray(cameraOption)) {
      this.camera = new PerspectiveCamera(...cameraOption);
    } else {
      this.camera = new PerspectiveCamera(75, el.clientWidth / Math.max(1, el.clientHeight), 0.1, 2000);
    }
    this.renderer = new WebGLRenderer({
      alpha: true,
      antialias: true,
      ...rendererOption,
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NoToneMapping;
    el.appendChild(this.renderer.domElement);
  }

  initLight(lightOption = 0xffffff) {
    this.ambientLight = new AmbientLight(lightOption);
    this.scene.add(this.ambientLight);
  }

  initControls() {
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false;
    this.controls.autoRotate = false;
    this.controls.minDistance = 15;
    this.controls.maxDistance = 1200;
    this.controls.target.set(0, 10, -4);
    this.controls.update();
  }

  initStats() {
    this.stats = new Stats();
    this.stats.dom.style.position = 'fixed';
    this.stats.dom.style.top = 'auto';
    this.stats.dom.style.left = 'auto';
    this.stats.dom.style.right = '12px';
    this.stats.dom.style.bottom = '12px';
    this.stats.dom.style.zIndex = '8';
    this.stats.dom.style.opacity = '0.85';
    this.stats.dom.style.borderRadius = '6px';
    this.stats.dom.style.overflow = 'hidden';
    this.stats.dom.style.pointerEvents = 'none';
    document.body.appendChild(this.stats.dom);
  }
}

export default Gvo;
