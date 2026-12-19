import { clamp, DEFAULT_SEED, KNOTS_PER_MPS, LIMITS, MAX_SEED, STEP } from './config.js';
import { createAircraft, stepFlight } from './flight.js';
import { advanceMission, createMission, dropBlockReason, predictDrop, SORTIES } from './mission.js';
import { flockAt, heightAt, phaseForSeed, ringAt, windAt } from './world.js';

function selectSortie(s, id, scene) {
  const sortie = SORTIES[id - 1];
  const plane = createAircraft({ ...sortie, phase: s.phase });
  return {
    ...s, scene, sortie, plane, previousPlane: plane, mission: createMission(sortie),
    tick: 0, outcome: null, delayTicks: 0, wind: windAt(plane), flock: flockAt(plane),
    gearWarning: false, dropCue: null,
  };
}

export function createState(seed = DEFAULT_SEED) {
  if (!Number.isInteger(seed) || seed < 1 || seed > MAX_SEED) seed = DEFAULT_SEED;
  return selectSortie({
    seed, phase: phaseForSeed(seed), grades: {}, paused: false, frozen: false, accumulator: 0,
    pendingPresses: [], pendingThrottle: [], events: [],
  }, 1, 'title');
}

function currentTarget(s) {
  const target = s.mission.target;
  return target?.kind === 'ring'
    ? ringAt(target.index, s.plane.t, s.phase)
    : target;
}

function distanceToTarget(s) {
  const target = currentTarget(s);
  return target ? Math.hypot(target.x - s.plane.x, target.z - s.plane.z) : null;
}

function dropCue(s) {
  const { plane, mission, wind } = s;
  const target = mission.target;
  if (target?.kind !== 'drop') return null;
  const reason = dropBlockReason(plane, mission.pendingDrop);
  const impact = reason ? null : predictDrop(plane, wind);
  const error = impact ? Math.hypot(impact.x - target.x, impact.z - target.z) : null;
  return { reason, impact, error, ready: error !== null && error <= LIMITS.dropRadius };
}

function acceptsControls(s) {
  return !s.outcome && ['flight', 'landing', 'touchdown'].includes(s.scene);
}

function finishTick(next) {
  const { outcome, mission, plane } = next;
  if (!outcome) return next;
  const { reason, success, grade, contact } = outcome;
  const grades = 'SABC';
  const previousGrade = next.grades[mission.id];
  if (success && (!previousGrade || grades.indexOf(grade) < grades.indexOf(previousGrade))) {
    next.grades = { ...next.grades, [mission.id]: grade };
  }
  if (reason === 'TIME LIMIT' || reason === 'OUT OF FUEL') {
    next.scene = 'result';
  } else if (reason === 'BREAKUP' || reason === 'OVERRUN' || contact?.ok === false) {
    next.scene = 'crash';
    if (contact?.ok === false) {
      next.plane = { ...plane, x: contact.x, y: heightAt(contact.x, contact.z), z: contact.z };
    }
    next.events.push({ type: 'crash', outcome });
  }
  next.events.push({ type: 'outcome', outcome });
  return next;
}

function tickGame(s, input, press, throttleDelta) {
  const confirm = press === 'Enter';
  const id = s.mission.id;
  if (s.scene === 'title') {
    if (confirm) return selectSortie(s, id, 'briefing');
    if (press === 'ArrowLeft' || press === 'ArrowRight') {
      return selectSortie(s, (id + (press === 'ArrowLeft' ? 2 : 4)) % 4 + 1, 'title');
    }
    return s;
  }
  if (s.scene === 'briefing') return confirm ? selectSortie(s, id, 'flight') : s;
  if (s.scene === 'result') {
    if (!confirm) return s;
    if (!s.outcome.success) return selectSortie(s, id, 'briefing');
    return id === 4 ? selectSortie(s, 1, 'title') : selectSortie(s, id + 1, 'briefing');
  }
  if (s.outcome) {
    const delayTicks = s.delayTicks + 1;
    const scene = delayTicks * STEP >= LIMITS.resultDelay ? 'result' : s.scene;
    return { ...s, scene, tick: s.tick + 1, delayTicks, previousPlane: s.plane };
  }

  const prev = s.plane;
  if (s.mission.waiting) {
    if (!confirm) return { ...s, previousPlane: prev };
    const next = advanceMission(s, { enter: true });
    return {
      ...next, scene: 'flight', previousPlane: next.plane, wind: windAt(next),
      flock: flockAt(next), events: next.mission.signals,
    };
  }

  const plane = stepFlight(prev, {
    ...input, toggleGear: press === 'KeyG', throttleDelta,
  }, s.wind, STEP);
  const wind = windAt(plane);
  const next = advanceMission({ ...s, plane, tick: s.tick + 1, previousPlane: prev }, {
    prev, wind, drop: press === 'Space',
  });
  next.events = [...next.mission.signals];
  next.wind = next.plane.grounded ? windAt(next) : wind;
  next.flock = flockAt(next);

  if (plane.rollout || next.plane.rollout) {
    next.scene = 'touchdown';
  } else if (!next.outcome) {
    const distance = distanceToTarget(next);
    const limit = s.scene === 'landing' ? LIMITS.landingExitDistance : LIMITS.landingEntryDistance;
    next.scene = next.mission.target?.kind === 'strip' && distance <= limit ? 'landing' : 'flight';
  }

  next.dropCue = next.outcome ? null : dropCue(next);
  next.gearWarning = next.scene === 'landing' && !plane.grounded && plane.gear === 0
    && plane.y - heightAt(plane.x, plane.z) <= 65;
  if (next.gearWarning && !s.gearWarning) next.events.push({ type: 'gear-warning' });
  if (!prev.stallWarning && next.plane.stallWarning) next.events.push({ type: 'stall-warning' });
  if (!prev.birdWarning && next.plane.birdWarning) next.events.push({ type: 'birds', flock: next.flock });
  if (prev.grounded && !next.plane.grounded && !next.outcome) next.events.push({ type: 'takeoff' });
  if (press === 'KeyG' && prev.grounded) next.events.push({ type: 'gear-blocked', reason: 'AIRBORNE ONLY' });
  if (press === 'Space' && s.mission.target?.kind !== 'drop') {
    next.events.push({ type: 'drop-blocked', reason: 'NO DROP TARGET' });
  }
  return finishTick(next);
}

export function stepGame(s, input = {}, dt = STEP) {
  if (s.frozen) return s;
  const pressed = [...(input.pressed ?? [])];
  for (const [active, key] of [
    [input.confirm, 'Enter'], [input.drop, 'Space'], [input.gear ?? input.toggleGear, 'KeyG'],
    [input.pause, 'KeyP'],
  ]) {
    if (active && !pressed.includes(key)) pressed.push(key);
  }
  const pausable = ['flight', 'landing', 'touchdown'].includes(s.scene);
  const pauseCount = pressed.filter(key => key === 'KeyP').length;
  if (input.blurred || (pausable && pauseCount)) {
    return {
      ...s, paused: pausable && Boolean(input.blurred || (pauseCount % 2 ? !s.paused : s.paused)),
      accumulator: 0, pendingPresses: [], pendingThrottle: [], events: [], previousPlane: s.plane,
    };
  }
  if (s.paused) return s;

  const pendingPresses = [...s.pendingPresses, ...pressed.filter(key =>
    key !== 'KeyP' && (s.scene === 'title' || !key.startsWith('Arrow')))];
  const pendingThrottle = [...s.pendingThrottle];
  if (acceptsControls(s) && !s.mission.waiting) {
    pendingThrottle.push(...(input.throttleSteps ?? [input.throttleStep ?? input.throttleDelta ?? 0]).filter(Boolean));
  }
  let accumulator = s.accumulator + (Number.isFinite(dt) ? clamp(dt, 0, LIMITS.maxFrameSeconds) : 0);
  let next = s;
  const events = [];
  while (accumulator + 1e-12 >= STEP) {
    const throttle = pendingThrottle.reduce((value, step) => clamp(value + step, 0, 1), next.plane.throttle);
    const throttleDelta = throttle - next.plane.throttle;
    pendingThrottle.length = 0;
    next = tickGame({ ...next, events: [] }, input, pendingPresses.shift(), throttleDelta);
    events.push(...next.events);
    accumulator -= STEP;
  }
  return { ...next, events, pendingPresses, pendingThrottle, accumulator: Math.max(0, accumulator) };
}

export function telemetry(s) {
  const { scene, tick, paused, frozen, plane, mission, outcome } = s;
  const { x, y, z, speed, heading, pitch, bank, vs, throttle, gear, grounded, stalled, fuel, integrity } = plane;
  const { id, rings, drops, stops, target, remainingSec } = mission;
  const targetLabel = target?.id ?? (target ? `${target.kind.toUpperCase()} ${target.number}` : null);
  return {
    scene, tick, paused, frozen, sortie: id, x, y, z, agl: y - heightAt(x, z),
    speed, kt: speed * KNOTS_PER_MPS, heading, pitch, bank, vs, throttle, gear, grounded,
    stalled, fuel, integrity, rings, drops, stops, target: targetLabel, distance: distanceToTarget(s),
    remainingSec, outcome: outcome && structuredClone(outcome),
  };
}

export function freezeState(s) {
  return {
    ...s, frozen: true, previousPlane: s.plane, accumulator: 0,
    events: [], pendingPresses: [], pendingThrottle: [],
  };
}

export function replayShot(plan) {
  let s = createState(plan.seed);
  for (let tick = 0; tick <= plan.maxTicks; tick++) {
    if (s.mission.id === plan.sortie && plan.reached(s)) return freezeState(s);
    if (s.scene === 'result' || s.scene === 'crash' || tick === plan.maxTicks) break;
    s = stepGame(s, plan.input(s), STEP);
  }
  throw new Error(`Shot ${plan.shot} did not reach its capture conditions`);
}
