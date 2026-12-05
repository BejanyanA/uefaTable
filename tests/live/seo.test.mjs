// The Live screens' own head for search engines (shared/liveSeo.js) and
// their sitemap entries.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { LIVE_SCREENS, allCompetitionPages, allLivePages, allLiveScreens, liveCompetitionHead, livePageHead, liveScreenHead, liveScreenJsonLd } from "../../public/js/shared/liveSeo.js";
import { COMPETITIONS } from "../../public/js/shared/competitions.js";
import { LANGS, PUBLIC_ROUTES, RENAMED_ROUTES, classifyRouteKey } from "../../public/js/shared/appRoutes.js";

test("each Live page has its own head in each language", () => {
  assert.equal(allLiveScreens().length, Object.keys(LIVE_SCREENS).length * LANGS.length);
  const heads = allLivePages();
  const canonicals = new Set();
  for (const h of heads) {
    for (const part of ["title", "description", "heading"]) {
      assert.ok(h[part] && h[part].length > 0, `${h.canonical} ${part}`);
      assert.ok(!/[\u2013\u2014]/.test(h[part]), `${h.canonical} ${part} has a long dash`);
    }
    assert.ok(h.title.length <= 70, `${h.canonical} title is ${h.title.length} long`);
    assert.ok(h.description.length <= 160, `${h.canonical} description is ${h.description.length} long`);
    assert.match(h.canonical, /^https:\/\/uefaresults\.com\/(en|am|fr|ru)\/(livescores|standings|matches)(\?league=[a-z0-9-]+)?$/);
    assert.equal(h.alternates.length, LANGS.length + 1);
    assert.ok(h.alternates.some((a) => a.href === h.canonical), `${h.canonical} links to itself`);
    canonicals.add(h.canonical);
  }
  assert.equal(canonicals.size, heads.length, "every screen and language has its own address");
});

test("other routes and unknown languages", () => {
  assert.equal(liveScreenHead("home", "en"), null);
  assert.equal(liveScreenHead("leagues", "en"), null);
  assert.equal(liveScreenHead(null, null), null);
  // An address without a language ("/livescores") is the English screen.
  assert.equal(liveScreenHead("livescores", null).canonical, "https://uefaresults.com/en/livescores");
  assert.equal(liveScreenHead("standings", "am").alternates.find((a) => a.hreflang === "hy").href, "https://uefaresults.com/am/standings");
});

test("Russian pages: their own address, Russian names, links to every language", () => {
  const head = liveCompetitionHead("standings", "premier-league", "ru");
  assert.equal(head.canonical, "https://uefaresults.com/ru/standings?league=premier-league");
  assert.match(head.title, /Премьер-лига/);
  assert.deepEqual(head.alternates.map((a) => a.hreflang), ["en", "hy", "fr", "ru", "x-default"]);
  // Every other language's page links to the Russian one.
  for (const lang of LANGS) {
    const other = liveCompetitionHead("standings", "premier-league", lang);
    assert.equal(other.alternates.find((a) => a.hreflang === "ru").href, head.canonical);
  }
  const page = liveScreenJsonLd(liveScreenHead("livescores", "ru"))["@graph"].find((n) => n["@type"] === "WebPage");
  assert.equal(page.inLanguage, "ru");
  // Every competition shown to search engines has its Russian name.
  for (const c of COMPETITIONS.filter((c) => c.searchPages !== false)) assert.ok(c.searchNames?.ru, `${c.key} has a Russian name`);
});

test("structured data names the screen and its place", () => {
  const head = liveScreenHead("matches", "fr");
  const data = liveScreenJsonLd(head, "matches");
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
  assert.equal(allCompetitionPages().length, (tables.length + shown.length) * LANGS.length);
  // The table page names the competition in the visitor's language.
  const fr = liveCompetitionHead("standings", "champions-league", "fr");
  assert.equal(fr.canonical, "https://uefaresults.com/fr/standings?league=champions-league");
  assert.match(fr.title, /Ligue des champions/);
  assert.equal(liveCompetitionHead("matches", "spanish-super-cup", "en").heading, "Spanish Super Cup fixtures and results");
  // A cup has no table page; an unknown key or a competition kept out of
  // search engines falls back to the screen itself.
  assert.equal(liveCompetitionHead("standings", "copa-del-rey", "en"), null);
  assert.equal(livePageHead("standings", "en", "copa-del-rey").canonical, "https://uefaresults.com/en/standings");
  assert.equal(livePageHead("matches", "en", "no-such-league").canonical, "https://uefaresults.com/en/matches");
  assert.equal(livePageHead("standings", "en", "confederations-cup").canonical, "https://uefaresults.com/en/standings");
  assert.equal(livePageHead("livescores", "en", "la-liga").canonical, "https://uefaresults.com/en/livescores");
  // Its breadcrumb goes through the screen.
  const crumbs = liveScreenJsonLd(fr)["@graph"].find((n) => n["@type"] === "BreadcrumbList").itemListElement;
  assert.deepEqual(crumbs.map((c) => c.item), ["https://uefaresults.com/fr/", "https://uefaresults.com/fr/standings", fr.canonical]);
});

test("the renamed Live addresses lead to screens that exist", () => {
  for (const [from, to] of Object.entries(RENAMED_ROUTES)) {
    assert.ok(PUBLIC_ROUTES.includes(to), `${from} -> ${to} is a public screen`);
    assert.equal(classifyRouteKey(from), null, `${from} is no longer a screen of its own`);
    assert.ok(LIVE_SCREENS[to], `${to} has its own head for search engines`);
  }
});
