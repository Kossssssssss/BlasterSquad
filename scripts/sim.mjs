#!/usr/bin/env node
// Бот-симуляція балансу. Спершу зібрати логіку гри (без DOM):
//   npx rolldown scripts/sim-entry.ts --format esm --file .sim/game.mjs --platform node && sed -i 's/^import.meta.glob(\[.*$/const __noGlob = {};/' .sim/game.mjs
// Запуск: node scripts/sim.mjs <етапи через кому> <спроб> <kite|goal> <gun,fire,squad,coin>
// Бот-симуляція балансу: етап × рівні прокачки → % перемог. bot: kite (тікає від ворогів, кружляє) або goal (ще й іде до цілі етапу)
import { Game, UPG, gunAt, tierOf } from '../.sim/game.mjs';
const meta = (u) => { const g = gunAt(u.gun); return { gun: g.id, star: g.star, dmg: Math.pow(UPG.gun.star, g.star), fire: 1 + UPG.fire.per * u.fire, squad: u.squad, hp: Math.pow(UPG.squad.hp, u.squad), coin: 1 + UPG.coin.per * u.coin, fireTier: tierOf('fire', u.fire), rank: tierOf('squad', u.squad), coinTier: tierOf('coin', u.coin) }; };
function run(stage, upg, bot) {
  const g = new Game({ stage, meta: meta(upg) });
  let t = 0, ang = Math.random() * 6.28;
  for (let f = 0; f < 60 * 240; f++) {
    while (g.pendingLevels > 0) g.applyPerk(g.rollPerks()[0]);
    const L = g.units[0];
    let mx = 0, mz = 0;
    if (L) {
      // Відштовхування від ворогів поблизу + кружляння
      let fx = 0, fz = 0;
      for (const e of g.enemies) { if (!e.alive || e.nest) continue; const dx = L.x - e.x, dz = L.z - e.z, d2 = dx * dx + dz * dz; if (d2 < 100) { fx += dx / d2; fz += dz / d2; } }
      ang += 0.01;
      mx = Math.cos(ang) * 0.4 + fx * 6; mz = Math.sin(ang) * 0.4 + fz * 6;
      if (bot === 'goal' && !g.goalDone && g.phase === 'wave') {
        let tg = g.zone;
        if (g.goal === 'nests') { let bd = 1e9; for (const e of g.enemies) if (e.nest && e.alive) { const d = Math.hypot(e.x - L.x, e.z - L.z); if (d < bd) { bd = d; tg = e; } } if (tg && bd < 7) tg = null; }
        if (tg) { const dx = tg.x - L.x, dz = tg.z - L.z, d = Math.hypot(dx, dz) || 1; mx += dx / d * 1.2; mz += dz / d * 1.2; }
      }
      const n = Math.hypot(mx, mz); if (n > 1) { mx /= n; mz /= n; }
    }
    g.update(1 / 60, mx, mz);
    for (const ev of g.events) { if (ev.type === 'won') return { won: true, t: f / 60, goal: g.goalDone }; if (ev.type === 'over') return { won: false, t: f / 60, goal: g.goalDone }; }
    g.events.length = 0;
  }
  return { won: false, t: 240, goal: g.goalDone };
}
const [stages, N, bot, lv] = [process.argv[2] ?? '2,3,4', +(process.argv[3] ?? 12), process.argv[4] ?? 'kite', process.argv[5] ?? '0,0,0,0'];
const [gun, fire, squad, coin] = lv.split(',').map(Number);
for (const s of stages.split(',').map(Number)) {
  let w = 0, gd = 0, tt = 0;
  for (let i = 0; i < N; i++) { const r = run(s, { gun, fire, squad, coin }, bot); w += r.won; gd += r.goal; tt += r.t; }
  console.log(`stage ${s} bot ${bot} upg ${lv}: win ${Math.round((100 * w) / N)}%  goal ${Math.round((100 * gd) / N)}%  avg ${(tt / N).toFixed(0)}s`);
}
