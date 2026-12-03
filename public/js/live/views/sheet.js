// The sheets of the Live screens (a match, a league's table): they rise
// from the bottom, and the chevron takes them down again (owner,
// 2026-11-30). Shared by matchView.js and standingsView.js.

// While it rises, the sheet is above the frosted band at the top of the
// page (live-data.css, .liveDataPage::before), or its chevron and title pass
// under the blur (owner, 2026-11-30). Only while it rises: afterwards its
// content must scroll under the band again.
//
// `rise` false: the sheet is in place at once (opened from the address, on
// a refresh or a shared link: owner, 2026-12-02).
export function enterSheet(root, rise = true) {
  if (!rise) {
    root.classList.add("is-placed");
    return;
  }
  root.classList.add("is-entering");
  const done = () => root.classList.remove("is-entering");
  root.addEventListener("animationend", (e) => { if (e.target === root) done(); }, { once: false });
  // No animation (reduced motion) or one that never ends: not for long.
  setTimeout(done, 600);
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

// Pull a sheet down to close it, as an iOS sheet (owner, 2026-11-30): while
// the page is at its top, a finger moving clearly down drags the sheet with
// it; let go after a quarter of the screen, or with a quick flick, and
// `close()` runs (the chevron's way out, which slides on from where the
// finger left it); otherwise the sheet springs back.
const PULL_CLOSE_SHARE = 0.25;
const PULL_FLICK_SPEED = 0.6; // px per ms
const PULL_FLICK_MIN_PX = 60;
const PULL_START_PX = 8;

export function watchPullDown(root, close) {
  let drag = null;
  const atTop = () => (document.body.scrollTop || document.documentElement.scrollTop || window.scrollY || 0) <= 0;
  root.addEventListener("touchstart", (e) => {
    drag = null;
    if (e.touches.length !== 1 || root.classList.contains("is-leaving") || !atTop()) return;
    const t = e.touches[0];
    const at = performance.now();
    drag = { x: t.clientX, y: t.clientY, dy: 0, active: false, lastY: t.clientY, lastAt: at, speed: 0 };
  }, { passive: true });
  root.addEventListener("touchmove", (e) => {
    if (!drag || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - drag.x;
    const dy = t.clientY - drag.y;
    if (!drag.active) {
      // Sideways (a tab swipe, the table's numbers) or up: not a pull.
      if (Math.abs(dx) > PULL_START_PX || dy < -PULL_START_PX) { drag = null; return; }
      if (dy < PULL_START_PX || Math.abs(dx) > dy || !atTop()) return;
      drag.active = true;
      root.style.transition = "none";
    }
    // The page must not bounce or scroll while the sheet follows the finger.
    e.preventDefault();
    const now = performance.now();
    drag.speed = (t.clientY - drag.lastY) / Math.max(1, now - drag.lastAt);
    drag.lastY = t.clientY;
    drag.lastAt = now;
    drag.dy = Math.max(0, dy - PULL_START_PX);
    root.style.transform = `translateY(${drag.dy}px)`;
  }, { passive: false });
  const end = () => {
    const done = drag;
    drag = null;
    if (!done || !done.active) return;
    const far = done.dy > window.innerHeight * PULL_CLOSE_SHARE;
    const flick = done.dy > PULL_FLICK_MIN_PX && done.speed > PULL_FLICK_SPEED;
    if (far || flick) {
      // The slide down starts where the finger let go (--lvd-drag, lvd-out).
      root.style.transform = "";
      root.style.transition = "";
      root.style.setProperty("--lvd-drag", `${done.dy}px`);
      close();
      return;
    }
    root.style.transition = "transform 0.25s cubic-bezier(0.2, 0.85, 0.25, 1)";
    root.style.transform = "";
    root.addEventListener("transitionend", () => { root.style.transition = ""; }, { once: true });
  };
  root.addEventListener("touchend", end, { passive: true });
  root.addEventListener("touchcancel", end, { passive: true });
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
  // The rows pinned on screen: the header, and a competition's tab row.
  const pinned = [bar, ...root.querySelectorAll(".lvc-tabs")];
  const pinnedTops = pinned.map((x) => x.getBoundingClientRect().top);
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
  for (const x of pinned) {
    x.style.position = "relative";
    x.style.top = "0px";
  }
  root.scrollTop = Math.max(0, body.getBoundingClientRect().top - bodyTop);
  pinned.forEach((x, i) => { x.style.transform = `translateY(${pinnedTops[i] - x.getBoundingClientRect().top}px)`; });
  root.querySelector("#lvd-panel")?.removeAttribute("id");
  root.classList.add("is-leaving");
  back();
  carrySwipesWhileLeaving();
}

// While a sheet slides down over the list, iPhone Safari gives a finger
// that lands on it to the sheet, even though it lets taps through, and
// then scrolls nothing: the first swipe right after the chevron did not
// move the list (owner, 2026-12-02). So during that quarter second the page
// scrolls the list itself, following the finger and gliding on after it
// lets go, as iOS would. Only the list's own scrolling (document.body), never
// the window, which must stay at 0 or taps land off target.
const GLIDE_SLOWING = 0.998; // per ms, iOS's normal deceleration
const GLIDE_STOP_SPEED = 0.02; // px per ms
// The listeners are there only while a sheet leaves (and a swipe or glide
// that began then), not to slow every scroll of the page afterwards.
let carrying = null;

function carrySwipesWhileLeaving() {
  if (carrying) return;
  const page = document.body;
  const leaving = () => !!document.querySelector(".lvd.is-leaving");
  let finger = null;
  let glide = 0;
  const maxTop = () => Math.max(0, page.scrollHeight - page.clientHeight);
  // Instant: the page scrolls smoothly otherwise (style.css), and each step
  // would start a slow glide of its own.
  const scrollTo = (top) => page.scrollTo({ top: Math.min(maxTop(), Math.max(0, top)), behavior: "instant" });
  const stopGlide = () => { cancelAnimationFrame(glide); glide = 0; };
  const onStart = (e) => {
    stopGlide();
    finger = null;
    if (e.touches.length !== 1 || !leaving()) return;
    const t = e.touches[0];
    finger = { x: t.clientX, y: t.clientY, top: page.scrollTop, mine: false, lastY: t.clientY, lastAt: performance.now(), speed: 0 };
  };
  const onMove = (e) => {
    if (!finger || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - finger.x;
    const dy = t.clientY - finger.y;
    if (!finger.mine) {
      // A sideways move (the day strip) is not a scroll of the list.
      if (Math.abs(dx) > Math.abs(dy)) {
        if (Math.abs(dx) > 10) finger = null;
        return;
      }
      finger.mine = true;
    }
    if (e.cancelable) e.preventDefault();
    const now = performance.now();
    // Smoothed, so one uneven event does not decide the glide.
    finger.speed = 0.6 * ((t.clientY - finger.lastY) / Math.max(1, now - finger.lastAt)) + 0.4 * finger.speed;
    finger.lastY = t.clientY;
    finger.lastAt = now;
    scrollTo(finger.top - dy);
  };
  const onEnd = () => {
    const done = finger;
    finger = null;
    // A finger that stopped before lifting does not glide.
    let speed = done && done.mine && performance.now() - done.lastAt < 80 ? -done.speed : 0;
    if (Math.abs(speed) <= GLIDE_STOP_SPEED) { stopIfIdle(); return; }
    let last = performance.now();
    const frame = (now) => {
      const ms = Math.max(1, now - last);
      last = now;
      const before = page.scrollTop;
      scrollTo(before + speed * ms);
      speed *= GLIDE_SLOWING ** ms;
      if (Math.abs(speed) > GLIDE_STOP_SPEED && page.scrollTop !== before) glide = requestAnimationFrame(frame);
      else { glide = 0; stopIfIdle(); }
    };
    glide = requestAnimationFrame(frame);
  };
  const capture = { capture: true };
  const stopIfIdle = () => {
    if (finger || glide || leaving()) return;
    clearInterval(carrying.check);
    document.removeEventListener("touchstart", onStart, capture);
    document.removeEventListener("touchmove", onMove, capture);
    document.removeEventListener("touchend", onEnd, capture);
    document.removeEventListener("touchcancel", onEnd, capture);
    carrying = null;
  };
  document.addEventListener("touchstart", onStart, { capture: true, passive: true });
  document.addEventListener("touchmove", onMove, { capture: true, passive: false });
  document.addEventListener("touchend", onEnd, { capture: true, passive: true });
  document.addEventListener("touchcancel", onEnd, { capture: true, passive: true });
  carrying = { check: setInterval(stopIfIdle, 200) };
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
// After this much movement the gesture is sideways or up and down, and stays
// so until the finger lifts: a sideways swipe never moves the page up or
// down (owner, 2026-12-04), and a scroll is never taken for a swipe.
const LOCK_PX = 6;

// `onSwipe(step)`: +1 for the next tab (a swipe to the left), -1 for the
// previous one.
export function watchSwipes(area, onSwipe) {
  let start = null;
  area.addEventListener("touchstart", (e) => {
    const touch = e.touches.length === 1 ? e.touches[0] : null;
    const edge = touch && (touch.clientX < EDGE_PX || touch.clientX > window.innerWidth - EDGE_PX);
    // The tab rows scroll sideways themselves. A table's numbers too, but
    // only until their end (owner, 2026-11-30): a swipe they can no longer
    // follow, because they already show their last (or first) column in
    // that direction, changes tab; one that moves them does not.
    const grid = touch && e.target.closest(".lvd-st-grid");
    const strip = grid && grid.lvdStrip;
    const at = strip ? strip.at() : 0;
    start = touch && !edge && !e.target.closest(".lvd-seg") && (!grid || strip)
      ? { x: touch.clientX, y: touch.clientY, at: performance.now(), strip: strip ? { first: at <= 1, last: at >= strip.end() - 1 } : null }
      : null;
  }, { passive: true });
  // Where the finger last was: iOS may cancel a quick flick instead of
  // ending it, and the flick still counts. Not passive: a move found to be
  // sideways keeps the page from scrolling up or down while it lasts.
  area.addEventListener("touchmove", (e) => {
    if (!start || e.touches.length !== 1) return;
    const touch = e.touches[0];
    start.last = { x: touch.clientX, y: touch.clientY };
    const dx = Math.abs(touch.clientX - start.x);
    const dy = Math.abs(touch.clientY - start.y);
    if (!start.axis && Math.max(dx, dy) >= LOCK_PX) start.axis = dx > dy ? "x" : "y";
    if (start.axis === "x" && e.cancelable) e.preventDefault();
  }, { passive: false });
  const finish = (point) => {
    if (!start || !point) { start = null; return; }
    const start0 = start;
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    const ms = Math.max(1, performance.now() - start.at);
    start = null;
    // Begun up or down: a scroll, whatever it did later.
    if (start0.axis === "y") return;
    const across = Math.abs(dx);
    // Clearly more sideways than up or down.
    if (across < Math.abs(dy) * 1.2) return;
    const flick = across >= SWIPE_FLICK_PX && across / ms >= SWIPE_FLICK_SPEED;
    const swipe = across >= SWIPE_MIN_PX && ms < SWIPE_MAX_MS;
    if (!flick && !swipe) return;
    const step = dx < 0 ? 1 : -1;
    // On a table: only past its numbers' end in that direction.
    if (start0.strip && (step > 0 ? !start0.strip.last : !start0.strip.first)) return;
    onSwipe(step);
  };
  area.addEventListener("touchend", (e) => {
    const touch = e.changedTouches[0];
    finish(touch && { x: touch.clientX, y: touch.clientY });
  }, { passive: true });
  area.addEventListener("touchcancel", () => finish(start && start.last), { passive: true });
}
