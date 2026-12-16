import * as THREE from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';

const extent = 2.85;
const size = 88;
const sources = [
  [-.22,.04,0,.94,1], [-.66,1.24,-.17,.71,-1], [1.32,.42,-.22,.81,1],
  [.38,-.98,.56,.81,-1], [-1.52,-.53,.1,.68,1], [-1.89,.78,.28,.22,-2], [1.83,-.93,-.33,.29,2]
];
const occluders = sources.map(() => new THREE.Vector4());
const material = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { occluders: { value: occluders } },
  vertexShader: `
    uniform vec4 occluders[${sources.length}];
    varying float visibility;
    varying vec3 direction;
    varying vec3 point;
    void main(){
      direction = normalMatrix * normal;
      point = (modelViewMatrix * vec4(position,1.)).xyz;
      visibility = 1.;
      for (int index=0; index<${sources.length}; index++) {
        vec3 delta = occluders[index].xyz - position * ${extent};
        float coverage = occluders[index].w / length(delta);
        float facing = dot(normalize(normal),normalize(delta));
        visibility -= .56 * coverage * coverage * max(0., facing + .28);
      }
      visibility = max(.38,visibility);
      gl_Position = projectionMatrix * vec4(point,1.);
    }`,
  fragmentShader: `
    varying float visibility;
    varying vec3 direction;
    varying vec3 point;
    float softbox(vec3 ray, vec3 axis, vec2 scale){
      vec3 center = normalize(axis);
      vec3 across = normalize(cross(center,vec3(0,1,0)));
      vec3 up = cross(across,center);
      vec2 uv = vec2(dot(ray,across),dot(ray,up))/scale;
      return exp(-dot(uv,uv))*smoothstep(.2,.8,dot(ray,center));
    }
    void main(){
      vec3 unit = normalize(direction) * (gl_FrontFacing ? 1. : -1.);
      vec3 ray = reflect(vec3(0,0,-1),unit);
      float light = dot(unit,normalize(vec3(-.55,.83,.44)));
      float warmth = smoothstep(-.95,1.2,point.y*.72-point.x*.53+light*.48);
      vec3 base = mix(vec3(.44,.31,.98),vec3(1.,.37,.54),smoothstep(.0,.68,warmth));
      base = mix(base,vec3(1.,.68,.4),smoothstep(.56,1.,warmth));
      vec3 color = base*(.6+.44*light)+vec3(.08,.02,.15);
      color += vec3(.12,.19,.31)*smoothstep(.28,.99,light);
      color += vec3(.28,.15,.46)*smoothstep(.36,.88,unit.x);
      color += vec3(.58,.13,.23)*pow(max(0.,-unit.y),5.);
      color += vec3(.54,.65,1.)*softbox(ray,vec3(.85,.36,-.65),vec2(.24,.81));
      color += vec3(1.,.55,.34)*softbox(ray,vec3(-.8,.15,-.94),vec2(.26,.9));
      color += vec3(.45,.32,.82)*softbox(ray,vec3(.2,-.8,-.81),vec2(.85,.19));
      color += vec3(.28,.24,.31)*softbox(ray,vec3(-.58,.85,.58),vec2(.75,.44));
      color += vec3(.9,.91,.86)*softbox(ray,vec3(-.58,.85,.58),vec2(.36,.104));
      color += vec3(.6,.64,.92)*softbox(ray,vec3(.35,.91,-.21),vec2(.62,.115));
      color += vec3(.42,.39,.61)*pow(1.-clamp(unit.z,0.,1.),3.);
      gl_FragColor = vec4(color*visibility,1.);
    }`
});

export const surface = new THREE.Mesh(new THREE.BufferGeometry(), material);
surface.scale.setScalar(extent);
const extractor = new MarchingCubes(size, material, false, false, 70000);
const weights = Array.from({length:3}, () => new Float32Array(size));

function sample(center, radius) {
  const axes = center.toArray();
  axes.forEach((value, axis) => {
    for (let index = 0; index < size; index++) {
      const offset = (index * 2 / size - 1) * extent - value;
      weights[axis][index] = Math.exp(-1.65 * (offset / radius) ** 2);
    }
  });
  const [horizontal, vertical, depth] = weights;
  for (let slice = 0; slice < size; slice++) {
    for (let row = 0; row < size; row++) {
      const factor = 5.2 * depth[slice] * vertical[row];
      if (factor < .00001) continue;
      const start = (slice * size + row) * size;
      for (let column = 0; column < size; column++) {
        extractor.field[start + column] += factor * horizontal[column];
      }
    }
  }
}

export function rebuild(phase, level, orientation) {
  extractor.field.fill(0);
  extractor.normal_cache.fill(0);
  extractor.isolation = level;
  for (const [index, [left, height, depth, radius, rate]] of sources.entries()) {
    const angle = phase * rate;
    const center = new THREE.Vector3(
      left * Math.cos(angle) + depth * Math.sin(angle),
      height * (.8 + .2 * Math.cos(angle)) + .35 * Math.sin(angle),
      depth * Math.cos(angle) - left * Math.sin(angle)
    );
    center.applyQuaternion(orientation);
    sample(center, radius);
    occluders[index].set(center.x, center.y, center.z, radius * Math.sqrt(Math.log(5.2/level)/1.65));
  }
  extractor.update();
  const geometry = new THREE.BufferGeometry();
  for (const name of ['position','normal']) {
    const data = extractor.geometry.getAttribute(name).array.slice(0, extractor.count * 3);
    geometry.setAttribute(name, new THREE.BufferAttribute(data, 3));
  }
  surface.geometry.dispose();
  surface.geometry = geometry;
  return extractor.count / 3;
}

export const floor = new THREE.Mesh(new THREE.PlaneGeometry(40,40),new THREE.ShaderMaterial({
  transparent:true, depthWrite:false,
  vertexShader:`
    varying vec2 coord;
    void main(){
      coord = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
    }`,
  fragmentShader:`
    varying vec2 coord;
    void main(){
      vec2 cell = coord / .54;
      vec2 dist = abs(fract(cell-.5)-.5)/fwidth(cell);
      float line = 1.-smoothstep(.0,1.,min(dist.x,dist.y));
      float radius = length(coord);
      float shadow = .66 * exp(-.58*radius*radius);
      float grid = .18*line*(1.-smoothstep(2.,11.,radius));
      gl_FragColor = vec4(mix(vec3(.73,.61,.89),vec3(.045,.018,.11),shadow/(shadow+grid+.0001)),shadow+grid);
    }`
}));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -2.13;
