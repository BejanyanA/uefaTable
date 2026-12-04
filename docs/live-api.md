# Live API

The contract between our API and every client that shows live football data:
the website now, mobile apps later. A client should be buildable from this
document alone.

**Status**

| Endpoint | State |
| --- | --- |
| `GET /live/v1/competitions` | Built, on dev |
| `GET /live/v1/matches` (the day view) | Built, on dev |
| `GET /live/v1/matches/live` | Built, on dev |
| `GET /live/v1/competitions/{key}/standings` | Built, on dev |
| `GET /live/v1/competitions/{key}/matches` | Sketch |
| `GET /live/v1/matches/{id}` (match details) | Built, on dev |

Nothing is on production yet. Once an endpoint is on production its section is
a promise and changes only by adding.

## Rules for every endpoint

- **Base:** `https://api.uefaresults.com` (production) or the dev API. All
  Live addresses start with `/live/v1/`.
- **Reads are `GET`.** Public data needs no sign-in. Personal data (a
  visitor's favorites, later follows and alerts) needs
  `Authorization: Bearer <token>`, the same token as the rest of the API.
  The only write is saving one's own favorites (`POST`).
- **Names and values are ours.** Nothing in a response depends on which data
  provider is behind the API.
- **Ids are opaque text.** Store them and send them back unchanged. Do not
  parse them or assume they are numbers. Keys of the competitions we feature
  (`champions-league`) are stable and readable; they are safe in addresses.
- **Times** are ISO 8601 in UTC (`2026-11-25T19:45:00Z`). Show them in the
  viewer's own time zone.
- **No language in data.** Statuses are values; each client turns them into
  words. Club and competition names are proper names and come as they are.
- **Logos** are complete URLs. Use them as given; they may be `null`.

### Envelope

Success:

```json
{
  "success": true,
  "data": { },
  "meta": {
    "updatedAt": "2026-11-25T19:52:10Z",
    "refreshAfterSeconds": 600,
    "stale": false
  }
}
```

- `updatedAt`: when our copy of this data was last fetched.
- `refreshAfterSeconds`: ask again after this many seconds. Clients take
  their refresh timing from here and from nowhere else. `null` means "no need
  to refresh" (everything shown is over).
- `stale`: `true` when we could not refresh and are serving an older copy.
  Show the data with its age.

Failure:

```json
{ "success": false, "error": "out_of_range" }
```

`error` is a stable code for clients to translate:

| Code | Status | Meaning |
| --- | --- | --- |
| `bad_request` | 400 | A parameter is not valid (date, time zone) |
| `out_of_range` | 400 | The date is outside the days we serve |
| `not_found` | 404 | No such address, or a match id we have never listed |
| `method_not_allowed` | 405 | Only `GET` is accepted |
| `unavailable` | 503 | We have no copy of this data and could not get one; ask again shortly |

### Compatibility promise

Inside `v1` we only add: new optional fields, new values in the lists below,
new endpoints. We never remove or rename a field or change what it means.
So every client must:

- ignore fields it does not know;
- cope with a missing optional field (marked "optional" below);
- show something sensible for a value it does not know (an unknown `phase`
  falls back to the kick-off time; an unknown event type is skipped).

## Shared shapes

### Competition

```json
{
  "key": "premier-league",
  "name": "Premier League",
  "kind": "league",
  "country": { "name": "England", "flag": null },
  "logo": "https://uefaresults.com/assets/league_logos/premierLeague.png",
  "featured": true,
  "hasStandings": true
}
```

- `featured`: one of the competitions this site puts first.
- `hasStandings`: the competition keeps a table, which
  `GET /live/v1/competitions/{key}/standings` gives. For a competition we do
  not feature it comes from the provider (since 2026-11-30).
- `kind`: `league`, `cup` or `national` for featured competitions; `null`
  when we do not know.
- `country`: `null` for international competitions.
- A competition we do not feature has a key like `c_136`. It is as valid as
  any other id, but it is not guaranteed to stay the same for ever.

### Team

```json
{ "id": "t_541", "name": "Real Madrid", "logo": "https://.../541.png" }
```

### Match

```json
{
  "id": "m_1635718",
  "round": "League Stage - 5",
  "kickoff": "2026-11-25T17:45:00Z",
  "phase": "live",
  "period": "second_half",
  "minute": 67,
  "addedTime": null,
  "home": { "team": { "id": "t_1", "name": "Sabah FA", "logo": "https://..." }, "score": 0, "penalties": null, "winner": null },
  "away": { "team": { "id": "t_2", "name": "Barcelona", "logo": "https://..." }, "score": 1, "penalties": null, "winner": null },
  "decidedBy": null,
  "events": [
    { "type": "goal", "side": "away", "minute": 31, "addedTime": null, "player": "A. Player", "detail": null }
  ]
}
```

- `phase`, one of:

  | Value | Meaning | A client shows |
  | --- | --- | --- |
  | `scheduled` | not started | kick-off time |
  | `live` | ball in play | minute and the live mark |
  | `break` | half-time, or the pause inside extra time | "HT" or a break label |
  | `finished` | over | "FT" (see `decidedBy`) |
  | `postponed` | moved to another date | "Postponed" |
  | `cancelled` | will not be played | "Cancelled" |
  | `suspended` | stopped, may resume | "Suspended" |
  | `abandoned` | stopped for good | "Abandoned" |
  | `unknown` | anything else | kick-off time |

- `period` (while `live` or `break`, may be `null`): `first_half`,
  `half_time`, `second_half`, `extra_time`, `extra_time_break`, `penalties`.
- `minute`, `addedTime`: only while `live` or `break`; "45+2" is
  `minute: 45, addedTime: 2`.
- `score`: `null` until the match has one. `penalties`: the shoot-out score,
  `null` when there was none.
- `winner`: `true`, `false`, or `null` (a draw, or not decided yet).
- `decidedBy` (when `finished`): `regular`, `extra_time`, `penalties`,
  `awarded`.
- `events` (optional): present only where stated. In lists it holds goals and
  red cards only. `type` is one of `goal`, `own_goal`, `penalty_goal`,
  `missed_penalty`, `yellow_card`, `red_card`, `substitution`, `var`; `side`
  is `home` or `away`.
- `competition` (a competition key): present on a match only when the match
  is not already inside a competition group.

## Endpoints

### `GET /live/v1/competitions`

The competitions this site features, in the order clients should show them.

```json
{
  "success": true,
  "data": { "competitions": [ { "key": "champions-league", "name": "Champions League", "kind": "cup", "country": null, "logo": "https://uefaresults.com/assets/league_logos/championsLeague.png", "featured": true, "hasStandings": true } ] },
  "meta": { "updatedAt": "2026-11-25T18:23:48Z", "refreshAfterSeconds": 86400, "stale": false }
}
```

### `GET /live/v1/matches` - the day view

**The opening screen.** Every match of one day in the viewer's own time zone:
in play, finished and not started, for every competition played that day.

Query:

- `tz`: the viewer's time zone name (`Europe/Paris`). Default `UTC`.
- `date` (optional): the viewer's calendar date, `YYYY-MM-DD`. Without it,
  today in that time zone. Must be inside `range` (see below).

The server works out which matches fall inside that local day, so every
client shows the same list. For **today**, the list also holds matches that
kicked off before the viewer's midnight and are still being played (or ended
in the last minutes), for up to four hours after midnight: at 00:10 a match
that kicked off at 23:30 is still on, so it is part of today.

```json
{
  "success": true,
  "data": {
    "date": "2026-11-25",
    "timeZone": "Asia/Yerevan",
    "today": "2026-11-25",
    "previousDate": "2026-11-24",
    "nextDate": "2026-11-26",
    "range": { "from": "2026-11-18", "to": "2026-12-02" },
    "live": { "count": 18, "refreshAfterSeconds": 15 },
    "groups": [
      {
        "competition": { "key": "champions-league", "name": "Champions League", "kind": "cup", "country": null, "logo": "https://uefaresults.com/assets/league_logos/championsLeague.png", "featured": true, "hasStandings": true },
        "matches": [
          { "id": "m_1635611", "round": "League Stage - 5", "kickoff": "2026-11-24T20:00:00Z", "phase": "finished", "period": null, "minute": null, "addedTime": null, "home": { "team": { "id": "t_42", "name": "Arsenal", "logo": "https://.../42.png" }, "score": 1, "penalties": null, "winner": null }, "away": { "team": { "id": "t_165", "name": "Borussia Dortmund", "logo": "https://.../165.png" }, "score": 1, "penalties": null, "winner": null }, "decidedBy": "regular" }
        ]
      }
    ]
  },
  "meta": { "updatedAt": "2026-11-25T18:25:15Z", "refreshAfterSeconds": 600, "stale": false }
}
```

- `today`: today's date in the viewer's time zone, as the server sees it.
- `previousDate`, `nextDate`: for the day switcher; `null` at the ends of the
  range.
- `range`: the first and last day a viewer may ask for (a week each way).
  A date outside it answers `out_of_range`.
- `groups` come in display order: the competitions we feature first, in the
  site's order, then international ones, then the rest by country and name.
  Inside a group matches are in kick-off order and stay there whatever their
  state, so a row never moves.
- `live`: `null` when nothing of that day is in play or about to start.
  Otherwise the client should refresh scores every
  `live.refreshAfterSeconds` with `GET /live/v1/matches/live`, and keep
  refreshing the whole day every `meta.refreshAfterSeconds`.
- Matches here carry `events` only while they are in play.
- A typical day is about 140 KB of JSON, 15 KB compressed.

### `GET /live/v1/matches/live`

Only what changes quickly: every match in play right now, in any competition,
plus the ones that ended in the last 15 minutes. Small (about 12 KB).

```json
{
  "success": true,
  "data": {
    "matches": [ { "id": "m_1601615", "competition": "c_136", "round": "Regular Season - 13", "kickoff": "2026-11-25T18:00:00Z", "phase": "live", "period": "first_half", "minute": 22, "addedTime": null, "home": { }, "away": { }, "decidedBy": null, "events": [ ] } ],
    "ended": [ ]
  },
  "meta": { "updatedAt": "2026-11-25T18:24:41Z", "refreshAfterSeconds": 15, "stale": false }
}
```

How a client uses it: for each match in `ended` and `matches`, replace its own
copy of the match with the same `id`. Ignore matches it is not showing. That
is all; no ordering or state rules are needed on the client.

### `GET /live/v1/matches/{id}` - match details

One match with everything we know about it: all its events, the line-ups,
team statistics, venue and referee. `{id}` is a match `id` from any list.
Only matches that appeared in a list can be opened; any other id answers
`not_found`.

```json
{
  "success": true,
  "data": {
    "match": {
      "id": "m_1635682", "competition": "champions-league", "round": "League Stage - 5",
      "kickoff": "2026-11-25T20:00:00Z", "phase": "finished", "period": null, "minute": null, "addedTime": null,
      "home": { "team": { "id": "t_79", "name": "Lille", "logo": "https://..." }, "score": 2, "penalties": null, "winner": true },
      "away": { "team": { "id": "t_157", "name": "Bayern München", "logo": "https://..." }, "score": 1, "penalties": null, "winner": false },
      "decidedBy": "regular",
      "events": [
        { "type": "goal", "side": "away", "minute": 15, "addedTime": null, "player": "Dayot Upamecano", "detail": null, "playerId": "p_1149", "assist": "Tom Bischof", "playerOff": null, "playerOffId": null },
        { "type": "var", "side": "away", "minute": 48, "addedTime": null, "player": "Joshua Kimmich", "detail": "goal_cancelled", "playerId": "p_502", "assist": null, "playerOff": null, "playerOffId": null },
        { "type": "substitution", "side": "away", "minute": 76, "addedTime": null, "player": "Jamal Musiala", "detail": null, "playerId": "p_181812", "assist": null, "playerOff": "Tom Bischof", "playerOffId": "p_325975" }
      ]
    },
    "competition": { "key": "champions-league", "name": "Champions League", "kind": "cup", "country": null, "logo": "https://...", "featured": true, "hasStandings": true },
    "venue": { "name": "Stade Pierre-Mauroy", "city": "Lille" },
    "referee": "Marco Guida",
    "halfTime": { "home": 0, "away": 1 },
    "lineups": {
      "home": {
        "formation": "4-3-3",
        "coach": "Davide Ancelotti",
        "coachPhoto": "https://...",
        "starters": [
          { "id": "p_1337", "name": "B. Özer", "photo": "https://...", "number": 1, "position": "goalkeeper", "grid": { "row": 1, "col": 1 }, "goals": 0, "ownGoals": 0, "card": null, "offAt": null, "onAt": null }
        ],
        "substitutes": [
          { "id": "p_20600", "name": "R. Perraud", "photo": "https://...", "number": 15, "position": "defender", "grid": null, "goals": 0, "ownGoals": 0, "card": null, "offAt": null, "onAt": 90 }
        ]
      },
      "away": { }
    },
    "statistics": [
      { "key": "possession", "format": "percent", "home": 35, "away": 65 },
      { "key": "expected_goals", "format": "decimal", "home": 2.15, "away": 1.19 },
      { "key": "shots", "format": "count", "home": 15, "away": 12 }
    ],
    "table": {
      "name": null,
      "rows": [
        { "rank": 1, "team": { "id": "t_529", "name": "Barcelona", "logo": "https://..." }, "played": 13, "goalDifference": 36, "points": 36 },
        { "rank": 13, "team": { "id": "t_544", "name": "Deportivo La Coruna", "logo": "https://..." }, "played": 13, "goalDifference": -1, "points": 15 }
      ]
    },
    "missing": {
      "home": [
        { "id": "p_161928", "name": "A. Balde", "photo": "https://...", "status": "out", "reason": "injury", "detail": "ankle" },
        { "id": "p_340626", "name": "F. Lopez", "status": "out", "reason": "suspension", "detail": "red_card" }
      ],
      "away": [
        { "id": "p_497393", "name": "B. Ede", "status": "doubtful", "reason": "injury", "detail": "hamstring" }
      ]
    }
  },
  "meta": { "updatedAt": "2026-11-25T23:03:14Z", "refreshAfterSeconds": null, "stale": false }
}
```

- `match`: the shared match shape, with `competition` and **all** events in
  the order they happened. While the match is on, score, minute and events
  are as new as the live list (15 seconds); the rest is refreshed every two
  minutes.
- Events here carry more than in lists:
  - `playerId` links the event to a player in `lineups`.
  - `assist` (goals): who passed, or `null`.
  - `substitution`: `player` comes on, `playerOff` goes off (`playerOffId`).
  - `var`: `detail` is what the check decided, one of `goal_cancelled`,
    `goal_confirmed`, `penalty_confirmed`, `penalty_cancelled`,
    `card_upgraded`, or `null`.
  - An `own_goal` has the `side` it counted for; its player is from the other
    team.
  - `player` may name a coach (cards) and have no `playerId`.
- `venue`, `referee`: may be `null`.
- `halfTime`: the score at half-time, `null` before it.
- `lineups`: `null` until they are published (usually about an hour before
  kick-off). `home` or `away` may be `null` on its own.
  - `photo`: the address of the player's picture, or `null`. A picture may
    still be missing there (the client shows the shirt number instead).
    `coachPhoto` is the coach's, or `null`. Missing players carry `photo`
    too.
  - `position`: `goalkeeper`, `defender`, `midfielder`, `forward`, or `null`.
  - `grid` (starters only): `row` 1 is the goalkeeper's line, counting
    forward; `col` counts across the line. `null` when unknown.
  - What the player did, worked out from the events: `goals`, `ownGoals`,
    `card` (`yellow`, `red` or `null`; a second yellow is `red`), `offAt` and
    `onAt` (the minute they went off or came on, or `null`).
- `statistics`: in display order, `[]` before the match starts. `format` says
  how to show the numbers: `count`, `percent` (35 means 35%) or `decimal`.
  `key` is one of `possession`, `expected_goals`, `shots`,
  `shots_on_target`, `shots_off_target`, `shots_blocked`,
  `shots_inside_box`, `shots_outside_box`, `corners`, `offsides`, `fouls`,
  `free_kicks`, `saves`, `passes`, `passes_accurate`, `pass_accuracy`,
  `yellow_cards`, `red_cards`. A client skips a key it does not know.
- `season` (optional, may be `null`): the season of the competition's table,
  for `GET /live/v1/competitions/{key}/standings`.
- `table` (optional, may be `null`): the two teams' rows of their
  competition's table, in table order (`rank` is the place shown). `name` is
  the group's name in a group stage, `null` for a single table. `null` when
  the competition has no table, or when it is not known yet (the next answer
  may have it).
- `missing` (optional, may be `null`): the players who miss the match, for
  each team, those who are `out` before the `doubtful` ones. `null` when the
  provider has no list for the match (many smaller competitions) or it is not
  loaded yet. A team with nobody missing has `[]`.
  - `reason`: `injury`, `suspension`, `illness`, `not_in_squad` or `other`.
  - `detail` narrows it, or is `null`: for an injury the body part
    (`achilles`, `hamstring`, `knee`, `ankle`, `calf`, `thigh`, `groin`,
    `hip`, `back`, `abdomen`, `foot`, `leg`, `shoulder`, `wrist`, `hand`,
    `arm`, `head`, `face`, `muscle`); for a suspension `red_card` or
    `yellow_cards`. A client shows the plain reason for a detail it does not
    know.
  - The list changes until kick-off and is refreshed hourly; after kick-off
    it stays as it was.
- `meta.refreshAfterSeconds`: 15 while the match is on or about to start,
  120 in the hour and a half before kick-off (line-ups), 1800 further ahead,
  `null` once it is over.

### `GET /live/v1/competitions/{key}/standings`

Query: `season` (optional). Without it, the season the provider calls current
for that competition (looked up once a day; a World Cup or EURO keeps its
tournament year until the next one starts). If that lookup fails, the season
that starts in summer. A season is named by the year it starts in (`2026` for
2026/27, `2026` for the 2026 World Cup).
Match details carry `season`; a client showing a match's table passes it.

A featured competition can be asked for at any time. Any other can be asked
for once a day list has shown it with `hasStandings: true` (in the last 30
days), or once one of its matches has been opened; before that it answers
`not_found`, so made-up keys cause no provider calls. For such a competition
the season, when not given, is the one its matches were in, and
`competition` is what the day list showed. A competition without a table
also answers `not_found`.

```json
{
  "success": true,
  "data": {
    "competition": { "key": "premier-league", "name": "Premier League", "kind": "league", "country": { "name": "England", "flag": null }, "logo": "https://...", "featured": true, "hasStandings": true },
    "season": 2026,
    "tables": [
      {
        "name": null,
        "rows": [
          {
            "rank": 1,
            "team": { "id": "t_42", "name": "Arsenal", "logo": "https://..." },
            "played": 12, "won": 9, "drawn": 2, "lost": 1,
            "goalsFor": 26, "goalsAgainst": 8, "goalDifference": 18,
            "points": 29,
            "form": ["W", "W", "D", "W", "L"],
            "home": { "played": 6, "won": 5, "drawn": 1, "lost": 0, "goalsFor": 15, "goalsAgainst": 3 },
            "away": { "played": 6, "won": 4, "drawn": 1, "lost": 1, "goalsFor": 11, "goalsAgainst": 5 },
            "zone": "champions_league"
          }
        ]
      }
    ],
    "zones": [ { "key": "champions_league", "label": "Champions League" } ]
  },
  "meta": { "updatedAt": "2026-11-25T19:52:10Z", "refreshAfterSeconds": 1800, "stale": false }
}
```

- `tables`: one entry for a league; one per group for a group stage, with
  `name` set (`"Group A"`).
- `rows` come in display order. Use `rank` for the number shown.
- `form` (optional): latest results, oldest first, each `W`, `D` or `L`.
- `home`, `away` (may be `null`): the team's games at home and away only,
  for home and away tables. There are no points: a client counts them (3
  for a win, 1 for a draw) and orders by points, goal difference, goals for.
- `zone` (optional, may be `null`): where the place leads, one of
  `champions_league`, `champions_league_qualifying`, `europa_league`,
  `europa_league_qualifying`, `conference_league`,
  `conference_league_qualifying`, `round_of_16`, `round_of_32`,
  `quarter_finals`, `semi_finals`, `next_round`, `third_placed`,
  `knockout_playoffs`, `playoffs`, `promotion`, `promotion_playoff`,
  `relegation`, `relegation_playoff`, `continental`, `continental_qualifying`,
  `continental_2`, `continental_2_qualifying`, `championship_round`,
  `relegation_round`, `other`. `continental` is another confederation's first
  club cup (Copa Libertadores, CAF Champions League, AFC Champions League
  Elite, CONCACAF Champions Cup), `continental_2` its second (Copa
  Sudamericana, CAF Confederation Cup, AFC Champions League Two);
  `championship_round` / `relegation_round` are the two halves of a league
  split during the season. Clients draw a coloured line by
  the rank and a legend under the table. A new value may be added later;
  treat an unknown one like `other`.
- `zones`: the zones the rows use, in table order, as `{ key, label }`.
  `label` is the provider's own words, for a client with no text of its own
  for that key. A `continental*` zone also has `name`, the cup's name
  (`"Copa Libertadores"`), when it is known.
- `competition`: `null` for a competition we do not feature (the client
  already has it from the match).
- `meta.refreshAfterSeconds`: 1800.

### `GET /live/v1/competitions/{key}/matches`

Query: `season` (optional), as for the standings. Which competitions may be
asked for, also as for the standings. Every match of the season, played or
not, grouped by round in the order they are played:

```json
{
  "success": true,
  "data": {
    "competition": { "key": "premier-league", "name": "Premier League", "...": "..." },
    "season": 2026,
    "currentRound": "Regular Season - 14",
    "rounds": [
      { "name": "Regular Season - 1", "matches": [ { "id": "m_1", "competition": "premier-league", "round": "Regular Season - 1", "kickoff": "2026-08-15T14:00:00Z", "phase": "finished", "home": { }, "away": { } } ] }
    ]
  },
  "meta": { "updatedAt": "...", "refreshAfterSeconds": 1800, "stale": false }
}
```

- Matches are the list shape of `GET /live/v1/matches` (no `events`); their
  ids open with `GET /live/v1/matches/{id}`.
- `currentRound`: the round with a match in play; else the first round with
  at least half of its matches still to come (a round with only a postponed
  match left counts as played); else the first with anything left; else the
  last round.
- `meta.refreshAfterSeconds`: 300 around a match of it, 1800 when one is due
  within a day, 21600 otherwise.
- `not_found` for a competition without matches this season.

### `GET /live/v1/competitions/{key}/players`

Query and access as above. The competition's player rankings, each up to 20
lines, best first:

```json
{
  "data": {
    "competition": { "key": "premier-league", "...": "..." },
    "season": 2026,
    "scorers": [
      { "rank": 1, "player": { "id": "p_1100", "name": "E. Haaland", "photo": "https://..." },
        "team": { "id": "t_50", "name": "Manchester City", "logo": "https://..." },
        "played": 13, "goals": 14, "assists": 2, "penalties": 3, "yellowCards": 1, "redCards": 0 }
    ],
    "assists": [ ],
    "yellowCards": [ ],
    "redCards": [ ]
  }
}
```

- Any number may be `null` when the provider does not have it.
- `redCards` counts straight reds and second yellows.
- `not_found` when the provider has no rankings for it (a client hides its
  player tab then).
- `meta.refreshAfterSeconds`: 21600 for our competitions, 43200 for others.

### `GET /live/v1/teams/{id}` - a team

A team's page (since 2026-12-03). `{id}` is a team id from any list or
table (`t_541`); an id we never listed is `not_found` without a provider
call. The season is the current one (a European season, named by its first
year).

```json
{
  "success": true,
  "data": {
    "team": { "id": "t_541", "name": "Real Madrid", "logo": "https://.../541.png" },
    "country": "Spain",
    "founded": 1902,
    "national": false,
    "venue": { "name": "Estadio Santiago Bernabéu", "city": "Madrid", "capacity": 85454 },
    "season": 2026,
    "nextMatch": { "id": "m_1570474", "competition": "la-liga", "round": "Regular Season - 15", "kickoff": "2026-12-06T15:15:00Z", "phase": "scheduled", "home": { }, "away": { } },
    "lastMatches": [ { "id": "m_1570561", "competition": "la-liga", "phase": "finished", "...": "..." } ],
    "form": ["W", "W", "W", "L", "W"],
    "standing": {
      "competition": { "key": "la-liga", "name": "La Liga", "...": "..." },
      "season": 2026,
      "name": null,
      "rows": [ { "rank": 1, "team": { "id": "t_529", "name": "Barcelona", "logo": "..." }, "played": 15, "points": 42, "...": "..." } ]
    },
    "tables": [
      { "competition": { "key": "la-liga", "...": "..." }, "season": 2026 },
      { "competition": { "key": "champions-league", "...": "..." }, "season": 2026 }
    ],
    "competitions": { "la-liga": { "key": "la-liga", "name": "La Liga", "...": "..." } }
  },
  "meta": { "updatedAt": "2026-12-03T15:29:36Z", "refreshAfterSeconds": 21600, "stale": false }
}
```

- `country`, `founded`, `venue` (and each of its fields but `name`) may be
  `null`. `national`: a national team.
- `nextMatch`: the match in play, else the next to come, or `null`.
  `lastMatches`: up to 5 matches over, latest first (postponed and cancelled
  ones included, with their phase). Both in the list shape of
  `GET /live/v1/matches`; `competitions` holds the competitions they name.
- `form`: up to 5 results (`W`, `D`, `L`), oldest first, as in standings.
  A shoot-out counts for its winner.
- `standing`: five rows of the table of the first competition in `tables`,
  the team's row among them, in the standings row shape; `name` is the
  group's name in a table of groups. `null` when the table is not to hand
  yet (it is the next time).
- `tables`: the competitions of the season with a table that the team plays
  in, the one it plays most matches in first. Their whole tables come from
  `GET /live/v1/competitions/{key}/standings?season=`.
- `meta.refreshAfterSeconds`: 15 while one of its matches is in play (scores
  come from the live list), else as for a competition's matches but never
  under 1800.

### `GET /live/v1/teams/{id}/matches`

The team's matches of the season, all competitions:

```json
{
  "data": {
    "season": 2026,
    "upcoming": [ { "id": "m_1570474", "competition": "la-liga", "...": "..." } ],
    "results": [ { "id": "m_1570561", "competition": "la-liga", "...": "..." } ],
    "competitions": { "la-liga": { }, "champions-league": { } }
  }
}
```

- `upcoming`: in play and to come, soonest first. `results`: over, latest
  first. Matches in the list shape; their ids open with
  `GET /live/v1/matches/{id}`.
- `meta.refreshAfterSeconds` as for `GET /live/v1/teams/{id}`.
- `not_found` when the team has no matches this season.

### `GET /live/v1/teams/{id}/squad`

```json
{
  "data": {
    "coach": { "id": "co_2462", "name": "José Mourinho", "photo": "https://..." },
    "groups": [
      { "position": "goalkeeper", "players": [ { "id": "p_730", "name": "T. Courtois", "photo": "https://...", "number": 1, "age": 33, "position": "goalkeeper", "birthCountry": "Belgium", "birthFlag": "https://.../be.svg" } ] },
      { "position": "defender", "players": [ ] }
    ]
  }
}
```

- `groups` in the order goalkeeper, defender, midfielder, forward, then
  `null` for players of no known position; inside, by shirt number (none
  last). Only groups with players.
- `coach` may be `null`; any player field but `name` may be `null`.
- `number`: a shirt number is given to one player only. The provider lists
  the club's young players with their own team's numbers; a number that
  comes twice stays with the player who played more this season (the older
  one if neither did), the other gets `null`.
- `birthCountry`: the country the player was born in, as the provider names
  it in English (like a team's `country`); `null` when not known.
- `birthFlag`: that country's flag, an SVG address (4:3), or `null`.
- `meta.refreshAfterSeconds`: 86400, or 60 while some birth countries are
  still being looked up (asked again, they come).

### `GET /live/v1/teams/{id}/players`

The team's players ranked over the season, all competitions together, in
the shape of `GET /live/v1/competitions/{key}/players` (`season`,
`scorers`, `assists`, `yellowCards`, `redCards`; each line's `team` is this
team). A player without any of the ranked thing is not in that ranking.
`not_found` when no player has anything to rank.
`meta.refreshAfterSeconds`: 43200.

### Favorites (owner, 2026-12-03)

A visitor stars teams, competitions and matches. A list shows the favorite
matches of the day it shows, picked from that day's own answer
(`GET /live/v1/matches`): no other request. The rule every client
follows: **a match is a favorite when it was starred itself, or when one of
its teams is a favorite and the match was not unstarred on its own.**
Unstarring one match of a favorite team takes only that match away; the team
and its other matches stay. A starred competition comes first in the lists
(the day's list, right under Favorites; the Standings and Matches lists); its
matches are not starred by it.

Signed out, a client keeps the favorites on the device. Signed in, they are
kept here, the same on every device. What was starred on the device signed
out joins the account at sign-in (once for each account, again after the
device's list changes), and the device keeps that list apart: signing out
takes the account's favorites off the device and shows the device's own
again (the website since 2026-12-04).

The favorites, as kept and as sent:

```json
{
  "teams": [ { "id": "t_541", "name": "Real Madrid", "logo": "https://..." } ],
  "competitions": [ "premier-league" ],
  "matches": [ { "id": "m_1651661", "date": "2026-12-03" } ],
  "except": [ { "id": "m_1570467", "date": "2026-11-30", "teams": ["t_540", "t_546"] } ]
}
```

- `matches`: starred one by one; `date` is the UTC date of the kick-off.
- `except`: matches of a favorite team unstarred one by one, with their two
  teams (starring one of them again brings its matches back).
- Limits: 50 teams, 50 competitions, 200 matches, 300 exceptions. Matches
  and exceptions older than 30 days are dropped. Anything else in the body
  is ignored; ids must be ids.

### `GET /live/v1/favorites/matches`

The Favorites screen (opened from the Live menu): the favorite matches to
show, and what we know of the starred competitions. The favorites come in
the address, so this works the same signed in or not:
`?teams=t_541,t_529&competitions=la-liga,c_71&matches=m_1651661@2026-12-03&except=m_1570476`
(at most 50 teams, 50 competitions, 50 matches, 300 exceptions; one of
`teams`, `competitions` or `matches` is needed, else `bad_request`).

```json
{
  "data": {
    "matches": [ { "id": "m_1570476", "competition": "la-liga", "kickoff": "2026-12-05T23:00:00Z", "phase": "scheduled", "home": { }, "away": { } } ],
    "competitions": {
      "la-liga": { "key": "la-liga", "name": "La Liga", "logo": "https://...", "country": { "name": "Spain" } },
      "premier-league": { "key": "premier-league", "name": "Premier League", "logo": "https://...", "country": { "name": "England" } }
    }
  }
}
```

- `matches`: list matches (as in the day view, with `competition`), at most
  100. A favorite team brings one match in each competition it plays in:
  the one it is playing, else its next one however far. A starred
  competition brings no match: only favorite teams' and starred matches
  show. A match starred on its own shows while in
  play, when it starts within 7 days, and until 4 hours after its kick-off.
  Order: in play (by kick-off), then to come (soonest first), then just
  ended (latest first). Postponed and cancelled ones are left out.
- `competitions`: the competitions of those matches and the starred ones, by
  key. A starred competition we know nothing of (never listed with a table)
  is missing; a client shows its key.
- Read from copies other screens keep anyway (a team's season of matches,
  the day lists of the starred
  matches' dates within the kept days, the live list, the list of known
  tables); a team id we never listed is skipped. A match a stored copy still
  calls in play 4 hours after its kick-off is left out.
- `meta.refreshAfterSeconds`: 15 while one is in play, else until the next
  kick-off (at most 600).

### `GET /live/v1/me/favorites` and `POST /live/v1/me/favorites`

The signed-in visitor's favorites (`Authorization: Bearer <token>`),
`unauthorized` (401) without a valid token. `GET` gives them (empty lists
for an account with none) with `updatedAt` (or `null`). `POST` replaces all
of them with the JSON body (the shape above) and answers like `GET`. Errors:
`bad_request` (not a JSON object), `too_large` (over 64 KB),
`rate_limited` (over 60 saves a minute). `meta.refreshAfterSeconds`: 300.

### Still a sketch
- Follows and alerts, signed-in only. What a user follows is stored by the API
  so the website and the apps agree.

## Change log

- 2026-12-04: favorites signed out and signed in kept apart on the device
  (owner): the device's own list shows again after signing out. Client
  behaviour only, the API is unchanged.
- 2026-12-04: `GET /live/v1/favorites/matches`: a favorite team brings its
  next match in each competition it plays in (owner); at most 100 matches.
  (Each starred competition's next match was added and removed the same
  day: only favorite teams' matches show.)
- 2026-12-03: `GET /live/v1/favorites/matches` again, for the Favorites
  screen, with `competitions` in the question (the starred competitions'
  names come back in `competitions`).
- 2026-12-03: favorites: `GET` and `POST /live/v1/me/favorites` built on
  dev. (`GET /live/v1/favorites/matches` was built the same day and
  removed again: the day's own list was enough then.)
- 2026-12-03: squad players have `birthCountry` and `birthFlag` (added
  fields).
- 2026-12-03: `GET /live/v1/teams/{id}` and its `/matches`, `/squad` and
  `/players` built on dev.

- 2026-11-30: `GET /live/v1/competitions/{key}/matches` and
  `GET /live/v1/competitions/{key}/players` built on dev.
- 2026-11-30: `hasStandings` is now set for competitions we do not feature,
  and their tables can be asked for; new zones `continental*`,
  `championship_round`, `relegation_round`, and `name` on zones.
- 2026-11-30: standings rows gained `zone`, answers gained `zones`; without
  `season` the provider's current season is used.
- 2026-11-30: standings rows gained `home` and `away`.
- 2026-11-29: `GET /live/v1/competitions/{key}/standings` built on dev;
  match details gained `season`.
- 2026-11-29: line-up players and missing players gained `photo`, line-ups
  `coachPhoto`.
- 2026-11-29: match details gained `missing`, the players who miss the
  match (injured, suspended, ...).
- 2026-11-29: match details gained `table`, the two teams' rows of their
  competition's table.
- 2026-11-26: `GET /live/v1/matches/{id}` (match details) built on dev.
  Events gained the optional fields `playerId`, `assist`, `playerOff` and
  `playerOffId` (details only; lists keep their six fields).
- 2026-11-26: today's list also holds matches still running from before
  midnight.

- 2026-11-25: first draft.
- 2026-11-25: the day view is the opening screen and lists every competition
  of the day, ours first.
- 2026-11-25: `competitions`, `matches` (day view) and `matches/live` built on
  dev. Shapes above are taken from real answers. Added `range`, `live`,
  `featured`, the `period` values `half_time` and `extra_time_break`, the
  `decidedBy` value `awarded`, and the error `out_of_range`.
