import { GUN_IDS, type GunId } from './config';

/** Згенеровані іконки (Runware, стиль A): src/assets/icons/<id>.webp, джерела — art/final, промпти — art/prompts.md */
const files = import.meta.glob<string>('./assets/icons/*.webp', { eager: true, import: 'default' });

export const ICON: Record<string, string> = {};
for (const [path, url] of Object.entries(files)) ICON[path.slice(path.lastIndexOf('/') + 1, -5)] = url;
// Слизнята — дрібні слизні: спільний портрет
ICON.en_mini = ICON.en_splitter;

/** Завантажені й розпаковані наперед іконки: картки вміння, підсумок і магазин показують їх одразу, без «моргання» */
const warm: HTMLImageElement[] = [];
export function preloadIcons(): void {
  for (const url of new Set(Object.values(ICON))) {
    const im = new Image();
    im.src = url;
    im.decode().catch(() => undefined);
    warm.push(im);
  }
}

/** <img> іконки для innerHTML */
export const ico = (id: string, cls = 'ico') => `<img class="${cls}" src="${ICON[id]}" alt="" draggable="false">`;

export const GUN_ICONS = Object.fromEntries(GUN_IDS.map((g) => [g, ICON[`gun_${g}`]])) as Record<GunId, string>;
