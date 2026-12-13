import * as THREE from 'three';

export function readSplat(buffer) {
  const recordSize = 32;
  if (!buffer.byteLength || buffer.byteLength % recordSize) throw new Error('Invalid SPLAT file.');
  const count = buffer.byteLength / recordSize;
  const data = new DataView(buffer);
  const position = new Float32Array(count * 3);
  const tint = new Uint8Array(count * 4);
  const covarianceA = new Float32Array(count * 3);
  const covarianceB = new Float32Array(count * 3);
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const covariance = (elements, row, column) => elements[row] * elements[column] +
    elements[row + 4] * elements[column + 4] + elements[row + 8] * elements[column + 8];

  for (let point = 0; point < count; point++) {
    const offset = point * recordSize;
    const vector = point * 3;
    for (let axis = 0; axis < 3; axis++) position[vector + axis] = data.getFloat32(offset + axis * 4, true);
    if (!Number.isFinite(position[vector] + position[vector + 1] + position[vector + 2])) throw new Error('Invalid SPLAT position.');
    scale.set(data.getFloat32(offset + 12, true), data.getFloat32(offset + 16, true), data.getFloat32(offset + 20, true));
    if (!Number.isFinite(scale.x + scale.y + scale.z) || Math.min(scale.x, scale.y, scale.z) < 0) throw new Error('Invalid SPLAT scale.');
    for (let channel = 0; channel < 4; channel++) tint[point * 4 + channel] = data.getUint8(offset + 24 + channel);
    rotation.set(data.getUint8(offset + 29) - 128, data.getUint8(offset + 30) - 128,
      data.getUint8(offset + 31) - 128, data.getUint8(offset + 28) - 128).normalize();
    const elements = matrix.makeRotationFromQuaternion(rotation).scale(scale).elements;
    covarianceA.set([covariance(elements, 0, 0), covariance(elements, 0, 1), covariance(elements, 0, 2)], vector);
    covarianceB.set([covariance(elements, 1, 1), covariance(elements, 1, 2), covariance(elements, 2, 2)], vector);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true));
  geometry.setAttribute('covarianceA', new THREE.BufferAttribute(covarianceA, 3));
  geometry.setAttribute('covarianceB', new THREE.BufferAttribute(covarianceB, 3));
  const order = new Uint32Array(count).map((unused, index) => index);
  geometry.setIndex(new THREE.BufferAttribute(order, 1).setUsage(THREE.DynamicDrawUsage));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { viewport: { value: new THREE.Vector2() }, pointLimit: { value: 128 } },
    vertexShader: `attribute vec4 tint;
      attribute vec3 covarianceA;
      attribute vec3 covarianceB;
      uniform vec2 viewport;
      uniform float pointLimit;
      varying vec4 color;
      varying vec3 ellipse;
      varying float size;
      void main() {
        vec4 center = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * center;
        color = tint;
        if (center.z > -.02) {
          gl_PointSize = 1.;
          color.a = 0.;
          ellipse = vec3(1., 0., 1.);
          size = 1.;
          return;
        }
        mat3 sigma = mat3(covarianceA, vec3(covarianceA.y, covarianceB.xy), vec3(covarianceA.z, covarianceB.yz));
        vec3 rowX = vec3(modelViewMatrix[0].x, modelViewMatrix[1].x, modelViewMatrix[2].x);
        vec3 rowY = vec3(modelViewMatrix[0].y, modelViewMatrix[1].y, modelViewMatrix[2].y);
        vec3 rowZ = vec3(modelViewMatrix[0].z, modelViewMatrix[1].z, modelViewMatrix[2].z);
        vec3 jacX = (rowX - rowZ * center.x / center.z) * (-viewport.x * .5 * projectionMatrix[0].x / center.z);
        vec3 jacY = (rowY - rowZ * center.y / center.z) * (-viewport.y * .5 * projectionMatrix[1].y / center.z);
        float xx = dot(jacX, sigma * jacX) + .3;
        float xy = dot(jacX, sigma * jacY);
        float yy = dot(jacY, sigma * jacY) + .3;
        ellipse = vec3(yy, -xy, xx) / max(xx * yy - xy * xy, .09);
        float major = .5 * (xx + yy + length(vec2(xx - yy, 2. * xy)));
        size = clamp(6. * sqrt(major), 2., pointLimit);
        gl_PointSize = size;
      }`,
    fragmentShader: `varying vec4 color;
      varying vec3 ellipse;
      varying float size;
      void main() {
        vec2 delta = (gl_PointCoord - .5) * vec2(size, -size);
        float exponent = dot(delta * delta, ellipse.xz) + 2. * ellipse.y * delta.x * delta.y;
        float alpha = color.a * exp(-.5 * exponent);
        if (alpha < .004) discard;
        gl_FragColor = vec4(color.rgb, alpha);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  const depths = new Float64Array(count);
  const modelView = new THREE.Matrix4();
  const direction = new THREE.Vector3();
  const previous = new THREE.Vector3();
  let limit;
  points.onBeforeRender = (renderer, scene, camera) => {
    renderer.getDrawingBufferSize(material.uniforms.viewport.value);
    if (!limit) {
      const gl = renderer.getContext();
      limit = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1];
    }
    material.uniforms.pointLimit.value = limit;
    const elements = modelView.multiplyMatrices(camera.matrixWorldInverse, points.matrixWorld).elements;
    direction.set(elements[2], elements[6], elements[10]).normalize();
    if (direction.dot(previous) > .99995) return;
    previous.copy(direction);
    for (let point = 0; point < count; point++) {
      const vector = point * 3;
      depths[point] = direction.x * position[vector] + direction.y * position[vector + 1] + direction.z * position[vector + 2];
    }
    order.sort((left, right) => depths[left] - depths[right]);
    geometry.index.needsUpdate = true;
  };
  return points;
}
