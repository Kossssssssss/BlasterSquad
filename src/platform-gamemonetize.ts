// Обгортка над GameMonetize SDK (збірка `--mode gamemonetize`). SDK_OPTIONS і скрипт SDK вставляє vite.config.ts:
// onEvent складає події в window.__gmq, доки бандл не підхопив їх (SDK може показати рекламу ще до старту гри).
// SDK має лише interstitial (sdk.showBanner()), rewarded немає — кнопки «за рекламу» сховані.
// Збереження — localStorage, мова — браузера.
import type { Platform } from './platform-crazygames';
import { coarse, local } from './platform-common';

interface GMEvent {
  name: string;
}

declare global {
  interface Window {
    sdk?: { showBanner?: () => void };
    __gmq?: GMEvent[];
    __gmOn?: (e: GMEvent) => void;
  }
}

const ADS = true;
/** Interstitial лише між спробами і не частіше ніж раз на 2.5 хв. */
const MIDGAME_GAP = 150_000;
/** Після showBanner() реклама не почалась (немає SDK_GAME_PAUSE) за цей час — її не буде. */
const AD_START_TIMEOUT = 4_000;
/** Реклама почалась, але SDK_GAME_START не прийшов — ідемо далі. */
const AD_TIMEOUT = 60_000;

const GESTURES = ['pointerdown', 'keydown', 'touchstart'] as const;

let ready = false;
/** SDK_GAME_PAUSE … SDK_GAME_START: іде реклама — гра на паузі, звук вимкнено (вимога GameMonetize). */
let adOpen = false;
let adPause: (paused: boolean) => void = () => {};
let lastMidgame = performance.now();
/** Чекаємо кінця реклами, яку попросили ми. */
let waiter: ((e: string) => void) | null = null;
/** Реклама на старті: «Verify Game» вимагає повністю переглянути рекламу, тож одна — на першу дію гравця (клік, клавіша, дотик):
 *  без неї браузер не дає відео-рекламі запуститись. Якщо SDK сам показав рекламу до того (SDK_GAME_PAUSE) — свою не просимо. */
let adSeen = false;
let gestured = false;
let prerollDone = false;

function preroll(): void {
  if (prerollDone || adSeen || !ready || !gestured) return;
  prerollDone = true;
  lastMidgame = performance.now();
  void showAd();
}

function onEvent(e: GMEvent): void {
  switch (e?.name) {
    case 'SDK_READY':
      ready = true;
      queueMicrotask(preroll);
      break;
    case 'SDK_GAME_PAUSE':
      adSeen = true;
      if (!adOpen) {
        adOpen = true;
        adPause(true);
      }
      break;
    case 'SDK_GAME_START':
      // Приходить і без реклами перед тим — тоді нічого не змінює
      if (adOpen) {
        adOpen = false;
        adPause(false);
      }
      break;
  }
  waiter?.(e?.name);
}

function showAd(): Promise<boolean> {
  const show = window.sdk?.showBanner;
  if (!ready || typeof show !== 'function' || waiter) return Promise.resolve(false);
  return new Promise((resolve) => {
    let started = false;
    const done = (ok: boolean) => {
      clearTimeout(timer);
      waiter = null;
      // Реклама не віддала SDK_GAME_START — не лишати гру на паузі
      if (adOpen) {
        adOpen = false;
        adPause(false);
      }
      resolve(ok);
    };
    let timer = setTimeout(() => done(false), AD_START_TIMEOUT);
    waiter = (name) => {
      if (name === 'SDK_GAME_PAUSE' && !started) {
        started = true;
        clearTimeout(timer);
        timer = setTimeout(() => done(false), AD_TIMEOUT);
      } else if (name === 'SDK_GAME_START') done(started); // без паузи — SDK відмовив («too soon» / реклама вимкнена)
    };
    try {
      show.call(window.sdk);
    } catch {
      done(false);
    }
  });
}

export const gamemonetize: Platform = {
  async init(): Promise<void> {
    window.__gmOn = onEvent;
    const gesture = () => {
      if (gestured) return;
      gestured = true;
      for (const t of GESTURES) removeEventListener(t, gesture, true);
      preroll(); // у самому обробнику — поки браузер вважає це дією гравця
    };
    for (const t of GESTURES) addEventListener(t, gesture, true);
    const q = window.__gmq ?? [];
    window.__gmq = [];
    for (const e of q) onEvent(e);
  },

  get env(): string {
    return 'gamemonetize';
  },

  locale(): string | null {
    return null;
  },

  touch: coarse,

  /** GameMonetize дозволяє зовнішні посилання. */
  get externalLinks(): boolean {
    return true;
  },

  onAdPause(fn: (paused: boolean) => void): void {
    adPause = fn;
    // Реклама на старті (до того, як гра підписалась)
    if (adOpen) fn(true);
  },

  onPortalMute(fn: (muted: boolean) => void): void {
    fn(false);
  },

  loadingStart(): void {},
  loadingStop(): void {},
  gameplay(_on: boolean): void {},
  happytime(): void {},

  get rewardedAvailable(): boolean {
    return false;
  },

  rewarded(): Promise<boolean> {
    return Promise.resolve(false);
  },

  midgame(): Promise<boolean | null> {
    const now = performance.now();
    if (!ADS || !ready || now - lastMidgame < MIDGAME_GAP) return Promise.resolve(null);
    lastMidgame = now;
    return showAd();
  },

  ...local,
};
