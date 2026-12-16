import * as THREE from 'three';

export function splats(data) {
  if (!data.byteLength || data.byteLength % 32) throw new Error('Invalid SPLAT');
  const count = data.byteLength / 32;
  const floats = new THREE.InterleavedBuffer(new Float32Array(data), 8);
  const bytes = new THREE.InterleavedBuffer(new Uint8Array(data), 32);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(floats, 3, 0));
  geometry.setAttribute('radii', new THREE.InterleavedBufferAttribute(floats, 3, 3));
  geometry.setAttribute('rgba', new THREE.InterleavedBufferAttribute(bytes, 4, 24, true));
  geometry.setAttribute('orientation', new THREE.InterleavedBufferAttribute(bytes, 4, 28));
  const indices = Uint32Array.from({ length:count }, (_, index) => index);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    uniforms:{ height:{value:1} },
    vertexShader:`
      uniform float height;
      attribute vec3 radii;
      attribute vec4 rgba, orientation;
      varying vec4 pigment;
      varying vec3 ellipse;
      varying float size;
      void main(){
        vec4 center = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * center;
        vec4 rotation = normalize(orientation - 128.);
        vec3 axis = rotation.yzw;
        mat3 skew = mat3(0.,axis.z,-axis.y, -axis.z,0.,axis.x, axis.y,-axis.x,0.);
        mat3 basis = mat3(modelViewMatrix) * (mat3(1.) + 2. * skew * (skew + mat3(rotation.x)));
        float focal = -0.5 * height * projectionMatrix[1][1] / center.z;
        vec3 horizontal = (vec3(1.,0.,-center.x/center.z) * basis) * radii * focal;
        vec3 vertical = (vec3(0.,1.,-center.y/center.z) * basis) * radii * focal;
        float xx = dot(horizontal,horizontal)+.3;
        float yy = dot(vertical,vertical)+.3;
        float xy = dot(horizontal,vertical);
        ellipse = vec3(yy,2.*xy,xx) / (xx*yy-xy*xy);
        size = min(512.,ceil(6. * sqrt(max(xx,yy))));
        gl_PointSize = size;
        pigment = rgba;
      }`,
    fragmentShader:`
      varying vec4 pigment;
      varying vec3 ellipse;
      varying float size;
      void main(){
        vec2 delta = (gl_PointCoord - .5) * size;
        float power = dot(ellipse,delta.xxy*delta.xyy);
        float opacity = pigment.a * exp(-.5 * power);
        if(opacity < .01) discard;
        gl_FragColor = vec4(pigment.rgb,opacity);
      }`
  });
  const points = new THREE.Points(geometry,material);
  points.rotation.x = Math.PI;
  const previous = new THREE.Vector3();
  const depth = new Float32Array(count);
  points.onBeforeRender = (renderer, scene, camera) => {
    material.uniforms.height.value = renderer.domElement.height;
    const modelView = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse,points.matrixWorld);
    const direction = new THREE.Vector3().setFromMatrixColumn(modelView.transpose(),2).normalize();
    if (previous.distanceToSquared(direction) < .00001) return;
    previous.copy(direction);
    const position = new THREE.Vector3();
    for (let index = 0; index < count; index++) {
      depth[index] = position.fromArray(floats.array,index*8).dot(direction);
    }
    indices.sort((first,second) => depth[first] - depth[second]);
    geometry.index.needsUpdate = true;
  };
  return points;
}
