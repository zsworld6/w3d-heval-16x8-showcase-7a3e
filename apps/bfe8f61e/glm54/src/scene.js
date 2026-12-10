import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OBJECT_SPECS, OBJECT_ORDER } from './catalog.js';
import { ROOM } from './layout.js';

const PALETTE = {
  floor: 0xd2cec3,
  floorDark: 0xc8c4b9,
  wall: 0xe9e4da,
  wallSide: 0xe2ddd2,
  plinth: 0xa8d947,
  plinthTop: 0xc8f169,
  oak: 0xa87442,
  oakLight: 0xc19058,
  metal: 0x4c4e4b,
  ceramic: 0xe7e1d4,
  paper: 0xf4efe3,
  ink: 0x292b2a,
  rust: 0xb55d3d,
  cobalt: 0x355e7d,
  violet: 0x77708c,
};

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  draw(context, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeTerrazzoTexture() {
  return canvasTexture(1024, 1024, (context, width, height) => {
    context.fillStyle = '#d8d4c8';
    context.fillRect(0, 0, width, height);

    const chips = ['#b7b1a4', '#c9c3b7', '#eee9df', '#a8a89d', '#e2ddd2', '#b9b5aa'];
    let seed = 41821;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 2600; i += 1) {
      const x = random() * width;
      const y = random() * height;
      const radius = 1.2 + random() * 5.8;
      context.save();
      context.translate(x, y);
      context.rotate(random() * Math.PI);
      context.fillStyle = chips[Math.floor(random() * chips.length)];
      context.globalAlpha = 0.35 + random() * 0.5;
      context.beginPath();
      const sides = 4 + Math.floor(random() * 4);
      for (let side = 0; side < sides; side += 1) {
        const angle = (side / sides) * Math.PI * 2;
        const r = radius * (0.6 + random() * 0.65);
        const px = Math.cos(angle) * r;
        const py = Math.sin(angle) * r;
        if (side === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      context.restore();
    }

    context.globalAlpha = 0.1;
    context.strokeStyle = '#8c877c';
    for (let i = 0; i < 7; i += 1) {
      context.beginPath();
      context.moveTo(0, i * 150 + 30);
      context.bezierCurveTo(300, i * 150 + 90, 700, i * 150 - 30, 1024, i * 150 + 60);
      context.stroke();
    }
  });
}

function makeArtworkTexture(style = 0) {
  return canvasTexture(768, 960, (context, width, height) => {
    if (style === 0) {
      const gradient = context.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, '#d7e5ea');
      gradient.addColorStop(0.55, '#edf1ec');
      gradient.addColorStop(1, '#b8c9c4');
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);
      context.fillStyle = '#b65c3c';
      context.beginPath();
      context.ellipse(width * 0.55, height * 0.58, width * 0.29, height * 0.3, -0.18, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#272d2b';
      context.beginPath();
      context.arc(width * 0.38, height * 0.38, width * 0.15, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#252a29';
      context.lineWidth = 8;
      context.beginPath();
      context.moveTo(width * 0.15, height * 0.75);
      context.bezierCurveTo(width * 0.4, height * 0.6, width * 0.57, height * 0.92, width * 0.88, height * 0.56);
      context.stroke();
      context.fillStyle = 'rgba(246,242,229,.8)';
      context.fillRect(width * 0.18, height * 0.16, width * 0.18, height * 0.08);
    } else if (style === 1) {
      context.fillStyle = '#e9e3d5';
      context.fillRect(0, 0, width, height);
      context.fillStyle = '#d1a84e';
      context.beginPath();
      context.moveTo(0, height);
      context.lineTo(width * 0.24, height * 0.18);
      context.lineTo(width * 0.52, height);
      context.closePath();
      context.fill();
      context.fillStyle = '#292b2a';
      context.fillRect(width * 0.5, 0, width * 0.5, height);
      context.fillStyle = '#e9e3d5';
      context.beginPath();
      context.arc(width * 0.72, height * 0.43, width * 0.19, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#d1a54e';
      context.lineWidth = 22;
      context.beginPath();
      context.moveTo(width * 0.58, height * 0.75);
      context.lineTo(width * 0.88, height * 0.75);
      context.stroke();
    } else {
      context.fillStyle = '#d9dce8';
      context.fillRect(0, 0, width, height);
      context.fillStyle = '#73708b';
      context.beginPath();
      context.moveTo(width * 0.12, height * 0.82);
      context.bezierCurveTo(width * 0.1, height * 0.22, width * 0.38, height * 0.06, width * 0.54, height * 0.36);
      context.bezierCurveTo(width * 0.63, height * 0.54, width * 0.48, height * 0.74, width * 0.66, height * 0.9);
      context.closePath();
      context.fill();
      context.fillStyle = '#d3a13f';
      context.beginPath();
      context.arc(width * 0.68, height * 0.27, width * 0.13, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#32343b';
      context.lineWidth = 6;
      context.beginPath();
      context.moveTo(width * 0.15, height * 0.13);
      context.lineTo(width * 0.83, height * 0.13);
      context.stroke();
    }
  });
}

function makeLabelTexture(title, subtitle) {
  return canvasTexture(512, 256, (context, width, height) => {
    context.fillStyle = '#f4f0e7';
    context.fillRect(0, 0, width, height);
    context.strokeStyle = '#d5d0c5';
    context.lineWidth = 4;
    context.strokeRect(6, 6, width - 12, height - 12);
    context.fillStyle = '#242626';
    context.font = '600 37px Arial, sans-serif';
    context.fillText(title, 38, 92);
    context.fillStyle = '#77776f';
    context.font = '22px Arial, sans-serif';
    context.fillText(subtitle, 38, 139);
    context.fillStyle = '#a8d947';
    context.fillRect(38, 170, 55, 5);
    context.fillStyle = '#55564f';
    context.font = '17px monospace';
    context.fillText('ATELIER INDEX / 03', 38, 211);
  });
}

function makePlaqueTexture() {
  return canvasTexture(1024, 256, (context, width, height) => {
    context.fillStyle = '#eae6dc';
    context.fillRect(0, 0, width, height);
    context.fillStyle = '#242626';
    context.font = '600 57px Arial, sans-serif';
    context.fillText('Still / Moving', 54, 104);
    context.fillStyle = '#706f68';
    context.font = '30px Arial, sans-serif';
    context.fillText('A study of balance in the North Wing', 54, 160);
    context.fillStyle = '#a8d947';
    context.fillRect(54, 190, 82, 7);
    context.fillStyle = '#565750';
    context.font = '23px monospace';
    context.fillText('10 DEC — 28 FEB / GALLERY 03', 54, 227);
  });
}

function createMaterial(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.76,
    metalness: 0.02,
    ...options,
  });
}

function mesh(geometry, material, { position, rotation, scale, receive = true, cast = true } = {}) {
  const result = new THREE.Mesh(geometry, material);
  if (position) result.position.set(...position);
  if (rotation) result.rotation.set(...rotation);
  if (scale) result.scale.set(...scale);
  result.castShadow = cast;
  result.receiveShadow = receive;
  return result;
}

function rounded(width, height, depth, radius = 0.05, segments = 3) {
  return new RoundedBoxGeometry(width, height, depth, segments, radius);
}

function buildRoom(scene) {
  const room = new THREE.Group();
  room.name = 'room-shell';
  scene.add(room);

  const floorTexture = makeTerrazzoTexture();
  floorTexture.wrapS = THREE.RepeatWrapping;
  floorTexture.wrapT = THREE.RepeatWrapping;
  floorTexture.repeat.set(4, 3);

  const floorMaterial = new THREE.MeshStandardMaterial({
    color: PALETTE.floor,
    map: floorTexture,
    roughness: 0.82,
    metalness: 0,
  });
  const floor = mesh(new THREE.BoxGeometry(ROOM.width + 0.3, 0.22, ROOM.depth + 0.3), floorMaterial, {
    position: [0, -0.11, 0],
    cast: false,
  });
  floor.name = 'ground-floor';
  room.add(floor);

  const skirtingMaterial = createMaterial(0xb9b5aa, { roughness: 0.62 });
  const wallMaterial = createMaterial(PALETTE.wall, { roughness: 0.94 });
  const sideWallMaterial = createMaterial(PALETTE.wallSide, { roughness: 0.94 });

  const rearWall = mesh(new THREE.BoxGeometry(ROOM.width + 0.3, ROOM.height, 0.24), wallMaterial, {
    position: [0, ROOM.height / 2, -ROOM.depth / 2 - 0.12],
    cast: false,
  });
  rearWall.name = 'rear-wall';
  room.add(rearWall);

  const leftWall = mesh(new THREE.BoxGeometry(0.24, ROOM.height, ROOM.depth + 0.3), sideWallMaterial, {
    position: [-ROOM.width / 2 - 0.12, ROOM.height / 2, 0],
    cast: false,
  });
  leftWall.name = 'left-wall';
  room.add(leftWall);

  const rightWall = mesh(new THREE.BoxGeometry(0.24, ROOM.height, ROOM.depth + 0.3), sideWallMaterial, {
    position: [ROOM.width / 2 + 0.12, ROOM.height / 2, 0],
    cast: false,
  });
  rightWall.name = 'right-wall';
  room.add(rightWall);



  const skirting = new THREE.Group();
  const rearSkirting = mesh(new THREE.BoxGeometry(ROOM.width, 0.1, 0.045), skirtingMaterial, {
    position: [0, 0.05, -ROOM.depth / 2 + 0.025],
    cast: false,
  });
  const leftSkirting = mesh(new THREE.BoxGeometry(0.045, 0.1, ROOM.depth), skirtingMaterial, {
    position: [-ROOM.width / 2 + 0.025, 0.05, 0],
    cast: false,
  });
  const rightSkirting = mesh(new THREE.BoxGeometry(0.045, 0.1, ROOM.depth), skirtingMaterial, {
    position: [ROOM.width / 2 - 0.025, 0.05, 0],
    cast: false,
  });
  skirting.add(rearSkirting, leftSkirting, rightSkirting);
  room.add(skirting);

  const doorMaterial = createMaterial(0x9b9c93, { roughness: 0.58 });
  const door = mesh(rounded(1.65, 2.65, 0.08, 0.02), doorMaterial, {
    position: [4.7, 1.325, -ROOM.depth / 2 + 0.05],
    cast: false,
  });
  room.add(door);
  const doorInset = mesh(new THREE.PlaneGeometry(1.38, 2.4), createMaterial(0xb8b8ae, { roughness: 0.7 }), {
    position: [4.7, 1.34, -ROOM.depth / 2 + 0.095],
    cast: false,
  });
  room.add(doorInset);
  const handle = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.18, 12), createMaterial(0x3e3f3c, { metalness: 0.7, roughness: 0.3 }), {
    position: [4.1, 1.03, -ROOM.depth / 2 + 0.14],
    rotation: [Math.PI / 2, 0, 0],
    cast: false,
  });
  room.add(handle);

  const plaque = mesh(new THREE.PlaneGeometry(1.55, 0.39), new THREE.MeshBasicMaterial({ map: makePlaqueTexture() }), {
    position: [-4.65, 2.35, -ROOM.depth / 2 + 0.015],
    cast: false,
    receive: false,
  });
  room.add(plaque);

  const ceilingBeamMaterial = createMaterial(0x8d8c83, { roughness: 0.65 });
  for (const x of [-3.1, 0, 3.1]) {
    const beam = mesh(new THREE.BoxGeometry(0.11, 0.12, ROOM.depth - 0.4), ceilingBeamMaterial, {
      position: [x, 4.06, 0],
      cast: false,
    });
    room.add(beam);
  }

  const track = mesh(new THREE.BoxGeometry(ROOM.width - 1.2, 0.045, 0.06), createMaterial(0x4d4f4c, { metalness: 0.5 }), {
    position: [0, 3.91, -2.4],
    cast: false,
  });
  room.add(track);

  const sideWallPanelMaterial = createMaterial(0xddd8cc, { roughness: 0.9 });
  const rightReveal = mesh(new THREE.BoxGeometry(0.035, 2.4, 2.1), sideWallPanelMaterial, {
    position: [ROOM.width / 2 - 0.018, 1.38, -1.5],
    cast: false,
  });
  room.add(rightReveal);
  const rightRevealLine = mesh(new THREE.BoxGeometry(0.045, 0.035, 1.8), createMaterial(0x8e8b81, { roughness: 0.8 }), {
    position: [ROOM.width / 2 - 0.04, 1.75, -1.5],
    cast: false,
  });
  room.add(rightRevealLine);

  const floorMedallion = new THREE.Mesh(
    new THREE.RingGeometry(0.58, 0.61, 64),
    new THREE.MeshBasicMaterial({ color: 0x9b988d, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
  );
  floorMedallion.rotation.x = -Math.PI / 2;
  floorMedallion.position.set(0, 0.012, 1.9);
  room.add(floorMedallion);

  const bulbMaterial = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });
  for (const x of [-4.7, -2.35, 0, 2.35, 4.7]) {
    const can = mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.18, 16), createMaterial(0x393b38, { metalness: 0.55, roughness: 0.38 }), {
      position: [x, 3.79, -2.4],
      rotation: [0.28, 0, 0],
      cast: false,
    });
    const bulb = mesh(new THREE.CircleGeometry(0.052, 16), bulbMaterial, {
      position: [x, 3.7, -2.37],
      rotation: [Math.PI / 2 + 0.28, 0, 0],
      cast: false,
      receive: false,
    });
    room.add(can, bulb);
  }

  return room;
}

function createPlinthAssembly() {
  const group = new THREE.Group();
  group.name = 'plinth-assembly';

  const baseMaterial = createMaterial(PALETTE.plinth, { roughness: 0.58 });
  const topMaterial = createMaterial(PALETTE.plinthTop, { roughness: 0.5 });

  const plinth = mesh(rounded(1.86, 1.12, 0.96, 0.055), baseMaterial, {
    position: [0, 0.56, 0.16],
  });
  plinth.name = 'plinth-base';
  plinth.userData.isTopLevelChild = true;
  group.add(plinth);

  const plinthTop = mesh(rounded(1.9, 0.055, 1, 0.025), topMaterial, {
    position: [0, 1.147, 0.16],
  });
  group.add(plinthTop);

  const inset = mesh(new THREE.BoxGeometry(1.74, 0.015, 0.82), createMaterial(0x93b837, { roughness: 0.7 }), {
    position: [0, 1.179, 0.16],
    cast: false,
  });
  group.add(inset);

  const panelGroup = new THREE.Group();
  panelGroup.name = 'display-panel';
  panelGroup.position.set(0, 0, -0.52);
  panelGroup.userData.isTopLevelChild = true;
  group.add(panelGroup);

  const panelBack = mesh(rounded(1.78, 2.44, 0.14, 0.035), createMaterial(0xeee9de, { roughness: 0.85 }), {
    position: [0, 1.28, 0],
  });
  panelGroup.add(panelBack);

  const panelShadow = mesh(new THREE.BoxGeometry(1.8, 2.46, 0.035), createMaterial(0xb9b4a8, { roughness: 0.9 }), {
    position: [0, 1.28, 0.07],
    cast: false,
  });
  panelGroup.add(panelShadow);

  const artworkMaterial = new THREE.MeshStandardMaterial({
    map: makeArtworkTexture(0),
    roughness: 0.86,
    metalness: 0,
  });
  const artwork = mesh(new THREE.PlaneGeometry(1.24, 1.58), artworkMaterial, {
    position: [0, 1.35, 0.09],
    cast: false,
  });
  artwork.name = 'artwork';
  artwork.userData.isTopLevelChild = true;
  panelGroup.add(artwork);

  const frameMaterial = createMaterial(0x343633, { roughness: 0.6 });
  const frameParts = [
    [1.38, 0.055, 0.055, 0, 2.16, 0.08],
    [1.38, 0.055, 0.055, 0, 0.54, 0.08],
    [0.055, 1.67, 0.055, -0.66, 1.35, 0.08],
    [0.055, 1.67, 0.055, 0.66, 1.35, 0.08],
  ];
  for (const [w, h, d, x, y, z] of frameParts) {
    panelGroup.add(mesh(rounded(w, h, d, 0.01), frameMaterial, { position: [x, y, z] }));
  }

  const caption = mesh(new THREE.PlaneGeometry(0.48, 0.24), new THREE.MeshBasicMaterial({ map: makeLabelTexture('Still / Moving', 'Hana Okabe, 2026') }), {
    position: [0, 0.3, 0.095],
    cast: false,
  });
  panelGroup.add(caption);

  const sculpture = new THREE.Group();
  sculpture.name = 'sculpture';
  sculpture.position.set(0, 1.19, 0.18);
  sculpture.userData.isTopLevelChild = true;
  group.add(sculpture);

  const ceramicMaterial = createMaterial(PALETTE.ceramic, { roughness: 0.48 });
  const lowerStone = mesh(new THREE.SphereGeometry(0.28, 32, 20), ceramicMaterial, {
    position: [-0.18, 0.22, 0],
    scale: [1.1, 0.75, 1],
  });
  const upperStone = mesh(new THREE.SphereGeometry(0.19, 28, 18), createMaterial(0xd8c7a9, { roughness: 0.55 }), {
    position: [0.04, 0.49, 0.02],
    scale: [0.95, 1.3, 0.85],
    rotation: [0.2, 0, -0.2],
  });
  const ring = mesh(new THREE.TorusGeometry(0.34, 0.022, 10, 48), createMaterial(0xc78b42, { metalness: 0.58, roughness: 0.28 }), {
    position: [0.06, 0.62, -0.02],
    rotation: [0.8, 0.2, 0.2],
  });
  sculpture.add(lowerStone, upperStone, ring);

  return group;
}

function createWallPanels() {
  const group = new THREE.Group();
  group.name = 'wall-panels';

  const wall = new THREE.Group();
  wall.name = 'display-wall';
  wall.userData.isTopLevelChild = true;
  group.add(wall);

  const wallMaterial = createMaterial(0xe6e0d5, { roughness: 0.92 });
  const core = mesh(rounded(3.36, 2.86, 0.34, 0.025), wallMaterial, {
    position: [0, 1.43, 0],
  });
  wall.add(core);

  const footLeft = mesh(rounded(0.5, 0.09, 0.6, 0.025), createMaterial(0x777870, { roughness: 0.6 }), {
    position: [-1.18, 0.045, 0],
  });
  const footRight = footLeft.clone();
  footRight.position.x = 1.18;
  wall.add(footLeft, footRight);

  const leftArt = new THREE.Group();
  leftArt.name = 'artwork-left';
  leftArt.userData.isTopLevelChild = true;
  leftArt.position.set(-0.79, 1.55, 0.19);
  group.add(leftArt);
  leftArt.add(mesh(rounded(1.16, 1.44, 0.08, 0.015), createMaterial(0x3a3b38, { roughness: 0.55 }), { position: [0, 0, 0] }));
  leftArt.add(mesh(new THREE.PlaneGeometry(1.02, 1.29), new THREE.MeshStandardMaterial({ map: makeArtworkTexture(1), roughness: 0.85 }), {
    position: [0, 0, 0.045],
    cast: false,
  }));

  const rightArt = new THREE.Group();
  rightArt.name = 'artwork-right';
  rightArt.userData.isTopLevelChild = true;
  rightArt.position.set(0.79, 1.55, 0.19);
  group.add(rightArt);
  rightArt.add(mesh(rounded(1.16, 1.44, 0.08, 0.015), createMaterial(0x343633, { roughness: 0.55 })));
  rightArt.add(mesh(new THREE.PlaneGeometry(1.02, 1.29), new THREE.MeshStandardMaterial({ map: makeArtworkTexture(2), roughness: 0.85 }), {
    position: [0, 0, 0.045],
    cast: false,
  }));

  const artLabel = mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: makeLabelTexture('Field Notes', 'Two studies, 2025') }), {
    position: [0, 0.52, 0.185],
    cast: false,
  });
  group.add(artLabel);

  return group;
}

function createBench() {
  const group = new THREE.Group();
  group.name = 'gallery-bench';

  const seatGroup = new THREE.Group();
  seatGroup.name = 'seat';
  seatGroup.userData.isTopLevelChild = true;
  group.add(seatGroup);

  const woodTexture = canvasTexture(512, 256, (context, width, height) => {
    context.fillStyle = '#b07b47';
    context.fillRect(0, 0, width, height);
    let seed = 77213;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 55; i += 1) {
      context.strokeStyle = `rgba(${80 + random() * 45}, ${45 + random() * 25}, ${20 + random() * 15}, ${0.08 + random() * 0.13})`;
      context.lineWidth = 1 + random() * 3;
      context.beginPath();
      const y = random() * height;
      context.moveTo(0, y);
      context.bezierCurveTo(width * 0.3, y + random() * 18, width * 0.7, y - random() * 18, width, y + random() * 8);
      context.stroke();
    }
  });
  woodTexture.wrapS = THREE.RepeatWrapping;
  woodTexture.wrapT = THREE.RepeatWrapping;
  woodTexture.repeat.set(2, 1);

  const seatMaterial = new THREE.MeshStandardMaterial({ map: woodTexture, color: 0xe0b37c, roughness: 0.5 });
  const slatMaterial = createMaterial(0x9b6a3c, { roughness: 0.52 });

  const seat = mesh(rounded(2.44, 0.13, 0.62, 0.045), seatMaterial, {
    position: [0, 0.49, 0],
  });
  seatGroup.add(seat);

  for (let i = 0; i < 4; i += 1) {
    const groove = mesh(new THREE.BoxGeometry(2.28, 0.008, 0.012), slatMaterial, {
      position: [0, 0.557, -0.24 + i * 0.16],
      cast: false,
    });
    seatGroup.add(groove);
  }

  const frame = new THREE.Group();
  frame.name = 'frame';
  frame.userData.isTopLevelChild = true;
  group.add(frame);

  const frameMaterial = createMaterial(0x4d4e49, { metalness: 0.62, roughness: 0.38 });
  const legGeometry = rounded(0.075, 0.46, 0.075, 0.012);
  for (const x of [-0.91, 0.91]) {
    for (const z of [-0.19, 0.19]) {
      const leg = mesh(legGeometry, frameMaterial, { position: [x, 0.23, z] });
      frame.add(leg);
    }
  }
  const crossBar = mesh(new THREE.BoxGeometry(1.84, 0.055, 0.055), frameMaterial, {
    position: [0, 0.12, 0],
  });
  frame.add(crossBar);
  const footGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.018, 12);
  for (const x of [-0.91, 0.91]) {
    for (const z of [-0.19, 0.19]) {
      frame.add(mesh(footGeo, createMaterial(0x30312f, { metalness: 0.5 }), {
        position: [x, 0.009, z],
        cast: false,
      }));
    }
  }

  return group;
}

function createLightingRig() {
  const group = new THREE.Group();
  group.name = 'lighting-rig';

  const metalMaterial = createMaterial(0x4e504b, { metalness: 0.6, roughness: 0.42 });
  const lampMaterial = createMaterial(0x343531, { metalness: 0.48, roughness: 0.5 });
  const lensMaterial = new THREE.MeshStandardMaterial({
    color: 0xfff2c9,
    emissive: 0xffe6a3,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  function makeFixture(name, x) {
    const fixture = new THREE.Group();
    fixture.name = name;
    fixture.userData.isTopLevelChild = true;
    fixture.position.x = x;
    group.add(fixture);

    const hub = mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.12, 16), metalMaterial, { position: [0, 0.75, 0] });
    fixture.add(hub);

    const legGeometry = new THREE.CylinderGeometry(0.021, 0.024, 1.02, 8);
    for (let i = 0; i < 3; i += 1) {
      const angle = (i / 3) * Math.PI * 2 + Math.PI / 6;
      const leg = mesh(legGeometry, metalMaterial);
      leg.position.set(Math.cos(angle) * 0.27, 0.36, Math.sin(angle) * 0.27);
      leg.rotation.z = -Math.cos(angle) * 0.48;
      leg.rotation.x = Math.sin(angle) * 0.48;
      fixture.add(leg);

      const foot = mesh(new THREE.CylinderGeometry(0.038, 0.045, 0.035, 10), createMaterial(0x252624, { roughness: 0.65 }), {
        position: [Math.cos(angle) * 0.48, 0.018, Math.sin(angle) * 0.48],
        cast: false,
      });
      fixture.add(foot);
    }

    const stem = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.32, 8), metalMaterial, {
      position: [0, 0.98, 0],
    });
    fixture.add(stem);

    const yoke = mesh(new THREE.TorusGeometry(0.15, 0.018, 8, 24, Math.PI), metalMaterial, {
      position: [0, 1.2, 0],
      rotation: [0, Math.PI / 2, Math.PI],
    });
    fixture.add(yoke);

    const body = mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.36, 20), lampMaterial, {
      position: [0, 1.19, 0],
      rotation: [Math.PI / 2 - 0.18, 0, 0],
    });
    fixture.add(body);

    const lens = mesh(new THREE.CircleGeometry(0.125, 20), lensMaterial, {
      position: [0, 1.19, 0.185],
      rotation: [-0.18, 0, 0],
      cast: false,
      receive: false,
    });
    fixture.add(lens);

    const handle = mesh(new THREE.TorusGeometry(0.11, 0.012, 6, 18, Math.PI), metalMaterial, {
      position: [0, 1.34, -0.01],
      rotation: [0, 0, 0],
    });
    fixture.add(handle);

    return fixture;
  }

  makeFixture('fixture-left', -0.7);
  makeFixture('fixture-right', 0.7);

  const cableMaterial = createMaterial(0x292a28, { roughness: 0.75 });
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.7, 0.06, 0.1),
    new THREE.Vector3(-0.25, 0.035, 0.34),
    new THREE.Vector3(0.22, 0.03, 0.37),
    new THREE.Vector3(0.7, 0.06, 0.12),
  ]);
  const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.011, 6, false), cableMaterial);
  cable.castShadow = false;
  group.add(cable);

  return group;
}

export function createGallery(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const backdropTexture = canvasTexture(512, 512, (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, '#efede6');
    gradient.addColorStop(0.55, '#e6e3da');
    gradient.addColorStop(1, '#d9d5ca');
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    const glow = context.createRadialGradient(width * 0.42, height * 0.3, 20, width * 0.42, height * 0.3, width * 0.75);
    glow.addColorStop(0, 'rgba(255,253,246,.5)');
    glow.addColorStop(1, 'rgba(255,253,246,0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
  });
  backdropTexture.colorSpace = THREE.SRGBColorSpace;
  scene.background = backdropTexture;

  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 80);
  camera.position.set(9.7, 14.35, 14.37);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.8, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 4.2;
  controls.maxDistance = 30;
  controls.maxPolarAngle = Math.PI / 2 - 0.035;
  controls.minPolarAngle = 0.22;
  controls.enablePan = false;
  controls.rotateSpeed = 0.6;
  controls.zoomSpeed = 0.75;
  controls.update();

  const pmrem = new THREE.PMREMGenerator(renderer);
  const environmentScene = new RoomEnvironment(renderer);
  scene.environment = pmrem.fromScene(environmentScene, 0.04).texture;
  environmentScene.dispose();
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xf7f4eb, 0x6d685e, 1.05);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff3de, 1.9);
  sun.position.set(5.5, 8.5, 6.5);
  sun.castShadow = true;
  const shadowMapSize = window.innerWidth < 760 ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 28;
  sun.shadow.camera.left = -9;
  sun.shadow.camera.right = 9;
  sun.shadow.camera.top = 9;
  sun.shadow.camera.bottom = -9;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 4;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0xdfe8f0, 0.45);
  fill.position.set(-7, 5, 4);
  scene.add(fill);

  const rearGlow = new THREE.PointLight(0xffe7bd, 10, 8, 2);
  rearGlow.position.set(0, 3.2, -3.4);
  scene.add(rearGlow);

  const room = buildRoom(scene);


  const objects = new Map();
  const factories = {
    'plinth-assembly': createPlinthAssembly,
    'wall-panels': createWallPanels,
    'gallery-bench': createBench,
    'lighting-rig': createLightingRig,
  };

  for (const id of OBJECT_ORDER) {
    const object = factories[id]();
    objects.set(id, object);
    scene.add(object);
  }

  scene.traverse((child) => {
    if (!child.material) return;
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of materials) {
      if ('envMapIntensity' in material) material.envMapIntensity = 0.32;
    }
  });

  const selectionMaterial = new THREE.LineBasicMaterial({
    color: 0x52641f,
    transparent: true,
    opacity: 0.8,
    depthTest: false,
  });
  const selectionOutline = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
    selectionMaterial,
  );
  selectionOutline.renderOrder = 20;
  selectionOutline.visible = false;
  scene.add(selectionOutline);

  function fitSelection(object) {
    if (!object || !object.visible) {
      selectionOutline.visible = false;
      return;
    }
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    selectionOutline.position.copy(center);
    selectionOutline.scale.set(size.x + 0.08, size.y + 0.08, size.z + 0.08);
    selectionOutline.visible = true;
  }

  function applyLayout(layout) {
    for (const id of OBJECT_ORDER) {
      const item = layout[id];
      const object = objects.get(id);
      object.position.set(item.x, 0, item.z);
      object.rotation.y = THREE.MathUtils.degToRad(item.rotationY);
      object.visible = item.visible;
    }
    fitSelection(objects.get('plinth-assembly'));
  }

  const boundsGroup = new THREE.Group();
  boundsGroup.name = 'room-bounds-helper';
  scene.add(boundsGroup);

  const boundsGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(ROOM.minX, 0.016, ROOM.minZ),
    new THREE.Vector3(ROOM.maxX, 0.016, ROOM.minZ),
    new THREE.Vector3(ROOM.maxX, 0.016, ROOM.minZ),
    new THREE.Vector3(ROOM.maxX, 0.016, ROOM.maxZ),
    new THREE.Vector3(ROOM.maxX, 0.016, ROOM.maxZ),
    new THREE.Vector3(ROOM.minX, 0.016, ROOM.maxZ),
    new THREE.Vector3(ROOM.minX, 0.016, ROOM.maxZ),
    new THREE.Vector3(ROOM.minX, 0.016, ROOM.minZ),
  ]);
  const boundsLine = new THREE.LineSegments(boundsGeometry, new THREE.LineBasicMaterial({
    color: 0x7f875b,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  }));
  boundsGroup.add(boundsLine);

  const crossMaterial = new THREE.LineBasicMaterial({ color: 0x8d8b76, transparent: true, opacity: 0.22 });
  const cross = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.017, ROOM.minZ),
    new THREE.Vector3(0, 0.017, ROOM.maxZ),
    new THREE.Vector3(ROOM.minX, 0.017, 0),
    new THREE.Vector3(ROOM.maxX, 0.017, 0),
  ]);
  boundsGroup.add(new THREE.LineSegments(cross, crossMaterial));

  const markerGeometry = new THREE.CircleGeometry(0.035, 12);
  const markerMaterial = new THREE.MeshBasicMaterial({ color: 0x9eac74, transparent: true, opacity: 0.65, depthWrite: false });
  for (const x of [ROOM.minX, ROOM.maxX]) {
    for (const z of [ROOM.minZ, ROOM.maxZ]) {
      const marker = new THREE.Mesh(markerGeometry, markerMaterial);
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(x, 0.019, z);
      boundsGroup.add(marker);
    }
  }

  function setBoundsVisible(visible) {
    boundsGroup.visible = visible;
  }

  const views = {
    overview: {
      position: new THREE.Vector3(9.7, 14.35, 14.37),
      target: new THREE.Vector3(0, 0.8, 0),
    },
    person: {
      position: new THREE.Vector3(4.6, 1.55, 3.55),
      target: new THREE.Vector3(-0.25, 1.28, -1.7),
    },
  };

  let activeView = 'overview';
  let cameraTween = null;

  function goToView(name, immediate = false) {
    const view = views[name];
    if (!view) return;
    activeView = name;
    if (immediate) {
      camera.position.copy(view.position);
      controls.target.copy(view.target);
      controls.update();
      cameraTween = null;
      return;
    }
    cameraTween = {
      start: performance.now(),
      fromPosition: camera.position.clone(),
      fromTarget: controls.target.clone(),
      toPosition: view.position.clone(),
      toTarget: view.target.clone(),
      duration: 1100,
    };
  }

  function focusObject(object) {
    const box = new THREE.Box3().setFromObject(object);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z) * 0.65 + 0.7;
    const direction = new THREE.Vector3(0.7, 0.48, 0.85).normalize();
    cameraTween = {
      start: performance.now(),
      fromPosition: camera.position.clone(),
      fromTarget: controls.target.clone(),
      toPosition: center.clone().add(direction.multiplyScalar(radius * 2.6)),
      toTarget: center.clone(),
      duration: 900,
    };
    activeView = 'custom';
  }

  const clock = new THREE.Clock();

  function resize() {
    const width = canvas.clientWidth || canvas.parentElement.clientWidth;
    const height = canvas.clientHeight || canvas.parentElement.clientHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(height, 1);
    camera.fov = width < 600 ? 48 : 38;
    if (width < 600) {
      camera.position.set(10.55, 23.1, 10.55);
      controls.target.set(0, 1.8, 0);
    }
    camera.updateProjectionMatrix();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas.parentElement);
  resize();

  function easeInOutCubic(value) {
    return value < 0.5 ? 4 * value * value * value : 1 - Math.pow(-2 * value + 2, 3) / 2;
  }

  function updateCamera(now) {
    if (!cameraTween) return;
    const progress = Math.min((now - cameraTween.start) / cameraTween.duration, 1);
    const eased = easeInOutCubic(progress);
    camera.position.lerpVectors(cameraTween.fromPosition, cameraTween.toPosition, eased);
    controls.target.lerpVectors(cameraTween.fromTarget, cameraTween.toTarget, eased);
    if (progress >= 1) cameraTween = null;
  }

  function render() {
    const now = performance.now();
    updateCamera(now);
    controls.update();
    renderer.render(scene, camera);
  }

  function start() {
    renderer.setAnimationLoop(render);
  }

  function dispose() {
    renderer.setAnimationLoop(null);
    observer.disconnect();
    controls.dispose();
    scene.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) {
          if (material.map) material.map.dispose();
          material.dispose();
        }
      }
    });
    renderer.dispose();
  }

  return {
    scene,
    camera,
    renderer,
    controls,
    objects,
    room,
    applyLayout,
    fitSelection,
    setBoundsVisible,
    goToView,
    focusObject,
    start,
    dispose,
    get activeView() {
      return activeView;
    },
    get isTweening() {
      return cameraTween !== null;
    },
  };
}
