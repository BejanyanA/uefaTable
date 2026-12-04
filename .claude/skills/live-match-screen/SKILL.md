---
name: live-match-screen
description: How the Live match details screen of uefaresults.com works and what the owner decided about it - the sheet that rises when a match row is tapped and its chevron close, the Info / Summary / Table / Lineups / Statistics tabs and their ?tab= address, tab swipes, the small score bar, the Lineups pitch (photos, names, signs, goalkeepers, lines, edge to edge), substitutions and injuries, the Table tab (All / Home / Away / Form, pinned header, sideways numbers, PTS band, zone lines and legend), the Standings and Matches tabs (competition lists in the visitor's own order, each competition in the same sheet), a team's page opened by tapping a team (?team=, Overview / Matches / Table / Squad / Player stats), and the favorite stars, the Favorites block on top of the Live list and the Favorites screen from the Live menu. Use this whenever you change or review public/js/live/views/matchView.js, table.js, sheet.js, standingsView.js, teamView.js, teamTabs.js, favoritesView.js, live-match.css, live-standings.css, live-team.css, the match routing in liveData.js, or anything a visitor sees after tapping a match, and when the owner mentions the match screen, standings, league order, zone lines (Champions League / Europa League / relegation places), the pitch, line-ups, player photos or names, the match table, tabs, swiping, the sheet or closing a match. Read it before touching that code: many details there are deliberate fixes.
---

# The Live match screen

`public/js/live/views/matchView.js` draws it, `public/css/components/live-match.css`
styles it, `public/js/modules/liveData.js` opens and closes it and keeps the
address. Two parts are shared with the Standings tab (section 6):
`table.js` (`drawStandingsBlock`: the switch, the table, zone lines and the
legend) and `sheet.js` (`leaveSheet` / `removeSheet`: the slide-down close).
Change them once, check both screens. Every rule below was asked for by the owner (dates in the code
comments) or fixes a bug found on an iPhone. Keep them unless the owner asks
otherwise, and add new decisions here in the same change.

Also read `ios-mobile-style` (phones look like iOS), `corner-radius` and
`live-section-quality`. Data shapes are in `docs/live-api.md` and the
`live-architecture` skill.

## 1. Opening and closing (the sheet)

- **Tapping a row opens the match like an iOS sheet:** it rises from the
  bottom (`lvd-in`, 0.38s). While it is open, `body.live-match-open` hides
  the Live / Standings / Matches bar and the Back button. A round chevron
  (`.lvd-close`, round on purpose, the same grey glass,
  blur and fine light rim as the Back and menu buttons in the Live bar) sits
  before the tabs and closes it.
- **Pulling it down closes it** like the chevron (`watchPullDown` in
  sheet.js, also on a competition's sheet): only from the top of the page,
  a quarter of the screen or a quick flick, else it springs back.
- **The address carries the match:** `?match=<id>` (and `?date=` for another
  day). Opening from the list pushes one history entry (`fromList`), so the
  browser's Back closes it. Opened from a link, closing replaces the address
  with the day.
- **Closing with the chevron** (`leave()` in matchView.js, `closeMatch()` in
  liveData.js) puts the list back at once, at its old scroll position. The
  sheet is pinned to the screen exactly as it looks (fixed, as tall as what
  shows, scrolled inside, tab row frozen with a transform, `--lv-sticky-top`
  frozen), slides down 0.26s with `pointer-events: none`, and is removed
  after. The list takes taps during the slide.
- **A row tapped before the browser's Back lands waits for it**
  (`backPending` / `finishBack`), or the late Back would undo the new match.
  Never call `history.back()` from a new path without that guard.
- **The Back button ignores taps for 0.45s after a close** (`closedAt`). It
  appears where the chevron was, so the second tap of a double tap would
  otherwise leave Live.
- **A pitfall:** `animationend` bubbles from children; only trust it when
  `e.target === root`.

- **Side edges on phones:** the Back and menu buttons in the Live bar line
  up with the content's edges below them, not the other way round (owner,
  2026-11-30: the content keeps its place). The bar's side padding
  (`.liveHeaderTabs`, end of live-data.css) equals `.liveWidgetCard`'s
  margin + padding: 13px up to 420px, 15px up to 768px. Change both together.

## 2. Tabs and the address

- Tabs, in order: Info, Summary (shown first), Table, Lineups, Statistics
  (Table after Summary: owner, 2026-12-03).
- **When the tabs do not fit** (phones), the row scrolls sideways and fades
  out at an end where more tabs are hidden (owner, 2026-11-30): no word looks
  cut off at the track's edge. The grey track is a wrapper
  (`.lvd-seg-track`); only the row inside has the mask, so the track itself
  never fades. `fadeRowEnds` (dom.js) sets `is-cut-start` / `is-cut-end`;
  `showInRow` keeps the open tab clear of the fade. The Table's All / Home /
  Away / Form switch uses the same track, fade and scroll.
- **The open tab is in the address:** `?tab=info|lineups|statistics|table`,
  none for Summary (`TABS[].address`). It is changed with `replaceState`, so
  switching tabs adds no history entry and Back still closes the match in one
  step. A refresh or a shared link opens the same tab; an unknown word falls
  back to Summary. The Table's All / Home / Away / Form choice is not in the
  address (owner, 2026-11-30).
- **Swiping sideways on the content changes tab.** It counts as a swipe if
  it is clearly sideways (at least 1.2 times more across than down) and
  either a flick (20px or more at 0.2px/ms or faster) or a move of 30px
  within a second. iOS may cancel a fast flick, so `touchcancel` is judged by
  the last `touchmove` position. Swipes from the screen's edges (24px) are
  left to Safari; the tab row is excluded. On a table's numbers a swipe
  first moves the numbers; only a swipe they can no longer follow (they
  already show their last column, or their first, in that direction)
  changes tab (`lvdStrip` set by `sideScroll` in table.js, read by
  `watchSwipes`, owner 2026-11-30). A table that fits changes tab at once.
- **A sideways swipe never moves the page up or down** (owner, 2026-12-04):
  after 6px the gesture is sideways or up and down until the finger lifts
  (`LOCK_PX` in `watchSwipes`); sideways, its `touchmove`s are cancelled
  (the listener is not passive), and one that began up or down is never a
  swipe. The tab rows (`.lvd-seg`) and the screen's edges are left out as
  before. Checked on the iPhone simulator: a diagonal swipe leaves the page
  still, a drag up still scrolls.
- **The small score bar** (`.lvd-mini`, teams, score, time) hangs under the
  tabs. It always shows on Statistics. On Summary it shows once the big score
  card has scrolled under the tabs, on Lineups once the pitch has. It does
  not show on Table or Info.

## 3. Lineups

### The pitch (phones: standing up; wide screens: lying down)

- **Edge to edge on phones** (768px and less): the pitch and the team rows
  above and below it (`.lvd-lineup`) are `100vw` wide with
  `margin-inline: calc(50% - 50vw)` and square corners. The page hides
  sideways overflow, so this is safe. The crest, name and formation keep a
  1rem side space. Wide screens keep the rounded card.
- **No outer lines:** no goal lines and no side lines. The halfway line runs
  right across, the penalty and goal areas open onto the edge. Lines are
  `rgba(255,255,255,.2)`.
- **Rows:** the goalkeeper at 5%, the other lines spread from 14% to 44% of
  the half. The home goalkeeper sits 1.5% higher (`.lvd-player--home.is-keeper`,
  photo at the top edge). The away team is lifted 2%, but the away
  goalkeeper is pinned to the bottom (`bottom: 1px`): its name ends where the
  grass ends. The lying pitch on wide screens resets both.
- **Photos:** 32px round photos without a ring (36px on the lying pitch). The
  pitch photos load `eager` with `fetchPriority = "high"`, and the 22
  starters' photos are fetched in the background as soon as the match has its
  line-ups (`warmPitchPhotos`, on idle), so Lineups opens with them cached.
  Bench, injured and coach photos stay `lazy`. Photos come from the
  provider's CDN (150x150 PNG, about 23 KB).
- **Signs on the photo's corners, no circles:** goals top right, cards top
  left, substitution arrows bottom right, bold with a dark edge
  (`.lvd-mark-edge`).
- **Names:** under the photo, 10px, `letter-spacing: -0.02em` (Apple's font
  spreads small letters), the shirt number first at 0.9em in grey. A crowded
  row drops to 9px (`.is-tight`) before any dots.

### Fitting the names (`fitPitchNames`)

Each name gets its own share of its row: from halfway to its left neighbour
to halfway to its right one, or further when the neighbour's own name is
short and leaves room. Players count as neighbours when their photos are
within 16px in height. The grass edge (minus 3px) is the outer limit. A name
that does not fit takes shorter forms, never a longer one ("Teun
Koopmeiners" may become "Koopmeiners", but "Koopmeiners" must never become
"T. Koopmeiners"). Then it drops to the tight size, then it is cut with dots.
A name that sticks out of its share is moved inward. It runs again on
resize, starting from the full name (`data-full`).

**Pitfall:** the general `fitNames` (for `[data-short]` elements elsewhere)
must skip `.lvd-player-name`. It once replaced a whole pitch label, shirt
number included, with its longer form.

### Below the pitch

- **Substitutions:** minute, player in (green arrow), player out (red arrow);
  long names end with dots.
- **Substitutes:** 24px photo with its corner signs, the name over "number
  position" (no dot between, no minutes). No team headings or crests.
- **Injuries and suspensions** below Substitutes: 24px photos with the sign
  at the bottom right (a card, or a cross with a white line). No team
  headings.

## 4. Table tab

- **No score bar on this tab.** The header row is pinned right under the tabs
  (`top: calc(var(--lv-sticky-top) + var(--lv-bar-h))`).
- **All / Home / Away / Form** switch above the table (iOS segmented control,
  `.lvd-views`). Home and away tables are counted on the page from each row's
  `home` / `away` games (3 points a win, 1 a draw), ordered by points, goal
  difference, goals scored, then the full table's order. Form ranks by the
  points of the last five results (ties: wins, then the full table's
  order) and shows only the five marks. A choice the data does not allow (an
  older stored table without home/away) is left out.
- **Columns:** "#" over the places and "Team" over the names (a crest-wide
  space between them), then P, GD, PTS, then W, D, L, GF, GA. No Form column
  in All / Home / Away. One-digit places sit in the middle of a 2-digit
  column. No line after the team column.
- **PTS:** a faint band (`--lvd-pts-bg`, 4% white) from the header down, a
  white header word, bold numbers. The same band is on Summary's small table.
- **The match's two teams:** rows in `#3a3a3c`, clearly lighter than the
  others.
- **Sideways scrolling:** the place, the zone line and the crest stay
  pinned; the team name and the numbers move as one strip with their header
  strip ("Team" first), owner 2026-11-30: the logos are never hidden, the
  names go with the numbers (`sideScroll`, JS, transform on both strips, no
  edge bounce, momentum glide). Each row's name cell grows to the strip's
  width so the numbers stay in columns; a ResizeObserver keeps the header
  strip exactly as wide as the rows' strip. Never go back to two native scrollers synced
  by scroll events (it lagged and drifted) or one two-axis scroller (it
  scrolled diagonally).
- **Zone lines:** a row whose `zone` is set gets a 3px coloured line inside
  its left edge (`.lvd-st-team-row.has-zone`, colour from `ZONE_COLORS` in
  table.js) and the "All" view ends with a legend of the zones used (texts
  `live_zone_*`, else the provider's label). Home / Away / Form show no lines
  or legend: the places there are not the real ones.
- The full table comes from `GET /live/v1/competitions/{key}/standings`,
  asked for when the tab first opens and again after 30 minutes.

## 5. Other tabs

- **Summary:** the score card, the events, and the two teams' places in the
  table (small table with "#" and "Team", PTS band).
- **Statistics:** no crests on the card; iOS look on Apple devices, Material
  on Android (`deviceLook()`).

## 6. Standings and Matches tabs (`standingsView.js`, `live-standings.css`)

- **One view for both tabs** (owner, 2026-12-01: "the same tab behavior as
  for Standings and the same selectable and sorting functionality"): `MODES`
  in standingsView.js. Standings lists the competitions with a table and
  opens on Table; Matches lists all of them (cups too) and opens on Matches
  (`matches?league=<key>`). Each tab keeps its own order
  (`lv-standings-order`, `lv-matches-order`). The tab a sheet opens on has
  no `tab=` in the address; the others do. A competition without a table
  has no Table tab (nor Team stats). liveData.js: `COMPETITION_TABS`,
  `competitionsRoute()`. The CSS for `[data-live-tab="standings"]` has a
  `[data-live-tab="matches"]` twin everywhere; keep them together.

- **A list of our competitions**, iOS grouped list: logo, name, country (or
  "International"), chevron. Default order (owner, 2026-11-30): Champions
  League, La Liga, Ligue 1, Premier League, then Serie A, Bundesliga,
  Eredivisie, Europa League, World Cup, EURO, Confederations Cup, Nations
  League (`FIRST`). A competition added to the API later goes to the end.
- **The visitor's own order:** Sort / Save in the list header (owner, 2026-11-30: not Edit / Done), a handle on
  each row (pointer drag, `touch-action: none` on the handle only; arrow keys
  for the keyboard), "Reset order" under the list while editing. Saved in
  `localStorage` `lv-standings-order` on that device only (no account sync
  yet).
- **Sort, Save and a star never load the logos again** (owner,
  2026-12-03): the list is drawn anew, but each competition's logo element
  is kept (`self.logos`, `listLogo`) and moved into the new row.
- **A tap opens the table in the same sheet as a match** (`lvs-sheet`, round
  chevron, logo, name and season: "2026/27", or the year for World Cup /
  EURO / Nations League). The address is `standings?league=<key>`;
  opening from the list pushes history, so Back closes it and the list keeps
  its scroll place (`leagueListY`).
- **From the Live list too** (owner, 2026-11-30): in the day's matches, a
  competition that has a table (`hasStandings`) shows its logo and name as a
  link (`.lv-group-open`) that opens the same sheet over the list
  (`showLeagueSheet` in standingsView.js, address `livescores?league=<key>`, with
  `date=` for another day). The right part of that heading (count and
  chevron) still opens and closes the group. Back, Escape and the chevron
  return to the list where it was left (`dayLeague`, `closeDayLeague` in
  liveData.js, the same `backPending` guard as matches). Every competition
  the provider keeps a table for has `hasStandings: true` (the server notes
  them from the day lists, `tables-known`); those without stay one button.
  Their sheet shows no season line: "2026" may mean 2026/27 or the year 2026.
- **Zones of other continents:** `continental` / `continental_2` (+
  `_qualifying`) for another confederation's first and second club cup,
  coloured like the Champions League and the Europa League, the legend using
  the cup's `name`; `championship_round` / `relegation_round` for a split
  league. A provider description read differently means raising
  `ZONES_VERSION` (map.js) and the number in `loadStandings` (service.js).
- **An opened competition has tabs** (owner, 2026-11-30): Overview, Matches,
  Table (opens first), Player stats, Team stats. The tab row (`.lvc-tabs`)
  is pinned under the sheet's header, has no track, and underlines the
  selected tab in the Live list's blue (owner, 2026-11-30); the frosted top
  band grows 2.75rem behind it (live-data.css), the table's pinned header sits
  under it, and `leaveSheet` freezes it like the header. It scrolls and fades
  at its ends when the words do not fit. Pulled down from the top of the
  page it closes like the chevron (`watchPullDown` in sheet.js: a quarter of
  the screen or a quick flick, else it springs back; the slide-down starts
  where the finger let go, `--lvd-drag`). Swipeable
  (`watchSwipes` in sheet.js), the open one in `?tab=` (none for Table).
  Overview and Matches show once `GET .../matches` answers; Player stats only
  when `GET .../players` has rankings; Team stats are worked out on the page
  from the table and the matches (most goals, fewest conceded, wins, clean
  sheets, fewest games without scoring). All three parts are fetched when the
  sheet opens and kept in shared maps (`tables`, `seasons`, `leaders`); a part
  arriving redraws only the tab that shows it (`USES`). Matches: one round at
  a time with a stepper, the API's `currentRound` first, a day heading per
  day, rows from `matchRow.js` (shared with the Live list). A match tapped
  there opens on the Live tab; Back comes back to the competition. Round
  names go through `roundName` (format.js): "Regular Season - 14" -> "Matchday
  14". Tab contents are drawn in `competitionTabs.js`.
- **Zones are worked out on the server** (`standingZone` in the provider's
  map.js) from the provider's descriptions: each competition's own words
  (`1/8` → round of 16, `Play Offs: 1/16` → knockout play-offs, "Promotion -
  Euro (1/8)", third-placed teams). A vague "Qualifying" or "Play-offs" takes
  the competition of the zone above it. Changing the mapping means raising
  `ZONES_VERSION`, or stored tables keep the old zones up to 30 minutes.
  Checked per league 2026-11-30: La Liga, Premier League, Serie A, Bundesliga,
  Ligue 1, Eredivisie, Champions League and Europa League phases, World Cup
  and EURO groups. Confederations Cup has no table at the provider.
- **Season:** without `?season=` the server asks the provider's current
  season once a day per competition, so a finished World Cup still shows its
  groups instead of an empty next season.

## 7. A team's page (`teamView.js`, `teamTabs.js`, `live-team.css`)

- **Tapping a team opens its page** (owner, 2026-12-03): a match's crests
  and names, the Summary table, the match's Table tab, a competition's
  Table, Overview and Team stats rows, and team tables on a team's page, on
  every Live tab. `tapTeam` (dom.js) makes a node tappable; a press that
  moved more than 8px (a table dragged sideways, a scroll) is not a tap.
- **The same sheet as a competition's** (`lvs-sheet lvt`): chevron, crest,
  name and country, a pinned tab row: Overview, Matches, Table, Squad,
  Player stats. It lies over what was open, which stays in the page, hidden
  (`.lv-has-team`), and shows again where it was left.
- **The address:** `?team=t_541` (and `?teamtab=matches|table|squad|players`,
  none for Overview) added to the current address, so a refresh or a shared
  link opens it over the same screen. Opening pushes one history entry;
  Back, the chevron and Escape take it away (`openTeam`, `closeTeam` in
  liveData.js, the same `backPending` guard). A team opened on a team's
  page remembers the one before (`previous`). A match tapped on a team's
  page opens on the Live tab; Back brings the team back where it was
  (`behindTeam`).
- **Squad:** coach, then players by position: shirt number, photo, name,
  the country of birth under it with its flag (owner, 2026-12-03; from the
  season's player numbers, else the player's profile, once; none when the
  provider does not know it, owner: leave it empty), age. Flags are
  round, 16px, like the player photos (`.lvt-flag`, owner). A shirt number shows
  once: the provider lists young players with their own team's numbers, so a
  repeated number stays with the player who played more (`oneNumberEach`).
- **The crest in the header is 34px**, bigger than a competition's 24px
  logo (owner, 2026-12-03).
- **Table tab:** every table the team is in (its league first), its row
  lighter. **Player stats:** the competition's rankings, without the team
  name under each player.
- **A mouse drag on a table captures the pointer only once it moves**
  (`sideScroll` in table.js): captured at once, the click of a plain press
  went to the table and the row's team never opened.

## 8. Favorites (owner, 2026-12-03)

- **A star on every match row** (`buildRow` adds it, `views/star.js`), at
  the row's right end over the row's link: phones keep 2.75rem for it on the
  right, the wide one-line rows put it in their empty last column. Filled
  iOS yellow (#ffd60a) when a favorite, a faint outline otherwise.
- **A star in the bar** of a match's (after the tabs), a team's and a
  competition's sheet (on the right, the chevron's round glass button,
  `.lvd-star`); the title stays centred.
- The rules (a favorite team's matches are favorites; unstarring one match
  leaves the rest) live in `favorites.js` and on the server
  (`routes_endpoints/live/favorites.js`); a view never decides them.
- **Signed out and signed in are two lists** (owner, 2026-12-04):
  `live_favorites_v1` is the device's own (starred signed out),
  `live_favorites_account_v1` the signed-in account's copy. The device's
  list joins an account at sign-in (`joined` lists the accounts, emptied
  when it changes) and shows again after signing out; signing out deletes
  the account's copy. A star always goes to the list of whoever is signed
  in at that moment (`current()`).
- **The Favorites block** on top of the day's list (`dayView.js`,
  `favoritesShown`), owner 2026-12-03: the favorite matches of the day
  picked in the day bar and of no other day, taken from that day's own list
  (in play first, then by kick-off); no request of its own, so a star shows
  or goes at once. In play only under Live. When the block grows or shrinks
  while the visitor is scrolled into the list, the list is moved back so
  nothing shifts under the finger (`anchorOf` / `keepAnchor`; the site
  scrolls on the body).
- **A star tapped never draws the list again** (owner, 2026-12-03: the
  crests were loading again). A rebuild of the day's list reuses every
  section whose matches did not change and every row already in the
  Favorites block (`self.built`, `drawFavorites(..., reuse)`), and changes
  the list in place (`placeInOrder`): only a new row is drawn. Keep it so
  when touching the day list's drawing.
- Starred competitions first: in the day's list under Favorites, and in the
  Standings and Matches lists with a 22px star (`ordered` in
  standingsView.js). While sorting, a starred competition has its star
  where the others have the handle and cannot be moved (owner,
  2026-12-03): `.is-fixed` rows, dimmed like a disabled iOS cell (logo
  and words at 40%, the star bright, `aria-disabled`), the drag stops
  below them and the arrow keys do not pass them.
- **The Favorites screen** (owner, 2026-12-03), from the Live menu (its
  star filled yellow): `favoritesView.js`, the same sheet as a team's page,
  over whatever Live tab is open, with the tabs Teams, Competitions and
  Matches in that order (`?favorites=teams|competitions|matches`, Back
  takes it away; liveData.js `openFavoritesFromMenu`,
  `showFavoritesView`). Each team or competition row has its star: tapped,
  the row goes at once. A team opens its page over the screen; a
  competition opens as the tab under it opens one, a match on the Live tab;
  Back or the chevron comes back to the screen where it was left
  (`behindFavorites`). Matches: `GET /live/v1/favorites/matches`: only
  favorite teams' matches and starred matches, never other teams' (owner,
  2026-12-04: a starred competition brings none); each favorite team its
  match in play, else its next one, in each competition it plays in;
  starred ones within 7 days. Asked again when
  the favorites change and when the API says. Rows and crests are kept
  between redraws (`keep` in `matchList`, teamTabs.js).

## 9. Pitfalls already met

- Every button and link in `.lv` has `touch-action: manipulation`. Without
  it two quick taps (Sort then Save, a tab then another) zoom the page in
  Safari.

- A label clipped with `overflow: hidden` for its dots needs a line height
  above 1, or Armenian letters lose the part below the line.
- Inside a loop that names its own `parts`, do not reuse that name for the
  view's parts (it broke a redraw once).
- The simulator sometimes stops taking input; reattach it before judging a
  tap that "did nothing".
- `history.replaceState` leaves the router's `prevPath` behind; the next
  render calls `onEnter` again, so `showMatch` must return early for the
  match already open.

## Before saying a match-screen change is done

1. On the dev site at phone width (402px) and on the iPhone simulator, in
   English and Armenian.
2. Open a match from a scrolled list, switch tabs, close with the chevron,
   tap another row at once: it opens, and the list keeps its place.
3. Reload on each tab: the same tab opens.
4. On Lineups: no two names overlap (measure the label rects), every name has
   its number, both goalkeepers' names are inside the grass.
5. On Table: header and numbers move together, nothing scrolls the page
   sideways.
6. On Standings: reorder, reload (the order stays), Reset order, open a
   league and a group competition, check the lines against the league's
   real rules, close with the chevron and with Back.
7. Then the `no-regressions` checks, including `npm test` and `npm run check`.
