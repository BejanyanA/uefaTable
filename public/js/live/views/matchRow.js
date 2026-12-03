// One match as a row of a list (the day's matches, a competition's rounds):
// time or status, the two teams with crests and red cards, the score. The
// whole row is a link that opens the match. Styles: live-day.css (.lv-match).

import { currentLang } from "../../modules/LanguageManager.js";
import { t } from "../texts.js";
import * as api from "../api.js";
import { kickoffTime, localDate, matchStatus, redCards, scoreText, shortDate } from "../format.js";
import { isMatchFavorite, toggleMatch } from "../favorites.js";
import { el, logo } from "./dom.js";
import { starButton } from "./star.js";

// How long a row stays highlighted after its score changes.
const FLASH_MS = 2200;

function drawSide(parts, which) {
  const line = el("div", `lv-team lv-team--${which}`);
  const crest = logo(null, 20, "lv-team-logo");
  const name = el("span", "lv-team-name");
  const cards = el("span", "lv-team-cards");
  line.append(crest, name, cards);
  parts[which] = { line, crest, name, cards };
  return line;
}

// `showDate`: the day ("5 Dec") on a small line above the time, for
// lists that run over several days (a competition's rounds, owner
// 2026-11-30). It sits in data-date, so updateRow never touches it.
// Every row has the favorite star at its right end (owner, 2026-12-03).
export function buildRow(match, { href = "#", onOpen = null, timeZone, showDate = false } = {}) {
  const node = el("li", "lv-match");
  const parts = {};
  const when = el("div", "lv-when");
  parts.when = when;
  if (showDate && match.kickoff) {
    when.dataset.date = shortDate(localDate(match.kickoff, timeZone), currentLang);
  }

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
  const link = el("a", "lv-match-link");
  link.href = href;
  link.setAttribute("aria-label", `${match.home.team.name} - ${match.away.team.name}`);
  // A finger or a mouse button going down on a row: the match is about to be
  // opened, so its details start loading now.
  link.addEventListener("pointerdown", () => api.prefetchMatch(match.id), { passive: true });
  link.addEventListener("click", (e) => {
    // New tab or window: leave it to the browser.
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!onOpen) return;
    e.preventDefault();
    onOpen();
  });
  node.append(link);
  node.classList.add("has-star");
  node.append(starButton({ isOn: () => isMatchFavorite(match), toggle: () => toggleMatch(match) }));
  const row = { node, parts, last: {} };
  updateRow(row, match, false, null, timeZone);
  return row;
}

// Write a match into its row, touching only what changed.
export function updateRow(row, match, scoreChanged, announcer, timeZone) {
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

