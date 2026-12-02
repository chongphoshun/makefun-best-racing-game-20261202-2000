// Headless playtest: drives the real game in Chrome over CDP and asserts the
// mechanics — the race starts, the car accelerates and steers, laps count
// only after the checkpoints, boost pads fire, the grass slows the car, the
// race ends after 3 laps and restarts, the HUD names the right corner at the
// T1 and T6 apexes, the 4 shot scenes stage cleanly — with no console errors
// and no off-origin requests.
// Usage: node playtest.mjs
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CORNERS } from './game/src/config.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME || '/home/hatch/workspace/x-session/chrome-extracted/opt/google/chrome/chrome';
const PORT = 9224;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail !== undefined ? '  (' + detail + ')' : ''));
  if (!ok) failures++;
}

async function waitServer(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok) return; } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('server did not come up');
}

async function main() {
  const server = spawn(process.execPath, ['serve.ts', '--port', '8080'], { cwd: HERE, stdio: 'ignore' });
  try {
    await waitServer('http://127.0.0.1:8080/index.html');
    const chrome = spawn(CHROME, [
      '--headless=new', '--disable-gpu', '--no-sandbox',
      '--remote-debugging-port=' + PORT,
      '--window-size=1280,480',
      '--user-data-dir=/tmp/gpx-chrome-playtest',
      'about:blank',
    ], { stdio: 'ignore' });
    try {
      let up = false;
      for (let i = 0; i < 40; i++) {
        try { const r = await fetch('http://127.0.0.1:' + PORT + '/json/version'); if (r.ok) { up = true; break; } } catch { /* wait */ }
        await sleep(250);
      }
      if (!up) throw new Error('chrome DevTools did not come up');

      const put = await fetch('http://127.0.0.1:' + PORT + '/json/new', { method: 'PUT' });
      const target = await put.json();
      const ws = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
      let id = 0;
      const pending = new Map();
      const errors = [];
      const requests = [];
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
        if (msg.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(msg.params.exceptionDetails).slice(0, 300));
        if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(JSON.stringify(msg.params.args).slice(0, 300));
        if (msg.method === 'Network.requestWillBeSent') requests.push(msg.params.request.url);
      };
      const send = (method, params = {}) => new Promise((resolve) => {
        const mid = ++id;
        pending.set(mid, resolve);
        ws.send(JSON.stringify({ id: mid, method, params }));
      });
      const evalJs = async (expr) => {
        const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
        if (r.result && r.result.exceptionDetails) return { error: JSON.stringify(r.result.exceptionDetails).slice(0, 300) };
        return r.result && r.result.result ? r.result.result.value : undefined;
      };
      const key = async (type, keyName, code, vk) => {
        await send('Input.dispatchKeyEvent', { type, key: keyName, code, windowsVirtualKeyCode: vk });
      };

      await send('Page.enable');
      await send('Runtime.enable');
      await send('Network.enable');
      await send('Page.navigate', { url: 'http://127.0.0.1:8080/index.html?seed=1' });
      await sleep(1500);

      check('page loads, __GPX hook present', (await evalJs('!!window.__GPX')) === true);
      check('title screen shown', (await evalJs('window.__GPX.mode')) === 'title');
      check('4 cars on the grid', (await evalJs('window.__GPX.world.state.cars.length')) === 4);
      check('drivers named', (await evalJs('window.__GPX.world.state.cars.map(c=>c.name).join(",")')) === 'EMBER,SABLE,ONYX,KESTREL');

      // Enter starts the countdown, then the race.
      await key('keyDown', 'Enter', 'Enter', 13);
      await key('keyUp', 'Enter', 'Enter', 13);
      await sleep(500);
      check('Enter starts the countdown', (await evalJs('window.__GPX.mode')) === 'countdown');
      await sleep(2500);
      check('countdown ends in play', (await evalJs('window.__GPX.mode')) === 'play');

      // Hold Up: the car accelerates.
      await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
      await sleep(2500);
      const speed = await evalJs('window.__GPX.world.state.cars[0].speed');
      check('holding Up accelerates the car', speed > 200, 'speed=' + Math.round(speed || 0));
      const kmh = await evalJs('window.__GPX.world.kmh(window.__GPX.world.state.cars[0])');
      check('speedometer reads km/h', kmh > 90, 'kmh=' + kmh);
      // Steer left: the heading changes.
      const a0 = await evalJs('window.__GPX.world.state.cars[0].angle');
      await key('keyDown', 'ArrowLeft', 'ArrowLeft', 37);
      await sleep(900);
      await key('keyUp', 'ArrowLeft', 'ArrowLeft', 37);
      const a1 = await evalJs('window.__GPX.world.state.cars[0].angle');
      check('steering turns the car', Math.abs(a1 - a0) > 0.15, 'dAngle=' + (a1 - a0).toFixed(2));
      await key('keyUp', 'ArrowUp', 'ArrowUp', 38);

      // AI cars move on their own.
      const ai0 = await evalJs('JSON.stringify(window.__GPX.world.state.cars.slice(1).map(c=>[Math.round(c.x),Math.round(c.y)]))');
      await sleep(2000);
      const ai1 = await evalJs('JSON.stringify(window.__GPX.world.state.cars.slice(1).map(c=>[Math.round(c.x),Math.round(c.y)]))');
      check('AI rivals drive the circuit', ai0 !== ai1, ai0 + ' -> ' + ai1);

      // Braking: the autopilot brakes for the tightened T1 hairpin and the
      // T6 sweep. Teleport an AI car (autopilot-driven) to just before each
      // hairpin at speed and watch the brake flag + the speed fall to the
      // corner's target speed (~320 u/s), instead of holding 500 flat-out.
      const brakeAt = async (fraction, label) => {
        await evalJs(`(() => { const W = window.__GPX.world, T = window.__GPX.track; const c = W.state.cars[1]; const at = T.at(${fraction}); c.x = at.x; c.y = at.y; c.angle = at.heading; c.vx = Math.cos(at.heading) * 500; c.vy = Math.sin(at.heading) * 500; c.speed = 500; c.lastIndex = at.index; c.progress = Math.floor(${fraction} * T.samples); })()`);
        let sawBrake = false;
        let minSpeed = 500;
        for (let i = 0; i < 25; i += 1) {
          await sleep(100);
          if ((await evalJs('window.__GPX.world.state.cars[1].brake')) === true) sawBrake = true;
          const s = await evalJs('window.__GPX.world.state.cars[1].speed');
          if (s < minSpeed) minSpeed = s;
        }
        check('autopilot brakes for the ' + label, sawBrake && minSpeed < 400, 'minSpeed=' + Math.round(minSpeed) + ' sawBrake=' + sawBrake);
      };
      await brakeAt(0.32, 'T1 hairpin');
      await brakeAt(0.84, 'T6 sweep');

      // HUD corner names: the v3 CORNERS table is apex-based, so the HUD
      // names the corner the car is actually in. Run the exact lookup the
      // renderer uses — track.nearest(player).index into track.cornerName —
      // with the real table imported from config.js, at the T1 apex
      // (fraction 0.36, measured targetSpeed dip 319) and the T6 apex
      // (fraction 0.88, measured dip 321). In v2 both read wrong: 0.36 read
      // T2 and 0.88 read STRAIGHT. Verified live in v3: 0.36 ->
      // 'T1 — EMBERLINE HAIRPIN', 0.88 -> 'T6 — CINDER SWEEP'.
      const cornerAt = async (fraction, label) => {
        const name = await evalJs('(() => { const W = window.__GPX.world, T = window.__GPX.track; const c = W.state.cars[0]; const at = T.at(' + fraction + '); c.x = at.x; c.y = at.y; c.lastIndex = at.index; return T.cornerName(T.nearest(c.x, c.y).index, ' + JSON.stringify(CORNERS) + '); })()');
        check('HUD corner name at the ' + label + ' apex', typeof name === 'string' && name.indexOf(label) !== -1, 'fraction=' + fraction + ' name=' + name);
      };
      await cornerAt(0.36, 'T1');
      await cornerAt(0.88, 'T6');

      // Boost pad: park the player on pad 1 and watch it fire.
      await evalJs(`(() => { const W = window.__GPX.world, T = window.__GPX.track; const pad = T.boostPads[0]; const c = W.state.cars[0]; c.x = pad.x; c.y = pad.y; c.vx = Math.cos(pad.heading) * 300; c.vy = Math.sin(pad.heading) * 300; c.angle = pad.heading; c.boosting = 0; })()`);
      await sleep(400);
      check('boost pad fires', (await evalJs('window.__GPX.world.state.cars[0].boosting')) > 0);

      // Grass slows the car: same throttle, off-track speed falls.
      const onTrackSpeed = await evalJs(`(() => { const W = window.__GPX.world, T = window.__GPX.track; const c = W.state.cars[0]; const at = T.at(0.5); c.x = at.x; c.y = at.y; c.angle = at.heading; c.vx = Math.cos(at.heading) * 300; c.vy = Math.sin(at.heading) * 300; return Math.round(c.speed); })()`);
      await evalJs(`(() => { const W = window.__GPX.world; const c = W.state.cars[0]; c.x = 1400; c.y = 850; c.vx = 300; c.vy = 0; })()`);
      await sleep(1500);
      const grassSpeed = await evalJs('Math.round(window.__GPX.world.state.cars[0].speed)');
      check('grass drag slows the car', grassSpeed < onTrackSpeed, 'on-track=' + onTrackSpeed + ' grass=' + grassSpeed);

      // Lap counting: checkpoints passed + line crossed = lap 2.
      await evalJs(`(() => { const W = window.__GPX.world, T = window.__GPX.track; const c = W.state.cars[0]; const at = T.at(0.995); c.x = at.x; c.y = at.y; c.angle = at.heading; c.vx = Math.cos(at.heading) * 400; c.vy = Math.sin(at.heading) * 400; c.lastIndex = at.index; c.progress = Math.floor(0.995 * T.samples); c.nextCheckpoint = 3; c.lapsDone = 0; c.lap = 1; W.state.racing = true; })()`);
      await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
      await sleep(1500);
      check('crossing the line with all checkpoints counts the lap', (await evalJs('window.__GPX.world.state.cars[0].lapsDone')) === 1, 'lapsDone=' + (await evalJs('window.__GPX.world.state.cars[0].lapsDone')));
      await key('keyUp', 'ArrowUp', 'ArrowUp', 38);

      // Cutting does NOT count: teleport past the line with checkpoints missed.
      await evalJs(`(() => { const W = window.__GPX.world, T = window.__GPX.track; const c = W.state.cars[0]; const at = T.at(0.995); c.x = at.x; c.y = at.y; c.angle = at.heading; c.vx = Math.cos(at.heading) * 400; c.vy = Math.sin(at.heading) * 400; c.lastIndex = at.index; c.progress = Math.floor(0.995 * T.samples) + T.samples; c.nextCheckpoint = 0; c.lapsDone = 1; c.lap = 2; })()`);
      await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
      await sleep(1500);
      check('cutting the circuit does not count the lap', (await evalJs('window.__GPX.world.state.cars[0].lapsDone')) === 1, 'lapsDone=' + (await evalJs('window.__GPX.world.state.cars[0].lapsDone')));
      await key('keyUp', 'ArrowUp', 'ArrowUp', 38);

      // Finish: lap 3, all checkpoints, cross the line -> results.
      await evalJs(`(() => { const W = window.__GPX.world, T = window.__GPX.track; const c = W.state.cars[0]; const at = T.at(0.995); c.x = at.x; c.y = at.y; c.angle = at.heading; c.vx = Math.cos(at.heading) * 400; c.vy = Math.sin(at.heading) * 400; c.lastIndex = at.index; c.progress = 2 * T.samples + Math.floor(0.995 * T.samples); c.nextCheckpoint = 3; c.lapsDone = 2; c.lap = 3; })()`);
      await key('keyDown', 'ArrowUp', 'ArrowUp', 38);
      await sleep(1500);
      check('3rd lap finishes the race', (await evalJs('window.__GPX.mode')) === 'over', 'mode=' + (await evalJs('window.__GPX.mode')));
      check('results carry position + total + best lap', (await evalJs('(() => { const c = window.__GPX.world.state.cars[0]; return c.finished && c.totalTime > 0 && c.bestLap > 0; })()')) === true);
      await key('keyUp', 'ArrowUp', 'ArrowUp', 38);

      // R restarts.
      await key('keyDown', 'r', 'KeyR', 82);
      await key('keyUp', 'r', 'KeyR', 82);
      await sleep(400);
      check('R restarts after the finish', (await evalJs('window.__GPX.mode')) === 'countdown');

      // The 4 shot scenes stage cleanly.
      for (const n of [1, 2, 3, 4]) {
        await send('Page.navigate', { url: 'http://127.0.0.1:8080/index.html?shot=' + n + '&seed=1' });
        let ready = false;
        for (let i = 0; i < 25; i++) {
          await sleep(200);
          if ((await evalJs('!!window.__shotReady')) === true) { ready = true; break; }
        }
        check('shot ' + n + ' stages and paints', ready);
      }

      check('no console errors / exceptions', errors.length === 0, errors.join(' | ').slice(0, 200));
      const external = requests.filter((u) => !u.startsWith('http://127.0.0.1:8080/') && !u.startsWith('data:'));
      check('no off-origin network requests', external.length === 0, external.join(', ').slice(0, 200) || 'all local');
      ws.close();
    } finally {
      chrome.kill('SIGKILL');
    }
  } finally {
    server.kill('SIGKILL');
  }
  console.log(failures === 0 ? 'PLAYTEST: ALL PASS' : 'PLAYTEST: ' + failures + ' FAILURES');
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
