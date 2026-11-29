// Turns a stored match with its details into the match details answer.
//
// Pure functions: no fetch, no database, the time is passed in. These are the
// rules every client would otherwise repeat (what each player did, when to
// ask again), so they live here, once.

import { EVENT, PERIOD, PHASE, isInPlay, isOver } from "./model.js";

const MINUTE = 60 * 1000;

// Line-ups are published about an hour before kick-off. From this long
// before, a match not started yet is asked about more often.
export const LINEUP_WINDOW_MS = 90 * MINUTE;

// How long the details of a match stay fresh in our stored copy.
//   in play       2 minutes (score, minute and events come from the live
//                 list in between, every 15 s)
//   lineup window 5 minutes, so line-ups show soon after they are published
//   ahead         60 minutes
//   over          24 hours (nothing changes any more)
export const DETAILS_FRESH = Object.freeze({
  inPlay: 2 * MINUTE,
  lineupWindow: 5 * MINUTE,
  ahead: 60 * MINUTE,
  over: 24 * 60 * MINUTE,
});

// What the details of a match are worth, by its state and the time.
export function detailsFreshFor(match, now) {
  if (!match) return DETAILS_FRESH.ahead;
  if (isOver(match)) return DETAILS_FRESH.over;
  if (isInPlay(match)) return DETAILS_FRESH.inPlay;
  const untilKickoff = Date.parse(match.kickoff) - now;
  // Past its kick-off but not yet in play: it may start any moment.
  if (untilKickoff <= LINEUP_WINDOW_MS) return DETAILS_FRESH.lineupWindow;
  return DETAILS_FRESH.ahead;
}

// When a client should ask again, in seconds; null when nothing will change.
export function detailsRefreshSeconds(match, now, liveSeconds) {
  if (isOver(match)) return null;
  if (isInPlay(match)) return liveSeconds;
  const untilKickoff = Date.parse(match.kickoff) - now;
  if (untilKickoff <= LINEUP_WINDOW_MS) return untilKickoff <= 5 * MINUTE ? liveSeconds : 120;
  return 30 * 60;
}

// What each player did, from the match's events, written onto the players:
//   goals, ownGoals   how many
//   card              "yellow", "red" or null (a second yellow is "red")
//   offAt, onAt       the minute they went off or came on, or null
export function markPlayers(lineup, events) {
  if (!lineup) return null;
  const marks = new Map();
  const markOf = (id) => {
    if (!marks.has(id)) marks.set(id, { goals: 0, ownGoals: 0, card: null, offAt: null, onAt: null });
    return marks.get(id);
  };
  for (const e of events || []) {
    if (e.type === EVENT.GOAL || e.type === EVENT.PENALTY_GOAL) {
      if (e.playerId) markOf(e.playerId).goals += 1;
    } else if (e.type === EVENT.OWN_GOAL) {
      if (e.playerId) markOf(e.playerId).ownGoals += 1;
    } else if (e.type === EVENT.YELLOW_CARD) {
      if (e.playerId) {
        const m = markOf(e.playerId);
        if (m.card === null) m.card = "yellow";
      }
    } else if (e.type === EVENT.RED_CARD) {
      if (e.playerId) markOf(e.playerId).card = "red";
    } else if (e.type === EVENT.SUBSTITUTION) {
      if (e.playerOffId) markOf(e.playerOffId).offAt = e.minute;
      if (e.playerId) markOf(e.playerId).onAt = e.minute;
    }
  }
  const withMarks = (p) => ({ ...p, ...(p.id && marks.has(p.id) ? marks.get(p.id) : { goals: 0, ownGoals: 0, card: null, offAt: null, onAt: null }) });
  return { ...lineup, starters: lineup.starters.map(withMarks), substitutes: lineup.substitutes.map(withMarks) };
}

// Events in the order they happened. The provider's order is kept for events
// in the same minute.
function inOrder(events) {
  return (events || [])
    .map((e, i) => ({ e, i }))
    .sort((a, b) => (a.e.minute ?? 0) - (b.e.minute ?? 0) || (a.e.addedTime ?? 0) - (b.e.addedTime ?? 0) || a.i - b.i)
    .map(({ e }) => e);
}

// The two teams' rows of their competition's table: { name, rows } with the
// rows in table order, or null when neither team is in it. `name` is the
// group's name in a group stage, null for a single table.
export function tableFor(standings, match) {
  if (!standings || !Array.isArray(standings.tables)) return null;
  const ids = new Set([match.home.team.id, match.away.team.id]);
  for (const table of standings.tables) {
    const rows = table.rows.filter((r) => ids.has(r.team.id));
    if (rows.length === 0) continue;
    return {
      name: table.name || null,
      rows: rows
        .sort((a, b) => a.rank - b.rank)
        .map((r) => ({ rank: r.rank, team: r.team, played: r.played, goalDifference: r.goalDifference, points: r.points })),
    };
  }
  return null;
}

// How long the list of players missing a match stays fresh: it changes
// until kick-off (an hour is enough), then never again.
export const MISSING_FRESH = Object.freeze({ ahead: 60 * MINUTE, started: 24 * 60 * MINUTE });

export function missingFreshFor(match, now) {
  if (!match) return MISSING_FRESH.ahead;
  if (isOver(match) || isInPlay(match) || Date.parse(match.kickoff) <= now) return MISSING_FRESH.started;
  return MISSING_FRESH.ahead;
}

// The players missing a match, split by team: { home, away }, or null when
// nothing is known (the provider has no list for this competition, or it is
// not loaded yet).
export function missingFor(list, match) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const home = [];
  const away = [];
  for (const { teamId, player } of list) {
    if (teamId === match.home.team.id) home.push(player);
    else if (teamId === match.away.team.id) away.push(player);
  }
  if (home.length === 0 && away.length === 0) return null;
  // Out before doubtful, then by name.
  const order = (a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === "out" ? -1 : 1);
  return { home: home.sort(order), away: away.sort(order) };
}

// The answer of GET /live/v1/matches/{id}. `fresher` is the same match from
// the live list when it is newer than the stored details (score, minute and
// events every 15 s). `standings` is the competition's table, when known;
// `missing` the provider's list of players missing the match.
export function detailsAnswer({ match, competition, details }, fresher = null, standings = null, missing = null) {
  const current = fresher ? { ...match, ...fresher, competition: match.competition } : match;
  const events = inOrder(fresher && Array.isArray(fresher.events) ? fresher.events : match.events);
  const lineups = details.lineups
    ? { home: markPlayers(details.lineups.home, events), away: markPlayers(details.lineups.away, events) }
    : null;
  return {
    match: { ...current, events },
    competition,
    venue: details.venue,
    referee: details.referee,
    // The provider fills a half-time score from kick-off; it means something
    // only once the first half is over.
    halfTime: current.phase === PHASE.SCHEDULED || (current.phase === PHASE.LIVE && current.period === PERIOD.FIRST_HALF)
      ? null
      : details.halfTime,
    lineups,
    statistics: details.statistics,
    table: tableFor(standings, current),
    // The season of the competition's table (GET /competitions/{key}/standings).
    season: Number.isInteger(details.season) ? details.season : null,
    missing: missingFor(missing, current),
  };
}
