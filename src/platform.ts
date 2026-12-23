// Платформа обирається під час збірки (vite --mode playgama → __PLATFORM__); адаптер іншої платформи в бандл не потрапляє.
// itch.io (--mode itch) — адаптер CrazyGames без SDK: без реклами, збереження в localStorage.
import { crazygames, type Platform } from './platform-crazygames';
import { playgama } from './platform-playgama';
import { gamepix } from './platform-gamepix';
import { gamemonetize } from './platform-gamemonetize';
import { y8 } from './platform-y8';

export const platform: Platform =
  __PLATFORM__ === 'playgama'
    ? playgama
    : __PLATFORM__ === 'gamepix'
      ? gamepix
      : __PLATFORM__ === 'gamemonetize'
        ? gamemonetize
        : __PLATFORM__ === 'y8'
          ? y8
          : crazygames;
