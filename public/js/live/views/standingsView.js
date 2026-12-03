// The Standings and Matches tabs (owner, 2026-11-30): our competitions as an
// iOS list in the visitor's own order, and each one in a sheet that rises
// from the bottom, as a match does, with its tabs (Overview, Matches, Table,
// Player stats, Team stats). One view for both tabs (MODES): Standings lists
// the competitions with a table and opens on Table; Matches lists them all
// (cups too) and shows only Matches and Player stats (owner, 2026-12-01).
// Each tab keeps its own order.
//
// The default order is Champions League, La Liga, Ligue 1, Premier League,
// then the others in the site's order. "Sort" lets the visitor drag them
// into an order of their own, kept on this device.
//
// DOM only; text through textContent. The address (?league=, ?tab=) is kept
// by ../../modules/liveData.js, which calls showStandings() for every change.

import { currentLang } from "../../modules/LanguageManager.js";
import { countryName as country, t } from "../texts.js";
import * as api from "../api.js";
import { isCompetitionFavorite, onFavoritesChange, toggleCompetition } from "../favorites.js";
import { activeTimeZone } from "../settings.js";
import {
  drawMatchesTab, drawOverviewTab, drawPlayersTab, drawTeamsTab, hasPlayers, hasTeamStats, warmPlayerPhotos,
} from "./competitionTabs.js";
import { el, fadeRowEnds, icon, logo, message, showInRow, skeletonRows } from "./dom.js";
import { enterSheet, leaveSheet, removeSheet, watchPullDown, watchSwipes } from "./sheet.js";
import { favoriteMark, starButton } from "./star.js";
import { drawStandingsBlock } from "./table.js";

// What differs between the two tabs that use this view.
const MODES = {
  standings: { orderKey: "lv-standings-order", route: "standings", lists: (c) => c.hasStandings, firstTab: "table" },
  matches: { orderKey: "lv-matches-order", route: "matches", lists: () => true, firstTab: "matches", tabs: ["matches", "players"] },
};
const FIRST = ["champions-league", "la-liga", "ligue-1", "premier-league"];
// A table is asked for again after this long (the API's own pace).
const REFRESH_MS = 30 * 60 * 1000;

let view = null;
// What has been fetched, shared by the Standings tab and the sheets opened
// from the Live list: key -> { status, data, at, refresh }.
const tables = new Map();
const seasons = new Map(); // a competition's matches by round
const leaders = new Map(); // its player rankings

// The tabs of an opened competition (owner, 2026-11-30). The sheet opens on
// its page's first tab (Table from Standings and the Live list, Matches from
// the Matches tab); a tab only shows when there is something in it.
// `address`: the word in ?tab=, left out for the first tab.
const TABS = [
  { key: "overview", label: "live_comp_overview", address: "overview" },
  { key: "matches", label: "live_comp_matches", address: "matches" },
  { key: "table", label: "live_table_tab", address: "table" },
  { key: "players", label: "live_comp_players", address: "players" },
  { key: "teams", label: "live_comp_teams", address: "teams" },
];
const tabByAddress = (word, first) => TABS.find((x) => x.address === word)?.key || first;
const addressOf = (self, key) => (key === self.firstTab ? null : TABS.find((x) => x.key === key)?.address || null);
// The handlers a sheet needs from its page: onCloseLeague, onTab(word),
// matchLink(id), onOpenMatch(match, competition), onOpenTeam(team).
const HANDLERS = ["onCloseLeague", "onTab", "matchLink", "onOpenMatch", "onOpenTeam"];

// Show the list, and the sheet of `league` (a competition key) or none.
// `rise`: false for a sheet opened from the address (a refresh, a shared
// link), which is in place at once instead of rising.
export function showStandings(container, { mode = "standings", league = null, tab = null, rise = true, onOpenLeague, ...handlers }) {
  if (!view || view.container !== container || !container.contains(view.root) || view.mode !== mode) {
    hideStandings();
    view = createView(container, mode);
  }
  view.onOpenLeague = onOpenLeague;
  for (const name of HANDLERS) view[name] = handlers[name] || null;
  setLeague(view, league, tab, rise);
}

export function hideStandings() {
  if (!view) return;
  view.destroy();
  view = null;
}

export function isLeagueOpen() {
  return Boolean(view && view.sheet);
}

// A competition's table on its own, over the Live list (owner, 2026-11-30:
// tapping a competition's name in the day's matches opens its table). The
// same sheet as on the Standings tab; `onClose` runs when its chevron is
// tapped. `competition` (optional) gives the name and logo at once.
let daySheet = null;

export function showLeagueSheet(container, { league, tab = null, competition = null, rise = true, onClose, ...handlers }) {
  if (daySheet && daySheet.container !== container) hideLeagueSheet();
  if (!daySheet) daySheet = { container, sheet: null, tables, competitions: [], firstTab: MODES.standings.firstTab };
  daySheet.onCloseLeague = onClose;
  for (const name of HANDLERS.slice(1)) daySheet[name] = handlers[name] || null;
  if (competition) daySheet.competitions = [competition];
  setLeague(daySheet, league, tab, rise);
}

export function hideLeagueSheet() {
  if (!daySheet) return;
  closeSheet(daySheet);
  daySheet = null;
}

export function isLeagueSheetOpen() {
  return Boolean(daySheet && daySheet.sheet);
}

// ---------------------------------------------------------------- order

function savedOrder(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return Array.isArray(value) ? value.filter((x) => typeof x === "string") : null;
  } catch {
    return null;
  }
}

function saveOrder(key, keys) {
  try { localStorage.setItem(key, JSON.stringify(keys)); } catch { /* private mode: this visit only */ }
}

function clearOrder(key) {
  try { localStorage.removeItem(key); } catch { /* nothing kept */ }
}

// The competitions in the visitor's order: their saved order first (keys
// that still exist), then any others in the default order.
function ordered(competitions, saved) {
  const byKey = new Map(competitions.map((c) => [c.key, c]));
  const defaults = [
    ...FIRST.filter((key) => byKey.has(key)),
    ...competitions.map((c) => c.key).filter((key) => !FIRST.includes(key)),
  ];
  const keys = saved ? [...saved.filter((key) => byKey.has(key)), ...defaults.filter((key) => !saved.includes(key))] : defaults;
  // Starred competitions first (owner, 2026-12-03), each keeping its place
  // among them.
  const list = keys.map((key) => byKey.get(key));
  return [...list.filter((c) => isCompetitionFavorite(c.key)), ...list.filter((c) => !isCompetitionFavorite(c.key))];
}

// ---------------------------------------------------------------- view

function createView(container, mode) {
  const root = el("div", "lv lvs");
  container.replaceChildren(root);
  container.classList.remove("lv-has-match");
  const self = {
    container,
    root,
    mode,
    settings: MODES[mode] || MODES.standings,
    firstTab: (MODES[mode] || MODES.standings).firstTab,
    competitions: null,
    status: "loading",
    editing: false,
    sheet: null,
    tables,
    // Each competition's logo, kept across redraws (Sort, Save, a star):
    // the same image moves into the new row instead of loading again.
    logos: new Map(),
    onOpenLeague: null,
    onCloseLeague: null,
    destroy() {},
  };

  const load = () => {
    self.status = "loading";
    drawList(self);
    api.fetchCompetitions().then((result) => {
      if (!result.ok) {
        self.status = "error";
      } else {
        self.competitions = (result.data.competitions || []).filter(self.settings.lists);
        self.status = "ready";
      }
      drawList(self);
      if (self.sheet) drawSheetHead(self);
    });
  };
  self.reload = load;
  load();

  const redraw = () => {
    drawList(self);
    if (self.sheet) { drawSheetHead(self); drawSheet(self); }
  };
  document.addEventListener("app:language-changed", redraw);
  // A competition starred or unstarred in its sheet moves in the list.
  const stopFavorites = onFavoritesChange(() => { if (self.status === "ready") drawList(self); });
  self.destroy = () => {
    document.removeEventListener("app:language-changed", redraw);
    stopFavorites();
    closeSheet(self);
    root.remove();
  };
  return self;
}

function drawList(self) {
  const head = el("div", "lvs-head");
  head.append(el("h2", "lvs-title", t("live_standings_title")));
  const out = [head];

  if (self.status === "loading") {
    out.push(skeletonRows(6, t("live_loading")));
  } else if (self.status === "error") {
    out.push(message(t("live_error"), t("live_retry"), () => self.reload()));
  } else {
    const edit = el("button", "lvs-edit", t(self.editing ? "live_save" : "live_edit"));
    edit.type = "button";
    edit.classList.toggle("is-done", self.editing);
    edit.addEventListener("click", () => {
      self.editing = !self.editing;
      drawList(self);
      self.root.querySelector(".lvs-edit")?.focus({ preventScroll: true });
    });
    head.append(edit);

    const list = el("ul", `lvs-list${self.editing ? " is-editing" : ""}`);
    for (const competition of ordered(self.competitions, savedOrder(self.settings.orderKey))) list.append(drawRow(self, competition, list));
    out.push(list);

    if (self.editing) {
      const reset = el("button", "lvs-reset", t("live_reset_order"));
      reset.type = "button";
      reset.addEventListener("click", () => {
        clearOrder(self.settings.orderKey);
        drawList(self);
      });
      out.push(reset);
    }
  }
  self.root.replaceChildren(...out);
}

function listLogo(self, competition) {
  const kept = self.logos.get(competition.key);
  if (kept && kept.dataset.url === String(competition.logo || "")) return kept;
  const img = logo(competition.logo, 28, "lvs-logo");
  img.dataset.url = String(competition.logo || "");
  self.logos.set(competition.key, img);
  return img;
}

function drawRow(self, competition, list) {
  const item = el("li", "lvs-row");
  item.dataset.key = competition.key;
  const text = el("span", "lvs-text");
  text.append(
    el("span", "lvs-name", competition.name),
    el("span", "lvs-country", competition.country ? country(competition.country.name) : t("live_international")),
  );
  const parts = [listLogo(self, competition), text];

  if (!self.editing) {
    // A real link: a tap opens the table here, a long press or a middle
    // click can open it in a new tab.
    const link = el("a", "lvs-link");
    link.href = `/${currentLang}/${self.settings.route}?league=${encodeURIComponent(competition.key)}`;
    link.append(...parts);
    if (isCompetitionFavorite(competition.key)) link.append(favoriteMark("lv-fav-mark lvs-fav-mark"));
    link.append(chevronRight());
    link.addEventListener("click", (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      self.onOpenLeague?.(competition.key);
    });
    item.append(link);
    return item;
  }

  // A starred competition stays first (owner, 2026-12-03): no handle, its
  // star in the handle's place, and nothing can be dragged above it.
  if (isCompetitionFavorite(competition.key)) {
    item.classList.add("is-fixed");
    item.setAttribute("aria-disabled", "true");
    item.append(el("span", "lvs-static"), favoriteMark("lv-fav-mark lvs-fav-mark lvs-fixed"));
    item.firstChild.append(...parts);
    return item;
  }

  const handle = el("button", "lvs-handle");
  handle.type = "button";
  handle.setAttribute("aria-label", t("live_move", { name: competition.name }));
  handle.append(icon('<path d="M5 8h14M5 12h14M5 16h14"/>', "lvs-handle-icon", { strokeWidth: 2 }));
  item.append(el("span", "lvs-static"), handle);
  item.firstChild.append(...parts);
  dragToReorder(self, list, item, handle);
  return item;
}

// Edit mode: a row moves with the finger on its handle, the others make room;
// the new order is kept as soon as it is dropped. The arrow keys move it one
// place up or down.
function dragToReorder(self, list, item, handle) {
  const keep = () => saveOrder(self.settings.orderKey, [...list.children].map((row) => row.dataset.key));

  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const rows = [...list.children];
    const from = rows.indexOf(item);
    // The starred ones on top stay where they are.
    const first = rows.filter((row) => row.classList.contains("is-fixed")).length;
    const height = item.getBoundingClientRect().height;
    const startY = e.clientY;
    let to = from;
    item.classList.add("is-dragging");
    list.classList.add("is-sorting");

    const move = (ev) => {
      const dy = ev.clientY - startY;
      item.style.transform = `translateY(${dy}px)`;
      const next = Math.max(first, Math.min(rows.length - 1, from + Math.round(dy / height)));
      if (next === to) return;
      to = next;
      rows.forEach((row, i) => {
        if (row === item) return;
        let shift = 0;
        if (from < to && i > from && i <= to) shift = -height;
        else if (from > to && i < from && i >= to) shift = height;
        row.style.transform = shift ? `translateY(${shift}px)` : "";
      });
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      list.classList.remove("is-sorting");
      item.classList.remove("is-dragging");
      for (const row of rows) row.style.transform = "";
      if (to !== from) {
        const anchor = rows[to];
        if (to > from) anchor.after(item);
        else anchor.before(item);
        keep();
      }
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  });

  handle.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (!step) return;
    e.preventDefault();
    const sibling = step < 0 ? item.previousElementSibling : item.nextElementSibling;
    if (!sibling || sibling.classList.contains("is-fixed")) return;
    if (step < 0) sibling.before(item);
    else sibling.after(item);
    keep();
    handle.focus();
  });
}

// ---------------------------------------------------------------- sheet

function setLeague(self, key, tab = null, rise = true) {
  if ((self.sheet?.key || null) === (key || null)) {
    // The same competition, another tab from the address (Back, Forward).
    if (self.sheet && tabByAddress(tab, self.firstTab) !== self.sheet.tab) pickTab(self, tabByAddress(tab, self.firstTab), null, false);
    return;
  }
  closeSheet(self);
  if (!key) return;

  const root = el("div", "lv lvd lvs-sheet");
  root.setAttribute("aria-label", t("live_standings_title"));
  const bar = el("div", "lvd-bar lvs-bar");
  const close = el("button", "lvd-close");
  close.type = "button";
  close.setAttribute("aria-label", t("live_close"));
  close.append(icon('<path d="M6 9.5l6 6 6-6"/>', "lvd-close-icon", { strokeWidth: 2.4 }));
  const leave = () => leaveSheet(root, () => self.onCloseLeague?.());
  close.addEventListener("click", leave);
  // Pulled down from the top, it closes as the chevron does.
  watchPullDown(root, leave);
  const title = el("div", "lvs-sheet-title");
  // The competition's favorite star (owner, 2026-12-03): a starred
  // competition comes first in the lists, its matches are not starred.
  const star = starButton({ className: "lvd-star", isOn: () => isCompetitionFavorite(key), toggle: () => toggleCompetition(key) });
  bar.append(close, title, star);
  const body = el("div", "lvd-body");
  // The competition's tabs, as the match screen's: a grey track whose row
  // scrolls and fades at its ends when the words do not fit.
  const track = el("div", "lvd-seg-track lvc-tabs");
  const seg = el("div", "lvd-seg");
  seg.setAttribute("role", "tablist");
  track.append(seg);
  fadeRowEnds(seg);
  const panel = el("div", "lvd-panel");
  panel.setAttribute("role", "tabpanel");
  body.append(track, panel);
  root.append(bar, body);
  self.container.append(root);
  enterSheet(root, rise);
  self.container.classList.add("lv-has-match");
  document.body.classList.add("live-match-open");

  self.sheet = { key, root, title, seg, panel, view: "all", tab: tabByAddress(tab, self.firstTab), round: null, playersView: null, slide: null };
  watchSwipes(body, (step) => {
    const shown = shownTabs(self);
    const next = shown[shown.indexOf(self.sheet?.tab) + step];
    if (next) pickTab(self, next, step > 0 ? "from-right" : "from-left");
  });
  drawSheetHead(self);
  // Asked for in the Matches tab too, which has no Table tab: the season line
  // under the name comes from it.
  load(self, tables, key, api.fetchStandings, REFRESH_MS);
  load(self, seasons, key, api.fetchCompetitionMatches, REFRESH_MS);
  load(self, leaders, key, api.fetchCompetitionPlayers, 6 * 60 * 60 * 1000);
  drawSheet(self);
}

// The tabs to show. All of them from the start, so the row does not wait
// for the slowest answer (the player rankings can take seconds the first
// time); a tab goes only once its part has come back with nothing (owner,
// 2026-11-30). Overview and Matches need the matches; Player stats the
// rankings; Team stats the table.
function shownTabs(self) {
  const key = self.sheet.key;
  const empty = (map, has = () => true) => {
    const got = map.get(key);
    if (!got) return false;
    if (got.status === "none") return true;
    return got.status === "ready" && !has(got.data);
  };
  const allowed = self.settings?.tabs;
  const shown = TABS.filter((x) => {
    if (allowed && !allowed.includes(x.key)) return false;
    // A cup without a table (Copa del Rey) has no Table tab.
    if (x.key === "table") return !empty(tables);
    if (x.key === "overview" || x.key === "matches") return !empty(seasons);
    if (x.key === "players") return !empty(leaders, hasPlayers);
    return !empty(tables, hasTeamStats);
  }).map((x) => x.key);
  // Nothing at all: the first tab's place, which says so.
  return shown.length > 0 ? shown : [self.firstTab];
}

function drawTabs(self) {
  const sheet = self.sheet;
  const shown = shownTabs(self);
  // The open tab turns out to have nothing: the page's first tab, or the
  // first there is.
  if (!shown.includes(sheet.tab)) {
    sheet.tab = shown.includes(self.firstTab) ? self.firstTab : shown[0];
    self.onTab?.(addressOf(self, sheet.tab));
  }
  const words = shown.join(",") + "|" + sheet.tab + "|" + currentLang;
  if (sheet.drawnTabs === words) return;
  sheet.drawnTabs = words;
  sheet.seg.replaceChildren(...shown.map((key) => {
    const tab = TABS.find((x) => x.key === key);
    const button = el("button", "lvd-seg-button", t(tab.label));
    button.type = "button";
    button.setAttribute("role", "tab");
    button.dataset.tab = key;
    button.setAttribute("aria-selected", String(key === sheet.tab));
    button.tabIndex = key === sheet.tab ? 0 : -1;
    button.addEventListener("click", () => pickTab(self, key));
    return button;
  }));
  const open = sheet.seg.querySelector('[aria-selected="true"]');
  if (open) requestAnimationFrame(() => showInRow(sheet.seg, open, "instant"));
}

function pickTab(self, key, slide = null, toAddress = true) {
  const sheet = self.sheet;
  if (!sheet || sheet.tab === key) return;
  if (!slide) {
    const shown = shownTabs(self);
    slide = shown.indexOf(key) > shown.indexOf(sheet.tab) ? "from-right" : "from-left";
  }
  sheet.tab = key;
  sheet.slide = slide;
  if (toAddress) self.onTab?.(addressOf(self, key));
  // Every tab starts at its top.
  document.body.scrollTo({ top: 0, behavior: "instant" });
  window.scrollTo({ top: 0, behavior: "instant" });
  drawSheet(self);
  const open = sheet.seg.querySelector('[aria-selected="true"]');
  if (open) showInRow(sheet.seg, open);
}

function closeSheet(self) {
  const sheet = self.sheet;
  if (!sheet) return;
  self.sheet = null;
  self.container.classList.remove("lv-has-match");
  document.body.classList.remove("live-match-open");
  removeSheet(sheet.root);
}

function drawSheetHead(self) {
  const sheet = self.sheet;
  const table = self.tables.get(sheet.key);
  // Opened from an address, the sheet learns the name from the table itself.
  const competition = self.competitions?.find((c) => c.key === sheet.key) || table?.data?.competition || null;
  const season = table?.data?.season;
  // Built once and then only updated: rebuilding it when the table arrived
  // made the logo blink and the name jump (owner, 2026-11-30).
  if (!sheet.head) {
    const text = el("span", "lvs-sheet-text");
    const name = el("span", "lvs-sheet-name");
    const when = el("span", "lvs-sheet-season");
    text.append(name, when);
    sheet.title.replaceChildren(text);
    sheet.head = { text, name, when, logo: null, logoUrl: null };
  }
  const head = sheet.head;
  head.name.textContent = competition ? competition.name : "";
  const url = competition?.logo || null;
  if (url !== head.logoUrl) {
    head.logo?.remove();
    head.logo = url ? logo(url, 24, "lvs-sheet-logo") : null;
    if (head.logo) sheet.title.prepend(head.logo);
    head.logoUrl = url;
  }
  // Only for our own competitions: for others "2026" may mean 2026/27
  // (Europe) or the year 2026 (Argentina, Brazil), and we cannot tell which.
  // The line keeps its room while the season is still on its way.
  const ours = Boolean(competition?.featured);
  head.when.hidden = !ours;
  head.when.textContent = ours && Number.isInteger(season) ? seasonText(season, competition) : "";
}

// "2026/27" for a season over two years, "2026" for a tournament.
function seasonText(season, competition) {
  return competition && competition.kind === "national" ? String(season) : `${season}/${String((season + 1) % 100).padStart(2, "0")}`;
}

// Fetch one part of a competition (table, matches, rankings) unless a copy
// fresh enough is here; redraw the sheet when it arrives.
// The first fetch of a part can take the server many seconds (it asks the
// provider then): while it says "unavailable" the loading rows stay and it
// is asked again a few times before an error shows.
const RETRY_MS = [2500, 4000, 6000];

function load(self, map, key, fetcher, maxAge, attempt = 0) {
  const have = map.get(key);
  const fresh = have && have.status === "ready" && Date.now() - have.at < (have.refresh || maxAge);
  if (have && ((have.status === "loading" && attempt === 0) || fresh)) return;
  if (!have || have.status !== "ready") map.set(key, { status: "loading", data: null, at: 0 });
  fetcher(key, null).then((result) => {
    const before = map.get(key);
    const again = !result.ok && result.error !== "not_found" && !before?.data && attempt < RETRY_MS.length;
    if (again) {
      setTimeout(() => load(self, map, key, fetcher, maxAge, attempt + 1), RETRY_MS[attempt]);
      return;
    }
    if (result.ok) {
      const refresh = Number.isFinite(result.meta?.refreshAfterSeconds) ? result.meta.refreshAfterSeconds * 1000 : null;
      map.set(key, { status: "ready", data: result.data, at: Date.now(), refresh });
      if (map === leaders) warmPlayerPhotos(result.data);
    } else if (result.error === "not_found") map.set(key, { status: "none", data: null, at: Date.now() });
    else if (!before?.data) map.set(key, { status: "error", data: null, at: Date.now() });
    if (self.sheet && self.sheet.key === key) {
      if (map === tables) drawSheetHead(self);
      // Only the tab that shows this part is drawn again (the table keeps
      // its sideways place when the rankings arrive); the tab row always.
      if (USES[self.sheet.tab].includes(map)) drawSheet(self);
      else drawTabs(self);
    }
  });
}

// Which parts each tab shows.
const USES = {
  overview: [seasons, tables, leaders],
  matches: [seasons],
  table: [tables],
  players: [leaders],
  teams: [tables, seasons],
};

function drawSheet(self) {
  const sheet = self.sheet;
  drawTabs(self);
  sheet.root.dataset.tab = sheet.tab;
  const slide = sheet.slide;
  sheet.slide = null;
  const nodes = drawTab(self);
  sheet.panel.replaceChildren(...nodes);
  // The new tab's content slides in from the side it came from.
  sheet.panel.classList.remove("is-from-right", "is-from-left");
  if (slide) {
    void sheet.panel.offsetWidth;
    sheet.panel.classList.add(`is-${slide}`);
  }
}

function drawTab(self) {
  const sheet = self.sheet;
  const key = sheet.key;
  const part = sheet.tab === "players" ? leaders : sheet.tab === "table" || sheet.tab === "teams" ? tables : seasons;
  const got = part.get(key);
  if (!got || got.status === "loading") return [skeletonRows(6, t("live_loading"))];
  if (got.status === "none") return [message(t(sheet.tab === "table" ? "live_no_table" : "live_comp_no_matches"))];
  if (got.status === "error") {
    return [message(t("live_load_error"), t("live_retry"), () => {
      part.delete(key);
      load(self, part, key, part === tables ? api.fetchStandings : part === leaders ? api.fetchCompetitionPlayers : api.fetchCompetitionMatches, REFRESH_MS);
      drawSheet(self);
    })];
  }
  const timeZone = activeTimeZone();
  const competition = self.competitions?.find((c) => c.key === key) || tables.get(key)?.data?.competition || null;
  const matchLink = (id) => (self.matchLink ? self.matchLink(id) : "#");
  const onOpenMatch = (match) => self.onOpenMatch?.(match, competition);

  if (sheet.tab === "matches") {
    return drawMatchesTab({
      data: got.data, round: sheet.round, timeZone, matchLink, onOpenMatch,
      onRound: (name) => { sheet.round = name; drawSheet(self); },
    });
  }
  if (sheet.tab === "players") {
    const { nodes, view: shown } = drawPlayersTab({
      data: got.data,
      view: sheet.playersView,
      onView: (next) => {
        sheet.playersView = next;
        drawSheet(self);
        sheet.panel.querySelector('.lvd-views [aria-pressed="true"]')?.focus({ preventScroll: true });
      },
    });
    sheet.playersView = shown;
    return nodes;
  }
  const onOpenTeam = (team) => self.onOpenTeam?.(team);
  if (sheet.tab === "teams") return drawTeamsTab({ table: got.data, matches: seasons.get(key)?.data || null, onOpenTeam });
  if (sheet.tab === "overview") {
    return drawOverviewTab({
      table: tables.get(key)?.data || null,
      matches: got.data,
      players: leaders.get(key)?.status === "ready" ? leaders.get(key).data : null,
      timeZone, matchLink, onOpenMatch, onOpenTeam,
      onTab: (next) => pickTab(self, next),
    });
  }
  const { nodes, view: shown } = drawStandingsBlock({
    data: got.data,
    view: sheet.view,
    onOpenTeam,
    onView: (next) => {
      sheet.view = next;
      drawSheet(self);
      sheet.panel.querySelector('.lvd-views [aria-pressed="true"]')?.focus({ preventScroll: true });
    },
  });
  sheet.view = shown;
  return nodes;
}

// ---------------------------------------------------------------- small parts

function chevronRight() {
  return icon('<path d="M9 6l6 6-6 6"/>', "lvs-chevron", { strokeWidth: 2.2 });
}


