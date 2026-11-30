// The Standings tab (owner, 2026-11-30): the featured competitions that have
// a table, as an iOS list in the visitor's own order, and each one's table
// in a sheet that rises from the bottom, as a match does.
//
// The default order is Champions League, La Liga, Ligue 1, Premier League,
// then the others in the site's order. "Edit" lets the visitor drag them
// into an order of their own, kept on this device.
//
// DOM only; text through textContent. The address (?league=) is kept by
// ../../modules/liveData.js, which calls showStandings() for every change.

import { langMap, currentLang } from "../../modules/LanguageManager.js";
import * as api from "../api.js";
import { countryKey } from "../format.js";
import { el, icon, logo } from "./dom.js";
import { enterSheet, leaveSheet, removeSheet } from "./sheet.js";
import { drawStandingsBlock } from "./table.js";

const t = (key, vars) => {
  const text = (langMap[currentLang] && langMap[currentLang][key]) || langMap.en[key] || key;
  return vars ? text.replace(/\{(\w+)\}/g, (_, name) => (name in vars ? vars[name] : "")) : text;
};

// A country name in the visitor's language, or the API's name.
const country = (name) => {
  const key = countryKey(name);
  return (langMap[currentLang] && langMap[currentLang][key]) || langMap.en[key] || name;
};

const ORDER_KEY = "lv-standings-order";
const FIRST = ["champions-league", "la-liga", "ligue-1", "premier-league"];
// A table is asked for again after this long (the API's own pace).
const REFRESH_MS = 30 * 60 * 1000;

let view = null;
// Tables already fetched, shared by the Standings tab and the sheets opened
// from the Live list: key -> { status, data, at }.
const tables = new Map();

// Show the list, and the sheet of `league` (a competition key) or none.
export function showStandings(container, { league = null, onOpenLeague, onCloseLeague }) {
  if (!view || view.container !== container || !container.contains(view.root)) {
    hideStandings();
    view = createView(container);
  }
  view.onOpenLeague = onOpenLeague;
  view.onCloseLeague = onCloseLeague;
  setLeague(view, league);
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

export function showLeagueSheet(container, { league, competition = null, onClose }) {
  if (daySheet && daySheet.container !== container) hideLeagueSheet();
  if (!daySheet) daySheet = { container, sheet: null, tables, competitions: [], onCloseLeague: null };
  daySheet.onCloseLeague = onClose;
  if (competition) daySheet.competitions = [competition];
  setLeague(daySheet, league);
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

function savedOrder() {
  try {
    const value = JSON.parse(localStorage.getItem(ORDER_KEY) || "null");
    return Array.isArray(value) ? value.filter((x) => typeof x === "string") : null;
  } catch {
    return null;
  }
}

function saveOrder(keys) {
  try { localStorage.setItem(ORDER_KEY, JSON.stringify(keys)); } catch { /* private mode: this visit only */ }
}

function clearOrder() {
  try { localStorage.removeItem(ORDER_KEY); } catch { /* nothing kept */ }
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
  return keys.map((key) => byKey.get(key));
}

// ---------------------------------------------------------------- view

function createView(container) {
  const root = el("div", "lv lvs");
  container.replaceChildren(root);
  container.classList.remove("lv-has-match");
  const self = {
    container,
    root,
    competitions: null,
    status: "loading",
    editing: false,
    sheet: null,
    tables,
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
        self.competitions = (result.data.competitions || []).filter((c) => c.hasStandings);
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
  self.destroy = () => {
    document.removeEventListener("app:language-changed", redraw);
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
    out.push(skeletonRows());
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
    for (const competition of ordered(self.competitions, savedOrder())) list.append(drawRow(self, competition, list));
    out.push(list);

    if (self.editing) {
      const reset = el("button", "lvs-reset", t("live_reset_order"));
      reset.type = "button";
      reset.addEventListener("click", () => {
        clearOrder();
        drawList(self);
      });
      out.push(reset);
    }
  }
  self.root.replaceChildren(...out);
}

function drawRow(self, competition, list) {
  const item = el("li", "lvs-row");
  item.dataset.key = competition.key;
  const text = el("span", "lvs-text");
  text.append(
    el("span", "lvs-name", competition.name),
    el("span", "lvs-country", competition.country ? country(competition.country.name) : t("live_international")),
  );
  const parts = [logo(competition.logo, 28, "lvs-logo"), text];

  if (!self.editing) {
    // A real link: a tap opens the table here, a long press or a middle
    // click can open it in a new tab.
    const link = el("a", "lvs-link");
    link.href = `/${currentLang}/live-standings?league=${encodeURIComponent(competition.key)}`;
    link.append(...parts, chevronRight());
    link.addEventListener("click", (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      self.onOpenLeague?.(competition.key);
    });
    item.append(link);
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
  const keep = () => saveOrder([...list.children].map((row) => row.dataset.key));

  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const rows = [...list.children];
    const from = rows.indexOf(item);
    const height = item.getBoundingClientRect().height;
    const startY = e.clientY;
    let to = from;
    item.classList.add("is-dragging");
    list.classList.add("is-sorting");

    const move = (ev) => {
      const dy = ev.clientY - startY;
      item.style.transform = `translateY(${dy}px)`;
      const next = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / height)));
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
    if (!sibling) return;
    if (step < 0) sibling.before(item);
    else sibling.after(item);
    keep();
    handle.focus();
  });
}

// ---------------------------------------------------------------- sheet

function setLeague(self, key) {
  if ((self.sheet?.key || null) === (key || null)) return;
  closeSheet(self);
  if (!key) return;

  const root = el("div", "lv lvd lvs-sheet");
  root.setAttribute("aria-label", t("live_standings_title"));
  const bar = el("div", "lvd-bar lvs-bar");
  const close = el("button", "lvd-close");
  close.type = "button";
  close.setAttribute("aria-label", t("live_close"));
  close.append(icon('<path d="M6 9.5l6 6 6-6"/>', "lvd-close-icon", { strokeWidth: 2.4 }));
  close.addEventListener("click", () => leaveSheet(root, () => self.onCloseLeague?.()));
  const title = el("div", "lvs-sheet-title");
  bar.append(close, title);
  const body = el("div", "lvd-body");
  const panel = el("div", "lvd-panel");
  body.append(panel);
  root.append(bar, body);
  self.container.append(root);
  enterSheet(root);
  self.container.classList.add("lv-has-match");
  document.body.classList.add("live-match-open");

  self.sheet = { key, root, title, panel, view: "all" };
  drawSheetHead(self);
  loadTable(self, key);
  drawSheet(self);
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

function loadTable(self, key) {
  const have = self.tables.get(key);
  if (have && (have.status === "loading" || (have.status === "ready" && Date.now() - have.at < REFRESH_MS))) return;
  if (!have || have.status !== "ready") self.tables.set(key, { status: "loading", data: null, at: 0 });
  api.fetchStandings(key, null).then((result) => {
    const before = self.tables.get(key);
    if (result.ok) self.tables.set(key, { status: "ready", data: result.data, at: Date.now() });
    else if (result.error === "not_found") self.tables.set(key, { status: "none", data: null, at: Date.now() });
    else if (!before?.data) self.tables.set(key, { status: "error", data: null, at: Date.now() });
    if (self.sheet && self.sheet.key === key) {
      drawSheetHead(self);
      drawSheet(self);
    }
  });
}

function drawSheet(self) {
  const sheet = self.sheet;
  const table = self.tables.get(sheet.key);
  if (!table || table.status === "loading") {
    sheet.panel.replaceChildren(skeletonRows());
    return;
  }
  if (table.status === "none") {
    sheet.panel.replaceChildren(message(t("live_no_table")));
    return;
  }
  if (table.status === "error") {
    sheet.panel.replaceChildren(message(t("live_error"), t("live_retry"), () => {
      self.tables.delete(sheet.key);
      loadTable(self, sheet.key);
      drawSheet(self);
    }));
    return;
  }
  const { nodes, view: shown } = drawStandingsBlock({
    data: table.data,
    view: sheet.view,
    onView: (next) => {
      sheet.view = next;
      drawSheet(self);
      sheet.panel.querySelector('.lvd-views [aria-pressed="true"]')?.focus({ preventScroll: true });
    },
  });
  sheet.view = shown;
  sheet.panel.replaceChildren(...nodes);
}

// ---------------------------------------------------------------- small parts

function chevronRight() {
  return icon('<path d="M9 6l6 6-6 6"/>', "lvs-chevron", { strokeWidth: 2.2 });
}

function skeletonRows() {
  const box = el("div", "lvd-skel");
  box.setAttribute("aria-busy", "true");
  box.setAttribute("aria-label", t("live_loading"));
  for (let i = 0; i < 6; i++) box.append(el("div", "lv-skel-row"));
  return box;
}

function message(text, actionLabel, onAction) {
  const box = el("div", "lv-message lvd-message");
  box.append(el("p", null, text));
  if (actionLabel) {
    const button = el("button", "lv-button", actionLabel);
    button.type = "button";
    button.addEventListener("click", onAction);
    box.append(button);
  }
  return box;
}
