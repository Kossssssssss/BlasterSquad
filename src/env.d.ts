/** Збірка: версія з package.json і короткий хеш коміту (+ «-dirty») — з vite.config.ts. */
declare const __BUILD__: string;

interface ImportMetaEnv {
  /** Куди слати події аналітики (Cloudflare Worker /api/e). */
  readonly VITE_ANALYTICS_URL?: string;
}
