import {
  AmbientLight,
  Color,
  MeshBasicMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  TextureLoader,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

class Gvo {
  constructor(element) {
    this.el = element;
    this.scene = new Scene();
    this.normalScene = new Scene();

    const width = Math.max(element.clientWidth, 1);
    const height = Math.max(element.clientHeight, 1);
    this.camera = new PerspectiveCamera(75, width / height, 0.1, 1000);
    this.camera.position.set(-20, 40, 90);

    this.renderer = new WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.autoClear = false;
    this.el.appendChild(this.renderer.domElement);

    this.scene.background = new Color('rgb(25, 35, 39)');

    this.ambientLight = new AmbientLight(0xffffff);
    this.scene.add(this.ambientLight);

    this.pointLight = new PointLight(0xff0000, 10);
    this.pointLight.position.set(0, 50, 0);
    this.scene.add(this.pointLight);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(-16, -3, -5);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 35;
    this.controls.maxDistance = 220;
    this.controls.autoRotate = false;
    this.controls.update();

    this.textureLoader = new TextureLoader();
  }

  resize(width, height) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }
}

Gvo.BlackBasicMaterial = new MeshBasicMaterial({ color: 'black' });
Gvo.TextureLoader = new TextureLoader();

export default Gvo;
