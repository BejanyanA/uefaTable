// The visitor's favorites (owner, 2026-12-03): teams, competitions and
// matches, starred with the star in a sheet's bar or on a match row.
//
// Where they are kept (owner's choice, "Account and device"): signed out, on
// this device; signed in, on our server, so every device shows the same,
// with a copy here for an instant start. Favorites starred while signed out
// join the account at the first sign-in on this device. After signing out,
// the account's copy is cleared from the device.
//
// The rule (the same on the server, routes_endpoints/live/favorites.js): a
// match is a favorite when it was starred itself, or when one of its teams
// is a favorite and the match was not unstarred on its own ("except").
//
// No DOM: listeners hear of every change (onFavoritesChange).

import * as api from "./api.js";
import { STORAGE_KEYS } from "../utils/storageKeys.js";

const KEY = "live_favorites_v1";
// Starred and unstarred matches older than this are dropped, as on the
// server (KEEP_PAST_MS in routes_endpoints/live/favorites.js).
const KEEP_PAST_DAYS = 30;
// Changes made one after another are saved together.
const SAVE_AFTER_MS = 400;
// How often the account's copy is asked for again at most (another device
// may have changed it).
const RECHECK_MS = 60 * 1000;

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function empty() {
  return { teams: [], competitions: [], matches: [], except: [], owner: null, dirty: false };
}

function read() {
  try {
    const saved = JSON.parse(storage()?.getItem(KEY) || "null");
    if (!saved || typeof saved !== "object") return empty();
    return {
      teams: Array.isArray(saved.teams) ? saved.teams : [],
      competitions: Array.isArray(saved.competitions) ? saved.competitions : [],
      matches: Array.isArray(saved.matches) ? saved.matches : [],
      except: Array.isArray(saved.except) ? saved.except : [],
      owner: saved.owner ?? null,
      dirty: Boolean(saved.dirty),
    };
  } catch {
    return empty();
  }
}

let state = read();
let version = 0;
const listeners = new Set();

function write() {
  try {
    storage()?.setItem(KEY, JSON.stringify(state));
  } catch {
    // Full or private: the favorites last as long as the page.
  }
}

function changed() {
  version += 1;
  write();
  for (const fn of listeners) {
    try {
      fn();
    } catch (err) {
      console.error(err);
    }
  }
}

// ---------------------------------------------------------------- reading

// Grows on every change: views compare it to know when to redraw.
export function favoritesVersion() {
  return version;
}

export function onFavoritesChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function isTeamFavorite(id) {
  return state.teams.some((t) => t.id === id);
}

export function isCompetitionFavorite(key) {
  return state.competitions.includes(key);
}

function teamIdsOf(match) {
  return [match?.home?.team?.id, match?.away?.team?.id].filter(Boolean);
}

// `match`: one of the API's matches (its id and its two teams).
export function isMatchFavorite(match) {
  if (!match) return false;
  if (state.except.some((x) => x.id === match.id)) return false;
  if (state.matches.some((x) => x.id === match.id)) return true;
  return teamIdsOf(match).some(isTeamFavorite);
}

// Starred competitions, in the order they were starred.
export function favoriteCompetitions() {
  return [...state.competitions];
}

// Starred teams ({ id, name, logo }), in the order they were starred.
export function favoriteTeams() {
  return state.teams.map((team) => ({ ...team }));
}

// The Favorites screen's question (api.fetchFavoriteMatches), or null when
// nothing is starred. The same favorites give the same question, so it can
// be compared to know when to ask again.
export function favoritesQuery() {
  if (!hasFavoriteMatches() && state.competitions.length === 0) return null;
  return {
    teams: state.teams.map((t) => t.id).join(","),
    competitions: state.competitions.join(","),
    matches: state.matches.map((m) => `${m.id}@${m.date}`).join(","),
    except: state.teams.length > 0 ? state.except.map((m) => m.id).join(",") : "",
  };
}

export function hasFavoriteMatches() {
  return state.teams.length > 0 || state.matches.length > 0;
}

// ---------------------------------------------------------------- changing

function utcDate(kickoff) {
  return typeof kickoff === "string" ? kickoff.slice(0, 10) : new Date().toISOString().slice(0, 10);
}

function prune() {
  const oldest = new Date(Date.now() - KEEP_PAST_DAYS * 86400000).toISOString().slice(0, 10);
  state.matches = state.matches.filter((m) => m.date >= oldest);
  state.except = state.except.filter((m) => m.date >= oldest && (m.teams || []).some(isTeamFavorite));
}

function commit() {
  prune();
  state.dirty = true;
  changed();
  scheduleSave();
}

// `team`: { id, name, logo }. Starring a team brings back the matches of it
// that were unstarred one by one; unstarring it leaves the matches starred
// on their own.
export function toggleTeam(team) {
  if (!team?.id) return;
  if (isTeamFavorite(team.id)) {
    state.teams = state.teams.filter((t) => t.id !== team.id);
  } else {
    state.teams = [...state.teams, { id: team.id, name: team.name || "", logo: team.logo || null }];
    state.except = state.except.filter((x) => !(x.teams || []).includes(team.id));
  }
  commit();
}

export function toggleCompetition(key) {
  if (!key) return;
  state.competitions = isCompetitionFavorite(key)
    ? state.competitions.filter((k) => k !== key)
    : [...state.competitions, key];
  commit();
}

// Unstarring a match of a favorite team takes only that match away (owner):
// the team and its other matches stay.
export function toggleMatch(match) {
  if (!match?.id) return;
  const entry = { id: match.id, date: utcDate(match.kickoff) };
  const byTeam = teamIdsOf(match).some(isTeamFavorite);
  if (isMatchFavorite(match)) {
    state.matches = state.matches.filter((x) => x.id !== match.id);
    if (byTeam) state.except = [...state.except, { ...entry, teams: teamIdsOf(match) }];
  } else {
    state.except = state.except.filter((x) => x.id !== match.id);
    if (!byTeam) state.matches = [...state.matches, entry];
  }
  commit();
}

// ---------------------------------------------------------------- the account

function token() {
  try {
    return storage()?.getItem(STORAGE_KEYS.AUTH_TOKEN) || null;
  } catch {
    return null;
  }
}

// The account a token is for: only to know whose favorites the device
// holds. The server checks the token itself.
function accountOf(tok) {
  try {
    const part = tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const id = JSON.parse(atob(part)).id;
    return id === undefined || id === null ? null : String(id);
  } catch {
    return null;
  }
}

function body() {
  return { teams: state.teams, competitions: state.competitions, matches: state.matches, except: state.except };
}

function adopt(saved) {
  state.teams = saved.teams || [];
  state.competitions = saved.competitions || [];
  state.matches = saved.matches || [];
  state.except = saved.except || [];
}

function union(list, more, keyOf) {
  const seen = new Set(list.map(keyOf));
  return [...list, ...more.filter((x) => !seen.has(keyOf(x)))];
}

let saveTimer = null;
let saving = null;

function scheduleSave() {
  clearTimeout(saveTimer);
  if (!token()) return;
  saveTimer = setTimeout(save, SAVE_AFTER_MS);
}

async function save() {
  const tok = token();
  const owner = tok ? accountOf(tok) : null;
  if (!tok || !owner) return;
  // Signed in since the device's copy was last brought together with the
  // account: that comes first (it saves afterwards).
  if (state.owner !== owner) {
    syncFavorites({ force: true });
    return;
  }
  if (saving) {
    await saving;
    if (!state.dirty) return;
  }
  const sent = JSON.stringify(body());
  saving = api.saveMyFavorites(tok, body());
  const answer = await saving;
  saving = null;
  // Still the same account, and nothing changed meanwhile.
  if (answer.ok && state.owner === owner && JSON.stringify(body()) === sent) {
    state.dirty = false;
    write();
  }
}

let checkedAt = 0;
let checkedToken = null;
let checking = null;

// Bring the device's copy and the account's together. Called when Live
// opens and when a sheet opens; asks the server at most once a minute, and
// at once when the visitor signed in or out.
export function syncFavorites({ force = false } = {}) {
  const tok = token();
  const owner = tok ? accountOf(tok) : null;
  if (!owner) {
    checkedToken = null;
    // Signed out: an account's favorites do not stay on the device.
    if (state.owner) {
      state = empty();
      changed();
    }
    return Promise.resolve();
  }
  if (checking) return checking;
  if (!force && tok === checkedToken && Date.now() - checkedAt < RECHECK_MS) return Promise.resolve();
  checking = (async () => {
    const answer = await api.fetchMyFavorites(tok);
    checking = null;
    if (!answer.ok || token() !== tok) return;
    checkedAt = Date.now();
    checkedToken = tok;
    const before = JSON.stringify(body());
    if (state.owner !== owner) {
      // First sign-in on this device: what was starred here signed out joins
      // the account. Another account's copy (signed out, then this one
      // signed in before Live was opened again) joins nothing.
      const mine = state.owner === null ? body() : { teams: [], competitions: [], matches: [], except: [] };
      adopt(answer.data);
      state.teams = union(state.teams, mine.teams, (t) => t.id);
      state.competitions = union(state.competitions, mine.competitions, (k) => k);
      state.matches = union(state.matches, mine.matches, (m) => m.id);
      state.except = union(state.except, mine.except, (m) => m.id);
      state.owner = owner;
      state.dirty = mine.teams.length + mine.competitions.length + mine.matches.length + mine.except.length > 0;
    } else if (!state.dirty) {
      // The account's copy is the true one (another device may have changed it).
      adopt(answer.data);
    }
    prune();
    if (JSON.stringify(body()) !== before) changed();
    else write();
    if (state.dirty) save();
  })();
  return checking;
}
