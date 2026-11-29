// TEMPORARY (2026-11-29): finds out why taps on match rows do nothing on the
// owner's phone. Loaded only on non-production hosts with ?tapdebug=1 in the
// address. Shows, in a small box at the bottom, what each touch reached.
// Remove this file and its loader in liveData.js once the cause is fixed.

const describe = (el) => {
  if (!el || !el.tagName) return String(el);
  const cls = typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
  return el.tagName.toLowerCase() + cls;
};

export function startTapDebug() {
  if (document.getElementById("lv-tapdebug")) return;
  const box = document.createElement("pre");
  box.id = "lv-tapdebug";
  box.style.cssText = "position:fixed;left:6px;right:6px;bottom:6px;z-index:99999;max-height:38vh;overflow:hidden;margin:0;padding:6px 8px;border-radius:12px;background:rgba(0,0,0,.85);color:#30d158;font:11px/1.35 ui-monospace,Menlo,monospace;white-space:pre-wrap;pointer-events:none";
  document.body.append(box);
  const lines = [];
  const add = (text) => {
    lines.push(text);
    while (lines.length > 14) lines.shift();
    box.textContent = lines.join("\n");
  };
  add(`tap debug on · ${navigator.userAgent.replace(/^Mozilla\/5\.0 /, "").slice(0, 90)}`);

  const t0 = performance.now();
  const at = () => `${((performance.now() - t0) / 1000).toFixed(1)}s`;
  const listen = (type) => document.addEventListener(type, (e) => {
    const point = e.changedTouches ? e.changedTouches[0] : e;
    const x = Math.round(point.clientX ?? 0);
    const y = Math.round(point.clientY ?? 0);
    const hit = document.elementFromPoint(x, y);
    add(`${at()} ${type} @${x},${y} target=${describe(e.target)} hit=${describe(hit)}${e.defaultPrevented ? " PREVENTED" : ""}`);
  }, { capture: true, passive: true });
  ["touchstart", "touchend", "touchcancel", "click"].forEach(listen);

  // Did a click reach a match link and leave Live's list?
  addEventListener("popstate", () => add(`${at()} address ${location.search}`));
  const push = history.pushState.bind(history);
  history.pushState = (...args) => { push(...args); add(`${at()} opened ${location.search}`); };
  const sc = document.scrollingElement;
  add(`scroller=${describe(sc)} body.scrollTop=${document.body.scrollTop} vv=${Math.round(visualViewport?.scale * 100) / 100}`);
}
