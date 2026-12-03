// What to fetch, how long it stays fresh, and how the day's request
// allowance is protected. Routes ask this file; this file asks the provider
// and the cache.
//
// The promise it keeps: the number of provider calls depends on what is being
// watched and on the clock, never on how many people are watching.

import * as cache from "./cache.js";
import {
  LIVE_REFRESH_SECONDS, dayRefreshSeconds, forList, groupByCompetition,
  matchesInWindow, mayBeInPlay, overlay, stillRunningFromBefore,
} from "./arrange.js";
import { FEATURED, featuredCompetition, featuredIndex } from "./competitions.js";
import { addDays, daysBetween, localDateOf, localDayWindow, utcDateOf, utcDatesOf } from "./day.js";
import { cleanFavorites, datesToLookUp, pickFavoriteMatches } from "./favorites.js";
import { detailsAnswer, detailsFreshFor, detailsRefreshSeconds, missingFreshFor } from "./details.js";
import { isInPlay, isOver, makeSquadPlayer } from "./model.js";
import { birthCountriesToAsk, formOf, oneNumberEach, rankPlayers, splitMatches, squadGroups, tableExcerpt, tablesOf, withBirthCountries } from "./team.js";
import { getProvider } from "./providers/index.js";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

// How long each stored copy counts as fresh. The same numbers are in the
// request budget (.claude/skills/live-section-quality/references/request-budget.md);
// change both together.
const FRESH = {
  live: LIVE_REFRESH_SECONDS * SECOND,
  dateInProgress: 10 * MINUTE,
  dateAhead: 60 * MINUTE,
  dateFinished: 24 * HOUR,
};

// How far from today a viewer may go. A fixed range, so nobody can make us
// fetch years of dates.
export const DAYS_BACK = 7;
export const DAYS_AHEAD = 7;

// A match that left the live list is kept in live answers this long, so
// clients that only refresh scores still learn how it ended.
const ENDED_KEEP_MS = 15 * MINUTE;
const MAX_ENDED_LOOKUPS = 40;
const PREVIOUS_LOOK_MAX_MS = 30 * MINUTE;
const KEY_SETTLE = "settle";

// A request waits at most this long for a fresh live list before it is
// answered from the stored one.
const WAIT_FOR_FRESH_MS = 1200;

// When the day view was answered with a live list older than its refresh
// time, the client asks for the new one this soon (the refresh started with
// the day answer is usually done by then).
const LIVE_CATCH_UP_SECONDS = 2;
// After a failed refresh, the earliest moment anyone tries again.
const RETRY_AFTER_FAILURE_MS = 3 * SECOND;

// Budget guard: past these shares of the daily allowance we slow down.
const SLOW_AT = 0.7;
const STOP_AT = 0.9;
const LIVE_WHEN_STOPPED_MS = 60 * SECOND;

const KEY_LIVE = "live";
const KEY_QUOTA = "quota";
const dateKey = (utcDate) => `date:${utcDate}`;
const matchKey = (id) => `match:${id}`;

export class LiveError extends Error {
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

// ---------------------------------------------------------------- allowance

async function readQuota(env, now) {
  const stored = await cache.read(env, KEY_QUOTA);
  const quota = stored?.value;
  if (!quota || quota.day !== utcDateOf(now)) return null;
  return quota;
}

// The provider tells us what is left with every answer; that is the truth.
async function recordQuota(env, quota, now) {
  if (!quota) return;
  await cache.write(env, KEY_QUOTA, { day: utcDateOf(now), ...quota }, now);
}

function usedShare(quota) {
  if (!quota || !quota.limitPerDay) return 0;
  return 1 - quota.remainingToday / quota.limitPerDay;
}

// ---------------------------------------------------------------- stored copies

// The stored copy of `key`, refreshed through `fetcher` when it is too old.
//
// wait = false: answer at once with what we have and refresh in the
//               background (the next request gets the new copy).
// wait = true:  the request that wins the refresh waits a short moment for
//               the new copy, then falls back to what we have while the
//               refresh carries on in the background.
//
// Returns { value, fetchedAt, stale }. `stale` means we wanted a newer copy
// and could not get one.
async function stored(env, ctx, { key, freshFor, fetcher, wait, now, mayRefresh = true }) {
  const have = await cache.read(env, key);
  const freshMs = freshFor(have?.value || null);
  const age = have ? now - have.fetchedAt : Infinity;
  if (have && age <= freshMs) return { ...have, stale: false };

  const tooOld = have ? age > freshMs * 3 : true;
  if (!mayRefresh) {
    if (have) return { ...have, stale: true };
    throw new LiveError("unavailable", 503);
  }

  if (await cache.claim(env, key, now)) {
    const refreshing = (async () => {
      try {
        const value = await fetcher(have);
        const at = Date.now();
        // Answer as soon as the value is here; storing it finishes in the
        // background (the claim is held until then).
        const writing = cache.write(env, key, value, at);
        if (ctx?.waitUntil) ctx.waitUntil(writing.catch((err) => console.error(`live: could not store ${key}: ${err?.message || err}`)));
        else await writing;
        return { value, fetchedAt: at, stale: false };
      } catch (err) {
        console.error(`live: could not refresh ${key}: ${err?.message || err}`);
        await cache.release(env, key, Date.now() + RETRY_AFTER_FAILURE_MS).catch(() => {});
        return null;
      }
    })();

    // The fetch always finishes, even if the visitor who started it leaves
    // (a first fetch of some rankings takes many seconds); otherwise its
    // claim would hold and nothing be stored (seen 2026-11-30).
    ctx?.waitUntil?.(refreshing);
    if (!have) {
      const fresh = await refreshing;
      if (fresh) return fresh;
      throw new LiveError("unavailable", 503);
    }
    if (!wait) return { ...have, stale: tooOld };
    const fresh = await Promise.race([refreshing, new Promise((r) => setTimeout(() => r(null), WAIT_FOR_FRESH_MS))]);
    return fresh || { ...have, stale: tooOld };
  }

  // Someone else is refreshing this key right now.
  if (have) return { ...have, stale: tooOld };
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 300));
    const again = await cache.read(env, key);
    if (again) return { ...again, stale: false };
  }
  throw new LiveError("unavailable", 503);
}

// ---------------------------------------------------------------- provider data

// Every match of one UTC calendar date.
async function loadDate(env, ctx, utcDate, now, quota) {
  const today = utcDateOf(now);
  const share = usedShare(quota);
  const slow = share >= SLOW_AT ? 2 : 1;

  // A date whose matches are all over does not change any more.
  const freshFor = (have) => {
    // A copy stored before competitions said whether they keep a table
    // (2026-11-30) is fetched again once.
    if (have && have.version !== DAY_VERSION) return 0;
    if (have && have.matches.length > 0 && have.matches.every(isOver)) return FRESH.dateFinished;
    return (utcDate > today ? FRESH.dateAhead : FRESH.dateInProgress) * slow;
  };

  return stored(env, ctx, {
    key: dateKey(utcDate),
    freshFor,
    wait: false,
    now,
    mayRefresh: share < STOP_AT,
    fetcher: async () => {
      const { matches, competitions, tableSeasons, quota: left } = await getProvider(env).getMatchesByDate(env, { date: utcDate });
      await recordQuota(env, left, Date.now());
      await rememberTables(env, competitions, tableSeasons, Date.now()).catch((err) => console.error(`live: could not note tables: ${err?.message || err}`));
      return { matches, competitions, version: DAY_VERSION };
    },
  });
}

const DAY_VERSION = 2;

// The competitions seen in the day lists that keep a table, with the season
// their matches are in: { key: { season, competition, at } }. A table may be
// asked for only for these (and our featured ones), so no address can make
// us call the provider for a competition nobody plays in. Kept for 30 days
// after a competition was last seen.
const KEY_TABLES = "tables-known";
const TABLES_KEEP_MS = 30 * 24 * HOUR;

async function rememberTables(env, competitions, tableSeasons, now) {
  const seen = Object.entries(tableSeasons || {}).filter(([key, season]) => Number.isInteger(season) && competitions?.[key] && featuredIndex(key) < 0);
  if (seen.length === 0) return;
  const have = (await cache.read(env, KEY_TABLES))?.value || {};
  const change = {};
  // Not seen for a month: dropped (null removes it in the merge).
  for (const [key, entry] of Object.entries(have)) if (!entry || now - entry.at >= TABLES_KEEP_MS) change[key] = null;
  for (const [key, season] of seen) {
    const old = have[key];
    // Written again at most once a day per competition unless its season changes.
    if (old && old.season === season && now - old.at < 24 * HOUR) continue;
    change[key] = { season, competition: competitions[key], at: now };
  }
  if (Object.keys(change).length > 0) await cache.merge(env, KEY_TABLES, change, now);
}

async function knownTable(env, key) {
  const copy = await cache.read(env, KEY_TABLES);
  return copy?.value?.[key] || null;
}

// Ask the provider how a few matches stand now, and correct the stored days
// with the answer, so a match that ended is not shown as live from an old copy.
async function settle(env, ids) {
  const provider = getProvider(env);
  const settled = [];
  for (let i = 0; i < ids.length; i += provider.MAX_IDS_PER_CALL) {
    try {
      const { matches, quota } = await provider.getMatchesByIds(env, { ids: ids.slice(i, i + provider.MAX_IDS_PER_CALL) });
      await recordQuota(env, quota, Date.now());
      settled.push(...matches);
    } catch {
      // Their state arrives with the next refresh of their date instead.
    }
  }

  const byDate = new Map();
  for (const match of settled) {
    const key = dateKey(utcDateOf(Date.parse(match.kickoff)));
    if (!byDate.has(key)) byDate.set(key, new Map());
    byDate.get(key).set(match.id, match);
  }
  for (const [key, fresher] of byDate) {
    await cache.patch(env, key, (day) => ({
      ...day,
      // Stored days carry no events; those come with the live list.
      matches: day.matches.map((m) => (fresher.has(m.id) ? { ...fresher.get(m.id), events: undefined } : m)),
    }));
  }
  return settled;
}

// Every match in play, plus the ones that ended in the last minutes.
// wait = false answers at once from the stored list (the day view: its
// first paint must not wait for the provider, owner 2026-12-01).
async function loadLive(env, ctx, now, quota, { wait = true } = {}) {
  const share = usedShare(quota);
  let freshMs = FRESH.live;
  if (share >= SLOW_AT) freshMs *= 2;
  if (share >= STOP_AT) freshMs = LIVE_WHEN_STOPPED_MS;

  return stored(env, ctx, {
    key: KEY_LIVE,
    freshFor: () => freshMs,
    wait,
    now,
    fetcher: async (previous) => {
      const { matches, competitions, quota: left } = await getProvider(env).getLiveMatches(env);
      await recordQuota(env, left, Date.now());
      const at = Date.now();
      const liveIds = new Set(matches.map((m) => m.id));

      // Matches that were in play at the previous look and are gone now have
      // ended. Only trust a recent previous look: after a long pause their
      // dates are refreshed anyway.
      let justEnded = [];
      if (previous && at - previous.fetchedAt < PREVIOUS_LOOK_MAX_MS) {
        const gone = previous.value.matches.filter((m) => !liveIds.has(m.id)).slice(0, MAX_ENDED_LOOKUPS);
        if (gone.length > 0) justEnded = (await settle(env, gone.map((m) => m.id))).map((match) => ({ match, endedAt: at }));
      }
      const ended = [...(previous?.value.ended || []), ...justEnded]
        .filter((e) => at - e.endedAt < ENDED_KEEP_MS && !liveIds.has(e.match.id));
      if (share < SLOW_AT) ctx?.waitUntil?.(warmDetails(env, ctx, matches).catch(() => {}));
      return { matches, competitions, ended };
    },
  });
}

// ---------------------------------------------------------------- answers

function meta({ fetchedAt, stale, refreshAfterSeconds }) {
  return {
    updatedAt: new Date(fetchedAt).toISOString().replace(/\.\d{3}Z$/, "Z"),
    refreshAfterSeconds,
    stale: Boolean(stale),
  };
}

export function getCompetitions(now) {
  return {
    data: { competitions: FEATURED },
    meta: meta({ fetchedAt: now, stale: false, refreshAfterSeconds: 24 * 60 * 60 }),
  };
}

// The opening screen: the matches of one day in the viewer's own time zone.
export async function getDay(env, ctx, { date, tz, now }) {
  const today = localDateOf(now, tz);
  const day = date || today;
  const distance = daysBetween(today, day);
  if (distance < -DAYS_BACK || distance > DAYS_AHEAD) throw new LiveError("out_of_range", 400);

  const quota = await readQuota(env, now);
  const window = localDayWindow(day, tz);
  const dates = utcDatesOf(window);
  const days = await Promise.all(dates.map((d) => loadDate(env, ctx, d, now, quota)));

  // Have the days next to this one ready, so switching day is instant and
  // does not depend on the provider answering at that moment.
  const around = [];
  if (distance > -DAYS_BACK) around.push(addDays(dates[0], -1));
  if (distance < DAYS_AHEAD) around.push(addDays(dates[dates.length - 1], 1));
  ctx?.waitUntil?.(Promise.all(around.map((d) => loadDate(env, ctx, d, now, quota).catch(() => {}))));

  let matches = days.flatMap((d) => matchesInWindow(d.value.matches, window));
  const competitions = Object.assign({}, ...days.map((d) => d.value.competitions));
  // How old the answer is. If a part of it is older than it should be, that
  // part's age is what matters (it is what a client shows). Otherwise the
  // oldest copy that could still change: a date whose matches are all over is
  // as good as new however long ago it was fetched.
  const parts = [...days];
  const changing = days.filter((d) => !(d.value.matches.length > 0 && d.value.matches.every(isOver)));

  // While something is on, lay the live list over the day: the stored day may
  // be minutes old, the live list seconds.
  let live = null;
  // In the first hours of today, matches from before midnight may still be on.
  const isToday = day === today;
  const earlyToday = isToday && now - window.start < 4 * HOUR;
  if (earlyToday || matches.some((m) => mayBeInPlay(m, now))) {
    try {
      // The stored live list, without waiting for the provider: a new one is
      // fetched in the background, and the client asks for it right away
      // (refreshAfterSeconds below). Waiting here made the first open of Live
      // up to 1.2 s slower whenever the list was older than 15 s, which with
      // few visitors was most of the time (seen 2026-12-01).
      const fresh = await loadLive(env, ctx, now, quota, { wait: false });
      const fresher = new Map();
      for (const e of fresh.value.ended) fresher.set(e.match.id, e.match);
      for (const m of fresh.value.matches) fresher.set(m.id, m);
      matches = overlay(matches, fresher);
      Object.assign(competitions, fresh.value.competitions);

      // Still on from before midnight (or just finished): add them to today.
      if (isToday) {
        const listed = new Set(matches.map((m) => m.id));
        const running = [...fresh.value.matches, ...fresh.value.ended.map((e) => e.match)];
        matches = matches.concat(
          stillRunningFromBefore(running, window, now)
            .filter((m) => !listed.has(m.id))
            .map((m) => ({ ...m, events: undefined }))
        );
      }

      // Stored as in play but missing from a current live list: it ended while
      // nobody was watching. Find out how, once (the stored day is corrected).
      if (!fresh.stale) {
        const orphans = matches.filter((m) => isInPlay(m) && !fresher.has(m.id)).slice(0, MAX_ENDED_LOOKUPS);
        if (orphans.length > 0 && (await cache.claim(env, KEY_SETTLE, now))) {
          const settled = await settle(env, orphans.map((m) => m.id));
          matches = overlay(matches, new Map(settled.map((m) => [m.id, m])));
        }
      }
      parts.push(fresh);
      const liveIsOld = now - fresh.fetchedAt > LIVE_REFRESH_SECONDS * SECOND;
      live = {
        count: matches.filter(isInPlay).length,
        refreshAfterSeconds: liveIsOld ? LIVE_CATCH_UP_SECONDS : LIVE_REFRESH_SECONDS,
      };
    } catch {
      // No live list at all: the scores shown are only as new as the day.
      parts.push({ fetchedAt: Math.min(...days.map((d) => d.fetchedAt)), stale: true });
    }
  }

  const oldParts = parts.filter((p) => p.stale);
  const stale = oldParts.length > 0;
  const fetchedAt = Math.min(...(stale ? oldParts : changing.length > 0 ? changing : days).map((p) => p.fetchedAt));

  return {
    data: {
      date: day,
      timeZone: tz,
      today,
      previousDate: distance > -DAYS_BACK ? addDays(day, -1) : null,
      nextDate: distance < DAYS_AHEAD ? addDays(day, 1) : null,
      // The days a viewer may ask for, so no client has to know the rule.
      range: { from: addDays(today, -DAYS_BACK), to: addDays(today, DAYS_AHEAD) },
      live,
      groups: groupByCompetition(matches, competitions),
    },
    meta: meta({ fetchedAt, stale, refreshAfterSeconds: dayRefreshSeconds(matches, now) }),
  };
}

// Only what changes quickly: the matches in play, and those just ended.
// Clients replace their copy of each match by id.
export async function getLive(env, ctx, { now }) {
  const quota = await readQuota(env, now);
  const fresh = await loadLive(env, ctx, now, quota);
  const { matches, ended } = fresh.value;
  return {
    data: {
      matches: matches.map(forList),
      ended: ended.map((e) => forList(e.match)),
    },
    meta: meta({
      fetchedAt: fresh.fetchedAt,
      stale: fresh.stale,
      refreshAfterSeconds: matches.length > 0 ? LIVE_REFRESH_SECONDS : 60,
    }),
  };
}

async function fetchDetails(env, id) {
  const { found, quota: left } = await getProvider(env).getMatchDetails(env, { id });
  await recordQuota(env, left, Date.now());
  return { found };
}

// The live list, started early when the match was in it at its last look, so
// it is fetched alongside the details instead of after them.
function matchMayBeLive(id, now, env, ctx, quota) {
  return cache.read(env, KEY_LIVE).then((have) => {
    if (!have || !have.value.matches.some((m) => m.id === id)) return null;
    return loadLive(env, ctx, now, quota);
  }).catch(() => null);
}

// Matches of the competitions we feature get their details fetched once
// while they are in play, before anyone opens them, so the first visitor to
// open one does not wait for the provider. A few per live refresh; each match
// only once (later refreshes happen when someone opens it).
const WARM_PER_REFRESH = 3;

async function warmDetails(env, ctx, matches) {
  const featured = matches.filter((m) => featuredIndex(m.competition) >= 0 && isInPlay(m));
  if (featured.length === 0) return;
  const keys = featured.map((m) => matchKey(m.id));
  const known = await cache.existing(env, keys);
  const todo = featured.filter((m) => !known.has(matchKey(m.id))).slice(0, WARM_PER_REFRESH);
  for (const m of todo) {
    await stored(env, ctx, {
      key: matchKey(m.id),
      freshFor: () => 0,
      wait: false,
      now: Date.now(),
      fetcher: () => fetchDetails(env, m.id),
    }).catch(() => {});
  }
}

// Standings: one stored copy per competition and season, shared by every
// match of it. Ours change after each round; 30 minutes is plenty.
const STANDINGS_FRESH = { featured: 30 * MINUTE, other: 60 * MINUTE };
// A match answer waits this long at most for a table nobody fetched yet;
// the fetch carries on and the next answer has it.
const STANDINGS_WAIT_MS = 1500;

function loadStandings(env, ctx, competition, season, now, quota) {
  const share = usedShare(quota);
  const slow = share >= SLOW_AT ? 2 : 1;
  const fresh = (featuredIndex(competition) >= 0 ? STANDINGS_FRESH.featured : STANDINGS_FRESH.other) * slow;
  return stored(env, ctx, {
    key: `standings:${competition}:${season}`,
    // A copy stored before rows carried their zone (2026-11-30), or read with
    // an older reading of the provider's words, is fetched again once.
    freshFor: (have) => (have?.standings && have.standings.zonesVersion !== 6 ? 0 : fresh),
    wait: false,
    now,
    mayRefresh: share < STOP_AT,
    fetcher: async () => {
      const { standings, quota: left } = await getProvider(env).getStandings(env, { competition, season });
      await recordQuota(env, left, Date.now());
      return { standings };
    },
  });
}

// The table of a match's competition, if it has one and it can be had in
// time; null otherwise (the match answer never fails for want of it).
async function standingsFor(env, ctx, found, now, quota) {
  const { details, match } = found;
  if (!details.hasTable || !Number.isInteger(details.season)) return null;
  const loading = loadStandings(env, ctx, match.competition, details.season, now, quota)
    .then((copy) => copy.value.standings)
    .catch(() => null);
  ctx?.waitUntil?.(loading);
  return Promise.race([loading, new Promise((r) => setTimeout(() => r(null), STANDINGS_WAIT_MS))]);
}

// The players missing a match (injured, suspended, ...): one stored copy per
// match, asked for when someone opens it (times in details.js). Like the
// table, the answer waits only a moment for a list nobody fetched yet.
async function missingFor(env, ctx, match, now, quota) {
  const share = usedShare(quota);
  const slow = share >= SLOW_AT ? 2 : 1;
  const loading = stored(env, ctx, {
    key: `missing:${match.id}`,
    // A list stored before it carried photos (2026-11-29) is fetched again.
    freshFor: (have) => (have?.missing?.[0] && have.missing[0].player.photo === undefined
      ? 0
      : missingFreshFor(match, now) * slow),
    wait: false,
    now,
    mayRefresh: share < STOP_AT,
    fetcher: async () => {
      const { missing, quota: left } = await getProvider(env).getMissingPlayers(env, { id: match.id });
      await recordQuota(env, left, Date.now());
      return { missing };
    },
  })
    .then((copy) => copy.value.missing)
    .catch(() => null);
  ctx?.waitUntil?.(loading);
  return Promise.race([loading, new Promise((r) => setTimeout(() => r(null), STANDINGS_WAIT_MS))]);
}

// A competition's whole table (GET /competitions/{key}/standings), from the
// same stored copy the match details use. Featured competitions may be asked
// for directly; any other only if a day list showed it with a table
// (KEY_TABLES) or its table is already stored, so no address can cause a call
// for a competition nobody plays in.
export const STANDINGS_REFRESH_SECONDS = 30 * 60;

export function currentSeason(now) {
  // European seasons start in summer and are named by their first year.
  const at = new Date(now);
  return at.getUTCMonth() >= 6 ? at.getUTCFullYear() : at.getUTCFullYear() - 1;
}

// The season a competition is in now, as the provider counts it: a
// tournament (EURO, World Cup) keeps its last edition until the next starts,
// and leagues turn over when the provider says so. Asked once a day per
// featured competition; the summer rule when it cannot be had.
const SEASON_FRESH = 24 * 60 * MINUTE;

async function seasonNow(env, ctx, key, now, quota) {
  if (featuredIndex(key) < 0) return currentSeason(now);
  try {
    const copy = await stored(env, ctx, {
      key: `season:${key}`,
      freshFor: () => SEASON_FRESH,
      wait: false,
      now,
      mayRefresh: usedShare(quota) < STOP_AT,
      fetcher: async () => {
        const { season, quota: left } = await getProvider(env).getCurrentSeason(env, { competition: key });
        await recordQuota(env, left, Date.now());
        return { season };
      },
    });
    return Number.isInteger(copy.value?.season) ? copy.value.season : currentSeason(now);
  } catch {
    return currentSeason(now);
  }
}

export async function getCompetitionStandings(env, ctx, { key, season, now }) {
  const quota = await readQuota(env, now);
  // Any other competition: one the day lists showed with a table (its season
  // is known from its matches), or one whose table is already stored.
  const { year, competition } = await competitionSeason(env, ctx, key, season, now, quota);
  const copy = await loadStandings(env, ctx, key, year, now, quota);
  const standings = copy.value.standings;
  if (!standings || standings.tables.length === 0) throw new LiveError("not_found", 404);
  return {
    data: {
      competition,
      season: Number.isInteger(standings.season) ? standings.season : year,
      tables: standings.tables,
      // The zones the rows use, in order: { key, label } (label: the
      // provider's own words, for zones a client has no text for).
      zones: Array.isArray(standings.zones) ? standings.zones : [],
    },
    meta: meta({ fetchedAt: copy.fetchedAt, stale: copy.stale, refreshAfterSeconds: STANDINGS_REFRESH_SECONDS }),
  };
}

// ---------------------------------------------------------------- a competition's season

// Which competitions may be asked for (as for their table): ours, any a day
// list showed with a table, or one whose table is already stored. Gives the
// season to use and what we know of the competition.
async function competitionSeason(env, ctx, key, season, now, quota) {
  const featured = featuredIndex(key) >= 0;
  const known = featured ? null : await knownTable(env, key);
  const year = Number.isInteger(season) ? season : known ? known.season : await seasonNow(env, ctx, key, now, quota);
  if (!featured && !known && !(await cache.read(env, `standings:${key}:${year}`))) throw new LiveError("not_found", 404);
  return { year, competition: featuredCompetition(key) || known?.competition || null };
}

// Every match of the season, grouped by round in the order they are played
// (by each round's middle match), and the round to show first.
export function roundsOf(matches, now) {
  const sorted = [...matches].sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff) || String(a.id).localeCompare(String(b.id)));
  const rounds = [];
  const byName = new Map();
  for (const m of sorted) {
    const name = m.round || "";
    if (!byName.has(name)) {
      const round = { name: name || null, matches: [] };
      byName.set(name, round);
      rounds.push(round);
    }
    byName.get(name).matches.push(m);
  }
  // A round's place: its middle match, so one match moved far earlier or
  // later (rearranged, postponed) does not move the whole round.
  const middle = (r) => Date.parse(r.matches[Math.floor((r.matches.length - 1) / 2)].kickoff);
  rounds.sort((a, b) => middle(a) - middle(b));
  // The round shown first: the one with a match in play; else the first
  // round with at least half of its matches still to come (a round with only
  // a postponed match left is over for the visitor, owner 2026-11-30); else
  // the first with anything left; else the last.
  const live = sorted.find(isInPlay);
  const left = (r) => r.matches.filter((m) => !isOver(m)).length;
  const ahead = rounds.find((r) => left(r) > 0 && left(r) * 2 >= r.matches.length);
  const any = rounds.find((r) => left(r) > 0);
  const current = live ? live.round : (ahead || any || rounds[rounds.length - 1])?.name;
  return { rounds, currentRound: current || null };
}

function matchesFreshFor(have, now, slow) {
  const list = have?.matches || [];
  const soon = list.some((m) => isInPlay(m) || (!isOver(m) && Math.abs(Date.parse(m.kickoff) - now) < 3 * HOUR));
  if (soon) return 5 * MINUTE * slow;
  const today = list.some((m) => !isOver(m) && Date.parse(m.kickoff) - now < 24 * HOUR && Date.parse(m.kickoff) > now - 3 * HOUR);
  return (today ? 30 * MINUTE : 6 * HOUR) * slow;
}

// A competition's season of matches, one stored copy: its Matches tab and
// the Favorites screen read the same.
function loadCompetitionMatches(env, ctx, key, year, now, quota) {
  const share = usedShare(quota);
  const slow = share >= SLOW_AT ? 2 : 1;
  return stored(env, ctx, {
    key: `matches:${key}:${year}`,
    freshFor: (have) => matchesFreshFor(have, now, slow),
    wait: false,
    now,
    mayRefresh: share < STOP_AT,
    fetcher: async () => {
      const { matches, quota: left } = await getProvider(env).getCompetitionMatches(env, { competition: key, season: year });
      await recordQuota(env, left, Date.now());
      return { matches: matches.map((m) => ({ ...m, events: undefined })) };
    },
  });
}

// GET /competitions/{key}/matches: the season's matches by round.
export async function getCompetitionMatches(env, ctx, { key, season, now }) {
  const quota = await readQuota(env, now);
  const { year, competition } = await competitionSeason(env, ctx, key, season, now, quota);
  const slow = usedShare(quota) >= SLOW_AT ? 2 : 1;
  const copy = await loadCompetitionMatches(env, ctx, key, year, now, quota);
  const matches = copy.value.matches || [];
  if (matches.length === 0) throw new LiveError("not_found", 404);
  const { rounds, currentRound } = roundsOf(matches, now);
  const fresh = matchesFreshFor(copy.value, now, slow);
  return {
    data: { competition, season: year, currentRound, rounds },
    meta: meta({ fetchedAt: copy.fetchedAt, stale: copy.stale, refreshAfterSeconds: Math.round(fresh / SECOND) }),
  };
}

// GET /competitions/{key}/players: top scorers, assists and cards. Four
// provider calls per copy, so kept for hours.
const PLAYERS_FRESH = { featured: 6 * HOUR, other: 12 * HOUR };

export async function getCompetitionPlayers(env, ctx, { key, season, now }) {
  const quota = await readQuota(env, now);
  const { year, competition } = await competitionSeason(env, ctx, key, season, now, quota);
  const share = usedShare(quota);
  const slow = share >= SLOW_AT ? 2 : 1;
  const fresh = (featuredIndex(key) >= 0 ? PLAYERS_FRESH.featured : PLAYERS_FRESH.other) * slow;
  const copy = await stored(env, ctx, {
    key: `players:${key}:${year}`,
    freshFor: () => fresh,
    wait: false,
    now,
    mayRefresh: share < STOP_AT,
    fetcher: async () => {
      const { players, quota: left } = await getProvider(env).getTopPlayers(env, { competition: key, season: year });
      await recordQuota(env, left, Date.now());
      return { players };
    },
  });
  const players = copy.value.players || {};
  const list = (name) => (Array.isArray(players[name]) ? players[name] : []);
  const data = { competition, season: year, scorers: list("scorers"), assists: list("assists"), yellowCards: list("yellowCards"), redCards: list("redCards") };
  if (!data.scorers.length && !data.assists.length && !data.yellowCards.length && !data.redCards.length) throw new LiveError("not_found", 404);
  return { data, meta: meta({ fetchedAt: copy.fetchedAt, stale: copy.stale, refreshAfterSeconds: Math.round(fresh / SECOND) }) };
}

// One match with all its events, line-ups and statistics. Fetched only when
// someone opens that match, and stored for everyone (times in details.js).
export async function getMatch(env, ctx, { id, now }) {
  const key = matchKey(id);
  // Only matches we have listed: an id we never showed costs no call.
  if (!(await cache.read(env, key)) && !(await cache.listsMatch(env, id))) throw new LiveError("not_found", 404);

  const quota = await readQuota(env, now);
  const share = usedShare(quota);
  const slow = share >= SLOW_AT ? 2 : 1;

  // While it may be in play, the live list is fetched alongside: score,
  // minute and events are newer there.
  const liveFirst = matchMayBeLive(id, now, env, ctx, quota);
  const copy = await stored(env, ctx, {
    key,
    // A copy stored before details carried the season (2026-11-29) is
    // fetched again once, so its match can show the table.
    // So is one stored before line-ups carried photos (2026-11-29).
    freshFor: (have) => (have?.found && (have.found.details.season === undefined
      || have.found.details.lineups?.home?.starters?.[0]?.photo === undefined)
      ? 0
      : detailsFreshFor(have?.found?.match || null, now) * (have?.found ? slow : 1)),
    // A copy we have is answered at once, even if old: clients ask again
    // soon, and the refresh carries on in the background.
    wait: false,
    now,
    mayRefresh: share < STOP_AT,
    fetcher: () => fetchDetails(env, id),
  });
  const found = copy.value.found;
  if (!found) throw new LiveError("not_found", 404);

  // While it may be in play, the live list is newer than the stored details:
  // score, minute and events every 15 seconds.
  const parts = [copy];
  let fresher = null;
  if (mayBeInPlay(found.match, now)) {
    try {
      const live = await (liveFirst || loadLive(env, ctx, now, quota));
      fresher = live.value.matches.find((m) => m.id === id) || live.value.ended.find((e) => e.match.id === id)?.match || null;
      if (fresher) parts.push(live);
    } catch {
      // The stored details are all there is.
    }
  }

  const [standings, missing] = await Promise.all([
    standingsFor(env, ctx, found, now, quota),
    missingFor(env, ctx, found.match, now, quota),
  ]);
  const answer = detailsAnswer(found, fresher, standings, missing);
  const oldParts = parts.filter((p) => p.stale);
  return {
    data: answer,
    meta: meta({
      fetchedAt: Math.min(...(oldParts.length > 0 ? oldParts : parts).map((p) => p.fetchedAt)),
      stale: oldParts.length > 0,
      refreshAfterSeconds: detailsRefreshSeconds(answer.match, now, LIVE_REFRESH_SECONDS),
    }),
  };
}

// For the people running the site, not for clients: how much of the day's
// allowance is used.
export async function getQuota(env, now) {
  return readQuota(env, now);
}

// ---------------------------------------------------------------- a team

// A team's page is fetched only when someone opens it, and one stored copy
// serves everyone. How long each part keeps:
const TEAM_FRESH = {
  info: 7 * 24 * HOUR, // name, crest, ground: they hardly change
  squad: 24 * HOUR, // the squad and the coach (2 calls)
  players: 12 * HOUR, // the players' numbers for the season (2 or 3 calls)
};

// Only teams we have shown (in a day, the live list, a season's matches or
// a table): an id we never listed costs no call.
async function checkTeam(env, id) {
  if (await cache.read(env, `team:${id}`)) return;
  if (!(await cache.listsTeam(env, id))) throw new LiveError("not_found", 404);
}

function loadTeamInfo(env, ctx, id, now, quota) {
  const share = usedShare(quota);
  return stored(env, ctx, {
    key: `team:${id}`,
    freshFor: () => TEAM_FRESH.info,
    wait: false,
    now,
    mayRefresh: share < STOP_AT,
    fetcher: async () => {
      const { info, quota: left } = await getProvider(env).getTeam(env, { id });
      await recordQuota(env, left, Date.now());
      return { info };
    },
  });
}

// A team's matches of the season, all competitions. Kept like a
// competition's matches, but never fresher than 30 minutes: while one of its
// matches is on, its score comes from the live list (every 15 s) instead.
// The key starts with "matches:" so its match ids can be opened.
function teamMatchesFreshFor(have, now, slow) {
  return Math.max(30 * MINUTE * slow, matchesFreshFor(have, now, slow));
}

function loadTeamMatches(env, ctx, id, season, now, quota) {
  const share = usedShare(quota);
  const slow = share >= SLOW_AT ? 2 : 1;
  return stored(env, ctx, {
    key: `matches:team-${id}:${season}`,
    freshFor: (have) => teamMatchesFreshFor(have, now, slow),
    wait: false,
    now,
    mayRefresh: share < STOP_AT,
    fetcher: async () => {
      const { matches, competitions, tableSeasons, quota: left } = await getProvider(env).getTeamMatches(env, { id, season });
      const at = Date.now();
      await recordQuota(env, left, at);
      // Its competitions' tables may then be asked for, as from a day list.
      await rememberTables(env, competitions, tableSeasons, at).catch((err) => console.error(`live: could not note tables: ${err?.message || err}`));
      return { matches: matches.map((m) => ({ ...m, events: undefined })), competitions, tableSeasons };
    },
  });
}

// The team's matches with the ones in play brought up to date from the live
// list. Also when to ask again: 15 s while one is in play, else as stored.
async function teamMatchesNow(env, ctx, id, season, now, quota) {
  const copy = await loadTeamMatches(env, ctx, id, season, now, quota);
  let matches = copy.value.matches || [];
  const parts = [copy];
  if (matches.some((m) => mayBeInPlay(m, now))) {
    try {
      const live = await loadLive(env, ctx, now, quota, { wait: false });
      const fresher = new Map();
      for (const m of live.value.matches) fresher.set(m.id, { ...m, events: undefined });
      for (const e of live.value.ended || []) fresher.set(e.match.id, { ...e.match, events: undefined });
      matches = overlay(matches, fresher);
      parts.push(live);
    } catch {
      // The stored matches are all there is.
    }
  }
  const slow = usedShare(quota) >= SLOW_AT ? 2 : 1;
  const refreshAfterSeconds = matches.some((m) => mayBeInPlay(m, now))
    ? LIVE_REFRESH_SECONDS
    : Math.round(teamMatchesFreshFor({ matches }, now, slow) / SECOND);
  const oldParts = parts.filter((p) => p.stale);
  return {
    matches,
    competitions: copy.value.competitions || {},
    tableSeasons: copy.value.tableSeasons || {},
    meta: meta({
      fetchedAt: Math.min(...(oldParts.length > 0 ? oldParts : parts).map((p) => p.fetchedAt)),
      stale: oldParts.length > 0,
      refreshAfterSeconds,
    }),
  };
}

// GET /teams/{id}: the team, its next match, its last results and form, its
// place in its league's table, and which tables it is in.
export async function getTeam(env, ctx, { id, now }) {
  await checkTeam(env, id);
  const quota = await readQuota(env, now);
  const season = currentSeason(now);
  const [infoCopy, got] = await Promise.all([
    loadTeamInfo(env, ctx, id, now, quota),
    teamMatchesNow(env, ctx, id, season, now, quota),
  ]);
  const info = infoCopy.value.info;
  if (!info) throw new LiveError("not_found", 404);
  const { upcoming, results } = splitMatches(got.matches);
  const tables = tablesOf(got.matches, got.tableSeasons).map((x) => ({ ...x, competition: got.competitions[x.competition] || featuredCompetition(x.competition) }))
    .filter((x) => x.competition);
  // The league's table around the team, if it can be had in a moment (as
  // a match's table: the answer never waits long for it).
  let standing = null;
  if (tables.length > 0) {
    const first = tables[0];
    const loading = loadStandings(env, ctx, first.competition.key, first.season, now, quota)
      .then((copy) => tableExcerpt(copy.value.standings, id))
      .catch(() => null);
    ctx?.waitUntil?.(loading);
    const rows = await Promise.race([loading, new Promise((r) => setTimeout(() => r(null), STANDINGS_WAIT_MS))]);
    if (rows) standing = { competition: first.competition, season: first.season, ...rows };
  }
  const used = new Set([...upcoming.slice(0, 1), ...results.slice(0, 5)].map((m) => m.competition));
  return {
    data: {
      ...info,
      season,
      nextMatch: upcoming[0] || null,
      lastMatches: results.slice(0, 5),
      form: formOf(results, id),
      standing,
      tables,
      competitions: Object.fromEntries(Object.entries(got.competitions).filter(([key]) => used.has(key))),
    },
    meta: meta({
      fetchedAt: Math.min(infoCopy.fetchedAt, Date.parse(got.meta.updatedAt)),
      stale: infoCopy.stale || got.meta.stale,
      refreshAfterSeconds: got.meta.refreshAfterSeconds,
    }),
  };
}

// GET /teams/{id}/matches: the season's matches, those to come and those
// played.
export async function getTeamMatches(env, ctx, { id, now }) {
  await checkTeam(env, id);
  const quota = await readQuota(env, now);
  const season = currentSeason(now);
  const got = await teamMatchesNow(env, ctx, id, season, now, quota);
  if (got.matches.length === 0) throw new LiveError("not_found", 404);
  const { upcoming, results } = splitMatches(got.matches);
  return { data: { season, upcoming, results, competitions: got.competitions }, meta: got.meta };
}

// The season's numbers of a team's players (the Player stats tab, and the
// squad's birth countries): one stored copy for both. The number in the key
// went up when birth countries were added (2026-12-03).
function loadTeamPlayers(env, ctx, id, season, now, quota, fresh) {
  return stored(env, ctx, {
    key: `team-players:${id}:${season}:2`,
    freshFor: () => fresh,
    wait: false,
    now,
    mayRefresh: usedShare(quota) < STOP_AT,
    fetcher: async () => {
      const { players, quota: left } = await getProvider(env).getTeamPlayers(env, { id, season });
      await recordQuota(env, left, Date.now());
      return { players };
    },
  });
}

// The squad does not wait longer than this for the birth countries; without
// them it is asked for again soon.
const SQUAD_COUNTRIES_WAIT_MS = 4000;
const SQUAD_AGAIN_SECONDS = 60;

// Players without season numbers (young players who have not played) get
// their birth country one call each, once: it does not change. At most this
// many calls a time; kept for 90 days.
const BIRTH_ASK_MAX = 25;
const BIRTH_FRESH = 90 * 24 * HOUR;

function loadBirthCountries(env, ctx, id, players, totals, now, quota) {
  const toAsk = (value) => birthCountriesToAsk(players, totals, value?.countries, BIRTH_ASK_MAX);
  return stored(env, ctx, {
    key: `team-born:${id}`,
    // New players without numbers: asked for at once.
    freshFor: (value) => (toAsk(value).length > 0 ? 0 : BIRTH_FRESH),
    wait: true,
    now,
    mayRefresh: usedShare(quota) < SLOW_AT,
    fetcher: async (have) => {
      const before = have?.value?.countries || {};
      const ids = toAsk(have?.value);
      if (ids.length === 0) return { countries: before };
      const { countries, quota: left } = await getProvider(env).getBirthCountries(env, { ids });
      await recordQuota(env, left, Date.now());
      return { countries: { ...before, ...countries } };
    },
  });
}

// GET /teams/{id}/squad: the players by position and the coach.
export async function getTeamSquad(env, ctx, { id, now }) {
  await checkTeam(env, id);
  const quota = await readQuota(env, now);
  const share = usedShare(quota);
  const fresh = TEAM_FRESH.squad * (share >= SLOW_AT ? 2 : 1);
  const totals = Promise.race([
    loadTeamPlayers(env, ctx, id, currentSeason(now), now, quota, TEAM_FRESH.players * (share >= SLOW_AT ? 2 : 1)).catch(() => null),
    new Promise((r) => setTimeout(() => r(null), SQUAD_COUNTRIES_WAIT_MS)),
  ]);
  const copy = await stored(env, ctx, {
    key: `team-squad:${id}`,
    freshFor: () => fresh,
    wait: false,
    now,
    mayRefresh: share < STOP_AT,
    fetcher: async () => {
      const { squad, quota: left } = await getProvider(env).getSquad(env, { id });
      await recordQuota(env, left, Date.now());
      return { squad };
    },
  });
  const squad = copy.value.squad;
  if (!squad || (squad.players.length === 0 && !squad.coach)) throw new LiveError("not_found", 404);
  const numbers = await totals;
  const seasonTotals = numbers?.value?.players || null;
  // The rest, one by one: only once the season's numbers are here (they
  // cover most players), and not waited for long.
  const looked = numbers && birthCountriesToAsk(squad.players, seasonTotals, null, 1).length > 0
    ? await Promise.race([
      loadBirthCountries(env, ctx, id, squad.players, seasonTotals, now, quota).catch(() => null),
      new Promise((r) => setTimeout(() => r(null), SQUAD_COUNTRIES_WAIT_MS)),
    ])
    : null;
  const countries = looked?.value?.countries || null;
  const complete = numbers && birthCountriesToAsk(squad.players, seasonTotals, countries, 1).length === 0;
  const provider = getProvider(env);
  const players = withBirthCountries(squad.players, seasonTotals, countries)
    .map((p) => makeSquadPlayer({ ...p, birthFlag: p.birthCountry ? provider.countryFlag?.(p.birthCountry) : null }));
  return {
    data: { coach: squad.coach, groups: squadGroups(oneNumberEach(players, seasonTotals)) },
    meta: meta({ fetchedAt: copy.fetchedAt, stale: copy.stale, refreshAfterSeconds: complete ? Math.round(fresh / SECOND) : SQUAD_AGAIN_SECONDS }),
  };
}

// GET /teams/{id}/players: the team's players ranked by goals, assists and
// cards over the season, all competitions together.
export async function getTeamPlayers(env, ctx, { id, now }) {
  await checkTeam(env, id);
  const quota = await readQuota(env, now);
  const share = usedShare(quota);
  const fresh = TEAM_FRESH.players * (share >= SLOW_AT ? 2 : 1);
  const season = currentSeason(now);
  const [copy, infoCopy] = await Promise.all([
    loadTeamPlayers(env, ctx, id, season, now, quota, fresh),
    loadTeamInfo(env, ctx, id, now, quota).catch(() => null),
  ]);
  const team = infoCopy?.value?.info?.team || null;
  const ranked = rankPlayers(copy.value.players || [], team);
  if (!ranked.scorers.length && !ranked.assists.length && !ranked.yellowCards.length && !ranked.redCards.length) throw new LiveError("not_found", 404);
  return {
    data: { season, ...ranked },
    meta: meta({ fetchedAt: copy.fetchedAt, stale: copy.stale, refreshAfterSeconds: Math.round(fresh / SECOND) }),
  };
}

// ---------------------------------------------------------------- favorites

// GET /favorites/matches: the Favorites screen (owner, 2026-12-03): the
// favorite matches to show, and what we know of the starred competitions
// (name, logo, country). The favorites come in the query (readQuery in
// favorites.js), so a visitor who is not signed in is served the same way.
// It reads only stored copies that other screens keep anyway: each team's
// season of matches (as its page), the day lists of the starred matches'
// dates, the live list and the list of known tables. A team nobody has shown
// costs no call.
export async function getFavoriteMatches(env, ctx, { query, now }) {
  const quota = await readQuota(env, now);
  const season = currentSeason(now);

  const teamCopies = await Promise.all(query.teams.map(async (id) => {
    try {
      await checkTeam(env, id);
      return await loadTeamMatches(env, ctx, id, season, now, quota);
    } catch {
      return null;
    }
  }));
  const dates = datesToLookUp(query.matches, now, DAYS_AHEAD);
  const dayCopies = await Promise.all(dates.map((d) => loadDate(env, ctx, d, now, quota).catch(() => null)));
  // Each starred competition brings its next match (owner, 2026-12-04):
  // from its season of matches, as its Matches tab keeps it.
  const competitionCopies = await Promise.all(query.competitions.map(async (key) => {
    try {
      const { year } = await competitionSeason(env, ctx, key, null, now, quota);
      return await loadCompetitionMatches(env, ctx, key, year, now, quota);
    } catch {
      return null;
    }
  }));

  const wanted = new Set(query.matches.map((m) => m.id));
  let found = [
    ...teamCopies.flatMap((c) => c?.value.matches || []),
    ...dayCopies.flatMap((c) => (c?.value.matches || []).filter((m) => wanted.has(m.id))),
    ...competitionCopies.flatMap((c, i) => (c?.value.matches || []).map((m) => ({ ...m, competition: m.competition || query.competitions[i] }))),
  ];
  const competitions = Object.assign({}, ...teamCopies.map((c) => c?.value.competitions || {}), ...dayCopies.map((c) => c?.value.competitions || {}));
  const parts = [...teamCopies, ...dayCopies, ...competitionCopies].filter(Boolean);

  if (found.some((m) => mayBeInPlay(m, now))) {
    try {
      const live = await loadLive(env, ctx, now, quota, { wait: false });
      const fresher = new Map();
      for (const e of live.value.ended || []) fresher.set(e.match.id, e.match);
      for (const m of live.value.matches) fresher.set(m.id, m);
      found = overlay(found, fresher);
      Object.assign(competitions, live.value.competitions);
      parts.push(live);
    } catch {
      // The stored copies are all there is.
    }
  }

  const shown = pickFavoriteMatches(found, query, now);
  const used = new Set(shown.map((m) => m.competition));
  // The starred competitions: ours from our own list, the others as a day
  // list last showed them with their table.
  if (query.competitions.length > 0) {
    const tables = query.competitions.some((key) => !featuredCompetition(key)) ? (await cache.read(env, KEY_TABLES))?.value || {} : {};
    for (const key of query.competitions) {
      const known = featuredCompetition(key) || tables[key]?.competition || competitions[key] || null;
      if (!known) continue;
      competitions[key] = known;
      used.add(key);
    }
  }
  const oldParts = parts.filter((p) => p.stale);
  const changing = parts.filter((p) => !(p.value?.matches?.length > 0 && p.value.matches.every(isOver)));
  const fetchedAt = Math.min(now, ...(oldParts.length > 0 ? oldParts : changing).map((p) => p.fetchedAt));
  return {
    data: {
      matches: shown.map(forList),
      competitions: Object.fromEntries(Object.entries(competitions).filter(([key]) => used.has(key))),
    },
    meta: meta({
      fetchedAt,
      stale: oldParts.length > 0,
      refreshAfterSeconds: shown.some((m) => mayBeInPlay(m, now)) ? LIVE_REFRESH_SECONDS : (dayRefreshSeconds(shown, now) ?? 600),
    }),
  };
}

// A signed-in visitor's favorites, the same on every device. One row per
// account (db/migrations/003_live_favorites.sql).
export async function getAccountFavorites(env, { userId, now }) {
  const row = await env.core_data.prepare("SELECT body, updated_at FROM live_favorites WHERE user_id = ?").bind(userId).first();
  let body = null;
  try {
    body = row ? JSON.parse(row.body) : null;
  } catch {
    body = null;
  }
  const favorites = cleanFavorites(body || {}, now);
  const updatedAt = row?.updated_at || 0;
  return {
    data: { ...favorites, updatedAt: updatedAt ? new Date(updatedAt).toISOString().replace(/\.\d{3}Z$/, "Z") : null },
    meta: meta({ fetchedAt: now, stale: false, refreshAfterSeconds: 300 }),
  };
}

// The whole list replaces the stored one (the client keeps it and sends it
// all on every change).
export async function saveAccountFavorites(env, { userId, body, now }) {
  const favorites = cleanFavorites(body, now);
  if (!favorites) throw new LiveError("bad_request", 400);
  await env.core_data.prepare(
    `INSERT INTO live_favorites (user_id, body, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
  ).bind(userId, JSON.stringify(favorites), now).run();
  return {
    data: { ...favorites, updatedAt: new Date(now).toISOString().replace(/\.\d{3}Z$/, "Z") },
    meta: meta({ fetchedAt: now, stale: false, refreshAfterSeconds: 300 }),
  };
}
