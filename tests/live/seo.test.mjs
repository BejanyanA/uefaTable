// The Live screens' own head for search engines (shared/liveSeo.js) and
// their sitemap entries.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { LIVE_SCREENS, allCompetitionPages, allLivePages, allLiveScreens, liveCompetitionHead, livePageHead, liveScreenHead, liveScreenJsonLd } from "../../public/js/shared/liveSeo.js";
import { COMPETITIONS } from "../../public/js/shared/competitions.js";

test("each Live page has its own head in each language", () => {
  assert.equal(allLiveScreens().length, Object.keys(LIVE_SCREENS).length * 3);
  const heads = allLivePages();
  const canonicals = new Set();
  for (const h of heads) {
    for (const part of ["title", "description", "heading"]) {
      assert.ok(h[part] && h[part].length > 0, `${h.canonical} ${part}`);
      assert.ok(!/[\u2013\u2014]/.test(h[part]), `${h.canonical} ${part} has a long dash`);
    }
    assert.ok(h.title.length <= 70, `${h.canonical} title is ${h.title.length} long`);
    assert.ok(h.description.length <= 160, `${h.canonical} description is ${h.description.length} long`);
    assert.match(h.canonical, /^https:\/\/uefaresults\.com\/(en|am|fr)\/live(-standings|-matches)?(\?league=[a-z0-9-]+)?$/);
    assert.equal(h.alternates.length, 4);
    assert.ok(h.alternates.some((a) => a.href === h.canonical), `${h.canonical} links to itself`);
    canonicals.add(h.canonical);
  }
  assert.equal(canonicals.size, heads.length, "every screen and language has its own address");
});

test("other routes and unknown languages", () => {
  assert.equal(liveScreenHead("home", "en"), null);
  assert.equal(liveScreenHead("leagues", "en"), null);
  assert.equal(liveScreenHead(null, null), null);
  // An address without a language ("/live") is the English screen.
  assert.equal(liveScreenHead("live", null).canonical, "https://uefaresults.com/en/live");
  assert.equal(liveScreenHead("live-standings", "am").alternates.find((a) => a.hreflang === "hy").href, "https://uefaresults.com/am/live-standings");
});

test("structured data names the screen and its place", () => {
  const head = liveScreenHead("live-matches", "fr");
  const data = liveScreenJsonLd(head, "live-matches");
  const page = data["@graph"].find((n) => n["@type"] === "WebPage");
  assert.equal(page.url, head.canonical);
  assert.equal(page.inLanguage, "fr");
  const crumbs = data["@graph"].find((n) => n["@type"] === "BreadcrumbList").itemListElement;
  assert.equal(crumbs[0].item, "https://uefaresults.com/fr/");
  assert.equal(crumbs[1].item, head.canonical);
});

test("the sitemap lists every Live page with the same language links", () => {
  const xml = fs.readFileSync(new URL("../../public/sitemap.xml", import.meta.url), "utf8");
  for (const h of allLivePages()) {
    const block = xml.split("<url>").find((b) => b.includes(`<loc>${h.canonical}</loc>`));
    assert.ok(block, `${h.canonical} is in the sitemap`);
    for (const a of h.alternates) assert.ok(block.includes(`hreflang="${a.hreflang}" href="${a.href}"`), `${h.canonical} ${a.hreflang}`);
  }
});

test("competition pages: a table where there is one, fixtures for all", () => {
  const shown = COMPETITIONS.filter((c) => c.searchPages !== false);
  const tables = shown.filter((c) => c.hasStandings);
  assert.equal(allCompetitionPages().length, (tables.length + shown.length) * 3);
  // The table page names the competition in the visitor's language.
  const fr = liveCompetitionHead("live-standings", "champions-league", "fr");
  assert.equal(fr.canonical, "https://uefaresults.com/fr/live-standings?league=champions-league");
  assert.match(fr.title, /Ligue des champions/);
  assert.equal(liveCompetitionHead("live-matches", "spanish-super-cup", "en").heading, "Spanish Super Cup fixtures and results");
  // A cup has no table page; an unknown key or a competition kept out of
  // search engines falls back to the screen itself.
  assert.equal(liveCompetitionHead("live-standings", "copa-del-rey", "en"), null);
  assert.equal(livePageHead("live-standings", "en", "copa-del-rey").canonical, "https://uefaresults.com/en/live-standings");
  assert.equal(livePageHead("live-matches", "en", "no-such-league").canonical, "https://uefaresults.com/en/live-matches");
  assert.equal(livePageHead("live-standings", "en", "confederations-cup").canonical, "https://uefaresults.com/en/live-standings");
  assert.equal(livePageHead("live", "en", "la-liga").canonical, "https://uefaresults.com/en/live");
  // Its breadcrumb goes through the screen.
  const crumbs = liveScreenJsonLd(fr)["@graph"].find((n) => n["@type"] === "BreadcrumbList").itemListElement;
  assert.deepEqual(crumbs.map((c) => c.item), ["https://uefaresults.com/fr/", "https://uefaresults.com/fr/live-standings", fr.canonical]);
});
