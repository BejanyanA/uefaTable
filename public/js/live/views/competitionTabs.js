// What an opened competition shows besides its table (owner, 2026-11-30):
// Overview, Matches (by round), Player stats and Team stats. standingsView.js
// owns the sheet and its tab row and calls these; they only draw. DOM only;
// text through textContent. Styles: live-standings.css (.lvc-*).

import { langMap, currentLang } from "../../modules/LanguageManager.js";
import { dateParts, localDate, roundName } from "../format.js";
import { el, fadeRowEnds, icon, logo, showInRow } from "./dom.js";
import { buildRow } from "./matchRow.js";

const t = (key, vars) => {
  const text = (langMap[currentLang] && langMap[currentLang][key]) || langMap.en[key] || key;
  return vars ? text.replace(/\{(\w+)\}/g, (_, name) => (name in vars ? vars[name] : "")) : text;
};

// ---------------------------------------------------------------- matches

// The matches of one round, a day heading above each day's matches, and a
// row above them to step to the round before or after.
// `round`: the round's name, or null for the API's current round.
export function drawMatchesTab({ data, round, onRound, timeZone, matchLink, onOpenMatch }) {
  const rounds = data.rounds || [];
  if (rounds.length === 0) return [message(t("live_comp_no_matches"))];
  let index = rounds.findIndex((r) => r.name === (round || data.currentRound));
  if (index < 0) index = rounds.length - 1;
  const shown = rounds[index];

  const stepper = el("div", "lvc-rounds");
  const step = (by, label, path) => {
    const button = el("button", "lvc-round-step");
    button.type = "button";
    button.setAttribute("aria-label", t(label));
    button.append(icon(path, "lvc-round-icon", { strokeWidth: 2.4 }));
    const target = rounds[index + by];
    button.disabled = !target;
    if (target) button.addEventListener("click", () => onRound?.(target.name));
    return button;
  };
  const name = el("span", "lvc-round-name", roundName(shown.name, t));
  name.setAttribute("aria-live", "polite");
  stepper.append(step(-1, "live_prev_round", '<path d="M15 6l-6 6 6 6"/>'), name, step(1, "live_next_round", '<path d="M9 6l6 6-6 6"/>'));

  const nodes = [stepper];
  // One heading per day, in the visitor's time zone.
  let day = null;
  let list = null;
  for (const match of shown.matches) {
    const date = localDate(match.kickoff, timeZone);
    if (date !== day) {
      day = date;
      nodes.push(el("h3", "lvd-section-title lvc-day", dateParts(date, currentLang).full));
      list = el("ul", "lv-matches lvc-matches");
      nodes.push(list);
    }
    // No date on the row: the day heading above says it (owner, 2026-11-30).
    const row = buildRow(match, { href: matchLink(match.id), timeZone, onOpen: () => onOpenMatch(match) });
    list.append(row.node);
  }
  return nodes;
}

// ---------------------------------------------------------------- players

const PLAYER_VIEWS = [
  { key: "scorers", label: "live_players_goals", value: (x) => x.goals },
  { key: "assists", label: "live_players_assists", value: (x) => x.assists },
  { key: "yellowCards", label: "live_players_yellow", value: (x) => x.yellowCards },
  { key: "redCards", label: "live_players_red", value: (x) => x.redCards },
];

export function hasPlayers(data) {
  return Boolean(data) && PLAYER_VIEWS.some((v) => Array.isArray(data[v.key]) && data[v.key].length > 0);
}

export function drawPlayersTab({ data, view, onView }) {
  const views = PLAYER_VIEWS.filter((v) => Array.isArray(data[v.key]) && data[v.key].length > 0);
  const shown = views.find((v) => v.key === view) || views[0];
  const nodes = [];
  if (views.length > 1) nodes.push(segmented(views.map((v) => ({ key: v.key, label: t(v.label) })), shown.key, onView));
  const list = el("ol", "lvd-card lvc-leaders");
  list.setAttribute("aria-label", t(shown.label));
  data[shown.key].forEach((x, i) => list.append(leaderRow(x, shown.value(x), i < EAGER_PHOTOS)));
  nodes.push(list);
  return { nodes, view: shown.key };
}

// The photos on the first screen load at once (lazy loading held them back
// most of a second, owner 2026-11-30); the rest when scrolled to.
const EAGER_PHOTOS = 12;

function leaderRow(x, value, eager = false) {
  const row = el("li", "lvc-leader");
  const photo = el("img", "lvc-photo");
  photo.alt = "";
  photo.loading = eager ? "eager" : "lazy";
  if (eager) photo.fetchPriority = "high";
  photo.decoding = "async";
  if (x.player.photo) photo.src = x.player.photo;
  photo.addEventListener("error", () => photo.classList.add("is-missing"), { once: true });
  const who = el("span", "lvc-who");
  who.append(el("span", "lvc-name", x.player.name));
  if (x.team) {
    const team = el("span", "lvc-team");
    team.append(logo(x.team.logo, 14, "lvc-team-logo"), el("span", null, x.team.name));
    who.append(team);
  }
  row.append(el("span", "lvc-rank", String(x.rank ?? "")), photo, who, el("span", "lvc-value", value === null || value === undefined ? "-" : String(value)));
  return row;
}

// ---------------------------------------------------------------- teams

// Worked out on the page from the table and the matches: no extra request.
const TEAM_STATS = [
  { key: "scored", label: "live_teams_scored", from: "table", value: (r) => r.goalsFor, most: true },
  { key: "conceded", label: "live_teams_conceded", from: "table", value: (r) => r.goalsAgainst, most: false },
  { key: "wins", label: "live_teams_wins", from: "table", value: (r) => r.won, most: true },
  { key: "clean", label: "live_teams_clean", from: "matches", value: (x) => x.clean, most: true },
  { key: "blank", label: "live_teams_failed", from: "matches", value: (x) => x.blank, most: false },
];
const TEAM_ROWS = 5;

export function hasTeamStats(table) {
  return Boolean(table) && (table.tables || []).some((x) => x.rows.length > 1);
}

export function drawTeamsTab({ table, matches }) {
  const rows = (table.tables || []).flatMap((x) => x.rows);
  // Clean sheets and matches without a goal, from the finished matches.
  const byTeam = new Map();
  for (const round of matches?.rounds || []) {
    for (const m of round.matches) {
      if (m.phase !== "finished" || !Number.isInteger(m.home.score) || !Number.isInteger(m.away.score)) continue;
      for (const [side, other] of [["home", "away"], ["away", "home"]]) {
        const team = m[side].team;
        const x = byTeam.get(team.id) || { team, clean: 0, blank: 0, played: 0 };
        x.played += 1;
        if (m[other].score === 0) x.clean += 1;
        if (m[side].score === 0) x.blank += 1;
        byTeam.set(team.id, x);
      }
    }
  }
  const nodes = [];
  for (const stat of TEAM_STATS) {
    const source = stat.from === "table" ? rows.map((r) => ({ team: r.team, v: stat.value(r), played: r.played })) : [...byTeam.values()].map((x) => ({ team: x.team, v: stat.value(x), played: x.played }));
    const usable = source.filter((x) => Number.isInteger(x.v) && x.played > 0);
    if (usable.length < 2) continue;
    usable.sort((a, b) => (stat.most ? b.v - a.v : a.v - b.v) || a.played - b.played || a.team.name.localeCompare(b.team.name));
    nodes.push(el("h3", "lvd-section-title", t(stat.label)));
    const list = el("ol", "lvd-card lvc-leaders");
    usable.slice(0, TEAM_ROWS).forEach((x, i) => {
      const row = el("li", "lvc-leader lvc-leader--team");
      const who = el("span", "lvc-who");
      who.append(el("span", "lvc-name", x.team.name));
      row.append(el("span", "lvc-rank", String(i + 1)), logo(x.team.logo, 24, "lvc-crest"), who, el("span", "lvc-value", String(x.v)));
      list.append(row);
    });
    nodes.push(list);
  }
  return nodes.length > 0 ? nodes : [message(t("live_comp_no_stats"))];
}

// ---------------------------------------------------------------- overview

// The competition at a glance: its current matches, the top of its table
// and its top scorers, each with a way to the full tab.
export function drawOverviewTab({ table, matches, players, timeZone, matchLink, onOpenMatch, onTab }) {
  const nodes = [];

  const rounds = matches?.rounds || [];
  const current = rounds.find((r) => r.name === matches?.currentRound) || null;
  if (current) {
    nodes.push(sectionHead(roundName(current.name, t), () => onTab("matches")));
    const list = el("ul", "lv-matches lvc-matches");
    for (const match of current.matches.slice(0, 5)) list.append(buildRow(match, { href: matchLink(match.id), timeZone, showDate: true, onOpen: () => onOpenMatch(match) }).node);
    nodes.push(list);
  }

  const first = table?.tables?.[0];
  if (first && first.rows.length > 0) {
    nodes.push(sectionHead(first.name || t("live_table_tab"), () => onTab("table")));
    const list = el("ol", "lvd-card lvc-leaders");
    for (const r of first.rows.slice(0, 5)) {
      const row = el("li", "lvc-leader lvc-leader--team");
      const who = el("span", "lvc-who");
      who.append(el("span", "lvc-name", r.team.name));
      row.append(el("span", "lvc-rank", String(r.rank)), logo(r.team.logo, 24, "lvc-crest"), who, el("span", "lvc-value", String(r.points)));
      list.append(row);
    }
    nodes.push(list);
  }

  if (hasPlayers(players) && players.scorers.length > 0) {
    nodes.push(sectionHead(t("live_top_scorers"), () => onTab("players")));
    const list = el("ol", "lvd-card lvc-leaders");
    for (const x of players.scorers.slice(0, 3)) list.append(leaderRow(x, x.goals, true));
    nodes.push(list);
  }
  return nodes;
}

// ---------------------------------------------------------------- small parts

// A section heading with "See all" at its right.
function sectionHead(text, onAll) {
  const head = el("div", "lvc-section-head");
  head.append(el("h3", "lvd-section-title", text));
  const all = el("button", "lvc-see-all", t("live_see_all"));
  all.type = "button";
  all.addEventListener("click", onAll);
  head.append(all);
  return head;
}

// An iOS segmented control whose row fades at its ends when it scrolls (as
// the Table's All / Home / Away / Form).
function segmented(options, current, onPick) {
  const track = el("div", "lvd-seg-track lvd-views");
  const bar = el("div", "lvd-seg");
  bar.setAttribute("role", "group");
  let pressed = null;
  for (const option of options) {
    const button = el("button", "lvd-seg-button", option.label);
    button.type = "button";
    button.setAttribute("aria-pressed", String(option.key === current));
    if (option.key === current) pressed = button;
    button.addEventListener("click", () => { if (option.key !== current) onPick?.(option.key); });
    bar.append(button);
  }
  track.append(bar);
  fadeRowEnds(bar);
  if (pressed) requestAnimationFrame(() => showInRow(bar, pressed, "instant"));
  return track;
}

function message(text) {
  const box = el("div", "lv-message lvd-message");
  box.append(el("p", null, text));
  return box;
}

// Fetch the photos of the first rows of each ranking while the visitor is
// still on another tab, so Player stats opens with them (as the line-ups
// warm their photos).
export function warmPlayerPhotos(data) {
  if (!data) return;
  const urls = new Set();
  for (const v of PLAYER_VIEWS) for (const x of (data[v.key] || []).slice(0, EAGER_PHOTOS)) if (x.player.photo) urls.add(x.player.photo);
  const run = () => { for (const url of urls) { const img = new Image(); img.decoding = "async"; img.src = url; } };
  if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: 1500 });
  else setTimeout(run, 300);
}
