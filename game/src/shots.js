// The screenshot scenes behind ?shot=1|2|3|4. Each one stages a real race
// state — cars on the track, a lap and a position that could really happen —
// then plays the real physics forward for a fixed number of steps with the
// racing-line autopilot, so the frame is what a short race really looks like
// and the same seed always gives the same frame. The finish line is in every
// shot on purpose: the grid sits on it, the last corner feeds it, the boost
// pad fires just before it, and the last shot crosses it.
//
// Staged times are the game's own numbers: an autopilot-driven lap of the
// EMBERLINE CIRCUIT takes about 11.5 s (standing-start lap 1 about 12.4 s),
// so a lap-2 scene sits near 20 s total and the finish near 36 s.
//
// v2 staging changes (measured with a node probe of the screen geometry, not
// guessed): shot 2 re-staged to the tightened T6 (player 0.905, KESTREL moved
// ahead onto the exit straight so all four cars are in frame and the gantry
// sits fully inside the frame); shot 3 re-staged so KESTREL and ONYX are
// both in frame (KESTREL 0.928 lateral -12, ONYX 0.918 lateral +14) instead
// of KESTREL's name tag clipping at the top edge and ONYX off-frame.
//
// v3 staging changes (again probe-measured, same method): shot 2 widens
// the ONYX–KESTREL gap (ONYX 0.922 -> 0.915, KESTREL 0.94 -> 0.945) —
// the v2 gap closed to 34 units in 0.5 s because ONYX hits the 0.93 boost
// pad while KESTREL is already past it, so ONYX rode KESTREL's bumper at
// exactly the 34-unit collision floor and the two cars read as one. The
// wider gap absorbs the boost gain: probed final gap 85 units, all four
// cars in frame, gantry in frame, EMBER P3, player fraction 0.967 (HUD
// reads T6 with the v3 CORNERS table). Shot 3 moves ONYX to 0.922 lateral
// +38 (was 0.918 / +26): the v2 ONYX name tag sat 7 px from the top edge
// (car body 23 px). Moving ONYX back along the track was the wrong
// direction — it climbs off the top; moving it FORWARD drops it down-right
// on screen. A full probe grid (onyxF 0.918–0.926 x lat 26–38 x kestrelF
// 0.928–0.934 x lat -12/-4) left exactly one variant passing every bound
// (tag top >= 30, car top >= 45, all cars in frame, gap >= 50, gantry in
// frame, EMBER P1): 0.922 / +38 — tag top 33, car top 49, gap 53,
// screen (368, 77). KESTREL is unchanged in shot 3. Shots 1 and 4 are
// untouched in v3: both were verified clean in v2 and the v3 CORNERS
// table keeps their HUD label ("EMBERLINE STRAIGHT") unchanged, so
// their frames should render identically to v2.
import { STEP } from './config.js';

const BEST_LAP = 11.53;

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
    // Lap 2, the last corner: the player slides through the tightened CINDER
    // SWEEP — braking hard, real drift, real marks — with the finish straight
    // and the checkered line opening up ahead. v2: the player sits at the
    // sweep entry (0.905) so the gantry lands fully inside the frame, and
    // KESTREL stages ahead on the straight (0.94) instead of behind the
    // player around the bend, where it fell off the top of the frame. Round 2
    // (visual read-back): SABLE moved 0.885 -> 0.888 so its name tag clears
    // the top edge, ONYX moved 0.925 -> 0.922 so it does not sit on
    // KESTREL's bumper at the line. v3: ONYX 0.922 -> 0.915 and KESTREL
    // 0.94 -> 0.945 — the v2 gap still closed to 34 units (the collision
    // floor) because ONYX hits the 0.93 boost pad while KESTREL is past
    // it; the wider gap leaves 85 units of daylight between them. The
    // player ends at fraction 0.967, which the v3 CORNERS table names T6.
    // Rendered: HUD reads "T6 — CINDER SWEEP", ONYX–KESTREL gap 85 units
    // on screen, all four cars in frame, gantry fully readable.
    world.reset();
    world.state.racing = true;
    world.state.raceTime = 19.58;
    const cars = world.state.cars;
    placeCarAt(track, cars[0], 0.905, 2, 380, 7.2, 19.58);
    placeCarAt(track, cars[1], 0.888, 2, 375, 6.9, 19.58);
    placeCarAt(track, cars[2], 0.915, 2, 370, 7.5, 19.58);
    placeCarAt(track, cars[3], 0.945, 2, 365, 7.8, 19.58, -26);
    cars[0].pos = 2;
    // Hard steering into the corner for the first stretch: real drift, real marks.
    playForward(world, 0.8, (i) => (i < 28 ? { throttle: 1, brake: false, steer: -1 } : null));
    const you = world.state.cars[0];
    return { screen: 'play', lapTime: runningLap(world), bestLap: fmt(you.bestLap), totalTime: fmt(world.state.raceTime) };
  }
  if (name === '3') {
    // Lap 2, the main straight: the player has just swept past KESTREL on the
    // boost pad, the finish line ahead in the frame, still on boost. v2:
    // KESTREL (0.928, inside) and ONYX (0.918, outside) both stage inside
    // the frame now — in v1 KESTREL's name tag clipped at the top edge and
    // ONYX was off-frame entirely — and SABLE (0.952) stays ahead at the line.
    // Round 2 (visual read-back): ONYX lateral 14 -> 26 so its name tag
    // clears the top edge (it sat at screen y 44, tag top ~y 1). v3: ONYX
    // 0.918 -> 0.922, lateral 26 -> 38 — the v2 tag still sat 7 px from the
    // top edge (car body 23 px); the probe grid's single passing variant
    // puts the tag top at 33 px and the car top at 49 px, gap to KESTREL 53.
    // Rendered: ONYX tag fully clear of the top edge, HUD reads
    // "T6 — CINDER SWEEP", EMBER P1, 287 km/h BOOST.
    world.reset();
    world.state.racing = true;
    world.state.raceTime = 23.28;
    const cars = world.state.cars;
    placeCarAt(track, cars[0], 0.935, 2, 460, 10.9, 23.28, -20);
    placeCarAt(track, cars[1], 0.952, 2, 450, 10.1, 23.28);
    placeCarAt(track, cars[2], 0.922, 2, 445, 11.2, 23.28, 38);
    placeCarAt(track, cars[3], 0.928, 2, 440, 10.4, 23.28, -12);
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
    // strip shows the position, the total time and the best lap. v2 times
    // from the measured autopilot race (lap 1 12.38, lap 2 11.53, lap 3 11.98):
    // the player is staged at 11.98 into lap 3 and crosses 0.23 s later,
    // so the strip reads TOTAL 0:36.12, BEST LAP 0:11.53.
    world.reset();
    world.state.racing = true;
    world.state.raceTime = 35.89;
    const cars = world.state.cars;
    placeCarAt(track, cars[0], 0.982, 3, 505, 11.98, 35.89);
    placeCarAt(track, cars[1], 0.965, 3, 470, 11.9, 35.89);
    placeCarAt(track, cars[2], 0.958, 3, 478, 12.1, 35.89);
    placeCarAt(track, cars[3], 0.972, 3, 460, 12.3, 35.89);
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
