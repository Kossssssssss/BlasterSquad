import './style.css';
import { audio, type Track } from './audio';
import { CFG, UPG } from './config';
import { Game } from './game';
import { Hud } from './hud';
import { loadLang, pickLang, T } from './i18n';
import { Input } from './input';
import { platform } from './platform';
import { dailyDue, loadSave, meta, persist, save, squadPower, stageCleared, stagePower, upgCost } from './save';
import { telemetry } from './telemetry';
import { initSentry, reportError } from './sentry';
import { firstMin } from './firstmin';
import { Ui } from './ui';
import { View } from './view';
import { GUN_ICONS, preloadIcons } from './icons';

// Параметри для тестів (лише в dev): ?units=150 (стартовий загін), ?stage=7, ?debug (fps), ?lang=uk
const DEV = import.meta.env.DEV;
const params = new URLSearchParams(location.search);
const num = (k: string) => (DEV && params.has(k) ? Number(params.get(k)) : undefined);
const debug = DEV && params.has('debug');

/** home — головний екран з прокачкою; levelup — вибір уміння; dying — загін упав, кілька секунд до підсумку */
const WORLD_MUSIC: Track[] = ['meadow', 'desert', 'tundra', 'lava'];

type State = 'home' | 'play' | 'pause' | 'levelup' | 'dying' | 'revive' | 'result';

async function boot() {
  // Етапи завантаження для аналітики (ready): js — бандл запустився, sdk — чекали SDK, lang — мова
  const jsAt = performance.now();
  platform.loadingStart();
  await platform.init();
  const sdkAt = performance.now();
  const touch = platform.touch();
  telemetry.init({ plat: platform.env, touch });
  initSentry({ env: platform.env, tags: () => ({ stage: String(save.stage) }) });
  /** Новий гравець — збереження ще не було */
  const newbie = !loadSave();
  if (num('stage')) save.stage = num('stage')!;
  telemetry.context(() => ({ stage: save.stage, gt: save.time }));
  await loadLang(pickLang(DEV ? params.get('lang') : null, platform.locale(), ...navigator.languages));
  const langAt = performance.now();
  telemetry.track('start', {
    new: newbie,
    lang: document.documentElement.lang || null,
    touch,
    w: innerWidth,
    h: innerHeight,
    coins: save.coins,
    runs: save.runs,
    power: squadPower(),
    need: stagePower(save.stage),
  });
  audio.setMuted(save.muted);
  platform.onPortalMute((m) => audio.setPortalMuted(m));

  const app = document.getElementById('app')!;
  const view = new View(app);
  // Моделі й анімації: запікаються до першого кадру; боси світу — паралельно
  await view.load();
  view.setBase(save.upg);
  const applySettings = () => {
    audio.setVolume(save.music / 100, save.sfx / 100);
    view.setQuality(save.gfx);
    view.teamColor = save.color;
  };
  applySettings();
  void view.prepareBosses(save.stage);
  let state: State = 'home';
  /** Загін для наступної спроби — на головному екрані він стоїть у грі */
  const fresh = () => new Game({ stage: save.stage, units: num('units'), meta: meta(), tutor: save.runs === 0 && save.stage === 1 });
  let game = fresh();
  let lastBiome = game.biome;
  let dyingT = 0;
  let lastGain = 0;
  let revived = false;
  /** У цій спробі вже був бос (для події boss) */
  let bossSeen = false;
  /** Номер поточної спроби (1 — перша) */
  let runN = 0;
  /** Гра стоїть під час реклами */
  let adPaused = false;

  const hud = new Hud(document.body, () => pause(), debug);
  /** Прокачка змінилась (покупка або нагорода): база росте, камера наїжджає лише тоді, коли будівля помітно змінилась
   *  (нова гармата, новий ярус); бійці «вискакують». evolved — пушка еволюціонувала: спершу камера показує нову гармату
   *  на стенді, потім — свято й вікно нової зброї */
  function upgraded(evolved: boolean) {
    const changed = view.setBase(save.upg);
    if (changed) view.focus(changed);
    game = fresh();
    for (const u of game.units) u.pop = 0.35;
    if (evolved) {
      audio.play('unlock');
      platform.happytime();
      const gun = game.gun;
      window.setTimeout(() => {
        if (state === 'home') ui.newGun(gun, () => ui.show('home'));
      }, changed === 'gun' ? 1200 : 0);
    }
  }

  const ui = new Ui(document.body, {
    resume: () => resume(),
    home: () => quit(),
    toggleSound: () => {
      save.muted = !save.muted;
      audio.setMuted(save.muted);
      persist();
    },
    settings: () => {
      applySettings();
      persist();
    },
    bought: (id, evolved) => {
      const lvl = save.upg[id];
      const first = Object.values(save.upg).reduce((a, b) => a + b, 0) === 1;
      telemetry.track('buy', { item: id, lvl, cost: upgCost(id, lvl - 1), evolved, first, coins: save.coins });
      firstMin.once('fm_buy', { item: id });
      upgraded(evolved);
    },
    sfx: (n) => audio.play(n),
    pick: (id) => {
      telemetry.track('perk', { id, lvl: game.level, t: Math.round(game.time) });
      firstMin.once('fm_perk', { id });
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
  canvas.addEventListener('webglcontextlost', () => telemetry.track('gl_lost'));
  const input = new Input(canvas, hud.joy);

  // Перший жест — дозволити звук (capture: і з кнопок інтерфейсу)
  const unlock = () => audio.unlock();
  addEventListener('pointerdown', unlock, true);
  addEventListener('keydown', unlock, true);

  // Торкнувся екрана (не кнопки) — гра почалась; палець одразу керує загоном
  canvas.addEventListener('pointerdown', () => {
    if (state === 'home') void startRun('tap');
  });

  function setState(s: State) {
    state = s;
    view.menu = s === 'home';
    hud.visible = s !== 'home';
    // Банери («БОС ЛЮТУЄ!» тощо) не лізуть поверх паузи, вибору вміння й підсумку
    hud.overlay = s !== 'play' && s !== 'dying';
    platform.gameplay(s === 'play' || s === 'levelup' || s === 'dying');
    syncMusic();
  }

  /** Меню — своя музика, бій — трек світу, бос — окремий; після падіння загону — тиша під джингл */
  function syncMusic() {
    const fight = state === 'play' || state === 'levelup' || state === 'pause';
    audio.music(state === 'home' ? 'menu' : fight ? (game.phase === 'boss' ? 'boss' : WORLD_MUSIC[game.biome]) : null);
  }

  /** how — як почали: tap (торкнувся поля) | key (пробіл / Enter) | auto (найперший запуск — одразу в гру) */
  async function startRun(how: 'tap' | 'key' | 'auto') {
    if (state !== 'home' || ui.modal) return;
    // Реклама між спробами (не частіше ніж раз на 2.5 хв; на Basic Launch — вимкнена)
    if (save.runs > 0) {
      const ad = await platform.midgame();
      if (ad !== null) telemetry.track('ad', { type: 'midgame', place: 'run', ok: ad });
    }
    telemetry.track('run', { n: save.runs + 1, first: save.runs === 0, how, power: squadPower(), need: stagePower(save.stage), gun: game.gun });
    firstMin.once(save.runs === 0 ? 'fm_run' : 'fm_run2', { how });
    bossSeen = false;
    void view.prepareBosses(save.stage);
    runN = save.runs + 1;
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
    const ok = yes && (await platform.rewarded());
    if (yes) telemetry.track('ad', { type: 'rewarded', place: 'revive', ok });
    if (ok) {
      revived = true;
      game.revive();
      ui.show(null);
      setState('play');
        hud.flash();
      return;
    }
    showResult(false);
  }

  /** Підсумок спроби для аналітики (до stageCleared: етап — той, що грали) */
  function runData() {
    return {
      n: runN,
      t: Math.round(game.time),
      kills: game.kills,
      lvl: game.level,
      combo: game.bestCombo,
      coins: Math.floor(game.earned),
      units: game.units.length,
      boss: bossSeen,
      revived,
    };
  }

  /** Підсумок спроби: монети в гаманець, етап далі (якщо перемога) */
  function showResult(won: boolean) {
    const stage = save.stage;
    telemetry.context(() => ({ stage, gt: save.time }));
    const E = CFG.economy;
    const early = !won && stage >= 2 && stage <= E.lossUpTo ? E.lossMul : 1;
    lastGain = Math.floor(game.earned * early) + (won && stage === 1 ? E.firstWin : 0);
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
    telemetry.track('end', { ...runData(), won, world });
    firstMin.once('fm_end', { won });
    telemetry.flush();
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
    const ok = dbl && (await platform.rewarded());
    if (dbl) telemetry.track('ad', { type: 'rewarded', place: 'double', ok });
    if (ok) {
      save.coins += lastGain;
      lastGain *= 2;
      persist();
    }
    goHome();
  }

  function goHome() {
    telemetry.context(() => ({ stage: save.stage, gt: save.time }));
    game = fresh();
    setState('home');
    ui.show('home');
    ui.gain(lastGain);
    lastGain = 0;
    if (game.biome !== lastBiome) {
      lastBiome = game.biome;
      hud.flash();
    }
    daily();
  }

  /** Щоденна нагорода — на головному екрані, з першого ж повернення з бою (новачок одразу бачить «завтра — більше») */
  function daily() {
    if (state !== 'home' || save.runs === 0) return;
    const day = dailyDue();
    ui.openDaily((r) => {
      telemetry.track('daily', { day, coins: r.coins, gun: r.gun });
      ui.refresh();
      ui.gain(r.coins);
      if (r.gun) upgraded(true);
    });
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
    telemetry.track('end', { ...runData(), quit: true });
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
    } else if ((e.code === 'Space' || e.code === 'Enter') && state === 'home') void startRun('key');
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

  /** Стан гри для зрізів першої хвилини й події exit */
  const snap = () => ({
    state,
    stage: save.stage,
    runs: save.runs,
    kills: state === 'home' ? null : game.kills,
    lvl: state === 'home' ? null : game.level,
    rt: state === 'home' ? null : Math.round(game.time),
  });
  telemetry.onExit(() => ({ ...firstMin.exit(), ...snap() }));

  function tick(dt: number, dir: { x: number; z: number }) {
    const run = state === 'play' || state === 'dying' || state === 'result' || state === 'revive';
    const moving = state === 'play' && (dir.x !== 0 || dir.z !== 0);
    firstMin.frame(moving, snap);
    if (moving) firstMin.once('fm_move', { how: input.stick ? 'stick' : 'keys' });
    if (run && !adPaused) {
      const play = state === 'play';
      if (play) save.time += dt;
      game.update(dt, play ? dir.x : 0, play ? dir.z : 0);
      if (game.phase === 'boss' && !bossSeen) {
        bossSeen = true;
        telemetry.track('boss', { t: Math.round(game.time), units: game.units.length, lvl: game.level });
        firstMin.once('fm_boss');
      }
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
      audio.gun = game.gun;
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
      view,
      step: (n: number, mx = 0, mz = 0) => {
        const t0 = performance.now();
        for (let i = 0; i < n; i++) tick(1 / 60, { x: mx, z: mz });
        return (performance.now() - t0) / n;
      },
      ui: { start: () => startRun('key'), home: () => quit(), state: () => state },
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
  // Новачок потрапляє одразу в бій (онбординг у грі), а не в меню з магазином
  if (save.runs === 0 && save.stage === 1) void startRun('auto');
  else daily();
  platform.loadingStop();
  // Іконки вмінь, підсумку й магазину — наперед, після старту (не гальмують завантаження): картки рівня з'являються вже з картинками
  setTimeout(preloadIcons, 500);
  const loader = document.getElementById('loader');
  if (loader) {
    loader.classList.add('done');
    setTimeout(() => loader.remove(), 400);
  }

  let last = performance.now();
  let first = true;
  function frame(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    tick(dt, input.read());
    if (first) {
      first = false;
      const ms = (t: number) => Math.round(t);
      telemetry.track('ready', {
        ms: ms(performance.now()),
        js: ms(jsAt),
        sdk: ms(sdkAt - jsAt),
        lang: ms(langAt - sdkAt),
        pr: view.renderer.getPixelRatio(),
        touch,
        new: newbie,
      });
      firstMin.begin(newbie);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot().catch((e: unknown) => {
  telemetry.track('boot_fail', { msg: String(e).slice(0, 200) });
  reportError(e);
  telemetry.flush();
  throw e;
});
