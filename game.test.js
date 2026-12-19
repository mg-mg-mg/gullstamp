import assert from 'node:assert/strict';
import test from 'node:test';
import { chaseCamera, clipNear, project } from './game/src/camera.js';
import { DEG, LIMITS, STEP, headingDelta } from './game/src/config.js';
import { CALM, createAircraft, stepFlight } from './game/src/flight.js';
import {
  SORTIES, advanceMission, crossRing, judgeLanding, predictDrop, scoreSortie,
} from './game/src/mission.js';
import { createRng } from './game/src/rng.js';
import { centerlineFeedback } from './game/src/scene-flight.js';
import { prepareShot } from './game/src/shots.js';
import { createState, replayShot, stepGame, telemetry } from './game/src/state.js';
import { DROP_PANELS, RINGS, STRIPS, flockAt, heightAt, ringAt, windAt } from './game/src/world.js';

function near(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);
}

function startSortie(id) {
  let state = createState(19);
  for (let i = 1; i < id; i++) state = stepGame(state, { pressed: ['ArrowRight'] });
  return stepGame(stepGame(state, { confirm: true }), { confirm: true });
}

test('seeded RNG repeats 100 draws, varies by seed and stays in [0, 1)', () => {
  const draw = seed => Array.from({ length: 100 }, createRng(seed));
  const samples = draw(19);
  assert.deepEqual(samples, draw(19));
  assert.notDeepEqual(samples, draw(73));
  assert.ok([...samples, ...draw(73)].every(value => value >= 0 && value < 1));
});

test('runways and delivery panels lie at 12 metres', () => {
  for (const { x, z, xMin, xMax, zMin, zMax } of STRIPS) {
    assert.equal(heightAt(x, z), 12);
    for (const end of [xMin, xMax]) {
      for (const edge of [zMin, zMax]) assert.equal(heightAt(end, edge), 12);
    }
  }
  for (const { x, z } of DROP_PANELS) assert.equal(heightAt(x, z), 12);
});

test('the chase camera centres the aircraft and excludes points behind the near plane', () => {
  const plane = { x: 102, y: 78, z: -5, heading: 90 };
  const camera = chaseCamera(plane);
  const point = project(camera, plane);
  near(point.x, 640, 1);
  near(point.y, 498, 1);
  assert.equal(project(camera, { ...camera, x: camera.x + 1 }), null);
  const outside = { x: 0, y: 0, depth: 1 };
  const inside = { x: 2, y: 0, depth: 3 };
  assert.deepEqual(clipNear([outside]), []);
  assert.deepEqual(clipNear([outside, inside]), [{ x: 1, y: 0, depth: 2 }, inside]);
});

test('W adds half a throttle in 60 ticks and W/S clamp at both ends', () => {
  let plane = createAircraft(SORTIES[0]);
  for (let i = 0; i < 60; i++) plane = stepFlight(plane, { throttleUp: true }, CALM);
  near(plane.throttle, 0.5);
  for (let i = 0; i < 61; i++) plane = stepFlight(plane, { throttleUp: true }, CALM);
  assert.equal(plane.throttle, 1);
  for (let i = 0; i < 121; i++) plane = stepFlight(plane, { throttleDown: true }, CALM);
  assert.equal(plane.throttle, 0);
});

test('neutral levels pitch and bank while preserving throttle and settled heading', () => {
  let plane = { ...createAircraft(SORTIES[2]), pitch: 10, bank: 45 };
  for (let i = 0; i < 40; i++) plane = stepFlight(plane, {}, CALM);
  assert.equal(plane.pitch, 0);
  assert.equal(plane.bank, 0);
  assert.equal(plane.throttle, 0.5);
  assert.equal(stepFlight(plane, {}, CALM).heading, plane.heading);
});

test('turning right wraps heading through 359 to 0 degrees', () => {
  let plane = { ...createAircraft(SORTIES[2]), heading: 359, bank: 30, speed: 45 };
  for (let i = 0; i < 10 && plane.heading >= 359; i++) {
    plane = stepFlight(plane, { bankRight: true }, CALM);
  }
  assert.ok(plane.heading >= 0 && plane.heading < 1);
});

test('30 degrees of bank at 45 m/s turns at about 7.2 degrees/s and adds sink', () => {
  const plane = { ...createAircraft(SORTIES[2]), speed: 45 };
  for (const [sign, input] of [[1, { bankRight: true }], [-1, { bankLeft: true }]]) {
    const next = stepFlight({ ...plane, bank: sign * (30 - 72 * STEP) }, input, CALM);
    near(next.bank, sign * 30);
    near(headingDelta(plane.heading, next.heading) / STEP, sign * 7.2, 0.1);
    near(next.vs, -3 * (1 - Math.cos(30 * DEG)));
  }
  assert.equal(stepFlight(plane, {}, CALM).vs, 0);
});

test('lift-off requires at least 32 m/s and 6 degrees of pitch with the brake released', () => {
  const plane = { ...createAircraft(SORTIES[0]), speed: 32, pitch: 5.6, throttle: 0.28 };
  const takeoff = stepFlight(plane, { pitchUp: true }, CALM);
  assert.equal(takeoff.speed, 32);
  assert.equal(takeoff.pitch, 6);
  assert.equal(takeoff.grounded, false);
  assert.ok(takeoff.y > 12);
  assert.equal(stepFlight({ ...plane, speed: 31.99 }, { pitchUp: true }, CALM).grounded, true);
  assert.equal(stepFlight({ ...plane, pitch: 5.59 }, { pitchUp: true }, CALM).grounded, true);
  const braking = stepFlight({ ...plane, speed: 33 }, { pitchUp: true, brake: true }, CALM);
  assert.ok(braking.speed > 32);
  assert.equal(braking.grounded, true);
});

test('stall entry adds sink and recovery needs both speed margin and low pitch', () => {
  const plane = createAircraft(SORTIES[2]);
  const stalled = stepFlight({ ...plane, speed: 25 }, {}, CALM);
  assert.equal(stalled.stalled, true);
  assert.equal(stalled.vs, -7);
  const slow = stepFlight({ ...stalled, speed: 27 }, {}, CALM);
  assert.ok(slow.speed > 26 && slow.speed < 29);
  assert.equal(slow.stalled, true);
  const noseHigh = stepFlight({ ...stalled, speed: 35, pitch: 3 }, {}, CALM);
  assert.equal(noseHigh.stalled, true);
  assert.ok(noseHigh.pitch < 3);
  assert.equal(stepFlight({ ...noseHigh, pitch: 2 }, {}, CALM).stalled, false);
});

test('zero fuel allows a descending glide even with up pitch and full throttle', () => {
  const plane = { ...createAircraft(SORTIES[3]), fuel: 0, throttle: 1, pitch: 10 };
  const next = stepFlight(plane, { pitchUp: true }, CALM);
  assert.equal(next.engineOut, true);
  assert.equal(next.fuel, 0);
  assert.equal(next.grounded, false);
  assert.equal(next.vs, -2.8);
  assert.ok(next.speed < plane.speed && next.y < plane.y && next.x < plane.x);
});

test('bird strikes deduct damage once per flock and allow 1.5 seconds of grace', () => {
  const plane = createAircraft(SORTIES[2]);
  const flock = flockAt(plane);
  const hit = stepFlight({ ...plane, x: flock.x, y: flock.y, z: flock.z }, {}, CALM);
  assert.equal(hit.integrity, 75);
  assert.equal(hit.flockHit, true);
  near(hit.invulnerableUntil - hit.t, 1.5);
  const afterGrace = { ...hit, t: hit.invulnerableUntil, tick: 91 };
  const placeInFlock = plane => {
    const { x, y, z } = flockAt(plane);
    return { ...plane, x, y, z };
  };
  assert.equal(stepFlight(placeInFlock(afterGrace), {}, CALM).integrity, 75);

  const other = { ...hit, sortieId: 4, flockHit: false, tick: 89, t: 89 * STEP };
  assert.equal(stepFlight(placeInFlock(other), {}, CALM).integrity, 75);
  const atExpiry = stepFlight(placeInFlock({ ...other, tick: 90, t: 90 * STEP }), {}, CALM);
  near(atExpiry.t, hit.invulnerableUntil);
  assert.equal(atExpiry.integrity, 50);
});

test('a forward ring crossing includes the gate edge and rejects outside and reverse passes', () => {
  const ring = { x: 650, y: 78, z: 0 };
  const before = { x: 649, y: ring.y + LIMITS.ringRadius, z: 0 };
  const after = { ...before, x: 650 };
  const edge = crossRing(before, after, ring);
  assert.equal(edge.error, LIMITS.ringRadius);
  assert.equal(edge.hit, true);
  assert.equal(edge.centered, false);
  const outsideY = before.y + 0.01;
  assert.equal(crossRing({ ...before, y: outsideY }, { ...after, y: outsideY }, ring).hit, false);
  const centerEdgeY = ring.y + LIMITS.ringCenterRadius;
  assert.equal(crossRing({ ...before, y: centerEdgeY }, { ...after, y: centerEdgeY }, ring).centered, true);
  assert.equal(crossRing(after, before, ring), null);
  assert.equal(crossRing(after, { ...after, x: 651 }, ring), null);
});

test('ring crossing interpolates time and position against the moving centre', () => {
  const phase = 0;
  const ring = ringAt(0, 0, phase);
  const centre = ringAt(0, 1, phase);
  const edgeY = centre.y + LIMITS.ringRadius;
  const crossing = crossRing(
    { x: ring.x - 2, y: edgeY - 2, z: centre.z - 1, t: 0 },
    { x: ring.x + 2, y: edgeY + 2, z: centre.z + 1, t: 2 },
    ring,
  );
  assert.equal(crossing.t, 1);
  assert.equal(crossing.error, LIMITS.ringRadius);
  assert.equal(crossing.hit, true);
});

test('straight east along the runway centreline misses rings 2, 3 and 4 even at their closest sway', () => {
  const missed = RINGS.filter(ring => {
    const phase = -ring.number - Math.sign(ring.z) * Math.PI / 2;
    const before = { x: ring.x - 1, y: ring.y, z: 0, t: -STEP, phase };
    const after = { ...before, x: ring.x, t: 0 };
    return !crossRing(before, after, ring).hit;
  });
  assert.deepEqual(missed.map(ring => ring.number), [2, 3, 4]);
});

test('the mission advances the active ring only once', () => {
  const state = startSortie(1);
  const ring = ringAt(0, STEP, state.phase);
  const prev = { ...state.plane, x: ring.x - 1, y: ring.y, z: ring.z, grounded: false };
  const plane = { ...prev, x: ring.x, t: STEP };
  const first = advanceMission({ ...state, plane }, { prev });
  assert.equal(first.mission.rings, 1);
  assert.equal(first.mission.target.number, 2);
  const repeated = advanceMission(first, { prev });
  assert.equal(repeated.mission.rings, 1);
  assert.equal(repeated.mission.ringErrors.length, 1);
});

test('a drop at 45 m height and 45 m/s leads the aircraft by 136 metres', () => {
  const plane = { ...createAircraft(SORTIES[1]), y: 57, speed: 45, grounded: false };
  const impact = predictDrop(plane, CALM);
  near(impact.x - plane.x, 136, 1);
  near(impact.z, plane.z);
  assert.equal(impact.y, 12);
});

for (const [offset, hits] of [[38, true], [38.01, false]]) {
  test(`a mailbag landing ${offset} metres off centre ${hits ? 'stamps the panel' : 'misses the panel'}`, () => {
    const state = startSortie(2);
    const { x, z } = state.mission.target;
    const plane = { ...state.plane, x, y: 57, z, speed: 45, grounded: false };
    const lead = predictDrop(plane, CALM).x - x;
    plane.x += offset - lead;
    const released = advanceMission({ ...state, plane }, { drop: true, wind: CALM });
    const bag = released.mission.pendingDrop;
    assert.ok(bag);
    const landed = advanceMission({ ...released, plane: { ...plane, t: bag.t + bag.impact.duration } });
    assert.equal(landed.mission.drops, Number(hits));
    assert.equal(landed.mission.pendingDrop, null);
    assert.equal(landed.mission.target.number, hits ? 2 : 1);
    near(landed.mission.signals[0].error, offset);
  });
}

test('pressing Space during a pending drop keeps the first bag in flight', () => {
  let state = startSortie(2);
  state = { ...state, plane: { ...state.plane, x: 1014, y: 57, z: -30, speed: 45, grounded: false } };
  state = stepGame(state, { drop: true });
  const bag = state.mission.pendingDrop;
  assert.ok(bag);
  state = stepGame(state, { drop: true });
  assert.equal(state.mission.pendingDrop, bag);
  assert.equal(state.mission.drops, 0);
  assert.deepEqual(state.events, [{ type: 'drop-blocked', reason: 'MAILBAG IN FLIGHT' }]);
});

const safeContact = { x: STRIPS[0].x, y: 12, z: 0, speed: 40, vs: -2, bank: 0, heading: 90, gear: 1 };

test('approach centreline feedback uses the unrounded lateral offset at the tolerance', () => {
  const { centerlineTolerance } = LIMITS;
  assert.deepEqual(centerlineFeedback(centerlineTolerance), ['ON CENTERLINE', true]);
  assert.deepEqual(centerlineFeedback(-centerlineTolerance), ['ON CENTERLINE', true]);
  assert.deepEqual(centerlineFeedback(centerlineTolerance + 0.01), ['5 m N OF STRIP', false]);
  assert.deepEqual(centerlineFeedback(-centerlineTolerance - 0.01), ['5 m S OF STRIP', false]);
});

for (const [label, field, boundary, outside, reason] of [
  ['minimum speed', 'speed', 30, 29.99, 'SPEED'],
  ['maximum speed', 'speed', 49, 49.01, 'SPEED'],
  ['sink', 'vs', -4.5, -4.51, 'SINK'],
  ['right bank', 'bank', 12, 12.01, 'BANK'],
  ['left bank', 'bank', -12, -12.01, 'BANK'],
  ['clockwise heading error', 'heading', 105, 105.01, 'HEADING'],
  ['counterclockwise heading error', 'heading', 75, 74.99, 'HEADING'],
]) {
  test(`landing accepts the ${label} boundary and rejects a value just outside`, () => {
    assert.equal(judgeLanding({ ...safeContact, [field]: boundary }).ok, true);
    const report = judgeLanding({ ...safeContact, [field]: outside });
    assert.equal(report.ok, false);
    assert.equal(report.reason, reason);
  });
}

function touchdown(state, strip, overrides = {}) {
  const plane = {
    ...state.plane, ...safeContact, x: strip.x, y: 11.99, grounded: false, ...overrides,
  };
  const prev = { ...plane, y: 12.01, t: plane.t - STEP };
  return advanceMission({ ...state, plane, scene: 'touchdown' }, { prev });
}

function rolling(state, overrides = {}) {
  return {
    ...state, wind: CALM, plane: { ...state.plane, speed: 1.01, ...overrides },
  };
}

test('sortie 03 needs A09, B09 and C09 in order and preserves resources and receipts', () => {
  let state = startSortie(3);
  state = { ...state, plane: { ...state.plane, fuel: 70, integrity: 85 } };
  for (const [i, strip] of STRIPS.entries()) {
    assert.equal(state.mission.target.id, strip.id + '09');
    const contact = touchdown(state, strip);
    assert.equal(contact.mission.stops, i);
    state = stepGame(rolling(contact), { brake: true });
    assert.equal(state.mission.stops, i + 1);
    assert.equal(state.plane.speed, 0);
    assert.deepEqual(state.mission.landings.map(c => c.strip + c.direction), ['A09', 'B09', 'C09'].slice(0, i + 1));
    if (i === STRIPS.length - 1) break;
    assert.equal(state.mission.waiting, true);
    assert.equal(state.outcome, null);
    const { fuel, integrity } = state.plane;
    assert.ok(fuel < 70);
    assert.equal(integrity, 85);
    assert.deepEqual(telemetry(stepGame(state, { throttleUp: true })), telemetry(state));
    const resumed = stepGame(state, { confirm: true });
    assert.equal(resumed.scene, 'flight');
    assert.equal(resumed.plane.x, strip.xMin + 60);
    assert.equal(resumed.plane.fuel, fuel);
    assert.equal(resumed.plane.integrity, integrity);
    assert.deepEqual(resumed.mission.landings, state.mission.landings);
    state = resumed;
  }
  assert.equal(state.outcome.success, true);
});

test('a safe stop at the wrong strip or in the wrong direction fails', () => {
  const state = startSortie(3);
  for (const contact of [touchdown(state, STRIPS[1]), touchdown(state, STRIPS[0], { heading: 270 })]) {
    assert.equal(contact.mission.contact.ok, true);
    const stopped = stepGame(rolling(contact), { brake: true });
    assert.equal(stopped.outcome.reason, 'WRONG STRIP');
    assert.equal(stopped.mission.stops, 0);
  }
});

test('running off the end or side of the runway while braking fails', () => {
  const strip = STRIPS[0];
  const contact = touchdown(startSortie(3), strip);
  for (const position of [{ x: strip.xMax, heading: 90 }, { z: strip.zMax, heading: 75 }]) {
    const overrun = stepGame(rolling(contact, { speed: 40, ...position }), { brake: true });
    assert.equal(overrun.outcome.reason, 'OVERRUN');
    assert.equal(overrun.scene, 'crash');
  }
});

test('a stop at the time limit succeeds and a tick late times out', () => {
  const state = startSortie(4);
  const contact = touchdown(state, STRIPS[1], { heading: 270 });
  const deadline = state.sortie.timeLimit;
  const tick = Math.round(deadline / STEP);
  for (const [startTick, success] of [[tick - 1, true], [tick, false]]) {
    const stopped = stepGame(rolling(contact, { tick: startTick, t: startTick * STEP }), { brake: true });
    assert.equal(stopped.outcome.success, success);
    assert.equal(stopped.outcome.reason, success ? null : 'TIME LIMIT');
  }
});

test('airframe breakup takes priority over a qualifying stop', () => {
  const contact = touchdown(startSortie(4), STRIPS[1], { heading: 270 });
  const broken = stepGame(rolling(contact, { integrity: 0 }), { brake: true });
  assert.equal(broken.outcome.success, false);
  assert.equal(broken.outcome.reason, 'BREAKUP');
  assert.equal(broken.scene, 'crash');
  assert.equal(broken.mission.stops, 0);
});

test('a hard landing can break up the airframe before a stop is credited', () => {
  const state = startSortie(4);
  const broken = touchdown(state, STRIPS[1], { heading: 270, vs: -4, integrity: 20 });
  assert.equal(broken.mission.contact.ok, true);
  assert.equal(broken.plane.integrity, 0);
  assert.equal(broken.outcome.reason, 'BREAKUP');
  assert.equal(broken.mission.stops, 0);
});

test('sortie 04 can glide through touchdown and stop at B27 with no fuel', () => {
  let state = startSortie(4);
  const plane = {
    ...state.plane, x: 4490, y: 18, z: 0, speed: 34, gear: 1, vs: -3.8, fuel: 0,
  };
  state = { ...state, plane, wind: windAt(plane) };
  for (let i = 0; i < 600 && !state.outcome; i++) state = stepGame(state, { brake: true });
  assert.equal(state.plane.fuel, 0);
  assert.equal(state.plane.engineOut, true);
  assert.equal(state.outcome?.success, true, state.outcome?.reason);
  assert.equal(state.mission.stops, 1);
  assert.equal(state.outcome.contact.strip + state.outcome.contact.direction, 'B27');
});

test('grades change at 750, 850 and 930 after rounding the score', () => {
  const state = startSortie(4);
  for (const [threshold, lower, upper, sink, fuelPoints] of [
    [750, 'C', 'B', 4.5, 0],
    [850, 'B', 'A', 0, 0],
    [930, 'A', 'S', 0, 75],
  ]) {
    for (const [offset, grade] of [[-1, lower], [0, upper], [1, upper]]) {
      const base = 800 - 100 * sink / 4.5 + fuelPoints;
      const score = threshold + offset;
      const result = scoreSortie({
        ...state, outcome: { success: true },
        mission: { ...state.mission, landings: [{ sink, z: 0, headingError: 0 }] },
        plane: { ...state.plane, fuel: state.sortie.fuel * fuelPoints / 100, integrity: score - base - 0.25 },
      });
      assert.deepEqual(result, { score, grade });
    }
  }
});

test('replaying the same input reaches the same final telemetry', () => {
  const tape = prepareShot('landing', 19);
  let state = createState(tape.seed);
  const inputs = [];
  while (!tape.reached(state) && inputs.length < tape.maxTicks) {
    const input = tape.input(state);
    inputs.push(input);
    state = stepGame(state, input);
  }
  assert.ok(tape.reached(state), state.outcome?.reason);
  assert.equal(state.outcome.success, true);
  assert.equal(state.mission.rings, 5);
  assert.deepEqual(telemetry(inputs.reduce((s, input) => stepGame(s, input), createState(tape.seed))),
    telemetry(state));
});

test('the landing replay banks through rings 2–4 and stops at B09 with a good grade', () => {
  const tape = prepareShot('landing', 19);
  const banks = [];
  const state = replayShot({
    ...tape,
    input(s) {
      if (s.events.some(event => event.type === 'ring')) banks.push(Math.abs(s.plane.bank));
      return tape.input(s);
    },
  });
  assert.equal(banks.length, 5);
  assert.ok(banks.slice(1, 4).every(bank => bank > 20), `Ring banks: ${banks.join(', ')}`);
  assert.equal(state.outcome.success, true);
  assert.match(state.outcome.grade, /^[AS]$/);
  assert.equal(state.mission.contact.strip + state.mission.contact.direction, 'B09');
  assert.equal(state.mission.stops, 1);
  assert.ok(state.plane.speed <= LIMITS.stopSpeed);
  assert.ok(state.delayTicks * STEP >= 0.2);
});

test('pause discards elapsed time and controls until the next active tick', () => {
  const before = stepGame(startSortie(1), { throttleUp: true });
  let state = stepGame(before, { pause: true });
  assert.equal(state.paused, true);
  for (let i = 0; i < 60; i++) state = stepGame(state, { throttleUp: true }, 0.1);
  assert.deepEqual(telemetry(state), { ...telemetry(before), paused: true });
  state = stepGame(state, { pause: true }, 0.1);
  assert.deepEqual(telemetry(state), telemetry(before));
  assert.equal(stepGame(state).tick, before.tick + 1);
});
