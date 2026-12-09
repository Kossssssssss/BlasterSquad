/** Частинки на InstancedMesh: тисяча штук — один draw call. Дані — плаский Float32Array. */
import * as THREE from 'three';

/**
 * Залити в GPU лише перші n елементів. Просто needsUpdate вантажить увесь буфер, а він розрахований
 * на ліміт (сотні-тисячі інстансів) — це мегабайти щокадру навіть із п'ятьма ворогами на екрані.
 */
export function upload(attr: THREE.BufferAttribute | null | undefined, n: number): void {
  if (!attr || n <= 0) return;
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, n * attr.itemSize);
  attr.needsUpdate = true;
}

/** Прозорість на інстанс: атрибут aAlpha множить альфу фрагмента */
export function fadeable<M extends THREE.Material>(mat: M): M {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aAlpha;\nvarying float vAlpha;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAlpha = aAlpha;');
    sh.fragmentShader = 'varying float vAlpha;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.a *= vAlpha;');
  };
  return mat;
}

/** М'яка кругла пляма (для спрайтів-частинок): білий центр, прозорий край */
let softTex: THREE.Texture | null = null;
export function softTexture(): THREE.Texture {
  if (softTex) return softTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  softTex = new THREE.CanvasTexture(cv);
  softTex.colorSpace = THREE.SRGBColorSpace;
  return softTex;
}

/** Пул спрайтів, що завжди дивляться в камеру: additive — сяйво, інакше — дим/пил/сніг */
export function spritePool(max: number, additive: boolean, cam: THREE.Quaternion): Particles {
  const mat = fadeable(
    new THREE.MeshBasicMaterial({
      map: softTexture(),
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }),
  );
  return new Particles(new THREE.PlaneGeometry(2, 2), mat, max, { billboard: cam });
}

/** Атрибут прозорості для інстансів (усі 1) */
export function alphaAttr(geo: THREE.BufferGeometry, n: number): THREE.InstancedBufferAttribute {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1);
  a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aAlpha', a);
  return a;
}

// Поля частинки в масиві
const X = 0,
  Y = 1,
  Z = 2,
  VX = 3,
  VY = 4,
  VZ = 5,
  LIFE = 6,
  MAX = 7,
  SIZE = 8,
  GRAV = 9,
  DRAG = 10,
  GROW = 11,
  SPIN = 12,
  ROT = 13,
  R = 14,
  G = 15,
  B = 16;
const S = 17;

export interface EmitOpts {
  grav?: number;
  drag?: number;
  /** Наскільки виросте до кінця життя (0 — не росте, 2 — утричі) */
  grow?: number;
  spin?: number;
}

export class Particles {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private readonly max: number;
  private d: Float32Array;
  private alpha: THREE.InstancedBufferAttribute;
  /** Плоскі (кільця) — без обертання; ground — відскакують від землі */
  private flat: boolean;
  private ground: boolean;
  /** Кватерніон камери: спрайт завжди до неї обличчям */
  private bill: THREE.Quaternion | null;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, max: number, opts: { flat?: boolean; ground?: boolean; billboard?: THREE.Quaternion } = {}) {
    this.max = max;
    this.flat = !!opts.flat;
    this.ground = !!opts.ground;
    this.bill = opts.billboard ?? null;
    this.alpha = alphaAttr(geo, max);
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < max; i++) this.mesh.setColorAt(i, this.c.set(0xffffff));
    this.mesh.count = 0;
    this.d = new Float32Array(max * S);
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: number, o: EmitOpts = {}): void {
    // Переповнено — затираємо випадкову
    const i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
    const k = i * S;
    const d = this.d;
    d[k + X] = x;
    d[k + Y] = y;
    d[k + Z] = z;
    d[k + VX] = vx;
    d[k + VY] = vy;
    d[k + VZ] = vz;
    d[k + LIFE] = life;
    d[k + MAX] = life;
    d[k + SIZE] = size;
    d[k + GRAV] = o.grav ?? 0;
    d[k + DRAG] = o.drag ?? 0;
    d[k + GROW] = o.grow ?? 0;
    d[k + SPIN] = o.spin ?? 0;
    d[k + ROT] = Math.random() * 6.28;
    this.c.set(color);
    d[k + R] = this.c.r;
    d[k + G] = this.c.g;
    d[k + B] = this.c.b;
  }

  /** Розліт кулею: n штук зі швидкістю sp (вгору — up) */
  burst(x: number, y: number, z: number, n: number, sp: number, up: number, life: number, size: number, color: number | number[], o: EmitOpts = {}): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = sp * (0.4 + Math.random() * 0.6);
      const col = Array.isArray(color) ? color[i % color.length] : color;
      this.emit(x, y, z, Math.cos(a) * v, up * (0.5 + Math.random() * 0.7), Math.sin(a) * v, life * (0.7 + Math.random() * 0.5), size * (0.7 + Math.random() * 0.6), col, o);
    }
  }

  update(dt: number): void {
    const d = this.d;
    let i = 0;
    while (i < this.n) {
      const k = i * S;
      d[k + LIFE] -= dt;
      if (d[k + LIFE] <= 0) {
        // Мертву міняємо з останньою
        this.n--;
        if (i !== this.n) d.copyWithin(k, this.n * S, this.n * S + S);
        continue;
      }
      d[k + VY] -= d[k + GRAV] * dt;
      if (d[k + DRAG]) {
        const f = Math.max(0, 1 - d[k + DRAG] * dt);
        d[k + VX] *= f;
        d[k + VY] *= f;
        d[k + VZ] *= f;
      }
      d[k + X] += d[k + VX] * dt;
      d[k + Y] += d[k + VY] * dt;
      d[k + Z] += d[k + VZ] * dt;
      if (this.ground && d[k + Y] < 0.06) {
        d[k + Y] = 0.06;
        d[k + VY] *= -0.35;
        d[k + VX] *= 0.6;
        d[k + VZ] *= 0.6;
        d[k + SPIN] *= 0.6;
      }
      d[k + ROT] += d[k + SPIN] * dt;
      i++;
    }
    const a = this.alpha.array as Float32Array;
    for (let j = 0; j < this.n; j++) {
      const k = j * S;
      const life = d[k + LIFE] / d[k + MAX];
      const age = 1 - life;
      let sc = d[k + SIZE] * (1 + d[k + GROW] * age);
      if (!this.flat && !this.bill && life < 0.3) sc *= life / 0.3;
      if (this.bill) this.q.copy(this.bill);
      else if (this.flat) this.q.identity();
      else {
        this.e.set(d[k + ROT], d[k + ROT] * 0.7, d[k + ROT] * 0.3);
        this.q.setFromEuler(this.e);
      }
      this.m.compose(this.p.set(d[k + X], d[k + Y], d[k + Z]), this.q, this.s.set(sc, sc, sc));
      this.mesh.setMatrixAt(j, this.m);
      this.c.setRGB(d[k + R], d[k + G], d[k + B]);
      this.mesh.setColorAt(j, this.c);
      a[j] = life < 0.5 ? life * 2 : 1;
    }
    this.mesh.count = this.n;
    upload(this.mesh.instanceMatrix, this.n);
    upload(this.mesh.instanceColor, this.n);
    upload(this.alpha, this.n);
  }

  get count(): number {
    return this.n;
  }
}
