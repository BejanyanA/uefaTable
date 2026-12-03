// What a team's page shows in its tabs (owner, 2026-12-03): Overview,
// Matches and Squad. Table and Player stats use the competition's drawings
// (table.js, competitionTabs.js). teamView.js owns the sheet and calls these;
// they only draw. DOM only; text through textContent. Styles: live-team.css
// (.lvt-*) and the shared .lvc-* / .lvd-* parts.

import { currentLang } from "../../modules/LanguageManager.js";
import { countryName, t } from "../texts.js";
import { localeFor } from "../format.js";
import { sectionHead, teamLine } from "./competitionTabs.js";
import { INFO_PICTURES, el, infoList, logo, message, segmented } from "./dom.js";
import { buildRow } from "./matchRow.js";
import { formMarks } from "./table.js";

// Matches, each with its date, under the name of its competition: a heading
// for every run of matches of one competition. Shared by a team's page and
// the Favorites screen. `keep` (optional, a Map kept by the caller): rows and
// headings drawn before are used again while they show the same thing, so a
// redraw (a star tapped) loads no crest again.
export function matchList(matches, competitions, { timeZone, matchLink, onOpenMatch, keep = null }) {
  const nodes = [];
  const runs = new Map();
  let shown = null;
  let list = null;
  const reuse = (key, sameAs, make) => {
    const kept = keep?.get(key);
    if (kept && kept.sameAs === sameAs) return kept.node;
    const node = make();
    keep?.set(key, { sameAs, node });
    return node;
  };
  for (const match of matches) {
    const competition = competitions?.[match.competition] || null;
    if (match.competition !== shown || !list) {
      shown = match.competition;
      // The same competition may head two runs: each its own heading.
      const run = (runs.get(shown) || 0) + 1;
      runs.set(shown, run);
      const head = reuse(`head:${shown}:${run}`, `${competition?.name || ""}|${competition?.logo || ""}`, () => {
        const h = el("h3", "lvd-section-title lvt-comp");
        if (competition?.logo) h.append(logo(competition.logo, 16, "lvt-comp-logo"));
        h.append(el("span", null, competition?.name || ""));
        return h;
      });
      list = el("ul", "lv-matches lvc-matches");
      nodes.push(head, list);
    }
    list.append(reuse(`match:${match.id}`, `${JSON.stringify(match)}|${timeZone}|${currentLang}`, () => buildRow(match, {
      href: matchLink(match.id), timeZone, showDate: true, onOpen: () => onOpenMatch(match, competition),
    }).node));
  }
  return nodes;
}

// ---------------------------------------------------------------- overview

// The team at a glance: its next match, its form and last results, its
// place in its league, and what is known of it. `onTab(key)`: "See all".
export function drawTeamOverview({ data, timeZone, matchLink, onOpenMatch, onOpenTeam, onTab }) {
  const nodes = [];
  const links = { timeZone, matchLink, onOpenMatch };

  if (data.nextMatch) {
    nodes.push(sectionHead(t("live_team_next"), () => onTab("matches")));
    nodes.push(...matchList([data.nextMatch], data.competitions, links));
  }

  if (data.form && data.form.length > 0) {
    nodes.push(el("h3", "lvd-section-title", t("live_team_form")));
    const card = el("div", "lvd-card lvt-form");
    card.append(formMarks(data.form, "lvt-form-marks"));
    nodes.push(card);
  }

  if (data.lastMatches && data.lastMatches.length > 0) {
    nodes.push(sectionHead(t("live_team_last"), () => onTab("matches", "results")));
    nodes.push(...matchList(data.lastMatches, data.competitions, links));
  }

  const standing = data.standing;
  if (standing && standing.rows.length > 0) {
    const name = [standing.competition?.name, standing.name].filter(Boolean).join(" - ");
    nodes.push(sectionHead(name || t("live_table_tab"), () => onTab("table")));
    const list = el("ol", "lvd-card lvc-leaders");
    for (const r of standing.rows) list.append(teamLine(r.rank, r.team, r.points, { onOpenTeam, mine: r.team.id === data.team.id }));
    nodes.push(list);
  }

  const venue = data.venue;
  const facts = [
    { picture: INFO_PICTURES.country, label: t("live_team_country"), value: data.country ? countryName(data.country) : null },
    { picture: INFO_PICTURES.founded, label: t("live_team_founded"), value: data.founded },
    { picture: INFO_PICTURES.venue, label: t("live_venue"), value: venue ? [venue.name, venue.city].filter(Boolean).join(", ") : null },
    { picture: INFO_PICTURES.capacity, label: t("live_team_capacity"), value: venue?.capacity ? new Intl.NumberFormat(localeFor(currentLang)).format(venue.capacity) : null },
  ];
  if (facts.some((f) => f.value)) {
    nodes.push(el("h3", "lvd-section-title", t("live_team_about")));
    nodes.push(infoList(facts));
  }
  return nodes.length > 0 ? nodes : [message(t("live_comp_no_matches"))];
}

// ---------------------------------------------------------------- matches

// Upcoming (soonest first) or Results (latest first), as the API orders
// them. `view`: "upcoming" or "results"; returns the nodes and the view drawn
// (an empty one gives way to the other).
export function drawTeamMatches({ data, view, onView, timeZone, matchLink, onOpenMatch }) {
  const views = [
    { key: "upcoming", label: t("live_team_upcoming"), list: data.upcoming || [] },
    { key: "results", label: t("live_team_results"), list: data.results || [] },
  ].filter((v) => v.list.length > 0);
  if (views.length === 0) return { nodes: [message(t("live_comp_no_matches"))], view };
  const shown = views.find((v) => v.key === view) || views[0];
  const nodes = [];
  if (views.length > 1) nodes.push(segmented(views.map((v) => ({ key: v.key, label: v.label })), shown.key, onView, { label: t("live_comp_matches") }));
  nodes.push(...matchList(shown.list, data.competitions, { timeZone, matchLink, onOpenMatch }));
  return { nodes, view: shown.key };
}

// ---------------------------------------------------------------- squad

const GROUP_TITLES = {
  goalkeeper: "live_team_goalkeepers",
  defender: "live_team_defenders",
  midfielder: "live_team_midfielders",
  forward: "live_team_forwards",
};

// The coach, then the players by position: photo, name and the country the
// player was born in, shirt number and age.
export function drawTeamSquad({ data }) {
  const nodes = [];
  if (data.coach) {
    nodes.push(el("h3", "lvd-section-title", t("live_team_coach")));
    const list = el("ul", "lvd-card lvc-leaders");
    list.append(personRow({ name: data.coach.name, photo: data.coach.photo }));
    nodes.push(list);
  }
  for (const group of data.groups || []) {
    nodes.push(el("h3", "lvd-section-title", t(GROUP_TITLES[group.position] || "live_team_others")));
    const list = el("ul", "lvd-card lvc-leaders");
    group.players.forEach((p, i) => list.append(personRow(p, i < EAGER_PHOTOS)));
    nodes.push(list);
  }
  return nodes.length > 0 ? nodes : [message(t("live_team_no_squad"))];
}

// A country's flag, round like the player photos (owner, 2026-12-03), its
// box kept while it loads; a flag that fails to load goes.
function flag(url) {
  const img = el("img", "lvt-flag");
  img.width = 16;
  img.height = 16;
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";
  img.src = url;
  img.addEventListener("error", () => img.remove(), { once: true });
  return img;
}

// The photos on the first screen load at once; the rest when scrolled to.
const EAGER_PHOTOS = 10;

function personRow({ name, photo: photoUrl = null, number = null, age = null, birthCountry = null, birthFlag = null }, eager = false) {
  const row = el("li", "lvc-leader lvt-person");
  row.append(el("span", "lvc-rank lvt-number", Number.isInteger(number) ? String(number) : ""));
  const photo = el("img", "lvc-photo");
  photo.alt = "";
  photo.loading = eager ? "eager" : "lazy";
  photo.decoding = "async";
  if (photoUrl) photo.src = photoUrl;
  photo.addEventListener("error", () => photo.classList.add("is-missing"), { once: true });
  const who = el("span", "lvc-who");
  who.append(el("span", "lvc-name", name));
  // Where the player was born, with its flag (owner, 2026-12-03), in the
  // visitor's language.
  if (birthCountry) {
    const born = el("span", "lvt-born");
    if (birthFlag) born.append(flag(birthFlag));
    born.append(el("span", "lvt-born-name", countryName(birthCountry)));
    who.append(born);
  }
  row.append(photo, who);
  if (Number.isInteger(age)) row.append(el("span", "lvt-age", t("live_team_age", { n: age })));
  return row;
}
