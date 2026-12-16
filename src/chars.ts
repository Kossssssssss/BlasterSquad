// Персонажі 2.0: моделі Quaternius (CC0) — Toon Shooter Game Kit (солдат, зброя) і Ultimate Monsters (вороги, боси).
// Моделі готує scripts/models.mjs; анімації запікаються при завантаженні (anim.ts).
import * as THREE from 'three';
import { bake, loadGltf, type Baked, type ClipSpec } from './anim';
import type { BossId, EKind, GunId } from './config';

const urls = import.meta.glob('./assets/models/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const url = (name: string) => {
  const u = urls[`./assets/models/${name}.glb`];
  if (!u) throw new Error('no model ' + name);
  return u;
};

/** Наші назви кліпів → кліпи родини моделей */
export type ClipName = 'walk' | 'attack' | 'hit' | 'death' | 'idle';
type Family = 'blob' | 'flying' | 'standing';
const FAMILY_CLIPS: Record<Family, Record<ClipName, ClipSpec>> = {
  blob: {
    walk: { src: 'Walk' },
    attack: { src: 'Bite_Front', loop: false },
    hit: { src: 'HitRecieve', loop: false },
    death: { src: 'Death', loop: false },
    idle: { src: 'Idle', fps: 12 },
  },
  flying: {
    walk: { src: 'Fast_Flying' },
    attack: { src: 'Headbutt', loop: false },
    hit: { src: 'HitReact', loop: false },
    death: { src: 'Death', loop: false },
    idle: { src: 'Flying_Idle', fps: 12 },
  },
  standing: {
    walk: { src: 'Run' },
    attack: { src: 'Punch', loop: false },
    hit: { src: 'HitReact', loop: false },
    death: { src: 'Death', loop: false },
    idle: { src: 'Run' },
  },
};

export interface CharDef {
  model: string;
  family: Family;
  /** Множник висоти (деякі моделі приземкуваті) */
  h?: number;
  /** Летить над землею */
  fly?: number;
}

/** Рядові вороги: свій силует під роль */
export const FOE_MODEL: Record<Exclude<EKind, 'mini'>, CharDef> = {
  grunt: { model: 'm_blob_alien', family: 'blob' },
  runner: { model: 'm_flying_armabee', family: 'flying', fly: 0.35 },
  splitter: { model: 'm_blob_pinkblob', family: 'blob' },
  brute: { model: 'm_standing_yeti', family: 'standing', h: 1.15 },
  spitter: { model: 'm_blob_cactoro', family: 'blob' },
  bomber: { model: 'm_blob_mushnub', family: 'blob' },
  charger: { model: 'm_standing_bluedemon', family: 'standing', h: 1.1 },
  turtle: { model: 'm_blob_greenspikyblob', family: 'blob' },
};

/** Кожен бос — своя модель */
export const BOSS_MODEL: Record<BossId, CharDef> = {
  grunt: { model: 'm_standing_alien', family: 'standing' },
  runner: { model: 'm_flying_armabee_evolved', family: 'flying', fly: 0.3 },
  splitter: { model: 'm_blob_pinkblob', family: 'blob' },
  bomber: { model: 'm_blob_mushnub_evolved', family: 'blob' },
  brute: { model: 'm_standing_orc_skull', family: 'standing' },
  phantom: { model: 'm_flying_ghost_skull', family: 'flying', fly: 0.4 },
  spitter: { model: 'm_standing_cactoro', family: 'standing' },
  charger: { model: 'm_standing_dino', family: 'standing' },
  twins: { model: 'm_blob_cat', family: 'blob' },
  turtle: { model: 'm_standing_fish', family: 'standing' },
  frost: { model: 'm_standing_yeti', family: 'standing' },
  baron: { model: 'm_standing_ninja', family: 'standing' },
  glacier: { model: 'm_blob_yeti', family: 'blob' },
  hydra: { model: 'm_flying_dragon', family: 'flying', fly: 0.35 },
  mammoth: { model: 'm_standing_monkroose', family: 'standing' },
  bull: { model: 'm_standing_demon', family: 'standing' },
  magma: { model: 'm_flying_glub_evolved', family: 'flying', fly: 0.3 },
  witch: { model: 'm_blob_wizard', family: 'blob' },
  volcano: { model: 'm_flying_demon', family: 'flying', fly: 0.35 },
  titan: { model: 'm_flying_dragon_evolved', family: 'flying', fly: 0.3 },
};

/** Висота рядового ворога при scale = 1 */
export const FOE_H = 1.15;
/** Висота бійця */
export const SOLDIER_H = 1.3;

const cache = new Map<string, Promise<Baked>>();
export function bakeChar(d: CharDef): Promise<Baked> {
  const key = d.model + ':' + (d.h ?? 1);
  let p = cache.get(key);
  if (!p) {
    p = bake(url(d.model), { clips: FAMILY_CLIPS[d.family], height: FOE_H * (d.h ?? 1) });
    cache.set(key, p);
  }
  return p;
}

export type SoldierClip = 'run' | 'shoot' | 'idle' | 'death' | 'hit' | 'wave';
export function bakeSoldier(): Promise<Baked> {
  return bake(url('soldier'), {
    clips: {
      run: { src: 'Run_Shoot' },
      shoot: { src: 'Idle_Shoot' },
      idle: { src: 'Idle', fps: 12 },
      death: { src: 'Death', loop: false },
      hit: { src: 'HitReact', loop: false },
      wave: { src: 'Wave', fps: 12 },
    },
    height: SOLDIER_H,
    team: ['Character_Main'],
    skip: ['Pistol'],
    socket: 'Pistol',
  });
}

/** Модель зброї на кожну гармату; recolor — фарбування для «фантастичних» гармат */
const GUN_MODEL: Record<GunId, { model: string; recolor?: Record<string, number>; scale?: number; glow?: number }> = {
  pistol: { model: 'gun_pistol' },
  smg: { model: 'gun_smg' },
  rifle: { model: 'gun_ak' },
  shotgun: { model: 'gun_shotgun' },
  flamer: { model: 'gun_short_cannon', recolor: { Grey: 0xd8541e, Grey2: 0x8a2a10, Wood: 0x3a2a20 }, scale: 1.1, glow: 0x441100 },
  bazooka: { model: 'gun_rocket_launcher' },
  minigun: { model: 'gun_grenade_launcher', scale: 1.15 },
  rail: { model: 'gun_sniper_2' },
  tesla: { model: 'gun_sniper', recolor: { Grey: 0x3ad8ff, Grey2: 0x1a5a8a, Wood: 0x20304a, DarkGrey: 0x101a2a }, glow: 0x0a3a55 },
  plasma: { model: 'gun_revolver', recolor: { Grey: 0xb05aff, Grey2: 0x5a2aa0, Wood: 0x2a1a40, DarkGrey: 0x18102a }, scale: 1.25, glow: 0x2a0a55 },
};

/**
 * Окремі glTF-гармати мають рукоять у (0,0,0) і ствол уздовж −x, а пістолет у руці моделі солдата —
 * у своєму вузлі (ствол уздовж +x, у 9.29 раза більший). Ця матриця переводить окрему гармату в простір того вузла.
 */
const GUN_FIX = new THREE.Matrix4()
  .makeTranslation(-0.2246, 0.4277, 0)
  .multiply(new THREE.Matrix4().makeRotationY(Math.PI))
  .multiply(new THREE.Matrix4().makeScale(9.29, 9.29, 9.29));

export interface GunGeo {
  geo: THREE.BufferGeometry;
  glow: number;
}
export async function loadGun(id: GunId): Promise<GunGeo> {
  const d = GUN_MODEL[id];
  const g = await loadGltf(url(d.model));
  const parts: THREE.BufferGeometry[] = [];
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((n) => {
    const m = n as THREE.Mesh;
    if (!m.isMesh) return;
    const geo = m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    const mat = m.material as THREE.MeshStandardMaterial;
    const c = new THREE.Color();
    const rc = d.recolor?.[mat.name];
    if (rc !== undefined) c.setHex(rc);
    else c.copy(mat.color);
    const n2 = geo.attributes.position.count;
    const col = new Float32Array(n2 * 3);
    for (let i = 0; i < n2; i++) col.set([c.r, c.g, c.b], i * 3);
    const out = new THREE.BufferGeometry();
    const p = geo.attributes.position;
    const pos = new Float32Array(n2 * 3);
    for (let i = 0; i < n2; i++) pos.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (geo.index) out.setIndex([...geo.index.array]);
    parts.push(out.index ? out.toNonIndexed() : out);
  });
  const { mergeGeometries } = await import('three/examples/jsm/utils/BufferGeometryUtils.js');
  const geo = mergeGeometries(parts)!;
  const s = d.scale ?? 1;
  geo.applyMatrix4(new THREE.Matrix4().makeScale(s, s, s)).applyMatrix4(GUN_FIX);
  return { geo, glow: d.glow ?? 0 };
}
