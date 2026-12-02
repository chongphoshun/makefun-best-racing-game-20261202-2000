// The screenshot scenes behind ?shot=1|2|3|4. Each one stages a real race
// state — cars on the track, a lap and a position that could really happen —
// then plays the real physics forward for a fixed number of steps with the
// racing-line autopilot, so the frame is what a short race really looks like
// and the same seed always gives the same frame. The finish line is in every
// shot on purpose: the grid sits on it, the last corner feeds it, the boost
// pad fires just before it, and the last shot crosses it.
//
// Staged times are the game's own numbers: an autopilot-driven lap of the
// EMBERLINE CIRCUIT takes about 11.4 s (standing-start lap 1 about 12.2 s),
// so a lap-2 scene sits near 19 s total and the finish near 35 s.
import { STEP } from './config.js';

const BEST_LAP = 11.35;

/** Put a car at a lap fraction with a speed, as if it had raced there. */
function placeCarAt(track, car, fraction, lap, speed, lapElapsed, totalElapsed, lateral = 0) {
  const at = track.at(fraction);
  const nx = -Math.sin(at.heading);
  const ny = Math.cos(at.heading);
  car.x = at.x + nx * lateral;
  car.y = at.y + ny * lateral;
  car.angle = at.heading;
  car.vx = Math.cos(at.heading) * speed;
  car.vy = Math.sin(at.heading) * speed;
  car.speed = speed;
  car.lapsDone = lap - 1;
  car.lap = lap;
  car.progress = (lap - 1) * track.samples + Math.floor(fraction * track.samples);
  car.lastIndex = at.index;
  car.nextCheckpoint = fraction >= 0.75 ? 3 : fraction >= 0.5 ? 2 : fraction >= 0.25 ? 1 : 0;
  car.lapStart = totalElapsed - lapElapsed;
  car.bestLap = BEST_LAP;
  car.lapTime = 0;
  car.finished = false;
  car.boosting = 0;
}

/** Play the world forward `seconds` with the autopilot driving every car. */
function playForward(world, seconds, playerOverride) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const inputs = world.state.cars.map((car) => world.drive(car));
    if (playerOverride) {
      const over = playerOverride(i, world.state.cars[0]);
      if (over) inputs[0] = over;
    }
    world.step(STEP, inputs);
  }
}

/** The running lap time of the player right now (the HUD's LAP figure). */
function runningLap(world) {
  const you = world.state.cars[0];
  return world.fmtTime(world.state.raceTime - you.lapStart);
}

/** Stage scene `name` and return the screen + HUD strings to draw over it. */
export function stageShot(name, world, track) {
  const fmt = world.fmtTime;
  if (name === '2') {
    // Lap 2, the last corner: the player slides through the CINDER SWEEP with
    // the finish straight — and the checkered line — opening up ahead.
    world.reset();
    world.state.racing = true;
    world.state.raceTime = 19.4;
    const cars = world.state.cars;
    placeCarAt(track, cars[0], 0.875, 2, 380, 7.2, 19.4);
    placeCarAt(track, cars[1], 0.855, 2, 375, 6.9, 19.4);
    placeCarAt(track, cars[2], 0.895, 2, 385, 7.5, 19.4);
    placeCarAt(track, cars[3], 0.845, 2, 365, 7.8, 19.4);
    cars[0].pos = 2;
    // Hard steering into the corner for the first stretch: real drift, real marks.
    playForward(world, 0.8, (i) => (i < 28 ? { throttle: 1, brake: false, steer: -1 } : null));
    const you = world.state.cars[0];
    return { screen: 'play', lapTime: runningLap(world), bestLap: fmt(you.bestLap), totalTime: fmt(world.state.raceTime) };
  }
  if (name === '3') {
    // Lap 2, the main straight: the player has just swept past KESTREL on the
    // boost pad, the finish line ahead in the frame, still on boost.
    world.reset();
    world.state.racing = true;
    world.state.raceTime = 23.1;
    const cars = world.state.cars;
    placeCarAt(track, cars[0], 0.935, 2, 460, 10.9, 23.1, -20);
    placeCarAt(track, cars[1], 0.96, 2, 450, 10.1, 23.1);
    placeCarAt(track, cars[2], 0.9, 2, 445, 11.2, 23.1);
    placeCarAt(track, cars[3], 0.925, 2, 440, 10.4, 23.1, 20);
    cars[0].pos = 2;
    // Flat out on the boost: the player holds full throttle and does not
    // brake for the final turn in this short burst — the autopilot's line,
    // the boost's push, no lift.
    playForward(world, 0.3, (i, car) => {
      const d = world.drive(car);
      return { throttle: 1, brake: false, steer: d.steer };
    });
    const you = world.state.cars[0];
    return { screen: 'play', lapTime: runningLap(world), bestLap: fmt(you.bestLap), totalTime: fmt(world.state.raceTime) };
  }
  if (name === '4') {
    // Lap 3, the finish: the player crosses the line first and the results
    // strip shows the position, the total time and the best lap.
    world.reset();
    world.state.racing = true;
    world.state.raceTime = 34.9;
    const cars = world.state.cars;
    placeCarAt(track, cars[0], 0.982, 3, 505, 11.35, 34.9);
    placeCarAt(track, cars[1], 0.965, 3, 470, 11.9, 34.9);
    placeCarAt(track, cars[2], 0.958, 3, 478, 12.1, 34.9);
    placeCarAt(track, cars[3], 0.972, 3, 460, 12.3, 34.9);
    cars[0].pos = 1;
    let done = false;
    for (let i = 0; i < Math.round(9 / STEP) && !done; i += 1) {
      const inputs = world.state.cars.map((car) => world.drive(car));
      world.step(STEP, inputs);
      if (world.state.cars[0].finished) done = true;
    }
    if (!done) {
      // The line was missed (should not happen): force the result honestly.
      const you = world.state.cars[0];
      you.finished = true;
      you.finishTime = world.state.raceTime;
      you.totalTime = world.state.raceTime;
      world.state.over = true;
    }
    // Ease the car down to a coasting roll at the line so the camera centres
    // on the finish (and the speedometer still reads a real rolling speed).
    const you = world.state.cars[0];
    const coast = 120;
    you.vx = Math.cos(you.angle) * coast;
    you.vy = Math.sin(you.angle) * coast;
    you.speed = coast;
    return {
      screen: 'play',
      lapTime: fmt(you.lapTime),
      bestLap: fmt(you.bestLap),
      totalTime: fmt(world.state.raceTime),
      results: { pos: you.pos, name: you.name, total: fmt(you.totalTime || world.state.raceTime), best: fmt(you.bestLap) },
    };
  }
  // Shot 1 (and any other name): the grid, lights out — lap 1, all four cars
  // pulling away from the start straight with the finish line right behind them.
  world.reset();
  world.state.racing = true;
  world.state.raceTime = 0;
  playForward(world, 0.4);
  const you = world.state.cars[0];
  return { screen: 'play', lapTime: runningLap(world), bestLap: fmt(you.bestLap), totalTime: fmt(world.state.raceTime) };
}
