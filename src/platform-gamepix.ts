// Обгортка над GamePix SDK v3 (збірка `--mode gamepix`), ручний lifecycle (window.GamePixConfig у index.html — vite.config.ts).
// Локально (localhost) SDK імітує Player: loaded() одразу, реклама — фейковий оверлей / confirm (?gpx_ad, ?gpx_reward).
// Збереження — звичайний localStorage: SDK сам синхронізує його з хмарою, якщо завантажився раніше за гру (скрипт у <head>).
import type { Platform } from './platform-crazygames';
import { coarse, local } from './platform-common';

interface AdResult {
  success: boolean;
  message?: string;
}

interface GamePixSDK {
  lifecycle: {
    loading(percent: number): number | string;
    loaded(): Promise<unknown>;
    gameStart(): boolean;
  };
  events: { on(name: 'pause' | 'resume', fn: () => void): () => void };
  ads: { interstitial(): Promise<AdResult>; reward(): Promise<AdResult> };
  lang(): string;
  happyMoment(type?: string): void;
  /** Player кличе ці функції гри перед рекламою / коли вкладку сховано й після: без них — WARNING 25/26 у testkit. */
  soundOff?: () => void;
  soundOn?: () => void;
}

declare global {
  interface Window {
    GamePix?: GamePixSDK;
  }
}

const ADS = true;
/** Лише між спробами і не частіше ніж раз на 3 хв — частіше Player GamePix однаково не покаже. */
const MIDGAME_GAP = 180_000;
/** Відповідь на рекламу не прийшла за цей час — ідемо далі. */
const AD_TIMEOUT = 60_000;
/** happyMoment частіше не має сенсу: кілька подій поспіль — одна радісна мить. */
const HAPPY_GAP = 1_100;

const gp: GamePixSDK | null = window.GamePix ?? null;
let loading = false;
/** Player підтвердив loaded(): лише після цього можна рекламу, happyMoment і gameStart. */
let ready = false;
let started = false;
let adOpen = false;
let portalPaused = false;
let sentPause = false;
let adPause: (paused: boolean) => void = () => {};
/** Звук вимкнув Player (soundOff) — має пріоритет над перемикачем у грі. */
let portalMuted = false;
let muteCb: ((muted: boolean) => void) | null = null;
let lastMidgame = performance.now();
let lastHappy = -1e9;
/** Реклама, яку зараз чекаємо: новий запит скасовує попередній, тож по одній. */
let adBusy = false;

function syncPause(): void {
  const p = adOpen || portalPaused;
  if (p === sentPause) return;
  sentPause = p;
  adPause(p);
}

function showAd(type: 'midgame' | 'rewarded'): Promise<boolean> {
  if (!gp || !ready || adBusy) return Promise.resolve(false);
  adBusy = true;
  // SDK сам кличе pause/resume навколо реклами; adOpen — на випадок, якщо Player їх не надішле
  adOpen = true;
  syncPause();
  const ad = (async () => (type === 'rewarded' ? gp.ads.reward() : gp.ads.interstitial()))().then(
    (r) => r?.success === true,
    () => false,
  );
  const timeout = new Promise<boolean>((r) => setTimeout(() => r(false), AD_TIMEOUT));
  return Promise.race([ad, timeout]).then((ok) => {
    adBusy = false;
    adOpen = false;
    syncPause();
    return ok;
  });
}

function call(fn: () => void): void {
  try {
    fn();
  } catch {
    /* SDK без цього методу */
  }
}

export const gamepix: Platform = {
  async init(): Promise<void> {
    if (!gp) return;
    // Звук окремо від паузи: Player шле soundOff + pause, а потім soundOn + resume
    gp.soundOff = () => {
      portalMuted = true;
      muteCb?.(true);
    };
    gp.soundOn = () => {
      portalMuted = false;
      muteCb?.(false);
    };
    // Обробники pause/resume обовʼязкові: пауза ставить гру й звук на паузу (onAdPause у main.ts)
    call(() => {
      gp.events.on('pause', () => {
        portalPaused = true;
        syncPause();
      });
      gp.events.on('resume', () => {
        portalPaused = false;
        syncPause();
      });
    });
  },

  get env(): string {
    return gp ? 'gamepix' : 'web';
  },

  /** Мова з GamePix. Без мови від Player SDK віддає 'en' — тоді вирішує мова браузера. */
  locale(): string | null {
    try {
      const l = gp?.lang();
      return l && l !== 'en' ? l : null;
    } catch {
      return null;
    }
  },

  touch: coarse,

  /** GamePix забороняє будь-які зовнішні посилання, зокрема на Privacy. */
  get externalLinks(): boolean {
    return false;
  },

  onAdPause(fn: (paused: boolean) => void): void {
    adPause = fn;
    if (sentPause) fn(true);
  },

  /** Звук вимкнув Player (GamePix.soundOff / soundOn). */
  onPortalMute(fn: (muted: boolean) => void): void {
    muteCb = fn;
    fn(portalMuted);
  },

  loadingStart(): void {
    loading = true;
    if (gp && !ready) call(() => void gp.lifecycle.loading(10));
  },
  loadingStop(): void {
    if (!loading) return;
    loading = false;
    if (ready || !gp) return;
    // Перший намальований кадр: прибрати завантажувач Player
    call(() => void gp.lifecycle.loading(100));
    void gp.lifecycle.loaded().then(
      () => void (ready = true),
      () => void (ready = true),
    );
  },

  /** Перший кадр, коли гра йде (не меню й не пауза), — початок ігрової сесії для GamePix. */
  gameplay(on: boolean): void {
    if (!on || started || !ready || !gp) return;
    started = true;
    call(() => void gp.lifecycle.gameStart());
  },

  happytime(): void {
    const now = performance.now();
    if (!gp || !ready || now - lastHappy < HAPPY_GAP) return;
    lastHappy = now;
    call(() => gp.happyMoment('milestone'));
  },

  get rewardedAvailable(): boolean {
    return ADS && (!!gp || import.meta.env.DEV);
  },

  /** Нагорода — лише якщо success: true (вимога GamePix). */
  rewarded(): Promise<boolean> {
    if (!ADS) return Promise.resolve(false);
    if (!gp && import.meta.env.DEV) return new Promise((r) => setTimeout(() => r(true), 400));
    return showAd('rewarded');
  },

  midgame(): Promise<boolean | null> {
    const now = performance.now();
    if (!ADS || !gp || !ready || now - lastMidgame < MIDGAME_GAP) return Promise.resolve(null);
    lastMidgame = now;
    return showAd('midgame');
  },

  ...local,
};
