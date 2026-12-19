import { drawAircraft, drawShadow } from './aircraft.js';
import { chaseCamera } from './camera.js';
import { COLORS, KNOTS_PER_MPS, LAYOUT, LIMITS, headingDelta } from './config.js';
import { drawEffects } from './effects.js';
import { drawDials, drawHud, drawTargetCue } from './instruments.js';
import { drawBeacon, drawRing, drawRunway, drawVillages } from './landmarks.js';
import { drawSky, drawTerrain } from './terrain.js';
import { STRIPS, ringAt } from './world.js';

function text(ctx, value, x, y, size, color = COLORS.ivory, maxWidth) {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (maxWidth === undefined) ctx.fillText(value, x, y);
  else ctx.fillText(value, x, y, maxWidth);
}

export function centerlineFeedback(lateral) {
  const offset = Math.abs(lateral);
  const linedUp = offset <= LIMITS.centerlineTolerance;
  return [linedUp ? 'ON CENTERLINE' : `${Math.round(offset)} m ${lateral > 0 ? 'N' : 'S'} OF STRIP`, linedUp];
}

function approach(ctx, s) {
  const { plane, mission: { target } } = s;
  const { minLandingSpeed, maxLandingSpeed, maxLandingSink, maxLandingHeadingError, maxLandingBank } = LIMITS;
  const speed = Math.round(plane.speed * KNOTS_PER_MPS);
  const sink = Math.max(0, -plane.vs);
  const error = Math.abs(headingDelta(plane.heading, target.heading));
  ctx.fillStyle = '#102634F2';
  ctx.fillRect(1016, 248, 244, 176);
  text(ctx, `APPROACH ${target.id}`, 1138, 270, 20, '#91E5D5');
  const lines = [
    [`${speed} kt · ${sink.toFixed(1)} m/s sink`,
      plane.speed >= minLandingSpeed && plane.speed <= maxLandingSpeed && sink <= maxLandingSink],
    [`Gear ${plane.gear ? 'down' : 'up · press G'}`, plane.gear],
    centerlineFeedback(plane.z - target.z),
    [`${Math.round(error)}° heading · ${Math.round(Math.abs(plane.bank))}° bank`,
      error <= maxLandingHeadingError && Math.abs(plane.bank) <= maxLandingBank],
  ];
  lines.forEach(([line, good], i) => text(ctx, line, 1138, 304 + i * 31, 18, good ? COLORS.ivory : '#FFC56A', 220));
}

function banner(ctx, title, detail, color) {
  ctx.fillStyle = '#101E2BED';
  ctx.fillRect(318, 133, 644, 110);
  ctx.fillStyle = color;
  ctx.fillRect(318, 133, 644, 3);
  text(ctx, title, 640, 175, 56, color);
  text(ctx, detail, 640, 221, 20);
}

export function drawFlight(ctx, s) {
  const { scene, plane, mission: { target, contact, waiting } } = s;
  const camera = chaseCamera(plane);
  drawSky(ctx, camera, s);
  drawTerrain(ctx, camera, s);
  drawVillages(ctx, camera, s);
  for (const strip of STRIPS) drawRunway(ctx, camera, strip);
  if (target?.kind === 'drop' && !s.outcome) drawBeacon(ctx, camera, target);
  if (target?.kind === 'ring' && !s.outcome) drawRing(ctx, camera, ringAt(target.index, plane.t, s.phase));
  drawShadow(ctx, camera, plane);
  drawAircraft(ctx, plane);
  drawEffects(ctx, camera, s);
  if (target?.kind !== 'ring') drawTargetCue(ctx, camera, s);
  drawHud(ctx, s);
  drawDials(ctx, s);
  if (s.notice?.until > s.tick && !s.outcome && !plane.stallWarning && !plane.birdWarning) {
    ctx.fillStyle = COLORS.navy;
    ctx.fillRect(...LAYOUT.flight.warning);
    text(ctx, s.notice.reason, 640, 619, 21, '#FFC56A');
  }

  if (scene === 'landing') approach(ctx, s);
  if (scene === 'touchdown' && contact) {
    const numbers = `${Math.round(contact.speed * KNOTS_PER_MPS)} kt · ${contact.sink.toFixed(1)} m/s sink`;
    const action = waiting ? ' · ENTER FOR NEXT LEG'
      : plane.speed > LIMITS.stopSpeed ? ' · HOLD B TO BRAKE' : s.outcome?.reason ? ` · ${s.outcome.reason}` : '';
    banner(ctx, 'WHEELS DOWN', numbers + action, '#FFC56A');
  }
  if (scene === 'crash') {
    banner(ctx, s.outcome.reason === 'WATER' ? 'WATER IMPACT' : 'CRASH', s.outcome.reason, '#FFA178');
  }
  if (s.paused) {
    ctx.fillStyle = '#101E2B70';
    ctx.fillRect(0, 118, LAYOUT.width, 530);
    ctx.fillStyle = COLORS.navy;
    ctx.fillRect(390, 300, 500, 164);
    text(ctx, 'PAUSED', 640, 354, 56);
    text(ctx, 'P   ·   RESUME', 640, 422, 25, '#91E5D5');
  }
}
