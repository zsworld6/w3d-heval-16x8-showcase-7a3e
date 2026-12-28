import {
  Group,
  Shape,
  Layers,
  ShapeGeometry,
  SphereGeometry,
  MeshBasicMaterial,
  Mesh,
  CylinderGeometry,
  LineBasicMaterial,
  LineSegments,
  EdgesGeometry,
  Vector3,
  CurvePath,
  LineCurve3,
  TubeGeometry,
  CanvasTexture,
  SpriteMaterial,
  Sprite,
  ExtrudeGeometry,
  RepeatWrapping,
  DoubleSide,
  LinearFilter,
  SRGBColorSpace,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { assetUrl, loadMergedTubeCanvas } from './util.js';

export default (Gvo) => {
  const fontLoader = new FontLoader();
  const ttfLoader = new TTFLoader();
  let fontPromise = null;
  let spriteFontPromise = null;

  function getFont() {
    if (!fontPromise) {
      fontPromise = ttfLoader
        .loadAsync(assetUrl('public/fontFamily/simhei.ttf'))
        .then((data) => fontLoader.parse(data));
    }
    return fontPromise;
  }

  function ensureSpriteFont() {
    if (!spriteFontPromise) {
      spriteFontPromise = (async () => {
        if (typeof FontFace === 'undefined') return false;
        try {
          const face = new FontFace('SimHei', `url("${assetUrl('public/fontFamily/simhei.ttf')}")`);
          const loaded = await face.load();
          document.fonts.add(loaded);
          return true;
        } catch (error) {
          return false;
        }
      })();
    }
    return spriteFontPromise;
  }

  function initConfig(target, conf) {
    if (!conf) return;
    const { position, rotation, scale, repeat } = conf;
    if (position) {
      const { x, y, z } = position;
      if (typeof x !== 'undefined') target.position.x = x;
      if (typeof y !== 'undefined') target.position.y = y;
      if (typeof z !== 'undefined') target.position.z = z;
    }
    if (rotation) {
      const { x, y, z } = rotation;
      if (typeof x !== 'undefined') target.rotation.x = x;
      if (typeof y !== 'undefined') target.rotation.y = y;
      if (typeof z !== 'undefined') target.rotation.z = z;
    }
    if (scale) {
      const { x, y, z } = scale;
      if (typeof x !== 'undefined') target.scale.x = x;
      if (typeof y !== 'undefined') target.scale.y = y;
      if (typeof z !== 'undefined') target.scale.z = z;
    }
    if (repeat) {
      const { x, y } = repeat;
      if (typeof x !== 'undefined') {
        target.wrapS = RepeatWrapping;
        target.repeat.x = x;
      }
      if (typeof y !== 'undefined') {
        target.wrapT = RepeatWrapping;
        target.repeat.y = y;
      }
    }
  }

  function createGroup(...items) {
    const group = new Group();
    items.forEach((item) => {
      if (item) group.add(item);
    });
    return group;
  }

  function createLayer(num) {
    const layer = new Layers();
    layer.set(num);
    return layer;
  }

  function createClone(mesh, conf) {
    const newMesh = mesh.clone();
    initConfig(newMesh, conf);
    return newMesh;
  }

  async function createImportModel(path, conf) {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(assetUrl(path));
    const colorArr = [
      '#999',
      'rgb(110, 105, 112)',
      '#7fffd4',
      '#ffe4c4',
      '#faebd7',
      '#a9a9a9',
      '#5f9ea0',
      '#6495ed',
    ];
    let meshIndex = 0;
    gltf.scene.traverse((child) => {
      if (child.isMesh) {
        const color = colorArr[meshIndex % colorArr.length];
        meshIndex += 1;
        child.material = new MeshBasicMaterial({ color });
        const edgeMaterial = new LineBasicMaterial({
          color: '#dcdcdc',
          transparent: true,
          opacity: 0.55,
        });
        const edges = new LineSegments(new EdgesGeometry(child.geometry, 25), edgeMaterial);
        child.add(edges);
      }
    });
    initConfig(gltf.scene, conf);
    return gltf.scene;
  }

  function createEarth(conf) {
    const geometry = new SphereGeometry(5, 64, 64);
    const texture = Gvo.TextureLoader.load(assetUrl('public/3d/earth.png'));
    texture.colorSpace = SRGBColorSpace;
    const material = new MeshBasicMaterial({ map: texture });
    const mesh = new Mesh(geometry, material);
    initConfig(mesh, conf);
    mesh.layers.enable(1);
    mesh.name = mesh.name || 'earth-globe';
    return mesh;
  }

  function createMachine(path, conf) {
    const geometry = new CylinderGeometry(5, 5, 2, 64);
    const texture = createTexture(path);
    const capMaterial = new MeshBasicMaterial({ map: texture });
    const sideMaterial = new MeshBasicMaterial({ color: '#1296DB' });
    const mesh = new Mesh(geometry, [sideMaterial, capMaterial, capMaterial]);
    initConfig(mesh, conf);
    mesh.name = mesh.name || 'machine-node';
    return mesh;
  }

  function createArcRect(width, height, arc) {
    const shape = new Shape();
    shape.moveTo(arc, 0);
    shape.lineTo(width - arc, 0);
    shape.arc(width - arc, arc, arc, -Math.PI / 2, 0, false);
    shape.lineTo(width, height - arc);
    shape.arc(width - arc, height - arc, arc, 0, Math.PI / 2, false);
    shape.lineTo(arc, height);
    shape.arc(arc, height - arc, arc, Math.PI / 2, Math.PI, false);
    shape.lineTo(0, arc);
    shape.arc(arc, arc, arc, Math.PI, (3 * Math.PI) / 2, false);
    shape.lineTo(arc, 0);
    return shape;
  }

  function createFace(width, height, arc, conf) {
    const shape = createArcRect(width, height, arc);
    const geometry = new ShapeGeometry(shape, 64);
    const material = new MeshBasicMaterial({
      color: 'rgb(159, 161, 162)',
      side: DoubleSide,
      transparent: true,
      opacity: 1,
    });
    const mesh = new Mesh(geometry, material);
    initConfig(mesh, conf);
    mesh.name = 'zone-floor';
    return mesh;
  }

  function createPath(pointsArr) {
    const points = pointsArr.map((point) => new Vector3(...point));
    const path = new CurvePath();
    for (let i = 0; i < points.length - 1; i++) {
      path.curves.push(new LineCurve3(points[i], points[i + 1]));
    }
    return path;
  }

  function createTexture(path, conf) {
    const texture = Gvo.TextureLoader.load(assetUrl(path));
    texture.colorSpace = SRGBColorSpace;
    initConfig(texture, conf);
    return texture;
  }

  async function createTube(...pointsArr) {
    const path = createPath(pointsArr);
    const geometry = new TubeGeometry(path, 96, 0.3, 8, false);
    const mergedCanvas = await loadMergedTubeCanvas(
      assetUrl('public/3d/2.png'),
      assetUrl('public/3d/1.png'),
      1,
      7
    );
    const texture = new CanvasTexture(mergedCanvas);
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(1, 1);
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.generateMipmaps = false;

    const material = new MeshBasicMaterial({
      map: texture,
      transparent: true,
    });
    const mesh = new Mesh(geometry, material);
    return { texture, mesh };
  }

  async function createText(text, color, conf) {
    const font = await getFont();
    const geometry = new TextGeometry(text, {
      font,
      size: 3,
      height: 0.8,
      curveSegments: 8,
    });
    geometry.computeBoundingBox();
    geometry.center();
    const material = new MeshBasicMaterial({ color });
    const mesh = new Mesh(geometry, material);
    mesh.name = `label-3d-${text}`;
    initConfig(mesh, conf);
    return mesh;
  }

  function drawRoundedRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.arcTo(x + width, y, x + width, y + radius, radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.arcTo(x + width, y + height, x + width - radius, y + height, radius);
    ctx.lineTo(x + radius, y + height);
    ctx.arcTo(x, y + height, x, y + height - radius, radius);
    ctx.lineTo(x, y + radius);
    ctx.arcTo(x, y, x + radius, y, radius);
    ctx.closePath();
  }

  async function createSpriteText(selector, conf) {
    await ensureSpriteFont();
    const element = document.querySelector(selector);
    const headingEl = element ? element.querySelector('.panel-heading') : null;
    const bodyEls = element ? Array.from(element.querySelectorAll('.panel-body p')) : [];
    const heading = headingEl ? headingEl.textContent.trim() : '';
    const bodyLines = bodyEls.map((p) => p.textContent.trim());

    const canvas = document.createElement('canvas');
    canvas.width = 540;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');

    ctx.save();
    drawRoundedRect(ctx, 2, 2, canvas.width - 4, canvas.height - 4, 28);
    ctx.fillStyle = 'rgba(24, 32, 40, 0.88)';
    ctx.fill();
    ctx.clip();

    ctx.fillStyle = 'rgba(161, 89, 41, 0.85)';
    ctx.fillRect(0, 0, canvas.width, 86);

    ctx.fillStyle = 'rgba(72, 58, 46, 0.82)';
    ctx.fillRect(0, 86, canvas.width, canvas.height - 86);
    ctx.restore();

    drawRoundedRect(ctx, 2, 2, canvas.width - 4, canvas.height - 4, 28);
    ctx.strokeStyle = 'rgba(235, 214, 178, 0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();

    const fontFamily = 'SimHei, "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `34px ${fontFamily}`;
    ctx.fillText(heading, 34, 58);

    ctx.font = `29px ${fontFamily}`;
    bodyLines.slice(0, 3).forEach((line, index) => {
      ctx.fillText(line, 34, 140 + index * 56);
    });

    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.generateMipmaps = false;

    const spriteMaterial = new SpriteMaterial({
      map: texture,
      opacity: 0.96,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new Sprite(spriteMaterial);
    const height = 15;
    const width = (height * canvas.width) / canvas.height;
    sprite.scale.set(width, height, 1);
    sprite.center.set(0, 0);
    sprite.name = selector.replace(/^#/, '');
    initConfig(sprite, conf);
    return { spriteMaterial, sprite };
  }

  function createLightBeam(width, height, arc, color, conf) {
    const shape = createArcRect(width, height, arc);
    const geometry = new ExtrudeGeometry(shape, {
      steps: 4,
      depth: 1,
      bevelEnabled: false,
    });
    const bottomMaterial = new MeshBasicMaterial({ visible: false });
    const texture = createTexture('public/3d/gradient.png');
    const sideMaterial = new MeshBasicMaterial({
      map: texture,
      side: DoubleSide,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      color,
    });
    const mesh = new Mesh(geometry, [bottomMaterial, sideMaterial]);
    mesh.name = 'alert-beam';
    initConfig(mesh, conf);
    return mesh;
  }

  Object.assign(Gvo.prototype, {
    createGroup,
    createLayer,
    createClone,
    createImportModel,
    createEarth,
    createMachine,
    createFace,
    createTube,
    createText,
    createSpriteText,
    createLightBeam,
    ensureSpriteFont,
  });
};
