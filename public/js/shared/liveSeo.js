// The Live screens' own head for search engines (owner, 2026-12-01: Live
// should be found on Google). Each screen - Live, Standings, Matches - in
// each language has its own title, description, heading and canonical
// address, instead of pointing at the home page.
//
// Used by both sides, so they cannot drift apart:
//   - public/_worker.js writes it into the page on the server (what Google
//     reads first);
//   - public/js/modules/liveData.js sets the same heading when the visitor
//     switches screens in the app.
// Pure: no DOM. The texts are in langMap.js (live_seo_* keys).

import { langMap } from "./langMap.js";

export const SITE = "https://uefaresults.com";

// Route slug -> the start of its langMap keys.
export const LIVE_SCREENS = {
  live: "live_seo_live",
  "live-standings": "live_seo_standings",
  "live-matches": "live_seo_matches",
};

// Address prefix -> hreflang value ("am" pages are Armenian, "hy").
const HREFLANG = { en: "en", am: "hy", fr: "fr" };

// The head of one Live screen in one language, or null if `slug` is not a
// Live screen. `lang` is the address prefix ("en", "am", "fr"; anything else
// is English). Query parameters (a day, a match, a competition) are never
// part of the canonical address: they are views of the same screen.
export function liveScreenHead(slug, lang) {
  const base = LIVE_SCREENS[slug];
  if (!base) return null;
  const l = HREFLANG[lang] ? lang : "en";
  const text = (part) => (langMap[l] && langMap[l][`${base}_${part}`]) || langMap.en[`${base}_${part}`];
  const address = (prefix) => `${SITE}/${prefix}/${slug}`;
  return {
    lang: l,
    title: text("title"),
    description: text("desc"),
    heading: text("h1"),
    canonical: address(l),
    alternates: [
      ...Object.entries(HREFLANG).map(([prefix, hreflang]) => ({ hreflang, href: address(prefix) })),
      { hreflang: "x-default", href: address("en") },
    ],
  };
}

// Structured data for the screen: what it is and where it sits.
export function liveScreenJsonLd(head, slug) {
  const home = head.lang === "en" ? `${SITE}/` : `${SITE}/${head.lang}/`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${head.canonical}#webpage`,
        url: head.canonical,
        name: head.heading,
        description: head.description,
        inLanguage: HREFLANG[head.lang],
        isPartOf: { "@id": `${SITE}/#website` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "UEFA Results", item: home },
          { "@type": "ListItem", position: 2, name: head.heading, item: head.canonical },
        ],
      },
    ],
  };
}

// Every Live screen in every language, for the sitemap and the checks.
export function allLiveScreens() {
  return Object.keys(LIVE_SCREENS).flatMap((slug) => Object.keys(HREFLANG).map((lang) => liveScreenHead(slug, lang)));
}
