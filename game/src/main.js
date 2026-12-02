// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps, and the renderer paints what is there. The game moves
// between four screens: title, countdown, play, paused and results.
//
// ?seed=N fixes the random stream. ?shot=1|2|3|4 (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createTrack } from './track.js';
import { createWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const COUNTDOWN = 2.4;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const track = createTrack();
const world = createWorld(track, seed);
const renderer = createRenderer(canvas, track, seed);

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

// The headless hook the playtest drives: the live state, nothing more.
window.__GPX = { world, track, seed };

function uiFor(you) {
  return {
    lapTime: world.fmtTime(you.lapTime || world.state.raceTime - you.lapStart),
    bestLap: world.fmtTime(you.bestLap || readBest()),
    totalTime: world.fmtTime(world.state.raceTime),
    banner: null,
    subBanner: null,
    results: null,
  };
}

function runShot(name) {
  const scene = stageShot(name, world, track);
  const you = world.state.cars[0];
  const ui = {
    lapTime: scene.lapTime,
    bestLap: scene.bestLap,
    totalTime: scene.totalTime,
    banner: null,
    subBanner: null,
    results: scene.results ?? null,
  };
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, ui);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = 'title';
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let countdown = 0;
  let results = null;

  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    world.reset();
    world.state.racing = false;
    screen = 'countdown';
    countdown = COUNTDOWN;
    results = null;
    announce('Lights out in 3, 2, 1 — go!');
  }

  function finishRace() {
    screen = 'over';
    const you = world.state.cars[0];
    if (you.bestLap > 0 && (best === 0 || you.bestLap < best)) {
      best = you.bestLap;
      saveBest(best);
    }
    results = {
      pos: you.pos,
      name: you.name,
      total: world.fmtTime(you.totalTime),
      best: world.fmtTime(you.bestLap),
    };
    announce(`Finished P${you.pos}. Total ${results.total}. Best lap ${results.best}. Press R to race again.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    window.__GPX.mode = screen;
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    if (actions & ACTION_RESTART && (screen === 'play' || screen === 'over' || screen === 'paused' || screen === 'countdown')) {
      startRace();
    } else if (actions & ACTION_CONFIRM && screen === 'title') {
      startRace();
    } else if (actions & ACTION_CONFIRM && screen === 'over') {
      startRace();
    } else if (actions & ACTION_PAUSE && screen === 'play') {
      screen = 'paused';
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === 'paused') {
      screen = 'play';
      announce('Racing.');
    }

    if (screen === 'countdown') {
      countdown -= accumulator;
      accumulator = 0;
      const you = world.state.cars[0];
      const ui = uiFor(you);
      ui.banner = countdown > 1.6 ? '3' : countdown > 0.8 ? '2' : countdown > 0 ? '1' : 'GO!';
      if (countdown <= 0) {
        screen = 'play';
        world.state.racing = true;
        announce('Go! Lap 1 of 3.');
      }
      renderer.draw(world.state, 'play', ui);
      return;
    }

    if (screen === 'play') {
      const drive = input.drive();
      const inputs = world.state.cars.map((car) => (car.key === 'you' ? drive : world.drive(car)));
      while (accumulator >= STEP) {
        world.step(STEP, inputs);
        accumulator -= STEP;
        if (world.state.over) {
          finishRace();
          break;
        }
      }
      const you = world.state.cars[0];
      const ui = uiFor(you);
      if (you.lap === 3 && you.lapsDone === 2 && !you.finished) {
        ui.banner = 'FINAL LAP';
        ui.subBanner = 'One more time around — bring it home';
      }
      renderer.draw(world.state, screen, ui);
    } else if (screen === 'title') {
      const ui = uiFor(world.state.cars[0]);
      renderer.draw(world.state, 'title', ui);
    } else if (screen === 'paused') {
      const ui = uiFor(world.state.cars[0]);
      renderer.draw(world.state, 'paused', ui);
    } else if (screen === 'over') {
      const you = world.state.cars[0];
      const ui = uiFor(you);
      ui.results = results;
      renderer.draw(world.state, 'play', ui);
    }
    accumulator = 0;
  }

  announce('Emberline Grand Prix. Press Enter or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
