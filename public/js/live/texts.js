// The Live screens' words in the visitor's language: one place for every
// view (owner, 2026-11-30: shared parts, not copies). The texts themselves
// are in ../shared/langMap.js (live_* keys); English fills any gap.

import { langMap, currentLang } from "../modules/LanguageManager.js";
import { countryKey, localeFor } from "./format.js";
import { ownRegionName, regionCode } from "../shared/countries.js";

// A text by its key, with {name} parts filled from `vars`. Unknown keys come
// back as they are, so a missing text shows and gets noticed.
export function t(key, vars) {
  const text = (langMap[currentLang] && langMap[currentLang][key]) || langMap.en[key] || key;
  return vars ? text.replace(/\{(\w+)\}/g, (_, name) => (name in vars ? vars[name] : "")) : text;
}

// True if there is a text for `key` (in this language or in English).
export function has(key) {
  return Boolean((langMap[currentLang] && langMap[currentLang][key]) || langMap.en[key]);
}

// A country name from the API ("Spain") in the visitor's language: our own
// text (live_country_*), else the browser's name for it (countries.js, every
// country a player may be born in), else as it came.
export function countryName(name) {
  const key = countryKey(name);
  const ours = langMap[currentLang] && langMap[currentLang][key];
  if (ours) return ours;
  const code = regionCode(name);
  const named = code ? ownRegionName(code, currentLang) || regionName(code) : null;
  return named || langMap.en[key] || name;
}

// The browser's name for a region in the visitor's language, only when it
// really has that language (many have no Armenian: they answer in English).
const regionNames = new Map();
function regionName(code) {
  try {
    if (!regionNames.has(currentLang)) {
      const names = new Intl.DisplayNames([localeFor(currentLang)], { type: "region", fallback: "none" });
      const own = names.resolvedOptions().locale.split("-")[0] === localeFor(currentLang).split("-")[0];
      regionNames.set(currentLang, own ? names : null);
    }
    return regionNames.get(currentLang)?.of(code) || null;
  } catch {
    return null;
  }
}
