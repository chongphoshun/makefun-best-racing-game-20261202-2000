// EMBERLINE GRAND PRIX — every tuning number, colour and name in one place.
// The circuit lives in world units; the renderer shows it through a camera
// that follows the player's car, so no rule below depends on the screen size.
//
// v2: T1 (east end) and T6 (west end) tightened into real hairpins. The v1
// circuit was flat-out everywhere except the S-curves — targetSpeed 545 at
// T1 and 522 at T6 — so braking never mattered there. The v2 control points
// put a sharp kink at each apex (T1 ~72 deg, T6 ~61 deg of heading change
// across one control point) so the autopilot has to brake: measured
// targetSpeed dips to 319 at the T1 apex (fraction 0.36) and 321 at the T6
// apex (fraction 0.88), vs 545 flat-out in v1. Only points 3/4/5 (T1) and
// 12/13/14 (T6) changed; the grid, the S-curves, the bridge and the
// straights keep their v1 geometry.
//
// v3: the CORNERS table rebuilt apex-based (it was region-start based, so
// the HUD named the WRONG corner while the car was in an apex). Measured
// with a node probe of the real spline: curvature peaks at 0.271, 0.375,
// 0.498, 0.676/0.709 (the S-curve double apex), 0.793, 0.889 and 0.984
// (the approach bend onto the straight). The old boundaries sat almost
// exactly ON the apexes — e.g. T1's apex at 0.375 fell in T2's range
// (0.27–0.38) — so the HUD read "T2" in the T1 hairpin and "STRAIGHT"
// in shot 2, where the player ends at fraction 0.967, still sweeping
// through the final bend. New boundaries are the midpoints between
// consecutive apexes, so a label always names the corner whose apex is
// nearest: T1 0.375, T2 0.498, T3 0.676, T4 0.709, T5 0.793, T6 0.889,
// and the 0.984 approach bend is folded into T6 (one final sweep complex
// from the west hairpin to the line). The straight is centred on the line
// (0.0) and re-opens at 0.992, just past the approach bend. Verified by
// probe: 0.36 reads T1, 0.88 reads T6, 0.967 reads T6, 0.0/0.045 read
// STRAIGHT. Nothing else in this file changed in v3.
export const STEP = 1 / 60;

export const WORLD = { width: 2800, height: 1700 };

/** The circuit's centreline, as control points for a closed Catmull-Rom spline. */
export const TRACK_POINTS = [
  [420, 1410], [1150, 1420], [1750, 1400], [2050, 1330],
  [2400, 1010], [2230, 640], [2000, 380], [1500, 300],
  [1100, 300], [900, 420], [760, 330], [600, 430],
  [450, 510], [150, 860], [260, 1160], [280, 1300],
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

/**
 * Corner names for the HUD, one section per bend. Each `at` is the START of
 * the section that carries that name; the lookup takes the last entry whose
 * `at` is at or before the car's lap fraction. The boundaries are the
 * midpoints between consecutive measured apexes (see the header note), so
 * the name on screen is always the corner the car is actually in — the
 * apex of every named corner lies inside its own section. The straight is
 * listed twice (0.0 and 0.992) because its section wraps around the line.
 * Verified by probe and playtest: 0.36 reads T1, 0.88 reads T6, 0.967 reads
 * T6, 0.0/0.045 read STRAIGHT; the rendered shot 2 HUD reads T6.
 */
export const CORNERS = [
  { at: 0.0, name: 'EMBERLINE STRAIGHT' },
  { at: 0.19, name: 'T1 — EMBERLINE HAIRPIN' },
  { at: 0.437, name: 'T2 — ASHEN CURVE' },
  { at: 0.587, name: 'T3 — CINDER CHICANE' },
  { at: 0.693, name: 'T4 — KESTREL KINK' },
  { at: 0.751, name: 'T5 — NIGHT BRIDGE' },
  { at: 0.841, name: 'T6 — CINDER SWEEP' },
  { at: 0.992, name: 'EMBERLINE STRAIGHT' },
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
