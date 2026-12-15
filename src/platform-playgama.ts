// Обгортка над Playgama Bridge v2 (збірка `--mode playgama`). Локально Bridge працює як mock-платформа;
// без Bridge зовсім (скрипт не завантажився) усе працює через фолбеки, як на звичайному хостингу.
import type { Platform } from './platform-crazygames';
import { coarse } from './platform-common';

type AdState = 'loading' | 'opened' | 'closed' | 'rewarded' | 'failed';

interface Bridge {
  initialize(): Promise<void>;
  setGameLoadingProgress?(percent: number): void;
  EVENT_NAME: {
    INTERSTITIAL_STATE_CHANGED: string;
    REWARDED_STATE_CHANGED: string;
    AUDIO_STATE_CHANGED: string;
    PAUSE_STATE_CHANGED: string;
  };
  device?: { type?: 'mobile' | 'tablet' | 'desktop' | 'tv' };
  platform: {
    id: string;
    language?: string;
    isAudioEnabled?: boolean;
    isExternalLinksAllowed?: boolean;
    sendMessage(m: string): void;
    on(e: string, fn: (v: boolean) => void): void;
  };
  advertisement: {
    isInterstitialSupported?: boolean;
    isRewardedSupported?: boolean;
    interstitialState?: AdState;
    showInterstitial(placement?: string): void;
    showRewarded(placement?: string): void;
    on(e: string, fn: (s: AdState) => void): void;
  };
  storage: {
    get(keys: string[], tryParseJson?: boolean): Promise<unknown[]>;
    set(key: string, value: string): Promise<void>;
  };
}

declare global {
  interface Window {
    bridge?: Bridge;
  }
}

/** Реклама — головне джерело доходу на Playgama; інтервал між interstitial задає сам Bridge (playgama-bridge-config.json). */
const ADS = true;
const INIT_TIMEOUT = 10_000;
/** Реклама не відкрилась за цей час — ідемо далі (якщо відкриється пізніше, гра все одно стане на паузу). */
const AD_START_TIMEOUT = 8_000;
/** Ключі, які гра читає синхронно (save.ts → KEY): Bridge віддає їх асинхронно, тому читаємо наперед у init(). */
const PRELOAD = ['blaster-squad-v4'];
/** Сховище не відповіло за цей час — граємо через localStorage, а не чекаємо вічно. */
const PRELOAD_TIMEOUT = 3_000;
/** Записи в хмару збираємо: сховищу платформи досить рідше, ніж гра зберігається. */
const FLUSH_DELAY = 3_000;

let bridge: Bridge | null = null;
/** Сховище Bridge: лише якщо прочитали його на старті, інакше вся сесія — у localStorage. */
let useStorage = false;
const cache = new Map<string, string>();
const pendingWrites = new Set<string>();
let flushTimer = 0;
/** Сторінку ховають або закривають — записувати без затримки. */
let hiding = false;

let loading = false;
let ready = false;
let adOpen = false;
let portalPaused = false;
let sentPause = false;
let adPause: (paused: boolean) => void = () => {};
let muteCb: ((muted: boolean) => void) | null = null;
/** Відповідь на рекламу, яку зараз чекаємо (одна за раз). */
let pendingAd: ((s: AdState) => void) | null = null;

function syncPause(): void {
  const p = adOpen || portalPaused;
  if (p === sentPause) return;
  sentPause = p;
  adPause(p);
}

function send(m: string): void {
  try {
    bridge?.platform.sendMessage(m);
  } catch {
    /* mock або старий Bridge */
  }
}

function flush(): void {
  clearTimeout(flushTimer);
  flushTimer = 0;
  if (!bridge) return;
  for (const k of pendingWrites) {
    const v = cache.get(k);
    if (v !== undefined) void bridge.storage.set(k, v).catch(() => undefined);
  }
  pendingWrites.clear();
}

/** Підписки на події Bridge — після initialize(). */
function attach(b: Bridge): void {
  const onAd = (s: AdState) => {
    if (s === 'opened') adOpen = true;
    else if (s === 'closed' || s === 'failed') adOpen = false;
    syncPause();
    pendingAd?.(s);
  };
  try {
    b.advertisement.on(b.EVENT_NAME.INTERSTITIAL_STATE_CHANGED, onAd);
    b.advertisement.on(b.EVENT_NAME.REWARDED_STATE_CHANGED, onAd);
    b.platform.on(b.EVENT_NAME.PAUSE_STATE_CHANGED, (p) => {
      portalPaused = !!p;
      syncPause();
      if (p) flush();
    });
    b.platform.on(b.EVENT_NAME.AUDIO_STATE_CHANGED, (on) => muteCb?.(!on));
    // Платформа могла показати рекламу ще до гри
    if (b.advertisement.interstitialState === 'opened') adOpen = true;
    muteCb?.(b.platform.isAudioEnabled === false);
  } catch {
    /* mock без подій */
  }
  syncPause();
}

function showAd(type: 'midgame' | 'rewarded'): Promise<boolean> {
  const b = bridge;
  if (!b || pendingAd) return Promise.resolve(false);
  const ad = b.advertisement;
  if (type === 'rewarded' ? !ad.isRewardedSupported : !ad.isInterstitialSupported) return Promise.resolve(false);
  return new Promise((resolve) => {
    let rewarded = false;
    const done = (ok: boolean) => {
      clearTimeout(timer);
      pendingAd = null;
      resolve(ok);
    };
    const timer = setTimeout(() => done(false), AD_START_TIMEOUT);
    pendingAd = (s) => {
      if (s === 'opened') clearTimeout(timer);
      else if (s === 'rewarded') rewarded = true;
      // Нагорода — лише після стану rewarded (вимога Playgama)
      else if (s === 'closed') done(type === 'midgame' || rewarded);
      // Зокрема interstitial, пропущений Bridge через мінімальний інтервал
      else if (s === 'failed') done(false);
    };
    try {
      if (type === 'rewarded') ad.showRewarded();
      else ad.showInterstitial();
    } catch {
      done(false);
    }
  });
}

/** Прочитати PRELOAD зі сховища Bridge; не вдалося — сесія йде через localStorage. */
async function preload(b: Bridge): Promise<void> {
  try {
    const vals = await Promise.race([
      b.storage.get(PRELOAD, false),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('storage timeout')), PRELOAD_TIMEOUT)),
    ]);
    PRELOAD.forEach((k, i) => {
      const v = vals?.[i];
      if (typeof v === 'string') cache.set(k, v);
      else if (v !== null && v !== undefined) cache.set(k, JSON.stringify(v));
    });
    useStorage = true;
  } catch {
    useStorage = false;
  }
}

export const playgama: Platform = {
  async init(): Promise<void> {
    const b = window.bridge;
    if (!b) return;
    const init = b.initialize().then(
      () => true,
      () => false,
    );
    const ok = await Promise.race([init, new Promise<false>((r) => setTimeout(() => r(false), INIT_TIMEOUT))]);
    if (ok) {
      bridge = b;
      b.setGameLoadingProgress?.(50);
      await preload(b);
      attach(b);
      // Поки сторінку ховають, кожен запис іде в сховище одразу, а не через FLUSH_DELAY
      const onHide = () => {
        hiding = true;
        flush();
      };
      addEventListener('pagehide', onHide);
      addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? onHide() : (hiding = false)));
      return;
    }
    // Не встиг: граємо без Bridge (збереження — localStorage), але реклама й game_ready запрацюють, щойно він підніметься
    void init.then((late) => {
      if (!late || bridge) return;
      bridge = b;
      attach(b);
      if (ready) {
        b.setGameLoadingProgress?.(100);
        send('game_ready');
      }
    });
  },

  /** Де запущена гра (для аналітики): pg-<портал> | web. */
  get env(): string {
    return bridge ? `pg-${bridge.platform.id}` : 'web';
  },

  /** Мова гравця з Bridge (ISO 639-1; без мови платформи Bridge сам віддає мову браузера). */
  locale(): string | null {
    try {
      return bridge?.platform.language ?? null;
    } catch {
      return null;
    }
  },

  touch(): boolean {
    const t = bridge?.device?.type;
    return t ? t === 'mobile' || t === 'tablet' : coarse();
  },

  /** Privacy й інші посилання назовні — лише там, де Bridge дозволяє. */
  get externalLinks(): boolean {
    return bridge?.platform.isExternalLinksAllowed === true;
  },

  onAdPause(fn: (paused: boolean) => void): void {
    adPause = fn;
    if (sentPause) fn(true);
  },

  onPortalMute(fn: (muted: boolean) => void): void {
    muteCb = fn;
    if (bridge) fn(bridge.platform.isAudioEnabled === false);
  },

  loadingStart(): void {
    loading = true;
  },
  loadingStop(): void {
    if (!loading) return;
    loading = false;
    if (ready) return;
    // Перший намальований кадр гри: прибрати завантажувач платформи
    ready = true;
    try {
      bridge?.setGameLoadingProgress?.(100);
    } catch {
      /* ignore */
    }
    send('game_ready');
  },

  gameplay(_on: boolean): void {
    // У Bridge v2 немає подій gameplay start/stop — паузи під рекламу Bridge веде сам
  },

  happytime(): void {},

  get rewardedAvailable(): boolean {
    return ADS && (bridge ? bridge.advertisement.isRewardedSupported === true : import.meta.env.DEV);
  },

  rewarded(): Promise<boolean> {
    if (!ADS) return Promise.resolve(false);
    // У dev без Bridge імітуємо успішну рекламу, щоб перевіряти флоу
    if (!bridge && import.meta.env.DEV) return new Promise((r) => setTimeout(() => r(true), 400));
    return showAd('rewarded');
  },

  /** Interstitial між спробами; надто часті Bridge пропускає сам (стан failed). null — рекламу й не просили. */
  midgame(): Promise<boolean | null> {
    if (!ADS || !bridge) return Promise.resolve(null);
    return showAd('midgame');
  },

  getItem(k: string): string | null {
    try {
      if (useStorage) return cache.get(k) ?? null;
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem(k: string, v: string): void {
    try {
      if (!useStorage) {
        localStorage.setItem(k, v);
        return;
      }
      cache.set(k, v);
      pendingWrites.add(k);
      if (hiding) flush();
      else if (!flushTimer) flushTimer = window.setTimeout(flush, FLUSH_DELAY);
    } catch {
      /* сховище недоступне — граємо без збережень */
    }
  },
};
