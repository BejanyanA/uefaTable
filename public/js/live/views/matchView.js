// The match details screen: the score at the top, then Summary (events and
// match info), Line-ups (the pitch and the substitutes) and Statistics.
//
// DOM only. What to show and when to refresh is decided by the API and kept
// by ../matchStore.js; how values read is in ../format.js. Text reaches the
// page through textContent, never innerHTML: names are outside data.

import { langMap, currentLang } from "../../modules/LanguageManager.js";
import * as api from "../api.js";
import {
  dateParts, eventMinute, eventMinuteParts, familyName, initialName, kickoffDateTime, kickoffTime, localDate, matchStatus,
  scoreText, statShares, statText, updatedAgo,
} from "../format.js";
import { createMatchStore } from "../matchStore.js";
import { activeTimeZone, TIMEZONE_EVENT } from "../settings.js";
import { ball, deviceLook, el, icon, logo } from "./dom.js";

const t = (key, vars) => {
  const text = (langMap[currentLang] && langMap[currentLang][key]) || langMap.en[key] || key;
  return vars ? text.replace(/\{(\w+)\}/g, (_, name) => (name in vars ? vars[name] : "")) : text;
};

// Info first, but a match opens on Summary (owner, 2026-11-29).
// `address`: the tab's word in the page address (?tab=), so a refresh or a
// shared link opens the same tab (owner, 2026-11-30). Summary, the first
// one shown, has none.
const TABS = [
  { key: "info", label: "live_info_tab", address: "info" },
  { key: "summary", label: "live_summary", address: null },
  { key: "lineups", label: "live_lineups", address: "lineups" },
  { key: "stats", label: "live_statistics", address: "statistics" },
  { key: "table", label: "live_table_tab", address: "table" },
];
// The whole table is asked for again after this long (the API's own pace).
const STANDINGS_REFRESH_MS = 30 * 60 * 1000;
const FLASH_MS = 2200;

// Fixed drawings (no outside data).
const ICONS = {
  card: '<rect x="7" y="4" width="10" height="16" rx="2" fill="currentColor" stroke="none"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  // A medical cross, for an injury or an illness, with bold arms.
  cross: '<path d="M8.5 2.5h7v6h6v7h-6v6h-7v-6h-6v-7h6z" fill="currentColor" stroke="none"/>',
};

// The pitch markings, standing up (phones) and lying down (wide screens);
// the styles show one of them.
// The Info tab's pictures: a clock (kick-off), a stadium, a whistle (referee).
const INFO_ICONS = {
  kickoff: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  // A stadium seen from above: the stands around a pitch with its halfway
  // line and centre circle.
  venue: '<rect x="2" y="4.5" width="20" height="15" rx="7.5"/><rect x="6.5" y="8.5" width="11" height="7" rx="1"/><path d="M12 8.5v7"/><circle cx="12" cy="12" r="1.6"/>',
  referee: '<circle cx="8.5" cy="14" r="5"/><circle cx="8.5" cy="14" r="1.3"/><path d="M11.5 10L20.5 6.5V10.5L13 13"/>',
};

// No outer lines (owner, 2026-11-30): the grass's own edges are the goal
// and side lines; the halfway line crosses it all, and the boxes open onto
// the edge.
const PITCH_LINES = `<svg class="is-tall" viewBox="0 0 68 105" preserveAspectRatio="none" aria-hidden="true">
  <g fill="none" stroke="rgba(255,255,255,.2)" stroke-width=".4">
    <path d="M0 52.5h68"/><circle cx="34" cy="52.5" r="9.15"/>
    <path d="M13.85 0v16.5h40.3V0M24.85 0v5.5h18.3V0"/>
    <path d="M13.85 105v-16.5h40.3V105M24.85 105v-5.5h18.3V105"/>
  </g>
</svg><svg class="is-wide" viewBox="0 0 105 68" preserveAspectRatio="none" aria-hidden="true">
  <g fill="none" stroke="rgba(255,255,255,.2)" stroke-width=".4">
    <path d="M52.5 0v68"/><circle cx="52.5" cy="34" r="9.15"/>
    <path d="M0 13.85h16.5v40.3H0M0 24.85h5.5v18.3H0"/>
    <path d="M105 13.85h-16.5v40.3H105M105 24.85h-5.5v18.3H105"/>
  </g>
</svg>`;

let view = null;

// Show match `id` inside `container`, over the day view (which stays there,
// hidden, with its scroll and state).
// `preview` ({ match, competition }, optional) is what the list already
// knows: the score card shows it at once while the details load.
// `tab`: the tab's word from the page address, or null for Summary.
// `onTab(word | null)` is called when the visitor picks another tab, so the
// address can follow.
export function showMatch(container, { id, preview = null, tab = null, onTab = null }) {
  if (view && view.id === id && container.contains(view.root)) return;
  hideMatch();
  view = createView(container, id, preview, { tab, onTab });
}

export function hideMatch() {
  if (!view) return;
  view.destroy();
  view = null;
}

export function isMatchOpen() {
  return Boolean(view);
}

function createView(container, id, preview, { tab = null, onTab = null } = {}) {
  const root = el("div", "lv lvd");
  root.setAttribute("aria-label", t("live_match_details"));
  const bar = el("div", "lvd-bar");
  const seg = el("div", "lvd-seg");
  seg.setAttribute("role", "tablist");
  // The small score bar under the tabs (drawMini).
  const mini = el("div", "lvd-mini");
  // A match opens like an iOS sheet (owner, 2026-11-30): it rises from the
  // bottom over the day's list, the Live / Standings / Matches bar steps
  // aside, and a chevron before the tabs takes it down again.
  const close = el("button", "lvd-close");
  close.type = "button";
  close.setAttribute("aria-label", t("live_close"));
  close.append(icon('<path d="M6 9.5l6 6 6-6"/>', "lvd-close-icon", { strokeWidth: 2.4 }));
  close.addEventListener("click", () => leave(root));
  bar.append(close, seg, mini);
  const body = el("div", "lvd-body");
  const head = el("section", "lvd-head");
  const note = el("div", "lv-note lvd-note");
  const panel = el("div", "lvd-panel");
  panel.setAttribute("role", "tabpanel");
  panel.id = "lvd-panel";
  const announcer = el("div", "lv-sr");
  announcer.setAttribute("aria-live", "polite");
  body.append(head, note, panel);
  root.append(bar, body, announcer);
  container.append(root);
  container.classList.add("lv-has-match");
  document.body.classList.add("live-match-open");

  const self = {
    id, root, bar, seg, mini, head, note, panel, announcer, preview,
    tab: TABS.find((x) => x.address && x.address === tab)?.key || "summary",
    onTab,
    tz: activeTimeZone(),
    drawn: { head: "", panel: "", mini: "" },
    lastScore: null,
    // The competition's whole table, for the Table tab; asked for when that
    // tab is first opened.
    standings: { status: "idle", data: null, at: 0 },
    // Which table the Table tab shows: all games, home, away or form.
    tableView: "all",
    store: null,
    destroy() {},
  };

  root.dataset.tab = self.tab;
  // Statistics follow the device: iOS on Apple devices, Material (Android)
  // on Android (owner, 2026-11-29).
  root.dataset.look = deviceLook();
  drawTabs(self);
  listenForSwipes(self, body);
  self.store = createMatchStore({ api, id, onChange: (state) => draw(self, state) });
  self.store.start();

  const redraw = () => {
    self.tz = activeTimeZone();
    self.drawn = { head: "", panel: "", mini: "" };
    drawTabs(self);
    draw(self, self.store.state);
  };
  // On Summary the small score bar shows once the big score has scrolled
  // under the tabs; checked once per frame while the page scrolls.
  let queued = false;
  const onScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; showMini(self); });
  };
  const onResize = () => {
    onScroll();
    for (const card of self.panel.querySelectorAll(".lvd-st-card")) card.lvdClamp?.();
    if (self.tab === "lineups") fitPitchNames(self.panel);
  };
  document.addEventListener("scroll", onScroll, { passive: true, capture: true });
  window.addEventListener("resize", onResize);
  const onVisibility = () => self.store.setVisible(document.visibilityState === "visible");
  const clock = setInterval(() => drawNote(self, self.store.state), 30000);
  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("app:language-changed", redraw);
  document.addEventListener(TIMEZONE_EVENT, redraw);

  self.destroy = () => {
    self.store.stop();
    clearInterval(clock);
    document.removeEventListener("visibilitychange", onVisibility);
    document.removeEventListener("app:language-changed", redraw);
    document.removeEventListener(TIMEZONE_EVENT, redraw);
    document.removeEventListener("scroll", onScroll, { capture: true });
    window.removeEventListener("resize", onResize);
    container.classList.remove("lv-has-match");
    document.body.classList.remove("live-match-open");
    // Going down with the chevron: the list is already back underneath, and
    // the sheet goes once it has slid away.
    if (!root.classList.contains("is-leaving")) {
      root.remove();
      return;
    }
    const drop = () => root.remove();
    root.addEventListener("animationend", (e) => { if (e.target === root) drop(); });
    setTimeout(drop, 400);
  };
  return self;
}

// The chevron: the match closes at once (the Live Back button does the
// closing: back to the list, or to the match's day), so the day's list is
// back underneath and takes taps straight away, while the sheet slides down
// over it like an iOS sheet. A row tapped while it slides opens its match.
function leave(root) {
  if (root.classList.contains("is-leaving")) return;
  const back = () => document.getElementById("btnBackFromLive")?.click();
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    back();
    return;
  }
  // Out of the page, pinned to the screen exactly as it looks now: as tall
  // as what shows of it and scrolled inside to where the visitor was, with
  // the tab row frozen where it was pinned. The list then comes back under
  // it at its own position.
  const bar = root.querySelector(".lvd-bar");
  const body = root.querySelector(".lvd-body");
  const rect = root.getBoundingClientRect();
  const barTop = bar.getBoundingClientRect().top;
  const bodyTop = body.getBoundingClientRect().top;
  const top = Math.max(0, rect.top);
  // Pinned rows inside (the Table tab's header) keep today's offset when the
  // Live bar comes back over the list.
  const stickyTop = getComputedStyle(root).getPropertyValue("--lv-sticky-top").trim();
  if (stickyTop) root.style.setProperty("--lv-sticky-top", stickyTop);
  Object.assign(root.style, {
    position: "fixed",
    top: `${top}px`,
    left: `${rect.left}px`,
    width: `${rect.width}px`,
    height: `${Math.max(0, Math.min(window.innerHeight, rect.bottom) - top)}px`,
    margin: "0",
    boxSizing: "border-box",
    overflow: "hidden",
  });
  // A transformed parent would place a fixed element against itself.
  const now = root.getBoundingClientRect();
  if (Math.abs(now.top - top) > 0.5) root.style.top = `${2 * top - now.top}px`;
  if (Math.abs(now.left - rect.left) > 0.5) root.style.left = `${2 * rect.left - now.left}px`;
  bar.style.position = "relative";
  bar.style.top = "0px";
  root.scrollTop = Math.max(0, body.getBoundingClientRect().top - bodyTop);
  bar.style.transform = `translateY(${barTop - bar.getBoundingClientRect().top}px)`;
  root.querySelector("#lvd-panel")?.removeAttribute("id");
  root.classList.add("is-leaving");
  back();
}

// ---------------------------------------------------------------- tabs

function drawTabs(self) {
  const buttons = TABS.map((tab) => {
    const button = el("button", "lvd-seg-button", t(tab.label));
    button.type = "button";
    button.setAttribute("role", "tab");
    button.dataset.tab = tab.key;
    button.setAttribute("aria-controls", "lvd-panel");
    const selected = tab.key === self.tab;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
    button.addEventListener("click", () => pickTab(self, tab.key));
    return button;
  });
  // Arrow keys move between the tabs, as in any tab list.
  self.seg.onkeydown = (e) => {
    const index = TABS.findIndex((tab) => tab.key === self.tab);
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = TABS[(index + step + TABS.length) % TABS.length].key;
    pickTab(self, next);
    self.seg.querySelector(`[data-tab="${next}"]`)?.focus();
  };
  self.seg.replaceChildren(...buttons);
  // The row scrolls sideways when the tabs do not fit: the open one in view.
  const open = buttons.find((b) => b.dataset.tab === self.tab);
  if (open) requestAnimationFrame(() => showTab(self.seg, open));
}

// Scroll the tab row (only the row, never the page) so `button` is in view.
function showTab(row, button) {
  const left = button.offsetLeft - row.offsetLeft;
  const right = left + button.offsetWidth;
  if (left < row.scrollLeft) row.scrollTo({ left: Math.max(0, left - 8), behavior: "smooth" });
  else if (right > row.scrollLeft + row.clientWidth) row.scrollTo({ left: right - row.clientWidth + 8, behavior: "smooth" });
}

// A swipe left or right on the content changes tab, as in iOS apps. Only a
// clear sideways move counts, so scrolling up and down is never taken for
// one; the tab row scrolls on its own, and swipes from the screen's edges are
// left to the browser (back and forward).
// Short swipes count too (owner, 2026-11-30): a quick flick of 20px, or a
// slower move of 30px within a second.
const SWIPE_FLICK_PX = 20;
const SWIPE_FLICK_SPEED = 0.2; // px per ms
const SWIPE_MIN_PX = 30;
const SWIPE_MAX_MS = 1000;
const EDGE_PX = 24;

function listenForSwipes(self, area) {
  let start = null;
  area.addEventListener("touchstart", (e) => {
    const touch = e.touches.length === 1 ? e.touches[0] : null;
    const edge = touch && (touch.clientX < EDGE_PX || touch.clientX > window.innerWidth - EDGE_PX);
    // The tab row and the Table tab's numbers scroll sideways themselves.
    start = touch && !edge && !e.target.closest(".lvd-seg, .lvd-st-grid")
      ? { x: touch.clientX, y: touch.clientY, at: performance.now() }
      : null;
  }, { passive: true });
  // Where the finger last was: iOS may cancel a quick flick instead of
  // ending it, and the flick still counts.
  area.addEventListener("touchmove", (e) => {
    if (start && e.touches.length === 1) start.last = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  const finish = (point) => {
    if (!start || !point) { start = null; return; }
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    const ms = Math.max(1, performance.now() - start.at);
    start = null;
    const across = Math.abs(dx);
    // Clearly more sideways than up or down.
    if (across < Math.abs(dy) * 1.2) return;
    const flick = across >= SWIPE_FLICK_PX && across / ms >= SWIPE_FLICK_SPEED;
    const swipe = across >= SWIPE_MIN_PX && ms < SWIPE_MAX_MS;
    if (!flick && !swipe) return;
    const index = TABS.findIndex((tab) => tab.key === self.tab);
    const next = TABS[index + (dx < 0 ? 1 : -1)];
    if (next) pickTab(self, next.key, dx < 0 ? "from-right" : "from-left");
  };
  area.addEventListener("touchend", (e) => {
    const touch = e.changedTouches[0];
    finish(touch && { x: touch.clientX, y: touch.clientY });
  }, { passive: true });
  area.addEventListener("touchcancel", () => finish(start && start.last), { passive: true });
}

function pickTab(self, key, slide = null) {
  if (self.tab === key) return;
  // The new tab's content slides in from the side it came from.
  if (!slide) {
    const from = TABS.findIndex((tab) => tab.key === self.tab);
    const to = TABS.findIndex((tab) => tab.key === key);
    slide = to > from ? "from-right" : "from-left";
  }
  self.slide = slide;
  self.tab = key;
  self.onTab?.(TABS.find((x) => x.key === key)?.address || null);
  // Every tab starts at its top, not where the last one was left.
  document.body.scrollTo({ top: 0, behavior: "instant" });
  window.scrollTo({ top: 0, behavior: "instant" });
  // The teams and the score belong to Summary only (owner, 2026-11-29).
  self.root.dataset.tab = key;
  for (const button of self.seg.children) {
    const selected = button.dataset.tab === key;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
    if (selected) showTab(self.seg, button);
  }
  self.drawn.panel = "";
  draw(self, self.store.state);
  showMini(self);
}

// ---------------------------------------------------------------- drawing

function draw(self, state) {
  self.root.dataset.status = state.status;
  drawNote(self, state);

  // Still loading, or the first try failed (it is tried again on its own in
  // a few seconds): the list's own copy of the score, or a placeholder.
  const waiting = state.status === "loading" || (state.status === "error" && state.failures <= 1);
  if (waiting && !state.data) {
    const preview = self.preview && self.preview.match ? { ...self.preview, halfTime: null } : null;
    const headKey = preview ? JSON.stringify(["preview", currentLang, self.tz, preview.match]) : "skeleton";
    if (headKey !== self.drawn.head) {
      self.drawn.head = headKey;
      self.head.replaceChildren(...(preview ? drawHead(self, preview) : [skeletonHead()]));
    }
    drawMini(self, preview ? preview.match : null);
    if (self.drawn.panel !== "skeleton") {
      self.drawn.panel = "skeleton";
      self.panel.replaceChildren(skeletonRows());
    }
    return;
  }
  if (state.status === "missing") {
    self.drawn = { head: "", panel: "", mini: "" };
    drawMini(self, null);
    self.head.replaceChildren();
    self.panel.replaceChildren(message(t("live_match_missing")));
    return;
  }
  if (!state.data) {
    // Keep the score card from the list if there is one; say what failed below.
    if (!self.preview) {
      self.drawn.head = "";
      self.head.replaceChildren();
    }
    self.drawn.panel = "error";
    self.panel.replaceChildren(message(t("live_error"), t("live_retry"), () => self.store.retry()));
    return;
  }

  const data = state.data;
  lineupNames = namesFrom(data.lineups);
  warmPitchPhotos(self, data.lineups);
  // Each part is drawn again only when what it shows changed, so a refresh
  // that brings nothing new moves nothing.
  const headKey = JSON.stringify([currentLang, self.tz, data.match, data.halfTime, data.competition?.key]);
  if (headKey !== self.drawn.head) {
    self.drawn.head = headKey;
    self.head.replaceChildren(...drawHead(self, data));
  }
  drawMini(self, data.match);
  const shown = {
    info: () => [data.match.kickoff, data.venue, data.referee],
    summary: () => [data.match, data.halfTime, data.table],
    lineups: () => [data.lineups, data.match.phase, data.missing, substitutionsOf(data.match)],
    stats: () => [data.statistics, data.match.phase],
    table: () => [self.standings.status, self.standings.data, self.tableView, data.match.home.team.id, data.match.away.team.id],
  };
  if (self.tab === "table") ensureStandings(self, data);
  const panelKey = JSON.stringify([currentLang, self.tz, self.tab, shown[self.tab]()]);
  if (panelKey !== self.drawn.panel) {
    self.drawn.panel = panelKey;
    const draws = {
      info: () => drawInfo(self, data),
      summary: () => drawSummary(self, data),
      lineups: () => drawLineups(data),
      stats: () => drawStats(data),
      table: () => drawStandings(self, data),
    };
    const panel = draws[self.tab]();
    self.panel.replaceChildren(...panel);
    fitNames(self.panel);
    fitPitchNames(self.panel);
    if (self.slide) {
      self.panel.classList.remove("is-from-right", "is-from-left");
      void self.panel.offsetWidth; // restart the slide
      self.panel.classList.add(`is-${self.slide}`);
      self.slide = null;
    }
  }

  // A goal: highlight the score once and say it, politely.
  const score = `${scoreText(data.match.home)}:${scoreText(data.match.away)}`;
  if (self.lastScore !== null && self.lastScore !== score) {
    const box = self.head.querySelector(".lvd-score");
    if (box) {
      box.classList.add("is-flash");
      setTimeout(() => box.classList.remove("is-flash"), FLASH_MS);
    }
    self.announcer.textContent = `${data.match.home.team.name} ${scoreText(data.match.home)} - ${scoreText(data.match.away)} ${data.match.away.team.name}`;
  }
  self.lastScore = score;
  showMini(self);
}

// ---- the small score bar under the tabs (owner, 2026-11-29)
//
// Teams, score and the time in one short row, fixed under the tabs: always
// on Statistics and Table, on Summary once the big score has scrolled under
// the tabs, and on Lineups once the pitch has.

function drawMini(self, match) {
  const key = match
    ? JSON.stringify([currentLang, self.tz, match.home, match.away, match.phase, match.period, match.minute, match.addedTime, match.kickoff, match.decidedBy])
    : "";
  if (key === self.drawn.mini) return;
  self.drawn.mini = key;
  if (!match) {
    self.mini.replaceChildren();
    showMini(self);
    return;
  }
  const status = matchStatus(match);
  const side = (which) => {
    const box = el("div", `lvd-mini-side lvd-mini-side--${which}`);
    box.append(logo(match[which].team.logo, 20, "lvd-mini-crest"), el("span", "lvd-mini-name", match[which].team.name));
    return box;
  };
  const center = el("div", "lvd-mini-center");
  const started = Number.isInteger(match.home.score) && Number.isInteger(match.away.score);
  const score = el("span", "lvd-mini-score", started
    ? `${scoreText(match.home)} - ${scoreText(match.away)}`
    : kickoffTime(match.kickoff, currentLang, self.tz));
  const state = el("span", "lvd-mini-state");
  if (status.kickoff) {
    state.textContent = dateParts(localDate(match.kickoff, self.tz), currentLang).dayMonth;
  } else if (status.added) {
    state.append(document.createTextNode(status.minute), el("span", "lvd-added", status.added));
  } else {
    // The short words where there are some ("Susp."), as in the day's list.
    const shortKey = status.key ? `${status.key}_short` : null;
    state.textContent = status.text || (shortKey && t(shortKey) !== shortKey ? t(shortKey) : t(status.key));
  }
  state.classList.toggle("is-live", status.live);
  center.append(score, state);
  self.mini.replaceChildren(side("home"), center, side("away"));
  showMini(self);
}

function showMini(self) {
  let on = false;
  if (self.mini.childElementCount > 0) {
    // Under the bar's bottom edge: the part has scrolled under the tabs.
    const under = (node) => Boolean(node) && node.getBoundingClientRect().bottom <= self.bar.getBoundingClientRect().bottom;
    // The Table tab has no score bar (owner, 2026-11-30).
    if (self.tab === "stats") on = true;
    else if (self.tab === "summary" && self.head.childElementCount > 0) on = under(self.head);
    // Lineups has the teams on its pitch: the bar comes once the pitch has
    // gone under the tabs (owner, 2026-11-30).
    else if (self.tab === "lineups") on = under(self.panel.querySelector(".lvd-pitch"));
  }
  self.root.classList.toggle("has-mini", on);
}

function drawNote(self, state) {
  const meta = state.meta;
  if (!meta || !meta.stale || !meta.updatedAt) {
    self.note.textContent = "";
    self.note.hidden = true;
    return;
  }
  const ago = updatedAgo(meta.updatedAt, Date.now());
  self.note.textContent = t(ago.key, { n: ago.n });
  self.note.hidden = false;
}

// ---- the score at the top

function drawHead(self, data) {
  const { match, competition } = data;
  const parts = [];

  const comp = el("div", "lvd-comp");
  if (competition) comp.append(logo(competition.logo, 18, "lvd-comp-logo"), el("span", "lvd-comp-name", competition.name));
  if (match.round) comp.append(el("span", "lvd-comp-round", match.round));
  parts.push(comp);

  const status = matchStatus(match);
  const teams = el("div", "lvd-teams");
  const side = (which) => {
    const box = el("div", `lvd-side lvd-side--${which}`);
    const lost = match.phase === "finished" && match[which].winner === false;
    box.classList.toggle("is-loser", lost);
    box.append(logo(match[which].team.logo, 56, "lvd-crest"), el("span", "lvd-team-name", match[which].team.name));
    return box;
  };

  const center = el("div", "lvd-center");
  const started = Number.isInteger(match.home.score) && Number.isInteger(match.away.score);
  if (started) {
    const score = el("div", "lvd-score");
    score.append(el("span", null, scoreText(match.home)), el("span", "lvd-score-sep", "-"), el("span", null, scoreText(match.away)));
    score.setAttribute("aria-label", `${scoreText(match.home)} - ${scoreText(match.away)}`);
    center.append(score);
  } else {
    center.append(el("div", "lvd-kickoff", kickoffTime(match.kickoff, currentLang, self.tz)));
  }

  const state = el("div", "lvd-state");
  if (status.kickoff) {
    state.textContent = dateParts(localDate(match.kickoff, self.tz), currentLang).full;
  } else if (status.added) {
    state.append(document.createTextNode(status.minute), el("span", "lvd-added", status.added));
    state.setAttribute("aria-label", status.text);
  } else {
    state.textContent = status.text || t(status.key);
  }
  state.classList.toggle("is-live", status.live);
  center.append(state);
  teams.append(side("home"), center, side("away"));
  parts.push(teams);

  // Half-time and shoot-out scores, small, under the score.
  const extra = [];
  if (data.halfTime) extra.push(`${t("live_st_half_time")} ${data.halfTime.home} - ${data.halfTime.away}`);
  if (Number.isInteger(match.home.penalties) && Number.isInteger(match.away.penalties)) {
    extra.push(`${t("live_st_penalties")} ${match.home.penalties} - ${match.away.penalties}`);
  }
  if (extra.length > 0) parts.push(el("div", "lvd-extra", extra.join("  ·  ")));

  const scorers = drawScorers(match);
  if (scorers) parts.push(scorers);
  return parts;
}

// Who scored, under each team: "Ueda 62', 80'".
function drawScorers(match) {
  const goals = (match.events || []).filter((e) => e.type === "goal" || e.type === "penalty_goal" || e.type === "own_goal");
  if (goals.length === 0) return null;
  const box = el("div", "lvd-scorers");
  for (const which of ["home", "away"]) {
    const list = el("ul", `lvd-scorer-list lvd-scorer-list--${which}`);
    const byPlayer = new Map();
    for (const e of goals.filter((g) => g.side === which)) {
      const name = e.player || "";
      if (!byPlayer.has(name)) byPlayer.set(name, []);
      byPlayer.get(name).push(e);
    }
    for (const [name, events] of byPlayer) {
      const item = el("li", "lvd-scorer");
      const label = el("span", "lvd-scorer-name", surname(name, events[0].playerId));
      label.title = name;
      // "62', 90+2" with the added time small and red, as in the timeline.
      const times = el("span", "lvd-scorer-min");
      events.forEach((e, i) => {
        if (i > 0) times.append(", ");
        times.append(minuteNode(e));
        if (e.type === "penalty_goal") times.append(` (${t("live_pen_short")})`);
        if (e.type === "own_goal") times.append(` (${t("live_og_short")})`);
      });
      times.setAttribute("aria-label", events.map((e) => eventMinute(e)).join(", "));
      // The ball and the minutes next to the middle, the name outside: the
      // minutes stay in one place however long the name is.
      item.append(ball("lvd-scorer-icon"), times, label);
      list.append(item);
    }
    box.append(list);
  }
  return box;
}

// ---- Summary: what happened, and where and when

const EVENT_LOOK = {
  goal: { icon: "ball", label: "live_ev_goal" },
  penalty_goal: { icon: "ball", label: "live_ev_penalty_goal", note: "live_ev_penalty_goal" },
  own_goal: { icon: "ball", label: "live_ev_own_goal", note: "live_ev_own_goal", className: "is-own" },
  missed_penalty: { icon: "missed", label: "live_ev_missed_penalty", note: "live_ev_missed_penalty" },
  yellow_card: { icon: "card", label: "live_ev_yellow", className: "is-yellow" },
  red_card: { icon: "card", label: "live_ev_red", className: "is-red" },
  substitution: { icon: null, label: "live_ev_sub" },
  var: { icon: "var", label: "live_var_check" },
};

function drawSummary(self, data) {
  const { match } = data;
  const out = [];
  const events = (match.events || []).filter((e) => EVENT_LOOK[e.type]);

  if (events.length === 0) {
    out.push(message(t(match.phase === "scheduled" || match.phase === "unknown" ? "live_not_started" : "live_no_events")));
  } else {
    const list = el("ul", "lvd-card lvd-timeline");
    let halfDrawn = false;
    // Half-time comes after the first half's last event, once the match got there.
    const pastHalf = match.phase !== "live" || match.period !== "first_half";
    for (const e of events) {
      if (!halfDrawn && pastHalf && data.halfTime && (e.minute ?? 0) > 45) {
        list.append(divider(`${t("live_st_half_time")}  ${data.halfTime.home} - ${data.halfTime.away}`));
        halfDrawn = true;
      }
      list.append(drawEvent(e));
    }
    if (!halfDrawn && pastHalf && data.halfTime) {
      list.append(divider(`${t("live_st_half_time")}  ${data.halfTime.home} - ${data.halfTime.away}`));
    }
    if (match.phase === "finished") {
      const status = matchStatus(match);
      list.append(divider(`${t(status.key)}  ${scoreText(match.home)} - ${scoreText(match.away)}`));
    }
    out.push(list);
  }
  const table = drawTable(data);
  if (table) out.push(...table);
  return out;
}

// The two teams' places in their competition's table, under the events:
// place, crest, name, played, goal difference, points.
function drawTable(data) {
  const { table, competition } = data;
  if (!table || !table.rows || table.rows.length === 0) return null;
  const name = [competition?.name, table.name].filter(Boolean).join(" - ");
  const title = el("h2", "lvd-section-title lvd-table-title", t("live_table_title", { name }));

  const grid = el("table", "lvd-card lvd-table");
  const head = el("thead");
  const headRow = el("tr");
  const th = (text, long, className) => {
    const cell = el("th", className, text);
    cell.scope = "col";
    if (long) { cell.title = long; cell.setAttribute("aria-label", long); }
    return cell;
  };
  headRow.append(
    th(t("live_col_rank"), t("live_col_rank_long"), "lvd-table-rank"),
    th(t("live_col_team"), null, "lvd-table-team"),
    th(t("live_col_played"), t("live_col_played_long"), "lvd-table-num"),
    th(t("live_col_gd"), t("live_col_gd_long"), "lvd-table-num"),
    th(t("live_col_pts"), t("live_col_pts_long"), "lvd-table-num lvd-table-pts"),
  );
  head.append(headRow);

  const body = el("tbody");
  for (const r of table.rows) {
    const row = el("tr");
    const team = el("td", "lvd-table-team");
    const inner = el("span", "lvd-table-team-inner");
    inner.append(logo(r.team.logo, 20, "lvd-table-crest"), el("span", "lvd-table-name", r.team.name));
    team.append(inner);
    const gd = r.goalDifference > 0 ? `+${r.goalDifference}` : String(r.goalDifference);
    row.append(
      el("td", "lvd-table-rank", String(r.rank)),
      team,
      el("td", "lvd-table-num", String(r.played)),
      el("td", "lvd-table-num", gd),
      el("td", "lvd-table-num lvd-table-pts", String(r.points)),
    );
    body.append(row);
  }
  grid.append(head, body);
  return [title, grid];
}

// ---- Table: the competition's whole table (owner, 2026-11-29)
//
// The team column stays in place while the numbers scroll sideways, as the
// Custom Leagues tables do on phones. The two teams of this match are
// highlighted; in a group stage their group comes first.

function ensureStandings(self, data) {
  const s = self.standings;
  const key = data.match.competition;
  if (!key || s.fetching) return;
  const old = s.status === "ready" && Date.now() - s.at > STANDINGS_REFRESH_MS;
  if (s.status !== "idle" && !old) return;
  if (s.status === "idle") s.status = "loading";
  s.fetching = true;
  api.fetchStandings(key, data.season ?? null).then((result) => {
    if (result.ok) self.standings = { status: "ready", data: result.data, at: Date.now() };
    else if (result.error === "not_found") self.standings = { status: "none", data: null, at: Date.now() };
    else if (!self.standings.data) self.standings = { status: "error", data: null, at: Date.now() };
    if (self.tab === "table") draw(self, self.store.state);
  });
}

function drawStandings(self, data) {
  const s = self.standings;
  if (s.status === "idle" || s.status === "loading") return [skeletonRows()];
  if (s.status === "none") return [message(t("live_no_table"))];
  if (s.status === "error") {
    return [message(t("live_error"), t("live_retry"), () => {
      self.standings = { status: "idle", data: null, at: 0 };
      draw(self, self.store.state);
    })];
  }
  const ids = new Set([data.match.home.team.id, data.match.away.team.id]);
  const has = (table) => table.rows.some((r) => ids.has(r.team.id));
  const tables = [...s.data.tables].sort((a, b) => Number(has(b)) - Number(has(a)));
  // Only the views the data allows (an older copy has no home and away).
  const rows = tables.flatMap((table) => table.rows);
  const can = {
    all: true,
    home: rows.some((r) => r.home),
    away: rows.some((r) => r.away),
    form: rows.some((r) => Array.isArray(r.form) && r.form.length > 0),
  };
  if (!can[self.tableView]) self.tableView = "all";
  const views = TABLE_VIEWS.filter((v) => can[v.key]);
  const out = [];
  if (views.length > 1) out.push(drawTableViews(self, views));
  const columns = self.tableView === "form" ? FORM_COLUMNS : STANDING_COLUMNS;
  for (const table of tables) {
    if (table.name) out.push(el("h2", "lvd-section-title", table.name));
    out.push(drawStandingsTable(tableView(table, self.tableView), ids, columns));
  }
  return out;
}

// All, Home, Away and Form above the table (owner, 2026-11-30).
const TABLE_VIEWS = [
  { key: "all", label: "live_table_all" },
  { key: "home", label: "live_table_home" },
  { key: "away", label: "live_table_away" },
  { key: "form", label: "live_col_form" },
];

function drawTableViews(self, views) {
  const bar = el("div", "lvd-seg lvd-views");
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", t("live_table_tab"));
  for (const view of views) {
    const button = el("button", "lvd-seg-button", t(view.label));
    button.type = "button";
    button.setAttribute("aria-pressed", String(view.key === self.tableView));
    button.addEventListener("click", () => {
      if (self.tableView === view.key) return;
      self.tableView = view.key;
      draw(self, self.store.state);
      self.panel.querySelector('.lvd-views [aria-pressed="true"]')?.focus({ preventScroll: true });
    });
    bar.append(button);
  }
  return bar;
}

// One table as a view shows it. Home and away tables count their own points
// (3 a win, 1 a draw) and are ordered by points, goal difference, goals
// scored; the form table by the points of the last five games. Ties keep the
// order of the full table.
function tableView(table, view) {
  if (view === "all") return table;
  let rows;
  if (view === "form") {
    rows = table.rows.map((r) => {
      const form = (r.form || []).slice(-5);
      const won = form.filter((x) => x === "W").length;
      const drawn = form.filter((x) => x === "D").length;
      return { rank: r.rank, team: r.team, form, won, points: won * 3 + drawn };
    });
    rows.sort((a, b) => b.points - a.points || b.won - a.won || a.rank - b.rank);
  } else {
    rows = table.rows.map((r) => {
      const g = r[view] || {};
      const n = (v) => (Number.isFinite(v) ? v : 0);
      const won = n(g.won);
      const drawn = n(g.drawn);
      const goalsFor = n(g.goalsFor);
      const goalsAgainst = n(g.goalsAgainst);
      return {
        rank: r.rank, team: r.team, played: n(g.played), won, drawn, lost: n(g.lost),
        goalsFor, goalsAgainst, goalDifference: goalsFor - goalsAgainst, points: won * 3 + drawn,
      };
    });
    rows.sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference
      || b.goalsFor - a.goalsFor || a.rank - b.rank);
  }
  return { ...table, rows: rows.map((r, i) => ({ ...r, rank: i + 1 })) };
}

// The form table: the last five results only (owner, 2026-11-30); it is
// still ordered by the points they bring.
const FORM_COLUMNS = [
  { key: "form", label: "live_col_form", long: "live_col_form_long" },
];

// P, GD and PTS first, in view next to the names; the rest are reached by
// scrolling (owner, 2026-11-29). No form here: it has a view of its own
// (owner, 2026-11-30).
const STANDING_COLUMNS = [
  { key: "played", label: "live_col_played", long: "live_col_played_long" },
  { key: "goalDifference", label: "live_col_gd", long: "live_col_gd_long" },
  { key: "points", label: "live_col_pts", long: "live_col_pts_long" },
  { key: "won", label: "live_col_won", long: "live_col_won_long" },
  { key: "drawn", label: "live_col_drawn", long: "live_col_drawn_long" },
  { key: "lost", label: "live_col_lost", long: "live_col_lost_long" },
  { key: "goalsFor", label: "live_col_gf", long: "live_col_gf_long" },
  { key: "goalsAgainst", label: "live_col_ga", long: "live_col_ga_long" },
];

function drawStandingsTable(table, ids, columns) {
  const valueText = (r, key) => {
    const value = r[key];
    return key === "goalDifference" && value > 0 ? `+${value}` : String(value ?? "");
  };

  // What is drawn: the team column on the left; the numbers on the right in
  // one strip that moves sideways as a whole, its header strip with it
  // (owner, 2026-11-29). The page itself scrolls up and down as usual, and
  // the header row stays pinned under the tabs.
  const card = el("div", "lvd-card lvd-st-card");
  const grid = el("div", "lvd-st-grid");
  grid.setAttribute("aria-hidden", "true");

  // "#" over the places and "Team" over the names (owner, 2026-11-30): the
  // same layout as a row, with an empty space where the crest is.
  const headLeft = el("div", "lvd-st-hl lvd-st-th");
  const headInner = el("span", "lvd-st-team-inner");
  const crestSpace = el("span", "lvd-st-crest-space");
  headInner.append(el("span", "lvd-st-rank", t("live_col_rank")), crestSpace, el("span", null, t("live_col_team")));
  headLeft.append(headInner);
  const headClip = el("div", "lvd-st-clip lvd-st-hc");
  const headStrip = el("div", "lvd-st-strip");
  const headRow = el("div", "lvd-st-row lvd-st-headrow");
  for (const c of columns) {
    const cell = el("span", `lvd-st-c c-${c.key} lvd-st-th`, t(c.label));
    cell.title = t(c.long);
    headRow.append(cell);
  }
  headStrip.append(headRow);
  headClip.append(headStrip);

  const bodyLeft = el("div", "lvd-st-bl");
  const bodyClip = el("div", "lvd-st-clip");
  const bodyStrip = el("div", "lvd-st-strip");
  for (const r of table.rows) {
    const mine = ids.has(r.team.id) ? " is-match" : "";
    const left = el("div", `lvd-st-row lvd-st-team-row${mine}`);
    const inner = el("span", "lvd-st-team-inner");
    inner.append(el("span", "lvd-st-rank", String(r.rank)), logo(r.team.logo, 20, "lvd-table-crest"), el("span", "lvd-st-name", r.team.name));
    left.append(inner);
    bodyLeft.append(left);

    const right = el("div", `lvd-st-row${mine}`);
    for (const c of columns) {
      if (c.key === "form") {
        const marks = el("span", `lvd-st-c c-form lvd-st-form-marks`);
        // The latest five, oldest first, as the provider gives them.
        for (const result of (r.form || []).slice(-5)) {
          const mark = el("span", `lvd-st-result is-${result.toLowerCase()}`, t(`live_form_${result}`));
          mark.title = t(`live_form_${result}_long`);
          marks.append(mark);
        }
        right.append(marks);
      } else {
        right.append(el("span", `lvd-st-c c-${c.key}`, valueText(r, c.key)));
      }
    }
    bodyStrip.append(right);
  }
  bodyClip.append(bodyStrip);
  grid.append(headLeft, headClip, bodyLeft, bodyClip);

  // What is read out: the same table as a real table, unseen.
  const sr = el("table", "lv-sr");
  const srHead = el("tr");
  srHead.append(el("th", null, `${t("live_col_rank_long")}, ${t("live_col_team")}`));
  for (const c of columns) srHead.append(el("th", null, t(c.long)));
  sr.append(srHead);
  for (const r of table.rows) {
    const row = el("tr");
    row.append(el("td", null, `${r.rank} ${r.team.name}`));
    for (const c of columns) {
      row.append(el("td", null, c.key === "form" ? (r.form || []).map((x) => t(`live_form_${x}_long`)).join(", ") : valueText(r, c.key)));
    }
    sr.append(row);
  }

  card.append(grid, sr);
  sideScroll(card, grid, [headStrip, bodyStrip], bodyClip);
  return card;
}

// Sideways scrolling of the numbers, done here rather than by the browser:
// the header strip and the rows get the very same position in the same
// frame, so they never drift apart, and they stop at both ends (no rubber
// band). The browser keeps the up-and-down scrolling of the page
// (touch-action: pan-y), so a swipe moves one way only.
function sideScroll(card, area, strips, clip) {
  let x = 0;
  let v = 0;
  let frame = 0;
  let drag = null;
  const max = () => Math.max(0, strips[1].scrollWidth - clip.clientWidth);
  const put = (next) => {
    x = Math.min(max(), Math.max(0, next));
    for (const strip of strips) strip.style.transform = `translate3d(${-x}px, 0, 0)`;
  };
  const stop = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };
  // A flick carries on and slows down, as native scrolling does.
  const glide = () => {
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(now - last, 32);
      last = now;
      v *= Math.pow(0.95, dt / 16);
      put(x + v * dt);
      frame = Math.abs(v) > 0.02 && x > 0 && x < max() ? requestAnimationFrame(step) : 0;
    };
    frame = requestAnimationFrame(step);
  };
  // A drag anywhere on the table moves the numbers, the team names included.
  area.addEventListener("pointerdown", (e) => {
    stop();
    v = 0;
    drag = { id: e.pointerId, from: e.clientX, start: x, lastX: e.clientX, lastT: e.timeStamp };
    if (e.pointerType === "mouse") area.setPointerCapture(e.pointerId);
  });
  area.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dt = e.timeStamp - drag.lastT;
    if (dt > 0) v = 0.8 * ((drag.lastX - e.clientX) / dt) + 0.2 * v;
    drag.lastX = e.clientX;
    drag.lastT = e.timeStamp;
    put(drag.start + (drag.from - e.clientX));
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const idle = e.timeStamp - drag.lastT;
    drag = null;
    if (e.type === "pointerup" && idle < 80 && Math.abs(v) > 0.05) glide();
  };
  area.addEventListener("pointerup", end);
  area.addEventListener("pointercancel", end);
  // Trackpads and Shift + wheel on computers.
  area.addEventListener("wheel", (e) => {
    const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0);
    if (!dx || Math.abs(dx) < Math.abs(e.deltaY) * (e.shiftKey ? 0 : 1)) return;
    e.preventDefault();
    stop();
    put(x + dx);
  }, { passive: false });
  // After a resize the end may have moved.
  card.lvdClamp = () => put(x);
}

// ---- Info: when and where, as iOS lists it: a label and its value per row

function drawInfo(self, data) {
  const { match } = data;
  const info = el("dl", "lvd-card lvd-info");
  // Each row is a small picture and its value (owner, 2026-11-29); the word
  // stays for screen readers and as a tooltip.
  const row = (iconName, label, value) => {
    if (!value) return;
    const line = el("div", "lvd-info-row");
    const term = el("dt", "lvd-info-term");
    term.title = label;
    term.append(icon(INFO_ICONS[iconName], "lvd-info-icon", { strokeWidth: 1.7 }), el("span", "lv-sr", label));
    line.append(term, el("dd", null, value));
    info.append(line);
  };
  row("kickoff", t("live_kickoff"), kickoffDateTime(match.kickoff, currentLang, self.tz));
  if (data.venue) row("venue", t("live_venue"), [data.venue.name, data.venue.city].filter(Boolean).join(", "));
  row("referee", t("live_referee"), data.referee);
  return [info];
}

function divider(text) {
  const item = el("li", "lvd-divider");
  item.append(el("span", null, text));
  return item;
}

function drawEvent(e) {
  const look = EVENT_LOOK[e.type];
  const item = el("li", `lvd-event lvd-event--${e.side}`);
  const what = el("div", "lvd-event-what");
  const iconClass = `lvd-event-icon ${look.className || ""}`.trim();
  const mark = look.icon === "ball" || look.icon === "missed"
    ? ball(iconClass, { missed: look.icon === "missed" })
    // A card is drawn on its own size (no empty room at its sides), so it
    // can stand as close to the minute as the ball does.
    : look.icon === "card" ? icon(ICONS.card, iconClass, { viewBox: "7 4 10 16" })
    // VAR is written, not drawn: a small "VAR" tag (the same in every language).
    : look.icon === "var" ? varTag(iconClass)
    : look.icon ? icon(ICONS[look.icon], iconClass, { strokeWidth: 1.8 }) : null;
  const text = el("div", "lvd-event-text");

  let lines;
  let label;
  if (e.type === "substitution") {
    // Only the small arrows by the names (no separate icon), on the side of
    // the names that faces the minute (owner, 2026-11-29).
    const named = (className, arrow, arrowClass, name, id) => {
      // The name is shortened with "..." when it is long; the arrow stays.
      const line = el("span", `${className} lvd-event-line`);
      const sign = icon(arrow, `lvd-arrow ${arrowClass}`, { strokeWidth: 2.4 });
      const words = nameEl("lvd-event-name", name || "", id);
      if (e.side === "home") line.append(words, sign);
      else line.append(sign, words);
      return line;
    };
    lines = [
      named("lvd-event-main", ICONS.up, "is-on", e.player, e.playerId),
      named("lvd-event-sub", ICONS.down, "is-off", e.playerOff, e.playerOffId),
    ];
    label = t("live_ev_sub_aria", { on: e.player || "", off: e.playerOff || "" });
  } else {
    const note = e.type === "var"
      ? (e.detail ? t(`live_var_${e.detail}`) : t("live_var_check"))
      : look.note ? t(look.note) : null;
    lines = [e.player ? nameEl("lvd-event-main", e.player, e.playerId) : el("span", "lvd-event-main", t(look.label))];
    // The passer's name alone under the scorer (no "Assist:" word, owner);
    // screen readers still hear "Assist".
    if (e.assist) lines.push(nameEl("lvd-event-sub", e.assist));
    else if (note) lines.push(el("span", "lvd-event-sub", note));
    const said = e.assist ? t("live_assist", { name: e.assist }) : note;
    label = [t(look.label), e.player, said && said !== t(look.label) ? said : null].filter(Boolean).join(", ");
  }
  text.append(...lines);
  // A short line from the minute to the event, on the event's side.
  const link = el("span", "lvd-event-link");
  link.setAttribute("aria-hidden", "true");
  if (e.type === "substitution") what.append(link, text);
  else what.append(link, mark, text);

  const minute = el("span", "lvd-event-min");
  minute.append(minuteNode(e, { fixed: true }));
  item.setAttribute("aria-label", `${eventMinute(e)} ${label}`);
  // The minute sits in the middle: home events to its left, away to its right.
  const empty = el("div", "lvd-event-what");
  if (e.side === "home") item.append(what, minute, empty);
  else item.append(empty, minute, what);
  return item;
}

function varTag(className) {
  const tag = el("span", `${className} lvd-var`, "VAR");
  tag.setAttribute("aria-hidden", "true");
  return tag;
}

// ---- Line-ups: the pitch, then substitutes and coaches

function drawLineups(data) {
  const { lineups, match } = data;
  if (!lineups || (!lineups.home && !lineups.away)) {
    const later = match.phase === "scheduled" || match.phase === "unknown";
    return [message(t(later ? "live_lineups_later" : "live_no_lineups")), ...drawMissing(data)];
  }
  const out = [];
  const card = el("div", "lvd-card lvd-lineup");
  const label = (which) => {
    const line = el("div", `lvd-pitch-label lvd-pitch-label--${which}`);
    const team = match[which].team;
    line.append(logo(team.logo, 22, "lvd-pitch-crest"), el("span", "lvd-pitch-team", team.name));
    const formation = lineups[which]?.formation;
    if (formation) line.append(el("span", "lvd-pitch-formation", formation));
    return line;
  };

  const pitch = el("div", "lvd-pitch");
  const lines = el("div", "lvd-pitch-lines");
  lines.innerHTML = PITCH_LINES; // fixed drawing above, no outside data
  pitch.append(lines);
  for (const which of ["home", "away"]) {
    for (const player of placed(lineups[which]?.starters || [], which)) pitch.append(drawPlayer(player, which));
  }
  card.append(label("home"), pitch, label("away"));
  out.push(card);

  // Substitutes, side by side.
  const subs = el("div", "lvd-card lvd-bench");
  for (const which of ["home", "away"]) {
    const column = el("div", `lvd-bench-side lvd-bench-side--${which}`);
    // No team heading: the score bar above shows the teams, home on the
    // left as here (owner, 2026-11-29). Screen readers still get the name.
    column.setAttribute("aria-label", match[which].team.name);
    const list = el("ul", "lvd-bench-list");
    for (const p of lineups[which]?.substitutes || []) {
      // The photo with its signs on the corners, as on the pitch; under the
      // name, the shirt number and the position (owner, 2026-11-29).
      const item = el("li", "lvd-bench-player");
      const photo = face(p.photo);
      cornerMarks(photo, p);
      const text = el("span", "lvd-bench-text");
      text.append(el("span", "lvd-bench-name", p.name));
      const meta = [Number.isInteger(p.number) ? String(p.number) : "", p.position ? t(`live_pos_${p.position}`) : ""]
        .filter(Boolean).join(" ");
      if (meta) text.append(el("span", "lvd-bench-meta", meta));
      item.append(photo, text);
      list.append(item);
    }
    column.append(list);
    const coach = lineups[which]?.coach;
    if (coach) {
      const line = el("div", "lvd-coach");
      const text = el("span", "lvd-coach-text");
      text.append(el("span", "lvd-coach-label", t("live_coach")), el("span", "lvd-coach-name", coach));
      line.append(face(lineups[which].coachPhoto), text);
      column.append(line);
    }
    subs.append(column);
  }
  out.push(...drawSubstitutions(match), el("h2", "lvd-section-title", t("live_substitutes")), subs, ...drawMissing(data));
  return out;
}

function substitutionsOf(match) {
  return (match.events || []).filter((e) => e.type === "substitution");
}

// The substitutions made so far, above the substitutes (owner, 2026-11-29):
// the two teams side by side, each change with its minute, the player who
// came on and, under them, the one who went off. A long name shortens to
// "Y. Minteh", then ends in "...".
function drawSubstitutions(match) {
  const all = substitutionsOf(match);
  if (all.length === 0) return [];
  const card = el("div", "lvd-card lvd-bench lvd-subs");
  for (const which of ["home", "away"]) {
    const column = el("div", `lvd-bench-side lvd-bench-side--${which}`);
    column.setAttribute("aria-label", match[which].team.name);
    const list = el("ul", "lvd-bench-list");
    for (const e of all.filter((x) => x.side === which)) {
      const item = el("li", "lvd-subs-row");
      const names = el("span", "lvd-subs-names");
      const on = el("span", "lvd-subs-line lvd-subs-line--on");
      on.append(icon(ICONS.up, "lvd-subs-icon lvd-mark-on", { strokeWidth: 2.6 }), nameEl("lvd-subs-name", e.player || "", e.playerId));
      names.append(on);
      if (e.playerOff) {
        const off = el("span", "lvd-subs-line lvd-subs-line--off");
        off.append(icon(ICONS.down, "lvd-subs-icon lvd-mark-off", { strokeWidth: 2.6 }), nameEl("lvd-subs-name", e.playerOff, e.playerOffId));
        names.append(off);
      }
      const minute = el("span", "lvd-subs-min");
      minute.append(minuteNode(e, { fixed: true }));
      item.append(minute, names);
      list.append(item);
    }
    if (list.childElementCount === 0) list.append(el("li", "lvd-missing-none", "-"));
    column.append(list);
    card.append(column);
  }
  return [el("h2", "lvd-section-title", t("live_substitutions")), card];
}

// Injured, suspended and other players who miss the match, the two teams
// side by side like the substitutes. Nothing when the provider has no list.
function drawMissing({ missing, match }) {
  if (!missing) return [];
  const card = el("div", "lvd-card lvd-bench lvd-missing");
  for (const which of ["home", "away"]) {
    const column = el("div", `lvd-bench-side lvd-bench-side--${which}`);
    // No team heading: the score bar above shows the teams, home on the
    // left as here (owner, 2026-11-29). Screen readers still get the name.
    column.setAttribute("aria-label", match[which].team.name);
    const list = el("ul", "lvd-bench-list");
    for (const p of missing[which] || []) {
      const item = el("li", "lvd-missing-player");
      const text = el("span", "lvd-missing-text");
      const why = el("span", "lvd-missing-reason", missingReasonText(p));
      if (p.status === "doubtful") why.append(" · ", el("span", "lvd-missing-doubtful", t("live_missing_doubtful")));
      text.append(el("span", "lvd-missing-name", p.name), why);
      item.append(face(p.photo, { sign: missingSign(p) }), text);
      list.append(item);
    }
    if (!missing[which]?.length) list.append(el("li", "lvd-missing-none", "-"));
    column.append(list);
    card.append(column);
  }
  return [el("h2", "lvd-section-title", t("live_missing_title")), card];
}

function missingReasonText(p) {
  if (p.reason === "injury") return t(p.detail ? `live_injury_${p.detail}` : "live_missing_injury");
  if (p.reason === "suspension") return t(p.detail ? `live_missing_${p.detail}` : "live_missing_suspended");
  if (p.reason === "illness" || p.reason === "not_in_squad") return t(`live_missing_${p.reason}`);
  return t("live_missing_other");
}

// A red cross for an injury or an illness, the card for a suspension (red,
// or yellow for too many yellow cards); no sign otherwise (the reason line
// says it).
function missingSign(p) {
  if (p.reason === "injury" || p.reason === "illness") return icon(ICONS.cross, "lvd-missing-cross");
  if (p.reason === "suspension") {
    return icon(ICONS.card, `lvd-mark-card is-${p.detail === "yellow_cards" ? "yellow" : "red"}`, { viewBox: "4 2 16 20" });
  }
  return null;
}

// A player's (or coach's) picture in a circle. Without a picture, or when it
// fails to load, the circle shows the shirt number, or a plain figure when
// there is none. With a picture the number moves to a small badge at the
// bottom right; `sign` (an injury, a card) takes that place instead.
// The starters' photos (owner, 2026-11-30: the pitch should show them at
// once on phones). Once the match has its line-ups, they are fetched while
// the visitor is still on another tab, a little after the screen has
// settled, so Lineups opens with them already in the browser's cache. Only
// the 22 on the pitch (about 23 KB each); the bench and the injured load when
// scrolled to.
function warmPitchPhotos(self, lineups) {
  const urls = ["home", "away"].flatMap((which) => (lineups?.[which]?.starters || []).map((p) => p.photo)).filter(Boolean);
  const key = urls.join(" ");
  if (!key || self.warmedPhotos === key) return;
  self.warmedPhotos = key;
  const fetchAll = () => {
    if (!self.root.isConnected) return;
    // Kept on the view so they are not dropped before they finish.
    self.warmImages = urls.map((url) => {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      return img;
    });
  };
  // Straight away when Lineups is the tab in view; otherwise when idle.
  if (self.tab === "lineups") fetchAll();
  else if ("requestIdleCallback" in window) requestIdleCallback(fetchAll, { timeout: 1500 });
  else setTimeout(fetchAll, 600);
}

function face(photo, { number = null, sign = null, className = "", eager = false } = {}) {
  const box = el("span", `lvd-face${className ? ` ${className}` : ""}`);
  if (Number.isInteger(number)) box.append(el("span", "lvd-face-num", String(number)));
  else box.classList.add("is-plain");
  if (sign) {
    const holder = el("span", "lvd-face-sign");
    holder.append(sign);
    box.append(holder);
  }
  if (photo) {
    const img = document.createElement("img");
    img.className = "lvd-face-photo";
    img.alt = "";
    img.width = 72;
    img.height = 72;
    // The pitch's photos are in view as soon as Lineups opens: asked for at
    // once and first. The lists below them wait until they come into view.
    img.loading = eager ? "eager" : "lazy";
    if (eager) img.fetchPriority = "high";
    img.decoding = "async";
    img.src = photo;
    img.addEventListener("error", () => { img.remove(); box.classList.remove("has-photo"); }, { once: true });
    box.classList.add("has-photo");
    box.prepend(img);
  }
  return box;
}

// Where each starter stands, as shares of the pitch: the home team in the
// top half (left half on wide screens), the away team in the other.
function placed(starters, which) {
  const rows = new Map();
  for (const p of starters) {
    if (!p.grid) continue;
    if (!rows.has(p.grid.row)) rows.set(p.grid.row, []);
    rows.get(p.grid.row).push(p);
  }
  const lineCount = Math.max(...rows.keys(), 1);
  const out = [];
  for (const [row, players] of rows) {
    players.sort((a, b) => a.grid.col - b.grid.col);
    // The goalkeeper near the goal line (5%); the other lines spread evenly
    // from 14% to 44%, just short of halfway. The goalkeeper needs less room
    // than a line of players with photos, names and signs above and below.
    const depth = row === 1 ? 5 : lineCount <= 2 ? 14 : 14 + ((row - 2) * 30) / (lineCount - 2);
    players.forEach((p, i) => {
      const across = ((i + 0.5) / players.length) * 100;
      out.push({
        ...p,
        // Facing each other: what is one team's left is the other's right.
        x: which === "home" ? 100 - across : across,
        y: which === "home" ? depth : 100 - depth,
        keeper: row === 1,
      });
    });
  }
  return out;
}

// When an event happened, with added time as a small red "+2" at the top
// right of the minute's last digit ("90" then "+2", in the place of the
// minute mark).
//
// `fixed`: for the timeline's minute column. The minute keeps the same width
// with or without added time ("45'" and "45+2" take the same room, the "+2"
// drawn over the place of the minute mark), so the digits stand in the same
// place on every row.
function minuteNode(e, { fixed = false } = {}) {
  const parts = eventMinuteParts(e);
  if (!fixed) {
    if (!parts.added) return document.createTextNode(parts.minute);
    const box = document.createDocumentFragment();
    box.append(parts.minute.replace(/'$/, ""), el("sup", "lvd-event-added", parts.added));
    return box;
  }
  const box = el("span", "lvd-min");
  box.append(el("span", "lvd-min-num", parts.minute.replace(/'$/, "")));
  const mark = el("span", parts.added ? "lvd-min-mark has-added" : "lvd-min-mark", "'");
  if (parts.added) mark.append(el("sup", "lvd-event-added", parts.added));
  box.append(mark);
  return box;
}

// A player's name that becomes "A. Pavlović" when the whole name does not
// fit (fitNames, once the panel is on screen), then ends in "..." if even
// that is too long.
function nameEl(className, name, id = null) {
  const node = el("span", className, name);
  const short = (id && lineupNames.get(id)) || initialName(name);
  if (short !== name) node.dataset.short = short;
  node.title = name;
  return node;
}

// A player's name on the pitch must not cross its side lines (owner,
// 2026-11-29): too wide, it becomes "D. Mella", then "Mella".
// Each name on the pitch gets its own share of its row (owner, 2026-11-30:
// in a row of five, names ran into each other): from the side line, or
// halfway to the player on its left, to halfway to the player on its right.
// A name that does not fit takes its shorter forms ("Teun Koopmeiners" ->
// "T. Koopmeiners" -> "Koopmeiners"), then is cut with dots; one that fits
// but sticks out is moved inward, within its share.
const NAME_GAP = 6;

function fitPitchNames(root) {
  const pitch = root.querySelector(".lvd-pitch");
  if (!pitch) return;
  const box = pitch.getBoundingClientRect();
  if (box.width === 0) return;
  // A name may reach the edge of the grass in a crowded row, rather than be
  // cut.
  const sideLeft = box.left + 3;
  const sideRight = box.right - 3;
  const players = [...pitch.querySelectorAll(".lvd-player")].map((node) => {
    const disc = node.querySelector(".lvd-player-disc").getBoundingClientRect();
    return { label: node.querySelector(".lvd-player-name"), x: disc.left + disc.width / 2, y: disc.top + disc.height / 2 };
  });
  // The letters themselves, not the label's box.
  const textWidth = (label) => {
    const range = document.createRange();
    range.selectNodeContents(label);
    return range.getBoundingClientRect().width;
  };
  // First every name back to its full form, and how much room it would
  // take where it stands (moved inward at the grass's edge).
  for (const p of players) {
    const label = p.label;
    p.nameNode = label && label.querySelector(".lvd-player-text");
    if (!p.nameNode) continue;
    // Start again from the full name (the pitch may have been resized).
    p.nameNode.textContent = label.dataset.full || p.nameNode.textContent;
    label.style.transform = "";
    label.style.maxWidth = "";
    label.classList.remove("is-tight");
    const width = textWidth(label);
    p.from = Math.max(sideLeft, Math.min(p.x - width / 2, sideRight - width));
    p.to = p.from + width;
  }
  for (const p of players) {
    const label = p.label;
    const nameNode = p.nameNode;
    if (!nameNode) continue;
    let left = sideLeft;
    let right = sideRight;
    for (const q of players) {
      // Neighbours: the players whose names sit at the same height. Each
      // name may go halfway to its neighbour, or further when the
      // neighbour's own name (a short one) leaves room (owner, 2026-11-30:
      // a row of five should show its names in full).
      if (q === p || !q.nameNode || Math.abs(q.y - p.y) > 16) continue;
      const half = (p.x + q.x) / 2;
      if (q.x < p.x) left = Math.max(left, Math.min(half + NAME_GAP / 2, q.to + NAME_GAP));
      else right = Math.min(right, Math.max(half - NAME_GAP / 2, q.from - NAME_GAP));
    }
    const room = Math.max(0, right - left);
    // Its share, not the player's box, is what limits it.
    label.style.maxWidth = `${Math.floor(room)}px`;
    // Only forms shorter than the one shown: "Koopmeiners" must not become
    // "T. Koopmeiners".
    for (const next of [label.dataset.short, label.dataset.shorter]) {
      if (textWidth(label) <= room) break;
      if (next && next.length < nameNode.textContent.length) nameNode.textContent = next;
    }
    // Still too long: a size smaller before any dots.
    if (textWidth(label) > room) label.classList.add("is-tight");
    // Centred under the photo; moved inward if it sticks out of its share.
    const rect = label.getBoundingClientRect();
    if (rect.right > right) label.style.transform = `translateX(${Math.floor(right - rect.right)}px)`;
    else if (rect.left < left) label.style.transform = `translateX(${Math.ceil(left - rect.left)}px)`;
  }
}

function fitNames(root) {
  // Names on the pitch have their own fitting (fitPitchNames).
  for (const node of root.querySelectorAll("[data-short]:not(.lvd-player-name)")) {
    if (node.scrollWidth > node.clientWidth + 1) node.textContent = node.dataset.short;
  }
}

// "Dayot Upamecano" -> "Upamecano": the name a score line uses.
function surname(name, id) {
  return familyName(lineupNames.get(id) || name);
}

// The line-ups' own short names ("D. Olmo"), by player id: the safest short
// form of a player's name. Filled from the answer before anything is drawn.
let lineupNames = new Map();

function namesFrom(lineups) {
  const names = new Map();
  for (const side of [lineups?.home, lineups?.away]) {
    for (const p of [...(side?.starters || []), ...(side?.substitutes || [])]) {
      if (p.id && p.name) names.set(p.id, p.name);
    }
  }
  return names;
}

// "B. Özer" -> "Özer"; a single name stays as it is.
function shortName(name) {
  const parts = String(name || "").trim().split(/\s+/);
  if (parts.length > 1 && /\.$/.test(parts[0])) return parts.slice(1).join(" ");
  return parts.length > 2 ? parts.slice(-1)[0] : parts.join(" ");
}

function drawPlayer(p, which) {
  const node = el("div", `lvd-player lvd-player--${which}${p.keeper ? " is-keeper" : ""}`);
  node.style.setProperty("--x", `${p.x}%`);
  node.style.setProperty("--y", `${p.y}%`);
  const disc = face(p.photo, { className: "lvd-player-disc", eager: true });
  cornerMarks(disc, p);
  // The shirt number before the name.
  const label = el("span", "lvd-player-name");
  if (Number.isInteger(p.number)) label.append(el("span", "lvd-player-num", String(p.number)));
  const text = el("span", "lvd-player-text", shortName(p.name));
  label.append(text);
  // Shorter forms for a name that would cross the pitch's side lines.
  label.dataset.full = text.textContent;
  label.dataset.short = initialName(p.name);
  label.dataset.shorter = familyName(initialName(p.name));
  node.append(disc, label);
  node.title = p.name;
  return node;
}

// Signs on a player's photo corners (owner, 2026-11-29): goals at the top
// right, a card at the top left, coming on or off at the bottom right.
function cornerMarks(photo, p) {
  const corner = (where, marks) => {
    const box = el("span", `lvd-player-marks lvd-player-marks--${where}`);
    appendMarks(box, marks, { withMinutes: false });
    if (box.childNodes.length > 0) photo.append(box);
  };
  corner("goals", { goals: p.goals, ownGoals: p.ownGoals });
  corner("card", { card: p.card });
  corner("subs", { offAt: p.offAt, onAt: p.onAt });
}

// Small signs of what a player did: goals, a card, coming on or off.
// An arrow drawn twice: a dark edge under it (shown on the pitch only, like
// the cards' edge), then the arrow itself.
const arrow = (paths) => `<g class="lvd-mark-edge">${paths}</g>${paths}`;

function appendMarks(box, p, { withMinutes }) {
  // One ball, and a small count when there are more (owner, 2026-11-29).
  const goals = (count, className) => {
    if (!count) return;
    if (count === 1) { box.append(ball(className)); return; }
    // More than one: the count sits on the ball, in a small red badge.
    const holder = el("span", "lvd-mark-goals");
    holder.append(ball(className), el("span", "lvd-mark-count", String(count)));
    box.append(holder);
  };
  goals(p.goals || 0, "lvd-mark lvd-mark-goal");
  goals(p.ownGoals || 0, "lvd-mark lvd-mark-goal is-own");
  // The card fills more of its small circle (a tighter drawing area).
  if (p.card) box.append(icon(ICONS.card, `lvd-mark lvd-mark-card is-${p.card}`, { viewBox: "4 2 16 20" }));
  if (Number.isInteger(p.offAt)) {
    box.append(icon(arrow(ICONS.down), "lvd-mark lvd-mark-off", { strokeWidth: 2.6 }));
    if (withMinutes) box.append(el("span", "lvd-mark-min", `${p.offAt}'`));
  }
  if (Number.isInteger(p.onAt)) {
    box.append(icon(arrow(ICONS.up), "lvd-mark lvd-mark-on", { strokeWidth: 2.6 }));
    if (withMinutes) box.append(el("span", "lvd-mark-min", `${p.onAt}'`));
  }
}

// ---- Statistics: both teams' numbers with a bar each

function drawStats(data) {
  const { statistics, match } = data;
  if (!statistics || statistics.length === 0) {
    const later = match.phase === "scheduled" || match.phase === "unknown";
    return [message(t(later ? "live_stats_later" : "live_no_stats"))];
  }
  // No crests on top: the score bar above shows the teams (owner, 2026-11-29).
  const card = el("div", "lvd-card lvd-stats");

  for (const stat of statistics) {
    const label = t(`live_stat_${stat.key}`);
    // A statistic this page does not know yet is left out (it has no name).
    if (label === `live_stat_${stat.key}`) continue;
    const shares = statShares(stat);
    const lead = shares.home === shares.away ? "none" : shares.home > shares.away ? "home" : "away";
    const row = el("div", `lvd-stat${stat.key === "possession" ? " lvd-stat--split" : ""}`);
    const home = el("span", `lvd-stat-value${lead === "home" ? " is-lead" : ""}`, statText(stat, "home", currentLang));
    const away = el("span", `lvd-stat-value${lead === "away" ? " is-lead" : ""}`, statText(stat, "away", currentLang));
    row.append(home, el("span", "lvd-stat-label", label), away);

    const bars = el("div", "lvd-stat-bars");
    bars.setAttribute("aria-hidden", "true");
    if (stat.key === "possession") {
      const h = el("span", `lvd-bar-fill${lead === "home" ? " is-lead" : ""}`);
      const a = el("span", `lvd-bar-fill${lead === "away" ? " is-lead" : ""}`);
      h.style.flexGrow = String(shares.home || 0.5);
      a.style.flexGrow = String(shares.away || 0.5);
      bars.append(h, a);
    } else {
      for (const which of ["home", "away"]) {
        const track = el("span", `lvd-bar-track lvd-bar-track--${which}`);
        const fill = el("span", `lvd-bar-fill${lead === which ? " is-lead" : ""}`);
        fill.style.width = `${Math.round(shares[which] * 100)}%`;
        track.append(fill);
        bars.append(track);
      }
    }
    row.append(bars);
    card.append(row);
  }
  return [card];
}

// ---- loading and messages

function skeletonHead() {
  const box = el("div", "lvd-skel-head");
  box.setAttribute("aria-busy", "true");
  box.setAttribute("aria-label", t("live_loading"));
  return box;
}

function skeletonRows() {
  const box = el("div", "lvd-skel");
  for (let i = 0; i < 5; i++) box.append(el("div", "lv-skel-row"));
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
