#!/usr/bin/env node
// Домалювати картинку вниз (outpaint) через Runware FLUX Fill: верх лишається як є.
// node scripts/outpaint.mjs --in art/raw/x.png [--top 0] --bottom 320 --prompt "..." [--seed 1] --out art/raw/y.png
// Розміри --in + відступ мають бути кратні 64. Ключ — як у gen.mjs (RUNWARE_API_KEY або ../image-mcp/runware_key.txt).

import { readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';

const ROOT = resolve(import.meta.dirname, '..');
const { values: a } = parseArgs({
  options: {
    in: { type: 'string' },
    bottom: { type: 'string', default: '320' },
    top: { type: 'string', default: '0' },
    width: { type: 'string' },
    height: { type: 'string' },
    prompt: { type: 'string' },
    seed: { type: 'string' },
    model: { type: 'string', default: 'runware:102@1' },
    out: { type: 'string' },
  },
});
if (!a.in || !a.out || !a.prompt || !a.width || !a.height) throw new Error('Потрібні --in --width --height (вхідної) --prompt --out');

let key = process.env.RUNWARE_API_KEY?.trim();
const kf = join(ROOT, '..', 'image-mcp', 'runware_key.txt');
if (!key && existsSync(kf)) key = readFileSync(kf, 'utf8').trim();
if (!key) throw new Error('Немає ключа Runware');

const W = +a.width, H = +a.height, B = +a.bottom, T = +a.top;
const task = {
  taskType: 'imageInference',
  taskUUID: randomUUID(),
  model: a.model,
  positivePrompt: a.prompt,
  seedImage: 'data:image/png;base64,' + readFileSync(a.in).toString('base64'),
  outpaint: { top: T, right: 0, bottom: B, left: 0, blur: 24 },
  width: W,
  height: H + T + B,
  outputType: 'base64Data',
  outputFormat: 'PNG',
  includeCost: true,
  numberResults: 1,
  ...(a.seed ? { seed: +a.seed } : {}),
};
const res = await fetch('https://api.runware.ai/v1', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
  body: JSON.stringify([task]),
});
const json = await res.json();
const item = json.data?.[0];
if (!res.ok || !item?.imageBase64Data) throw new Error(`Runware ${res.status}: ${JSON.stringify(json.errors ?? json).slice(0, 600)}`);
writeFileSync(a.out, Buffer.from(item.imageBase64Data, 'base64'));
appendFileSync(join(ROOT, 'art', 'prompts.md'), `\n## ${a.out}\n- дата: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}\n- модель: runware ${a.model} outpaint top ${T} bottom ${B}, з ${a.in}, ${W}x${H + T + B}, seed ${a.seed ?? 'випадковий'}, ціна $${item.cost}\n- промпт: ${a.prompt}\n`);
console.log(a.out, `$${item.cost}`);
