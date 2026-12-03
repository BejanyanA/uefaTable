// A team's own page (owner, 2026-12-03), opened by tapping a team: its crest
// and name at the top of a match, or its row in any table. The same sheet as
// a competition's (the .lvs-sheet look: chevron, crest and name, a pinned
// tab row), with the tabs Overview, Matches, Table, Squad and Player stats.
// It lies over whatever was open (the list, a match, a competition), which
// stays as it was underneath and shows again when the team closes.
//
// DOM only; text through textContent. The address (?team=, ?teamtab=) is kept
// by ../../modules/liveData.js, which calls showTeam() for every change.

import { currentLang } from "../../modules/LanguageManager.js";
import { countryName, t } from "../texts.js";
import * as api from "../api.js";
import { isTeamFavorite, toggleTeam } from "../favorites.js";
import { TIMEZONE_EVENT, activeTimeZone } from "../settings.js";
import { drawPlayersTab, hasPlayers, warmPlayerPhotos } from "./competitionTabs.js";
import { el, fadeRowEnds, icon, logo, message, showInRow, skeletonRows } from "./dom.js";
import { enterSheet, leaveSheet, removeSheet, watchPullDown, watchSwipes } from "./sheet.js";
import { starButton } from "./star.js";
import { drawStandingsBlock } from "./table.js";
import { drawTeamMatches, drawTeamOverview, drawTeamSquad } from "./teamTabs.js";

// `address`: the word in ?teamtab=, none for Overview (the first).
const TABS = [
  { key: "overview", label: "live_comp_overview", address: null },
  { key: "matches", label: "live_comp_matches", address: "matches" },
  { key: "table", label: "live_table_tab", address: "table" },
  { key: "squad", label: "live_team_squad", address: "squad" },
  { key: "players", label: "live_comp_players", address: "players" },
];
const tabByAddress = (word) => TABS.find((x) => x.address && x.address === word)?.key || "overview";
const addressOf = (key) => TABS.find((x) => x.key === key)?.address || null;

// What has been fetched, kept between openings: "part:id" (or
// "table:key:season") -> { status, data, at, refresh }.
const parts = new Map();
// When a copy is asked for again without the API saying when.
const MAX_AGE_MS = { overview: 5 * 60 * 1000, matches: 5 * 60 * 1000, squad: 6 * 60 * 60 * 1000, players: 6 * 60 * 60 * 1000, table: 30 * 60 * 1000 };
// The first fetch of a part can take the server a few seconds (it asks the
// provider then): while it says "unavailable" it is asked again a few times.
const RETRY_MS = [2500, 4000, 6000];
// An answer asking to be fetched again within this is fetched again by itself.
const SOON_MS = 2 * 60 * 1000;

let sheet = null;

// Another language or time zone chosen while the page is open: its words,
// country and kick-off times change at once, as on a match or a competition.
function redraw() {
  if (!sheet) return;
  sheet.root.setAttribute("aria-label", t("live_team_title"));
  sheet.close.setAttribute("aria-label", t("live_close"));
  drawHead(sheet);
  drawSheet(sheet);
}
document.addEventListener("app:language-changed", redraw);
document.addEventListener(TIMEZONE_EVENT, redraw);

// Show team `id` in `container`. `team` ({ id, name, logo }, optional): what
// the tapped place knew, for the header at once. `tab`: the word from the
// address. `rise`: false when opened from the address (in place at once).
// Handlers: onClose(), onTab(word | null), onOpenTeam(team), matchLink(id),
// onOpenMatch(match, competition).
export function showTeam(container, { id, team = null, tab = null, rise = true, ...handlers }) {
  if (sheet && sheet.id === id && container.contains(sheet.root)) {
    sheet.handlers = handlers;
    const wanted = tabByAddress(tab);
    if (wanted !== sheet.tab) pickTab(wanted, null, false);
    return;
  }
  hideTeam();
  sheet = createSheet(container, id, team, tabByAddress(tab), rise, handlers);
}

export function hideTeam() {
  if (!sheet) return;
  const { root, container } = sheet;
  sheet = null;
  container.classList.remove("lv-has-team");
  // The sheet underneath (a match, a competition) keeps the page's look.
  if (!container.querySelector(".lvd:not(.lvt):not(.is-leaving)")) document.body.classList.remove("live-match-open");
  removeSheet(root);
}

// `id`: that team in particular.
export function isTeamOpen(id = null) {
  return Boolean(sheet) && (!id || sheet.id === id);
}

function createSheet(container, id, team, tab, rise, handlers) {
  const root = el("div", "lv lvd lvs-sheet lvt");
  root.setAttribute("aria-label", t("live_team_title"));
  const bar = el("div", "lvd-bar lvs-bar");
  const close = el("button", "lvd-close");
  close.type = "button";
  close.setAttribute("aria-label", t("live_close"));
  close.append(icon('<path d="M6 9.5l6 6 6-6"/>', "lvd-close-icon", { strokeWidth: 2.4 }));
  const self = { id, container, root, team, tab, handlers, drawnTabs: "", slide: null, views: { matches: null, table: "all", players: null } };
  const leave = () => leaveSheet(root, () => self.handlers.onClose?.());
  close.addEventListener("click", leave);
  watchPullDown(root, leave);
  const title = el("div", "lvs-sheet-title");
  // The team's favorite star (owner, 2026-12-03): its matches become
  // favorites too.
  const star = starButton({
    className: "lvd-star",
    isOn: () => isTeamFavorite(id),
    toggle: () => toggleTeam(parts.get(keyOf("overview", id))?.data?.team || self.team || { id }),
  });
  bar.append(close, title, star);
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
  Object.assign(self, { title, seg, panel, close });

  container.append(root);
  enterSheet(root, rise);
  // Whatever was open stays underneath, hidden (live-team.css).
  container.classList.add("lv-has-team");
  document.body.classList.add("live-match-open");

  watchSwipes(body, (step) => {
    if (sheet !== self) return;
    const shown = shownTabs(self);
    const next = shown[shown.indexOf(self.tab) + step];
    if (next) pickTab(next, step > 0 ? "from-right" : "from-left");
  });
  sheet = self;
  drawHead(self);
  for (const part of ["overview", "matches", "squad", "players"]) load(self, part);
  drawSheet(self);
  return self;
}

// ---------------------------------------------------------------- data

const keyOf = (part, id) => `${part}:${id}`;
const tableKey = (x) => `table:${x.competition.key}:${x.season}`;

function fetcherOf(self, part, extra) {
  if (part === "overview") return () => api.fetchTeam(self.id);
  if (part === "table") return () => api.fetchStandings(extra.competition.key, extra.season);
  return () => api.fetchTeam(self.id, part);
}

// Fetch one part unless a copy fresh enough is here; redraw when it comes.
function load(self, part, extra = null, attempt = 0) {
  const key = part === "table" ? tableKey(extra) : keyOf(part, self.id);
  const have = parts.get(key);
  const fresh = have && have.status === "ready" && Date.now() - have.at < (have.refresh || MAX_AGE_MS[part]);
  if (have && ((have.status === "loading" && attempt === 0) || fresh)) return;
  if (!have || have.status !== "ready") parts.set(key, { status: "loading", data: null, at: 0 });
  fetcherOf(self, part, extra)().then((result) => {
    const before = parts.get(key);
    if (!result.ok && result.error !== "not_found" && !before?.data && attempt < RETRY_MS.length) {
      setTimeout(() => load(self, part, extra, attempt + 1), RETRY_MS[attempt]);
      return;
    }
    if (result.ok) {
      // While a match is on the API asks for 15 s; the page does not keep
      // asking by itself, so a copy that old is fetched again on the next look.
      const refresh = Number.isFinite(result.meta?.refreshAfterSeconds) ? result.meta.refreshAfterSeconds * 1000 : null;
      parts.set(key, { status: "ready", data: result.data, at: Date.now(), refresh });
      if (part === "players") warmPlayerPhotos(result.data);
      // A squad still missing some birth countries says to ask again soon:
      // asked once more while the page is open.
      if (part === "squad" && refresh && refresh <= SOON_MS) setTimeout(() => { if (sheet === self) load(self, part); }, refresh);
    } else if (result.error === "not_found") parts.set(key, { status: "none", data: null, at: Date.now() });
    else if (!before?.data) parts.set(key, { status: "error", data: null, at: Date.now() });
    if (sheet !== self) return;
    if (part === "overview") drawHead(self);
    if (partsOf(self).includes(key)) drawSheet(self);
    else drawTabs(self);
  });
}

// The overview's list of tables, once it is here.
function tablesOf(self) {
  return parts.get(keyOf("overview", self.id))?.data?.tables || [];
}

// The keys the open tab shows.
function partsOf(self) {
  if (self.tab === "table") return [keyOf("overview", self.id), ...tablesOf(self).map(tableKey)];
  return [keyOf(self.tab, self.id)];
}

// ---------------------------------------------------------------- tabs

// All tabs from the start, so the row does not wait for the slowest answer;
// a tab goes once its part has come back with nothing (as a competition's).
function shownTabs(self) {
  const empty = (part, has = () => true) => {
    const got = parts.get(keyOf(part, self.id));
    if (!got) return false;
    if (got.status === "none") return true;
    return got.status === "ready" && !has(got.data);
  };
  const shown = TABS.filter((x) => {
    if (x.key === "table") return !empty("overview", (d) => (d.tables || []).length > 0);
    if (x.key === "players") return !empty("players", hasPlayers);
    if (x.key === "overview") return true;
    return !empty(x.key);
  }).map((x) => x.key);
  return shown;
}

function drawTabs(self) {
  const shown = shownTabs(self);
  if (!shown.includes(self.tab)) {
    self.tab = "overview";
    self.handlers.onTab?.(null);
  }
  const words = shown.join(",") + "|" + self.tab + "|" + currentLang;
  if (self.drawnTabs === words) return;
  self.drawnTabs = words;
  self.seg.replaceChildren(...shown.map((key) => {
    const tab = TABS.find((x) => x.key === key);
    const button = el("button", "lvd-seg-button", t(tab.label));
    button.type = "button";
    button.setAttribute("role", "tab");
    button.dataset.tab = key;
    button.setAttribute("aria-selected", String(key === self.tab));
    button.tabIndex = key === self.tab ? 0 : -1;
    button.addEventListener("click", () => pickTab(key));
    return button;
  }));
  const open = self.seg.querySelector('[aria-selected="true"]');
  if (open) requestAnimationFrame(() => showInRow(self.seg, open, "instant"));
}

function pickTab(key, slide = null, toAddress = true) {
  const self = sheet;
  if (!self || self.tab === key) return;
  if (!slide) {
    const shown = shownTabs(self);
    slide = shown.indexOf(key) > shown.indexOf(self.tab) ? "from-right" : "from-left";
  }
  self.tab = key;
  self.slide = slide;
  if (toAddress) self.handlers.onTab?.(addressOf(key));
  // Every tab starts at its top.
  document.body.scrollTo({ top: 0, behavior: "instant" });
  window.scrollTo({ top: 0, behavior: "instant" });
  // A part older than the API said is asked for again on the way in.
  if (key === "table") for (const x of tablesOf(self)) load(self, "table", x);
  else load(self, key);
  drawSheet(self);
  const open = self.seg.querySelector('[aria-selected="true"]');
  if (open) showInRow(self.seg, open);
}

// ---------------------------------------------------------------- drawing

// The crest, the name and the country: from the tapped place at once, then
// from the overview. Built once and then only updated, so nothing blinks.
function drawHead(self) {
  const data = parts.get(keyOf("overview", self.id))?.data || null;
  const team = data?.team || self.team;
  if (!self.head) {
    const text = el("span", "lvs-sheet-text");
    const name = el("span", "lvs-sheet-name");
    const when = el("span", "lvs-sheet-season");
    text.append(name, when);
    self.title.replaceChildren(text);
    self.head = { name, when, logo: null, logoUrl: null };
  }
  const head = self.head;
  head.name.textContent = team?.name || "";
  const url = team?.logo || null;
  if (url !== head.logoUrl) {
    head.logo?.remove();
    head.logo = url ? logo(url, 34, "lvs-sheet-logo") : null;
    if (head.logo) self.title.prepend(head.logo);
    head.logoUrl = url;
  }
  // The country on the second line keeps its room while it is on its way.
  head.when.textContent = data?.country ? countryName(data.country) : "";
}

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

// The state of a part as the tab should show it: its data, or the nodes to
// show instead (loading rows, nothing there, an error with Retry).
function stateOf(self, key, part, extra, noneText) {
  const got = parts.get(key);
  if (!got || got.status === "loading") return { nodes: [skeletonRows(6, t("live_loading"))] };
  if (got.status === "none") return { nodes: [message(t(noneText))] };
  if (got.status === "error") {
    return {
      nodes: [message(t("live_load_error"), t("live_retry"), () => {
        parts.delete(key);
        load(self, part, extra);
        drawSheet(self);
      })],
    };
  }
  return { data: got.data };
}

function drawTab(self) {
  const h = self.handlers;
  const timeZone = activeTimeZone();
  const matchLink = (id) => (h.matchLink ? h.matchLink(id) : "#");
  const onOpenMatch = (match, competition) => h.onOpenMatch?.(match, competition);
  const onOpenTeam = (team) => { if (team.id !== self.id) h.onOpenTeam?.(team); };

  if (self.tab === "overview") {
    const got = stateOf(self, keyOf("overview", self.id), "overview", null, "live_comp_no_matches");
    if (!got.data) return got.nodes;
    return drawTeamOverview({
      data: got.data, timeZone, matchLink, onOpenMatch, onOpenTeam,
      onTab: (key, view = null) => {
        if (view) self.views[key] = view;
        pickTab(key);
      },
    });
  }

  if (self.tab === "matches") {
    const got = stateOf(self, keyOf("matches", self.id), "matches", null, "live_comp_no_matches");
    if (!got.data) return got.nodes;
    const { nodes, view } = drawTeamMatches({
      data: got.data, view: self.views.matches, timeZone, matchLink, onOpenMatch,
      onView: (next) => {
        self.views.matches = next;
        drawSheet(self);
        self.panel.querySelector('.lvd-views [aria-pressed="true"]')?.focus({ preventScroll: true });
      },
    });
    self.views.matches = view;
    return nodes;
  }

  if (self.tab === "squad") {
    const got = stateOf(self, keyOf("squad", self.id), "squad", null, "live_team_no_squad");
    return got.data ? drawTeamSquad({ data: got.data }) : got.nodes;
  }

  if (self.tab === "players") {
    const got = stateOf(self, keyOf("players", self.id), "players", null, "live_comp_no_stats");
    if (!got.data) return got.nodes;
    const { nodes, view } = drawPlayersTab({
      data: got.data,
      view: self.views.players,
      onView: (next) => {
        self.views.players = next;
        drawSheet(self);
        self.panel.querySelector('.lvd-views [aria-pressed="true"]')?.focus({ preventScroll: true });
      },
    });
    self.views.players = view;
    return nodes;
  }

  // Table: each table the team is in (its league first), the team's row
  // lighter; a competition's name over each when there are several.
  const overview = stateOf(self, keyOf("overview", self.id), "overview", null, "live_no_table");
  if (!overview.data) return overview.nodes;
  const tables = overview.data.tables || [];
  if (tables.length === 0) return [message(t("live_no_table"))];
  const nodes = [];
  for (const x of tables) {
    load(self, "table", x);
    if (tables.length > 1) nodes.push(el("h2", "lvd-section-title lvt-table-comp", x.competition.name));
    const got = stateOf(self, tableKey(x), "table", x, "live_no_table");
    if (!got.data) {
      nodes.push(...got.nodes);
      continue;
    }
    const { nodes: drawn, view } = drawStandingsBlock({
      data: got.data,
      highlight: new Set([self.id]),
      highlightFirst: true,
      view: self.views.table,
      onOpenTeam,
      onView: (next) => {
        self.views.table = next;
        drawSheet(self);
      },
    });
    self.views.table = view;
    nodes.push(...drawn);
  }
  return nodes;
}
