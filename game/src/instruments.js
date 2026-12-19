import { COLORS, DEG, LAYOUT, LIMITS, clamp, headingDelta, wrapHeading } from './config.js';
import { clipNear, project, projectCameraPoint, toCamera } from './camera.js';
import { drawBeacon, drawRing } from './landmarks.js';
import { SORTIES } from './mission.js';
import { telemetry } from './state.js';
import { ringAt } from './world.js';

const { altitude, speed, heading, mission, windAndTime, nextTarget, warning, panel, dials, content, view } =
  LAYOUT.flight;
const GOLD = '#FFC56A';
const BRASS = '#CBA274';
const CYAN = '#9FF4EB';
const RED = '#E8624F';
const START = -135 * DEG;
const SWEEP = 270 * DEG;
const TAU = 2 * Math.PI;
const readings = new WeakMap();

const distanceText = distance => distance < 1000
  ? `${Math.round(distance)} m`
  : `${(distance / 1000).toFixed(1)} km`;
const headingText = degrees => String(wrapHeading(Math.round(degrees))).padStart(3, '0');
const fuelPercent = s => clamp(100 * s.plane.fuel / SORTIES[s.mission.id - 1].fuel, 0, 100);

function label(ctx, value, x, y, size, color = COLORS.ivory, align = 'center', maxWidth) {
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  if (maxWidth === undefined) ctx.fillText(value, x, y);
  else ctx.fillText(value, x, y, maxWidth);
}

function box(ctx, [x, y, width, height], fill = COLORS.navy, border = '#516B70') {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
}

function stat(ctx, rect, title, value, unit = '') {
  const [x, y, width, height] = rect;
  box(ctx, rect);
  ctx.fillStyle = '#5EC4BE';
  ctx.fillRect(x, y, 4, height);
  label(ctx, title, x + 21, y + height / 2, 22, CYAN, 'left');
  label(ctx, value, x + width - 78, y + height / 2 + 1, 40, COLORS.ivory, 'right');
  label(ctx, unit, x + width - 65, y + height / 2 + 3, 22, COLORS.ivory, 'left');
}

function arrow(ctx, x, y, angle, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(11, 10);
  ctx.lineTo(0, 5);
  ctx.lineTo(-11, 10);
  ctx.closePath();
  ctx.strokeStyle = COLORS.navy;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function windCard(ctx, s, remainingSec) {
  const [x, y, width, height] = windAndTime;
  box(ctx, windAndTime);
  const radians = s.plane.heading * DEG;
  const { x: east, z: north } = s.wind;
  const right = east * Math.cos(radians) - north * Math.sin(radians);
  const forward = east * Math.sin(radians) + north * Math.cos(radians);
  const velocity = Math.hypot(right, forward);

  label(ctx, 'WIND', x + 16, y + 24, 18, CYAN, 'left');
  label(ctx, 'TIME', x + width - 16, y + 24, 18, CYAN, 'right');
  if (velocity >= 0.05) arrow(ctx, x + 29, y + 62, Math.atan2(right, forward), CYAN);
  label(ctx, velocity < 0.05 ? 'CALM' : `${velocity.toFixed(1)} m/s`, x + 48, y + 63, 18, COLORS.ivory, 'left');
  const seconds = Math.ceil(remainingSec);
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  label(ctx, time, x + width - 16, y + 62, 27, seconds <= 15 ? GOLD : COLORS.ivory, 'right');
  ctx.fillStyle = '#41676A';
  ctx.fillRect(x + 133, y + 15, 1, height - 30);
}

function missionLine(s) {
  const { id, target, stops } = s.mission;
  const sortie = SORTIES[id - 1];
  let goal = `LAND ${Math.min(stops + 1, sortie.stops.length)}/${sortie.stops.length}`;
  if (target?.kind === 'ring') goal = `RING ${target.number}/${sortie.ringCount}`;
  if (target?.kind === 'drop') goal = `DROP ${target.number}/${sortie.dropCount}`;
  return `${goal} · ${sortie.kpi}`;
}

function advisory(s, kt) {
  const { plane, scene } = s;
  if (scene === 'crash') return [s.outcome?.reason ?? 'CRASH', true];
  if (plane.stallWarning || plane.stalled) return ['STALL · ADD POWER AND LEVEL WINGS', true];
  if (plane.birdWarning) return ['BIRDS · CLEAR THE FLIGHT PATH', true];
  if (plane.engineOut && !plane.grounded) return ['ENGINE OUT · GLIDE TO THE STRIP', true];
  if (s.gearWarning) return ['GEAR · G TO EXTEND', true];
  if (plane.integrity <= LIMITS.smokeIntegrity) return ['ENGINE DAMAGE · LAND AS SOON AS POSSIBLE', true];
  if (fuelPercent(s) <= 15 && !plane.rollout) return ['LOW FUEL', true];
  if (s.mission.waiting) return ['WHEELS DOWN · ENTER FOR NEXT LEG', false];
  if (plane.rollout) return [plane.speed > LIMITS.stopSpeed ? 'WHEELS DOWN · HOLD B TO BRAKE' : 'WHEELS DOWN', false];
  if (plane.grounded && kt >= 56) return ['↑ · RAISE THE NOSE', false];
  if (scene === 'landing') return ['LANDING · 58–95 KT · SINK ≤ 4.5 M/S', false];
  if (s.dropCue?.reason) return [s.dropCue.reason, false];
  return null;
}

export function drawHud(ctx, s) {
  const live = telemetry(s);
  ctx.save();
  stat(ctx, altitude, 'ALT', Math.round(live.y), 'm');
  stat(ctx, speed, 'SPD', Math.round(live.kt), 'kt');
  stat(ctx, heading, 'HDG', `${headingText(live.heading)}°`);

  box(ctx, mission);
  label(ctx, missionLine(s), mission[0] + mission[2] / 2, mission[1] + mission[3] / 2,
    26, COLORS.ivory, 'center', mission[2] - 28);

  windCard(ctx, s, live.remainingSec);
  const [x, y, width] = nextTarget;
  box(ctx, nextTarget);
  label(ctx, live.target ?? 'ROUTE COMPLETE', x + width / 2, y + 25, 18, CYAN);
  label(ctx, live.distance === null ? '—' : distanceText(live.distance), x + width / 2, y + 64, 32);

  const note = advisory(s, live.kt);
  if (note) {
    const [message, danger] = note;
    box(ctx, warning, danger ? '#482C29' : COLORS.navy, danger ? GOLD : '#74928B');
    label(ctx, message, warning[0] + warning[2] / 2, warning[1] + warning[3] / 2,
      21, danger ? GOLD : COLORS.ivory, 'center', warning[2] - 22);
  }
  ctx.restore();
}

function circle(ctx, radius, fill, stroke, width = 1) {
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function dialFace(ctx, radius) {
  const rim = ctx.createLinearGradient(-radius, -radius, radius, radius);
  rim.addColorStop(0, '#FFF0BF');
  rim.addColorStop(0.32, '#C09963');
  rim.addColorStop(0.57, '#705039');
  rim.addColorStop(0.82, '#E3B982');
  rim.addColorStop(1, '#866343');
  circle(ctx, radius, rim, '#4B3D34', 2);
  circle(ctx, radius - 5, '#101D29', '#48382F', 2);
  const lamp = ctx.createRadialGradient(-12, -10, 1, 0, 0, radius - 8);
  lamp.addColorStop(0, '#2E6972');
  lamp.addColorStop(0.72, '#18434F');
  lamp.addColorStop(1, '#0D2936');
  circle(ctx, radius - 8, lamp, '#6AB1B0');

  for (const x of [-35, 35]) {
    ctx.fillStyle = '#3F3A30';
    ctx.fillRect(x - 2, -36, 4, 2);
    ctx.fillRect(x - 2, 34, 4, 2);
  }
}

function radialLine(ctx, angle, inner, outer, color, width) {
  const x = Math.sin(angle);
  const y = -Math.cos(angle);
  ctx.beginPath();
  ctx.moveTo(x * inner, y * inner);
  ctx.lineTo(x * outer, y * outer);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function dangerArc(ctx, from, to) {
  ctx.beginPath();
  ctx.arc(0, 0, 42, START - Math.PI / 2 + from * SWEEP, START - Math.PI / 2 + to * SWEEP);
  ctx.strokeStyle = RED;
  ctx.lineWidth = 3;
  ctx.stroke();
}

function needle(ctx, angle) {
  ctx.save();
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -38);
  ctx.lineTo(2.6, 9);
  ctx.lineTo(-2.6, 9);
  ctx.closePath();
  ctx.lineWidth = 2;
  ctx.strokeStyle = COLORS.navy;
  ctx.stroke();
  ctx.fillStyle = COLORS.ivory;
  ctx.fill();
  circle(ctx, 4, BRASS, COLORS.navy);
  ctx.restore();
}

function scaleDial(ctx, name, value, max, ticks, danger) {
  dangerArc(ctx, ...danger);
  for (let i = 0; i <= ticks; i++) {
    const angle = START + SWEEP * i / ticks;
    radialLine(ctx, angle, 40, 44, '#091B25', 2.8);
    radialLine(ctx, angle, i % (ticks / 4) === 0 ? 35 : 39, 43, '#B8D9D3', 1.2);
  }
  for (const [angle, number] of [[START, 0], [0, max / 2], [START + SWEEP, max]]) {
    label(ctx, number, Math.sin(angle) * 29, -Math.cos(angle) * 29, 11, COLORS.ivory);
  }
  needle(ctx, START + SWEEP * clamp(value / max, 0, 1));
  label(ctx, name, 0, 35, 13, CYAN);
}

function compass(ctx, bearing, heading) {
  ctx.save();
  ctx.rotate(-bearing * DEG);
  for (let degree = 0; degree < 360; degree += 15) {
    const major = degree % 90 === 0;
    radialLine(ctx, degree * DEG, major ? 35 : 39, 43, '#0D2530', 3);
    radialLine(ctx, degree * DEG, major ? 35 : 39, 42, degree === 0 ? RED : CYAN, 1.3);
  }
  for (const [i, cardinal] of ['N', 'E', 'S', 'W'].entries()) {
    const angle = i * Math.PI / 2;
    ctx.save();
    ctx.translate(Math.sin(angle) * 27, -Math.cos(angle) * 27);
    ctx.rotate(bearing * DEG);
    label(ctx, cardinal, 0, 0, 13, i === 0 ? '#FFAB8B' : COLORS.ivory);
    ctx.restore();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(0, -32);
  ctx.lineTo(5, -42);
  ctx.lineTo(-5, -42);
  ctx.closePath();
  ctx.fillStyle = COLORS.ivory;
  ctx.fill();
  label(ctx, headingText(heading), 0, 1, 13, COLORS.ivory);
}

function smoothReadings(ctx, s, live) {
  const target = [live.kt, live.y, live.heading, fuelPercent(s)];
  const time = s.plane.t;
  const last = readings.get(ctx);
  if (!last || last.sortie !== live.sortie || last.seed !== s.seed || last.time > time || s.frozen) {
    readings.set(ctx, { sortie: live.sortie, seed: s.seed, time, values: target });
    return target;
  }
  const blend = 1 - Math.exp(-12 * (time - last.time));
  last.values = last.values.map((value, i) => i === 2
    ? wrapHeading(value + blend * headingDelta(value, target[i]))
    : value + blend * (target[i] - value));
  last.time = time;
  return last.values;
}

function sideLine(ctx, name, value, x, y, width, color) {
  label(ctx, name, x, y, 18, CYAN, 'left');
  label(ctx, value, x + width, y, 21, color, 'right');
}

export function drawDials(ctx, s) {
  const live = telemetry(s);
  const values = smoothReadings(ctx, s, live);
  ctx.save();
  box(ctx, panel, '#142731', '#756450');
  ctx.fillStyle = '#A98662';
  ctx.fillRect(panel[0], panel[1], panel[2], 2);

  for (const [i, [x, y, radius]] of dials.entries()) {
    ctx.save();
    ctx.translate(x, y);
    dialFace(ctx, radius);
    switch (i) {
      case 0: scaleDial(ctx, 'KT', values[i], 160, 16, [0, 50 / 160]); break;
      case 1: scaleDial(ctx, 'METRES', values[i], 500, 20, [0, 0.09]); break;
      case 2: compass(ctx, values[i], live.heading); break;
      case 3: scaleDial(ctx, 'FUEL %', values[i], 100, 20, [0, 0.15]); break;
    }
    ctx.restore();
  }

  const sink = Math.max(0, -live.vs);
  sideLine(ctx, 'THROTTLE', `${Math.round(live.throttle * 100)}%`, 28, 684, 202, COLORS.ivory);
  sideLine(ctx, 'GEAR', live.gear ? 'DOWN' : 'UP', 28, 727, 202, s.gearWarning ? GOLD : COLORS.ivory);
  sideLine(ctx, 'INTEGRITY', `${Math.round(live.integrity)}%`, 1030, 684, 222,
    live.integrity <= LIMITS.smokeIntegrity ? GOLD : COLORS.ivory);
  sideLine(ctx, 'SINK', `${sink.toFixed(1)} m/s`, 1030, 727, 222,
    sink > LIMITS.maxLandingSink ? GOLD : COLORS.ivory);

  box(ctx, content, COLORS.navy, '#685A49');
  label(ctx, '4 SORTIES · 5 RINGS · 3 DROPS · 3 STRIPS · FUEL & DAMAGE',
    content[2] / 2, content[1] + content[3] / 2, 22);
  ctx.restore();
}

function runwayCue(ctx, camera, target) {
  const direction = target.direction === '09' ? 1 : -1;
  const { x, y, strip } = target;
  ctx.beginPath();
  for (const [z, inner] of [[strip.zMin, strip.zMin + 12], [strip.zMax, strip.zMax - 12]]) {
    const corner = { x, y, z };
    for (const end of [{ x, y, z: inner }, { x: x + 27 * direction, y, z }]) {
      const points = clipNear([toCamera(camera, corner), toCamera(camera, end)]).map(projectCameraPoint);
      if (points.length !== 2) continue;
      ctx.moveTo(points[0].x, points[0].y);
      ctx.lineTo(points[1].x, points[1].y);
    }
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 6;
  ctx.strokeStyle = COLORS.navy;
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = GOLD;
  ctx.stroke();
}

function dropPrompt(ctx, point, impact) {
  if (impact) {
    ctx.save();
    ctx.translate(impact.x, impact.y);
    ctx.rotate(Math.PI / 4);
    box(ctx, [-6, -6, 12, 12], COLORS.navy, CYAN);
    ctx.restore();
  }
  const y = clamp((point?.y ?? 348) - 65, 160, 384);
  const x = clamp(point?.x ?? LAYOUT.width / 2, 355, LAYOUT.width - 355);
  box(ctx, [x - 100, y - 19, 200, 38], '#173636', CYAN);
  label(ctx, 'SPACE · DROP', x, y, 23, COLORS.ivory);
}

export function drawTargetCue(ctx, camera, s) {
  const target = s.mission.target;
  if (!target || s.plane.rollout || s.outcome) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(...view);
  ctx.clip();
  if (target.kind === 'ring') {
    drawRing(ctx, camera, ringAt(target.index, s.plane.t, s.phase));
  } else {
    drawBeacon(ctx, camera, target);
    if (target.kind === 'strip') runwayCue(ctx, camera, target);
    if (target.kind === 'drop' && s.dropCue?.ready) {
      dropPrompt(ctx, project(camera, target), project(camera, s.dropCue.impact));
    }
  }
  ctx.restore();
}
