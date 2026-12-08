import { GUN_IDS, type GunId } from './config';

/** Згенеровані іконки (Runware, стиль A): src/assets/icons/<id>.webp, джерела — art/final, промпти — art/prompts.md */
const files = import.meta.glob<string>('./assets/icons/*.webp', { eager: true, import: 'default' });

export const ICON: Record<string, string> = {};
for (const [path, url] of Object.entries(files)) ICON[path.slice(path.lastIndexOf('/') + 1, -5)] = url;
// Слизнята — дрібні слизні: спільний портрет
ICON.en_mini = ICON.en_splitter;
ICON.boss_mini = ICON.boss_splitter;

/** <img> іконки для innerHTML */
export const ico = (id: string, cls = 'ico') => `<img class="${cls}" src="${ICON[id]}" alt="" draggable="false">`;

export const GUN_ICONS = Object.fromEntries(GUN_IDS.map((g) => [g, ICON[`gun_${g}`]])) as Record<GunId, string>;
