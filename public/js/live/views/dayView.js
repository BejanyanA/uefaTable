// The day view: the opening screen of Live. Draws what the store holds and
// nothing else: the day switcher, the competitions and their matches.
//
// DOM only. What to show and when to refresh is decided by the API and kept
// by ../store.js; how values read is in ../format.js. Text reaches the page
// through textContent, never innerHTML: team names are outside data.

import { currentLang } from "../../modules/LanguageManager.js";
import { countryName as country, t } from "../texts.js";
import * as api from "../api.js";
import { favoritesQuery, hasFavoriteMatches, isCompetitionFavorite, isMatchFavorite, isTeamFavorite, onFavoritesChange, syncFavorites } from "../favorites.js";
import { dateParts, daysInRange, isInPlay, isOver, localDate, updatedAgo } from "../format.js";
import { activeTimeZone, TIMEZONE_EVENT } from "../settings.js";
import { createDayStore } from "../store.js";
import { el, icon, logo, message, skeletonRows } from "./dom.js";
import { buildRow, updateRow } from "./matchRow.js";
import { favoriteMark } from "./star.js";

const SKELETON_ROWS = 9;
// Competitions the visitor closed, remembered on this device.
const COLLAPSED_KEY = "live_collapsed_v1";
const MAX_COLLAPSED = 200;
// The Favorites block (owner, 2026-12-03) opens and closes like a
// competition, remembered under this key.
const FAVORITES_KEY = "__favorites";
// The Favorites block is asked for again at least this often, and never
// more often than the live scores.
const FAVORITES_MAX_WAIT_S = 600;
const FAVORITES_MIN_WAIT_S = 15;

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
  // Signed in or out since the last look: the favorites follow the account.
  syncFavorites();
}

// The Live menu's Favorites: today's whole list (not only the matches in
// play) from its top, where the Favorites block is. Done as soon as the
// day is on screen.
let favoritesAsked = false;

export function showFavorites() {
  favoritesAsked = true;
  if (view) view.redraw?.();
}

function answerFavoritesAsk(self, state) {
  if (!favoritesAsked || state.status !== "ready") return;
  favoritesAsked = false;
  self.filter = "all";
  self.filterChosen = true;
  if (state.requestedDate) {
    self.onPickDate?.(null);
    return;
  }
  document.body.scrollTo({ top: 0, behavior: "instant" });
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
    // The Favorites block: its answer, the question it answers, its timer.
    fav: { data: null, query: "", timer: null, asking: 0 },
    favRows: new Map(),  // match id -> row, in the Favorites block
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

  const redraw = () => draw(self, self.store.state, {}, { bar, note, filters, list, announcer });
  self.redraw = redraw;
  const onVisibility = () => {
    const visible = document.visibilityState === "visible";
    self.store.setVisible(visible);
    if (visible) {
      syncFavorites();
      askFavorites(self);
    } else {
      clearTimeout(self.fav.timer);
    }
  };
  const onLanguage = () => { self.drawnKey = ""; redraw(); };
  // A star tapped anywhere: the block asks again, starred competitions move.
  const stopFavorites = onFavoritesChange(() => { askFavorites(self); redraw(); });
  askFavorites(self);
  const clock = setInterval(() => drawNote(self.store.state, note), 30000);
  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("app:language-changed", onLanguage);

  self.destroy = () => {
    self.store.stop();
    stopFavorites();
    clearTimeout(self.fav.timer);
    self.fav.asking += 1;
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

  answerFavoritesAsk(self, state);
  drawDayBar(self, state, bar, parts);
  drawFilters(self, state, filters, parts);
  drawNote(state, note);

  if (state.status === "loading") {
    self.rows.clear();
    self.drawnKey = "";
    list.replaceChildren(skeletonRows(SKELETON_ROWS, t("live_loading"), { className: "lv-skeleton", head: true }));
    return;
  }
  if (state.status === "error") {
    self.rows.clear();
    self.drawnKey = "";
    list.replaceChildren(message(t("live_error"), t("live_retry"), () => self.store.retry(), { className: "lv-message" }));
    return;
  }

  // The list is rebuilt only when what it shows changes (another day, another
  // language, a filter, matches added or removed). A score refresh touches
  // just the rows it concerns, so nothing moves under the finger.
  const groups = visibleGroups(state.data, self.filter);
  const favorites = favoritesShown(self, state.data);
  const key = [
    state.data.date, currentLang, self.filter,
    favorites.map((m) => m.id).join(","),
    groups.map((g) => `${g.competition.key}:${g.matches.map((m) => m.id).join(",")}`).join("|"),
  ].join("#");
  if (key !== self.drawnKey) {
    // The list is rebuilt: what the visitor is looking at stays where it is
    // on screen, even when the Favorites block above it grows or shrinks.
    const anchor = sameDay(self, state.data) ? anchorOf(self) : null;
    self.drawnKey = key;
    self.drawnDate = state.data.date;
    self.rows.clear();
    self.groups.clear();
    self.favRows.clear();
    const nodes = favorites.length > 0 ? [drawFavorites(self, favorites)] : [];
    if (groups.length === 0) {
      nodes.push(message(t(self.filter === "live" ? "live_no_live_matches" : "live_no_matches"), null, null, { className: "lv-message", picture: emptyArt() }));
    } else {
      nodes.push(...groups.map((group) => drawGroup(self, group)));
    }
    list.replaceChildren(...nodes);
    if (anchor) keepAnchor(self, anchor);
    updateCounts(self, state.data);
    updateFavoriteCount(self, favorites);
    return;
  }

  for (const group of groups) {
    for (const match of group.matches) {
      const row = self.rows.get(match.id);
      if (row) updateRow(row, match, change.changedScores?.has(match.id), announcer, self.tz);
    }
  }
  for (const match of favorites) {
    const row = self.favRows.get(match.id);
    // Its score is announced once, by its competition's row.
    if (row) updateRow(row, match, false, null, self.tz);
  }
  updateCounts(self, state.data);
  updateFavoriteCount(self, favorites);
}

function sameDay(self, data) {
  return self.drawnDate === data.date;
}

// The first competition at least partly on screen, and how far from the top
// of the screen it is. Only once the list's top has scrolled away: at the
// top, a Favorites block that arrives is meant to be seen.
function anchorOf(self) {
  const list = self.root.querySelector(".lv-list");
  if (!list || list.getBoundingClientRect().top >= 0) return null;
  for (const [key, group] of self.groups) {
    if (key === FAVORITES_KEY) continue;
    const box = group.section.getBoundingClientRect();
    if (box.bottom > 0) return box.top > window.innerHeight ? null : { key, top: box.top };
  }
  return null;
}

function keepAnchor(self, anchor) {
  const group = self.groups.get(anchor.key);
  if (!group) return;
  const moved = group.section.getBoundingClientRect().top - anchor.top;
  // The site scrolls on the body (liveData.js, scrollToY); the window stays
  // at its top.
  if (Math.abs(moved) >= 1) document.body.scrollBy({ top: moved, behavior: "instant" });
}

// ---------------------------------------------------------------- favorites

// Ask the API for the favorite matches (owner, 2026-12-03), and again when
// it says to, while the screen is in view. Nothing is asked without
// favorites.
function askFavorites(self) {
  clearTimeout(self.fav.timer);
  const query = favoritesQuery();
  const text = query ? JSON.stringify(query) : "";
  // A star changed: the block keeps what it shows until the new answer is
  // here (it never empties and comes back); an unstarred match leaves it at
  // once (favoritesShown).
  self.fav.query = text;
  if (!query) {
    self.fav.data = null;
    self.redraw?.();
    return;
  }
  if (document.visibilityState === "hidden") return;
  const asking = ++self.fav.asking;
  api.fetchFavoriteMatches(query).then((result) => {
    if (asking !== self.fav.asking || text !== self.fav.query) return;
    if (result.ok) self.fav.data = result.data;
    const wait = result.ok && Number.isFinite(result.meta?.refreshAfterSeconds) ? result.meta.refreshAfterSeconds : 60;
    self.fav.timer = setTimeout(() => askFavorites(self), Math.min(FAVORITES_MAX_WAIT_S, Math.max(FAVORITES_MIN_WAIT_S, wait)) * 1000);
    self.redraw?.();
  });
}

// What the Favorites block shows (owner, 2026-12-03): the favorite matches
// of the day picked in the day bar, from that day's own list (in play first,
// then by kick-off). On today, also each favorite team's next match when it
// has none left today: one per team, from the API's answer. Under the Live
// filter, only the matches in play. Each match carries its competition.
function favoritesShown(self, data) {
  if (!data || !hasFavoriteMatches()) return [];
  const ofDay = data.groups
    .flatMap((g) => g.matches.map((m) => ({ ...m, competition: g.competition.key, competitionInfo: g.competition })))
    .filter(isMatchFavorite)
    .sort((a, b) => Number(isInPlay(b)) - Number(isInPlay(a)) || Date.parse(a.kickoff) - Date.parse(b.kickoff));
  const list = [...ofDay];
  if (data.date === data.today && self.fav.data) {
    const listed = new Set(ofDay.map((m) => m.id));
    const playingToday = new Set(ofDay.filter((m) => !isOver(m)).flatMap(teamIdsOf));
    const competitions = self.fav.data.competitions || {};
    for (const m of self.fav.data.matches) {
      const teams = teamIdsOf(m).filter(isTeamFavorite);
      if (listed.has(m.id) || isOver(m) || isInPlay(m) || teams.length === 0 || !isMatchFavorite(m)) continue;
      if (teams.every((id) => playingToday.has(id))) continue;
      list.push({ ...m, competitionInfo: competitions[m.competition] || null });
      listed.add(m.id);
    }
  }
  return self.filter === "live" ? list.filter(isInPlay) : list;
}

function teamIdsOf(match) {
  return [match.home?.team?.id, match.away?.team?.id].filter(Boolean);
}

function drawFavorites(self, matches) {
  const collapsed = self.collapsed.has(FAVORITES_KEY);
  const section = el("section", "lv-group lv-fav-group");
  if (collapsed) section.classList.add("is-collapsed");
  const head = el("h3", "lv-group-head");
  const button = el("button", "lv-group-toggle");
  button.type = "button";
  button.setAttribute("aria-expanded", String(!collapsed));
  const names = el("span", "lv-group-names");
  names.append(el("span", "lv-group-name", t("live_favorites")));
  const { count, live, total, sr } = countParts();
  button.append(favoriteMark(), names, count, sr, chevronIcon());
  button.addEventListener("click", () => setCollapsed(self, FAVORITES_KEY, !self.collapsed.has(FAVORITES_KEY)));
  head.append(button);

  const list = el("ul", "lv-matches");
  list.id = "lv-group-favorites";
  button.setAttribute("aria-controls", list.id);
  const data = self.store.state.data;
  // The day's own date: a match on that day opens with it in the address.
  const date = data && data.date !== data.today ? data.date : null;
  for (const match of matches) {
    const competition = match.competitionInfo || null;
    const onDay = localDate(match.kickoff, self.tz) === data?.date;
    // Matches of other days carry their day over the time.
    const row = buildRow(match, {
      href: self.matchLink ? self.matchLink(match.id, onDay ? date : null) : "#",
      timeZone: self.tz,
      showDate: !onDay,
      onOpen: () => self.onOpenMatch?.(match.id, onDay ? date : null, { match, competition }),
    });
    self.favRows.set(match.id, row);
    list.append(row.node);
  }
  section.append(head, list);
  self.groups.set(FAVORITES_KEY, { section, button, live, total, sr, text: "", lang: "" });
  return section;
}

function updateFavoriteCount(self, matches) {
  const shown = self.groups.get(FAVORITES_KEY);
  if (!shown) return;
  const live = matches.filter(isInPlay).length;
  const total = matches.length;
  shown.live.textContent = String(live);
  shown.live.classList.toggle("has-live", live > 0);
  shown.total.textContent = `/${total}`;
  shown.sr.textContent = t("live_count_title", { live, total });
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
  const groups = filter !== "live"
    ? data.groups
    : data.groups
      .map((g) => ({ ...g, matches: g.matches.filter(isInPlay) }))
      .filter((g) => g.matches.length > 0);
  // Starred competitions first, right under Favorites (owner, 2026-12-03),
  // in the API's order among them.
  const starred = groups.filter((g) => isCompetitionFavorite(g.competition.key));
  return starred.length === 0 ? groups : [...starred, ...groups.filter((g) => !isCompetitionFavorite(g.competition.key))];
}

function drawDayBar(self, state, bar, viewParts) {
  const data = state.data;
  // Today's button reads "Today" and its date also while the Live button is
  // pressed (owner, 2026-11-30); it no longer turns into "Live". With Live
  // pressed no day looks picked: today, yesterday and tomorrow are just a
  // little lighter than the rest.
  // The day asked for, not only the one on screen: while another day loads,
  // the old list stays (dimmed), and the row already shows the tapped day.
  // Drawn from the old one, today looked picked for a moment when a day was
  // tapped with Live pressed (owner, 2026-12-02).
  const selected = data ? (state.requestedDate || data.today) : null;
  const liveOn = Boolean(data) && self.filter === "live" && selected === data.today;
  const key = data ? `${selected}|${data.today}|${data.range.from}|${data.range.to}|${currentLang}|${liveOn}` : `none|${currentLang}`;
  if (bar.dataset.key === key) return;
  bar.dataset.key = key;
  if (!data) { bar.replaceChildren(); return; }
  const days = daysInRange(data.range);
  const at = days.indexOf(selected);
  const previousDate = at > 0 ? days[at - 1] : null;
  const nextDate = at >= 0 && at < days.length - 1 ? days[at + 1] : null;

  // Picking a day shows all of its matches: live matches only exist now.
  const pick = (date) => {
    self.filter = "all";
    self.filterChosen = true;
    self.onPickDate(date === data.today ? null : date);
  };

  const prev = el("button", "lv-day-step", "‹");
  prev.type = "button";
  prev.setAttribute("aria-label", t("live_prev_day"));
  prev.disabled = !previousDate;
  prev.addEventListener("click", () => previousDate && pick(previousDate));

  const next = el("button", "lv-day-step", "›");
  next.type = "button";
  next.setAttribute("aria-label", t("live_next_day"));
  next.disabled = !nextDate;
  next.addEventListener("click", () => nextDate && pick(nextDate));

  // Every day the visitor may open, in one strip that scrolls sideways.
  // Only today is named; the others show their weekday.
  const strip = el("div", liveOn ? "lv-days is-live" : "lv-days");
  let current = null;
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
    button.tabIndex = day === selected ? 0 : -1;
    if (day === selected) { button.setAttribute("aria-current", "date"); current = button; }
    if (isToday) button.classList.add("is-today");
    if (near) button.classList.add("is-near");
    button.setAttribute("aria-label", isToday ? `${t("live_today")}, ${parts.full}` : parts.full);
    button.append(el("span", "lv-day-name", isToday ? t("live_today") : parts.weekday), el("span", "lv-day-date", parts.dayMonth));
    button.addEventListener("click", () => {
      if (day !== selected) { pick(day); return; }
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
  input.value = selected;
  input.addEventListener("change", () => {
    const value = input.value;
    if (value && value >= data.range.from && value <= data.range.to && value !== selected) pick(value);
    else input.value = selected;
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
    const target = e.key === "ArrowLeft" ? previousDate
      : e.key === "ArrowRight" ? nextDate
      : e.key === "Home" ? data.today : undefined;
    if (target === undefined) return;
    e.preventDefault();
    if (!target || target === selected) return;
    // Give the focus back once the new day is drawn (the bar is redrawn
    // once before that, still showing the old day).
    self.refocusDay = target;
    pick(target);
  });

  // Bring the selected day to the middle of the strip (the strip only, never
  // the page). Done after layout, when the sizes are known.
  if (current) {
    const center = () => { strip.scrollLeft = current.offsetLeft - (strip.clientWidth - current.offsetWidth) / 2; };
    requestAnimationFrame(() => {
      // Drawn while the list is hidden (the language changed on an open
      // match): no sizes yet, so once it shows again, or the strip stays at
      // its first day (owner, 2026-12-01).
      if (strip.clientWidth) center();
      else {
        const shown = new ResizeObserver(() => {
          if (!strip.isConnected) { shown.disconnect(); return; }
          if (!strip.clientWidth) return;
          shown.disconnect();
          center();
        });
        shown.observe(strip);
      }
      // A day chosen with the arrow keys keeps the keyboard focus.
      if (self.refocusDay && self.refocusDay === selected) {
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
    if (self.filter === "live" && (state.requestedDate || state.data.today) !== state.data.today) {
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

// live / total, shown while a group is closed. Screen readers get it in words.
function countParts() {
  const count = el("span", "lv-group-count");
  count.setAttribute("aria-hidden", "true");
  const live = el("span", "lv-group-count-live");
  const total = el("span", "lv-group-count-total");
  count.append(live, total);
  return { count, live, total, sr: el("span", "lv-sr") };
}

function chevronIcon() {
  return icon('<path d="M6 9l6 6 6-6"/>', "lv-group-chevron", { strokeWidth: 2.4 });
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

  const { count, live, total, sr } = countParts();
  const chevron = chevronIcon();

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

function drawRow(self, match, competition) {
  const data = self.store.state.data;
  const date = data && data.date !== data.today ? data.date : null;
  return buildRow(match, {
    href: self.matchLink ? self.matchLink(match.id, date) : "#",
    timeZone: self.tz,
    onOpen: () => {
      // What the list knows now, so the match screen has its score at once.
      const current = self.store.state.data?.groups?.flatMap((g) => g.matches).find((m) => m.id === match.id) || match;
      self.onOpenMatch?.(match.id, date, { match: current, competition });
    },
  });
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

function emptyArt() {
  const picture = el("div", "lv-empty-art");
  picture.innerHTML = EMPTY_ART; // fixed drawing above, no outside data
  return picture;
}

