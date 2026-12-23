// Обгортка над CrazyGames SDK v3. Без SDK (локально чи на іншому хостингу) усе працює через фолбеки.

interface CrazySDK {
  init(): Promise<void>;
  environment: 'local' | 'crazygames' | 'disabled';
  game: {
    gameplayStart(): void;
    gameplayStop(): void;
    loadingStart(): void;
    loadingStop(): void;
    happytime(): void;
    settings?: { muteAudio?: boolean };
    addSettingsChangeListener?(fn: (s: { muteAudio?: boolean }) => void): void;
  };
  ad: {
    requestAd(
      type: 'midgame' | 'rewarded',
      cb: { adStarted?: () => void; adFinished?: () => void; adError?: (e: unknown) => void },
    ): void;
  };
  user?: { systemInfo?: { locale?: string; device?: { type?: 'desktop' | 'tablet' | 'mobile' } } };
  data?: {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
  };
}

declare global {
  interface Window {
    CrazyGames?: { SDK: CrazySDK };
  }
}

const MIDGAME_GAP = 150_000;
/** Реклама вимкнена: на Basic Launch CrazyGames її не показує. Увімкнути — true (кнопка x2 з'явиться сама). */
const ADS = false;
const INIT_TIMEOUT = 10_000;
const AD_START_TIMEOUT = 8_000;

/** Чи гра на CrazyGames (або локально — для їхнього QA). Поза ними SDK.init() ~7 с чекає й вимикається. */
function onCrazyGames(): boolean {
  const cg = /(^|\.)crazygames\./i;
  const hosts = [location.hostname, ...Array.from(location.ancestorOrigins ?? [], (o) => new URL(o).hostname)];
  try {
    if (document.referrer) hosts.push(new URL(document.referrer).hostname);
  } catch {
    /* битий referrer — ігноруємо */
  }
  return hosts.some((h) => cg.test(h) || h === 'localhost' || h === '127.0.0.1');
}

let sdk: CrazySDK | null = null;
/** Збереження в data-модулі SDK: лише якщо SDK готовий одразу на старті, інакше вся сесія — у localStorage. */
let useData = false;
let playing = false;
let loading = false;
let sentPlaying = false;
let adPause: (paused: boolean) => void = () => {};
let muteCb: ((muted: boolean) => void) | null = null;
let lastMidgame = performance.now();

function watchMute(s: CrazySDK): void {
  if (!muteCb) return;
  const cb = muteCb;
  try {
    cb(!!s.game.settings?.muteAudio);
    s.game.addSettingsChangeListener?.((v) => cb(!!v.muteAudio));
  } catch {
    // Старий SDK без налаштувань
  }
}

function showAd(type: 'midgame' | 'rewarded'): Promise<boolean> {
  if (!sdk) {
    // У dev імітуємо успішну рекламу, щоб перевіряти флоу
    if (type === 'rewarded' && import.meta.env.DEV) return new Promise((r) => setTimeout(() => r(true), 400));
    return Promise.resolve(false);
  }
  const s = sdk;
  return new Promise((resolve) => {
    let resolved = false;
    let inAd = false;
    let wasPlaying = false;
    const settle = (ok: boolean) => {
      if (resolved) return;
      resolved = true;
      resolve(ok);
    };
    const end = (ok: boolean) => {
      clearTimeout(timer);
      if (inAd) {
        inAd = false;
        adPause(false);
        if (wasPlaying) crazygames.gameplay(true);
      }
      settle(ok);
    };
    const timer = setTimeout(() => settle(false), AD_START_TIMEOUT);
    try {
      s.ad.requestAd(type, {
        adStarted: () => {
          clearTimeout(timer);
          if (inAd) return;
          inAd = true;
          wasPlaying = playing;
          crazygames.gameplay(false);
          adPause(true);
        },
        adFinished: () => end(true),
        adError: () => end(false),
      });
    } catch {
      end(false);
    }
  });
}

/** gameplayStart лише поза завантаженням (після loadingStop). */
function syncGameplay(): void {
  if (!sdk) return;
  const want = playing && !loading;
  if (want === sentPlaying) return;
  sentPlaying = want;
  if (want) sdk.game.gameplayStart();
  else sdk.game.gameplayStop();
}

export type Platform = typeof crazygames;

export const crazygames = {
  async init(): Promise<void> {
    const s = window.CrazyGames?.SDK;
    if (!s || !onCrazyGames()) return;
    const ready = s.init().then(
      () => s.environment !== 'disabled',
      () => false,
    );
    const ok = await Promise.race([ready, new Promise<false>((r) => setTimeout(() => r(false), INIT_TIMEOUT))]);
    if (ok) {
      sdk = s;
      useData = true;
      watchMute(s);
      // loadingStart() з boot() прийшов ще до init — тепер SDK готовий його прийняти
      if (loading) s.game.loadingStart();
      return;
    }
    // Не встиг: граємо без SDK, але реклама й gameplay запрацюють, щойно він підніметься
    void ready.then((late) => {
      if (!late || sdk) return;
      sdk = s;
      watchMute(s);
      if (loading) s.game.loadingStart();
      syncGameplay();
    });
  },

  /** Де запущена гра (для аналітики): crazygames | web. */
  get env(): string {
    return sdk?.environment === 'crazygames' ? 'crazygames' : __PLATFORM__ === 'itch' ? 'itch' : 'web';
  },

  /** Мова гравця з CrazyGames; локально SDK завжди дає en-US — тоді вирішує браузер. */
  locale(): string | null {
    if (sdk?.environment !== 'crazygames') return null;
    try {
      return sdk.user?.systemInfo?.locale ?? null;
    } catch {
      return null;
    }
  },

  /** Телефон чи планшет: на CrazyGames — з системної інформації SDK (так вимагає портал), деінде — за типом вказівника. */
  touch(): boolean {
    if (sdk?.environment === 'crazygames') {
      try {
        const t = sdk.user?.systemInfo?.device?.type;
        if (t) return t !== 'desktop';
      } catch {
        /* немає systemInfo — фолбек нижче */
      }
    }
    return matchMedia('(pointer: coarse)').matches;
  },

  /** Посилання назовні (Privacy) — CrazyGames дозволяє. */
  get externalLinks(): boolean {
    return true;
  },

  onAdPause(fn: (paused: boolean) => void): void {
    adPause = fn;
  },

  onPortalMute(fn: (muted: boolean) => void): void {
    muteCb = fn;
    if (sdk) watchMute(sdk);
  },

  loadingStart(): void {
    if (loading) return;
    loading = true;
    syncGameplay();
    sdk?.game.loadingStart();
  },
  loadingStop(): void {
    if (!loading) return;
    loading = false;
    sdk?.game.loadingStop();
    syncGameplay();
  },

  gameplay(on: boolean): void {
    playing = on;
    syncGameplay();
  },

  happytime(): void {
    sdk?.game.happytime();
  },

  get rewardedAvailable(): boolean {
    return ADS && (!!sdk || import.meta.env.DEV);
  },

  rewarded(): Promise<boolean> {
    return ADS ? showAd('rewarded') : Promise.resolve(false);
  },

  /** Звичайна реклама в природних паузах, не частіше ніж раз на 2.5 хв. null — рекламу й не просили (для аналітики). */
  midgame(): Promise<boolean | null> {
    const now = performance.now();
    if (!ADS || !sdk || now - lastMidgame < MIDGAME_GAP) return Promise.resolve(null);
    lastMidgame = now;
    return showAd('midgame');
  },

  getItem(k: string): string | null {
    try {
      if (useData && sdk?.data) return sdk.data.getItem(k) ?? localStorage.getItem(k);
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem(k: string, v: string): void {
    try {
      if (useData && sdk?.data) sdk.data.setItem(k, v);
      else localStorage.setItem(k, v);
    } catch {
      /* сховище недоступне — граємо без збережень */
    }
  },
};
