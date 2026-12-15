// Обгортка над Y8 SDK (збірка `--mode y8`). Скрипт SDK (async) вставляє vite.config.ts, App ID і Game ID — з .env.y8.
// Реклама лише через y8Sdk.showAd (docs.y8.com/sdk/advertising): interstitial `next` — між спробами після кліку / клавіші гравця,
// rewarded `reward` — за кнопкою гравця (воскресіння, x2 монети). Пауза й тиша — у beforeAd / afterAd: перерва без реклами
// цих колбеків не кличе, і гра просто йде далі. Частоту interstitial рахує сам SDK. Preroll Y8 показує сам — його не просимо.
// Без SDK (блокувальник реклами) гра працює, лише без реклами (вимога Y8).
import type { Platform } from './platform-crazygames';
import { coarse, local } from './platform-common';

type BreakStatus = 'viewed' | 'dismissed' | 'noAdPreloaded' | 'frequencyCapped' | 'notReady' | 'timeout' | 'error' | 'ignored' | 'other';

interface Y8Sdk {
  init(app: { appId: string; autoLogin?: boolean }, ads?: { gameId: string; onReady?: () => void }): void;
  showAd(o: {
    type: 'next' | 'reward';
    name: string;
    beforeAd?: () => void;
    afterAd?: () => void;
    beforeReward?: (show: () => void) => void;
    adViewed?: () => void;
    adDismissed?: () => void;
    adBreakDone?: (info: { breakStatus?: BreakStatus }) => void;
  }): Promise<unknown> | void;
}

declare global {
  interface Window {
    y8?: { sdk(): Y8Sdk; emitReadyEvent?: () => void };
  }
}

const APP_ID = import.meta.env.VITE_Y8_APP_ID ?? '';
const GAME_ID = import.meta.env.VITE_Y8_GAME_ID ?? '';
/** Перерва не почалась (ні beforeAd, ні adBreakDone) за цей час — реклами не буде (блокувальник, SDK мовчить). */
const AD_START_TIMEOUT = 10_000;
/** Реклама почалась, але не закінчилась — ідемо далі. */
const AD_TIMEOUT = 90_000;

let sdk: Y8Sdk | null = null;
let adPause: (paused: boolean) => void = () => {};
/** Перерва вже йде — другу не просимо. */
let busy = false;

function start(): void {
  if (sdk || !window.y8) return;
  try {
    const s = window.y8.sdk();
    // Акаунтів у грі немає — без автологіну
    s.init({ appId: APP_ID, autoLogin: false }, { gameId: GAME_ID });
    sdk = s;
  } catch {
    sdk = null;
  }
}

/** `true` — interstitial показано / rewarded переглянуто до кінця (adViewed). */
function showAd(type: 'next' | 'reward', name: string): Promise<boolean> {
  const s = sdk;
  if (!s || busy) return Promise.resolve(false);
  busy = true;
  return new Promise((resolve) => {
    let inAd = false;
    let shown = false;
    let viewed = false;
    let settled = false;
    const pause = (p: boolean) => {
      if (p === inAd) return;
      inAd = p;
      adPause(p);
    };
    const settle = () => {
      clearTimeout(timer);
      pause(false);
      if (settled) return;
      settled = true;
      busy = false;
      resolve(type === 'reward' ? viewed : shown);
    };
    let timer = setTimeout(settle, AD_START_TIMEOUT);
    try {
      const r = s.showAd({
        type,
        name,
        beforeAd: () => {
          // Може прийти й після таймауту — тоді все одно пауза до afterAd
          shown = true;
          clearTimeout(timer);
          if (!settled) timer = setTimeout(settle, AD_TIMEOUT);
          pause(true);
        },
        afterAd: () => pause(false),
        // Гравець уже натиснув кнопку «за рекламу» — показуємо одразу
        beforeReward: (show) => show(),
        adViewed: () => {
          viewed = true;
        },
        adBreakDone: settle,
      });
      if (r && typeof r.catch === 'function') r.catch(settle);
    } catch {
      settle();
    }
  });
}

export const y8: Platform = {
  async init(): Promise<void> {
    // Скрипт async: міг завантажитись і до бандла, і після — emitReadyEvent повторює y8sdk.ready (так радить документація)
    addEventListener('y8sdk.ready', start, { once: true });
    if (window.y8?.emitReadyEvent) window.y8.emitReadyEvent();
    else start();
  },

  get env(): string {
    return 'y8';
  },

  locale(): string | null {
    return null;
  },

  touch: coarse,

  get externalLinks(): boolean {
    return true;
  },

  onAdPause(fn: (paused: boolean) => void): void {
    adPause = fn;
  },

  onPortalMute(fn: (muted: boolean) => void): void {
    fn(false);
  },

  loadingStart(): void {},
  loadingStop(): void {},
  gameplay(_on: boolean): void {},
  happytime(): void {},

  /** SDK піднявся (без нього — блокувальник реклами — кнопок «за рекламу» немає). */
  get rewardedAvailable(): boolean {
    return !!sdk;
  },

  /** Нагорода лише за adViewed (переглянуто до кінця); закрив раніше чи реклами нема — false. */
  rewarded(): Promise<boolean> {
    return showAd('reward', 'reward');
  },

  /** Interstitial між спробами (після кліку / клавіші гравця); частоту обмежує сам SDK. null — SDK немає. */
  midgame(): Promise<boolean | null> {
    if (!sdk) return Promise.resolve(null);
    return showAd('next', 'run');
  },

  ...local,
};
