// Власна аналітика (як у Clean the Ocean): події збираються в чергу й пачками йдуть на Cloudflare Worker (worker/index.ts → D1).
// Жодного id гравця, пристрою чи сесії — лише назва події, етап, загальний час гри й параметри; і нічого не зберігаємо
// на пристрої саме для аналітики. «Уперше» виводиться зі збереження гри, «за сесію» — з пам'яті сторінки.
// Кінець сесії — подія exit (вкладку сховали чи закрили), повернення — back; справжні виходи = exit мінус back.
// Пристрій (d: pc | touch — як керує гра) — у кожній пачці; подія boot іде ще з index.html (vite.config.ts, bootBeacon).
// У dev, з ?debug чи ?noanalytics — лише в консоль.

type Data = Record<string, string | number | boolean | null>;
/** [подія, мс тому (поки не відправлено — час створення), етап, час гри, дані] */
type Row = [string, number, number | null, number | null, Data | undefined];

const ENDPOINT = import.meta.env.VITE_ANALYTICS_URL || 'https://blaster-squad.kosmo-shrooms.workers.dev/api/e';
const params = new URLSearchParams(location.search);
// Playgama й GamePix забороняють сторонню аналітику
const OFF = __PLATFORM__ === 'playgama' || __PLATFORM__ === 'gamepix' || import.meta.env.DEV || params.has('debug') || params.has('noanalytics');
const FLUSH_MS = 20_000;
const MAX_QUEUE = 200;

let plat = 'web';
let dev = 'pc';
let started = false;
/** Остання подія гри (для exit: що гравець зробив перед виходом). */
let last = '';
let hidden = false;
let ctx: () => { stage: number | null; gt: number | null } = () => ({ stage: null, gt: null });
/** Стан гри в момент виходу (екран, етап, час забігу…). */
let exitInfo: () => Data = () => ({});
const queue: Row[] = [];
let timer = 0;

function send(useBeacon: boolean): void {
  if (!queue.length || !started || OFF) return;
  const now = performance.now();
  const e = queue.splice(0).map(([ev, at, stage, gt, data]) => [ev, Math.round(now - at), stage, gt, data]);
  const body = JSON.stringify({ v: __BUILD__, p: plat, d: dev, e });
  // text/plain — «простий» запит без CORS-preflight
  if (useBeacon && navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: 'text/plain' }))) return;
  fetch(ENDPOINT, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => undefined);
}

/** Секунди від відкриття сторінки. */
const sec = (): number => Math.round(performance.now() / 1000);

function onHide(): void {
  if (hidden) return;
  hidden = true;
  // Вкладку могли закрити: exit і все, що назбиралось, — зараз
  let info: Data = {};
  try {
    info = exitInfo();
  } catch {
    // Гра саме перебудовується — без подробиць
  }
  telemetry.track('exit', { sec: sec(), last: last || null, ...info });
  send(true);
}

function onShow(): void {
  if (!hidden) return;
  hidden = false;
  telemetry.track('back', { sec: sec(), last: last || null });
}

export const telemetry = {
  /** Після platform.init(). touch — як керує гра (platform.touch()). */
  init(o: { plat: string; touch: boolean }): void {
    if (started) return;
    started = true;
    plat = o.plat;
    dev = o.touch ? 'touch' : 'pc';
    if (OFF) return;
    timer = window.setInterval(() => send(false), FLUSH_MS);
    addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? onHide() : onShow()));
    addEventListener('pagehide', onHide);
  },

  /** Звідки брати етап і загальний час гри для кожної події. */
  context(fn: typeof ctx): void {
    ctx = fn;
  },

  /** Що додати до exit: стан гри, щоб відрізнити «пішов AFK», «гальмувало», «не зрозумів, що робити». */
  onExit(fn: typeof exitInfo): void {
    exitInfo = fn;
  },

  track(ev: string, data?: Data): void {
    if (ev !== 'exit' && ev !== 'back') last = ev;
    const { stage, gt } = ctx();
    if (OFF) {
      if (import.meta.env.DEV) console.debug('[track]', ev, data ?? '');
      return;
    }
    if (queue.length >= MAX_QUEUE) queue.shift();
    queue.push([ev, performance.now(), stage, gt === null ? null : Math.round(gt), data]);
  },

  /** Відправити зараз (перед перезавантаженням сторінки чи після важливої події). */
  flush(): void {
    send(true);
  },

  stop(): void {
    clearInterval(timer);
  },
};
