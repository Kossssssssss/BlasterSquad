/** Перешкоди мапи: кола на землі. Тверді виштовхують загін і ворогів, м'які (кущі) лише шелестять */
export interface Solid {
  x: number;
  z: number;
  r: number;
  /** Посилання на екземпляр декору (для похитування), -1 — без ефекту */
  id: number;
  soft: boolean;
}

const CELL = 4;
const PAD = 1;
const key = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);

export class Obstacles {
  private cells = new Map<number, Solid[]>();

  add(x: number, z: number, r: number, id: number, soft = false): void {
    const s: Solid = { x, z, r, id, soft };
    // Коло реєструється в кожній клітинці, яку зачіпає (із запасом на радіус того, хто наштовхується) —
    // тоді пошук дивиться лише в одну клітинку
    const m = r + PAD;
    const x0 = Math.floor((x - m) / CELL);
    const x1 = Math.floor((x + m) / CELL);
    const z0 = Math.floor((z - m) / CELL);
    const z1 = Math.floor((z + m) / CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = key(cx, cz);
        let a = this.cells.get(k);
        if (!a) this.cells.set(k, (a = []));
        a.push(s);
      }
    }
  }

  /**
   * Виштовхнути коло (p, rad) з твердих перешкод; торкання (і м'яких теж) кличе onTouch.
   * push = false — лише торкання (великі боси ламляться крізь, але хитають дерева).
   */
  resolve(p: { x: number; z: number }, rad: number, push: boolean, onTouch?: (s: Solid, nx: number, nz: number) => void): void {
    const a = this.cells.get(key(Math.floor(p.x / CELL), Math.floor(p.z / CELL)));
    if (!a) return;
    for (let i = 0; i < a.length; i++) {
      const s = a[i];
      const dx = p.x - s.x;
      const dz = p.z - s.z;
      const R = s.r + rad;
      const d2 = dx * dx + dz * dz;
      if (d2 >= R * R) continue;
      const d = Math.sqrt(d2) || 1e-4;
      const nx = d2 > 0 ? dx / d : 1;
      const nz = d2 > 0 ? dz / d : 0;
      if (push && !s.soft) {
        p.x = s.x + nx * R;
        p.z = s.z + nz * R;
      }
      onTouch?.(s, nx, nz);
    }
  }

  /** Чи вільне місце (для ящиків і бонусів) */
  free(x: number, z: number, rad: number): boolean {
    const a = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!a) return true;
    for (const s of a) {
      if (s.soft) continue;
      const R = s.r + rad;
      if ((x - s.x) ** 2 + (z - s.z) ** 2 < R * R) return false;
    }
    return true;
  }
}
