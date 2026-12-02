// EMBERLINE GRAND PRIX — the race itself: car physics, laps, checkpoints,
// boost pads, collisions, tire marks and particles. Four cars, three laps.
// Positions come from (valid laps, distance along the track), so cutting the
// circuit cannot steal a lap: a lap only counts after all three checkpoints.
//
// v2: drift smoke thinned at the source — spawn chance 0.6 -> 0.35 per step,
// puffs smaller (5-10 instead of 7-15) and shorter-lived (0.7 s instead of
// 0.9 s) — so the tire marks stay visible through the smoke instead of being
// buried under it. The renderer thins the smoke further on its side (alpha
// 0.22, slower growth). Verified in the v2 renders: the drift trail in shot 2
// reads as discrete puffs with the dark tire marks showing through.
import { CAR, DRIVERS, KMH, RACE, TRACK } from './config.js';
import { createRandom } from './random.js';

const TAU = Math.PI * 2;
const MAX_PARTICLES = 420;
const MAX_MARKS = 520;

/** Wrap an angle to (-PI, PI]. */
function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a <= -Math.PI) a += TAU;
  return a;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Racing-line autopilot: steer at a point ahead, brake for the corners ahead. */
function autopilot(track, car, random) {
  const near = track.nearest(car.x, car.y);
  const speed = Math.hypot(car.vx, car.vy);
  const look = Math.round(9 + speed * 0.045);
  const targetIndex = (near.index + look) % track.samples;
  const t = track.points[targetIndex];
  // The driver's own line: a fixed offset from the centreline, eased by skill.
  const heading = track.headingAt(targetIndex);
  const ox = -Math.sin(heading) * car.offset;
  const oy = Math.cos(heading) * car.offset;
  const want = Math.atan2(t[1] + oy - car.y, t[0] + ox - car.x);
  const steer = clamp(wrapAngle(want - car.angle) * 2.4, -1, 1);
  const wantSpeed = track.targetSpeed((near.index + 6) % track.samples) * car.skill;
  return {
    steer,
    throttle: speed < wantSpeed ? 1 : 0,
    brake: speed > wantSpeed * 1.18,
  };
}

export function createWorld(track, seed) {
  const random = createRandom(seed);
  const state = {
    cars: [],
    raceTime: 0,
    racing: false,
    over: false,
    winner: null,
    tireMarks: [],
    particles: [],
    events: 0,
  };

  function placeOnGrid() {
    const slotGap = (RACE.gridGap / track.length) * track.samples;
    state.cars = DRIVERS.map((d, i) => {
      const slot = DRIVERS.length - 1 - i; // EMBER (you) starts last, on the back row.
      // The grid sits on the straight just past the line, so a launch is a
      // straight launch: holding the throttle without steering stays on the
      // asphalt instead of running into the outside wall of the last corner.
      // Progress, though, still counts from the line as if the grid were
      // behind it (negative), so the front car ranks P1 and EMBER P4 at the
      // start — the physical slots are past the line but the race is not.
      const at = track.at(((slot + 1) * slotGap) / track.samples);
      const px = -Math.sin(at.heading) * (i % 2 === 0 ? -26 : 26);
      const py = Math.cos(at.heading) * (i % 2 === 0 ? -26 : 26);
      return {
        key: d.key,
        name: d.name,
        number: d.number,
        colour: d.colour,
        dark: d.dark,
        skill: d.skill,
        offset: d.offset,
        x: at.x + px,
        y: at.y + py,
        angle: at.heading,
        vx: 0,
        vy: 0,
        speed: 0,
        steer: 0,
        throttle: 0,
        brake: false,
        lap: 1,
        lapsDone: 0,
        progress: -((slot + 1) * slotGap),
        lastIndex: at.index,
        nextCheckpoint: 0,
        lapStart: 0,
        lapTime: 0,
        bestLap: 0,
        totalTime: 0,
        finished: false,
        finishTime: 0,
        pos: i + 1,
        drifting: false,
        boosting: 0,
        offTrack: false,
        wallHit: 0,
        wobble: random(),
      };
    });
    state.raceTime = 0;
    state.racing = false;
    state.over = false;
    state.winner = null;
    state.tireMarks = [];
    state.particles = [];
  }

  function reset() {
    placeOnGrid();
  }

  function spawnParticles(kind, x, y, count, speed) {
    for (let i = 0; i < count; i += 1) {
      if (state.particles.length >= MAX_PARTICLES) state.particles.shift();
      const a = random() * TAU;
      const v = speed * (0.4 + random() * 0.6);
      state.particles.push({
        kind,
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0,
        max: kind === 'smoke' ? 0.7 : kind === 'dust' ? 0.7 : 0.45,
        size: kind === 'smoke' ? 5 + random() * 5 : 2 + random() * 3,
      });
    }
  }

  function stepCar(car, input, dt) {
    const forwardX = Math.cos(car.angle);
    const forwardY = Math.sin(car.angle);
    const sideX = -Math.sin(car.angle);
    const sideY = Math.cos(car.angle);
    let speedF = car.vx * forwardX + car.vy * forwardY;
    let speedS = car.vx * sideX + car.vy * sideY;

    // Steering bites harder the faster the car goes, then fades near top speed.
    const steerAuthority = clamp(Math.abs(speedF) / 150, 0, 1) * (1 - Math.abs(speedF) / 1150);
    car.angle += input.steer * CAR.turnRate * steerAuthority * Math.sign(speedF || 1) * dt;
    const fX = Math.cos(car.angle);
    const fY = Math.sin(car.angle);
    const sX = -Math.sin(car.angle);
    const sY = Math.cos(car.angle);
    // Recompute after the turn so the forces push along the new heading.
    speedF = car.vx * fX + car.vy * fY;
    speedS = car.vx * sX + car.vy * sY;

    const boosting = car.boosting > 0;
    const top = boosting ? CAR.topSpeed * 1.18 : CAR.topSpeed;
    if (input.throttle > 0 && speedF < top) {
      const push = CAR.accel * input.throttle * (boosting ? 1.65 : 1);
      car.vx += fX * push * dt;
      car.vy += fY * push * dt;
    }
    if (input.brake) {
      if (speedF > 4) {
        car.vx -= fX * CAR.brake * dt;
        car.vy -= fY * CAR.brake * dt;
      } else if (speedF > -CAR.reverseTop) {
        car.vx -= fX * CAR.accel * 0.55 * dt;
        car.vy -= fY * CAR.accel * 0.55 * dt;
      }
    }

    // Grip: sideways velocity is pulled back to the heading. Hard steering at
    // speed drops the grip and the car slides — that is the drift.
    const hardSteer = Math.abs(input.steer) > 0.72 && Math.abs(speedF) > 260;
    const grip = car.offTrack ? CAR.gripGrass : hardSteer ? CAR.gripDrift : CAR.gripTrack;
    speedF = car.vx * fX + car.vy * fY;
    speedS = car.vx * sX + car.vy * sY;
    speedS *= Math.exp(-grip * dt);
    // Rolling drag, and heavy drag on the grass.
    const drag = car.offTrack ? CAR.grassDrag : 0.1;
    speedF *= Math.exp(-drag * dt);
    car.vx = fX * speedF + sX * speedS;
    car.vy = fY * speedF + sY * speedS;
    car.speed = Math.hypot(car.vx, car.vy);

    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // Track limits: the grass slows the car, the wall bounces it back.
    const near = track.nearest(car.x, car.y);
    car.offTrack = Math.abs(near.lateral) > TRACK.halfWidth - 8;
    if (Math.abs(near.lateral) > TRACK.halfWidth + 30) {
      const sign = near.lateral > 0 ? 1 : -1;
      const h = near.heading;
      const cx = track.points[near.index][0];
      const cy = track.points[near.index][1];
      const wantLateral = (TRACK.halfWidth + 28) * sign;
      car.x = cx + -Math.sin(h) * wantLateral;
      car.y = cy + Math.cos(h) * wantLateral;
      // Kill the outward velocity and keep a little of the rest.
      const nx = -Math.sin(h) * sign;
      const ny = Math.cos(h) * sign;
      const out = car.vx * nx + car.vy * ny;
      if (out > 0) {
        car.vx -= nx * out * 1.4;
        car.vy -= ny * out * 1.4;
      }
      car.vx *= CAR.wallBounce;
      car.vy *= CAR.wallBounce;
      car.wallHit = 0.35;
      spawnParticles('spark', car.x, car.y, 10, 260);
    }
    if (car.wallHit > 0) car.wallHit -= dt;

    car.drifting = Math.abs(speedS) > 62 && Math.abs(speedF) > 200 && !car.offTrack;
    if (car.drifting) {
      // Rear-wheel tire marks, one segment per step per wheel.
      const rx = car.x - fX * 15;
      const ry = car.y - fY * 15;
      for (const side of [-1, 1]) {
        const wx = rx + sX * 9 * side;
        const wy = ry + sY * 9 * side;
        state.tireMarks.push({ x: wx, y: wy, px: wx - car.vx * dt, py: wy - car.vy * dt, life: 0 });
      }
      if (state.tireMarks.length > MAX_MARKS) state.tireMarks.splice(0, state.tireMarks.length - MAX_MARKS);
      // v2: fewer smoke puffs while drifting (0.35, was 0.6) — the marks
      // behind the car stay readable instead of vanishing under the cloud.
      if (random() < 0.35) spawnParticles('smoke', rx, ry, 1, 40);
      if (random() < 0.35) spawnParticles('spark', rx, ry, 2, 200);
    }
    if (car.offTrack && car.speed > 120 && random() < 0.5) {
      spawnParticles('dust', car.x, car.y, 1, 60);
    }
    if (boosting) {
      car.boosting -= dt;
      const bx = car.x - fX * 22;
      const by = car.y - fY * 22;
      if (random() < 0.8) spawnParticles('flame', bx, by, 2, 120);
    }

    // Boost pads: on the asphalt, inside the pad's radius.
    if (!car.offTrack) {
      for (const pad of track.boostPads) {
        const dx = car.x - pad.x;
        const dy = car.y - pad.y;
        if (dx * dx + dy * dy < TRACK.boostRadius * TRACK.boostRadius && car.boosting <= 0) {
          car.boosting = 0.9;
        }
      }
    }

    // Lap progress: nearest sample, unwrapped, with a per-step clamp so a jump
    // across the infield can never teleport the car around the lap.
    const idx = near.index;
    let delta = idx - car.lastIndex;
    if (delta > track.samples / 2) delta -= track.samples;
    if (delta < -track.samples / 2) delta += track.samples;
    delta = clamp(delta, -30, 30);
    car.lastIndex = idx;
    car.progress += delta;
    const lapFraction = ((car.progress % track.samples) + track.samples) % track.samples / track.samples;
    const cps = TRACK.checkpoints;
    if (car.nextCheckpoint < cps.length && lapFraction >= cps[car.nextCheckpoint] && lapFraction < cps[car.nextCheckpoint] + 0.2) {
      car.nextCheckpoint += 1;
    }
    // Crossing the line: only a lap when every checkpoint was passed in order.
    const crossed = Math.floor(car.progress / track.samples);
    if (crossed > car.lapsDone && !car.finished) {
      if (car.nextCheckpoint >= cps.length) {
        car.lapsDone += 1;
        const lapTime = state.raceTime - car.lapStart;
        car.lapStart = state.raceTime;
        if (car.lapsDone <= RACE.laps) {
          car.lapTime = lapTime;
          if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
        }
        car.nextCheckpoint = 0;
        if (car.lapsDone >= RACE.laps) {
          car.finished = true;
          car.finishTime = state.raceTime;
          car.totalTime = state.raceTime;
          if (!state.winner) state.winner = car;
          if (car.key === 'you') state.over = true;
        }
      } else {
        // Cut the circuit: the lap does not count; the car keeps its progress
        // but must pass the checkpoints again on the next time around.
        car.nextCheckpoint = 0;
      }
    }
    car.lap = Math.min(car.lapsDone + 1, RACE.laps);
  }

  function collideCars() {
    const cars = state.cars;
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        const min = 34;
        if (d2 < min * min && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const push = (min - d) / 2;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rel < 0) {
            a.vx += nx * rel * 0.5;
            a.vy += ny * rel * 0.5;
            b.vx -= nx * rel * 0.5;
            b.vy -= ny * rel * 0.5;
          }
        }
      }
    }
  }

  /** Advance the world one fixed step. `inputs` is one {throttle, brake, steer} per car. */
  function step(dt, inputs) {
    if (state.racing) state.raceTime += dt;
    for (let i = 0; i < state.cars.length; i += 1) {
      const car = state.cars[i];
      if (car.finished) {
        // A finished car coasts down the straight.
        car.vx *= Math.exp(-0.8 * dt);
        car.vy *= Math.exp(-0.8 * dt);
        car.x += car.vx * dt;
        car.y += car.vy * dt;
        continue;
      }
      const input = inputs[i] ?? autopilot(track, car, random);
      car.steer = input.steer;
      car.throttle = input.throttle;
      car.brake = input.brake;
      stepCar(car, input, dt);
    }
    collideCars();
    // Positions from (valid laps, distance along the track).
    const order = [...state.cars].sort((a, b) => (b.lapsDone - a.lapsDone) || (b.progress - a.progress));
    order.forEach((car, i) => {
      car.pos = i + 1;
    });
    // Age particles and tire marks.
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life >= p.max) state.particles.splice(i, 1);
    }
    for (let i = state.tireMarks.length - 1; i >= 0; i -= 1) {
      state.tireMarks[i].life += dt;
      if (state.tireMarks[i].life > 22) state.tireMarks.splice(i, 1);
    }
  }

  /** The autopilot input for a car (used by the shot staging and the AI). */
  function drive(car) {
    return autopilot(track, car, random);
  }

  /** Speed in km/h for the speedometer. */
  function kmh(car) {
    return Math.round(Math.abs(car.speed) * KMH);
  }

  /** Format seconds as M:SS.cc */
  function fmtTime(t) {
    if (!t || t <= 0) return '--:--.--';
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
  }

  placeOnGrid();
  return { state, reset, step, drive, kmh, fmtTime };
}
