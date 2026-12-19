import { CAMERA, COLORS, LAYOUT, DEG, clamp, lerp } from './config.js';
import { clipNear, project, projectCameraPoint, toCamera } from './camera.js';
import { biomeAt, coastlineAt, heightAt, ringAt, smoothstep, terrainSlopeAt } from './world.js';

const { width, height } = LAYOUT;
const HORIZON = CAMERA.centerY - CAMERA.focalLength * Math.tan(CAMERA.tilt * DEG);
const CLOUDS = [
  [0.18, 154, 260, 27], [0.57, 194, 224, 22], [1.03, 118, 310, 35],
  [1.23, 187, 164, 17], [1.82, 147, 256, 25], [2.12, 205, 203, 18],
  [2.58, 132, 272, 31], [2.95, 186, 236, 21], [3.36, 156, 310, 27],
  [3.81, 198, 189, 22], [4.15, 123, 326, 34], [4.62, 173, 243, 25],
  [4.98, 208, 138, 14], [5.32, 142, 267, 31], [5.77, 182, 275, 24],
  [6.1, 110, 250, 26],
];

const CLOUD_LAYERS = [
  ['#CFD8D9', [[-0.5, 0.35], [-0.4, 0.08], [-0.27, 0.02], [-0.12, -0.24],
    [0.04, -0.31], [0.19, -0.1], [0.35, 0.02], [0.5, 0.38], [0.37, 0.48], [-0.38, 0.48]]],
  ['#F9E8D0', [[-0.5, 0.35], [-0.37, 0.02], [-0.29, -0.03], [-0.18, -0.37],
    [-0.06, -0.48], [0.06, -0.4], [0.17, -0.50], [0.29, -0.21], [0.44, -0.04],
    [0.5, 0.38], [0.23, 0.24], [0.05, 0.32], [-0.23, 0.21]]],
  ['#FFF2DB', [[-0.37, 0.02], [-0.29, -0.03], [-0.18, -0.37], [-0.06, -0.48],
    [0.06, -0.4], [0.17, -0.50], [0.29, -0.21], [0.12, -0.22], [-0.07, -0.15], [-0.23, -0.08]]],
];

export function drawSky(ctx, camera, s) {
  ctx.save();
  const gradient = ctx.createLinearGradient(0, 0, 0, HORIZON);
  gradient.addColorStop(0, COLORS.sky);
  gradient.addColorStop(0.53, '#87B6C3');
  gradient.addColorStop(1, COLORS.horizon);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, HORIZON + 1);

  const haze = ctx.createLinearGradient(0, HORIZON, 0, HORIZON + 44);
  haze.addColorStop(0, COLORS.horizon);
  haze.addColorStop(1, COLORS.fog);
  ctx.fillStyle = haze;
  ctx.fillRect(0, HORIZON, width, height - HORIZON);

  const target = s.mission.target;
  const center = target?.kind === 'ring'
    ? project(camera, ringAt(target.index, s.plane.t, s.phase))
    : null;
  for (const [angle, y, span, rise] of CLOUDS) {
    const azimuth = angle + s.plane.t * 0.0003;
    const east = Math.sin(azimuth);
    const north = Math.cos(azimuth);
    const forward = east * camera.f.x + north * camera.f.z;
    if (forward <= 0) continue;
    const x = CAMERA.centerX + CAMERA.focalLength * (east * camera.r.x + north * camera.r.z) / forward;
    if (x + span / 2 < 0 || x - span / 2 > width) continue;
    if (center && Math.abs(center.x - x) < span / 2 + 12
        && Math.abs(center.y - y) < rise / 2 + 12) continue;

    for (const [color, outline] of CLOUD_LAYERS) {
      ctx.beginPath();
      ctx.moveTo(x + span * outline[0][0], y + rise * outline[0][1]);
      for (let i = 1; i < outline.length; i++) {
        const [u, v] = outline[i];
        ctx.lineTo(x + span * u, y + rise * v);
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
  ctx.restore();
}

function rgb(hex) {
  return [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
}

const palette = {
  sea: rgb(COLORS.shallowSea),
  deepSea: rgb(COLORS.deepSea),
  sand: rgb(COLORS.sand),
  village: rgb(COLORS.meadow),
  cliff: rgb(COLORS.cliff),
  forest: rgb(COLORS.forest),
  meadow: rgb(COLORS.meadow),
  fog: rgb(COLORS.fog),
};

function tileColor(x, z) {
  const biome = biomeAt(x, z);
  const base = palette[biome];
  if (biome === 'sea') {
    const offshore = coastlineAt(x) - z;
    const shade = smoothstep(0, 260, offshore);
    const channels = 1 + 0.04 * (1 - shade) * Math.sin(z / 11 + Math.sin(x / 53) * 2);
    return base.map((value, i) => lerp(value, palette.deepSea[i], shade) * channels);
  }

  const slope = terrainSlopeAt(x, z);
  const light = (0.85 + 0.36 * slope.x + 0.38 * slope.z) / Math.hypot(1, slope.x, slope.z);
  const cover = 0.035 * Math.sin(x / 31 + z / 19) * Math.cos(z / 43 - x / 81);
  const shade = clamp(0.78 + 0.33 * light + cover, 0.75, 1.12);
  return base.map(value => value * shade);
}

const NEAR_TILE = 12;
const FAR_TILE = 108;
const DRAW_RADIUS = 3000;
const key = (x, z) => `${x},${z}`;
const snap = (value, spacing) => Math.floor(value / spacing) * spacing;
let mesh;

function buildMesh(anchorX, anchorZ) {
  const vertices = new Map();
  const leaves = [];

  function vertex(x, z) {
    const id = key(x, z);
    let point = vertices.get(id);
    if (!point) {
      point = { x, y: heightAt(x, z), z };
      vertices.set(id, point);
    }
    return point;
  }

  function addTile(x, z, size) {
    const dx = Math.max(x - anchorX, anchorX - x - size, 0);
    const dz = Math.max(z - anchorZ, anchorZ - z - size, 0);
    const distanceSquared = dx * dx + dz * dz;
    if (distanceSquared > DRAW_RADIUS ** 2) return;
    const splitRadius = size === FAR_TILE ? 1000 : 300;
    if (size > NEAR_TILE && distanceSquared < splitRadius ** 2) {
      const step = size / 3;
      for (let col = 0; col < 3; col++) {
        for (let row = 0; row < 3; row++) addTile(x + col * step, z + row * step, step);
      }
      return;
    }
    const corners = [
      vertex(x, z), vertex(x + size, z),
      vertex(x + size, z + size), vertex(x, z + size),
    ];
    leaves.push({ x, z, size, corners });
  }

  for (let x = snap(anchorX - DRAW_RADIUS, FAR_TILE); x <= anchorX + DRAW_RADIUS; x += FAR_TILE) {
    for (let z = snap(anchorZ - DRAW_RADIUS, FAR_TILE); z <= anchorZ + DRAW_RADIUS; z += FAR_TILE) {
      addTile(x, z, FAR_TILE);
    }
  }

  for (const tile of leaves) {
    const { x, z, size, corners } = tile;
    const points = [];
    // Insert the finer neighbor's vertices so both sides follow the same heights.
    for (let edge = 0; edge < corners.length; edge++) {
      const a = corners[edge];
      const b = corners[(edge + 1) % corners.length];
      points.push(a);
      for (let offset = NEAR_TILE; offset < size; offset += NEAR_TILE) {
        const shared = vertices.get(key(
          a.x + Math.sign(b.x - a.x) * offset, a.z + Math.sign(b.z - a.z) * offset,
        ));
        if (shared) points.push(shared);
      }
    }
    tile.points = points;
    tile.x = x + size / 2;
    tile.z = z + size / 2;
    tile.y = points.reduce((sum, point) => sum + point.y, 0) / points.length;
    tile.bound = size / Math.SQRT2 + Math.max(...points.map(point => Math.abs(point.y - tile.y)));
    tile.color = tileColor(tile.x, tile.z);
  }

  return { anchorX, anchorZ, leaves };
}

function inView({ x, y, depth }, bound) {
  const far = depth + bound;
  const focal = CAMERA.focalLength;
  return far >= CAMERA.near
    && x + bound >= -far * CAMERA.centerX / focal
    && x - bound <= far * (width - CAMERA.centerX) / focal
    && y + bound >= -far * (height - CAMERA.centerY) / focal
    && y - bound <= far * CAMERA.centerY / focal;
}

function terrainFace(ctx, tile, camera, fogStart, frame) {
  const view = tile.points.map(point => {
    if (point.frame !== frame) {
      point.frame = frame;
      point.view = toCamera(camera, point);
      point.screen = projectCameraPoint(point.view);
    }
    return point;
  });
  const points = view.every(point => point.screen)
    ? view.map(point => point.screen)
    : clipNear(view.map(point => point.view)).map(projectCameraPoint);
  if (points.length < 3 || points.every(p => p.x < 0) || points.every(p => p.x > width)
      || points.every(p => p.y < 0) || points.every(p => p.y > height)) return;

  const fog = 0.88 * smoothstep(fogStart, 2900, tile.depth);
  const [r, g, b] = tile.color.map((value, i) => Math.round(lerp(value, palette.fog[i], fog)));
  ctx.fillStyle = ctx.strokeStyle = `rgb(${r},${g},${b})`;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

export function drawTerrain(ctx, camera, s) {
  const anchorX = Math.round(s.plane.x / NEAR_TILE) * NEAR_TILE;
  const anchorZ = Math.round(s.plane.z / NEAR_TILE) * NEAR_TILE;
  if (mesh?.anchorX !== anchorX || mesh?.anchorZ !== anchorZ) mesh = buildMesh(anchorX, anchorZ);
  const visible = [];
  for (const tile of mesh.leaves) {
    const center = toCamera(camera, tile);
    if (inView(center, tile.bound)) {
      tile.depth = center.depth;
      visible.push(tile);
    }
  }
  visible.sort((a, b) => b.depth - a.depth);

  ctx.save();
  ctx.lineWidth = 0.85;
  ctx.lineJoin = 'round';
  const fogStart = s.mission.id === 4 ? 250 : 400;
  const frame = {};
  for (const tile of visible) terrainFace(ctx, tile, camera, fogStart, frame);
  ctx.restore();
}
