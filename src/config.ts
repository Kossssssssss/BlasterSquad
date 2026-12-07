/** Усі числа балансу — крутити тут. */

/** Лінійка зброї: прокачуєш пушку кілька разів — вона еволюціонує в наступну */
export type GunId = 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'flamer' | 'bazooka' | 'minigun' | 'rail' | 'tesla' | 'plasma';
export type EKind = 'grunt' | 'runner' | 'splitter' | 'mini' | 'brute' | 'spitter' | 'bomber' | 'charger' | 'turtle';
/** Лише 4 прокачки: пушка, темп стрільби, кількість бійців, монети за вбивство */
export type UpgId = 'gun' | 'fire' | 'squad' | 'coin';
export type PerkId =
  | 'power'
  | 'rapid'
  | 'multi'
  | 'pierce'
  | 'boom'
  | 'frost'
  | 'crit'
  | 'vital'
  | 'magnet'
  | 'blades'
  | 'storm'
  | 'armor'
  | 'regen'
  | 'swift';
export type PowerId = 'nuke' | 'freeze' | 'rage' | 'shield' | 'gold';

/** Як б'є пушка: куля, ракета, рейка (пробиває), вогонь конусом, блискавка ланцюгом, плазма (вибухає) */
export type Attack = 'bullet' | 'rocket' | 'snipe' | 'flame' | 'zap' | 'plasma';

interface GunDef {
  /** Урон за влучання на 1-й зірці (далі × UPG.gun.star за кожну зірку) */
  dmg: number;
  fireCd: number;
  range: number;
  /** Радіус вибуху (0 — без вибуху) */
  splash: number;
  /** Скількох ворогів пробиває куля */
  pierce: number;
  /** Куль за постріл (дробовик) і розкид між ними, рад */
  pellets: number;
  spread: number;
  attack: Attack;
  icon: string;
}

interface EnemyDef {
  hp: number;
  speed: number;
  dmg: number;
  scale: number;
  color: number;
  /** Монет за вбивство (множиться на етап) */
  coin: number;
  /** Скільки «місць» хвилі займає (важкі вороги рідші) */
  cost: number;
}

/** Порядок — порядок еволюції. Урон підібрано стендом: реальна сила (по одній цілі й по натовпу) кожної наступної ≈ ×2. */
export const GUNS: Record<GunId, GunDef> = {
  pistol: { dmg: 5, fireCd: 0.65, range: 8.5, splash: 0, pierce: 0, pellets: 1, spread: 0, attack: 'bullet', icon: '🔫' },
  smg: { dmg: 5.7, fireCd: 0.34, range: 8.5, splash: 0, pierce: 0, pellets: 1, spread: 0, attack: 'bullet', icon: '🔫' },
  rifle: { dmg: 12, fireCd: 0.45, range: 10, splash: 0, pierce: 1, pellets: 1, spread: 0, attack: 'bullet', icon: '🔫' },
  shotgun: { dmg: 18.5, fireCd: 1.0, range: 8.5, splash: 0, pierce: 0, pellets: 5, spread: 0.08, attack: 'bullet', icon: '💥' },
  flamer: { dmg: 9, fireCd: 0.13, range: 8.5, splash: 0, pierce: 0, pellets: 1, spread: 0, attack: 'flame', icon: '🔥' },
  bazooka: { dmg: 115, fireCd: 1.2, range: 11, splash: 2.4, pierce: 0, pellets: 1, spread: 0, attack: 'rocket', icon: '🚀' },
  minigun: { dmg: 68, fireCd: 0.12, range: 10, splash: 0, pierce: 0, pellets: 1, spread: 0.05, attack: 'bullet', icon: '🔫' },
  rail: { dmg: 1270, fireCd: 1.3, range: 15, splash: 0, pierce: 4, pellets: 1, spread: 0, attack: 'snipe', icon: '🎯' },
  tesla: { dmg: 900, fireCd: 0.8, range: 10, splash: 0, pierce: 0, pellets: 1, spread: 0, attack: 'zap', icon: '⚡' },
  plasma: { dmg: 740, fireCd: 0.45, range: 11, splash: 1.7, pierce: 0, pellets: 1, spread: 0, attack: 'plasma', icon: '🔮' },
};
export const GUN_IDS = Object.keys(GUNS) as GunId[];

/**
 * Прокачка. Ціна = cost · growth^рівень.
 *  gun   — stars рівнів на пушку, кожен × star до урону; після останньої зірки — еволюція в наступну (ціна × evolve).
 *  fire  — +per до темпу за рівень; кожні tier рівнів кулі змінюють колір.
 *  squad — +1 боєць за рівень, кожен рівень × hp до життя; кожні tier рівнів — нове звання (колір форми).
 *  coin  — +per до монет за рівень; кожні tier рівнів монети дорожчають на вигляд (бронза → діамант).
 */
export const UPG = {
  gun: { cost: 50, growth: 1.22, stars: 5, star: 1.13, evolve: 1.5 },
  fire: { cost: 65, growth: 1.33, max: 30, per: 0.08, tier: 5 },
  squad: { cost: 80, growth: 1.35, max: 40, hp: 1.06, tier: 5 },
  coin: { cost: 70, growth: 1.36, max: 30, per: 0.1, tier: 5 },
};
export const SHOP_IDS: UpgId[] = ['gun', 'fire', 'squad', 'coin'];
export const upgMax = (id: UpgId): number => (id === 'gun' ? GUN_IDS.length * UPG.gun.stars - 1 : UPG[id].max);
/** Пушка і зірка (0..stars-1) для рівня прокачки «Зброя» */
export const gunAt = (lvl: number): { id: GunId; idx: number; star: number } => {
  const idx = Math.min(GUN_IDS.length - 1, Math.floor(lvl / UPG.gun.stars));
  return { id: GUN_IDS[idx], idx, star: lvl - idx * UPG.gun.stars };
};
/** Колір куль за рівнем темпу (кожні 5 рівнів — новий) */
export const FIRE_COLORS = [0xfff27a, 0xffb03a, 0xff5a4a, 0xff5ad8, 0xa07aff, 0x5ae8ff, 0xffffff];
/** Колір форми загону за званням (кожні 5 рівнів «Загону») */
export const RANK_COLORS = [0x5a9a3a, 0x3f86ff, 0x14c7b4, 0xff8a2a, 0xe0384f, 0x9b59ff, 0xffc21a, 0x3a4256, 0xff3fc8];
/** Монети: бронза, срібло, золото, смарагд, рубін, діамант, веселка */
export const COIN_COLORS = [0xd08848, 0xd8e2ee, 0xffc21a, 0x3ae08a, 0xff3b6a, 0x7fe8ff, 0xffffff];
export const tierOf = (id: 'fire' | 'squad' | 'coin', lvl: number): number => Math.floor(lvl / UPG[id].tier);

export const CFG = {
  /** Половина сторони арени */
  bound: 70,
  leaderSpeed: 5.8,
  followSpeed: 12,
  /** Відстань між бійцями у строю */
  slotSpacing: 0.95,
  /** Бійців на старті (без прокачки «Загону») і їхнє життя */
  soldier: { hp: 30, start: 3 },
  bulletSpeed: 24,
  snipeSpeed: 42,
  rocketSpeed: 15,
  /** Хвиль у світі; остання — найважча з фінальним босом */
  wavesPerWorld: 5,
  /** Етап = (світ − 1) · 5 + хвиля; з кожним етапом вороги міцніші, а монети дорожчі */
  /** ease — менше ворогів на перших етапах (навчання) */
  stage: { hp: 1.27, dmg: 1.12, count: 0.06, countMax: 2.4, coin: 1.17, ease: [0.45, 0.8, 0.85, 0.9] },
  wave: {
    /** Скільки триває хвиля до появи боса, с */
    duration: 30,
    /** Темп появи росте кожні groupEvery с: за крок (group0 + groupStep · номер) · множник етапу */
    groupEvery: 3.75,
    group0: 2,
    groupStep: 3,
    /** Зграї підмоги під час боса (частка останньої зграї хвилі) */
    bossSpawnMul: 0.2,
    /** Пауза після перемоги — монети злітаються до загону, с */
    winTime: 2.2,
    /** На якій секунді до боса оточення (з 2-го етапу) */
    hordeAt: 14,
  },
  /** Головний тип ворога кожної хвилі світу (по колу: галявина, пустеля, тундра, лава) */
  worlds: [
    ['grunt', 'runner', 'splitter', 'bomber', 'brute'],
    ['runner', 'spitter', 'charger', 'splitter', 'turtle'],
    ['grunt', 'bomber', 'turtle', 'spitter', 'charger'],
    ['charger', 'splitter', 'spitter', 'bomber', 'brute'],
  ] as EKind[][],
  enemy: {
    grunt: { hp: 10, speed: 5.6, dmg: 6, scale: 1, color: 0x7a45b8, coin: 1, cost: 1 },
    runner: { hp: 6, speed: 7.8, dmg: 4, scale: 0.8, color: 0xe0384f, coin: 1, cost: 0.7 },
    splitter: { hp: 14, speed: 5.2, dmg: 6, scale: 1.1, color: 0x2fb4e0, coin: 1, cost: 1.3 },
    mini: { hp: 5, speed: 6.8, dmg: 3, scale: 0.6, color: 0x2fb4e0, coin: 0, cost: 0 },
    brute: { hp: 40, speed: 4.6, dmg: 15, scale: 1.6, color: 0x9a5a2a, coin: 3, cost: 3 },
    spitter: { hp: 9, speed: 5.0, dmg: 5, scale: 1, color: 0xe04fc8, coin: 2, cost: 2 },
    bomber: { hp: 7, speed: 7.4, dmg: 0, scale: 0.9, color: 0xff7a1a, coin: 1, cost: 1 },
    charger: { hp: 18, speed: 4.4, dmg: 10, scale: 1.15, color: 0x6a7fa8, coin: 2, cost: 1.6 },
    turtle: { hp: 45, speed: 3.4, dmg: 9, scale: 1.3, color: 0x2a9a7a, coin: 3, cost: 2.6 },
  } satisfies Record<EKind, EnemyDef>,
  /** Плювака: тримає дистанцію й плюється */
  spit: { range: 8, cd: 3, dmg: 5, speed: 9 },
  /** Бомбер: підбігає, гніт і вибух (і коли його підстрелили — шкодить своїм) */
  bomb: { radius: 2.4, dmg: 30, fuse: 0.4 },
  /** Таран: зупиняється, «заводиться» (windup) і мчить по прямій */
  charge: { dist: 9, windup: 0.65, time: 0.7, speed: 3.4, cd: 2.6 },
  /** speed — швидкість боса; hp — здоров'я на 1-му етапі (далі × stage.hp); фінальний бос світу — × finalHp і більший;
   *  slam — удар по землі: червоне коло під загоном, за windup с — шкода всім у колі */
  boss: {
    hp: 900,
    /** Перший бос — навчальний */
    firstHp: 0.4,
    dmg: 2.5,
    scale: 3,
    speed: 2.2,
    coin: 40,
    burstEvery: 4.5,
    burstN: 6,
    summonEvery: 7,
    summonN: 3,
    finalHp: 1.6,
    finalScale: 1.25,
    slamEvery: 6.5,
    slamR: 3.4,
    slamWindup: 1.15,
    slamDmg: 22,
  },
  /** Унікальні вміння босів. dmg — частка від boss.slamDmg. Лють — вміння частіше (×rage). */
  moves: {
    every: 5.2,
    rage: 0.65,
    /** Ривок (Швидкий демон, Скажений носоріг): підготовка, швидкість, проскакує далі за ціль */
    dash: { windup: 0.85, speed: 24, over: 7, dmg: 0.8 },
    /** Після ривка носоріг/панцир оглушений: шкода по ньому × stunDmg */
    stun: 1.8,
    stunDmg: 1.5,
    /** Стрибок Матері слизнів */
    leap: { crouch: 0.45, time: 1.05, r: 3.6, h: 7 },
    /** Каміння громили, бомби лорда, кислота королеви: час польоту, радіус */
    lob: { time: 1.25, r: 2.1, dmg: 0.75 },
    /** Кислотна спіраль */
    spiral: { time: 2.6, rate: 0.085 },
    /** Панцир крутиться й гасає: шкода по ньому × armor */
    shell: { time: 3.2, speed: 8.5, armor: 0.25 },
    /** Калюжі (кислота, слиз, вогонь): радіус, тривалість, шкода/с */
    pool: { r: 2, dur: 4.5, dps: 8 },
    /** Поява боса: падає з неба */
    drop: { time: 1.5, dmg: 0.5 },
  },
  /** Еліта: золота аура, міцніша, після смерті лишає скриню (монети + вміння). at — на якій секунді до боса */
  elite: { hp: 6, dmg: 1.5, scale: 1.45, coin: 8, at: [15] },
  enemyAttackCd: 0.7,
  /** Ящик із сюрпризом: бонус на кілька секунд — рідко */
  crate: { first: 12, every: 24, minDist: 7, maxDist: 12 },
  coin: { pull: 26 },
  heart: { chance: 0.01, heal: 0.3 },
  /** Досвід за забіг: рівень → вибір 1 з 3 умінь (рідко: ~1–2 за хвилю) */
  xp: { base: 30, step: 25, growth: 0.2 },
  combo: { window: 2, marks: [25, 50, 100, 200, 400] },
  limits: { units: 256, enemies: 800, bullets: 1500, eBullets: 300, coins: 600, hearts: 8, fx: 96, pickups: 4, warnings: 8 },
};

/** Уміння за забіг (вибір 1 з 3 на новому рівні) — приємні, але не вирішальні */
export const PERKS: Record<PerkId, { icon: string; max: number; weight: number }> = {
  power: { icon: '💥', max: 5, weight: 3 },
  rapid: { icon: '⏩', max: 5, weight: 3 },
  multi: { icon: '🔱', max: 2, weight: 2 },
  pierce: { icon: '🗡️', max: 2, weight: 2 },
  boom: { icon: '💣', max: 2, weight: 2 },
  frost: { icon: '❄️', max: 2, weight: 2 },
  crit: { icon: '💢', max: 3, weight: 2 },
  vital: { icon: '❤️', max: 3, weight: 2 },
  magnet: { icon: '🧲', max: 2, weight: 1 },
  blades: { icon: '🌀', max: 3, weight: 2 },
  storm: { icon: '🌩️', max: 3, weight: 2 },
  armor: { icon: '🦺', max: 3, weight: 2 },
  regen: { icon: '💚', max: 2, weight: 2 },
  swift: { icon: '👟', max: 2, weight: 1 },
};

/** Бонуси з ящиків: dur — тривалість, с (0 — миттєвий) */
export const POWERS: Record<PowerId, { icon: string; dur: number; color: number; weight: number }> = {
  nuke: { icon: '☢️', dur: 0, color: 0xff7a1a, weight: 12 },
  freeze: { icon: '🧊', dur: 4, color: 0x7fd8ff, weight: 22 },
  rage: { icon: '😡', dur: 6, color: 0xff3b3b, weight: 25 },
  shield: { icon: '🛡️', dur: 5, color: 0x5fb0ff, weight: 22 },
  gold: { icon: '💰', dur: 0, color: 0xffd23f, weight: 19 },
};

export const stageWorld = (stage: number) => Math.floor((stage - 1) / CFG.wavesPerWorld) + 1;
export const stageWave = (stage: number) => ((stage - 1) % CFG.wavesPerWorld) + 1;
export const stageKind = (stage: number): EKind => CFG.worlds[(stageWorld(stage) - 1) % 4][stageWave(stage) - 1];

/** 1234 → 1.2K */
export function fmt(n: number): string {
  n = Math.floor(n);
  if (n < 1000) return String(n);
  const u = ['K', 'M', 'B', 'T'];
  let i = -1;
  while (n >= 1000 && i < u.length - 1) {
    n /= 1000;
    i++;
  }
  return (n < 10 ? n.toFixed(1) : String(Math.floor(n))).replace(/\.0$/, '') + u[i];
}
