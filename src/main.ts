import './style.css';
import { audio, type Track } from './audio';
import { CFG, UPG } from './config';
import { Game } from './game';
import { Hud } from './hud';
import { loadLang, pickLang, T } from './i18n';
import { Input } from './input';
import { platform } from './platform';
import { loadSave, meta, persist, save, squadPower, stageCleared, stagePower } from './save';
import { Ui } from './ui';
import { View } from './view';
import { GUN_ICONS } from './icons';

// Параметри для тестів (лише в dev): ?units=150 (стартовий загін), ?stage=7, ?debug (fps), ?lang=uk
const DEV = import.meta.env.DEV;
const params = new URLSearchParams(location.search);
const num = (k: string) => (DEV && params.has(k) ? Number(params.get(k)) : undefined);
const debug = DEV && params.has('debug');

/** home — головний екран з прокачкою; levelup — вибір уміння; dying — загін упав, кілька секунд до підсумку */
const WORLD_MUSIC: Track[] = ['meadow', 'desert', 'tundra', 'lava'];

type State = 'home' | 'play' | 'pause' | 'levelup' | 'dying' | 'revive' | 'result';

async function boot() {
  platform.loadingStart();
  await platform.init();
  loadSave();
  if (num('stage')) save.stage = num('stage')!;
  await loadLang(pickLang(DEV ? params.get('lang') : null, platform.locale(), ...navigator.languages));
  audio.setMuted(save.muted);
  platform.onPortalMute((m) => audio.setPortalMuted(m));

  const app = document.getElementById('app')!;
  const view = new View(app);
  let state: State = 'home';
  /** Загін для наступної спроби — на головному екрані він стоїть у грі */
  const fresh = () => new Game({ stage: save.stage, units: num('units'), meta: meta() });
  let game = fresh();
  let lastBiome = game.biome;
  let dyingT = 0;
  let lastGain = 0;
  let revived = false;
  /** Гра стоїть під час реклами */
  let adPaused = false;

  const hud = new Hud(document.body, () => pause(), debug);
  const ui = new Ui(document.body, {
    resume: () => resume(),
    home: () => quit(),
    toggleSound: () => {
      save.muted = !save.muted;
      audio.setMuted(save.muted);
      persist();
    },
    bought: (_id, evolved) => {
      // Новий загін з новими рівнями — бійці «вискакують»
      game = fresh();
      for (const u of game.units) u.pop = 0.35;
      if (evolved) {
        // Пушка еволюціонувала — свято й показ нової зброї
        audio.play('unlock');
        platform.happytime();
        ui.newGun(game.gun, () => ui.show('home'));
      }
    },
    reset: () => {
      game = fresh();
      lastBiome = game.biome;
      hud.flash();
    },
    sfx: (n) => audio.play(n),
    pick: (id) => {
      game.applyPerk(id);
      if (game.pendingLevels > 0) openLevelup();
      else {
        ui.show(null);
        setState('play');
      }
    },
    done: (dbl) => void closeResult(dbl),
    revive: (yes) => void tryRevive(yes),
  }, GUN_ICONS);
  const canvas = view.renderer.domElement;
  const input = new Input(canvas, hud.joy);

  // Перший жест — дозволити звук (capture: і з кнопок інтерфейсу)
  const unlock = () => audio.unlock();
  addEventListener('pointerdown', unlock, true);
  addEventListener('keydown', unlock, true);

  // Торкнувся екрана (не кнопки) — гра почалась; палець одразу керує загоном
  canvas.addEventListener('pointerdown', () => {
    if (state === 'home') void startRun();
  });

  function setState(s: State) {
    state = s;
    view.menu = s === 'home';
    hud.visible = s !== 'home';
    platform.gameplay(s === 'play' || s === 'levelup' || s === 'dying');
    syncMusic();
  }

  /** Меню — своя музика, бій — трек світу, бос — окремий; після падіння загону — тиша під джингл */
  function syncMusic() {
    const fight = state === 'play' || state === 'levelup' || state === 'pause';
    audio.music(state === 'home' ? 'menu' : fight ? (game.phase === 'boss' ? 'boss' : WORLD_MUSIC[game.biome]) : null);
  }

  async function startRun() {
    if (state !== 'home') return;
    // Реклама між спробами (не частіше ніж раз на 2.5 хв; на Basic Launch — вимкнена)
    if (save.runs > 0) await platform.midgame();
    lastBiome = game.biome;
    revived = false;
    hud.reset(save.runs < 3);
    ui.show(null);
    setState('play');
    audio.unlock();
  }

  function openLevelup() {
    const choices = game.rollPerks();
    if (!choices.length) {
      game.pendingLevels = 0;
      return;
    }
    setState('levelup');
    ui.levelup(choices, game.perks, game.level);
  }

  /** Загін упав: воскресіння за рекламу (раз за спробу) або підсумок */
  function onOver() {
    dyingT = 1.4;
    setState('dying');
  }

  async function tryRevive(yes: boolean) {
    if (state !== 'revive') return;
    if (yes && (await platform.rewarded())) {
      revived = true;
      game.revive();
      ui.show(null);
      setState('play');
        hud.flash();
      return;
    }
    showResult(false);
  }

  /** Підсумок спроби: монети в гаманець, етап далі (якщо перемога) */
  function showResult(won: boolean) {
    lastGain = Math.floor(game.earned);
    save.coins += lastGain;
    save.runs++;
    const record = game.bestCombo > save.bestCombo && save.bestCombo > 0;
    save.bestCombo = Math.max(save.bestCombo, game.bestCombo);
    let world = false;
    if (won) world = stageCleared() === 'world';
    persist();
    setState('result');
    audio.play(won ? (world ? 'bossDown' : 'gate') : 'over');
    // happytime — рідко: лише за пройдений світ (і еволюцію пушки), не за кожен етап
    if (world) platform.happytime();
    ui.result({
      won,
      world,
      coins: lastGain,
      kills: game.kills,
      level: game.level,
      combo: game.bestCombo,
      record,
      canDouble: platform.rewardedAvailable && lastGain > 0,
    });
  }

  async function closeResult(dbl: boolean) {
    if (state !== 'result') return;
    if (dbl && (await platform.rewarded())) {
      save.coins += lastGain;
      lastGain *= 2;
      persist();
    }
    goHome();
  }

  function goHome() {
    game = fresh();
    setState('home');
    ui.show('home');
    ui.gain(lastGain);
    lastGain = 0;
    if (game.biome !== lastBiome) {
      lastBiome = game.biome;
      hud.flash();
    }
  }

  function pause() {
    if (state !== 'play') return;
    setState('pause');
    ui.show('pause');
  }

  function resume() {
    if (state !== 'pause') return;
    ui.show(null);
    setState('play');
  }

  /** Вийти з паузи на головний екран: зібрані монети лишаються, етап — той самий */
  function quit() {
    lastGain = Math.floor(game.earned);
    save.coins += lastGain;
    persist();
    goHome();
  }

  addEventListener('keydown', (e) => {
    // Escape не чіпаємо: на CrazyGames він виходить із повного екрана
    if (e.code === 'KeyP') {
      if (state === 'play') pause();
      else if (state === 'pause') resume();
    } else if ((e.code === 'Space' || e.code === 'Enter') && state === 'home') void startRun();
    else if (state === 'levelup' && /^(Digit|Numpad)[123]$/.test(e.code)) ui.pickKey(Number(e.code.slice(-1)) - 1);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  // Меню-музика заграє з першим жестом (до нього браузер не дає звуку)
  syncMusic();
  platform.onAdPause((p) => {
    adPaused = p;
    audio.setPaused(p);
  });

  function tick(dt: number, dir: { x: number; z: number }) {
    const run = state === 'play' || state === 'dying' || state === 'result' || state === 'revive';
    if (run && !adPaused) {
      const play = state === 'play';
      game.update(dt, play ? dir.x : 0, play ? dir.z : 0);
      for (const ev of game.events) {
        if (ev.type === 'msg') hud.msg(ev.text, ev.sub, ev.icon);
        else if (ev.type === 'sfx') {
          audio.play(ev.name);
          if (ev.name === 'bossDown') hud.flash();
        } else if (ev.type === 'power') {
          hud.msg(T.powers[ev.id][0], T.powers[ev.id][1], `pw_${ev.id}`);
          if (ev.id === 'nuke') hud.flash();
        } else if (ev.type === 'combo') hud.combo(ev.n);
        else if (ev.type === 'won') showResult(true);
        else if (ev.type === 'over') onOver();
      }
      game.events.length = 0;
      audio.consume(game.snd);
      syncMusic();
      hud.update(game, dt);
      if (state === 'play' && game.pendingLevels > 0) openLevelup();
      if (state === 'dying') {
        dyingT -= dt;
        if (dyingT <= 0) {
          if (platform.rewardedAvailable && !revived) {
            setState('revive');
            ui.revive();
          } else showResult(false);
        }
      }
    } else if (state === 'home') game.formation(dt, 0, 0);
    view.sync(game, state === 'pause' || state === 'levelup' ? 0 : dt);
    view.render();
  }

  // Для налагодження з консолі (лише dev): game() — стан, step(n, mx, mz) — прокрутити n кадрів вручну
  if (DEV) {
    Object.assign(window, {
      game: () => game,
      step: (n: number, mx = 0, mz = 0) => {
        const t0 = performance.now();
        for (let i = 0; i < n; i++) tick(1 / 60, { x: mx, z: mz });
        return (performance.now() - t0) / n;
      },
      ui: { start: () => startRun(), home: () => quit(), state: () => state },
      save,
      // Для симуляції балансу: живі об'єкти конфігу й клас гри
      dev: { CFG, UPG, Game, squadPower, stagePower },
      addCoins: (n: number) => {
        save.coins += n;
        persist();
        ui.refresh();
      },
    });
  }

  setState('home');
  ui.show('home');
  platform.loadingStop();
  const loader = document.getElementById('loader');
  if (loader) {
    loader.classList.add('done');
    setTimeout(() => loader.remove(), 400);
  }

  let last = performance.now();
  function frame(now: number) {
    const ms = now - last;
    const dt = Math.min(0.05, ms / 1000);
    last = now;
    view.adapt(ms);
    tick(dt, input.read());
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

void boot();
