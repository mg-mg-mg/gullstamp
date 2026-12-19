import { COLORS, DEG, LAYOUT, LIMITS, clamp, lerp } from './config.js';
import { clipNear, projectCameraPoint, toCamera } from './camera.js';
import { heightAt, stripAt } from './world.js';

const TAU = Math.PI * 2;
const VERMILION = '#C84533';
const INK = '#382F32';
const { aircraft, panel, view } = LAYOUT.flight;

function paint(ctx, fill, stroke = INK, weight = 2) {
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = weight;
    ctx.stroke();
  }
}

function ellipse(ctx, x, y, rx, ry, fill, stroke) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  paint(ctx, fill, stroke);
}

function shape(ctx, points, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  paint(ctx, fill, stroke);
}

function seam(ctx, points, color, width = 1.5) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function gradient(ctx, x, y, endX, endY, colors) {
  const fill = ctx.createLinearGradient(x, y, endX, endY);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  return fill;
}

function propeller(ctx, phase, running) {
  ctx.save();
  ctx.translate(0, -47);
  ctx.scale(1, 0.71);
  if (running) {
    const blur = ctx.createRadialGradient(0, 0, 9, 0, 0, 44);
    blur.addColorStop(0, '#D9ECE41A');
    blur.addColorStop(0.83, '#E4F1E93B');
    blur.addColorStop(1, '#FFF3D97A');
    ellipse(ctx, 0, 0, 44, 44, blur, null);
  }

  ctx.rotate(phase);
  ctx.globalAlpha *= running ? 0.51 : 0.91;
  for (let i = 0; i < 3; i++) {
    ctx.rotate(TAU / 3);
    shape(ctx, [[-3, -5], [-8, -31], [-5, -40], [2, -42], [5, -36], [3, -10]],
      '#385369', null);
    shape(ctx, [[-8, -31], [-5, -40], [2, -42], [5, -36], [4, -32]], COLORS.sand, null);
  }
  ctx.restore();
}

function wing(ctx) {
  const cream = gradient(ctx, 0, -33, 0, 49, [COLORS.ivory, '#EDDBB6', '#BA9878']);
  shape(ctx, [[0, -31], [59, -34], [206, -14], [224, -3], [221, 10], [206, 16],
    [109, 32], [35, 47], [0, 39]], cream);
  shape(ctx, [[0, 31], [108, 24], [222, 5], [221, 10], [206, 16], [109, 32], [35, 47], [0, 39]],
    '#AC826B', null);
  shape(ctx, [[23, -22], [99, -18], [163, -8], [146, 17], [25, 33]], VERMILION, null);
  shape(ctx, [[23, -22], [90, 14], [163, -8], [99, -18]], '#EC7654', null);
  seam(ctx, [[23, -22], [90, 14], [163, -8]], COLORS.ivory, 2.6);
  seam(ctx, [[27, 29], [61, -1]], '#873D37');
  seam(ctx, [[146, 15], [117, 6]], '#873D37');
  seam(ctx, [[112, 29], [204, 14], [218, 8]], '#765447');
  ellipse(ctx, 219, 1, 5, 2.7, COLORS.ivory, null);
}

function nacelle(ctx, gear, rollout) {
  if (gear) {
    const axle = rollout ? 47 : 53;
    seam(ctx, [[0, 21], [2, axle]], INK, 8);
    seam(ctx, [[0, 24], [2, axle - 7]], '#D4BFA1', 3);
    ellipse(ctx, 2, axle, 10, 17, COLORS.navy, INK);
    ellipse(ctx, 1, axle, 4, 9, '#667478', null);
  }

  ctx.beginPath();
  ctx.moveTo(-24, -32);
  ctx.bezierCurveTo(-22, -58, 21, -61, 24, -33);
  ctx.bezierCurveTo(26, -9, 18, 23, 8, 31);
  ctx.quadraticCurveTo(0, 35, -8, 31);
  ctx.bezierCurveTo(-19, 21, -27, -11, -24, -32);
  ctx.closePath();
  const cowl = gradient(ctx, -24, 0, 24, 0, ['#8E5D50', '#E9C89D', COLORS.ivory, '#946D60']);
  paint(ctx, cowl);
  ellipse(ctx, 0, -43, 22, 9, '#843D38', INK);
  ellipse(ctx, 0, -48, 13, 7, '#D7654D', INK);
  ellipse(ctx, -2, -51, 6, 2, '#FAB48A', null);
  seam(ctx, [[-22, -28], [-12, -20], [12, -20], [22, -28]], '#9A604E', 2);
  for (let i = -1; i <= 1; i++) {
    seam(ctx, [[9, 2 + i * 5], [17, 0 + i * 5]], '#744B43', 1.8);
  }
  if (!gear) seam(ctx, [[-6, 16], [0, 25], [6, 16]], '#997B69');
}

function fuselage(ctx) {
  const shell = gradient(ctx, -38, 0, 38, 0, ['#9B715D', '#E7C9A2', COLORS.ivory, '#E7C9A2', '#946A57']);
  ctx.beginPath();
  ctx.moveTo(0, -88);
  ctx.bezierCurveTo(27, -87, 39, -62, 40, -27);
  ctx.bezierCurveTo(37, 12, 32, 54, 15, 78);
  ctx.quadraticCurveTo(0, 93, -15, 78);
  ctx.bezierCurveTo(-32, 54, -37, 12, -40, -27);
  ctx.bezierCurveTo(-39, -62, -27, -87, 0, -88);
  ctx.closePath();
  paint(ctx, shell, INK, 2.8);

  ctx.beginPath();
  ctx.moveTo(-26, -46);
  ctx.quadraticCurveTo(-26, -78, 0, -78);
  ctx.quadraticCurveTo(25, -78, 26, -46);
  ctx.quadraticCurveTo(0, -35, -26, -46);
  ctx.closePath();
  paint(ctx, gradient(ctx, 0, -76, 0, -42, ['#83C2C9', '#326879', COLORS.navy]));
  seam(ctx, [[-13, -72], [-11, -43]], '#E6C99F', 2);
  seam(ctx, [[13, -72], [11, -43]], '#BEA586', 2);
  seam(ctx, [[-19, -62], [-11, -68], [4, -69]], '#B5E5DF');

  shape(ctx, [[-37, -26], [-30, -19], [-24, 31], [-32, 25]], VERMILION, null);
  shape(ctx, [[37, -26], [30, -19], [24, 31], [32, 25]], VERMILION, null);
  seam(ctx, [[-23, -19], [-18, 12], [-13, 31]], '#B38A6F');
  seam(ctx, [[23, -19], [18, 12], [13, 31]], '#B38A6F');
  ellipse(ctx, 0, -14, 12, 8, '#D3AD83', '#987058');
  seam(ctx, [[-8, -17], [0, -12], [8, -17]], '#805D4C');
}

function tail(ctx, gear) {
  shape(ctx, [[-12, 52], [-61, 43], [-81, 53], [-77, 64], [-16, 75], [16, 75],
    [77, 64], [81, 53], [61, 43], [12, 52]],
  gradient(ctx, 0, 43, 0, 75, [COLORS.ivory, '#D9BD94', '#A77A64']));
  shape(ctx, [[-80, 53], [-63, 46], [-63, 66], [-77, 64]], VERMILION, null);
  shape(ctx, [[80, 53], [63, 46], [63, 66], [77, 64]], VERMILION, null);
  seam(ctx, [[-74, 60], [-17, 68], [17, 68], [74, 60]], '#916855');

  if (gear) {
    seam(ctx, [[0, 72], [0, 87]], INK, 4);
    ellipse(ctx, 0, 87, 5, 7, COLORS.navy, INK);
  }

  ctx.beginPath();
  ctx.moveTo(-13, 73);
  ctx.quadraticCurveTo(-8, 48, -7, 17);
  ctx.quadraticCurveTo(-8, 7, 5, 10);
  ctx.lineTo(13, 15);
  ctx.quadraticCurveTo(14, 51, 18, 69);
  ctx.quadraticCurveTo(3, 85, -13, 73);
  ctx.closePath();
  paint(ctx, gradient(ctx, -13, 0, 18, 0, ['#A73933', '#E77555', '#A73F36']));
  shape(ctx, [[-7, 25], [13, 29], [14, 38], [-8, 34]], COLORS.ivory, null);
  seam(ctx, [[6, 42], [8, 72]], '#8B3A34');
  ellipse(ctx, 3, 11, 3.5, 2.5, '#FFF4C9', null);
}

function smoke(ctx, t, strength, crash) {
  const alpha = ctx.globalAlpha;
  for (let i = 8; i >= 0; i--) {
    const age = (t * 2.1 + i / 9) % 1;
    const x = (crash ? 10 : 85) + 46 * age + Math.sin(i * 2 + t * 3) * 13 * age;
    const y = (crash ? 40 : -6) - (crash ? 124 : 76) * age;
    const radius = 8 + age * 24;
    const puff = ctx.createRadialGradient(x, y, 1, x, y, radius);
    puff.addColorStop(0, crash ? '#28252B' : '#453D3D');
    puff.addColorStop(1, '#3D393900');
    ctx.globalAlpha = alpha * strength * (1 - age) * 0.74;
    ellipse(ctx, x, y, radius, radius, puff, null);
  }
  ctx.globalAlpha = alpha;
}

export function drawAircraft(ctx, plane, t = plane.t) {
  const onSurface = plane.y <= heightAt(plane.x, plane.z);
  const crashed = plane.integrity <= 0 || (onSurface && !plane.grounded)
    || (plane.grounded && !stripAt(plane.x, plane.z));
  const bank = crashed && Math.abs(plane.bank) < 10 ? 22 : plane.bank;
  const span = lerp(1, 0.78, clamp(Math.abs(bank) / 45, 0, 1));
  const x = aircraft[0] + aircraft[2] / 2;
  const y = aircraft[1] + 90 - 1.6 * plane.pitch + (crashed ? 17 : 0);
  const running = !crashed && !plane.engineOut;
  const phase = running ? t * 48 + 13 * plane.throttle : 0.45;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(bank * DEG);
  ctx.scale(span, 1);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (crashed || plane.integrity <= LIMITS.smokeIntegrity) {
    smoke(ctx, t, crashed ? 1 : lerp(1, 0.62, plane.integrity / LIMITS.smokeIntegrity), crashed);
  }
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    wing(ctx);
    ctx.translate(84, crashed && side === 1 ? 12 : 0);
    propeller(ctx, phase + 0.4 * side, running);
    nacelle(ctx, plane.gear && !crashed, plane.rollout);
    ctx.restore();
  }
  fuselage(ctx);
  tail(ctx, plane.gear && !crashed);
  if (crashed) {
    seam(ctx, [[24, 18], [14, 27], [27, 33], [18, 44]], '#492D30', 4);
  }
  ctx.restore();
}

export function drawShadow(ctx, camera, plane) {
  const altitude = Math.max(0, plane.y - heightAt(plane.x, plane.z));
  const opacity = 0.17 * Math.exp(-altitude / 52);
  const spread = 1 + Math.min(altitude, 130) / 130;

  ctx.save();
  ctx.beginPath();
  ctx.rect(view[0], view[1], view[2], panel[1] - view[1]);
  ctx.clip();
  ctx.fillStyle = COLORS.navy;
  const alpha = ctx.globalAlpha;
  for (const [width, length, weight] of [[9, 3.4, 0.43], [7.6, 2.6, 0.7], [2.1, 5, 0.9]]) {
    const outline = Array.from({ length: 20 }, (_, i) => {
      const angle = i * TAU / 20;
      const u = width * spread * Math.cos(angle);
      const v = length * spread * Math.sin(angle);
      const x = plane.x + u * camera.r.x + v * camera.f.x;
      const z = plane.z + u * camera.r.z + v * camera.f.z;
      return toCamera(camera, { x, y: heightAt(x, z) + 0.04, z });
    });
    const points = clipNear(outline).map(projectCameraPoint);
    if (points.length < 3) continue;
    ctx.globalAlpha = alpha * opacity * weight;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
