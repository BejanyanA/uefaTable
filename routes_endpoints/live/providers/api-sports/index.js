// API-Sports as a live data provider.
//
// Every provider folder exports these same functions, and each answers in our
// model (see ../../model.js) together with what is left of the day's
// allowance: { matches, competitions, quota }.

import { ProviderError, request } from "./client.js";
import {
  countryFlag, currentSeasonOf, fixtureRef, mapBirthCountry, mapCoach, mapFixtures, mapLeaders, mapMatchDetails, mapMissing, mapPlayerTotals,
  mapSquad, mapStandings, mapTeamInfo, playerRef, teamRef,
} from "./map.js";
import { competitionRef } from "./competitions.js";

export { ProviderError };

// A country's flag (an image address) from its English name, or null.
export { countryFlag };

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
  return { players, quota: lowestQuota(answers) };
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

// The lowest allowance left among several answers.
function lowestQuota(answers) {
  return answers.map((a) => a.quota).filter(Boolean).sort((a, b) => a.remainingToday - b.remainingToday)[0] || null;
}

// What is known of one team (name, crest, country, founded, ground):
// { info } or { info: null } when the provider has no such team.
export async function getTeam(env, { id }) {
  const ref = teamRef(id);
  if (!ref) return { info: null, quota: null };
  const { items, quota } = await request(env, "/teams", { id: ref });
  return { info: mapTeamInfo(items), quota };
}

// Every match of one team in one season, all its competitions:
// { matches, competitions, tableSeasons }, as getMatchesByDate.
export function getTeamMatches(env, { id, season }) {
  const ref = teamRef(id);
  if (!ref || !Number.isInteger(season)) return Promise.resolve({ matches: [], competitions: {}, tableSeasons: {}, quota: null });
  return fixtures(env, { team: ref, season, timezone: "UTC" });
}

// A team's squad now and its coach: { squad: { players, coach } }. Two calls.
export async function getSquad(env, { id }) {
  const ref = teamRef(id);
  if (!ref) return { squad: null, quota: null };
  const answers = await Promise.all([request(env, "/players/squads", { team: ref }), request(env, "/coachs", { team: ref })]);
  return { squad: { players: mapSquad(answers[0].items), coach: mapCoach(answers[1].items, ref) }, quota: lowestQuota(answers) };
}

// The country each of a few players was born in: { countries: { id:
// country | null }, quota }. One call a player (their squad list does not
// say; their season numbers do, but only for players who have numbers).
export async function getBirthCountries(env, { ids }) {
  const wanted = ids.filter((id) => playerRef(id));
  const answers = await Promise.all(wanted.map((id) => request(env, "/players/profiles", { player: playerRef(id) })));
  const countries = {};
  wanted.forEach((id, i) => { countries[id] = mapBirthCountry(answers[i].items); });
  return { countries, quota: lowestQuota(answers) };
}

// Each player's numbers for one team over a season: { players: [totals] }.
// They answer 20 players a page: the first page says how many there are,
// the others are asked for together (a squad is 2 or 3 pages).
const MAX_PLAYER_PAGES = 4;

export async function getTeamPlayers(env, { id, season }) {
  const ref = teamRef(id);
  if (!ref || !Number.isInteger(season)) return { players: [], quota: null };
  const first = await request(env, "/players", { team: ref, season });
  const pages = Math.min(first.paging?.total || 1, MAX_PLAYER_PAGES);
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => request(env, "/players", { team: ref, season, page: i + 2 })));
  const answers = [first, ...rest];
  return { players: answers.flatMap((a) => mapPlayerTotals(a.items, ref)), quota: lowestQuota(answers) };
}
