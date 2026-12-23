import { defineConfig, loadEnv, type Plugin } from 'vite';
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
function bootBeacon(ver: string, plat: string): Plugin {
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
          (plat !== 'crazygames' ? `p:'${plat}',` : `p:/crazygames/.test(location.hostname)?'crazygames':'web',`) +
          `d:matchMedia('(pointer: coarse)').matches?'touch':'pc',` +
          `e:[['boot',0,null,null,{w:innerWidth,h:innerHeight,net:c&&c.effectiveType||null}]]});` +
          `navigator.sendBeacon&&navigator.sendBeacon(u,new Blob([b],{type:'text/plain'}))||` +
          `fetch(u,{method:'POST',body:b,keepalive:true,headers:{'Content-Type':'text/plain'}}).catch(function(){})}catch(e){}})()`,
      },
    ],
  };
}

/** Скрипт SDK платформи — першим у <head> і не async (вимога Playgama Bridge; CrazyGames SDK теж синхронний). */
const SDK_URL: Record<string, string> = {
  crazygames: 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
  playgama: 'https://bridge.playgama.com/v2/stable/playgama-bridge.js',
  gamepix: 'https://integration.gamepix.com/sdk/v3/gamepix.sdk.js',
};

function platformSdk(p: string, gmId: string): Plugin {
  return {
    name: 'platform-sdk',
    transformIndexHtml: (html) => {
      // CrazyGames SDK уже прописаний в index.html — для інших платформ прибираємо його
      if (p !== 'crazygames') html = html.replace(/\s*<script[^>]*crazygames-sdk[^>]*><\/script>/, '');
      return {
        html,
        tags: [
          // Y8: SDK лише для реклами (platform-y8.ts); async — так у документації, init чекає подію y8sdk.ready
          ...(p === 'y8' ? [{ tag: 'script', attrs: { src: 'https://cdn.y8.com/minimal-sdk/2-0/y8.min.js', async: true }, injectTo: 'head' as const }] : []),
          // GamePix: ручний lifecycle (прогрес, loaded, gameStart шле гра) — конфіг до скрипта SDK
          ...(p === 'gamepix' ? [{ tag: 'script', children: "window.GamePixConfig={lifecycle:'manual'}", injectTo: 'head-prepend' as const }] : []),
          // GameMonetize: SDK_OPTIONS до скрипта SDK; події складаються в чергу, доки бандл не підхопить (platform-gamemonetize.ts)
          ...(p === 'gamemonetize'
            ? [
                {
                  tag: 'script',
                  children:
                    `window.SDK_OPTIONS={gameId:${JSON.stringify(gmId)},onEvent:function(e){` +
                    `if(window.__gmOn)window.__gmOn(e);else(window.__gmq=window.__gmq||[]).push(e)}}`,
                  injectTo: 'head-prepend' as const,
                },
                { tag: 'script', attrs: { src: 'https://api.gamemonetize.com/sdk.js', id: 'gamemonetize-sdk', async: true }, injectTo: 'head' as const },
              ]
            : []),
          ...(p !== 'crazygames' && SDK_URL[p] ? [{ tag: 'script', attrs: { src: SDK_URL[p] }, injectTo: 'head-prepend' as const }] : []),
        ],
      };
    },
  };
}

const BUILD = build();

/**
 * Платформа — з режиму: `vite build --mode playgama` (dist-playgama), `--mode gamepix` (dist-gamepix),
 * `--mode gamemonetize` (dist-gamemonetize, gameId з .env.gamemonetize), `--mode y8` (dist-y8, App ID і Game ID з .env.y8),
 * будь-який інший режим — CrazyGames (dist). Файли лише для Playgama (playgama-bridge-config.json) — у platforms/playgama.
 */
export default defineConfig(({ mode, command }) => {
  const platform = mode === 'playgama' || mode === 'gamepix' || mode === 'gamemonetize' || mode === 'y8' || mode === 'itch' ? mode : 'crazygames';
  const gmId = platform === 'gamemonetize' ? (loadEnv(mode, process.cwd(), '').GAMEMONETIZE_ID ?? '') : '';
  if (platform === 'gamemonetize' && command === 'build' && !gmId) throw new Error('GAMEMONETIZE_ID порожній: впиши gameId у .env.gamemonetize');
  if (platform === 'y8' && command === 'build') {
    const e = loadEnv(mode, process.cwd(), 'VITE_Y8_');
    if (!e.VITE_Y8_APP_ID || !e.VITE_Y8_GAME_ID) throw new Error('VITE_Y8_APP_ID / VITE_Y8_GAME_ID порожні: впиши їх у .env.y8');
  }
  return {
    // Відносні шляхи — збірку можна заливати на портали як є
    base: './',
    server: { host: true },
    publicDir: platform === 'playgama' ? 'platforms/playgama' : 'public',
    build: { outDir: platform === 'crazygames' ? 'dist' : `dist-${platform}` },
    define: { __BUILD__: JSON.stringify(BUILD), __PLATFORM__: JSON.stringify(platform) },
    // Playgama й GamePix забороняють сторонню аналітику — без boot-маяка
    plugins: [platformSdk(platform, gmId), ...(platform === 'playgama' || platform === 'gamepix' ? [] : [bootBeacon(BUILD, platform)])],
  };
});
