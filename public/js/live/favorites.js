// The visitor's favorites (owner, 2026-12-03): teams, competitions and
// matches, starred with the star in a sheet's bar or on a match row.
//
// Where they are kept (owner's choice, "Account and device"): signed out, on
// this device; signed in, on our server, so every device shows the same,
// with a copy here for an instant start. The two lists are kept apart
// (owner, 2026-12-04): what was starred signed out stays the device's own
// list, joins the account at sign-in (once for each account, again after it
// changes) and shows again after signing out. Signing out clears the
// account's copy from the device.
//
// The rule (the same on the server, routes_endpoints/live/favorites.js): a
// match is a favorite when it was starred itself, or when one of its teams
// is a favorite and the match was not unstarred on its own ("except").
//
// No DOM: listeners hear of every change (onFavoritesChange).

import * as api from "./api.js";
import { STORAGE_KEYS } from "../utils/storageKeys.js";

// The device's own list: what was starred signed out.
const KEY = "live_favorites_v1";
// The signed-in account's copy, for an instant start.
const ACCOUNT_KEY = "live_favorites_account_v1";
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

function lists(saved) {
  const list = (x) => (Array.isArray(x) ? x : []);
  return {
    teams: list(saved?.teams),
    competitions: list(saved?.competitions),
    matches: list(saved?.matches),
    except: list(saved?.except),
  };
}

function readKey(key) {
  try {
    const saved = JSON.parse(storage()?.getItem(key) || "null");
    return saved && typeof saved === "object" ? saved : null;
  } catch {
    return null;
  }
}

function writeKey(key, value) {
  try {
    storage()?.setItem(key, JSON.stringify(value));
  } catch {
    // Full or private: the favorites last as long as the page.
  }
}

function dropKey(key) {
  try {
    storage()?.removeItem(key);
  } catch {
    // Nothing kept, nothing to clear.
  }
}

// `joined`: the accounts this list has joined since it last changed.
function deviceCopy() {
  const saved = readKey(KEY);
  const joined = Array.isArray(saved?.joined) ? saved.joined.map(String) : [];
  return { ...lists(saved), owner: null, dirty: false, joined };
}

// `synced`: brought together with the server at least once.
function accountCopy(owner) {
  const saved = readKey(ACCOUNT_KEY);
  if (saved && String(saved.owner) === owner) {
    return { ...lists(saved), owner, dirty: Boolean(saved.dirty), synced: Boolean(saved.synced) };
  }
  return { ...lists(null), owner, dirty: false, synced: false };
}

// Before 2026-12-04 one key held either list, "owner" set for an account's.
function moveOldCopy() {
  const saved = readKey(KEY);
  if (saved?.owner === null || saved?.owner === undefined) return;
  const owner = String(saved.owner);
  writeKey(ACCOUNT_KEY, { ...lists(saved), owner, dirty: Boolean(saved.dirty), synced: true });
  writeKey(KEY, { ...lists(null), joined: [owner] });
}

let state = null;

// Shows the list of whoever is signed in now; true when that changed.
function switchTo(owner) {
  if (state && state.owner === owner) return false;
  if (owner) {
    state = accountCopy(owner);
  } else {
    // Signed out: an account's favorites do not stay on the device.
    dropKey(ACCOUNT_KEY);
    state = deviceCopy();
  }
  return true;
}

function currentOwner() {
  const tok = token();
  return tok ? accountOf(tok) : null;
}

moveOldCopy();
switchTo(currentOwner());
let version = 0;
const listeners = new Set();

function write() {
  if (state.owner === null) writeKey(KEY, { ...body(), joined: state.joined });
  else writeKey(ACCOUNT_KEY, { ...body(), owner: state.owner, dirty: state.dirty, synced: state.synced });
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

// Changes go to the list of whoever is signed in at that moment.
function current() {
  switchTo(currentOwner());
}

function commit() {
  prune();
  state.dirty = true;
  // Changed signed out: it joins the accounts again at their next sign-in.
  if (state.owner === null) state.joined = [];
  changed();
  scheduleSave();
}

// `team`: { id, name, logo }. Starring a team brings back the matches of it
// that were unstarred one by one; unstarring it leaves the matches starred
// on their own.
export function toggleTeam(team) {
  if (!team?.id) return;
  current();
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
  current();
  state.competitions = isCompetitionFavorite(key)
    ? state.competitions.filter((k) => k !== key)
    : [...state.competitions, key];
  commit();
}

// Unstarring a match of a favorite team takes only that match away (owner):
// the team and its other matches stay.
export function toggleMatch(match) {
  if (!match?.id) return;
  current();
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

// Adds another list's favorites to the account's.
function join(more) {
  const before = JSON.stringify(body());
  state.teams = union(state.teams, more.teams, (t) => t.id);
  state.competitions = union(state.competitions, more.competitions, (k) => k);
  state.matches = union(state.matches, more.matches, (m) => m.id);
  state.except = union(state.except, more.except, (m) => m.id);
  if (JSON.stringify(body()) !== before) state.dirty = true;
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
  // Signed in since, or the account's list not read yet: that comes first
  // (it saves afterwards).
  if (state.owner !== owner || !state.synced) {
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
  if (switchTo(owner)) changed();
  if (!owner) {
    checkedToken = null;
    return Promise.resolve();
  }
  if (checking) return checking;
  if (!force && tok === checkedToken && Date.now() - checkedAt < RECHECK_MS) return Promise.resolve();
  checking = (async () => {
    const answer = await api.fetchMyFavorites(tok);
    checking = null;
    if (!answer.ok || token() !== tok || state.owner !== owner) return;
    checkedAt = Date.now();
    checkedToken = tok;
    const before = JSON.stringify(body());
    // Starred after signing in but before this first answer: kept.
    const early = state.synced ? null : body();
    // Otherwise the account's list is the true one (another device may have
    // changed it), unless a change here is still to be saved.
    if (early || !state.dirty) adopt(answer.data);
    if (early) join(early);
    // What was starred signed out joins the account; the device keeps it for
    // when the visitor signs out again.
    const device = deviceCopy();
    if (!device.joined.includes(owner)) {
      join(device);
      writeKey(KEY, { ...lists(device), joined: [...device.joined, owner] });
    }
    state.synced = true;
    prune();
    if (JSON.stringify(body()) !== before) changed();
    else write();
    if (state.dirty) save();
  })();
  return checking;
}
