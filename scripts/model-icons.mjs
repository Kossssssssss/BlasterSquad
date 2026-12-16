#!/usr/bin/env node
// Іконки ворогів, босів і гармат з моделей гри (tools/icon-render.html) → src/assets/icons/*.webp.
// Потрібен запущений dev-сервер: npm run dev -- --port 5180. Попередні іконки (Runware) — у art/final.
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const PORT = 9336;
const URL = 'http://localhost:5180/tools/icon-render.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const prof = join(tmpdir(), 'bs-icons-' + Date.now());
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--no-first-run', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
let id = 0;
const pending = new Map();
const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
  return r.result.value;
};
try {
  let wsUrl;
  for (let i = 0; i < 150 && !wsUrl; i++) {
    try {
      const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      wsUrl = l.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
    } catch {}
    if (!wsUrl) await sleep(200);
  }
  ws = new WebSocket(wsUrl);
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
  await send('Page.navigate', { url: URL });
  let icons = null;
  for (let i = 0; i < 200 && !icons; i++) {
    await sleep(300);
    try {
      icons = await ev('window.__icons || null');
    } catch {}
  }
  if (!icons) throw new Error('icon-render.html не відповів');
  for (const [name, url] of icons) {
    writeFileSync(`src/assets/icons/${name}.webp`, Buffer.from(url.split(',')[1], 'base64'));
    console.log(name);
  }
  console.log(icons.length, 'іконок');
} finally {
  ws?.close();
  chrome.kill();
  await sleep(500);
  try {
    rmSync(prof, { recursive: true, force: true });
  } catch {}
}
