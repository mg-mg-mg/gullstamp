import { clamp, DEG, GRAVITY, headingDelta, lerp, LIMITS, STEP, wrapHeading } from './config.js';
import { FIELD_Y, flockAt, groundIntersection, heightAt, phaseForSeed, windAt } from './world.js';

export const CALM = { x: 0, y: 0, z: 0 };

export function createAircraft(sortie) {
  const { start } = sortie;
  return {
    sortieId: sortie.id,
    phase: sortie.phase ?? phaseForSeed(sortie.seed),
    x: start.x,
    y: start.y,
    z: start.z,
    speed: start.speed,
    heading: start.heading,
    vs: 0,
    pitch: 0,
    bank: 0,
    throttle: start.grounded ? 0 : 0.5,
    gear: start.grounded ? 1 : 0,
    grounded: start.grounded,
    rollout: false,
    stalled: false,
    stallWarning: false,
    fuel: sortie.fuel,
    integrity: 100,
    engineOut: false,
    invulnerableUntil: 0,
    flockHit: false,
    birdWarning: false,
    tick: 0,
    t: 0,
  };
}

function approach(value, target, amount) {
  return value + clamp(target - value, -amount, amount);
}

export function groundVelocity(plane, wind = CALM) {
  const heading = plane.heading * DEG;
  const speed = plane.speed * Math.cos(plane.pitch * DEG);
  return {
    x: speed * Math.sin(heading) + wind.x,
    z: speed * Math.cos(heading) + wind.z,
  };
}

export function stallSpeed(pitch, bank) {
  return 26 / Math.sqrt(Math.cos(bank * DEG)) + 0.18 * Math.max(pitch, 0);
}

function segmentDistanceSquared(ax, ay, az, bx, by, bz) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const lengthSquared = dx * dx + dy * dy + dz * dz;
  const t = lengthSquared > 0
    ? clamp(-(ax * dx + ay * dy + az * dz) / lengthSquared, 0, 1)
    : 0;
  return (ax + t * dx) ** 2 + (ay + t * dy) ** 2 + (az + t * dz) ** 2;
}

function checkFlock(prev, next) {
  if (next.flockHit) return;
  const flock = flockAt(next);
  const x = next.x - flock.x;
  const y = next.y - flock.y;
  const z = next.z - flock.z;
  const radiusSquared = flock.radius ** 2;
  if (next.t >= next.invulnerableUntil) {
    const start = flockAt(prev);
    const ground = measureContact(prev, next);
    const end = ground ?? next;
    const endFlock = ground ? flockAt({ ...next, t: ground.t }) : flock;
    if (segmentDistanceSquared(
      prev.x - start.x, prev.y - start.y, prev.z - start.z,
      end.x - endFlock.x, end.y - endFlock.y, end.z - endFlock.z,
    ) <= radiusSquared) {
      next.integrity = Math.max(0, next.integrity - LIMITS.birdDamage);
      next.speed = Math.max(12, next.speed - LIMITS.birdSpeedLoss);
      next.invulnerableUntil = next.t + LIMITS.birdInvulnerability;
      next.flockHit = true;
      return;
    }
  }
  const heading = next.heading * DEG;
  const pitch = next.pitch * DEG;
  const forward = LIMITS.birdWarningDistance * Math.cos(pitch);
  const dx = forward * Math.sin(heading);
  const dy = LIMITS.birdWarningDistance * Math.sin(pitch);
  const dz = forward * Math.cos(heading);
  next.birdWarning = x * dx + y * dy + z * dz < 0
    && segmentDistanceSquared(x, y, z, x + dx, y + dy, z + dz) <= radiusSquared;
}

// Input has held control booleans, a one-tick toggleGear, and a signed throttleDelta.
export function stepFlight(plane, input = {}, wind = windAt(plane), dt = STEP) {
  const power = Number(!!input.throttleUp) - Number(!!input.throttleDown);
  const turn = Number(!!input.bankRight) - Number(!!input.bankLeft);
  const brake = Boolean(input.brake);
  const tick = plane.tick + 1;
  const next = {
    ...plane,
    tick,
    t: dt === STEP && plane.t === plane.tick * STEP ? tick * STEP : plane.t + dt,
    throttle: plane.rollout ? 0 : clamp(plane.throttle + 0.50 * power * dt + (input.throttleDelta ?? 0), 0, 1),
    gear: !plane.grounded && input.toggleGear ? 1 - plane.gear : plane.gear,
    birdWarning: false,
  };

  if (plane.fuel > 0) {
    next.fuel = Math.max(0, plane.fuel - (0.08 + 0.26 * next.throttle ** 2) * dt);
  }
  next.engineOut = next.fuel === 0;
  const thrust = next.engineOut ? 0 : next.throttle;

  let pitchTarget = 0;
  if (Boolean(input.pitchUp) !== Boolean(input.pitchDown)) pitchTarget = input.pitchUp ? 10 : -4;
  if (plane.grounded) pitchTarget = Math.max(0, pitchTarget);
  if (plane.stalled) pitchTarget = -4;
  next.pitch = approach(plane.pitch, pitchTarget, 24 * dt);

  if (plane.grounded) {
    next.bank = 0;
    next.speed = clamp(plane.speed + (5 * thrust - 0.025 * plane.speed - 0.6 - 6 * Number(brake)) * dt, 0, 65);
    next.heading = wrapHeading(plane.heading + turn * Math.min(12, 0.45 * next.speed) * dt);
    next.grounded = plane.rollout || brake || next.speed < 32 || next.pitch < 6;
  } else {
    const bankLimit = plane.stalled ? 20 : 45;
    next.bank = approach(plane.bank, turn * bankLimit, 72 * dt);
    const sinPitch = Math.sin(next.pitch * DEG);
    const bankLoss = 1 - Math.cos(next.bank * DEG);
    const acceleration = next.engineOut
      ? (34 - 3 * next.gear - plane.speed) / 5 - 4 * sinPitch
      : (22 + 46 * thrust - 4 * next.gear - plane.speed) / 4 - 4 * sinPitch - 1.2 * bankLoss;
    next.speed = clamp(plane.speed + acceleration * dt, 12, 78);
    next.heading = wrapHeading(
      plane.heading + GRAVITY * Math.tan(next.bank * DEG) / (Math.max(next.speed, 22) * DEG) * dt,
    );
  }

  if (next.grounded) {
    const heading = next.heading * DEG;
    next.x += next.speed * Math.sin(heading) * dt;
    next.z += next.speed * Math.cos(heading) * dt;
    next.y = FIELD_Y;
    next.vs = 0;
    next.stalled = false;
    next.stallWarning = false;
    return next;
  }

  const threshold = stallSpeed(next.pitch, next.bank);
  next.stalled = plane.stalled
    ? next.speed < threshold + 3 || next.pitch > 2
    : next.speed < threshold;
  next.stallWarning = next.speed < threshold + 4;
  const air = plane.grounded ? CALM : wind;
  next.vs = next.speed * Math.sin(next.pitch * DEG) - 3 * (1 - Math.cos(next.bank * DEG)) + air.y;
  if (next.stalled) next.vs -= 7;
  if (next.engineOut) next.vs = Math.min(-2.8, next.vs - 3.2 - 0.6 * next.gear);

  const velocity = groundVelocity(next, air);
  next.x += velocity.x * dt;
  next.z += velocity.z * dt;
  next.y += next.vs * dt;
  checkFlock(plane, next);
  return next;
}

export function measureContact(prev, next) {
  if (prev.grounded || next.grounded) return null;
  const prevHeight = heightAt(prev.x, prev.z);
  const nextHeight = heightAt(next.x, next.z);
  if (prev.y < prevHeight || next.y > nextHeight) return null;

  const pointAt = fraction => ({
    x: lerp(prev.x, next.x, fraction),
    y: lerp(prev.y, next.y, fraction),
    z: lerp(prev.z, next.z, fraction),
  });
  const point = prev.y === prevHeight ? { ...pointAt(0), fraction: 0 }
    : groundIntersection(pointAt, 0, 1);
  const { fraction } = point;
  return {
    ...point,
    t: lerp(prev.t, next.t, fraction),
    speed: lerp(prev.speed, next.speed, fraction),
    vs: lerp(prev.vs, next.vs, fraction),
    bank: lerp(prev.bank, next.bank, fraction),
    heading: wrapHeading(prev.heading + headingDelta(prev.heading, next.heading) * fraction),
    gear: next.gear,
    stalled: next.stalled,
  };
}
