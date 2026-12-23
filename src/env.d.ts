/** Збірка: версія з package.json і короткий хеш коміту (+ «-dirty») — з vite.config.ts. */
declare const __BUILD__: string;
/** Під яку платформу збірка: vite --mode playgama → playgama, --mode y8 → y8, інакше crazygames (vite.config.ts). */
declare const __PLATFORM__: 'crazygames' | 'playgama' | 'gamepix' | 'gamemonetize' | 'y8' | 'itch';

interface ImportMetaEnv {
  /** Куди слати події аналітики (Cloudflare Worker /api/e). */
  readonly VITE_ANALYTICS_URL?: string;
  /** DSN проєкту Sentry; порожньо — збір помилок вимкнено. */
  readonly VITE_SENTRY_DSN?: string;
  /** Y8: App ID і Game ID з кабінету (гра → SDK Initialization) — у .env.y8. */
  readonly VITE_Y8_APP_ID?: string;
  readonly VITE_Y8_GAME_ID?: string;
}
