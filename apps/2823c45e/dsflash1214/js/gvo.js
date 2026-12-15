import {
  AmbientLight,
  Color,
  MathUtils,
  PerspectiveCamera,
  PointLight,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const BASE_CAMERA_FOV = 75;
export const BASE_CAMERA_POSITION = new Vector3(-20, 40, 90);
const SCENE_HALF_WIDTH = 95;

export class Gvo {
  constructor(el, { rendererOption = {}, cameraOption = [] } = {}) {
    this.el = el;
    this.scene = new Scene();
    this.normalScene = new Scene();

    const width = Math.max(1, el.clientWidth || window.innerWidth);
    const height = Math.max(1, el.clientHeight || window.innerHeight);
    const aspect = width / height;

    if (cameraOption.length) {
      this.camera = new PerspectiveCamera(...cameraOption);
      this.camera.aspect = aspect;
    } else {
      this.camera = new PerspectiveCamera(BASE_CAMERA_FOV, aspect, 0.1, 1000);
    }

    this.renderer = new WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
      ...rendererOption,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.setClearColor(0x192327, 1);
    this.renderer.autoClear = false;
    el.appendChild(this.renderer.domElement);

    this.scene.background = new Color('rgb(25, 35, 39)');
    this.normalScene.background = null;

    this.ambientLight = new AmbientLight(0xffffff, 1);
    this.scene.add(this.ambientLight);

    this.pointLight = new PointLight(0xff0000, 10);
    this.pointLight.position.set(0, 50, 0);
    this.scene.add(this.pointLight);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0, 0);
    this.controls.autoRotate = false;
    this.controls.enableDamping = false;
    this.controls.minDistance = 25;
    this.controls.maxDistance = 800;
    this.userAdjustedCamera = false;
    this.controls.addEventListener('start', () => {
      this.userAdjustedCamera = true;
    });

    this.applyResponsiveCamera();
    this.controls.update();
  }

  applyResponsiveCamera() {
    const aspect = Math.max(0.15, this.camera.aspect || 1);
    const tanHalfFov = Math.tan(MathUtils.degToRad(this.camera.fov / 2));
    const distanceForWidth = SCENE_HALF_WIDTH / (tanHalfFov * aspect);
    const baseDistance = BASE_CAMERA_POSITION.length();
    const distanceScale = Math.max(1, distanceForWidth / baseDistance);

    this.camera.position.copy(BASE_CAMERA_POSITION).multiplyScalar(distanceScale);
    this.camera.lookAt(this.controls.target);
  }

  resize() {
    const width = Math.max(1, this.el.clientWidth || window.innerWidth);
    const height = Math.max(1, this.el.clientHeight || window.innerHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);

    if (!this.userAdjustedCamera) {
      this.applyResponsiveCamera();
      this.controls.update();
    }

    return { width, height, pixelRatio };
  }
}

export default Gvo;
