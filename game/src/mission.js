import { clamp, GRAVITY, headingDelta, lerp, LIMITS, STEP } from './config.js';
import { groundVelocity, measureContact } from './flight.js';
import {
  biomeAt, DROP_PANELS, FIELD_Y, groundIntersection, heightAt, onStrip, RINGS, ringAt,
  STRIP_HALF_WIDTH, STRIP_HEADINGS, STRIPS, stripAt, windAt,
} from './world.js';

const groundStart = { x: 0, y: FIELD_Y, z: 0, speed: 0, heading: 90, grounded: true };
const eastbound = strip => ({ strip, direction: '09' });

export const SORTIES = [
  {
    id: 1,
    name: 'First Post',
    start: groundStart,
    fuel: 42,
    timeLimit: 165,
    ringCount: 5,
    dropCount: 0,
    stops: [eastbound('B')],
    kpi: 'FLY THROUGH FIVE RINGS AND LAND AT B09.',
  },
  {
    id: 2,
    name: 'Lightkeepers',
    start: groundStart,
    fuel: 52,
    timeLimit: 215,
    ringCount: 0,
    dropCount: 3,
    stops: [eastbound('B')],
    kpi: 'DELIVER THREE MAILBAGS IN ORDER AND LAND AT B09.',
  },
  {
    id: 3,
    name: 'Three Receipts',
    start: { x: -1350, y: 98, z: 0, speed: 44, heading: 90, grounded: false },
    fuel: 84,
    timeLimit: 340,
    ringCount: 0,
    dropCount: 0,
    stops: [eastbound('A'), eastbound('B'), eastbound('C')],
    kpi: 'COME TO A COMPLETE STOP AT A09, B09, THEN C09.',
  },
  {
    id: 4,
    name: 'Last Light',
    start: { x: 7200, y: 165, z: 0, speed: 47, heading: 270, grounded: false },
    fuel: 9,
    timeLimit: 115,
    ringCount: 0,
    dropCount: 0,
    stops: [{ strip: 'B', direction: '27' }],
    kpi: 'FLY THROUGH THE GUSTS AND STOP AT B27.',
  },
];

export function crossRing(prev, next, ring) {
  if (prev.x >= ring.x || next.x < ring.x) return null;
  const fraction = (ring.x - prev.x) / (next.x - prev.x);
  const t = lerp(prev.t ?? 0, next.t ?? STEP, fraction);
  const center = ring.index === undefined ? ring : ringAt(ring.index, t, ring.phase ?? prev.phase);
  const y = lerp(prev.y, next.y, fraction);
  const z = lerp(prev.z, next.z, fraction);
  const error = Math.hypot(y - center.y, z - center.z);
  return {
    t,
    x: ring.x,
    y,
    z,
    error,
    hit: error <= LIMITS.ringRadius,
    centered: error <= LIMITS.ringCenterRadius,
  };
}

export function predictDrop(plane, wind = windAt(plane)) {
  const height = plane.y - FIELD_Y;
  if (height <= 0) return null;
  const duration = Math.sqrt(2 * height / GRAVITY);
  const velocity = groundVelocity(plane, wind);
  const positionAt = time => ({
    x: plane.x + velocity.x * time,
    y: time === duration ? FIELD_Y : plane.y - 0.5 * GRAVITY * time ** 2,
    z: plane.z + velocity.z * time,
  });
  let previousTime = 0;
  for (let index = 1; index * STEP < duration; index++) {
    const time = index * STEP;
    const point = positionAt(time);
    if (point.y <= heightAt(point.x, point.z)) {
      const { fraction, ...impact } = groundIntersection(positionAt, previousTime, time);
      return { ...impact, duration: fraction, velocity };
    }
    previousTime = time;
  }
  const point = positionAt(duration);
  if (point.y < heightAt(point.x, point.z)) {
    const { fraction, ...impact } = groundIntersection(positionAt, previousTime, duration);
    return { ...impact, duration: fraction, velocity };
  }
  return { ...point, duration, velocity };
}

export function dropBlockReason(plane, pendingDrop) {
  const height = plane.y - FIELD_Y;
  if (plane.grounded) return 'AIRBORNE ONLY';
  if (height < LIMITS.minDropHeight || height > LIMITS.maxDropHeight) return 'DROP HEIGHT 30–65 M';
  if (plane.speed < LIMITS.minDropSpeed || plane.speed > LIMITS.maxDropSpeed) return 'DROP SPEED 34–52 M/S';
  if (Math.abs(plane.bank) > LIMITS.maxDropBank) return 'LEVEL WINGS';
  if (plane.stalled) return 'RECOVER FROM STALL';
  if (pendingDrop) return 'MAILBAG IN FLIGHT';
  return null;
}

export function judgeLanding(contact, strip = stripAt(contact.x, contact.z)) {
  const eastError = Math.abs(headingDelta(contact.heading, STRIP_HEADINGS['09']));
  const westError = Math.abs(headingDelta(contact.heading, STRIP_HEADINGS['27']));
  const direction = eastError <= westError ? '09' : '27';
  const headingError = Math.min(eastError, westError);
  const sink = Math.max(0, -contact.vs);
  const bank = Math.abs(contact.bank);
  const report = { ...contact, strip: strip?.id ?? null, direction, headingError, sink };
  const fail = (reason, value, limit) => ({ ...report, ok: false, reason, value, limit });
  if (!strip || !onStrip(contact.x, contact.z, strip)) {
    const surface = biomeAt(contact.x, contact.z) === 'sea' ? 'WATER' : 'TERRAIN';
    return fail(surface, { x: contact.x, z: contact.z }, 'PAVED RUNWAY');
  }
  if (contact.gear !== 1) return fail('GEAR UP', contact.gear, 1);
  if (contact.stalled) return fail('STALL', contact.stalled, false);
  if (contact.speed < LIMITS.minLandingSpeed || contact.speed > LIMITS.maxLandingSpeed) {
    return fail('SPEED', contact.speed, [LIMITS.minLandingSpeed, LIMITS.maxLandingSpeed]);
  }
  if (sink > LIMITS.maxLandingSink) return fail('SINK', sink, LIMITS.maxLandingSink);
  if (bank > LIMITS.maxLandingBank) return fail('BANK', bank, LIMITS.maxLandingBank);
  if (headingError > LIMITS.maxLandingHeadingError) return fail('HEADING', headingError, LIMITS.maxLandingHeadingError);
  const hard = sink > LIMITS.hardLandingSink;
  return { ...report, ok: true, reason: null, hard, damage: hard ? LIMITS.hardLandingDamage : 0 };
}

function targetFor(sortie, mission) {
  if (mission.rings < sortie.ringCount) return { kind: 'ring', ...RINGS[mission.rings] };
  if (mission.drops < sortie.dropCount) return { kind: 'drop', ...DROP_PANELS[mission.drops] };
  const stop = sortie.stops[mission.stops];
  if (!stop) return null;
  const strip = STRIPS.find(item => item.id === stop.strip);
  return {
    kind: 'strip',
    id: stop.strip + stop.direction,
    strip,
    direction: stop.direction,
    heading: STRIP_HEADINGS[stop.direction],
    x: stop.direction === '09' ? strip.xMin : strip.xMax,
    y: strip.y,
    z: strip.z,
  };
}

export function createMission(sortie) {
  const mission = {
    id: sortie.id,
    rings: 0,
    drops: 0,
    stops: 0,
    ringErrors: [],
    dropErrors: [],
    landings: [],
    contact: null,
    pendingDrop: null,
    waiting: false,
    remainingSec: sortie.timeLimit,
    target: null,
    signals: [],
  };
  mission.target = targetFor(sortie, mission);
  return mission;
}

const unit = value => clamp(value, 0, 1);
const mean = values => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);

export function scoreSortie(s) {
  if (!s.outcome?.success) return { score: 0, grade: null };
  const { mission, plane } = s;
  const sortie = SORTIES[mission.id - 1];
  const landing = mean(mission.landings.map(contact => unit(1
    - 0.5 * contact.sink / LIMITS.maxLandingSink
    - 0.3 * Math.abs(contact.z) / STRIP_HALF_WIDTH
    - 0.2 * contact.headingError / LIMITS.maxLandingHeadingError)));
  let quality = landing;
  if (sortie.ringCount) {
    quality = (landing + mean(mission.ringErrors.map(error => unit(1 - error / LIMITS.ringRadius)))) / 2;
  }
  if (sortie.dropCount) {
    quality = (landing + mean(mission.dropErrors.map(error => unit(1 - error / LIMITS.dropRadius)))) / 2;
  }
  const fuel = unit(plane.fuel / sortie.fuel);
  const integrity = unit(plane.integrity / 100);
  const score = Math.round(600 + 200 * unit(quality) + 100 * fuel + 100 * integrity);
  const grade = score >= 930 ? 'S' : score >= 850 ? 'A' : score >= 750 ? 'B' : 'C';
  return { score, grade };
}

function finish(s, success, reason) {
  const outcome = { success, reason, contact: s.mission.contact };
  return { ...s, outcome: { ...outcome, ...scoreSortie({ ...s, outcome }) } };
}

// s.plane is the integrated tick. prev is its predecessor; drop and enter are one-tick inputs.
export function advanceMission(s, { prev, drop = false, enter = false, wind } = {}) {
  if (s.outcome) return s;

  const sortie = SORTIES[s.mission.id - 1];
  const mission = { ...s.mission, signals: [] };
  let plane = s.plane;
  const next = { ...s, mission, plane };
  if (plane.integrity <= 0) return finish(next, false, 'BREAKUP');

  if (mission.waiting) {
    if (enter) {
      const strip = STRIPS.find(item => item.id === mission.contact.strip);
      next.plane = {
        ...plane, x: strip.xMin + 60, y: strip.y, z: strip.z,
        speed: 0, vs: 0, pitch: 0, bank: 0, heading: STRIP_HEADINGS['09'],
        throttle: 0, gear: 1, grounded: true, rollout: false,
      };
      mission.waiting = false;
      mission.contact = null;
      mission.signals.push({ type: 'depart', strip: strip.id });
    }
    return next;
  }

  mission.remainingSec = Math.max(0, sortie.timeLimit - plane.t);
  const contact = prev && measureContact(prev, plane);
  if (contact) {
    const report = judgeLanding(contact);
    mission.contact = report;
    if (!report.ok) return finish(next, false, report.reason);
    plane = {
      ...plane,
      x: report.x, y: FIELD_Y, z: report.z,
      speed: report.speed, heading: report.heading, vs: 0, bank: 0,
      grounded: true, rollout: true, throttle: 0, stalled: false, stallWarning: false,
      integrity: Math.max(0, plane.integrity - report.damage),
    };
    next.plane = plane;
    mission.signals.push({ type: 'touchdown', contact: report });
    if (plane.integrity === 0) return finish(next, false, 'BREAKUP');
  }

  if (plane.t > sortie.timeLimit) return finish(next, false, 'TIME LIMIT');
  if (prev && !prev.flockHit && plane.flockHit) mission.signals.push({ type: 'bird-strike' });
  if (prev && !prev.engineOut && plane.engineOut && !plane.grounded) {
    mission.signals.push({ type: 'engine-out' });
  }

  const target = mission.target;
  if (target?.kind === 'ring' && prev && !prev.grounded) {
    const crossing = crossRing(prev, contact ?? plane, target);
    if (crossing) {
      mission.signals.push({ type: crossing.hit ? 'ring' : 'ring-miss', target, ...crossing });
      if (crossing.hit) {
        mission.rings++;
        mission.ringErrors = [...mission.ringErrors, crossing.error];
        mission.target = targetFor(sortie, mission);
      }
    }
  }

  if (target?.kind === 'drop') {
    const pending = mission.pendingDrop;
    if (drop) {
      const reason = dropBlockReason(plane, pending);
      if (reason) mission.signals.push({ type: 'drop-blocked', reason });
      else {
        const impact = predictDrop(plane, wind);
        mission.pendingDrop = { x: plane.x, y: plane.y, z: plane.z, t: plane.t, impact };
        mission.signals.push({ type: 'release', target });
      }
    }
    if (pending && plane.t >= pending.t + pending.impact.duration) {
      const { x, z } = pending.impact;
      const error = Math.hypot(x - target.x, z - target.z);
      const hit = error <= LIMITS.dropRadius;
      mission.signals.push({ type: hit ? 'drop' : 'drop-miss', target, error, x, z });
      mission.pendingDrop = null;
      if (hit) {
        mission.drops++;
        mission.dropErrors = [...mission.dropErrors, error];
        mission.target = targetFor(sortie, mission);
      }
    }
  }

  if (!plane.grounded) {
    if (prev?.grounded && plane.engineOut && plane.y <= FIELD_Y) return finish(next, false, 'OUT OF FUEL');
    return next;
  }
  if (plane.rollout) {
    const strip = STRIPS.find(item => item.id === mission.contact.strip);
    if (!onStrip(plane.x, plane.z, strip)) return finish(next, false, 'OVERRUN');
    if (plane.speed > LIMITS.stopSpeed) return next;

    next.plane = { ...plane, speed: 0 };
    const expected = sortie.stops[mission.stops];
    if (expected.strip !== mission.contact.strip || expected.direction !== mission.contact.direction) {
      return finish(next, false, 'WRONG STRIP');
    }
    if (mission.rings < sortie.ringCount || mission.drops < sortie.dropCount) {
      return finish(next, false, 'MAIL INCOMPLETE');
    }
    mission.landings = [...mission.landings, mission.contact];
    mission.stops++;
    mission.signals.push({ type: 'stop', contact: mission.contact });
    mission.target = targetFor(sortie, mission);
    if (mission.stops === sortie.stops.length) return finish(next, true, null);
    mission.waiting = true;
    return next;
  }

  if (!stripAt(plane.x, plane.z)) return finish(next, false, 'OVERRUN');
  if (plane.fuel === 0) return finish(next, false, 'OUT OF FUEL');
  return next;
}
