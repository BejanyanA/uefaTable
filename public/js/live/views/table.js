// A competition's whole table, as the match screen's Table tab and the
// Standings tab show it: All / Home / Away / Form above it, the team column
// in place while the numbers move sideways, a coloured line by each place
// that leads somewhere (champions_league, relegation, ...) and a legend
// under it. DOM only; text through textContent.

import { has, t } from "../texts.js";
import { el, logo, segmented, tapTeam } from "./dom.js";

// `data`: { tables, zones } from the API. `highlight`: team ids drawn
// lighter (a match's two teams). `view`: "all", "home", "away" or "form";
// `onView(next)` when the visitor picks another. Returns the nodes and the
// view actually drawn (one the data does not allow falls back to "all").
// `onOpenTeam(team)`: a row tapped opens that team's page.
export function drawStandingsBlock({ data, highlight = new Set(), highlightFirst = false, view = "all", onView = null, onOpenTeam = null }) {
  const lit = (table) => table.rows.some((r) => highlight.has(r.team.id));
  const tables = highlightFirst ? [...data.tables].sort((a, b) => Number(lit(b)) - Number(lit(a))) : data.tables;
  // Only the views the data allows (an older copy has no home and away).
  const rows = tables.flatMap((table) => table.rows);
  const can = {
    all: true,
    home: rows.some((r) => r.home),
    away: rows.some((r) => r.away),
    form: rows.some((r) => Array.isArray(r.form) && r.form.length > 0),
  };
  const shown = can[view] ? view : "all";
  const views = TABLE_VIEWS.filter((v) => can[v.key]);
  const nodes = [];
  if (views.length > 1) nodes.push(drawTableViews(shown, views, onView));
  const columns = shown === "form" ? FORM_COLUMNS : STANDING_COLUMNS;
  for (const table of tables) {
    if (table.name) nodes.push(el("h2", "lvd-section-title", table.name));
    nodes.push(drawStandingsTable(tableView(table, shown), highlight, columns, onOpenTeam));
  }
  // The coloured lines mean places in the full table: only there, with
  // their legend.
  if (shown === "all") {
    const legend = drawLegend(data.zones, rows);
    if (legend) nodes.push(legend);
  }
  return { nodes, view: shown };
}

// The last five results as small W / D / L marks, oldest first as the API
// gives them. Shared by the Form table and a team's page.
export function formMarks(form, className) {
  const marks = el("span", className);
  for (const result of (form || []).slice(-5)) {
    const mark = el("span", `lvd-st-result is-${result.toLowerCase()}`, t(`live_form_${result}`));
    mark.title = t(`live_form_${result}_long`);
    marks.append(mark);
  }
  return marks;
}

// Each zone's colour (owner, 2026-11-30: each league's own lines). iOS
// system colours where one fits.
export const ZONE_COLORS = {
  champions_league: "#0a84ff",
  champions_league_qualifying: "#64d2ff",
  europa_league: "#ff9f0a",
  europa_league_qualifying: "#ffcc66",
  conference_league: "#30d158",
  conference_league_qualifying: "#7fe0a0",
  // Another confederation's first and second cup: the colours of the
  // Champions League and the Europa League.
  continental: "#0a84ff",
  continental_qualifying: "#64d2ff",
  continental_2: "#ff9f0a",
  continental_2_qualifying: "#ffcc66",
  championship_round: "#5e5ce6",
  relegation_round: "#ffd60a",
  round_of_16: "#30d158",
  round_of_32: "#30d158",
  quarter_finals: "#30d158",
  semi_finals: "#30d158",
  next_round: "#30d158",
  third_placed: "#7fe0a0",
  knockout_playoffs: "#ff9f0a",
  playoffs: "#ff9f0a",
  promotion: "#30d158",
  promotion_playoff: "#7fe0a0",
  relegation: "#ff453a",
  relegation_playoff: "#ff8a80",
  other: "#8e8e93",
};

// Under the table: each zone in use, its colour and its name (ours when we
// have one, else the provider's words).
function drawLegend(zones, rows) {
  const used = new Set(rows.map((r) => r.zone).filter(Boolean));
  const list = (Array.isArray(zones) ? zones : []).filter((z) => used.has(z.key));
  if (list.length === 0) return null;
  const box = el("ul", "lvd-zone-legend");
  for (const zone of list) {
    const item = el("li", "lvd-zone-item");
    const mark = el("span", "lvd-zone-mark");
    mark.style.background = ZONE_COLORS[zone.key] || ZONE_COLORS.other;
    const key = `live_zone_${zone.key}`;
    // Another confederation's cup: its own name ("Copa Libertadores") in our
    // words around it; without a name, the provider's words.
    const continental = zone.key.startsWith("continental");
    const text = continental
      ? (zone.name ? t(key, { name: zone.name }) : zone.label)
      : zone.key !== "other" && has(key) ? t(key) : zone.label;
    item.append(mark, el("span", null, text));
    box.append(item);
  }
  return box;
}

// All, Home, Away and Form above the table (owner, 2026-11-30).
const TABLE_VIEWS = [
  { key: "all", label: "live_table_all" },
  { key: "home", label: "live_table_home" },
  { key: "away", label: "live_table_away" },
  { key: "form", label: "live_col_form" },
];

function drawTableViews(current, views, onView) {
  return segmented(views.map((v) => ({ key: v.key, label: t(v.label) })), current, onView, { label: t("live_table_tab") });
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

function drawStandingsTable(table, ids, columns, onOpenTeam) {
  const valueText = (r, key) => {
    const value = r[key];
    return key === "goalDifference" && value > 0 ? `+${value}` : String(value ?? "");
  };

  // What is drawn: the place and the crest pinned on the left; the team name
  // and the numbers in one strip that moves sideways as a whole, its header
  // strip with it (owner, 2026-11-29; the name moves too since 2026-11-30,
  // the crests stay). The page itself scrolls up and down as usual, and the
  // header row stays pinned under the tabs.
  const card = el("div", "lvd-card lvd-st-card");
  const grid = el("div", "lvd-st-grid");
  grid.setAttribute("aria-hidden", "true");

  // "#" over the places, an empty space over the crests; "Team" starts the
  // moving header strip, over the names (owner, 2026-11-30).
  const headLeft = el("div", "lvd-st-hl lvd-st-th");
  const headInner = el("span", "lvd-st-team-inner");
  const crestSpace = el("span", "lvd-st-crest-space");
  headInner.append(el("span", "lvd-st-rank", t("live_col_rank")), crestSpace);
  headLeft.append(headInner);
  const headClip = el("div", "lvd-st-clip lvd-st-hc");
  const headStrip = el("div", "lvd-st-strip");
  const headRow = el("div", "lvd-st-row lvd-st-headrow");
  headRow.append(el("span", "lvd-st-c c-team lvd-st-th", t("live_col_team")));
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
    if (r.zone) {
      left.classList.add("has-zone");
      left.style.setProperty("--zone", ZONE_COLORS[r.zone] || ZONE_COLORS.other);
    }
    const inner = el("span", "lvd-st-team-inner");
    inner.append(el("span", "lvd-st-rank", String(r.rank)), logo(r.team.logo, 20, "lvd-table-crest"));
    left.append(inner);
    bodyLeft.append(left);
    // Both halves of the row open the team; the drawn grid is skipped by
    // screen readers, which get a button in the table read out below.
    tapTeam(left, r.team, onOpenTeam, { focusable: false });

    const right = el("div", `lvd-st-row${mine}`);
    right.append(el("span", "lvd-st-c c-team lvd-st-name", r.team.name));
    for (const c of columns) {
      if (c.key === "form") {
        right.append(formMarks(r.form, "lvd-st-c c-form lvd-st-form-marks"));
      } else {
        right.append(el("span", `lvd-st-c c-${c.key}`, valueText(r, c.key)));
      }
    }
    tapTeam(right, r.team, onOpenTeam, { focusable: false });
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
    const name = el("td", null, `${r.rank} `);
    if (onOpenTeam) {
      const open = el("button", "lv-sr-button", r.team.name);
      open.type = "button";
      open.addEventListener("click", () => onOpenTeam(r.team));
      name.append(open);
    } else {
      name.append(r.team.name);
    }
    row.append(name);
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
  // The names fade out over the last stretch: at the end the strip stops
  // with its last column at the edge, and the end of a long name would still
  // show between the crests and the numbers (owner, 2026-11-30).
  const NAME_FADE_PX = 60;
  const put = (next) => {
    const end = max();
    x = Math.min(end, Math.max(0, next));
    for (const strip of strips) strip.style.transform = `translate3d(${-x}px, 0, 0)`;
    const fade = Math.min(NAME_FADE_PX, end);
    card.style.setProperty("--lvd-name-alpha", fade > 0 ? String(Math.min(1, Math.max(0, (end - x) / fade))) : "1");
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
    drag = { id: e.pointerId, from: e.clientX, start: x, lastX: e.clientX, lastT: e.timeStamp, mouse: e.pointerType === "mouse" };
  });
  area.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    // A mouse keeps the drag once it really moves: captured at once, the
    // click of a plain press would go to the table, not the row's team.
    if (drag.mouse && Math.abs(e.clientX - drag.from) > 3 && !area.hasPointerCapture(e.pointerId)) area.setPointerCapture(e.pointerId);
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
  // The header strip is exactly as wide as the rows' strip, so "Team" and
  // the column names sit over their values (each strip sizes the names'
  // cell to fill its own width).
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(() => { strips[0].style.width = `${strips[1].offsetWidth}px`; put(x); }).observe(strips[1]);
  }
  // Where the numbers stand, for the tab swipes (watchSwipes in sheet.js): a
  // swipe that can no longer move them changes tab instead.
  area.lvdStrip = { at: () => x, end: () => max() };
}

