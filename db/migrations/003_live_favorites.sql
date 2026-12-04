-- A signed-in visitor's Live favorites (teams, competitions, matches), the
-- same on every device. One row per account; the body is the whole list as
-- JSON, checked by routes_endpoints/live/favorites.js (cleanFavorites).
--
-- Safe to run more than once. Applied to: dev (2026-12-03), production (2026-12-04).
--
--   dev:         npx wrangler@4.168.0 d1 execute core-db-dev --remote --config wrangler.dev.toml --file db/migrations/003_live_favorites.sql
--   production:  npx wrangler@4.168.0 d1 execute core-db --remote --file db/migrations/003_live_favorites.sql

CREATE TABLE IF NOT EXISTS live_favorites (
  user_id INTEGER PRIMARY KEY,
  body TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL DEFAULT 0
);
