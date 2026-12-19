import { clamp } from './config.js';

let audio;

function oscillator(context, destination, type, frequency) {
  const node = context.createOscillator();
  node.type = type;
  node.frequency.value = frequency;
  node.connect(destination);
  return node;
}

function layer(context, destination, type, frequency) {
  const volume = context.createGain();
  volume.gain.value = 0;
  volume.connect(destination);
  const node = oscillator(context, volume, type, frequency);
  node.start();
  return { node, volume };
}

function ramp(parameter, value, now) {
  parameter.cancelAndHoldAtTime(now);
  parameter.linearRampToValueAtTime(value, now + 0.03);
}

export function unlockAudio() {
  try {
    if (!audio) {
      const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!Context) return;
      const context = new Context();
      const master = context.createGain();
      master.gain.value = 0;
      master.connect(context.destination);
      const engine = layer(context, master, 'sawtooth', 45);
      const harmonic = layer(context, master, 'triangle', 45 * 1.01);
      const wind = context.createGain();
      wind.gain.value = 0;
      wind.connect(master);
      for (const [frequency, rate] of [[310, 2.1], [337, 2.8]]) {
        const modulation = context.createGain();
        modulation.gain.value = 0.5;
        modulation.connect(wind);
        const depth = context.createGain();
        depth.gain.value = 0.35;
        depth.connect(modulation.gain);
        oscillator(context, depth, 'sine', rate).start();
        oscillator(context, modulation, 'sine', frequency).start();
      }
      audio = { context, master, engine, harmonic, wind, audible: false };
    }
    if (audio.context.state !== 'running') audio.context.resume().catch(() => {});
  } catch {
    // Audio is optional.
  }
}

function tone(start, duration, from, to, amplitude, type = 'sine') {
  const { context, master } = audio;
  const end = start + duration;
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(amplitude, start + 0.03);
  envelope.gain.setValueAtTime(amplitude, end - 0.03);
  envelope.gain.linearRampToValueAtTime(0, end);
  envelope.connect(master);
  const node = oscillator(context, envelope, type, from);
  node.frequency.setValueAtTime(from, start);
  node.frequency.linearRampToValueAtTime(to, end);
  node.onended = () => {
    node.disconnect();
    envelope.disconnect();
  };
  node.start(start);
  node.stop(end);
}

export function muteAudio() {
  if (!audio?.audible) return;
  audio.audible = false;
  try {
    ramp(audio.master.gain, 0, audio.context.currentTime);
  } catch {
    audio.master.gain.value = 0;
  }
}

export function updateAudio(s, events = s.events ?? []) {
  if (!audio) return;
  if (s.paused || s.frozen || globalThis.document?.hidden
      || ['title', 'briefing', 'result'].includes(s.scene)) {
    muteAudio();
    return;
  }
  if (audio.context.state !== 'running') return;

  try {
    const { context, master, engine, harmonic, wind } = audio;
    const now = context.currentTime;
    const { throttle, speed, engineOut } = s.plane;
    if (!audio.audible) {
      ramp(master.gain, 1, now);
      audio.audible = true;
    }
    const frequency = 45 + 95 * throttle + 0.3 * speed;
    engine.node.frequency.setValueAtTime(frequency, now);
    harmonic.node.frequency.setValueAtTime(frequency * 1.01, now);
    const power = engineOut || s.outcome || s.mission.waiting ? 0 : 0.025 + 0.06 * throttle;
    ramp(engine.volume.gain, power, now);
    ramp(harmonic.volume.gain, power * 0.55, now);
    ramp(wind.gain, 0.085 * clamp(speed / 78, 0, 1), now);

    for (const event of events) {
      switch (event.type) {
        case 'stall-warning':
          tone(now, 0.12, 880, 880, 0.15);
          tone(now + 0.18, 0.12, 880, 880, 0.15);
          break;
        case 'gear-warning':
          tone(now, 0.25, 440, 440, 0.12);
          break;
        case 'ring':
        case 'drop':
        case 'stop':
          tone(now, 0.12, 660, 660, 0.13);
          tone(now + 0.12, 0.18, 990, 990, 0.13);
          break;
        case 'touchdown':
          tone(now, 0.18, 120, 45, 0.18, 'triangle');
          tone(now, 0.24, 105, 64, event.contact.hard ? 0.11 : 0.05, 'sawtooth');
          break;
      }
    }
  } catch {
    muteAudio();
  }
}
