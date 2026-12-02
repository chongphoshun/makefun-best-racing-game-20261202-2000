// Screenshot driver: launches headless Chrome, opens the game in its
// deterministic ?shot=N&seed=1 mode at 1280x480, captures one JPEG per shot.
// Usage: node shot.mjs [1 2 3 4]   (default: all four)
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME || '/home/hatch/workspace/x-session/chrome-extracted/opt/google/chrome/chrome';
const PORT = 9223;
const SHOTS = process.argv.slice(2).map(Number).filter((n) => n >= 1 && n <= 4);
const wanted = SHOTS.length ? SHOTS : [1, 2, 3, 4];
const NAMES = { 1: '1-grid-start.jpg', 2: '2-hairpin-drift.jpg', 3: '3-boost-overtake.jpg', 4: '4-finish-results.jpg' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitServer(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok) return; } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('server did not come up: ' + url);
}

async function main() {
  const server = spawn(process.execPath, ['serve.ts', '--port', '8080'], { cwd: HERE, stdio: 'ignore' });
  try {
    await waitServer('http://127.0.0.1:8080/index.html');
    const chrome = spawn(CHROME, [
      '--headless=new', '--disable-gpu', '--no-sandbox',
      '--remote-debugging-port=' + PORT,
      '--window-size=1280,480',
      '--user-data-dir=/tmp/gpx-chrome-profile',
      'about:blank',
    ], { stdio: 'ignore' });
    try {
      let up = false;
      for (let i = 0; i < 40; i++) {
        try {
          const r = await fetch('http://127.0.0.1:' + PORT + '/json/version');
          if (r.ok) { up = true; break; }
        } catch { /* not up yet */ }
        await sleep(250);
      }
      if (!up) throw new Error('chrome DevTools did not come up');

      mkdirSync(join(HERE, 'screenshots'), { recursive: true });
      for (const n of wanted) {
        const url = 'http://127.0.0.1:8080/index.html?shot=' + n + '&seed=1';
        const put = await fetch('http://127.0.0.1:' + PORT + '/json/new', { method: 'PUT' });
        const target = await put.json();
        const ws = new WebSocket(target.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
        let id = 0;
        const pending = new Map();
        const errors = [];
        ws.onmessage = (ev) => {
          const msg = JSON.parse(ev.data);
          if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
          if (msg.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION: ' + JSON.stringify(msg.params.exceptionDetails).slice(0, 400));
          if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push('CONSOLE: ' + JSON.stringify(msg.params.args).slice(0, 300));
        };
        const send = (method, params = {}) => new Promise((resolve) => {
          const mid = ++id;
          pending.set(mid, resolve);
          ws.send(JSON.stringify({ id: mid, method, params }));
        });
        await send('Page.enable');
        await send('Runtime.enable');
        await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 480, deviceScaleFactor: 1, mobile: false });
        await send('Page.navigate', { url });
        // Wait for the staged scene to paint (window.__shotReady).
        let ready = false;
        for (let i = 0; i < 30; i++) {
          await sleep(200);
          const r = await send('Runtime.evaluate', { expression: '!!window.__shotReady', returnByValue: true });
          if (r.result && r.result.result && r.result.result.value === true) { ready = true; break; }
        }
        if (!ready) throw new Error('shot ' + n + ' never became ready');
        await sleep(300);
        const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip: { x: 0, y: 0, width: 1280, height: 480, scale: 1 } });
        if (!shot.result || !shot.result.data) throw new Error('capture failed for shot ' + n + ': ' + JSON.stringify(shot).slice(0, 300));
        const out = join(HERE, 'screenshots', NAMES[n]);
        writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
        console.log(NAMES[n] + '  ' + statSync(out).size + ' bytes' + (errors.length ? '  ERRORS: ' + errors.join(' | ') : ''));
        ws.close();
        try { await fetch('http://127.0.0.1:' + PORT + '/json/close/' + target.id); } catch { /* ignore */ }
      }
    } finally {
      chrome.kill('SIGKILL');
    }
  } finally {
    server.kill('SIGKILL');
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
