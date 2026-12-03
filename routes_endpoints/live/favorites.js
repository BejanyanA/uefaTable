// A visitor's favorites (owner, 2026-12-03): teams, competitions and
// matches, what an account may keep of them, and which of their matches
// the Favorites screen shows.
//
// The rule every client follows: a match is a favorite when it was starred
// itself, or when one of its teams is a favorite and the match was not
// unstarred on its own ("except"). Unstarring one match of a favorite team
// leaves the team and its other matches as they are.
//
// Pure functions: no fetch, no database, the time is passed in.

import { isInPlay, isOver, PHASE } from "./model.js";
import { kickoffMs } from "./arrange.js";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// What one account may keep. Generous for a fan, small for the database.
export const LIMITS = { teams: 50, competitions: 50, matches: 200, except: 300 };
// What the Favorites screen may ask for at once (its query): as many teams
// and competitions as an account may keep.
export const QUERY_LIMITS = { teams: LIMITS.teams, competitions: LIMITS.competitions, matches: 50, except: 300 };
// How many matches the Favorites screen shows at most: one for each of the
// most teams and competitions an account may keep, and starred ones.
export const SHOW_MAX = 100;
// Matches starting within this time are listed; beyond it, only each
// favorite team's next match.
export const AHEAD_MS = 7 * DAY;
// A match that ended stays on the list this long after its kick-off, so its
// final score can still be seen there.
export const ENDED_KEEP_MS = 4 * HOUR;
// Starred matches older than this are dropped when the favorites are saved.
export const KEEP_PAST_MS = 30 * DAY;

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isId(value) {
  return typeof value === "string" && ID.test(value);
}

function isDate(value) {
  return typeof value === "string" && DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function text(value, max) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function httpsUrl(value) {
  if (typeof value !== "string" || value.length > 400) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

function unique(list, keyOf) {
  const seen = new Set();
  return list.filter((item) => {
    const key = keyOf(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// What a client sent, made safe to keep: known shapes only, ids as ids,
// nothing past the limits, starred matches of long ago dropped. Anything
// else in the body is ignored. Returns null for a body that is not an object.
export function cleanFavorites(body, now) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const list = (value) => (Array.isArray(value) ? value : []);
  const oldest = new Date(now - KEEP_PAST_MS).toISOString().slice(0, 10);

  const teams = unique(
    list(body.teams)
      .filter((x) => x && isId(x.id))
      .map((x) => ({ id: x.id, name: text(x.name, 80), logo: httpsUrl(x.logo) })),
    (x) => x.id,
  ).slice(0, LIMITS.teams);

  const competitions = unique(list(body.competitions).filter(isId), (x) => x).slice(0, LIMITS.competitions);

  const matches = unique(
    list(body.matches)
      .filter((x) => x && isId(x.id) && isDate(x.date) && x.date >= oldest)
      .map((x) => ({ id: x.id, date: x.date })),
    (x) => x.id,
  ).slice(0, LIMITS.matches);

  const except = unique(
    list(body.except)
      .filter((x) => x && isId(x.id) && isDate(x.date) && x.date >= oldest)
      .map((x) => ({ id: x.id, date: x.date, teams: list(x.teams).filter(isId).slice(0, 2) })),
    (x) => x.id,
  ).slice(0, LIMITS.except);

  return { teams, competitions, matches, except };
}

// The Favorites screen's query, from its address:
//   teams=t1,t2   competitions=la-liga,c_71   matches=m1@2026-12-06,m2@2026-12-07   except=m3,m4
// Unknown or malformed parts are left out. Returns null when nothing is asked.
export function readQuery(params) {
  const split = (name) => (params.get(name) || "").split(",").map((x) => x.trim()).filter(Boolean);
  const teams = [...new Set(split("teams").filter(isId))].slice(0, QUERY_LIMITS.teams);
  const matches = unique(
    split("matches")
      .map((x) => {
        const [id, date] = x.split("@");
        return { id, date };
      })
      .filter((x) => isId(x.id) && isDate(x.date)),
    (x) => x.id,
  ).slice(0, QUERY_LIMITS.matches);
  const except = [...new Set(split("except").filter(isId))].slice(0, QUERY_LIMITS.except);
  const competitions = [...new Set(split("competitions").filter(isId))].slice(0, QUERY_LIMITS.competitions);
  if (teams.length === 0 && matches.length === 0 && competitions.length === 0) return null;
  return { teams, matches, except, competitions };
}

// The UTC dates whose day lists hold the starred matches worth looking up:
// from yesterday (a match on now) to the last day a list is kept for.
export function datesToLookUp(matches, now, daysAhead) {
  const from = new Date(now - DAY).toISOString().slice(0, 10);
  const to = new Date(now + daysAhead * DAY).toISOString().slice(0, 10);
  return [...new Set(matches.map((m) => m.date).filter((d) => d >= from && d <= to))].sort();
}

function teamIdsOf(match) {
  return [match.home?.team?.id, match.away?.team?.id].filter(Boolean).map(String);
}

// Which of the found matches the Favorites screen shows, in its order:
// in play first, then those to come (soonest first), then those just ended
// (latest first).
//
// A favorite team brings one match only (owner, 2026-12-03): the one it
// is playing, or else its next one however far away. A match starred on
// its own shows while in play, when it starts within AHEAD_MS, and until
// ENDED_KEEP_MS after its kick-off.
export function pickFavoriteMatches(found, { teams, matches, except, competitions = [] }, now) {
  const teamSet = new Set(teams);
  const competitionSet = new Set(competitions);
  const starred = new Set(matches.map((m) => m.id));
  const unstarred = new Set(except);
  const isFavorite = (m) => !unstarred.has(m.id) && (starred.has(m.id) || teamIdsOf(m).some((id) => teamSet.has(id)));

  const every = unique(found.filter(Boolean), (m) => m.id).sort((a, b) => kickoffMs(a) - kickoffMs(b));
  const all = every.filter(isFavorite);
  // In play, unless an old stored copy still says so long after the match
  // (a season's copy is fixed on its next refresh).
  const on = (m) => isInPlay(m) && kickoffMs(m) >= now - ENDED_KEEP_MS;
  const toCome = (m) => !isOver(m) && !isInPlay(m) && kickoffMs(m) >= now - HOUR;
  const called = (m) => m.phase === PHASE.POSTPONED || m.phase === PHASE.CANCELLED;
  const justEnded = (m) => isOver(m) && !called(m) && kickoffMs(m) <= now && now - kickoffMs(m) <= ENDED_KEEP_MS;

  const chosen = new Set();
  for (const m of all) {
    if (starred.has(m.id) && (on(m) || justEnded(m) || (toCome(m) && kickoffMs(m) <= now + AHEAD_MS))) chosen.add(m.id);
  }
  for (const id of teamSet) {
    const mine = all.filter((m) => teamIdsOf(m).includes(id));
    const one = mine.find(on) || mine.find(toCome);
    if (one) chosen.add(one.id);
  }
  // A starred competition brings one match too (owner, 2026-12-04): the one
  // it is playing, or else its next one. Its matches are not favorites by
  // it, so this one shows without a filled star.
  for (const key of competitionSet) {
    const its = every.filter((m) => m.competition === key && !unstarred.has(m.id));
    const one = its.find(on) || its.find(toCome);
    if (one) chosen.add(one.id);
  }

  const shown = every.filter((m) => chosen.has(m.id));
  return [
    ...shown.filter(on),
    ...shown.filter(toCome),
    ...shown.filter(justEnded).reverse(),
  ].slice(0, SHOW_MAX);
}
