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
export const RANK_COLORS = [0x2f7bff, 0x14c7b4, 0x9b59ff, 0xe0384f, 0x3a4256, 0xff3fc8, 0xff8a2a, 0xffc21a, 0xf4f4f4];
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
  bulletSpeed: 40,
  snipeSpeed: 42,
  rocketSpeed: 15,
  /** Хвиль у світі; остання — найважча з фінальним босом */
  wavesPerWorld: 5,
  /** Етап = (світ − 1) · 5 + хвиля; з кожним етапом вороги міцніші, а монети дорожчі */
  /** ease — менше ворогів на перших етапах (навчання); hpEase / dmgEase — м'якший ріст міцності й урону на 2–5 етапах,
   *  щоб після першого етапу (≈2 покупки) складність росла плавно, а з 6-го — як раніше */
  stage: {
    hp: 1.27,
    dmg: 1.12,
    count: 0.06,
    countMax: 2.4,
    coin: 1.17,
    ease: [0.45, 0.58, 0.68, 0.78, 0.88, 0.95],
    hpEase: [1, 0.82, 0.76, 0.88, 0.94],
    dmgEase: [1, 0.88, 0.9, 0.94, 0.97],
  },
  wave: {
    /** Скільки триває хвиля до появи боса, с; first — на 1-му етапі (перша хвилина гри — швидка перемога) */
    duration: 30,
    first: 14,
    /** Передих на старті етапу до появи перших ворогів, с */
    startDelay: 2.5,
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
    grunt: { hp: 10, speed: 5.6, dmg: 6, scale: 1, color: 0x8a3ab0, coin: 1, cost: 1 },
    runner: { hp: 6, speed: 7.8, dmg: 4, scale: 0.8, color: 0xffc21a, coin: 1, cost: 0.7 },
    splitter: { hp: 14, speed: 5.2, dmg: 6, scale: 1.1, color: 0xd8406e, coin: 1, cost: 1.3 },
    mini: { hp: 5, speed: 6.8, dmg: 3, scale: 0.6, color: 0xf07aa0, coin: 0, cost: 0 },
    brute: { hp: 40, speed: 4.6, dmg: 15, scale: 1.6, color: 0xcfe0ee, coin: 3, cost: 3 },
    spitter: { hp: 9, speed: 5.0, dmg: 5, scale: 1, color: 0x6ab040, coin: 2, cost: 2 },
    bomber: { hp: 7, speed: 7.4, dmg: 0, scale: 0.9, color: 0x3aa0d8, coin: 1, cost: 1 },
    charger: { hp: 18, speed: 4.4, dmg: 10, scale: 1.15, color: 0x2f6fc0, coin: 2, cost: 1.6 },
    turtle: { hp: 45, speed: 3.4, dmg: 9, scale: 1.3, color: 0x6a8a3a, coin: 3, cost: 2.6 },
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
    firstHp: 0.2,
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
    /** Віяло: куль у віялі, розкид (рад), залпів і пауза між ними */
    fan: { n: 5, spread: 0.6, bursts: 3, every: 0.32 },
    /** Нова: кілець поспіль і пауза між ними */
    nova: { rings: 3, every: 0.45 },
    /** Метеори з неба: скільки, час падіння, радіус, частка шкоди */
    meteor: { n: 5, time: 1.4, r: 2, dmg: 0.7 },
    /** Вир: скільки триває, швидкість затягування загону (лідер біжить 5.8) */
    vortex: { time: 2.4, pull: 3.2 },
    /** Підкоп: пірнає, сидить під землею (місце виходу позначене), радіус і частка шкоди виходу */
    burrow: { sink: 0.45, wait: 0.95, r: 3.4, dmg: 0.9 },
  },
  /** Еліта: золота аура, міцніша, після смерті лишає скриню (монети + вміння). at — на якій секунді до боса */
  elite: { hp: 6, dmg: 1.5, scale: 1.45, coin: 8, at: [15] },
  /** Бонусні цілі етапу (паралельно з хвилею): гнізда, що плодять монстрів, і точка, яку треба втримати.
   * Виконав — скриня й монети, бос приходить одразу; не виконав — хвиля йде як завжди. */
  goal: {
    // Гнізда (етапи 3, 7, 9…) за аналітикою були в ~1.5 раза важчі за інші етапи: гравці лізли до них і гинули в натовпі.
    // Тепер міцність менша, плодять рідше й лише коли загін близько (не всі три одразу зі старту)
    nest: { n: 3, hp: 18, scale: 2.4, every: 3.6, near: 10, dist: [10, 15], coin: 6 },
    hold: { r: 3.4, time: 9, dist: [10, 13], coin: 30 },
  },
  /** Економіка перших етапів (аналітика: 3/4 спроб етапу 2 — з силою < 0.8 від потрібної, бо не було на що прокачатись;
   *  у середньому ~6 поразок поспіль, на цьому губили половину гравців).
   *  firstWin — монети до нагороди за першу перемогу (етап 1: вистачає на 3–4 покупки);
   *  lossMul — множник монет за поразку на етапах 2..lossUpTo (кожна спроба — відчутна покупка) */
  economy: { firstWin: 200, lossMul: 1.6, lossUpTo: 5 },
  /** Щоденна нагорода (причина повернутись завтра): множник «найдешевшої покупки» за 1..7-й день поспіль; далі — як 7-й */
  daily: { mul: [5, 7, 9, 11, 14, 18, 25] },
  enemyAttackCd: 0.7,
  /** Ящик із сюрпризом: бонус на кілька секунд — рідко */
  crate: { first: 12, every: 24, minDist: 7, maxDist: 12 },
  coin: { pull: 26 },
  heart: { chance: 0.01, heal: 0.3 },
  /** Досвід за забіг: рівень → вибір 1 з 3 умінь (рідко: ~1–2 за хвилю) */
  xp: { base: 30, step: 25, growth: 0.2 },
  combo: { window: 2, marks: [25, 50, 100, 200, 400] },
  limits: { units: 256, enemies: 800, bullets: 1500, eBullets: 300, coins: 600, hearts: 8, fx: 96, pickups: 4, warnings: 16 },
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

/**
 * Боси. Перші 8 — «королі» звичайних ворогів (ід = тип ворога), далі 12 нових персонажів.
 * Кожен етап 1–20 — свій бос (BOSS_ORDER); після 20-го коло повторюється, і часом виходять 2–3 боси разом.
 */
export type BossId =
  | 'grunt'
  | 'runner'
  | 'splitter'
  | 'bomber'
  | 'brute'
  | 'phantom'
  | 'spitter'
  | 'charger'
  | 'twins'
  | 'turtle'
  | 'frost'
  | 'baron'
  | 'glacier'
  | 'hydra'
  | 'mammoth'
  | 'bull'
  | 'magma'
  | 'witch'
  | 'volcano'
  | 'titan';
/**
 * Вміння боса (по черзі зі списку):
 *  ring — кільце плювків; nova — три кільця поспіль; fan — віяло плювків у загін (тричі);
 *  slam — удар по землі під загоном; stomp — тупіт довкола себе; meteor — дощ із неба на загін;
 *  guard — підмога вилазить колом довкола загону; brood — підмога біля себе;
 *  dash — ривок крізь загін; ram — таранить серією, потім оглушений;
 *  leap — стрибок на загін; burrow — пірнає під землю й вистрибує під загоном;
 *  rock / bomb / acid — закидає загін; spiral — кислотна спіраль; shell — панцир гасає;
 *  vortex — затягує загін до себе, потім тупає.
 */
export type BossMove =
  | 'ring'
  | 'nova'
  | 'fan'
  | 'slam'
  | 'stomp'
  | 'meteor'
  | 'guard'
  | 'brood'
  | 'dash'
  | 'ram'
  | 'leap'
  | 'burrow'
  | 'rock'
  | 'bomb'
  | 'acid'
  | 'spiral'
  | 'shell'
  | 'vortex';
/** Що в боса на голові/спині (окрема модель поверх тіла) */
export type Gear = 'crown' | 'tiara' | 'horns' | 'spikes' | 'ice' | 'flame' | 'hat';
export interface BossDef {
  /** Тіло (модель ворога) і підмога за замовчуванням */
  kind: EKind;
  color: number;
  gear: Gear;
  moves: BossMove[];
  /** Множники здоров'я, швидкості й розміру */
  hp?: number;
  speed?: number;
  size?: number;
  /** Кого кличе на підмогу (інакше — свій тип) */
  minion?: EKind;
  /** Слід під час ривка, калюжа після стрибка, колір метеорів */
  trail?: 'fire' | 'acid' | 'slime';
  pool?: 'fire' | 'acid' | 'slime';
  rock?: number;
  /** На половині здоров'я ділиться навпіл */
  split?: boolean;
  /** Частинки довкола (колір) */
  aura?: number;
}
export const BOSSES: Record<BossId, BossDef> = {
  // Галявина
  grunt: { kind: 'grunt', color: 0x7a45b8, gear: 'crown', moves: ['ring', 'slam', 'guard'] },
  runner: { kind: 'runner', color: 0xe0384f, gear: 'crown', moves: ['dash'], trail: 'fire', hp: 0.9 },
  splitter: { kind: 'splitter', color: 0x2fb4e0, gear: 'crown', moves: ['leap'], pool: 'slime', minion: 'mini' },
  bomber: { kind: 'bomber', color: 0xff7a1a, gear: 'crown', moves: ['bomb', 'bomb', 'brood'] },
  brute: { kind: 'brute', color: 0x9a5a2a, gear: 'crown', moves: ['rock', 'stomp'] },
  // Пустеля
  phantom: { kind: 'runner', color: 0xe0b050, gear: 'horns', moves: ['burrow', 'fan', 'dash'], hp: 0.9, aura: 0xf0d890 },
  spitter: { kind: 'spitter', color: 0xe04fc8, gear: 'crown', moves: ['spiral', 'acid'] },
  charger: { kind: 'charger', color: 0x6a7fa8, gear: 'crown', moves: ['ram'] },
  twins: { kind: 'splitter', color: 0xff7ab0, gear: 'tiara', moves: ['leap', 'fan'], pool: 'acid', minion: 'mini', split: true, hp: 1.1 },
  turtle: { kind: 'turtle', color: 0x2a9a7a, gear: 'crown', moves: ['shell', 'ring'] },
  // Тундра
  frost: { kind: 'grunt', color: 0x7fd8ff, gear: 'ice', moves: ['nova', 'meteor', 'guard'], rock: 0xbfefff, aura: 0xe0f8ff },
  baron: { kind: 'bomber', color: 0xe8f0ff, gear: 'hat', moves: ['meteor', 'brood', 'bomb'], rock: 0xffffff },
  glacier: { kind: 'turtle', color: 0x9ad8f0, gear: 'ice', moves: ['shell', 'vortex', 'nova'], hp: 1.1, aura: 0xe0f8ff },
  hydra: { kind: 'spitter', color: 0x4ac83a, gear: 'spikes', moves: ['fan', 'spiral', 'acid'], pool: 'acid' },
  mammoth: { kind: 'charger', color: 0x8a6a4a, gear: 'horns', moves: ['ram', 'vortex', 'stomp'], hp: 1.1, size: 1.1 },
  // Лава
  bull: { kind: 'charger', color: 0xff5a1a, gear: 'flame', moves: ['ram', 'meteor'], trail: 'fire', aura: 0xff8a2a },
  magma: { kind: 'splitter', color: 0xff8a2a, gear: 'flame', moves: ['leap', 'nova', 'meteor'], pool: 'fire', minion: 'mini', aura: 0xffb040 },
  witch: { kind: 'spitter', color: 0xb03aff, gear: 'tiara', moves: ['vortex', 'spiral', 'burrow', 'fan'], aura: 0xd890ff },
  volcano: { kind: 'bomber', color: 0x8a1a1a, gear: 'horns', moves: ['meteor', 'bomb', 'brood', 'nova'], rock: 0xff6a2a, aura: 0xff5020 },
  titan: { kind: 'brute', color: 0x4a4a62, gear: 'spikes', moves: ['rock', 'vortex', 'stomp', 'meteor', 'guard', 'nova'], hp: 1.15, size: 1.15, minion: 'grunt', rock: 0xff6a2a, aura: 0xff5020 },
};
/** Бос кожного етапу 1–20 */
export const BOSS_ORDER: BossId[] = [
  'grunt', 'runner', 'splitter', 'bomber', 'brute',
  'phantom', 'spitter', 'charger', 'twins', 'turtle',
  'frost', 'baron', 'glacier', 'hydra', 'mammoth',
  'bull', 'magma', 'witch', 'volcano', 'titan',
];
/** Скільки босів разом: 1, 2 чи 3 — здоров'я кожного (сумарно трохи більше за одного) */
export const MULTI_HP = [1, 0.62, 0.46];

/** Хеш етапу: стабільний «випадок» для складу босів */
const hashStage = (s: number) => {
  let h = Math.imul(s ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

/**
 * Боси етапу. 1–20 — по одному, кожен свій. Далі коло повторюється з тим самим головним,
 * але часом до нього приходять 1–2 інші: завжди на останньому етапі світу, і що далі — то частіше.
 */
export function stageBosses(stage: number): BossId[] {
  const main = BOSS_ORDER[(stage - 1) % BOSS_ORDER.length];
  const loop = Math.floor((stage - 1) / BOSS_ORDER.length);
  if (loop === 0) return [main];
  const h = hashStage(stage);
  const fin = stageWave(stage) === CFG.wavesPerWorld;
  let n = 1;
  if (fin) n = loop >= 2 ? 3 : 2;
  else if (h % 100 < Math.min(70, 25 + loop * 15)) n = loop >= 3 && h % 7 < 3 ? 3 : 2;
  const out = [main];
  let k = h >>> 8;
  while (out.length < n) {
    const b = BOSS_ORDER[k % BOSS_ORDER.length];
    if (!out.includes(b)) out.push(b);
    k += 7;
  }
  return out;
}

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
