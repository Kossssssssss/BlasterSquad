import { BOSSES, CFG, COIN_COLORS, FIRE_COLORS, GUN_IDS, GUNS, MULTI_HP, PERKS, POWERS, stageBosses, stageKind, stageWave, stageWorld, type BossId, type BossMove, type EKind, type GunId, type PerkId, type PowerId } from './config';
import { Grid } from './grid';
import type { Obstacles, Solid } from './obstacles';
import { T } from './i18n';
import type { Meta } from './save';

/** Боєць загону: усі з однаковою пушкою (з прокачки) */
export interface Unit {
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  cd: number;
  /** Анімація «вискочив» після злиття/вербування, с */
  pop: number;
  flash: number;
  seed: number;
  /** Куди дивиться (кут навколо y; 0 — на +z) */
  face: number;
  /** Кут на ціль і скільки ще тримати приціл після пострілу, с */
  aim: number;
  aimT: number;
  /** Скільки с тому вистрілив (віддача) */
  shotT: number;
}

export interface Enemy {
  x: number;
  z: number;
  kind: EKind;
  boss: boolean;
  /** Який це бос (null — звичайний ворог); поточне вміння; частка нагороди; вже поділився */
  bossId: BossId | null;
  move: BossMove | null;
  share: number;
  halved: boolean;
  elite: boolean;
  hp: number;
  maxHp: number;
  speed: number;
  dmg: number;
  scale: number;
  cd: number;
  flash: number;
  alive: boolean;
  /** Анімація смерті, с (після 0 — прибрати) */
  deathT: number;
  seed: number;
  /** Плювака/бос: до наступного плювка; бос: до виклику підмоги */
  spitT: number;
  summonT: number;
  /** Бомбер: >0 — гніт горить */
  fuse: number;
  /** Відкидання від влучань */
  kx: number;
  kz: number;
  /** Сповільнення морозом, с */
  slowT: number;
  /** Таран: >0 — заводиться, <0 — мчить; напрям ривка; до наступного ривка */
  dash: number;
  dx: number;
  dz: number;
  dashCd: number;
  /** Леза: до наступного удару по цьому ворогу */
  bladeT: number;
  /** Бос: до удару по землі; розлючений (менше половини здоров'я) */
  slamT: number;
  enraged: boolean;
  /** Скільки с живе (анімація появи) */
  age: number;
  /** Висота над землею (бос падає з неба, стрибає) */
  y: number;
  /** Гніздо (бонусна ціль): стоїть, плодить монстрів; spitT — до наступного */
  nest?: boolean;
  /** Лише для вигляду: час і назва поточного кліпу анімації */
  animT?: number;
  clip?: string;
  /** Бос: поточна дія, скільки їй ще лишилось, до наступного вміння, лічильник вмінь */
  act: BossAct;
  actT: number;
  moveT: number;
  step: number;
  /** Ривків поспіль у серії */
  combo: number;
  /** Ціль дії (куди стрибає/мчить) */
  tx: number;
  tz: number;
  /** Кого вже вдарив цим ривком */
  hits: Set<Unit> | null;
  /** Горить (від вогнемета) — лише для вигляду */
  burnT: number;
  /** Чим убили — від цього залежить, як помирає */
  cause: Cause;
  /** Тривалість анімації смерті; чи вже був фінальний «пуф» */
  dieMax: number;
  poof: boolean;
}

export type BossAct =
  | 'idle'
  | 'intro'
  | 'windup'
  | 'dash'
  | 'crouch'
  | 'leap'
  | 'throw'
  | 'spiral'
  | 'shell'
  | 'stun'
  | 'fan'
  | 'nova'
  | 'vortex'
  | 'sink'
  | 'under'
  | 'rise';

/** Колір ворога: у боса — свій */
export const foeColor = (e: Enemy): number => (e.bossId ? BOSSES[e.bossId].color : CFG.enemy[e.kind].color);
export type Cause = 'hit' | 'fire' | 'zap' | 'blast';

/** Як помирає ворог: кожен тип по-своєму, а вогонь, блискавка й вибух — по-особливому */
export type DeathStyle = 'shatter' | 'fling' | 'splat' | 'topple' | 'inflate' | 'boom' | 'flip' | 'crack' | 'fire' | 'zap' | 'boss';
const DEATH_STYLE: Record<EKind, DeathStyle> = {
  grunt: 'shatter',
  runner: 'fling',
  splitter: 'splat',
  mini: 'splat',
  brute: 'topple',
  spitter: 'inflate',
  bomber: 'boom',
  charger: 'flip',
  turtle: 'crack',
};
/** Скільки триває анімація смерті, с */
const DEATH_TIME: Record<DeathStyle, number> = {
  shatter: 0.12,
  fling: 0.55,
  splat: 0.32,
  topple: 0.6,
  inflate: 0.22,
  boom: 0.05,
  flip: 0.6,
  crack: 0.4,
  fire: 0.55,
  zap: 0.4,
  boss: 1.3,
};
export function deathStyle(e: Enemy): DeathStyle {
  if (e.boss) return 'boss';
  if (e.kind === 'bomber') return 'boom';
  if (e.cause === 'fire') return 'fire';
  if (e.cause === 'zap') return 'zap';
  if (e.cause === 'blast' && e.scale < 1.3 && e.kind !== 'splitter' && e.kind !== 'mini') return 'fling';
  return DEATH_STYLE[e.kind];
}

export type BKind = 'shot' | 'rocket' | 'snipe' | 'plasma';

export interface Bullet {
  x: number;
  z: number;
  vx: number;
  vz: number;
  dmg: number;
  life: number;
  splash: number;
  pierce: number;
  kind: BKind;
  crit: boolean;
  /** Кого щойно пробила (щоб не влучити двічі) */
  last: Enemy | null;
  /** Скільки пролетіла, од. (трасер не тягнеться назад за дуло) */
  dist: number;
}

export interface EBullet {
  x: number;
  z: number;
  vx: number;
  vz: number;
  dmg: number;
  life: number;
}

export interface Coin {
  x: number;
  z: number;
  vx: number;
  vz: number;
  v: number;
  t: number;
  /** Висота й вертикальна швидкість — монета вистрибує й підскакує */
  y: number;
  vy: number;
  /** Коли полетить до загону, с */
  delay: number;
  /** Летить до загону */
  pull: boolean;
}

export interface Heart {
  x: number;
  z: number;
  t: number;
}

/** Спалах вибуху: радіус r, колір */
export interface Fx {
  x: number;
  z: number;
  t: number;
  dur: number;
  r: number;
  color: number;
}

/** Ящик із бонусом або скриня з еліти */
export interface Pickup {
  x: number;
  z: number;
  t: number;
  kind: 'crate' | 'chest';
}

/** Червоне коло на землі: за dur с — удар по всіх у ньому */
export interface Warning {
  x: number;
  z: number;
  r: number;
  t: number;
  dur: number;
  dmg: number;
  /** slam — удар; rock/bomb/acid — летить з (fx, fz) дугою; meteor — падає з неба; drop — бос падає; lane — смуга ривка (без шкоди) */
  kind: 'slam' | 'rock' | 'bomb' | 'acid' | 'meteor' | 'drop' | 'lane';
  /** Колір снаряда (метеори) */
  col?: number;
  fx?: number;
  fz?: number;
  /** Смуга: кут і довжина */
  a?: number;
  len?: number;
  /** Лишає калюжу */
  pool?: Hazard['kind'];
}

/** Калюжа на землі: шкодить бійцям, що стоять у ній */
export interface Hazard {
  x: number;
  z: number;
  r: number;
  t: number;
  dur: number;
  dps: number;
  kind: 'acid' | 'slime' | 'fire';
  tick: number;
}

/** Блискавка: ламана (x, z пари) */
export interface Zap {
  pts: number[];
  t: number;
  color: number;
}

export type VfxKind =
  | 'die'
  | 'hit'
  | 'muzzle'
  | 'boom'
  | 'heal'
  | 'merge'
  | 'recruit'
  | 'levelup'
  | 'flame'
  | 'nuke'
  | 'lost'
  | 'bossDie'
  | 'pickup'
  | 'slam'
  | 'strike'
  | 'dust'
  | 'ring'
  | 'rail'
  | 'land'
  | 'rock'
  | 'spawn'
  | 'enrage'
  | 'shellHit';

/** Запит на ефект для рендера (частинки, кільця) — view забирає щокадру */
export interface Vfx {
  k: VfxKind;
  x: number;
  z: number;
  a?: number;
  r?: number;
  color?: number;
  /** Смерть: хто помер і від чого */
  kind?: EKind;
  cause?: Cause;
  elite?: boolean;
}

/** Число над ворогом/бійцем */
export interface Num {
  x: number;
  y: number;
  z: number;
  v: number;
  kind: 'hit' | 'crit' | 'heal';
}

export type GameEvent =
  | { type: 'msg'; text: string; sub?: string; icon?: string }
  | { type: 'sfx'; name: string }
  | { type: 'levelup' }
  | { type: 'power'; id: PowerId }
  | { type: 'combo'; n: number }
  | { type: 'won' }
  | { type: 'over' };

type Buff = 'freeze' | 'rage' | 'shield';

type Pt = { x: number; z: number };

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const CRIT = 2.5;

export interface GameOpts {
  /** Для тесту продуктивності — стільки бійців на старті */
  units?: number;
  /** Етап (1..): світ і хвиля з нього */
  stage?: number;
  meta?: Meta;
  /** Найперша спроба гравця: загін не гине, щоб перший забіг закінчився перемогою (туторіал) */
  tutor?: boolean;
}

export class Game {
  units: Unit[] = [];
  enemies: Enemy[] = [];
  bullets: Bullet[] = [];
  eBullets: EBullet[] = [];
  coins: Coin[] = [];
  hearts: Heart[] = [];
  fx: Fx[] = [];
  pickups: Pickup[] = [];
  warnings: Warning[] = [];
  hazards: Hazard[] = [];
  zaps: Zap[] = [];
  /** Позиції лез навколо загону */
  blades: { x: number; z: number }[] = [];
  vfx: Vfx[] = [];
  nums: Num[] = [];
  mods = {
    dmg: 1,
    fire: 1,
    speed: 1,
    hp: 1,
    coin: 1,
    crit: 0,
    pierce: 0,
    multi: 0,
    splash: 0,
    frost: 0,
    armor: 1,
    regen: 0,
    magnet: 0,
    blades: 0,
    storm: 0,
  };
  perks = Object.fromEntries(Object.keys(PERKS).map((k) => [k, 0])) as Record<PerkId, number>;
  /** Бонуси з ящиків: скільки ще с */
  buffs: Record<Buff, number> = { freeze: 0, rage: 0, shield: 0 };
  stage = 1;
  world = 1;
  wave = 1;
  /** Пушка загону і візуальні рівні прокачки: колір куль, колір форми (звання), вигляд монет */
  gun: GunId = 'pistol';
  shotColor = FIRE_COLORS[0];
  rank = 0;
  coinColor = COIN_COLORS[0];
  waveT = CFG.wave.duration;
  /** Повна довжина хвиля до боса (на 1-му етапі коротша) */
  get waveLen(): number {
    return this.stage === 1 ? CFG.wave.first : CFG.wave.duration;
  }
  /** won — бос упав, монети злітаються; done — подію перемоги вже віддано */
  phase: 'wave' | 'boss' | 'won' | 'done' | 'over' = 'wave';
  private prevPhase: 'wave' | 'boss' = 'wave';
  /** Сумарне здоров'я босів етапу на старті */
  private bossMax = 0;
  private winT = 0;
  kills = 0;
  /** Бонусна ціль етапу: none (1-й і фінальний), гнізда або точка; скільки гнізд лишилось; точка й заповнення 0..1 */
  goal: 'none' | 'nests' | 'hold' = 'none';
  goalLeft = 0;
  goalDone = false;
  zone: { x: number; z: number; r: number; p: number } | null = null;
  /** Монет зібрано за спробу */
  earned = 0;
  time = 0;
  /** Досвід у межах рівня, рівень, скільки виборів уміння чекає */
  xp = 0;
  level = 1;
  pendingLevels = 0;
  combo = 0;
  comboT = 0;
  bestCombo = 0;
  /** Струс камери, с */
  shake = 0;
  /** Сповільнення часу (смерть боса), с */
  slowmo = 0;
  /** Мить завмирання від потужного удару, с */
  hitStop = 0;
  /** Камера «вдаряє» ближче (вибухи, падіння боса), 0..1 */
  punch = 0;
  /** Звідки за кадр вилетіли монети (view пускає їх із цих точок просто в гаманець) */
  got: { x: number; z: number }[] = [];
  /** Номер пушки в лінійці й зірка — від них потужніший вигляд пострілів */
  gunIdx = 0;
  star = 0;
  /** Радіус видимої області — задає view, вороги з'являються за ним */
  viewRadius = 20;
  /** Радіус строю навколо центру загону */
  squadR = 1;
  events: GameEvent[] = [];
  /** Лічильники звуків за кадр (audio сам обмежує частоту) */
  snd = { shoot: 0, rocket: 0, hit: 0, die: 0, coin: 0, boom: 0, hurt: 0, spit: 0, snipe: 0, flame: 0, zap: 0, blade: 0, charge: 0 };
  /** Перша спроба: шкода менша, бійці не падають нижче 1 HP */
  tutor = false;
  /** Чи рухається загін (для анімації ходи) і куди */
  moving = false;
  // На старті загін дивиться в камеру — гравець одразу бачить обличчя
  moveAngle = 0;

  private spawnAcc = 0;
  /** Передих на старті: вороги ще не йдуть, гравець встигає роздивитися керування */
  private graceT: number = CFG.wave.startDelay;
  /** Поточна зграйка: скільки ще, кут і відстань від загону */
  private packN = 0;
  private packA = 0;
  private packD = 0;
  /** Темп появи наростає ступенями: до наступного кроку, номер кроку, поточний темп (ворогів/с) */
  private groupT = 0;
  /** Починаємо з 2-го кроку — щоб із перших секунд ішли нові вороги */
  private groupN = 1;
  private spawnRate = 0;
  private lastRate = 0;
  private crateT: number = CFG.crate.first;
  private dustT = 0;
  private bladeA = 0;
  private stormT = 2;
  private metaSquad = 0;
  private maxScale = 1;
  /** Центр загону, яким керує гравець */
  private ctr = { x: 0, z: 0 };
  /** Остання позиція загону (для воскресіння) */
  private lx = 0;
  private lz = 0;
  private eGrid = new Grid<Enemy>(2);
  private uGrid = new Grid<Unit>(2);
  /** Перешкоди мапи (дерева, каміння, ставки) — дає View; без них (симуляції) усе прохідне */
  obstacles: Obstacles | null = null;
  /** Поштовхи в перешкоди цього кадру — View хитає від них дерева й кущі */
  readonly bumps: { s: Solid; nx: number; nz: number; f: number }[] = [];
  private touch = (f: number) => (s: Solid, nx: number, nz: number) => {
    if (this.bumps.length < 24) this.bumps.push({ s, nx, nz, f });
  };
  private touchUnit = this.touch(1);
  private touchFoe = this.touch(0.7);
  private touchBoss = this.touch(1.6);

  constructor(opts: GameOpts = {}) {
    this.stage = Math.max(1, opts.stage ?? 1);
    if (this.stage === 1) {
      this.waveT = this.waveLen;
      this.graceT = 1;
    }
    this.tutor = !!opts.tutor;
    // Туторіал: перший ящик — швидко, щоб новачок за першу хвилину спробував бонус
    if (this.tutor) this.crateT = 7;
    this.world = stageWorld(this.stage);
    this.wave = stageWave(this.stage);
    const m = opts.meta;
    if (m) {
      this.gun = m.gun;
      this.star = m.star;
      this.mods.dmg = m.dmg;
      this.mods.fire = m.fire;
      this.mods.hp = m.hp;
      this.mods.coin = m.coin;
      this.metaSquad = m.squad;
      this.shotColor = FIRE_COLORS[Math.min(m.fireTier, FIRE_COLORS.length - 1)];
      this.rank = m.rank;
      this.coinColor = COIN_COLORS[Math.min(m.coinTier, COIN_COLORS.length - 1)];
    }
    if (opts.units) this.metaSquad = opts.units - CFG.soldier.start;
    this.gunIdx = GUN_IDS.indexOf(this.gun);
    this.spawnSquad(0, 0);
    for (const u of this.units) u.pop = 0;
    this.startWave();
  }

  /** Стартовий загін з прокачки «Загін» — навколо центру, без окремого ватажка */
  private spawnSquad(x: number, z: number): void {
    this.ctr.x = this.lx = x;
    this.ctr.z = this.lz = z;
    for (let i = 0; i < CFG.soldier.start + this.metaSquad; i++) {
      const a = i * GOLDEN;
      const r = CFG.slotSpacing * Math.sqrt(i + 0.5);
      this.addUnit(x + Math.cos(a) * r, z + Math.sin(a) * r);
    }
  }

  /** Множники етапу: здоров'я, урон ворогів, темп появи, ціна монет */
  private get hpMul(): number {
    return Math.pow(CFG.stage.hp, this.stage - 1) * (CFG.stage.hpEase[this.stage - 1] ?? 1);
  }
  private get dmgMul(): number {
    return Math.pow(CFG.stage.dmg, this.stage - 1) * (CFG.stage.dmgEase[this.stage - 1] ?? 1);
  }
  private get countMul(): number {
    const S = CFG.stage;
    return Math.min(S.countMax, 1 + S.count * (this.stage - 1)) * (S.ease[this.stage - 1] ?? 1);
  }
  get coinVal(): number {
    return Math.pow(CFG.stage.coin, this.stage - 1) * this.mods.coin;
  }
  get finalWave(): boolean {
    return this.wave >= CFG.wavesPerWorld;
  }

  /** Центр загону: ним керує гравець, бійці тримають стрій навколо (окремого ватажка немає) */
  get leader(): Pt {
    // Як і раніше units[0]: без бійців — undefined (місця, де це можливо, перевіряють `if (!L)`)
    return (this.units.length ? this.ctr : undefined) as Pt;
  }

  /** Номер місцевості (0..3): кожен світ — своя */
  get biome(): number {
    return (this.world - 1) % 4;
  }

  /** Головний тип ворога поточної хвилі */
  get waveKind(): EKind {
    return stageKind(this.stage);
  }

  get boss(): Enemy | null {
    for (const e of this.enemies) if (e.boss && e.alive) return e;
    return null;
  }

  /** Живі боси */
  get bosses(): Enemy[] {
    return this.enemies.filter((e) => e.boss && e.alive);
  }

  /** Боси етапу (1–3) */
  get bossIds(): BossId[] {
    return stageBosses(this.stage);
  }

  /** Скільки здоров'я лишилось у всіх босів разом (0..1) */
  get bossFrac(): number {
    let hp = 0;
    for (const e of this.enemies) if (e.boss && e.alive) hp += Math.max(0, e.hp);
    return this.bossMax > 0 ? hp / this.bossMax : 0;
  }

  /** Урон бійця за секунду (без бонусів ящиків) — від нього б'ють леза й гроза */
  get unitDps(): number {
    const G = GUNS[this.gun];
    return (G.dmg * this.mods.dmg * this.mods.fire) / G.fireCd;
  }

  /** Скільки досвіду треба до наступного рівня */
  get xpNeed(): number {
    const X = CFG.xp;
    const l = this.level - 1;
    return Math.round(X.base + X.step * l * (1 + X.growth * l));
  }

  /** Бій кожного бійця: пушка з прокачки × уміння й бонуси забігу */
  stats() {
    const G = GUNS[this.gun];
    const rage = this.buffs.rage > 0 ? 2 : 1;
    return {
      hp: CFG.soldier.hp * this.mods.hp,
      dmg: G.dmg * this.mods.dmg,
      cd: G.fireCd / (this.mods.fire * rage),
      range: G.range,
      splash: G.splash,
    };
  }

  addUnit(x?: number, z?: number): Unit | null {
    if (this.units.length >= CFG.limits.units) return null;
    const L = this.leader;
    const u: Unit = {
      x: x ?? (L ? L.x + rnd(-1.5, 1.5) : 0),
      z: z ?? (L ? L.z + rnd(-1.5, 1.5) : 0),
      hp: 0,
      maxHp: 0,
      cd: Math.random() * 0.5,
      pop: 0.35,
      flash: 0,
      seed: Math.random() * 100,
      face: this.units[0]?.face ?? this.moveAngle,
      aim: 0,
      aimT: 0,
      shotT: 1,
    };
    u.maxHp = u.hp = this.stats().hp;
    this.units.push(u);
    return u;
  }

  refreshHp(heal: boolean): void {
    const max = this.stats().hp;
    for (const u of this.units) {
      u.hp = heal ? max : (u.hp / u.maxHp) * max;
      u.maxHp = max;
    }
  }

  update(dt: number, mx: number, mz: number): void {
    if (this.phase === 'over' || this.phase === 'done') return;
    this.punch = Math.max(0, this.punch - dt * 3);
    // Потужний удар — мить завмирання
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      dt *= 0.06;
    }
    // Смерть боса — повільна мить
    if (this.slowmo > 0) {
      this.slowmo -= dt;
      dt *= 0.3;
    }
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt);
    for (const k of Object.keys(this.buffs) as Buff[]) this.buffs[k] = Math.max(0, this.buffs[k] - dt);
    this.formation(dt, mx, mz);
    this.updateWave(dt);

    // --- сітки
    this.uGrid.clear();
    for (const u of this.units) this.uGrid.add(u);
    this.eGrid.clear();
    this.maxScale = 1;
    for (const e of this.enemies) {
      // У повітрі (бос падає чи стрибає) — не ціль
      if (!e.alive || e.y > 1.2) continue;
      this.eGrid.add(e);
      if (e.scale > this.maxScale) this.maxScale = e.scale;
    }

    this.updateEnemies(dt);
    const ob = this.obstacles;
    if (ob) {
      // Вороги обходять перешкоди; великі боси ламляться крізь, але трусять дерева
      for (const e of this.enemies) {
        if (!e.alive || e.y > 0.5) continue;
        const big = e.scale > 1.7;
        ob.resolve(e, 0.3 * e.scale, !big, big ? this.touchBoss : this.touchFoe);
      }
    }
    this.updateShooting(dt);
    this.updateBullets(dt);
    this.updateEBullets(dt);
    this.updateBlades(dt);
    this.updateStorm(dt);
    this.updateWarnings(dt);
    this.updateHazards(dt);
    this.updatePickups(dt);
    this.updateCrates(dt);
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < f.dur);
    for (const z of this.zaps) z.t += dt;
    this.zaps = this.zaps.filter((z) => z.t < 0.22);

    // --- відновлення
    if (this.mods.regen) {
      const k = 0.015 * this.mods.regen * dt;
      for (const u of this.units) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * k);
    }
    // --- комбо гасне, якщо довго нікого не вбивали
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 0;
    }

    // --- втрати: загиблий боєць зникає зі спалахом
    const before = this.units.length;
    this.units = this.units.filter((u) => {
      if (u.hp > 0) return true;
      this.addFx(u.x, u.z, 1.1, 0xff4040, 0.4);
      this.vfxAdd({ k: 'lost', x: u.x, z: u.z, color: 0xff4040, r: 1 });
      return false;
    });
    if (this.units.length !== before) this.sfx('lost');
    this.enemies = this.enemies.filter((e) => e.alive || e.deathT > 0);

    if (this.units.length === 0) {
      this.prevPhase = this.phase === 'boss' ? 'boss' : 'wave';
      this.phase = 'over';
      this.pendingLevels = 0;
      this.events.push({ type: 'over' });
    }
  }

  /** Хвиля: темп появи, еліта, оточення → бос → перемога */
  private updateWave(dt: number): void {
    const W = CFG.wave;
    if (this.graceT > 0 && this.phase === 'wave') {
      this.graceT -= dt;
      if (this.graceT <= 0) this.prefill();
      return;
    }
    if (this.phase === 'wave' || this.phase === 'boss') {
      this.groupT -= dt;
      if (this.groupT <= 0) {
        this.groupT = W.groupEvery;
        // Під час боса — слабший потік підмоги (у фінального — сильніший)
        this.spawnRate =
          this.phase === 'wave'
            ? ((W.group0 + W.groupStep * this.groupN++) * this.countMul) / W.groupEvery
            : this.lastRate * W.bossSpawnMul * (this.finalWave ? 1.5 : 1);
        if (this.phase === 'wave') this.lastRate = this.spawnRate;
      }
      // Під час заморозки нові не йдуть — передих
      if (this.buffs.freeze <= 0) this.spawnAcc += this.spawnRate * dt;
      while (this.spawnAcc >= 1) {
        const k = this.pickKind();
        this.spawnAcc -= CFG.enemy[k].cost;
        this.spawnEnemy(k);
      }
    }
    if (this.phase === 'wave') {
      this.updateHold(dt);
      const was = this.waveT;
      this.waveT -= dt;
      const E = CFG.elite.at;
      for (let i = 0; i < E.length; i++) {
        // На 1-му етапі — лише одна еліта
        if (this.stage === 1 && i > 0) break;
        if (was > E[i] && this.waveT <= E[i]) this.spawnElite();
      }
      if (this.stage > 1 && was > W.hordeAt && this.waveT <= W.hordeAt) this.horde();
      if (this.waveT <= 0) this.startBoss();
    } else if (this.phase === 'boss') {
      if (!this.boss) this.startWin();
    } else if (this.phase === 'won') {
      this.spawnAcc = 0;
      this.winT -= dt;
      if (this.winT <= 0) {
        this.phase = 'done';
        this.events.push({ type: 'won' });
      }
    }
  }

  /** Рух центру загону й стрій навколо нього (і на головному екрані, без бою) */
  formation(dt: number, mx: number, mz: number): void {
    const L = this.leader;
    if (!L) return;
    const sp = CFG.leaderSpeed * this.mods.speed;
    const ob = this.obstacles;
    const step = (ax: number, az: number, x0: number, z0: number) => {
      L.x = clamp(x0 + ax * sp * dt, -CFG.bound, CFG.bound);
      L.z = clamp(z0 + az * sp * dt, -CFG.bound, CFG.bound);
      if (!ob) return;
      // Центр загону ковзає вздовж перешкод, а не проходить крізь
      ob.resolve(L, 0.3, true);
      L.x = clamp(L.x, -CFG.bound, CFG.bound);
      L.z = clamp(L.z, -CFG.bound, CFG.bound);
    };
    const x0 = L.x;
    const z0 = L.z;
    step(mx, mz, x0, z0);
    if (ob && (mx || mz) && Math.hypot(L.x - x0, L.z - z0) < Math.hypot(mx, mz) * sp * dt * 0.35) {
      // Уперлися лоб у лоб (дерево по центру) — обходимо збоку, куди вільніше
      let bx = L.x;
      let bz = L.z;
      let best = Math.hypot(bx - x0, bz - z0);
      for (const a of [0.9, -0.9]) {
        const c = Math.cos(a);
        const sn = Math.sin(a);
        step(mx * c - mz * sn, mx * sn + mz * c, x0, z0);
        const d = Math.hypot(L.x - x0, L.z - z0);
        if (d > best) {
          best = d;
          bx = L.x;
          bz = L.z;
        }
      }
      L.x = bx;
      L.z = bz;
    }
    this.lx = L.x;
    this.lz = L.z;
    this.moving = mx !== 0 || mz !== 0;
    if (this.moving) {
      this.dustT -= dt;
      if (this.dustT <= 0) {
        this.dustT = 0.11;
        this.vfxAdd({ k: 'dust', x: L.x, z: L.z, r: this.squadR });
      }
    }

    // --- стрій: слоти — спіраль соняшника навколо центру, кожен боєць іде до свого
    const fs = CFG.followSpeed * this.mods.speed;
    let r = 0;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      r = CFG.slotSpacing * Math.sqrt(i + 0.5);
      const a = i * GOLDEN;
      const dx = L.x + Math.cos(a) * r - u.x;
      const dz = L.z + Math.sin(a) * r - u.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-3) {
        const step = Math.min(d, fs * dt * Math.min(1, 0.3 + d));
        u.x += (dx / d) * step;
        u.z += (dz / d) * step;
      }
      if (ob) ob.resolve(u, 0.22, true, d > 0.05 ? this.touchUnit : undefined);
    }
    this.squadR = r + 0.5;
    if (this.moving) this.moveAngle = Math.atan2(mx, mz);
    for (const u of this.units) {
      u.pop = Math.max(0, u.pop - dt);
      u.flash = Math.max(0, u.flash - dt);
      u.aimT -= dt;
      // Цілиться — дивиться на ціль, інакше — куди йде загін
      const want = u.aimT > 0 ? u.aim : this.moveAngle;
      let d = want - u.face;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      u.face += d * Math.min(1, dt * 14);
    }
  }

  /** Склад хвилі: перша — лише головний тип, далі ~30% — вороги з попередніх хвиль світу */
  private pickKind(): EKind {
    const main = this.waveKind;
    if (this.wave === 1 || Math.random() < 0.7) return main;
    return CFG.worlds[this.biome][Math.floor(Math.random() * (this.wave - 1))];
  }

  private updateEnemies(dt: number): void {
    const L = this.leader;
    const frozen = this.buffs.freeze > 0;
    for (const e of this.enemies) {
      e.flash = Math.max(0, e.flash - dt);
      e.age += dt;
      e.burnT -= dt;
      if (!e.alive) {
        e.deathT -= dt;
        continue;
      }
      e.cd -= dt;
      e.bladeT -= dt;
      e.slowT -= dt;
      // Відкидання від влучань затухає
      if (e.kx !== 0 || e.kz !== 0) {
        e.x += e.kx * dt;
        e.z += e.kz * dt;
        const f = Math.max(0, 1 - dt * 9);
        e.kx *= f;
        e.kz *= f;
        if (Math.abs(e.kx) + Math.abs(e.kz) < 0.02) e.kx = e.kz = 0;
      }
      if (e.nest) {
        e.kx = e.kz = 0;
        const N = CFG.goal.nest;
        if (this.phase === 'wave' && !frozen && L && Math.hypot(L.x - e.x, L.z - e.z) < N.near + this.squadR) {
          e.spitT -= dt;
          if (e.spitT <= 0) {
            e.spitT = N.every;
            const a = Math.random() * Math.PI * 2;
            const m = this.spawnEnemy(this.pickKind(), e.x + Math.cos(a) * 1.6, e.z + Math.sin(a) * 1.6);
            if (m) this.vfxAdd({ k: 'spawn', x: m.x, z: m.z, r: m.scale, color: foeColor(m) });
          }
        }
        continue;
      }
      // Поява боса з неба не чекає заморозки
      if (e.boss && e.act === 'intro') {
        this.bossIntro(e, dt);
        continue;
      }
      if (frozen) continue;
      const er = 0.5 * e.scale;
      const slow = (e.slowT > 0 ? (this.mods.frost >= 2 ? 0.45 : 0.6) : 1) * (e.enraged ? 1.35 : 1);
      // Бос зайнятий своїм вмінням — рухом і ударами керує воно
      if (e.boss && this.bossMoves(e, dt)) {
        this.bossPush(e, er);
        continue;
      }

      // Бомбер з підпаленим ґнотом стоїть і чекає вибуху
      if (e.fuse > 0) {
        e.fuse -= dt;
        e.flash = 0.05;
        if (e.fuse <= 0) this.explodeBomber(e, true);
        continue;
      }

      let target: Unit | null = null;
      // Торкається бійця — штовхаємо назовні й б'ємо
      this.uGrid.query(e.x, e.z, er + 1.2, (u) => {
        const rr = er + 0.45;
        const ox = e.x - u.x;
        const oz = e.z - u.z;
        const d2 = ox * ox + oz * oz;
        if (d2 < rr * rr) {
          target ??= u;
          const d = Math.sqrt(d2) || 1e-3;
          e.x += (ox / d) * (rr - d);
          e.z += (oz / d) * (rr - d);
        }
      });

      if (target && e.kind === 'bomber' && !e.boss) {
        e.fuse = CFG.bomb.fuse;
        continue;
      }

      const dx = L.x - e.x;
      const dz = L.z - e.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (target) {
        // Таран у ривку б'є подвійно й зупиняється
        const ram = e.dash < 0;
        if (ram) {
          e.dash = 0;
          e.dashCd = CFG.charge.cd;
        }
        if (e.cd <= 0 || ram) {
          this.hurt(target as Unit, e.dmg * (ram ? 2 : 1));
          e.cd = CFG.enemyAttackCd;
          this.snd.hurt++;
          if (e.boss || ram) this.shake = Math.max(this.shake, 0.15);
        }
      } else if (e.kind === 'charger' && !e.boss) {
        this.chargerMove(e, dx, dz, dist, dt, slow);
      } else {
        // Плювака тримається на відстані, решта йде на загін
        const keep = e.kind === 'spitter' && dist < this.squadR + CFG.spit.range - 1;
        if (!keep) {
          e.x += (dx / dist) * e.speed * slow * dt;
          e.z += (dz / dist) * e.speed * slow * dt;
        }
      }

      // Плювок
      if (e.kind === 'spitter' || e.boss) {
        e.spitT -= dt * (e.enraged ? 1.5 : 1);
        if (e.kind === 'spitter' && e.spitT <= 0 && dist < this.squadR + CFG.spit.range + 1) {
          e.spitT = CFG.spit.cd * rnd(0.8, 1.2) * (e.boss ? 0.5 : 1);
          const a = Math.atan2(dx, dz);
          const n = e.boss ? 3 : 1;
          for (let k = 0; k < n; k++) this.spit(e, a + (k - (n - 1) / 2) * 0.25);
          this.snd.spit++;
        }
      }

      if (e.boss) this.bossAbilities(e, dt);

      // Розштовхування між ворогами (боси штовхають інших самі)
      if (e.boss) {
        this.bossPush(e, er);
        continue;
      }
      this.eGrid.query(e.x, e.z, er + 1.7 * this.maxScale, (o) => {
        if (o === e || !o.alive || o.boss) return;
        const ox = e.x - o.x;
        const oz = e.z - o.z;
        const d2 = ox * ox + oz * oz;
        const min = (er + 0.5 * o.scale) * 0.9;
        if (d2 < min * min && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = (min - d) * 0.5;
          e.x += (ox / d) * push;
          e.z += (oz / d) * push;
        }
      });
    }
  }

  /** Таран: підходить, зупиняється й «заводиться», тоді мчить по прямій */
  private chargerMove(e: Enemy, dx: number, dz: number, dist: number, dt: number, slow: number): void {
    const C = CFG.charge;
    e.dashCd -= dt;
    if (e.dash > 0) {
      e.dash -= dt;
      if (e.dash <= 0) e.dash = -C.time;
      return;
    }
    if (e.dash < 0) {
      e.dash += dt;
      e.x += e.dx * e.speed * C.speed * slow * dt;
      e.z += e.dz * e.speed * C.speed * slow * dt;
      if (e.dash >= 0) {
        e.dash = 0;
        e.dashCd = C.cd;
      }
      return;
    }
    if (e.dashCd <= 0 && dist < C.dist + this.squadR) {
      e.dash = C.windup;
      e.dx = dx / dist;
      e.dz = dz / dist;
      this.snd.charge++;
      return;
    }
    e.x += (dx / dist) * e.speed * slow * dt;
    e.z += (dz / dist) * e.speed * slow * dt;
  }

  /** Бос розштовхує дрібноту */
  private bossPush(e: Enemy, er: number): void {
    this.eGrid.query(e.x, e.z, er + 1, (o) => {
      if (o === e || !o.alive || o.boss) return;
      const ox = o.x - e.x;
      const oz = o.z - e.z;
      const d2 = ox * ox + oz * oz;
      const min = er + 0.5 * o.scale;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        o.x += (ox / d) * (min - d);
        o.z += (oz / d) * (min - d);
      }
    });
  }

  /** Бос падає з неба на позначене місце */
  private bossIntro(e: Enemy, dt: number): void {
    const D = CFG.moves.drop;
    e.actT -= dt;
    const k = Math.max(0, e.actT / D.time);
    e.y = 32 * k * k;
    if (e.actT > 0) return;
    e.y = 0;
    e.act = 'idle';
    e.moveT = Math.max(e.moveT, 2.2);
    // Удар об землю: дрібноту розкидає
    const R = e.scale * 0.8 + 3;
    for (const o of this.enemies) {
      if (o === e || !o.alive) continue;
      const dx = o.x - e.x;
      const dz = o.z - e.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d < R * 1.6) {
        o.kx += (dx / d) * 14;
        o.kz += (dz / d) * 14;
      }
    }
    this.shake = Math.max(this.shake, 0.7);
    this.hitStop = 0.08;
    this.punch = 1;
    this.vfxAdd({ k: 'land', x: e.x, z: e.z, r: R, color: foeColor(e) });
  }

  /**
   * Унікальні вміння босів. Повертає true, коли бос зайнятий (рух і удари — тут).
   *  Король рогачів — кільце рогів, удар по землі, королівська варта довкола загону.
   *  Швидкий демон — ривки крізь загін, лишає вогняний слід.
   *  Мати слизнів — стрибає на загін, при приземленні — слизнята й калюжа слизу.
   *  Мега-громила — жбурляє каміння, тупає поруч себе.
   *  Кислотна королева — кислотна спіраль і кислотний дощ.
   *  Лорд вибухів — закидає бомбами, кличе камікадзе.
   *  Скажений носоріг — таранить (у люті — серією), потім оглушений.
   *  Залізний панцир — ховається в панцир і гасає, потім запаморочений.
   */
  private bossMoves(e: Enemy, dt: number): boolean {
    const M = CFG.moves;
    const L = this.leader;
    if (!L) return false;
    // Лють — на половині здоров'я
    if (!e.enraged && e.hp < e.maxHp * 0.5) {
      e.enraged = true;
      this.events.push({ type: 'msg', text: T.enraged });
      this.sfx('boss');
      this.shake = 0.5;
      this.hitStop = 0.12;
      this.vfxAdd({ k: 'enrage', x: e.x, z: e.z, r: e.scale, color: foeColor(e) });
      if (e.bossId && BOSSES[e.bossId].split && !e.halved) this.splitBoss(e);
    }
    e.actT -= dt;
    switch (e.act) {
      case 'idle': {
        e.moveT -= dt * (e.enraged ? 1 / M.rage : 1);
        if (e.moveT > 0) return false;
        e.moveT = M.every;
        this.bossStart(e);
        return e.act !== 'idle';
      }
      case 'windup':
        // Рве землю копитом, потім мчить
        if (e.actT <= 0) {
          e.act = 'dash';
          e.hits = new Set();
          const d = Math.hypot(e.tx - e.x, e.tz - e.z) || 1;
          e.dx = (e.tx - e.x) / d;
          e.dz = (e.tz - e.z) / d;
          e.actT = d / (M.dash.speed * (e.move === 'ram' ? 0.85 : 1));
          this.snd.charge++;
          this.shake = Math.max(this.shake, 0.2);
        }
        return true;
      case 'dash': {
        const sp = M.dash.speed * (e.move === 'ram' ? 0.85 : 1);
        e.x = clamp(e.x + e.dx * sp * dt, -CFG.bound, CFG.bound);
        e.z = clamp(e.z + e.dz * sp * dt, -CFG.bound, CFG.bound);
        this.contact(e, M.dash.dmg, 0.4);
        // Демон і магмовий бик лишають вогняний слід
        const trail = BOSSES[e.bossId!].trail;
        if (trail && Math.floor(e.actT / 0.09) !== Math.floor((e.actT + dt) / 0.09)) this.addHazard(e.x, e.z, trail, 1.1, 2.6);
        if (e.actT <= 0) {
          // У люті — серія ривків
          const chain = e.enraged ? (e.move === 'ram' ? 3 : 2) : 1;
          e.combo++;
          this.vfxAdd({ k: 'slam', x: e.x, z: e.z, r: e.scale });
          if (e.combo < chain) this.bossDash(e, 0.45);
          else {
            e.combo = 0;
            if (e.move === 'ram') this.bossStun(e, M.stun);
            else e.act = 'idle';
          }
        }
        return true;
      }
      case 'crouch':
        if (e.actT <= 0) {
          e.act = 'leap';
          e.actT = M.leap.time;
          e.dx = e.x;
          e.dz = e.z;
        }
        return true;
      case 'leap': {
        const k = 1 - Math.max(0, e.actT / M.leap.time);
        e.x = e.dx + (e.tx - e.dx) * k;
        e.z = e.dz + (e.tz - e.dz) * k;
        e.y = 4 * M.leap.h * k * (1 - k);
        if (e.actT <= 0) {
          e.y = 0;
          e.act = 'idle';
          for (let i = 0; i < (e.enraged ? 5 : 3); i++) {
            const a = Math.random() * Math.PI * 2;
            this.spawnEnemy('mini', e.x + Math.cos(a) * e.scale * 0.6, e.z + Math.sin(a) * e.scale * 0.6);
          }
          this.punch = 0.7;
        }
        return true;
      }
      case 'throw':
        if (e.actT > 0) return true;
        e.act = 'idle';
        return false;
      case 'spiral': {
        const rate = M.spiral.rate * (e.enraged ? 0.8 : 1);
        if (Math.floor(e.actT / rate) !== Math.floor((e.actT + dt) / rate)) {
          const arms = e.enraged ? 4 : 3;
          const a0 = e.step * 0.37 + (M.spiral.time - e.actT) * 2.2;
          for (let k = 0; k < arms; k++) this.spit(e, a0 + (k / arms) * Math.PI * 2);
          this.snd.spit++;
        }
        if (e.actT <= 0) e.act = 'idle';
        return true;
      }
      case 'shell': {
        // Гасає панцирем: повільно доводиться на загін, відбивається від меж
        const want = Math.atan2(L.x - e.x, L.z - e.z);
        let cur = Math.atan2(e.dx, e.dz);
        let d = want - cur;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        cur += Math.sign(d) * Math.min(Math.abs(d), dt * 1.6);
        e.dx = Math.sin(cur);
        e.dz = Math.cos(cur);
        const sp = M.shell.speed * (e.enraged ? 1.2 : 1);
        e.x += e.dx * sp * dt;
        e.z += e.dz * sp * dt;
        if (Math.abs(e.x) > CFG.bound) e.dx = -e.dx;
        if (Math.abs(e.z) > CFG.bound) e.dz = -e.dz;
        e.x = clamp(e.x, -CFG.bound, CFG.bound);
        e.z = clamp(e.z, -CFG.bound, CFG.bound);
        if (Math.floor(e.actT / 0.5) !== Math.floor((e.actT + dt) / 0.5)) e.hits = new Set();
        this.contact(e, 0.5, 0.3);
        if (e.actT <= 0) this.bossStun(e, 1.4);
        return true;
      }
      case 'stun':
        if (e.actT <= 0) e.act = 'idle';
        return true;
      case 'fan': {
        // Залпи віялом у загін
        const F = M.fan;
        if (e.actT <= 0) {
          const n = F.n + (e.enraged ? 2 : 0);
          const a = Math.atan2(L.x - e.x, L.z - e.z);
          for (let k = 0; k < n; k++) this.spit(e, a + (k / (n - 1) - 0.5) * F.spread * 2);
          this.snd.spit++;
          e.combo++;
          e.actT = F.every;
          if (e.combo >= F.bursts) {
            e.combo = 0;
            e.act = 'idle';
          }
        }
        return true;
      }
      case 'nova':
        if (e.actT <= 0) {
          this.ringVolley(e, e.combo * 0.21);
          e.combo++;
          e.actT = M.nova.every;
          if (e.combo >= M.nova.rings + (e.enraged ? 1 : 0)) {
            e.combo = 0;
            e.act = 'idle';
          }
        }
        return true;
      case 'vortex': {
        // Затягує загін до себе; наприкінці — тупіт
        const dx = e.x - L.x;
        const dz = e.z - L.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d > e.scale * 0.5 + 1.5) {
          const pull = M.vortex.pull * (e.enraged ? 1.2 : 1) * dt;
          L.x = clamp(L.x + (dx / d) * pull, -CFG.bound, CFG.bound);
          L.z = clamp(L.z + (dz / d) * pull, -CFG.bound, CFG.bound);
        }
        if (e.actT <= 0) {
          e.act = 'idle';
          this.slamAt(e.x, e.z, e.scale * 0.5 + 3.6, e.enraged ? 'fire' : undefined);
        }
        return true;
      }
      case 'sink':
        e.y = -e.scale * 1.4 * Math.min(1, 1 - e.actT / M.burrow.sink);
        if (e.actT <= 0) {
          // Під землею: пересувається під загін, місце виходу позначене
          e.act = 'under';
          e.actT = M.burrow.wait * (e.enraged ? 0.8 : 1);
          e.x = clamp(L.x, -CFG.bound, CFG.bound);
          e.z = clamp(L.z, -CFG.bound, CFG.bound);
          this.pushWarning({ x: e.x, z: e.z, r: M.burrow.r + (e.enraged ? 0.6 : 0), dur: e.actT, dmg: CFG.boss.slamDmg * this.dmgMul * M.burrow.dmg, kind: 'slam' });
          this.sfx('warn');
        }
        return true;
      case 'under':
        if (e.actT <= 0) {
          e.act = 'rise';
          e.actT = 0.3;
          this.vfxAdd({ k: 'land', x: e.x, z: e.z, r: M.burrow.r, color: foeColor(e) });
          this.shake = Math.max(this.shake, 0.4);
        }
        return true;
      case 'rise':
        e.y = -e.scale * 1.4 * Math.max(0, e.actT / 0.3);
        if (e.actT <= 0) {
          e.y = 0;
          e.act = 'idle';
          if (e.enraged) this.ringVolley(e);
        }
        return true;
      default:
        return false;
    }
  }

  /** Бос ділиться навпіл: друга половина вистрибує поруч, здоров'я — порівну */
  private splitBoss(e: Enemy): void {
    e.halved = true;
    const hp = e.hp / 2;
    e.hp = hp;
    e.maxHp /= 2;
    e.scale *= 0.82;
    e.share /= 2;
    const a = Math.random() * Math.PI * 2;
    const o = this.spawnEnemy(e.kind, clamp(e.x + Math.cos(a) * e.scale, -CFG.bound, CFG.bound), clamp(e.z + Math.sin(a) * e.scale, -CFG.bound, CFG.bound), e.bossId!);
    if (!o) return;
    Object.assign(o, { hp, maxHp: e.maxHp, scale: e.scale, share: e.share, halved: true, enraged: true, moveT: 1.2, step: e.step + 1 });
    o.kx = Math.cos(a) * 18;
    o.kz = Math.sin(a) * 18;
    e.kx = -o.kx;
    e.kz = -o.kz;
    this.vfxAdd({ k: 'spawn', x: o.x, z: o.z, r: o.scale, color: foeColor(o) });
  }

  /** Почати наступне вміння боса (по черзі зі списку BOSSES[id].moves) */
  private bossStart(e: Enemy): void {
    const M = CFG.moves;
    const L = this.leader;
    const def = BOSSES[e.bossId!];
    const move = def.moves[e.step++ % def.moves.length];
    const rage = e.enraged;
    e.move = move;
    e.combo = 0;
    switch (move) {
      case 'ring':
        this.ringVolley(e);
        break;
      case 'nova':
        e.act = 'nova';
        e.actT = 0;
        break;
      case 'fan':
        e.act = 'fan';
        e.actT = 0.25;
        this.sfx('warn');
        break;
      case 'slam':
        this.slamAt(L.x, L.z, CFG.boss.slamR + this.squadR * 0.5);
        break;
      case 'stomp':
        this.slamAt(e.x, e.z, e.scale * 0.5 + 3.2, def.pool === 'fire' || rage ? def.pool : undefined);
        break;
      case 'meteor':
        this.meteors(e, M.meteor.n + (rage ? 2 : 0));
        break;
      case 'guard':
        this.royalGuard(def.minion ?? e.kind, rage ? 9 : 6);
        break;
      case 'brood':
        for (let k = 0; k < (rage ? 6 : 4); k++) {
          const a = Math.random() * Math.PI * 2;
          const kind = def.minion ?? e.kind;
          const o = this.spawnEnemy(kind, e.x + Math.cos(a) * e.scale * 0.7, e.z + Math.sin(a) * e.scale * 0.7);
          if (o) this.vfxAdd({ k: 'spawn', x: o.x, z: o.z, r: o.scale, color: CFG.enemy[kind].color });
        }
        break;
      case 'dash':
        this.bossDash(e, M.dash.windup);
        break;
      case 'ram':
        this.bossDash(e, M.dash.windup * 1.15);
        break;
      case 'leap':
        e.act = 'crouch';
        e.actT = M.leap.crouch;
        e.tx = clamp(L.x, -CFG.bound, CFG.bound);
        e.tz = clamp(L.z, -CFG.bound, CFG.bound);
        this.pushWarning({ x: e.tx, z: e.tz, r: M.leap.r + (rage ? 0.8 : 0), dur: M.leap.crouch + M.leap.time, dmg: CFG.boss.slamDmg * this.dmgMul, kind: 'slam', pool: def.pool ?? 'slime' });
        this.sfx('warn');
        break;
      case 'burrow':
        e.act = 'sink';
        e.actT = M.burrow.sink;
        this.vfxAdd({ k: 'spawn', x: e.x, z: e.z, r: e.scale, color: foeColor(e) });
        break;
      case 'rock':
      case 'bomb':
      case 'acid':
        this.lobVolley(e, move, rage ? (move === 'bomb' ? 7 : 6) : 4);
        break;
      case 'spiral':
        e.act = 'spiral';
        e.actT = M.spiral.time;
        break;
      case 'shell': {
        e.act = 'shell';
        e.actT = M.shell.time;
        e.hits = new Set();
        const d = Math.hypot(L.x - e.x, L.z - e.z) || 1;
        e.dx = (L.x - e.x) / d;
        e.dz = (L.z - e.z) / d;
        this.sfx('warn');
        this.vfxAdd({ k: 'shellHit', x: e.x, z: e.z, r: e.scale });
        break;
      }
      case 'vortex':
        e.act = 'vortex';
        e.actT = M.vortex.time;
        this.sfx('warn');
        break;
    }
  }

  /** Метеори: падають з неба на загін і довкола нього */
  private meteors(e: Enemy, n: number): void {
    const M = CFG.moves.meteor;
    const L = this.leader;
    const def = BOSSES[e.bossId!];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = i === 0 ? 0 : rnd(1.5, this.squadR + 5);
      const x = clamp(L.x + Math.cos(a) * d, -CFG.bound, CFG.bound);
      const z = clamp(L.z + Math.sin(a) * d, -CFG.bound, CFG.bound);
      this.pushWarning({
        x,
        z,
        r: M.r,
        dur: M.time + i * 0.18,
        dmg: CFG.boss.slamDmg * this.dmgMul * M.dmg,
        kind: 'meteor',
        fx: x + rnd(-4, 4),
        fz: z - 6,
        col: def.rock ?? 0xff6a2a,
        pool: def.pool === 'fire' || (e.enraged && def.rock === 0xff6a2a) ? 'fire' : undefined,
      });
    }
    this.sfx('warn');
  }

  /** Ривок: смуга-попередження, потім мчить крізь загін і далі */
  private bossDash(e: Enemy, windup: number): void {
    const L = this.leader;
    const M = CFG.moves.dash;
    const dx = L.x - e.x;
    const dz = L.z - e.z;
    const d = Math.hypot(dx, dz) || 1;
    const len = d + M.over + (e.kind === 'charger' ? 4 : 0);
    e.tx = clamp(e.x + (dx / d) * len, -CFG.bound, CFG.bound);
    e.tz = clamp(e.z + (dz / d) * len, -CFG.bound, CFG.bound);
    e.act = 'windup';
    e.actT = windup;
    e.dx = dx / d;
    e.dz = dz / d;
    this.pushWarning({ x: e.x, z: e.z, r: e.scale * 0.55 + 0.6, dur: windup, dmg: 0, kind: 'lane', a: Math.atan2(dx, dz), len: Math.hypot(e.tx - e.x, e.tz - e.z) });
    this.sfx('warn');
  }

  private bossStun(e: Enemy, t: number): void {
    e.act = 'stun';
    e.actT = t;
    this.shake = Math.max(this.shake, 0.3);
  }

  /** Бос у ривку б'є всіх, кого зачепив (кожного — раз за ривок) */
  private contact(e: Enemy, dmgK: number, knock: number): void {
    const r = 0.5 * e.scale + 0.45;
    const dmg = CFG.boss.slamDmg * this.dmgMul * dmgK;
    this.uGrid.query(e.x, e.z, r + 1, (u) => {
      if (e.hits?.has(u)) return;
      if (sq(u.x - e.x) + sq(u.z - e.z) > r * r) return;
      e.hits?.add(u);
      this.hurt(u, dmg);
      this.snd.hurt++;
      this.shake = Math.max(this.shake, knock);
    });
  }

  /** Кільце плювків довкола (a0 — поворот кільця; без нього — випадковий) */
  private ringVolley(e: Enemy, a0 = Math.random() * Math.PI * 2): void {
    const n = CFG.boss.burstN + Math.min(8, Math.floor(this.stage / 3)) + (e.enraged ? 4 : 0);
    for (let k = 0; k < n; k++) this.spit(e, a0 + (k / n) * Math.PI * 2);
    this.snd.spit++;
    this.shake = Math.max(this.shake, 0.2);
    this.vfxAdd({ k: 'ring', x: e.x, z: e.z, r: e.scale * 1.5, color: 0x9cff3a });
  }

  private slamAt(x: number, z: number, r: number, pool?: Hazard['kind']): void {
    const B = CFG.boss;
    this.pushWarning({ x, z, r, dur: B.slamWindup, dmg: B.slamDmg * this.dmgMul, kind: 'slam', pool });
    this.sfx('warn');
  }

  /** Королівська варта: підмога вилазить із землі колом довкола загону */
  private royalGuard(kind: EKind, n: number): void {
    const L = this.leader;
    const r = this.squadR + 5;
    const a0 = Math.random() * Math.PI;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * Math.PI * 2;
      const o = this.spawnEnemy(kind, L.x + Math.cos(a) * r, L.z + Math.sin(a) * r);
      if (o) this.vfxAdd({ k: 'spawn', x: o.x, z: o.z, r: o.scale, color: CFG.enemy[kind].color });
    }
    this.sfx('horde');
  }

  /** Закидає загін: камінням, бомбами чи кислотою (летять дугою, місце падіння позначене) */
  private lobVolley(e: Enemy, kind: 'rock' | 'bomb' | 'acid', n: number): void {
    const M = CFG.moves.lob;
    const L = this.leader;
    e.act = 'throw';
    e.actT = 0.5;
    for (let i = 0; i < n; i++) {
      // Перший — точно в центр загону, решта — навколо загону
      const a = Math.random() * Math.PI * 2;
      const d = i === 0 ? 0 : rnd(1, this.squadR + 3.5);
      this.pushWarning({
        x: clamp(L.x + Math.cos(a) * d, -CFG.bound, CFG.bound),
        z: clamp(L.z + Math.sin(a) * d, -CFG.bound, CFG.bound),
        r: M.r * (kind === 'bomb' ? 1.15 : 1),
        dur: M.time + i * 0.12,
        dmg: CFG.boss.slamDmg * this.dmgMul * M.dmg * (kind === 'acid' ? 0.5 : 1),
        kind,
        fx: e.x,
        fz: e.z,
        pool: kind === 'acid' ? 'acid' : kind === 'bomb' && e.enraged ? 'fire' : undefined,
      });
    }
    this.snd.spit++;
  }

  private pushWarning(w: Omit<Warning, 't'>): void {
    if (this.warnings.length < CFG.limits.warnings) this.warnings.push({ ...w, t: 0 });
  }

  private addHazard(x: number, z: number, kind: Hazard['kind'], r = CFG.moves.pool.r, dur = CFG.moves.pool.dur): void {
    if (this.hazards.length >= 48) this.hazards.shift();
    const dps = CFG.moves.pool.dps * this.dmgMul * (kind === 'slime' ? 0.6 : 1);
    this.hazards.push({ x, z, r, t: 0, dur, dps, kind, tick: 0 });
  }

  /** Калюжі: шкода тим, хто стоїть усередині */
  private updateHazards(dt: number): void {
    this.hazards = this.hazards.filter((h) => {
      h.t += dt;
      h.tick -= dt;
      if (h.tick <= 0) {
        h.tick = 0.4;
        this.uGrid.query(h.x, h.z, h.r + 1, (u) => {
          if (sq(u.x - h.x) + sq(u.z - h.z) < sq(h.r)) this.hurt(u, h.dps * 0.4);
        });
      }
      return h.t < h.dur;
    });
  }

  /** Бос кличе підмогу (кожен — своїх) */
  private bossAbilities(e: Enemy, dt: number): void {
    const B = CFG.boss;
    e.summonT -= dt;
    if (e.summonT <= 0) {
      e.summonT = B.summonEvery;
      const kind = BOSSES[e.bossId!].minion ?? e.kind;
      for (let k = 0; k < B.summonN; k++) {
        const a = Math.random() * Math.PI * 2;
        const o = this.spawnEnemy(kind, e.x + Math.cos(a) * e.scale * 0.7, e.z + Math.sin(a) * e.scale * 0.7);
        if (o) this.vfxAdd({ k: 'spawn', x: o.x, z: o.z, r: o.scale, color: CFG.enemy[kind].color });
      }
    }
  }

  private spit(e: Enemy, a: number): void {
    if (this.eBullets.length >= CFG.limits.eBullets) return;
    const sp = CFG.spit.speed;
    this.eBullets.push({
      x: e.x + Math.sin(a) * e.scale * 0.5,
      z: e.z + Math.cos(a) * e.scale * 0.5,
      vx: Math.sin(a) * sp,
      vz: Math.cos(a) * sp,
      dmg: CFG.spit.dmg * this.dmgMul * (e.boss ? 1.5 : 1),
      life: 3,
    });
  }

  /** Найближчий ворог у межах range (до краю тіла: великого боса видно здалеку) */
  private nearest(x: number, z: number, range: number): Enemy | null {
    let best: Enemy | null = null;
    let bd = Infinity;
    this.eGrid.query(x, z, range + 0.5 * this.maxScale, (e) => {
      if (!e.alive || e.y < -0.5) return;
      const d2 = sq(e.x - x) + sq(e.z - z);
      const reach = range + 0.5 * e.scale;
      if (d2 < reach * reach && d2 - sq(0.5 * e.scale) < bd) {
        bd = d2 - sq(0.5 * e.scale);
        best = e;
      }
    });
    return best;
  }

  private updateShooting(dt: number): void {
    const D = GUNS[this.gun];
    const st = this.stats();
    for (const u of this.units) {
      u.shotT += dt;
      u.cd -= dt;
      if (u.cd > 0) continue;
      const best = this.nearest(u.x, u.z, st.range);
      if (!best) {
        u.cd = 0.1;
        continue;
      }
      const dx = best.x - u.x;
      const dz = best.z - u.z;
      const d = Math.hypot(dx, dz) || 1;
      u.aim = Math.atan2(dx, dz);
      u.aimT = 0.6;
      u.shotT = 0;
      u.cd = st.cd * rnd(0.9, 1.1);
      if (D.attack === 'flame') {
        this.flame(u, st.dmg, st.range, u.aim);
        continue;
      }
      if (D.attack === 'zap') {
        this.zap(u, st.dmg, best);
        continue;
      }
      if (this.bullets.length >= CFG.limits.bullets) {
        u.cd = 0.1;
        continue;
      }
      const kind: BKind = D.attack === 'rocket' ? 'rocket' : D.attack === 'snipe' ? 'snipe' : D.attack === 'plasma' ? 'plasma' : 'shot';
      const speed = kind === 'rocket' ? CFG.rocketSpeed : kind === 'snipe' ? CFG.snipeSpeed : CFG.bulletSpeed;
      // Куля вилітає з дула, а не з центру персонажа
      const muzzle = 0.75;
      const ox = u.x + (dx / d) * muzzle;
      const oz = u.z + (dz / d) * muzzle;
      // Дробовик — віялом; «Мультипостріл» додає бічні кулі слабшими (60%)
      const n = D.pellets + this.mods.multi;
      const step = D.pellets > 1 ? D.spread : 0.16;
      const dmg = (st.dmg * (D.pellets + 0.6 * this.mods.multi)) / n;
      const life = (st.range + 0.5 * best.scale + 6) / speed;
      for (let k = 0; k < n; k++) {
        const a = u.aim + (k - (n - 1) / 2) * step + (D.pellets === 1 && D.spread ? rnd(-D.spread, D.spread) : 0);
        const crit = Math.random() < this.mods.crit;
        this.bullets.push({
          x: ox,
          z: oz,
          vx: Math.sin(a) * speed,
          vz: Math.cos(a) * speed,
          dmg: dmg * (crit ? CRIT : 1),
          life,
          splash: st.splash || this.mods.splash,
          pierce: D.pierce + this.mods.pierce,
          kind,
          crit,
          last: null,
          dist: 0,
        });
      }
      this.vfxAdd({ k: 'muzzle', x: ox, z: oz, a: u.aim, color: this.shotColor, r: this.star });
      if (kind === 'snipe') this.vfxAdd({ k: 'rail', x: ox, z: oz, a: u.aim, r: st.range + 1, color: this.shotColor });
      if (kind === 'rocket') this.snd.rocket++;
      else if (kind === 'snipe') this.snd.snipe++;
      else this.snd.shoot++;
    }
  }

  /** Вогнемет: шкода всім у конусі перед собою */
  private flame(u: Unit, dmg: number, range: number, a: number): void {
    const half = 0.5 + 0.12 * this.mods.multi;
    this.eGrid.query(u.x, u.z, range + 0.5 * this.maxScale, (e) => {
      if (!e.alive) return;
      const dx = e.x - u.x;
      const dz = e.z - u.z;
      const d = Math.hypot(dx, dz);
      if (d > range + 0.5 * e.scale) return;
      let da = Math.atan2(dx, dz) - a;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > half + (0.5 * e.scale) / Math.max(d, 0.5)) return;
      const crit = Math.random() < this.mods.crit;
      e.burnT = 0.6;
      this.damage(e, dmg * (crit ? CRIT : 1), crit, 0.04, 'fire');
      if (this.mods.frost) e.slowT = 1.5 + 0.5 * this.mods.frost;
    });
    this.vfxAdd({ k: 'flame', x: u.x, z: u.z, a, r: range });
    this.snd.flame++;
  }

  /** Тесла: блискавка від цілі до сусідніх */
  private zap(u: Unit, dmg: number, first: Enemy): void {
    const pts = [u.x, u.z];
    this.chain(first, dmg, 3 + this.mods.multi, pts);
    this.zaps.push({ pts, t: 0, color: 0x7ff0ff });
    this.snd.zap++;
  }

  /** Ланцюг ударів від ворога до найближчих ще не вражених; повертає вершини ламаної в pts */
  private chain(first: Enemy, dmg: number, jumps: number, pts: number[]): void {
    const hit = new Set<Enemy>();
    let cur: Enemy | null = first;
    for (let j = 0; j <= jumps && cur; j++) {
      const c: Enemy = cur;
      hit.add(c);
      pts.push(c.x, c.z);
      const crit = Math.random() < this.mods.crit;
      this.damage(c, dmg * (crit ? CRIT : 1), crit, 0.3, 'zap');
      dmg *= 0.8;
      let nb: Enemy | null = null;
      let nd = sq(4.5);
      this.eGrid.query(c.x, c.z, 4.5, (e) => {
        if (!e.alive || hit.has(e)) return;
        const d2 = sq(e.x - c.x) + sq(e.z - c.z);
        if (d2 < nd) {
          nd = d2;
          nb = e;
        }
      });
      cur = nb;
    }
  }

  private updateBullets(dt: number): void {
    const qr = 0.5 * this.maxScale + 0.4;
    for (const b of this.bullets) {
      const px = b.x;
      const pz = b.z;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.dist += Math.hypot(b.vx, b.vz) * dt;
      b.life -= dt;
      if (b.life <= 0) {
        // Ракета вибухає й наприкінці польоту
        if (b.kind === 'rocket') this.blast(b.x, b.z, b.splash, b.dmg * 0.7, true);
        continue;
      }
      let hit: Enemy | null = null;
      const sx = b.x - px;
      const sz = b.z - pz;
      const s2 = sx * sx + sz * sz || 1e-6;
      this.eGrid.query((b.x + px) / 2, (b.z + pz) / 2, qr + Math.sqrt(s2) / 2, (e) => {
        if (hit || !e.alive || e === b.last) return;
        const k = clamp(((e.x - px) * sx + (e.z - pz) * sz) / s2, 0, 1);
        if (sq(e.x - px - sx * k) + sq(e.z - pz - sz * k) < sq(0.5 * e.scale + 0.15)) hit = e;
      });
      if (!hit) continue;
      const e = hit as Enemy;
      this.damage(e, b.dmg, b.crit);
      if (this.mods.frost) e.slowT = 1.5 + 0.5 * this.mods.frost;
      // Відкидання вздовж польоту
      if (!e.boss) {
        const k = (b.kind === 'snipe' ? 5 : b.kind === 'rocket' ? 3 : 2.2) / e.scale / (e.elite ? 3 : 1);
        const sp = Math.hypot(b.vx, b.vz) || 1;
        e.kx += (b.vx / sp) * k;
        e.kz += (b.vz / sp) * k;
      }
      if (b.splash) this.blast(b.x, b.z, b.splash, b.dmg * (b.kind === 'shot' ? 0.5 : 0.7), b.kind !== 'shot', b.kind === 'plasma' ? 0xd27aff : undefined);
      else this.vfxAdd({ k: 'hit', x: b.x, z: b.z, color: b.crit ? 0xffe14a : b.kind === 'snipe' ? 0xd9b3ff : this.shotColor, a: Math.atan2(b.vx, b.vz), r: this.star });
      this.snd.hit++;
      if (b.pierce > 0) {
        b.pierce--;
        b.last = e;
        b.dmg *= 0.85;
      } else b.life = 0;
    }
    this.bullets = this.bullets.filter((b) => b.life > 0);
  }

  /** Вибух: шкода всім ворогам у радіусі */
  private blast(x: number, z: number, r: number, dmg: number, big: boolean, color?: number): void {
    this.eGrid.query(x, z, r + 0.5 * this.maxScale, (e) => {
      if (!e.alive) return;
      if (sq(e.x - x) + sq(e.z - z) < sq(r + 0.5 * e.scale)) this.damage(e, dmg, false, 0.15, 'blast');
    });
    if (big) this.addFx(x, z, r, color ?? 0xffa630, 0.35);
    this.vfxAdd({ k: 'boom', x, z, r, color });
    if (big && r > 2) this.punch = Math.max(this.punch, 0.25);
    this.snd.boom++;
  }

  private damage(e: Enemy, dmg: number, crit = false, show = 0.3, cause: Cause = 'hit'): void {
    if (!e.alive || e.y > 1.2 || e.y < -0.5) return;
    // Бос у панцирі майже невразливий, оглушений — вразливіший
    if (e.boss) {
      if (e.act === 'shell') {
        dmg *= CFG.moves.shell.armor;
        if (Math.random() < 0.15) this.vfxAdd({ k: 'shellHit', x: e.x, z: e.z, r: e.scale * 0.5 });
      } else if (e.act === 'stun') dmg *= CFG.moves.stunDmg;
    }
    e.hp -= dmg;
    e.cause = cause;
    e.flash = 0.08;
    if (crit || e.boss || e.elite || Math.random() < show) this.numAdd(e.x, e.scale * 1.2 + 0.4, e.z, dmg, crit ? 'crit' : 'hit');
    if (e.hp <= 0) this.kill(e);
  }

  private kill(e: Enemy): void {
    e.alive = false;
    e.dieMax = e.deathT = DEATH_TIME[deathStyle(e)];
    e.poof = false;
    e.act = 'idle';
    this.kills++;
    this.snd.die++;
    this.addCombo();
    const def = CFG.enemy[e.kind];
    const cv = this.coinVal;
    this.vfxAdd({ k: e.boss ? 'bossDie' : 'die', x: e.x, z: e.z, color: foeColor(e), r: e.scale, a: Math.atan2(e.kx, e.kz), kind: e.kind, cause: e.cause, elite: e.elite });
    if (e.nest) {
      this.shake = 0.5;
      this.punch = 0.5;
      this.addFx(e.x, e.z, e.scale * 1.4, 0xff8a2a, 0.5);
      const N = CFG.goal.nest;
      for (let k = 0; k < 8; k++) this.dropCoin(e.x, e.z, (N.coin * cv) / 8, 4);
      this.goalLeft--;
      if (this.goalLeft <= 0 && !this.goalDone) this.goalComplete(e.x, e.z);
      else this.events.push({ type: 'msg', text: T.goal.nestDown, sub: `${CFG.goal.nest.n - this.goalLeft} / ${CFG.goal.nest.n}` });
      this.sfx('bossDown');
      this.gainXp(3);
      return;
    }
    if (e.boss) {
      this.shake = 0.7;
      this.slowmo = 1.1;
      this.addFx(e.x, e.z, e.scale * 1.6, 0xffffff, 0.6);
      const total = CFG.boss.coin * cv * (this.finalWave ? 2.5 : 1) * e.share;
      for (let k = 0; k < 16; k++) this.dropCoin(e.x, e.z, total / 16, 7);
      this.dropHeart(e.x, e.z);
      // Останній бос — «переможено», інакше — скільки лишилось
      const left = this.bosses.length;
      this.events.push({ type: 'msg', text: left ? `${T.bossName[e.bossId!]} ✖` : T.bossDown });
      this.sfx('bossDown');
    } else {
      const v = def.coin * cv * (e.elite ? CFG.elite.coin : 1);
      if (v > 0) {
        const n = e.elite ? 8 : 1;
        for (let k = 0; k < n; k++) this.dropCoin(e.x, e.z, v / n, e.elite ? 4 : 2.5);
      }
      if (Math.random() < CFG.heart.chance) this.dropHeart(e.x, e.z);
      if (e.elite) {
        if (this.pickups.length < CFG.limits.pickups) this.pickups.push({ x: e.x, z: e.z, t: 0, kind: 'chest' });
        this.addFx(e.x, e.z, e.scale * 1.3, 0xffd23f, 0.45);
        this.sfx('elite');
        this.hitStop = 0.07;
        this.punch = 0.5;
      }
      this.gainXp(def.cost >= 2 ? 2 : 1);
    }
    if (e.kind === 'splitter') {
      for (let k = 0; k < (e.boss ? 6 : 2); k++) {
        const a = Math.random() * Math.PI * 2;
        this.spawnEnemy('mini', e.x + Math.cos(a) * 0.5, e.z + Math.sin(a) * 0.5);
      }
    }
    // Підстрелений бомбер вибухає й шкодить своїм
    if (e.kind === 'bomber' && !e.boss) this.explodeBomber(e, false);
  }

  private addCombo(): void {
    this.combo++;
    this.comboT = CFG.combo.window;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    if (CFG.combo.marks.includes(this.combo)) {
      this.events.push({ type: 'combo', n: this.combo });
      this.sfx('combo');
      // Нагорода за серію — дощ монет навколо загону
      const L = this.leader;
      if (L) for (let k = 0; k < 8; k++) this.dropCoin(L.x + rnd(-3, 3), L.z + rnd(-3, 3), (this.coinVal * this.combo) / 40, 3);
    }
  }

  private gainXp(n: number): void {
    if (this.phase !== 'wave' && this.phase !== 'boss') return;
    this.xp += n;
    while (this.xp >= this.xpNeed) {
      this.xp -= this.xpNeed;
      this.level++;
      this.levelUp();
    }
  }

  /** Новий рівень (чи скриня): чекає вибір уміння */
  private levelUp(): void {
    this.pendingLevels++;
    const L = this.leader;
    if (L) this.vfxAdd({ k: 'levelup', x: L.x, z: L.z, r: this.squadR });
    this.sfx('levelup');
    this.events.push({ type: 'levelup' });
  }

  /** 3 різні вміння на вибір (зважено, без тих, що на максимумі) */
  rollPerks(): PerkId[] {
    const pool = (Object.keys(PERKS) as PerkId[]).filter((id) => this.perks[id] < PERKS[id].max);
    const out: PerkId[] = [];
    while (out.length < 3 && pool.length) {
      let r = Math.random() * pool.reduce((s, id) => s + PERKS[id].weight, 0);
      let i = 0;
      for (; i < pool.length - 1; i++) {
        r -= PERKS[pool[i]].weight;
        if (r <= 0) break;
      }
      out.push(pool.splice(i, 1)[0]);
    }
    return out;
  }

  applyPerk(id: PerkId): void {
    this.pendingLevels = Math.max(0, this.pendingLevels - 1);
    this.perks[id]++;
    const n = this.perks[id];
    const M = this.mods;
    switch (id) {
      case 'power':
        M.dmg *= 1.12;
        break;
      case 'rapid':
        M.fire *= 1.1;
        break;
      case 'multi':
        M.multi = n;
        break;
      case 'pierce':
        M.pierce = n;
        break;
      case 'boom':
        M.splash = 1.1 + 0.35 * (n - 1);
        break;
      case 'frost':
        M.frost = n;
        break;
      case 'crit':
        M.crit = 0.08 * n;
        break;
      case 'vital':
        M.hp *= 1.2;
        this.refreshHp(true);
        break;
      case 'magnet':
        M.magnet = n;
        break;
      case 'blades':
        M.blades = n;
        break;
      case 'storm':
        M.storm = n;
        break;
      case 'armor':
        M.armor *= 0.88;
        break;
      case 'regen':
        M.regen = n;
        break;
      case 'swift':
        M.speed *= 1.1;
        break;
    }
    const L = this.leader;
    if (L) this.vfxAdd({ k: 'ring', x: L.x, z: L.z, r: this.squadR + 1.5, color: 0xffe14a });
  }

  /** Воскресіння (за рекламу): стартовий загін на місці загибелі, вороги поруч — геть */
  revive(): void {
    if (this.phase !== 'over') return;
    this.phase = this.prevPhase;
    this.spawnSquad(this.lx, this.lz);
    this.refreshHp(true);
    for (const e of this.enemies) {
      if (e.alive && !e.boss && sq(e.x - this.lx) + sq(e.z - this.lz) < sq(10)) this.kill(e);
    }
    this.eBullets.length = 0;
    this.warnings.length = 0;
    this.hazards.length = 0;
    this.buffs.shield = 3;
    this.vfxAdd({ k: 'nuke', x: this.lx, z: this.lz, r: 10 });
    this.sfx('heal');
  }

  /** hurtUnits — вибух біля загону (сам підірвався), інакше — підстрелили, шкода ворогам */
  private explodeBomber(e: Enemy, hurtUnits: boolean): void {
    const R = CFG.bomb.radius;
    if (hurtUnits) {
      e.alive = false;
      e.deathT = 0.15;
      const dmg = CFG.bomb.dmg * this.dmgMul * (e.elite ? CFG.elite.dmg : 1);
      this.uGrid.query(e.x, e.z, R + 1, (u) => {
        if (sq(u.x - e.x) + sq(u.z - e.z) < sq(R)) this.hurt(u, dmg);
      });
      this.shake = Math.max(this.shake, 0.25);
      this.snd.hurt++;
    } else {
      const hp = CFG.enemy.bomber.hp * this.hpMul * 2;
      this.eGrid.query(e.x, e.z, R + 1, (o) => {
        if (o !== e && o.alive && sq(o.x - e.x) + sq(o.z - e.z) < sq(R)) this.damage(o, hp, false, 0.2);
      });
    }
    this.addFx(e.x, e.z, R, 0xff6a1a, 0.4);
    this.vfxAdd({ k: 'boom', x: e.x, z: e.z, r: R });
    this.snd.boom++;
  }

  /** Шкода бійцю: щит рятує, броня зменшує */
  private hurt(u: Unit, dmg: number): void {
    if (this.buffs.shield > 0) return;
    if (this.tutor) {
      u.hp = Math.max(1, u.hp - dmg * this.mods.armor * 0.5);
      u.flash = 0.12;
      return;
    }
    u.hp -= dmg * this.mods.armor;
    u.flash = 0.12;
  }

  private updateEBullets(dt: number): void {
    const frozen = this.buffs.freeze > 0;
    for (const b of this.eBullets) {
      if (!frozen) {
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        b.life -= dt;
      }
      if (b.life <= 0) continue;
      this.uGrid.query(b.x, b.z, 1.4, (u) => {
        if (b.life <= 0) return;
        if (sq(u.x - b.x) + sq(u.z - b.z) < sq(0.65)) {
          this.hurt(u, b.dmg);
          b.life = 0;
          this.snd.hurt++;
        }
      });
    }
    this.eBullets = this.eBullets.filter((b) => b.life > 0);
  }

  /** Леза кружляють навколо загону й рубають ворогів */
  private updateBlades(dt: number): void {
    const n = this.mods.blades ? this.mods.blades + 1 : 0;
    this.blades.length = 0;
    const L = this.leader;
    if (!n || !L) return;
    this.bladeA += dt * 3.4;
    const r = this.squadR + 1.3;
    const dmg = this.unitDps * 2;
    for (let i = 0; i < n; i++) {
      const a = this.bladeA + (i / n) * Math.PI * 2;
      const x = L.x + Math.cos(a) * r;
      const z = L.z + Math.sin(a) * r;
      this.blades.push({ x, z });
      this.eGrid.query(x, z, 0.8 + 0.5 * this.maxScale, (e) => {
        if (!e.alive || e.bladeT > 0) return;
        if (sq(e.x - x) + sq(e.z - z) > sq(0.75 + 0.5 * e.scale)) return;
        e.bladeT = 0.4;
        const crit = Math.random() < this.mods.crit;
        this.damage(e, dmg * (crit ? CRIT : 1), crit);
        if (!e.boss) {
          const d = Math.hypot(e.x - L.x, e.z - L.z) || 1;
          e.kx += ((e.x - L.x) / d) * (6 / e.scale);
          e.kz += ((e.z - L.z) / d) * (6 / e.scale);
        }
        this.vfxAdd({ k: 'hit', x: e.x, z: e.z, color: 0xbff4ff });
        this.snd.blade++;
      });
    }
  }

  /** Гроза: раз на кілька секунд блискавка з неба б'є ланцюгом */
  private updateStorm(dt: number): void {
    if (!this.mods.storm || (this.phase !== 'wave' && this.phase !== 'boss')) return;
    this.stormT -= dt;
    if (this.stormT > 0) return;
    this.stormT = Math.max(1.2, 3.2 - 0.45 * this.mods.storm);
    const L = this.leader;
    const cand: Enemy[] = [];
    const r2 = sq(this.viewRadius * 0.8);
    for (const e of this.enemies) if (e.alive && sq(e.x - L.x) + sq(e.z - L.z) < r2) cand.push(e);
    if (!cand.length) return;
    const first = cand[Math.floor(Math.random() * cand.length)];
    this.vfxAdd({ k: 'strike', x: first.x, z: first.z });
    const pts: number[] = [];
    this.chain(first, this.unitDps * 4, 2 + this.mods.storm, pts);
    this.zaps.push({ pts, t: 0, color: 0xfff27a });
    this.snd.zap++;
  }

  /** Червоні кола: коли час вийшов — удар по всіх, хто не втік */
  private updateWarnings(dt: number): void {
    this.warnings = this.warnings.filter((w) => {
      if (this.buffs.freeze <= 0 || w.kind === 'drop') w.t += dt;
      if (w.t < w.dur) return true;
      if (w.kind === 'lane') return false;
      if (w.dmg > 0) {
        this.uGrid.query(w.x, w.z, w.r + 1, (u) => {
          if (sq(u.x - w.x) + sq(u.z - w.z) < sq(w.r)) this.hurt(u, w.dmg);
        });
      }
      if (w.kind === 'bomb') {
        this.addFx(w.x, w.z, w.r, 0xff7a1a, 0.4);
        this.vfxAdd({ k: 'boom', x: w.x, z: w.z, r: w.r * 1.2 });
        this.shake = Math.max(this.shake, 0.3);
      } else if (w.kind === 'rock') {
        this.vfxAdd({ k: 'rock', x: w.x, z: w.z, r: w.r });
        this.shake = Math.max(this.shake, 0.25);
      } else if (w.kind === 'meteor') {
        this.vfxAdd({ k: 'rock', x: w.x, z: w.z, r: w.r });
        this.addFx(w.x, w.z, w.r, w.col ?? 0xff7a1a, 0.35);
        this.shake = Math.max(this.shake, 0.3);
      } else if (w.kind === 'acid') {
        this.vfxAdd({ k: 'ring', x: w.x, z: w.z, r: w.r * 1.5, color: 0x9cff3a });
      } else if (w.kind === 'slam') {
        this.vfxAdd({ k: 'slam', x: w.x, z: w.z, r: w.r });
        this.addFx(w.x, w.z, w.r * 0.8, 0xff7a4a, 0.35);
        this.shake = Math.max(this.shake, 0.35);
        this.punch = Math.max(this.punch, 0.4);
      }
      if (w.pool) this.addHazard(w.x, w.z, w.pool, w.kind === 'slam' ? w.r * 0.8 : w.r);
      this.snd.boom++;
      return false;
    });
  }

  /** Монета одразу зараховується й летить від місця вбивства в гаманець (spread — розкид точки вильоту) */
  private dropCoin(x: number, z: number, v: number, spread: number): void {
    this.collect(v);
    this.snd.coin++;
    if (this.got.length < 64) this.got.push({ x: x + rnd(-0.1, 0.1) * spread, z: z + rnd(-0.1, 0.1) * spread });
  }

  private dropHeart(x: number, z: number): void {
    if (this.hearts.length < CFG.limits.hearts) this.hearts.push({ x, z, t: 0 });
  }

  private collect(v: number): void {
    this.earned += v;
  }

  /** Радіус, з якого загін підбирає речі (магніт збільшує) */
  private get reach(): number {
    return this.squadR + 0.8 + this.mods.magnet * 2.5;
  }

  private updatePickups(dt: number): void {
    const L = this.leader;
    if (!L) return;
    for (const c of this.coins) {
      c.t += dt;
      // Вистрибує фонтаном, підскакує на землі
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      c.vx *= Math.max(0, 1 - dt * 3);
      c.vz *= Math.max(0, 1 - dt * 3);
      const dx = L.x - c.x;
      const dz = L.z - c.z;
      const d = Math.hypot(dx, dz) || 1e-3;
      if (c.t > c.delay) c.pull = true;
      if (c.pull) {
        // Летить до центру загону, розганяючись; піднімається на висоту грудей
        const sp = CFG.coin.pull * Math.min(1, 0.35 + (c.t - c.delay) * 3) + c.t * 6;
        c.x += (dx / d) * Math.min(d, sp * dt);
        c.z += (dz / d) * Math.min(d, sp * dt);
        c.y += (0.9 - c.y) * Math.min(1, dt * 8);
        if (d < 0.8) {
          this.collect(c.v);
          c.v = 0;
          this.snd.coin++;
        }
      } else {
        c.vy -= 24 * dt;
        c.y += c.vy * dt;
        if (c.y < 0.3) {
          c.y = 0.3;
          c.vy = Math.abs(c.vy) * 0.45;
        }
      }
    }
    this.coins = this.coins.filter((c) => c.v > 0);

    const reach = this.reach;
    this.hearts = this.hearts.filter((h) => {
      h.t += dt;
      const d = Math.hypot(h.x - L.x, h.z - L.z);
      if (this.mods.magnet && d < reach + 4) this.pull(h, L, d, dt);
      if (d > reach) return h.t < 25;
      for (const u of this.units) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * CFG.heart.heal);
      this.addFx(L.x, L.z, this.squadR + 1, 0x6bff7a, 0.45);
      this.vfxAdd({ k: 'heal', x: L.x, z: L.z });
      this.sfx('heal');
      return false;
    });
  }

  /** Магніт підтягує річ до загону */
  private pull(o: { x: number; z: number }, L: Pt, d: number, dt: number): void {
    const k = Math.min(d, 9 * dt) / (d || 1);
    o.x += (L.x - o.x) * k;
    o.z += (L.z - o.z) * k;
  }

  /** Ящики з бонусами (і скрині з еліти): з'являються поруч, підбираються дотиком */
  private updateCrates(dt: number): void {
    const L = this.leader;
    if (!L) return;
    if (this.phase === 'wave' || this.phase === 'boss') {
      this.crateT -= dt;
      if (this.crateT <= 0 && !this.pickups.some((p) => p.kind === 'crate') && this.pickups.length < CFG.limits.pickups) {
        this.crateT = CFG.crate.every;
        // Не в дереві й не в ставку: кілька спроб знайти вільне місце
        let x = 0;
        let z = 0;
        for (let k = 0; k < 12; k++) {
          const a = Math.random() * Math.PI * 2;
          const r = rnd(CFG.crate.minDist, CFG.crate.maxDist) + this.squadR;
          x = clamp(L.x + Math.cos(a) * r, -CFG.bound, CFG.bound);
          z = clamp(L.z + Math.sin(a) * r, -CFG.bound, CFG.bound);
          if (!this.obstacles || this.obstacles.free(x, z, 1)) break;
        }
        this.pickups.push({ x, z, t: 0, kind: 'crate' });
      }
    }
    const reach = this.reach;
    this.pickups = this.pickups.filter((p) => {
      p.t += dt;
      const d = Math.hypot(p.x - L.x, p.z - L.z);
      if (d > 45) return false;
      if (this.mods.magnet && d < reach + 4) this.pull(p, L, d, dt);
      if (d > reach || p.t < 0.4) return true;
      this.vfxAdd({ k: 'pickup', x: p.x, z: p.z, color: p.kind === 'chest' ? 0xffd23f : 0xffffff });
      if (p.kind === 'chest') {
        for (let k = 0; k < 10; k++) this.dropCoin(p.x, p.z, this.coinVal * 2, 4);
        this.sfx('chest');
        if (this.phase === 'wave' || this.phase === 'boss') this.levelUp();
      } else this.activate(this.rollPower());
      return false;
    });
  }

  private rollPower(): PowerId {
    const ids = Object.keys(POWERS) as PowerId[];
    let r = Math.random() * ids.reduce((s, id) => s + POWERS[id].weight, 0);
    for (const id of ids) {
      r -= POWERS[id].weight;
      if (r <= 0) return id;
    }
    return ids[0];
  }

  /** Бонус з ящика */
  activate(id: PowerId): void {
    const P = POWERS[id];
    const L = this.leader;
    if (P.dur) this.buffs[id as Buff] = P.dur;
    switch (id) {
      case 'nuke': {
        const r2 = sq(this.viewRadius * 1.2);
        for (const e of this.enemies) {
          if (!e.alive || sq(e.x - L.x) + sq(e.z - L.z) > r2) continue;
          if (e.boss) this.damage(e, e.maxHp * 0.08, false, 0.3, 'blast');
          else if (e.elite) this.damage(e, e.maxHp * 0.4);
          else this.damage(e, e.hp + 1, false, 0, 'blast');
        }
        this.eBullets.length = 0;
        this.shake = 0.6;
        this.vfxAdd({ k: 'nuke', x: L.x, z: L.z, r: this.viewRadius });
        break;
      }
      case 'gold':
        for (let k = 0; k < 24; k++) this.dropCoin(L.x + rnd(-4, 4), L.z + rnd(-4, 4), this.coinVal * 2, 5);
        break;
      default:
        this.vfxAdd({ k: 'ring', x: L.x, z: L.z, r: this.squadR + 3, color: P.color });
    }
    this.events.push({ type: 'power', id });
    this.sfx(id === 'nuke' ? 'nuke' : 'power');
  }

  private addFx(x: number, z: number, r: number, color: number, dur: number): void {
    if (this.fx.length < CFG.limits.fx) this.fx.push({ x, z, r, color, dur, t: 0 });
  }

  private vfxAdd(v: Vfx): void {
    if (this.vfx.length < 400) this.vfx.push(v);
  }

  private numAdd(x: number, y: number, z: number, v: number, kind: Num['kind']): void {
    if (this.nums.length < (kind === 'hit' ? 24 : 48)) this.nums.push({ x, y, z, v, kind });
  }

  private sfx(name: string): void {
    this.events.push({ type: 'sfx', name });
  }

  /** bossId — це бос (його здоров'я ділиться, якщо босів кілька) */
  private spawnEnemy(kind: EKind, x?: number, z?: number, bossId: BossId | null = null): Enemy | null {
    if (this.enemies.length >= CFG.limits.enemies) return null;
    const base = CFG.enemy[kind];
    const P = x === undefined || z === undefined ? this.spawnPoint() : null;
    const boss = bossId !== null;
    const B = boss ? CFG.boss : null;
    const D = bossId ? BOSSES[bossId] : null;
    const fin = B && this.finalWave;
    const many = boss ? this.bossIds.length : 1;
    // Здоров'я боса майже не залежить від типу — кожна хвиля має однаково міцного боса; кілька — кожен слабший
    const hp = (B ? B.hp * (fin ? B.finalHp : 1) * (this.stage === 1 ? B.firstHp : 1) * (D!.hp ?? 1) * MULTI_HP[many - 1] : base.hp) * this.hpMul;
    const e: Enemy = {
      x: P ? P.x : x!,
      z: P ? P.z : z!,
      kind,
      boss,
      bossId,
      move: null,
      share: boss ? (1 + 0.35 * (many - 1)) / many : 1,
      halved: false,
      elite: false,
      hp,
      maxHp: hp,
      speed: B ? B.speed * (fin ? 1.2 : 1) * (D!.speed ?? 1) : base.speed * rnd(0.9, 1.1),
      dmg: base.dmg * this.dmgMul * (B ? B.dmg : 1),
      scale: base.scale * (B ? B.scale * (fin ? B.finalScale : 1) * (D!.size ?? 1) * (many > 1 ? 0.88 : 1) : 1),
      cd: 0,
      flash: 0,
      alive: true,
      deathT: 0,
      seed: Math.random() * 100,
      spitT: B ? 2.5 : rnd(0.5, CFG.spit.cd),
      summonT: B ? 4 : 0,
      fuse: 0,
      kx: 0,
      kz: 0,
      slowT: 0,
      dash: 0,
      dx: 0,
      dz: 0,
      dashCd: rnd(0.5, 2),
      bladeT: 0,
      slamT: B ? 3.5 : 0,
      enraged: false,
      age: 0,
      y: 0,
      act: 'idle',
      actT: 0,
      moveT: 2,
      step: 0,
      combo: 0,
      tx: 0,
      tz: 0,
      hits: null,
      burnT: 0,
      cause: 'hit',
      dieMax: 0.25,
      poof: false,
    };
    // Бос-бомбер б'є як громила
    if (boss && kind === 'bomber') e.dmg = CFG.enemy.brute.dmg * B!.dmg * this.dmgMul;
    this.enemies.push(e);
    return e;
  }

  /** Звідки йде наступний ворог: зграйками з випадкових боків (частіше — назустріч руху), на різній відстані */
  private spawnPoint(): { x: number; z: number } {
    const L = this.leader;
    const cx = L?.x ?? 0;
    const cz = L?.z ?? 0;
    if (this.packN <= 0) {
      this.packN = 1 + Math.floor(Math.random() * (2 + Math.min(5, this.stage)));
      this.packA = this.moving && Math.random() < 0.4 ? this.moveAngle + rnd(-1, 1) : Math.random() * Math.PI * 2;
      this.packD = this.viewRadius + rnd(-2, 6);
    }
    this.packN--;
    const B = CFG.bound - 1;
    let x = 0;
    let z = 0;
    for (let i = 0; i < 4; i++) {
      const a = this.packA + rnd(-0.25, 0.25) + (i > 1 ? Math.PI : 0);
      const d = this.packD + rnd(-2, 2);
      x = clamp(cx + Math.sin(a) * d, -B, B);
      z = clamp(cz + Math.cos(a) * d, -B, B);
      // Біля краю карти — не впритул до загону
      if (sq(x - cx) + sq(z - cz) > 144) break;
    }
    return { x, z };
  }

  /** Після передиху карта оживає: зграйки ворогів з'являються навколо загону */
  private prefill(): void {
    const L = this.leader;
    const cx = L ? L.x : this.ctr.x;
    const cz = L ? L.z : this.ctr.z;
    const n = Math.round((10 + this.stage * 2) * Math.sqrt(this.countMul));
    for (let i = 0; i < n; ) {
      const pack = 1 + Math.floor(Math.random() * 3);
      const a = Math.random() * Math.PI * 2;
      const d = rnd(13, this.viewRadius + 3);
      for (let k = 0; k < pack && i < n; k++, i++) {
        const kind = this.pickKind();
        const B = CFG.bound - 1;
        const o = this.spawnEnemy(kind, clamp(cx + Math.sin(a) * d + rnd(-1.5, 1.5), -B, B), clamp(cz + Math.cos(a) * d + rnd(-1.5, 1.5), -B, B));
        if (o) this.vfxAdd({ k: 'spawn', x: o.x, z: o.z, r: o.scale, color: CFG.enemy[kind].color });
      }
    }
  }

  /** Еліта: велика золота, лишає скриню з умінням */
  private spawnElite(): void {
    const k = this.waveKind;
    const e = this.spawnEnemy(k === 'bomber' ? 'grunt' : k);
    if (!e) return;
    const E = CFG.elite;
    e.elite = true;
    e.hp = e.maxHp = e.maxHp * E.hp;
    e.dmg *= E.dmg;
    e.scale *= E.scale;
    e.speed *= 0.9;
    this.events.push({ type: 'msg', text: T.elite, sub: T.eliteSub });
    this.sfx('elite');
  }

  /** Оточення: кільце ворогів навколо загону — треба прорватися */
  private horde(): void {
    const L = this.leader;
    if (!L) return;
    const k = this.waveKind;
    const kind: EKind = k === 'grunt' || k === 'runner' || k === 'splitter' ? k : 'grunt';
    const n = Math.min(40, 10 + this.stage * 2);
    const r = this.viewRadius + 1;
    const a0 = Math.random() * Math.PI;
    for (let i = 0; i < n; i++) {
      const a = a0 + ((i + rnd(-0.35, 0.35)) / n) * Math.PI * 2;
      const rr = r + rnd(-1.5, 3);
      this.spawnEnemy(kind, L.x + Math.cos(a) * rr, L.z + Math.sin(a) * rr);
    }
    this.events.push({ type: 'msg', text: T.horde, sub: T.hordeSub });
    this.sfx('horde');
  }

  private startWave(): void {
    this.phase = 'wave';
    this.waveT = this.waveLen;
    this.setupGoal();
    const sub = this.goal === 'nests' ? T.goal.nests : this.goal === 'hold' ? T.goal.hold : T.kind[this.waveKind];
    this.events.push({ type: 'msg', text: `${T.stage} ${this.stage}`, sub, icon: `en_${this.waveKind}` });
    this.sfx('wave');
  }

  /** Ціль етапу: 2-а хвиля світу — гнізда, 3-я — точка, 4-а — по черзі за світом; 1-а хвиля й бос світу — без цілі.
   *  У першому світі цілі з 3-го етапу (гнізда), 4-й — точка: на 2-му етапі гравець ще звикає */
  private setupGoal(): void {
    const w = this.wave;
    this.goal =
      w === 1 || w === CFG.wavesPerWorld || this.stage === 2
        ? 'none'
        : this.world === 1
          ? w === 3 ? 'nests' : 'hold'
          : w === 2 ? 'nests' : w === 3 ? 'hold' : this.world % 2 ? 'hold' : 'nests';
    const free = (x: number, z: number) => !this.obstacles || this.obstacles.free(x, z, 2.2);
    const spot = (d: [number, number], a: number) => {
      let x = 0;
      let z = 0;
      for (let k = 0; k < 16; k++) {
        const aa = a + rnd(-0.5, 0.5);
        const r = rnd(d[0], d[1]);
        x = clamp(Math.cos(aa) * r, -CFG.bound + 4, CFG.bound - 4);
        z = clamp(Math.sin(aa) * r, -CFG.bound + 4, CFG.bound - 4);
        if (free(x, z)) break;
      }
      return { x, z };
    };
    if (this.goal === 'nests') {
      const N = CFG.goal.nest;
      const a0 = Math.random() * Math.PI * 2;
      this.goalLeft = 0;
      for (let i = 0; i < N.n; i++) {
        const { x, z } = spot(N.dist as [number, number], a0 + (i / N.n) * Math.PI * 2);
        const e = this.spawnEnemy('grunt', x, z);
        if (!e) continue;
        e.nest = true;
        e.hp = e.maxHp = CFG.enemy.grunt.hp * N.hp * this.hpMul;
        e.speed = 0;
        e.dmg = 0;
        e.scale = N.scale;
        e.spitT = rnd(0, N.every);
        e.age = 1;
        this.goalLeft++;
      }
    } else if (this.goal === 'hold') {
      const H = CFG.goal.hold;
      const { x, z } = spot(H.dist as [number, number], Math.random() * Math.PI * 2);
      this.zone = { x, z, r: H.r, p: 0 };
    }
  }

  /** Точка: заповнюється, поки центр загону в колі, повільно спадає поза ним */
  private updateHold(dt: number): void {
    const Z = this.zone;
    if (!Z || this.goalDone) return;
    const inside = Math.hypot(this.ctr.x - Z.x, this.ctr.z - Z.z) < Z.r;
    Z.p = clamp(Z.p + (inside ? dt / CFG.goal.hold.time : -dt / 30), 0, 1);
    if (Z.p >= 1) {
      const cv = this.coinVal;
      for (let k = 0; k < 14; k++) this.dropCoin(Z.x, Z.z, (CFG.goal.hold.coin * cv) / 14, 5);
      this.goalComplete(Z.x, Z.z);
    }
  }

  /** Ціль виконано: скриня, свято, бос приходить одразу */
  private goalComplete(x: number, z: number): void {
    this.goalDone = true;
    if (this.pickups.length < CFG.limits.pickups) this.pickups.push({ x, z, t: 0, kind: 'chest' });
    this.addFx(x, z, 3, 0x7fe8ff, 0.6);
    this.vfxAdd({ k: 'pickup', x, z, color: 0x7fe8ff });
    this.events.push({ type: 'msg', text: T.goal.done, sub: T.goal.reward });
    this.sfx('elite');
    this.punch = 0.6;
    if (this.phase === 'wave') this.waveT = Math.min(this.waveT, 3);
  }

  private startBoss(): void {
    this.phase = 'boss';
    this.bossMax = 0;
    // Боси падають з неба неподалік загону — місця позначені колами; кілька — по черзі з різних боків
    const L = this.leader;
    const ids = this.bossIds;
    const a0 = Math.random() * Math.PI * 2;
    ids.forEach((id, i) => {
      const a = a0 + (i / ids.length) * Math.PI * 2;
      const d = 8 + this.squadR + i * 1.5;
      const x = clamp((L?.x ?? 0) + Math.cos(a) * d, -CFG.bound + 3, CFG.bound - 3);
      const z = clamp((L?.z ?? 0) + Math.sin(a) * d, -CFG.bound + 3, CFG.bound - 3);
      const e = this.spawnEnemy(BOSSES[id].kind, x, z, id);
      if (!e) return;
      const D = CFG.moves.drop;
      this.bossMax += e.maxHp;
      e.act = 'intro';
      e.actT = D.time + i * 0.7;
      e.y = 32;
      // Різні боси — різні вміння не одночасно
      e.moveT = 2.2 + i * 1.7;
      this.pushWarning({ x, z, r: e.scale * 0.8 + 3, dur: e.actT, dmg: CFG.boss.slamDmg * this.dmgMul * D.dmg, kind: 'drop' });
    });
    const sub = ids.map((id) => T.bossName[id]).join(' & ');
    this.events.push({ type: 'msg', text: ids.length > 1 ? `${T.boss} ×${ids.length}!` : `${T.boss}!`, sub, icon: `boss_${ids[0]}` });
    this.sfx('boss');
    this.shake = 0.4;
  }

  /** Бос упав: решта ворогів розсипається, монети летять до загону */
  private startWin(): void {
    this.phase = 'won';
    this.winT = CFG.wave.winTime;
    this.pendingLevels = 0;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      e.alive = false;
      e.cause = 'hit';
      e.dieMax = e.deathT = DEATH_TIME[deathStyle(e)];
      e.poof = false;
      this.vfxAdd({ k: 'die', x: e.x, z: e.z, color: foeColor(e), r: e.scale, kind: e.kind, cause: 'hit' });
    }
    this.eBullets.length = 0;
    this.warnings.length = 0;
    this.hazards.length = 0;
    // Скрині й ящики, що лишились, — монетами
    for (const p of this.pickups) for (let k = 0; k < 5; k++) this.dropCoin(p.x, p.z, this.coinVal * 2, 3);
    this.pickups.length = 0;
  }
}

const sq = (v: number) => v * v;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
