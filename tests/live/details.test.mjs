// Match details: the provider's answer in our own words, and the rules the
// details answer follows. Checked against a real saved answer.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mapMatchDetails } from "../../routes_endpoints/live/providers/api-sports/map.js";
import { DETAILS_FRESH, detailsAnswer, detailsFreshFor, detailsRefreshSeconds, markPlayers } from "../../routes_endpoints/live/details.js";
import { forList } from "../../routes_endpoints/live/arrange.js";
import { EVENT, PHASE, POSITION, VAR_DECISION } from "../../routes_endpoints/live/model.js";

const samples = JSON.parse(readFileSync(new URL("../../routes_endpoints/live/providers/api-sports/samples/details.json", import.meta.url), "utf8"));
const finished = () => mapMatchDetails(samples[0]);
const scheduled = () => mapMatchDetails(samples[1]);
const MIN = 60 * 1000;

test("a finished match: score, half-time, venue and referee", () => {
  const { match, competition, details } = finished();
  assert.equal(match.id, "m_1635682");
  assert.equal(competition.key, "champions-league");
  assert.equal(match.phase, PHASE.FINISHED);
  assert.deepEqual(details.halfTime, { home: 0, away: 1 });
  assert.deepEqual(details.venue, { name: "Stade Pierre-Mauroy", city: "Lille" });
  assert.equal(details.referee, "Marco Guida");
});

test("events: every kind in our words, with player ids", () => {
  const { events } = finished().match;
  const goal = events.find((e) => e.type === EVENT.GOAL);
  assert.equal(goal.side, "away");
  assert.equal(goal.minute, 15);
  assert.equal(goal.playerId, "p_1149");
  assert.equal(goal.assist, "Tom Bischof");

  // An own goal counts for the team it was scored for.
  const own = events.find((e) => e.type === EVENT.OWN_GOAL);
  assert.equal(own.side, "home");
  assert.equal(own.assist, null);

  const check = events.find((e) => e.type === EVENT.VAR);
  assert.equal(check.detail, VAR_DECISION.GOAL_CANCELLED);

  const late = events.filter((e) => e.minute === 90);
  assert.ok(late.every((e) => e.addedTime === 2));
});

test("a substitution names the player coming on and the one going off", () => {
  const { match, details } = finished();
  const starters = new Set(details.lineups.away.starters.map((p) => p.id));
  const sub = match.events.find((e) => e.type === EVENT.SUBSTITUTION && e.side === "away");
  assert.equal(sub.player, "Jamal Musiala");
  assert.equal(sub.playerOff, "Tom Bischof");
  assert.equal(starters.has(sub.playerOffId), true, "the player going off started");
  assert.equal(starters.has(sub.playerId), false, "the player coming on did not");
});

test("line-ups: formation, coach, positions and places on the pitch", () => {
  const { home } = finished().details.lineups;
  assert.equal(home.formation, "4-3-3");
  assert.equal(home.coach, "Davide Ancelotti");
  assert.equal(home.starters.length, 11);
  assert.equal(home.substitutes.length, 12);
  const keeper = home.starters[0];
  assert.equal(keeper.position, POSITION.GOALKEEPER);
  assert.deepEqual(keeper.grid, { row: 1, col: 1 });
  assert.equal(home.substitutes.every((p) => p.grid === null), true);
});

test("statistics: our keys, in order, as numbers", () => {
  const stats = finished().details.statistics;
  assert.deepEqual(stats[0], { key: "possession", format: "percent", home: 35, away: 65 });
  assert.deepEqual(stats[1], { key: "expected_goals", format: "decimal", home: 2.15, away: 1.19 });
  assert.equal(stats.every((s) => typeof s.home === "number" && typeof s.away === "number"), true);
  assert.equal(stats.some((s) => s.key === "pass_accuracy"), false, "a row both teams lack is left out");
});

test("a match not started yet has no line-ups, statistics or events", () => {
  const { match, details } = scheduled();
  assert.equal(match.phase, PHASE.SCHEDULED);
  assert.equal(details.lineups, null);
  assert.deepEqual(details.statistics, []);
  assert.deepEqual(match.events, []);
  assert.equal(details.halfTime, null);
});

test("players carry what they did in the match", () => {
  const { match, details } = finished();
  const away = markPlayers(details.lineups.away, match.events);
  const byName = (name) => [...away.starters, ...away.substitutes].find((p) => p.name.includes(name));
  assert.equal(byName("Upamecano").goals, 1);
  assert.equal(byName("Laimer").card, "yellow");
  assert.equal(byName("Pavlovi").ownGoals, 1);
  assert.equal(byName("Bischof").offAt, 76);
  assert.equal(byName("Musiala").onAt, 76);
  assert.equal(byName("Urbig").goals, 0);
});

test("the live list's newer score and events win over the stored details", () => {
  const stored = finished();
  stored.match.phase = PHASE.LIVE;
  const fresher = { ...stored.match, minute: 88, home: { ...stored.match.home, score: 3 }, events: stored.match.events.slice(0, 2) };
  const answer = detailsAnswer(stored, fresher);
  assert.equal(answer.match.minute, 88);
  assert.equal(answer.match.home.score, 3);
  assert.equal(answer.match.events.length, 2);
  assert.equal(answer.match.competition, "champions-league");
  assert.equal(answer.statistics.length > 0, true, "statistics stay from the stored details");
});

test("how long details stay fresh, and when clients ask again", () => {
  const now = Date.parse("2026-11-26T12:00:00Z");
  const at = (minutes) => new Date(now + minutes * MIN).toISOString();
  assert.equal(detailsFreshFor({ phase: PHASE.FINISHED, kickoff: at(-200) }, now), DETAILS_FRESH.over);
  assert.equal(detailsFreshFor({ phase: PHASE.LIVE, kickoff: at(-30) }, now), DETAILS_FRESH.inPlay);
  assert.equal(detailsFreshFor({ phase: PHASE.SCHEDULED, kickoff: at(60) }, now), DETAILS_FRESH.lineupWindow);
  assert.equal(detailsFreshFor({ phase: PHASE.SCHEDULED, kickoff: at(600) }, now), DETAILS_FRESH.ahead);

  assert.equal(detailsRefreshSeconds({ phase: PHASE.FINISHED, kickoff: at(-200) }, now, 15), null);
  assert.equal(detailsRefreshSeconds({ phase: PHASE.LIVE, kickoff: at(-30) }, now, 15), 15);
  assert.equal(detailsRefreshSeconds({ phase: PHASE.SCHEDULED, kickoff: at(60) }, now, 15), 120);
  assert.equal(detailsRefreshSeconds({ phase: PHASE.SCHEDULED, kickoff: at(600) }, now, 15), 1800);
});

test("lists keep only their documented event fields", () => {
  const { match } = finished();
  const row = forList(match);
  for (const e of row.events) {
    assert.deepEqual(Object.keys(e), ["type", "side", "minute", "addedTime", "player", "detail"]);
    assert.ok([EVENT.GOAL, EVENT.OWN_GOAL, EVENT.PENALTY_GOAL, EVENT.RED_CARD].includes(e.type));
  }
});

test("no half-time score during the first half", () => {
  const stored = finished();
  const fresher = { ...stored.match, phase: PHASE.LIVE, period: "first_half", minute: 7 };
  assert.equal(detailsAnswer(stored, fresher).halfTime, null);
  const second = { ...stored.match, phase: PHASE.LIVE, period: "second_half", minute: 60 };
  assert.deepEqual(detailsAnswer(stored, second).halfTime, { home: 0, away: 1 });
});

test("standings: our shape, and the two teams' rows for a match", async () => {
  const { mapStandings } = await import("../../routes_endpoints/live/providers/api-sports/map.js");
  const { tableFor } = await import("../../routes_endpoints/live/details.js");
  const items = JSON.parse(readFileSync(new URL("../../routes_endpoints/live/providers/api-sports/samples/standings.json", import.meta.url), "utf8"));
  const standings = mapStandings(items);
  assert.equal(standings.season, 2026);
  assert.equal(standings.tables.length, 1);
  assert.equal(standings.tables[0].name, null, "a single league table has no name");
  const top = standings.tables[0].rows[0];
  assert.equal(top.rank, 1);
  assert.equal(top.team.id, "t_529");
  assert.equal(typeof top.goalDifference, "number");
  assert.deepEqual(top.form.every((c) => "WDL".includes(c)), true);
  assert.equal(top.home, null, "no home games in the sample: null, not zeros");

  // Their home and away games come out in our words.
  const row = structuredClone(items[0].league.standings[0][0]);
  row.home = { played: 7, win: 6, draw: 1, lose: 0, goals: { for: 20, against: 4 } };
  row.away = { played: 6, win: 3, draw: 1, lose: 2, goals: { for: 9, against: 8 } };
  const one = mapStandings([{ league: { ...items[0].league, standings: [[row]] } }]).tables[0].rows[0];
  assert.deepEqual(one.home, { played: 7, won: 6, drawn: 1, lost: 0, goalsFor: 20, goalsAgainst: 4 });
  assert.deepEqual(one.away, { played: 6, won: 3, drawn: 1, lost: 2, goalsFor: 9, goalsAgainst: 8 });

  const second = standings.tables[0].rows[5];
  const match = { home: { team: { id: second.team.id } }, away: { team: { id: top.team.id } } };
  const table = tableFor(standings, match);
  assert.deepEqual(table.rows.map((r) => r.rank), [1, 6], "in table order");
  assert.deepEqual(Object.keys(table.rows[0]), ["rank", "team", "played", "goalDifference", "points"]);
  assert.equal(tableFor(standings, { home: { team: { id: "t_x" } }, away: { team: { id: "t_y" } } }), null);
  assert.equal(tableFor(null, match), null);
});

test("standings zones: each place's line in our words, per competition", async () => {
  const { mapStandings, standingZone, currentSeasonOf } = await import("../../routes_endpoints/live/providers/api-sports/map.js");
  const items = JSON.parse(readFileSync(new URL("../../routes_endpoints/live/providers/api-sports/samples/standings.json", import.meta.url), "utf8"));
  const laLiga = mapStandings(items);
  const zones = laLiga.tables[0].rows.map((r) => r.zone);
  assert.deepEqual(zones.slice(0, 7), ["champions_league", "champions_league", "champions_league", "champions_league", "europa_league", "conference_league_qualifying", null]);
  assert.deepEqual(zones.slice(-3), ["relegation", "relegation", "relegation"]);
  assert.deepEqual(laLiga.zones.map((z) => z.key), ["champions_league", "europa_league", "conference_league_qualifying", "relegation"]);
  assert.equal(laLiga.zones[0].label, "Promotion - Champions League (League phase)", "their words, without the empty ': )'");

  // A stage of the table's own competition, not a place in it.
  assert.equal(standingZone("Promotion - Champions League (Round of 16: )", "UEFA Champions League"), "round_of_16");
  assert.equal(standingZone("Promotion - Champions League (Play Offs: )", "UEFA Champions League"), "knockout_playoffs");
  assert.equal(standingZone("Promotion - Europa League (Round of 16: )", "UEFA Europa League"), "round_of_16");
  assert.equal(standingZone("Promotion - Europa League (Play Offs: 1/8-finals)", "UEFA Europa League"), "round_of_16");
  assert.equal(standingZone("Promotion - Europa League (Play Offs: 1/16-finals)", "UEFA Europa League"), "knockout_playoffs");
  assert.equal(standingZone("Promotion - Euro (Play Offs: 1/8-finals)", "Euro Championship"), "round_of_16");
  assert.equal(standingZone("Ranking of third-placed teams", "Euro Championship"), "third_placed");
  assert.equal(standingZone("Play Offs: Quarter-finals", "UEFA Nations League"), "quarter_finals");
  assert.equal(standingZone("Promotion Play-offs", "UEFA Nations League"), "promotion_playoff");
  // The same words in a league's table lead to that competition.
  assert.equal(standingZone("Promotion - Champions League (League phase: )", "Premier League"), "champions_league");
  assert.equal(standingZone("Promotion - Champions League (Qualification: )", "Eredivisie"), "champions_league_qualifying");
  assert.equal(standingZone("Promotion - Europa League (Qualification: )", "Ligue 1"), "europa_league_qualifying");
  // Relegation, straight or through a play-off.
  assert.equal(standingZone("Relegation - 2. Bundesliga", "Bundesliga"), "relegation");
  assert.equal(standingZone("Bundesliga (Relegation)", "Bundesliga"), "relegation_playoff");
  assert.equal(standingZone("Ligue 1 (Relegation)", "Ligue 1"), "relegation_playoff");
  // Tournaments and the Nations League.
  assert.equal(standingZone("Round of 32", "World Cup"), "round_of_32");
  assert.equal(standingZone("Next Round", "World Cup"), "next_round");
  assert.equal(standingZone("Promotion - Nations League A", "UEFA Nations League"), "promotion");
  // Other confederations' cups are not the UEFA ones (seen 2026-11-30).
  assert.equal(standingZone("Promotion - CAF Champions League (Qualification)", "Botola Pro"), "continental_qualifying");
  assert.equal(standingZone("Promotion - CAF Confederation Cup (Qualification)", "Botola Pro"), "continental_2_qualifying");
  assert.equal(standingZone("Promotion - Copa Libertadores (Group Stage)", "Serie A"), "continental");
  assert.equal(standingZone("Promotion - Copa Sudamericana (Group Stage)", "Serie A"), "continental_2");
  assert.equal(standingZone("LIBC CL group stage", "Liga Profesional Argentina"), "continental");
  assert.equal(standingZone("LIBC Play-offs", "Liga Profesional Argentina"), "continental_qualifying");
  // A league split in two, Serie B's play-out, a league's own play-offs.
  assert.equal(standingZone("Promotion - Bundesliga (Championship Group)", "Bundesliga"), "championship_round");
  assert.equal(standingZone("Bundesliga (Relegation Group)", "Bundesliga"), "relegation_round");
  assert.equal(standingZone("Serie B (Play Out)", "Serie B"), "relegation_playoff");
  assert.equal(standingZone("Promotion - Primera A (Apertura - Play Offs)", "Primera A"), "playoffs");
  assert.equal(standingZone("Promotion - Liga MX (Apertura - Play Offs: Quarter-finals)", "Liga MX"), "quarter_finals");
  assert.equal(standingZone("Promotion - Serie A", "Serie B"), "promotion");
  assert.equal(standingZone(null, "La Liga"), null);
  assert.equal(standingZone("Something new", "La Liga"), "other");

  // Vague words take the competition just above them.
  const league = (name, descriptions) => mapStandings([{ league: { name, season: 2026, standings: [descriptions.map((description, i) => ({
    rank: i + 1, team: { id: i + 1, name: `T${i + 1}` }, description, all: {} }))] } }]).tables[0].rows.map((r) => r.zone);
  assert.deepEqual(league("Ligue 1", ["Champions League league stage", "Champions League league stage", "Champions League league stage", "Qualifying", "Europa League league stage", "Play-offs", null]),
    ["champions_league", "champions_league", "champions_league", "champions_league_qualifying", "europa_league", "conference_league_qualifying", null]);
  assert.deepEqual(league("Bundesliga", ["Champions League league stage", "Europa League league stage", "Qualifying", null, "Relegation Playoffs", "Relegation"]),
    ["champions_league", "europa_league", "conference_league_qualifying", null, "relegation_playoff", "relegation"]);

  // All groups in one list, each row naming its group: one table per group.
  const mixed = mapStandings([{ league: { name: "Nacional B", season: 2026, standings: [["Group A", "Group A", "Group B", "Group B"].map((group, i) => ({
    rank: (i % 2) + 1, team: { id: i + 1, name: `T${i + 1}` }, group, description: null, all: {} }))] } }]);
  assert.deepEqual(mixed.tables.map((t) => [t.name, t.rows.map((r) => r.rank)]), [["Group A", [1, 2]], ["Group B", [1, 2]]]);

  const restarts = mapStandings([{ league: { name: "Nacional B", season: 2026, standings: [[1, 2, 1, 2, 3].map((rank, i) => ({
    rank, team: { id: i + 1, name: `T${i + 1}` }, group: "Nacional B", description: null, all: {} }))] } }]);
  assert.deepEqual(restarts.tables.map((t) => t.rows.map((r) => r.rank)), [[1, 2], [1, 2, 3]]);
  assert.deepEqual(restarts.tables.map((t) => t.name), [null, null], "no heading repeated on every block");
  // A normal league stays one table.
  assert.equal(mapStandings([{ league: { name: "L", season: 2026, standings: [[1, 2, 3].map((rank, i) => ({
    rank, team: { id: i + 1, name: `T${i + 1}` }, group: "L", description: null, all: {} }))] } }]).tables.length, 1);

  // The legend names another confederation's cup, also for a vague place under it.
  const brazil = mapStandings([{ league: { name: "Serie A", season: 2026, standings: [["Promotion - Copa Libertadores (Group Stage)", "Qualifying", "Promotion - Copa Sudamericana (Group Stage)", null].map((description, i) => ({
    rank: i + 1, team: { id: i + 1, name: `T${i + 1}` }, description, all: {} }))] } }]);
  assert.deepEqual(brazil.tables[0].rows.map((r) => r.zone), ["continental", "continental_qualifying", "continental_2", null]);
  assert.deepEqual(brazil.zones.map((z) => [z.key, z.name]), [["continental", "Copa Libertadores"], ["continental_qualifying", "Copa Libertadores"], ["continental_2", "Copa Sudamericana"]]);

  assert.equal(currentSeasonOf([{ seasons: [{ year: 2020 }, { year: 2024, current: true }] }]), 2024);
  assert.equal(currentSeasonOf([{ seasons: [{ year: 2021 }, { year: 2017 }] }]), 2021);
  assert.equal(currentSeasonOf([]), null);
});

test("missing players: their reasons in our words, split by team", async () => {
  const { mapMissing, missingReason } = await import("../../routes_endpoints/live/providers/api-sports/map.js");
  const { missingFor, missingFreshFor, MISSING_FRESH } = await import("../../routes_endpoints/live/details.js");
  const items = JSON.parse(readFileSync(new URL("../../routes_endpoints/live/providers/api-sports/samples/injuries.json", import.meta.url), "utf8"));
  const list = mapMissing(items);
  assert.equal(list.length, items.length);
  // Only our own values come out.
  for (const { teamId, player } of list) {
    assert.match(teamId, /^t_\d+$/);
    assert.ok(["injury", "suspension", "illness", "not_in_squad", "other"].includes(player.reason));
    assert.ok(["out", "doubtful"].includes(player.status));
  }
  assert.deepEqual(missingReason("Knee Injury"), { reason: "injury", detail: "knee" });
  assert.deepEqual(missingReason("Sprained Ankle"), { reason: "injury", detail: "ankle" });
  assert.deepEqual(missingReason("Injury"), { reason: "injury", detail: null });
  assert.deepEqual(missingReason("Red Card"), { reason: "suspension", detail: "red_card" });
  assert.deepEqual(missingReason("Yellow Cards"), { reason: "suspension", detail: "yellow_cards" });
  assert.deepEqual(missingReason("Suspended"), { reason: "suspension", detail: null });
  assert.deepEqual(missingReason("Heart Problems"), { reason: "illness", detail: null });
  assert.deepEqual(missingReason("Inactive"), { reason: "not_in_squad", detail: null });
  assert.deepEqual(missingReason("Off the roster"), { reason: "not_in_squad", detail: null });
  assert.deepEqual(missingReason("Something new"), { reason: "other", detail: null });
  assert.equal(mapMissing([{ player: { id: 1, name: "A. B", type: "Questionable", reason: "Knock" }, team: { id: 9 } }])[0].player.status, "doubtful");

  const match = { home: { team: { id: "t_529" } }, away: { team: { id: "t_544" } } };
  const split = missingFor(list, match);
  assert.ok(split.home.length > 0 && split.away.length > 0);
  // Out before doubtful.
  const doubtfulAt = split.home.findIndex((p) => p.status === "doubtful");
  if (doubtfulAt >= 0) assert.ok(split.home.slice(doubtfulAt).every((p) => p.status === "doubtful"));
  assert.equal(missingFor([], match), null);
  assert.equal(missingFor(null, match), null);
  assert.equal(missingFor(list, { home: { team: { id: "t_x" } }, away: { team: { id: "t_y" } } }), null);

  const now = Date.parse("2026-11-29T12:00:00Z");
  assert.equal(missingFreshFor({ phase: PHASE.SCHEDULED, kickoff: "2026-11-30T20:00:00Z" }, now), MISSING_FRESH.ahead);
  assert.equal(missingFreshFor({ phase: PHASE.FINISHED, kickoff: "2026-11-28T20:00:00Z" }, now), MISSING_FRESH.started);
});

test("photos: line-up players and coaches, and missing players", async () => {
  const { playerPhoto } = await import("../../routes_endpoints/live/providers/api-sports/map.js");
  const { details } = finished();
  const starter = details.lineups.home.starters[0];
  assert.match(starter.photo, /^https:\/\/.+\.png$/);
  assert.equal(starter.photo, playerPhoto(Number(starter.id.slice(2))));
  assert.ok(details.lineups.home.substitutes.every((p) => "photo" in p));
  assert.ok(details.lineups.home.coachPhoto === null || /^https:/.test(details.lineups.home.coachPhoto));
  assert.equal(playerPhoto(null), null);
  assert.equal(playerPhoto(0), null);
  // A line-up player keeps the photo through markPlayers.
  assert.equal(markPlayers(details.lineups.home, []).starters[0].photo, starter.photo);
});

test("the details answer names the season of the competition's table", async () => {
  const { currentSeason } = await import("../../routes_endpoints/live/service.js");
  const found = finished();
  const answer = detailsAnswer(found);
  assert.equal(answer.season, Number.isInteger(found.details.season) ? found.details.season : null);
  // Seasons are named by the year they start in, in summer.
  assert.equal(currentSeason(Date.parse("2026-11-29T12:00:00Z")), 2026);
  assert.equal(currentSeason(Date.parse("2027-03-01T12:00:00Z")), 2026);
  assert.equal(currentSeason(Date.parse("2027-08-01T12:00:00Z")), 2027);
});
