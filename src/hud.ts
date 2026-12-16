import { CFG, fmt, POWERS, type PerkId } from './config';
import type { Game } from './game';
import { T } from './i18n';
import { ico } from './icons';
import { platform } from './platform';

/** Ігровий HUD: етап/бос, досвід, монети, комбо, бонуси, загін, повідомлення, джойстик. */
export class Hud {
  readonly root: HTMLElement;
  readonly joy: HTMLElement;
  private q: (s: string) => HTMLElement;
  private msgT = 0;
  private cmsgT = 0;
  private fpsAvg = 60;
  private shownCoins = 0;
  private debug: boolean;
  private hints = false;
  private hintCrate = false;
  /** Скільки вже рухається після підказки керування (−1 — підказки немає) */
  private movedT = -1;
  /** Скільки ще висить підказка про ящик */
  private tipT = 0;
  private goalSig = '';
  private lastLevel = 1;
  private lastCombo = 0;
  private perkSig = '';

  constructor(parent: HTMLElement, onPause: () => void, debug: boolean) {
    this.debug = debug;
    this.root = el('div', 'hud');
    this.root.innerHTML = `
      <div class="vig"></div>
      <div class="xp"><b class="lvl"></b><div class="xpbar"><i></i></div></div>
      <div class="top">
        <div class="wavebox">
          <div class="wave-row"><b class="wave-n"></b><span class="wave-sub"></span></div>
          <div class="bar"><i></i><em class="goal"></em></div>
          <div class="perks"></div>
        </div>
        <div class="right">
          <div class="pill coins"><i class="coin"></i><b></b></div>
          <button class="pause-btn" aria-label="pause">${ico('pause')}</button>
        </div>
      </div>
      <div class="combo"><b></b><span>COMBO</span></div>
      <div class="buffs"></div>
      <div class="squadbox"><span class="squad-n"></span><div class="bar hp"><i></i></div></div>
      <div class="msg"><b></b><span></span></div>
      <div class="cmsg"></div>
      <div class="ctrl"></div>
      <div class="tip"></div>
      <div class="fps"></div>
      <div class="joy"><i></i></div>
      <div class="flash"></div>`;
    parent.appendChild(this.root);
    this.q = (s: string) => this.root.querySelector(s) as HTMLElement;
    this.joy = this.q('.joy');
    const pb = this.q('.pause-btn');
    pb.addEventListener('pointerdown', (e) => e.stopPropagation());
    pb.addEventListener('click', onPause);
    this.q('.fps').hidden = !debug;
  }

  set overlay(on: boolean) {
    this.root.classList.toggle('under', on);
  }

  set visible(v: boolean) {
    this.root.classList.toggle('off', !v);
  }

  /** Новий забіг; hints — показувати підказки (перші спроби) */
  reset(hints: boolean): void {
    this.shownCoins = 0;
    this.hints = hints;
    this.hintCrate = false;
    this.lastLevel = 1;
    this.lastCombo = 0;
    this.perkSig = '';
    this.q('.perks').innerHTML = '';
    this.q('.combo').classList.remove('on');
    // Керування — картинкою, а не текстом: джойстик (палець чи миша тягне по екрану), на десктопі ще й клавіші. Зникає з першим рухом
    const ctrl = this.q('.ctrl');
    const stick = `<div class="stick"><i></i><b>${ico('ico_tap')}</b></div>`;
    ctrl.innerHTML = platform.touch() ? stick : `${stick}<b>/</b><div class="keys"><i></i><kbd>W</kbd><i></i><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></div>`;
    ctrl.classList.toggle('on', hints);
    this.movedT = hints ? 0 : -1;
    this.tipT = 0;
    this.q('.tip').classList.remove('on');
    this.goalSig = '';
  }

  update(g: Game, dt: number): void {
    // --- етап / бос
    const boss = g.boss;
    const bar = this.q('.wavebox .bar i');
    const box = this.q('.wavebox');
    this.q('.wave-n').textContent = `${T.stage} ${g.stage}`;
    if (g.phase === 'boss' && boss) {
      box.classList.add('boss');
      // Кілька босів — усі портрети й імена, смужка — їхнє спільне здоров'я
      const bs = g.bosses;
      const ids = [...new Set(bs.map((b) => b.bossId!))];
      const many = bs.length > ids.length ? ` ×${bs.length}` : '';
      this.setSub(`${ids.map((id) => ico(`boss_${id}`)).join('')}${ids.map((id) => T.bossName[id]).join(' & ')}${many}`);
      bar.style.width = `${Math.max(0, g.bossFrac) * 100}%`;
    } else {
      box.classList.remove('boss');
      const won = g.phase === 'won' || g.phase === 'done';
      // Активна ціль етапу — замість типу хвилі: що робити й скільки лишилось
      const N = CFG.goal.nest.n;
      const goalSub =
        g.goal === 'none' || g.goalDone || g.phase !== 'wave'
          ? ''
          : g.goal === 'nests'
            ? `${ico('skull')}${T.goal.nests} <b class="g-n">${N - g.goalLeft}/${N}</b>`
            : `${ico('pw_shield')}${T.goal.hold} <b class="g-n">${Math.floor((g.zone?.p ?? 0) * 100)}%</b>`;
      this.setSub(won ? T.bossDown : goalSub || `${ico(`en_${g.waveKind}`)}${T.kind[g.waveKind]}`);
      const k = g.phase === 'wave' ? 1 - g.waveT / g.waveLen : 1;
      bar.style.width = `${Math.min(1, Math.max(0, k)) * 100}%`;
    }

    // --- мета етапу: портрет боса на кінці смужки — видно, куди веде прогрес
    const goal = g.phase === 'boss' ? '' : g.bossIds.map((id) => ico(`boss_${id}`)).join('');
    if (goal !== this.goalSig) {
      this.goalSig = goal;
      this.q('.wavebox .goal').innerHTML = goal;
    }

    // --- туторіал без зупинок: 1) рухай загін → 2) хапай ящик (зі стрілкою на землі) → далі гра сама
    if (this.movedT >= 0 && g.moving) {
      this.movedT += dt;
      if (this.movedT > 0.6) {
        this.movedT = -1;
        this.q('.ctrl').classList.remove('on');
      }
    }

    // --- досвід і рівень
    this.q('.lvl').textContent = `${T.lv} ${g.level}`;
    (this.q('.xpbar i') as HTMLElement).style.width = `${Math.min(1, g.xp / g.xpNeed) * 100}%`;
    if (g.level !== this.lastLevel) {
      this.lastLevel = g.level;
      bump(this.q('.xp'));
    }

    // --- уміння, які вже взяв
    const sig = Object.values(g.perks).join();
    if (sig !== this.perkSig) {
      this.perkSig = sig;
      this.q('.perks').innerHTML = (Object.keys(g.perks) as PerkId[])
        .filter((id) => g.perks[id] > 0)
        .map((id) => `<span>${ico(`perk_${id}`)}${g.perks[id] > 1 ? `<sub>${g.perks[id]}</sub>` : ''}</span>`)
        .join('');
    }

    // --- монети з «накруткою»
    this.shownCoins += (g.earned - this.shownCoins) * Math.min(1, dt * 10);
    if (Math.abs(g.earned - this.shownCoins) < 0.5) this.shownCoins = g.earned;
    this.q('.coins b').textContent = fmt(this.shownCoins);

    // --- комбо
    const cb = this.q('.combo');
    if (g.combo >= 5) {
      cb.classList.add('on');
      cb.querySelector('b')!.textContent = `x${g.combo}`;
      cb.style.setProperty('--k', String(Math.min(1, g.comboT / CFG.combo.window)));
      if (g.combo !== this.lastCombo && g.combo % 10 === 0) bump(cb);
    } else cb.classList.remove('on');
    this.lastCombo = g.combo;

    // --- бонуси з ящиків
    const bf = this.q('.buffs');
    let html = '';
    for (const id of ['freeze', 'rage', 'shield'] as const) {
      const v = g.buffs[id];
      if (v > 0) html += `<span style="--k:${(v / POWERS[id].dur).toFixed(3)}">${ico(`pw_${id}`)}</span>`;
    }
    if (bf.innerHTML !== html) bf.innerHTML = html;

    // --- загін
    let hp = 0;
    let max = 0;
    for (const u of g.units) {
      hp += Math.max(0, u.hp);
      max += u.maxHp;
    }
    this.q('.squad-n').innerHTML = `${ico('squad')} ${g.units.length}`;
    const frac = max ? hp / max : 0;
    const hpi = this.q('.squadbox .hp i');
    hpi.style.width = `${frac * 100}%`;
    hpi.classList.toggle('low', frac < 0.3);

    // --- кольорова рамка: мороз, лють, мало життя
    const vig = this.q('.vig');
    vig.classList.toggle('frost', g.buffs.freeze > 0);
    vig.classList.toggle('rage', g.buffs.rage > 0);
    vig.classList.toggle('low', frac < 0.3 && g.units.length > 0);

    // --- підказки перших спроб: ящик — після того, як навчився рухатись; гасне, коли ящик узяли
    if (this.hints && this.movedT < 0) {
      const crate = g.pickups.some((p) => p.kind === 'crate');
      const chip = this.q('.tip');
      if (!this.hintCrate && crate) {
        this.hintCrate = true;
        chip.innerHTML = `${ico('power')}<span>${T.hintCrate}</span>`;
        chip.classList.add('on');
        this.tipT = 12;
      } else if (this.tipT > 0) {
        this.tipT -= dt;
        if (!crate || this.tipT <= 0) {
          this.tipT = 0;
          chip.classList.remove('on');
        }
      }
    }

    if (this.debug) {
      if (dt > 0) this.fpsAvg += (1 / dt - this.fpsAvg) * 0.05;
      this.q('.fps').textContent = `${Math.round(this.fpsAvg)} fps · ${g.enemies.length} foes · ${g.units.length} units`;
    }

    if (this.msgT > 0) {
      this.msgT -= dt;
      if (this.msgT <= 0) this.q('.msg').classList.remove('on');
    }
    if (this.cmsgT > 0) {
      this.cmsgT -= dt;
      if (this.cmsgT <= 0) this.q('.cmsg').classList.remove('on');
    }
  }

  /** Підпис етапу з портретом ворога: міняємо DOM лише коли змінився */
  private subHtml = '';
  private setSub(html: string): void {
    if (html === this.subHtml) return;
    this.subHtml = html;
    this.q('.wave-sub').innerHTML = html;
  }

  msg(text: string, sub = '', icon = ''): void {
    const m = this.q('.msg');
    m.querySelector('b')!.innerHTML = (icon ? ico(icon) + ' ' : '') + text;
    m.querySelector('span')!.textContent = sub;
    m.classList.remove('on');
    void m.offsetWidth;
    m.classList.add('on');
    this.msgT = 2;
  }

  /** Похвала за серію вбивств */
  combo(n: number): void {
    const i = CFG.combo.marks.indexOf(n);
    const c = this.q('.cmsg');
    c.textContent = `${T.combo[Math.max(0, i)]} x${n}`;
    c.className = `cmsg c${Math.max(0, i)}`;
    void c.offsetWidth;
    c.classList.add('on');
    this.cmsgT = 1.6;
  }

  /** М'яке світіння на весь екран (ядерка, бос, зміна місцевості) */
  flash(): void {
    const f = this.q('.flash');
    f.classList.remove('on');
    void f.offsetWidth;
    f.classList.add('on');
  }
}

function bump(e: HTMLElement): void {
  e.classList.remove('bump');
  void e.offsetWidth;
  e.classList.add('bump');
}

export function el(tag: string, cls: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}
