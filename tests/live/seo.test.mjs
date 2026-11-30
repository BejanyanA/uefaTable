// The Live screens' own head for search engines (shared/liveSeo.js) and
// their sitemap entries.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { LIVE_SCREENS, allLiveScreens, liveScreenHead, liveScreenJsonLd } from "../../public/js/shared/liveSeo.js";

test("each Live screen has its own head in each language", () => {
  const heads = allLiveScreens();
  assert.equal(heads.length, Object.keys(LIVE_SCREENS).length * 3);
  const canonicals = new Set();
  for (const h of heads) {
    for (const part of ["title", "description", "heading"]) {
      assert.ok(h[part] && h[part].length > 0, `${h.canonical} ${part}`);
      assert.ok(!/[\u2013\u2014]/.test(h[part]), `${h.canonical} ${part} has a long dash`);
    }
    assert.ok(h.title.length <= 70, `${h.canonical} title is ${h.title.length} long`);
    assert.ok(h.description.length <= 160, `${h.canonical} description is ${h.description.length} long`);
    assert.match(h.canonical, /^https:\/\/uefaresults\.com\/(en|am|fr)\/live(-standings|-matches)?$/);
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

test("the sitemap lists every Live screen with the same language links", () => {
  const xml = fs.readFileSync(new URL("../../public/sitemap.xml", import.meta.url), "utf8");
  for (const h of allLiveScreens()) {
    const block = xml.split("<url>").find((b) => b.includes(`<loc>${h.canonical}</loc>`));
    assert.ok(block, `${h.canonical} is in the sitemap`);
    for (const a of h.alternates) assert.ok(block.includes(`hreflang="${a.hreflang}" href="${a.href}"`), `${h.canonical} ${a.hreflang}`);
  }
});
