/** Мапа: земля з плямами, декор і межі арени для кожної місцевості (біому). */
import * as THREE from 'three';
import { CFG } from './config';
import { box, cone, cyl, merge, p, sphere, toonMat } from './models';
import { Obstacles, type Solid } from './obstacles';
import { alphaAttr, fadeable, Particles, softTexture, spritePool, upload } from './particles';

interface Biome {
  ground: [number, number];
  /** Колір плям (галявини, дюни, лід, лава) і чи світяться вони */
  spot: number;
  glow: boolean;
  /** Небо: колір над головою; sky — біля горизонту (і туман) */
  skyTop: number;
  sky: number;
  hemi: [number, number];
  decor: {
    geo: () => THREE.BufferGeometry;
    count: number;
    scale: [number, number];
    /** Межа мапи: ряди [відступ за межею, крок] уздовж усього периметра — щільна жива стіна замість невидимої */
    border?: [number, number][];
    basic?: boolean;
    tint?: number[];
    /** Наскільки гнеться на вітрі (верхівка гойдається сильніше) */
    sway?: number;
    /** Світиться й пульсує (лава, кристали) */
    pulse?: boolean;
    /** Орієнтир: не ближче 14 від старту, щоб не стояв на загоні */
    far?: boolean;
    /** Лише вздовж краю стежки, повернуте за її напрямком (камінці, паркани, вказівники) */
    edge?: boolean;
    /** Купками по стільки штук (клумби, гаї) */
    cluster?: number;
    /** Радіус м'якої тіні на землі (× масштаб): без тіні об'єкти ніби висять над травою */
    shade?: number;
    /** Колайдер: радіус (× масштаб); span — пів-довжини вздовж локальної x (паркан, колоди, намет) */
    solid?: number;
    span?: number;
    /** Крізь можна пройти, але хитається й шелестить (кущі) */
    soft?: number;
    /** Наскільки хитається від поштовху, радіани (дерева, кущі) */
    wob?: number;
  }[];
  /** Колір стежок (смуги вздовж ізоліній шуму) — щоб земля не була одноманітною */
  path?: number;
  /** Жива атмосфера: що літає в повітрі */
  amb: 'meadow' | 'desert' | 'snow' | 'lava';
  /** Напрям і сила вітру (для пилу, снігу, перекотиполя) */
  wind: [number, number];
}

// --- декор

function tree(): THREE.BufferGeometry {
  return merge([
    p(cyl(0.16, 0.22, 1.2, 6), 0x7a4e2d, 0, 0.6, 0),
    p(new THREE.IcosahedronGeometry(0.8, 1), 0x4caf50, 0, 1.75, 0),
    p(new THREE.IcosahedronGeometry(0.55, 1), 0x5cc25a, 0.45, 1.45, 0.2),
    p(new THREE.IcosahedronGeometry(0.5, 1), 0x43a047, -0.4, 1.5, -0.15),
  ]);
}
function bush(): THREE.BufferGeometry {
  return merge([
    p(new THREE.IcosahedronGeometry(0.4, 1), 0x3f9a3a, 0, 0.3, 0),
    p(new THREE.IcosahedronGeometry(0.3, 1), 0x4fb348, 0.32, 0.22, 0.1),
    p(new THREE.IcosahedronGeometry(0.28, 1), 0x3a8c35, -0.3, 0.2, -0.05),
  ]);
}
/** Квіти фарбуються instanceColor, тому білі */
function flower(): THREE.BufferGeometry {
  const parts = [p(cyl(0.02, 0.02, 0.25, 4), 0x3f8a35, 0, 0.12, 0)];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push(p(sphere(0.07, 6, 4), 0xffffff, Math.cos(a) * 0.08, 0.27, Math.sin(a) * 0.08));
  }
  parts.push(p(sphere(0.05, 6, 4), 0xffe14a, 0, 0.29, 0));
  return merge(parts);
}
function rock(color: number): () => THREE.BufferGeometry {
  return () => merge([p(new THREE.DodecahedronGeometry(0.5, 0).scale(1, 0.65, 0.9), color, 0, 0.2, 0)]);
}
function cactus(): THREE.BufferGeometry {
  const G = 0x3f9a4a;
  return merge([
    p(new THREE.CapsuleGeometry(0.22, 1.3, 3, 8), G, 0, 0.85, 0),
    p(new THREE.CapsuleGeometry(0.13, 0.4, 3, 6), G, 0.42, 1.0, 0),
    p(cyl(0.13, 0.13, 0.3, 6).rotateZ(Math.PI / 2), G, 0.25, 0.75, 0),
    p(new THREE.CapsuleGeometry(0.12, 0.3, 3, 6), G, -0.38, 1.25, 0),
    p(cyl(0.12, 0.12, 0.26, 6).rotateZ(Math.PI / 2), G, -0.22, 1.05, 0),
    p(sphere(0.09, 6, 4), 0xff6aa0, 0, 1.72, 0),
  ]);
}
function dryBush(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push(p(cyl(0.02, 0.04, 0.6, 4).rotateZ(0.6).rotateY(a), 0x9a7a4a, Math.cos(a) * 0.1, 0.25, Math.sin(a) * 0.1));
  }
  return merge(parts);
}
function bones(): THREE.BufferGeometry {
  return merge([
    p(sphere(0.18, 8, 6).scale(1, 0.85, 1.1), 0xf3ecd8, 0, 0.15, 0),
    p(sphere(0.05, 5, 4), 0x2a2a2a, 0.07, 0.18, 0.15),
    p(sphere(0.05, 5, 4), 0x2a2a2a, -0.07, 0.18, 0.15),
    p(cyl(0.035, 0.035, 0.5, 5).rotateZ(Math.PI / 2).rotateY(0.6), 0xf3ecd8, 0.3, 0.04, -0.2),
  ]);
}
function pine(): THREE.BufferGeometry {
  return merge([
    p(cyl(0.14, 0.18, 0.7, 6), 0x6a4a30, 0, 0.35, 0),
    p(cone(0.95, 1.2, 8), 0x2f6b4a, 0, 1.2, 0),
    p(cone(0.75, 1.0, 8), 0x357a52, 0, 1.85, 0),
    p(cone(0.5, 0.8, 8), 0x3b8459, 0, 2.4, 0),
    p(cone(0.32, 0.4, 8), 0xffffff, 0, 2.66, 0),
    p(cone(0.62, 0.3, 8), 0xffffff, 0, 1.6, 0),
  ]);
}
function snowman(): THREE.BufferGeometry {
  return merge([
    p(sphere(0.42, 12, 8), 0xffffff, 0, 0.4, 0),
    p(sphere(0.3, 12, 8), 0xffffff, 0, 1.0, 0),
    p(cone(0.05, 0.25, 6).rotateX(Math.PI / 2), 0xff8a2a, 0, 1.0, 0.38),
    p(sphere(0.035, 5, 4), 0x161616, 0.1, 1.1, 0.26),
    p(sphere(0.035, 5, 4), 0x161616, -0.1, 1.1, 0.26),
    p(cyl(0.2, 0.2, 0.25, 10), 0x2a2a3a, 0, 1.38, 0),
    p(cyl(0.3, 0.3, 0.04, 10), 0x2a2a3a, 0, 1.26, 0),
    p(cyl(0.31, 0.31, 0.08, 10), 0xe23b3b, 0, 0.74, 0),
  ]);
}
function crystal(color: number): () => THREE.BufferGeometry {
  return () =>
    merge([
      p(new THREE.OctahedronGeometry(0.35, 0).scale(0.6, 1.6, 0.6), color, 0, 0.5, 0),
      p(new THREE.OctahedronGeometry(0.25, 0).scale(0.6, 1.5, 0.6).rotateZ(0.5), color, 0.25, 0.3, 0.05),
      p(new THREE.OctahedronGeometry(0.2, 0).scale(0.6, 1.4, 0.6).rotateZ(-0.6), color, -0.22, 0.25, 0),
    ]);
}
function deadTree(): THREE.BufferGeometry {
  const W = 0x3a2e2e;
  return merge([
    p(cyl(0.1, 0.2, 1.8, 6), W, 0, 0.9, 0),
    p(cyl(0.05, 0.09, 0.8, 5).rotateZ(-0.9), W, 0.3, 1.5, 0),
    p(cyl(0.04, 0.08, 0.7, 5).rotateZ(0.8), W, -0.28, 1.3, 0),
    p(cyl(0.03, 0.06, 0.5, 5).rotateX(0.8), W, 0, 1.75, 0.2),
  ]);
}
function lavaPool(): THREE.BufferGeometry {
  return merge([p(new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2).scale(1, 1, 0.7), 0xff6a1a, 0, 0.03, 0)]);
}
// --- орієнтири: великі, рідкі, видно здалеку — на мапі є куди йти й де «був»

/** Руїна вежі на галявині: зламаний кам'яний циліндр із зубцями, уламки довкола */
function ruin(): THREE.BufferGeometry {
  const S = 0xb8b4a8;
  const D = 0x8f8a7e;
  const parts = [p(cyl(1.1, 1.25, 2.6, 10), S, 0, 1.3, 0), p(cyl(1.18, 1.18, 0.18, 10), D, 0, 2.2, 0), p(cyl(1.3, 1.3, 0.2, 10), D, 0, 0.1, 0)];
  for (let i = 0; i < 10; i += 2) {
    if (i === 6) continue; // вибитий зубець
    const a = (i / 10) * Math.PI * 2;
    parts.push(p(box(0.45, 0.45, 0.35).rotateY(-a), S, Math.sin(a) * 1.05, 2.8, Math.cos(a) * 1.05));
  }
  parts.push(p(box(0.5, 0.7, 0.1), 0x3a2e24, 0, 0.45, 1.2));
  parts.push(p(cyl(0.12, 0.12, 2.2, 5), 0x7a4e2d, 0, 3.6, 0), p(box(0.7, 0.42, 0.03), 0xe0384f, 0.36, 4.4, 0));
  for (const [x, z, r] of [[1.8, 0.6, 0.35], [-1.6, 1.1, 0.28], [1.2, -1.7, 0.4], [-1.9, -0.8, 0.3]]) {
    parts.push(p(new THREE.DodecahedronGeometry(r, 0), D, x, r * 0.6, z));
  }
  parts.push(p(new THREE.IcosahedronGeometry(0.5, 1).scale(1, 0.6, 1), 0x4fb348, 0.9, 0.3, 1.1), p(new THREE.IcosahedronGeometry(0.4, 1).scale(1, 0.6, 1), 0x3f9a3a, -1.05, 0.25, 0.9));
  return merge(parts);
}

/** Обеліск у пустелі з золотою верхівкою на сходинках */
function obelisk(): THREE.BufferGeometry {
  return merge([
    p(box(2.4, 0.3, 2.4), 0xc9a066, 0, 0.15, 0),
    p(box(1.8, 0.3, 1.8), 0xd8b070, 0, 0.45, 0),
    p(cyl(0.38, 0.55, 3.6, 4).rotateY(Math.PI / 4), 0xe0bc78, 0, 2.4, 0),
    p(cone(0.39, 0.6, 4).rotateY(Math.PI / 4), 0xffc21a, 0, 4.5, 0),
    p(box(0.06, 0.5, 0.3), 0x8a6a3a, 0.36, 2.6, 0),
    p(box(0.3, 0.5, 0.06), 0x8a6a3a, 0, 2.0, 0.36),
  ]);
}

/** Крижана арка в тундрі */
function iceArch(): THREE.BufferGeometry {
  return merge([
    p(new THREE.TorusGeometry(1.6, 0.38, 6, 12, Math.PI), 0xbfeaff, 0, 0, 0),
    p(new THREE.DodecahedronGeometry(0.6, 0), 0xe8fbff, 1.6, 0.25, 0),
    p(new THREE.DodecahedronGeometry(0.6, 0), 0xe8fbff, -1.6, 0.25, 0),
    p(cone(0.18, 0.6, 4).rotateZ(Math.PI), 0xe8fbff, 0.6, 1.25, 0),
    p(cone(0.14, 0.45, 4).rotateZ(Math.PI), 0xe8fbff, -0.3, 1.4, 0),
  ]);
}

/** Шпиль із чорного каменю з жаром на вершині */
function lavaSpire(): THREE.BufferGeometry {
  return merge([
    p(cone(1.3, 1.2, 7), 0x2a2430, 0, 0.6, 0),
    p(cone(0.7, 3.4, 6).rotateZ(0.08), 0x3a3040, 0.05, 2.4, 0),
    p(cone(0.4, 1.6, 5).rotateZ(-0.5), 0x2a2430, 0.6, 1.2, 0.2),
    p(new THREE.OctahedronGeometry(0.35, 0), 0xff6a1a, 0.15, 4.2, 0),
  ]);
}

// --- дрібні сценки: щоб на мапу було приємно дивитися

/** Плаский камінець край стежки */
function pebble(color: number): () => THREE.BufferGeometry {
  return () =>
    merge([
      p(new THREE.DodecahedronGeometry(0.16, 0).scale(1.3, 0.45, 1), color, 0, 0.04, 0),
      p(new THREE.DodecahedronGeometry(0.11, 0).scale(1.2, 0.5, 1), color, 0.28, 0.03, 0.12),
    ]);
}
/** Секція дерев'яного паркану (уздовж x) */
function fence(): THREE.BufferGeometry {
  const W = 0xa0724a;
  return merge([
    p(box(0.12, 0.75, 0.12), 0x8a5e3a, -0.95, 0.37, 0),
    p(box(0.12, 0.75, 0.12), 0x8a5e3a, 0.95, 0.37, 0),
    p(box(2.0, 0.09, 0.06), W, 0, 0.52, 0),
    p(box(2.0, 0.09, 0.06), W, 0, 0.27, 0),
  ]);
}
/** Вказівник на роздоріжжі */
function signpost(): THREE.BufferGeometry {
  return merge([
    p(cyl(0.06, 0.07, 1.6, 6), 0x8a5e3a, 0, 0.8, 0),
    p(box(0.7, 0.2, 0.05), 0xd8a868, 0.22, 1.35, 0),
    p(cone(0.12, 0.16, 3).rotateZ(-Math.PI / 2), 0xd8a868, 0.65, 1.35, 0),
    p(box(0.6, 0.18, 0.05), 0xc89858, -0.18, 1.08, 0.02),
    p(cone(0.11, 0.14, 3).rotateZ(Math.PI / 2), 0xc89858, -0.55, 1.08, 0.02),
  ]);
}
/** Купа колод */
function logPile(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const [y, z] of [[0.18, -0.36], [0.18, 0], [0.18, 0.36], [0.48, -0.18], [0.48, 0.18], [0.78, 0]]) {
    parts.push(p(cyl(0.18, 0.18, 1.6, 8).rotateZ(Math.PI / 2), 0x8a5a32, 0, y, z));
    parts.push(p(cyl(0.14, 0.14, 0.02, 8).rotateZ(Math.PI / 2), 0xe0b07a, 0.81, y, z));
  }
  return merge(parts);
}
/** Стіг сіна */
function haystack(): THREE.BufferGeometry {
  return merge([p(cyl(0.75, 0.85, 0.8, 12), 0xe6c35a, 0, 0.4, 0), p(cone(0.78, 0.7, 12), 0xf0d06a, 0, 1.15, 0), p(cyl(0.77, 0.77, 0.08, 12), 0xc8a040, 0, 0.55, 0)]);
}
/** Ставок: вода, берег, латаття й очерет */
function pond(water: number, shore: number, pads: boolean): () => THREE.BufferGeometry {
  return () => {
    const parts = [
      p(new THREE.CircleGeometry(1.9, 24).rotateX(-Math.PI / 2).scale(1, 1, 0.75), shore, 0, 0.02, 0),
      p(new THREE.CircleGeometry(1.6, 24).rotateX(-Math.PI / 2).scale(1, 1, 0.75), water, 0, 0.035, 0),
      p(new THREE.CircleGeometry(0.9, 18).rotateX(-Math.PI / 2).scale(1, 1, 0.75), new THREE.Color(water).offsetHSL(0, 0, -0.08).getHex(), 0.2, 0.04, -0.1),
    ];
    if (pads) {
      for (const [x, z] of [[0.7, 0.3], [-0.5, 0.5], [-0.8, -0.3], [0.3, -0.6]]) {
        parts.push(p(new THREE.CircleGeometry(0.2, 10, 0.4, Math.PI * 1.75).rotateX(-Math.PI / 2), 0x5aa83c, x, 0.05, z));
      }
      parts.push(p(sphere(0.07, 6, 4), 0xff8ab0, 0.7, 0.09, 0.3));
      for (const [x, z] of [[1.6, 0.5], [1.7, 0.2], [-1.65, -0.4], [-1.5, -0.7], [1.2, -1.05]]) {
        parts.push(p(cone(0.04, 0.9, 4), 0x4f8a35, x, 0.45, z), p(cyl(0.04, 0.04, 0.16, 5), 0x7a4a2a, x, 0.92, z));
      }
    }
    return merge(parts);
  };
}
/** Пальма */
function palm(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) parts.push(p(cyl(0.12 - i * 0.012, 0.14 - i * 0.012, 0.6, 7), i % 2 ? 0x9a6a3a : 0x8a5a2e, i * i * 0.025, 0.3 + i * 0.58, 0));
  const tx = 0.4;
  const ty = 3.1;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    parts.push(p(box(1.3, 0.05, 0.32).translate(0.65, 0, 0).rotateZ(-0.45).rotateY(a), i % 2 ? 0x3faa4a : 0x4fc05a, tx, ty, 0));
  }
  parts.push(p(sphere(0.12, 6, 4), 0x6a4a2a, tx + 0.1, ty - 0.12, 0.08), p(sphere(0.12, 6, 4), 0x6a4a2a, tx - 0.08, ty - 0.14, -0.06));
  return merge(parts);
}
/** Намет кочівника / табору: трикутна призма вздовж x */
function tentGeo(color: number, len = 2.2, r = 1.1): THREE.BufferGeometry {
  return merge([
    p(cyl(r, r, len, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), color, 0, r * 0.5, 0),
    p(box(0.03, r * 0.8, r * 0.6), new THREE.Color(color).multiplyScalar(0.45).getHex(), len / 2 + 0.01, r * 0.4, 0),
    p(cyl(0.05, 0.05, len + 0.4, 5).rotateZ(Math.PI / 2), 0x6a4a2a, 0, r * 1.5 + 0.02, 0),
  ]);
}
function desertTent(): THREE.BufferGeometry {
  return tentGeo(0xe8d3a8, 2.4, 1.2);
}
/** Іглу з входом */
function igloo(): THREE.BufferGeometry {
  return merge([
    p(new THREE.SphereGeometry(1.3, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), 0xf4f9ff, 0, 0, 0),
    p(new THREE.CylinderGeometry(0.55, 0.55, 0.9, 10, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2), 0xe4eef8, 0, 0, 1.25),
    p(new THREE.CircleGeometry(0.42, 10, 0, Math.PI), 0x3a4a5a, 0, 0.02, 1.71),
  ]);
}

/** М'які тіні декору одним мешем: x, z, r трійками; повертає як Decor, щоб відсікати разом із рештою */
function shadowMesh(list: number[]): Decor {
  const n = list.length / 3;
  const mat = new THREE.MeshBasicMaterial({ color: 0x1a2a10, map: softTexture(), transparent: true, opacity: 0.38, depthWrite: false });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat, n);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const m = new THREE.Matrix4();
  const sph = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const r = list[i * 3 + 2];
    // Сонце праворуч-позаду: тінь трохи зсунута ліворуч-вперед
    const x = list[i * 3] - r * 0.2;
    const z = list[i * 3 + 1] - r * 0.12;
    m.makeScale(r * 1.15, 1, r).setPosition(x, 0.025, z);
    mesh.setMatrixAt(i, m);
    sph.set([x, 0, z, r * 1.2], i * 4);
  }
  return { mesh, n, mats: (mesh.instanceMatrix.array as Float32Array).slice(), cols: null, sph };
}

/** Тіні табору: намети, ящики, бочки, прапор */
function campShadows(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z, r] of [[-4.6, -3.2, 2.0], [4.4, -3.6, 1.8], [-6.25, -0.2, 1.0], [-2.6, -6, 0.5], [0, -5, 1.0], [-3.4, -1.6, 1.3], [3.4, -1.6, 1.5], [5.9, -0.3, 0.9]]) {
    parts.push(new THREE.PlaneGeometry(2 * r * 1.15, 2 * r).rotateX(-Math.PI / 2).translate(x - r * 0.2, 0.025, z - r * 0.12));
  }
  const mesh = new THREE.Mesh(merge(parts), new THREE.MeshBasicMaterial({ color: 0x1a2a10, map: softTexture(), transparent: true, opacity: 0.38, depthWrite: false }));
  mesh.renderOrder = -1;
  return mesh;
}

/** Колайдери табору (ті самі координати, що в camp()) */
function campSolids(o: Obstacles): void {
  // Лише великі речі табору й невеликі кола — щоб не застрягати між ними
  const chain = (x: number, z: number, ry: number, r: number, span: number) => {
    const k = Math.ceil(span / r);
    for (let j = -k; j <= k; j++) o.add(x + Math.cos(ry) * (j / k) * span, z - Math.sin(ry) * (j / k) * span, r, -1);
  };
  chain(-4.6, -3.2, 0.5, 0.7, 0.7);
  chain(4.4, -3.6, -0.6, 0.65, 0.6);
  o.add(0, -5, 0.45, -1);
  // База (base.ts): зброярня, ящики набоїв, скарбниця
  chain(-3.4, -1.6, 0, 0.5, 0.6);
  chain(3.4, -1.6, 0, 0.55, 0.9);
  o.add(5.9, -0.3, 0.6, -1);
}

/** Базовий табір загону на старті (0, 0): головний кадр меню й початок кожного етапу */
function camp(): THREE.BufferGeometry {
  const at = (g: THREE.BufferGeometry, ry: number, x: number, z: number) => g.rotateY(ry).translate(x, 0, z);
  const parts: THREE.BufferGeometry[] = [
    at(tentGeo(0x6f8a3a), 0.5, -4.6, -3.2),
    at(tentGeo(0x5f7a32, 2, 1), -0.6, 4.4, -3.6),
  ];
  // Мішки з піском півколом спереду
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 9 - row; i++) {
      const a = Math.PI * (0.62 + (i + row * 0.5) * 0.095);
      const r = 6.1;
      parts.push(at(merge([p(new THREE.CapsuleGeometry(0.17, 0.42, 2, 8).rotateZ(Math.PI / 2).scale(1, 0.75, 1), (i + row) % 2 ? 0xc8b48a : 0xbaa67a, 0, 0.14 + row * 0.24, 0)]), -a, Math.sin(a) * r, Math.cos(a) * r));
    }
  }
  // Бочки (ящики набоїв і скриня — у base.ts)
  for (const [x, z] of [[-6.4, -0.6], [-6.1, 0.2]]) {
    parts.push(at(merge([p(cyl(0.32, 0.32, 0.85, 12), 0x8a4a2a, 0, 0.43, 0), p(cyl(0.335, 0.335, 0.06, 12), 0x3a3a3a, 0, 0.2, 0), p(cyl(0.335, 0.335, 0.06, 12), 0x3a3a3a, 0, 0.66, 0)]), 0, x, z));
  }
  // Вогнище: камені колом і колоди
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    parts.push(p(new THREE.DodecahedronGeometry(0.16, 0), 0x8f8f8f, Math.sin(a) * 0.55, 0.08, -5 + Math.cos(a) * 0.55));
  }
  for (let i = 0; i < 3; i++) parts.push(at(merge([p(cyl(0.07, 0.07, 0.8, 6).rotateZ(Math.PI / 2).rotateZ(0.3), 0x6a4a2a, 0, 0.18, 0)]), (i / 3) * Math.PI, 0, -5));
  // Колоди-лавки біля вогню
  parts.push(at(merge([p(cyl(0.18, 0.18, 1.5, 8).rotateZ(Math.PI / 2), 0x8a5a32, 0, 0.18, 0)]), 0.2, 0, -6.4));
  parts.push(at(merge([p(cyl(0.18, 0.18, 1.3, 8).rotateZ(Math.PI / 2), 0x8a5a32, 0, 0.18, 0)]), 1.3, -1.5, -4.6));
  // Прапор кольору звання — у base.ts (казарма)
  return merge(parts);
}

/** Полум'я вогнища (світиться, окремим простим матеріалом) */
function campFire(): THREE.BufferGeometry {
  return merge([p(cone(0.32, 0.7, 7), 0xff7a1a, 0, 0.35, 0), p(cone(0.2, 0.55, 6), 0xffb02a, 0.05, 0.3, 0.03), p(cone(0.1, 0.4, 5), 0xfff27a, -0.03, 0.25, 0.04)]);
}

function box3(): THREE.BufferGeometry {
  return merge([p(box(0.8, 0.8, 0.8), 0xa8743a, 0, 0.4, 0), p(box(0.84, 0.12, 0.84), 0x7a5228, 0, 0.6, 0), p(box(0.84, 0.12, 0.84), 0x7a5228, 0, 0.2, 0)]);
}

/** Кущик трави: кілька тонких лез віялом; фарбується instanceColor */
function grass(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + i;
    const h = 0.28 + (i % 3) * 0.08;
    parts.push(p(new THREE.ConeGeometry(0.045, h, 3, 1, true).translate(0, h / 2, 0).rotateZ(0.25 * Math.cos(a)).rotateX(0.25 * Math.sin(a)), i % 2 ? 0xffffff : 0xdddddd, Math.cos(a) * 0.07, 0, Math.sin(a) * 0.07));
  }
  return merge(parts);
}
function mushroom(): THREE.BufferGeometry {
  return merge([
    p(cyl(0.05, 0.07, 0.22, 6), 0xf3ecd8, 0, 0.11, 0),
    p(new THREE.SphereGeometry(0.16, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5), 0xe2403a, 0, 0.2, 0),
    p(sphere(0.03, 5, 3), 0xffffff, 0.07, 0.3, 0.04),
    p(sphere(0.025, 5, 3), 0xffffff, -0.06, 0.31, -0.03),
  ]);
}
function iceSpike(): THREE.BufferGeometry {
  return merge([
    p(cone(0.18, 0.9, 5), 0xd8f2ff, 0, 0.45, 0),
    p(cone(0.12, 0.6, 5).rotateZ(0.35), 0xbfe8ff, 0.18, 0.28, 0),
    p(cone(0.1, 0.5, 5).rotateZ(-0.4), 0xe8f8ff, -0.16, 0.24, 0.05),
  ]);
}
function ashVent(): THREE.BufferGeometry {
  return merge([
    p(cone(0.7, 0.55, 7).scale(1, 1, 0.9), 0x2a2228, 0, 0.27, 0),
    p(cyl(0.22, 0.26, 0.06, 8), 0xff7a1a, 0, 0.55, 0),
  ]);
}
const GRASS = [0x6fbf4a, 0x86cc55, 0x5aa83c, 0x9ad65e];
const DRY = [0xc8a860, 0xb89048, 0xd8bc70];

const FLOWERS = [0xff5a7a, 0xffe14a, 0xffffff, 0xb08cff, 0xff9a3c];

export /** Межа: кілька рядів лісу вглиб, щільних біля краю */
const FOREST: [number, number][] = [[2.2, 1.9], [4.3, 2.1], [6.6, 2.3], [9.2, 2.5], [12.2, 2.8], [15.6, 3.2]];
/** Живопліт / низькі камені рівно по краю, де загін зупиняється */
const HEDGE: [number, number][] = [[0.9, 1.1]];
/** Скелі: два ряди великих каменів */
const CLIFF: [number, number][] = [[1.2, 1.5], [3.4, 1.9], [5.6, 2.3]];

const BIOMES: Biome[] = [
  {
    ground: [0x7fb35f, 0x6aa04f],
    spot: 0x9ccc65,
    glow: false,
    skyTop: 0x62b6f0,
    sky: 0xcfe8c4,
    hemi: [0xeaf6ff, 0x4a6a35],
    decor: [
      { geo: tree, count: 110, scale: [0.8, 1.4], border: FOREST, sway: 0.035, shade: 1.7, solid: 0.2, wob: 0.14 },
      { geo: bush, count: 0, scale: [1.2, 1.7], border: HEDGE, sway: 0.08, shade: 0.9 },
      { geo: bush, count: 260, scale: [0.7, 1.3], sway: 0.12, shade: 0.85, soft: 0.65, wob: 0.3 },
      { geo: grass, count: 4200, scale: [0.8, 1.6], tint: GRASS, sway: 0.9 },
      // Квітів мало: густі кольорові цятки зливались із плямами від ворогів у «конфеті»
      // Квіти — клумбами, а не рівним «конфеті» по всьому полю
      { geo: flower, count: 360, scale: [0.8, 1.3], tint: FLOWERS, sway: 0.7, cluster: 12 },
      { geo: pebble(0xa8a49a), count: 450, scale: [0.7, 1.4], edge: true },
      { geo: fence, count: 45, scale: [0.95, 1.05], edge: true, shade: 1.0, soft: 0.15, span: 0.95, wob: 0.05 },
      { geo: signpost, count: 12, scale: [0.9, 1.1], edge: true, shade: 0.45, soft: 0.15, wob: 0.08 },
      { geo: logPile, count: 22, scale: [0.8, 1.1], shade: 1.1 },
      { geo: haystack, count: 18, scale: [0.8, 1.2], shade: 1.1, solid: 0.5, wob: 0.03 },
      { geo: pond(0x4fb8e8, 0x8aa85a, true), count: 9, scale: [0.9, 1.5], far: true },
      { geo: ruin, count: 9, scale: [0.9, 1.15], far: true, shade: 2.6, solid: 0.85 },
      { geo: mushroom, count: 90, scale: [0.8, 1.5], shade: 0.45 },
      { geo: rock(0x9a9a8a), count: 140, scale: [0.5, 1.6], shade: 0.75 },
      { geo: box3, count: 30, scale: [0.9, 1.2], shade: 0.85 },
    ],
    path: 0xc4a777,
    amb: 'meadow',
    wind: [1.2, 0.4],
  },
  {
    ground: [0xe6c27a, 0xd8ae62],
    spot: 0xc99a52,
    glow: false,
    skyTop: 0x6cc0ee,
    sky: 0xf6e3b4,
    hemi: [0xfff3dc, 0x9a7a4a],
    decor: [
      { geo: cactus, count: 170, scale: [0.8, 1.4], border: [[7.5, 2.6], [10.5, 2.8], [14, 3.2]], sway: 0.01, shade: 0.6, solid: 0.16, wob: 0.05 },
      { geo: rock(0xc4703a), count: 0, scale: [1.8, 2.8], border: CLIFF, shade: 0.9 },
      { geo: dryBush, count: 260, scale: [0.7, 1.3], sway: 0.5, shade: 0.6, soft: 0.5, wob: 0.32 },
      { geo: grass, count: 1400, scale: [0.7, 1.2], tint: DRY, sway: 0.8 },
      { geo: rock(0xc4703a), count: 200, scale: [0.5, 2], shade: 0.75 },
      { geo: bones, count: 60, scale: [0.8, 1.2], shade: 0.5 },
      { geo: obelisk, count: 9, scale: [0.9, 1.2], far: true, shade: 1.5, solid: 0.5 },
      { geo: palm, count: 36, scale: [0.85, 1.2], cluster: 4, sway: 0.02, shade: 1.4, solid: 0.16, wob: 0.07 },
      { geo: pond(0x3fc0d8, 0xd8c08a, false), count: 7, scale: [1, 1.6], far: true },
      { geo: desertTent, count: 8, scale: [0.9, 1.1], shade: 1.8, solid: 0.6, span: 0.8 },
      { geo: pebble(0xc49a62), count: 400, scale: [0.7, 1.5], edge: true },
    ],
    path: 0xcf9f5c,
    amb: 'desert',
    wind: [3.2, 0.8],
  },
  {
    ground: [0xeef4fb, 0xdbe7f3],
    spot: 0xbcd4ea,
    glow: false,
    skyTop: 0x7cbcec,
    sky: 0xe2eef8,
    hemi: [0xffffff, 0x8aa0b8],
    decor: [
      { geo: pine, count: 200, scale: [0.8, 1.4], border: FOREST, sway: 0.025, shade: 1.4, solid: 0.2, wob: 0.12 },
      { geo: rock(0xdfe9f2), count: 0, scale: [1.3, 2.0], border: HEDGE, shade: 0.8 },
      { geo: snowman, count: 25, scale: [0.9, 1.2], shade: 0.75, soft: 0.45, wob: 0.05 },
      { geo: iceArch, count: 10, scale: [1, 1.3], far: true, shade: 2.2 },
      { geo: igloo, count: 8, scale: [0.9, 1.2], shade: 1.7, solid: 0.85 },
      { geo: pond(0xbfe6fa, 0xd8e6f2, false), count: 8, scale: [1, 1.6], far: true },
      { geo: pebble(0x9aaabb), count: 400, scale: [0.7, 1.4], edge: true },
      { geo: crystal(0x8fd8ff), count: 120, scale: [0.6, 1.4], pulse: true, shade: 0.5 },
      { geo: iceSpike, count: 90, scale: [0.6, 1.5], shade: 0.5 },
      { geo: rock(0xa9b8c8), count: 160, scale: [0.5, 1.6], shade: 0.75 },
    ],
    path: 0xb4cce4,
    amb: 'snow',
    wind: [1.5, 0.6],
  },
  {
    ground: [0x4a3c3c, 0x3a2e32],
    spot: 0xff6a1a,
    glow: true,
    skyTop: 0x2a1418,
    sky: 0x6b3b35,
    hemi: [0xffd6c0, 0x502020],
    decor: [
      { geo: deadTree, count: 150, scale: [0.8, 1.4], border: [[7.5, 2.4], [10.5, 2.6], [14, 3]], shade: 1.1, solid: 0.18, wob: 0.06 },
      { geo: rock(0x2a2430), count: 0, scale: [1.8, 2.8], border: CLIFF, shade: 0.9 },
      { geo: rock(0x2a2430), count: 220, scale: [0.6, 2.2], shade: 0.75 },
      { geo: crystal(0xff4adf), count: 90, scale: [0.6, 1.4], basic: true, pulse: true },
      { geo: lavaPool, count: 70, scale: [0.8, 2.2], basic: true, pulse: true },
      { geo: ashVent, count: 40, scale: [0.8, 1.4], shade: 0.7 },
      { geo: lavaSpire, count: 10, scale: [0.9, 1.3], far: true, shade: 1.8, solid: 0.6 },
    ],
    amb: 'lava',
    wind: [0.6, -0.3],
  },
];

/** Шум стежок: стежка — там, де pathN ≈ 0.5 (ізолінія); pathK — відстань від середини стежки */
function pathN(x: number, z: number): number {
  return noise(x * 0.06, z * 0.06) * 0.65 + noise(x * 0.2, z * 0.2) * 0.35;
}
function pathK(x: number, z: number): number {
  return Math.abs(pathN(x, z) - 0.5);
}

/** Плавний шум для плям на землі */
function hash(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi);
  const b = hash(xi + 1, zi);
  const c = hash(xi, zi + 1);
  const d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Спільні uniform-и живої мапи: час і вітер */
const U = { uTime: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0.3) } };

const NOISE_GLSL = `
float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

/** Декор гнеться на вітрі: що вище вершина — то сильніше гойдається (поривами, хвилею по мапі) */
function windy<M extends THREE.Material>(mat: M, sway: number): M {
  const uSway = { value: sway };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uWind = U.uWind;
    sh.uniforms.uSway = uSway;
    sh.vertexShader =
      'uniform float uTime;\nuniform vec2 uWind;\nuniform float uSway;\n' +
      NOISE_GLSL +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
  vec2 wp = mvPosition.xz;
  float hh = max(mvPosition.y, 0.0);
  float gust = 0.55 + wNoise(wp * 0.05 - uWind * uTime * 0.18) * 0.9;
  float sw = (sin(uTime * 2.1 + wp.x * 0.45 + wp.y * 0.3) * 0.6 + sin(uTime * 3.7 + wp.y * 0.8) * 0.25 + 0.5) * gust;
  mvPosition.xz += normalize(uWind) * sw * hh * hh * uSway;
  mvPosition = modelViewMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  mat.customProgramCacheKey = () => 'windy';
  return mat;
}

/** Розмір решітки шуму в текстурі (шум повторюється кожні NOISE_N клітинок — на мапі цього не видно) */
const NOISE_N = 256;
/**
 * Той самий value noise, що wNoise, але вузли решітки — у текстурі, а згладжування (smoothstep) робить лінійна фільтрація:
 * одна вибірка замість чотирьох хешів із sin. Тіні хмар на землі коштували ~1.4 мс GPU на кадр.
 */
function noiseTexture(): THREE.DataTexture {
  const d = new Uint8Array(NOISE_N * NOISE_N);
  let seed = 7;
  for (let i = 0; i < d.length; i++) {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    d[i] = ((t ^ (t >>> 14)) >>> 0) >>> 24;
  }
  const tex = new THREE.DataTexture(d, NOISE_N, NOISE_N, THREE.RedFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Земля: тіні хмар, що пливуть, і (у лаві) ріки, що пульсують світлом */
function groundShader(mat: THREE.MeshLambertMaterial, uCloud: { value: number }, uLava: { value: number }): void {
  const uNoise = { value: noiseTexture() };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uWind = U.uWind;
    sh.uniforms.uCloud = uCloud;
    sh.uniforms.uLava = uLava;
    sh.uniforms.uNoise = uNoise;
    sh.vertexShader = 'varying vec2 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader =
      `varying vec2 vW;\nuniform float uTime;\nuniform vec2 uWind;\nuniform float uCloud;\nuniform float uLava;\nuniform sampler2D uNoise;
float tNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${NOISE_N.toFixed(1)}).r; }
` +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  vec2 drift = uWind * uTime * 0.6;
  float cn = tNoise((vW - drift) * 0.035) * 0.65 + tNoise((vW - drift * 1.3) * 0.08) * 0.35;
  diffuseColor.rgb *= 1.0 - smoothstep(0.5, 0.72, cn) * uCloud;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          // Світло рік — лише в лаві (uLava — uniform: гілка однакова для всіх пікселів і майже нічого не коштує)
          `#include <emissivemap_fragment>
#ifdef USE_COLOR
  if (uLava > 0.0) {
    float lv = smoothstep(0.35, 0.75, vColor.r - vColor.b) * uLava;
    float flow = 0.65 + 0.35 * sin(uTime * 2.2 + vW.x * 0.35 + vW.y * 0.2) + 0.25 * tNoise(vW * 0.4 + uTime * 0.5);
    totalEmissiveRadiance += vColor.rgb * lv * flow * 0.9;
  }
#endif`,
        );
  };
}

/** Метелик: два крильця (кожне — окремий інстанс, махають протилежно) */
function wing(side: number): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(0.16, 8).scale(1, 1.3, 1).translate(side * 0.15, 0.04, 0);
  g.rotateX(-Math.PI / 2);
  return g;
}

interface Bug {
  x: number;
  y: number;
  z: number;
  a: number;
  ph: number;
  sp: number;
  col: number;
}
interface Weed {
  x: number;
  z: number;
  y: number;
  vy: number;
  rot: number;
  s: number;
}

/** Один вид декору: усі екземпляри зберігаємо окремо, а в меш щокадру кладемо лише видимі */
interface Decor {
  mesh: THREE.InstancedMesh;
  n: number;
  /** Амплітуда похитування від поштовху; top — висота (для листя) */
  wob?: number;
  top?: number;
  mats: Float32Array;
  cols: Float32Array | null;
  /** Сфера кожного екземпляра для відсікання: x, y, z, радіус (з запасом на гойдання) */
  sph: Float32Array;
}

/** Детермінований генератор розкладки мапи (mulberry32) */
let mapSeed = 1;
function mapRnd(): number {
  mapSeed = (mapSeed + 0x6d2b79f5) | 0;
  let t = mapSeed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export class World {
  readonly root = new THREE.Group();
  private ground: THREE.Mesh;
  private sets: THREE.Group[] = [];
  private decor: Decor[][] = [];
  private noiseVals: Float32Array;
  private pulseMats: { mat: THREE.MeshBasicMaterial | THREE.MeshToonMaterial; basic: boolean }[][] = [];
  private uCloud = { value: 0.22 };
  private uLava = { value: 0 };
  /** Атмосфера: м'які частинки (сніг, пил, попіл, пух) і сяйво (жар, іскорки) */
  private soft: Particles;
  private glow: Particles;
  private bugs: Bug[] = [];
  private wingL: THREE.InstancedMesh;
  private wingR: THREE.InstancedMesh;
  private weeds: Weed[] = [];
  private weedMesh: THREE.InstancedMesh;
  private vents: { x: number; z: number }[] = [];
  private fire: THREE.Mesh;
  private obstacles: Obstacles[] = [];
  /** Що зараз хитається: ключ — id екземпляра */
  private wobbles = new Map<number, { di: number; i: number; t: number; ax: number; az: number; amp: number; orig: Float32Array }>();
  private mA = new THREE.Matrix4();
  private mB = new THREE.Matrix4();
  private axis = new THREE.Vector3();
  private skies: (THREE.Texture | undefined)[] = [];
  private acc = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private c = new THREE.Color();
  current = -1;

  constructor(cam: THREE.Quaternion) {
    // Мапа завжди та сама (дерева, камені, межа): розкладка з фіксованого зерна, а не Math.random
    mapSeed = 20261216;
    const size = CFG.bound * 2 + 120;
    // Густіша сітка — стежки (кольори вершин) з чіткішими краями
    const seg = 300;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    this.noiseVals = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      this.noiseVals[i * 2] = pathN(x, z);
      // Друга октава — для плям; за межами арени земля темніша
      const out = Math.max(Math.abs(x), Math.abs(z)) - CFG.bound;
      this.noiseVals[i * 2 + 1] = out > 0 ? -Math.min(1, out / 12) : noise(x * 0.09 + 50, z * 0.09 + 50);
      // Легкі пагорби за межею арени — горизонт не плаский
      if (out > 10) pos.setY(i, Math.min(6, (out - 10) * 0.3) * (0.5 + noise(x * 0.08, z * 0.08)));
    }
    geo.computeVertexNormals();
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
    const gm = new THREE.MeshLambertMaterial({ vertexColors: true, map: detailTexture() });
    groundShader(gm, this.uCloud, this.uLava);
    // Повна сітка — лише дані (кольори біому пишуться в неї); малюють плитки нижче
    this.ground = new THREE.Mesh(geo, gm);
    // Земля — плитками зі спільними буферами вершин (вигляд той самий до пікселя): камера бачить невеликий шматок мапи,
    // і невидимі плитки відкидає frustum culling. Цілою сіткою земля була ~180 тис. трикутників і половина часу GPU.
    const TILE = 30;
    const row = seg + 1;
    const all = geo.index!.array;
    const tpos = geo.attributes.position;
    for (let ty = 0; ty < seg; ty += TILE) {
      for (let tx = 0; tx < seg; tx += TILE) {
        const w = Math.min(TILE, seg - tx);
        const h = Math.min(TILE, seg - ty);
        const idx = new Uint32Array(w * h * 6);
        let o = 0;
        // PlaneGeometry: клітинка (ix, iy) — 6 індексів підряд
        for (let iy = ty; iy < ty + h; iy++) {
          const from = (iy * seg + tx) * 6;
          idx.set(all.subarray(from, from + w * 6), o);
          o += w * 6;
        }
        const tg = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(geo.attributes)) tg.setAttribute(k, a);
        tg.setIndex(new THREE.BufferAttribute(idx, 1));
        // Межі плитки — за її вершинами (computeBoundingSphere взяв би весь спільний буфер)
        const box = new THREE.Box3();
        const p = new THREE.Vector3();
        for (let iy = ty; iy <= ty + h; iy++) for (let ix = tx; ix <= tx + w; ix++) box.expandByPoint(p.fromBufferAttribute(tpos, iy * row + ix));
        tg.boundingBox = box;
        tg.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        const tile = new THREE.Mesh(tg, gm);
        // Земля — останньою з непрозорих: під декором і бійцями її пікселі відкине тест глибини, а не дорогий шейдер з хмарами
        tile.renderOrder = 1;
        this.root.add(tile);
      }
    }

    const m = this.m;
    const q = this.q;
    const v = this.v;
    const sc = this.sc;
    const up = new THREE.Vector3(0, 1, 0);
    const c = this.c;
    const B = CFG.bound;
    for (const bio of BIOMES) {
      const set = new THREE.Group();
      set.visible = false;
      const pulses: { mat: THREE.MeshBasicMaterial | THREE.MeshToonMaterial; basic: boolean }[] = [];
      const decor: Decor[] = [];
      const shades: number[] = [];
      const obs = new Obstacles();
      campSolids(obs);
      for (const d of bio.decor) {
        const di = decor.length;
        const mat = d.basic ? new THREE.MeshBasicMaterial({ vertexColors: true }) : toonMat();
        if (d.sway) windy(mat, d.sway);
        if (d.pulse) pulses.push({ mat, basic: !!d.basic });
        // Межа арени — щільне кільце великого декору
        // Позиції межі: ряд за рядом, з тремтінням, щоб не було видно сітки
        const edge: number[] = [];
        (d.border ?? []).forEach(([o, gap], row) => {
          const half = B + o;
          const per = Math.ceil((half * 2) / gap);
          for (let side = 0; side < 4; side++) {
            // Південний край (side 0) — між камерою й загоном: лише низький край, ліс далі, щоб не затуляв загін
            const low = side === 0 && o < 9.5;
            if (low && o > 1.3) continue;
            for (let j = 0; j <= per; j++) {
              const along = -half + j * gap + (mapRnd() - 0.5) * gap * 0.6;
              const off = half + (mapRnd() - 0.5) * Math.min(1.2, gap * 0.5);
              const x = side < 2 ? along : side === 2 ? off : -off;
              const z = side < 2 ? (side === 0 ? off : -off) : along;
              edge.push(x, z, low ? -1 : row);
            }
          }
        });
        const border = edge.length / 3;
        const n = d.count + border;
        const geo = d.geo();
        geo.computeBoundingSphere();
        geo.computeBoundingBox();
        const gs = geo.boundingSphere!;
        const reach = Math.hypot(gs.center.x, gs.center.z) + gs.radius;
        const top = Math.max(0, geo.boundingBox!.max.y);
        const mesh = new THREE.InstancedMesh(geo, mat, n);
        // Відсікаємо самі, поштучно (cull): вбудоване відсікання бачило б лише сферу на всю мапу
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        const sph = new Float32Array(n * 4);
        let cx = 0;
        let cz = 0;
        for (let i = 0; i < n; i++) {
          let x = 0;
          let z = 0;
          let ry = mapRnd() * Math.PI * 2;
          if (i < d.count) {
            // Не впритул до центру, де стартує загін; стежки вільні (на них нічого не росте), edge — лише вздовж краю стежки
            for (let tries = 0; tries < 60; tries++) {
              if (d.cluster && i % d.cluster !== 0 && tries < 20) {
                x = cx + (mapRnd() * 2 - 1) * 1.8;
                z = cz + (mapRnd() * 2 - 1) * 1.8;
              } else {
                x = (mapRnd() * 2 - 1) * (B - 0.5);
                z = (mapRnd() * 2 - 1) * (B - 0.5);
              }
              if (x * x + z * z < (d.far ? 196 : 42)) continue;
              // Між камерою меню й табором — вільно від великого декору, щоб нічого не затуляло загін
              if ((d.shade ?? 0) >= 0.8 && z > 0 && z < 26 && Math.abs(x) < 7 + z * 0.45) continue;
              const k = pathK(x, z);
              if (bio.path === undefined) break;
              if (d.edge ? k > 0.045 && k < 0.075 : k > 0.065) break;
            }
            if (d.cluster && i % d.cluster === 0) {
              cx = x;
              cz = z;
            }
            if (d.edge) {
              // Уздовж стежки: перпендикуляр до градієнта шуму
              const e = 0.3;
              const gx = pathN(x + e, z) - pathN(x - e, z);
              const gz = pathN(x, z + e) - pathN(x, z - e);
              ry = Math.atan2(gx, gz) + Math.PI / 2;
            }
          } else {
            const k = (i - d.count) * 3;
            x = edge[k];
            z = edge[k + 1];
          }
          // Дальні ряди межі — більші: стіна росте вглиб, а не обривається
          const er = i >= d.count ? edge[(i - d.count) * 3 + 2] : 0;
          const grow = i >= d.count ? (er < 0 ? 0.6 : 1.15 + er * 0.1) : 1;
          const s = (d.scale[0] + mapRnd() * (d.scale[1] - d.scale[0])) * grow;
          q.setFromAxisAngle(up, ry);
          m.compose(v.set(x, 0, z), q, sc.set(s, s, s));
          mesh.setMatrixAt(i, m);
          if (d.tint) mesh.setColorAt(i, c.set(d.tint[i % d.tint.length]));
          if (d.geo === ashVent) this.vents.push({ x, z });
          if (d.shade) shades.push(x, z, d.shade * s);
          // Колайдери лише всередині мапи (межа й так зупиняє)
          if (i < d.count && (d.solid || d.soft)) {
            const id = di * 100000 + i;
            const r = (d.solid ?? d.soft!) * s;
            const span = (d.span ?? 0) * s;
            if (span > r * 0.5) {
              // Ланцюжок кіл уздовж довгої осі
              const k = Math.ceil(span / r);
              const cx = Math.cos(ry);
              const sz = -Math.sin(ry);
              for (let j = -k; j <= k; j++) obs.add(x + cx * (j / k) * span, z + sz * (j / k) * span, r, id, !d.solid);
            } else obs.add(x, z, r, id, !d.solid);
          }
          // Вітер зсуває верхівку до 2 · sway · висота² (див. windy) — сфера з цим запасом
          sph[i * 4] = x;
          sph[i * 4 + 1] = gs.center.y * s;
          sph[i * 4 + 2] = z;
          sph[i * 4 + 3] = reach * s + 2 * (d.sway ?? 0) * (top * s) ** 2;
        }
        mesh.instanceColor?.setUsage(THREE.DynamicDrawUsage);
        decor.push({
          mesh,
          n,
          wob: d.wob ?? 0,
          top,
          mats: (mesh.instanceMatrix.array as Float32Array).slice(),
          cols: mesh.instanceColor ? (mesh.instanceColor.array as Float32Array).slice() : null,
          sph,
        });
        set.add(mesh);
      }
      if (shades.length) {
        const sh = shadowMesh(shades);
        decor.push(sh);
        set.add(sh.mesh);
      }
      this.obstacles.push(obs);
      this.decor.push(decor);
      this.pulseMats.push(pulses);
      this.sets.push(set);
      this.root.add(set);
    }

    // --- табір на старті: видно в меню й на початку кожного етапу
    this.root.add(new THREE.Mesh(camp(), toonMat()));
    this.root.add(campShadows());
    this.fire = new THREE.Mesh(campFire(), new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.fire.position.set(0, 0.1, -5);
    this.root.add(this.fire);

    // --- атмосфера
    this.soft = spritePool(700, false, cam);
    this.glow = spritePool(400, true, cam);
    this.glow.mesh.renderOrder = 4;
    this.root.add(this.soft.mesh, this.glow.mesh);
    const wm = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: 0x333333 });
    this.wingL = new THREE.InstancedMesh(wing(-1), wm, 40);
    this.wingR = new THREE.InstancedMesh(wing(1), wm, 40);
    for (const w of [this.wingL, this.wingR]) {
      w.frustumCulled = false;
      w.count = 0;
      w.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < 40; i++) w.setColorAt(i, c.set(0xffffff));
      this.root.add(w);
    }
    const BUG_COLS = [0xffd23f, 0xff7ab0, 0x7fd8ff, 0xffffff, 0xff9a3c, 0xb08cff];
    // Розкидані по мапі з самого початку (раніше всі стартували в центрі — хмара «конфеті» на загоні)
    for (let i = 0; i < 12; i++) this.bugs.push({ x: (Math.random() * 2 - 1) * 22, y: 1, z: (Math.random() * 2 - 1) * 22, a: Math.random() * 6.28, ph: Math.random() * 10, sp: 1.2 + Math.random(), col: BUG_COLS[i % BUG_COLS.length] });
    this.weedMesh = new THREE.InstancedMesh(
      merge([p(new THREE.IcosahedronGeometry(0.5, 1), 0xa8844a), p(new THREE.IcosahedronGeometry(0.38, 0).rotateY(0.5), 0x8a6a38)]),
      new THREE.MeshLambertMaterial({ vertexColors: true, wireframe: false, flatShading: true }),
      8,
    );
    this.weedMesh.frustumCulled = false;
    this.weedMesh.count = 0;
    this.root.add(this.weedMesh);
  }

  /** Перефарбувати землю й показати декор місцевості i */
  setBiome(i: number, scene: THREE.Scene, hemi: THREE.HemisphereLight): void {
    if (i === this.current) return;
    // Недохитані дерева старого біому — на місце
    for (const w of this.wobbles.values()) this.decor[this.current]?.[w.di]?.mats.set(w.orig, w.i * 16);
    this.wobbles.clear();
    this.current = i;
    const bio = BIOMES[i];
    this.sets.forEach((s, k) => (s.visible = k === i));
    const a = new THREE.Color(bio.ground[0]);
    const b = new THREE.Color(bio.ground[1]);
    const spot = new THREE.Color(bio.spot);
    const dark = new THREE.Color(bio.ground[1]).multiplyScalar(0.7);
    // Лава — лише вузькі світні плями
    const th = bio.glow ? 0.8 : 0.68;
    const path = bio.path === undefined ? null : new THREE.Color(bio.path);
    const c = new THREE.Color();
    const col = this.ground.geometry.attributes.color as THREE.BufferAttribute;
    const pos = this.ground.geometry.attributes.position as THREE.BufferAttribute;
    const floor = new THREE.Color(bio.ground[1]).multiplyScalar(bio.glow ? 0.5 : 0.62);
    const edgeOut = new Float32Array(col.count);
    for (let k = 0; k < col.count; k++) edgeOut[k] = Math.max(Math.abs(pos.getX(k)), Math.abs(pos.getZ(k))) - CFG.bound - 0.6;
    for (let k = 0; k < col.count; k++) {
      const n1 = this.noiseVals[k * 2];
      const n2 = this.noiseVals[k * 2 + 1];
      c.copy(a).lerp(b, n1);
      if (n2 < 0) c.lerp(dark, -n2);
      else if (n2 > th) c.lerp(spot, Math.min(1, (n2 - th) * (bio.glow ? 10 : 4)));
      // Стежки — уздовж ізолінії шуму: звивисті смуги через усю мапу
      if (path && n2 >= 0 && edgeOut[k] <= 0) c.lerp(path, Math.max(0, 1 - Math.abs(n1 - 0.5) / 0.035) * 0.85);
      // За межею — затінена підстилка лісу, а не та сама галявина
      if (edgeOut[k] > 0) c.lerp(floor, Math.min(1, edgeOut[k] / 5) * 0.55);
      col.setXYZ(k, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
    const mat = this.ground.material as THREE.MeshLambertMaterial;
    mat.emissive.set(bio.glow ? 0x140500 : 0x000000);
    this.uLava.value = bio.glow ? 1 : 0;
    this.uCloud.value = bio.amb === 'lava' ? 0.3 : bio.amb === 'snow' ? 0.14 : 0.22;
    U.uWind.value.set(bio.wind[0], bio.wind[1]);
    scene.background = this.sky(i);
    (scene.fog as THREE.Fog).color.set(bio.sky);
    hemi.color.set(bio.hemi[0]);
    hemi.groundColor.set(bio.hemi[1]);
    this.weeds.length = 0;
  }

  /** Перешкоди поточного біому (для Game) */
  get solids(): Obstacles | undefined {
    return this.obstacles[this.current];
  }

  /** Поштовх у перешкоду: дерево чи кущ хитається від того, хто вдарив (nx, nz — від перешкоди до нього) */
  bump(s: Solid, nx: number, nz: number, force = 1): void {
    if (s.id < 0) return;
    const w = this.wobbles.get(s.id);
    if (w && w.t < 0.35) return;
    const di = Math.floor(s.id / 100000);
    const i = s.id % 100000;
    const d = this.decor[this.current]?.[di];
    if (!d || !d.wob) return;
    // Хилиться від удару: вісь — перпендикуляр до напрямку поштовху
    const orig = w ? w.orig : d.mats.slice(i * 16, i * 16 + 16);
    this.wobbles.set(s.id, { di, i, t: 0, ax: -nz, az: nx, amp: d.wob * Math.min(1.6, force), orig });
    // Листя з крони / пил від куща
    const top = (d.top ?? 1) * Math.hypot(orig[0], orig[1], orig[2]);
    const leaf = BIOMES[this.current].amb === 'snow' ? 0xffffff : BIOMES[this.current].amb === 'desert' ? 0xd2b37a : 0x6fb256;
    for (let k = 0; k < 3; k++) {
      this.soft.emit(s.x + (Math.random() - 0.5) * 1.2, top * (0.6 + Math.random() * 0.4), s.z + (Math.random() - 0.5) * 1.2, -nx * 0.6 + (Math.random() - 0.5), 0.3, -nz * 0.6 + (Math.random() - 0.5), 1.4, 0.09, leaf, { drag: 0.6 });
    }
  }

  /** Згасаюче похитування: нахил навколо основи, поверх вихідної матриці */
  private updateWobbles(dt: number): void {
    const dec = this.decor[this.current];
    if (!dec) return;
    for (const [id, w] of this.wobbles) {
      w.t += dt;
      const d = dec[w.di];
      const a = w.amp * Math.sin(w.t * 13) * Math.exp(-w.t * 3.2);
      const o = w.orig;
      if (w.t > 1.6) {
        d.mats.set(o, w.i * 16);
        this.wobbles.delete(id);
        continue;
      }
      // M = T(p) · R · T(-p) · orig, p — основа екземпляра
      this.mA.makeRotationAxis(this.axis.set(w.ax, 0, w.az).normalize(), a);
      this.mB.fromArray(o);
      const px = o[12];
      const pz = o[14];
      this.mB.elements[12] = 0;
      this.mB.elements[14] = 0;
      this.mA.multiply(this.mB);
      this.mA.elements[12] += px;
      this.mA.elements[14] += pz;
      d.mats.set(this.mA.elements, w.i * 16);
    }
  }

  /** Небо-градієнт: угорі блакитне, до горизонту світлішає в колір туману */
  private sky(i: number): THREE.Texture {
    const have = this.skies[i];
    if (have) return have;
    const bio = BIOMES[i];
    const cv = document.createElement('canvas');
    cv.width = 4;
    cv.height = 256;
    const g = cv.getContext('2d')!;
    const top = `#${bio.skyTop.toString(16).padStart(6, '0')}`;
    const hor = `#${bio.sky.toString(16).padStart(6, '0')}`;
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, top);
    gr.addColorStop(0.55, hor);
    gr.addColorStop(1, hor);
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.skies[i] = tex;
    return tex;
  }

  /** Покласти в меші декору лише те, що в кадрі: камера бачить ~10% мапи, а вершин у декору — сотні тисяч */
  cull(fr: THREE.Frustum): void {
    const P = fr.planes;
    for (const d of this.decor[this.current] ?? []) {
      const { sph, mats, cols } = d;
      const dm = d.mesh.instanceMatrix.array as Float32Array;
      const dc = d.mesh.instanceColor?.array as Float32Array | undefined;
      let k = 0;
      next: for (let i = 0; i < d.n; i++) {
        const j = i * 4;
        const x = sph[j];
        const y = sph[j + 1];
        const z = sph[j + 2];
        const r = sph[j + 3];
        for (let q = 0; q < 6; q++) {
          const pl = P[q];
          if (pl.normal.x * x + pl.normal.y * y + pl.normal.z * z + pl.constant < -r) continue next;
        }
        const a = i * 16;
        const b = k * 16;
        for (let t = 0; t < 16; t++) dm[b + t] = mats[a + t];
        if (cols && dc) {
          dc[k * 3] = cols[i * 3];
          dc[k * 3 + 1] = cols[i * 3 + 1];
          dc[k * 3 + 2] = cols[i * 3 + 2];
        }
        k++;
      }
      d.mesh.count = k;
      upload(d.mesh.instanceMatrix, k);
      upload(d.mesh.instanceColor, k);
    }
  }

  /** Жива мапа: вітер, атмосфера біля камери (cx, cz — центр огляду, r — радіус) */
  update(dt: number, t: number, cx: number, cz: number, r: number): void {
    U.uTime.value = t;
    const bio = BIOMES[this.current];
    if (!bio) return;
    for (const pm of this.pulseMats[this.current]) {
      const k = 0.5 + 0.5 * Math.sin(t * 2.3);
      if (pm.basic) (pm.mat.color as THREE.Color).setScalar(0.85 + k * 0.35);
      else (pm.mat as THREE.MeshToonMaterial).emissive.setRGB(0.05 + k * 0.12, 0.12 + k * 0.2, 0.2 + k * 0.25);
    }
    if (dt > 0) this.updateWobbles(dt);
    // Вогнище тріпоче й іскрить
    const fl = 1 + Math.sin(t * 17) * 0.1 + Math.sin(t * 29) * 0.06;
    this.fire.scale.set(1, fl, 1);
    if (dt > 0 && Math.hypot(cx, cz + 5) < r + 6) {
      if (Math.random() < 0.35) this.glow.emit((Math.random() - 0.5) * 0.4, 0.6, -5 + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.3, 1.4 + Math.random(), (Math.random() - 0.5) * 0.3, 0.9, 0.07, Math.random() < 0.5 ? 0xffb02a : 0xffe27a);
      if (Math.random() < 0.15) this.soft.emit(0, 1.1, -5, 0.2, 0.8, 0.1, 2.2, 0.25, 0xd8d0c8, { grow: 2 });
    }
    const [wx, wz] = bio.wind;
    const rnd = (s: number) => (Math.random() * 2 - 1) * s;
    this.acc += dt;
    const S = this.soft;
    const G = this.glow;
    if (dt > 0) {
      // Скільки частинок за кадр — за часом, а не за fps
      let n = Math.floor(this.acc * 60);
      this.acc -= n / 60;
      n = Math.min(n, 4);
      for (let k = 0; k < n; k++) {
        const x = cx + rnd(r);
        const z = cz + rnd(r);
        switch (bio.amb) {
          case 'meadow':
            // Пух кульбаб і пилок у повітрі
            if (Math.random() < 0.35) S.emit(x, 0.5 + Math.random() * 2.5, z, wx * 0.5, 0.15, wz * 0.5, 5, 0.06, 0xffffff);
            if (Math.random() < 0.12) G.emit(x, 0.3 + Math.random(), z, rnd(0.2), 0.3, rnd(0.2), 2.5, 0.08, 0xfff27a);
            break;
          case 'desert':
            // Пісок, що несе вітер, низько над землею: дрібний і в колір ґрунту, щоб не здавався білими плямами
            if (Math.random() < 0.15) S.emit(x - wx * 3, 0.1 + Math.random() * 0.3, z - wz * 3, wx * 2.5, 0.1, wz * 2.5, 1.2, 0.08 + Math.random() * 0.08, 0xd2b37a, { grow: 0.6 });
            break;
          case 'snow':
            for (let j = 0; j < 2; j++) S.emit(cx + rnd(r), 7 + Math.random() * 3, cz + rnd(r), wx * 0.6 + rnd(0.3), -1.6 - Math.random(), wz * 0.6 + rnd(0.3), 5.5, 0.07 + Math.random() * 0.06, 0xffffff);
            break;
          case 'lava':
            // Жар піднімається, попіл падає
            G.emit(x, 0.1, z, rnd(0.4) + wx * 0.3, 1.2 + Math.random() * 1.5, rnd(0.4), 2.2, 0.06 + Math.random() * 0.05, Math.random() < 0.5 ? 0xff8a2a : 0xffd23f, { drag: 0.3 });
            if (Math.random() < 0.6) S.emit(cx + rnd(r), 6 + Math.random() * 2, cz + rnd(r), wx * 0.4, -0.8, wz * 0.4, 6, 0.06, 0x5a5050);
            break;
        }
      }
      // Вулканчики димлять і плюються іскрами
      if (bio.amb === 'lava') {
        for (const vt of this.vents) {
          if (Math.abs(vt.x - cx) > r || Math.abs(vt.z - cz) > r) continue;
          if (Math.random() < dt * 4) S.emit(vt.x, 0.7, vt.z, wx * 0.3, 1.3, wz * 0.3, 2.4, 0.35, 0x3a3034, { grow: 2.5, drag: 0.4 });
          if (Math.random() < dt * 6) G.emit(vt.x, 0.6, vt.z, rnd(1.2), 3 + Math.random() * 2, rnd(1.2), 0.9, 0.08, 0xffa020, { grav: 6 });
        }
      }
    }
    S.update(dt);
    G.update(dt);

    // --- метелики на галявині: пурхають, кружляють біля огляду
    const bugsOn = bio.amb === 'meadow';
    let nb = 0;
    if (bugsOn) {
      for (const b of this.bugs) {
        if (Math.abs(b.x - cx) > r * 1.1 || Math.abs(b.z - cz) > r * 1.1) {
          b.x = cx + rnd(r);
          b.z = cz + rnd(r);
        }
        b.ph += dt;
        b.a += Math.sin(b.ph * 0.9 + b.sp * 3) * dt * 2;
        b.x += Math.sin(b.a) * b.sp * dt;
        b.z += Math.cos(b.a) * b.sp * dt;
        b.y = 0.9 + Math.sin(b.ph * 1.7) * 0.35 + Math.sin(b.ph * 0.5) * 0.3;
        const flap = Math.sin(b.ph * 22) * 1.1;
        for (const [mesh, s] of [
          [this.wingL, -1],
          [this.wingR, 1],
        ] as const) {
          this.e.set(0, b.a, s * flap, 'YXZ');
          this.q.setFromEuler(this.e);
          this.m.compose(this.v.set(b.x, b.y, b.z), this.q, this.sc.set(1, 1, 1));
          mesh.setMatrixAt(nb, this.m);
          mesh.setColorAt(nb, this.c.set(b.col));
        }
        nb++;
      }
    }
    for (const w of [this.wingL, this.wingR]) {
      w.count = nb;
      w.instanceMatrix.needsUpdate = true;
      if (w.instanceColor) w.instanceColor.needsUpdate = true;
    }

    // --- перекотиполе в пустелі: котиться за вітром і підскакує
    let nw = 0;
    if (bio.amb === 'desert') {
      if (this.weeds.length < 6 && Math.random() < dt * 0.8) {
        const side = Math.hypot(wx, wz) || 1;
        this.weeds.push({ x: cx - (wx / side) * r + rnd(r * 0.4) * (wz / side), z: cz - (wz / side) * r + rnd(r * 0.4) * (wx / side), y: 0, vy: 0, rot: 0, s: 0.7 + Math.random() * 0.6 });
      }
      this.weeds = this.weeds.filter((w) => Math.abs(w.x - cx) < r * 1.4 && Math.abs(w.z - cz) < r * 1.4);
      for (const w of this.weeds) {
        w.x += wx * 1.6 * dt;
        w.z += wz * 1.6 * dt;
        w.vy -= 18 * dt;
        w.y += w.vy * dt;
        if (w.y < 0) {
          w.y = 0;
          w.vy = 2 + Math.random() * 3;
        }
        w.rot += dt * 4;
        this.e.set(w.rot, Math.atan2(wx, wz), 0, 'YXZ');
        this.q.setFromEuler(this.e);
        this.m.compose(this.v.set(w.x, w.y + 0.45 * w.s, w.z), this.q, this.sc.set(w.s, w.s, w.s));
        this.weedMesh.setMatrixAt(nw++, this.m);
      }
    }
    this.weedMesh.count = nw;
    this.weedMesh.instanceMatrix.needsUpdate = true;
  }
}

/** Плями на землі: слиз, кислота, кіптява від вибухів. Поступово зникають. */
export class Decals {
  readonly mesh: THREE.InstancedMesh;
  private alpha: THREE.InstancedBufferAttribute;
  private items: { x: number; z: number; r: number; rot: number; color: number; t: number; life: number; a: number }[] = [];
  private head = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private up = new THREE.Vector3(0, 1, 0);
  private readonly max = 220;

  constructor() {
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.alpha = alphaAttr(geo, this.max);
    this.mesh = new THREE.InstancedMesh(
      geo,
      fadeable(new THREE.MeshBasicMaterial({ map: splatTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })),
      this.max,
    );
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = -1;
    for (let i = 0; i < this.max; i++) this.mesh.setColorAt(i, this.c.set(0xffffff));
  }

  /** a — непрозорість: слиз яскравий, кіптява й земля — напівпрозорі */
  add(x: number, z: number, r: number, color: number, life = 8, a = 0.8): void {
    const it = { x, z, r, rot: Math.random() * 6.28, color, t: 0, life, a };
    if (this.items.length < this.max) this.items.push(it);
    else {
      this.items[this.head] = it;
      this.head = (this.head + 1) % this.max;
    }
  }

  clear(): void {
    this.items.length = 0;
    this.head = 0;
  }

  update(dt: number): void {
    const a = this.alpha.array as Float32Array;
    let n = 0;
    for (const d of this.items) {
      d.t += dt;
      const k = d.t / d.life;
      if (k >= 1) continue;
      // Вискакує (розтікається), потім тихо тане
      const grow = Math.min(1, d.t * 8);
      const sc = d.r * (0.5 + 0.5 * grow);
      this.q.setFromAxisAngle(this.up, d.rot);
      this.m.compose(this.v.set(d.x, 0.035, d.z), this.q, this.s.set(sc, 1, sc));
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, this.c.set(d.color));
      a[n] = (k > 0.7 ? (1 - k) / 0.3 : 1) * d.a;
      n++;
    }
    if (this.items.length > 0 && n === 0) this.clear();
    // Відмерлі лишаються в масиві, поки їх не витіснять — порядок не важливий
    this.mesh.count = n;
    upload(this.mesh.instanceMatrix, n);
    upload(this.mesh.instanceColor, n);
    upload(this.alpha, n);
  }
}

/** Клякса: велика пляма й бризки навколо */
function splatTexture(): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#fff';
  const blob = (x: number, y: number, r: number) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (let i = 0; i < 9; i++) {
    const a = Math.random() * 6.28;
    const d = Math.random() * 18;
    blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 18 + Math.random() * 14);
  }
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * 6.28;
    const d = 38 + Math.random() * 20;
    blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + Math.random() * 5);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Сіра деталізація землі: множиться на колір вершин */
function detailTexture(): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#f0f0f0';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = Math.random() < 0.6 ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.5)';
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(60, 60);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
