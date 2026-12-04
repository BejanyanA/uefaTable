// The website's favorites store (public/js/live/favorites.js) against a
// stand-in for our server that keeps favorites by the server's own rules:
// the star rules, the device's own list, and joining the account at sign-in.
import test from "node:test";
import assert from "node:assert/strict";
import { cleanFavorites } from "../../routes_endpoints/live/favorites.js";

const items = new Map();
globalThis.localStorage = {
  getItem: (k) => (items.has(k) ? items.get(k) : null),
  setItem: (k, v) => items.set(k, String(v)),
  removeItem: (k) => items.delete(k),
};
globalThis.window = { location: { hostname: "example.test" }, localStorage: globalThis.localStorage };

// The server: one list per account, the whole list replaced on save.
const accounts = new Map();
let calls = [];
globalThis.fetch = async (url, init = {}) => {
  const path = new URL(url).pathname;
  const auth = init.headers?.Authorization || "";
  const id = auth ? JSON.parse(atob(auth.slice(7).split(".")[1])).id : null;
  calls.push(`${init.method || "GET"} ${path}`);
  const reply = (body, status = 200) => ({ status, json: async () => body });
  if (path === "/live/v1/me/favorites") {
    if (!id) return reply({ success: false, error: "unauthorized" }, 401);
    if (init.method === "POST") accounts.set(id, cleanFavorites(JSON.parse(init.body), Date.now()));
    const saved = accounts.get(id) || { teams: [], competitions: [], matches: [], except: [] };
    return reply({ success: true, data: { ...saved, updatedAt: null }, meta: {} });
  }
  return reply({ success: false, error: "not_found" }, 404);
};

const tokenFor = (id) => `x.${btoa(JSON.stringify({ id }))}.y`;
const signIn = (id) => localStorage.setItem("authToken", tokenFor(id));
const signOut = () => localStorage.removeItem("authToken");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let round = 0;
async function freshStore() {
  round += 1;
  return import(`../../public/js/live/favorites.js?round=${round}`);
}

const soon = new Date(Date.now() + 86400000).toISOString().replace(/\.\d{3}Z$/, "Z");
const game = (id, home, away) => ({ id, kickoff: soon, home: { team: { id: home } }, away: { team: { id: away } } });

test("a favorite team stars its matches; unstarring one leaves the rest", async () => {
  items.clear();
  signOut();
  const f = await freshStore();
  f.toggleTeam({ id: "t_1", name: "One", logo: null });
  const a = game("m_a", "t_1", "t_2");
  const b = game("m_b", "t_3", "t_1");
  assert.ok(f.isMatchFavorite(a) && f.isMatchFavorite(b));
  f.toggleMatch(a);
  assert.equal(f.isMatchFavorite(a), false);
  assert.ok(f.isMatchFavorite(b), "the other match stays");
  assert.ok(f.isTeamFavorite("t_1"), "the team stays");
  // Starred again: back, and no longer an exception.
  f.toggleMatch(a);
  assert.ok(f.isMatchFavorite(a));
  // A match of other teams is starred on its own and stays when the team goes.
  const c = game("m_c", "t_8", "t_9");
  f.toggleMatch(c);
  f.toggleTeam({ id: "t_1" });
  assert.equal(f.isMatchFavorite(a), false);
  assert.ok(f.isMatchFavorite(c));
  // The Favorites screen's question: what is starred now.
  assert.deepEqual(f.favoritesQuery(), { teams: "", competitions: "", matches: `m_c@${soon.slice(0, 10)}`, except: "" });
});

test("the Favorites screen asks for starred competitions alone, and for nothing when nothing is starred", async () => {
  items.clear();
  signOut();
  const f = await freshStore();
  assert.equal(f.favoritesQuery(), null);
  f.toggleCompetition("la-liga");
  f.toggleTeam({ id: "t_7", name: "Seven", logo: null });
  assert.deepEqual(f.favoritesQuery(), { teams: "t_7", competitions: "la-liga", matches: "", except: "" });
  assert.deepEqual(f.favoriteTeams(), [{ id: "t_7", name: "Seven", logo: null }]);
});

test("starring a team again brings back its matches unstarred one by one", async () => {
  items.clear();
  signOut();
  const f = await freshStore();
  const a = game("m_a", "t_1", "t_2");
  f.toggleTeam({ id: "t_1" });
  f.toggleMatch(a);
  f.toggleTeam({ id: "t_1" });
  f.toggleTeam({ id: "t_1" });
  assert.ok(f.isMatchFavorite(a));
});

test("signed out on the device; at sign-in it joins the account; signed out again the device's own list shows", async () => {
  items.clear();
  accounts.clear();
  accounts.set(7, { teams: [{ id: "t_5", name: "Five", logo: null }], competitions: ["la-liga"], matches: [], except: [] });
  signOut();
  let f = await freshStore();
  f.toggleCompetition("premier-league");
  assert.deepEqual(f.favoriteCompetitions(), ["premier-league"]);

  signIn(7);
  calls = [];
  await f.syncFavorites();
  await wait(10);
  assert.deepEqual(f.favoriteCompetitions(), ["la-liga", "premier-league"], "the account's and the device's together");
  assert.ok(f.isTeamFavorite("t_5"));
  assert.deepEqual(accounts.get(7).competitions, ["la-liga", "premier-league"], "and saved to the account");
  assert.deepEqual(calls, ["GET /live/v1/me/favorites", "POST /live/v1/me/favorites"]);

  // A change while signed in is saved (changes close together go as one).
  f.toggleTeam({ id: "t_6", name: "Six" });
  f.toggleTeam({ id: "t_7", name: "Seven" });
  await wait(500);
  assert.deepEqual(accounts.get(7).teams.map((t) => t.id), ["t_5", "t_6", "t_7"]);

  // Another device changed the account: the next look takes the account's list.
  accounts.set(7, { ...accounts.get(7), competitions: [] });
  await f.syncFavorites({ force: true });
  assert.deepEqual(f.favoriteCompetitions(), []);

  // Signed out: the account's favorites do not stay on this device, the
  // ones starred here signed out show again (owner, 2026-12-04).
  signOut();
  await f.syncFavorites();
  assert.equal(f.isTeamFavorite("t_5"), false);
  assert.equal(f.hasFavoriteMatches(), false);
  assert.deepEqual(f.favoriteCompetitions(), ["premier-league"]);
  assert.equal(localStorage.getItem("live_favorites_account_v1"), null);
  // ...and after a reload too.
  f = await freshStore();
  assert.deepEqual(f.favoriteCompetitions(), ["premier-league"]);

  // Another account signing in here gets only its own.
  accounts.set(8, { teams: [], competitions: ["serie-a"], matches: [], except: [] });
  signIn(8);
  f = await freshStore();
  await f.syncFavorites();
  await wait(10);
  assert.deepEqual(f.favoriteCompetitions(), ["serie-a", "premier-league"], "the device's list joins this account too");
  assert.deepEqual(accounts.get(7).competitions, []);
});

test("the device's list joins an account once, and again only after it changed", async () => {
  items.clear();
  accounts.clear();
  signOut();
  let f = await freshStore();
  f.toggleCompetition("la-liga");
  signIn(7);
  await f.syncFavorites();
  await wait(10);
  assert.deepEqual(accounts.get(7).competitions, ["la-liga"]);

  // Taken away while signed in: it stays away at the next sign-in.
  f.toggleCompetition("la-liga");
  await wait(500);
  assert.deepEqual(accounts.get(7).competitions, []);
  signOut();
  await f.syncFavorites();
  assert.deepEqual(f.favoriteCompetitions(), ["la-liga"], "still the device's own");
  signIn(7);
  await f.syncFavorites();
  await wait(10);
  assert.deepEqual(f.favoriteCompetitions(), []);
  assert.deepEqual(accounts.get(7).competitions, []);

  // A star added signed out joins at the next sign-in.
  signOut();
  await f.syncFavorites();
  f.toggleCompetition("serie-a");
  signIn(7);
  await f.syncFavorites();
  await wait(10);
  assert.deepEqual(accounts.get(7).competitions, ["la-liga", "serie-a"]);
});

test("a star given right after signing in, before the account answered, is kept", async () => {
  items.clear();
  accounts.clear();
  accounts.set(7, { teams: [], competitions: ["la-liga"], matches: [], except: [] });
  signIn(7);
  const f = await freshStore();
  f.toggleCompetition("serie-a");
  await wait(500);
  assert.deepEqual(accounts.get(7).competitions, ["la-liga", "serie-a"]);
  assert.deepEqual(f.favoriteCompetitions(), ["la-liga", "serie-a"]);
});

test("a copy saved the old way (one list with its account) moves to the account's place", async () => {
  items.clear();
  accounts.clear();
  accounts.set(7, { teams: [], competitions: ["la-liga"], matches: [], except: [] });
  localStorage.setItem("live_favorites_v1", JSON.stringify({ teams: [], competitions: ["la-liga"], matches: [], except: [], owner: "7", dirty: false }));
  signIn(7);
  let f = await freshStore();
  assert.deepEqual(f.favoriteCompetitions(), ["la-liga"], "shown at once");
  signOut();
  f = await freshStore();
  assert.deepEqual(f.favoriteCompetitions(), [], "not the device's own");
});

test("another account's copy left on the device never joins the next account", async () => {
  items.clear();
  accounts.clear();
  accounts.set(7, { teams: [{ id: "t_5", name: "Five", logo: null }], competitions: [], matches: [], except: [] });
  accounts.set(8, { teams: [], competitions: ["serie-a"], matches: [], except: [] });
  signIn(7);
  let f = await freshStore();
  await f.syncFavorites();
  assert.ok(f.isTeamFavorite("t_5"));
  // 7 signs out and 8 signs in without Live being opened in between.
  signIn(8);
  f = await freshStore();
  await f.syncFavorites();
  await wait(10);
  assert.equal(f.isTeamFavorite("t_5"), false);
  assert.deepEqual(f.favoriteCompetitions(), ["serie-a"]);
  assert.deepEqual(accounts.get(8).teams, []);
});
