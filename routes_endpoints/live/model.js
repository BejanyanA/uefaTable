// Our own shapes for live football data.
//
// Every client (the website, mobile apps later) sees only these names and
// values, whichever data provider is behind the API. The contract for clients
// is docs/live-api.md; this file is its code form. Pure data and pure
// functions: no fetch, no database, no clock.

export const PHASE = Object.freeze({
  SCHEDULED: "scheduled",
  LIVE: "live",
  BREAK: "break",
  FINISHED: "finished",
  POSTPONED: "postponed",
  CANCELLED: "cancelled",
  SUSPENDED: "suspended",
  ABANDONED: "abandoned",
  UNKNOWN: "unknown",
});

export const PERIOD = Object.freeze({
  FIRST_HALF: "first_half",
  HALF_TIME: "half_time",
  SECOND_HALF: "second_half",
  EXTRA_TIME: "extra_time",
  EXTRA_TIME_BREAK: "extra_time_break",
  PENALTIES: "penalties",
});

export const DECIDED_BY = Object.freeze({
  REGULAR: "regular",
  EXTRA_TIME: "extra_time",
  PENALTIES: "penalties",
  AWARDED: "awarded",
});

export const EVENT = Object.freeze({
  GOAL: "goal",
  OWN_GOAL: "own_goal",
  PENALTY_GOAL: "penalty_goal",
  MISSED_PENALTY: "missed_penalty",
  YELLOW_CARD: "yellow_card",
  RED_CARD: "red_card",
  SUBSTITUTION: "substitution",
  VAR: "var",
});

// Event types that list endpoints carry. The full list of a match's events
// belongs to the match details endpoint.
export const LIST_EVENTS = new Set([
  EVENT.GOAL, EVENT.OWN_GOAL, EVENT.PENALTY_GOAL, EVENT.RED_CARD,
]);

const IN_PLAY = new Set([PHASE.LIVE, PHASE.BREAK, PHASE.SUSPENDED]);
const OVER = new Set([PHASE.FINISHED, PHASE.POSTPONED, PHASE.CANCELLED, PHASE.ABANDONED]);

// The match has started and has not ended: its score can still change.
export function isInPlay(match) {
  return IN_PLAY.has(match.phase);
}

// Nothing about this match will change any more.
export function isOver(match) {
  return OVER.has(match.phase);
}

export function makeTeam({ id, name, logo = null }) {
  return { id: String(id), name: String(name ?? ""), logo: logo || null };
}

export function makeSide({ team, score = null, penalties = null, winner = null }) {
  return {
    team,
    score: Number.isInteger(score) ? score : null,
    penalties: Number.isInteger(penalties) ? penalties : null,
    winner: typeof winner === "boolean" ? winner : null,
  };
}

// What a VAR check decided (`detail` of a `var` event).
export const VAR_DECISION = Object.freeze({
  GOAL_CANCELLED: "goal_cancelled",
  GOAL_CONFIRMED: "goal_confirmed",
  PENALTY_CONFIRMED: "penalty_confirmed",
  PENALTY_CANCELLED: "penalty_cancelled",
  CARD_UPGRADED: "card_upgraded",
});

// `player` is who the event is about; for a substitution, the player coming
// on, with `playerOff` the one going off. `assist` is the passer of a goal.
// The ids link an event to a player in the line-ups.
export function makeEvent({
  type, side, minute = null, addedTime = null, player = null, detail = null,
  playerId = null, assist = null, playerOff = null, playerOffId = null,
}) {
  return {
    type,
    side,
    minute: Number.isInteger(minute) ? minute : null,
    addedTime: Number.isInteger(addedTime) ? addedTime : null,
    player: player || null,
    detail: detail || null,
    playerId: playerId || null,
    assist: assist || null,
    playerOff: playerOff || null,
    playerOffId: playerOffId || null,
  };
}

// An event as lists carry it: the fields documented for lists, nothing more.
export function listEvent(e) {
  return { type: e.type, side: e.side, minute: e.minute, addedTime: e.addedTime, player: e.player, detail: e.detail };
}

export const POSITION = Object.freeze({
  GOALKEEPER: "goalkeeper",
  DEFENDER: "defender",
  MIDFIELDER: "midfielder",
  FORWARD: "forward",
});

// One player in a line-up. `grid` places a starter on the pitch: `row` 1 is
// the goalkeeper's line, counting forward; `col` 1 is at the team's left.
// `photo`: the address of the player's picture, or null.
export function makeLineupPlayer({ id = null, name, number = null, position = null, grid = null, photo = null }) {
  return {
    id: id || null,
    name: String(name ?? ""),
    photo: photo || null,
    number: Number.isInteger(number) ? number : null,
    position: Object.values(POSITION).includes(position) ? position : null,
    grid: grid && Number.isInteger(grid.row) && Number.isInteger(grid.col) ? { row: grid.row, col: grid.col } : null,
  };
}

export function makeLineup({ formation = null, coach = null, coachPhoto = null, starters = [], substitutes = [] }) {
  return { formation: formation || null, coach: coach || null, coachPhoto: (coach && coachPhoto) || null, starters, substitutes };
}

// How a statistic's numbers read.
export const STAT_FORMAT = Object.freeze({ COUNT: "count", PERCENT: "percent", DECIMAL: "decimal" });

// Team statistics in the order clients show them, and how each reads.
export const STATS = Object.freeze([
  ["possession", STAT_FORMAT.PERCENT],
  ["expected_goals", STAT_FORMAT.DECIMAL],
  ["shots", STAT_FORMAT.COUNT],
  ["shots_on_target", STAT_FORMAT.COUNT],
  ["shots_off_target", STAT_FORMAT.COUNT],
  ["shots_blocked", STAT_FORMAT.COUNT],
  ["shots_inside_box", STAT_FORMAT.COUNT],
  ["shots_outside_box", STAT_FORMAT.COUNT],
  ["corners", STAT_FORMAT.COUNT],
  ["offsides", STAT_FORMAT.COUNT],
  ["fouls", STAT_FORMAT.COUNT],
  ["free_kicks", STAT_FORMAT.COUNT],
  ["saves", STAT_FORMAT.COUNT],
  ["passes", STAT_FORMAT.COUNT],
  ["passes_accurate", STAT_FORMAT.COUNT],
  ["pass_accuracy", STAT_FORMAT.PERCENT],
  ["yellow_cards", STAT_FORMAT.COUNT],
  ["red_cards", STAT_FORMAT.COUNT],
]);

export function makeMatch({
  id, competition, round = null, kickoff, phase, period = null,
  minute = null, addedTime = null, home, away, decidedBy = null, events,
}) {
  const match = {
    id: String(id),
    competition: String(competition),
    round: round || null,
    kickoff,
    phase,
    period: period || null,
    minute: Number.isInteger(minute) ? minute : null,
    addedTime: Number.isInteger(addedTime) ? addedTime : null,
    home,
    away,
    decidedBy: decidedBy || null,
  };
  if (Array.isArray(events)) match.events = events;
  return match;
}

export function makeCompetition({ key, name, kind = null, country = null, logo = null, featured = false, hasStandings = false }) {
  return {
    key: String(key),
    name: String(name ?? ""),
    kind,
    country: country ? { name: String(country.name ?? ""), flag: country.flag || null } : null,
    logo: logo || null,
    featured: Boolean(featured),
    hasStandings: Boolean(hasStandings),
  };
}

// One row of a standings table, in display order (`rank` is the place shown).
// A team's games at home or away only: { played, won, drawn, lost,
// goalsFor, goalsAgainst }, or null when not known.
export function makeRecord(record) {
  if (!record || typeof record !== "object") return null;
  const n = (v) => (Number.isFinite(v) ? v : 0);
  return {
    played: n(record.played),
    won: n(record.won),
    drawn: n(record.drawn),
    lost: n(record.lost),
    goalsFor: n(record.goalsFor),
    goalsAgainst: n(record.goalsAgainst),
  };
}

export function makeStanding({
  rank, team, played = 0, won = 0, drawn = 0, lost = 0,
  goalsFor = 0, goalsAgainst = 0, goalDifference = null, points = 0, form = null,
  home = null, away = null, zone = null,
}) {
  const n = (v) => (Number.isFinite(v) ? v : 0);
  return {
    rank: n(rank),
    team,
    played: n(played),
    won: n(won),
    drawn: n(drawn),
    lost: n(lost),
    goalsFor: n(goalsFor),
    goalsAgainst: n(goalsAgainst),
    goalDifference: Number.isFinite(goalDifference) ? goalDifference : n(goalsFor) - n(goalsAgainst),
    points: n(points),
    form: Array.isArray(form) && form.length > 0 ? form : null,
    home: makeRecord(home),
    away: makeRecord(away),
    // Where this place leads (STANDING_ZONE), or null for no line.
    zone: Object.values(STANDING_ZONE).includes(zone) ? zone : null,
  };
}

// What a place in a table leads to, for the coloured line by the rank and the
// legend under the table. Our values, whatever words the provider uses.
export const STANDING_ZONE = Object.freeze({
  CHAMPIONS_LEAGUE: "champions_league",
  CHAMPIONS_LEAGUE_QUALIFYING: "champions_league_qualifying",
  EUROPA_LEAGUE: "europa_league",
  EUROPA_LEAGUE_QUALIFYING: "europa_league_qualifying",
  CONFERENCE_LEAGUE: "conference_league",
  CONFERENCE_LEAGUE_QUALIFYING: "conference_league_qualifying",
  // Another confederation's club cups (Copa Libertadores, CAF Champions
  // League, ...): its first and second cup. The zone's `name` says which.
  CONTINENTAL: "continental",
  CONTINENTAL_QUALIFYING: "continental_qualifying",
  CONTINENTAL_2: "continental_2",
  CONTINENTAL_2_QUALIFYING: "continental_2_qualifying",
  // A league split in two after the first rounds (Austria, Israel, Scotland).
  CHAMPIONSHIP_ROUND: "championship_round",
  RELEGATION_ROUND: "relegation_round",
  ROUND_OF_16: "round_of_16",
  ROUND_OF_32: "round_of_32",
  QUARTER_FINALS: "quarter_finals",
  SEMI_FINALS: "semi_finals",
  NEXT_ROUND: "next_round",
  THIRD_PLACED: "third_placed",
  KNOCKOUT_PLAYOFFS: "knockout_playoffs",
  PLAYOFFS: "playoffs",
  PROMOTION: "promotion",
  PROMOTION_PLAYOFF: "promotion_playoff",
  RELEGATION: "relegation",
  RELEGATION_PLAYOFF: "relegation_playoff",
  OTHER: "other",
});

// Why a player misses a match: our values, whatever words the provider uses.
export const MISSING_REASON = Object.freeze({
  INJURY: "injury",
  SUSPENSION: "suspension",
  ILLNESS: "illness",
  NOT_IN_SQUAD: "not_in_squad",
  OTHER: "other",
});

// `status`: "out" (will not play) or "doubtful". `detail` narrows the
// reason: a body part for an injury ("knee"), "red_card" or "yellow_cards"
// for a suspension, or null.
export function makeMissingPlayer({ id = null, name, photo = null, status = "out", reason = MISSING_REASON.OTHER, detail = null }) {
  return {
    id: id || null,
    name: String(name ?? ""),
    photo: photo || null,
    status: status === "doubtful" ? "doubtful" : "out",
    reason: Object.values(MISSING_REASON).includes(reason) ? reason : MISSING_REASON.OTHER,
    detail: detail || null,
  };
}

// One line of a competition's player rankings (top scorers, assists, cards):
// the player, their team, and their numbers in that competition.
export function makeLeader({ rank, player, team, played = null, goals = null, assists = null, penalties = null, yellowCards = null, redCards = null }) {
  const n = (v) => (Number.isInteger(v) ? v : null);
  return {
    rank: n(rank),
    player: { id: player?.id || null, name: String(player?.name ?? ""), photo: player?.photo || null },
    team,
    played: n(played),
    goals: n(goals),
    assists: n(assists),
    penalties: n(penalties),
    yellowCards: n(yellowCards),
    redCards: n(redCards),
  };
}

// ---------------------------------------------------------------- teams

// What is known of a club or a national team, for its own page.
// `venue`: { name, city, capacity } or null.
export function makeTeamInfo({ team, country = null, founded = null, national = false, venue = null }) {
  return {
    team,
    country: country ? String(country) : null,
    founded: Number.isInteger(founded) ? founded : null,
    national: Boolean(national),
    venue: venue && venue.name
      ? { name: String(venue.name), city: venue.city ? String(venue.city) : null, capacity: Number.isInteger(venue.capacity) && venue.capacity > 0 ? venue.capacity : null }
      : null,
  };
}

// One player of a team's squad. `position` is a POSITION value or null.
export function makeSquadPlayer({ id = null, name, photo = null, number = null, age = null, position = null, birthCountry = null, birthFlag = null }) {
  return {
    id: id || null,
    name: String(name ?? ""),
    photo: photo || null,
    number: Number.isInteger(number) ? number : null,
    age: Number.isInteger(age) ? age : null,
    position: Object.values(POSITION).includes(position) ? position : null,
    birthCountry: typeof birthCountry === "string" && birthCountry ? birthCountry : null,
    birthFlag: typeof birthFlag === "string" && birthFlag.startsWith("https://") ? birthFlag : null,
  };
}

export function makeCoach({ id = null, name, photo = null }) {
  return { id: id || null, name: String(name ?? ""), photo: photo || null };
}

// One player's numbers for one team over a season, all its competitions
// together. Any number may be null when the provider does not have it.
export function makePlayerTotals({ player, birthCountry = null, played = null, goals = null, assists = null, yellowCards = null, redCards = null }) {
  const n = (v) => (Number.isInteger(v) ? v : null);
  return {
    player: { id: player?.id || null, name: String(player?.name ?? ""), photo: player?.photo || null },
    birthCountry: typeof birthCountry === "string" && birthCountry ? birthCountry : null,
    played: n(played),
    goals: n(goals),
    assists: n(assists),
    yellowCards: n(yellowCards),
    redCards: n(redCards),
  };
}
