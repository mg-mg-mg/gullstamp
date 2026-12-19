/**
 * prepareShot returns null or a replay plan { shot, seed, sortie, maxTicks, input, reached }.
 * Sortie is 1–4. Starting at createState(seed), call input(state) before each fixed
 * stepGame tick and freeze the first state matching reached(state) and the sortie.
 * Report a capture failure when no state matches within maxTicks.
 */
import { DEFAULT_SEED, MAX_SEED, STEP } from './config.js';
import { SORTIES } from './mission.js';

export function parseShot(search) {
  const query = new URLSearchParams(search);
  const value = query.get('shot');
  const shot = value === 'ring' ? 'cover' : value;
  const rawSeed = query.get('seed');
  const seed = /^\d+$/.test(rawSeed ?? '') ? Number(rawSeed) : 0;
  return {
    shot: ['cover', 'title', 'drop', 'landing'].includes(shot) ? shot : null,
    seed: seed >= 1 && seed <= MAX_SEED ? seed : DEFAULT_SEED,
  };
}

// Recorded controls use sortie ticks with an exclusive end tick.
const takeoff = [['throttleUp', 0, 120], ['gear', 549]];
const firstPost = [
  ...takeoff, ['pitchUp', 499, 985], ['throttleDown', 985, 1005], ['bankLeft', 1150, 1191],
];
const tapes = {
  cover: firstPost,
  drop: [
    ...takeoff, ['throttleDown', 549, 636], ['pitchUp', 499, 838],
    ['bankRight', 850, 882], ['bankRight', 2113, 2156],
  ],
  landing: [
    ...firstPost, ['bankRight', 1748, 1858], ['bankLeft', 2330, 2472],
    ['throttleDown', 2835, 2875], ['gear', 2835], ['bankRight', 2890, 3000],
    ['bankLeft', 3535, 3578], ['pitchDown', 3723, 5070], ['brake', 5060, Infinity],
  ],
};

export function prepareShot(shot, seed = DEFAULT_SEED) {
  if (shot === 'ring') shot = 'cover';
  if (!['cover', 'title', 'drop', 'landing'].includes(shot)) return null;
  const sortie = shot === 'title' || shot === 'drop' ? 2 : 1;
  return {
    shot, seed, sortie, maxTicks: shot === 'title' ? 1 : Math.ceil((SORTIES[sortie - 1].timeLimit + 1) / STEP),
    input(s) {
      if (s.scene === 'title' && s.mission.id !== sortie) return { pressed: ['ArrowRight'] };
      if (s.scene === 'title' || s.scene === 'briefing') return { confirm: true };
      const input = {};
      for (const [control, start, end = start + 1] of tapes[shot] ?? []) {
        if (s.plane.tick >= start && s.plane.tick < end) input[control] = true;
      }
      return input;
    },
    reached(s) {
      const { plane, mission } = s;
      switch (shot) {
        case 'title':
          return s.scene === 'title' && mission.id === sortie;
        case 'cover':
          return s.scene === 'flight' && mission.rings === 1 && plane.x >= 955 && plane.x <= 957
            && Math.abs(plane.y - 78) <= 2 && Math.abs(plane.speed - 60) <= 3
            && Math.abs(plane.z - 26) <= 4 && Math.abs(plane.heading - 84) <= 2;
        case 'drop':
          return s.scene === 'flight' && mission.id === sortie && mission.drops === 0
            && mission.target?.kind === 'drop' && mission.target.number === 1
            && plane.tick >= 2179 && s.dropCue?.ready;
        case 'landing':
          return s.scene === 'touchdown' && s.outcome?.success && mission.contact.strip === 'B'
            && mission.contact.direction === '09' && mission.rings === 5 && plane.speed <= 1
            && s.delayTicks * STEP >= 0.2;
      }
    },
  };
}
