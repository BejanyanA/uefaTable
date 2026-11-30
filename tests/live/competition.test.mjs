// A competition's season: matches by round, and its player rankings.
import test from "node:test";
import assert from "node:assert/strict";
import { roundsOf } from "../../routes_endpoints/live/service.js";
import { mapLeaders } from "../../routes_endpoints/live/providers/api-sports/map.js";

const HOUR = 3600 * 1000;
const at = (h) => new Date(Date.UTC(2026, 10, 30, 12) + h * HOUR).toISOString();
const match = (id, round, h, phase) => ({ id, round, kickoff: at(h), phase, home: {}, away: {} });
const now = Date.UTC(2026, 10, 30, 12);

test("rounds come in the order they are played; the current one is chosen", () => {
  const list = [
    match("b", "R2", 48, "scheduled"),
    match("a", "R1", -72, "finished"),
    match("c", "R2", 50, "scheduled"),
  ];
  const { rounds, currentRound } = roundsOf(list, now);
  assert.deepEqual(rounds.map((r) => [r.name, r.matches.map((m) => m.id)]), [["R1", ["a"]], ["R2", ["b", "c"]]]);
  assert.equal(currentRound, "R2", "the round of the next match");

  // A match in play wins.
  assert.equal(roundsOf([...list, match("d", "R1", -1, "live")], now).currentRound, "R1");
  // A round just played is not shown first: the next one is.
  assert.equal(roundsOf([match("e", "R5", -5, "finished"), match("f", "R6", 72, "scheduled")], now).currentRound, "R6");
  // One match of a played round moved to later (La Liga, 2026-11-30): the next round.
  const r14 = Array.from({ length: 9 }, (_, i) => match(`p${i}`, "R14", -50 + i, "finished"));
  const r15 = Array.from({ length: 10 }, (_, i) => match(`n${i}`, "R15", 120 + i, "scheduled"));
  assert.equal(roundsOf([...r14, match("late", "R14", 30, "scheduled"), ...r15], now).currentRound, "R15");
  // A round under way (3 played, 7 to come) stays.
  const r3 = [...Array.from({ length: 3 }, (_, i) => match(`d${i}`, "R3", -5 + i, "finished")), ...Array.from({ length: 7 }, (_, i) => match(`u${i}`, "R3", 2 + i, "scheduled"))];
  assert.equal(roundsOf([...r3, ...Array.from({ length: 10 }, (_, i) => match(`v${i}`, "R4", 170 + i, "scheduled"))], now).currentRound, "R3");
  // All over: the last round.
  assert.equal(roundsOf([match("g", "R1", -100, "finished"), match("h", "R2", -50, "finished")], now).currentRound, "R2");
  assert.deepEqual(roundsOf([], now), { rounds: [], currentRound: null });
  // One match of round 4 played early does not put round 4 before round 3.
  const moved = roundsOf([match("x", "R4", -500, "finished"), match("y", "R3", -300, "finished"), match("z", "R3", -299, "finished"), match("w", "R4", -100, "finished"), match("v", "R4", -99, "finished")], now);
  assert.deepEqual(moved.rounds.map((r) => r.name), ["R3", "R4"]);
});

test("player rankings: our shape, numbers from this competition's line", () => {
  const items = [
    { player: { id: 7, name: "A. Player", photo: "https://x/7.png" }, statistics: [
      { league: { id: 2 }, team: { id: 1, name: "Other", logo: null }, games: { appearences: 3 }, goals: { total: 1 } },
      { league: { id: 39 }, team: { id: 42, name: "Arsenal", logo: "https://x/42.png" }, games: { appearences: 12 }, goals: { total: 9, assists: 3 }, penalty: { scored: 2 }, cards: { yellow: 1, yellowred: 1, red: 0 } },
    ] },
    { player: { id: 8, name: "" }, statistics: [] },
  ];
  const [one, ...rest] = mapLeaders(items, 39);
  assert.equal(rest.length, 0, "a player without a name is left out");
  assert.deepEqual(one, {
    rank: 1, player: { id: "p_7", name: "A. Player", photo: "https://x/7.png" },
    team: { id: "t_42", name: "Arsenal", logo: "https://x/42.png" },
    played: 12, goals: 9, assists: 3, penalties: 2, yellowCards: 1, redCards: 1,
  });
});
