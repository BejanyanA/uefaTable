// The day view: the opening screen of Live. Draws what the store holds and
// nothing else: the day switcher, the competitions and their matches.
//
// DOM only. What to show and when to refresh is decided by the API and kept
// by ../store.js; how values read is in ../format.js. Text reaches the page
// through textContent, never innerHTML: team names are outside data.

import { langMap, currentLang } from "../../modules/LanguageManager.js";
import * as api from "../api.js";
import {
  dateParts, daysInRange, isInPlay, kickoffTime, matchStatus, redCards,
  countryKey, scoreText, updatedAgo,
} from "../format.js";
import { activeTimeZone, TIMEZONE_EVENT } from "../settings.js";
import { createDayStore } from "../store.js";
import { el, logo } from "./dom.js";

const SKELETON_ROWS = 9;
// Competitions the visitor closed, remembered on this device.
const COLLAPSED_KEY = "live_collapsed_v1";
const MAX_COLLAPSED = 200;
const FLASH_MS = 2200;

const t = (key, vars) => {
  const text = (langMap[currentLang] && langMap[currentLang][key]) || langMap.en[key] || key;
  return vars ? text.replace(/\{(\w+)\}/g, (_, name) => (name in vars ? vars[name] : "")) : text;
};

// A country name in the visitor's language, or the API's name.
const country = (name) => {
  const key = countryKey(name);
  return (langMap[currentLang] && langMap[currentLang][key]) || langMap.en[key] || name;
};

let view = null;

// Show the day view inside `container`, for `date` ("2026-11-25") or today.
// `onOpenMatch(id, date | null, preview)` is called when the visitor opens a
// match, with what the list knows about it ({ match, competition });
// `matchLink(id, date | null)` gives that match's address for its link.
// `onPickDate(date | null)` is called when the visitor chooses another day;
// the caller puts it in the address and calls showDay again.
// `onOpenLeague(key, date | null, competition)` opens a competition's table
// (its name in the list is a link, `leagueLink(key, date | null)`), for
// competitions that have one.
export function showDay(container, { date = null, onPickDate, onOpenMatch, matchLink, onOpenLeague, leagueLink }) {
  if (!view || view.container !== container || !container.contains(view.root)) {
    hideDay();
    view = createView(container, onPickDate);
  }
  view.onPickDate = onPickDate;
  view.onOpenMatch = onOpenMatch;
  view.matchLink = matchLink;
  view.onOpenLeague = onOpenLeague;
  view.leagueLink = leagueLink;
  view.store.show(date);
}

// Stop refreshing and remove the view (the visitor left the tab).
export function hideDay() {
  if (!view) return;
  view.destroy();
  view = null;
}

function createView(container, onPickDate) {
  const root = el("div", "lv");
  // One row that stays in view: Live and All first, then the days.
  const top = el("div", "lv-bar");
  const filters = el("div", "lv-filters");
  const bar = el("div", "lv-daynav");
  top.append(filters, bar);
  const note = el("div", "lv-note");
  const list = el("div", "lv-list");
  const announcer = el("div", "lv-sr");
  announcer.setAttribute("aria-live", "polite");
  root.append(top, note, list, announcer);
  container.replaceChildren(root);

  const self = {
    container, root, onPickDate,
    // "live" | "all". Live is pressed when the screen opens (the owner's
    // choice), so the matches in play come first. A day with nothing in play
    // opens with all its matches instead of an empty screen. Once the visitor
    // taps the button, their choice is kept.
    filter: "live",
    filterChosen: false,
    filterDay: null,
    rows: new Map(),     // match id -> { node, parts }
    groups: new Map(),   // competition key -> { section, button, live, total, sr }
    collapsed: readCollapsed(),
    drawnKey: "",        // what the list currently shows, to know when to rebuild
    store: null,
    destroy() {},
  };

  let storage = null;
  try { storage = window.localStorage; } catch { /* private mode: no saved copy */ }

  // The day and the kick-off times follow the visitor's time zone: the
  // device's own, or the one chosen in the Live menu.
  const makeStore = () => {
    self.tz = activeTimeZone();
    return createDayStore({
      api, tz: self.tz, storage,
      onChange: (state, change) => draw(self, state, change, { bar, note, filters, list, announcer }),
    });
  };
  self.store = makeStore();

  const onTimeZone = () => {
    if (activeTimeZone() === self.tz) return;
    const date = self.store.state.requestedDate;
    self.store.stop();
    self.drawnKey = "";
    bar.dataset.key = "";
    self.store = makeStore();
    self.store.show(date);
  };
  document.addEventListener(TIMEZONE_EVENT, onTimeZone);

  const onVisibility = () => self.store.setVisible(document.visibilityState === "visible");
  const onLanguage = () => { self.drawnKey = ""; draw(self, self.store.state, {}, { bar, note, filters, list, announcer }); };
  const clock = setInterval(() => drawNote(self.store.state, note), 30000);
  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("app:language-changed", onLanguage);

  self.destroy = () => {
    self.store.stop();
    clearInterval(clock);
    document.removeEventListener("visibilitychange", onVisibility);
    document.removeEventListener("app:language-changed", onLanguage);
    document.removeEventListener(TIMEZONE_EVENT, onTimeZone);
    root.remove();
  };
  return self;
}

// ---------------------------------------------------------------- drawing

function draw(self, state, change, parts) {
  const { bar, note, filters, list, announcer } = parts;
  self.root.dataset.status = state.status;
  self.root.classList.toggle("is-switching", Boolean(state.switching));

  if (state.status === "ready" && !self.filterChosen) {
    const inPlay = state.data.live?.count || 0;
    if (self.filterDay !== state.data.date) {
      self.filterDay = state.data.date;
      self.filter = inPlay > 0 ? "live" : "all";
    } else if (self.filter === "live" && inPlay === 0) {
      // The last match in play just ended: show the whole day.
      self.filter = "all";
    }
  }

  drawDayBar(self, state, bar, parts);
  drawFilters(self, state, filters, parts);
  drawNote(state, note);

  if (state.status === "loading") {
    self.rows.clear();
    self.drawnKey = "";
    list.replaceChildren(skeleton());
    return;
  }
  if (state.status === "error") {
    self.rows.clear();
    self.drawnKey = "";
    list.replaceChildren(message(t("live_error"), t("live_retry"), () => self.store.retry()));
    return;
  }

  // The list is rebuilt only when what it shows changes (another day, another
  // language, a filter, matches added or removed). A score refresh touches
  // just the rows it concerns, so nothing moves under the finger.
  const groups = visibleGroups(state.data, self.filter);
  const key = [state.data.date, currentLang, self.filter, groups.map((g) => `${g.competition.key}:${g.matches.map((m) => m.id).join(",")}`).join("|")].join("#");
  if (key !== self.drawnKey) {
    self.drawnKey = key;
    self.rows.clear();
    self.groups.clear();
    if (groups.length === 0) {
      list.replaceChildren(message(t(self.filter === "live" ? "live_no_live_matches" : "live_no_matches"), null, null, { art: true }));
    } else {
      list.replaceChildren(...groups.map((group) => drawGroup(self, group)));
    }
    updateCounts(self, state.data);
    return;
  }

  for (const group of groups) {
    for (const match of group.matches) {
      const row = self.rows.get(match.id);
      if (row) updateRow(row, match, change.changedScores?.has(match.id), announcer, self.tz);
    }
  }
  updateCounts(self, state.data);
}

// ---------------------------------------------------------------- open / closed competitions

function readCollapsed() {
  try {
    const list = JSON.parse(localStorage.getItem(COLLAPSED_KEY) || "[]");
    return new Set(Array.isArray(list) ? list.filter((k) => typeof k === "string") : []);
  } catch {
    return new Set();
  }
}

function saveCollapsed(set) {
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...set].slice(-MAX_COLLAPSED)));
  } catch {
    // Storage blocked: the choice lasts until the page is reloaded.
  }
}

function setCollapsed(self, key, collapsed) {
  const group = self.groups.get(key);
  if (collapsed) self.collapsed.add(key);
  else self.collapsed.delete(key);
  saveCollapsed(self.collapsed);
  if (!group) return;
  group.section.classList.toggle("is-collapsed", collapsed);
  group.button.setAttribute("aria-expanded", String(!collapsed));
}

// "live / total" of every competition on screen, from the whole day (not only
// the matches the Live toggle leaves on screen).
function updateCounts(self, data) {
  if (!data || self.groups.size === 0) return;
  for (const group of data.groups) {
    const shown = self.groups.get(group.competition.key);
    if (!shown) continue;
    const live = group.matches.filter(isInPlay).length;
    const total = group.matches.length;
    const text = `${live}/${total}`;
    if (shown.text === text && shown.lang === currentLang) continue;
    shown.text = text;
    shown.lang = currentLang;
    shown.live.textContent = String(live);
    shown.live.classList.toggle("has-live", live > 0);
    shown.total.textContent = `/${total}`;
    shown.sr.textContent = t("live_count_title", { live, total });
  }
}

function visibleGroups(data, filter) {
  if (filter !== "live") return data.groups;
  return data.groups
    .map((g) => ({ ...g, matches: g.matches.filter(isInPlay) }))
    .filter((g) => g.matches.length > 0);
}

function drawDayBar(self, state, bar, viewParts) {
  const data = state.data;
  // Today's button reads "Today" and its date also while the Live button is
  // pressed (owner, 2026-11-30); it no longer turns into "Live". With Live
  // pressed no day looks picked: today, yesterday and tomorrow are just a
  // little lighter than the rest.
  const liveOn = Boolean(data) && self.filter === "live" && data.date === data.today;
  const key = data ? `${data.date}|${data.today}|${data.range.from}|${data.range.to}|${currentLang}|${liveOn}` : `none|${currentLang}`;
  if (bar.dataset.key === key) return;
  bar.dataset.key = key;
  if (!data) { bar.replaceChildren(); return; }

  // Picking a day shows all of its matches: live matches only exist now.
  const pick = (date) => {
    self.filter = "all";
    self.filterChosen = true;
    self.onPickDate(date === data.today ? null : date);
  };

  const prev = el("button", "lv-day-step", "‹");
  prev.type = "button";
  prev.setAttribute("aria-label", t("live_prev_day"));
  prev.disabled = !data.previousDate;
  prev.addEventListener("click", () => data.previousDate && pick(data.previousDate));

  const next = el("button", "lv-day-step", "›");
  next.type = "button";
  next.setAttribute("aria-label", t("live_next_day"));
  next.disabled = !data.nextDate;
  next.addEventListener("click", () => data.nextDate && pick(data.nextDate));

  // Every day the visitor may open, in one strip that scrolls sideways.
  // Only today is named; the others show their weekday.
  const strip = el("div", liveOn ? "lv-days is-live" : "lv-days");
  let current = null;
  const days = daysInRange(data.range);
  const todayIndex = days.indexOf(data.today);
  days.forEach((day, index) => {
    const parts = dateParts(day, currentLang);
    const isToday = day === data.today;
    // Yesterday and tomorrow a little lighter than the days further away.
    const near = todayIndex >= 0 && Math.abs(index - todayIndex) === 1;
    const button = el("button", "lv-day");
    button.type = "button";
    // One stop for the whole strip when moving with Tab; the arrow keys move
    // between days (see the keydown handler below).
    button.tabIndex = day === data.date ? 0 : -1;
    if (day === data.date) { button.setAttribute("aria-current", "date"); current = button; }
    if (isToday) button.classList.add("is-today");
    if (near) button.classList.add("is-near");
    button.setAttribute("aria-label", isToday ? `${t("live_today")}, ${parts.full}` : parts.full);
    button.append(el("span", "lv-day-name", isToday ? t("live_today") : parts.weekday), el("span", "lv-day-date", parts.dayMonth));
    button.addEventListener("click", () => {
      if (day !== data.date) { pick(day); return; }
      // Today, tapped while Live is pressed: all of today's matches
      // (owner, 2026-11-30), as if Live were released.
      if (self.filter === "live") {
        self.filter = "all";
        self.filterChosen = true;
        draw(self, self.store.state, {}, viewParts);
      }
    });
    strip.append(button);
  });

  // Jump further than the strip shows, with the device's own date picker.
  const jump = el("label", "lv-day-jump");
  jump.setAttribute("aria-label", t("live_pick_date"));
  jump.title = t("live_pick_date");
  const input = document.createElement("input");
  input.type = "date";
  input.min = data.range.from;
  input.max = data.range.to;
  input.value = data.date;
  input.addEventListener("change", () => {
    const value = input.value;
    if (value && value >= data.range.from && value <= data.range.to && value !== data.date) pick(value);
    else input.value = data.date;
  });
  jump.append(el("span", "lv-day-jump-icon"), input);
  // Desktop browsers open the picker only from its own small icon; ask for it.
  jump.addEventListener("click", () => { try { input.showPicker(); } catch { /* not supported: the input still works */ } });

  // Settings (favorites, time zone) at the right end of the row. Shown on
  // wide screens; phones have the same menu in the tab bar.
  const settingsBox = el("span", "lv-settings");
  const settings = el("button", "lv-settings-button");
  settings.type = "button";
  settings.setAttribute("aria-haspopup", "menu");
  settings.setAttribute("aria-expanded", "false");
  settings.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
  settings.append(el("span", null, t("live_settings")));
  settings.addEventListener("click", async () => {
    const { toggleLiveMenu } = await import("./liveMenu.js");
    toggleLiveMenu(settings);
  });
  settingsBox.append(settings);

  bar.replaceChildren(prev, strip, next, jump, settingsBox);

  // Left and right arrows: the day before or after; Home: today.
  strip.addEventListener("keydown", (e) => {
    const target = e.key === "ArrowLeft" ? data.previousDate
      : e.key === "ArrowRight" ? data.nextDate
      : e.key === "Home" ? data.today : undefined;
    if (target === undefined) return;
    e.preventDefault();
    if (!target || target === data.date) return;
    // Give the focus back once the new day is drawn (the bar is redrawn
    // once before that, still showing the old day).
    self.refocusDay = target;
    pick(target);
  });

  // Bring the selected day to the middle of the strip (the strip only, never
  // the page). Done after layout, when the sizes are known.
  if (current) {
    requestAnimationFrame(() => {
      strip.scrollLeft = current.offsetLeft - (strip.clientWidth - current.offsetWidth) / 2;
      // A day chosen with the arrow keys keeps the keyboard focus.
      if (self.refocusDay && self.refocusDay === data.date) {
        self.refocusDay = null;
        current.focus({ preventScroll: true });
      }
    });
  }
}

function drawFilters(self, state, filters, parts) {
  const key = `${self.filter}|${currentLang}|${state.status}`;
  if (filters.dataset.key === key) return;
  filters.dataset.key = key;
  if (state.status !== "ready") { filters.replaceChildren(); return; }

  // One toggle: pressed shows only the matches in play, released shows all.
  const live = el("button", "lv-filter", t("live_filter_live"));
  live.type = "button";
  live.setAttribute("aria-pressed", String(self.filter === "live"));
  live.addEventListener("click", () => {
    self.filter = self.filter === "live" ? "all" : "live";
    self.filterChosen = true;
    // Matches in play are today's: pressing Live on another day goes to today.
    if (self.filter === "live" && state.data.date !== state.data.today) {
      self.onPickDate(null);
      return;
    }
    draw(self, self.store.state, {}, parts);
  });
  filters.replaceChildren(live);
}

function drawNote(state, note) {
  if (state.status !== "ready" || !state.meta?.updatedAt) { note.textContent = ""; note.className = "lv-note"; return; }
  const ago = updatedAgo(state.meta.updatedAt, Date.now());
  // The API knows how long each kind of data stays fresh (matches not yet
  // started much longer than scores in play) and says when what it sent is
  // older than it should be. Only then is the age worth showing.
  // "Updated just now" would say nothing useful, so under a minute stays quiet.
  const old = Boolean(state.meta.stale) && (ago.n || 0) >= 1;
  note.className = old ? "lv-note is-old" : "lv-note";
  // Only say something when it matters: data that is old, or a failed refresh.
  note.textContent = old || state.error ? t(ago.key, { n: ago.n }) : "";
}

function drawGroup(self, group) {
  const { competition } = group;
  const key = competition.key;
  const collapsed = self.collapsed.has(key);
  const section = el("section", "lv-group");
  if (collapsed) section.classList.add("is-collapsed");

  // The heading is one button: tap it to open or close the competition.
  // A competition with a table (owner, 2026-11-30): its logo and name open
  // the table, and only the part on the right (count and chevron) opens and
  // closes the competition.
  const withTable = Boolean(competition.hasStandings && self.onOpenLeague);
  const head = el("h3", withTable ? "lv-group-head has-link" : "lv-group-head");
  const button = el("button", "lv-group-toggle");
  button.type = "button";
  button.setAttribute("aria-expanded", String(!collapsed));

  const names = el("span", "lv-group-names");
  names.append(el("span", "lv-group-name", competition.name));
  const place = competition.country ? country(competition.country.name) : (competition.featured ? "" : t("live_international"));
  if (place) names.append(el("span", "lv-group-country", place));

  // live / total, shown while closed. Screen readers get it in words.
  const count = el("span", "lv-group-count");
  count.setAttribute("aria-hidden", "true");
  const live = el("span", "lv-group-count-live");
  const total = el("span", "lv-group-count-total");
  count.append(live, total);
  const sr = el("span", "lv-sr");

  const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  chevron.setAttribute("class", "lv-group-chevron");
  chevron.setAttribute("viewBox", "0 0 24 24");
  chevron.setAttribute("fill", "none");
  chevron.setAttribute("stroke", "currentColor");
  chevron.setAttribute("stroke-width", "2.4");
  chevron.setAttribute("stroke-linecap", "round");
  chevron.setAttribute("stroke-linejoin", "round");
  chevron.setAttribute("aria-hidden", "true");
  chevron.innerHTML = '<path d="M6 9l6 6 6-6"/>';

  button.addEventListener("click", () => setCollapsed(self, key, !self.collapsed.has(key)));
  if (withTable) {
    const data = self.store.state.data;
    const date = data && data.date !== data.today ? data.date : null;
    const open = el("a", "lv-group-open");
    open.href = self.leagueLink ? self.leagueLink(key, date) : "#";
    open.append(logo(competition.logo, 20, "lv-group-logo"), names);
    open.addEventListener("click", (e) => {
      // New tab or window: leave it to the browser.
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      self.onOpenLeague?.(key, date, competition);
    });
    // The button shows no words of its own: screen readers hear the
    // competition's name, then the counts.
    button.append(el("span", "lv-sr", competition.name), count, sr, chevron);
    head.append(open, button);
  } else {
    button.append(logo(competition.logo, 20, "lv-group-logo"), names, count, sr, chevron);
    head.append(button);
  }

  const matches = el("ul", "lv-matches");
  matches.id = `lv-group-${key}`;
  button.setAttribute("aria-controls", matches.id);
  for (const match of group.matches) {
    const row = drawRow(self, match, competition);
    self.rows.set(match.id, row);
    matches.append(row.node);
  }
  section.append(head, matches);
  self.groups.set(key, { section, button, live, total, sr, text: "", lang: "" });
  return section;
}

function drawSide(parts, which) {
  const line = el("div", `lv-team lv-team--${which}`);
  const crest = logo(null, 20, "lv-team-logo");
  const name = el("span", "lv-team-name");
  const cards = el("span", "lv-team-cards");
  line.append(crest, name, cards);
  parts[which] = { line, crest, name, cards };
  return line;
}

function drawRow(self, match, competition) {
  const node = el("li", "lv-match");
  const parts = {};
  const when = el("div", "lv-when");
  parts.when = when;

  const teams = el("div", "lv-teams");
  teams.append(drawSide(parts, "home"), drawSide(parts, "away"));

  const scores = el("div", "lv-scores");
  parts.homeScore = el("span", "lv-score");
  parts.awayScore = el("span", "lv-score");
  // "2 - 0" on one line on wide screens; hidden where the scores stack.
  const sep = el("span", "lv-score-sep", "-");
  sep.setAttribute("aria-hidden", "true");
  scores.append(parts.homeScore, sep, parts.awayScore);

  node.append(when, teams, scores);

  // The whole row opens the match through a real link laid over it: every
  // browser (iPhone Safari included) treats a tap on a link as a tap, and a
  // long press or a middle click can open the match in a new tab.
  const data = self.store.state.data;
  const date = data && data.date !== data.today ? data.date : null;
  const link = el("a", "lv-match-link");
  link.href = self.matchLink ? self.matchLink(match.id, date) : "#";
  link.setAttribute("aria-label", `${match.home.team.name} - ${match.away.team.name}`);
  // A finger or a mouse button going down on a row: the match is about to be
  // opened, so its details start loading now.
  link.addEventListener("pointerdown", () => api.prefetchMatch(match.id), { passive: true });
  link.addEventListener("click", (e) => {
    // New tab or window: leave it to the browser.
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    // What the list knows now, so the match screen has its score at once.
    const current = self.store.state.data?.groups?.flatMap((g) => g.matches).find((m) => m.id === match.id) || match;
    self.onOpenMatch?.(match.id, date, { match: current, competition });
  });
  node.append(link);
  const row = { node, parts, last: {} };
  updateRow(row, match, false, null, self.tz);
  return row;
}

// Write a match into its row, touching only what changed.
function updateRow(row, match, scoreChanged, announcer, timeZone) {
  const { node, parts, last } = row;
  const set = (name, target, value) => {
    if (last[name] === value) return;
    last[name] = value;
    target.textContent = value;
  };

  const status = matchStatus(match);
  // Words ("Suspended") are shortened to fit the narrow column ("Susp."); the
  // full word is kept for screen readers and as a tooltip.
  const fullText = status.kickoff ? kickoffTime(match.kickoff, currentLang, timeZone) : (status.text || t(status.key));
  const shortKey = status.key ? `${status.key}_short` : null;
  const whenText = shortKey && t(shortKey) !== shortKey ? t(shortKey) : fullText;
  if (last.when !== whenText) {
    last.when = whenText;
    parts.when.classList.toggle("is-word", Boolean(status.key));
    if (whenText !== fullText) {
      parts.when.textContent = whenText;
      parts.when.setAttribute("aria-label", fullText);
      parts.when.title = fullText;
    } else if (status.added) {
      // "90'" with a smaller "+9" in the live red after it.
      parts.when.replaceChildren(document.createTextNode(status.minute), el("span", "lv-when-added", status.added));
      parts.when.setAttribute("aria-label", whenText);
    } else {
      parts.when.textContent = whenText;
      parts.when.removeAttribute("aria-label");
      parts.when.removeAttribute("title");
    }
  }
  if (last.phase !== match.phase || last.live !== status.live) {
    last.phase = match.phase;
    last.live = status.live;
    node.dataset.phase = match.phase;
    node.classList.toggle("is-live", status.live);
  }

  for (const which of ["home", "away"]) {
    const side = match[which];
    const p = parts[which];
    set(`${which}Name`, p.name, side.team.name);
    if (last[`${which}Logo`] !== side.team.logo) {
      last[`${which}Logo`] = side.team.logo;
      if (side.team.logo) { p.crest.src = side.team.logo; p.crest.classList.remove("is-missing"); }
    }
    const lost = match.phase === "finished" && side.winner === false;
    if (last[`${which}Lost`] !== lost) { last[`${which}Lost`] = lost; p.line.classList.toggle("is-loser", lost); }

    const reds = redCards(match, which);
    if (last[`${which}Reds`] !== reds) {
      last[`${which}Reds`] = reds;
      p.cards.textContent = reds > 1 ? String(reds) : "";
      p.cards.classList.toggle("has-red", reds > 0);
      if (reds > 0) p.cards.setAttribute("aria-label", t("live_red_cards", { n: reds }));
      else p.cards.removeAttribute("aria-label");
    }

    const pens = Number.isInteger(side.penalties) ? ` (${side.penalties})` : "";
    const scoreNode = which === "home" ? parts.homeScore : parts.awayScore;
    set(`${which}Score`, scoreNode, scoreText(side) + pens);
    if (last[`${which}Dim`] !== lost) { last[`${which}Dim`] = lost; scoreNode.classList.toggle("is-loser", lost); }
  }

  if (scoreChanged) {
    node.classList.remove("is-flash");
    void node.offsetWidth; // restart the highlight if it was already running
    node.classList.add("is-flash");
    setTimeout(() => node.classList.remove("is-flash"), FLASH_MS);
    if (announcer) {
      announcer.textContent = `${match.home.team.name} ${scoreText(match.home)} - ${scoreText(match.away)} ${match.away.team.name}`;
    }
  }
}

function skeleton() {
  const box = el("div", "lv-skeleton");
  box.setAttribute("aria-busy", "true");
  box.setAttribute("aria-label", t("live_loading"));
  box.append(el("div", "lv-skel-head"));
  for (let i = 0; i < SKELETON_ROWS; i++) box.append(el("div", "lv-skel-row"));
  return box;
}

// A small, empty football pitch, drawn in code (no image to download, under
// 1 KB). Shown when a day or the Live filter has
// nothing to list.
const EMPTY_ART = `<svg viewBox="0 0 200 128" role="presentation" aria-hidden="true">
  <defs>
    <clipPath id="lv-pitch"><rect x="8" y="8" width="184" height="112" rx="12"/></clipPath>
    <radialGradient id="lv-light" cx="50%" cy="40%" r="70%">
      <stop offset="0" stop-color="#fff" stop-opacity=".16"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <g clip-path="url(#lv-pitch)">
    <rect x="8" y="8" width="184" height="112" fill="#1f7f3d"/>
    <g fill="#26914a">
      <rect x="8" y="8" width="23" height="112"/><rect x="54" y="8" width="23" height="112"/>
      <rect x="100" y="8" width="23" height="112"/><rect x="146" y="8" width="23" height="112"/>
    </g>
    <rect x="8" y="8" width="184" height="112" fill="url(#lv-light)"/>
  </g>
  <g fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.6">
    <rect x="18" y="18" width="164" height="92" rx="2"/>
    <path d="M100 18v92"/>
    <circle cx="100" cy="64" r="17"/>
    <rect x="18" y="40" width="26" height="48"/><rect x="18" y="53" width="9" height="22"/>
    <rect x="156" y="40" width="26" height="48"/><rect x="173" y="53" width="9" height="22"/>
  </g>
  <circle cx="100" cy="64" r="1.8" fill="#fff" fill-opacity=".8"/>
</svg>`;

function message(text, actionLabel, onAction, { art = false } = {}) {
  const box = el("div", "lv-message");
  if (art) {
    const picture = el("div", "lv-empty-art");
    picture.innerHTML = EMPTY_ART; // fixed drawing above, no outside data
    box.append(picture);
  }
  box.append(el("p", null, text));
  if (actionLabel) {
    const button = el("button", "lv-button", actionLabel);
    button.type = "button";
    button.addEventListener("click", onAction);
    box.append(button);
  }
  return box;
}
