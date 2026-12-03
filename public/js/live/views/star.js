// The favorite star (owner, 2026-12-03), one for every place that has it: a
// match row, and the bar of a match's, a team's and a competition's sheet.
// Filled yellow when the thing is a favorite, an outline otherwise. Every
// star on the page follows a change at once (one listener for all: a row that
// is thrown away leaves nothing behind). Styles: .lv-star and
// .lvd-star (live-favorites.css).

import { onFavoritesChange } from "../favorites.js";
import { t } from "../texts.js";
import { el, icon } from "./dom.js";

const STAR = '<path d="M12 3.6l2.53 5.13 5.66.82-4.1 4 .97 5.64L12 16.53l-5.06 2.66.97-5.64-4.1-4 5.66-.82z"/>';

// button -> () => boolean
const shown = new WeakMap();

function paint(button) {
  const isOn = shown.get(button);
  if (!isOn) return;
  const on = Boolean(isOn());
  button.classList.toggle("is-on", on);
  button.setAttribute("aria-pressed", String(on));
  button.setAttribute("aria-label", t(on ? "live_fav_remove" : "live_fav_add"));
}

function paintAll() {
  for (const button of document.querySelectorAll(".lv-star, .lvd-star")) paint(button);
}

onFavoritesChange(paintAll);
if (typeof document !== "undefined") document.addEventListener("app:language-changed", paintAll);

// `isOn()`: is it a favorite now; `toggle()`: star or unstar it.
// `className`: "lv-star" on a row, "lvd-star" in a sheet's bar.
export function starButton({ isOn, toggle, className = "lv-star" }) {
  const button = el("button", className);
  button.type = "button";
  button.append(icon(STAR, "lv-star-icon", { strokeWidth: 1.8 }));
  button.addEventListener("click", (e) => {
    // On a row, the row's own link stays shut.
    e.preventDefault();
    e.stopPropagation();
    toggle();
  });
  shown.set(button, isOn);
  paint(button);
  return button;
}

// The star of a sheet whose subject changes in place (a team's page opened
// on another team): it asks again.
export function repaintStar(button, isOn) {
  if (isOn) shown.set(button, isOn);
  paint(button);
}

// A small filled star that only shows (no button): the Favorites block's
// heading, a starred competition in the Standings and Matches lists.
export function favoriteMark(className = "lv-fav-mark") {
  const mark = el("span", className);
  mark.setAttribute("aria-hidden", "true");
  mark.append(icon(STAR, "lv-star-icon", { strokeWidth: 1.8 }));
  return mark;
}
