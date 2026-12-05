# Live rebuild: plan and progress

One place to see what is done and what is left for the new Live section:
our own API and our own screens instead of the API-Sports widgets, built so a
mobile app can reuse it and the data provider can be changed later.

**How to read it:** `[x]` done, `[ ]` not done. "Owner" means only you can do
or approve it. Every step is first done on dev
(https://dev.uefatable.pages.dev); production steps are listed separately and
each needs your yes.

**Last updated:** 2026-12-05

## Where we are

| Stage | What | State |
| --- | --- | --- |
| 0 | Preparation | Done |
| 1 | Day view: the opening screen (current day, switch days, live and finished matches) | Released 2026-12-01 |
| 2 | Standings tab | Released 2026-12-01 |
| 3 | Matches tab (fixtures and results per league) | Released 2026-12-01 |
| 4 | Match details (goals, cards, line-ups) | Released 2026-12-01 |
| 5 | Remove the widgets, new key | Done 2026-12-01 |
| 6 | Follows and in-site alerts | Not started, optional |
| 7 | Phone and browser push | Not started, optional |
| 8 | Mobile app | Later |

Stages 1-5 went live together on 2026-12-01; the API-Sports widgets are gone
from the site. The same day the Live pages were opened to Google and their
addresses settled (see "Live in Google" below).

## Stage 0: preparation (done)

- [x] Dev environment: dev site, dev API (`uefa-app-dev`), dev database
      (`core-db-dev`) with a copy of production data
- [x] Site picks its API by address; analytics only on production
- [x] Seven missing database indexes, on dev and production
- [x] `npm run check`: automatic "is anything broken" test, passes on dev and
      production
- [x] Skill `live-section-quality`: usability, performance, design,
      reachability
- [x] Skill `no-regressions`: how not to break existing parts
- [x] Skill `live-architecture`: build once for web and mobile, replaceable
      provider
- [x] API-Sports plan read: Pro, 7,500 requests a day, 300 a minute
- [x] Request budget written: about half the daily limit at its ceiling
- [x] Draft API contract: `docs/live-api.md`
- [x] Notifications checked: the provider sends none; the live call includes
      goals, so we can make our own

## Decisions already made

- Routes: `livescores`, `standings`, `matches` (renamed 2026-12-01 from
  `live`, `live-standings`, `live-matches`, which redirect permanently).
- League order stays: Champions League first, World Cup right before EURO.
- Every text in each language: English, French, Armenian, Russian (Russian
  from 2026-12-05).
- No bundler, no framework, no new libraries.
- No server-rendered, indexable standings or fixtures pages.
- **Opening Live shows the current day** (the viewer's own day), with a
  switch to the days before and after. The selected day lists its matches in
  play and its finished ones; matches of that day not started yet are listed
  too, with their kick-off time. (2026-11-25)
- **The day view lists every competition of the day, ours first:** the
  competitions from our menus on top in the usual order, then all the others
  grouped by country. (2026-11-25)
- **The three tabs are always at the top of the screen while Live is open,**
  and are not shown separately in the page. Wide screens: inside the site
  header, centred over the content below, with the Back button floating at
  the left and staying there while scrolling. Narrow screens (768 px and
  less): a bar right under the header that starts with a Back arrow (no
  word); the tabs are only as wide as their words; no line under the bar.
  (2026-11-25)
- **The site header is frosted (blurred) on every screen size,** on all
  pages. (2026-11-25)
- **The day view's list is 54rem wide at most** (was 46rem). (2026-11-25)
- **One row sits against the header (on phones against the tab bar) from the
  moment Live opens and stays there:** the Live toggle first, then the days.
  On desktop the Back button is on the same line, at its left. (2026-11-26)
- **Only a Live toggle, no All.** Live is pressed when the screen opens, so
  only the matches in play show (white button, red text); a day with nothing
  in play opens with all its matches. While Live is pressed, today's button
  in the day row reads "Live" with no date and the list shows every match in
  play, including ones that kicked off before midnight. Released, it reads
  "Today" with its date and lists all of today's matches. Pressing Live on
  another day goes to today; picking a day releases Live. (2026-11-26)
- **Days:** all fifteen (a week each way) in a strip that scrolls sideways;
  only today is named "Today", the others show their weekday. The selected
  day has light text and an underline, no outline; the others are a little
  grey. While another day is selected, "Today" and its date are light
  green. (2026-11-26)
- **Live has its own scroll position:** it always opens at its top, and the
  page you came from comes back where you left it. (2026-11-26)
- **"Updated ... ago" shows only when the API says the data is old**, not
  after a fixed number of minutes. (2026-11-26)
- **Each match is a block of its own, on desktop and phones,** in iOS's dark
  grouped cell colour (#1c1c1e) on a black page, like iPhone Settings, under
  its competition's name. (2026-11-26)
- **Phones match iOS exactly** (skill `ios-mobile-style`): system font, iOS
  colours, round glass Back button, compact Live pill, tabs centred over the
  content. (2026-11-26)
- **Live matches have a red bar at the left of their block** (and a faint
  red glow) instead of a blinking dot. **Each league heading opens and closes
  its matches** with a chevron at its end; closed, it shows live/total. The
  choice is remembered on the device. (2026-11-26)
- **Desktop: each match on one line**, `Home [crest]  2 - 0  [crest] Away`,
  score in the middle; narrow lists keep two lines. (2026-11-26)
- **Phones: a menu button at the right end of the tab bar** (its own column,
  so the tabs never move it), with Favorites (marked "Soon", to be built
  later) and Time zone. The time zone is the phone's own by default
  ("Automatic"); a chosen one is remembered on the device, and days and
  kick-off times follow it. Phone tabs get tighter on narrow screens: the
  selected tab keeps icon and word, the others show only the word (up to
  432px); below 368px every tab shows its word without an icon. The time zone sheet is frosted
  glass and closes with a swipe down or "Close". (2026-11-26)
- **Desktop: a "Settings" button at the right end of the day row** opens the
  same menu under it; the time zone list opens as a panel under Settings.
  The desktop list is larger: up to 68rem wide, 18px names, 24px scores.
  (2026-11-26)
- **Phone tabs keep their words at every width** (Armenian included); below
  368px the icons give way and the text shrinks slightly. (2026-11-26)
- **One corner radius for the whole site: 12px, like the tab bar** (skill
  `corner-radius`); match blocks use it. The Live pill on phones has 14px
  text and is 36px tall; the selected Live tab's icon is red. (2026-11-26)
- **Desktop: the content keeps its width** whether the page needs a
  scrollbar or not (room for it is kept while Live is open). (2026-11-26)
- **The Live block has no outline.** (2026-11-25)
- **Every screen fits any device and any phone**, from 320 px wide to a wide
  desktop, portrait and landscape. (2026-11-25)
- **Match details** (2026-11-26): a match opens in place of the day's list,
  with Summary / Line-ups / Statistics in the row under the header. The score
  card is first; line-ups are drawn on a pitch (standing up on phones, lying
  down on wide screens) with substitutes and coaches under it; statistics
  have a bar for each team, the side ahead brighter.
- **Match screen tabs** (2026-11-29): Info, Summary, Line-ups, Statistics, in
  that order; a match opens on Summary. The teams and the score show on
  Summary only, with "<Competition> table" under the events: the two
  teams' place, crest, P, GD and PTS. Info holds kick-off, stadium and
  referee. Statistics look
  like iOS on Apple devices and like Android (Material 3) on Android. The tab row keeps each tab's size and scrolls sideways when they
  do not fit; a swipe left or right on the content changes tab.
- The viewer's day is worked out on the server from their date and time zone;
  data is fetched once per calendar date for everyone.
- The server sends ready-to-show data; clients only draw.
- Only `routes_endpoints/live/providers/` knows the provider.

## Open questions

- [x] API-Sports' terms (read 2026-12-01 in the owner's Chrome,
      https://www.api-football.com/terms, last updated 21 May 2025):
  - Building websites and apps with the data is allowed; reselling the data
    itself to third parties is not. Our API serving our own site and our own
    app is fine; offering it to others would not be.
  - Storing or caching the data on our server: not mentioned (no limit).
  - Ads: not mentioned. A site with ads that shows the data is not reselling
    it. But they grant no licence to publish the data: any rights of leagues
    or federations (and for logos, of clubs) are the site's to clear, and
    they may cut access without refund after a complaint from a rights
    holder. Betting, TV, fantasy or mass-media use may need extra licences.
  - Attribution: not required.
  - Logos and photos: for identification only, free (not counted in the
    quota), third-party rights may apply.
  - One account per developer; no extra accounts to stretch the free plan.
    Per-minute limits must be respected (repeated abuse ends the account).
    Dashboard plans: the daily quota resets at 00:00 UTC, no overage, the
    key stops for the rest of the day when it is used up.
  - **Owner, before ads (optional):** for certainty, ask API-Sports by email
    (their terms invite it) whether a free site with ads is fine for them.
- [ ] **Owner:** which technology for the mobile app (Flutter, native, other)?
      Not needed to start; it only matters at stage 8.
- [x] Which matches the day view lists: every competition, ours first (see
      "Decisions").
- [x] Where the cached answers live: in the database (D1). Cloudflare's own
      cache is separate in every location, so it would not stop provider calls
      from growing with the audience.
- [ ] **Owner, later:** ask API-Sports support whether calls from Cloudflare
      Workers can be counted per key. They refuse a share of them today (see
      the request budget and "Match details speed" below).
- [x] How "today" is chosen for a visitor's time zone: on the server, from
      the viewer's date and time zone (see "Decisions").

## Stage 1: day view, the opening screen (released 2026-12-01)

Opening Live shows the current day; the visitor can move to the days before
and after. This stage also laid the groundwork every later stage reuses.

**API (dev)**
- [x] Provider key stored as a secret on the dev API
- [x] Our competition list: our keys, names, order; the provider's references
      in its own folder
- [x] Provider folder: fetch the matches of a date and the matches in play,
      turn them into our shape (states, scores, goals and cards)
- [x] Saved sample answers and tests for that mapping (`npm test`, 30 tests)
- [x] Cache per calendar date with "serve the old copy while refreshing"
      (stored in the database, table `live_cache`, dev only so far)
- [x] The viewer's day cut out on the server from date and time zone
- [x] Day range limited (a week back, a week ahead)
- [x] Request count read from the provider and the budget guard
- [x] `GET /live/v1/competitions`
- [x] `GET /live/v1/matches?date=&tz=` and `GET /live/v1/matches/live`
- [x] Bad dates and time zones are refused
- [x] `docs/live-api.md` updated with real example answers
- [x] Deployed to the dev API
- [x] Extra, found on the way: the provider refuses some calls coming from
      Cloudflare; the API retries and never keeps a visitor waiting for it

**Website (dev)**
- [x] New folder `public/js/live/`: `api.js`, `store.js`, `format.js`
- [x] Match row and competition group views; our competitions first, then
      the rest by country
- [x] A busy day stays light: 15 KB answer, off-screen groups not laid out
- [x] Day switcher: Today named, previous and next, days around it, a
      calendar button to jump further; the day is in the address
- [x] Refresh only while a match is in play and the screen is visible; score
      changes update in place with a short highlight
- [x] "Live" and "All" filter with the number of matches in play
- [x] Tabs always at the top (header on desktop, own bar on phones); one
      row with the Live toggle and the days, attached from the start; Live
      keeps its own scroll position
- [x] Styles in their own file, colours and sizes named once
- [x] All states: loading, data, no matches that day, old data, failure with
      Retry
- [x] Texts in three languages (`live_` keys), day names included
- [x] The first Live tab uses the new code; its widget code is deleted
- [x] The Live code loads only when Live is opened (home page unchanged)

**Checks**
- [x] Sizes checked in the browser: 320, 360, 375, 390 px, a phone in
      landscape (740 by 360) and 1440 px; no sideways page scroll
- [x] Sizes 430, 600, 768, 800, 1024, 1280, 1920 px and 200% zoom (as
      640 by 450): no sideways scroll, no cut tab or day words; at 768 and
      1024 px 5 and 2 very long club names end in "..." (2026-11-26)
- [x] English, French and Armenian looked at
- [x] No provider words outside the provider folder (`npm run check`)
- [x] `npm run check` passes; Standings and Matches tabs still work; leaving
      Live stops all refreshing; home banners still there
- [x] One request for the day (15 KB), then small score requests (about 2 KB
      compressed) every 15 s; rows are updated in place
- [x] Keyboard and screen reader basics: visible focus on every control,
      the day strip is one Tab stop with arrow keys and Home, the Live
      button says pressed or not, leagues say open or closed, goals are
      announced politely, the tab bar is named (2026-11-26)
- [x] Comparison with the widget version (390 px, browser cache warm, 20 s
      after opening): matches on screen after 0.79 s (widget 0.93 s); the
      browser no longer calls API-Sports with the key (widget: 2 calls in
      20 s per visitor; new: 2 calls to our own API, shared cache); the
      widget script is no longer downloaded on this tab (2026-11-26)

**Known gaps in this stage**
- ~~The Standings and Matches tabs (the API-Sports widget) sometimes showed
  an empty table.~~ Gone with the widgets: both tabs use our cached API
  (stages 2 and 3).
- ~~Tapping a match does nothing yet.~~ Match details are stage 4, released.
- The Armenian texts need your eye.
- Processing time on the API for a full day is 9-16 ms; fine on a paid
  Workers plan, tight on the free one. To be watched.

**Release**
- [ ] **Owner:** try the day view on the live site, on a real iPhone and a
      real Android phone (iPhone done by the owner, 2026-12-02; Android left)
- [x] **Owner says yes:** create the `live_cache` table on production (owner ran it, 2026-12-01)
      (`db/migrations/002_live_cache.sql`)
- [x] **Owner says yes:** provider key as a secret on the production API (owner, 2026-12-01)
- [x] **Owner says yes:** deploy the production API (2026-12-01, `LIVE_PROVIDER` added to wrangler.toml)
- [x] **Owner says yes:** merge to `main` (production site, 2026-12-01)
- [x] `npm run check -- https://uefaresults.com` and a look at the real page (2026-12-01: passes; Live, Standings and Matches checked at phone width)

## Stage 2: Standings tab

- [x] Standings read from the provider into our shape and stored per
      competition and season (used by the table under a match's events)
- [x] `GET /live/v1/competitions/{key}/standings`, shape as in
      `docs/live-api.md`, with home / away records and a `zone` per row
- [x] Standings table and league picker views: a list of our competitions
      (Champions League, La Liga, Ligue 1, Premier League first), each opens
      its table in a sheet; All / Home / Away / Form like the match Table tab
- [x] The visitor can reorder the list (Sort, drag or arrow keys, Reset
      order); the order is kept on that device (`lv-standings-order`)
- [x] Places marked per league with a coloured line and a legend
      (Champions League, Europa League, Conference League, their
      qualifying, knockout rounds, relegation and its play-off), checked for
      all 12 competitions
- [x] Group tables (Champions League league phase, World Cup, EURO, Nations
      League) as well as leagues
- [x] The current season asked from the provider once a day per competition
- [x] Checked in the browser and on the iPhone simulator (2026-11-30)
- [ ] Confederations Cup: the provider has no table for it, the sheet says so
- [x] Widget code for this tab deleted (2026-12-01, with stage 5)
- [x] Checks and release as in stage 1 (released 2026-12-01). The
      custom-league tables keep their padding (the one widget-era rule moved to
      standings.css, measured unchanged); looking at them while signed in is
      still open above

## Stage 3: Matches tab

- [x] `GET /live/v1/competitions/{key}/matches`, grouped by round (built for
      an opened competition's Matches tab, 2026-11-30)
- [x] `GET /live/v1/competitions/{key}/players` (top scorers, assists, cards)
- [x] An opened competition has Overview, Matches, Table, Player stats and
      Team stats tabs, in the Standings tab and from the Live list
- [x] Round list view, reusing the match row from stage 1
- [x] The Matches tab is our own (2026-12-01): the same competitions list as
      Standings, cups included, with its own Sort order (`lv-matches-order`);
      a competition opens on its Matches tab (`matches?league=<key>`,
      `&tab=` for the others); one without a table has no Table tab
- [x] Opened from Matches, a competition shows only its Matches and Player
      stats tabs (owner, 2026-12-01; `MODES.matches.tabs`)
- [x] Widget code for this tab deleted (2026-12-01, with stage 5)
- [x] Checks and release as in stage 1 (released 2026-12-01)

## Stage 4: Match details

- [x] `GET /live/v1/matches/{id}`: all events (goals with assists, cards,
      substitutions, VAR), venue, referee, half-time score; only for match
      ids we have listed
- [x] Line-ups (formation, coach, pitch places, what each player did) and
      team statistics; budget line added (about 1,200 a day at its ceiling)
- [x] Screen: tapping a match opens its details in place of the list, with
      Summary / Line-ups / Statistics at the top; the address holds the match
      (`livescores?match=...`), Back (and Escape) returns to the list where it was
      left
- [x] Checked at 320, 390, 768, 1024 and 1440 px, in English, French and
      Armenian, for a finished, a live and a not-started match
- [ ] **Owner:** try it on a real iPhone and Android phone (iPhone done by
      the owner, 2026-12-02; Android left)
- [x] Release with the rest of Live (the owner keeps everything on dev until
      all of Live is done)

## Stage 5: remove the widgets, new key

- [x] No widget script, widget styles or workaround code left on the site
      (2026-12-01): the loader in index.html, the key, the matches menu,
      the popup and text hooks, the load watcher, the widget texts and the
      document-wide MutationObserver are gone
- [x] `liveData.js` (1163 -> 491 lines: the Live routing and sheets) and
      `live-data.css` (the Live page frame and header tabs) reduced to what
      is still needed. The one widget-era rule that also shaped the
      custom-league tables (`.standings-table td` padding) moved to
      standings.css unchanged
- [x] **Owner:** create a new key in the API-Sports dashboard (the old one
      had been public in the site's code) - done 2026-12-01
- [x] New key stored only as a secret (`LIVE_PROVIDER_KEY`) on the APIs
      (production 2026-12-01; the old key goes off once dev has the new one)

## Live in Google (2026-12-01)

- [x] The Live screens are pages of their own for Google (own title,
      description, heading, canonical, language links), in en, fr, am
- [x] Each competition has its own table page (11) and fixtures and results
      page (23), in three languages: `standings?league=<key>`,
      `matches?league=<key>` (`shared/liveSeo.js`, `shared/competitions.js`)
- [x] Addresses settled: `/<lang>/livescores`, `/<lang>/standings`,
      `/<lang>/matches`; the first ones (`live`, `live-standings`,
      `live-matches`) redirect there permanently. Keep them as they are.
- [x] Sitemap: 138 addresses, read by Google on 2026-12-01
- [x] The day list no longer waits for the live list: about 0.4 s instead of
      up to 1.9 s for a first open
- [x] Indexing requests for the new addresses (quota ran out on 1 Dec):
      none needed, all already on Google on 2026-12-02
- [ ] The follow-up search checks: `docs/search-checks.md`
- [x] Russian (2026-12-05, on dev): every Live screen and competition page
      also at `/ru/...` (own title, description, heading, canonical), the
      language links of every page in all four languages both ways
      (`npm run check` reads them), sitemap 184 addresses
- [ ] **Owner:** Russian texts read by a Russian speaker
      (`docs/texts-to-review.md`, section 13), then production
- [ ] **Owner (optional):** add the site to Yandex Webmaster, the search
      engine many Russian speakers use, and submit the sitemap there
- [ ] **Owner:** links from other sites; before ads, a consent banner and an
      advertising section in the privacy policy, and API-Sports' terms (above)

## Match details speed (noted for later, 2026-11-29)

The widget on production opens a match at once, even the first time; ours
can take about a second for a match nobody has opened yet.

- **Why:** the widget asks the provider straight from the visitor's phone
  (key in the page, the phone's own network address). Ours asks through our
  API on Cloudflare, whose addresses are shared with many other sites; the
  provider refuses about 4 in 10 of those calls ("too many requests") and our
  API has to ask again.
- **Not an option:** going back to calls from the browser. Every visitor
  would spend the 7,500 a day, the key would stay public, and the mobile app
  could not share the work.
- **Already done:** featured matches in play are fetched ahead (about 0.4 s);
  stored copies answer at once; the score card shows straight away; refusals
  are retried quickly; the request starts when a finger touches the row.
  Other matches: about 0.6 to 1.4 s the first time, 0.2 s after.
- [ ] **Owner:** ask API-Sports support to count our calls per key instead of
      per network address (the real fix: first opens about 0.5 s)
- [ ] Optional: fetch ahead every match in play, not only featured ones
      (about 200 to 400 more calls on a busy day; decide with the owner)

## Team page (owner, 2026-12-03)

- [x] `GET /live/v1/teams/{id}` (overview), `/matches`, `/squad`,
      `/players`; only for team ids we have listed; budget lines added
- [x] Opened by tapping a team: a match's crests and names, the Summary
      table, the match's Table tab, a competition's Table, Overview and Team
      stats, and any team table on a team's page; on every Live tab
- [x] Tabs Overview, Matches, Table, Squad, Player stats; the address holds
      the team (`?team=t_541`, `?teamtab=squad`) on top of what was open, and
      Back, the chevron and Escape return to it where it was left
- [x] The match screen's Table tab moved right after Summary (owner)
- [x] Checked on the local site with the dev API: desktop and 375 px, English
      and Armenian
- [ ] **Owner:** the new French and Armenian texts (`docs/texts-to-review.md`,
      section 9)
- [ ] **Owner:** try it on a real iPhone
- [x] Production: the API deploy and the site push (2026-12-04, owner's yes)

## Favorites (owner, 2026-12-03)

- [x] What a favorite is (owner): a team, a competition or a match, each with
      a star. A favorite team's matches are favorites too; unstarring one
      match leaves the team and its other matches. A starred competition's
      groups come first (owner's choice), its matches are not starred.
- [x] Where they are kept (owner's choice, "Account and device"): on our
      server for signed-in visitors (`live_favorites`, migration 003, applied
      to dev), on the device otherwise; device favorites join the account at
      sign-in and, kept apart, show again after signing out (owner,
      2026-12-04)
- [x] `GET`/`POST /live/v1/me/favorites`
- [x] Stars on every match row, and in the bar of a match's, a team's and a
      competition's sheet
- [x] A Favorites block on top of the day's list: the favorite matches of
      the day picked in the day bar and of no other day (owner); in play
      only under Live,
      starred competitions first there and in the Standings and Matches
      lists
- [x] The Favorites screen, from the Live menu (owner): Teams,
      Competitions and Matches tabs over the tab that is open
      (`?favorites=`), a star on each row to take it away; the matches from
      `GET /live/v1/favorites/matches`
- [x] Checked on the local site with the dev API: desktop and 375 px,
      English and Armenian, signed out; the account part by tests against
      the server's rules (no test account used)
- [ ] **Owner:** try it signed in, on two devices
- [ ] **Owner:** the new French and Armenian texts (`docs/texts-to-review.md`,
      section 11)
- [x] Production: migration 003, the API deploy and the site push
      (2026-12-04, owner's yes)

## Stage 6: follows and in-site alerts (optional)

- [ ] Follow a team, a match or a competition; stored on the server
- [ ] Goal, kick-off and full-time detected in the API from the live answers
- [ ] Alerts on the existing notification bell for signed-in users

## Stage 7: phone and browser push (optional)

- [ ] Background script on the site, permission prompt, stored subscriptions
- [ ] Scheduled job in the API so alerts work with nobody on the site
- [ ] iPhone: works only after "Add to Home Screen"

## Stage 8: mobile app (later)

- [ ] Texts exported from the website's translation file for the app
- [ ] Colours and sizes exported for the app's theme
- [ ] App screens built against `docs/live-api.md`
- [ ] Phone push for the app (reuses stage 6 detection)

## Not Live, but still open

- [x] **Owner says yes:** merge `dev` into `main` (2026-12-01). Until then production does
      not have: the dev environment setup, the analytics guard, the skills,
      `npm run check`. (The database indexes are already on production.)
- [x] The five new bracket pages are on Google (checked 2026-11-26 in
      Search Console; the two Armenian ones after an indexing request)
- [ ] **Owner, optional:** fix the Villarreal row in the production standings
      (goals against and goal difference are empty)
- [x] **Owner:** read the Armenian texts (done 2026-12-02)
- [ ] **Owner:** post the listings, fill the GitHub "About" fields

## Change log

- 2026-11-25: plan created. Stage 0 done.
- 2026-11-25: the day view becomes stage 1 and the opening screen (owner).
  Standings moves to stage 2, the Matches tab to stage 3. "Every device" added
  to the decisions and the checks.
- 2026-11-25: the day view lists every competition, ours first (owner).
- 2026-11-25: stage 1 built on dev (API and website). Not on production.
- 2026-11-25: sticky bar with Back and the tabs; Live filter before All (owner).
- 2026-11-25: Live is the default filter; the day switcher back to its
  first look (owner).
- 2026-11-25: tabs always at the top, one row with Live / All and fifteen
  days, round buttons, no count, only Today named (owner).
- 2026-11-26: tab bar and day row frosted like the header; day row moved
  out of the container element so it sticks on iPhone; smaller Live button
  on phones (owner's phone test).
- 2026-11-26: one frosted band behind the header, tab bar and day row (no
  sharp lines between them); Live button off looks like the Back button;
  smaller, centred Live button on phones (owner's phone test).
- 2026-11-26: menus drawn on the page (real blur, never cut); time zone
  panel under Settings on desktop; words on all phone tabs; bigger desktop
  list (owner).
- 2026-11-26: frosted time zone sheet with swipe-down, Close label;
  Settings menu on desktop (owner).
- 2026-11-26: phone menu with Favorites (later) and Time zone (owner).
- 2026-11-26: added time as 90'+9, the +9 smaller and red (owner).
- 2026-11-26: matches still running from before midnight stay in today; the
  Today button reads "Live" while the Live button is pressed (owner).
- 2026-11-26: "Today" in light green while another day is selected (owner).
- 2026-11-26: football pitch picture for empty days; the header's language
  menu opens over the Back button (owner).
- 2026-11-26: Live pressed by default (owner).
- 2026-11-26: one-line match rows on desktop (owner).
- 2026-11-26: red side bar for live matches; leagues open and close with a
  live/total count (owner).
- 2026-11-26: 12px corners like the tab bar (new skill), bigger Live pill on
  phones, red icon on the selected Live tab (owner).
- 2026-11-26: black page and iOS blocks on all sizes; phones follow iOS
  exactly (new skill); tabs centred on phones (owner).
- 2026-11-26: phones get a block per match and a compact Live pill; desktop
  keeps its width when the scrollbar comes and goes (owner).
- 2026-11-26: one Live toggle (All by default), underlined day, row
  attached at open with Back on its line, own scroll for Live (owner).
- 2026-11-25: fixed a second scrollbar on the page (a hidden helper element
  of the day view was placed against the whole page). Back stays on desktop,
  Back arrow in the bar on phones, frosted header, wider list (owner).
- 2026-11-25: the sticky bar is gone again. Tabs go into the site header
  when scrolled, day switcher and filters stay fixed, Back as before, no
  outline (owner).
- 2026-11-26: stage 4, match details, built on dev (API and website).
- 2026-11-29: match details faster; the remaining gap with the widget noted
  for later ("Match details speed").
- 2026-12-01: stage 3, the Matches tab, on dev: our own competitions list
  and competition sheet instead of the widget.
- 2026-12-01: the widgets are gone from the site (stage 5, on dev); a sheet
  opened from Matches shows Matches and Player stats only.
- 2026-12-01: Live released to production (all tabs, our own API); the
  widgets are gone. The owner set the table and the key on production.
- 2026-12-01: Live pages opened to Google (screens and competition pages,
  three languages), addresses renamed to livescores / standings / matches
  with permanent redirects, the day list made faster; plan tidied.
- 2026-12-03: a team's page (Overview, Matches, Table, Squad, Player stats),
  opened by tapping a team anywhere on Live; the match's Table tab after
  Summary (owner). On dev.
- 2026-12-03: favorites built on dev (teams, competitions, matches; device
  and account; Favorites block on top of today's list).
- 2026-12-03: the Favorites block follows the day picked, one match per
  favorite team, and no longer empties while a star change is answered
  (owner).
- 2026-12-03: the Favorites block shows only the day picked (owner: today
  showed matches of 6 Dec); the favorite-matches endpoint removed.
- 2026-12-03: the Favorites screen from the Live menu (owner): the starred
  teams, competitions and matches; the favorite-matches endpoint back for
  it. On dev.
- 2026-12-04: a sideways swipe on any sheet no longer moves the page up
  or down (owner). The Favorites screen's Matches: only favorite teams'
  matches, each team's next one in every competition it plays in (owner).
  On dev.
- 2026-12-04: team page and favorites released to production (owner).
- 2026-12-04: the favorites starred signed out show again after signing out
  (owner); they still join the account at sign-in. On dev.
- 2026-12-05: Russian added to the whole site: app texts, Live screens and
  competition pages, home page, landing pages, 404, sitemap (owner). On dev.
