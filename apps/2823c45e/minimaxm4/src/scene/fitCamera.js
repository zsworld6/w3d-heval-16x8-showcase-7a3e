/**
 * Responsive framing: the camera keeps the demo's viewing direction, slides
 * sideways until the scene is centred and is pushed along the view direction
 * until everything fits the current viewport. This runs once at start-up and on
 * resize while the user has not moved the camera; it never animates and never
 * rotates the view on its own.
 */

import { Box3, Vector3 } from 'three';

const CORNERS = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 1, 0],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
];

const STEP = 1.02;
const MAX_DISTANCE = 4000;
const CENTER_PASSES = 4;

/**
 * Collects the world-space bounding-box corners of every mesh in the given
 * roots. Per-object boxes are far tighter than one box around the whole scene,
 * so the camera can sit closer without clipping anything.
 */
export function computeFitPoints(objects) {
  const points = [];
  const box = new Box3();
  for (const object of objects) {
    object.updateWorldMatrix(true, true);
    object.traverse((child) => {
      const geometry = child.geometry;
      if (!geometry) return;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      box.copy(geometry.boundingBox).applyMatrix4(child.matrixWorld);
      for (const [x, y, z] of CORNERS) {
        points.push(
          new Vector3(
            x ? box.max.x : box.min.x,
            y ? box.max.y : box.min.y,
            z ? box.max.z : box.min.z
          )
        );
      }
    });
  }
  return points;
}

export function fitCameraToPoints(camera, controls, points, { direction, target, margin = 1.1 }) {
  const viewDirection = new Vector3(...direction).normalize();
  const lookTarget = new Vector3(...target);
  const probe = camera.clone();
  const projected = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  const limit = 1 / margin;

  const place = (distance, at) => {
    probe.position.copy(at).addScaledVector(viewDirection, distance);
    probe.lookAt(at);
    probe.updateMatrixWorld(true);
    probe.updateProjectionMatrix();
  };

  const measure = (distance, at) => {
    place(distance, at);
    const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, fits: true };
    for (const point of points) {
      projected.copy(point).project(probe);
      if (!Number.isFinite(projected.x) || !Number.isFinite(projected.y)) {
        bounds.fits = false;
        continue;
      }
      if (projected.z < -1 || projected.z > 1) bounds.fits = false;
      bounds.minX = Math.min(bounds.minX, projected.x);
      bounds.maxX = Math.max(bounds.maxX, projected.x);
      bounds.minY = Math.min(bounds.minY, projected.y);
      bounds.maxY = Math.max(bounds.maxY, projected.y);
    }
    bounds.fits =
      bounds.fits &&
      bounds.minX >= -limit &&
      bounds.maxX <= limit &&
      bounds.minY >= -limit &&
      bounds.maxY <= limit;
    return bounds;
  };

  let distance = 1;
  for (let pass = 0; pass < CENTER_PASSES; pass += 1) {
    distance = 1;
    while (distance < MAX_DISTANCE && !measure(distance, lookTarget).fits) distance *= STEP;

    const bounds = measure(distance, lookTarget);
    const offsetX = (bounds.minX + bounds.maxX) / 2;
    const offsetY = (bounds.minY + bounds.maxY) / 2;
    if (Math.abs(offsetX) < 0.004 && Math.abs(offsetY) < 0.004) break;

    const halfHeight = distance * Math.tan((probe.fov * Math.PI) / 360);
    const halfWidth = halfHeight * probe.aspect;
    right.setFromMatrixColumn(probe.matrixWorld, 0);
    up.setFromMatrixColumn(probe.matrixWorld, 1);
    lookTarget.addScaledVector(right, offsetX * halfWidth).addScaledVector(up, offsetY * halfHeight);
  }

  camera.position.copy(lookTarget).addScaledVector(viewDirection, distance);
  camera.lookAt(lookTarget);
  controls.target.copy(lookTarget);
  controls.update();
  return { distance, target: lookTarget.toArray() };
}
