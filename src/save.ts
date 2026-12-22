/** Прогрес: монети, етап, прокачка (назавжди), рекорди. */
import { CFG, GUN_IDS, gunAt, SHOP_IDS, tierOf, UPG, upgMax, type GunId, type UpgId } from './config';
import { platform } from './platform';

const KEY = 'blaster-squad-v4';
const OLD_KEYS = ['blaster-squad-v3', 'blaster-squad-v2'];

/** Що дає прокачка в бою */
export interface Meta {
  gun: GunId;
  /** Зірка пушки (0..4) — від неї потужніший вигляд пострілів */
  star: number;
  /** Множник урону від зірок пушки */
  dmg: number;
  /** Множник темпу */
  fire: number;
  /** Бійців понад стартових */
  squad: number;
  /** Множник життя бійців */
  hp: number;
  /** Множник монет */
  coin: number;
  /** Візуальні рівні: колір куль, звання (колір форми), вигляд монет */
  fireTier: number;
  rank: number;
  coinTier: number;
}

const zeroUpg = (): Record<UpgId, number> => ({ gun: 0, fire: 0, squad: 0, coin: 0 });

export const save = {
  coins: 0,
  /** Поточний етап (1..): світ = ⌈етап / 5⌉ */
  stage: 1,
  muted: false,
  /** Налаштування: гучність музики й ефектів (0..100), якість графіки, колір загону (-1 — за званням) */
  music: 100,
  sfx: 100,
  gfx: 'high' as 'high' | 'low',
  color: -1,
  runs: 0,
  upg: zeroUpg(),
  /** Найкраще комбо за весь час */
  bestCombo: 0,
  /** Загальний час у бою, с (для аналітики) */
  time: 0,
  /** Щоденна нагорода: день (за місцевим часом, від 1970), коли забрали востаннє, і котрий це день поспіль (1..7) */
  daily: 0,
  streak: 0,
};

const int = (v: unknown, min: number, max: number, def: number) =>
  typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : def;

/** Читати після platform.init(), щоб підхопити data-модуль SDK. false — збереження ще не було (новий гравець). */
export function loadSave(): boolean {
  try {
    const raw = platform.getItem(KEY);
    if (!raw) {
      // Стара система прокачки несумісна — зі старого збереження беремо лише звук
      for (const k of OLD_KEYS) {
        const o = platform.getItem(k);
        if (o) {
          save.muted = !!JSON.parse(o).muted;
          break;
        }
      }
      return false;
    }
    const d = JSON.parse(raw);
    save.coins = int(d.coins, 0, 1e15, 0);
    save.stage = int(d.stage, 1, 99999, 1);
    save.runs = int(d.runs, 0, 1e9, 0);
    save.muted = !!d.muted;
    save.music = int(d.music, 0, 100, 100);
    save.sfx = int(d.sfx, 0, 100, 100);
    save.gfx = d.gfx === 'low' ? 'low' : 'high';
    save.color = int(d.color, -1, 99, -1);
    save.bestCombo = int(d.bestCombo, 0, 1e9, 0);
    save.time = int(d.time, 0, 1e10, 0);
    save.daily = int(d.daily, 0, 1e7, 0);
    save.streak = int(d.streak, 0, CFG.daily.mul.length, 0);
    for (const id of SHOP_IDS) save.upg[id] = int(d.upg?.[id], 0, upgMax(id), 0);
    return true;
  } catch {
    /* зіпсоване збереження — починаємо з нуля */
    return false;
  }
}

export function persist(): void {
  platform.setItem(KEY, JSON.stringify(save));
}

/** Наступна покупка «Зброї» — еволюція в нову пушку */
export const evolving = (lvl = save.upg.gun): boolean => gunAt(lvl).star === UPG.gun.stars - 1;

export function upgCost(id: UpgId, lvl = save.upg[id]): number {
  const u = UPG[id];
  return Math.round(u.cost * Math.pow(u.growth, lvl) * (id === 'gun' && evolving(lvl) ? UPG.gun.evolve : 1));
}

export function canBuy(id: UpgId): boolean {
  return save.upg[id] < upgMax(id) && save.coins >= upgCost(id);
}

export function buy(id: UpgId): boolean {
  if (!canBuy(id)) return false;
  save.coins -= upgCost(id);
  save.upg[id]++;
  persist();
  return true;
}

/** Номер сьогоднішнього дня за місцевим часом */
function today(): number {
  const d = new Date();
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60_000) / 86_400_000);
}

/** Котрий день поспіль можна забрати зараз (1..7); 0 — сьогодні вже забрали. Після 7-го — новий тиждень; пропустив день — знову з першого. */
export function dailyDue(): number {
  const t = today();
  if (save.daily === t) return 0;
  return save.daily === t - 1 ? (save.streak % CFG.daily.mul.length) + 1 : 1;
}

/** 7-й день поспіль дає ще й нову пушку (безкоштовна еволюція), якщо вона ще є */
export const dailyGun = (day: number): GunId | null => {
  if (day !== CFG.daily.mul.length) return null;
  const g = gunAt(save.upg.gun);
  return GUN_IDS[g.idx + 1] ?? null;
};

/** Нагорода за день поспіль: у «найдешевших покупках» — щоб і на 30-му етапі була відчутна */
export function dailyCoins(day: number): number {
  const open = SHOP_IDS.filter((id) => save.upg[id] < upgMax(id));
  const base = open.length ? Math.min(...open.map((id) => upgCost(id))) : 100 * Math.pow(CFG.stage.coin, save.stage - 1);
  return Math.round(base * CFG.daily.mul[Math.min(day, CFG.daily.mul.length) - 1]);
}

/** Забрати сьогоднішню нагороду: монети (0 — вже забрано) і нова пушка на 7-й день */
export function claimDaily(): { coins: number; gun: GunId | null } {
  const day = dailyDue();
  if (!day) return { coins: 0, gun: null };
  const coins = dailyCoins(day);
  const gun = dailyGun(day);
  save.coins += coins;
  if (gun) save.upg.gun = GUN_IDS.indexOf(gun) * UPG.gun.stars;
  save.daily = today();
  save.streak = day;
  persist();
  return { coins, gun };
}

/** Почати гру з нуля (звук лишається як був) */
export function resetAll(): void {
  save.coins = 0;
  save.stage = 1;
  save.runs = 0;
  save.bestCombo = 0;
  save.time = 0;
  save.upg = zeroUpg();
  persist();
}

/** Етап пройдено: далі наступний; 'world' — це був фінальний бос світу */
export function stageCleared(): 'wave' | 'world' {
  const last = save.stage % CFG.wavesPerWorld === 0;
  save.stage++;
  persist();
  return last ? 'world' : 'wave';
}

/** Що дає прокачка з рівнями u */
export function meta(u: Record<UpgId, number> = save.upg): Meta {
  const g = gunAt(u.gun);
  return {
    gun: g.id,
    star: g.star,
    dmg: Math.pow(UPG.gun.star, g.star),
    fire: 1 + UPG.fire.per * u.fire,
    squad: u.squad,
    hp: Math.pow(UPG.squad.hp, u.squad),
    coin: 1 + UPG.coin.per * u.coin,
    fireTier: tierOf('fire', u.fire),
    rank: tierOf('squad', u.squad),
    coinTier: tierOf('coin', u.coin),
  };
}

/** Сила загону (для порівняння з потрібною на етапі) */
export function squadPower(m: Meta = meta()): number {
  // Кожна наступна пушка ≈ ×2 (так підібрано урон у GUNS)
  const gun = Math.pow(2, GUN_IDS.indexOf(m.gun));
  const n = (CFG.soldier.start + m.squad) / CFG.soldier.start;
  return Math.round(10 * gun * m.dmg * m.fire * Math.pow(n, 0.85) * Math.pow(m.hp, 0.4));
}

/** Потрібна сила для етапу: з такою бот-симуляція зазвичай перемагає */
export function stagePower(stage: number): number {
  const s = stage - 1;
  return Math.round(POWER_K * Math.pow(POWER_G, Math.min(s, 19)) * Math.pow(POWER_G2, Math.max(0, s - 19)));
}
/** Калібрування (підібрано симуляцією): далі 20-го етапу кількість ворогів уже не росте — сила потрібна повільніше */
const POWER_K = 15;
const POWER_G = 1.38;
const POWER_G2 = 1.25;
