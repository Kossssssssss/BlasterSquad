import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EKind, Gear, GunId } from './config';

/**
 * Мультяшні персонажі з примітивів. Кожен — дві злиті геометрії з кольорами вершин:
 *  tinted — форма/тіло, фарбується кольором загону/рівня чи типу ворога (instanceColor множиться на колір вершин);
 *  fixed  — шкіра, очі, зброя: свій колір завжди.
 * Перед персонажа — +z.
 */
export interface CharGeo {
  tinted: THREE.BufferGeometry;
  fixed: THREE.BufferGeometry;
}

const SKIN = 0xffcfa3;
const BOOT = 0x3a2a20;
const GUN = 0x2d3038;
const WHITE = 0xffffff;
const BLACK = 0x161616;
const HORN = 0xf4e7c8;

/** Деталь: зсунути й пофарбувати кольором вершин */
export function p(geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  // Індексована геометрія: спільні вершини рахуються раз (у неіндексованої сфера — в ~5 разів більше роботи вершинного шейдера).
  // Багатогранники three неіндексовані — даємо їм простий індекс, щоб усе зливалося разом
  const g = geo;
  if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  g.deleteAttribute('uv');
  g.translate(x, y, z);
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = c.r;
    a[i * 3 + 1] = c.g;
    a[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** Мультяшне (cel) освітлення: три чіткі смуги світла замість плавного градієнта — як на обкладинці */
let toonRamp: THREE.DataTexture | null = null;
export function toonMat(): THREE.MeshToonMaterial {
  if (!toonRamp) {
    const v = [150, 205, 255];
    toonRamp = new THREE.DataTexture(new Uint8Array(v.flatMap((x) => [x, x, x, 255])), v.length, 1, THREE.RGBAFormat);
    toonRamp.minFilter = toonRamp.magFilter = THREE.NearestFilter;
    toonRamp.generateMipmaps = false;
    toonRamp.needsUpdate = true;
  }
  return new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp });
}

export const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;
export const sphere = (r: number, w = 12, h = 8) => new THREE.SphereGeometry(r, w, h);
export const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
export const cone = (r: number, h: number, seg = 6) => new THREE.ConeGeometry(r, h, seg);
export const cyl = (r1: number, r2: number, h: number, seg = 8) => new THREE.CylinderGeometry(r1, r2, h, seg);
/** Циліндр уздовж осі z (стволи) */
const tube = (r: number, len: number, seg = 8) => new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);

function eyes(y: number, z: number, r: number, gap = 1.25): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    out.push(p(sphere(r, 8, 5), WHITE, s * r * gap, y, z));
    out.push(p(sphere(r * 0.55, 6, 4), BLACK, s * r * gap, y, z + r * 0.75));
    // блік у зіниці — як у бійців: погляд «живий»
    out.push(p(sphere(r * 0.2, 4, 3), WHITE, s * r * gap - r * 0.18, y + r * 0.22, z + r * 1.05));
  }
  return out;
}

/** Де кисті тримають останню зібрану зброю: soldier() тягне до них руки від плечей */
let gripAt: number[] = [0.2, 0.46, 0.3, -0.06, 0.46, 0.48];

/** Руки на зброї (кисті) */
const hands = (rx: number, ry: number, rz: number, lx: number, ly: number, lz: number) => {
  gripAt = [rx, ry, rz, lx, ly, lz];
  return [p(sphere(0.08, 8, 6), SKIN, rx, ry, rz), p(sphere(0.08, 8, 6), SKIN, lx, ly, lz)];
};

/** Де кисті тримають зброю gun: [праваX, Y, Z, ліваX, Y, Z] */
export function grip(gun: GunId): number[] {
  weapon(gun);
  return gripAt.slice();
}

/** Капсула від точки a до точки b (руки) */
export function limb(r: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): THREE.BufferGeometry {
  const d = new THREE.Vector3(bx - ax, by - ay, bz - az);
  const g = new THREE.CapsuleGeometry(r, Math.max(0.01, d.length() - r), 3, 8);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  return g;
}

/**
 * Зброя в координатах бійця (перед — +z). Кожна наступна — більша й яскравіша, щоб еволюцію було видно здалеку.
 * Окремо від тіла — для іконок у магазині (bare — без рук).
 */
export function weapon(gun: GunId, bare = false): THREE.BufferGeometry[] {
  const h = (...a: Parameters<typeof hands>) => (bare ? [] : hands(...a));
  switch (gun) {
    case 'pistol':
      // маленький пістолет в одній руці
      return [
        p(box(0.08, 0.1, 0.22), GUN, 0.12, 0.5, 0.36),
        p(box(0.06, 0.14, 0.07), 0x5a3a24, 0.12, 0.42, 0.29),
        p(tube(0.025, 0.08), GUN, 0.12, 0.52, 0.5),
        ...h(0.12, 0.46, 0.3, -0.05, 0.46, 0.34),
      ];
    case 'smg':
      // компактний ПП з довгим магазином і жовтою мушкою
      return [
        p(box(0.1, 0.13, 0.36), GUN, 0.08, 0.49, 0.38),
        p(box(0.06, 0.24, 0.07), 0x3a3f48, 0.08, 0.33, 0.42),
        p(tube(0.03, 0.18), GUN, 0.08, 0.51, 0.64),
        p(box(0.03, 0.05, 0.03), 0xffcc33, 0.08, 0.58, 0.68),
        p(box(0.05, 0.05, 0.14), 0x55606a, 0.08, 0.49, 0.15),
        ...h(0.2, 0.46, 0.3, -0.06, 0.46, 0.48),
      ];
    case 'rifle':
      // автомат: дерев'яний приклад, ріжок, довгий ствол
      return [
        p(box(0.1, 0.13, 0.5), GUN, 0.08, 0.5, 0.4),
        p(box(0.08, 0.15, 0.26), 0x8a5a2a, 0.08, 0.47, 0.05),
        p(box(0.07, 0.2, 0.08).rotateX(-0.35), 0xc07a2a, 0.08, 0.35, 0.44),
        p(box(0.09, 0.07, 0.2), 0x8a5a2a, 0.08, 0.49, 0.62),
        p(tube(0.028, 0.32), GUN, 0.08, 0.53, 0.86),
        p(box(0.04, 0.06, 0.12), 0x55606a, 0.08, 0.6, 0.38),
        ...h(0.2, 0.46, 0.3, -0.05, 0.46, 0.58),
      ];
    case 'shotgun':
      // двостволка: два товсті стволи, приклад
      return [
        p(box(0.12, 0.13, 0.3), 0x7a4a22, 0.08, 0.48, 0.12),
        p(box(0.14, 0.11, 0.2), GUN, 0.08, 0.5, 0.36),
        p(tube(0.045, 0.6), 0x4a4f58, 0.035, 0.53, 0.72),
        p(tube(0.045, 0.6), 0x4a4f58, 0.125, 0.53, 0.72),
        p(box(0.13, 0.08, 0.26), 0xa0642a, 0.08, 0.45, 0.62),
        p(tube(0.05, 0.03), 0xffb020, 0.035, 0.53, 1.02),
        p(tube(0.05, 0.03), 0xffb020, 0.125, 0.53, 1.02),
        ...h(0.2, 0.46, 0.3, -0.04, 0.45, 0.62),
      ];
    case 'flamer':
      // балони за спиною, сопло з вогником
      return [
        p(cyl(0.1, 0.1, 0.46, 8), 0xe0402a, 0.11, 0.55, -0.3),
        p(cyl(0.1, 0.1, 0.46, 8), 0xe0402a, -0.11, 0.55, -0.3),
        p(sphere(0.1, 8, 4), 0xe0402a, 0.11, 0.78, -0.3),
        p(sphere(0.1, 8, 4), 0xe0402a, -0.11, 0.78, -0.3),
        p(box(0.12, 0.12, 0.44), GUN, 0.07, 0.46, 0.4),
        p(cone(0.1, 0.2, 8).rotateX(-Math.PI / 2), 0x55606a, 0.07, 0.46, 0.7),
        p(sphere(0.06, 6, 4), 0xff8a1a, 0.07, 0.46, 0.82),
        p(sphere(0.04, 5, 4), 0x4af0ff, 0.07, 0.4, 0.74),
        ...h(0.2, 0.46, 0.3, -0.07, 0.46, 0.5),
      ];
    case 'bazooka':
      // базука на плечі з ракетою в трубі
      return [
        p(tube(0.11, 0.95, 10), 0x4f7a3a, 0.22, 0.78, 0.12),
        p(tube(0.135, 0.12, 10), 0xffd23f, 0.22, 0.78, 0.6),
        p(tube(0.135, 0.06, 10), 0xffd23f, 0.22, 0.78, -0.2),
        p(cone(0.15, 0.2, 10).rotateX(-Math.PI / 2), GUN, 0.22, 0.78, -0.45),
        p(cone(0.085, 0.18, 8).rotateX(Math.PI / 2), 0xff4a3a, 0.22, 0.78, 0.72),
        p(box(0.06, 0.18, 0.08), GUN, 0.22, 0.62, 0.2),
        p(box(0.07, 0.09, 0.16), 0x3a3f48, 0.32, 0.88, 0.2),
        ...h(0.22, 0.58, 0.22, -0.12, 0.6, 0.3),
      ];
    case 'minigun': {
      // кулемет: блок із 6 стволів, короб набоїв, жовті кільця
      const parts = [
        p(box(0.2, 0.2, 0.36), 0x3a3f48, 0.1, 0.48, 0.34),
        p(box(0.18, 0.2, 0.2), 0x6a7a3a, 0.1, 0.38, 0.04),
        p(cyl(0.12, 0.12, 0.04, 12).rotateX(Math.PI / 2), 0xffc21a, 0.1, 0.5, 0.58),
        p(cyl(0.12, 0.12, 0.04, 12).rotateX(Math.PI / 2), 0xffc21a, 0.1, 0.5, 0.98),
        p(box(0.05, 0.12, 0.05), 0xffc21a, 0.1, 0.62, 0.3),
        ...h(0.22, 0.44, 0.3, -0.04, 0.44, 0.48),
      ];
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        parts.push(p(tube(0.026, 0.62, 6), 0x55606a, 0.1 + Math.cos(a) * 0.075, 0.5 + Math.sin(a) * 0.075, 0.8));
      }
      return parts;
    }
    case 'rail':
      // рейкотрон: довгий корпус, приціл, сині котушки
      return [
        p(box(0.1, 0.12, 0.55), 0x2a3550, 0.08, 0.48, 0.36),
        p(tube(0.035, 0.7), 0x55606a, 0.08, 0.51, 0.96),
        p(new THREE.TorusGeometry(0.06, 0.02, 4, 10), 0x4fd8ff, 0.08, 0.51, 0.75),
        p(new THREE.TorusGeometry(0.06, 0.02, 4, 10), 0x4fd8ff, 0.08, 0.51, 0.9),
        p(new THREE.TorusGeometry(0.06, 0.02, 4, 10), 0x4fd8ff, 0.08, 0.51, 1.05),
        p(tube(0.05, 0.24), BLACK, 0.08, 0.62, 0.38),
        p(tube(0.055, 0.03), 0x7fd8ff, 0.08, 0.62, 0.51),
        ...h(0.2, 0.46, 0.3, -0.07, 0.46, 0.55),
      ];
    case 'tesla':
      // котушка на спині з кулею-зарядом і гармата з кільцями
      return [
        p(cyl(0.12, 0.14, 0.4, 8), 0x55606a, 0, 0.6, -0.3),
        p(cyl(0.17, 0.17, 0.04, 10), 0xffb020, 0, 0.5, -0.3),
        p(cyl(0.17, 0.17, 0.04, 10), 0xffb020, 0, 0.66, -0.3),
        p(sphere(0.14, 10, 8), 0x7ff0ff, 0, 0.94, -0.3),
        p(box(0.12, 0.14, 0.42), GUN, 0.07, 0.48, 0.4),
        p(new THREE.TorusGeometry(0.09, 0.025, 4, 10), 0xffb020, 0.07, 0.5, 0.56),
        p(new THREE.TorusGeometry(0.09, 0.025, 4, 10), 0xffb020, 0.07, 0.5, 0.67),
        p(new THREE.TorusGeometry(0.09, 0.025, 4, 10), 0xffb020, 0.07, 0.5, 0.78),
        p(sphere(0.07, 8, 6), 0x7ff0ff, 0.07, 0.5, 0.88),
        ...h(0.2, 0.46, 0.3, -0.07, 0.46, 0.5),
      ];
    case 'plasma':
      // плазмова гармата: масивний білий корпус, фіолетові енергокомірки, кристал на дулі
      return [
        p(box(0.2, 0.2, 0.56), 0xeef2ff, 0.1, 0.5, 0.42),
        p(box(0.22, 0.08, 0.4), 0xb04aff, 0.1, 0.63, 0.42),
        p(cyl(0.09, 0.12, 0.26, 10).rotateX(Math.PI / 2), 0x8a5aff, 0.1, 0.5, 0.82),
        p(new THREE.OctahedronGeometry(0.11, 0), 0xff7af0, 0.1, 0.5, 1.02),
        p(cyl(0.1, 0.1, 0.34, 8), 0xb04aff, 0, 0.6, -0.3),
        p(sphere(0.12, 10, 8), 0xff7af0, 0, 0.82, -0.3),
        p(box(0.06, 0.16, 0.08), 0x3a3f48, 0.1, 0.34, 0.3),
        ...h(0.24, 0.46, 0.3, -0.06, 0.46, 0.56),
      ];
  }
}

/** Зброя з балонами чи котушкою за спиною — рюкзак їй заважає */
const BACK_GEAR: GunId[] = ['flamer', 'tesla', 'plasma'];

/** Висота кульшового суглоба: ноги — окремий меш, що крокує навколо цієї точки */
export const HIP_Y = 0.44;
/** Відстань ніг від центру */
export const HIP_X = 0.09;
/** Зброя в руках вище, ніж у базових координатах weapon(): тулуб довший */
const GUN_DY = 0.12;

/**
 * Боєць, «тактичний»: реалістичніші пропорції, бронежилет із підсумками, каска з окулярами.
 * Форма, жилет, каска й руки фарбуються кольором звання (відтінками); ноги — окремо (soldierLeg), щоб крокувати.
 */
export function soldier(gun: GunId): CharGeo {
  const gunParts = weapon(gun).map((g) => g.translate(0, GUN_DY, 0));
  const [rx, ry, rz, lx, ly, lz] = gripAt;
  const tinted = [
    p(new THREE.CapsuleGeometry(0.18, 0.26, 4, 10).scale(1, 1, 0.82), WHITE, 0, 0.66, 0),
    // бронежилет і три підсумки спереду
    p(box(0.36, 0.32, 0.3), 0x8c8c8c, 0, 0.68, 0),
    p(box(0.08, 0.1, 0.05), 0x6e6e6e, -0.1, 0.62, 0.17),
    p(box(0.08, 0.1, 0.05), 0x6e6e6e, 0, 0.62, 0.17),
    p(box(0.08, 0.1, 0.05), 0x6e6e6e, 0.1, 0.62, 0.17),
    // каска
    p(new THREE.SphereGeometry(0.215, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1, 0.85, 1.08), 0xa4a4a4, 0, 1.12, -0.01),
    // руки від плечей до кистей на зброї
    p(limb(0.062, 0.21, 0.82, 0, rx, ry + GUN_DY, rz - 0.04), WHITE),
    p(limb(0.062, -0.21, 0.82, 0, lx, ly + GUN_DY, lz - 0.04), WHITE),
  ];
  if (!BACK_GEAR.includes(gun)) tinted.push(p(box(0.26, 0.3, 0.12), 0x7a7a7a, 0, 0.7, -0.2));
  const fixed = [
    p(sphere(0.19, 14, 10), SKIN, 0, 1.08, 0),
    // окуляри на касці
    p(box(0.27, 0.06, 0.05), 0x22262c, 0, 1.2, 0.16),
    p(cyl(0.045, 0.045, 0.03, 8).rotateX(Math.PI / 2), 0xffb020, 0.065, 1.2, 0.19),
    p(cyl(0.045, 0.045, 0.03, 8).rotateX(Math.PI / 2), 0xffb020, -0.065, 1.2, 0.19),
    // пасок
    p(cyl(0.19, 0.19, 0.05, 12).scale(1, 1, 0.82), 0x4a3424, 0, 0.48, 0),
    ...gunParts,
  ];
  for (const s of [-1, 1]) fixed.push(p(sphere(0.028, 6, 5).scale(0.8, 1.2, 0.5), BLACK, s * 0.068, 1.07, 0.18));
  return { tinted: merge(tinted), fixed: merge(fixed) };
}

/** Нога бійця: штанина, наколінник і черевик; вісь (0,0,0) — кульшовий суглоб. Фарбується кольором звання (черевик лишається темним) */
export function soldierLeg(): THREE.BufferGeometry {
  return merge([
    p(cyl(0.075, 0.065, 0.34, 8), 0x9a9a9a, 0, -0.17, 0),
    p(box(0.1, 0.09, 0.05), 0x555555, 0, -0.24, 0.065),
    p(sphere(0.08, 8, 6).scale(1.05, 0.7, 1.55), 0x2a2018, 0, -HIP_Y + 0.055, 0.035),
  ]);
}

/** Одноокий рогач */
function grunt(): CharGeo {
  const tinted = [
    p(new THREE.IcosahedronGeometry(0.5, 1), WHITE, 0, 0.5, 0),
    p(sphere(0.14, 6, 4), 0xcccccc, 0.22, 0.08, 0.06),
    p(sphere(0.14, 6, 4), 0xcccccc, -0.22, 0.08, 0.06),
  ];
  const fixed = [
    p(sphere(0.2, 10, 6), WHITE, 0, 0.64, 0.36),
    p(sphere(0.1, 6, 4), BLACK, 0, 0.64, 0.53),
    p(sphere(0.035, 4, 3), WHITE, -0.03, 0.68, 0.6),
    p(cone(0.09, 0.3).rotateZ(-0.45), HORN, 0.24, 0.98, 0),
    p(cone(0.09, 0.3).rotateZ(0.45), HORN, -0.24, 0.98, 0),
    p(box(0.32, 0.07, 0.06), 0x2a0f1a, 0, 0.34, 0.47),
    p(box(0.06, 0.07, 0.04), WHITE, 0.08, 0.36, 0.5),
    p(box(0.06, 0.07, 0.04), WHITE, -0.08, 0.36, 0.5),
  ];
  return { tinted: merge(tinted), fixed: merge(fixed) };
}

/** Бігун: витягнутий, з вухами й шипами на спині */
function runner(): CharGeo {
  const tinted = [
    p(sphere(0.4, 12, 8).scale(0.85, 0.9, 1.15), WHITE, 0, 0.45, 0),
    p(cone(0.11, 0.38).rotateZ(-0.55), 0xdddddd, 0.22, 0.85, 0.05),
    p(cone(0.11, 0.38).rotateZ(0.55), 0xdddddd, -0.22, 0.85, 0.05),
    p(sphere(0.1, 6, 4), 0xbbbbbb, 0.18, 0.08, 0.18),
    p(sphere(0.1, 6, 4), 0xbbbbbb, -0.18, 0.08, 0.18),
    p(sphere(0.1, 6, 4), 0xbbbbbb, 0.18, 0.08, -0.22),
    p(sphere(0.1, 6, 4), 0xbbbbbb, -0.18, 0.08, -0.22),
  ];
  const fixed = [...eyes(0.6, 0.34, 0.09, 1.3)];
  for (let i = 0; i < 3; i++) fixed.push(p(cone(0.06, 0.22, 4).rotateX(-0.7), HORN, 0, 0.78 - i * 0.12, -0.2 - i * 0.12));
  fixed.push(p(box(0.22, 0.05, 0.05), 0x2a0f1a, 0, 0.38, 0.45));
  fixed.push(p(cone(0.03, 0.08, 4).rotateX(Math.PI), WHITE, 0.06, 0.34, 0.46), p(cone(0.03, 0.08, 4).rotateX(Math.PI), WHITE, -0.06, 0.34, 0.46));
  return { tinted: merge(tinted), fixed: merge(fixed) };
}

/** Слизень: желе з вусиками */
function splitter(): CharGeo {
  const tinted = [
    p(sphere(0.5, 14, 10).scale(1, 0.78, 1), WHITE, 0, 0.38, 0),
    p(sphere(0.3, 10, 6).scale(1, 0.8, 1), 0xe8f6ff, 0, 0.72, -0.05),
    p(cyl(0.025, 0.025, 0.3, 5), 0xcccccc, 0.12, 1.0, 0),
    p(cyl(0.025, 0.025, 0.3, 5), 0xcccccc, -0.12, 1.0, 0),
  ];
  const fixed = [
    ...eyes(0.55, 0.4, 0.11, 1.2),
    p(sphere(0.06, 6, 4), 0xff7ab0, 0.12, 1.16, 0),
    p(sphere(0.06, 6, 4), 0xff7ab0, -0.12, 1.16, 0),
    p(new THREE.SphereGeometry(0.12, 8, 4, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5).scale(1.3, 0.6, 0.5), 0x2a0f1a, 0, 0.36, 0.46),
  ];
  return { tinted: merge(tinted), fixed: merge(fixed) };
}

/** Громила: широкий, з кулаками й іклами */
function brute(): CharGeo {
  const tinted = [
    p(sphere(0.5, 12, 8).scale(1.1, 0.95, 0.85), WHITE, 0, 0.55, 0),
    p(new THREE.CapsuleGeometry(0.13, 0.3, 3, 6).rotateZ(0.3), 0xdddddd, 0.55, 0.45, 0.08),
    p(new THREE.CapsuleGeometry(0.13, 0.3, 3, 6).rotateZ(-0.3), 0xdddddd, -0.55, 0.45, 0.08),
    p(sphere(0.18, 8, 6), 0xbbbbbb, 0.62, 0.2, 0.12),
    p(sphere(0.18, 8, 6), 0xbbbbbb, -0.62, 0.2, 0.12),
    p(box(0.5, 0.16, 0.2), 0xcccccc, 0, 0.36, 0.32),
  ];
  const fixed = [
    ...eyes(0.72, 0.38, 0.065, 1.6),
    p(box(0.4, 0.06, 0.08), 0x2a2a2a, 0, 0.8, 0.38),
    p(cone(0.05, 0.2, 5), HORN, 0.17, 0.52, 0.42),
    p(cone(0.05, 0.2, 5), HORN, -0.17, 0.52, 0.42),
    p(box(0.14, 0.14, 0.22), BOOT, 0.22, 0.07, 0.05),
    p(box(0.14, 0.14, 0.22), BOOT, -0.22, 0.07, 0.05),
  ];
  return { tinted: merge(tinted), fixed: merge(fixed) };
}

/** Плювака: три ока і хобот-трубка */
function spitter(): CharGeo {
  const tinted = [
    p(sphere(0.42, 12, 8), WHITE, 0, 0.48, 0),
    p(tube(0.11, 0.32, 8), 0xdddddd, 0, 0.45, 0.48),
    p(tube(0.15, 0.06, 8), 0xbbbbbb, 0, 0.45, 0.64),
    p(sphere(0.1, 6, 4), 0xbbbbbb, 0.2, 0.08, 0.08),
    p(sphere(0.1, 6, 4), 0xbbbbbb, -0.2, 0.08, 0.08),
  ];
  const fixed = [p(cyl(0.08, 0.08, 0.02, 8).rotateX(Math.PI / 2), 0x1a2a0a, 0, 0.45, 0.68)];
  for (const [x, y, r] of [[0, 0.92, 0.1], [0.2, 0.82, 0.08], [-0.2, 0.82, 0.08]]) {
    fixed.push(p(sphere(r, 8, 5), WHITE, x, y, 0.22), p(sphere(r * 0.55, 6, 4), BLACK, x, y, 0.22 + r * 0.75), p(sphere(r * 0.2, 4, 3), WHITE, x - r * 0.18, y + r * 0.22, 0.22 + r * 1.05));
  }
  fixed.push(p(sphere(0.06, 5, 4), 0x9cff3a, 0.25, 0.4, 0.3), p(sphere(0.05, 5, 4), 0x9cff3a, -0.28, 0.55, 0.22));
  return { tinted: merge(tinted), fixed: merge(fixed) };
}

/** Бомбер: чорна бомба з ґнотом і сердитими очима; tinted — смуга й ноги */
function bomber(): CharGeo {
  const tinted = [
    p(cyl(0.43, 0.43, 0.14, 14), WHITE, 0, 0.42, 0),
    p(sphere(0.12, 6, 4), 0xdddddd, 0.2, 0.07, 0.05),
    p(sphere(0.12, 6, 4), 0xdddddd, -0.2, 0.07, 0.05),
  ];
  const fixed = [
    p(sphere(0.42, 14, 10), 0x2b2b33, 0, 0.47, 0),
    p(cyl(0.12, 0.14, 0.12, 8), 0x55555f, 0, 0.92, 0),
    p(cyl(0.025, 0.025, 0.22, 4).rotateZ(0.4), 0x9a7a4a, -0.04, 1.06, 0),
    p(sphere(0.07, 6, 4), 0xffe14a, -0.09, 1.18, 0),
    ...eyes(0.6, 0.34, 0.085, 1.3),
    p(box(0.14, 0.04, 0.04).rotateZ(-0.4), BLACK, 0.12, 0.72, 0.38),
    p(box(0.14, 0.04, 0.04).rotateZ(0.4), BLACK, -0.12, 0.72, 0.38),
  ];
  return { tinted: merge(tinted), fixed: merge(fixed) };
}

/** Таран: носоріг з рогом і бронеплитою */
function charger(): CharGeo {
  const tinted = [
    p(sphere(0.48, 12, 8).scale(0.95, 0.85, 1.25), WHITE, 0, 0.5, 0),
    p(sphere(0.3, 10, 6).scale(1, 0.9, 1.1), 0xdddddd, 0, 0.55, 0.52),
    p(box(0.52, 0.12, 0.6), 0xaaaaaa, 0, 0.88, -0.08),
    p(box(0.16, 0.24, 0.16), 0xbbbbbb, 0.25, 0.1, 0.3),
    p(box(0.16, 0.24, 0.16), 0xbbbbbb, -0.25, 0.1, 0.3),
    p(box(0.16, 0.24, 0.16), 0xbbbbbb, 0.25, 0.1, -0.3),
    p(box(0.16, 0.24, 0.16), 0xbbbbbb, -0.25, 0.1, -0.3),
  ];
  const fixed = [
    p(cone(0.11, 0.42, 6).rotateX(Math.PI / 2 - 0.55), HORN, 0, 0.72, 0.8),
    p(cone(0.06, 0.2, 5).rotateX(Math.PI / 2 - 0.7), HORN, 0, 0.82, 0.58),
    ...eyes(0.66, 0.7, 0.06, 2.2),
    p(box(0.12, 0.04, 0.04).rotateZ(-0.5), BLACK, 0.13, 0.76, 0.72),
    p(box(0.12, 0.04, 0.04).rotateZ(0.5), BLACK, -0.13, 0.76, 0.72),
    p(sphere(0.035, 5, 4), BLACK, 0.06, 0.5, 0.82),
    p(sphere(0.035, 5, 4), BLACK, -0.06, 0.5, 0.82),
  ];
  return { tinted: merge(tinted), fixed: merge(fixed) };
}

/** Панцирник: черепаха з товстим панциром */
function turtle(): CharGeo {
  const tinted = [
    p(new THREE.SphereGeometry(0.56, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.95, 1.1), WHITE, 0, 0.28, 0),
    p(cyl(0.6, 0.6, 0.1, 16), 0xbbbbbb, 0, 0.28, 0),
  ];
  for (const [x, z] of [[0, 0], [0.26, 0.18], [-0.26, 0.18], [0.26, -0.2], [-0.26, -0.2], [0, 0.34], [0, -0.36]]) {
    tinted.push(p(cyl(0.13, 0.15, 0.06, 6), 0xd8d8d8, x, 0.28 + 0.5 * Math.sqrt(Math.max(0, 0.32 - x * x - z * z)) + 0.02, z));
  }
  const fixed = [
    p(sphere(0.22, 10, 8), 0x9ccf6a, 0, 0.42, 0.62),
    ...eyes(0.5, 0.78, 0.065, 1.5),
    p(box(0.14, 0.03, 0.04).rotateZ(-0.35), BLACK, 0.09, 0.6, 0.78),
    p(box(0.14, 0.03, 0.04).rotateZ(0.35), BLACK, -0.09, 0.6, 0.78),
    p(sphere(0.14, 8, 6), 0x9ccf6a, 0.42, 0.14, 0.32),
    p(sphere(0.14, 8, 6), 0x9ccf6a, -0.42, 0.14, 0.32),
    p(sphere(0.14, 8, 6), 0x9ccf6a, 0.42, 0.14, -0.32),
    p(sphere(0.14, 8, 6), 0x9ccf6a, -0.42, 0.14, -0.32),
    p(cone(0.07, 0.2, 5).rotateX(-Math.PI / 2), 0x9ccf6a, 0, 0.2, -0.68),
  ];
  return { tinted: merge(tinted), fixed: merge(fixed) };
}

/** Ящик із сюрпризом: дерев'яний з золотими кутами */
export function crate(): THREE.BufferGeometry {
  const parts = [p(box(0.9, 0.9, 0.9), 0xc98a46, 0, 0.45, 0)];
  for (const y of [0.08, 0.82]) parts.push(p(box(0.96, 0.12, 0.96), 0x7a4a20, 0, y, 0));
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) parts.push(p(box(0.14, 0.96, 0.14), 0xffc21a, x * 0.45, 0.45, z * 0.45));
  parts.push(p(box(0.34, 0.34, 0.94), 0xfff1a0, 0, 0.45, 0), p(box(0.94, 0.34, 0.34), 0xfff1a0, 0, 0.45, 0));
  return merge(parts);
}

/** Скриня з еліти */
export function chest(): THREE.BufferGeometry {
  return merge([
    p(box(1, 0.55, 0.7), 0x8a4a1a, 0, 0.28, 0),
    p(new THREE.CylinderGeometry(0.35, 0.35, 1, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), 0xa65a22, 0, 0.55, 0),
    p(box(1.04, 0.1, 0.74), 0xffc21a, 0, 0.55, 0),
    p(box(0.12, 0.6, 0.74), 0xffc21a, 0.35, 0.5, 0),
    p(box(0.12, 0.6, 0.74), 0xffc21a, -0.35, 0.5, 0),
    p(box(0.18, 0.2, 0.06), 0xffe680, 0, 0.5, 0.38),
  ]);
}

/** Сюрикен-лезо (у площині землі) */
export function blade(): THREE.BufferGeometry {
  const parts = [p(cyl(0.12, 0.12, 0.08, 10), 0x55606a, 0, 0, 0)];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    parts.push(p(cone(0.13, 0.5, 4).scale(1, 1, 0.25).rotateX(Math.PI / 2).rotateY(a + 0.4), 0xdff4ff, Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3));
  }
  return merge(parts);
}

/** Стрілка-підказка на землі (вістрям уздовж +z) */
export function chevron(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0.45);
  s.lineTo(0.38, -0.2);
  s.lineTo(0, -0.02);
  s.lineTo(-0.38, -0.2);
  s.closePath();
  // Вістря (+y форми) → +z; нормаль дивиться вниз, тому матеріал двобічний
  return new THREE.ShapeGeometry(s).rotateX(Math.PI / 2);
}

export function monster(kind: EKind): CharGeo {
  switch (kind) {
    case 'charger':
      return charger();
    case 'turtle':
      return turtle();
    case 'runner':
      return runner();
    case 'splitter':
    case 'mini':
      return splitter();
    case 'brute':
      return brute();
    case 'spitter':
      return spitter();
    case 'bomber':
      return bomber();
    default:
      return grunt();
  }
}

/**
 * Що в боса на голові/спині. Основа — y = 0 (ставиться на маківку тіла, див. GEAR_AT у view), ширина ~0.6.
 */
export function gear(g: Gear): THREE.BufferGeometry {
  const GOLD = 0xffc21a;
  const parts: THREE.BufferGeometry[] = [];
  switch (g) {
    case 'crown':
      parts.push(p(cyl(0.27, 0.25, 0.14, 12), GOLD, 0, 0.07, 0));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        parts.push(p(cone(0.07, 0.2, 4), GOLD, Math.sin(a) * 0.23, 0.22, Math.cos(a) * 0.23));
        parts.push(p(sphere(0.035, 5, 4), 0xff3b6a, Math.sin(a) * 0.23, 0.33, Math.cos(a) * 0.23));
      }
      parts.push(p(sphere(0.06, 6, 4), 0x3fa8ff, 0, 0.08, 0.27));
      break;
    case 'tiara':
      parts.push(p(new THREE.TorusGeometry(0.22, 0.03, 5, 16).rotateX(Math.PI / 2), 0xe8e8ff, 0, 0.03, 0));
      parts.push(p(cone(0.09, 0.3, 4), 0xe8e8ff, 0, 0.17, 0.2));
      parts.push(p(cone(0.06, 0.18, 4), 0xe8e8ff, 0.13, 0.1, 0.16), p(cone(0.06, 0.18, 4), 0xe8e8ff, -0.13, 0.1, 0.16));
      parts.push(p(sphere(0.07, 6, 4), 0xff5ad8, 0, 0.12, 0.24));
      break;
    case 'horns':
      for (const sx of [-1, 1]) {
        parts.push(p(cone(0.1, 0.34, 6).rotateZ(-sx * 0.9), 0x3a1418, sx * 0.3, 0.1, 0));
        parts.push(p(cone(0.06, 0.2, 5).rotateZ(-sx * 0.15), 0x3a1418, sx * 0.44, 0.3, 0));
      }
      break;
    case 'spikes':
      for (let i = 0; i < 5; i++) parts.push(p(cone(0.09 - i * 0.008, 0.34 - i * 0.04, 5).rotateX(-0.5), 0xf4e7c8, 0, 0.12 - i * 0.07, -0.05 - i * 0.17));
      break;
    case 'ice':
      for (const [x, z, h, r] of [[0, 0, 0.46, 0.09], [0.17, 0.05, 0.3, 0.07], [-0.17, 0.05, 0.32, 0.07], [0.09, -0.15, 0.26, 0.06], [-0.1, -0.14, 0.28, 0.06]]) {
        parts.push(p(cone(r, h, 4).rotateZ(x * 1.2).rotateX(-z * 1.2), x === 0 ? 0xe8fbff : 0x9fe6ff, x, h * 0.45, z));
      }
      break;
    case 'flame':
      parts.push(p(cone(0.22, 0.42, 7), 0xff5a1a, 0, 0.21, 0));
      parts.push(p(cone(0.14, 0.4, 6), 0xffa020, 0.04, 0.3, 0.02));
      parts.push(p(cone(0.07, 0.3, 5), 0xfff27a, -0.02, 0.36, 0.04));
      break;
    case 'hat':
      parts.push(p(cyl(0.36, 0.36, 0.04, 14), 0x22222a, 0, 0.02, 0));
      parts.push(p(cyl(0.21, 0.23, 0.38, 12), 0x22222a, 0, 0.21, 0));
      parts.push(p(cyl(0.235, 0.235, 0.07, 12), 0xe0384f, 0, 0.08, 0));
      break;
  }
  return merge(parts);
}

/** Монета ребром, з вибитим ромбом */
export function coin(): THREE.BufferGeometry {
  // Світла — колір металу задає instanceColor (бронза → діамант за прокачкою «Дохід»)
  return merge([
    p(cyl(0.22, 0.22, 0.06, 14).rotateX(Math.PI / 2), 0xd0d0d0),
    p(box(0.12, 0.12, 0.08).rotateZ(Math.PI / 4), 0xffffff),
  ]);
}

/** Сердечко-аптечка */
export function heart(): THREE.BufferGeometry {
  return merge([
    p(sphere(0.2, 10, 8), 0xff3b5c, 0.13, 0.05, 0),
    p(sphere(0.2, 10, 8), 0xff3b5c, -0.13, 0.05, 0),
    p(cone(0.3, 0.38, 12).rotateZ(Math.PI), 0xff3b5c, 0, -0.2, 0),
    p(sphere(0.06, 6, 4), 0xffffff, 0.16, 0.14, 0.15),
  ]);
}

/** Ракета, летить уздовж +z */
export function rocket(): THREE.BufferGeometry {
  return merge([
    p(tube(0.08, 0.36, 8), 0xe8e8e8, 0, 0, 0),
    p(cone(0.08, 0.16, 8).rotateX(Math.PI / 2), 0xff3b2a, 0, 0, 0.26),
    p(cone(0.11, 0.14, 8).rotateX(-Math.PI / 2), 0xffb02a, 0, 0, -0.24),
  ]);
}

/** Гніздо монстрів (бонусна ціль): кам'яний горб із тріщинами, що світяться, і шипами; висота ~1 */
export function nest(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    p(new THREE.SphereGeometry(0.75, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1, 0.9, 1), 0x4a3a52, 0, 0, 0),
    p(new THREE.SphereGeometry(0.5, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.6).scale(1, 1.1, 1), 0x5e4a68, 0.15, 0.3, 0.1),
    p(new THREE.SphereGeometry(0.22, 8, 6), 0xff5ad8, 0, 0.72, 0.38),
  ];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    parts.push(p(cone(0.11, 0.55, 5).rotateZ(Math.cos(a) * 0.6).rotateX(-Math.sin(a) * 0.6), 0xe8d8c0, Math.cos(a) * 0.55, 0.45, Math.sin(a) * 0.55));
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    parts.push(p(box(0.06, 0.32, 0.04).rotateY(-a), 0xff5ad8, Math.cos(a) * 0.62, 0.3, Math.sin(a) * 0.62));
  }
  return merge(parts);
}
