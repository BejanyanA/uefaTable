// Favorites (owner, 2026-12-03): what an account may keep.
import test from "node:test";
import assert from "node:assert/strict";
import { cleanFavorites, LIMITS } from "../../routes_endpoints/live/favorites.js";

const NOW = Date.parse("2026-12-03T18:00:00Z");

test("cleanFavorites keeps known shapes only, within the limits", () => {
  const clean = cleanFavorites({
    teams: [{ id: "t_541", name: "Real Madrid", logo: "https://x/541.png" }, { id: "t_541", name: "again" }, { id: "bad id" }, { id: "t_1", logo: "http://x/1.png" }],
    competitions: ["champions-league", "champions-league", "<script>"],
    matches: [{ id: "m_1", date: "2026-12-06" }, { id: "m_2", date: "2026-13-40" }, { id: "m_3", date: "2025-01-01" }],
    except: [{ id: "m_9", date: "2026-12-04", teams: ["t_541", "t_2", "t_3"] }],
    extra: "ignored",
  }, NOW);
  assert.deepEqual(clean, {
    teams: [{ id: "t_541", name: "Real Madrid", logo: "https://x/541.png" }, { id: "t_1", name: "", logo: null }],
    competitions: ["champions-league"],
    matches: [{ id: "m_1", date: "2026-12-06" }],
    except: [{ id: "m_9", date: "2026-12-04", teams: ["t_541", "t_2"] }],
  });
  assert.equal(cleanFavorites(null, NOW), null);
  assert.equal(cleanFavorites([], NOW), null);
  const many = cleanFavorites({ teams: Array.from({ length: 80 }, (_, i) => ({ id: `t_${i}` })) }, NOW);
  assert.equal(many.teams.length, LIMITS.teams);
});
