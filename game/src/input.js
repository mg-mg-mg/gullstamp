import { muteAudio, unlockAudio } from './audio.js';

const keys = new Set(['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'KeyG', 'KeyB', 'KeyP', 'Enter']);
const single = new Set(['ArrowLeft', 'ArrowRight', 'Space', 'KeyG', 'KeyP', 'Enter']);
const held = new Set();
let pressed = [];
let throttleSteps = [];
let blurred = false;

export function clearInput() {
  held.clear();
  pressed = [];
  throttleSteps = [];
  blurred = false;
}

export function readInput() {
  const input = {
    throttleUp: held.has('KeyW'),
    throttleDown: held.has('KeyS'),
    throttleStep: throttleSteps.reduce((total, step) => total + step, 0),
    throttleSteps,
    pitchUp: held.has('ArrowUp'),
    pitchDown: held.has('ArrowDown'),
    bankLeft: held.has('ArrowLeft'),
    bankRight: held.has('ArrowRight'),
    brake: held.has('KeyB'),
    drop: pressed.includes('Space'),
    gear: pressed.includes('KeyG'),
    pause: pressed.includes('KeyP'),
    confirm: pressed.includes('Enter'),
    pressed,
    blurred,
  };
  pressed = [];
  throttleSteps = [];
  blurred = false;
  return input;
}

export function bindInput(canvas, isControlling = () => false) {
  const doc = canvas.ownerDocument;
  const win = doc.defaultView;
  const listeners = new AbortController();
  const { signal } = listeners;

  function loseFocus() {
    clearInput();
    blurred = true;
    muteAudio();
  }

  canvas.addEventListener('keydown', event => {
    if (!keys.has(event.code)) return;
    event.preventDefault();
    if (event.repeat || held.has(event.code)) return;
    held.add(event.code);
    if (single.has(event.code)) pressed.push(event.code);
    if (event.isTrusted) unlockAudio();
  }, { signal });
  canvas.addEventListener('keyup', event => {
    if (!keys.has(event.code)) return;
    event.preventDefault();
    held.delete(event.code);
  }, { signal });
  canvas.addEventListener('wheel', event => {
    if (isControlling()) event.preventDefault();
    if (!event.deltaY) return;
    throttleSteps.push(event.deltaY < 0 ? 0.05 : -0.05);
    if (event.isTrusted) unlockAudio();
  }, { passive: false, signal });
  canvas.addEventListener('blur', loseFocus, { signal });
  win.addEventListener('blur', loseFocus, { signal });
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) loseFocus();
  }, { signal });
  canvas.focus({ preventScroll: true });

  return () => {
    listeners.abort();
    clearInput();
  };
}
