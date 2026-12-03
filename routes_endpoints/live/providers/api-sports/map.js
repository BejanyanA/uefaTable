// API-Sports JSON -> our model. Everything this provider calls things by
// stops here: its status codes, its field names, its ids.
// Pure functions, tested against the saved answers in ./samples.

import { featuredCompetition } from "../../competitions.js";
import { homeNation, regionCode } from "../../../../public/js/shared/countries.js";
import {
  DECIDED_BY, EVENT, MISSING_REASON, PERIOD, PHASE, POSITION, STANDING_ZONE, STAT_FORMAT, STATS, VAR_DECISION,
  makeCoach, makeCompetition, makeEvent, makeLeader, makeLineup, makeLineupPlayer, makeMatch, makeMissingPlayer, makePlayerTotals,
  makeSide, makeSquadPlayer, makeStanding, makeTeam, makeTeamInfo,
} from "../../model.js";
import { competitionKey } from "./competitions.js";

// Their short status code -> [our phase, our period, how it was decided].
const STATUS = {
  TBD: [PHASE.SCHEDULED],
  NS: [PHASE.SCHEDULED],
  "1H": [PHASE.LIVE, PERIOD.FIRST_HALF],
  HT: [PHASE.BREAK, PERIOD.HALF_TIME],
  "2H": [PHASE.LIVE, PERIOD.SECOND_HALF],
  ET: [PHASE.LIVE, PERIOD.EXTRA_TIME],
  BT: [PHASE.BREAK, PERIOD.EXTRA_TIME_BREAK],
  P: [PHASE.LIVE, PERIOD.PENALTIES],
  LIVE: [PHASE.LIVE],
  SUSP: [PHASE.SUSPENDED],
  INT: [PHASE.SUSPENDED],
  FT: [PHASE.FINISHED, null, DECIDED_BY.REGULAR],
  AET: [PHASE.FINISHED, null, DECIDED_BY.EXTRA_TIME],
  PEN: [PHASE.FINISHED, null, DECIDED_BY.PENALTIES],
  AWD: [PHASE.FINISHED, null, DECIDED_BY.AWARDED],
  WO: [PHASE.FINISHED, null, DECIDED_BY.AWARDED],
  PST: [PHASE.POSTPONED],
  CANC: [PHASE.CANCELLED],
  ABD: [PHASE.ABANDONED],
};

export function mapStatus(short) {
  const [phase, period = null, decidedBy = null] = STATUS[short] || [PHASE.UNKNOWN];
  return { phase, period, decidedBy };
}

export function matchId(fixtureId) {
  return `m_${fixtureId}`;
}

// Their fixture id for one of our match ids, or null if it is not one of ours.
export function fixtureRef(id) {
  const m = /^m_(\d+)$/.exec(String(id));
  return m ? m[1] : null;
}

function eventType(type, detail) {
  const t = String(type || "").toLowerCase();
  const d = String(detail || "").toLowerCase();
  if (t === "goal") {
    if (d.includes("own")) return EVENT.OWN_GOAL;
    if (d.includes("missed")) return EVENT.MISSED_PENALTY;
    if (d.includes("penalty")) return EVENT.PENALTY_GOAL;
    return EVENT.GOAL;
  }
  if (t === "card") return d.includes("yellow") && !d.includes("second") ? EVENT.YELLOW_CARD : EVENT.RED_CARD;
  if (t === "subst") return EVENT.SUBSTITUTION;
  if (t === "var") return EVENT.VAR;
  return null;
}

// Their VAR wording -> our decision values. Anything else: no detail.
function varDecision(detail) {
  const d = String(detail || "").toLowerCase();
  if (d.includes("goal") && (d.includes("cancel") || d.includes("disallow"))) return VAR_DECISION.GOAL_CANCELLED;
  if (d.includes("goal") && d.includes("confirm")) return VAR_DECISION.GOAL_CONFIRMED;
  if (d.includes("penalty") && d.includes("confirm")) return VAR_DECISION.PENALTY_CONFIRMED;
  if (d.includes("penalty") && d.includes("cancel")) return VAR_DECISION.PENALTY_CANCELLED;
  if (d.includes("card") && d.includes("upgrade")) return VAR_DECISION.CARD_UPGRADED;
  return null;
}

export function playerId(id) {
  return Number.isInteger(id) && id > 0 ? `p_${id}` : null;
}

// `starters`: their ids of the players who started, when known. For a
// substitution they name the player going off as "player" and the one
// coming on as "assist"; the line-ups confirm which is which.
function mapEvents(events, homeTeamId, starters = null) {
  const out = [];
  for (const e of events) {
    const type = eventType(e.type, e.detail);
    if (!type) continue;
    const side = e.team?.id === homeTeamId ? "home" : "away";
    const base = { type, side, minute: e.time?.elapsed, addedTime: e.time?.extra };
    if (type === EVENT.SUBSTITUTION) {
      let off = e.player || {};
      let on = e.assist || {};
      if (starters && starters.has(on.id) && !starters.has(off.id)) [off, on] = [on, off];
      out.push(makeEvent({
        ...base, player: on.name, playerId: playerId(on.id), playerOff: off.name, playerOffId: playerId(off.id),
      }));
      continue;
    }
    const isGoal = type === EVENT.GOAL || type === EVENT.PENALTY_GOAL;
    out.push(makeEvent({
      ...base,
      player: e.player?.name,
      playerId: playerId(e.player?.id),
      assist: isGoal ? e.assist?.name : null,
      detail: type === EVENT.VAR ? varDecision(e.detail) : null,
    }));
  }
  return out;
}

const POSITIONS = { G: POSITION.GOALKEEPER, D: POSITION.DEFENDER, M: POSITION.MIDFIELDER, F: POSITION.FORWARD };

// "2:4" -> { row: 2, col: 4 }
function gridOf(text) {
  const m = /^(\d+):(\d+)$/.exec(String(text || ""));
  return m ? { row: Number(m[1]), col: Number(m[2]) } : null;
}

// Every player's picture is at a fixed address made from their id; their
// line-ups do not carry it. A player without a picture answers 404 there,
// and clients fall back to a plain figure.
export function playerPhoto(id) {
  return Number.isInteger(id) && id > 0 ? `https://media.api-sports.io/football/players/${id}.png` : null;
}

function mapLineupPlayer(entry) {
  const p = entry?.player || {};
  return makeLineupPlayer({
    id: playerId(p.id),
    photo: playerPhoto(p.id),
    name: p.name,
    number: p.number,
    position: POSITIONS[p.pos] || null,
    grid: gridOf(p.grid),
  });
}

function mapLineup(lineup) {
  if (!lineup) return null;
  return makeLineup({
    formation: lineup.formation,
    coach: lineup.coach?.name || null,
    coachPhoto: lineup.coach?.photo || null,
    starters: (lineup.startXI || []).map(mapLineupPlayer),
    substitutes: (lineup.substitutes || []).map(mapLineupPlayer),
  });
}

// Their statistic names -> our keys (see STATS in the model).
const STAT_KEYS = {
  "Ball Possession": "possession",
  expected_goals: "expected_goals",
  "Total Shots": "shots",
  "Shots on Goal": "shots_on_target",
  "Shots off Goal": "shots_off_target",
  "Blocked Shots": "shots_blocked",
  "Shots insidebox": "shots_inside_box",
  "Shots outsidebox": "shots_outside_box",
  "Corner Kicks": "corners",
  Offsides: "offsides",
  Fouls: "fouls",
  "Free Kicks": "free_kicks",
  "Goalkeeper Saves": "saves",
  "Total passes": "passes",
  "Passes accurate": "passes_accurate",
  "Passes %": "pass_accuracy",
  "Yellow Cards": "yellow_cards",
  "Red Cards": "red_cards",
};

// "35%" -> 35, "2.15" -> 2.15, null -> null.
function statNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(String(value).replace("%", "").trim());
  return Number.isFinite(n) ? n : null;
}

function mapStatistics(list, homeTeamId) {
  if (!Array.isArray(list) || list.length === 0) return [];
  const values = { home: {}, away: {} };
  for (const team of list) {
    const side = team.team?.id === homeTeamId ? "home" : "away";
    for (const s of team.statistics || []) {
      const key = STAT_KEYS[s.type];
      if (key) values[side][key] = statNumber(s.value);
    }
  }
  const out = [];
  for (const [key, format] of STATS) {
    const home = values.home[key];
    const away = values.away[key];
    // A row both teams lack is left out; a count one team lacks is 0.
    if ((home === null || home === undefined) && (away === null || away === undefined)) continue;
    const fill = (v) => (v === null || v === undefined ? (format === STAT_FORMAT.COUNT ? 0 : null) : v);
    out.push({ key, format, home: fill(home), away: fill(away) });
  }
  return out;
}

// "Michael Oliver, England" -> "Michael Oliver"
function refereeName(text) {
  const name = String(text || "").split(",")[0].trim();
  return name || null;
}

// One fixture with everything they know about it -> our match and details.
export function mapMatchDetails(item) {
  const { match, competition } = mapFixture(item);
  const { fixture, teams, score, lineups, statistics, events } = item;
  const homeId = teams.home.id;
  const lineupOf = (id) => (Array.isArray(lineups) ? lineups.find((l) => l.team?.id === id) : null);
  const homeLineup = mapLineup(lineupOf(homeId));
  const awayLineup = mapLineup(lineupOf(teams.away.id));
  const starters = new Set((lineups || []).flatMap((l) => (l.startXI || []).map((s) => s.player?.id)).filter(Boolean));
  if (Array.isArray(events)) match.events = mapEvents(events, homeId, starters.size > 0 ? starters : null);
  else match.events = [];

  const half = score?.halftime;
  // The season the match belongs to and whether its competition has a
  // table: what the table under the events needs.
  const season = Number.isInteger(item.league?.season) ? item.league.season : null;
  const hasTable = Boolean(item.league?.standings);
  const venue = fixture.venue?.name ? { name: fixture.venue.name, city: fixture.venue.city || null } : null;
  return {
    match,
    competition,
    details: {
      venue,
      referee: refereeName(fixture.referee),
      halfTime: Number.isInteger(half?.home) && Number.isInteger(half?.away) ? { home: half.home, away: half.away } : null,
      lineups: homeLineup || awayLineup ? { home: homeLineup, away: awayLineup } : null,
      statistics: mapStatistics(statistics, homeId),
      season,
      hasTable,
    },
  };
}

// Their standings answer -> { season, tables: [{ name, rows }] }. One table
// for a league; one per group for a group stage, named after the group.
// Their { played, win, draw, lose, goals: { for, against } } -> ours.
function mapRecord(x) {
  if (!x || typeof x !== "object") return null;
  return {
    played: x.played,
    won: x.win,
    drawn: x.draw,
    lost: x.lose,
    goalsFor: x.goals?.for,
    goalsAgainst: x.goals?.against,
  };
}

// Their words for what a place leads to ("Promotion - Champions League
// (League phase: )", "Relegation - LaLiga2", "Bundesliga (Relegation)") ->
// our zone. `leagueName` is the table's own competition: in the Champions
// League's own table "Champions League (Round of 16)" is a stage of it, not
// a place in it.
const STAGES = [
  [/round of 16|1\/8/, STANDING_ZONE.ROUND_OF_16],
  [/round of 32|1\/16/, STANDING_ZONE.ROUND_OF_32],
  [/quarter|1\/4/, STANDING_ZONE.QUARTER_FINALS],
  [/semi/, STANDING_ZONE.SEMI_FINALS],
];
// [their words, zone, its qualifying, the cup's name for the legend]. Other
// confederations first: "CAF Champions League" is not the Champions League.
const C = STANDING_ZONE;
const CUPS = [
  [/caf champions league/, C.CONTINENTAL, C.CONTINENTAL_QUALIFYING, "CAF Champions League"],
  [/caf confederation cup|confederation cup/, C.CONTINENTAL_2, C.CONTINENTAL_2_QUALIFYING, "CAF Confederation Cup"],
  [/afc champions league two|acl two|afc cup/, C.CONTINENTAL_2, C.CONTINENTAL_2_QUALIFYING, "AFC Champions League Two"],
  [/afc champions league|acl elite/, C.CONTINENTAL, C.CONTINENTAL_QUALIFYING, "AFC Champions League Elite"],
  [/concacaf champions|champions cup/, C.CONTINENTAL, C.CONTINENTAL_QUALIFYING, "CONCACAF Champions Cup"],
  [/ofc champions league/, C.CONTINENTAL, C.CONTINENTAL_QUALIFYING, "OFC Champions League"],
  [/libertadores|\blibc\b/, C.CONTINENTAL, C.CONTINENTAL_QUALIFYING, "Copa Libertadores"],
  [/sudamericana|\bsud\b/, C.CONTINENTAL_2, C.CONTINENTAL_2_QUALIFYING, "Copa Sudamericana"],
  [/leagues cup/, C.CONTINENTAL_2, C.CONTINENTAL_2_QUALIFYING, "Leagues Cup"],
  [/champions league/, C.CHAMPIONS_LEAGUE, C.CHAMPIONS_LEAGUE_QUALIFYING, null],
  [/europa league/, C.EUROPA_LEAGUE, C.EUROPA_LEAGUE_QUALIFYING, null],
  [/conference league/, C.CONFERENCE_LEAGUE, C.CONFERENCE_LEAGUE_QUALIFYING, null],
];

// The name of the other confederation's cup a description names, for the
// legend ("Copa Libertadores"), or null.
export function zoneCupName(description) {
  const text = String(description || "").toLowerCase();
  const found = CUPS.find(([re]) => re.test(text));
  return found ? found[3] : null;
}

// Raised when the reading of their words changes, so stored tables are read
// again (service.js compares it).
export const ZONES_VERSION = 6;

function stageOf(text) {
  // "Play Offs: 1/16-finals" in a league phase is the knockout play-off
  // round (places 9 to 24), not a round of 32.
  if (/1\/16/.test(text) && /play.?offs?/.test(text)) return STANDING_ZONE.KNOCKOUT_PLAYOFFS;
  const found = STAGES.find(([re]) => re.test(text));
  if (found) return found[1];
  return /play.?offs?/.test(text) ? STANDING_ZONE.KNOCKOUT_PLAYOFFS : STANDING_ZONE.NEXT_ROUND;
}

export function standingZone(description, leagueName = "") {
  const text = String(description || "").toLowerCase().trim();
  if (!text) return null;
  const own = String(leagueName || "").toLowerCase();
  // A league split in two: its top and bottom groups.
  if (/championship (group|round)|title (group|round)|(upper|top) (group|half|six)/.test(text)) return STANDING_ZONE.CHAMPIONSHIP_ROUND;
  if (/relegation (group|round)|(lower|bottom) (group|half|six)/.test(text)) return STANDING_ZONE.RELEGATION_ROUND;
  // Serie B's "Play Out": a play-off against relegation.
  if (/play.?out/.test(text)) return STANDING_ZONE.RELEGATION_PLAYOFF;
  if (/relegation/.test(text)) {
    return /^relegation/.test(text) && !/play.?off|round/.test(text)
      ? STANDING_ZONE.RELEGATION : STANDING_ZONE.RELEGATION_PLAYOFF;
  }
  for (const [re, zone, qualifying] of CUPS) {
    if (!re.test(text)) continue;
    // A stage of this very competition.
    if (re.test(own)) return stageOf(text);
    return /qualif|play.?off/.test(text) ? qualifying : zone;
  }
  // The league's own play-offs ("Promotion - Primera A (Apertura - Play
  // Offs)"): its title play-offs, not a promotion.
  if (own && text.includes(own) && /play.?offs?/.test(text)) {
    const stage = STAGES.find(([re]) => re.test(text));
    return stage ? stage[1] : STANDING_ZONE.PLAYOFFS;
  }
  // A knockout stage ("Promotion - Euro (Play Offs: 1/8-finals)", "Round of
  // 32", "Play Offs: Quarter-finals") before plain promotion.
  if (/round of|next round|1\/8|1\/16|quarter|semi|knock.?out|final/.test(text)) return stageOf(text);
  if (/third.?placed|3rd.?placed/.test(text)) return STANDING_ZONE.THIRD_PLACED;
  if (/promotion/.test(text)) return /play.?off/.test(text) ? STANDING_ZONE.PROMOTION_PLAYOFF : STANDING_ZONE.PROMOTION;
  if (/play.?off/.test(text)) return STANDING_ZONE.PLAYOFFS;
  return STANDING_ZONE.OTHER;
}

// Their text as a label, without the empty ": )" they leave in it.
function zoneLabel(description) {
  return String(description || "").replace(/:\s*\)/g, ")").replace(/\(\s*\)/g, "").replace(/\s+/g, " ").trim();
}

// Some of their words name no competition ("Qualifying", "Play-offs"): such
// a place leads to the qualifying of the competition just above it in the
// table (Ligue 1's 4th under its Champions League places, Serie A's 6th under
// its Europa League place, which goes to the Conference League).
const VAGUE = new Set([STANDING_ZONE.OTHER, STANDING_ZONE.PLAYOFFS]);
const QUALIFYING_BELOW = {
  [STANDING_ZONE.CHAMPIONS_LEAGUE]: STANDING_ZONE.CHAMPIONS_LEAGUE_QUALIFYING,
  [STANDING_ZONE.EUROPA_LEAGUE]: STANDING_ZONE.CONFERENCE_LEAGUE_QUALIFYING,
  [STANDING_ZONE.EUROPA_LEAGUE_QUALIFYING]: STANDING_ZONE.CONFERENCE_LEAGUE_QUALIFYING,
  [STANDING_ZONE.CONFERENCE_LEAGUE]: STANDING_ZONE.CONFERENCE_LEAGUE_QUALIFYING,
  [STANDING_ZONE.CONTINENTAL]: STANDING_ZONE.CONTINENTAL_QUALIFYING,
  [STANDING_ZONE.CONTINENTAL_2]: STANDING_ZONE.CONTINENTAL_2_QUALIFYING,
};

function tableZones(group, leagueName) {
  let above = null;
  return group.map((r) => {
    let zone = standingZone(r.description, leagueName);
    const text = String(r.description || "").toLowerCase();
    if (VAGUE.has(zone) && /qualif|play.?off/.test(text) && QUALIFYING_BELOW[above]) zone = QUALIFYING_BELOW[above];
    if (zone && zone !== above && !VAGUE.has(zone)) above = zone;
    return zone;
  });
}

function splitByGroup(rows) {
  const names = [...new Set(rows.map((r) => r?.group || ""))];
  if (names.length > 1) return names.map((name) => rows.filter((r) => (r?.group || "") === name));
  // One name for all, but the places start again at 1: one table each time.
  const parts = [];
  for (const r of rows) {
    const last = parts[parts.length - 1];
    if (!last || !(Number(r?.rank) > Number(last[last.length - 1]?.rank))) parts.push([r]);
    else last.push(r);
  }
  return parts;
}

export function mapStandings(items) {
  const league = Array.isArray(items) && items[0] ? items[0].league : null;
  if (!league || !Array.isArray(league.standings)) return { season: null, tables: [], zones: [] };
  // Usually one list per group; some competitions (Bolivia's Nacional B)
  // send all groups in one list, each row naming its group: split those.
  const groups = league.standings.filter(Array.isArray).flatMap(splitByGroup);
  const named = new Set(groups.map((g) => g[0]?.group || "")).size > 1;
  // The zones used, in the order they first appear, for the legend.
  const zones = [];
  const tables = groups.map((group) => {
    const groupZones = tableZones(group, league.name);
    return {
      // Named only when the groups have names of their own.
      name: named ? (group[0]?.group || null) : null,
      rows: group.map((r, i) => {
        const zone = groupZones[i];
        if (zone && !zones.some((z) => z.key === zone)) {
          const entry = { key: zone, label: zoneLabel(r.description) };
          // Another confederation's cup: its name, for the legend.
          // A vague "Qualifying" under it takes the name of the cup above.
          const base = zone.replace(/_qualifying$/, "");
          const name = zone.startsWith("continental")
            ? zoneCupName(r.description) || zones.find((z) => z.key === base)?.name || null
            : null;
          if (name) entry.name = name;
          zones.push(entry);
        }
        return makeStanding({
          rank: r.rank,
          team: makeTeam({ id: `t_${r.team?.id}`, name: r.team?.name, logo: r.team?.logo }),
          played: r.all?.played,
          won: r.all?.win,
          drawn: r.all?.draw,
          lost: r.all?.lose,
          goalsFor: r.all?.goals?.for,
          goalsAgainst: r.all?.goals?.against,
          goalDifference: r.goalsDiff,
          points: r.points,
          form: typeof r.form === "string" ? r.form.split("").filter((c) => "WDL".includes(c)) : null,
          home: mapRecord(r.home),
          away: mapRecord(r.away),
          zone,
        });
      }),
    };
  });
  return { season: Number.isInteger(league.season) ? league.season : null, tables, zones, zonesVersion: ZONES_VERSION };
}

// Their league details -> the season they call current, or null.
export function currentSeasonOf(items) {
  const seasons = Array.isArray(items) && items[0] && Array.isArray(items[0].seasons) ? items[0].seasons : [];
  const current = seasons.find((x) => x && x.current) || null;
  if (current && Number.isInteger(current.year)) return current.year;
  const years = seasons.map((x) => x && x.year).filter(Number.isInteger);
  return years.length > 0 ? Math.max(...years) : null;
}

function mapCompetition(league) {
  const key = competitionKey(league.id);
  // A featured competition keeps our own name, logo and country.
  const ours = featuredCompetition(key);
  if (ours) return ours;
  const international = !league.country || league.country === "World";
  return makeCompetition({
    key,
    name: league.name,
    country: international ? null : { name: league.country, flag: league.flag },
    logo: league.logo,
    featured: false,
    // The provider says per competition whether it keeps a table.
    hasStandings: Boolean(league.standings),
  });
}

function mapFixture(item) {
  const { fixture, league, teams, goals, score, events } = item;
  const { phase, period, decidedBy } = mapStatus(fixture.status?.short);
  const competition = mapCompetition(league);
  // They fill the shoot-out score with 0 for some matches that had none
  // (seen on a suspended match): only a shoot-out has one.
  const shootout = fixture.status?.short === "P" || fixture.status?.short === "PEN";
  const side = (which) => makeSide({
    team: makeTeam({ id: `t_${teams[which].id}`, name: teams[which].name, logo: teams[which].logo }),
    score: goals?.[which],
    penalties: shootout ? score?.penalty?.[which] : null,
    winner: teams[which].winner,
  });
  const match = makeMatch({
    id: matchId(fixture.id),
    competition: competition.key,
    round: league.round,
    kickoff: new Date(fixture.timestamp * 1000).toISOString().replace(".000Z", "Z"),
    phase,
    period,
    minute: phase === PHASE.LIVE || phase === PHASE.BREAK ? fixture.status?.elapsed : null,
    addedTime: phase === PHASE.LIVE ? fixture.status?.extra : null,
    home: side("home"),
    away: side("away"),
    decidedBy,
    events: Array.isArray(events) ? mapEvents(events, teams.home.id) : undefined,
  });
  return { match, competition };
}

// A list of their fixtures -> { matches, competitions } in our model.
// One broken item never loses the rest of the list.
// `tableSeasons`: for each competition that keeps a table, the season its
// matches are in ({ c_128: 2026 }), so its table can be asked for later.
export function mapFixtures(items) {
  const matches = [];
  const competitions = {};
  const tableSeasons = {};
  for (const item of items) {
    try {
      const { match, competition } = mapFixture(item);
      matches.push(match);
      competitions[competition.key] = competition;
      if (item.league?.standings && Number.isInteger(item.league.season)) tableSeasons[competition.key] = item.league.season;
    } catch {
      // Skip an item we cannot read.
    }
  }
  return { matches, competitions, tableSeasons };
}

// Body parts we name, found in their injury wording ("Sprained Ankle",
// "Jumpers Knee", "Achilles Tendon Problems"). The first that matches wins.
const BODY_PARTS = [
  ["achilles", /achilles/],
  ["hamstring", /hamstring/],
  ["knee", /knee/],
  ["ankle", /ankle/],
  ["calf", /calf/],
  ["thigh", /thigh/],
  ["groin", /groin/],
  ["hip", /\bhip/],
  ["back", /\bback/],
  ["abdomen", /abdom/],
  ["foot", /foot|heel|\btoe/],
  ["leg", /\bleg\b/],
  ["shoulder", /shoulder/],
  ["wrist", /wrist/],
  ["hand", /\bhand|finger/],
  ["arm", /\barm\b/],
  ["head", /\bhead|concussion/],
  ["face", /face|jaw|nose/],
  ["muscle", /muscle/],
];

// Their reason wording -> our { reason, detail }.
export function missingReason(text) {
  const t = String(text || "").toLowerCase();
  if (t.includes("red card")) return { reason: MISSING_REASON.SUSPENSION, detail: "red_card" };
  if (t.includes("yellow card")) return { reason: MISSING_REASON.SUSPENSION, detail: "yellow_cards" };
  if (t.includes("suspen")) return { reason: MISSING_REASON.SUSPENSION, detail: null };
  if (/illness|\bill\b|virus|flu\b|heart|sick/.test(t)) return { reason: MISSING_REASON.ILLNESS, detail: null };
  if (/inactive|off the roster|\brest\b|coach|transfer|loan|fitness|personal|national/.test(t)) {
    return { reason: MISSING_REASON.NOT_IN_SQUAD, detail: null };
  }
  const part = BODY_PARTS.find(([, re]) => re.test(t));
  if (part) return { reason: MISSING_REASON.INJURY, detail: part[0] };
  if (/injur|strain|sprain|knock|wound|bruise|contusion|operation|surgery|fracture|broken|tear|problem/.test(t)) {
    return { reason: MISSING_REASON.INJURY, detail: null };
  }
  return { reason: MISSING_REASON.OTHER, detail: null };
}

// Their list of players missing a match -> ours, each with its team's id.
export function mapMissing(items) {
  const out = [];
  for (const x of Array.isArray(items) ? items : []) {
    const p = x && x.player;
    if (!p || !p.name || !x.team || !x.team.id) continue;
    const { reason, detail } = missingReason(p.reason);
    out.push({
      teamId: `t_${x.team.id}`,
      player: makeMissingPlayer({
        id: playerId(p.id),
        name: p.name,
        photo: p.photo || playerPhoto(p.id),
        status: String(p.type || "").toLowerCase().includes("question") ? "doubtful" : "out",
        reason,
        detail,
      }),
    });
  }
  return out;
}

// A ranking of players (/players/topscorers, topassists, topyellowcards,
// topredcards) -> our leaders, in their order. Their numbers are for the
// competition asked for (its own line in `statistics`).
export function mapLeaders(items, leagueRef) {
  if (!Array.isArray(items)) return [];
  const out = [];
  for (const item of items) {
    const p = item?.player;
    if (!p || !p.name) continue;
    const stats = (Array.isArray(item.statistics) ? item.statistics : []);
    const st = stats.find((x) => x?.league?.id === leagueRef) || stats[0] || {};
    const team = st.team ? makeTeam({ id: `t_${st.team.id}`, name: st.team.name, logo: st.team.logo }) : null;
    out.push(makeLeader({
      rank: out.length + 1,
      player: { id: playerId(p.id), name: p.name, photo: p.photo || playerPhoto(p.id) },
      team,
      played: st.games?.appearences ?? st.games?.appearances,
      goals: st.goals?.total,
      assists: st.goals?.assists,
      penalties: st.penalty?.scored,
      yellowCards: st.cards?.yellow,
      redCards: (st.cards?.red ?? 0) + (st.cards?.yellowred ?? 0),
    }));
  }
  return out;
}

// ---------------------------------------------------------------- teams

// Their team id for one of our team ids ("t_541"), or null if it is not one
// of ours.
export function teamRef(id) {
  const m = /^t_(\d+)$/.exec(String(id));
  return m ? Number(m[1]) : null;
}

// A country's flag on their image server (SVG), from its English name, or
// null for a name we cannot place.
export function countryFlag(name) {
  const code = homeNation(name) || regionCode(name)?.toLowerCase();
  return code ? `https://media.api-sports.io/flags/${code}.svg` : null;
}

// Our player id -> theirs, or null.
export function playerRef(id) {
  const m = /^p_(\d+)$/.exec(String(id));
  return m ? Number(m[1]) : null;
}

// /players/profiles?player= -> the country the player was born in, or null.
export function mapBirthCountry(items) {
  const p = Array.isArray(items) ? items[0]?.player : null;
  return (typeof p?.birth?.country === "string" && p.birth.country) || null;
}

// /teams?id= -> what we know of the team, or null.
export function mapTeamInfo(items) {
  const x = Array.isArray(items) ? items[0] : null;
  if (!x?.team?.id) return null;
  return makeTeamInfo({
    team: makeTeam({ id: `t_${x.team.id}`, name: x.team.name, logo: x.team.logo }),
    country: x.team.country || null,
    founded: x.team.founded,
    national: x.team.national,
    venue: x.venue ? { name: x.venue.name, city: x.venue.city, capacity: x.venue.capacity } : null,
  });
}

// Their squad positions, in words.
const SQUAD_POSITIONS = {
  goalkeeper: POSITION.GOALKEEPER,
  defender: POSITION.DEFENDER,
  midfielder: POSITION.MIDFIELDER,
  attacker: POSITION.FORWARD,
};

// /players/squads?team= -> the squad's players, in their order.
export function mapSquad(items) {
  const players = Array.isArray(items) && Array.isArray(items[0]?.players) ? items[0].players : [];
  return players.filter((p) => p && p.name).map((p) => makeSquadPlayer({
    id: playerId(p.id),
    name: p.name,
    photo: p.photo || playerPhoto(p.id),
    number: p.number,
    age: p.age,
    position: SQUAD_POSITIONS[String(p.position || "").toLowerCase()] || null,
  }));
}

// /coachs?team= -> the team's coach now, or null. They list every coach the
// team ever had: the current one has a spell at this team with no end.
export function mapCoach(items, teamRefNumber) {
  const list = Array.isArray(items) ? items : [];
  const now = list.find((c) => Array.isArray(c?.career) && c.career.some((x) => x?.team?.id === teamRefNumber && !x.end));
  if (!now || !now.name) return null;
  return makeCoach({ id: Number.isInteger(now.id) ? `co_${now.id}` : null, name: now.name, photo: now.photo || null });
}

// /players?team=&season= (one page) -> each player's numbers for this team,
// all competitions together. Their lines for another team (a player who
// moved during the season) are left out.
export function mapPlayerTotals(items, teamRefNumber) {
  const out = [];
  for (const item of Array.isArray(items) ? items : []) {
    const p = item?.player;
    if (!p || !p.name) continue;
    const lines = (Array.isArray(item.statistics) ? item.statistics : []).filter((x) => x?.team?.id === teamRefNumber);
    if (lines.length === 0) continue;
    const sum = (read) => {
      const values = lines.map(read).filter(Number.isInteger);
      return values.length > 0 ? values.reduce((a, b) => a + b, 0) : null;
    };
    out.push(makePlayerTotals({
      player: { id: playerId(p.id), name: p.name, photo: p.photo || playerPhoto(p.id) },
      // Where the player was born (their squad list does not say).
      birthCountry: p.birth?.country || null,
      played: sum((x) => x.games?.appearences ?? x.games?.appearances),
      goals: sum((x) => x.goals?.total),
      assists: sum((x) => x.goals?.assists),
      yellowCards: sum((x) => x.cards?.yellow),
      redCards: sum((x) => (Number.isInteger(x.cards?.red) || Number.isInteger(x.cards?.yellowred) ? (x.cards?.red ?? 0) + (x.cards?.yellowred ?? 0) : null)),
    }));
  }
  return out;
}
