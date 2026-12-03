// The only file on the website that knows the Live API's addresses.
// The contract is docs/live-api.md. Every function resolves (never throws) to
//   { ok: true, data, meta }   or   { ok: false, error }
// where `error` is one of the API's stable codes, or "offline" / "timeout".

import { API_BASE } from "../services/config.js";

const TIMEOUT_MS = 12000;

async function get(path, params = {}, { token = null, body = undefined } = {}) {
  const url = new URL(API_BASE + path);
  for (const [name, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== "") url.searchParams.set(name, value);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const init = { signal: controller.signal };
  // Only a visitor's own favorites need the sign-in token, and only saving
  // them sends a body.
  if (token || body !== undefined) {
    init.headers = {};
    if (token) init.headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) {
      init.method = "POST";
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }
  }
  try {
    const response = await fetch(url, init);
    const body = await response.json().catch(() => null);
    if (body && body.success === true) return { ok: true, data: body.data, meta: body.meta || {} };
    return { ok: false, error: (body && body.error) || "unavailable" };
  } catch (err) {
    return { ok: false, error: err && err.name === "AbortError" ? "timeout" : "offline" };
  } finally {
    clearTimeout(timer);
  }
}

// The matches of one day in the viewer's time zone. Without a date: today.
export function fetchDay({ date = null, tz }) {
  return get("/live/v1/matches", { date, tz });
}

// Only the matches in play, and those that ended in the last minutes.
export function fetchLive() {
  return get("/live/v1/matches/live");
}

// One match with all its events, line-ups and statistics.
//
// A request started a moment ago for the same match (prefetchMatch, when a
// finger touches its row) is reused instead of asking twice.
const REUSE_MS = 4000;
const recent = new Map(); // id -> { at, promise }

export function fetchMatch(id) {
  const hit = recent.get(id);
  if (hit && Date.now() - hit.at < REUSE_MS) {
    recent.delete(id);
    return hit.promise;
  }
  return get(`/live/v1/matches/${encodeURIComponent(id)}`);
}

// The competitions the site features, in the site's order, with their
// names, logos and whether they have a table.
export function fetchCompetitions() {
  return get("/live/v1/competitions");
}

// A competition's whole table for one season (season may be null: current).
export function fetchStandings(key, season) {
  return get(`/live/v1/competitions/${encodeURIComponent(key)}/standings`, { season });
}

// A competition's season of matches, by round.
export function fetchCompetitionMatches(key, season) {
  return get(`/live/v1/competitions/${encodeURIComponent(key)}/matches`, { season });
}

// A competition's player rankings (scorers, assists, cards).
export function fetchCompetitionPlayers(key, season) {
  return get(`/live/v1/competitions/${encodeURIComponent(key)}/players`, { season });
}

// A team's page: the team, its next and last matches, form and place in its
// league (`part` null), or one of its parts: "matches", "squad", "players".
export function fetchTeam(id, part = null) {
  return get(`/live/v1/teams/${encodeURIComponent(id)}${part ? `/${part}` : ""}`);
}

// The Favorites screen: the favorite matches to show and the starred
// competitions' names and logos. `query`: { teams, competitions, matches,
// except } as the address wants them (favorites.js, favoritesQuery).
export function fetchFavoriteMatches(query) {
  return get("/live/v1/favorites/matches", query);
}

// A signed-in visitor's favorites, kept on our server.
export function fetchMyFavorites(token) {
  return get("/live/v1/me/favorites", {}, { token });
}

// All of a signed-in visitor's favorites, replacing the kept ones.
export function saveMyFavorites(token, favorites) {
  return get("/live/v1/me/favorites", {}, { token, body: favorites });
}

// Start fetching a match the visitor is about to open.
export function prefetchMatch(id) {
  const hit = recent.get(id);
  if (hit && Date.now() - hit.at < REUSE_MS) return;
  recent.set(id, { at: Date.now(), promise: get(`/live/v1/matches/${encodeURIComponent(id)}`) });
}
