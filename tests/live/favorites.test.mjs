// Favorites (owner, 2026-12-03): what an account may keep, the Favorites
// screen's query, and which favorite matches it shows.
import test from "node:test";
import assert from "node:assert/strict";
import { cleanFavorites, datesToLookUp, LIMITS, pickFavoriteMatches, readQuery } from "../../routes_endpoints/live/favorites.js";

const NOW = Date.parse("2026-12-03T18:00:00Z");
const HOUR = 3600 * 1000;

function match(id, home, away, kickoffMs, phase = "scheduled") {
  return {
    id, competition: "c_1", kickoff: new Date(kickoffMs).toISOString(), phase,
    home: { team: { id: home, name: home } }, away: { team: { id: away, name: away } },
  };
}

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

test("readQuery reads the Favorites screen's question, or nothing", () => {
  const q = readQuery(new URLSearchParams("teams=t_1,t_2,t_1,x y&matches=m_1@2026-12-06,m_2,m_3@bad&except=m_4&competitions=la-liga,c_71,la-liga,b@d"));
  assert.deepEqual(q, { teams: ["t_1", "t_2"], matches: [{ id: "m_1", date: "2026-12-06" }], except: ["m_4"], competitions: ["la-liga", "c_71"] });
  // Starred competitions alone are a question too (their names).
  assert.deepEqual(readQuery(new URLSearchParams("competitions=serie-a")), { teams: [], matches: [], except: [], competitions: ["serie-a"] });
  assert.equal(readQuery(new URLSearchParams("except=m_4")), null);
  assert.equal(readQuery(new URLSearchParams("")), null);
});

test("only the starred matches' dates within the kept days are looked up", () => {
  const dates = datesToLookUp([
    { id: "a", date: "2026-12-02" }, { id: "b", date: "2026-12-06" }, { id: "c", date: "2026-12-06" },
    { id: "d", date: "2026-12-30" }, { id: "e", date: "2026-11-20" },
  ], NOW, 7);
  assert.deepEqual(dates, ["2026-12-02", "2026-12-06"]);
});

test("a favorite team's matches are favorites, except those unstarred one by one", () => {
  const found = [
    match("m_1", "t_541", "t_2", NOW + 2 * HOUR),
    match("m_2", "t_3", "t_541", NOW + 50 * HOUR),
    match("m_3", "t_4", "t_5", NOW + 3 * HOUR),
  ];
  const shown = pickFavoriteMatches(found, { teams: ["t_541"], matches: [], except: ["m_1"] }, NOW).map((m) => m.id);
  // m_1 was unstarred: the team and its other match stay.
  assert.deepEqual(shown, ["m_2"]);
});

test("a favorite team brings one match: the one on, else its next one", () => {
  const found = [
    match("later", "t_1", "t_9", NOW + 30 * HOUR),
    match("soon", "t_1", "t_8", NOW + 1 * HOUR),
    match("over", "t_1", "t_6", NOW - 2.5 * HOUR, "finished"),
    match("called-off", "t_1", "t_4", NOW - 1 * HOUR, "postponed"),
  ];
  const ids = (list, q) => pickFavoriteMatches(list, { teams: ["t_1"], matches: [], except: [], ...q }, NOW).map((m) => m.id);
  assert.deepEqual(ids(found), ["soon"]);
  assert.deepEqual(ids([...found, match("on", "t_7", "t_1", NOW - 0.5 * HOUR, "first_half")]), ["on"]);
  // Its next one unstarred: the one after it.
  assert.deepEqual(ids(found, { except: ["soon"] }), ["later"]);
});

test("in play first, then to come (soonest first), then just ended", () => {
  const found = [
    match("later", "t_1", "t_9", NOW + 30 * HOUR),
    match("soon", "t_2", "t_8", NOW + 1 * HOUR),
    match("on", "t_7", "t_3", NOW - 0.5 * HOUR, "first_half"),
    match("over", "t_4", "t_6", NOW - 2.5 * HOUR, "finished"),
    match("over-late", "t_5", "t_6", NOW - 1.5 * HOUR, "finished"),
    match("long-ago", "t_4", "t_5", NOW - 30 * HOUR, "finished"),
  ];
  const starred = found.map((m) => ({ id: m.id }));
  const shown = pickFavoriteMatches(found, { teams: [], matches: starred, except: [] }, NOW).map((m) => m.id);
  assert.deepEqual(shown, ["on", "soon", "later", "over-late", "over"]);
});

test("beyond the week only each favorite team's next match, and starred matches count too", () => {
  const found = [
    match("next", "t_1", "t_2", NOW + 20 * 24 * HOUR),
    match("after", "t_1", "t_3", NOW + 27 * 24 * HOUR),
    match("starred", "t_8", "t_9", NOW + 5 * HOUR),
    match("starred-far", "t_8", "t_9", NOW + 12 * 24 * HOUR),
  ];
  const shown = pickFavoriteMatches(found, { teams: ["t_1"], matches: [{ id: "starred" }, { id: "starred-far" }], except: [] }, NOW).map((m) => m.id);
  assert.deepEqual(shown, ["starred", "next"]);
});

test("each starred competition brings one match: the one on, else its next one", () => {
  const inComp = (id, key, kickoffMs, phase = "scheduled") => ({ ...match(id, `h_${id}`, `a_${id}`, kickoffMs, phase), competition: key });
  const found = [
    inComp("ll-later", "la-liga", NOW + 50 * HOUR),
    inComp("ll-next", "la-liga", NOW + 20 * HOUR),
    inComp("ll-over", "la-liga", NOW - 30 * HOUR, "finished"),
    inComp("pl-on", "premier-league", NOW - 0.5 * HOUR, "first_half"),
    inComp("pl-next", "premier-league", NOW + 3 * HOUR),
    inComp("sa-next", "serie-a", NOW + 30 * 24 * HOUR),
  ];
  const ids = (q) => pickFavoriteMatches(found, { teams: [], matches: [], except: [], ...q }, NOW).map((m) => m.id);
  assert.deepEqual(ids({ competitions: ["la-liga", "premier-league", "serie-a"] }), ["pl-on", "ll-next", "sa-next"]);
  assert.deepEqual(ids({ competitions: ["la-liga"] }), ["ll-next"]);
  // Not starred: none of its matches.
  assert.deepEqual(ids({}), []);
  // An old copy that still says "in play" days later does not count.
  const old = [inComp("stale", "serie-a", NOW - 3 * 24 * HOUR, "first_half"), ...found];
  assert.deepEqual(pickFavoriteMatches(old, { teams: [], matches: [], except: [], competitions: ["serie-a"] }, NOW).map((m) => m.id), ["sa-next"]);
});
