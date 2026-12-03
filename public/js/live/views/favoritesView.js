// The Favorites screen (owner, 2026-12-03), opened from the Live menu: the
// starred teams, competitions and matches, each in its own tab. The same
// sheet as a team's page (the .lvs-sheet look: chevron, title, a pinned tab
// row, swipes between tabs, pull down to close). It lies over whatever Live
// tab was open, which stays as it was underneath.
//
// A star tapped here takes the thing away at once, without drawing the rows
// again (no crest loads twice). A team opens its page over this screen; a
// competition and a match open as from any list, and Back comes back here.
//
// DOM only; text through textContent. The address (?favorites=teams|
// competitions|matches) is kept by ../../modules/liveData.js, which calls
// showFavorites() for every change.

import { currentLang } from "../../modules/LanguageManager.js";
import { countryName, t } from "../texts.js";
import * as api from "../api.js";
import {
  favoriteCompetitions, favoriteTeams, favoritesQuery, isCompetitionFavorite, isMatchFavorite,
  isTeamFavorite, onFavoritesChange, syncFavorites, toggleCompetition, toggleTeam,
} from "../favorites.js";
import { TIMEZONE_EVENT, activeTimeZone } from "../settings.js";
import { el, fadeRowEnds, icon, logo, message, showInRow, skeletonRows } from "./dom.js";
import { enterSheet, leaveSheet, removeSheet, watchPullDown, watchSwipes } from "./sheet.js";
import { favoriteMark, starButton } from "./star.js";
import { matchList } from "./teamTabs.js";

// In the owner's order. The word is what ?favorites= holds.
const TABS = [
  { key: "teams", label: "live_fav_teams" },
  { key: "competitions", label: "live_fav_competitions" },
  { key: "matches", label: "live_comp_matches" },
];
const tabOf = (word) => (TABS.some((x) => x.key === word) ? word : "teams");

// The server's answer for the favorites as they were asked: the matches to
// show and the starred competitions' names. Kept between openings.
// { query, status: "loading" | "ready" | "error", data, at, refresh }
let answer = null;
// When the answer is asked for again without the API saying when.
const MAX_AGE_MS = 5 * 60 * 1000;

let sheet = null;

function redraw() {
  if (!sheet) return;
  sheet.root.setAttribute("aria-label", t("live_favorites"));
  sheet.close.setAttribute("aria-label", t("live_close"));
  sheet.name.textContent = t("live_favorites");
  sheet.drawnTabs = "";
  drawSheet(sheet);
}
document.addEventListener("app:language-changed", redraw);
document.addEventListener(TIMEZONE_EVENT, redraw);
// Starred or unstarred here or on a page over this one: shown at once, and
// the matches asked for again when what is starred changed.
onFavoritesChange(() => {
  if (!sheet) return;
  drawSheet(sheet);
  load(sheet);
});
// Back on the page after a while: the matches may have moved on.
document.addEventListener("visibilitychange", () => {
  if (sheet && document.visibilityState === "visible") load(sheet);
});

// Show the Favorites screen in `container` on tab `tab` (the address word).
// `rise`: false when opened from the address (in place at once).
// Handlers: onClose(), onTab(word), onOpenTeam(team), onOpenCompetition(key,
// competition), matchLink(id), onOpenMatch(match, competition).
export function showFavorites(container, { tab = null, rise = true, ...handlers }) {
  if (sheet && container.contains(sheet.root)) {
    sheet.handlers = handlers;
    const wanted = tabOf(tab);
    if (wanted !== sheet.tab) pickTab(wanted, null, false);
    return;
  }
  hideFavorites();
  sheet = createSheet(container, tabOf(tab), rise, handlers);
}

export function hideFavorites() {
  if (!sheet) return;
  const { root, container, timer } = sheet;
  clearTimeout(timer);
  sheet = null;
  container.classList.remove("lv-has-favorites");
  if (!container.querySelector(".lvd:not(.lvf):not(.is-leaving)")) document.body.classList.remove("live-match-open");
  removeSheet(root);
}

export function isFavoritesOpen() {
  return Boolean(sheet);
}

function createSheet(container, tab, rise, handlers) {
  const root = el("div", "lv lvd lvs-sheet lvf");
  root.setAttribute("aria-label", t("live_favorites"));
  const bar = el("div", "lvd-bar lvs-bar");
  const close = el("button", "lvd-close");
  close.type = "button";
  close.setAttribute("aria-label", t("live_close"));
  close.append(icon('<path d="M6 9.5l6 6 6-6"/>', "lvd-close-icon", { strokeWidth: 2.4 }));
  const self = {
    container, root, tab, handlers, close, drawnTabs: "", slide: null, timer: null,
    // Rows drawn before, used again while they show the same thing.
    keep: new Map(),
  };
  const leave = () => leaveSheet(root, () => self.handlers.onClose?.());
  close.addEventListener("click", leave);
  watchPullDown(root, leave);

  const title = el("div", "lvs-sheet-title");
  const text = el("span", "lvs-sheet-text");
  const name = el("span", "lvs-sheet-name", t("live_favorites"));
  text.append(name);
  title.append(favoriteMark("lv-fav-mark lvf-head-mark"), text);
  bar.append(close, title);

  const body = el("div", "lvd-body");
  const track = el("div", "lvd-seg-track lvc-tabs");
  const seg = el("div", "lvd-seg");
  seg.setAttribute("role", "tablist");
  track.append(seg);
  fadeRowEnds(seg);
  const panel = el("div", "lvd-panel");
  panel.setAttribute("role", "tabpanel");
  body.append(track, panel);
  root.append(bar, body);
  Object.assign(self, { name, seg, panel });

  container.append(root);
  enterSheet(root, rise);
  // Whatever was open stays underneath, hidden (live-favorites.css).
  container.classList.add("lv-has-favorites");
  document.body.classList.add("live-match-open");

  watchSwipes(body, (step) => {
    if (sheet !== self) return;
    const next = TABS[TABS.findIndex((x) => x.key === self.tab) + step];
    if (next) pickTab(next.key, step > 0 ? "from-right" : "from-left");
  });
  sheet = self;
  // Another device may have starred something since.
  syncFavorites();
  load(self);
  drawSheet(self);
  return self;
}

// ---------------------------------------------------------------- data

function queryText(query) {
  return query ? new URLSearchParams(query).toString() : "";
}

// Ask for the matches and the competitions' names unless the answer for the
// favorites as they are now is fresh enough; draw again when it comes.
function load(self) {
  const query = favoritesQuery();
  const text = queryText(query);
  clearTimeout(self.timer);
  if (!query) {
    answer = { query: "", status: "ready", data: { matches: [], competitions: {} }, at: Date.now(), refresh: null };
    return;
  }
  const fresh = answer && answer.query === text && answer.status === "ready" && Date.now() - answer.at < (answer.refresh || MAX_AGE_MS);
  if (fresh) {
    later(self, answer.refresh || MAX_AGE_MS - (Date.now() - answer.at));
    return;
  }
  if (answer?.loading === text) return;
  // What was shown stays until the new answer is here.
  if (answer) answer.loading = text;
  else answer = { query: text, status: "loading", data: null, at: 0, refresh: null, loading: text };
  api.fetchFavoriteMatches(query).then((result) => {
    // The favorites changed meanwhile: that newer question decides.
    if (answer?.loading !== text) return;
    if (result.ok) {
      const refresh = Number.isFinite(result.meta?.refreshAfterSeconds) ? result.meta.refreshAfterSeconds * 1000 : null;
      answer = { query: text, status: "ready", data: result.data, at: Date.now(), refresh };
    } else if (answer.data) {
      answer = { ...answer, loading: null };
    } else {
      answer = { query: text, status: "error", data: null, at: Date.now(), refresh: null };
    }
    if (sheet !== self) return;
    drawSheet(self);
    if (result.ok) later(self, answer.refresh || MAX_AGE_MS);
  });
}

// While the screen is open and seen: asked again when the API says (15 s
// while a favorite match is on).
function later(self, ms) {
  clearTimeout(self.timer);
  self.timer = setTimeout(() => {
    if (sheet === self && document.visibilityState === "visible") load(self);
  }, Math.max(ms, 5000));
}

// ---------------------------------------------------------------- tabs

function drawTabs(self) {
  const words = self.tab + "|" + currentLang;
  if (self.drawnTabs === words) return;
  self.drawnTabs = words;
  self.seg.replaceChildren(...TABS.map((tab) => {
    const button = el("button", "lvd-seg-button", t(tab.label));
    button.type = "button";
    button.setAttribute("role", "tab");
    button.dataset.tab = tab.key;
    button.setAttribute("aria-selected", String(tab.key === self.tab));
    button.tabIndex = tab.key === self.tab ? 0 : -1;
    button.addEventListener("click", () => pickTab(tab.key));
    return button;
  }));
  const open = self.seg.querySelector('[aria-selected="true"]');
  if (open) requestAnimationFrame(() => showInRow(self.seg, open, "instant"));
}

function pickTab(key, slide = null, toAddress = true) {
  const self = sheet;
  if (!self || self.tab === key) return;
  if (!slide) {
    const index = (k) => TABS.findIndex((x) => x.key === k);
    slide = index(key) > index(self.tab) ? "from-right" : "from-left";
  }
  self.tab = key;
  self.slide = slide;
  if (toAddress) self.handlers.onTab?.(key);
  // Every tab starts at its top.
  document.body.scrollTo({ top: 0, behavior: "instant" });
  window.scrollTo({ top: 0, behavior: "instant" });
  load(self);
  drawSheet(self);
  const open = self.seg.querySelector('[aria-selected="true"]');
  if (open) showInRow(self.seg, open);
}

// ---------------------------------------------------------------- drawing

function drawSheet(self) {
  drawTabs(self);
  self.root.dataset.tab = self.tab;
  const slide = self.slide;
  self.slide = null;
  self.panel.replaceChildren(...drawTab(self));
  self.panel.classList.remove("is-from-right", "is-from-left");
  if (slide) {
    void self.panel.offsetWidth;
    self.panel.classList.add(`is-${slide}`);
  }
}

// What the tab shows while the answer is not here: loading rows, or an
// error with Retry.
function waiting() {
  if (!answer || answer.status === "loading") return [skeletonRows(6, t("live_loading"))];
  return [message(t("live_load_error"), t("live_retry"), () => {
    answer = null;
    if (sheet) {
      load(sheet);
      drawSheet(sheet);
    }
  })];
}

function drawTab(self) {
  if (self.tab === "teams") {
    const teams = favoriteTeams();
    if (teams.length === 0) return [message(t("live_fav_no_teams"))];
    return [rowList(teams.map((team) => teamRow(self, team)))];
  }

  if (self.tab === "competitions") {
    const keys = favoriteCompetitions();
    if (keys.length === 0) return [message(t("live_fav_no_competitions"))];
    const known = answer?.data?.competitions || {};
    // Before the first answer: loading rows, not rows without names.
    if (!answer?.data && keys.some((key) => !known[key])) return waiting();
    return [rowList(keys.map((key) => competitionRow(self, key, known[key] || null)))];
  }

  // Matches: those the API picked, less any unstarred since (at once). A
  // starred competition's next match is not a favorite by it (its star stays
  // empty) and shows while the competition is starred, unless it is a
  // favorite team's match that was unstarred.
  if (!answer?.data) return favoritesQuery() ? waiting() : [message(t("live_fav_no_matches"))];
  const byCompetition = (m) => isCompetitionFavorite(m.competition) && ![m.home?.team?.id, m.away?.team?.id].some((id) => id && isTeamFavorite(id));
  const matches = (answer.data.matches || []).filter((m) => isMatchFavorite(m) || byCompetition(m));
  if (matches.length === 0) return [message(t("live_fav_no_matches"))];
  const h = self.handlers;
  return matchList(matches, answer.data.competitions, {
    timeZone: activeTimeZone(),
    matchLink: (id) => (h.matchLink ? h.matchLink(id) : "#"),
    onOpenMatch: (match, competition) => h.onOpenMatch?.(match, competition),
    keep: self.keep,
  });
}

function rowList(rows) {
  const list = el("ul", "lvs-list lvf-list");
  list.append(...rows);
  return list;
}

// One row of the Teams or Competitions tab: logo, name, second line, and
// its star (tapped, the row goes). Kept and used again while it shows the
// same thing.
function starredRow(self, key, { logoUrl, name, line, href, onOpen, star }) {
  const sameAs = `${logoUrl || ""}|${name}|${line}|${currentLang}`;
  const kept = self.keep.get(key);
  if (kept && kept.sameAs === sameAs) return kept.node;
  const item = el("li", "lvs-row lvf-row");
  const link = el("a", "lvs-link");
  link.href = href;
  const text = el("span", "lvs-text");
  text.append(el("span", "lvs-name", name));
  if (line) text.append(el("span", "lvs-country", line));
  link.append(logo(logoUrl, 28, "lvs-logo"), text);
  link.addEventListener("click", (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onOpen();
  });
  item.append(link, starButton(star));
  self.keep.set(key, { sameAs, node: item });
  return item;
}

function teamRow(self, team) {
  return starredRow(self, `team:${team.id}`, {
    logoUrl: team.logo,
    name: team.name || "",
    line: "",
    href: `/${currentLang}/livescores?team=${encodeURIComponent(team.id)}`,
    onOpen: () => self.handlers.onOpenTeam?.(team),
    star: { isOn: () => isTeamFavorite(team.id), toggle: () => toggleTeam(team) },
  });
}

function competitionRow(self, key, competition) {
  const country = competition?.country?.name ? countryName(competition.country.name) : t("live_international");
  return starredRow(self, `competition:${key}`, {
    logoUrl: competition?.logo || null,
    name: competition?.name || key,
    line: competition ? country : "",
    href: `/${currentLang}/livescores?league=${encodeURIComponent(key)}`,
    onOpen: () => self.handlers.onOpenCompetition?.(key, competition),
    star: { isOn: () => isCompetitionFavorite(key), toggle: () => toggleCompetition(key) },
  });
}

