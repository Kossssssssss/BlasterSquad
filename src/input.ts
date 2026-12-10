/** WASD/стрілки або віртуальний джойстик: тиснеш будь-де й тягнеш. */
export class Input {
  private keys = new Set<string>();
  private joy: { id: number; ox: number; oy: number; dx: number; dy: number } | null = null;
  private base: HTMLElement;
  private knob: HTMLElement;
  private static R = 60;

  constructor(target: HTMLElement, base: HTMLElement) {
    this.base = base;
    this.knob = base.firstElementChild as HTMLElement;
    addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      // Стрілки й пробіл не мають гортати сторінку порталу навколо iframe
      if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    target.addEventListener('pointerdown', (e) => {
      if (this.joy) return;
      this.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, dx: 0, dy: 0 };
      target.setPointerCapture(e.pointerId);
      this.base.style.display = 'block';
      this.base.style.left = `${e.clientX}px`;
      this.base.style.top = `${e.clientY}px`;
      this.knob.style.transform = '';
    });
    target.addEventListener('pointermove', (e) => {
      if (!this.joy || e.pointerId !== this.joy.id) return;
      let dx = e.clientX - this.joy.ox;
      let dy = e.clientY - this.joy.oy;
      const d = Math.hypot(dx, dy);
      if (d > Input.R) {
        dx = (dx / d) * Input.R;
        dy = (dy / d) * Input.R;
      }
      this.joy.dx = dx;
      this.joy.dy = dy;
      this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    });
    const end = (e: PointerEvent) => {
      if (!this.joy || e.pointerId !== this.joy.id) return;
      this.joy = null;
      this.base.style.display = 'none';
    };
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  }

  /** Зараз керують джойстиком (пальцем чи мишею), а не клавішами */
  get stick(): boolean {
    return !!this.joy;
  }

  /** Напрямок руху у світі: x — праворуч, z — до камери (екран вниз). Довжина ≤ 1. */
  read(): { x: number; z: number } {
    if (this.joy) {
      const d = Math.hypot(this.joy.dx, this.joy.dy);
      if (d < 8) return { x: 0, z: 0 };
      const k = Math.min(1, d / Input.R) / d;
      return { x: this.joy.dx * k, z: this.joy.dy * k };
    }
    const k = this.keys;
    let x = 0;
    let z = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) z -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) z += 1;
    const d = Math.hypot(x, z);
    return d ? { x: x / d, z: z / d } : { x: 0, z: 0 };
  }
}
