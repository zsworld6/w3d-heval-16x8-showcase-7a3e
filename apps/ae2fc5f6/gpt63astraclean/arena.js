import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const limit = 5;

export function createArena(viewport) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-9, 9, 6, -6, .1, 100);
  camera.position.set(-13, 18, 22);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  viewport.append(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.minPolarAngle = .05;
  controls.maxPolarAngle = Math.PI * .45;
  controls.minZoom = .65;
  controls.maxZoom = 4;
  const draw = () => renderer.render(scene, camera);
  controls.addEventListener('change', draw);
  new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!height || !width) return;
    const aspect = width / height;
    camera.right = Math.max(8.35, 5.85 * aspect);
    camera.left = -camera.right;
    camera.top = camera.right / aspect;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    draw();
  }).observe(viewport);
  function zoom(factor) {
    camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
    camera.updateProjectionMatrix();
    draw();
  }
  document.querySelector('#plus').onclick = () => zoom(1.2);
  document.querySelector('#minus').onclick = () => zoom(1/1.2);
  document.querySelector('#home').onclick = () => controls.reset();

  scene.add(new THREE.HemisphereLight(0xf3f6ff, 0x9caedd, 1.85));
  const sun = new THREE.DirectionalLight(0xfffaf1, 2.15);
  sun.position.set(6, 12, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left:-9, right:9, top:9, bottom:-9 });
  sun.shadow.normalBias = .018;
  sun.shadow.bias = -.00025;
  scene.add(sun);

  function mesh(parent, geometry, material, pos) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(...pos);
    parent.add(object);
    return object;
  }
  const paint = color => new THREE.MeshStandardMaterial({ color, roughness:.37 });
  const flat = color => new THREE.MeshBasicMaterial({ color });
  const white = paint(0xfafcff), blue = paint(0x4545f7), steel = paint(0x96a6ca);
  const navy = paint(0x263455), black = paint(0x0d152a), cyan = flat(0x5cfaff);
  function box(parent, material, size, pos, radius = .04) {
    const object = mesh(parent, new RoundedBoxGeometry(...size, radius > .1 ? 5 : 2, radius), material, pos);
    object.castShadow = object.receiveShadow = true;
    return object;
  }
  function surface(parent, size, height, paintCanvas) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    context.scale(size/1000, size/1000);
    paintCanvas(context);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const material = new THREE.MeshBasicMaterial({ map, transparent:true, depthWrite:false });
    const plane = mesh(parent, new THREE.PlaneGeometry(1,1), material, [0,height,0]);
    plane.rotation.x = -Math.PI/2;
    return plane;
  }
  const baseShadow = surface(scene, 512, -.76, context => {
    context.filter = 'blur(15px)';
    context.fillStyle = '#35478066';
    context.fillRect(135,135,730,730);
  });
  baseShadow.scale.setScalar(14.7);
  box(scene, navy, [10.78,.52,10.78], [0,-.41,0], .2);
  box(scene, blue, [10.82,.1,10.82], [0,-.32,0]);
  box(scene, steel, [10.86,.24,10.86], [0,-.17,0], .11);
  const floor = surface(scene, 2048, 0, context => {
    context.fillStyle = '#ecf2ff';
    context.fillRect(0,0,1000,1000);
    for (let line = 0; line <= 10; line++) {
      context.fillStyle = line === 5 ? '#91a5d0' : '#b6c6e4';
      context.fillRect(line*100-1,0,2,1000);
      context.fillRect(0,line*100-1,1000,2);
    }
    for (let row = 100; row < 1000; row += 100) {
      for (let column = 100; column < 1000; column += 100) {
        context.fillStyle = '#889fc9';
        context.fillRect(row-6,column-1.6,12,3.2);
        context.fillRect(row-1.6,column-6,3.2,12);
      }
    }
    context.strokeStyle = '#4f659b';
    context.shadowColor = '#30467788';
    context.shadowBlur = 50;
    context.strokeRect(0,0,1000,1000);
  });
  floor.scale.setScalar(10.02);
  floor.material = new THREE.MeshStandardMaterial({ map:floor.material.map, roughness:1 });
  floor.receiveShadow = true;
  for (let side = 0; side < 4; side++) {
    const wall = new THREE.Group();
    scene.add(wall);
    wall.rotation.y = side*Math.PI/2;
    box(wall, steel, [10,.35,.36], [0,.08,5.21]);
    for (const offset of [-4,-2,0,2,4]) {
      box(wall,white,[1.976,.44,.42],[offset,.15,5.21],.06);
      box(wall,steel,[.36,.012,.06],[offset,.371,5.21]);
    }
    for (const offset of [-3.6,0,3.6]) {
      box(wall,navy,[.88,.17,.04],[offset,.12,5.42]);
      box(wall,cyan,[.68,.065,.045],[offset,.12,5.43]);
    }
    box(wall,navy,[.59,.78,.59],[5.16,.025,5.16],.09);
    box(wall,blue,[.54,.12,.54],[5.16,.415,5.16],.055);
    box(wall,cyan,[.28,.018,.1],[5.16,.48,5.16]);
  }

  const bot = new THREE.Group();
  scene.add(bot);
  const shadow = surface(scene, 256, .009, context => {
    const gradient = context.createRadialGradient(500,500,0,500,500,500);
    gradient.addColorStop(0,'#1c2856af');
    gradient.addColorStop(1,'#24315b00');
    context.fillStyle = gradient;
    context.fillRect(0,0,1000,1000);
  });
  shadow.scale.setScalar(2.4);
  for (const sign of [-1,1]) {
    box(bot, navy, [.47,.33,.68],[sign*.3,.2,0],.14);
    box(bot, blue, [.49,.2,.7],[sign*.3,.26,0],.09);
    box(bot, black, [.26,.39,.39],[sign*.57,.76,0],.12);
    box(bot, white, [.34,.61,.46],[sign*.7,.68,.02],.16).rotation.z = sign*.16;
    box(bot, navy, [.28,.23,.33],[sign*.75,.42,.02],.11);
  }
  box(bot,white,[1.06,.83,.8],[0,.78,0],.24);
  box(bot,blue,[.47,.24,.1],[0,.82,.39],.05);
  box(bot,cyan,[.27,.065,.03],[0,.82,.445]);
  box(bot,navy,[.7,.3,.56],[0,1.18,0],.1);
  const head = new THREE.Group();
  bot.add(head);
  head.position.y = 1.74;
  head.rotation.x = -.19;
  box(head,white,[1.72,1.13,1.23],[0,0,0],.36);
  box(head,navy,[1.54,.92,.6],[0,0,.37],.28);
  box(head,black,[1.43,.82,.5],[0,.01,.46],.24);
  for (const sign of [-1,1]) {
    box(head,blue,[.26,.62,.65],[sign*.84,0,0],.13);
    box(head,white,[.08,.32,.34],[sign*.955,0,0],.04);
    box(head,cyan,[.15,.36,.13],[sign*.29,.035,.695],.065);
  }
  box(head,navy,[.09,.34,.09],[0,.68,0]);
  mesh(head,new THREE.SphereGeometry(.15,32,20),blue,[0,.9,0]);
  const arrow = new THREE.Shape();
  arrow.moveTo(0,-1.62);
  arrow.lineTo(.46,-.92);
  arrow.lineTo(0,-1.06);
  arrow.lineTo(-.46,-.92);
  const marker = mesh(bot,new THREE.ExtrudeGeometry(arrow,{depth:.045,bevelSize:.02,bevelThickness:.02}),flat(0x4438fc),[0,.05,0]);
  marker.rotation.x = -Math.PI/2;
  return (pose, altitude = 0) => {
    bot.position.set(pose.x, altitude, pose.z);
    bot.rotation.y = -THREE.MathUtils.degToRad(pose.heading);
    shadow.position.set(pose.x,.009,pose.z);
    shadow.material.opacity = 1/(1+altitude);
    draw();
  };
}
