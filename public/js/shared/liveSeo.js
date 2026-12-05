// The Live pages' own head for search engines (owner, 2026-12-01: Live
// should be found on Google). Each screen - Live, Standings, Matches - and
// each competition's table and fixtures page, in each language, has its own
// title, description, heading and canonical address, instead of pointing at
// the home page.
//
// Used by both sides, so they cannot drift apart:
//   - public/_worker.js writes it into the page on the server (what Google
//     reads first);
//   - public/js/modules/liveData.js sets the same heading when the visitor
//     switches screens or competitions in the app.
// Pure: no DOM. The texts are in langMap.js (live_seo_* keys); the
// competitions in competitions.js.

import { langMap } from "./langMap.js";
import { COMPETITIONS } from "./competitions.js";

export const SITE = "https://uefaresults.com";

// Route slug -> the start of its langMap keys.
export const LIVE_SCREENS = {
  livescores: "live_seo_live",
  standings: "live_seo_standings",
  matches: "live_seo_matches",
};

// A competition's pages: its table on Standings (only competitions with a
// table) and its fixtures and results on Matches (all of them). The
// address is the one the app already opens: /<lang>/<screen>?league=<key>
// (/en/standings?league=premier-league, /fr/matches?league=copa-del-rey).
const COMPETITION_PAGES = {
  standings: { texts: "live_seo_comp_table", has: (c) => c.hasStandings },
  matches: { texts: "live_seo_comp_matches", has: () => true },
};

// Address prefix -> hreflang value ("am" pages are Armenian, "hy").
const HREFLANG = { en: "en", am: "hy", fr: "fr", ru: "ru" };

const BY_KEY = new Map(COMPETITIONS.filter((c) => c.searchPages !== false).map((c) => [c.key, c]));

const prefixOf = (lang) => (HREFLANG[lang] ? lang : "en");
const text = (lang, key, vars) => {
  const raw = (langMap[lang] && langMap[lang][key]) || langMap.en[key];
  return vars ? raw.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? "") : raw;
};
const alternatesFor = (address) => [
  ...Object.entries(HREFLANG).map(([prefix, hreflang]) => ({ hreflang, href: address(prefix) })),
  { hreflang: "x-default", href: address("en") },
];

// The head of one Live screen in one language, or null if `slug` is not a
// Live screen. `lang` is the address prefix ("en", "am", "fr", "ru"; anything else
// is English). Query parameters (a day, a match, a tab) are never part of
// the canonical address: they are views of the same screen.
export function liveScreenHead(slug, lang) {
  const base = LIVE_SCREENS[slug];
  if (!base) return null;
  const l = prefixOf(lang);
  const address = (prefix) => `${SITE}/${prefix}/${slug}`;
  return {
    lang: l,
    title: text(l, `${base}_title`),
    description: text(l, `${base}_desc`),
    heading: text(l, `${base}_h1`),
    canonical: address(l),
    alternates: alternatesFor(address),
    parent: null,
  };
}

// The head of one competition's page on a Live screen, or null when that
// screen has no page for it (an unknown key, a cup on Standings).
export function liveCompetitionHead(slug, league, lang) {
  const page = COMPETITION_PAGES[slug];
  const competition = league ? BY_KEY.get(league) : null;
  if (!page || !competition || !page.has(competition)) return null;
  const l = prefixOf(lang);
  const name = (competition.searchNames && competition.searchNames[l]) || competition.name;
  const address = (prefix) => `${SITE}/${prefix}/${slug}?league=${competition.key}`;
  const screen = liveScreenHead(slug, l);
  return {
    lang: l,
    title: text(l, `${page.texts}_title`, { name }),
    description: text(l, `${page.texts}_desc`, { name }),
    heading: text(l, `${page.texts}_h1`, { name }),
    canonical: address(l),
    alternates: alternatesFor(address),
    parent: { name: screen.heading, item: screen.canonical },
  };
}

// The page a Live address shows: a competition's page when `league` names
// one this screen has a page for, otherwise the screen itself.
export function livePageHead(slug, lang, league = null) {
  return liveCompetitionHead(slug, league, lang) || liveScreenHead(slug, lang);
}

// Structured data for the page: what it is and where it sits.
export function liveScreenJsonLd(head) {
  const home = head.lang === "en" ? `${SITE}/` : `${SITE}/${head.lang}/`;
  const crumbs = [{ name: "UEFA Results", item: home }, ...(head.parent ? [head.parent] : []), { name: head.heading, item: head.canonical }];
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
        itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.item })),
      },
    ],
  };
}

// Every Live screen in every language.
export function allLiveScreens() {
  return Object.keys(LIVE_SCREENS).flatMap((slug) => Object.keys(HREFLANG).map((lang) => liveScreenHead(slug, lang)));
}

// Every competition page in every language.
export function allCompetitionPages() {
  return Object.keys(COMPETITION_PAGES).flatMap((slug) =>
    [...BY_KEY.keys()].flatMap((key) => Object.keys(HREFLANG).map((lang) => liveCompetitionHead(slug, key, lang)).filter(Boolean)));
}

// Every Live page for the sitemap and the checks: screens, then competitions.
export function allLivePages() {
  return [...allLiveScreens(), ...allCompetitionPages()];
}
