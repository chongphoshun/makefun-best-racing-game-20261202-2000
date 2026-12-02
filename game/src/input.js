// Keyboard + mouse input: arrows/WASD drive, Space brakes, P pauses,
// Enter/click confirms, R restarts. The game reads a snapshot each
// step, so a held key is a held pedal.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;

const DRIVE_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space',
]);

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;

  function onKeyDown(event) {
    if (DRIVE_KEYS.has(event.code)) event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    // Space is the brake, not a confirm: holding it at the start must not
    // also reverse the car (brake at a standstill reverses). Enter or a click
    // confirms; Space only ever brakes.
    if (event.code === 'Enter') actions |= ACTION_CONFIRM;
    if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
    if (event.code === 'KeyR') actions |= ACTION_RESTART;
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function onPointerDown() {
    actions |= ACTION_CONFIRM;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);

  /** Current driving input: throttle 0..1, brake true/false, steer -1..1. */
  function drive() {
    const up = held.has('ArrowUp') || held.has('KeyW');
    const down = held.has('ArrowDown') || held.has('KeyS');
    const left = held.has('ArrowLeft') || held.has('KeyA');
    const right = held.has('ArrowRight') || held.has('KeyD');
    return {
      throttle: up ? 1 : 0,
      brake: down || held.has('Space'),
      steer: (left ? -1 : 0) + (right ? 1 : 0),
    };
  }

  /** Actions pressed since the last call (confirm / pause / restart). */
  function takeActions() {
    const taken = actions;
    actions = 0;
    return taken;
  }

  return { drive, takeActions };
}
