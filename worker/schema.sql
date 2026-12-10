-- Події гри. Застосувати: npm run db:schema (npx wrangler d1 execute blaster-squad --remote --file worker/schema.sql)
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  ts INTEGER NOT NULL,   -- час події, мс UTC
  ev TEXT NOT NULL,      -- назва події: start, run, end, buy…
  stage INTEGER,         -- етап, на якому сталась подія
  gt INTEGER,            -- загальний час у бою гравця, с (save.time)
  data TEXT,             -- JSON з подробицями
  ver TEXT,              -- збірка
  plat TEXT,             -- crazygames | web
  country TEXT           -- країна з Cloudflare (IP не зберігаємо)
);
CREATE INDEX IF NOT EXISTS events_ev_ts ON events (ev, ts);
