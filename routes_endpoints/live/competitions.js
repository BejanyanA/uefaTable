// The competitions this site features, as Live API records. The list itself
// (keys, names, order, which have a table) is shared with the site's server
// worker: public/js/shared/competitions.js. Change it there.

import { makeCompetition } from "./model.js";
import { COMPETITIONS } from "../../public/js/shared/competitions.js";

const LOGOS = "https://uefaresults.com/assets/league_logos/";

// Only the fields the API returns: the search names and flags stay on the site.
const LIST = COMPETITIONS.map(({ key, name, kind, country, logo, hasStandings }) => ({ key, name, kind, country, logo, hasStandings }));

export const FEATURED = Object.freeze(
  LIST.map((c) => Object.freeze(makeCompetition({ ...c, logo: LOGOS + c.logo, featured: true })))
);

const BY_KEY = new Map(FEATURED.map((c, index) => [c.key, { competition: c, index }]));

export function featuredCompetition(key) {
  return BY_KEY.get(key)?.competition || null;
}

// Position in the featured order, or -1 for a competition we do not feature.
export function featuredIndex(key) {
  return BY_KEY.has(key) ? BY_KEY.get(key).index : -1;
}
