/** Екрани: головний (прокачка, лінійка зброї, сила), пауза, вибір уміння, підсумок, воскресіння, нова зброя. */
import {
  CFG,
  COIN_COLORS,
  FIRE_COLORS,
  fmt,
  GUN_IDS,
  gunAt,
  GUNS,
  PERKS,
  RANK_COLORS,
  SHOP_IDS,
  stageBosses,
  stageKind,
  stageWave,
  stageWorld,
  UPG,
  upgMax,
  type GunId,
  type PerkId,
  type UpgId,
} from './config';
import { el } from './hud';
import { T } from './i18n';
import { ico } from './icons';
import { platform } from './platform';
import logoUrl from './assets/logo.webp';
import { buy, canBuy, claimDaily, dailyCoins, dailyDue, dailyGun, evolving, meta, save, squadPower, stagePower, upgCost } from './save';

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const SHOP_ICON: Record<UpgId, string> = { gun: 'ico_dmg', fire: 'up_fire', squad: 'up_squad', coin: 'up_income' };
/** Тесла б'є першого й стрибає ще 3 рази (game.ts: chain(first, dmg, 3 + mods.multi)) */
const TESLA_HITS = 4;

/** Чим пушка особлива — з її характеристик: [іконка, текст] */
function gunTraits(g: GunId): [string, string][] {
  const D = GUNS[g];
  const n = (s: string, v: number) => s.replace('{n}', String(v));
  const out: [string, string][] = [];
  if (D.attack === 'rocket') out.push(['gun_bazooka', T.trait.rockets]);
  if (D.attack === 'plasma') out.push(['gun_plasma', T.trait.plasma]);
  if (D.attack === 'flame') out.push(['gun_flamer', T.trait.burn]);
  if (D.attack === 'zap') out.push(['perk_storm', n(T.trait.chain, TESLA_HITS)]);
  if (D.fireCd <= 0.35) out.push(['perk_rapid', T.trait.rapid]);
  if (D.fireCd >= 1 && D.pellets === 1) out.push(['ico_dmg', T.trait.heavy]);
  if (D.pellets > 1) out.push(['perk_multi', n(T.trait.pellets, D.pellets)]);
  if (D.pierce > 0) out.push(['perk_pierce', n(T.trait.pierce, D.pierce)]);
  if (D.splash > 0) out.push(['perk_boom', T.trait.splash]);
  if (D.range >= 11) out.push(['perk_crit', T.trait.range]);
  return out;
}

export interface UiActions {
  resume(): void;
  home(): void;
  toggleSound(): void;
  /** Змінено налаштування (гучність, графіка, колір загону) — застосувати й зберегти */
  settings(): void;
  /** Куплено рівень — оновити загін на екрані; evolved — пушка еволюціонувала в нову */
  bought(id: UpgId, evolved: boolean): void;
  sfx(name: string): void;
  /** Обрано вміння на новому рівні */
  pick(id: PerkId): void;
  /** Підсумок закрито (double — після реклами x2) */
  done(double: boolean): void;
  /** Воскресіння: true — за рекламу, false — відмовився */
  revive(yes: boolean): void;
}

export interface ResultData {
  won: boolean;
  world: boolean;
  coins: number;
  kills: number;
  level: number;
  combo: number;
  record: boolean;
  /** Чи доступна реклама за x2 */
  canDouble: boolean;
}

/** Спільна політика конфіденційності ігор Kosmo Games (джерело — у репозиторії Sky Post) */
const PRIVACY_URL = 'https://kosmogames.pages.dev/privacy';

type Screen = 'home' | 'pause' | 'levelup' | 'result' | 'revive' | 'unlock' | null;

/** Картинка пушки */
const img = (src: string, cls = 'g-img') => `<img class="${cls}" src="${src}" alt="" draggable="false">`;

/**
 * Назва на картці магазину не обрізається «…»: трохи задовга — менший шрифт,
 * набагато довша й має пробіл чи дефіс — два рядки (у деяких мовах назви зброї вдвічі ширші за картку).
 */
function fitName(n: HTMLElement) {
  n.style.fontSize = '';
  n.classList.remove('two');
  const w = n.clientWidth;
  if (!w || n.scrollWidth <= w) return;
  const base = parseFloat(getComputedStyle(n).fontSize);
  let size = base * (w / n.scrollWidth);
  if (size < base * 0.7 && /[\s-]/.test(n.textContent ?? '')) {
    n.classList.add('two');
    size = base * 0.85;
    n.style.fontSize = `${size}px`;
    // найдовше слово однаково ширше за картку — зменшити ще
    if (n.scrollWidth > w) size *= w / n.scrollWidth;
  }
  n.style.fontSize = `${size * 0.98}px`;
}

export class Ui {
  private root: HTMLElement;
  private scr: Record<Exclude<Screen, null>, HTMLElement>;
  private a: UiActions;
  private reviveT = 0;
  /** Вікно налаштувань — поверх головного екрана чи паузи */
  private set: HTMLElement;
  /** Іконки пушок (рендер моделей) */
  private icons: Record<GunId, string>;

  constructor(parent: HTMLElement, a: UiActions, icons: Record<GunId, string>) {
    this.a = a;
    this.icons = icons;
    this.root = el('div', 'ui');
    parent.appendChild(this.root);
    this.scr = {
      home: el('div', 'screen home'),
      pause: el('div', 'screen pause'),
      levelup: el('div', 'screen levelup'),
      result: el('div', 'screen result'),
      revive: el('div', 'screen revive'),
      unlock: el('div', 'screen unlock'),
    };
    this.root.append(...Object.values(this.scr));
    this.set = el('div', 'screen settings');
    this.set.hidden = true;
    this.root.appendChild(this.set);
    // Кнопки не мають запускати гру чи джойстик
    this.root.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) e.stopPropagation();
    });
    this.render();
    this.show(null);
  }

  /** Перемалювати тексти (після зміни мови) */
  render(): void {
    const home = this.scr.home;
    home.innerHTML = `
      <div class="h-top">
        <div class="h-left">
          <button class="btn small sound"></button>
          <button class="btn small gear" aria-label="${T.settings.title}">⚙</button>
          <button class="btn small info" aria-label="${T.info.title}">?</button>
        </div>
        <div class="h-world">
          <img class="logo" src="${logoUrl}" alt="Blaster Squad" draggable="false">
          <div class="track"></div>
          <div class="h-sub"><b class="h-wave"></b><span class="h-power"></span></div>
        </div>
        <span class="pill h-coins"><i class="coin"></i><b></b><em class="gain"></em></span>
      </div>
      <div class="h-bottom">
        <div class="tap">${ico('ico_tap')} ${T.tap}</div>
        <div class="cards"><span class="h-hint">${ico('ico_up')} ${T.weak}</span></div>
      </div>
      ${platform.externalLinks ? `<a class="h-privacy" href="${PRIVACY_URL}" target="_blank" rel="noopener">Privacy</a>` : ''}`;
    this.scr.pause.innerHTML = `
      <div class="panel">
        <h2>${T.paused}</h2>
        <button class="btn big resume">${ico('ico_play')} ${T.resume}</button>
        <div class="row"><button class="btn small sound"></button><button class="btn small gear" aria-label="${T.settings.title}">⚙</button><button class="btn small info" aria-label="${T.info.title}">?</button><button class="btn small to-home">${T.menu}</button></div>
        ${platform.externalLinks ? `<a class="privacy" href="${PRIVACY_URL}" target="_blank" rel="noopener">Privacy</a>` : ''}
      </div>`;

    const on = (sel: string, fn: () => void) =>
      this.root.querySelectorAll<HTMLElement>(sel).forEach((b) =>
        b.addEventListener('click', () => {
          this.a.sfx('click');
          fn();
        }),
      );
    on('.resume', () => this.a.resume());
    on('.to-home', () => this.a.home());
    on('.sound', () => {
      this.a.toggleSound();
      this.refresh();
    });
    on('.gear', () => this.openSettings());
    on('.info', () => this.openInfo());

    const box = home.querySelector('.cards')!;
    for (const id of SHOP_IDS) {
      const c = el('button', `card c-${id}`);
      c.dataset.id = id;
      c.innerHTML = `<span class="c-ico"></span><b class="c-name">${T.shop[id]}</b><span class="c-pips"></span><span class="c-up"></span><span class="c-cost"></span>`;
      c.addEventListener('click', () => {
        const before = meta();
        const evo = id === 'gun' && evolving();
        if (buy(id)) {
          this.a.sfx('buy');
          c.classList.remove('bought');
          void c.offsetWidth;
          c.classList.add('bought');
          this.a.bought(id, evo);
          const after = meta();
          // Новий рівень вигляду — помітний напис
          const tierUp =
            (id === 'fire' && after.fireTier > before.fireTier) || (id === 'squad' && after.rank > before.rank) || (id === 'coin' && after.coinTier > before.coinTier);
          this.floatUp(c, id === 'squad' && after.rank > before.rank ? `${ico('star')} ${T.newRank}` : tierUp ? ico('star').repeat(3) : `${ico(SHOP_ICON[id])} +1`);
        } else this.a.sfx('deny');
        this.refresh();
      });
      box.appendChild(c);
    }
    // Ширина картки залежить від екрана — після зміни розміру назви підганяються знову
    new ResizeObserver(() => box.querySelectorAll<HTMLElement>('.c-name').forEach(fitName)).observe(box);
    this.refresh();
  }

  /** Налаштування: гучність музики й ефектів, якість графіки, колір загону (кольори відкриваються званнями) */
  openSettings(): void {
    const s = this.set;
    const rank = meta().rank;
    const S = T.settings;
    const slider = (id: 'music' | 'sfx', label: string) =>
      `<label class="st-row"><span>${label}</span><input type="range" min="0" max="100" step="5" value="${save[id]}" data-k="${id}"><b>${save[id]}</b></label>`;
    // «Авто» — колір за званням: райдужне коло з усіх кольорів, щоб не плутати з першим кольором
    const ring = RANK_COLORS.map((c) => hex(c)).join(', ');
    let sw = `<button class="sw auto${save.color < 0 ? ' on' : ''}" data-c="-1" style="--ring: conic-gradient(${ring}, ${hex(RANK_COLORS[0])})" title="${S.colorHint}">${ico(`rank_${Math.min(rank, 8)}`)}</button>`;
    RANK_COLORS.forEach((c, i) => {
      const open = i <= rank;
      sw += `<button class="sw${save.color === i ? ' on' : ''}${open ? '' : ' locked'}" data-c="${i}" style="--c:${hex(c)}" title="${T.rank[i]}">${open ? '' : ico(`rank_${i}`)}</button>`;
    });
    s.innerHTML = `
      <div class="panel st">
        <h2>${S.title}</h2>
        ${slider('music', S.music)}
        ${slider('sfx', S.sfx)}
        <div class="st-row"><span>${S.gfx}</span><div class="seg"><button class="btn small q${save.gfx === 'high' ? ' on' : ''}" data-q="high">${S.high}</button><button class="btn small q${save.gfx === 'low' ? ' on' : ''}" data-q="low">${S.low}</button></div></div>
        <div class="st-col"><span>${S.color}</span><div class="sws">${sw}</div><p class="sw-hint">${S.colorHint}</p></div>
        <button class="btn big st-ok">${ico('ico_check')} OK</button>
        <p class="st-credits">3D: Quaternius · SFX: Freesound, Kenney (CC0)</p>
      </div>`;
    s.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((r) =>
      r.addEventListener('input', () => {
        const k = r.dataset.k as 'music' | 'sfx';
        save[k] = +r.value;
        r.nextElementSibling!.textContent = r.value;
        this.a.settings();
      }),
    );
    s.querySelectorAll<HTMLElement>('.q').forEach((b) =>
      b.addEventListener('click', () => {
        this.a.sfx('click');
        save.gfx = b.dataset.q as 'high' | 'low';
        s.querySelectorAll('.q').forEach((x) => x.classList.toggle('on', x === b));
        this.a.settings();
      }),
    );
    const hint = s.querySelector('.sw-hint')!;
    s.querySelectorAll<HTMLElement>('.sw').forEach((b) =>
      b.addEventListener('click', () => {
        // Закритий колір: сказати, на якому званні відкриється
        if (b.classList.contains('locked')) {
          this.a.sfx('deny');
          hint.textContent = S.lockedAt.replace('{rank}', T.rank[+b.dataset.c!]);
          return;
        }
        this.a.sfx('click');
        hint.textContent = S.colorHint;
        save.color = +b.dataset.c!;
        s.querySelectorAll('.sw').forEach((x) => x.classList.toggle('on', x === b));
        this.a.settings();
      }),
    );
    s.querySelector('.st-ok')!.addEventListener('click', () => {
      this.a.sfx('click');
      s.hidden = true;
    });
    s.addEventListener('pointerdown', (e) => e.stopPropagation());
    s.hidden = false;
  }

  /** «Як грати»: керування, прокачка, бонуси (те саме вікно, що й налаштування) */
  openInfo(): void {
    const s = this.set;
    const I = T.info;
    const row = (icon: string, text: string) => `<div class="in-row">${icon}<span>${text}</span></div>`;
    s.innerHTML = `
      <div class="panel st info">
        <h2>${I.title}</h2>
        ${row('<b class="in-key">⌨</b>', `${I.move}: ${I.keys}`)}
        ${row(ico('ico_tap'), `${I.move}: ${I.touch}`)}
        ${row(ico('ico_dmg'), I.auto)}
        ${row(ico('ico_up'), I.skill)}
        ${row('<b class="in-key">P</b>', I.pause)}
        <h3>${I.ups}</h3>
        ${row(ico(SHOP_ICON.gun), `<b>${T.shop.gun}</b> — ${I.gun}`)}
        ${row(ico(SHOP_ICON.fire), `<b>${T.shop.fire}</b> — ${I.fire}`)}
        ${row(ico(SHOP_ICON.squad), `<b>${T.shop.squad}</b> — ${I.squad}`)}
        ${row(ico(SHOP_ICON.coin), `<b>${T.shop.coin}</b> — ${I.coin}`)}
        ${row(ico('pw_nuke'), I.crates)}
        <p class="in-tip">${I.tip}</p>
        <button class="btn big st-ok">${ico('ico_check')} OK</button>
      </div>`;
    s.querySelector('.st-ok')!.addEventListener('click', () => {
      this.a.sfx('click');
      s.hidden = true;
    });
    s.addEventListener('pointerdown', (e) => e.stopPropagation());
    s.hidden = false;
  }

  /** Відкрите вікно поверх головного екрана (налаштування, «Як грати», щоденна нагорода) — гра не стартує */
  get modal(): boolean {
    return !this.set.hidden;
  }

  /**
   * Щоденна нагорода: 7 днів поспіль, сьогоднішній — забрати, нижче — скільки дадуть завтра (причина повернутись).
   * onClaim(монети) — після «Забрати».
   */
  openDaily(onClaim: (r: { coins: number; gun: GunId | null }) => void): boolean {
    const day = dailyDue();
    if (!day || !this.set.hidden) return false;
    const s = this.set;
    const D = T.daily;
    const N = CFG.daily.mul.length;
    let cells = '';
    for (let i = 1; i <= N; i++) {
      const st = i < day ? 'done' : i === day ? 'now' : '';
      // 7-й день: нова пушка (якщо ще є куди еволюціонувати) + монети
      const gun = i === N && i >= day ? dailyGun(N) : null;
      const face = i < day ? ico('ico_check') : gun ? img(this.icons[gun], 'g-img dl-gun') : ico(i === N ? 'trophy' : 'pw_gold');
      cells += `<div class="dl-day ${st}${i === N ? ' big' : ''}"><small>${D.day.replace('{n}', String(i))}</small>${face}<b>${gun ? `${T.gun[gun][0]} + ` : ''}${fmt(dailyCoins(i))}</b></div>`;
    }
    // Після 7-го дня — новий тиждень
    const next = (day % N) + 1;
    s.innerHTML = `
      <div class="panel st daily">
        <h2>${D.title}</h2>
        <div class="dl-days">${cells}</div>
        <button class="btn big green dl-claim">${dailyGun(day) ? `${ico('ico_up')} ` : ''}<i class="coin"></i> +${fmt(dailyCoins(day))} · ${D.claim}</button>
        <p class="dl-next">${D.tomorrow.replace('{n}', String(next))}: <i class="coin"></i> <b>${fmt(dailyCoins(next))}</b></p>
      </div>`;
    s.querySelector('.dl-claim')!.addEventListener('click', () => {
      if (s.hidden) return;
      this.a.sfx('buy');
      s.hidden = true;
      onClaim(claimDaily());
    });
    s.addEventListener('pointerdown', (e) => e.stopPropagation());
    s.hidden = false;
    return true;
  }

  /** Напис злітає з картки після покупки */
  private floatUp(c: HTMLElement, html: string): void {
    const f = el('span', 'float-up');
    f.innerHTML = html;
    c.appendChild(f);
    setTimeout(() => f.remove(), 900);
  }

  /** Оновити числа: монети, світ/етап, сила, рівні, ціни, звук */
  refresh(): void {
    const home = this.scr.home;
    this.root.querySelectorAll('.sound').forEach((e) => (e.innerHTML = ico(save.muted ? 'sound_off' : 'sound_on')));
    home.querySelector('.h-coins b')!.textContent = fmt(save.coins);
    const world = stageWorld(save.stage);
    const wave = stageWave(save.stage);
    // Шлях світу одним рядком: значок світу, пройдені етапи, поточний — портрет ворога, останній — бос
    const track = home.querySelector('.track') as HTMLElement;
    const kinds = CFG.worlds[(world - 1) % 4];
    track.innerHTML = `<i class="t-world">${ico(`world_${((world - 1) % 4) + 1}`)}</i>`;
    track.title = `${T.world} ${world} · ${T.biome[(world - 1) % 4]}`;
    for (let i = 1; i <= CFG.wavesPerWorld; i++) {
      const boss = i === CFG.wavesPerWorld;
      const d = el('span', `${i < wave ? 'done' : i === wave ? 'now' : ''}${boss ? ' boss' : ''}`);
      if (i < wave) d.innerHTML = ico('ico_check');
      else if (boss) d.innerHTML = ico(`boss_${stageBosses((world - 1) * CFG.wavesPerWorld + i)[0]}`);
      else if (i === wave) d.innerHTML = ico(`en_${kinds[i - 1]}`);
      else d.textContent = String((world - 1) * CFG.wavesPerWorld + i);
      track.appendChild(d);
    }
    const kind = stageKind(save.stage);
    const last = wave === CFG.wavesPerWorld;
    home.querySelector('.h-wave')!.textContent = `${T.stage} ${save.stage} · ${last ? stageBosses(save.stage).map((b) => T.bossName[b]).join(' & ') : T.kind[kind]}`;
    // Сила загону проти потрібної: видно, що прокачка робить сильнішим
    const pw = squadPower();
    const need = stagePower(save.stage);
    const ok = pw >= need;
    const pe = home.querySelector('.h-power') as HTMLElement;
    pe.className = `h-power ${ok ? 'ok' : pw >= need * 0.75 ? 'close' : 'weak'}`;
    pe.innerHTML = `${ico('power')}<b>${fmt(pw)}</b><i>/${fmt(need)}</i>`;
    pe.title = `${T.power} / ${T.recommended}`;
    (home.querySelector('.h-hint') as HTMLElement).hidden = ok;

    const m = meta();
    home.querySelectorAll<HTMLElement>('.card').forEach((c) => {
      const id = c.dataset.id as UpgId;
      const lvl = save.upg[id];
      const max = lvl >= upgMax(id);
      const evo = id === 'gun' && evolving() && !max;
      // 5 «зірок» на рівень вигляду: заповнились — новий вигляд (пушка, колір куль, звання, монети)
      const per = id === 'gun' ? UPG.gun.stars : UPG[id].tier;
      const inTier = id === 'gun' ? gunAt(lvl).star + 1 : lvl % per;
      let face = '';
      let up = '';
      let color = 0xffd23f;
      if (id === 'gun') {
        const g = gunAt(lvl);
        face = img(this.icons[g.id]);
        up = evo ? `${ico('ico_up')} ${T.evolve} ${img(this.icons[GUN_IDS[g.idx + 1]], 'g-mini')}` : `+${Math.round((UPG.gun.star - 1) * 100)}% ${ico('ico_dmg')}`;
        c.querySelector('.c-name')!.textContent = T.gun[g.id][0];
      } else if (id === 'fire') {
        color = FIRE_COLORS[Math.min(m.fireTier, FIRE_COLORS.length - 1)];
        face = `${ico('up_fire', 'c-img')}<i class="dot" style="background:${hex(color)}"></i>`;
        up = `x${m.fire.toFixed(2)} → +${Math.round(UPG.fire.per * 100)}%`;
      } else if (id === 'squad') {
        color = RANK_COLORS[Math.min(m.rank, RANK_COLORS.length - 1)];
        face = `${ico('up_squad', 'c-img')}<span class="n">${CFG.soldier.start + lvl}</span><i class="dot" style="background:${hex(color)}"></i>`;
        const rk = Math.min(m.rank, T.rank.length - 1);
        up = `+1 ${ico('squad')} · ${ico(`rank_${rk}`)}${T.rank[rk]}`;
      } else {
        color = COIN_COLORS[Math.min(m.coinTier, COIN_COLORS.length - 1)];
        face = `${ico('up_income', 'c-img')}<i class="dot" style="background:${hex(color)}"></i>`;
        up = `x${m.coin.toFixed(1)} → +${Math.round(UPG.coin.per * 100)}%`;
      }
      c.querySelector('.c-ico')!.innerHTML = face;
      // На картці лише еволюція пушки; цифри прокачки — у підказці
      c.querySelector('.c-up')!.innerHTML = evo ? up : '';
      c.title = `${c.querySelector('.c-name')!.textContent} · ${up.replace(/<[^>]+>/g, '').trim()}`;
      let pips = '';
      for (let k = 0; k < per; k++) pips += `<i class="${k < inTier ? 'on' : ''}"></i>`;
      const pe = c.querySelector('.c-pips') as HTMLElement;
      pe.innerHTML = pips;
      pe.style.setProperty('--pip', hex(color));
      c.querySelector('.c-cost')!.innerHTML = max ? T.max : `<i class="coin"></i>${fmt(upgCost(id))}`;
      c.classList.toggle('max', max);
      c.classList.toggle('evo', evo);
      c.classList.toggle('can', canBuy(id));
      fitName(c.querySelector<HTMLElement>('.c-name')!);
    });
  }

  show(s: Screen): void {
    for (const k of Object.keys(this.scr) as Exclude<Screen, null>[]) this.scr[k].hidden = s !== k;
    this.root.classList.toggle('dim', s !== null && s !== 'home');
    clearInterval(this.reviveT);
    if (s === 'home') this.refresh();
  }

  /** «+N» біля монет після спроби */
  gain(n: number): void {
    if (n <= 0) return;
    const g = this.scr.home.querySelector('.gain') as HTMLElement;
    g.textContent = `+${fmt(n)}`;
    g.classList.remove('on');
    void g.offsetWidth;
    g.classList.add('on');
  }

  /** Вибір 1 з 3 умінь */
  levelup(choices: PerkId[], owned: Record<PerkId, number>, level: number): void {
    const s = this.scr.levelup;
    s.innerHTML = `
      <div class="lu">
        <h2>${T.levelUp}</h2>
        <p>${T.lv} ${level} · ${T.choose}</p>
        <div class="perk-cards"></div>
      </div>`;
    const box = s.querySelector('.perk-cards')!;
    choices.forEach((id, i) => {
      const P = PERKS[id];
      const n = owned[id];
      const c = el('button', 'perk');
      c.style.animationDelay = `${i * 0.08}s`;
      let pips = '';
      for (let k = 0; k < P.max; k++) pips += `<i class="${k < n ? 'on' : k === n ? 'next' : ''}"></i>`;
      c.innerHTML = `${n === 0 ? `<em class="new">NEW</em>` : ''}<span class="p-ico">${ico(`perk_${id}`, 'p-img')}</span><b>${T.perk[id][0]}</b><small>${T.perk[id][1]}</small><span class="pips">${pips}</span><kbd>${i + 1}</kbd>`;
      c.addEventListener('click', () => {
        if (s.hidden) return;
        this.a.sfx('pick');
        this.a.pick(id);
      });
      box.appendChild(c);
    });
    this.show('levelup');
  }

  /** Вибрати вміння з клавіатури (1/2/3) */
  pickKey(i: number): void {
    if (this.scr.levelup.hidden) return;
    (this.scr.levelup.querySelectorAll('.perk')[i] as HTMLElement | undefined)?.click();
  }

  /** Підсумок спроби: монети накручуються, статистика, наступний боєць */
  result(d: ResultData): void {
    const s = this.scr.result;
    // Скільки прокачок «Зброї» лишилось до наступної пушки
    const g = gunAt(save.upg.gun);
    const next = GUN_IDS[g.idx + 1];
    let nextHtml = '';
    if (next) {
      const left = UPG.gun.stars - g.star;
      const k = g.star / UPG.gun.stars;
      nextHtml = `<div class="r-next">${img(this.icons[next], 'g-img dim')}<div><small>${T.nextGun}: <b>${T.gun[next][0]}</b> · ${T.toNext}: ${left}</small><div class="bar"><i style="width:${k * 100}%"></i></div></div></div>`;
    }
    s.innerHTML = `
      <div class="panel ${d.won ? 'win' : 'lose'}">
        <h2>${d.won ? (d.world ? T.worldCleared : T.victory) : T.defeated}</h2>
        <div class="r-coins"><i class="coin"></i><b>+0</b></div>
        <div class="r-stats">
          <div>${ico('skull')}<b>${fmt(d.kills)}</b><small>${T.kills}</small></div>
          <div>${ico('star')}<b>${d.level}</b><small>${T.level}</small></div>
          <div>${ico('combo')}<b>x${d.combo}</b><small>${T.bestCombo}</small></div>
        </div>
        ${d.record ? `<div class="r-record">${ico('trophy')} ${T.record}</div>` : ''}
        ${nextHtml}
        ${d.won ? '' : `<div class="r-tip">${T.tipUpgrade}</div>`}
        <div class="row">
          ${d.canDouble ? `<button class="btn green double">${ico('ad_tv')} ${T.double}</button>` : ''}
          <button class="btn big cont">${T.continue}</button>
        </div>
      </div>`;
    const b = s.querySelector('.r-coins b')!;
    const t0 = performance.now();
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / 900);
      b.textContent = `+${fmt(d.coins * (1 - Math.pow(1 - k, 3)))}`;
      if (k < 1 && !s.hidden) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    let doneOnce = false;
    const done = (dbl: boolean) => {
      if (doneOnce) return;
      doneOnce = true;
      this.a.sfx('click');
      this.a.done(dbl);
    };
    s.querySelector('.cont')!.addEventListener('click', () => done(false));
    s.querySelector('.double')?.addEventListener('click', () => done(true));
    this.show('result');
  }

  /** Запропонувати воскресіння за рекламу (5 с) */
  revive(): void {
    const s = this.scr.revive;
    s.innerHTML = `
      <div class="panel">
        <h2>${T.reviveAsk}</h2>
        <div class="countdown">5</div>
        <button class="btn big green yes">${ico('ad_tv')} ${T.revive}</button>
        <button class="btn small no">${T.noThanks}</button>
      </div>`;
    let left = 5;
    let answered = false;
    const answer = (yes: boolean) => {
      if (answered) return;
      answered = true;
      clearInterval(this.reviveT);
      this.a.sfx('click');
      this.a.revive(yes);
    };
    s.querySelector('.yes')!.addEventListener('click', () => answer(true));
    s.querySelector('.no')!.addEventListener('click', () => answer(false));
    this.show('revive');
    this.reviveT = window.setInterval(() => {
      left--;
      s.querySelector('.countdown')!.textContent = String(Math.max(0, left));
      if (left <= 0) answer(false);
    }, 1000);
  }

  /** Пушка еволюціонувала: велика картинка, назва, що вміє */
  newGun(g: GunId, onClose: () => void): void {
    const s = this.scr.unlock;
    // Плашки особливостей замінюють короткий опис — інакше «Швидка стрільба» й «Дуже швидка стрільба» поспіль
    const traits = gunTraits(g);
    s.innerHTML = `
      <div class="panel unlock-p">
        <h2>${T.newGun}</h2>
        <div class="u-big">${img(this.icons[g], 'g-big')}</div>
        <b class="u-name">${T.gun[g][0]}</b>
        ${traits.length ? '' : `<p>${T.gun[g][1]}</p>`}
        <div class="u-traits">${traits
          .map(([icon, text], i) => `<span style="animation-delay:${0.5 + i * 0.12}s">${ico(icon)}${text}</span>`)
          .join('')}</div>
        <button class="btn big ok">${T.continue}</button>
      </div>`;
    s.querySelector('.ok')!.addEventListener('click', () => {
      this.a.sfx('click');
      onClose();
    });
    this.show('unlock');
  }
}
