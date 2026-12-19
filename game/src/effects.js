import { project } from './camera.js';
import { CAMERA, COLORS, DEG, GRAVITY, LAYOUT, LIMITS, clamp } from './config.js';
import { createRng } from './rng.js';
import { COAST_WIND, flockAt } from './world.js';

const TAU = 2 * Math.PI;
const styles = {
  tyre: [24, 0, 0.65, '#FFF3D9'],
  debris: [28, 0, 0.25, '#FF983E'],
  smoke: [32, 0.25, 0.95, '#302F37'],
  splash: [34, 0, 0.65, '#BEFAF3'],
};

export function stepEffects(s, events, dt) {
  if (s.paused || s.frozen) return;
  const particles = (s.particles ?? []).filter(p => p.age + dt < p.life);
  for (const p of particles) p.age += dt;
  const rng = createRng(s.seed ^ Math.imul(s.tick, 0x9E3779B9));
  for (const event of events) {
    if (event.type !== 'touchdown' && event.type !== 'crash') continue;
    const origin = event.type === 'touchdown' ? event.contact
      : event.outcome.contact?.ok === false ? event.outcome.contact : s.plane;
    const heading = origin.heading * DEG;
    const kinds = event.type === 'touchdown' ? ['tyre']
      : event.outcome.reason === 'WATER' ? ['splash', 'debris', 'smoke'] : ['debris', 'smoke'];
    for (const kind of kinds) {
      const [count, delay, life, color] = styles[kind];
      for (let i = 0; i < count; i++) {
        const side = kind === 'tyre' ? (i % 2 ? 3.2 : -3.2) : 0;
        const angle = rng() * TAU;
        const speed = (kind === 'tyre' || kind === 'smoke' ? 4 : 16) * (0.3 + rng());
        particles.push({
          x: origin.x + side * Math.cos(heading), y: origin.y + 0.3,
          z: origin.z - side * Math.sin(heading), age: -delay, life, kind, color,
          vx: Math.cos(angle) * speed + s.wind.x * 0.4,
          vz: Math.sin(angle) * speed + s.wind.z * 0.4,
          vy: kind === 'splash' ? 4 + 6 * rng() : 1 + 5 * rng(),
          size: 0.3 + 0.7 * rng(),
        });
      }
    }
  }
  s.particles = particles.slice(-LIMITS.maxParticles);
}

function drawParticles(ctx, camera, particles) {
  for (const p of particles) {
    if (p.age < 0) continue;
    const mist = p.kind === 'smoke' || p.kind === 'tyre';
    const y = Math.max(p.y, p.y + p.vy * p.age - (mist ? 0 : 12) * p.age ** 2);
    const point = project(camera, { x: p.x + p.vx * p.age, y, z: p.z + p.vz * p.age });
    if (!point) continue;
    const fade = 1 - p.age / p.life;
    const radius = clamp(CAMERA.focalLength * (p.size + (mist ? 3 * p.age : 0)) / point.depth, 1, 56);
    ctx.globalAlpha = fade * (mist ? 0.34 : 0.9);
    ctx.fillStyle = p.color;
    if (p.kind === 'debris') ctx.fillRect(point.x, point.y, radius, radius * 0.65);
    else {
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, radius, radius * 0.7, 0, 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawFlock(ctx, camera, s) {
  const flock = s.flock ?? flockAt(s);
  for (let i = 0; i < 7; i++) {
    const side = (i % 2 ? -1 : 1) * Math.ceil(i / 2);
    const p = project(camera, { x: flock.x - Math.abs(side) * 4, y: flock.y + i % 3 * 1.5,
      z: flock.z + side * 4 });
    if (!p || p.depth > 850) continue;
    const span = clamp(1550 / p.depth, 3, 27);
    const fold = Math.sin(s.plane.t * 10 + i * 1.2);
    ctx.beginPath();
    ctx.moveTo(p.x - span, p.y - span * fold * 0.55);
    ctx.lineTo(p.x - span * 0.45, p.y - span * 0.18);
    ctx.lineTo(p.x, p.y + span * 0.18);
    ctx.lineTo(p.x + span * 0.45, p.y - span * 0.18);
    ctx.lineTo(p.x + span, p.y - span * fold * 0.55);
    ctx.lineWidth = clamp(span / 5, 1.3, 4);
    ctx.strokeStyle = '#293945';
    ctx.stroke();
  }
}

function drawMail(ctx, camera, s) {
  const bag = s.mission.pendingDrop;
  const impact = bag?.impact ?? s.dropCue?.impact;
  const marker = impact && project(camera, { ...impact, y: impact.y + 0.3 });
  if (marker) {
    ctx.beginPath();
    ctx.ellipse(marker.x, marker.y, 16, 8, 0, 0, TAU);
    ctx.lineWidth = 5;
    ctx.strokeStyle = COLORS.navy;
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = s.dropCue?.ready ? '#A2F5DE' : '#FFC56A';
    ctx.stroke();
  }
  if (!bag) return;
  const time = clamp(s.plane.t - bag.t, 0, impact.duration);
  const p = project(camera, {
    x: bag.x + impact.velocity.x * time, y: bag.y - GRAVITY * time ** 2 / 2,
    z: bag.z + impact.velocity.z * time,
  });
  if (!p) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  const scale = clamp(80 / p.depth, 0.33, 1.4);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(-17, -16);
  ctx.quadraticCurveTo(-12, -42, 0, -40);
  ctx.quadraticCurveTo(12, -42, 17, -16);
  ctx.quadraticCurveTo(0, -24, -17, -16);
  ctx.fillStyle = COLORS.ivory;
  ctx.fill();
  ctx.moveTo(-17, -16);
  ctx.lineTo(0, 2);
  ctx.lineTo(17, -16);
  ctx.strokeStyle = COLORS.navy;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#A74432';
  ctx.fillRect(-6, -3, 12, 9);
  ctx.fillStyle = COLORS.ivory;
  ctx.fillRect(-2, -1, 4, 3);
  ctx.restore();
}

function drawWind(ctx, camera, s) {
  if (s.plane.grounded) return;
  const { x, z } = s.plane;
  const { xMin, xMax, lead, xFade, zMin, zFade } = COAST_WIND;
  const gust = s.mission.id === 4 && x >= xMin - lead && x <= xMax + xFade && z > zMin - zFade;
  const lateral = s.wind.x * camera.r.x + s.wind.z * camera.r.z;
  if (!gust && Math.abs(lateral) < 2) return;
  const direction = Math.sign(lateral);
  const { width } = LAYOUT;
  ctx.strokeStyle = gust ? '#C6FFEF' : '#D5F5ED';
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const travel = ((i * 0.618 + s.plane.t * lateral * 0.024) % 1 + 1) % 1;
    const x = -80 + travel * (width + 160);
    const y = 176 + (i * 83) % 392;
    ctx.globalAlpha = (gust ? 0.53 : 0.27) * Math.sin(Math.PI * travel);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - direction * 28, y - 9, x - direction * (50 + i % 3 * 15), y + 3);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawStreaks(ctx, s) {
  if (s.reducedMotion || s.plane.speed <= 55 || s.outcome) return;
  const strength = clamp((s.plane.speed - 55) / 18, 0, 1);
  const rng = createRng(s.seed ^ 0x4572);
  ctx.strokeStyle = COLORS.ivory;
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 22; i++) {
    const t = (rng() + s.plane.t * (1.1 + rng())) % 1;
    const dx = (i % 2 ? -1 : 1) * (470 + rng() * 260);
    const dy = (rng() - 0.42) * 390;
    const r = 0.72 + t * 0.35;
    ctx.globalAlpha = strength * Math.sin(t * Math.PI) * 0.68;
    ctx.beginPath();
    ctx.moveTo(640 + dx * (r - 0.05), 305 + dy * (r - 0.05));
    ctx.lineTo(640 + dx * r, 305 + dy * r);
    ctx.stroke();
  }
}

export function drawEffects(ctx, camera, s) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(...LAYOUT.flight.view);
  ctx.clip();
  drawWind(ctx, camera, s);
  drawFlock(ctx, camera, s);
  drawMail(ctx, camera, s);
  drawParticles(ctx, camera, s.particles ?? []);
  drawStreaks(ctx, s);
  ctx.restore();
}
