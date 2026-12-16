// Кадр для обкладинки: загін + орда в секторі __ang, без шкоди (немає смужок здоров'я й почервоніння), без нових ворогів
window.__setup = () => {
  const g = game(), L = g.leader;
  g.gun = window.__gun || 'rifle'; g.gunIdx = ['pistol','smg','rifle','shotgun','flamer','bazooka','minigun','rail','tesla','plasma'].indexOf(g.gun); g.rank = 0;
  g.mods.dmg = 0;
  g.enemies.length = 0;
  const front = ['runner','splitter','grunt','bomber','runner','grunt','splitter'];
  const back = ['brute','turtle','charger','grunt','turtle','charger'];
  let n = 0;
  const ang = window.__ang ?? Math.PI / 2, spread = window.__spread ?? 1.1, d0 = window.__d0 ?? 4.6;
  const rows = window.__rows ?? 5;
  for (let row = 0; row < rows; row++) {
    const d = d0 + row * 2.0, cnt = 3 + row;
    for (let i = 0; i < cnt; i++) {
      const a = ang + (i / (cnt - 1) - 0.5) * spread + (row % 2) * 0.06 + Math.sin(n * 1.7) * 0.05;
      const list = row < 2 ? front : back;
      const k = list[(n++ + row) % list.length];
      const o = g.spawnEnemy(k, L.x + Math.sin(a) * d, L.z + Math.cos(a) * d);
      if (o) { o.speed *= 0.05; o.dmg = 0; Object.defineProperty(o, 'flash', { get: () => 0, set: () => {} }); }
    }
  }
  return g.enemies.length;
};
window.__each = () => { const g = game(); g.goalDone = true; g.zone = null; g.waveT = 999; g.spawnAcc = 0; for (const u of g.units) u.hp = u.maxHp; };
