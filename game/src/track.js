// The EMBERLINE CIRCUIT: a closed loop built from the control points in
// config.js. The centreline is a Catmull-Rom spline sampled into TRACK.samples
// points with cumulative distance, so any car can ask "where am I on the lap"
// (nearest sample), "how far to the next corner" (curvature ahead) and "am I
// on the asphalt" (lateral distance from the centreline).
import { TRACK, TRACK_POINTS, WORLD } from './config.js';

const N = TRACK.samples;

/** Catmull-Rom interpolation of four points at t in [0, 1]. */
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Sample the closed spline into N evenly spaced centreline points. */
function sampleCentreline() {
  const pts = TRACK_POINTS;
  const count = pts.length;
  const raw = [];
  const per = N / count;
  for (let i = 0; i < count; i += 1) {
    const p0 = pts[(i - 1 + count) % count];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % count];
    const p3 = pts[(i + 2) % count];
    const steps = Math.round(per);
    for (let s = 0; s < steps; s += 1) raw.push(catmull(p0, p1, p2, p3, s / steps));
  }
  // Resample by arc length so the samples are evenly spaced along the lap.
  const cum = [0];
  for (let i = 1; i <= raw.length; i += 1) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[raw.length];
  const out = [];
  let j = 0;
  for (let i = 0; i < N; i += 1) {
    const target = (total * i) / N;
    while (j < raw.length - 1 && cum[j + 1] < target) j += 1;
    const a = raw[j];
    const b = raw[(j + 1) % raw.length];
    const seg = cum[j + 1] - cum[j] || 1;
    const t = (target - cum[j]) / seg;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return { points: out, length: total };
}

const centre = sampleCentreline();
const points = centre.points;

/** Heading of the centreline at sample i (radians). */
function headingAt(i) {
  const a = points[(i - 1 + N) % N];
  const b = points[(i + 1) % N];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

/** Curvature ahead of sample i: average turn rate over the next `ahead` samples. */
function curvatureAhead(i, ahead) {
  const h0 = headingAt(i);
  const h1 = headingAt((i + ahead) % N);
  let d = h1 - h0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d) / ahead;
}

export function createTrack() {
  // A coarse spatial hash so "nearest sample" is a local search, not a full scan.
  const cell = 160;
  const grid = new Map();
  for (let i = 0; i < N; i += 1) {
    const key = `${Math.floor(points[i][0] / cell)},${Math.floor(points[i][1] / cell)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  }

  /** Nearest centreline sample to (x, y): index, lateral offset and distance. */
  function nearest(x, y) {
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    let best = -1;
    let bestD2 = Infinity;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const list = grid.get(`${cx + dx},${cy + dy}`);
        if (!list) continue;
        for (const i of list) {
          const ddx = points[i][0] - x;
          const ddy = points[i][1] - y;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = i;
          }
        }
      }
    }
    if (best === -1) {
      // Outside the hashed area (should not happen on the circuit): fall back to a full scan.
      for (let i = 0; i < N; i += 1) {
        const ddx = points[i][0] - x;
        const ddy = points[i][1] - y;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
    }
    const h = headingAt(best);
    const nx = Math.cos(h);
    const ny = Math.sin(h);
    // Lateral offset: positive to the left of the direction of travel.
    const lateral = -(x - points[best][0]) * ny + (y - points[best][1]) * nx;
    return { index: best, lateral, distance: Math.sqrt(bestD2), heading: h };
  }

  /** Point on the centreline at lap fraction `f` (0..1), plus its heading. */
  function at(fraction) {
    const i = Math.floor(((fraction % 1) + 1) % 1 * N) % N;
    return { x: points[i][0], y: points[i][1], heading: headingAt(i), index: i };
  }

  /** Is (x, y) on the asphalt (inside the track edges)? */
  function onTrack(x, y) {
    return Math.abs(nearest(x, y).lateral) <= TRACK.halfWidth;
  }

  /** Target speed (world units/s) for a car at sample i, from the corners ahead. */
  function targetSpeed(i) {
    const near = curvatureAhead(i, 14);
    const far = curvatureAhead(i, 42);
    const bend = Math.max(near * 1.15, far);
    // A car that can turn at most 2.55 rad/s holds v = R * 2.55 through a bend
    // of radius R; one sample spans length/N units, so R = (length/N) / bend.
    // The 0.8 leaves margin for the autopilot's steering lag; the floor keeps
    // the car moving through the tightest hairpin.
    const spacing = centre.length / N;
    const v = (spacing / Math.max(bend, 0.001)) * 2.55 * 0.8;
    return Math.min(545, Math.max(150, v));
  }

  /** The corner name for the stretch of track at sample i. */
  function cornerName(i, corners) {
    const f = i / N;
    let name = corners[0].name;
    for (const c of corners) {
      if (f >= c.at) name = c.name;
    }
    return name;
  }

  return {
    points,
    length: centre.length,
    samples: N,
    bounds: WORLD,
    nearest,
    at,
    onTrack,
    targetSpeed,
    cornerName,
    headingAt,
    boostPads: TRACK.boostPads.map((f) => ({ fraction: f, ...at(f) })),
  };
}
