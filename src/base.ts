// База в меню: кожен із 4 апгрейдів — видима річ у таборі, що росте з рівнем; при покупці камера наїжджає на неї.
import * as THREE from 'three';
import { COIN_COLORS, gunAt, RANK_COLORS, UPG, type GunId, type UpgId } from './config';
import { box, cyl, merge, p, sphere, toonMat } from './models';

export interface BaseLevels {
  gun: number;
  fire: number;
  squad: number;
  coin: number;
}

/** Де стоїть кожна будівля (x, z) і куди дивиться камера при наїзді */
export const BASE_AT: Record<UpgId, [number, number]> = {
  gun: [-3.4, -1.6],
  fire: [3.4, -1.6],
  squad: [0, -7.6],
  coin: [5.9, -0.3],
};

const tier = (lvl: number, id: 'fire' | 'squad' | 'coin') => Math.floor(lvl / UPG[id].tier);

function crate(): THREE.BufferGeometry {
  return merge([p(box(0.7, 0.55, 0.5), 0x5f6a3a, 0, 0.275, 0), p(box(0.72, 0.08, 0.52), 0x3f4826, 0, 0.5, 0), p(box(0.3, 0.12, 0.02), 0xffd23f, 0, 0.3, 0.26)]);
}

function tent(color: number): THREE.BufferGeometry {
  const r = 0.85;
  const len = 1.7;
  return merge([
    p(cyl(r, r, len, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), color, 0, r * 0.5, 0),
    p(box(0.03, r * 0.8, r * 0.6), new THREE.Color(color).multiplyScalar(0.4).getHex(), len / 2 + 0.01, r * 0.4, 0),
  ]);
}

/** Об'єкт будівлі: група, у якій лежить меш; scale «вискакує» після покупки */
interface Part {
  root: THREE.Group;
  mesh: THREE.Mesh | null;
  pop: number;
}

export class Base {
  readonly root = new THREE.Group();
  private parts = {} as Record<UpgId, Part>;
  private gunMesh: THREE.Mesh;
  private stars: THREE.InstancedMesh;
  private lv: BaseLevels | null = null;
  private mat = toonMat();
  private litOn = new THREE.Color(0xffd23f);
  private litOff = new THREE.Color(0x3a3a44);

  constructor(private gunGeo: (id: GunId) => THREE.BufferGeometry) {
    for (const id of ['gun', 'fire', 'squad', 'coin'] as UpgId[]) {
      const root = new THREE.Group();
      const [x, z] = BASE_AT[id];
      root.position.set(x, 0, z);
      this.root.add(root);
      this.parts[id] = { root, mesh: null, pop: 0 };
    }
    // Зброярня: стіл-стенд, на ньому поточна гармата (збільшена) і 5 лампочок зірок
    const stand = new THREE.Mesh(
      merge([
        p(box(1.9, 0.12, 0.9), 0x8a5a32, 0, 0.82, 0),
        p(box(0.12, 0.8, 0.12), 0x6a4426, -0.8, 0.4, -0.34),
        p(box(0.12, 0.8, 0.12), 0x6a4426, 0.8, 0.4, -0.34),
        p(box(0.12, 0.8, 0.12), 0x6a4426, -0.8, 0.4, 0.34),
        p(box(0.12, 0.8, 0.12), 0x6a4426, 0.8, 0.4, 0.34),
        p(box(2.1, 1.5, 0.1), 0x7a4e2c, 0, 1.55, -0.5),
        p(box(2.2, 0.14, 0.16), 0x5a3a20, 0, 2.33, -0.5),
        p(box(1.0, 0.26, 0.04), 0x2a2f3a, 0, 2.05, -0.44),
      ]),
      this.mat,
    );
    this.parts.gun.root.add(stand);
    this.gunMesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    this.gunMesh.position.set(0, 1.25, 0.05);
    this.parts.gun.root.add(this.gunMesh);
    this.stars = new THREE.InstancedMesh(sphere(0.07, 8, 6), new THREE.MeshBasicMaterial(), UPG.gun.stars);
    for (let i = 0; i < UPG.gun.stars; i++) {
      this.stars.setMatrixAt(i, new THREE.Matrix4().makeTranslation((i - (UPG.gun.stars - 1) / 2) * 0.18, 2.05, -0.41));
      this.stars.setColorAt(i, this.litOff);
    }
    this.parts.gun.root.add(this.stars);
    this.root.rotation.y = 0;
  }

  /** Оновити вигляд під рівні. Повертає будівлю, що помітно змінилась (нова гармата на стенді або новий ярус
   *  ящиків / наметів / скарбниці) — лише на неї наїжджає камера; дрібні зміни (зірка на стенді) — тільки «вискок» */
  set(lv: BaseLevels): UpgId | null {
    const prev = this.lv;
    this.lv = { ...lv };
    let big: UpgId | null = null;
    if (!prev || prev.gun !== lv.gun) {
      this.setGun(lv.gun);
      if (prev && gunAt(prev.gun).id !== gunAt(lv.gun).id) big = 'gun';
    }
    for (const id of ['fire', 'squad', 'coin'] as const) {
      if (prev && tier(prev[id], id) === tier(lv[id], id)) continue;
      const t = tier(lv[id], id);
      this.rebuild(id, id === 'fire' ? this.fireGeo(t) : id === 'squad' ? this.squadGeo(t) : this.coinGeo(t));
      if (prev) big = id;
    }
    if (prev) for (const id of ['gun', 'fire', 'squad', 'coin'] as UpgId[]) if (prev[id] !== lv[id]) this.parts[id].pop = 1;
    return big;
  }

  private setGun(lvl: number): void {
    const g = gunAt(lvl);
    // Геометрія зброї — у просторі кисті бійця; на стенді — по центру, завдовжки ~1.6 (пізніші гармати трохи більші)
    const geo = this.gunGeo(g.id).clone();
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const c = bb.getCenter(new THREE.Vector3());
    const size = bb.getSize(new THREE.Vector3());
    geo.translate(-c.x, -c.y, -c.z);
    this.gunMesh.geometry.dispose();
    this.gunMesh.geometry = geo;
    this.gunMesh.scale.setScalar((1.3 + g.idx * 0.05) / Math.max(size.x, size.y, size.z));
    for (let i = 0; i < UPG.gun.stars; i++) this.stars.setColorAt(i, i <= g.star ? this.litOn : this.litOff);
    this.stars.instanceColor!.needsUpdate = true;
  }

  private rebuild(id: UpgId, geo: THREE.BufferGeometry): void {
    const part = this.parts[id];
    if (part.mesh) {
      part.root.remove(part.mesh);
      part.mesh.geometry.dispose();
    }
    part.mesh = new THREE.Mesh(geo, this.mat);
    part.root.add(part.mesh);
  }

  /** Тир: піраміда ящиків з набоями — більше з кожним рівнем вигляду темпу, і мішень */
  private fireGeo(t: number): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const n = Math.min(10, 2 + t * 2);
    let k = 0;
    for (let row = 0; k < n; row++) {
      const inRow = Math.max(1, 4 - row);
      for (let i = 0; i < inRow && k < n; i++, k++) parts.push(crate().translate((i - (inRow - 1) / 2) * 0.74, row * 0.56, row * 0.04));
    }
    // Мішень на стійці
    parts.push(p(cyl(0.05, 0.05, 1.5, 6), 0x6a4426, 1.6, 0.75, -0.3));
    for (const [r, c] of [[0.55, 0xf4f4f4], [0.42, 0xe0384f], [0.28, 0xf4f4f4], [0.14, 0xe0384f]] as [number, number][])
      parts.push(p(cyl(r, r, 0.04, 20).rotateX(Math.PI / 2), c, 1.6, 1.5, -0.3 + (0.55 - r) * 0.05));
    return merge(parts);
  }

  /** Казарма: намети кольору звання — по одному на кожне звання (до 6) */
  private squadGeo(t: number): THREE.BufferGeometry {
    const color = RANK_COLORS[Math.min(t, RANK_COLORS.length - 1)];
    const parts: THREE.BufferGeometry[] = [];
    const n = Math.min(6, 1 + t);
    for (let i = 0; i < n; i++) {
      const a = (i - (n - 1) / 2) * 0.32;
      parts.push(tent(i === Math.floor(n / 2) ? color : new THREE.Color(color).multiplyScalar(0.8).getHex()).rotateY(Math.PI / 2 - a).translate(Math.sin(a) * 6, 0, 6 - Math.cos(a) * 6));
    }
    // Щогла з прапором кольору звання
    parts.push(p(cyl(0.05, 0.06, 3.4, 6), 0xb8b8b8, -2.6, 1.7, 1.6), p(box(1.0, 0.6, 0.03), color, -2.08, 3.05, 1.6), p(box(1.0, 0.16, 0.035), 0xffd23f, -2.08, 3.05, 1.6), p(sphere(0.08, 6, 4), 0xffd23f, -2.6, 3.45, 1.6));
    return merge(parts);
  }

  /** Скарбниця: скриня й купа монет кольору поточного рівня доходу — росте */
  private coinGeo(t: number): THREE.BufferGeometry {
    const col = COIN_COLORS[Math.min(t, COIN_COLORS.length - 1)];
    const parts: THREE.BufferGeometry[] = [
      p(box(0.9, 0.5, 0.6), 0x8a5228, 0, 0.25, 0),
      p(box(0.94, 0.08, 0.64), 0xffc21a, 0, 0.12, 0),
      p(box(0.94, 0.08, 0.64), 0xffc21a, 0, 0.42, 0),
      p(cyl(0.32, 0.32, 0.9, 10).rotateZ(Math.PI / 2).scale(1, 0.6, 1), 0x9a5e2e, 0, 0.55, 0),
      p(box(0.12, 0.16, 0.04), 0xffd23f, 0, 0.38, 0.32),
    ];
    const n = 4 + t * 5;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4;
      const r = 0.15 + Math.sqrt(i / n) * (0.35 + t * 0.09);
      parts.push(p(cyl(0.11, 0.11, 0.04, 10).rotateX(0.2 * Math.sin(i)), col, 0.95 + Math.cos(a) * r, 0.03 + Math.max(0, 0.36 + t * 0.06 - r) * 0.9, 0.3 + Math.sin(a) * r));
    }
    return merge(parts);
  }

  update(dt: number, t: number): void {
    this.gunMesh.rotation.set(0, Math.sin(t * 0.8) * 0.45, 0);
    this.gunMesh.position.y = 1.3 + Math.sin(t * 1.6) * 0.05;
    for (const part of Object.values(this.parts)) {
      part.pop = Math.max(0, part.pop - dt * 1.6);
      const k = part.pop;
      part.root.scale.setScalar(1 + Math.sin(k * Math.PI * 3) * k * 0.18);
    }
  }
}
