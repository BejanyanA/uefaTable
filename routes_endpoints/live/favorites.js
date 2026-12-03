// A visitor's favorites (owner, 2026-12-03): teams, competitions and
// matches, and what an account may keep of them.
//
// The rule every client follows: a match is a favorite when it was starred
// itself, or when one of its teams is a favorite and the match was not
// unstarred on its own ("except"). Unstarring one match of a favorite team
// leaves the team and its other matches as they are.
//
// Pure functions: no fetch, no database, the time is passed in.

const DAY = 24 * 60 * 60 * 1000;

// What one account may keep. Generous for a fan, small for the database.
export const LIMITS = { teams: 50, competitions: 50, matches: 200, except: 300 };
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
