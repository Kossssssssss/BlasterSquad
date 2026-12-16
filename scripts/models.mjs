// Готує 3D-моделі для гри з сирих паків Quaternius (CC0) в art/raw/models → src/assets/models:
// лишає лише потрібні кліпи, прибирає нормалі (у грі flatShading), зварює вершини, квантує й стискає meshopt.
// Запуск: node scripts/models.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, quantize, resample, simplify, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { mkdirSync, statSync } from 'node:fs';

const RAW = 'art/raw/models';
const OUT = 'src/assets/models';

/** Кліпи за родиною моделей (назва в glTF) */
const FAMILY = {
  soldier: ['Run_Shoot', 'Idle_Shoot', 'Idle', 'Death', 'HitReact', 'Wave'],
  blob: ['Walk', 'Bite_Front', 'HitRecieve', 'Death', 'Idle', 'Jump'],
  flying: ['Fast_Flying', 'Headbutt', 'HitReact', 'Death', 'Flying_Idle', 'Punch'],
  standing: ['Run', 'Punch', 'HitReact', 'Death'],
  gun: [],
};

const MODELS = [
  ['soldier', 'toon_shooter/Character_Soldier_Gun.glb', 'soldier'],
  // Зброя (без анімацій)
  ...['Pistol', 'SMG', 'AK', 'Shotgun', 'Short_Cannon', 'Rocket_Launcher', 'Grenade_Launcher', 'Sniper_2', 'Sniper', 'Revolver'].map((g) => [
    'gun_' + g.toLowerCase(),
    `toon_shooter/${g}.glb`,
    'gun',
  ]),
  // Монстри: файл → родина за префіксом
  ...[
    'blob_Alien', 'flying_Armabee', 'blob_PinkBlob', 'standing_Yeti', 'blob_Cactoro', 'blob_Mushnub', 'standing_BlueDemon', 'blob_GreenSpikyBlob',
    'standing_Alien', 'flying_Armabee_Evolved', 'blob_Mushnub_Evolved', 'standing_Orc_Skull', 'flying_Ghost_Skull', 'standing_Cactoro',
    'standing_Dino', 'blob_Cat', 'standing_Fish', 'blob_Yeti', 'standing_Ninja', 'flying_Dragon', 'standing_Monkroose', 'standing_Demon',
    'flying_Glub_Evolved', 'blob_Wizard', 'flying_Demon', 'flying_Dragon_Evolved',
  ].map((f) => ['m_' + f.toLowerCase(), `monsters/${f}.glb`, f.split('_')[0]]),
];

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
mkdirSync(OUT, { recursive: true });
let total = 0;
for (const [name, src, fam] of MODELS) {
  const doc = await io.read(`${RAW}/${src}`);
  const keep = FAMILY[fam];
  // Анімація при dispose() лишає свої семплери (і з ними всі ключі) — прибираємо їх явно
  const drop = (a) => {
    for (const c of a.listChannels()) c.dispose();
    for (const s of a.listSamplers()) s.dispose();
    a.dispose();
  };
  for (const a of doc.getRoot().listAnimations()) if (!keep.includes(a.getName())) drop(a);
  // Канали, що не рухаються (стала = поза спокою), і пальці (на екрані їх не видно) — геть: це більшість ваги файлу
  for (const a of doc.getRoot().listAnimations())
    for (const c of a.listChannels()) {
      const node = c.getTargetNode();
      const path = c.getTargetPath();
      if (/^(Pinky|Middle|Index|Thumb|Ring)\d/.test(node?.getName() ?? '') && !/Index1\.R/.test(node.getName())) {
        c.getSampler().dispose();
        c.dispose();
        continue;
      }
      const out = c.getSampler().getOutput();
      const rest = path === 'translation' ? node.getTranslation() : path === 'rotation' ? node.getRotation() : path === 'scale' ? node.getScale() : null;
      if (!rest) continue;
      const n = out.getCount();
      const el = [];
      let still = true;
      for (let i = 0; i < n && still; i++) {
        out.getElement(i, el);
        for (let j = 0; j < el.length; j++) if (Math.abs(el[j] - rest[j]) > 1e-4) still = false;
      }
      if (still) {
        c.getSampler().dispose();
        c.dispose();
      }
    }
  for (const m of doc.getRoot().listMeshes())
    for (const p of m.listPrimitives()) {
      p.setAttribute('NORMAL', null);
      p.setAttribute('TEXCOORD_0', null);
    }
  for (const t of doc.getRoot().listTextures()) t.dispose();
  // Пістолет у руці солдата — лише кріплення для зброї: меш геть, вузол (з його матрицею) лишається
  for (const n of doc.getRoot().listNodes()) if (fam === 'soldier' && n.getName() === 'Pistol') n.setMesh(null);
  // Спрощення: бійців на екрані до 256 — кожен трикутник множиться; дрібні деталі на такому розмірі не видно
  const ratio = { soldier: 0.3, gun: 0.35, blob: 0.6, flying: 0.5, standing: 0.4 }[fam] ?? 0.5;
  await doc.transform(
    prune({ keepLeaves: true }),
    dedup(),
    resample(),
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.004, lockBorder: false }),
    quantize(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  const dst = `${OUT}/${name}.glb`;
  await io.write(dst, doc);
  const kb = statSync(dst).size / 1024;
  total += kb;
  console.log(name.padEnd(28), kb.toFixed(0).padStart(5), 'KB');
}
console.log('total', (total / 1024).toFixed(2), 'MB');
