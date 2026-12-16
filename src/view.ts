import * as THREE from 'three';
import { BOSS_ORDER, BOSSES, CFG, fmt, GUN_IDS, RANK_COLORS, type BossId, type EKind, type GunId, type UpgId } from './config';
import { AnimMesh, Tint } from './anim';
import { Base, BASE_AT, type BaseLevels } from './base';
import { bakeChar, bakeSoldier, BOSS_MODEL, FOE_MODEL, loadGun, type CharDef } from './chars';
import { deathStyle, foeColor, type Enemy, type Game, type Hazard, type Num, type Vfx, type Warning } from './game';
import { blade, chest, chevron, coin, crate, heart, merge, nest, rocket, weapon } from './models';
import { alphaAttr, fadeable, Particles, softTexture, spritePool, upload } from './particles';
import { Decals, World } from './world';

/** Загиблий боєць: грає анімацію смерті й осідає в землю */
interface Corpse {
  x: number;
  z: number;
  face: number;
  t: number;
}
const CORPSE_T = 1.6;

const WHITE = new THREE.Color(0xffffff);
const RED = new THREE.Color(0xff3b3b);
const ICE = new THREE.Color(0x9fe6ff);
const GOLD = new THREE.Color(0xffd23f);
const BAR_OK = new THREE.Color(0x5fe04a);
const BAR_LOW = new THREE.Color(0xffb020);
const BAR_FOE = new THREE.Color(0xff3b3b);
const BAR_BOSS = new THREE.Color(0xff2a6a);
const BAR_ELITE = new THREE.Color(0xffc21a);
/** mini малюється тим самим мешем, що й splitter */
const MESH_KINDS: EKind[] = ['grunt', 'runner', 'splitter', 'brute', 'spitter', 'bomber', 'charger', 'turtle'];
const meshKind = (k: EKind): EKind => (k === 'mini' ? 'splitter' : k);
/** Скільки босів одночасно може бути на екрані (з поділом) */
const MAX_BOSSES = 6;
/** Темний контур ворогів і босів (anim.ts) — силует читається на будь-якій землі */
const FOE_RIM = 0.45;
const RAINBOW = [0xff5a7a, 0xffd23f, 0x7cff6b, 0x4fd8ff, 0xb08cff];
const N_PICK = 4;

/** Картинки пушок для магазину: модель збоку, на прозорому тлі. Пізніші пушки більші — так і лишається на іконці. */
export function gunIcons(size = 160): Record<GunId, string> {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 3));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-4, 6, 3);
  scene.add(sun);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  const out = {} as Record<GunId, string>;
  const box = new THREE.Box3();
  const ctr = new THREE.Vector3();
  const dim = new THREE.Vector3();
  for (const id of GUN_IDS) {
    const geo = merge(weapon(id, true));
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x3a3a3a }));
    box.setFromBufferAttribute(geo.attributes.position as THREE.BufferAttribute);
    box.getCenter(ctr);
    box.getSize(dim);
    // Однаковий масштаб для всіх (мінімум 0.5), щоб пістолет був меншим, а плазма — величезною
    const half = Math.max(0.5, dim.z, dim.y) * 0.6;
    cam.left = cam.bottom = -half;
    cam.right = cam.top = half;
    cam.updateProjectionMatrix();
    // Збоку й трохи згори: ствол — праворуч
    cam.position.set(ctr.x - 6, ctr.y + 2.2, ctr.z + 0.8);
    cam.lookAt(ctr);
    scene.add(mesh);
    r.render(scene, cam);
    out[id] = r.domElement.toDataURL('image/png');
    scene.remove(mesh);
    geo.dispose();
    (mesh.material as THREE.Material).dispose();
  }
  r.dispose();
  r.forceContextLoss();
  return out;
}

/** Як виглядає постріл кожної пушки: трасер (довжина, товщина), сяйво, колір гільз (0 — без), спалах, дим */
interface ShotLook {
  len: number;
  w: number;
  halo: number;
  shell: number;
  flash: number;
  smoke: number;
}
const SHOT: Record<GunId, ShotLook> = {
  pistol: { len: 1.5, w: 0.07, halo: 0.16, shell: 0xd8a840, flash: 0.3, smoke: 0.25 },
  smg: { len: 1.8, w: 0.065, halo: 0.15, shell: 0xd8a840, flash: 0.28, smoke: 0.2 },
  rifle: { len: 2.6, w: 0.08, halo: 0.2, shell: 0xd8a840, flash: 0.4, smoke: 0.45 },
  shotgun: { len: 1.1, w: 0.06, halo: 0.12, shell: 0xd83a2a, flash: 0.75, smoke: 0.9 },
  flamer: { len: 0, w: 0, halo: 0, shell: 0, flash: 0, smoke: 0 },
  bazooka: { len: 0, w: 0, halo: 0.7, shell: 0, flash: 0.7, smoke: 1 },
  minigun: { len: 3, w: 0.075, halo: 0.2, shell: 0xffc84a, flash: 0.42, smoke: 0.3 },
  rail: { len: 2.8, w: 0.15, halo: 0.8, shell: 0, flash: 0.7, smoke: 0.3 },
  tesla: { len: 0, w: 0, halo: 0, shell: 0, flash: 0.5, smoke: 0 },
  plasma: { len: 0, w: 0, halo: 1.2, shell: 0, flash: 0.7, smoke: 0 },
};
const WARN_COL: Record<Warning['kind'], number> = { slam: 0xff2a2a, drop: 0xff2a2a, rock: 0xff6a2a, bomb: 0xff7a1a, acid: 0x7fe03a, meteor: 0xff4a1a, lane: 0xff2a2a };
const LOB_COL: Partial<Record<Warning['kind'], number>> = { rock: 0x8a6a4a, bomb: 0x2b2b33, acid: 0x9cff3a, meteor: 0xff6a2a };
const HAZ_COL: Record<Hazard['kind'], number> = { acid: 0x8cf03a, slime: 0x5ac8ff, fire: 0xff7a1a };
const STEEL = new THREE.Color(0xa8b8c8);
/** Колір розпеченої кулі — до нього тягнеться колір вогню з прокачки */
const WARM = new THREE.Color(0xffc060);
const ACID = new THREE.Color(0x9cff3a);
const CHAR = new THREE.Color(0x2a1c18);
const HORN_C = 0xf4e7c8;
const easeBack = (k: number) => 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2);

/** Трасер: веретено від голови (z=0) до хвоста (z=-1), яскравість згасає до хвоста */
function tracerGeo(): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(0.5, 1, 6, 4, true).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = Math.pow(1 + pos.getZ(i), 2.2);
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const tracerMat = () =>
  new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

/** Рендер: усі бійці/вороги/кулі — InstancedMesh, щоб сотні юнітів коштували кілька draw call. */
export class View {
  readonly renderer: THREE.WebGLRenderer;
  /** Меню: камера повільно кружляє навколо загону */
  menu = true;
  /** 1 — кадр меню, 0 — кадр бою; між ними — проліт камери */
  private menuT = 1;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.5, 300);
  private hemi = new THREE.HemisphereLight(0xeaf6ff, 0x4a6a35, 1.4);
  private world: World;
  private decals = new Decals();
  private camH = 18;
  private t = 0;
  /** Боєць (анімований) і зброя в руці — по мешу на гармату */
  private squad!: AnimMesh;
  private guns = {} as Record<GunId, THREE.InstancedMesh>;
  private nGun = {} as Record<GunId, number>;
  private corpses: Corpse[] = [];
  /** 0..1: наскільки загін іде (плавно, щоб кроки не обривалися) */
  private walk = 0;
  private foes = {} as Record<EKind, AnimMesh>;
  /** Боси — своя модель кожному; вантажаться на світ уперед */
  private bossMesh = new Map<BossId, AnimMesh>();
  private bossLoading = new Set<BossId>();
  private tint = new Tint();
  /** База в меню (апгрейди — видимі будівлі) і наїзд камери на щойно прокачану */
  private base: Base | null = null;
  private focusId: UpgId | null = null;
  private focusT = 0;
  /** Колір форми з налаштувань (-1 — за званням) */
  teamColor = -1;
  private shots: THREE.InstancedMesh;
  private streaks: THREE.InstancedMesh;
  private cores: THREE.InstancedMesh;
  private halos: THREE.InstancedMesh;
  private rockets: THREE.InstancedMesh;
  private globs: THREE.InstancedMesh;
  private coinMesh: THREE.InstancedMesh;
  private heartMesh: THREE.InstancedMesh;
  private fxMesh: THREE.InstancedMesh;
  private shadows: THREE.InstancedMesh;
  private bladeMesh: THREE.InstancedMesh;
  private beams: THREE.InstancedMesh;
  private eliteRings: THREE.InstancedMesh;
  /** Бонусні цілі: гнізда й точка (кільце + заливка, що росте) */
  private nests: THREE.InstancedMesh;
  private zoneRing: THREE.Mesh;
  private zoneFill: THREE.Mesh;
  private warnFill: THREE.InstancedMesh;
  private warnEdge: THREE.InstancedMesh;
  private warnAlpha: THREE.InstancedBufferAttribute;
  private laneMesh: THREE.InstancedMesh;
  private laneAlpha: THREE.InstancedBufferAttribute;
  private lobMesh: THREE.InstancedMesh;
  private hazMesh: THREE.InstancedMesh;
  private hazAlpha: THREE.InstancedBufferAttribute;
  private arrows: THREE.InstancedMesh;
  private bossRings: THREE.InstancedMesh;
  private m2 = new THREE.Matrix4();
  private biomeNow = 0;
  private bubble: THREE.Mesh;
  /** Уламки (падають і відскакують), краплі слизу, сяйво (м'які плями), спалахи (additive), дим, кільця-хвилі */
  private debris: Particles;
  private drops: Particles;
  private glow: Particles;
  private add: Particles;
  private smoke: Particles;
  private rings: Particles;
  /** Промені рейкотрона, що гаснуть */
  private lines: { x1: number; z1: number; x2: number; z2: number; t: number; dur: number; color: number; w: number }[] = [];
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private pickObjs: THREE.Group[] = [];
  /** Смужки здоров'я над головами: підкладка й заливка (повернуті до камери) */
  private barBg: THREE.InstancedMesh;
  private barFill: THREE.InstancedMesh;
  private nBar = 0;
  private right = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private pv = new THREE.Matrix4();
  private frustum = new THREE.Frustum();
  private c = new THREE.Color();
  private c2 = new THREE.Color();
  private c3 = new THREE.Color();
  private look = new THREE.Vector3();
  private nShadow = 0;
  private nums: FloatNums;
  private flies: CoinFly;

  constructor(root: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    root.appendChild(this.renderer.domElement);
    this.nums = new FloatNums(root);
    this.flies = new CoinFly(root);
    this.world = new World(this.camera.quaternion);

    this.scene.background = new THREE.Color(0x9fd08a);
    this.scene.fog = new THREE.Fog(0x9fd08a, 30, 80);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff4e0, 1.9);
    sun.position.set(10, 20, 8);
    this.scene.add(sun);
    this.scene.add(this.world.root);
    this.scene.add(this.decals.mesh);
    this.world.setBiome(0, this.scene, this.hemi);

    // Тіні-кружечки під усіма персонажами
    this.shadows = this.instanced(
      new THREE.CircleGeometry(0.5, 16).rotateX(-Math.PI / 2).translate(0, 0.02, 0),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }),
      CFG.limits.units + CFG.limits.enemies,
      false,
    );


    const NB = CFG.limits.bullets;
    this.shots = this.instanced(new THREE.SphereGeometry(0.13, 8, 6).translate(0, 0.7, 0), new THREE.MeshBasicMaterial(), NB, true);
    // Трасер: голова кулі в (0,0,0), хвіст тягнеться назад
    this.streaks = this.instanced(tracerGeo(), tracerMat(), NB, true);
    this.cores = this.instanced(tracerGeo(), tracerMat(), NB, false);
    this.streaks.renderOrder = this.cores.renderOrder = 6;
    this.halos = this.instanced(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({ map: softTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      NB,
      true,
    );
    this.halos.renderOrder = 6;
    this.rockets = this.instanced(rocket().translate(0, 0.75, 0), new THREE.MeshLambertMaterial({ vertexColors: true }), NB, false);
    this.globs = this.instanced(
      new THREE.IcosahedronGeometry(0.2, 1).translate(0, 0.5, 0),
      new THREE.MeshBasicMaterial({ color: 0x9cff3a }),
      CFG.limits.eBullets,
      false,
    );
    this.coinMesh = this.instanced(coin(), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x444444 }), CFG.limits.coins, true);
    this.heartMesh = this.instanced(heart(), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x440010 }), CFG.limits.hearts, false);
    this.fxMesh = this.instanced(
      new THREE.IcosahedronGeometry(1, 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }),
      CFG.limits.fx,
      true,
    );
    this.bladeMesh = this.instanced(blade().translate(0, 0.6, 0), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x224455 }), 8, false);
    this.beams = this.instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 600, true);
    this.eliteRings = this.instanced(
      new THREE.RingGeometry(0.7, 1, 32).rotateX(-Math.PI / 2).translate(0, 0.05, 0),
      new THREE.MeshBasicMaterial({ color: 0xffc21a, transparent: true, opacity: 0.85, depthWrite: false }),
      64,
      false,
    );
    this.nests = this.instanced(nest(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x220a22 }), 8, true);
    this.zoneRing = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x7fe8ff, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.zoneFill = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x7fe8ff, transparent: true, opacity: 0.35, depthWrite: false }),
    );
    this.zoneRing.renderOrder = this.zoneFill.renderOrder = 1;
    this.zoneRing.visible = this.zoneFill.visible = false;
    this.scene.add(this.zoneRing, this.zoneFill);
    // Кола попередження: заливка росте до краю — тоді удар; колір — від виду удару
    const NW = CFG.limits.warnings;
    const wf = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2).translate(0, 0.04, 0);
    this.warnAlpha = alphaAttr(wf, NW);
    this.warnFill = this.instanced(wf, fadeable(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })), NW, true);
    this.warnEdge = this.instanced(
      new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2).translate(0, 0.05, 0),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false }),
      NW,
      true,
    );
    // Смуга ривка: тягнеться від боса вперед (+z)
    const lg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.045, 0.5);
    this.laneAlpha = alphaAttr(lg, NW * 2);
    this.laneMesh = this.instanced(lg, fadeable(new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, depthWrite: false })), NW * 2, false);
    this.lobMesh = this.instanced(new THREE.IcosahedronGeometry(0.42, 0), new THREE.MeshLambertMaterial({ flatShading: true }), NW, true);
    const hg = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2).translate(0, 0.03, 0);
    this.hazAlpha = alphaAttr(hg, 48);
    this.hazMesh = this.instanced(hg, fadeable(new THREE.MeshBasicMaterial({ map: softTexture(), transparent: true, depthWrite: false })), 48, true);
    this.arrows = this.instanced(
      chevron().translate(0, 0.08, 0),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
      4 + NW * 6,
      true,
    );

    this.bossRings = this.instanced(
      new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2).translate(0, 0.04, 0),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.7, depthWrite: false }),
      MAX_BOSSES,
      true,
    );
    this.bubble = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 14),
      new THREE.MeshBasicMaterial({ color: 0x5fb0ff, transparent: true, opacity: 0.2, depthWrite: false }),
    );
    this.scene.add(this.bubble);

    const cq = this.camera.quaternion;
    this.debris = new Particles(new THREE.BoxGeometry(1, 1, 1), fadeable(new THREE.MeshLambertMaterial({ transparent: true })), 1000, { ground: true });
    this.drops = new Particles(new THREE.IcosahedronGeometry(1, 1), fadeable(new THREE.MeshLambertMaterial({ transparent: true, emissive: 0x222222 })), 500, {
      ground: true,
    });
    this.glow = spritePool(1800, false, cq);
    this.add = spritePool(1200, true, cq);
    this.smoke = spritePool(600, false, cq);
    this.rings = new Particles(
      new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2),
      fadeable(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })),
      80,
      { flat: true },
    );
    this.smoke.mesh.renderOrder = 4;
    this.glow.mesh.renderOrder = 5;
    this.add.mesh.renderOrder = 6;
    this.scene.add(this.debris.mesh, this.drops.mesh, this.smoke.mesh, this.glow.mesh, this.add.mesh, this.rings.mesh);

    // Ящики й скрині: сама річ, стовп світла, кільце
    const crateGeo = crate();
    const chestGeo = chest();
    for (let i = 0; i < N_PICK; i++) {
      const g = new THREE.Group();
      const item = new THREE.Mesh(crateGeo, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x332200 }));
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.6, 9, 16, 1, true).translate(0, 4.5, 0),
        new THREE.MeshBasicMaterial({ color: 0xfff1a0, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }),
      );
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.75, 1, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.8, depthWrite: false }),
      );
      halo.position.y = 0.04;
      g.add(item, beam, halo);
      g.userData = { crateGeo, chestGeo };
      g.visible = false;
      this.scene.add(g);
      this.pickObjs.push(g);
    }
    const plane = new THREE.PlaneGeometry(1, 1);
    const barMat = (opacity: number) =>
      // Обидві прозорі — інакше renderOrder не діє і підкладка ляже поверх заливки
      new THREE.MeshBasicMaterial({ transparent: true, opacity, depthTest: false, depthWrite: false });
    const nb = CFG.limits.units + CFG.limits.enemies;
    this.barBg = this.instanced(plane, barMat(0.75), nb, false);
    (this.barBg.material as THREE.MeshBasicMaterial).color.set(0x1b2440);
    this.barFill = this.instanced(plane, barMat(1), nb, true);
    this.barBg.renderOrder = 20;
    this.barFill.renderOrder = 21;

    this.resize();
    addEventListener('resize', () => this.resize());
  }

  /** Завантажити й запекти моделі: боєць, зброя, рядові вороги (боси — prepareBosses) */
  async load(): Promise<void> {
    const [sb, foes] = await Promise.all([bakeSoldier(), Promise.all(MESH_KINDS.map((k) => bakeChar(FOE_MODEL[k as keyof typeof FOE_MODEL])))]);
    this.squad = new AnimMesh(sb, CFG.limits.units + 32);
    this.scene.add(this.squad.mesh);
    MESH_KINDS.forEach((k, i) => {
      this.foes[k] = new AnimMesh(foes[i], CFG.limits.enemies, { rim: FOE_RIM });
      this.scene.add(this.foes[k].mesh);
    });
    this.foes.mini = this.foes.splitter;
    const guns = await Promise.all(GUN_IDS.map((id) => loadGun(id)));
    GUN_IDS.forEach((id, i) => {
      const g = guns[i];
      this.guns[id] = this.instanced(g.geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: g.glow }), CFG.limits.units + 32, false);
      this.nGun[id] = 0;
    });
    this.base = new Base((id) => this.guns[id].geometry);
    this.scene.add(this.base.root);
  }

  /** Якість: низька — рендер у рідній роздільності CSS-пікселів (без retina), менше роботи для слабких телефонів */
  setQuality(q: 'high' | 'low'): void {
    this.renderer.setPixelRatio(q === 'low' ? Math.min(1, devicePixelRatio) : Math.min(devicePixelRatio, 2));
    this.resize();
  }

  /** Оновити базу; повертає будівлю, яка помітно змінилась (для наїзду камери) */
  setBase(lv: BaseLevels): UpgId | null {
    return this.base?.set(lv) ?? null;
  }

  /** Наїзд камери на будівлю бази (після покупки), ~1.6 с */
  focus(id: UpgId): void {
    this.focusId = id;
    this.focusT = 1.6;
  }

  /** Підвантажити босів світу етапу (і наступного), щоб на арені вони вже були готові */
  prepareBosses(stage: number): Promise<void> {
    const w = Math.floor((stage - 1) / CFG.wavesPerWorld);
    const ids = new Set<BossId>();
    for (let s = w * CFG.wavesPerWorld; s < (w + 1) * CFG.wavesPerWorld + 1; s++) ids.add(BOSS_ORDER[s % BOSS_ORDER.length]);
    const jobs: Promise<void>[] = [];
    for (const id of ids) {
      if (this.bossMesh.has(id) || this.bossLoading.has(id)) continue;
      this.bossLoading.add(id);
      jobs.push(
        bakeChar(BOSS_MODEL[id]).then((b) => {
          const am = new AnimMesh(b, MAX_BOSSES, { rim: FOE_RIM });
          this.scene.add(am.mesh);
          this.bossMesh.set(id, am);
          this.bossLoading.delete(id);
        }),
      );
    }
    return Promise.all(jobs).then(() => undefined);
  }

  /** Модель ворога: свій бос або тип; висота польоту */
  private foeMesh(e: Enemy): { am: AnimMesh; d: CharDef } {
    if (e.bossId) {
      const am = this.bossMesh.get(e.bossId);
      if (am) return { am, d: BOSS_MODEL[e.bossId] };
    }
    const k = meshKind(e.kind) as keyof typeof FOE_MODEL;
    return { am: this.foes[k], d: FOE_MODEL[k] };
  }

  /** Поставити анімований інстанс: позиція, поворот (face) і нахил, масштаб, кліп і час; плюс тінь (менша, коли високо) */
  private placeA(
    am: AnimMesh,
    x: number,
    y: number,
    z: number,
    face: number,
    tilt: number,
    sx: number,
    sy: number,
    clip: string,
    time: number,
    lean = 0,
    shadow = 1,
    team?: THREE.Color,
  ): number {
    this.e.set(lean, face, tilt, 'YXZ');
    this.q.setFromEuler(this.e);
    this.m.compose(this.p.set(x, y, z), this.q, this.s.set(sx, sy, sx));
    const i = am.put(this.m, clip, time, this.tint.c, this.tint.a, team);
    const sh = Math.abs(sx) * shadow;
    this.m2.makeScale(sh, 1, sh).setPosition(x, 0, z);
    this.shadows.setMatrixAt(this.nShadow++, this.m2);
    return i;
  }

  /** Зброя в руці бійця, якого щойно поставили (this.m — його матриця) */
  private placeGun(gun: GunId): void {
    const s = this.squad.socketAt();
    if (!s) return;
    const mesh = this.guns[gun];
    const n = this.nGun[gun];
    if (n >= mesh.instanceMatrix.count) return;
    this.m2.multiplyMatrices(this.m, s);
    mesh.setMatrixAt(n, this.m2);
    this.nGun[gun] = n + 1;
  }

  /** Смужка здоров'я над (x, y, z) шириною w; frac — заповнення */
  private bar(x: number, y: number, z: number, w: number, frac: number, color: THREE.Color): void {
    const h = 0.2 + w * 0.03;
    this.m.compose(this.p.set(x, y, z), this.camera.quaternion, this.s.set(w + 0.08, h + 0.08, 1));
    this.barBg.setMatrixAt(this.nBar, this.m);
    const fw = Math.max(0.001, w * frac);
    // Заливка притиснута до лівого краю
    this.p.set(x, y, z).addScaledVector(this.right, (fw - w) / 2);
    this.m.compose(this.p, this.camera.quaternion, this.s.set(fw, h, 1));
    this.barFill.setMatrixAt(this.nBar, this.m);
    this.barFill.setColorAt(this.nBar, color);
    this.nBar++;
  }

  private instanced(geo: THREE.BufferGeometry, mat: THREE.Material, n: number, colored: boolean): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.frustumCulled = false;
    mesh.count = 0;
    if (colored) for (let i = 0; i < n; i++) mesh.setColorAt(i, WHITE);
    this.scene.add(mesh);
    return mesh;
  }

  resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  sync(g: Game, dt: number): void {
    // Центр загону (окремого ватажка немає)
    const L = g.leader;
    this.t += dt;
    const t = this.t;
    this.world.setBiome(g.biome, this.scene, this.hemi);
    // Перешкоди мапи — у гру; поштовхи з гри — хитання дерев і кущів
    g.obstacles = this.world.solids ?? null;
    for (const b of g.bumps) this.world.bump(b.s, b.nx, b.nz, b.f);
    g.bumps.length = 0;
    this.biomeNow = g.biome;
    this.nShadow = 0;
    this.nBar = 0;
    const frozen = g.buffs.freeze > 0;
    const rage = g.buffs.rage > 0;
    const live = dt > 0;

    // --- камера: віддаляється, коли загін росте; «вдаряє» ближче від потужних подій
    if (L) {
      this.camH += (10.5 + Math.sqrt(g.units.length) * 1.0 - this.camH) * Math.min(1, dt * 2);
      const h = this.camH * (1 - g.punch * 0.07);
      // На вузькому (портретному) екрані — вище, щоб бачити з боків
      const k = this.camera.aspect < 1 ? 1.5 : 1;
      // Меню ↔ бій — плавний проліт, а не стрибок: той самий кадр підіймається над загоном
      this.menuT = Math.max(0, Math.min(1, this.menuT + (this.menu ? dt : -dt) / 1.3));
      const e = 1 - this.menuT * this.menuT * (3 - 2 * this.menuT);
      // Головний кадр: повільне погойдування перед табором (вогнище й прапор — позаду загону), а не повне коло
      const hm = 9 + Math.sqrt(g.units.length) * 0.8;
      const a = Math.sin(t * 0.12) * 0.45;
      const mx = L.x + Math.sin(a) * hm * k;
      const my = hm * 0.5 * (k > 1 ? 1.15 : 1);
      const mz = L.z + Math.cos(a) * hm * k;
      // Бій: нахил ~45°, щоб було видно обличчя й зброю, а не лише шоломи
      const px = L.x;
      const py = h * 0.85 * k;
      const pz = L.z + h * 0.95 * k;
      this.camera.position.set(mx + (px - mx) * e, my + (py - my) * e, mz + (pz - mz) * e);
      this.look.set(L.x, 1.3 - 1.3 * e, L.z - 0.6 + 0.1 * e);
      // Наїзд на будівлю бази: плавно туди й назад
      this.focusT = this.menu ? Math.max(0, this.focusT - dt) : 0;
      if (this.focusId && this.focusT > 0) {
        const f = Math.min(1, this.focusT / 0.35, (1.6 - this.focusT) / 0.35);
        const k2 = f * f * (3 - 2 * f);
        const [bx, bz] = BASE_AT[this.focusId];
        const far = this.focusId === 'squad' ? 1.6 : 1;
        // Будівля — у верхній половині кадру, над картками магазину
        this.camera.position.lerp(this.p.set(bx * 0.85, 3.4 * far, bz + 5.6 * far), k2);
        this.look.lerp(this.p.set(bx, this.focusId === 'squad' ? 0.6 : 0.1, bz + 0.4), k2);
      }
      this.camera.lookAt(this.look);
      if (g.shake > 0) {
        // Тремтіння — суміш синусів, а не білий шум: виглядає як удар, а не як глюк
        const s = Math.min(0.7, g.shake) * 0.9;
        this.camera.position.x += (Math.sin(t * 67) + Math.sin(t * 113) * 0.5) * s * 0.5;
        this.camera.position.y += (Math.sin(t * 79 + 1) + Math.sin(t * 131) * 0.5) * s * 0.5;
      }
      const fog = this.scene.fog as THREE.Fog;
      // Меню — головний кадр: повітря прозоре, далечінь із орієнтирами видно; у бою туман ховає край огляду
      fog.near = 40 + (h * k * 1.6 - 40) * e;
      fog.far = 130 + (h * k * 4.5 - 130) * e;
      const halfH = h * k * 1.22 * Math.tan(THREE.MathUtils.degToRad(25));
      if (!this.menu) g.viewRadius = Math.hypot(halfH * Math.max(1, this.camera.aspect), halfH) + 2;
      this.camera.updateMatrixWorld();
      this.right.setFromMatrixColumn(this.camera.matrixWorld, 0);
      this.world.update(dt, t, L.x, L.z, Math.max(14, g.viewRadius));
      this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
      this.world.cull(this.frustum);
    }

    this.base?.update(dt, t);

    // --- бійці: справжня анімація (біг зі стрільбою / стрільба на місці / спокій), зброя в руці, віддача
    for (const k of GUN_IDS) this.nGun[k] = 0;
    const uniform = this.c3.set(RANK_COLORS[this.teamColor >= 0 ? Math.min(this.teamColor, RANK_COLORS.length - 1) : Math.min(g.rank, RANK_COLORS.length - 1)]);
    this.walk += ((g.moving ? 1 : 0) - this.walk) * Math.min(1, dt * 10);
    const w = this.walk;
    g.units.forEach((u) => {
      let s = 1;
      if (u.pop > 0) s *= 1 + Math.sin((u.pop / 0.35) * Math.PI) * 0.45;
      // Віддача сильніша в потужних пушок
      const kick = u.shotT < 0.1 ? (1 - u.shotT / 0.1) * (0.06 + g.gunIdx * 0.008) * s : 0;
      this.tint.reset();
      if (rage) this.tint.lerp(RED, 0.2 + Math.sin(t * 12) * 0.08);
      if (u.flash > 0) this.tint.lerp(RED, 0.6);
      const x = u.x - Math.sin(u.face) * kick;
      const z = u.z - Math.cos(u.face) * kick;
      const clip = w > 0.5 ? 'run' : this.menu ? 'idle' : 'shoot';
      const time = clip === 'run' ? t * 1.15 + u.seed : t + u.seed;
      this.placeA(this.squad, x, 0, z, u.face, 0, s, s, clip, time, -kick * 0.8, 1, uniform);
      this.placeGun(g.gun);
      if (u.hp < u.maxHp && !this.menu) {
        const f = Math.max(0, u.hp / u.maxHp);
        this.bar(u.x, 1.75 * s, u.z, 1.1 * s, f, this.c.copy(f < 0.35 ? BAR_LOW : BAR_OK));
      }
    });
    // Загиблі: падають (анімація смерті) і осідають у землю
    this.corpses = this.corpses.filter((c) => (c.t += dt) < CORPSE_T);
    for (const c of this.corpses) {
      this.tint.reset().lerp(0x302828, Math.min(0.5, c.t * 0.5));
      const sink = Math.max(0, c.t - CORPSE_T + 0.5) * 1.2;
      this.placeA(this.squad, c.x, -sink, c.z, c.face, 0, 1, 1, 'death', c.t, 0, 1 - c.t / CORPSE_T, uniform);
    }
    this.squad.finish();
    for (const k of GUN_IDS) this.finish(this.guns[k], this.nGun[k]);

    // --- вороги
    let nBoss = 0;
    let nNest = 0;
    let nElite = 0;
    for (const e of g.enemies) {
      if (!e.alive) {
        if (e.nest) {
          // Гніздо розлітається одразу: вибух, уламки, пляма
          if (!e.poof) {
            e.poof = true;
            this.boom(e.x, e.z, e.scale * 1.2, undefined, 0.4);
            this.debris.burst(e.x, 0.6, e.z, 24, 7, 8, 1.1, 0.24, [0x4a3a52, 0x5e4a68, 0xe8d8c0, 0xff5ad8], { grav: 20, spin: 12 });
            this.decals.add(e.x, e.z, e.scale * 1.1, 0x2a1a2a, 10, 0.5);
          }
          continue;
        }
        this.dying(e, L, t, live);
        continue;
      }
      if (e.nest) {
        // Гніздо пульсує, при влучанні — спалах; нахил — від заповнення шкоди
        const k = 1 + Math.sin(t * 3 + e.seed) * 0.04 + (e.flash > 0 ? 0.08 : 0);
        this.e.set(0, e.seed, 0);
        this.q.setFromEuler(this.e);
        this.m.compose(this.p.set(e.x, 0, e.z), this.q, this.s.set(e.scale * k, e.scale * (2 - k), e.scale * k));
        this.nests.setMatrixAt(nNest, this.m);
        this.nests.setColorAt(nNest++, this.c.set(e.flash > 0 ? 0xffd0ff : 0xffffff));
        if (live && Math.random() < 0.25) this.glow.emit(e.x + (Math.random() - 0.5) * e.scale, e.scale * 0.8, e.z + (Math.random() - 0.5) * e.scale, 0, 1.2, 0, 0.6, 0.14, 0xff5ad8);
        this.bar(e.x, e.scale * 1.25 + 0.2, e.z, e.scale * 0.9, Math.max(0, e.hp / e.maxHp), this.c.copy(BAR_BOSS));
        continue;
      }
      let s = e.scale;
      // Поява: вискакує з землі
      if (e.age < 0.35 && !e.boss) s *= Math.max(0.05, easeBack(e.age / 0.35));
      let sx = 1;
      let sy = 1;
      const wob = 1;
      let face = L ? Math.atan2(L.x - e.x, L.z - e.z) : 0;
      let lean = 0;
      let tilt = 0;
      let ox = 0;
      // Кліп: іде (швидше — швидші), замах і удар, оглушений; заморожений стоїть
      let clip = 'walk';
      let rate = 0.7 + e.speed * 0.12;
      this.tint.reset();
      if (e.boss) {
        this.tint.lerp(RED, (1 - e.hp / e.maxHp) * 0.3);
        this.bossLook(e, t, live);
        switch (e.act) {
          case 'windup':
            face = Math.atan2(e.dx, e.dz);
            ox = Math.sin(t * 70) * 0.08;
            this.tint.lerp(RED, 0.3 + Math.sin(t * 30) * 0.2);
            clip = 'attack';
            rate = 0.6;
            break;
          case 'dash':
            face = Math.atan2(e.dx, e.dz);
            lean = 0.25;
            rate = 2;
            break;
          case 'crouch':
            sy = 0.65;
            sx = 1.2;
            break;
          case 'leap':
          case 'intro':
            sy = 1.15;
            sx = 0.9;
            break;
          case 'throw':
            clip = 'attack';
            break;
          case 'spiral':
          case 'nova':
            face = t * 9;
            break;
          case 'vortex':
            face = t * 14;
            sx = 1.1;
            sy = 0.92;
            break;
          case 'fan':
            clip = 'attack';
            break;
          case 'sink':
          case 'under':
          case 'rise':
            ox = Math.sin(t * 50) * 0.1;
            break;
          case 'shell':
            sy = 0.7;
            sx = 1.08;
            face = t * 22;
            this.tint.lerp(STEEL, 0.55);
            break;
          case 'stun':
            clip = 'hit';
            rate = 0.5;
            tilt = Math.sin(t * 9) * 0.2;
            this.tint.lerp(WHITE, 0.15);
            break;
        }
      }
      if (e.kind === 'mini') this.tint.lerp(0xffb0d0, 0.3);
      if (e.elite) {
        this.tint.lerp(GOLD, 0.3 + Math.sin(t * 6) * 0.1);
        if (nElite < 64) {
          const r = e.scale * 0.75 * (1 + Math.sin(t * 5 + e.seed) * 0.08);
          this.e.set(0, t * 2, 0);
          this.q.setFromEuler(this.e);
          this.m.compose(this.p.set(e.x, 0, e.z), this.q, this.s.set(r, 1, r));
          this.eliteRings.setMatrixAt(nElite++, this.m);
        }
        if (live && Math.random() < 0.15) this.add.emit(e.x + (Math.random() - 0.5) * e.scale, 0.2, e.z + (Math.random() - 0.5) * e.scale, 0, 1.5, 0, 0.6, 0.1, 0xffd23f);
      }
      // Таран заводиться — тремтить і червоніє; у ривку — нахилений уперед
      if (e.dash > 0) {
        this.tint.lerp(RED, 0.4 + Math.sin(t * 40) * 0.25);
        clip = 'attack';
        rate = 0.5;
        ox = Math.sin(t * 60) * 0.06;
        if (live && Math.random() < 0.3) this.smoke.emit(e.x - e.dx * 0.5, 0.15, e.z - e.dz * 0.5, -e.dx, 0.6, -e.dz, 0.4, 0.2, 0xc8b8a0, { grow: 1.5 });
      }
      if (e.dash < 0) {
        face = Math.atan2(e.dx, e.dz);
        lean = 0.2;
        rate = 2.2;
        if (live && Math.random() < 0.5) this.smoke.emit(e.x, 0.1, e.z, 0, 0.4, 0, 0.35, 0.22, 0xd8c8b0, { grow: 1.8 });
      }
      if (frozen || e.slowT > 0) {
        this.tint.lerp(ICE, frozen ? 0.65 : 0.4);
        rate *= frozen ? 0 : 0.5;
      }
      if (e.fuse > 0) {
        s *= 1 + Math.sin(t * 40) * 0.12;
        if (live) this.add.emit(e.x - 0.09 * e.scale, 1.2 * e.scale, e.z, (Math.random() - 0.5) * 2, 2, (Math.random() - 0.5) * 2, 0.2, 0.12, 0xffd23f);
      }
      // Горить — язики полум'я
      if (e.burnT > 0 && live && Math.random() < 0.35) {
        this.glow.emit(e.x + (Math.random() - 0.5) * e.scale * 0.6, 0.4 * e.scale, e.z + (Math.random() - 0.5) * e.scale * 0.6, 0, 1.8, 0, 0.35, 0.16 * e.scale, Math.random() < 0.5 ? 0xffa020 : 0xff5020, { grow: 0.8 });
      }
      // Влучання: спалах і «сплющення»
      if (e.flash > 0) {
        this.tint.lerp(WHITE, e.boss ? 0.45 : 0.75);
        const k = e.flash / 0.08;
        sx *= 1 + k * (e.boss ? 0.05 : 0.12);
        sy *= 1 - k * (e.boss ? 0.04 : 0.1);
      }
      const shadow = e.y < 0 ? 0 : 1 / (1 + e.y * 0.08);
      const { am, d } = this.foeMesh(e);
      // Анімаційний час: накопичується зі своєю швидкістю (щоб зміна швидкості не смикала кадр)
      e.animT = (e.animT ?? e.seed) + dt * rate;
      if (clip !== e.clip) {
        e.clip = clip;
        if (clip !== 'walk') e.animT = 0;
      }
      this.placeA(am, e.x + ox, e.y + (d.fly ?? 0) * s, e.z, face, tilt, s * wob * sx, (s / wob) * sy, clip, e.animT, lean, shadow);
      if (e.bossId && nBoss < MAX_BOSSES) {
        const r = e.scale * 0.75 * (1 + Math.sin(t * 6 + e.seed) * 0.05);
        this.m.makeScale(r, 1, r).setPosition(e.x, 0, e.z);
        this.bossRings.setMatrixAt(nBoss, this.m);
        const col = e.act === 'stun' ? 0xffe14a : e.act === 'shell' ? 0x9ab8d8 : e.act === 'vortex' ? 0xb08cff : 0xff2a2a;
        this.bossRings.setColorAt(nBoss++, this.c2.set(e.y < -0.5 || e.y > 1 ? 0x000000 : col));
      }
      if ((e.hp < e.maxHp || e.boss || e.elite) && e.y > -0.5) {
        const w = e.boss ? e.scale * 0.9 : Math.max(1, e.scale);
        this.bar(e.x, e.y + e.scale * 1.45 + 0.15, e.z, w, Math.max(0, e.hp / e.maxHp), this.c.copy(e.boss ? BAR_BOSS : e.elite ? BAR_ELITE : BAR_FOE));
      }
    }
    for (const k of MESH_KINDS) this.foes[k].finish();
    this.finish(this.nests, nNest);
    // Точка: кільце пульсує, заливка росте від центру з утриманням
    const Z = g.zone;
    this.zoneRing.visible = this.zoneFill.visible = !!Z && !g.goalDone && !this.menu;
    if (Z && this.zoneRing.visible) {
      const r = Z.r * (1 + Math.sin(t * 4) * 0.03);
      this.zoneRing.position.set(Z.x, 0.06, Z.z);
      this.zoneRing.scale.set(r, 1, r);
      this.zoneFill.position.set(Z.x, 0.05, Z.z);
      const f = Math.max(0.02, Z.p) * Z.r;
      this.zoneFill.scale.set(f, 1, f);
      if (live && Math.random() < 0.4) {
        const a = Math.random() * Math.PI * 2;
        this.glow.emit(Z.x + Math.cos(a) * Z.r, 0.1, Z.z + Math.sin(a) * Z.r, 0, 1.6, 0, 0.8, 0.12, 0x7fe8ff);
      }
    }
    for (const am of this.bossMesh.values()) am.finish();
    this.finish(this.eliteRings, nElite);
    this.finish(this.bossRings, nBoss);
    this.finish(this.shadows, this.nShadow);
    this.finish(this.barBg, this.nBar);
    this.finish(this.barFill, this.nBar);

    this.syncShots(g, live);

    g.eBullets.forEach((b, i) => {
      const s = 1 + Math.sin(t * 20 + i) * 0.15;
      this.m.makeScale(s, s, s).setPosition(b.x, 0, b.z);
      this.globs.setMatrixAt(i, this.m);
      if (live && Math.random() < 0.15) this.glow.emit(b.x, 0.5, b.z, 0, 0.2, 0, 0.3, 0.14, 0x9cff3a);
    });
    this.finish(this.globs, g.eBullets.length);

    // --- монети: вистрибують фонтаном, підскакують, крутяться й летять до загону зі шлейфом
    g.coins.forEach((c, i) => {
      this.e.set(0, t * 7 + i, 0);
      this.q.setFromEuler(this.e);
      const s = c.pull ? 1.1 : 1;
      this.m.compose(this.p.set(c.x, c.y, c.z), this.q, this.s.set(s, s, s));
      this.coinMesh.setMatrixAt(i, this.m);
      this.coinMesh.setColorAt(i, this.c.set(g.coinColor));
      if (live && c.pull && Math.random() < 0.25) this.add.emit(c.x, c.y, c.z, 0, 0, 0, 0.22, 0.12, g.coinColor);
    });
    this.finish(this.coinMesh, g.coins.length);
    // Монети вилітають просто з убитого ворога й летять у гаманець
    for (const c of g.got) {
      if (live) this.add.emit(c.x, 1, c.z, 0, 1.5, 0, 0.25, 0.3, g.coinColor);
      this.p.set(c.x, 1, c.z).project(this.camera);
      this.flies.spawn((this.p.x + 1) * innerWidth * 0.5, (1 - this.p.y) * innerHeight * 0.5);
    }
    g.got.length = 0;
    this.flies.update(dt);
    g.hearts.forEach((h, i) => {
      const s = 1 + Math.sin(t * 6) * 0.1;
      this.e.set(0, t * 2, 0);
      this.q.setFromEuler(this.e);
      this.m.compose(this.p.set(h.x, 0.8 + Math.sin(t * 3 + i) * 0.15, h.z), this.q, this.s.set(s, s, s));
      this.heartMesh.setMatrixAt(i, this.m);
      if (live && Math.random() < 0.08) this.glow.emit(h.x, 0.8, h.z, 0, 1, 0, 0.5, 0.1, 0xff6a8a);
    });
    this.finish(this.heartMesh, g.hearts.length);

    // --- вибухи: куля росте й зникає
    g.fx.forEach((f, i) => {
      const k = f.t / f.dur;
      const s = f.r * (0.4 + 0.8 * Math.sqrt(k)) * (1 - k * k * 0.6);
      this.m.makeScale(s, s * 0.6, s).setPosition(f.x, 0.3, f.z);
      this.fxMesh.setMatrixAt(i, this.m);
      this.fxMesh.setColorAt(i, this.c.set(f.color).lerp(WHITE, 1 - k));
    });
    this.finish(this.fxMesh, g.fx.length);

    // --- леза навколо загону
    g.blades.forEach((b, i) => {
      this.e.set(0, t * 14 + i, 0);
      this.q.setFromEuler(this.e);
      this.m.compose(this.p.set(b.x, 0, b.z), this.q, this.s.set(1.3, 1.3, 1.3));
      this.bladeMesh.setMatrixAt(i, this.m);
      if (live && Math.random() < 0.4) this.glow.emit(b.x, 0.6, b.z, 0, 0, 0, 0.18, 0.18, 0xbff4ff);
    });
    this.finish(this.bladeMesh, g.blades.length);

    // --- блискавки: ламані з товстих кольорових і тонких білих брусків, тремтять; промені рейкотрона гаснуть
    let nz = 0;
    for (const zp of g.zaps) {
      const p = zp.pts;
      const fade = 1 - zp.t / 0.22;
      for (let j = 0; j + 3 < p.length && nz < 560; j += 2) {
        // Кожен відрізок — два підвідрізки зі зламом посередині
        const mx = (p[j] + p[j + 2]) / 2 + (Math.random() - 0.5) * 0.9;
        const mz = (p[j + 1] + p[j + 3]) / 2 + (Math.random() - 0.5) * 0.9;
        const w = 0.16 * fade + 0.04;
        nz = this.beam(nz, p[j], p[j + 1], mx, mz, 0.7, w, zp.color);
        nz = this.beam(nz, mx, mz, p[j + 2], p[j + 3], 0.7, w, zp.color);
        nz = this.beam(nz, p[j], p[j + 1], mx, mz, 0.72, w * 0.4, 0xffffff);
        nz = this.beam(nz, mx, mz, p[j + 2], p[j + 3], 0.72, w * 0.4, 0xffffff);
        if (live && Math.random() < 0.5) this.add.emit(p[j + 2], 0.7, p[j + 3], 0, 0, 0, 0.1, 0.45, zp.color);
      }
    }
    this.lines = this.lines.filter((l) => (l.t += dt) < l.dur);
    for (const l of this.lines) {
      if (nz >= 596) break;
      const k = 1 - l.t / l.dur;
      nz = this.beam(nz, l.x1, l.z1, l.x2, l.z2, 0.6, l.w * k, l.color);
      nz = this.beam(nz, l.x1, l.z1, l.x2, l.z2, 0.62, l.w * k * 0.4, 0xffffff);
    }
    this.finish(this.beams, nz);

    this.syncWarnings(g, t, live);

    // --- щит
    this.bubble.visible = !!L && g.buffs.shield > 0 && (g.buffs.shield > 1 || Math.sin(t * 30) > 0);
    if (L && this.bubble.visible) {
      this.bubble.position.set(L.x, 0.3, L.z);
      this.bubble.scale.set(g.squadR + 1, (g.squadR + 1) * 0.7, g.squadR + 1);
    }

    // --- ящики й скрині
    this.pickObjs.forEach((o, i) => {
      const p = g.pickups[i];
      o.visible = !!p;
      if (!p) return;
      const chestK = p.kind === 'chest';
      const item = o.children[0] as THREE.Mesh;
      item.geometry = chestK ? o.userData.chestGeo : o.userData.crateGeo;
      const pop = Math.min(1, p.t * 3);
      o.position.set(p.x, 0, p.z);
      item.position.y = chestK ? 0 : 0.25 + Math.abs(Math.sin(t * 3 + i)) * 0.35;
      item.rotation.y = chestK ? Math.sin(t * 2) * 0.3 : t * 1.5;
      item.scale.setScalar(pop * (chestK ? 1.2 : 1) * (1 + Math.sin(t * 8) * 0.04));
      const beam = o.children[1] as THREE.Mesh;
      (beam.material as THREE.MeshBasicMaterial).opacity = 0.18 + Math.sin(t * 4 + i) * 0.08;
      (beam.material as THREE.MeshBasicMaterial).color.set(chestK ? 0xffd23f : 0xfff1a0);
      o.children[2].scale.setScalar(1 + (Math.sin(t * 5) * 0.5 + 0.5) * 0.3);
      if (live && Math.random() < 0.3) this.add.emit(p.x + (Math.random() - 0.5), 0.3, p.z + (Math.random() - 0.5), 0, 2.5, 0, 0.7, 0.1, 0xffe680);
    });

    // --- стрілка до ящика чи скрині, якщо далеко
    let na = 0;
    if (L && !this.menu) {
      let best: { x: number; z: number } | null = null;
      let bd = Infinity;
      for (const o of g.pickups) {
        const d = Math.hypot(o.x - L.x, o.z - L.z);
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
      if (best && bd >= g.squadR + 3) {
        const a = Math.atan2(best.x - L.x, best.z - L.z);
        const r = g.squadR + 1.6 + Math.sin(t * 6) * 0.25;
        this.e.set(0, a, 0);
        this.q.setFromEuler(this.e);
        this.m.compose(this.p.set(L.x + Math.sin(a) * r, 0, L.z + Math.cos(a) * r), this.q, this.s.set(1.2, 1, 1.2));
        this.arrows.setMatrixAt(na, this.m);
        this.arrows.setColorAt(na++, this.c.set(0xffd23f));
      }
    }
    // Стрілки, що біжать смугою ривка боса
    for (const w of g.warnings) {
      if (w.kind !== 'lane' || w.a === undefined || !w.len) continue;
      const n = Math.min(6, Math.floor(w.len / 2.5));
      for (let i = 0; i < n && na < this.arrows.instanceMatrix.count; i++) {
        const d = (((i + (t * 2.2) % 1) / n) * w.len) % w.len;
        this.e.set(0, w.a, 0);
        this.q.setFromEuler(this.e);
        this.m.compose(this.p.set(w.x + Math.sin(w.a) * d, 0, w.z + Math.cos(w.a) * d), this.q, this.s.set(1.6, 1, 1.6));
        this.arrows.setMatrixAt(na, this.m);
        this.arrows.setColorAt(na++, this.c.set(0xff4a3a));
      }
    }
    if (L && !this.menu && !g.goalDone && (g.phase === 'wave' || g.phase === 'boss')) {
      let best: { x: number; z: number } | null = g.zone && g.phase === 'wave' ? g.zone : null;
      let bd = best ? Math.hypot(best.x - L.x, best.z - L.z) : Infinity;
      for (const e of g.enemies) {
        if (!e.nest || !e.alive) continue;
        const d = Math.hypot(e.x - L.x, e.z - L.z);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (best && bd >= g.squadR + 5 && na < this.arrows.instanceMatrix.count) {
        const a = Math.atan2(best.x - L.x, best.z - L.z);
        const r = g.squadR + 2.4 + Math.sin(t * 6) * 0.25;
        this.e.set(0, a, 0);
        this.q.setFromEuler(this.e);
        this.m.compose(this.p.set(L.x + Math.sin(a) * r, 0, L.z + Math.cos(a) * r), this.q, this.s.set(1.5, 1, 1.5));
        this.arrows.setMatrixAt(na, this.m);
        this.arrows.setColorAt(na++, this.c.set(0x7fe8ff));
      }
    }
    this.finish(this.arrows, na);

    // --- ефекти з гри: частинки, кільця, числа
    for (const v of g.vfx) this.emitVfx(v, g);
    g.vfx.length = 0;
    for (const n of g.nums) this.nums.add(n);
    g.nums.length = 0;
    this.debris.update(dt);
    this.drops.update(dt);
    this.glow.update(dt);
    this.add.update(dt);
    this.smoke.update(dt);
    this.rings.update(dt);
    this.decals.update(dt);
    this.nums.update(dt, this.camera);
  }

  /** Кулі, трасери, ракети, згустки плазми — кожна пушка по-своєму, сильніша зірка — більші й яскравіші */
  private syncShots(g: Game, live: boolean): void {
    const look = SHOT[g.gun];
    const pw = 1 + g.star * 0.13;
    let nb = 0;
    let nr = 0;
    let ns = 0;
    let nh = 0;
    const halo = (x: number, y: number, z: number, size: number, color: number) => {
      this.m.compose(this.p.set(x, y, z), this.camera.quaternion, this.s.set(size, size, size));
      this.halos.setMatrixAt(nh, this.m);
      this.halos.setColorAt(nh++, this.c.set(color));
    };
    for (const b of g.bullets) {
      const yaw = Math.atan2(b.vx, b.vz);
      if (b.kind === 'rocket') {
        this.e.set(0, yaw, 0);
        this.q.setFromEuler(this.e);
        const rs = 0.9 + g.star * 0.08;
        this.m.compose(this.p.set(b.x, 0, b.z), this.q, this.s.set(rs, rs, rs));
        this.rockets.setMatrixAt(nr++, this.m);
        const sp = Math.hypot(b.vx, b.vz) || 1;
        const bx = b.x - (b.vx / sp) * 0.35;
        const bz = b.z - (b.vz / sp) * 0.35;
        halo(bx, 0.75, bz, look.halo * pw * (0.8 + Math.random() * 0.4), 0xff9a2a);
        if (live) {
          this.smoke.emit(bx, 0.75, bz, (Math.random() - 0.5) * 0.4, 0.5, (Math.random() - 0.5) * 0.4, 0.55, 0.14, 0xe0e0e0, { grow: 2.5 });
          if (Math.random() < 0.6) this.glow.emit(bx, 0.75, bz, -b.vx * 0.05, 0, -b.vz * 0.05, 0.12, 0.14, 0xffd23f);
        }
      } else if (b.kind === 'plasma') {
        // Пульсуючий згусток із сяйвом і шлейфом
        const sc = 2.4 * pw * (1 + Math.sin(this.t * 30 + b.x) * 0.12) * (b.crit ? 1.3 : 1);
        this.m.makeScale(sc, sc, sc).setPosition(b.x, 0.7 - 0.55 * sc + 0.55, b.z);
        this.shots.setMatrixAt(nb, this.m);
        this.shots.setColorAt(nb++, this.c.set(0xf0c8ff));
        halo(b.x, 0.7, b.z, look.halo * pw, 0xb050ff);
        if (live && Math.random() < 0.5) this.glow.emit(b.x, 0.7, b.z, (Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5), 0.3, 0.16 * pw, Math.random() < 0.5 ? 0xd27aff : 0x8a4aff);
      } else {
        // Трасер: тонкий розпечений слід — біла голова, теплий хвіст згасає; не тягнеться назад за дуло
        const snipe = b.kind === 'snipe';
        const L = Math.min(b.dist + 0.2, (snipe ? SHOT.rail.len : look.len || 1.5) * (0.85 + pw * 0.15) * (b.crit ? 1.25 : 1));
        // ×1.5 — трасери мають читатися на траві
        const W = (snipe ? SHOT.rail.w : look.w || 0.07) * 1.5 * (1 + g.star * 0.08) * (b.crit ? 1.35 : 1);
        const col = b.crit ? 0xff8a20 : snipe ? 0xd9a8ff : this.c2.set(g.shotColor).lerp(WARM, 0.55).getHex();
        this.e.set(0, yaw, 0);
        this.q.setFromEuler(this.e);
        this.m.compose(this.p.set(b.x, 0.7, b.z), this.q, this.s.set(W, W, L));
        this.streaks.setMatrixAt(ns, this.m);
        this.streaks.setColorAt(ns, this.c.set(col));
        this.m.compose(this.p.set(b.x, 0.7, b.z), this.q, this.s.set(W * 0.5, W * 0.5, L * 0.35));
        this.cores.setMatrixAt(ns++, this.m);
        halo(b.x, 0.7, b.z, (snipe ? SHOT.rail.halo : look.halo) * pw * (b.crit ? 1.4 : 1), col);
      }
    }
    this.finish(this.shots, nb);
    this.finish(this.rockets, nr);
    this.finish(this.streaks, ns);
    this.finish(this.cores, ns);
    this.finish(this.halos, nh);
  }

  /** Вигляд боса: лють парує, оглушений — зірочки над головою, у панцирі — іскри, у ривку — пил і «тіні» */
  private bossLook(e: Enemy, t: number, live: boolean): void {
    if (!live) return;
    const top = e.y + e.scale * 1.25;
    if (e.enraged && Math.random() < 0.3)
      this.glow.emit(e.x + (Math.random() - 0.5) * e.scale, top * 0.8, e.z + (Math.random() - 0.5) * e.scale, 0, 2, 0, 0.5, 0.25, 0xff3a2a, { grow: 1.5 });
    // Своя аура: іскри, сніжинки, пісок
    const aura = BOSSES[e.bossId!].aura;
    if (aura && e.y > -0.5 && Math.random() < 0.35) {
      const a = Math.random() * Math.PI * 2;
      const r = e.scale * 0.6;
      this.glow.emit(e.x + Math.cos(a) * r, e.y + Math.random() * top * 0.7, e.z + Math.sin(a) * r, 0, 1.2, 0, 0.7, 0.14, aura, { grow: 0.6 });
    }
    switch (e.act) {
      case 'vortex':
        // Вихор затягує: частинки летять до боса по спіралі
        for (let i = 0; i < 2; i++) {
          const a = t * 3 + Math.random() * Math.PI * 2;
          const r = e.scale * 0.5 + 6 + Math.random() * 3;
          this.smoke.emit(e.x + Math.cos(a) * r, 0.3, e.z + Math.sin(a) * r, -Math.cos(a) * r * 1.2 + Math.sin(a) * 4, 0.3, -Math.sin(a) * r * 1.2 - Math.cos(a) * 4, 0.7, 0.3, 0xd8c8ff, { grow: 0.5 });
        }
        break;
      case 'sink':
      case 'under':
      case 'rise':
        this.smoke.emit(e.x + (Math.random() - 0.5) * e.scale, 0.15, e.z + (Math.random() - 0.5) * e.scale, 0, 1.2, 0, 0.6, 0.4, this.dustColor(this.biomeNow), { grow: 2 });
        break;
      case 'stun':
        for (let i = 0; i < 4; i++) {
          const a = t * 5 + (i / 4) * Math.PI * 2;
          this.add.emit(e.x + Math.cos(a) * e.scale * 0.45, top + 0.2, e.z + Math.sin(a) * e.scale * 0.45, 0, 0, 0, 0.05, 0.22, 0xffe14a);
        }
        break;
      case 'dash':
        this.glow.emit(e.x, e.scale * 0.5, e.z, 0, 0, 0, 0.25, e.scale * 0.45, foeColor(e));
        this.smoke.emit(e.x + (Math.random() - 0.5) * e.scale, 0.2, e.z + (Math.random() - 0.5) * e.scale, 0, 1, 0, 0.6, 0.4, 0xd8c8b0, { grow: 2 });
        break;
      case 'windup':
        if (Math.random() < 0.5) this.smoke.emit(e.x - e.dx * e.scale * 0.5, 0.15, e.z - e.dz * e.scale * 0.5, -e.dx * 2, 0.8, -e.dz * 2, 0.5, 0.3, 0xc8b8a0, { grow: 2 });
        break;
      case 'shell':
        this.smoke.emit(e.x, 0.15, e.z, 0, 0.6, 0, 0.4, 0.35, 0xd0d0d0, { grow: 1.5 });
        if (Math.random() < 0.4) this.add.burst(e.x, 0.3, e.z, 2, 5, 3, 0.2, 0.08, 0xfff2a0, { drag: 3 });
        break;
      case 'intro':
      case 'leap':
        this.smoke.emit(e.x, e.y + e.scale * 0.5, e.z, 0, 0, 0, 0.4, e.scale * 0.25, 0xffffff, { grow: 1 });
        break;
      case 'spiral':
        if (Math.random() < 0.5) this.glow.emit(e.x, e.scale * 0.6, e.z, 0, 1.5, 0, 0.4, 0.2, 0x9cff3a);
        break;
    }
  }

  /** Анімація смерті: кожен тип помирає по-своєму (див. deathStyle) */
  private dying(e: Enemy, L: { x: number; z: number } | undefined, t: number, live: boolean): void {
    const st = deathStyle(e);
    const k = Math.min(1, 1 - Math.max(0, e.deathT) / e.dieMax);
    let s = e.scale;
    let sx = 1;
    let sy = 1;
    let x = e.x;
    let z = e.z;
    let y = 0;
    let lean = 0;
    let tilt = 0;
    let face = L ? Math.atan2(L.x - e.x, L.z - e.z) : 0;
    this.tint.reset();
    if (e.elite) this.tint.lerp(GOLD, 0.35);
    switch (st) {
      case 'shatter':
        s *= 1 + k * 0.35;
        this.tint.lerp(WHITE, 0.9);
        break;
      case 'fling': {
        // Відлітає геть від загону, крутиться
        const dx = L ? e.x - L.x : 0;
        const dz = L ? e.z - L.z : 1;
        const d = Math.hypot(dx, dz) || 1;
        x += (dx / d) * k * 4;
        z += (dz / d) * k * 4;
        y = 4 * k * (1 - k) * 2.2;
        tilt = k * 12;
        lean = k * 5;
        if (k > 0.75) s *= (1 - k) / 0.25;
        this.tint.lerp(WHITE, 0.3);
        break;
      }
      case 'splat':
        sy = Math.max(0.06, 1 - k * 1.2);
        sx = 1 + k * 0.8;
        if (k > 0.8) s *= (1 - k) / 0.2;
        break;
      case 'topple':
        // Падає навзнак
        lean = -(Math.min(1, k * 1.4) ** 2) * 1.5;
        if (k > 0.85) s *= (1 - k) / 0.15;
        this.tint.lerp(WHITE, k * 0.4);
        break;
      case 'inflate':
        s *= 1 + k * 0.7;
        this.tint.lerp(ACID, k * 0.6);
        break;
      case 'flip':
        y = 4 * Math.min(1, k * 1.25) * (1 - Math.min(1, k * 1.25)) * 1.6;
        tilt = Math.min(1, k * 1.25) * Math.PI;
        if (k > 0.85) s *= (1 - k) / 0.15;
        break;
      case 'crack':
        x += Math.sin(t * 90) * 0.08 * e.scale;
        this.tint.lerp(WHITE, k * 0.7);
        break;
      case 'fire':
        // Обвуглюється й осідає купкою попелу
        this.tint.lerp(CHAR, Math.min(1, k * 2));
        sy = 1 - k * 0.7;
        sx = 1 + k * 0.15;
        if (k > 0.8) s *= (1 - k) / 0.2;
        if (live && Math.random() < 0.5) this.smoke.emit(e.x, e.scale * 0.6, e.z, 0, 1.5, 0, 0.7, 0.2 * e.scale, 0x3a3434, { grow: 2 });
        break;
      case 'zap':
        // Мерехтить, як від струму
        this.tint.lerp(Math.sin(t * 70) > 0 ? 0x7ff0ff : 0xffffff, 0.85);
        x += Math.sin(t * 120) * 0.05;
        if (k > 0.75) s *= (1 - k) / 0.25;
        if (live && Math.random() < 0.6) this.add.emit(e.x + (Math.random() - 0.5) * e.scale, Math.random() * e.scale, e.z + (Math.random() - 0.5) * e.scale, 0, 0, 0, 0.08, 0.2, 0x7ff0ff);
        break;
      case 'boss':
        // Трясеться, спалахує, рветься вибухами — і великий «бум» наприкінці
        x += Math.sin(t * 60) * 0.12;
        s *= 1 + k * 0.15;
        this.tint.lerp(WHITE, 0.3 + Math.sin(t * 25) * 0.3);
        if (live && Math.random() < 0.3) {
          const ex = e.x + (Math.random() - 0.5) * e.scale;
          const ez = e.z + (Math.random() - 0.5) * e.scale;
          this.boom(ex, ez, 1 + Math.random(), undefined, Math.random() * e.scale);
        }
        break;
      case 'boom':
        s = 0;
        break;
    }
    // Кінець анімації — фінальний ефект
    if (!e.poof && e.deathT <= 0.04) {
      e.poof = true;
      this.deathEnd(e, st, x, z);
    }
    if (s <= 0.001) return;
    const { am, d } = this.foeMesh(e);
    const el = e.dieMax - Math.max(0, e.deathT);
    this.placeA(am, x, y + (d.fly ?? 0) * s * (1 - k), z, face, tilt, s * sx, s * sy, 'death', el * (st === 'boss' ? 0.6 : 1.3), lean, 1 / (1 + y * 0.1));
  }

  /** Фінал смерті (для тих, чия анімація триває) */
  private deathEnd(e: Enemy, st: string, x: number, z: number): void {
    const col = CFG.enemy[e.kind].color;
    const s = e.scale;
    switch (st) {
      case 'fling':
        this.smoke.burst(x, 0.5, z, 5, 2, 1, 0.5, 0.3 * s, 0xffffff, { grow: 1.5, drag: 3 });
        this.debris.burst(x, 0.5, z, 5, 3, 4, 0.7, 0.14 * s, [col, 0xffffff], { grav: 20, spin: 10 });
        break;
      case 'topple':
        this.smoke.burst(x, 0.2, z, 10, 4 * s, 1, 0.7, 0.35 * s, 0xc8b8a0, { grow: 2, drag: 3 });
        this.debris.burst(x, 0.4, z, 10, 4, 5, 0.9, 0.2 * s, [col, 0x6a4a30], { grav: 20, spin: 10 });
        this.decals.add(x, z, s * 0.9, 0x5a4636, 7, 0.45);
        break;
      case 'inflate':
        this.drops.burst(x, 0.6 * s, z, 14, 6, 6, 0.8, 0.12 * s, [0x9cff3a, col, 0xd8ff8a], { grav: 18 });
        this.glow.burst(x, 0.6 * s, z, 8, 4, 2, 0.35, 0.3 * s, 0x9cff3a, { drag: 4 });
        this.rings.emit(x, 0.08, z, 0, 0, 0, 0.35, s * 0.5, 0x9cff3a, { grow: 3 });
        this.decals.add(x, z, s * 1.1, 0x7fd03a, 9);
        break;
      case 'flip':
        this.smoke.burst(x, 0.2, z, 6, 3, 1, 0.5, 0.3 * s, 0xd8c8b0, { grow: 1.5, drag: 3 });
        this.add.burst(x, 0.8, z, 6, 3, 3, 0.5, 0.14, 0xffe14a, { drag: 2 });
        this.debris.burst(x, 0.4, z, 6, 3, 5, 0.8, 0.16 * s, [col, HORN_C], { grav: 20, spin: 10 });
        break;
      case 'crack':
        // Панцир розлітається пластинами
        this.debris.burst(x, 0.5 * s, z, 14, 5, 7, 1, 0.22 * s, [col, 0xd8d8d8, 0x9ccf6a], { grav: 22, spin: 14 });
        this.smoke.burst(x, 0.3, z, 6, 3, 1, 0.5, 0.3 * s, 0xffffff, { grow: 1.5, drag: 3 });
        break;
      case 'fire':
        this.decals.add(x, z, s * 0.7, 0x2a2222, 8, 0.5);
        this.smoke.burst(x, 0.3, z, 4, 1, 2, 0.8, 0.25 * s, 0x2a2626, { grow: 2, drag: 2 });
        break;
      case 'zap':
        this.add.burst(x, 0.5, z, 8, 5, 3, 0.25, 0.15, [0x7ff0ff, 0xffffff], { drag: 4 });
        this.decals.add(x, z, s * 0.6, 0x2a2a3a, 6, 0.45);
        break;
      case 'boss':
        this.boom(x, z, s * 1.6, undefined, 0.5);
        this.debris.burst(x, 1.5, z, 50, 10, 12, 1.4, 0.35, [col, 0xffd23f, 0xffffff], { grav: 20, spin: 12 });
        this.drops.burst(x, 1.5, z, 30, 9, 10, 1.2, 0.2, [col, 0xffffff], { grav: 18 });
        this.add.burst(x, 1.5, z, 50, 14, 6, 0.8, 0.35, [0xffffff, 0xffd23f, 0xff8a2a], { drag: 2 });
        for (let k = 0; k < 3; k++) this.rings.emit(x, 0.1, z, 0, 0, 0, 0.6 + k * 0.25, 1 + k, k === 1 ? 0xffd23f : 0xffffff, { grow: 8 + k * 3 });
        this.decals.add(x, z, s * 1.4, 0x2a2222, 14, 0.5);
        break;
    }
  }

  /** Попередження на землі (кола, смуги ривка), снаряди в польоті, калюжі */
  private syncWarnings(g: Game, t: number, live: boolean): void {
    const wa = this.warnAlpha.array as Float32Array;
    const la = this.laneAlpha.array as Float32Array;
    let nw = 0;
    let nl = 0;
    let no = 0;
    for (const w of g.warnings) {
      const k = Math.min(1, w.t / w.dur);
      if (w.kind === 'lane' && w.a !== undefined && w.len) {
        const W = w.r * 2;
        this.e.set(0, w.a, 0);
        this.q.setFromEuler(this.e);
        this.m.compose(this.p.set(w.x, 0, w.z), this.q, this.s.set(W, 1, w.len));
        this.laneMesh.setMatrixAt(nl, this.m);
        la[nl++] = 0.3 + Math.sin(t * 20) * 0.08;
        this.m.compose(this.p.set(w.x, 0.002, w.z), this.q, this.s.set(W, 1, w.len * k));
        this.laneMesh.setMatrixAt(nl, this.m);
        la[nl++] = 0.6;
        continue;
      }
      const col = WARN_COL[w.kind];
      this.m.makeScale(w.r * k, 1, w.r * k).setPosition(w.x, 0, w.z);
      this.warnFill.setMatrixAt(nw, this.m);
      this.warnFill.setColorAt(nw, this.c.set(col));
      wa[nw] = 0.25 + k * 0.25;
      const pulse = 1 + Math.sin(t * 20) * 0.02;
      this.m.makeScale(w.r * pulse, 1, w.r * pulse).setPosition(w.x, 0, w.z);
      this.warnEdge.setMatrixAt(nw, this.m);
      this.warnEdge.setColorAt(nw++, this.c.set(col));
      // Снаряд летить дугою з рук боса
      const lob = LOB_COL[w.kind];
      if (lob !== undefined && w.fx !== undefined && w.fz !== undefined) {
        const d = Math.hypot(w.x - w.fx, w.z - w.fz);
        const H = 3 + d * 0.25;
        const ox = w.fx + (w.x - w.fx) * k;
        const oz = w.fz + (w.z - w.fz) * k;
        // Метеор падає з неба майже прямовисно, решта летить дугою з рук боса
        const oy = w.kind === 'meteor' ? 18 * (1 - k) + 0.4 : 1.5 * (1 - k) + 4 * H * k * (1 - k) + 0.3;
        this.e.set(t * 6, t * 4, 0);
        this.q.setFromEuler(this.e);
        const sc = w.kind === 'rock' || w.kind === 'meteor' ? 1.4 : 1.1;
        this.m.compose(this.p.set(ox, oy, oz), this.q, this.s.set(sc, sc, sc));
        this.lobMesh.setMatrixAt(no, this.m);
        this.lobMesh.setColorAt(no++, this.c.set(w.col ?? lob));
        if (live) {
          if (w.kind === 'meteor') {
            this.glow.emit(ox, oy, oz, 0, 1, 0, 0.45, 0.45, w.col ?? lob, { grow: 1 });
            if (Math.random() < 0.5) this.smoke.emit(ox, oy + 0.3, oz, 0, 0.5, 0, 0.6, 0.35, 0x8a8080, { grow: 1.5 });
          } else if (w.kind === 'bomb') this.add.emit(ox, oy + 0.45, oz, 0, 0.5, 0, 0.12, 0.18, 0xffd23f);
          else if (w.kind === 'acid') this.glow.emit(ox, oy, oz, 0, -1, 0, 0.4, 0.18, 0x9cff3a);
          else if (Math.random() < 0.4) this.smoke.emit(ox, oy, oz, 0, 0, 0, 0.4, 0.2, 0xb8a890, { grow: 1 });
        }
      }
      // Бос летить з неба — велика тінь
      if (w.kind === 'drop' && live && Math.random() < 0.3) this.smoke.emit(w.x + (Math.random() - 0.5) * w.r, 0.1, w.z + (Math.random() - 0.5) * w.r, 0, 0.5, 0, 0.5, 0.3, 0xffffff, { grow: 1 });
    }
    this.warnAlpha.needsUpdate = true;
    this.laneAlpha.needsUpdate = true;
    this.finish(this.warnFill, nw);
    this.finish(this.warnEdge, nw);
    this.finish(this.laneMesh, nl);
    this.finish(this.lobMesh, no);

    // Калюжі: м'які плями, що пульсують; бульбашки й язики вогню
    const ha = this.hazAlpha.array as Float32Array;
    g.hazards.forEach((h, i) => {
      const k = h.t / h.dur;
      const grow = Math.min(1, h.t * 5);
      const r = h.r * 1.25 * grow * (1 + Math.sin(t * 4 + i) * 0.04);
      this.m.makeScale(r, 1, r).setPosition(h.x, 0, h.z);
      this.hazMesh.setMatrixAt(i, this.m);
      this.hazMesh.setColorAt(i, this.c.set(HAZ_COL[h.kind]));
      ha[i] = (k > 0.8 ? (1 - k) / 0.2 : 1) * 0.75;
      if (!live) return;
      const px = h.x + (Math.random() - 0.5) * h.r * 1.4;
      const pz = h.z + (Math.random() - 0.5) * h.r * 1.4;
      if (h.kind === 'fire') {
        if (Math.random() < 0.6) this.glow.emit(px, 0.15, pz, 0, 1.6 + Math.random(), 0, 0.45, 0.2, Math.random() < 0.5 ? 0xffa020 : 0xff5020, { grow: 0.6 });
      } else if (Math.random() < 0.25) this.glow.emit(px, 0.08, pz, 0, 0.5, 0, 0.5, 0.1, h.kind === 'acid' ? 0xd8ff8a : 0xbfe8ff);
    });
    this.hazAlpha.needsUpdate = true;
    this.finish(this.hazMesh, g.hazards.length);
  }

  /** Брусок-промінь від (x1, z1) до (x2, z2) на висоті y */
  private beam(i: number, x1: number, z1: number, x2: number, z2: number, y: number, w: number, color: number): number {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    this.e.set(0, Math.atan2(dx, dz), 0);
    this.q.setFromEuler(this.e);
    this.m.compose(this.p.set((x1 + x2) / 2, y, (z1 + z2) / 2), this.q, this.s.set(w, w, len));
    this.beams.setMatrixAt(i, this.m);
    this.beams.setColorAt(i, this.c.set(color));
    return i + 1;
  }

  /** Вибух: вогняна куля, іскри, дим, уламки землі, кіптява. color — інша палітра (плазма) */
  private boom(x: number, z: number, r: number, color?: number, y = 0.5): void {
    const plasma = color !== undefined;
    const pal = plasma ? [0xffffff, 0xe0a0ff, 0xa04aff] : [0xfff27a, 0xffa020, 0xff5a1a];
    this.add.emit(x, y + 0.3, z, 0, 0, 0, 0.14, r * 1.1, plasma ? 0xd27aff : 0xffd080);
    this.glow.burst(x, y, z, Math.round(6 + r * 4), r * 4, 2, 0.4, 0.35 * Math.sqrt(r), pal, { drag: 4, grow: 0.5 });
    this.add.burst(x, y, z, Math.round(4 + r * 3), r * 6, 4, 0.3, 0.1, pal[0], { drag: 3, grav: 6 });
    if (!plasma) {
      for (let k = 0; k < 2 + Math.round(r); k++)
        this.smoke.emit(x + (Math.random() - 0.5) * r, y + 0.3, z + (Math.random() - 0.5) * r, (Math.random() - 0.5), 1.2, (Math.random() - 0.5), 0.9, 0.3 * Math.sqrt(r), 0x6a6262, { grow: 2, drag: 1 });
      this.debris.burst(x, 0.2, z, Math.round(2 + r * 2), r * 2.5, 6, 0.8, 0.1 * Math.sqrt(r), [0x6a5038, 0x4a3a2a], { grav: 20, spin: 8 });
      if (r > 1.2) this.decals.add(x, z, r * 0.7, 0x262020, 9, 0.4);
    } else this.decals.add(x, z, r * 0.6, 0x4a2a6a, 5, 0.4);
    this.rings.emit(x, 0.08, z, 0, 0, 0, 0.3, r * 0.4, plasma ? 0xd27aff : 0xffc070, { grow: 2.2 });
  }

  private emitVfx(v: Vfx, g: Game): void {
    const { x, z } = v;
    const D = this.debris;
    const G = this.glow;
    const A = this.add;
    const S = this.smoke;
    const R = this.rings;
    switch (v.k) {
      case 'die':
        this.deathStart(v, g);
        break;
      case 'bossDie':
        R.emit(x, 0.1, z, 0, 0, 0, 0.5, v.r ?? 3, 0xffffff, { grow: 3 });
        A.burst(x, 1.5, z, 20, 8, 4, 0.5, 0.25, [0xffffff, v.color ?? 0xffffff], { drag: 3 });
        break;
      case 'hit': {
        // Іскри летять назад від удару; сильніша зірка — більше й довше
        const a = (v.a ?? Math.random() * 6.28) + Math.PI;
        const pw = 1 + (v.r ?? 0) * 0.15;
        const col = v.color ?? 0xffffff;
        const n = 2 + Math.round((v.r ?? 0) * 0.5);
        for (let k = 0; k < n; k++) {
          const aa = a + (Math.random() - 0.5) * 1.6;
          const sp = 4 + Math.random() * 4;
          A.emit(x, 0.6, z, Math.sin(aa) * sp, 1 + Math.random() * 2, Math.cos(aa) * sp, 0.2, 0.1 * pw, k ? col : 0xffffff, { drag: 5, grav: 8 });
        }
        // Спалах влучання: біле ядро + кольорове гало — видно навіть у гущі бою
        A.emit(x, 0.6, z, 0, 0, 0, 0.07, 0.3 * pw, 0xffffff);
        G.emit(x, 0.6, z, 0, 0, 0, 0.12, 0.4 * pw, col);
        break;
      }
      case 'muzzle': {
        const a = v.a ?? 0;
        const look = SHOT[g.gun];
        const pw = 1 + (v.r ?? 0) * 0.13;
        const fx = Math.sin(a);
        const fz = Math.cos(a);
        // Спалах: коротке біле ядро, язик полум'я вперед і два бічні — як «зірка» з дула
        A.emit(x, 0.7, z, 0, 0, 0, 0.045, look.flash * 0.7 * pw, 0xffffff);
        A.emit(x + fx * 0.2, 0.7, z + fz * 0.2, fx * 6, 0, fz * 6, 0.05, look.flash * 0.55 * pw, 0xffb040);
        if (look.shell) {
          for (const sd of [-1, 1]) A.emit(x, 0.7, z, (fz * sd * 0.8 + fx * 0.3) * 6, 0, (-fx * sd * 0.8 + fz * 0.3) * 6, 0.04, look.flash * 0.3 * pw, 0xffd27a);
        }
        if (g.gun === 'shotgun') {
          for (let k = 0; k < 4; k++) {
            const aa = a + (Math.random() - 0.5) * 0.7;
            G.emit(x, 0.7, z, Math.sin(aa) * 7, 0.3, Math.cos(aa) * 7, 0.1, 0.18 * pw, k % 2 ? 0xffa020 : 0xfff27a, { drag: 8 });
          }
        }
        // Дим зі ствола
        const many = g.units.length > 20 ? 20 / g.units.length : 1;
        if (look.smoke && Math.random() < look.smoke * many) S.emit(x + fx * 0.2, 0.6, z + fz * 0.2, fx * 0.8, 0.5, fz * 0.8, 0.5, 0.15 * pw, 0xe8e8e8, { grow: 2, drag: 2 });
        // Гільзи вилітають убік
        if (look.shell && Math.random() < 0.6 * many) {
          const side = a - Math.PI / 2;
          D.emit(x - fx * 0.4, 0.6, z - fz * 0.4, Math.sin(side) * 2.5, 3 + Math.random() * 2, Math.cos(side) * 2.5, 0.6, 0.06, look.shell, { grav: 22, spin: 25 });
        }
        if (g.gun === 'bazooka') {
          // Зворотний вихлоп
          for (let k = 0; k < 3; k++) S.emit(x - fx * 1.2, 0.7, z - fz * 1.2, -fx * 3 + (Math.random() - 0.5), 0.6, -fz * 3 + (Math.random() - 0.5), 0.6, 0.2, 0xd8d8d8, { grow: 2.5, drag: 3 });
        }
        if (g.gun === 'plasma' || g.gun === 'rail') R.emit(x, 0.7, z, 0, 0, 0, 0.18, 0.25 * pw, g.gun === 'plasma' ? 0xd27aff : 0xd9a8ff, { grow: 3 });
        break;
      }
      case 'rail': {
        // Миттєвий промінь на всю дальність, спіраль іскор уздовж
        const a = v.a ?? 0;
        const len = v.r ?? 15;
        const x2 = x + Math.sin(a) * len;
        const z2 = z + Math.cos(a) * len;
        this.lines.push({ x1: x, z1: z, x2, z2, t: 0, dur: 0.28, color: 0xc89aff, w: 0.22 + g.star * 0.03 });
        if (this.lines.length > 60) this.lines.shift();
        const n = 8;
        for (let k = 0; k < n; k++) {
          const d = (k / n) * len;
          const ang = k * 1.3;
          A.emit(x + Math.sin(a) * d + Math.cos(a) * Math.sin(ang) * 0.25, 0.6 + Math.cos(ang) * 0.25, z + Math.cos(a) * d - Math.sin(a) * Math.sin(ang) * 0.25, 0, 0.3, 0, 0.3, 0.1, k % 2 ? 0xffffff : 0xd9a8ff);
        }
        break;
      }
      case 'boom':
        this.boom(x, z, v.r ?? 1, v.color);
        break;
      case 'heal':
        for (let k = 0; k < 8; k++)
          G.emit(x + (Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.6, z + (Math.random() - 0.5) * 1.2, 0, 1.6 + Math.random(), 0, 0.7, 0.14, 0x6bff7a);
        R.emit(x, 0.08, z, 0, 0, 0, 0.5, 1, 0x6bff7a, { grow: 3 });
        break;
      case 'merge':
        G.burst(x, 0.8, z, 18, 6, 5, 0.6, 0.18, [0xffd23f, 0xffffff, 0xfff27a], { drag: 3 });
        R.emit(x, 0.08, z, 0, 0, 0, 0.45, (v.r ?? 1) * 0.6, 0xffd23f, { grow: 3 });
        break;
      case 'recruit':
        G.burst(x, 0.6, z, 12, 4, 5, 0.6, 0.14, [0x7cff6b, 0xffffff], { drag: 3 });
        R.emit(x, 0.08, z, 0, 0, 0, 0.45, 0.6, 0x7cff6b, { grow: 2.5 });
        break;
      case 'levelup': {
        const r = (v.r ?? 1) + 1;
        G.burst(x, 0.3, z, 36, r * 2.5, 9, 1, 0.2, RAINBOW, { drag: 1.5, grav: 4 });
        A.burst(x, 0.3, z, 20, r * 1.5, 12, 1.2, 0.12, 0xffffff, { drag: 1.5, grav: 4 });
        R.emit(x, 0.1, z, 0, 0, 0, 0.7, r * 0.5, 0xffd23f, { grow: 4 });
        R.emit(x, 0.1, z, 0, 0, 0, 0.9, r * 0.3, 0xffffff, { grow: 6 });
        break;
      }
      case 'flame': {
        const a = v.a ?? 0;
        const r = v.r ?? 4;
        const many = g.units.length > 12 ? 12 / g.units.length : 1;
        for (let k = 0; k < 4; k++) {
          if (k > 1 && Math.random() > many) continue;
          const aa = a + (Math.random() - 0.5) * 0.9;
          const sp = r * (2.2 + Math.random());
          G.emit(x + Math.sin(a) * 0.6, 0.5, z + Math.cos(a) * 0.6, Math.sin(aa) * sp, 0.6, Math.cos(aa) * sp, 0.34, 0.15 * (1 + g.star * 0.1), k === 0 ? 0xfff27a : k === 1 ? 0xffa020 : 0xff5020, {
            grow: 3,
            drag: 2.5,
          });
        }
        A.emit(x + Math.sin(a) * 0.7, 0.7, z + Math.cos(a) * 0.7, Math.sin(a) * 3, 0, Math.cos(a) * 3, 0.08, 0.3, 0xffd080);
        if (Math.random() < 0.3 * many) S.emit(x + Math.sin(a) * r * 0.6, 0.8, z + Math.cos(a) * r * 0.6, Math.sin(a) * 2, 1, Math.cos(a) * 2, 0.6, 0.25, 0x5a5050, { grow: 2 });
        break;
      }
      case 'nuke': {
        const r = v.r ?? 15;
        for (let k = 0; k < 3; k++) R.emit(x, 0.15, z, 0, 0, 0, 0.5 + k * 0.2, 1, [0xffffff, 0xffd23f, 0xff7a1a][k], { grow: r * (0.7 + k * 0.15) });
        G.burst(x, 0.5, z, 70, r * 1.5, 4, 0.7, 0.4, [0xffffff, 0xffd23f, 0xff7a1a], { drag: 1.5 });
        // світіння в центрі вибуху — тепле й невелике: велике біле на весь кадр сліпило
        A.emit(x, 1, z, 0, 0, 0, 0.3, r * 0.3, 0xffb860);
        break;
      }
      case 'lost':
        if (this.corpses.length < 40) this.corpses.push({ x, z, face: Math.random() * Math.PI * 2, t: 0 });
        D.burst(x, 0.6, z, 8, 4, 6, 0.8, 0.16 * (v.r ?? 1), [v.color ?? 0xffffff, 0xff4040], { grav: 20, spin: 10 });
        S.burst(x, 0.5, z, 4, 2, 1, 0.5, 0.25, 0xffffff, { grow: 1.5, drag: 3 });
        break;
      case 'pickup':
        G.burst(x, 0.6, z, 22, 6, 7, 0.7, 0.18, [v.color ?? 0xffffff, 0xffd23f, 0xffffff], { drag: 2 });
        A.burst(x, 0.6, z, 12, 5, 8, 0.6, 0.12, 0xffffff, { drag: 2 });
        R.emit(x, 0.1, z, 0, 0, 0, 0.5, 0.8, v.color ?? 0xffffff, { grow: 4 });
        break;
      case 'slam': {
        const r = v.r ?? 3;
        R.emit(x, 0.1, z, 0, 0, 0, 0.45, r * 0.8, 0xff5a3a, { grow: 0.6 });
        D.burst(x, 0.2, z, 16, r * 2, 7, 0.8, 0.2, [0x8a6a4a, 0x6a5038], { grav: 20, spin: 8 });
        S.burst(x, 0.2, z, 8, r * 2, 0.5, 0.7, 0.4, 0xc8b8a0, { grow: 2, drag: 3 });
        this.decals.add(x, z, r * 0.6, 0x5a4636, 6, 0.3);
        break;
      }
      case 'rock': {
        const r = v.r ?? 2;
        D.burst(x, 0.3, z, 14, r * 2.5, 7, 0.9, 0.22, [0x8a6a4a, 0x6a5038, 0xa08060], { grav: 22, spin: 10 });
        S.burst(x, 0.2, z, 8, r * 2, 0.8, 0.7, 0.4, 0xc8b8a0, { grow: 2, drag: 3 });
        R.emit(x, 0.1, z, 0, 0, 0, 0.35, r * 0.6, 0xc8a080, { grow: 1.5 });
        this.decals.add(x, z, r * 0.7, 0x5a4636, 7, 0.3);
        break;
      }
      case 'land': {
        // Бос гепнувся з неба
        const r = v.r ?? 4;
        for (let k = 0; k < 2; k++) R.emit(x, 0.1, z, 0, 0, 0, 0.5 + k * 0.2, r * 0.5, k ? 0xffffff : 0xff5a3a, { grow: 2.5 + k });
        D.burst(x, 0.3, z, 30, r * 2.5, 9, 1.1, 0.25, [0x8a6a4a, 0x6a5038, v.color ?? 0xffffff], { grav: 22, spin: 10 });
        S.burst(x, 0.3, z, 16, r * 2.5, 1, 0.9, 0.55, 0xd8c8b0, { grow: 2, drag: 2.5 });
        this.decals.add(x, z, r * 0.6, 0x5a4636, 12, 0.3);
        break;
      }
      case 'spawn': {
        // Вилазить із землі: грудки й кільце
        const r = v.r ?? 1;
        D.burst(x, 0.2, z, 6, 3, 5, 0.6, 0.12 * r, [0x6a5038, 0x8a6a4a], { grav: 20, spin: 8 });
        S.burst(x, 0.2, z, 4, 2, 0.6, 0.5, 0.3 * r, 0xc8b8a0, { grow: 1.5, drag: 3 });
        R.emit(x, 0.08, z, 0, 0, 0, 0.35, 0.5 * r, v.color ?? 0xffffff, { grow: 2 });
        break;
      }
      case 'enrage': {
        const r = v.r ?? 3;
        R.emit(x, 0.15, z, 0, 0, 0, 0.6, r * 0.5, 0xff2a2a, { grow: 5 });
        R.emit(x, 0.15, z, 0, 0, 0, 0.8, r * 0.3, 0xffffff, { grow: 7 });
        G.burst(x, r * 0.6, z, 30, 8, 6, 0.7, 0.3, [0xff3a2a, 0xff8a2a, 0xffffff], { drag: 2 });
        break;
      }
      case 'shellHit': {
        const r = v.r ?? 1;
        A.burst(x, 0.5 * r, z, 6, 6, 4, 0.2, 0.09, [0xffffff, 0xfff2a0], { drag: 3, grav: 10 });
        G.emit(x, 0.6 * r, z, 0, 0, 0, 0.08, 0.4 * r, 0xffffff);
        break;
      }
      case 'strike':
        for (let k = 0; k < 10; k++) A.emit(x, k * 0.9, z, 0, 0, 0, 0.18, 0.4, k % 2 ? 0xffffff : 0xfff27a);
        R.emit(x, 0.1, z, 0, 0, 0, 0.35, 0.5, 0xfff27a, { grow: 3 });
        this.decals.add(x, z, 0.8, 0x2a2a3a, 5, 0.4);
        break;
      case 'dust': {
        const r = Math.min(2.5, (v.r ?? 1) * 0.6);
        const a = g.moveAngle + Math.PI + (Math.random() - 0.5);
        S.emit(x + Math.sin(a) * r, 0.15, z + Math.cos(a) * r, 0, 0.5, 0, 0.5, 0.2, this.dustColor(g.biome), { grow: 1.8 });
        break;
      }
      case 'ring':
        R.emit(x, 0.12, z, 0, 0, 0, 0.6, (v.r ?? 3) * 0.4, v.color ?? 0xffffff, { grow: 2.5 });
        G.burst(x, 0.4, z, 16, (v.r ?? 3) * 1.5, 3, 0.5, 0.14, v.color ?? 0xffffff, { drag: 3 });
        break;
    }
  }

  /** Мить смерті: що розлітається одразу (решта — у deathEnd, коли анімація скінчиться) */
  private deathStart(v: Vfx, g: Game): void {
    const { x, z } = v;
    const s = v.r ?? 1;
    const col = v.color ?? 0xffffff;
    const kind = v.kind ?? 'grunt';
    const many = g.enemies.length > 300 ? 0.5 : 1;
    // Удар: яскравий спалах, «поп»-кільце і іскри — кожне вбивство відчутне
    this.add.emit(x, 0.5 * s, z, 0, 0, 0, 0.14, 0.9 * s, 0xffffff);
    this.add.burst(x, 0.6 * s, z, Math.round(6 * many), 6, 4, 0.3, 0.1, [0xffffff, col], { drag: 4, grav: 6 });
    if (many === 1) this.rings.emit(x, 0.1, z, 0, 0, 0, 0.28, 0.35 * s, 0xffffff, { grow: 5 });
    if (v.elite) {
      this.add.burst(x, 0.8 * s, z, 24, 7, 8, 0.9, 0.14, [0xffd23f, 0xffffff], { drag: 2, grav: 6 });
      this.rings.emit(x, 0.1, z, 0, 0, 0, 0.5, s * 0.6, 0xffd23f, { grow: 4 });
    }
    if (v.cause === 'fire' && kind !== 'bomber') {
      this.glow.burst(x, 0.5 * s, z, 6, 3, 3, 0.5, 0.2 * s, [0xffa020, 0xff5020, 0xfff27a], { drag: 3, grow: 0.5 });
      return;
    }
    if (v.cause === 'zap' && kind !== 'bomber') {
      this.add.burst(x, 0.5 * s, z, 6, 6, 3, 0.18, 0.12, 0x7ff0ff, { drag: 5 });
      return;
    }
    switch (kind) {
      case 'grunt':
        // Розколюється на шматки: тіло, роги, око
        this.debris.burst(x, 0.5 * s, z, Math.round(8 * many), 5, 7, 0.9, 0.18 * s, [col, col, 0x5a3088], { grav: 22, spin: 12 });
        this.debris.burst(x, 0.9 * s, z, 2, 4, 6, 0.9, 0.1 * s, HORN_C, { grav: 22, spin: 14 });
        this.drops.emit(x, 0.7 * s, z, (Math.random() - 0.5) * 4, 6, (Math.random() - 0.5) * 4, 0.9, 0.1 * s, 0xffffff, { grav: 20 });
        // Пляма бліда й коротка — інакше поле вкривається кольоровим «конфеті»
        this.decals.add(x, z, 0.55 * s, col, 4, 0.4);
        break;
      case 'splitter':
      case 'mini':
        // Розквашується: краплі желе й калюжа
        this.drops.burst(x, 0.4 * s, z, Math.round(10 * many), 5, 5, 0.8, 0.11 * s, [col, 0xbfeaff, col], { grav: 18 });
        this.decals.add(x, z, 1.0 * s, col, 6, 0.5);
        break;
      case 'runner':
        this.add.burst(x, 0.5 * s, z, 4, 4, 3, 0.2, 0.1, 0xffffff, { drag: 4 });
        break;
      case 'brute':
        this.smoke.emit(x, 0.6 * s, z, 0, 0.5, 0, 0.4, 0.4 * s, 0xffffff, { grow: 1 });
        break;
      case 'spitter':
        break;
      case 'bomber':
        this.debris.burst(x, 0.5, z, 8, 6, 7, 0.9, 0.14, [0x2b2b33, 0x55555f, col], { grav: 22, spin: 14 });
        break;
      case 'charger':
        this.debris.burst(x, 0.4 * s, z, 3, 3, 5, 0.7, 0.12 * s, HORN_C, { grav: 20, spin: 10 });
        break;
      case 'turtle':
        this.add.burst(x, 0.5 * s, z, 5, 5, 3, 0.2, 0.1, 0xfff2a0, { drag: 4 });
        break;
    }
    if (v.cause === 'blast' && kind !== 'splitter' && kind !== 'mini') this.decals.add(x, z, 0.5 * s, col, 4, 0.4);
  }

  private dustColor(biome: number): number {
    return [0xd8e6c0, 0xf0d9a0, 0xffffff, 0x8a7070][biome] ?? 0xffffff;
  }

  private finish(mesh: THREE.InstancedMesh, count: number): void {
    mesh.count = count;
    upload(mesh.instanceMatrix, count);
    upload(mesh.instanceColor, count);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}

/** Монетки летять від убитого ворога в гаманець (лічильник угорі) — видно кожну здобич */
class CoinFly {
  private items: { el: HTMLElement; t: number; dur: number; on: boolean; x0: number; y0: number; x1: number; y1: number; dx: number; up: number }[] = [];
  private box: HTMLElement;
  private target: HTMLElement | null = null;

  constructor(parent: HTMLElement) {
    this.box = document.createElement('div');
    this.box.className = 'cflies';
    parent.appendChild(this.box);
    for (let i = 0; i < 64; i++) {
      const el = document.createElement('i');
      el.className = 'coin cfly';
      el.style.display = 'none';
      this.box.appendChild(el);
      this.items.push({ el, t: 0, dur: 0.6, on: false, x0: 0, y0: 0, x1: 0, y1: 0, dx: 0, up: 0 });
    }
  }

  /** Монета вилетіла з точки (x, y) екрана */
  spawn(x: number, y: number): void {
    const target = this.target ?? (document.querySelector('.hud:not(.off) .pill.coins') as HTMLElement | null);
    if (!target) return;
    const it = this.items.find((i) => !i.on);
    if (!it) return;
    const r = target.getBoundingClientRect();
    it.on = true;
    // Кілька монет з одного ворога вилітають майже разом, але не злипаються
    it.t = -Math.random() * 0.12;
    it.x0 = x + (Math.random() - 0.5) * 24;
    it.y0 = y + (Math.random() - 0.5) * 16;
    it.x1 = r.left + 16;
    it.y1 = r.top + r.height / 2;
    it.dx = (Math.random() - 0.5) * 140;
    it.up = 40 + Math.random() * 50;
    it.dur = 0.45 + Math.min(0.35, Math.hypot(it.x1 - it.x0, it.y1 - it.y0) / 2400);
    it.el.style.display = 'none';
  }

  update(dt: number): void {
    this.target = document.querySelector('.hud:not(.off) .pill.coins') as HTMLElement | null;
    for (const it of this.items) {
      if (!it.on) continue;
      it.t += dt;
      if (it.t < 0) continue;
      if (!this.target) {
        it.on = false;
        it.el.style.display = 'none';
        continue;
      }
      it.el.style.display = '';
      // Спершу вистрибує вгору з ворога, потім дугою в гаманець, розганяючись
      const k = Math.min(1, it.t / it.dur);
      const e = k * k * k;
      const x = it.x0 + (it.x1 - it.x0) * e + it.dx * Math.sin(k * Math.PI) * 0.5;
      const y = it.y0 + (it.y1 - it.y0) * e - Math.sin(Math.min(1, k * 1.6) * Math.PI) * it.up;
      const sc = k < 0.12 ? 0.3 + k * 8 : 1.26 - k * 0.5;
      it.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${sc.toFixed(2)}) rotate(${(k * 540).toFixed(0)}deg)`;
      if (k >= 1) {
        it.on = false;
        it.el.style.display = 'none';
        this.target.classList.remove('bump');
        void this.target.offsetWidth;
        this.target.classList.add('bump');
      }
    }
  }
}

/** Числа шкоди: пул DOM-елементів над canvas, позиція — проєкція точки світу */
class FloatNums {
  private items: { el: HTMLElement; t: number; life: number; x: number; y: number; z: number; on: boolean; dx: number }[] = [];
  private p = new THREE.Vector3();

  constructor(parent: HTMLElement) {
    const box = document.createElement('div');
    box.className = 'nums';
    parent.appendChild(box);
    for (let i = 0; i < 48; i++) {
      const el = document.createElement('span');
      el.style.display = 'none';
      box.appendChild(el);
      this.items.push({ el, t: 0, life: 0.7, x: 0, y: 0, z: 0, on: false, dx: 0 });
    }
  }

  add(n: Num): void {
    // Вільний слот або найстаріший
    let it = this.items.find((i) => !i.on);
    if (!it) {
      if (n.kind === 'hit') return;
      it = this.items.reduce((a, b) => (a.t > b.t ? a : b));
    }
    it.on = true;
    it.t = 0;
    it.life = n.kind === 'crit' ? 0.9 : 0.65;
    it.x = n.x + (Math.random() - 0.5) * 0.5;
    it.y = n.y;
    it.z = n.z;
    it.dx = (Math.random() - 0.5) * 30;
    it.el.className = `num ${n.kind}`;
    it.el.textContent = (n.kind === 'heal' ? '+' : '') + fmt(Math.max(1, n.v)) + (n.kind === 'crit' ? '!' : '');
    it.el.style.display = '';
  }

  update(dt: number, cam: THREE.Camera): void {
    const w = innerWidth / 2;
    const h = innerHeight / 2;
    for (const it of this.items) {
      if (!it.on) continue;
      it.t += dt;
      if (it.t >= it.life) {
        it.on = false;
        it.el.style.display = 'none';
        continue;
      }
      const k = it.t / it.life;
      this.p.set(it.x, it.y + k * 1.2, it.z).project(cam);
      const sx = (this.p.x + 1) * w + it.dx * k;
      const sy = (1 - this.p.y) * h;
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.7 : 1.3 - Math.min(0.3, (k - 0.15) * 1.5);
      it.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%) scale(${pop.toFixed(2)})`;
      it.el.style.opacity = k > 0.7 ? String(1 - (k - 0.7) / 0.3) : '1';
    }
  }
}
