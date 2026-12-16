import * as THREE from 'three';

export const palette = {
  amber: '#ffb444', coral: '#ff706a', sky: '#50aaff',
  lilac: '#b193ff', ice: '#bceaff', mint: '#55e6bd'
};

export const eye = new THREE.Vector3(-0.36, 0.34, 1).normalize();
const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), eye).normalize();
const up = new THREE.Vector3().crossVectors(eye, right);
const bundles = [
  ['sky',   [-2, 2.7, 1.1, -3.1,-2.8, 2], [-3,-3,-1, 2, 1,-4]],
  ['lilac', [ 0, 4.7, 3.5, -1.6,-1.7, 3], [ 0, 1, 2, 1,-1,-3]],
  ['amber', [-3,-1.7, 0.2,  4.7, 4.1, 0], [-4,-2, 3, 2,-2,-4]],
  ['coral', [-4,-3.3,-1.3,  2.3, 2.8,-1], [-3,-1, 4, 3, 1,-2]],
  ['ice',   [ 2, 2.8,-1.6, -4.5,-1.6, 2], [ 1, 3, 1,-2,-3, 1]],
  ['mint',  [ 1, 1.1,-3.1, -4.6,-0.5, 3], [ 2, 4, 3, 1, 2, 3]]
];

function smooth(values, progress) {
  const position = progress * (values.length - 1);
  const index = THREE.MathUtils.clamp(Math.floor(position), 0, values.length - 2);
  const fraction = position - index;
  const start = values[index];
  const end = values[index + 1];
  const slopeIn = (end - (values[index - 1] ?? 2 * start - end)) / 2;
  const slopeOut = ((values[index + 2] ?? 2 * end - start) - start) / 2;
  return start + fraction * (slopeIn + fraction * (3 * (end - start) - 2 * slopeIn - slopeOut + fraction * (2 * (start - end) + slopeIn + slopeOut)));
}

const vertexShader = `
  varying vec2 coord;
  varying vec3 face;
  void main() {
    coord = uv;
    face = normalMatrix * normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }`;

const fragmentShader = `
  varying vec2 coord;
  varying vec3 face;
  uniform vec3 tone;
  uniform float phase, highlight;
  void main() {
    vec3 surface = normalize(face);
    float light = abs(dot(surface, normalize(vec3(-.25,.62,.75))));
    float sheen = pow(abs(dot(surface,normalize(vec3(-.25,.32,1.)))),12.);
    float wave = .5 + .5*cos(coord.x*17.+phase);
    float edge = min(coord.y,1.-coord.y);
    float rim = 1.-smoothstep(.0,max(.08,fwidth(coord.y)*.86),edge);
    float shade = .47+.37*light+.16*wave+.08*coord.y;
    vec3 color = pow(tone,vec3(1.35)) * shade;
    color += tone * (.14*sheen + .10*rim);
    color = mix(color, vec3(1.), .24*rim + .16*sheen + .1*coord.y*wave);
    float border = 1.-smoothstep(.0, max(.12,fwidth(coord.y)*1.8),edge);
    color = mix(color,vec3(1.),highlight*(.21+.79*border));
    gl_FragColor = vec4(color,1.);
  }`;

function makeRibbon(bundle, lane) {
  const [base, heights, depths] = bundles[bundle];
  const offset = lane - 3.5;
  const phase = bundle * 1.63 + offset * .16;
  const segments = 180;
  const points = [];
  let length = 0;
  for (let step = 0; step <= segments; step++) {
    const progress = step / segments;
    const travel = progress + offset * .009 * Math.sin(progress * 6 + bundle);
    const horizontal = 24 * (progress - .5) + offset * .29 + .66 * Math.cos(phase * 2 + progress * 4);
    const vertical = smooth(heights, travel) + offset * (.32 + .09 * Math.sin(9 * progress + bundle)) + .15 * Math.cos(phase + progress * 12);
    const depth = smooth(depths, travel) + offset * .32 * Math.cos(phase + progress * 5);
    const point = right.clone().multiplyScalar(horizontal).addScaledVector(up, vertical).addScaledVector(eye, depth);
    if (step) length += point.distanceTo(points[step - 1]);
    points.push(point);
  }
  const vertices = [], coords = [], indices = [];
  for (let step = 0; step <= segments; step++) {
    const progress = step / segments;
    const tangent = points[Math.min(segments, step + 1)].clone().sub(points[Math.max(0, step - 1)]).normalize();
    const across = new THREE.Vector3().crossVectors(eye, tangent).normalize();
    const twist = .94 * Math.sin(phase + progress * 9) + .28 * Math.sin(progress * 15 + phase);
    across.applyAxisAngle(tangent, twist).multiplyScalar(.127 + .025 * Math.sin(phase + 5 * progress));
    for (const side of [0, 1]) {
      vertices.push(...points[step].clone().addScaledVector(across, side * 2 - 1).toArray());
      coords.push(progress, side);
    }
    const first = step * 2;
    if (step < segments) indices.push(first, first+2, first+1, first+1, first+2, first+3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const uniforms = { tone: { value: new THREE.Color() }, phase: { value: phase }, highlight: { value: 0 } };
  const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  const ribbon = { id: bundle * 8 + lane + 1, points, base, length, mesh, uniforms };
  recolor(ribbon, base);
  return ribbon;
}

export function recolor(ribbon, color) {
  ribbon.color = color;
  ribbon.uniforms.tone.value.set(palette[color]).convertLinearToSRGB();
}

export function createField(scene) {
  const ribbons = bundles.flatMap((bundle, index) => Array.from({length:8}, (_, lane) => makeRibbon(index, lane)));
  scene.add(...ribbons.map(ribbon => ribbon.mesh));
  return ribbons;
}

export function createGrid() {
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(160,160), new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide,
    vertexShader:`varying vec2 plane;
      void main(){
        plane = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 plane;
      void main(){
        vec2 cell = plane / 1.65;
        vec2 lines = abs(fract(cell-.5)-.5) / fwidth(cell);
        float ink = 1.-min(min(lines.x,lines.y),1.);
        gl_FragColor = vec4(.45,.55,.78,.20*ink*(1.-smoothstep(5.,33.,length(plane))));
      }`
  }));
  grid.rotation.x = -Math.PI/2;
  grid.position.y = -7;
  return grid;
}
