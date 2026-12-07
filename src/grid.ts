/** Просторова сітка: швидкий пошук сусідів замість перебору всіх пар. */
export class Grid<T extends { x: number; z: number }> {
  private cells = new Map<number, T[]>();
  private pool: T[][] = [];
  private size: number;

  constructor(size: number) {
    this.size = size;
  }

  clear(): void {
    for (const a of this.cells.values()) {
      a.length = 0;
      this.pool.push(a);
    }
    this.cells.clear();
  }

  add(o: T): void {
    const k = key(Math.floor(o.x / this.size), Math.floor(o.z / this.size));
    let a = this.cells.get(k);
    if (!a) {
      a = this.pool.pop() ?? [];
      this.cells.set(k, a);
    }
    a.push(o);
  }

  query(x: number, z: number, r: number, cb: (o: T) => void): void {
    const s = this.size;
    const x0 = Math.floor((x - r) / s);
    const x1 = Math.floor((x + r) / s);
    const z0 = Math.floor((z - r) / s);
    const z1 = Math.floor((z + r) / s);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const a = this.cells.get(key(cx, cz));
        if (a) for (let i = 0; i < a.length; i++) cb(a[i]);
      }
    }
  }
}

const key = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
