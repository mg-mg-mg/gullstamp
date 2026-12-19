import { CAMERA, COLORS, LAYOUT, LIMITS, clamp, lerp } from './config.js';
import { clipNear, project, projectCameraPoint, toCamera } from './camera.js';
import { BEACONS, coastlineAt, heightAt, ringAt, smoothstep, VILLAGES } from './world.js';

const TAU = Math.PI * 2;
const TEAL = '#185862';
const GOLD = '#FFC56A';
const WHITE = '#F7ECD7';
const VERMILION = '#C84533';
const { view } = LAYOUT.flight;

function path(ctx, points, closed) {
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  if (closed) ctx.closePath();
}

function fill(ctx, points, color) {
  ctx.beginPath();
  path(ctx, points, true);
  ctx.fillStyle = color;
  ctx.fill();
}

function groundRect(x0, x1, y, z0, z1) {
  return [{ x: x0, y, z: z0 }, { x: x1, y, z: z0 }, { x: x1, y, z: z1 }, { x: x0, y, z: z1 }];
}

function polygon(ctx, camera, points, color) {
  const clipped = clipNear(points.map(point => toCamera(camera, point)));
  if (clipped.length >= 3) fill(ctx, clipped.map(projectCameraPoint), color);
}

function disk(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
}

function fogged(color, amount) {
  const channels = [1, 3, 5].map(offset => Math.round(lerp(
    parseInt(color.slice(offset, offset + 2), 16),
    parseInt(COLORS.fog.slice(offset, offset + 2), 16),
    amount,
  )));
  return `rgb(${channels.join(',')})`;
}

function face(faces, points, color) {
  faces.push({ points, color });
}

function walls(faces, lower, upper, colors) {
  for (let i = 0; i < lower.length; i++) {
    const j = (i + 1) % lower.length;
    face(faces, [lower[i], lower[j], upper[j], upper[i]], colors[i % colors.length]);
  }
}

const HOMES = [
  [-48, -15, 8, 5, 8], [-31, 17, 8, 6, 8], [-26, -34, 9, 6, 9],
  [-6, -17, 12, 7, 10], [5, 17, 10, 6, 9], [12, 42, 7, 5, 8],
  [28, -30, 8, 5, 8], [34, -6, 10, 6, 9], [44, 22, 8, 5, 8],
];

function house(faces, x, z, halfWidth, halfDepth, rise, turn, variant) {
  const y = heightAt(x, z);
  const point = (u, v, h) => ({
    x: x + (turn ? v : u), y: y + h, z: z + (turn ? -u : v),
  });
  const rim = (h, a, b) => [point(-a, -b, h), point(a, -b, h), point(a, b, h), point(-a, b, h)];
  const ground = rim(0, halfWidth, halfDepth);
  const eaves = rim(rise, halfWidth, halfDepth);
  const ridgeA = point(-halfWidth - 1, 0, rise + 5);
  const ridgeB = point(halfWidth + 1, 0, rise + 5);
  const roof = rim(rise, halfWidth + 1, halfDepth + 1);

  walls(faces, ground, eaves, ['#EAD1A8', '#BDA083', '#FFF0CB', '#D6B594']);
  face(faces, [eaves[1], eaves[2], ridgeB], '#CDA885');
  face(faces, [eaves[3], eaves[0], ridgeA], '#E7C49B');
  face(faces, [roof[0], roof[1], ridgeB, ridgeA], ['#BF6F51', '#C37B56', '#AF6250'][variant]);
  face(faces, [roof[2], roof[3], ridgeA, ridgeB], COLORS.roofs);

  for (const side of [-1, 1]) {
    const v = side * (halfDepth + 0.08);
    for (const u of [-halfWidth / 2, halfWidth / 2]) {
      face(faces, [point(u - 0.95, v, 3), point(u + 0.95, v, 3),
        point(u + 0.95, v, 5.5), point(u - 0.95, v, 5.5)], '#455B57');
    }
  }
}

function villageFaces() {
  const faces = [];
  for (const [index, village] of VILLAGES.entries()) {
    for (const [i, [dx, dz, halfWidth, halfDepth, rise]] of HOMES.entries()) {
      const x = village.x + (index === 1 ? -dx : dx);
      const z = village.z + dz + (index === 2 ? dx / 6 : 0);
      face(faces, groundRect(x - halfWidth - 2, x + halfWidth + 2, heightAt(x, z) + 0.08,
        z - halfDepth - 2, z + halfDepth + 2), '#B3A481');
      house(faces, x, z, halfWidth, halfDepth, rise, (index + i) % 3 === 0, (index + i) % 3);
    }
  }

  const x = VILLAGES[0].x + 65;
  const coast = coastlineAt(x);
  const y = heightAt(x, coast + 29) + 0.3;
  const shore = groundRect(x - 7, x + 7, y, coast - 72, coast + 29);
  walls(faces, groundRect(x - 7, x + 7, 0, coast - 72, coast + 29), shore, ['#803F36', '#A54C3C']);
  face(faces, shore, VERMILION);
  const end = groundRect(x - 7, x + 41, y, coast - 79, coast - 65);
  walls(faces, groundRect(x - 7, x + 41, 0, coast - 79, coast - 65), end, ['#803F36', '#A54C3C']);
  face(faces, end, '#D95840');
  face(faces, groundRect(x + 31, x + 37, y + 0.2, coast - 77, coast - 67), WHITE);
  return faces;
}

const TOWN_FACES = villageFaces();
const octagon = Array.from({ length: 8 }, (_, i) => [Math.cos(i * TAU / 8), Math.sin(i * TAU / 8)]);

function towerFaces(beacon) {
  const faces = [];
  const rim = (h, radius) => octagon.map(([x, z]) => ({
    x: beacon.x + x * radius, y: beacon.y + h, z: beacon.z + z * radius,
  }));
  const bands = [
    [0, 9], [3, 9, '#807A6C', '#655A50'], [13, 7.5, VERMILION, '#A3352E'],
    [23, 6.7, WHITE, '#D2B899'], [33, 5.8, VERMILION, '#A3352E'],
    [43, 5, WHITE, '#D2B899'], [44, 7.8, '#344A4B', '#263B40'],
    [46, 7.8, '#344A4B', '#263B40'], [46, 4.8, '#A46B47', '#6D4A3C'],
    [53, 4.8, '#F6D587', '#B27D4F'], [53, 6, '#623D39', '#43343A'],
    [58, 0, VERMILION, '#A3352E'],
  ];
  for (let i = 1; i < bands.length; i++) {
    const [h, radius, light, dark] = bands[i];
    walls(faces, rim(...bands[i - 1]), rim(h, radius), [light, light, light, dark, dark, dark, dark, light]);
  }
  return faces;
}

const TOWERS = BEACONS.map(beacon => ({ beacon, faces: towerFaces(beacon) }));
const SCENERY = [...TOWN_FACES, ...TOWERS.flatMap(tower => tower.faces)];
const PAST_RINGS = new WeakMap();

function closingRing(ctx, camera, s) {
  if (s.mission.id !== 1) return;
  const history = s.mission.ringErrors;
  const pass = [...s.mission.signals, ...s.events].findLast(event => event.type === 'ring');
  if (pass && pass.target.number === s.mission.rings) PAST_RINGS.set(history, pass);
  const event = PAST_RINGS.get(history);
  if (!event) return;
  const progress = (s.plane.t - event.t) / LIMITS.ringCloseSeconds;
  if (progress >= 0 && progress < 1) {
    drawRing(ctx, camera, { ...ringAt(event.target.index, event.t, s.phase), closing: progress });
  }
}

function lighthouseBeam(ctx, camera, beacon, time) {
  const angle = time * 1.3 + beacon.number * 2;
  const origin = { x: beacon.x + Math.cos(angle) * 5, y: beacon.y + 50, z: beacon.z + Math.sin(angle) * 5 };
  const end = (offset, rise) => ({
    x: origin.x + Math.cos(angle + offset) * 103,
    y: origin.y + rise,
    z: origin.z + Math.sin(angle + offset) * 103,
  });
  polygon(ctx, camera, [origin, end(-0.10, 4), end(0.10, -4)], 'rgba(255,222,148,0.21)');
  const glint = project(camera, origin);
  if (glint) disk(ctx, glint.x, glint.y, clamp(950 / glint.depth, 1, 7), '#FFF0BC');
}

export function drawVillages(ctx, camera, s) {
  const faces = [];
  const fogStart = s.mission.id === 4 ? 250 : 400;
  for (const { points, color } of SCENERY) {
    const viewPoints = points.map(point => toCamera(camera, point));
    const depth = viewPoints.reduce((sum, p) => sum + p.depth, 0) / viewPoints.length;
    if (depth > 3000) continue;
    const clipped = clipNear(viewPoints);
    if (clipped.length >= 3) {
      faces.push({ points: clipped.map(projectCameraPoint), color, depth });
    }
  }
  faces.sort((a, b) => b.depth - a.depth);
  ctx.save();
  for (const { points, color, depth } of faces) {
    fill(ctx, points, fogged(color, 0.88 * smoothstep(fogStart, 2900, depth)));
  }
  for (const { beacon } of TOWERS) {
    const center = toCamera(camera, beacon);
    if (center.depth > 0 && center.depth < 2450) lighthouseBeam(ctx, camera, beacon, s.plane.t);
    if (s.mission.id === 2 && s.mission.target?.number !== beacon.number) {
      deliveryPanel(ctx, camera, beacon.panel, false);
    }
  }
  closingRing(ctx, camera, s);
  ctx.restore();
}

const RUNWAY_DIGITS = {
  '0': ['111', '101', '101', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '7': ['111', '001', '001', '010', '010'],
};

function runwayNumber(mark, label) {
  for (const [digit, symbol] of [...label].entries()) {
    for (const [row, cells] of RUNWAY_DIGITS[symbol].entries()) {
      for (const [column, on] of [...cells].entries()) {
        if (on === '0') continue;
        const x = 51 + (4 - row) * 4;
        const z = (digit * 4 + column - 3.5) * 3.6;
        mark(x, x + 4, z, z + 3.6, WHITE);
      }
    }
  }
}

function runwayLight(ctx, camera, x, y, z, approach = false) {
  const point = project(camera, { x, y, z });
  if (!point || point.x < -10 || point.x > LAYOUT.width + 10
      || point.y < -10 || point.y > LAYOUT.height + 10) return;
  const size = clamp((approach ? 980 : 680) / point.depth, 0.85, 4);
  disk(ctx, point.x, point.y, size * 1.9, approach ? '#82F1A34D' : '#FFD29B42');
  disk(ctx, point.x, point.y, size, approach ? '#B2FFD0' : '#FFF3DB');
}

export function drawRunway(ctx, camera, strip) {
  const { xMin, xMax, y, z, zMin, zMax } = strip;
  const depth = toCamera(camera, strip).depth;
  if (depth > 3450) return;
  const fog = 0.88 * smoothstep(400, 2900, depth);
  ctx.save();
  polygon(ctx, camera, groundRect(xMin, xMax, y, zMin, zMax), fogged('#52585A', fog));
  const paint = (a, b, c, d, color) => {
    polygon(ctx, camera, groundRect(a, b, y, c, d), fogged(color, fog));
  };
  paint(xMin, xMax, zMin + 3, zMin + 4.4, '#D9CFB7');
  paint(xMin, xMax, zMax - 4.4, zMax - 3, '#D9CFB7');
  for (let x = xMin + 85; x + 21 < xMax - 80; x += 41) {
    paint(x, x + 21, z - 1.25, z + 1.25, WHITE);
  }

  for (const [end, dir, label] of [[xMin, 1, '09'], [xMax, -1, '27']]) {
    const mark = (a, b, c, d, color) => {
      if (dir === 1) paint(end + a, end + b, z - d, z - c, color);
      else paint(end - b, end - a, z + c, z + d, color);
    };
    for (const offset of [-27, -21, -15, -9, 5, 11, 17, 23]) {
      mark(8, 26, offset, offset + 4, WHITE);
    }
    runwayNumber(mark, label);
    for (const offset of [-24, -12, 0, 12, 24]) runwayLight(ctx, camera, end, y + 0.5, z + offset, true);
    for (const distance of [20, 45, 70, 95, 120]) {
      runwayLight(ctx, camera, end - dir * distance, y + 0.5, z, true);
    }
  }
  for (let x = xMin + 10; x < xMax; x += 40) {
    runwayLight(ctx, camera, x, y + 0.35, zMin + 1);
    runwayLight(ctx, camera, x, y + 0.35, zMax - 1);
  }
  ctx.restore();
}

function edgeArrow(ctx, camera, target, point) {
  if (point && point.x >= view[0] && point.x <= view[2]
      && point.y >= view[1] && point.y <= view[1] + view[3]) return;
  const local = toCamera(camera, target);
  const cx = view[2] / 2;
  const cy = view[1] + view[3] / 2;
  const dx = point ? point.x - cx : local.x;
  const dy = point ? point.y - cy : Math.max(Math.abs(local.depth) * 0.55, 1);
  const fit = Math.max(Math.abs(dx) / (cx - 42), Math.abs(dy) / (view[3] / 2 - 24));
  const x = cx + dx / fit;
  const y = cy + dy / fit;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.lineTo(-9, -10);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-9, 10);
  ctx.closePath();
  ctx.lineWidth = 4;
  ctx.strokeStyle = COLORS.navy;
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.restore();

  const east = target.x - camera.x - camera.f.x * CAMERA.back;
  const north = target.z - camera.z - camera.f.z * CAMERA.back;
  const distance = Math.round(Math.hypot(east, north));
  const label = distance < 1000 ? `${distance} m` : `${(distance / 1000).toFixed(1)} km`;
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const textX = clamp(x - 55 * dx / Math.hypot(dx, dy), 51, LAYOUT.width - 51);
  const textY = clamp(y - 32 * dy / Math.hypot(dx, dy), view[1] + 16, view[1] + view[3] - 16);
  ctx.lineWidth = 4;
  ctx.strokeStyle = COLORS.navy;
  ctx.fillStyle = COLORS.ivory;
  ctx.strokeText(label, textX, textY);
  ctx.fillText(label, textX, textY);
}

function strokeSegments(ctx, points, color, width, closed = true) {
  ctx.beginPath();
  if (points.every(point => point.depth >= CAMERA.near)) {
    path(ctx, points.map(projectCameraPoint), closed);
  } else {
    const count = closed ? points.length : points.length - 1;
    for (let i = 0; i < count; i++) {
      const segment = clipNear([points[i], points[(i + 1) % points.length]]).map(projectCameraPoint);
      if (segment.length === 2) path(ctx, segment, false);
    }
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

const RING_POINTS = Array.from({ length: 64 }, (_, i) => [Math.sin(i * TAU / 64), Math.cos(i * TAU / 64)]);

export function drawRing(ctx, camera, ring) {
  if (!ring || ring.closing >= 1) return;
  const point = project(camera, ring);
  const closing = ring.closing;
  const radius = (ring.radius ?? LIMITS.ringRadius) * (1 - 0.96 * smoothstep(0, 1, closing ?? 0));
  const angle = (closing ?? 0) * 0.6;
  const sample = (vertical, lateral, r) => toCamera(camera, {
    x: ring.x,
    y: ring.y + r * (vertical * Math.cos(angle) + lateral * Math.sin(angle)),
    z: ring.z + r * (lateral * Math.cos(angle) - vertical * Math.sin(angle)),
  });
  ctx.save();
  ctx.lineCap = 'round';
  if (closing !== undefined) ctx.globalAlpha *= 1 - smoothstep(0.55, 1, closing);
  const weight = clamp(2050 / Math.max(point?.depth ?? 200, 2), 2, 6);
  strokeSegments(ctx, RING_POINTS.map(([y, z]) => sample(y, z, radius)), TEAL, weight + 3);
  strokeSegments(ctx, RING_POINTS.map(([y, z]) => sample(y, z, radius * 0.92)), GOLD, weight);
  for (const i of [0, 16, 32, 48]) {
    const [y, z] = RING_POINTS[i];
    strokeSegments(ctx, [sample(y, z, radius * 1.04), sample(y, z, radius * 0.76)], TEAL, weight + 2, false);
    strokeSegments(ctx, [sample(y, z, radius), sample(y, z, radius * 0.78)], GOLD, weight - 0.5, false);
  }
  if (closing === undefined) edgeArrow(ctx, camera, ring, point);
  ctx.restore();
}

function deliveryPanel(ctx, camera, target, active) {
  const { x, y, z } = target;
  if (toCamera(camera, target).depth > 3000) return;
  const border = active ? GOLD : '#CE9A6D';
  polygon(ctx, camera, groundRect(x - 21, x + 21, y + 0.16, z - 13, z + 13), TEAL);
  polygon(ctx, camera, groundRect(x - 18, x + 18, y + 0.18, z - 10, z + 10), border);
  polygon(ctx, camera, groundRect(x - 14, x + 14, y + 0.20, z - 7, z + 7), WHITE);
  const corners = groundRect(x - 14, x + 14, y + 0.22, z - 7, z + 7);
  polygon(ctx, camera, [corners[0], corners[3], { x, y: y + 0.22, z }], VERMILION);
  polygon(ctx, camera, [corners[1], corners[2], { x, y: y + 0.22, z }], '#E8B991');

  if (active) {
    const radius = target.radius ?? LIMITS.dropRadius;
    const rim = RING_POINTS.map(([u, v]) => {
      const px = x + u * radius;
      const pz = z + v * radius;
      return toCamera(camera, { x: px, y: heightAt(px, pz) + 0.23, z: pz });
    });
    ctx.setLineDash([6, 5]);
    strokeSegments(ctx, rim, border, 1.6);
    ctx.setLineDash([]);
  }
}

export function drawBeacon(ctx, camera, target) {
  if (!target) return;
  ctx.save();
  if (target.kind !== 'strip') deliveryPanel(ctx, camera, target.panel ?? target, true);
  const marker = target.panel ?? target;
  edgeArrow(ctx, camera, marker, project(camera, marker));
  ctx.restore();
}
