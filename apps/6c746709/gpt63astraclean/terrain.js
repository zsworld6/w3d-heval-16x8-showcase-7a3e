import * as THREE from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';

let seed = 49;
const simplex = new SimplexNoise({random: () => (seed = seed * 16807 % 2147483647) / 2147483647});
const noise = (east, south) => simplex.noise(east, south);
const palette = ['#082861','#0757a1','#009cbc','#19d0be','#b4f7d7'].map(hex => new THREE.Color(hex));

function relief(east, south, phase) {
  const warp = noise(east * .63, south * .63);
  const ridge = Math.sin(6.283 * east + phase + 1.65 * warp + 1.1 * Math.sin(south * 4));
  const swell = Math.cos(5.2 * south + 2.4 * east - phase + warp);
  let height = .53 * ridge + .39 * swell + .46 * noise(east, south);
  for (let octave = 2; octave <= 32; octave *= 2) {
    height += .44 * noise(east * octave + 5, south * octave) / octave;
  }
  return Math.tanh(height * 1.12);
}

function contourMaterial() {
  const material = new THREE.MeshLambertMaterial({vertexColors:true, side:THREE.DoubleSide});
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float elevation;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n elevation = position.y;');
    shader.fragmentShader = 'varying float elevation;\n' + shader.fragmentShader.replace(
      '#include <opaque_fragment>', `
        float level = elevation / 1.25;
        float slope = max(fwidth(level), 0.0001);
        float distanceToLine = abs(fract(level + 0.5) - 0.5) / slope;
        float strength = (1.0 - smoothstep(0.0, 0.86, distanceToLine)) * (1.0 - smoothstep(.3,.9,slope));
        outgoingLight = mix(outgoingLight, vec3(.52,1.,1.), .24 * strength);
        #include <opaque_fragment>`);
  };
  return material;
}

function makeSides(surface, segments, bottom) {
  const sides = new THREE.Group();
  const width = segments + 1;
  const edges = [index => index, index => index + segments * width,
    index => index * width, index => index * width + segments];
  const material = new THREE.MeshLambertMaterial({vertexColors:true, side:THREE.DoubleSide});
  for (const edge of edges) {
    const wall = new THREE.PlaneGeometry(1,1,segments,1);
    const colors = [];
    for (let row = 0; row <= 1; row++) {
      for (let column = 0; column < width; column++) {
        const index = edge(column);
        const top = new THREE.Vector3().fromBufferAttribute(surface.position,index);
        wall.attributes.position.setXYZ(column + width * row,top.x,row ? bottom : top.y,top.z);
        const color = new THREE.Color().fromBufferAttribute(surface.color,index);
        colors.push(...(row ? new THREE.Color('#061d40') : color.multiplyScalar(.45)).toArray());
      }
    }
    wall.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    wall.computeVertexNormals();
    sides.add(new THREE.Mesh(wall,material));
  }
  return sides;
}

function makeSea(bottom) {
  const water = new THREE.Group();
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(100,100), new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide,
    vertexShader:`varying vec2 coord;
      void main(){coord = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);}`,
    fragmentShader:`varying vec2 coord;
      void main(){
        vec2 cell = coord * 10.;
        vec2 dist = abs(fract(cell + .5) - .5) / fwidth(cell);
        float line = 1. - smoothstep(0.,1.,min(dist.x,dist.y));
        gl_FragColor = vec4(mix(vec3(.23,.82,.96),vec3(.85,1.,1.),line), .09 + .24 * line);
      }`
  }));
  plane.rotation.x = -Math.PI/2;
  plane.renderOrder = 2;
  water.add(plane);
  const box = new THREE.BoxGeometry(100,-bottom,100).translate(0,bottom/2,0);
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(box),new THREE.LineBasicMaterial({color:0x42c4d2,transparent:true,opacity:.8}));
  outline.renderOrder = 3;
  water.add(outline);
  box.clearGroups();
  box.setIndex([...box.index.array.slice(0,12),...box.index.array.slice(24)]);
  water.add(new THREE.Mesh(box,new THREE.MeshBasicMaterial({color:0x42cbea,transparent:true,opacity:.095,depthWrite:false,side:THREE.DoubleSide})));
  return water;
}

function makeShadow(bottom) {
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(140,140),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 coord;
      void main(){coord = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);}`,
    fragmentShader:`varying vec2 coord;
      void main(){
        float dist = length(max(abs(coord)-vec2(44.),0.));
        gl_FragColor = vec4(.04,.19,.3,.32 * exp(-dist*dist/155.));
      }`
  }));
  shadow.rotation.x = -Math.PI/2;
  shadow.position.y = bottom - 2;
  shadow.renderOrder = -1;
  return shadow;
}

export function generate({amplitude,wavelength,phase,resolution}) {
  const group = new THREE.Group();
  const depth = 2 * amplitude + 4;
  const bottom = -depth - 1;
  const geometry = new THREE.PlaneGeometry(100,100,resolution,resolution).rotateX(-Math.PI/2);
  const positions = geometry.attributes.position;
  const colors = [];
  const radians = THREE.MathUtils.degToRad(phase);
  for (let index = 0; index < positions.count; index++) {
    const east = positions.getX(index) / wavelength;
    const south = positions.getZ(index) / wavelength;
    const height = amplitude * relief(east,south,radians) - depth/2;
    positions.setY(index,height);
    const level = THREE.MathUtils.clamp((1 + height/depth) * 4.65 - .3,0,4);
    const band = Math.min(3,Math.floor(level));
    colors.push(...palette[band].clone().lerp(palette[band+1],level-band).toArray());
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const terrain = new THREE.Mesh(geometry,contourMaterial());
  const sea = makeSea(bottom);
  const sides = makeSides(geometry.attributes,resolution,bottom);
  group.add(sides,terrain,sea,makeShadow(bottom));
  return {group,terrain,sea,sides,depth};
}
