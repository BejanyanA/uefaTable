// A team's page: the provider's team answers read into our model, and the
// rules of the page (matches to come and played, form, tables, squad,
// rankings). The provider answers below follow the shape of their /teams,
// /players/squads, /coachs and /players answers, trimmed to a few lines.
import test from "node:test";
import assert from "node:assert/strict";
import { mapBirthCountry, mapCoach, mapPlayerTotals, mapSquad, mapTeamInfo, playerRef, teamRef } from "../../routes_endpoints/live/providers/api-sports/map.js";
import { birthCountriesToAsk, formOf, oneNumberEach, rankPlayers, resultFor, splitMatches, squadGroups, tableExcerpt, tablesOf, withBirthCountries } from "../../routes_endpoints/live/team.js";

test("team ids: ours in, theirs out, anything else refused", () => {
  assert.equal(teamRef("t_541"), 541);
  assert.equal(teamRef("541"), null);
  assert.equal(teamRef("t_5x"), null);
});

test("their team answer becomes our team info", () => {
  const info = mapTeamInfo([{
    team: { id: 541, name: "Real Madrid", code: "REA", country: "Spain", founded: 1902, national: false, logo: "https://x/541.png" },
    venue: { id: 1456, name: "Estadio Santiago Bernabéu", address: "x", city: "Madrid", capacity: 85454, surface: "grass", image: "https://x/v.png" },
  }]);
  assert.deepEqual(info, {
    team: { id: "t_541", name: "Real Madrid", logo: "https://x/541.png" },
    country: "Spain",
    founded: 1902,
    national: false,
    venue: { name: "Estadio Santiago Bernabéu", city: "Madrid", capacity: 85454 },
  });
  assert.equal(mapTeamInfo([]), null);
  // A national team without a ground.
  assert.equal(mapTeamInfo([{ team: { id: 9, name: "Spain", national: true }, venue: { name: null } }]).venue, null);
});

test("squad, positions and the current coach", () => {
  const squad = mapSquad([{ team: { id: 541 }, players: [
    { id: 18, name: "T. Courtois", age: 34, number: 1, position: "Goalkeeper", photo: "https://x/18.png" },
    { id: 762, name: "Vinícius Júnior", age: 26, number: 7, position: "Attacker", photo: null },
    { id: 5, name: "Nobody", age: null, number: null, position: "Something" },
  ] }]);
  assert.deepEqual(squad.map((p) => [p.id, p.position, p.number]), [["p_18", "goalkeeper", 1], ["p_762", "forward", 7], ["p_5", null, null]]);
  assert.equal(squad[1].photo, "https://media.api-sports.io/football/players/762.png", "the fixed address when none is given");

  const coaches = [
    { id: 1, name: "Old Coach", photo: "a", career: [{ team: { id: 541 }, start: "2019-01-01", end: "2021-05-30" }] },
    { id: 2, name: "X. Alonso", photo: "b", career: [{ team: { id: 541 }, start: "2025-06-01", end: null }, { team: { id: 168 }, start: "2022-10-05", end: "2025-05-31" }] },
  ];
  assert.deepEqual(mapCoach(coaches, 541), { id: "co_2", name: "X. Alonso", photo: "b" });
  assert.equal(mapCoach(coaches, 999), null);
});

test("a player's numbers for the team, all competitions together", () => {
  const totals = mapPlayerTotals([
    { player: { id: 762, name: "Vinícius Júnior", photo: "v", birth: { date: "2000-07-12", place: "São Gonçalo", country: "Brazil" } }, statistics: [
      { team: { id: 541 }, league: { id: 140 }, games: { appearences: 13 }, goals: { total: 6, assists: 4 }, cards: { yellow: 2, yellowred: 0, red: 0 } },
      { team: { id: 541 }, league: { id: 2 }, games: { appearences: 5 }, goals: { total: 3, assists: null }, cards: { yellow: 1, yellowred: 1, red: null } },
    ] },
    // Moved here during the season: only the lines for this team count.
    { player: { id: 9, name: "New Signing" }, statistics: [
      { team: { id: 77 }, games: { appearences: 10 }, goals: { total: 5 } },
      { team: { id: 541 }, games: { appearences: 2 }, goals: { total: null } },
    ] },
    { player: { id: 3, name: "Elsewhere" }, statistics: [{ team: { id: 77 }, goals: { total: 1 } }] },
  ], 541);
  assert.deepEqual(totals.map((x) => [x.player.id, x.played, x.goals, x.assists, x.yellowCards, x.redCards]), [
    ["p_762", 18, 9, 4, 3, 1],
    ["p_9", 2, null, null, null, null],
  ]);
  assert.deepEqual(totals.map((x) => x.birthCountry), ["Brazil", null]);
});

test("the squad gets each player's birth country from the season's numbers", () => {
  const squad = mapSquad([{ team: { id: 541 }, players: [
    { id: 762, name: "Vinícius Júnior", number: 7, position: "Attacker" },
    { id: 900, name: "Youngster", number: 40, position: "Midfielder" },
  ] }]);
  const totals = [{ player: { id: "p_762", name: "Vinícius Júnior" }, birthCountry: "Brazil" }];
  const out = withBirthCountries(squad, totals);
  assert.deepEqual(out.map((p) => [p.id, p.birthCountry]), [["p_762", "Brazil"], ["p_900", null]]);
  assert.equal(out[0].number, 7, "the rest stays");
  assert.deepEqual(withBirthCountries(squad, null).map((p) => p.birthCountry), [null, null], "numbers not there yet");
});

const HOUR = 3600 * 1000;
const base = Date.UTC(2026, 11, 3, 12);
const at = (h) => new Date(base + h * HOUR).toISOString();
const RM = { id: "t_541", name: "Real Madrid" };
const OTHER = { id: "t_1", name: "Other" };
const game = (id, h, phase, comp, home, away, hs = null, as = null, hw = null) => ({
  id, kickoff: at(h), phase, competition: comp,
  home: { team: home, score: hs, winner: hw }, away: { team: away, score: as, winner: hw === null ? null : !hw },
});

test("matches to come and played, form oldest first", () => {
  const list = [
    game("a", -100, "finished", "la-liga", RM, OTHER, 2, 0, true),
    game("b", -50, "finished", "la-liga", OTHER, RM, 1, 1),
    game("c", 70, "scheduled", "champions-league", RM, OTHER),
    game("d", -10, "postponed", "la-liga", RM, OTHER),
    game("e", -1, "live", "la-liga", OTHER, RM, 0, 0),
    // Won on penalties after a draw: the winner flag says so.
    game("f", -200, "finished", "copa-del-rey", OTHER, RM, 1, 1, false),
  ];
  const { upcoming, results } = splitMatches(list);
  assert.deepEqual(upcoming.map((m) => m.id), ["e", "c"], "in play first, then the next");
  assert.deepEqual(results.map((m) => m.id), ["d", "b", "a", "f"], "latest first");
  assert.equal(resultFor(list[0], "t_541"), "W");
  assert.equal(resultFor(list[1], "t_541"), "D");
  assert.equal(resultFor(list[3], "t_541"), null, "postponed: no result");
  assert.equal(resultFor(list[5], "t_541"), "W");
  assert.deepEqual(formOf(results, "t_541"), ["W", "W", "D"]);
});

test("tables: the competition it plays most in first", () => {
  const list = [
    game("a", 1, "scheduled", "champions-league", RM, OTHER),
    game("b", 2, "scheduled", "la-liga", RM, OTHER),
    game("c", 3, "scheduled", "la-liga", RM, OTHER),
    game("d", 4, "scheduled", "copa-del-rey", RM, OTHER),
  ];
  assert.deepEqual(tablesOf(list, { "champions-league": 2026, "la-liga": 2026, "c_9": 2026 }), [
    { competition: "la-liga", season: 2026 },
    { competition: "champions-league", season: 2026 },
  ]);
});

test("the table around the team", () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ rank: i + 1, team: { id: `t_${i + 1}` } }));
  const standings = { tables: [{ name: null, rows }] };
  assert.deepEqual(tableExcerpt(standings, "t_10").rows.map((r) => r.rank), [8, 9, 10, 11, 12]);
  assert.deepEqual(tableExcerpt(standings, "t_1").rows.map((r) => r.rank), [1, 2, 3, 4, 5], "at the top");
  assert.deepEqual(tableExcerpt(standings, "t_20").rows.map((r) => r.rank), [16, 17, 18, 19, 20], "at the bottom");
  assert.equal(tableExcerpt(standings, "t_99"), null);
});

test("squad by position, then by shirt number", () => {
  const p = (name, position, number) => ({ name, position, number });
  const groups = squadGroups([p("C", "forward", 9), p("A", "goalkeeper", 13), p("B", "goalkeeper", 1), p("D", null, null), p("E", "forward", null)]);
  assert.deepEqual(groups.map((g) => [g.position, g.players.map((x) => x.name)]), [
    ["goalkeeper", ["B", "A"]],
    ["forward", ["C", "E"]],
    [null, ["D"]],
  ]);
});

test("the team's players ranked like a competition's", () => {
  const x = (name, played, goals, assists, yellowCards = 0, redCards = 0) => ({ player: { id: name, name }, played, goals, assists, yellowCards, redCards });
  const ranked = rankPlayers([x("A", 10, 5, 1), x("B", 8, 5, 3), x("C", 9, 0, 6, 2), x("D", 3, null, null, 0, 1)], { id: "t_541" });
  assert.deepEqual(ranked.scorers.map((l) => [l.rank, l.player.name]), [[1, "B"], [2, "A"]], "ties: more assists first");
  assert.deepEqual(ranked.assists.map((l) => l.player.name), ["C", "B", "A"]);
  assert.deepEqual(ranked.yellowCards.map((l) => l.player.name), ["C"]);
  assert.deepEqual(ranked.redCards.map((l) => l.player.name), ["D"]);
  assert.equal(ranked.scorers[0].team.id, "t_541");
});

test("country names from the API find their region code", async () => {
  const { regionCode } = await import("../../public/js/shared/countries.js");
  assert.equal(regionCode("Ukraine"), "UA");
  assert.equal(regionCode("Côte d'Ivoire"), "CI");
  assert.equal(regionCode("Korea Republic"), "KR");
  assert.equal(regionCode("Congo DR"), "CD");
  assert.equal(regionCode("Bosnia and Herzegovina"), "BA");
  assert.equal(regionCode("Czech-Republic"), "CZ");
  assert.equal(regionCode("Atlantis"), null);
});

test("every region code has its Armenian name", async () => {
  const { ownRegionName, regionCode } = await import("../../public/js/shared/countries.js");
  assert.equal(ownRegionName(regionCode("Ukraine"), "am"), "Ուկրաինա");
  assert.equal(ownRegionName(regionCode("Korea Republic"), "am"), "Հարավային Կորեա");
  assert.equal(ownRegionName("UA", "fr"), null, "French comes from the browser");
});

test("a shirt number stays with one player", () => {
  const p = (id, number, age) => ({ id, name: id, number, age });
  const squad = [p("young7", 7, 18), p("star7", 7, 25), p("keeper13", 13, 26), p("young13", 13, 18), p("alone", 9, 30), p("none", null, 20)];
  const totals = [{ player: { id: "star7" }, played: 20 }, { player: { id: "young7" }, played: 0 }];
  const out = Object.fromEntries(oneNumberEach(squad, totals).map((x) => [x.id, x.number]));
  assert.deepEqual(out, { young7: null, star7: 7, keeper13: 13, young13: null, alone: 9, none: null }, "more games first, then the older");
});

test("birth countries of players without season numbers: asked once each", () => {
  assert.equal(playerRef("p_762"), 762);
  assert.equal(playerRef("762"), null);
  assert.equal(mapBirthCountry([{ player: { id: 9, birth: { date: "2007-01-01", place: "Madrid", country: "Spain" } } }]), "Spain");
  assert.equal(mapBirthCountry([]), null);
  const squad = [{ id: "p_1", name: "A" }, { id: "p_2", name: "B" }, { id: "p_3", name: "C" }, { id: null, name: "D" }];
  const totals = [{ player: { id: "p_1" }, birthCountry: "Brazil" }];
  assert.deepEqual(birthCountriesToAsk(squad, totals, null, 25), ["p_2", "p_3"]);
  assert.deepEqual(birthCountriesToAsk(squad, totals, { p_2: null }, 25), ["p_3"], "asked and not known: not again");
  assert.deepEqual(birthCountriesToAsk(squad, totals, null, 1), ["p_2"]);
  const out = withBirthCountries(squad, totals, { p_2: "Spain", p_3: null });
  assert.deepEqual(out.map((p) => p.birthCountry), ["Brazil", "Spain", null, null]);
});

test("a country's flag from its English name", async () => {
  const { countryFlag } = await import("../../routes_endpoints/live/providers/api-sports/map.js");
  assert.equal(countryFlag("Ukraine"), "https://media.api-sports.io/flags/ua.svg");
  assert.equal(countryFlag("England"), "https://media.api-sports.io/flags/gb-eng.svg");
  assert.equal(countryFlag("Northern-Ireland"), "https://media.api-sports.io/flags/gb-nir.svg");
  assert.equal(countryFlag("Atlantis"), null);
});
