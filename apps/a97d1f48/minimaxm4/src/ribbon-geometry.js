import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

// Rotation-minimising frames along a polyline (projection method). The
// first normal is the reference vector made perpendicular to the tangent.
export function computeFrames(points, reference) {
  const n = points.length;
  const T = new Array(n);
  const N = new Array(n);
  const B = new Array(n);

  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    T[i] = new Vector3().subVectors(b, a).normalize();
  }

  let first = reference.clone().addScaledVector(T[0], -reference.dot(T[0]));
  if (first.lengthSq() < 1e-8) {
    first = new Vector3(1, 0, 0).addScaledVector(T[0], -T[0].x);
    if (first.lengthSq() < 1e-8) first = new Vector3(0, 0, 1).addScaledVector(T[0], -T[0].z);
  }
  N[0] = first.normalize();
  B[0] = new Vector3().crossVectors(T[0], N[0]).normalize();

  for (let i = 1; i < n; i++) {
    const next = N[i - 1].clone().addScaledVector(T[i], -N[i - 1].dot(T[i]));
    if (next.lengthSq() < 1e-10) next.copy(B[i - 1]);
    N[i] = next.normalize();
    B[i] = new Vector3().crossVectors(T[i], N[i]).normalize();
  }

  return { T, N, B };
}

// Ribbons taper toward both ends so they read as pointed streamers.
export function widthProfile(t) {
  return 0.24 + 0.76 * Math.pow(Math.sin(Math.PI * t), 0.6);
}

function frameAt(frames, i, t, twist, twistPhase, widthDir, normalDir) {
  const angle = twistPhase + twist * t;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  widthDir.copy(frames.N[i]).multiplyScalar(c).addScaledVector(frames.B[i], s);
  normalDir.copy(frames.B[i]).multiplyScalar(c).addScaledVector(frames.N[i], -s);
}

// Flat, slightly cambered strip built directly from the polyline points.
// The strip is the polyline: no spline is fitted on top of it.
export function buildRibbonGeometry(points, frames, { width, twist, twistPhase, camber = 0.14 }) {
  const n = points.length;
  const cols = 3;
  const positions = new Float32Array(n * cols * 3);
  const normals = new Float32Array(n * cols * 3);
  const colors = new Float32Array(n * cols * 3);
  const uvs = new Float32Array(n * cols * 2);
  const index = [];

  const widthDir = new Vector3();
  const normalDir = new Vector3();
  const vertex = new Vector3();
  const normal = new Vector3();

  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    frameAt(frames, i, t, twist, twistPhase, widthDir, normalDir);
    const halfWidth = 0.5 * width * widthProfile(t);
    const lift = camber * halfWidth * 2;
    const shade = 0.3 + 0.7 * Math.pow(Math.sin(Math.PI * t), 0.8);

    for (let j = 0; j < cols; j++) {
      const side = j - 1;
      const o = i * cols + j;
      vertex
        .copy(points[i])
        .addScaledVector(widthDir, side * halfWidth)
        .addScaledVector(normalDir, side === 0 ? lift : 0);
      positions[o * 3] = vertex.x;
      positions[o * 3 + 1] = vertex.y;
      positions[o * 3 + 2] = vertex.z;

      normal.copy(normalDir).addScaledVector(widthDir, -side * 2 * camber).normalize();
      normals[o * 3] = normal.x;
      normals[o * 3 + 1] = normal.y;
      normals[o * 3 + 2] = normal.z;

      const value = shade * (side === 0 ? 1 : 0.8);
      colors[o * 3] = value;
      colors[o * 3 + 1] = value;
      colors[o * 3 + 2] = value;

      uvs[o * 2] = t;
      uvs[o * 2 + 1] = j / (cols - 1);
    }

    if (i < n - 1) {
      const a = i * cols;
      const b = (i + 1) * cols;
      for (let j = 0; j < cols - 1; j++) {
        index.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

// Round shell around the polyline used for the hover and selection glow.
// Unlike the flat ribbon it has the same silhouette from every direction,
// and the glow shader fades it out toward that silhouette. The radius
// follows the ribbon's width profile so the glow tapers with the ribbon.
export function buildGlowGeometry(points, frames, radius, radial = 14) {
  const n = points.length;
  const positions = new Float32Array(n * radial * 3);
  const normals = new Float32Array(n * radial * 3);
  const index = [];
  const dir = new Vector3();

  for (let i = 0; i < n; i++) {
    const r = radius * widthProfile(i / (n - 1));
    for (let j = 0; j < radial; j++) {
      const angle = (j / radial) * Math.PI * 2;
      dir.copy(frames.N[i]).multiplyScalar(Math.cos(angle)).addScaledVector(frames.B[i], Math.sin(angle));
      const o = (i * radial + j) * 3;
      positions[o] = points[i].x + dir.x * r;
      positions[o + 1] = points[i].y + dir.y * r;
      positions[o + 2] = points[i].z + dir.z * r;
      normals[o] = dir.x;
      normals[o + 1] = dir.y;
      normals[o + 2] = dir.z;
    }
    if (i < n - 1) {
      for (let j = 0; j < radial; j++) {
        const a = i * radial + j;
        const b = i * radial + ((j + 1) % radial);
        const c = a + radial;
        const d = b + radial;
        // Wound so the outside of the shell is the front face.
        index.push(a, b, c, b, d, c);
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

// Fat tube around the polyline. It is never rendered; it only gives the
// raycaster a forgiving target that fully covers the thin ribbon.
export function buildTubeGeometry(points, frames, radius, radial = 8) {
  const n = points.length;
  const positions = new Float32Array(n * radial * 3);
  const index = [];
  const offset = new Vector3();

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < radial; j++) {
      const angle = (j / radial) * Math.PI * 2;
      offset
        .copy(frames.N[i])
        .multiplyScalar(Math.cos(angle) * radius)
        .addScaledVector(frames.B[i], Math.sin(angle) * radius);
      const o = (i * radial + j) * 3;
      positions[o] = points[i].x + offset.x;
      positions[o + 1] = points[i].y + offset.y;
      positions[o + 2] = points[i].z + offset.z;
    }
    if (i < n - 1) {
      for (let j = 0; j < radial; j++) {
        const a = i * radial + j;
        const b = i * radial + ((j + 1) % radial);
        const c = a + radial;
        const d = b + radial;
        index.push(a, c, b, b, c, d);
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}
