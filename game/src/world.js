import { clamp, DEFAULT_SEED, lerp, LIMITS } from './config.js';
import { createRng } from './rng.js';

export const FIELD_Y = 12;
export const STRIP_WIDTH = 72;
export const STRIP_LENGTH = 820;
export const STRIP_HALF_WIDTH = STRIP_WIDTH / 2;
export const STRIP_HEADINGS = { '09': 90, '27': 270 };
export const COAST_WIND = { xMin: 5400, xMax: 6400, xFade: 150, zMin: -100, zFade: 200, lead: 300 };

export const STRIPS = [
  { id: 'A', name: 'Dori', xMin: -60, xMax: 760 },
  { id: 'B', name: 'Morae', xMin: 3750, xMax: 4570 },
  { id: 'C', name: 'Solgae', xMin: 7400, xMax: 8220 },
].map(strip => ({
  ...strip,
  x: (strip.xMin + strip.xMax) / 2,
  y: FIELD_Y,
  z: 0,
  zMin: -STRIP_HALF_WIDTH,
  zMax: STRIP_HALF_WIDTH,
  width: STRIP_WIDTH,
  length: STRIP_LENGTH,
  headings: STRIP_HEADINGS,
}));

export const VILLAGES = [
  { id: 'A', name: 'Dori', x: 390, z: 165, landmark: 'Red breakwater' },
  { id: 'B', name: 'Morae', x: 3970, z: 155, landmark: 'Twin lights' },
  { id: 'C', name: 'Solgae', x: 7800, z: 175, landmark: 'Pine headland' },
];

export const RINGS = [
  [650, 78, 0],
  [1280, 78, -22],
  [1870, 82, 27],
  [2420, 78, -24],
  [2900, 76, 0],
].map(([x, y, z], index) => ({ x, y, z, index, number: index + 1, radius: LIMITS.ringRadius }));

export const DROP_PANELS = [
  [1150, -30],
  [1880, 32],
  [2540, -32],
].map(([x, z], index) => ({ x, y: FIELD_Y, z, index, number: index + 1, radius: LIMITS.dropRadius }));

export const BEACONS = [
  [1190, -90],
  [1920, -85],
  [2580, -88],
].map(([x, z], index) => ({ x, y: heightAt(x, z), z, number: index + 1, panel: DROP_PANELS[index] }));

export const FLOCK_CENTERS = [
  { x: 1810, y: 90, z: -105 },
  { x: 1600, y: 61, z: -45 },
  { x: 6100, y: 80, z: 35 },
  { x: 5800, y: 110, z: 0 },
];

export function smoothstep(min, max, value) {
  const t = clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
}

export function coastlineAt(x) {
  return -145 + 32 * Math.sin(x / 260) + 16 * Math.sin(x / 83);
}

export function onStrip(x, z, strip) {
  return x >= strip.xMin && x <= strip.xMax && z >= strip.zMin && z <= strip.zMax;
}

export function stripAt(x, z) {
  return STRIPS.find(strip => onStrip(x, z, strip)) ?? null;
}

function villageDistance(x, z) {
  let distance = Infinity;
  for (const village of VILLAGES) {
    distance = Math.min(distance, Math.hypot(x - village.x, z - village.z));
  }
  return distance;
}

export function heightAt(x, z) {
  if (Math.abs(z) <= 50) return FIELD_Y;
  const inland = z - coastlineAt(x);
  const height = FIELD_Y * smoothstep(0, 48, inland)
    + smoothstep(80, 320, z) * (95 + 55 * Math.sin(x / 290) + 32 * Math.cos(z / 75));
  return lerp(FIELD_Y, height, smoothstep(70, 100, villageDistance(x, z)));
}

export function terrainSlopeAt(x, z) {
  return {
    x: (heightAt(x + 1, z) - heightAt(x - 1, z)) / 2,
    z: (heightAt(x, z + 1) - heightAt(x, z - 1)) / 2,
  };
}

export function biomeAt(x, z) {
  const inland = z - coastlineAt(x);
  if (inland <= 0) return 'sea';
  if (inland < 22) return 'sand';
  if (villageDistance(x, z) <= 70) return 'village';
  const slope = terrainSlopeAt(x, z);
  if (Math.hypot(slope.x, slope.z) > 0.65) return 'cliff';
  return z > 100 ? 'forest' : 'meadow';
}

// Refines an air-to-ground interval and returns its first ground-side sample.
export function groundIntersection(sample, start, end) {
  for (let iteration = 0; iteration < 24; iteration++) {
    const middle = (start + end) / 2;
    const point = sample(middle);
    if (point.y > heightAt(point.x, point.z)) start = middle;
    else end = middle;
  }
  return { ...sample(end), fraction: end };
}

export function phaseForSeed(seed = DEFAULT_SEED) {
  return createRng(seed)() * 2 * Math.PI;
}

const DEFAULT_PHASE = phaseForSeed();

export function ringAt(i, t, phase = DEFAULT_PHASE) {
  const ring = RINGS[i];
  return {
    ...ring,
    z: ring.z + 3 * Math.sin(0.9 * t + phase + ring.number),
    phase,
  };
}

function environmentAt(s) {
  const plane = s.plane ?? s;
  return {
    plane,
    id: s.mission?.id ?? plane.sortieId ?? 1,
    t: plane.t ?? 0,
    phase: s.phase ?? plane.phase ?? (s.seed === undefined ? DEFAULT_PHASE : phaseForSeed(s.seed)),
  };
}

export function gustFactorAt(x, z) {
  const { xMin, xMax, xFade, zMin, zFade } = COAST_WIND;
  const xFactor = clamp(Math.min(x - xMin + xFade, xMax + xFade - x) / xFade, 0, 1);
  return xFactor * clamp((z - zMin + zFade) / zFade, 0, 1);
}

export function windAt(s) {
  const { plane, id, t, phase } = environmentAt(s);
  const k = clamp((plane.y - heightAt(plane.x, plane.z)) / 25, 0, 1);
  const q = Math.sin(0.85 * t + phase);
  const r = Math.sin(0.43 * t + 2 * phase);
  switch (id) {
    case 2:
      return { x: k * q, y: 0, z: k * (1.5 + 1.2 * r) };
    case 3:
      return { x: k * (-2 + q), y: k * 0.25 * r, z: k * (-1.5 + 1.8 * q) };
    case 4: {
      const b = gustFactorAt(plane.x, plane.z);
      return { x: k * (3 + 2 * r), y: k * 1.4 * b * q, z: k * (4 + 5 * b * q) };
    }
    default:
      return { x: k * 1.2 * q, y: 0, z: 0 };
  }
}

export function flockAt(s) {
  const { id, t, phase } = environmentAt(s);
  const center = FLOCK_CENTERS[id - 1];
  return {
    ...center,
    id,
    z: center.z + 28 * Math.sin(0.6 * t + phase),
    radius: LIMITS.birdRadius,
  };
}
