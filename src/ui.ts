/** Екрани: головний (прокачка, лінійка зброї, сила), пауза, вибір уміння, підсумок, воскресіння, нова зброя. */
import {
  CFG,
  COIN_COLORS,
  FIRE_COLORS,
  fmt,
  GUN_IDS,
  gunAt,
  PERKS,
  RANK_COLORS,
  SHOP_IDS,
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
import logoUrl from './assets/logo.webp';
import { buy, canBuy, evolving, meta, resetAll, save, squadPower, stagePower, upgCost } from './save';

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const SHOP_ICON: Record<UpgId, string> = { gun: 'ico_dmg', fire: 'up_fire', squad: 'up_squad', coin: 'up_income' };

export interface UiActions {
  resume(): void;
  home(): void;
  toggleSound(): void;
  /** Куплено рівень — оновити загін на екрані; evolved — пушка еволюціонувала в нову */
  bought(id: UpgId, evolved: boolean): void;
  /** Прогрес скинуто — новий загін і перша місцевість */
  reset(): void;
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
          <button class="btn small reset" title="${T.reset}">${ico('reset')}</button>
        </div>
        <div class="h-world">
          <img class="logo" src="${logoUrl}" alt="Blaster Squad" draggable="false">
          <b class="h-title"></b>
          <div class="track"></div>
        </div>
        <span class="pill h-coins"><i class="coin"></i><b></b><em class="gain"></em></span>
      </div>
      <div class="h-mid">
        <div class="h-power"></div>
        <div class="h-wave"></div>
        <div class="tap">${ico('ico_tap')} ${T.tap}</div>
      </div>
      <div class="h-bottom">
        <div class="guns"></div>
        <div class="cards"></div>
      </div>`;
    this.scr.pause.innerHTML = `
      <div class="panel">
        <h2>${T.paused}</h2>
        <button class="btn big resume">${ico('ico_play')} ${T.resume}</button>
        <div class="row"><button class="btn small sound"></button><button class="btn small to-home">${T.menu}</button></div>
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
    // Скидання всього прогресу: перше натискання питає «Точно?», друге — скидає
    const reset = home.querySelector('.reset') as HTMLButtonElement;
    let armT = 0;
    reset.addEventListener('click', () => {
      if (!reset.classList.contains('arm')) {
        this.a.sfx('click');
        reset.classList.add('arm');
        reset.innerHTML = `${ico('reset')} ${T.resetAsk}`;
        clearTimeout(armT);
        armT = window.setTimeout(() => this.disarm(), 2500);
        return;
      }
      clearTimeout(armT);
      this.disarm();
      resetAll();
      this.a.sfx('merge');
      this.a.reset();
      this.refresh();
    });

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
    // Лінійка зброї: відкриті — кольорові, поточна — підсвічена, наступні — силуети
    const guns = home.querySelector('.guns')!;
    for (const g of GUN_IDS) {
      const u = el('div', 'gun');
      u.dataset.g = g;
      u.innerHTML = img(this.icons[g]);
      u.title = `${T.gun[g][0]} — ${T.gun[g][1]}`;
      guns.appendChild(u);
    }
    this.refresh();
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
    (home.querySelector('.reset') as HTMLElement).hidden = save.coins === 0 && save.stage === 1 && !Object.values(save.upg).some((v) => v > 0);
    home.querySelector('.h-coins b')!.textContent = fmt(save.coins);
    const world = stageWorld(save.stage);
    const wave = stageWave(save.stage);
    home.querySelector('.h-title')!.innerHTML = `${ico(`world_${((world - 1) % 4) + 1}`)} ${T.world} ${world} · ${T.biome[(world - 1) % 4]}`;
    const track = home.querySelector('.track')!;
    track.innerHTML = '';
    for (let i = 1; i <= CFG.wavesPerWorld; i++) {
      const d = el('span', i < wave ? 'done' : i === wave ? 'now' : '');
      if (i === CFG.wavesPerWorld) d.innerHTML = ico(`boss_${CFG.worlds[(world - 1) % 4][i - 1]}`);
      else if (i < wave) d.innerHTML = ico('ico_check');
      else d.textContent = String((world - 1) * CFG.wavesPerWorld + i);
      track.appendChild(d);
    }
    const kind = stageKind(save.stage);
    const last = wave === CFG.wavesPerWorld;
    home.querySelector('.h-wave')!.innerHTML = `${T.stage} ${save.stage} · <span>${ico(`en_${kind}`)}${T.kind[kind]}</span>${
      last ? `<em>${ico(`boss_${kind}`)}${T.finalBoss}: ${T.bossName[kind]}</em>` : ''
    }`;
    // Сила загону проти рекомендованої: видно, що прокачка робить сильнішим
    const pw = squadPower();
    const need = stagePower(save.stage);
    const ok = pw >= need;
    const pe = home.querySelector('.h-power') as HTMLElement;
    pe.className = `h-power ${ok ? 'ok' : pw >= need * 0.75 ? 'close' : 'weak'}`;
    pe.innerHTML = `${ico('power')}<b>${fmt(pw)}</b><i>/ ${fmt(need)}</i><small>${ok ? T.ready : T.weak}</small>`;
    pe.title = `${T.power} / ${T.recommended}`;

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
      c.querySelector('.c-up')!.innerHTML = up;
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
    const cur = gunAt(save.upg.gun).idx;
    home.querySelectorAll<HTMLElement>('.gun').forEach((u, i) => {
      u.classList.toggle('locked', i > cur);
      u.classList.toggle('now', i === cur);
    });
  }

  private disarm(): void {
    const r = this.scr.home.querySelector('.reset') as HTMLElement;
    r.classList.remove('arm');
    r.innerHTML = ico('reset');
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
    s.innerHTML = `
      <div class="panel unlock-p">
        <h2>${T.newGun}</h2>
        <div class="u-big">${img(this.icons[g], 'g-big')}</div>
        <b class="u-name">${T.gun[g][0]}</b>
        <p>${T.gun[g][1]}</p>
        <button class="btn big ok">${T.continue}</button>
      </div>`;
    s.querySelector('.ok')!.addEventListener('click', () => {
      this.a.sfx('click');
      onClose();
    });
    this.show('unlock');
  }
}
