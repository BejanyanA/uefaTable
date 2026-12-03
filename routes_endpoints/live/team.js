// A team's page: its matches split into those to come and those played, its
// form, the tables it is in, its squad by position and its players' rankings.
//
// Pure functions: no fetch, no database, the time is passed in. These are the
// rules every client would otherwise repeat, so they live here, once.

import { POSITION, isOver, makeLeader, makeSquadPlayer } from "./model.js";

// The team's side of a match, or null when it does not play in it.
function sideOf(match, teamId) {
  if (match.home?.team?.id === teamId) return "home";
  if (match.away?.team?.id === teamId) return "away";
  return null;
}

const byKickoff = (a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff) || String(a.id).localeCompare(String(b.id));

// Its matches still to come (and in play), soonest first, and those over,
// latest first.
export function splitMatches(matches) {
  const sorted = [...matches].sort(byKickoff);
  return {
    upcoming: sorted.filter((m) => !isOver(m)),
    results: sorted.filter(isOver).reverse(),
  };
}

// How a played match went for the team: "W", "D", "L", or null when it was
// not played to a result (postponed, cancelled, abandoned).
export function resultFor(match, teamId) {
  const which = sideOf(match, teamId);
  if (!which || match.phase !== "finished") return null;
  const mine = match[which];
  const theirs = match[which === "home" ? "away" : "home"];
  if (mine.winner === true) return "W";
  if (theirs.winner === true) return "L";
  if (Number.isInteger(mine.score) && Number.isInteger(theirs.score)) {
    if (mine.score > theirs.score) return "W";
    if (mine.score < theirs.score) return "L";
    return "D";
  }
  return null;
}

// The last five results, oldest first (as tables give form). `results`:
// latest first, as splitMatches gives them.
export function formOf(results, teamId) {
  return results.map((m) => resultFor(m, teamId)).filter(Boolean).slice(0, 5).reverse();
}

// The competitions of the season that keep a table, the one it plays most
// matches in first (its league): [{ competition, season }].
export function tablesOf(matches, tableSeasons) {
  const count = new Map();
  for (const m of matches) count.set(m.competition, (count.get(m.competition) || 0) + 1);
  return Object.entries(tableSeasons || {})
    .filter(([key, season]) => count.has(key) && Number.isInteger(season))
    .sort((a, b) => count.get(b[0]) - count.get(a[0]) || a[0].localeCompare(b[0]))
    .map(([competition, season]) => ({ competition, season }));
}

// The team's place in a competition's table and the places around it:
// { name, rows } (`name`: the group's name, or null), or null when it is not
// in the table. `size` rows, the team's in the middle where it can be.
export function tableExcerpt(standings, teamId, size = 5) {
  for (const table of standings?.tables || []) {
    const at = table.rows.findIndex((r) => r.team?.id === teamId);
    if (at < 0) continue;
    const start = Math.max(0, Math.min(at - Math.floor(size / 2), table.rows.length - size));
    return { name: table.name || null, rows: table.rows.slice(start, start + size) };
  }
  return null;
}

// The squad by position, goalkeepers first, each by shirt number (players
// without one last, by name). Players of no known position come last.
const POSITION_ORDER = [POSITION.GOALKEEPER, POSITION.DEFENDER, POSITION.MIDFIELDER, POSITION.FORWARD, null];

export function squadGroups(players) {
  const byNumber = (a, b) => (a.number ?? 1000) - (b.number ?? 1000) || a.name.localeCompare(b.name);
  return POSITION_ORDER
    .map((position) => ({ position, players: players.filter((p) => (p.position || null) === position).sort(byNumber) }))
    .filter((g) => g.players.length > 0);
}

// Each squad player's birth country (the squad list does not have it): from
// the season's player numbers, else from `looked` ({ id: country }, asked
// for one by one). Players in neither keep null.
export function withBirthCountries(players, totals, looked = null) {
  const born = new Map((totals || []).filter((x) => x.player?.id && x.birthCountry).map((x) => [x.player.id, x.birthCountry]));
  return players.map((p) => makeSquadPlayer({ ...p, birthCountry: born.get(p.id) || looked?.[p.id] || p.birthCountry || null }));
}

// The squad players whose birth country is still to be asked for: not in
// the season's numbers and never asked (`looked` keeps null for "asked, not
// known"), at most `max`.
export function birthCountriesToAsk(players, totals, looked, max) {
  const known = new Set((totals || []).filter((x) => x.player?.id && x.birthCountry).map((x) => x.player.id));
  return players.filter((p) => p.id && !known.has(p.id) && !(looked && p.id in looked)).map((p) => p.id).slice(0, max);
}

// One shirt number, one player. The provider lists the club's young players
// with the numbers of their own team (Real Madrid's Castilla), so a number
// may come twice: it stays with the player who played more this season (the
// older one when that does not tell), the others show none (owner,
// 2026-12-03).
export function oneNumberEach(players, totals) {
  const played = new Map((totals || []).filter((x) => x.player?.id).map((x) => [x.player.id, x.played ?? 0]));
  const holder = new Map();
  const rank = (p) => [played.get(p.id) ?? 0, p.age ?? 0];
  for (const p of players) {
    if (!Number.isInteger(p.number)) continue;
    const have = holder.get(p.number);
    if (!have) { holder.set(p.number, p); continue; }
    const [a, b] = [rank(p), rank(have)];
    if (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) holder.set(p.number, p);
  }
  return players.map((p) => (Number.isInteger(p.number) && holder.get(p.number) !== p ? { ...p, number: null } : p));
}

// The team's players ranked as a competition's are (scorers, assists,
// yellow and red cards), each up to 20 lines, best first. A player with
// none of the thing ranked is left out of that ranking. Ties: fewer games
// first, then by name.
const RANKED = [
  ["scorers", "goals", "assists"],
  ["assists", "assists", "goals"],
  ["yellowCards", "yellowCards", "redCards"],
  ["redCards", "redCards", "yellowCards"],
];
export const RANKING_SIZE = 20;

export function rankPlayers(totals, team) {
  const out = {};
  for (const [name, field, then] of RANKED) {
    out[name] = totals
      .filter((x) => Number.isInteger(x[field]) && x[field] > 0)
      .sort((a, b) => b[field] - a[field] || (b[then] ?? 0) - (a[then] ?? 0) || (a.played ?? 0) - (b.played ?? 0) || a.player.name.localeCompare(b.player.name))
      .slice(0, RANKING_SIZE)
      .map((x, i) => makeLeader({ rank: i + 1, player: x.player, team, played: x.played, goals: x.goals, assists: x.assists, yellowCards: x.yellowCards, redCards: x.redCards }));
  }
  return out;
}
