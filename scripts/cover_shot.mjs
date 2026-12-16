#!/usr/bin/env node
// Стоп-кадри з гри для обкладинок CrazyGames: headless Chrome, віртуальний час, без HUD, своя камера, розставлена сцена.
// Потрібен запущений dev-сервер. --cam "ox,oy,oz,tx,ty,tz": камера й ціль відносно загону. --js — сцена (scripts/cover_scene.js).
// Кадри, з яких зібрано art/covers (2026-12-14):
//  1920x1080: --w 1920 --h 1080 --scale 2 --stage 4 --units 14 --secs 6.1 --setupAt 4 --from 4.8 --every 0.2 --cam "4.6,3.7,7.9,3.25,1.2,-0.9" --dirs "W,_,_,_,_" --dirT 3.2 --js scripts/cover_scene.js --gun rifle --ang 2.0 --spread 0.72 --d0 4.6
//  800x1200:  --w 1080 --h 1620 --scale 2 --stage 4 --units 12 --secs 5.3 --setupAt 4 --from 4.8 --every 0.4 --cam "0.5,12.5,12.5,0,0,-2.6" --dirs "W,_,_,_,_" --dirT 3.2 --js scripts/cover_scene.js --gun rifle --ang 3.1416 --spread 0.85 --d0 4.8
//  800x800:   --w 1200 --h 1200 --scale 2 --stage 4 --units 14 --secs 5.3 --setupAt 4 --from 4.8 --every 0.4 --cam "4.9,4.3,8.8,3.1,1.3,-0.9" --dirs "W,_,_,_,_" --dirT 3.2 --js scripts/cover_scene.js --gun rifle --ang 2.0 --spread 0.72 --d0 4.6
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({ options: {
  w: { type: 'string', default: '1920' }, h: { type: 'string', default: '1080' }, scale: { type: 'string', default: '1' },
  stage: { type: 'string', default: '5' }, units: { type: 'string', default: '14' }, secs: { type: 'string', default: '22' },
  from: { type: 'string', default: '8' }, every: { type: 'string', default: '1' }, wave: { type: 'string', default: '6' },
  cam: { type: 'string', default: '' }, dirs: { type: 'string', default: 'W,WD,D,SD,S,SA,A,WA' }, dirT: { type: 'string', default: '1.2' },
  port: { type: 'string', default: '9334' }, url: { type: 'string', default: 'http://localhost:5180/' }, out: { type: 'string' }, seed: { type: 'string', default: '1' },
  chrome: { type: 'string', default: 'C:/Program Files/Google/Chrome/Application/chrome.exe' },
  js: { type: 'string' }, gun: { type: 'string' }, ang: { type: 'string' }, spread: { type: 'string' }, d0: { type: 'string' }, setupAt: { type: 'string', default: '0' },
} });
const W = +a.w, H = +a.h, FPS = 30, STEP = 1000 / FPS;
mkdirSync(a.out, { recursive: true });
const SAVE = { coins: 5000, stage: +a.stage, muted: true, runs: 20, upg: { gun: 22, fire: 15, squad: 12, coin: 10 }, bestCombo: 50, time: 3000 };
const cam = a.cam ? a.cam.split(',').map(Number) : null; // ox,oy,oz (від цілі), tx,ty,tz (зсув цілі)
const INIT = `(() => {
  localStorage.setItem('blaster-squad-v4', ${JSON.stringify(JSON.stringify(SAVE))});
  // детермінований Math.random
  let s = ${+a.seed} * 2654435761 >>> 0;
  Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const oNow = performance.now.bind(performance), oRaf = window.requestAnimationFrame.bind(window);
  let rec = false, base = 0, q = [];
  performance.now = () => (rec ? base : oNow());
  window.requestAnimationFrame = (cb) => { if (rec) { q.push(cb); return 0; } return oRaf((t) => (rec ? q.push(cb) : cb(t))); };
  window.__recStart = () => { base = oNow(); rec = true; };
  window.__adv = (ms) => { base += ms; const c = q; q = []; for (const cb of c) cb(base); };
  window.__cam = ${JSON.stringify(cam)};
  const dt = new EventTarget();
  dt.addEventListener('observe', (e) => {
    const r = e.detail;
    if (!r || !r.isWebGLRenderer || r.__wrapped) return;
    r.__wrapped = true;
    const render = r.render.bind(r);
    r.render = (scene, camera) => {
      if (camera.isPerspectiveCamera && !camera.__patched) {
        camera.__patched = true;
        const look = camera.lookAt.bind(camera);
        camera.lookAt = (x, y, z) => {
          // View 2.0 передає Vector3
          if (x && x.isVector3) { z = x.z; y = x.y; x = x.x; }
          const c = window.__cam;
          if (!c || typeof x !== 'number' || window.ui?.state?.() !== 'play') return look(x, y, z);
          camera.position.set(x + c[0], c[1], z + c[2]);
          look(x + c[3], c[4], z + c[5]);
        };
      }
      render(scene, camera);
    };
  });
  window.__THREE_DEVTOOLS__ = dt;
})();`;

const port = +a.port;
const prof = join(tmpdir(), 'bs-shot-' + Date.now());
const chrome = spawn(a.chrome, ['--headless=new', '--lang=en-US', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`,
  '--hide-scrollbars', '--mute-audio', '--no-first-run', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 150; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); const p = l.find((t) => t.type === 'page'); if (p) return p.webSocketDebuggerUrl; } catch {}
    await sleep(200);
  }
  throw new Error('Chrome не відповідає');
}
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value; };
const key = (type, code, k) => send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0 });
try {
  ws = new WebSocket(await connect());
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } });
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: +a.scale, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: INIT });
  await send('Page.navigate', { url: `${a.url}?noanalytics&lang=en&units=${a.units}` });
  for (let i = 0; i < 100; i++) { await sleep(300); try { if ((await ev(`typeof ui === 'object' && ui.state()`)) === 'home') break; } catch {} }
  await sleep(1500);
  await ev(`__recStart(); ui.start(); 0`);
  await ev(`__adv(16); game().waveT = ${+a.wave}; 0`);
  if (a.js) await ev(readFileSync(a.js, "utf8") + `; window.__gun = ${JSON.stringify(a.gun ?? "minigun")}; window.__ang = ${+(a.ang ?? 1.5708)}; window.__spread = ${+(a.spread ?? 1.1)}; window.__d0 = ${+(a.d0 ?? 4.6)}; 0`);
  const setupF = Math.round(+a.setupAt * FPS);
  const DIRS = a.dirs.split(',').map((d) => [...d].map((c) => 'Key' + c));
  const K = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd' };
  let held = [], n = 0;
  const total = Math.round(+a.secs * FPS), from = Math.round(+a.from * FPS), every = Math.max(1, Math.round(+a.every * FPS));
  for (let f = 0; f < total; f++) {
    const st = await ev(`ui.state()`);
    if (st === 'result' || st === 'home') { console.log('кінець', f, st); break; }
    if (st === 'levelup') { await key('keyDown', 'Digit1', '1'); await key('keyUp', 'Digit1', '1'); }
    const want = DIRS[Math.floor(f / (FPS * +a.dirT)) % DIRS.length].filter((c) => c !== 'Key_');
    for (const c of held) if (!want.includes(c)) await key('keyUp', c, K[c]);
    for (const c of want) if (!held.includes(c)) await key('keyDown', c, K[c]);
    held = want;
    if (a.js && f === setupF) console.log('setup', await ev(`__setup()`));
    if (a.js && f >= setupF) await ev(`window.__each && __each(); 0`);
    await ev(`__adv(${STEP}); 0`);
    if (f >= from && (f - from) % every === 0) {
      await ev(`for (const el of document.querySelectorAll('#app > *:not(canvas), body > *:not(#app)')) el.style.visibility='hidden'; 0`);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await ev(`for (const el of document.querySelectorAll('#app > *:not(canvas), body > *:not(#app)')) el.style.visibility=''; 0`);
      const name = `s${String(n++).padStart(2, '0')}_t${(f / FPS).toFixed(1)}.png`;
      writeFileSync(join(a.out, name), Buffer.from(shot.data, 'base64'));
      const info = await ev(`(() => { const g = game(); return [g.units.length, g.enemies.length]; })()`);
      console.log(name, st, 'units/enemies', info.join('/'));
    }
  }
} finally { ws?.close(); chrome.kill(); await sleep(500); try { rmSync(prof, { recursive: true, force: true }); } catch {} }
