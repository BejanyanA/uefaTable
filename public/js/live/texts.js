// The Live screens' words in the visitor's language: one place for every
// view (owner, 2026-11-30: shared parts, not copies). The texts themselves
// are in ../shared/langMap.js (live_* keys); English fills any gap.

import { langMap, currentLang } from "../modules/LanguageManager.js";
import { countryKey } from "./format.js";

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

// A country name from the API ("Spain") in the visitor's language, or as it
// came when we have no text for it.
export function countryName(name) {
  const key = countryKey(name);
  return (langMap[currentLang] && langMap[currentLang][key]) || langMap.en[key] || name;
}
