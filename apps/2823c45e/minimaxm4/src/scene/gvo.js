/**
 * Renderer, scenes, camera and OrbitControls for the machine-room demo.
 * The second scene (`normalScene`) holds the objects that must not receive the
 * selective bloom (sprite labels and the alert beam).
 */

import {
  AmbientLight,
  Color,
  LinearSRGBColorSpace,
  PerspectiveCamera,
  PointLight,
  Scene,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SCENE } from '../config.js';

export class Gvo {
  constructor(element, { width, height, pixelRatio }) {
    this.element = element;

    this.scene = new Scene();
    this.normalScene = new Scene();
    this.scene.background = new Color(SCENE.background);

    this.camera = new PerspectiveCamera(SCENE.camera.fov, width / height, SCENE.camera.near, SCENE.camera.far);
    this.camera.position.set(...SCENE.camera.position);

    this.renderer = new WebGLRenderer({
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.renderer.autoClear = false;
    element.appendChild(this.renderer.domElement);

    this.ambientLight = new AmbientLight(0xffffff);
    this.scene.add(this.ambientLight);
    this.pointLight = new PointLight(0xff0000, 10);
    this.pointLight.position.set(0, 50, 0);
    this.scene.add(this.pointLight);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...SCENE.camera.target);
    this.controls.update();
  }

  setSize(width, height) {
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}
