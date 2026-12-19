import { muteAudio, updateAudio } from './audio.js';
import { LIMITS, STEP } from './config.js';
import { stepEffects } from './effects.js';
import { bindInput, clearInput, readInput } from './input.js';
import { drawBriefing } from './scene-briefing.js';
import { drawFlight } from './scene-flight.js';
import { drawResult } from './scene-result.js';
import { drawTitle } from './scene-title.js';
import { parseShot, prepareShot } from './shots.js';
import { createState, freezeState, stepGame, telemetry } from './state.js';

const flightScenes = ['flight', 'landing', 'touchdown', 'crash'];

function snapshot(value) {
  const copy = structuredClone(value);
  function freeze(item) {
    if (item && typeof item === 'object') {
      for (const child of Object.values(item)) freeze(child);
      Object.freeze(item);
    }
  }
  freeze(copy);
  return copy;
}

function boot() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  canvas.style.width = 'min(100vw, 160vh)';
  const status = document.getElementById('status') ?? document.createElement('div');
  if (!status.isConnected) {
    status.id = 'status';
    Object.assign(status.style, {
      position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)',
    });
    document.body.append(status);
  }
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');

  const { shot, seed } = parseShot(window.location.search);
  const plan = prepareShot(shot, seed);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let state = { ...createState(seed), reducedMotion: motion.matches };
  let backdropScene = 'flight';
  let accumulator = 0;
  let previousTime = null;
  let statusTime = -Infinity;
  let statusKey = '';
  let lastDraw;

  const summary = () => telemetry(state);
  window.__gullstamp = Object.freeze({
    get scene() { return state.scene; },
    get state() {
      const { seed, tick, paused, frozen, plane } = state;
      return snapshot({ seed, tick, paused, frozen, plane });
    },
    get mission() {
      const { id, rings, drops, stops, target, remainingSec } = state.mission;
      return snapshot({ id, rings, drops, stops, target, remainingSec });
    },
    get outcome() { return snapshot(state.outcome); },
    telemetry: summary,
  });

  function tick(input) {
    const previous = state;
    state = stepGame(previous, input, STEP);
    if (state.scene === 'title' || state.scene === 'briefing') {
      state.particles = [];
      state.notice = null;
    } else if (state.tick !== previous.tick || state.events.length) {
      stepEffects(state, state.events, STEP);
      const refusal = state.events.findLast(event => event.type === 'gear-blocked' || event.type === 'drop-blocked');
      if (refusal) state.notice = { reason: refusal.reason, until: state.tick + 90 };
    }
    if (state.scene === 'result' && flightScenes.includes(previous.scene)) backdropScene = previous.scene;
    return state.events;
  }

  function announce(now) {
    const live = summary();
    const { scene, sortie, paused, rings, drops, stops, target, outcome } = live;
    const warning = flightScenes.includes(scene) && (state.plane.birdWarning ? 'Birds ahead'
      : state.plane.stallWarning ? 'Stall warning' : state.gearWarning ? 'Extend landing gear'
        : state.plane.engineOut ? 'Engine out' : '');
    const key = [scene, sortie, paused, rings, drops, stops, target, warning].join('|');
    if (key === statusKey && (!flightScenes.includes(scene) || paused || now - statusTime < 5000)) return;
    statusKey = key;
    statusTime = now;
    const base = `Sortie ${sortie}, ${state.sortie.name}. ${paused ? 'Paused' : scene}.`;
    const progress = ` Rings ${rings}, drops ${drops}, stops ${stops}.`;
    const flight = ` Altitude ${Math.round(live.y)} metres, speed ${Math.round(live.kt)} knots.`
      + (target ? ` Next target ${target}, ${Math.round(live.distance)} metres.` : '');
    if (scene === 'title') status.textContent = base + ' Left and right select a sortie. Enter opens briefing.';
    else if (scene === 'briefing') status.textContent = `${base} ${state.sortie.kpi} Enter starts the sortie.`;
    else if (scene === 'result') status.textContent = base + progress
      + (outcome.success ? ` Success. Grade ${outcome.grade}, ${outcome.score} points.` : ` Failed. ${outcome.reason}.`);
    else status.textContent = base + progress + flight + (warning ? ` ${warning}.` : '');
  }

  function render() {
    if (state.scene === 'title') drawTitle(ctx, state);
    else if (state.scene === 'briefing') drawBriefing(ctx, state);
    else if (state.scene === 'result') {
      drawFlight(ctx, { ...state, scene: backdropScene });
      drawResult(ctx, state);
    } else drawFlight(ctx, state);
    lastDraw = state;
  }

  if (plan) {
    for (let steps = 0; steps <= plan.maxTicks; steps++) {
      if (state.mission.id === plan.sortie && plan.reached(state)) {
        state = freezeState(state);
        render();
        announce(0);
        return;
      }
      if (steps === plan.maxTicks || state.scene === 'result' || state.scene === 'crash') break;
      tick(plan.input(state));
    }
    const message = `Shot ${plan.shot} did not reach its capture conditions.`;
    status.textContent = message;
    throw new Error(message);
  }

  bindInput(canvas, () => !state.paused && !state.outcome
    && !state.mission.waiting && flightScenes.includes(state.scene));
  motion.addEventListener('change', event => { state = { ...state, reducedMotion: event.matches }; });
  document.addEventListener('visibilitychange', () => {
    previousTime = null;
    accumulator = 0;
    if (document.hidden) {
      state = stepGame(state, { blurred: true }, 0);
      muteAudio();
    }
  });

  function frame(now) {
    const delta = previousTime === null ? 0 : Math.min((now - previousTime) / 1000, LIMITS.maxFrameSeconds);
    previousTime = now;
    const input = readInput();
    const wasPaused = state.paused;
    state = stepGame(state, input, 0);
    const events = [];
    if (state.paused || wasPaused || input.blurred || document.hidden) {
      accumulator = 0;
      if (wasPaused !== state.paused || document.hidden) clearInput();
    } else {
      accumulator += delta;
      const { throttleUp, throttleDown, pitchUp, pitchDown, bankLeft, bankRight, brake } = input;
      const held = { throttleUp, throttleDown, pitchUp, pitchDown, bankLeft, bankRight, brake };
      while (accumulator + 1e-12 >= STEP) {
        events.push(...tick(held));
        accumulator -= STEP;
      }
      accumulator = Math.max(0, accumulator);
    }
    if (state.paused || document.hidden) muteAudio();
    else updateAudio(state, events);
    if (lastDraw.scene !== state.scene || lastDraw.plane !== state.plane || lastDraw.tick !== state.tick
        || lastDraw.paused !== state.paused || lastDraw.reducedMotion !== state.reducedMotion) render();
    announce(now);
    requestAnimationFrame(frame);
  }

  render();
  announce(0);
  requestAnimationFrame(frame);
}

boot();
