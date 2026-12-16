# Сторонні асети Blaster Squad 2.0

Усе нижче — CC0 (суспільне надбання): атрибуція не обов'язкова, але вказуємо в налаштуваннях гри.

## 3D-моделі й анімації

| Що | Пакет | Автор | Джерело |
|---|---|---|---|
| Боєць, 10 гармат | Toon Shooter Game Kit | Quaternius | https://quaternius.com/packs/toonshootergamekit.html |
| Вороги й боси (26 моделей) | Ultimate Monsters | Quaternius | https://quaternius.com/packs/ultimatemonsters.html |

Сирі glTF: `art/raw/models` (не в git). Збірка для гри: `node scripts/models.mjs` → `src/assets/models`.
Іконки ворогів, босів і гармат — рендер цих моделей: `node scripts/model-icons.mjs`.

## Звуки пострілів (Freesound, CC0)

| Файл | Звук | Автор | Посилання |
|---|---|---|---|
| shot-pistol.mp3 | Pistol Shot | LeMudCrab | https://freesound.org/people/LeMudCrab/sounds/163456/ |
| shot-smg.mp3 | toy-pistol.wav | potsunen | https://freesound.org/s/344192/ |
| shot-rifle.mp3 | AR15 pistol shot | michorvath | https://freesound.org/s/427598/ |
| shot-shotgun.mp3 | Gunshot_01.sse.wav | snapssound | https://freesound.org/s/536630/ |
| shot-minigun.mp3 | GUNSHOT.WAV | erkanozan | https://freesound.org/s/51749/ |
| shot-plasma.mp3 | Sci Fi Gun Shot.wav | Bird_man | https://freesound.org/s/317136/ |

Інші звуки гри — CC0 з Freesound і Kenney (див. `tools/sfx-candidates*/manifest.json`).
Музика — згенерована (Runware), див. `art/prompts.md`.
