import { COLORS, KNOTS_PER_MPS, LAYOUT } from './config.js';
import { FIELD_Y, STRIPS } from './world.js';

function label(ctx, value, x, y, size, color = COLORS.navy) {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.fillText(value, x, y);
}

function failure(s) {
  const { outcome: { contact, reason }, mission, plane, sortie } = s;
  const value = contact?.value;
  const limit = contact?.limit;
  switch (reason) {
    case 'WATER':
    case 'TERRAIN':
      return [`Contact at E ${value.x.toFixed(1)} m, N ${value.z.toFixed(1)} m`, limit];
    case 'GEAR UP': return ['Gear up', 'Gear down'];
    case 'STALL': return ['Stall active', 'Stall cleared'];
    case 'SPEED': return [`${value.toFixed(1)} m/s`, `${limit.join('–')} m/s`];
    case 'SINK': return [`${value.toFixed(1)} m/s`, `≤ ${limit} m/s`];
    case 'BANK':
    case 'HEADING': return [`${value.toFixed(1)}°`, `≤ ${limit}°`];
    case 'BREAKUP': return [`${plane.integrity}% integrity`, 'Above 0%'];
    case 'TIME LIMIT': return [`${plane.t.toFixed(2)} s`, `≤ ${sortie.timeLimit} s`];
    case 'OUT OF FUEL': return [`${plane.fuel.toFixed(1)} L at ${FIELD_Y} m`, 'Above 0 L for takeoff'];
    case 'WRONG STRIP': {
      const expected = sortie.stops[mission.stops];
      return [contact.strip + contact.direction, expected.strip + expected.direction];
    }
    case 'MAIL INCOMPLETE':
      return sortie.ringCount ? [`${mission.rings} rings`, `${sortie.ringCount} rings`]
        : [`${mission.drops} drops`, `${sortie.dropCount} drops`];
    case 'OVERRUN': {
      const strip = STRIPS.find(item => item.id === (contact?.strip ?? 'A'));
      return [`E ${plane.x.toFixed(1)} m, N ${plane.z.toFixed(1)} m`,
        `Runway ${strip.id} · E ${strip.xMin} to ${strip.xMax} m · N ${strip.zMin} to ${strip.zMax} m`];
    }
  }
  return [];
}

export function drawResult(ctx, s) {
  const { panel, heading, details, prompt } = LAYOUT.result;
  const { outcome, mission, sortie } = s;
  const accent = outcome.success ? '#235F56' : '#8D382C';
  ctx.save();
  ctx.fillStyle = '#FAEBD4F5';
  ctx.fillRect(...panel);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#B59066';
  ctx.strokeRect(...panel);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const [hx, hy, hw, hh] = heading;
  label(ctx, outcome.success ? 'SUCCESS' : 'FAIL', hx, hy + hh / 2, 58, accent);
  ctx.beginPath();
  ctx.arc(hx + hw - 45, hy + hh / 2, 40, 0, Math.PI * 2);
  ctx.strokeStyle = accent;
  ctx.stroke();
  ctx.textAlign = 'center';
  label(ctx, outcome.grade ?? '—', hx + hw - 45, hy + hh / 2, 38, accent);
  ctx.textAlign = 'left';

  const [dx, dy, dw, dh] = details;
  ctx.fillStyle = '#CFB69B';
  ctx.fillRect(dx, dy, dw, 1);
  ctx.fillRect(dx, dy + dh, dw, 1);
  const kpi = [
    sortie.ringCount && `Rings ${mission.rings}/${sortie.ringCount}`,
    sortie.dropCount && `Drops ${mission.drops}/${sortie.dropCount}`,
    `Stops ${mission.stops}/${sortie.stops.length}`,
  ].filter(Boolean).join('    ·    ');
  label(ctx, outcome.success ? `${kpi}    ·    ${outcome.score}/1000 points` : kpi, dx, dy + 32, 25);
  if (outcome.success) {
    mission.landings.forEach((c, i) => {
      const summary = `${c.strip}${c.direction}    ·    ${Math.round(c.speed * KNOTS_PER_MPS)} kt    ·    ${c.sink.toFixed(1)} m/s sink    ·    ${Math.abs(c.bank).toFixed(1)}° bank    ·    ${c.headingError.toFixed(1)}° heading error`;
      label(ctx, summary, dx, dy + 80 + i * 39, 23);
    });
  } else {
    const [value, limit] = failure(s);
    label(ctx, outcome.reason, dx, dy + 80, 32, accent);
    if (value) label(ctx, `Measured  ·  ${value}`, dx, dy + 125, 22);
    if (limit) label(ctx, `Required  ·  ${limit}`, dx, dy + 162, 22);
  }

  ctx.fillStyle = accent;
  ctx.fillRect(...prompt);
  const action = outcome.success ? (mission.id === 4 ? 'ROUTE MAP' : 'NEXT BRIEFING') : 'RETRY BRIEFING';
  label(ctx, `ENTER   ·   ${action}`, prompt[0] + 20, prompt[1] + prompt[3] / 2, 26, COLORS.ivory);
  ctx.restore();
}
