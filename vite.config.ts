import { defineConfig, type Plugin } from 'vite';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Збірка для аналітики: версія з package.json і хеш коміту (0.1.0-a2748df), «-dirty», якщо є незакомічені зміни.
 * Нова версія — підняти "version" у package.json: у звіті /report її видно окремим рядком.
 */
function build(): string {
  const { version } = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')) as { version: string };
  try {
    const hash = execSync('git rev-parse --short HEAD').toString().trim();
    const dirty = execSync('git status --porcelain').toString().trim() ? '-dirty' : '';
    return `${version}-${hash}${dirty}`;
  } catch {
    return `${version}-unknown`;
  }
}

/** Куди йде аналітика (як у src/telemetry.ts). */
const ANALYTICS_URL = 'https://blaster-squad.kosmo-shrooms.workers.dev/api/e';

/**
 * Лише збірка: подія boot одразу при відкритті сторінки — ще до SDK CrazyGames і бандла гри, щоб бачити,
 * скільки відкрили гру проти скількох дійшли до першого кадру (ready). Той самий формат пачки, що в telemetry.ts;
 * платформу вгадуємо з домену (SDK ще немає). З ?debug / ?noanalytics нічого не відправляє.
 */
function bootBeacon(ver: string): Plugin {
  let url = ANALYTICS_URL;
  return {
    name: 'boot-beacon',
    apply: 'build',
    configResolved(c) {
      url = c.env.VITE_ANALYTICS_URL || url;
    },
    transformIndexHtml: () => [
      {
        tag: 'script',
        injectTo: 'head-prepend',
        children:
          `(function(){try{if(/[?&](debug|noanalytics)(=|&|$)/.test(location.search))return;` +
          `var u=${JSON.stringify(url)},c=navigator.connection,b=JSON.stringify({v:${JSON.stringify(ver)},` +
          `p:/crazygames/.test(location.hostname)?'crazygames':'web',` +
          `d:matchMedia('(pointer: coarse)').matches?'touch':'pc',` +
          `e:[['boot',0,null,null,{w:innerWidth,h:innerHeight,net:c&&c.effectiveType||null}]]});` +
          `navigator.sendBeacon&&navigator.sendBeacon(u,new Blob([b],{type:'text/plain'}))||` +
          `fetch(u,{method:'POST',body:b,keepalive:true,headers:{'Content-Type':'text/plain'}}).catch(function(){})}catch(e){}})()`,
      },
    ],
  };
}

const BUILD = build();

export default defineConfig({
  // Відносні шляхи — збірку можна заливати на CrazyGames як є
  base: './',
  server: { host: true },
  define: { __BUILD__: JSON.stringify(BUILD) },
  plugins: [bootBeacon(BUILD)],
});
