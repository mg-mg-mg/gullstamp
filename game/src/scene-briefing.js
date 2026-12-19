import { COLORS, KNOTS_PER_MPS, LAYOUT, LIMITS } from './config.js';
import { drawRouteMap } from './scene-title.js';

function label(ctx, value, x, y, size, color = COLORS.ivory, weight = 700) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.fillText(value, x, y);
}

export function drawBriefing(ctx, s) {
  const { heading, map, details, controls } = LAYOUT.briefing;
  const { sortie } = s;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#142F3C';
  ctx.fillRect(0, 0, LAYOUT.width, LAYOUT.height);
  label(ctx, `SORTIE ${String(sortie.id).padStart(2, '0')}`, heading[0], heading[1] + 11, 18, '#91E5D5');
  label(ctx, sortie.name, heading[0], heading[1] + 55, 54);
  drawRouteMap(ctx, s, map);

  ctx.fillStyle = COLORS.navy;
  ctx.fillRect(...details);
  ctx.strokeStyle = '#657E7D';
  ctx.strokeRect(...details);
  const x = details[0] + 24;
  const y = details[1];
  label(ctx, 'OBJECTIVE', x, y + 32, 18, '#91E5D5');
  const objective = {
    1: ['Fly through all five rings.', 'Land and stop at B09.'],
    2: ['Deliver all three mailbags in order.', 'Land and stop at B09.'],
    3: ['Come to a complete stop at', 'A09, B09, then C09.'],
    4: ['Fly through the gusts.', 'Land and stop at B27.'],
  }[sortie.id];
  objective.forEach((line, i) => label(ctx, line, x, y + 67 + i * 32, 23));
  label(ctx, 'FLIGHT BUDGET', x, y + 146, 18, '#91E5D5');
  label(ctx, `${sortie.fuel} L fuel    ·    ${sortie.timeLimit} s`, x, y + 178, 27);
  label(ctx, 'LANDING LIMITS', x, y + 232, 18, '#91E5D5');
  const min = Math.round(LIMITS.minLandingSpeed * KNOTS_PER_MPS);
  const max = Math.round(LIMITS.maxLandingSpeed * KNOTS_PER_MPS);
  [
    `Speed ${min}–${max} kt · sink ≤ ${LIMITS.maxLandingSink} m/s`,
    `Bank ≤ ${LIMITS.maxLandingBank}° · heading error ≤ ${LIMITS.maxLandingHeadingError}°`,
    'Paved runway · gear down · no stall',
    'Hold B to stop on the runway',
  ].forEach((line, i) => label(ctx, line, x, y + 265 + i * 32, 20, COLORS.ivory, 500));

  ctx.fillStyle = '#0D222C';
  ctx.fillRect(...controls);
  const [cx, cy] = controls;
  label(ctx, 'W / S or wheel   Throttle      ↑ / ↓   Pitch      ← / →   Steer and bank', cx + 24, cy + 38, 21);
  label(ctx, 'G   Gear      SPACE   Drop mail      B   Brake      P   Pause', cx + 24, cy + 79, 21);
  label(ctx, 'ENTER   ·   START', cx + 24, cy + 124, 27, '#FFC56A');
  ctx.restore();
}
