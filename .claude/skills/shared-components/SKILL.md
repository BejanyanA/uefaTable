---
name: shared-components
description: The owner's rule for uefaresults.com - anything used in more than one place is one shared component or helper, never a copy. Use this whenever you add or change a piece of UI or logic that already exists somewhere else in the project, or that a second place is about to need (a match card, a table, a sheet, tabs or a segmented switch, an error or loading box, swipes, texts, dates, country names, a server helper), whenever you are tempted to copy a function or a block of CSS from one file to another, and whenever the owner says "use the same", "like the other one", "shared", "reuse", "one component" or asks whether something is shared. Read it before writing any new helper or view code, and check its inventory first: the piece you need may already exist.
---

# One shared component, never a copy

The owner's rule (2026-11-30): when something is used in two or more
places, there is exactly one implementation, and every place uses it. A fix
or a change of look is then made once and shows everywhere.

Copies drift. Seen in this project: the loading rows were copied into three
views and one copy lost its screen-reader label; the text helper `t()` was
pasted into seven files; the segmented switch was built twice, nearly
identical.

## Before writing code

1. Look in the inventory below for the piece. Then search the code for it:
   a class name it would use (`grep -rn "lvd-seg-track" public/`), a text
   key, or a function that does the same job.
2. Found it: use it. If it needs to behave a little differently here, give
   it an option (a parameter with today's behaviour as the default), do not
   fork it.
3. Not found, but another place already does something like it: move that
   code into the shared module, make both places call it, in the same
   change. Do not leave the old copy behind.
4. Not found anywhere: write it where the next user will look (see "Where
   shared things live").

## Making a shared piece

- **One job, a plain name, options for the differences.** `message(text,
  actionLabel, onAction, { className, picture })` covers the day list's
  empty pitch and the sheets' error boxes; `skeletonRows(count, label, {
  className, head })` covers every loading placeholder.
- **Today's behaviour stays the default**, so existing callers need no
  change in look.
- **It does not reach into one view's state.** It takes what it needs as
  arguments and gives back DOM nodes or values; callbacks for what happens
  next (`onOpen`, `onPick`, `onClose`).
- **Styles belong to it.** Its classes are styled once (see the CSS list);
  a place that needs a variant adds a modifier class, not a second rule set.
- **Comment why it is shared** and who uses it, in a line at the top.
- **Update every caller in the same commit**, and say in the commit message
  what was merged.

## Inventory (Live, web: public/js/live)

| Need | Use | In |
| --- | --- | --- |
| A text in the visitor's language, "is there a text", a country name (ours in langMap, else by region code: our Armenian names, the browser's French and English) | `t(key, vars)`, `has(key)`, `countryName(name)`; `regionCode`, `ownRegionName` | `texts.js`, `public/js/shared/countries.js` (also used by the API for flags) |
| Dates, times, round names ("Matchday 14"), short dates ("2 Dec"), statuses, scores | `dateParts`, `localDate`, `kickoffTime`, `shortDate`, `roundName`, `matchStatus`, `scoreText`, ... | `format.js` |
| Elements, crests and logos, icons, the ball | `el`, `logo`, `icon`, `ball` | `views/dom.js` |
| A list of facts with a small picture each (a match's Info, a team's About) | `infoList(rows)`, `INFO_PICTURES` | `views/dom.js` |
| A team on screen that opens its page when tapped (match header, table rows, rankings) | `tapTeam(node, team, onOpen, { focusable })` | `views/dom.js` |
| An error, empty or info box | `message(text, actionLabel, onAction, { className, picture })` | `views/dom.js` |
| Loading rows | `skeletonRows(count, label, { className, head })` | `views/dom.js` |
| An iOS segmented switch (All / Home / Away / Form, Goals / Assists ...) | `segmented(options, current, onPick, { label })` | `views/dom.js` |
| A row that scrolls sideways: fade its ends, keep the chosen item in view | `fadeRowEnds(row)`, `showInRow(row, button)` | `views/dom.js` |
| A match card in any list (day list, competition rounds, overview) | `buildRow(match, { href, onOpen, timeZone, showDate })`, `updateRow` | `views/matchRow.js` |
| A whole standings table with zone lines and legend | `drawStandingsBlock({ data, highlight, view, onView, onOpenTeam })`, `ZONE_COLORS` | `views/table.js` |
| The last five results as W / D / L marks (Form table, a team's page) | `formMarks(form, className)` | `views/table.js` |
| A ranking row of a team, a section title with "See all" | `teamLine(rank, team, value, { onOpenTeam, mine })`, `sectionHead(text, onAll)` | `views/competitionTabs.js` |
| A team's page (the sheet) and its tabs' content | `showTeam`, `hideTeam`, `isTeamOpen`; `drawTeamOverview`, `drawTeamMatches`, `drawTeamSquad` | `views/teamView.js`, `views/teamTabs.js` |
| Matches with their dates under their competitions' names (a team's page, the Favorites screen); `keep` reuses rows between redraws | `matchList(matches, competitions, { timeZone, matchLink, onOpenMatch, keep })` | `views/teamTabs.js` |
| A sheet that rises, closes with the chevron or a pull down, swipes between tabs | `enterSheet`, `leaveSheet`, `removeSheet`, `watchPullDown`, `watchSwipes` | `views/sheet.js` |
| A competition's tabs content (overview, rounds, players, team stats) | `drawOverviewTab`, `drawMatchesTab`, `drawPlayersTab`, `drawTeamsTab` | `views/competitionTabs.js` |
| The favorite star (a match row, a sheet's bar) and the small star mark; every star repaints itself on a change | `starButton({ isOn, toggle, className })`, `favoriteMark(className)`, `repaintStar` | `views/star.js` |
| The visitor's favorites (device and account), the match rule, the Live list's query | `isMatchFavorite`, `isTeamFavorite`, `isCompetitionFavorite`, `toggleMatch` / `toggleTeam` / `toggleCompetition`, `favoritesQuery`, `onFavoritesChange`, `syncFavorites` | `favorites.js` |
| Calls to our Live API | `fetch...` functions | `api.js` |
| The competitions we feature (keys, names, order, which have a table, search names in each language) - used by the Live API and the site's server worker | `COMPETITIONS` | `public/js/shared/competitions.js` |
| A Live page's head for search engines (title, description, heading, canonical, language links, structured data) for the Live screens and each competition's table and fixtures page | `livePageHead`, `liveScreenHead`, `liveCompetitionHead`, `liveScreenJsonLd`, `allLivePages` | `public/js/shared/liveSeo.js` |

Shared CSS classes (style them once, there): `.lv-match` and its parts
(live-day.css), `.lv-star` / `.lvd-star` / `.lv-fav-mark` (live-favorites.css), `.lvd-seg-track` / `.lvd-seg` / `.lvd-seg-button`,
`.lvd-card`, `.lvd-section-title`, `.lvd-st-*` table parts, `.lvd-close`
(live-match.css), `.lvc-*` ranking rows (live-standings.css), `.lv-message`,
`.lv-skel-row`, `.lv-team-tap` and the team page's `.lvt-*` (live-team.css).

Server (routes_endpoints/live): `stored()` for every copy kept in the
database (freshness, one fetch at a time, background refresh),
`competitionSeason()` for "may this competition be asked for, and which
season", `cache.merge()` for records two requests may write at once. The
provider adapter is the only place that knows the provider
(`live-architecture` skill).

Outside Live: `public/js/utils/` (helper.js, toast.js, validators.js,
storageKeys.js), `public/js/shared/` (langMap.js, appRoutes.js),
`public/js/modules/components/` for the custom-league views.

## Where shared things live

- Used by Live views only: `public/js/live/views/` for anything that makes
  DOM, `public/js/live/` for anything that does not (texts, formats, data).
- Used by Live and the rest of the site: `public/js/shared/` or
  `public/js/utils/`.
- Pure logic a mobile app will need too (formats, rules like "which round is
  current"): on the server or in a DOM-free module, never inside a view
  (`live-architecture`).

## Finding copies

Run these before saying a change is done. Each should list nothing: the
shared versions are `export function ...` and do not match, so any hit is a
local copy.

```bash
grep -rln "^const t = " public/js/live
grep -rln "^function message(" public/js/live
grep -rln "^function skeletonRows(\|^function skeleton(" public/js/live
grep -rln "^function segmented(" public/js/live
grep -rln "^const country = " public/js/live
```

Two functions with the same body, or two CSS rule sets with the same
properties for the same look, are a copy: merge them.

## Before saying it is done

1. Every place that shows the piece still looks and behaves as before (open
   each one; the inventory says where they are).
2. The searches above find no new copy.
3. `npm run preloads` (after any change in `public/js`), `npm test`,
   `npm run check -- --local`.
4. Add a new shared piece to the inventory above in the same change.
