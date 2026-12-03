// Small DOM helpers shared by the Live views. Text always goes in through
// textContent: team and player names are outside data.

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

export function logo(url, size, className) {
  const img = document.createElement("img");
  img.className = className;
  img.width = size;
  img.height = size;
  img.alt = "";
  img.loading = "lazy";
  img.decoding = "async";
  if (url) img.src = url;
  // A missing logo keeps its box, so nothing shifts.
  img.addEventListener("error", () => { img.removeAttribute("src"); img.classList.add("is-missing"); }, { once: true });
  if (!url) img.classList.add("is-missing");
  return img;
}

// A line icon from a fixed drawing (never outside data).
export function icon(paths, className, { strokeWidth = 2, viewBox = "0 0 24 24" } = {}) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", String(strokeWidth));
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  if (className) svg.setAttribute("class", className);
  svg.innerHTML = paths;
  return svg;
}

// A football as it looks: a white ball with the classic black panels and the
// seams between them, drawn here (no image to download, sharp at any size).
// The panels take the text colour of the icon ("color" in CSS), so an own
// goal can be red. `missed` adds a red line across, for a missed penalty.
const BALL_PANELS = "M12 8.3L15.52 10.86 14.17 14.99 9.83 14.99 8.48 10.86Z"
  + "M12 5.6L8.67 3.18 9.12 1.8 10.62 1.49 12 1.4 13.38 1.49 14.88 1.8 15.33 3.18Z"
  + "M18.09 10.02L19.36 6.11 20.81 6.11 21.51 7.31 22.04 8.59 22.4 9.93 22.58 11.31 22.59 11.59 21.42 12.44Z"
  + "M15.76 17.18L19.88 17.18 20.32 18.56 19.5 19.5 18.45 20.41 17.3 21.18 16.06 21.79 15.66 21.94 14.49 21.09Z"
  + "M8.24 17.18L9.51 21.09 8.34 21.94 7.94 21.79 6.7 21.18 5.55 20.41 4.5 19.5 3.68 18.56 4.12 17.18Z"
  + "M5.91 10.02L2.58 12.44 1.41 11.59 1.42 11.31 1.6 9.93 1.96 8.59 2.49 7.31 3.19 6.11 4.64 6.11Z";
const BALL_SEAMS = "M12 8.3V5.6M15.52 10.86L18.09 10.02M14.17 14.99L15.76 17.18M9.83 14.99L8.24 17.18M8.48 10.86L5.91 10.02"
  + "M8.67 3.18L5.77 3.42M15.33 3.18L18.23 3.42M19.36 6.11L18.23 3.42M21.42 12.44L22.08 15.28M19.88 17.18L22.08 15.28"
  + "M14.49 21.09L12 22.6M9.51 21.09L12 22.6M4.12 17.18L1.92 15.28M2.58 12.44L1.92 15.28M4.64 6.11L5.77 3.42";

export function ball(className, { missed = false } = {}) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", `lv-ball${className ? ` ${className}` : ""}`);
  // The panels sit a little inside the white ball, so its round edge shows
  // against a dark screen instead of melting into it.
  svg.innerHTML = '<circle cx="12" cy="12" r="11.4" fill="#fff"/>'
    + '<g transform="translate(12 12) scale(.86) translate(-12 -12)">'
    + `<path d="${BALL_PANELS}" fill="currentColor"/>`
    + `<path d="${BALL_SEAMS}" fill="none" stroke="currentColor" stroke-width=".9" stroke-linecap="round"/>`
    + '</g>'
    + (missed ? '<path d="M4.2 19.8L19.8 4.2" stroke="#ff453a" stroke-width="2.6" stroke-linecap="round"/>' : "");
  return svg;
}

// Which platform's look to follow: "android" on Android phones and tablets,
// "apple" on iPhone, iPad and Mac, "other" elsewhere (drawn like Apple).
export function deviceLook() {
  const ua = navigator.userAgent || "";
  const platform = navigator.userAgentData?.platform || "";
  if (/android/i.test(platform) || /Android/i.test(ua)) return "android";
  // iPadOS reports itself as a Mac; both are Apple.
  if (/iPhone|iPad|iPod|Macintosh|Mac OS X/i.test(ua) || /macOS|iOS/i.test(platform)) return "apple";
  return "other";
}

// A segmented row that scrolls sideways when its segments do not fit (the
// match tabs, the Table's All / Home / Away / Form): the row's start and end
// fade out where more segments are hidden (owner, 2026-11-30), so no word
// looks cut off at the track's edge. The row sits in a .lvd-seg-track that
// draws the track; is-cut-start / is-cut-end are read by live-match.css.
export function fadeRowEnds(row) {
  const update = () => {
    const max = row.scrollWidth - row.clientWidth;
    row.classList.toggle("is-cut-start", row.scrollLeft > 1);
    row.classList.toggle("is-cut-end", row.scrollLeft < max - 1);
  };
  row.addEventListener("scroll", update, { passive: true });
  if (typeof ResizeObserver === "function") new ResizeObserver(update).observe(row);
  new MutationObserver(update).observe(row, { childList: true });
  update();
}

// Scroll such a row (only the row, never the page) so `button` is in view,
// clear of the faded ends.
const ROW_EDGE_PX = 28;

export function showInRow(row, button, behavior = "smooth") {
  const left = button.offsetLeft - row.offsetLeft;
  const right = left + button.offsetWidth;
  if (left < row.scrollLeft + ROW_EDGE_PX) row.scrollTo({ left: Math.max(0, left - ROW_EDGE_PX), behavior });
  else if (right > row.scrollLeft + row.clientWidth - ROW_EDGE_PX) row.scrollTo({ left: right - row.clientWidth + ROW_EDGE_PX, behavior });
}

// A short message in place of content ("No matches", "Could not load the
// data"), with a button when `actionLabel` is given. `picture`: a node shown
// above the words (the day list's empty pitch). One for every Live view.
export function message(text, actionLabel = null, onAction = null, { className = "lv-message lvd-message", picture = null } = {}) {
  const box = el("div", className);
  if (picture) box.append(picture);
  box.append(el("p", null, text));
  if (actionLabel) {
    const button = el("button", "lv-button", actionLabel);
    button.type = "button";
    button.addEventListener("click", onAction);
    box.append(button);
  }
  return box;
}

// Grey rows standing in for content that is loading. `label`: what screen
// readers hear ("Loading matches"); `head`: a heading row first (the day
// list's look).
export function skeletonRows(count, label, { className = "lvd-skel", head = false } = {}) {
  const box = el("div", className);
  box.setAttribute("aria-busy", "true");
  if (label) box.setAttribute("aria-label", label);
  if (head) box.append(el("div", "lv-skel-head"));
  for (let i = 0; i < count; i++) box.append(el("div", "lv-skel-row"));
  return box;
}

// An iOS segmented switch (the Table's All / Home / Away / Form, Player
// stats' Goals / Assists / ...): a grey track whose row scrolls and fades at
// its ends when the words do not fit, the chosen one kept in sight.
// `options`: [{ key, label }]; `onPick(key)` for a new choice; `label`: what
// screen readers hear for the group. Styles: .lvd-seg-track, .lvd-views.
export function segmented(options, current, onPick, { label = null } = {}) {
  const track = el("div", "lvd-seg-track lvd-views");
  const bar = el("div", "lvd-seg");
  bar.setAttribute("role", "group");
  if (label) bar.setAttribute("aria-label", label);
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
  // The block is redrawn on every choice: put the chosen one back in view.
  if (pressed) requestAnimationFrame(() => showInRow(bar, pressed, "instant"));
  return track;
}

// The pictures of those lists: a clock (kick-off), a stadium, a whistle
// (referee), a globe (country), a calendar (founded), people (capacity).
export const INFO_PICTURES = {
  kickoff: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  // A stadium seen from above: the stands around a pitch with its halfway
  // line and centre circle.
  venue: '<rect x="2" y="4.5" width="20" height="15" rx="7.5"/><rect x="6.5" y="8.5" width="11" height="7" rx="1"/><path d="M12 8.5v7"/><circle cx="12" cy="12" r="1.6"/>',
  referee: '<circle cx="8.5" cy="14" r="5"/><circle cx="8.5" cy="14" r="1.3"/><path d="M11.5 10L20.5 6.5V10.5L13 13"/>',
  country: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5s1.2-6.2 3.6-8.5z"/>',
  founded: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>',
  capacity: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.5-3.2 2.6-5 5.5-5s5 1.8 5.5 5"/><circle cx="16.5" cy="9" r="2.4"/><path d="M15.5 14.1c2.6-.3 4.6 1.4 5 4.4"/>',
  coach: '<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20c.6-4 3.3-6.5 7-6.5s6.4 2.5 7 6.5"/>',
};

// A list of facts as iOS lists them, each row a small picture and its value
// (a match's kick-off, ground and referee; a team's country, founding year
// and ground). The word stays for screen readers and as a tooltip.
// `rows`: [{ picture (SVG paths), label, value }]; rows without a value are
// left out. Styles: .lvd-info (live-match.css).
export function infoList(rows) {
  const info = el("dl", "lvd-card lvd-info");
  for (const { picture, label, value } of rows) {
    if (value === null || value === undefined || value === "") continue;
    const line = el("div", "lvd-info-row");
    const term = el("dt", "lvd-info-term");
    term.title = label;
    term.append(icon(picture, "lvd-info-icon", { strokeWidth: 1.7 }), el("span", "lv-sr", label));
    line.append(term, el("dd", null, String(value)));
    info.append(line);
  }
  return info;
}

// Makes a team's place on screen (a crest and name in a match's header, a
// row of a table) open the team's page (owner, 2026-12-03). A press that
// moved (a table's numbers dragged sideways, a scroll) is not a tap.
// `focusable`: false where the node sits inside a part screen readers skip
// (a table's drawn grid); its readable copy gets its own button.
// Styles: .lv-team-tap (live-team.css).
const TAP_SLOP_PX = 8;

export function tapTeam(node, team, onOpen, { focusable = true } = {}) {
  if (!onOpen || !team?.id) return node;
  node.classList.add("lv-team-tap");
  let from = null;
  node.addEventListener("pointerdown", (e) => { from = { x: e.clientX, y: e.clientY }; }, { passive: true });
  node.addEventListener("click", (e) => {
    const moved = from && (Math.abs(e.clientX - from.x) > TAP_SLOP_PX || Math.abs(e.clientY - from.y) > TAP_SLOP_PX);
    from = null;
    if (moved && e.detail > 0) return;
    onOpen(team);
  });
  if (focusable) {
    node.setAttribute("role", "button");
    node.tabIndex = 0;
    node.setAttribute("aria-label", team.name);
    node.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      onOpen(team);
    });
  }
  return node;
}
