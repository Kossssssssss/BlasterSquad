#!/usr/bin/env node
// Запис геймплею для прев'ю-відео CrazyGames: headless Chrome через CDP, віртуальний час, кадр за кадром.
// Потрібен запущений dev-сервер (npm run dev -- --port 5180).
//
// node scripts/record.mjs --w 1280 --h 720 --scale 1.5 --secs 45 --out <тека кадрів>
//                         [--stage 10] [--wave 10]

import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({
  options: {
    w: { type: 'string', default: '1280' },
    h: { type: 'string', default: '720' },
    scale: { type: 'string', default: '1.5' },
    secs: { type: 'string', default: '45' },
    fps: { type: 'string', default: '30' },
    stage: { type: 'string', default: '10' },
    wave: { type: 'string', default: '10' },
    url: { type: 'string', default: 'http://localhost:5180/?noanalytics&lang=en' },
    port: { type: 'string', default: '9333' },
    upg: { type: 'string', default: '22,15,12,10' },
    chrome: { type: 'string', default: 'C:/Program Files/Google/Chrome/Application/chrome.exe' },
    out: { type: 'string' },
  },
});
if (!a.out) throw new Error('Потрібен --out');
const W = +a.w, H = +a.h, FPS = +a.fps, FRAMES = Math.round(+a.secs * FPS), STEP = 1000 / FPS;
mkdirSync(a.out, { recursive: true });

const SAVE = { coins: 5000, stage: +a.stage, muted: true, runs: 20, upg: Object.fromEntries(['gun', 'fire', 'squad', 'coin'].map((k, i) => [k, +a.upg.split(',')[i]])), bestCombo: 50, time: 3000 };
// Віртуальний годинник: після __recStart() час іде лише через __adv(ms)
const CLOCK = `(() => {
  if (location.hostname === 'localhost') localStorage.setItem('blaster-squad-v4', ${JSON.stringify(JSON.stringify(SAVE))});
  const oNow = performance.now.bind(performance), oRaf = window.requestAnimationFrame.bind(window);
  let rec = false, base = 0, q = [];
  performance.now = () => (rec ? base : oNow());
  window.requestAnimationFrame = (cb) => {
    if (rec) { q.push(cb); return 0; }
    return oRaf((t) => (rec ? q.push(cb) : cb(t)));
  };
  window.__recStart = () => { base = oNow(); rec = true; };
  window.__adv = (ms) => { base += ms; const c = q; q = []; for (const cb of c) cb(base); };
})();`;

const port = +a.port;
const prof = join(tmpdir(), 'bs-rec-' + Date.now());
const chrome = spawn(a.chrome, [
  '--headless=new', '--lang=en-US', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`,
  '--hide-scrollbars', '--mute-audio', '--no-first-run', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', ...(process.env.REC_GPU ? ['--use-angle=d3d11', '--enable-gpu'] : []),
  `--window-size=${W},${H}`, 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 150; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* ще стартує */ }
    await sleep(200);
  }
  throw new Error('Chrome не відповідає');
}
const send = (method, params = {}) => new Promise((res, rej) => {
  const i = ++id;
  pending.set(i, { res, rej });
  ws.send(JSON.stringify({ id: i, method, params }));
});
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
  return r.result.value;
};
const key = (type, code, k) => send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0 });

try {
  ws = new WebSocket(await connect());
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      const p = pending.get(d.id);
      pending.delete(d.id);
      d.error ? p.rej(new Error(d.error.message)) : p.res(d.result);
    }
  });
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: +a.scale, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
  await send('Page.navigate', { url: a.url });
  for (let i = 0; i < 100; i++) {
    await sleep(300);
    try { if ((await ev(`typeof ui === 'object' && ui.state()`)) === 'home') break; } catch { /* вантажиться */ }
  }
  await sleep(1500);
  await ev(`__recStart(); ui.start(); 0`);
  await ev(`__adv(16); game().waveT = ${+a.wave}; 0`);

  // Рух: повільне коло з 8 напрямків, напрямок — кожні 0.7 с
  const DIRS = [['KeyW'], ['KeyW', 'KeyD'], ['KeyD'], ['KeyS', 'KeyD'], ['KeyS'], ['KeyS', 'KeyA'], ['KeyA'], ['KeyW', 'KeyA']];
  const K = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd' };
  let held = [];
  let lvlT = 0;
  for (let f = 0; f < FRAMES; f++) {
    const st = await ev(`ui.state()`);
    if (st === 'result' || st === 'home') { console.log('кінець забігу на кадрі', f, st); break; }
    if (st === 'levelup') {
      // Дати глядачу побачити картки ~1.3 с, потім обрати
      if (++lvlT > FPS * 1.3) {
        await key('keyDown', 'Digit1', '1');
        await key('keyUp', 'Digit1', '1');
        lvlT = 0;
      }
    } else lvlT = 0;
    const want = DIRS[Math.floor(f / (FPS * 0.7)) % DIRS.length];
    for (const c of held) if (!want.includes(c)) await key('keyUp', c, K[c]);
    for (const c of want) if (!held.includes(c)) await key('keyDown', c, K[c]);
    held = want;
    await ev(`__adv(${STEP}); 0`);
    const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
    writeFileSync(join(a.out, `f${String(f).padStart(5, '0')}.jpg`), Buffer.from(shot.data, 'base64'));
    if (f % 60 === 0) console.log('кадр', f, st, await ev(`game().phase`));
  }
} finally {
  ws?.close();
  chrome.kill();
  await sleep(500);
  try { rmSync(prof, { recursive: true, force: true }); } catch { /* профіль ще зайнятий */ }
}
