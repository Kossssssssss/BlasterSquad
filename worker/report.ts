// Сторінка звітів /report?days=7 | ?day=2026-12-07, &v=<збірка>, &p=<платформа>, &d=<pc|phone>: запити до D1, графіки (CSS) і таблиці.
// Одразу — лише основне (дешеві запити індексом); решта розділів — кнопкою «Показати» (&part=<id>, див. PARTS),
// щоб кілька переглядів не з'їдали денний ліміт читань D1. Зроблено за зразком Clean the Ocean.
// Вхід — HTTP Basic, пароль із секрету REPORT_PASSWORD (ім'я будь-яке). Без секрету сторінки немає (404).

type Row = Record<string, string | number | null>;
interface Stmt {
  bind(...v: unknown[]): Stmt;
  all(): Promise<{ results: Row[] }>;
}
export interface ReportEnv {
  DB: { prepare(sql: string): Stmt };
  REPORT_PASSWORD?: string;
}

/**
 * Кроки воронки: подія, що буває в гравця один раз (за збереженням гри) — «уперше». Id гравця немає,
 * тож рахуємо події: хто кинув до кроку й повернувся в іншій сесії, на ранніх кроках рахується знову.
 * Етапи йдуть лише вперед (після перемоги — наступний), тож перемога на етапі N — теж раз на гравця.
 */
const J = (k: string) => `json_extract(data, '$.${k}')`;
const won = (stage: number) => `ev = 'end' AND ${J('won')} = 1 AND stage = ${stage}`;
const FUNNEL: Array<[string, string]> = [
  ['Відкрили гру вперше', `ev = 'start' AND ${J('new')} = 1`],
  ['Побачили перший кадр', `ev = 'ready' AND ${J('new')} = 1`],
  ['Почали перший забіг', `ev = 'run' AND ${J('first')} = 1`],
  ['Закінчили перший забіг', `ev = 'end' AND ${J('n')} = 1`],
  ['Перша покупка', `ev = 'buy' AND ${J('first')} = 1`],
  ['Етап 1 пройдено', won(1)],
  ['Етап 2', won(2)],
  ['Етап 3', won(3)],
  ['Світ 1 (етап 5)', won(5)],
  ['Перша нова пушка', `ev = 'buy' AND ${J('item')} = 'gun' AND ${J('lvl')} = 5`],
  ['Світ 2 (етап 10)', won(10)],
  ['Світ 3 (етап 15)', won(15)],
  ['Світ 4 (етап 20)', won(20)],
];

/** Колонки таблиці «По днях»: ключові кроки воронки. */
const DAY_STEPS: Array<[string, string]> = [
  ['Почали забіг', FUNNEL[2][1]],
  ['Купили', FUNNEL[4][1]],
  ['Етап 1', FUNNEL[5][1]],
  ['Етап 3', FUNNEL[7][1]],
  ['Світ 1', FUNNEL[8][1]],
  ['Світ 2', FUNNEL[10][1]],
];

/** Пристрій події: m (1 — сенсорний, 0 — ПК) — дописує воркер. */
const DEV = J('m');
const DEVS: Array<[number, string]> = [
  [0, 'ПК'],
  [1, 'телефон'],
];

/** Події першої сесії нового гравця (src/firstmin.ts), у порядку гри. */
const FM: Array<[string, string]> = [
  ['fm_run', 'Почав перший забіг'],
  ['fm_move', 'Повів загін'],
  ['fm_perk', 'Вибрав перше вміння'],
  ['fm_boss', 'Дійшов до боса'],
  ['fm_end', 'Перший забіг закінчився'],
  ['fm_buy', 'Перша покупка'],
  ['fm_run2', 'Почав другий забіг'],
];
/** Межі інтервалів шкали першої хвилини, с — моменти зрізів fm_tick. */
const FM_EDGES = [15, 30, 45, 60, 90, 120];
/** Номер інтервалу для секунди x (останній — 120+). */
const fmBucket = (x: string) => `CASE ${FM_EDGES.map((e, i) => `WHEN ${x} < ${e} THEN ${i}`).join(' ')} ELSE ${FM_EDGES.length} END`;

// ---------- вхід ----------

function same(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  return x.byteLength === y.byteLength && (crypto.subtle as unknown as { timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean }).timingSafeEqual(x, y);
}

function authorized(req: Request, password: string): boolean {
  const h = req.headers.get('authorization') ?? '';
  if (!h.startsWith('Basic ')) return false;
  try {
    const pair = atob(h.slice(6));
    return same(pair.slice(pair.indexOf(':') + 1), password);
  } catch {
    return false;
  }
}

// ---------- розмітка ----------

const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
const n = (v: unknown): number => Number(v) || 0;
const int = (v: number): string => Math.round(v).toLocaleString('uk-UA');
const pct = (a: number, b: number): string => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—');
const mins = (sec: number): string => (sec < 60 ? `${Math.round(sec)} с` : `${(sec / 60).toFixed(1)} хв`);

/** Комірка таблиці: текст (екранується) або готова розмітка { html }. */
type Cell = string | number | { html: string };

function table(head: string[], rows: Cell[][], note = ''): string {
  if (!rows.length) return '<p class="empty">Даних ще немає</p>';
  return (
    (note ? `<p class="note">${note}</p>` : '') +
    '<div class="wrap"><table><thead><tr>' +
    head.map((h) => `<th>${esc(h)}</th>`).join('') +
    '</tr></thead><tbody>' +
    rows.map((r) => '<tr>' + r.map((c) => `<td>${typeof c === 'object' ? c.html : esc(c)}</td>`).join('') + '</tr>').join('') +
    '</tbody></table></div>'
  );
}

/** Таблиця згорнута під графіком — для точних чисел. */
const details = (inner: string): string => `<details><summary>Таблиця</summary>${inner}</details>`;

interface Bar {
  label: string;
  value: number;
  /** Текст праворуч від числа (частка тощо). */
  note?: string;
  /** Підказка при наведенні. */
  tip?: string;
}

/** Горизонтальні стовпчики: мітка — смуга — число. Один ряд, тож без легенди. */
function hbars(bars: Bar[], max = Math.max(1, ...bars.map((b) => b.value))): string {
  if (!bars.length) return '<p class="empty">Даних ще немає</p>';
  return (
    '<div class="hbars">' +
    bars
      .map((b) => {
        const w = (b.value / max) * 100;
        return `<div class="hb" title="${esc(b.tip ?? `${b.label}: ${int(b.value)}${b.note ? ' · ' + b.note : ''}`)}">
<span class="hb-l">${esc(b.label)}</span><span class="hb-t"><span class="hb-f" style="width:${w.toFixed(2)}%"></span></span>
<span class="hb-v">${int(b.value)}${b.note ? ` <small>${esc(b.note)}</small>` : ''}</span></div>`;
      })
      .join('') +
    '</div>'
  );
}

/** Вертикальні стовпчики по днях, два ряди стопкою (нові знизу). Легенда й підказки. */
function dayColumns(rows: Row[], href: (day: string) => string): string {
  if (!rows.length) return '<p class="empty">Даних ще немає</p>';
  const max = Math.max(1, ...rows.map((r) => n(r.sessions)));
  const cols = rows
    .map((r) => {
      const fresh = n(r.fresh);
      const other = Math.max(0, n(r.sessions) - fresh);
      const d = String(r.d);
      return `<a class="col" href="${esc(href(d))}" title="${esc(`${d}: ${int(n(r.sessions))} сесій, з них нових гравців ${int(fresh)} · відкрити цей день`)}">
<span class="col-v">${int(n(r.sessions))}</span>
<span class="col-s" style="height:${((other / max) * 100).toFixed(2)}%"></span>
<span class="col-n" style="height:${((fresh / max) * 100).toFixed(2)}%"></span>
<span class="col-d">${esc(d.slice(5))}</span></a>`;
    })
    .join('');
  return `<div class="legend"><span><i class="sw sw-n"></i>Сесії нових гравців</span><span><i class="sw sw-s"></i>Інші сесії</span></div>
<div class="cols">${cols}</div>`;
}

function tiles(items: Array<[string, string, string?]>): string {
  return (
    '<div class="tiles">' +
    items.map(([k, v, sub]) => `<div class="tile"><div class="tile-v">${esc(v)}</div><div class="tile-k">${esc(k)}</div>${sub ? `<div class="tile-s">${esc(sub)}</div>` : ''}</div>`).join('') +
    '</div>'
  );
}

const STYLE = `
:root{color-scheme:light;--bg:#f4f3ef;--surface:#fcfcfb;--ink:#0b0b0b;--ink2:#52514e;--muted:#6f6e69;--line:#e4e2dc;--grid:#ecebe6;
--s1:#2a78d6;--s1-soft:#a9c9f0;--accent:#1b6fb8}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark;--bg:#111110;--surface:#1a1a19;--ink:#f0efec;--ink2:#c3c2b7;
--muted:#9a998f;--line:#33322f;--grid:#262624;--s1:#3987e5;--s1-soft:#2c4a70;--accent:#6aa8f0}}
:root[data-theme="dark"]{color-scheme:dark;--bg:#111110;--surface:#1a1a19;--ink:#f0efec;--ink2:#c3c2b7;--muted:#9a998f;--line:#33322f;
--grid:#262624;--s1:#3987e5;--s1-soft:#2c4a70;--accent:#6aa8f0}
*{box-sizing:border-box}
body{margin:0;padding:16px;background:var(--bg);color:var(--ink);font:15px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1100px;margin:0 auto}h1{margin:0 0 12px;font-size:24px}
h2{margin:0 0 4px;font-size:18px}h3{margin:16px 0 6px;font-size:15px}
nav{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;margin:0 0 8px;color:var(--ink2)}
nav a,nav b{padding:3px 10px;border-radius:999px;border:1px solid var(--line);text-decoration:none;color:var(--ink2);font-size:13px}
nav b{background:var(--ink);color:var(--surface);border-color:var(--ink)}
section{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:16px;margin:16px 0}
.note,.empty{color:var(--muted);margin:2px 0 12px;font-size:13px}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin:16px 0}
.tile{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.tile-v{font-size:26px;font-weight:650;font-variant-numeric:tabular-nums}.tile-k{color:var(--ink2);font-size:13px}.tile-s{color:var(--muted);font-size:12px}
.hbars{display:grid;gap:6px}
.hb{display:grid;grid-template-columns:minmax(90px,220px) 1fr minmax(70px,auto);gap:10px;align-items:center;padding:2px 0}
.hb:hover .hb-f{filter:brightness(1.12)}.hb:hover .hb-l{color:var(--ink)}
.hb-l{color:var(--ink2);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hb-t{height:14px;background:var(--grid);border-radius:0 4px 4px 0}
.hb-f{display:block;height:100%;min-width:2px;background:var(--s1);border-radius:0 4px 4px 0}
.hb-v{font-variant-numeric:tabular-nums;font-size:13px;white-space:nowrap}.hb-v small{color:var(--muted)}
.legend{display:flex;gap:16px;font-size:13px;color:var(--ink2);margin:4px 0 8px}
.sw{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:-1px}
.sw-n,.col-n{background:var(--s1)}.sw-s,.col-s{background:var(--s1-soft)}
.cols{display:flex;align-items:stretch;gap:2px;height:200px;overflow-x:auto;padding-top:18px;border-bottom:1px solid var(--line)}
.col{position:relative;flex:1 0 18px;max-width:48px;display:flex;flex-direction:column;justify-content:flex-end;padding-bottom:18px}
.col:hover .col-n,.col:hover .col-s{filter:brightness(1.12)}a.col{text-decoration:none}
.col-s{display:block;border-radius:4px 4px 0 0;margin-bottom:2px}.col-n{display:block}
.col-s[style*="height:0.00%"]{margin:0}.col-s[style*="height:0.00%"]+.col-n{border-radius:4px 4px 0 0}
.col-v{position:absolute;top:-16px;left:0;right:0;text-align:center;font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums}
.col-d{position:absolute;bottom:0;left:0;right:0;text-align:center;font-size:11px;color:var(--muted)}
button{font:inherit;font-size:13px;padding:6px 14px;border-radius:999px;border:1px solid var(--accent);background:var(--surface);color:var(--accent);cursor:pointer}
button:hover:not(:disabled){background:var(--accent);color:var(--surface)}button:disabled{opacity:.6;cursor:default}
.lazy .note{margin-bottom:10px}div.lazy{margin-top:12px}.err{color:#c0392b}
details{margin-top:10px}summary{cursor:pointer;color:var(--accent);font-size:13px}
.wrap{overflow-x:auto;margin-top:8px}table{border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
th,td{border-bottom:1px solid var(--line);padding:5px 10px;text-align:right;white-space:nowrap}
th:first-child,td:first-child{text-align:left}th{color:var(--ink2);font-weight:600}
@media (max-width:600px){body{padding:12px}.hb{grid-template-columns:minmax(70px,120px) 1fr auto}.tile-v{font-size:22px}}
`;

// ---------- звіт ----------

/** Фільтр періоду, збірки, платформи й пристрою. ?1–?2 — час [від, до), ?3 — збірка, ?4 — платформа, ?5 — пристрій (1 телефон, 0 ПК; '' — усі). */
const W = () =>
  `ts >= ?1 AND ts < ?2 AND (?3 = '' OR ver = ?3) AND (?4 = '' OR plat = ?4)` +
  ` AND (?5 = '' OR ${DEV} = ?5)`;

type Href = { days?: number; day?: string; v?: string; p?: string; d?: string };

/** Що треба частинам звіту: запити з фільтром сторінки й посилання на неї. */
interface Ctx {
  q(sql: string, a?: unknown[]): Promise<Row[]>;
  /**
   * Медіани: vals — пари [ключ, значення] (SQL-вирази над ev, ver, gt, data); для кожного ключа окремо на кожному
   * пристрої (m: 0 ПК, 1 сенсорний) і всі разом (m = -1).
   */
  medians(where: string, vals: Array<[string, string]>): Promise<Row[]>;
  href(o: Href): string;
  day: string;
  ver: string;
}

/** Медіана з medians(): ключ k на пристрої m (-1 — усі разом); null — даних немає. */
const medOf = (rows: Row[], k: string, m = -1): number | null => {
  const r = rows.find((r) => String(r.k) === k && r.m !== null && Number(r.m) === m);
  return r ? n(r.v) : null;
};
/** Сума n у рядках пристрою m (і умови f). */
const devSum = (rows: Row[], m: number, f: (r: Row) => boolean = () => true) =>
  rows.filter((r) => r.m !== null && Number(r.m) === m && f(r)).reduce((a, r) => a + n(r.n), 0);
const secs = (v: number | null): string => (v === null ? '—' : v < 10 ? `${v.toFixed(1)} с` : mins(v));
const loadSec = (v: number | null): string => (v === null ? '—' : `${(v / 1000).toFixed(1)} с`);

/** Події, з яких складаються кроки DAY_STEPS і FUNNEL: фільтр за ними читає лише ці рядки через індекс (ev, ts). */
const DAY_EVS = `'start', 'run', 'end', 'buy'`;
const FUNNEL_EVS = `'start', 'ready', 'run', 'end', 'buy'`;

// ---------- частини, що вантажаться кнопкою ----------

async function daysPart(c: Ctx): Promise<string> {
  const [daily, play] = await Promise.all([
    c.q(`SELECT date(ts / 1000, 'unixepoch') AS d, SUM(ev = 'start') AS sessions,
           SUM(ev = 'start' AND ${J('new')} = 1) AS fresh, SUM(ev = 'start' AND ${J('new')} = 1 AND ${DEV} = 1) AS fresh_touch,
           ${DAY_STEPS.map(([, cond], i) => `SUM(${cond}) AS k${i}`).join(', ')}
         FROM events WHERE ${W()} AND ev IN (${DAY_EVS}) GROUP BY d ORDER BY d`),
    // Час у бою нового гравця — оцінка: id гравця немає, тож беремо найбільший save.time (gt) у кожній парі «день + країна»
    // і ділимо суму на кількість нових гравців. Точно, коли в країні за день один новий гравець; інакше — нижня межа.
    c.q(`SELECT d, SUM(m) AS gt, SUM(np) AS np FROM (
           SELECT date(ts / 1000, 'unixepoch') AS d, country, MAX(gt) AS m, SUM(ev = 'start' AND ${J('new')} = 1) AS np
           FROM events WHERE ${W()} GROUP BY d, country) WHERE np > 0 GROUP BY d`),
  ]);
  const playMap = new Map(play.map((r) => [String(r.d), n(r.np) ? n(r.gt) / n(r.np) : 0]));
  const dayRows: Cell[][] = daily.map((r) => {
    const d = String(r.d);
    const fresh = n(r.fresh);
    const touch = n(r.fresh_touch);
    return [
      d === c.day ? d : { html: `<a href="${esc(c.href({ day: d }))}">${esc(d)}</a>` },
      int(n(r.sessions)),
      int(fresh),
      `${int(fresh - touch)} / ${int(touch)}`,
      ...DAY_STEPS.map((_, i) => `${int(n(r[`k${i}`]))} · ${pct(n(r[`k${i}`]), fresh)}`),
      playMap.get(d) ? mins(playMap.get(d)!) : '—',
    ];
  });
  return table(
    ['День', 'Сесій', 'Нових', 'Нових: ПК / телефон', ...DAY_STEPS.map(([k]) => k), 'Час у бою нового'],
    dayRows,
    'Кроки — скільки разів уперше дійшли до кроку й частка від нових гравців того дня. ' +
      '«Час у бою нового» — оцінка (нижня межа) середнього загального часу в бою, бо id гравця немає.',
  );
}

async function fmPart(c: Ctx): Promise<string> {
  const { q, medians } = c;
  const [freshDev, bootDev, fmCnt, fmMed, fmRunB, ticks, tickState, exitFm] = await Promise.all([
    q(`SELECT ${DEV} AS m, COUNT(*) AS n FROM events WHERE ${W()} AND ev = 'start' AND ${J('new')} = 1 GROUP BY m`),
    q(`SELECT ev, ${DEV} AS m, COUNT(*) AS n FROM events WHERE ${W()} AND ev IN ('boot', 'ready') GROUP BY ev, m`),
    q(`SELECT ev, ${DEV} AS m, ${J('how')} AS how, COUNT(*) AS n FROM events
         WHERE ${W()} AND ev GLOB 'fm_*' AND ev != 'fm_tick' GROUP BY ev, m, how`),
    medians(`ev GLOB 'fm_*' AND ev != 'fm_tick'`, [['ev', J('t')]]),
    q(`SELECT ${DEV} AS m, ${fmBucket(J('t'))} AS b, COUNT(*) AS n FROM events WHERE ${W()} AND ev = 'fm_run' GROUP BY m, b`),
    q(`SELECT ${DEV} AS m, ${J('t')} AS t, COUNT(*) AS n, AVG(${J('kills')}) AS kills, SUM(${J('state')} = 'home') AS home,
         SUM(${J('idle')} >= 10) AS afk, AVG(${J('fps')}) AS fps, SUM(${J('fps')} < 30) AS slow
       FROM events WHERE ${W()} AND ev = 'fm_tick' GROUP BY m, t`),
    q(`SELECT ${DEV} AS m, ${J('t')} AS t, ${J('state')} AS st, COUNT(*) AS n FROM events WHERE ${W()} AND ev = 'fm_tick' GROUP BY m, t, st`),
    q(`SELECT m, b, COUNT(*) AS n, SUM(runs = 0 AND st = 'home') AS none, SUM(idle >= 10) AS afk FROM (
         SELECT ${DEV} AS m, ${fmBucket(J('ft'))} AS b, ${J('runs')} AS runs, ${J('state')} AS st, ${J('idle')} AS idle
         FROM events WHERE ${W()} AND ev = 'exit' AND ${J('ft')} IS NOT NULL) GROUP BY m, b`),
  ]);

  const freshBy = DEVS.map(([m]) => devSum(freshDev, m));
  const fmTiles = tiles(
    DEVS.flatMap(([m, d], i): Array<[string, string, string?]> => {
      const boot = devSum(bootDev, m, (r) => r.ev === 'boot');
      const ready = devSum(bootDev, m, (r) => r.ev === 'ready');
      const m1 = devSum(ticks, m, (r) => n(r.t) === 60);
      const run = devSum(fmCnt, m, (r) => r.ev === 'fm_run');
      return [
        [`${d}: відкрили → перший кадр`, boot ? pct(ready, boot) : '—', boot ? `${int(boot)} → ${int(ready)}` : ''],
        [`${d}: грали ≥ 1 хв`, pct(m1, freshBy[i]), `${int(m1)} з ${int(freshBy[i])} нових`],
        [`${d}: до першого забігу`, secs(medOf(fmMed, 'fm_run', m)), `медіана · почали ${int(run)} (${pct(run, freshBy[i])})`],
      ];
    }),
  );
  const hows = (ev: string): string =>
    DEVS.map(([m, d]) => {
      const list = fmCnt.filter((r) => r.ev === ev && r.how !== null && r.m !== null && Number(r.m) === m).sort((a, b) => n(b.n) - n(a.n));
      return list.length ? `${d}: ${list.map((r) => `${r.how} ${int(n(r.n))}`).join(', ')}` : '';
    })
      .filter(Boolean)
      .join(' · ') || '—';
  const fmSteps = table(
    ['Що зробили вперше', ...DEVS.map(([, d]) => `${d}: разів · від нових · медіана t`), 'Як'],
    FM.map(([ev, label]) => [
      label,
      ...DEVS.map(([m], i) => {
        const cnt = devSum(fmCnt, m, (r) => r.ev === ev);
        return cnt ? `${int(cnt)} · ${pct(cnt, freshBy[i])} · ${secs(medOf(fmMed, ev, m))}` : '—';
      }),
      hows(ev),
    ]),
    't — секунди від першого кадру. Як: забіг — tap (торкнувся поля) / key (пробіл, Enter), рух — keys / stick (джойстик пальцем чи мишею).',
  );
  const fmLabels = FM_EDGES.map((e, i) => `${i ? FM_EDGES[i - 1] : 0}–${e} с`).concat(`${FM_EDGES[FM_EDGES.length - 1]}+ с`);
  const fmLine = table(
    ['Інтервал', ...DEVS.flatMap(([, d]) => [`${d}: грають на кінець`, `${d}: вийшли`, `${d}: почали забіг`])],
    fmLabels.map((label, b) => [
      label,
      ...DEVS.flatMap(([m], i) => {
        const alive = b < FM_EDGES.length ? devSum(ticks, m, (r) => n(r.t) === FM_EDGES[b]) : null;
        const ex = exitFm.find((r) => r.m !== null && Number(r.m) === m && n(r.b) === b);
        const ran = devSum(fmRunB, m, (r) => n(r.b) <= b);
        return [
          alive === null ? '—' : `${int(alive)} · ${pct(alive, freshBy[i])}`,
          ex ? `${int(n(ex.n))} · без забігу ${int(n(ex.none))} · AFK ${int(n(ex.afk))}` : '0',
          `${int(ran)} · ${pct(ran, freshBy[i])}`,
        ];
      }),
    ]),
    'Грають — дійшли до зрізу на кінці інтервалу (вкладка відкрита). Вийшли — перший вихід нового гравця (сховав чи закрив вкладку) ' +
      'на цьому інтервалі; «без забігу» — так і не почав грати, AFK — 10+ с без вводу. Почали забіг — наростаючим підсумком.',
  );
  const fmTicks = DEVS.map(([m, d]) => {
    const rows = ticks.filter((r) => r.m !== null && Number(r.m) === m).sort((a, b) => n(a.t) - n(b.t));
    if (!rows.length) return '';
    return (
      `<h3>Зрізи · ${d}</h3>` +
      table(
        ['t', 'Грають', 'На головному', 'Сер. вбивств', 'AFK ≥ 10 с', 'Сер. FPS', 'FPS < 30', 'Екран'],
        rows.map((r) => {
          const sts = tickState
            .filter((x) => x.m !== null && Number(x.m) === m && n(x.t) === n(r.t))
            .sort((a, b) => n(b.n) - n(a.n))
            .slice(0, 4)
            .map((x) => `${x.st ?? '—'} ${int(n(x.n))}`)
            .join(', ');
          return [`${n(r.t)} с`, int(n(r.n)), `${int(n(r.home))} · ${pct(n(r.home), n(r.n))}`, n(r.kills).toFixed(1),
            `${int(n(r.afk))} · ${pct(n(r.afk), n(r.n))}`, int(n(r.fps)), `${int(n(r.slow))} · ${pct(n(r.slow), n(r.n))}`, sts || '—'];
        }),
      )
    );
  }).join('');
  return (
    '<section><h2>Перша хвилина нового гравця</h2><p class="note">Лише перша сесія нового гравця (ще без збереження). ' +
    'Частки — від нових гравців на пристрої за період. «Відкрили» — подія boot з index.html, ще до SDK і гри (усі гравці, не лише нові).</p>' +
    fmTiles +
    (fmCnt.length || ticks.length ? fmSteps + '<h3>Шкала 0–120 с</h3>' + fmLine + fmTicks : '<p class="empty">Даних ще немає</p>') +
    '</section>'
  );
}

async function verPart(c: Ctx): Promise<string> {
  const [vers, verMed] = await Promise.all([
    c.q(`SELECT ver, MAX(ts) AS last, SUM(ev = 'boot') AS boot, SUM(ev = 'ready') AS ready, SUM(ev = 'start' AND ${J('new')} = 1) AS fresh,
         SUM(ev = 'fm_run') AS run, SUM(ev = 'fm_tick' AND ${J('t')} = 60) AS m1,
         SUM(ev = 'exit' AND ${J('ft')} < 60) AS q1, SUM(${FUNNEL[5][1]}) AS s1, SUM(${FUNNEL[8][1]}) AS w1
       FROM events WHERE ${W()} GROUP BY ver ORDER BY last DESC LIMIT 10`),
    c.medians(`ev = 'fm_run'`, [['ver', J('t')]]),
  ]);
  return (
    '<section><h2>Збірки</h2><p class="note">Як змінюється перша хвилина й прогрес від збірки до збірки (найновіші — вгорі).</p>' +
    table(
      ['Збірка', 'Відкрили', 'Перший кадр', 'Нових', 'Почали забіг', 'Медіана до забігу', 'Грали ≥ 1 хв', 'Вийшли < 1 хв', 'Етап 1', 'Світ 1'],
      vers.map((r) => {
        const v = String(r.ver ?? '');
        const fresh = n(r.fresh);
        return [
          v === c.ver ? v || '—' : { html: `<a href="${esc(c.href({ v }))}">${esc(v || '—')}</a>` },
          n(r.boot) ? int(n(r.boot)) : '—',
          n(r.boot) ? `${int(n(r.ready))} · ${pct(n(r.ready), n(r.boot))}` : int(n(r.ready)),
          int(fresh),
          `${int(n(r.run))} · ${pct(n(r.run), fresh)}`,
          secs(medOf(verMed, v)),
          `${int(n(r.m1))} · ${pct(n(r.m1), fresh)}`,
          `${int(n(r.q1))} · ${pct(n(r.q1), fresh)}`,
          `${int(n(r.s1))} · ${pct(n(r.s1), fresh)}`,
          `${int(n(r.w1))} · ${pct(n(r.w1), fresh)}`,
        ];
      }),
    ) +
    '</section>'
  );
}

async function funnelPart(c: Ctx): Promise<string> {
  const fun = await c.q(`SELECT ${FUNNEL.map(([, cond], i) => `SUM(${cond}) AS s${i}`).join(', ')} FROM events WHERE ${W()} AND ev IN (${FUNNEL_EVS})`);
  const F = fun[0] ?? {};
  const steps = FUNNEL.map(([label], i) => ({ label, value: n(F[`s${i}`]) }));
  const start = steps[0].value;
  const funBars = steps.map((s, i) => ({
    ...s,
    note: i ? `${pct(s.value, start)} · від попер. ${pct(s.value, steps[i - 1].value)}` : '',
  }));
  return (
    '<section><h2>Воронка нових гравців</h2><p class="note">Скільки разів за період гравці вперше дійшли до кожного кроку (за збереженням гри). Id гравця немає: хто кинув до кроку й повернувся, на ранніх кроках рахується знову.</p>' +
    hbars(funBars) +
    details(table(['Крок', 'Разів', 'Від старту', 'Від попереднього'], steps.map((s, i) => [s.label, int(s.value), pct(s.value, start), i ? pct(s.value, steps[i - 1].value) : '—']))) +
    '</section>'
  );
}

async function stagesPart(c: Ctx): Promise<string> {
  const rows = await c.q(`SELECT stage, SUM(ev = 'run') AS runs, SUM(ev = 'end' AND ${J('won')} = 1) AS wins,
         SUM(ev = 'end' AND ${J('won')} = 0) AS losses, SUM(ev = 'end' AND ${J('quit')} = 1) AS quits, SUM(ev = 'boss') AS bosses,
         AVG(CASE WHEN ev = 'end' THEN ${J('t')} END) AS t, AVG(CASE WHEN ev = 'end' THEN ${J('lvl')} END) AS lvl,
         AVG(CASE WHEN ev = 'run' AND ${J('need')} > 0 THEN 1.0 * ${J('power')} / ${J('need')} END) AS ratio
       FROM events WHERE ${W()} AND ev IN ('run', 'end', 'boss') AND stage IS NOT NULL GROUP BY stage ORDER BY stage LIMIT 100`);
  return (
    '<section><h2>Етапи</h2><p class="note">Скільки забігів почали на кожному етапі і чим вони закінчились. ' +
    'Сила / потрібна — сила загону на старті забігу проти потрібної для етапу (1.0 — бот-симуляція зазвичай перемагає). ' +
    'Багато поразок при силі < 1 — гравці не знають, що треба прокачатись; при силі ≥ 1 — етап заважкий.</p>' +
    hbars(rows.map((r) => ({ label: `Етап ${r.stage}`, value: n(r.runs), note: `перемог ${pct(n(r.wins), n(r.wins) + n(r.losses))}` }))) +
    details(
      table(
        ['Етап', 'Забігів', 'Перемог', 'Поразок', 'Вийшли з паузи', 'Дійшли до боса', 'Сер. тривалість', 'Сер. рівень', 'Сила / потрібна'],
        rows.map((r) => [
          String(r.stage),
          int(n(r.runs)),
          int(n(r.wins)),
          int(n(r.losses)),
          int(n(r.quits)),
          `${int(n(r.bosses))} · ${pct(n(r.bosses), n(r.runs))}`,
          r.t === null ? '—' : mins(n(r.t)),
          r.lvl === null ? '—' : n(r.lvl).toFixed(1),
          r.ratio === null ? '—' : n(r.ratio).toFixed(2),
        ]),
      ),
    ) +
    '</section>'
  );
}

async function sessionsPart(c: Ctx): Promise<string> {
  const [dur, exits] = await Promise.all([
    // Тривалість сесії — з exit (секунди від відкриття сторінки до моменту, коли вкладку сховали чи закрили)
    c.q(`SELECT CASE WHEN d < 60 THEN 0 WHEN d < 300 THEN 1 WHEN d < 900 THEN 2 WHEN d < 1800 THEN 3 WHEN d < 3600 THEN 4 ELSE 5 END AS b,
         COUNT(*) AS n FROM (SELECT json_extract(data, '$.sec') AS d FROM events WHERE ${W()} AND ev = 'exit') GROUP BY b`),
    c.q(`SELECT json_extract(data, '$.last') AS last, json_extract(data, '$.state') AS st, COUNT(*) AS n FROM events WHERE ${W()} AND ev = 'exit'
       GROUP BY last, st ORDER BY n DESC LIMIT 15`),
  ]);
  const durLabels = ['< 1 хв', '1–5 хв', '5–15 хв', '15–30 хв', '30–60 хв', '60+ хв'];
  const durMap = new Map(dur.map((r) => [n(r.b), n(r.n)]));
  const durTotal = [...durMap.values()].reduce((a, b) => a + b, 0);
  const exitTotal = exits.reduce((a, r) => a + n(r.n), 0);
  return (
    '<section><h2>Тривалість сесії</h2><p class="note">Від відкриття гри до моменту, коли вкладку сховали чи закрили (подія exit; якщо гравець повертався, сесія рахується кілька разів).</p>' +
    hbars(durLabels.map((label, i) => ({ label, value: durMap.get(i) ?? 0, note: pct(durMap.get(i) ?? 0, durTotal) }))) +
    '</section>' +
    '<section><h2>Остання подія сесії</h2><p class="note">Що гравець зробив останнім і на якому екрані був, коли сховав чи закрив гру. «start» чи «ready» — пішов, не почавши грати.</p>' +
    hbars(exits.map((r) => ({ label: `${r.last ?? '—'} · ${r.st ?? '—'}`, value: n(r.n), note: pct(n(r.n), exitTotal) }))) +
    '</section>'
  );
}

async function perksPart(c: Ctx): Promise<string> {
  const perks = await c.q(`SELECT ${J('id')} AS id, COUNT(*) AS n, AVG(${J('lvl')}) AS lvl FROM events WHERE ${W()} AND ev = 'perk'
       GROUP BY id ORDER BY n DESC`);
  const total = perks.reduce((a, r) => a + n(r.n), 0);
  return (
    '<section><h2>Уміння в забігу</h2><p class="note">Що гравці обирають, коли їм пропонують три вміння (частка від усіх виборів).</p>' +
    hbars(perks.map((r) => ({ label: String(r.id), value: n(r.n), note: pct(n(r.n), total) }))) +
    details(table(['Вміння', 'Разів', 'Сер. рівень забігу'], perks.map((r) => [String(r.id), int(n(r.n)), n(r.lvl).toFixed(1)]))) +
    '</section>'
  );
}

async function moneyPart(c: Ctx): Promise<string> {
  const [buys, ads] = await Promise.all([
    c.q(`SELECT ${J('item')} AS item, COUNT(*) AS n, SUM(${J('evolved')}) AS evo, MAX(${J('lvl')}) AS top,
         AVG(${J('cost')}) AS cost, AVG(gt) AS gt FROM events WHERE ${W()} AND ev = 'buy' GROUP BY item ORDER BY n DESC`),
    c.q(`SELECT json_extract(data, '$.type') AS type, json_extract(data, '$.place') AS place, COUNT(*) AS n,
         SUM(json_extract(data, '$.ok')) AS ok FROM events WHERE ${W()} AND ev = 'ad' GROUP BY type, place ORDER BY n DESC`),
  ]);
  return (
    '<section><h2>Прокачка</h2>' +
    hbars(buys.map((r) => ({ label: String(r.item), value: n(r.n), note: n(r.evo) ? `нових пушок: ${int(n(r.evo))}` : '' }))) +
    details(
      table(
        ['Що', 'Разів', 'Найвищий рівень', 'Сер. ціна', 'Сер. час у бою'],
        buys.map((r) => [String(r.item), int(n(r.n)), int(n(r.top)), int(n(r.cost)), mins(n(r.gt))]),
      ),
    ) +
    '</section>' +
    '<section><h2>Реклама</h2><p class="note">Досмотрено — реклама завершилась успішно (для rewarded — гравець отримав нагороду). На Basic Launch реклама вимкнена.</p>' +
    hbars(ads.map((r) => ({ label: `${r.type} · ${r.place}`, value: n(r.n), note: `досмотрено ${pct(n(r.ok), n(r.n))}` }))) +
    '</section>'
  );
}

/** Завантаження до першого кадру за кошиками й пристроями (лише події ready). */
const loadQuery = (c: Ctx) =>
  c.q(`SELECT CASE WHEN m = 1 THEN 'телефон' ELSE 'ПК' END AS dev,
         CASE WHEN ms < 3000 THEN 0 WHEN ms < 6000 THEN 1 WHEN ms < 10000 THEN 2 WHEN ms < 20000 THEN 3 ELSE 4 END AS b,
         COUNT(*) AS n, AVG(ms) AS avg
       FROM (SELECT ${DEV} AS m, json_extract(data, '$.ms') AS ms FROM events WHERE ${W()} AND ev = 'ready') GROUP BY dev, b`);
/** Медіани завантаження: усього й по етапах. */
const loadMedQuery = (c: Ctx) => c.medians(`ev = 'ready'`, ['ms', 'js', 'sdk', 'lang'].map((k) => [`'${k}'`, J(k)]));

async function loadPart(c: Ctx): Promise<string> {
  const [load, loadMed] = await Promise.all([loadQuery(c), loadMedQuery(c)]);
  const loadLabels = ['< 3 с', '3–6 с', '6–10 с', '10–20 с', '20+ с'];
  return (
    '<section><h2>Завантаження до першого кадру</h2>' +
    ['ПК', 'телефон']
      .map((dev) => {
        const rows = load.filter((r) => r.dev === dev);
        const total = rows.reduce((a, r) => a + n(r.n), 0);
        if (!total) return '';
        const avg = rows.reduce((a, r) => a + n(r.avg) * n(r.n), 0) / total;
        const by = new Map(rows.map((r) => [n(r.b), n(r.n)]));
        const m = dev === 'ПК' ? 0 : 1;
        return `<h3>${dev} · медіана ${loadSec(medOf(loadMed, 'ms', m))} · середнє ${(avg / 1000).toFixed(1)} с</h3>` + hbars(loadLabels.map((label, i) => ({ label, value: by.get(i) ?? 0, note: pct(by.get(i) ?? 0, total) })));
      })
      .join('') +
    (load.length ? '' : '<p class="empty">Даних ще немає</p>') +
    (medOf(loadMed, 'sdk') !== null
      ? '<h3>Етапи (медіана)</h3>' +
        table(
          ['Етап', ...DEVS.map(([, d]) => d)],
          ([['js', 'Бандл гри запустився (від відкриття)'], ['sdk', 'Чекали SDK'], ['lang', 'Мова'], ['ms', 'Усього до першого кадру']] as Array<[string, string]>).map(
            ([k, label]) => [label, ...DEVS.map(([m]) => loadSec(medOf(loadMed, k, m)))],
          ),
        )
      : '') +
    '</section>'
  );
}

async function miscPart(c: Ctx): Promise<string> {
  const [probs, countries, all] = await Promise.all([
    c.q(`SELECT ev, COUNT(*) AS n FROM events WHERE ${W()} AND ev IN ('boot_fail', 'gl_lost', 'reset') GROUP BY ev`),
    c.q(`SELECT country, COUNT(*) AS sessions, SUM(COUNT(*)) OVER () AS total FROM events WHERE ${W()} AND ev = 'start'
         GROUP BY country ORDER BY sessions DESC LIMIT 15`),
    c.q(`SELECT ev, COUNT(*) AS n FROM events WHERE ${W()} GROUP BY ev ORDER BY n DESC`),
  ]);
  const probNames: Record<string, string> = { boot_fail: 'Гра не завантажилась', gl_lost: 'Втрачено WebGL', reset: 'Почали заново' };
  return (
    '<section><h2>Проблеми й скидання</h2>' +
    table(['Подія', 'Разів'], probs.map((r) => [probNames[String(r.ev)] ?? String(r.ev), int(n(r.n))])) +
    '</section><section><h2>Країни</h2><p class="note">Сесій за країною (визначає Cloudflare; IP не зберігаємо).</p>' +
    hbars(countries.map((r) => ({ label: String(r.country ?? '—'), value: n(r.sessions), note: pct(n(r.sessions), n(r.total)) }))) +
    '</section><section><h2>Усі події</h2>' +
    table(['Подія', 'Разів'], all.map((r) => [String(r.ev), int(n(r.n))])) +
    '</section>'
  );
}

interface Part {
  title: string;
  note: string;
  /** Читає всі події за період (без індексу за назвою події) — найдорожче для ліміту D1. */
  heavy?: boolean;
  run(c: Ctx): Promise<string>;
}
/** Частини, що вантажаться кнопкою (?part=…), у порядку на сторінці; days — під графіком «По днях». */
const PARTS = new Map<string, Part>([
  ['days', { title: 'Таблиця по днях', note: 'Кроки воронки за кожен день і час у бою нового гравця.', heavy: true, run: daysPart }],
  ['fm', { title: 'Перша хвилина нового гравця', note: 'Що роблять нові гравці в перші 2 хвилини, ПК і телефон окремо.', run: fmPart }],
  ['ver', { title: 'Збірки', note: 'Перша хвилина й прогрес від збірки до збірки.', heavy: true, run: verPart }],
  ['funnel', { title: 'Воронка', note: 'Скільки нових гравців дійшли до кожного кроку гри.', run: funnelPart }],
  ['stages', { title: 'Етапи', note: 'Забіги, перемоги й поразки на кожному етапі, сила загону проти потрібної.', run: stagesPart }],
  ['sessions', { title: 'Тривалість і остання подія сесії', note: 'Скільки триває сесія і що гравець робив перед виходом.', run: sessionsPart }],
  ['perks', { title: 'Уміння в забігу', note: 'Які вміння обирають найчастіше.', run: perksPart }],
  ['money', { title: 'Прокачка й реклама', note: 'Що прокачують і як досмотрюють рекламу.', run: moneyPart }],
  ['load', { title: 'Завантаження до першого кадру', note: 'Кошики часу й етапи завантаження, ПК і телефон.', run: loadPart }],
  ['misc', { title: 'Проблеми, країни, усі події', note: 'Збої, країни сесій і лічильники всіх подій.', heavy: true, run: miscPart }],
]);

/** Місце під частину з кнопкою; натискання підвантажує її й замінює цей блок. */
function lazy(id: string, inline = false): string {
  const p = PARTS.get(id)!;
  const cost = p.heavy ? ' Читає всі події за період — найдорожче для денного ліміту бази.' : '';
  const btn = `<button type="button" data-load="${id}">${inline ? esc(`Показати: ${p.title.toLowerCase()}`) : 'Показати'}</button>`;
  return inline
    ? `<div class="lazy" data-part="${id}">${btn}<p class="note">${esc(p.note + cost)}</p></div>`
    : `<section class="lazy" data-part="${id}"><h2>${esc(p.title)}</h2><p class="note">${esc(p.note + cost)}</p>${btn}</section>`;
}

/** Підвантаження частин: та сама адреса з ?part=…; браузер сам додає пароль Basic. Без бібліотек. */
const SCRIPT = `
async function loadPart(el) {
  var b = el.querySelector('button');
  if (!b || b.disabled) return;
  b.disabled = true; b.textContent = 'Завантаження…';
  var u = new URL(location.href); u.searchParams.set('part', el.dataset.part);
  try {
    var r = await fetch(u, { credentials: 'same-origin' });
    var t = await r.text();
    if (!r.ok) throw new Error(t || r.status);
    el.outerHTML = t;
  } catch (e) {
    b.disabled = false; b.textContent = 'Спробувати ще';
    var p = el.querySelector('.err') || el.appendChild(document.createElement('p'));
    p.className = 'note err'; p.textContent = 'Не вдалося: ' + (e && e.message ? e.message : e);
  }
}
document.addEventListener('click', async function (e) {
  var b = e.target.closest('button[data-load]');
  if (!b) return;
  if (b.dataset.load === 'all') {
    b.disabled = true;
    for (var el of Array.from(document.querySelectorAll('[data-part]'))) await loadPart(el);
    b.remove();
  } else loadPart(b.closest('[data-part]'));
});
`;

export async function report(req: Request, env: ReportEnv): Promise<Response> {
  if (!env.REPORT_PASSWORD) return new Response(null, { status: 404 });
  if (!authorized(req, env.REPORT_PASSWORD)) {
    return new Response('Потрібен пароль', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="blaster-squad"' } });
  }
  const url = new URL(req.url);
  const days = Math.min(90, Math.max(1, Math.floor(Number(url.searchParams.get('days')) || 7)));
  const vRaw = url.searchParams.get('v') ?? '';
  const ver = /^[\w.-]{1,40}$/.test(vRaw) ? vRaw : '';
  // Один календарний день (UTC) замість періоду: ?day=2026-12-07
  const dRaw = url.searchParams.get('day') ?? '';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(dRaw) && !Number.isNaN(Date.parse(dRaw)) ? dRaw : '';
  const pRaw = url.searchParams.get('p') ?? '';
  const plat = /^[a-z]{1,20}$/.test(pRaw) ? pRaw : '';
  // Пристрій: ?d=pc | phone
  const dev = ({ pc: 'pc', phone: 'phone' } as Record<string, string>)[url.searchParams.get('d') ?? ''] ?? '';
  const from = day ? Date.parse(day) : Date.now() - days * 86_400_000;
  const to = day ? from + 86_400_000 : Date.now() + 60_000;

  const args = [from, to, ver, plat, dev ? (dev === 'phone' ? 1 : 0) : ''];
  /** Посилання на цей звіт зі зміненими параметрами. */
  const href = (o: Href) => {
    const s = new URLSearchParams();
    const d = o.day ?? day;
    if (d) s.set('day', d);
    else s.set('days', String(o.days ?? days));
    if (o.v ?? ver) s.set('v', o.v ?? ver);
    if (o.p ?? plat) s.set('p', o.p ?? plat);
    if (o.d ?? dev) s.set('d', o.d ?? dev);
    return '?' + s.toString();
  };
  const q = (sql: string, a: unknown[] = args) =>
    env.DB.prepare(sql.replace(/\s+/g, ' '))
      .bind(...a)
      .all()
      .then((r) => r.results);
  const medians = (where: string, vals: Array<[string, string]>) =>
    q(`WITH s AS (SELECT ${DEV} AS m, ev, ver, gt, data FROM events WHERE ${W()} AND ${where}),
       a AS (${vals.map(([k, v]) => `SELECT ${k} AS k, m, ${v} AS v FROM s`).join(' UNION ALL ')}),
       b AS (SELECT k, m, v FROM a WHERE v IS NOT NULL UNION ALL SELECT k, -1, v FROM a WHERE v IS NOT NULL),
       r AS (SELECT k, m, v, ROW_NUMBER() OVER (PARTITION BY k, m ORDER BY v) AS i, COUNT(*) OVER (PARTITION BY k, m) AS c FROM b)
       SELECT k, m, v FROM r WHERE i = c / 2 + 1`);
  const c: Ctx = { q, medians, href, day, ver };

  // Одна частина сторінки (кнопка «Показати»): лише її розмітка й лише її запити
  const partId = url.searchParams.get('part');
  if (partId !== null) {
    const part = PARTS.get(partId);
    if (!part) return new Response(null, { status: 404 });
    try {
      return new Response(await part.run(c), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    } catch (e) {
      return new Response(e instanceof Error ? e.message : String(e), { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
  }

  let body: string;
  try {
    // Основне — лише запити, що йдуть індексом (ev, ts) по кількох видах подій; решта — кнопками нижче
    const [sum, runs, med, gt, gtMed, loadMed, load, daily, versions] = await Promise.all([
      q(`SELECT COUNT(*) AS sessions, SUM(${J('new')} = 1) AS fresh FROM events WHERE ${W()} AND ev = 'start'`),
      q(`SELECT SUM(ev = 'run') AS runs, SUM(ev = 'end' AND ${J('won')} = 1) AS wins, SUM(ev = 'end' AND ${J('won')} = 0) AS losses
         FROM events WHERE ${W()} AND ev IN ('run', 'end')`),
      q(`WITH s AS (SELECT json_extract(data, '$.sec') AS d FROM events WHERE ${W()} AND ev = 'exit')
         SELECT d FROM s ORDER BY d LIMIT 1 OFFSET (SELECT COUNT(*) / 2 FROM s)`),
      q(`SELECT AVG(gt) AS avg, COUNT(*) AS n FROM events WHERE ${W()} AND ev = 'exit' AND gt IS NOT NULL`),
      medians(`ev = 'exit'`, [[`'gt'`, 'gt']]),
      loadMedQuery(c),
      loadQuery(c),
      q(`SELECT date(ts / 1000, 'unixepoch') AS d, COUNT(*) AS sessions, SUM(${J('new')} = 1) AS fresh
         FROM events WHERE ${W()} AND ev = 'start' GROUP BY d ORDER BY d`),
      q(`SELECT ver, COUNT(*) AS n, MAX(ts) AS last FROM events WHERE ts > ?1 AND ev = 'start'
           GROUP BY ver ORDER BY last DESC LIMIT 8`, [Date.now() - 90 * 86_400_000]),
    ]);

    // --- плитки ---
    const S = sum[0] ?? {};
    const sessions = n(S.sessions);
    const fresh = n(S.fresh);
    const R = runs[0] ?? {};
    const loadAll = load.reduce((a, r) => a + n(r.n), 0);
    const loadAvg = loadAll ? load.reduce((a, r) => a + n(r.avg) * n(r.n), 0) / loadAll : 0;
    const head = tiles([
      ['Сесій', int(sessions), `нових гравців: ${int(fresh)}`],
      ['Забігів', int(n(R.runs)), `перемог ${pct(n(R.wins), n(R.wins) + n(R.losses))} · ${sessions ? (n(R.runs) / sessions).toFixed(1) : '—'} за сесію`],
      ['Медіана сесії', med[0] ? mins(n(med[0].d)) : '—'],
      ['Час у бою при виході', medOf(gtMed, 'gt') !== null ? mins(medOf(gtMed, 'gt')!) : '—', gt[0]?.n ? `загальний, медіана · середнє ${mins(n(gt[0].avg))}` : 'загальний, медіана'],
      ['Завантаження', loadSec(medOf(loadMed, 'ms')), `до першого кадру, медіана` + (loadAll ? ` · середнє ${(loadAvg / 1000).toFixed(1)} с` : '')],
    ]);

    // --- по днях ---
    const dailyHtml =
      '<section><h2>По днях (UTC)</h2><p class="note">Сесія — одне відкриття гри. Новий гравець — ще не мав збереження. ' +
      'Натисни на день (стовпчик), щоб побачити весь звіт лише за нього. День — за UTC (у Києві з 02:00 до 02:00).</p>' +
      dayColumns(daily, (d) => href({ day: d })) +
      lazy('days', true) +
      '</section>';

    // --- навігація ---
    const link = (on: boolean, to: string, label: string) => (on ? `<b>${esc(label)}</b>` : `<a href="${esc(to)}">${esc(label)}</a>`);
    // Останні 7 календарних днів (UTC), найновіший — першим
    const lastDays = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10));
    const plats: Array<[string, string]> = [['', 'усі'], ['crazygames', 'CrazyGames'], ['itch', 'itch.io'], ['web', 'сайт']];
    const nav =
      `<nav>Період: ${[1, 7, 30, 90].map((d) => link(!day && d === days, href({ days: d, day: '' }), `${d} дн.`)).join('')}</nav>` +
      `<nav>День: ${lastDays.map((d, i) => link(d === day, href({ day: d }), i === 0 ? 'сьогодні' : i === 1 ? 'вчора' : d.slice(5))).join('')}</nav>` +
      `<nav>Платформа: ${plats.map(([p, label]) => link(p === plat, href({ p }), label)).join('')}</nav>` +
      `<nav>Пристрій: ${([['', 'усі'], ['pc', 'ПК'], ['phone', 'телефон']] as Array<[string, string]>).map(([d, label]) => link(d === dev, href({ d }), label)).join('')}</nav>` +
      `<nav>Збірка: ${link(!ver, href({ v: '' }), 'усі')}${versions.map((r) => link(String(r.ver) === ver, href({ v: String(r.ver) }), `${r.ver} (${int(n(r.n))})`)).join('')}</nav>` +
      (day ? `<p class="note">Показано лише ${esc(day)} (UTC).</p>` : '');

    const more =
      '<p class="note">Нижче — розділи, що вантажаться кнопкою: кожен перегляд читає базу, а денний ліміт безкоштовного D1 — 5 млн рядків. ' +
      '<button type="button" data-load="all">Показати все</button></p>' +
      [...PARTS.keys()].filter((id) => id !== 'days').map((id) => lazy(id)).join('');

    body = nav + head + dailyHtml + more;
  } catch (e) {
    body = `<p>Не вдалося отримати дані: ${esc(e instanceof Error ? e.message : e)}</p>`;
  }
  const html = `<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Blaster Squad · аналітика</title><style>${STYLE}</style></head>
<body><main><h1>Blaster Squad · аналітика</h1>${body}</main><script>${SCRIPT}</script></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
