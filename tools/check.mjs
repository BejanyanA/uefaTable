// Quick "did I break anything?" check for the whole project.
//
//   npm run check                              -> code checks + the dev site
//   npm run check -- http://localhost:8788     -> code checks + a local site (npm run dev:site)
//   npm run check -- https://uefaresults.com   -> code checks + production (read-only requests)
//   npm run check -- --local                   -> code checks only, no network
//
// It only reads: plain GET requests and one empty login POST that the API
// rejects. It does not replace looking at the changed screen in a browser at
// phone and desktop widths, logged in and logged out.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const localOnly = args.includes("--local");
const base = (args.find((a) => /^https?:\/\//.test(a)) || "https://dev.uefatable.pages.dev").replace(/\/$/, "");
const isProduction = /^https:\/\/(www\.)?uefaresults\.com$/.test(base);
const api = isProduction ? "https://api.uefaresults.com" : "https://uefa-app-dev.bejanyanaper.workers.dev";

let failed = 0;
let warned = 0;
const ok = (name) => console.log(`  ok    ${name}`);
const fail = (name, why) => { failed++; console.log(`  FAIL  ${name}${why ? ` - ${why}` : ""}`); };
const warn = (name, why) => { warned++; console.log(`  warn  ${name}${why ? ` - ${why}` : ""}`); };
const check = (name, pass, why) => (pass ? ok(name) : fail(name, why));

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

// ---------------------------------------------------------------- code checks
console.log("Code");

// 1. Every script parses.
const scripts = [
  ...walk(join(root, "public/js")), ...walk(join(root, "routes_endpoints")),
  ...walk(join(root, "utils")), ...walk(join(root, "tools")),
  join(root, "worker.js"), join(root, "public/_worker.js"),
].filter((f) => /\.(js|mjs)$/.test(f));
const broken = [];
for (const file of scripts) {
  try { execFileSync(process.execPath, ["--check", file], { stdio: "pipe" }); }
  catch (e) { broken.push(`${file.slice(root.length + 1)}: ${String(e.stderr).split("\n").find((l) => /Error/.test(l)) || "syntax error"}`); }
}
check(`${scripts.length} scripts parse`, broken.length === 0, broken.join("; "));

// 2. The module block in index.html (import map with content hashes, preload
// list, app.js tag) matches the files in public/js.
try {
  execFileSync(process.execPath, [join(root, "tools/update-preloads.mjs"), "--check"], { stdio: "pipe" });
  ok("module addresses and preloads are up to date");
} catch { fail("module addresses and preloads are up to date", "run: npm run preloads"); }

// 3. Every translation key exists in every language.
const { langMap } = await import(pathToFileURL(join(root, "public/js/shared/langMap.js")).href);
const langs = Object.keys(langMap);
const allKeys = new Set(langs.flatMap((l) => Object.keys(langMap[l])));
const missing = [];
for (const l of langs) for (const k of allKeys) if (!(k in langMap[l])) missing.push(`${l}.${k}`);
if (missing.length) warn(`translations: ${missing.length} key(s) not in every language`, missing.slice(0, 8).join(", ") + (missing.length > 8 ? ", ..." : ""));
else ok(`translations: ${allKeys.size} keys in ${langs.join(", ")}`);

// 4. No long dashes in lines added since main (project rule: write "-").
try {
  const diff = execFileSync("git", ["diff", "main", "--unified=0", "--", ".", ":(exclude)package-lock.json"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const bad = diff.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++") && /[\u2013\u2014]/.test(l));
  check("no long dashes in lines added since main", bad.length === 0, `${bad.length} line(s), e.g. ${bad[0]?.slice(0, 80)}`);
} catch { warn("no long dashes in lines added since main", "could not compare with main"); }

// 5. The sitemap lists the home page, every landing page and every Live page
//    (screens and competitions) in every language.
const { LANGS, STATIC_SLUGS } = await import(pathToFileURL(join(root, "public/js/shared/appRoutes.js")).href);
const { allLivePages } = await import(pathToFileURL(join(root, "public/js/shared/liveSeo.js")).href);
const locs = (readFileSync(join(root, "public/sitemap.xml"), "utf8").match(/<loc>/g) || []).length;
const expectedLocs = LANGS.length * (STATIC_SLUGS.length + 1) + allLivePages().length;
check(`sitemap has ${expectedLocs} addresses`, locs === expectedLocs, `found ${locs}`);

// 6. Live code speaks our own words: the data provider's name stays inside
//    its own folder, so the provider can be replaced without touching the rest.
{
  const providerName = /api[-_ ]?sports|api[-_ ]?football/i;
  const liveFiles = [
    ...(existsSync(join(root, "public/js/live")) ? walk(join(root, "public/js/live")) : []),
    ...(existsSync(join(root, "routes_endpoints/live")) ? walk(join(root, "routes_endpoints/live")) : []),
    ...(existsSync(join(root, "docs/live-api.md")) ? [join(root, "docs/live-api.md")] : []),
  ].filter((f) => !f.includes(`${sep}providers${sep}`));
  const leaks = [];
  for (const file of liveFiles) {
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (providerName.test(line)) leaks.push(`${file.slice(root.length + 1)}:${i + 1}`);
    });
  }
  check(`provider name stays in its folder (${liveFiles.length} Live file(s) read)`, leaks.length === 0, leaks.slice(0, 6).join(", "));
}

// 7. Language links go both ways. Every language version of a page names all
//    the others (hreflang), and each one it names names it back: Google
//    ignores links that are not returned. Read from the files and the sitemap.
{
  const SITE = "https://uefaresults.com";
  const HREFLANG = { en: "en", am: "hy", fr: "fr", ru: "ru" };
  const expected = [...LANGS.map((l) => HREFLANG[l] || l), "x-default"].sort();
  const altsOf = (html) => Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]));
  const problems = [];
  // Landing pages and the home page: one file per language.
  const fileOf = (url) => {
    const path = url.slice(SITE.length);
    return join(root, "public", path === "/" ? "index.html" : `${path}index.html`);
  };
  const pages = ["", ...STATIC_SLUGS.map((s) => `${s}/`)].flatMap((p) => LANGS.map((l) => `${SITE}/${l === "en" ? "" : `${l}/`}${p}`));
  for (const url of pages) {
    // The home pages are one file (index.html, checked below); the worker
    // gives the translated ones their own canonical.
    if (/\.com\/([a-z]{2}\/)?$/.test(url)) continue;
    const file = fileOf(url);
    if (!existsSync(file)) { problems.push(`${url}: no file`); continue; }
    const alts = altsOf(readFileSync(file, "utf8"));
    if (JSON.stringify(Object.keys(alts).sort()) !== JSON.stringify(expected)) { problems.push(`${url}: has ${Object.keys(alts).sort().join(",")}`); continue; }
    if (!Object.values(alts).includes(url)) problems.push(`${url}: does not name itself`);
    for (const [hl, href] of Object.entries(alts)) {
      if (hl === "x-default") continue;
      const back = existsSync(fileOf(href)) ? altsOf(readFileSync(fileOf(href), "utf8")) : {};
      if (!Object.values(back).includes(url)) problems.push(`${href} does not link back to ${url}`);
    }
  }
  const homeAlts = altsOf(readFileSync(join(root, "public/index.html"), "utf8"));
  if (JSON.stringify(Object.keys(homeAlts).sort()) !== JSON.stringify(expected)) problems.push(`index.html: has ${Object.keys(homeAlts).sort().join(",")}`);
  // Sitemap: each address lists every language, and each one listed is itself
  // in the sitemap with the same list.
  const sitemap = readFileSync(join(root, "public/sitemap.xml"), "utf8");
  const entries = new Map([...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => [m[1].match(/<loc>([^<]+)<\/loc>/)[1], Object.fromEntries([...m[1].matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map((a) => [a[1], a[2]]))]));
  for (const [loc, alts] of entries) {
    if (JSON.stringify(Object.keys(alts).sort()) !== JSON.stringify(expected)) { problems.push(`sitemap ${loc}: has ${Object.keys(alts).sort().join(",")}`); continue; }
    for (const href of Object.values(alts)) {
      if (JSON.stringify(entries.get(href)) !== JSON.stringify(alts)) problems.push(`sitemap ${href} does not match ${loc}`);
    }
  }
  check(`language links go both ways (${pages.length} pages, ${entries.size} sitemap addresses, ${expected.length - 1} languages)`, problems.length === 0, problems.slice(0, 6).join("; "));
}

// ---------------------------------------------------------------- site checks
if (!localOnly) {
  console.log(`\nSite  ${base}`);
  const get = async (path, init = {}) => {
    try { return await fetch(base + path, { redirect: "manual", ...init }); }
    catch (e) { return { status: 0, headers: new Headers(), text: async () => "", error: String(e.cause?.code || e.message) }; }
  };
  const expectStatus = async (path, status) => {
    const r = await get(path);
    check(`${path} -> ${status}`, r.status === status, r.error || `got ${r.status}`);
    return r;
  };

  // Home in every language, translated on the server.
  for (const [path, lang] of [["/", "en"], ["/fr/", "fr"], ["/am/", "hy"], ["/ru/", "ru"]]) {
    const r = await get(path);
    const html = await r.text();
    check(`${path} -> 200, html lang="${lang}"`, r.status === 200 && new RegExp(`<html[^>]*lang="${lang}"`).test(html), r.error || `status ${r.status}`);
  }
  for (const lang of ["fr", "ru"]) {
    const redirect = await get(`/${lang}`);
    check(`/${lang} -> 301 /${lang}/`, redirect.status === 301 && new RegExp(`/${lang}/$`).test(redirect.headers.get("location") || ""), `got ${redirect.status}`);
  }

  // App screens: public ones open, private ones are kept out of Google.
  for (const route of ["home", "livescores", "standings", "matches"]) {
    const r = await expectStatus(`/en/${route}`, 200);
    if (isProduction) check(`/en/${route} is indexable`, !/noindex/i.test(r.headers.get("x-robots-tag") || ""), "has noindex");
  }
  // The Live screens have their own address for Google (shared/liveSeo.js),
  // in each language, not the home page's.
  for (const path of ["/en/livescores", "/en/standings", "/fr/matches", "/am/livescores", "/ru/standings", "/en/standings?league=premier-league", "/fr/matches?league=copa-del-rey", "/ru/standings?league=la-liga"]) {
    const html = await (await get(path)).text();
    const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1] || "";
    check(`${path} has its own canonical`, canonical.endsWith(path), canonical || "no canonical");
  }
  // The Live screens' first addresses redirect, for good, to the new ones.
  for (const [from, to] of [["/en/live", "/en/livescores"], ["/fr/live-standings?league=ligue-1", "/fr/standings?league=ligue-1"], ["/am/live-matches", "/am/matches"], ["/live", "/en/livescores"]]) {
    const r = await get(from);
    const location = r.headers.get("location") || "";
    check(`${from} -> 301 ${to}`, r.status === 301 && location.endsWith(to), `got ${r.status} ${location}`);
  }
  for (const route of ["leagues", "messages", "profile"]) {
    const r = await get(`/en/${route}`);
    check(`/en/${route} -> 200 with noindex`, r.status === 200 && /noindex/i.test(r.headers.get("x-robots-tag") || ""), `status ${r.status}`);
  }

  // Unknown addresses are real 404s (a 200 here is a "soft 404" for Google).
  await expectStatus("/no-such-page-check/", 404);
  await expectStatus("/en/no-such-route-check", 404);

  // Landing pages in every language.
  const pages = STATIC_SLUGS.flatMap((s) => LANGS.map((l) => (l === "en" ? `/${s}/` : `/${l}/${s}/`)));
  const results = await Promise.all(pages.map(async (p) => [p, (await get(p)).status]));
  const badPages = results.filter(([, s]) => s !== 200);
  check(`${pages.length} landing pages -> 200`, badPages.length === 0, badPages.map(([p, s]) => `${p} ${s}`).join(", "));

  // Files every page needs.
  for (const path of ["/js/app.js", "/js/services/config.js", "/css/style.css", "/sitemap.xml", "/robots.txt", "/site.webmanifest"]) {
    await expectStatus(path, 200);
  }

  // API: answers, and only accepts the site's own address.
  console.log(`\nAPI   ${api}`);
  const origin = /localhost|127\.0\.0\.1/.test(base) ? base : new URL(base).origin;
  const apiGet = async (path, init) => { try { return await fetch(api + path, init); } catch (e) { return { status: 0, headers: new Headers(), error: String(e.cause?.code || e.message) }; } };
  const logos = await apiGet("/league-logos", { headers: { Origin: origin } });
  check("/league-logos -> 200 for the site", logos.status === 200 && logos.headers.get("access-control-allow-origin") === origin, logos.error || `status ${logos.status}, allow-origin ${logos.headers.get("access-control-allow-origin")}`);
  const login = await apiGet("/login", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: "{}" });
  check("/login rejects an empty form with 400", login.status === 400, login.error || `status ${login.status}`);
  const stranger = await apiGet("/league-logos", { headers: { Origin: "https://not-this-site.example" } });
  check("another website is refused", stranger.status === 403, stranger.error || `status ${stranger.status}`);
}

console.log(`\n${failed ? `${failed} FAILED` : "All checks passed"}${warned ? `, ${warned} warning(s)` : ""}.`);
process.exit(failed ? 1 : 0);
