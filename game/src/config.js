// EMBERLINE GRAND PRIX — every tuning number, colour and name in one place.
// The circuit lives in world units; the renderer shows it through a camera
// that follows the player's car, so no rule below depends on the screen size.
export const STEP = 1 / 60;

export const WORLD = { width: 2800, height: 1700 };

/** The circuit's centreline, as control points for a closed Catmull-Rom spline. */
export const TRACK_POINTS = [
  [420, 1410], [1150, 1420], [1750, 1400], [2150, 1280],
  [2320, 1000], [2280, 650], [2000, 380], [1500, 300],
  [1100, 300], [900, 420], [760, 330], [600, 430],
  [400, 550], [260, 850], [240, 1150], [280, 1300],
];

export const TRACK = {
  halfWidth: 55,
  samples: 512,
  /** Checkpoints as fractions of a lap, in order; all three must be passed to count a lap. */
  checkpoints: [0.25, 0.5, 0.75],
  /** Boost pads as fractions of a lap along the centreline. */
  boostPads: [0.42, 0.93],
  boostRadius: 46,
};

export const RACE = {
  laps: 3,
  /** Grid slots past the finish line, in metres along the track. */
  gridGap: 52,
};

export const CAR = {
  length: 40,
  width: 20,
  /** Top speed in world units per second. */
  topSpeed: 545,
  accel: 640,
  brake: 980,
  reverseTop: 130,
  /** How fast the car turns at full lock (radians per second, scaled by speed). */
  turnRate: 2.55,
  /** Grip: how fast sideways velocity is pulled back to the heading (per second). */
  gripTrack: 7.5,
  gripGrass: 3.2,
  gripDrift: 2.1,
  /** Drag on grass, per second. */
  grassDrag: 1.55,
  wallBounce: 0.55,
};

/** Display speed: world units per second -> km/h on the speedometer. */
export const KMH = 0.45;

export const DRIVERS = [
  { key: 'you', name: 'EMBER', number: '07', colour: '#ff5a2a', dark: '#c73e14', skill: 1.0, offset: 0 },
  { key: 'sable', name: 'SABLE', number: '21', colour: '#3b6fe0', dark: '#274a9e', skill: 0.985, offset: -18 },
  { key: 'onyx', name: 'ONYX', number: '33', colour: '#8b5cf6', dark: '#5f3bb0', skill: 0.995, offset: 16 },
  { key: 'kestrel', name: 'KESTREL', number: '55', colour: '#14b8a6', dark: '#0c7d71', skill: 0.96, offset: -8 },
];

export const CORNERS = [
  { at: 0.0, name: 'EMBERLINE STRAIGHT' },
  { at: 0.13, name: 'T1 — EMBERLINE HAIRPIN' },
  { at: 0.27, name: 'T2 — ASHEN CURVE' },
  { at: 0.38, name: 'T3 — CINDER CHICANE' },
  { at: 0.52, name: 'T4 — KESTREL KINK' },
  { at: 0.66, name: 'T5 — NIGHT BRIDGE' },
  { at: 0.82, name: 'T6 — CINDER SWEEP' },
  { at: 0.94, name: 'EMBERLINE STRAIGHT' },
];

export const PALETTE = {
  grass: '#0e2417',
  grassDark: '#0a1a10',
  grassLight: '#14301d',
  asphalt: '#262a33',
  asphaltDark: '#1f232b',
  edge: '#e8e6df',
  curbRed: '#d43a2f',
  curbWhite: '#e8e6df',
  line: '#c9c7bd',
  boost: '#22d3ee',
  boostGlow: '#67e8f9',
  finishDark: '#111111',
  finishLight: '#f5f5f0',
  headlight: 'rgba(255, 236, 170, 0.20)',
  text: '#f2f4f6',
  muted: '#9aa3ad',
  gold: '#f2c94c',
  panel: 'rgba(8, 12, 18, 0.72)',
  panelEdge: 'rgba(255, 255, 255, 0.16)',
  red: '#ff4d3d',
  green: '#3ddc84',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'emberline-grand-prix.best-lap';
