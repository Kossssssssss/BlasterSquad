// Скелетна анімація для сотень юнітів: кліпи glTF запікаються в текстуру (позиції вершин кожного кадру),
// а малює все InstancedMesh — один draw call на модель, як раніше з примітивами.
// Нормалі не запікаються: матеріал flatShading рахує їх з похідних у фрагментному шейдері (low-poly вигляд).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface ClipSpec {
  /** Назва кліпу в glTF */
  src: string;
  fps?: number;
  loop?: boolean;
  /** Обрізати кліп (с) */
  dur?: number;
}
export interface BakeOpts {
  clips: Record<string, ClipSpec>;
  /** Висота моделі у світі (за першим кадром першого кліпу) */
  height: number;
  /** Матеріали, які фарбуються кольором команди (яскравість зберігається) */
  team?: string[];
  /** Вузли/меші, яких не брати (напр. зброя в руці) */
  skip?: string[];
  /** Вузол, чию матрицю записати на кожен кадр (кріплення зброї) */
  socket?: string;
  /** Перефарбувати матеріали: назва → колір */
  recolor?: Record<string, number>;
}
export interface Clip {
  start: number;
  count: number;
  fps: number;
  loop: boolean;
  dur: number;
}
export interface Baked {
  geo: THREE.BufferGeometry;
  tex: THREE.DataTexture;
  verts: number;
  clips: Record<string, Clip>;
  /** Матриця кріплення (у просторі моделі) на кожен кадр */
  socket?: THREE.Matrix4[];
  /** Кадр для кріплення, коли кліп не той (напр. для смерті) */
  height: number;
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const TEX_W = 2048;

export async function loadGltf(url: string) {
  return loader.loadAsync(url);
}

/** Завантажити glTF і запекти кліпи */
export async function bake(url: string, o: BakeOpts): Promise<Baked> {
  const gltf = await loader.loadAsync(url);
  return bakeScene(gltf.scene, gltf.animations, o);
}

export function bakeScene(root: THREE.Object3D, animations: THREE.AnimationClip[], o: BakeOpts): Baked {
  const skip = new Set(o.skip ?? []);
  const meshes: THREE.Mesh[] = [];
  root.traverse((n) => {
    if (skip.has(n.name)) {
      n.visible = false;
      return;
    }
    if ((n as THREE.Mesh).isMesh && !hiddenUp(n, skip)) meshes.push(n as THREE.Mesh);
  });
  // Зведена геометрія: позиції (для bbox), колір матеріалу, номер вершини, маска команди
  let verts = 0;
  for (const m of meshes) verts += m.geometry.attributes.position.count;
  const color = new Float32Array(verts * 3);
  const team = new Float32Array(verts);
  const vid = new Float32Array(verts);
  const idx: number[] = [];
  const teamSet = new Set(o.team ?? []);
  let teamLum = 0;
  let off = 0;
  for (const m of meshes) {
    const g = m.geometry;
    const mat = m.material as THREE.MeshStandardMaterial;
    const c = new THREE.Color();
    const rc = o.recolor?.[mat.name];
    if (rc !== undefined) c.setHex(rc);
    else c.copy(mat.color ?? new THREE.Color(1, 1, 1));
    const isTeam = teamSet.has(mat.name);
    if (isTeam) teamLum = Math.max(teamLum, lum(c));
    const n = g.attributes.position.count;
    for (let i = 0; i < n; i++) {
      color.set([c.r, c.g, c.b], (off + i) * 3);
      vid[off + i] = off + i;
      team[off + i] = isTeam ? lum(c) || 0.001 : 0;
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < n; i++) idx.push(i + off);
    off += n;
  }
  // Маска — яскравість відносно найсвітлішого матеріалу команди (тіні складок лишаються)
  if (teamLum > 0) for (let i = 0; i < verts; i++) if (team[i] > 0) team[i] /= teamLum;

  // Кадри всіх кліпів підряд
  const clips: Record<string, Clip> = {};
  let frames = 0;
  const specs = Object.entries(o.clips).map(([name, s]) => {
    const clip = animations.find((a) => a.name === s.src);
    if (!clip) throw new Error(`clip ${s.src} not in ${root.name}`);
    const fps = s.fps ?? 24;
    const dur = Math.min(s.dur ?? clip.duration, clip.duration);
    const loop = s.loop ?? true;
    // Кільце: останній кадр = перший, тож не дублюємо його
    const count = Math.max(1, Math.round(dur * fps) + (loop ? 0 : 1));
    clips[name] = { start: frames, count, fps, loop, dur };
    frames += count;
    return { name, clip, fps, count };
  });

  const total = frames * verts;
  const texH = Math.ceil(total / TEX_W);
  const data = new Float32Array(TEX_W * texH * 4);
  const mixer = new THREE.AnimationMixer(root);
  const v = new THREE.Vector3();
  const inv = new THREE.Matrix4();
  const socketNode = o.socket ? root.getObjectByName(o.socket) : undefined;
  const socket: THREE.Matrix4[] = [];
  let k = 1;
  let minY = 0;
  let cx = 0;
  let cz = 0;
  const raw: Float32Array[] = [];
  for (const sp of specs) {
    mixer.stopAllAction();
    const act = mixer.clipAction(sp.clip);
    act.reset().play();
    for (let f = 0; f < sp.count; f++) {
      mixer.setTime(Math.min(f / sp.fps, sp.clip.duration - 1e-4));
      root.updateMatrixWorld(true);
      inv.copy(root.matrixWorld).invert();
      const buf = new Float32Array(verts * 3);
      let o2 = 0;
      for (const m of meshes) {
        const n = m.geometry.attributes.position.count;
        const sk = (m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh) : null;
        for (let i = 0; i < n; i++) {
          if (sk) sk.getVertexPosition(i, v);
          else v.fromBufferAttribute(m.geometry.attributes.position as THREE.BufferAttribute, i);
          v.applyMatrix4(m.matrixWorld).applyMatrix4(inv);
          buf[(o2 + i) * 3] = v.x;
          buf[(o2 + i) * 3 + 1] = v.y;
          buf[(o2 + i) * 3 + 2] = v.z;
        }
        o2 += n;
      }
      raw.push(buf);
      if (socketNode) socket.push(new THREE.Matrix4().multiplyMatrices(inv, socketNode.matrixWorld));
    }
  }
  // Масштаб і центр — за першим кадром: ноги на землі, центр над (0, 0)
  {
    const b = raw[0];
    let lo = Infinity;
    let hi = -Infinity;
    let sx = 0;
    let sz = 0;
    for (let i = 0; i < verts; i++) {
      lo = Math.min(lo, b[i * 3 + 1]);
      hi = Math.max(hi, b[i * 3 + 1]);
      sx += b[i * 3];
      sz += b[i * 3 + 2];
    }
    k = o.height / Math.max(1e-6, hi - lo);
    minY = lo;
    cx = sx / verts;
    cz = sz / verts;
  }
  const norm = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-cx, -minY, -cz));
  raw.forEach((b, f) => {
    const base = f * verts * 4;
    for (let i = 0; i < verts; i++) {
      data[base + i * 4] = (b[i * 3] - cx) * k;
      data[base + i * 4 + 1] = (b[i * 3 + 1] - minY) * k;
      data[base + i * 4 + 2] = (b[i * 3 + 2] - cz) * k;
      data[base + i * 4 + 3] = 1;
    }
  });
  for (const m of socket) m.premultiply(norm);

  const tex = new THREE.DataTexture(data, TEX_W, texH, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  const geo = new THREE.BufferGeometry();
  // Позиція — перший кадр (для bbox і frustum culling; самі вершини береться з текстури)
  const pos = new Float32Array(verts * 3);
  for (let i = 0; i < verts; i++) pos.set([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]], i * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geo.setAttribute('vid', new THREE.BufferAttribute(vid, 1));
  geo.setAttribute('team', new THREE.BufferAttribute(team, 1));
  geo.setIndex(idx);
  // Межі з запасом: кліпи (смерть, стрибок) виходять за перший кадр
  geo.computeBoundingSphere();
  geo.boundingSphere!.radius *= 1.6;
  mixer.stopAllAction();
  return { geo, tex, verts, clips, socket: socketNode ? socket : undefined, height: o.height };
}

function hiddenUp(n: THREE.Object3D, skip: Set<string>): boolean {
  for (let p = n.parent; p; p = p.parent) if (skip.has(p.name)) return true;
  return false;
}

const lum = (c: THREE.Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;

/** Номер кадру кліпу: f0, f1 і частка між ними */
export function frameOf(c: Clip, time: number, out: [number, number, number]): [number, number, number] {
  let f = time * c.fps;
  if (c.loop) {
    f %= c.count;
    if (f < 0) f += c.count;
    const a = Math.floor(f);
    out[0] = c.start + a;
    out[1] = c.start + ((a + 1) % c.count);
    out[2] = f - a;
  } else {
    f = Math.max(0, Math.min(c.count - 1, f));
    const a = Math.floor(f);
    out[0] = c.start + a;
    out[1] = c.start + Math.min(c.count - 1, a + 1);
    out[2] = f - a;
  }
  return out;
}

/**
 * Інстанси запеченої моделі. Для кожного: матриця, кадр (два сусідні + змішування),
 * накладний колір (rgb + сила: спалах, лід, золото еліти) і колір команди.
 */
export class AnimMesh {
  readonly mesh: THREE.InstancedMesh;
  n = 0;
  private frame: THREE.InstancedBufferAttribute;
  private tint: THREE.InstancedBufferAttribute;
  private teamCol: THREE.InstancedBufferAttribute;
  private fr: [number, number, number] = [0, 0, 0];

  constructor(
    readonly baked: Baked,
    max: number,
    opts: { emissive?: number; rim?: number } = {},
  ) {
    const geo = baked.geo.clone();
    this.frame = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.teamCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
    for (const a of [this.frame, this.tint, this.teamCol]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFrame', this.frame);
    geo.setAttribute('aTint', this.tint);
    geo.setAttribute('aTeam', this.teamCol);
    const mat = vatMaterial(baked, opts.emissive ?? 0, opts.rim ?? 0);
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** Додати інстанс; повертає номер або -1, якщо місця немає */
  put(m: THREE.Matrix4, clip: string, time: number, tint?: THREE.Color, tintA = 0, team?: THREE.Color): number {
    const i = this.n;
    if (i >= this.mesh.instanceMatrix.count) return -1;
    this.mesh.setMatrixAt(i, m);
    const c = this.baked.clips[clip] ?? Object.values(this.baked.clips)[0];
    frameOf(c, time, this.fr);
    this.frame.setXYZ(i, this.fr[0], this.fr[1], this.fr[2]);
    if (tint && tintA > 0) this.tint.setXYZW(i, tint.r, tint.g, tint.b, tintA);
    else this.tint.setXYZW(i, 0, 0, 0, 0);
    if (team) this.teamCol.setXYZ(i, team.r, team.g, team.b);
    this.n++;
    return i;
  }

  /** Матриця кріплення для кадру, який щойно поставили (найближчий кадр) */
  socketAt(): THREE.Matrix4 | undefined {
    const s = this.baked.socket;
    if (!s) return undefined;
    return s[this.fr[2] < 0.5 ? this.fr[0] : this.fr[1]];
  }

  finish(): void {
    this.mesh.count = this.n;
    if (this.n === 0) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const a of [this.frame, this.tint, this.teamCol]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
    this.n = 0;
  }
}

/** rim — темний контур по краях силуету (0..1): вороги не зливаються з травою й піском */
function vatMaterial(b: Baked, emissive: number, rim: number): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uVat = { value: b.tex };
    sh.uniforms.uVerts = { value: b.verts };
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform highp sampler2D uVat;
uniform int uVerts;
attribute float vid;
attribute float team;
attribute vec3 aFrame;
attribute vec4 aTint;
attribute vec3 aTeam;
vec3 vatAt(float f) {
  int i = int(f + 0.5) * uVerts + int(vid + 0.5);
  int w = textureSize(uVat, 0).x;
  return texelFetch(uVat, ivec2(i % w, i / w), 0).xyz;
}`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = mix(vatAt(aFrame.x), vatAt(aFrame.y), aFrame.z);')
      .replace(
        '#include <color_vertex>',
        `vColor = vec4(1.0);
vColor.rgb = color.rgb;
if (team > 0.0) vColor.rgb = aTeam * team;
vColor.rgb = mix(vColor.rgb, aTint.rgb, aTint.a);`,
      );
    if (rim > 0)
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
{
  vec3 nv = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  float r = 1.0 - abs(dot(nv, normalize(vViewPosition)));
  gl_FragColor.rgb *= 1.0 - ${rim.toFixed(3)} * smoothstep(0.5, 0.92, r);
}`,
      );
  };
  mat.customProgramCacheKey = () => `vat-${rim}`;
  return mat;
}

/** Накопичення накладного кольору: послідовні lerp(колір, сила) як у THREE.Color.lerp, але без базового кольору */
export class Tint {
  readonly c = new THREE.Color();
  a = 0;
  reset(): this {
    this.a = 0;
    this.c.setRGB(0, 0, 0);
    return this;
  }
  lerp(col: THREE.Color | number, k: number): this {
    if (k <= 0) return this;
    k = Math.min(1, k);
    const x = typeof col === 'number' ? TMP.setHex(col) : col;
    const a2 = 1 - (1 - this.a) * (1 - k);
    // T' = (T·A·(1−k) + X·k) / A'
    this.c.multiplyScalar((this.a * (1 - k)) / a2).add(TMP2.copy(x).multiplyScalar(k / a2));
    this.a = a2;
    return this;
  }
  /** Повністю замінити колір (як Color.set) */
  set(col: THREE.Color | number): this {
    this.c.set(col as THREE.Color);
    this.a = 1;
    return this;
  }
}
const TMP = new THREE.Color();
const TMP2 = new THREE.Color();
