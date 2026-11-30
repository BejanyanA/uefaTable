// API-Sports as a live data provider.
//
// Every provider folder exports these same functions, and each answers in our
// model (see ../../model.js) together with what is left of the day's
// allowance: { matches, competitions, quota }.

import { ProviderError, request } from "./client.js";
import { currentSeasonOf, fixtureRef, mapFixtures, mapLeaders, mapMatchDetails, mapMissing, mapStandings } from "./map.js";
import { competitionRef } from "./competitions.js";

export { ProviderError };

// Their "by ids" call takes at most this many matches.
const IDS_PER_CALL = 20;

async function fixtures(env, params) {
  const { items, quota } = await request(env, "/fixtures", params);
  return { ...mapFixtures(items), quota };
}

// Every match of one UTC calendar date ("2026-11-25"), all competitions.
// Also `tableSeasons`: { competitionKey: season } for the competitions that
// keep a table.
export function getMatchesByDate(env, { date }) {
  return fixtures(env, { date, timezone: "UTC" });
}

// Every match in play right now, with its goals and cards.
export function getLiveMatches(env) {
  return fixtures(env, { live: "all" });
}

// The current state of a few known matches (one call for up to 20 of them).
export async function getMatchesByIds(env, { ids }) {
  const refs = ids.map(fixtureRef).filter(Boolean).slice(0, IDS_PER_CALL);
  if (refs.length === 0) return { matches: [], competitions: {}, quota: null };
  return fixtures(env, { ids: refs.join("-") });
}

export const MAX_IDS_PER_CALL = IDS_PER_CALL;

// One match with everything known about it: all events, line-ups, team
// statistics, venue and referee. `null` when the provider has no such match.
export async function getMatchDetails(env, { id }) {
  const ref = fixtureRef(id);
  if (!ref) return { found: null, quota: null };
  const { items, quota } = await request(env, "/fixtures", { id: ref });
  return { found: items.length > 0 ? mapMatchDetails(items[0]) : null, quota };
}

// The standings of one competition and season: { season, tables }, or null
// when the competition has none or is not one we can name.
export async function getStandings(env, { competition, season }) {
  const ref = competitionRef(competition);
  if (!ref || !Number.isInteger(season)) return { standings: null, quota: null };
  const { items, quota } = await request(env, "/standings", { league: ref, season });
  const standings = mapStandings(items);
  return { standings: standings.tables.length > 0 ? standings : null, quota };
}

// Every match of one competition and season (all rounds, played or not):
// { matches, competitions }.
export async function getCompetitionMatches(env, { competition, season }) {
  const ref = competitionRef(competition);
  if (!ref || !Number.isInteger(season)) return { matches: [], competitions: {}, quota: null };
  return fixtures(env, { league: ref, season, timezone: "UTC" });
}

// A competition's player rankings for a season: { scorers, assists,
// yellowCards, redCards }, each a list of leaders (up to 20). Four calls.
const RANKINGS = [
  ["scorers", "/players/topscorers"],
  ["assists", "/players/topassists"],
  ["yellowCards", "/players/topyellowcards"],
  ["redCards", "/players/topredcards"],
];

export async function getTopPlayers(env, { competition, season }) {
  const ref = competitionRef(competition);
  if (!ref || !Number.isInteger(season)) return { players: null, quota: null };
  const answers = await Promise.all(RANKINGS.map(([, path]) => request(env, path, { league: ref, season })));
  const players = {};
  RANKINGS.forEach(([name], i) => { players[name] = mapLeaders(answers[i].items, ref); });
  // The lowest allowance left among the four answers.
  const quota = answers.map((a) => a.quota).filter(Boolean).sort((a, b) => a.remainingToday - b.remainingToday)[0] || null;
  return { players, quota };
}

// The season a competition is in now, as the provider counts it (a
// tournament keeps its last edition until the next starts): a year, or null.
export async function getCurrentSeason(env, { competition }) {
  const ref = competitionRef(competition);
  if (!ref) return { season: null, quota: null };
  const { items, quota } = await request(env, "/leagues", { id: ref });
  return { season: currentSeasonOf(items), quota };
}

// The players who miss one match (injured, suspended, ...), each with its
// team's id: [{ teamId, player }].
export async function getMissingPlayers(env, { id }) {
  const ref = fixtureRef(id);
  if (!ref) return { missing: [], quota: null };
  const { items, quota } = await request(env, "/injuries", { fixture: ref });
  return { missing: mapMissing(items), quota };
}
