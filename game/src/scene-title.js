import { COLORS, LAYOUT } from './config.js';
import { SORTIES } from './mission.js';
import { BEACONS, coastlineAt, DROP_PANELS, RINGS, STRIPS, VILLAGES } from './world.js';

const { navy, ivory } = COLORS;
const teal = '#91E5D5';
const gold = '#FFC56A';
const descriptions = ['5 rings · B09', '3 mail drops · B09', '3 stops · A09 / B09 / C09', 'Gust crossing · B27'];

function text(ctx, value, x, y, size, color = ivory, align = 'left', weight = 700) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

function stamp(ctx, x, y, grade, color, radius) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.15);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  for (const inset of [0, 4]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius - inset, 0, Math.PI * 2);
    ctx.stroke();
  }
  text(ctx, grade, 0, 0, radius, color, 'center');
  ctx.restore();
}

export function drawRouteMap(ctx, s, [x, y, w, h]) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#F3E3BE';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#B69872';
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  text(ctx, 'AIR MAIL ROUTES', 24, 30, 26, navy);
  text(ctx, '↑ N', w - 24, 30, 20, navy, 'right');
  const top = 59;
  const bottom = h - 54;
  const mapWidth = w - 44;
  const mapHeight = bottom - top;
  const left = -1520;
  const span = 10120;
  const mapX = east => 22 + (east - left) * mapWidth / span;
  const mapY = north => top + (770 - north) * mapHeight / 1420;
  const route = [
    [{ x: 0, z: 0 }, ...RINGS, { x: STRIPS[1].xMin, z: 0 }],
    [{ x: 0, z: 0 }, ...DROP_PANELS, { x: STRIPS[1].xMin, z: 0 }],
    [SORTIES[2].start, ...STRIPS],
    [SORTIES[3].start, { x: STRIPS[1].xMax, z: 0 }],
  ][s.mission.id - 1];

  ctx.save();
  ctx.beginPath();
  ctx.rect(22, top, mapWidth, mapHeight);
  ctx.clip();
  ctx.fillStyle = '#7DB7AE';
  ctx.fillRect(22, top, mapWidth, mapHeight);
  for (const [offset, fill] of [[-90, '#A2CEC1'], [0, '#EAD6A4'], [22, '#B6BF8D'],
    [260, '#9FAE7A'], [455, '#879E70'], [650, '#748C65']]) {
    ctx.beginPath();
    ctx.moveTo(22, top);
    for (let east = left; east < left + span + 120; east += 120) {
      const north = coastlineAt(east) + offset + Math.max(0, offset) * 0.16 * Math.sin(east / 450);
      ctx.lineTo(mapX(east), mapY(north));
    }
    ctx.lineTo(w - 22, top);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.strokeStyle = '#F7F2D35C';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let east = 0; east <= 8000; east += 1000) {
    ctx.moveTo(mapX(east), top);
    ctx.lineTo(mapX(east), bottom);
  }
  for (let north = -500; north <= 700; north += 250) {
    ctx.moveTo(22, mapY(north));
    ctx.lineTo(w - 22, mapY(north));
  }
  ctx.stroke();

  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  STRIPS.forEach((strip, i) => {
    const px = mapX(strip.x);
    ctx.lineTo(px, mapY(strip.z));
    ctx.moveTo(px, mapY(strip.z));
    ctx.lineTo(mapX(VILLAGES[i].x), mapY(VILLAGES[i].z));
    ctx.moveTo(px, mapY(strip.z));
  });
  ctx.moveTo(mapX(STRIPS[0].x), mapY(0));
  for (const beacon of BEACONS) ctx.lineTo(mapX(beacon.x), mapY(beacon.z));
  ctx.lineTo(mapX(STRIPS[1].x), mapY(0));
  ctx.strokeStyle = '#38595B';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.beginPath();
  for (const point of route) ctx.lineTo(mapX(point.x), mapY(point.z));
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#A13E30';
  ctx.stroke();
  ctx.setLineDash([]);

  for (const [i, strip] of STRIPS.entries()) {
    const village = VILLAGES[i];
    const px = mapX(strip.x);
    const py = mapY(0);
    ctx.fillStyle = navy;
    ctx.fillRect(mapX(strip.xMin), py - 4, strip.length * mapWidth / span, 8);
    ctx.fillStyle = ivory;
    ctx.fillRect(px - 8, py - 1, 16, 2);
    ctx.fillStyle = '#9A4032';
    ctx.fillRect(mapX(village.x) - 4, mapY(village.z) - 4, 8, 8);
    text(ctx, `${strip.id} · ${village.name}`, px, mapY(village.z) - 20, 19, navy, 'center');
  }
  for (const beacon of BEACONS) {
    const px = mapX(beacon.x);
    const py = mapY(beacon.z);
    ctx.fillStyle = '#A13E30';
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fill();
    const panelX = mapX(beacon.panel.x);
    const panelY = mapY(beacon.panel.z);
    ctx.strokeStyle = '#A13E30';
    ctx.strokeRect(panelX - 4, panelY - 4, 8, 8);
    text(ctx, beacon.number, px, mapY(-265), 18, navy, 'center');
  }
  text(ctx, 'HANEULMOK BAY', w * 0.7, bottom - 30, 21, '#234B58', 'center');
  ctx.restore();

  text(ctx, '■  Runways    ●  Beacons    □  Drop points', 22, h - 27, 18, navy, 'left', 600);
  let offset = 0;
  for (const [id, grade] of Object.entries(s.grades)) {
    const px = w - 49 - offset++ * 58;
    const py = bottom - 92;
    stamp(ctx, px, py, grade, '#963E31', 24);
    text(ctx, id.padStart(2, '0'), px, py + 32, 18, navy, 'center');
  }
  ctx.restore();
}

export function drawTitle(ctx, s) {
  const { heading, sorties, rowHeight, map, prompt } = LAYOUT.title;
  ctx.save();
  const gradient = ctx.createLinearGradient(0, 0, LAYOUT.width, LAYOUT.height);
  gradient.addColorStop(0, '#10212E');
  gradient.addColorStop(1, '#204A51');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, LAYOUT.width, LAYOUT.height);
  text(ctx, 'HANEULMOK AIR MAIL', heading[0] + 4, heading[1], 18, teal);
  text(ctx, 'GULLSTAMP', heading[0], heading[1] + 63, 76);
  for (const [i, sortie] of SORTIES.entries()) {
    const [x, y, w] = sorties;
    const top = y + i * rowHeight;
    const active = sortie.id === s.mission.id;
    ctx.fillStyle = active ? '#F3E3BE' : '#193340';
    ctx.fillRect(x, top, w, rowHeight - 8);
    ctx.strokeStyle = active ? gold : '#49666A';
    ctx.strokeRect(x + 0.5, top + 0.5, w - 1, rowHeight - 9);
    ctx.fillStyle = active ? '#A13E30' : '#5D968F';
    ctx.fillRect(x, top, 5, rowHeight - 8);
    const ink = active ? navy : ivory;
    text(ctx, String(sortie.id).padStart(2, '0'), x + 22, top + 43, 22, active ? '#8C342C' : teal);
    text(ctx, sortie.name, x + 78, top + 30, 31, ink);
    text(ctx, descriptions[i], x + 79, top + 61, 18, ink, 'left', 500);
    if (s.grades[sortie.id]) stamp(ctx, x + w - 44, top + 43, s.grades[sortie.id], active ? '#963E31' : gold, 24);
  }
  drawRouteMap(ctx, s, map);
  ctx.fillStyle = '#0C1E29';
  ctx.fillRect(...prompt);
  text(ctx, '← / →   Select sortie', prompt[0] + 24, prompt[1] + 37, 24, teal);
  text(ctx, 'ENTER   ·   BRIEFING', prompt[0] + prompt[2] - 24, prompt[1] + 37, 28, ivory, 'right');
  ctx.restore();
}
