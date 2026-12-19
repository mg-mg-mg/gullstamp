import { CAMERA, DEG, lerp } from './config.js';

const sinTilt = Math.sin(CAMERA.tilt * DEG);
const cosTilt = Math.cos(CAMERA.tilt * DEG);

export function chaseCamera(plane) {
  const sin = Math.sin(plane.heading * DEG);
  const cos = Math.cos(plane.heading * DEG);
  return {
    x: plane.x - CAMERA.back * sin,
    y: plane.y + CAMERA.up,
    z: plane.z - CAMERA.back * cos,
    f: { x: sin, y: 0, z: cos },
    r: { x: cos, y: 0, z: -sin },
  };
}

export function toCamera(camera, point) {
  const x = point.x - camera.x;
  const y = point.y - camera.y;
  const z = point.z - camera.z;
  const forward = x * camera.f.x + z * camera.f.z;
  return {
    x: x * camera.r.x + z * camera.r.z,
    y: y * cosTilt + forward * sinTilt,
    depth: forward * cosTilt - y * sinTilt,
  };
}

// Clip view-space points before projecting a segment or a closed polygon.
export function clipNear(points) {
  const clipped = [];
  const closed = points.length > 2;
  let previous = closed ? points.at(-1) : null;
  for (const point of points) {
    const inside = point.depth >= CAMERA.near;
    if (previous && inside !== (previous.depth >= CAMERA.near)
        && previous.depth !== CAMERA.near && point.depth !== CAMERA.near) {
      const fraction = (CAMERA.near - previous.depth) / (point.depth - previous.depth);
      clipped.push({
        x: lerp(previous.x, point.x, fraction),
        y: lerp(previous.y, point.y, fraction),
        depth: CAMERA.near,
      });
    }
    if (inside) clipped.push(point);
    previous = point;
  }
  return clipped;
}

export function projectCameraPoint({ x, y, depth }) {
  if (depth < CAMERA.near) return null;
  return {
    x: CAMERA.centerX + CAMERA.focalLength * x / depth,
    y: CAMERA.centerY - CAMERA.focalLength * y / depth,
    depth,
  };
}

export function project(camera, point) {
  return projectCameraPoint(toCamera(camera, point));
}
