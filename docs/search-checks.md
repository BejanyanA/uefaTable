# Search and analytics checks

What to look at after the changes of 2026-12-01, and when. Ask Claude
"do the search checks" (or name one) and it goes through the ones that are
due. Search Console: the uefaresults.com domain property, under the second
Google account in Chrome (`/u/1/`). Cloudflare: Web Analytics, site
uefaresults.com.

## Baseline (2026-12-01)

- Search Console, last 3 months (data to 28 Nov): 116 clicks, 1,710
  impressions, 6.8% click rate, average position 27.9. Average position
  went from about 45 (19-23 Nov) to about 18 (24-28 Nov).
- Pages: 27 indexed (all sitemap pages), 16 not indexed (14 redirects,
  1 404 for /cdn-cgi/l/email-protection, 1 "crawled, not indexed" for
  /fr/about without the slash). All expected.
- /custom-leagues/: 673 impressions, 79 clicks, position 8.5.
  /champions-league-tournament/: 24 impressions. /fr/live-scores/: 666
  impressions, position 52.5.
- Searches on page one: "custom champions league" 4.0, "make your own
  champions league" 7.1, "create your own champions league" 7.7.
- Cloudflare, last 30 days: 170 visits, 930 page views (mostly the owner
  and testing, from Armenia). Layout shift (CLS): 96% good; the shifts were
  the home SEO text (fixed 2026-12-01). EU visitors counted only from
  2026-12-01.
- External links to the site: 0.

## On 2026-12-02: indexing requests (the daily quota ran out on 1 Dec)

- [x] Request indexing in URL inspection for /en/livescores,
      /en/standings, /en/matches and /fr/livescores (a request for
      /en/livescores on 1 Dec was refused: "Quota Exceeded"). Google allows
      about 10 a day; then, if any are left, a few competition pages
      (/en/standings?league=premier-league, /en/standings?league=la-liga,
      /fr/standings?league=ligue-1).
      Done 2026-12-02: no request needed. URL inspection shows all seven
      as "URL is on Google", crawled on 2 Dec between 00:06 and 07:54, and
      Google's canonical is the inspected address for each (the ?league=
      address kept). Four of them showed "Sitemaps: Temporary processing
      error" under Discovery, while the Sitemaps report itself says
      Success, 138 pages, last read 1 Dec: a passing state, nothing to do.

## Reading of 2026-12-03 (early look, nothing to fix)

- Pages report (last update 30 Nov, behind URL inspection): 27 indexed,
  128 not indexed. 93 "Crawled - currently not indexed": the competition
  pages (?league=), the 9 Live screens and /fr/about; 33 "Page with
  redirect": the old /live-standings and /live-matches addresses (301 to
  the new ones, checked); 2 "Not found (404)": /cdn-cgi/l/email-protection
  (old) and https://api.uefaresults.com/ (the API's root, not a page).
  Live URL inspection the same day: /en/livescores and
  /en/matches?league=ligue-1 are "URL is on Google", so the report has not
  caught up yet.
- Performance, last 7 days (data to 1 Dec): 19 clicks, 219 impressions,
  8.7% click rate, position 22.6. /champions-league-tournament/ 5 clicks,
  48 impressions, position 6.5 (was 24 impressions in 3 months);
  /fr/champions-league-tournament/ 5 clicks from 9 impressions;
  /custom-leagues/ 5 clicks, position 16.3. First impressions for
  /en/livescores (position 45) and /en/matches?league=premier-league
  (position 13). French "résultats" searches: positions 32-52.
- Sitemaps: read 1 Dec, Success, 138 pages. Messages: none new since
  19 Nov.

## Reading of 2026-12-04

- Pages report: still last updated 30 Nov, the same counts as on 3 Dec
  (27 indexed, 128 not indexed: 93 "Crawled - currently not indexed",
  33 "Page with redirect", 2 "Not found (404)", 0 "Alternate page with
  proper canonical tag"). No new reason.
- URL inspection of the five Live screens not looked at before
  (/am/livescores, /fr/standings, /fr/matches, /am/standings,
  /am/matches): all "URL is on Google", crawled on 2 Dec as Googlebot
  smartphone, Google's canonical is the inspected address. With the four
  checked on 2 Dec, all 9 Live screens are on Google. Two showed
  "Sitemaps: Temporary processing error" under Discovery again, the same
  passing state as on 2 Dec.
- Sitemaps: https://uefaresults.com/sitemap.xml, submitted 1 Dec, last
  read 1 Dec, Success, 138 pages found. Google has not read it again
  since; nothing to do while the report says Success.

## From 2026-12-04: indexing

- [x] Pages report: the 9 Live screens (/en, /fr, /am + live,
      standings, matches) move from "unknown" to indexed. URL inspection
      on 2026-12-02 already shows all 9 as "URL is on Google"; the Pages
      report still showed the 1 Dec counts (27 indexed, 16 not). Indexing was
      requested for the first addresses (/en/live, /en/live-standings,
      /en/live-matches, /fr/live), renamed the same day to /en/livescores,
      /en/standings, /en/matches, /fr/livescores (301 redirects); request it
      for the new ones if Google has not picked them up.
      Done 2026-12-04 by URL inspection: all 9 are "URL is on Google", so
      no request was needed. The Pages report still dates from 30 Nov; its
      count is checked again on 2026-12-08.
- [x] URL inspection of /en/livescores: "URL is on Google", and Google's
      chosen canonical is /en/livescores itself (not the home page).
      Already true on 2026-12-02.
- [ ] Competition pages (released 2026-12-01, 102 of them, e.g.
      /en/standings?league=premier-league,
      /fr/matches?league=copa-del-rey): Pages report counts them as
      indexed; spot-check two with URL inspection (Google keeps the
      ?league= address as canonical).
      2026-12-02 URL inspection, all "URL is on Google": en standings
      premier-league, la-liga, champions-league; fr standings ligue-1;
      en matches
      champions-league; am matches knvb-beker; fr matches dutch-super-cup.
      Only the Pages report count is left (not updated on 2026-12-04,
      moved to 2026-12-08).
- [x] Not-indexed reasons: still only redirects and the one old 404; no
      new reason (Search Console sends a message when one appears).
      2026-12-04: no new reason (the second 404 is the API's root, not a
      page).
- [x] Sitemaps: read again after 1 Dec, status Success, 138 pages found.
      2026-12-04: Success, 138 pages; last read still 1 Dec.

## From 2026-12-08: first data after the changes

- [ ] Cloudflare, last 7 days: no more layout shifts from
      `section.seo-content`. If `#btnCustomData` still shows shifts, look
      into that next.
- [ ] Cloudflare: visitors from the EU (France first) now appear.
- [ ] Search Console Performance: clicks and impressions from 2 Dec on;
      any searches leading to /en/livescores, /en/standings, /en/matches.
- [ ] Search Console messages: read any new ones.
- [ ] Pages report (if updated after 30 Nov): the 9 Live screens and the
      competition pages counted as indexed.

## From 2026-12-15 to 2026-12-22: positions

- [ ] /champions-league-tournament/: impressions and position for "make /
      create your own champions league", "custom champions league", "build
      a champions league team". It should take over from /custom-leagues/
      (which may dip meanwhile).
- [ ] /fr/live-scores/ and /fr/livescores: position for "résultats foot",
      "résultats football européen" and similar (was about 52).
- [ ] The Live screens: first searches, impressions and positions.
- [ ] Competition pages: first searches such as "premier league table",
      "classement ligue 1", "la liga fixtures"; which competitions get
      impressions first.
- [ ] Core Web Vitals in Search Console: still "not enough data", or the
      first real numbers.
- [ ] Links report: any external links yet.

## About 2 weeks after Russian reaches production (added 2026-12-05)

Done on 2026-12-05, the day Russian went live: the sitemap was resubmitted
("submitted successfully"; last read still 1 Dec, 138 pages), and indexing
was requested for /ru/, /ru/livescores, /ru/live-scores/ and
/ru/champions-league-tournament/ (each "Indexing requested"). Before the
request, /ru/ was "URL is unknown to Google" and the other three
"Discovered - currently not indexed".

- [ ] Sitemaps: read again with 184 pages (was 138).
- [ ] URL inspection of /ru/, /ru/livescores and /ru/live-scores/: "URL is
      on Google", Google's canonical the inspected address (not the English
      page).
- [ ] International targeting / hreflang: no "no return tags" errors.
- [ ] Performance: first impressions from Russian searches ("футбол онлайн",
      "турнирная таблица ...").

## Owner (not checks for Claude)

- [ ] Optional: add the site to Yandex Webmaster (the search engine many
      Russian speakers use) and submit https://uefaresults.com/sitemap.xml
      there, once Russian is on production.

- [ ] Links from other sites: forums, Reddit, directories of free tools,
      the listings in docs/live-plan.md.
- [x] Read the Armenian and French texts written on 2026-12-01: the Live
      Scores pages, the privacy policy's "Visit statistics", the Live
      screens' titles and descriptions (langMap.js, live_seo_*).
      Done by the owner, 2026-12-02 (docs/texts-to-review.md).
- [ ] Before ads: a consent banner from a Google-certified provider and a
      privacy policy section on advertising and cookies.
