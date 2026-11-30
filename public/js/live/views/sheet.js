// The sheets of the Live screens (a match, a league's table): they rise
// from the bottom, and the chevron takes them down again (owner,
// 2026-11-30). Shared by matchView.js and standingsView.js.

// While it rises, the sheet is above the frosted band at the top of the
// page (live-data.css, .liveDataPage::before), or its chevron and title pass
// under the blur (owner, 2026-11-30). Only while it rises: afterwards its
// content must scroll under the band again.
// TEMPORARY (2026-11-30, debugging on the iPhone): ?lvslow slows the rise.
if ((performance.getEntriesByType("navigation")[0]?.name || location.href).includes("lvslow")) sessionStorage.setItem("lvslow", "1");
const SLOW = () => sessionStorage.getItem("lvslow") === "1";

export function enterSheet(root) {
  if (SLOW()) { root.style.animationDuration = "6s"; }
  root.classList.add("is-entering");
  const done = () => root.classList.remove("is-entering");
  root.addEventListener("animationend", (e) => { if (e.target === root) done(); }, { once: false });
  // No animation (reduced motion) or one that never ends: not for long.
  setTimeout(done, SLOW() ? 6500 : 600);
}

// The view's own destroy() removes the root; a sheet that is leaving is
// removed once it has slid away instead.
export function removeSheet(root) {
  if (!root.classList.contains("is-leaving")) {
    root.remove();
    return;
  }
  const drop = () => root.remove();
  root.addEventListener("animationend", (e) => { if (e.target === root) drop(); });
  setTimeout(drop, 400);
}

// The chevron: `back()` closes the sheet at once (the list it came from is
// back underneath and takes taps straight away), while the sheet slides
// down over it like an iOS sheet.
export function leaveSheet(root, back) {
  if (root.classList.contains("is-leaving")) return;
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
