export const STEP = 1 / 60;
export const DEG = Math.PI / 180;
export const KNOTS_PER_MPS = 1.94384;
export const GRAVITY = 9.81;
export const DEFAULT_SEED = 19;
export const MAX_SEED = 4294967295;

export const COLORS = {
  sky: '#397FA9',
  horizon: '#FFDCAB',
  fog: '#CADAD6',
  shallowSea: '#52C4BB',
  deepSea: '#175A78',
  sand: '#F4DAA0',
  roofs: '#D69062',
  cliff: '#806F67',
  forest: '#286654',
  meadow: '#91B76A',
  ivory: '#FFF3D9',
  navy: '#101E2B',
};

export const LAYOUT = {
  width: 1280,
  height: 800,
  title: {
    heading: [56, 66, 590, 110],
    sorties: [56, 205, 510, 376],
    rowHeight: 94,
    map: [600, 110, 624, 505],
    prompt: [56, 670, 1168, 74],
  },
  briefing: {
    heading: [56, 44, 1168, 82],
    map: [56, 148, 690, 414],
    details: [774, 148, 450, 414],
    controls: [56, 590, 1168, 158],
  },
  flight: {
    view: [0, 118, 1280, 530],
    aircraft: [416, 408, 448, 196],
    panel: [0, 648, 1280, 116],
    forwardTarget: [480, 126, 390, 275],
    altitude: [24, 12, 290, 62],
    speed: [495, 12, 290, 62],
    heading: [966, 12, 290, 62],
    mission: [160, 78, 960, 40],
    windAndTime: [20, 140, 220, 98],
    nextTarget: [1040, 140, 220, 98],
    warning: [350, 597, 580, 44],
    dials: [[334, 706, 53], [538, 706, 53], [742, 706, 53], [946, 706, 53]],
    content: [0, 764, 1280, 36],
  },
  result: {
    panel: [180, 140, 920, 475],
    heading: [214, 166, 852, 86],
    details: [214, 276, 852, 205],
    prompt: [214, 516, 852, 64],
  },
};

export const CAMERA = {
  back: 30,
  up: 10,
  tilt: 7,
  near: 2,
  focalLength: 830,
  centerX: 640,
  centerY: 330,
};

export const LIMITS = {
  minLandingSpeed: 30,
  maxLandingSpeed: 49,
  maxLandingSink: 4.5,
  maxLandingBank: 12,
  maxLandingHeadingError: 15,
  centerlineTolerance: 5,
  hardLandingSink: 3.5,
  hardLandingDamage: 20,
  stopSpeed: 1,
  ringRadius: 36,
  ringCenterRadius: 10,
  ringCloseSeconds: 0.35,
  dropRadius: 38,
  minDropHeight: 30,
  maxDropHeight: 65,
  minDropSpeed: 34,
  maxDropSpeed: 52,
  maxDropBank: 20,
  birdRadius: 12,
  birdWarningDistance: 300,
  birdDamage: 25,
  birdSpeedLoss: 4,
  birdInvulnerability: 1.5,
  smokeIntegrity: 40,
  landingEntryDistance: 1200,
  landingExitDistance: 1400,
  resultDelay: 1.2,
  maxFrameSeconds: 0.1,
  maxParticles: 120,
};

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const lerp = (from, to, fraction) => from + (to - from) * fraction;
export const wrapHeading = degrees => ((degrees % 360) + 360) % 360;
export const headingDelta = (from, to) => wrapHeading(to - from + 180) - 180;
