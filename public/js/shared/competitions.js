// The competitions this site features, with our own keys: one list for the
// Live API (routes_endpoints/live/competitions.js builds its records from it)
// and the site's server worker (shared/liveSeo.js gives each one its own
// pages for search engines). Pure data, no imports: it must load in both
// Workers and in the browser.
//
// The order of this list is the order clients show them in: the owner chose
// Champions League first and World Cup right before EURO. Our keys appear in
// addresses and menus, so they never change, whichever data provider we use.
// Each provider keeps its own references to these keys in its own folder.
//
// `searchNames`: the competition's name in each language for search titles
// and headings, where people search it by another name than the one the
// app shows ("Ligue des champions", "Չեմպիոնների լիգա"). `name` is used when
// a language has none. `searchPages: false` keeps a competition out of
// search engines (no current data).

const SPAIN = { name: "Spain" };
const ENGLAND = { name: "England" };
const FRANCE = { name: "France" };
const ITALY = { name: "Italy" };
const GERMANY = { name: "Germany" };
const NETHERLANDS = { name: "Netherlands" };

export const COMPETITIONS = [
  { key: "champions-league", name: "Champions League", kind: "cup", country: null, logo: "championsLeague.png", hasStandings: true,
    searchNames: { fr: "Ligue des champions", am: "Չեմպիոնների լիգա" } },

  { key: "la-liga", name: "La Liga", kind: "league", country: SPAIN, logo: "laliga.png", hasStandings: true,
    searchNames: { fr: "Liga", am: "Լա Լիգա" } },
  { key: "spanish-super-cup", name: "Super Cup", kind: "cup", country: SPAIN, logo: "spanishSuperCup.png",
    searchNames: { en: "Spanish Super Cup", fr: "Supercoupe d'Espagne", am: "Իսպանիայի սուպերգավաթ" } },
  { key: "copa-del-rey", name: "Copa del Rey", kind: "cup", country: SPAIN, logo: "copaDelRey.png",
    searchNames: { fr: "Coupe du Roi", am: "Իսպանիայի գավաթ" } },

  { key: "premier-league", name: "Premier League", kind: "league", country: ENGLAND, logo: "premierLeague.png", hasStandings: true,
    searchNames: { am: "Պրեմիեր լիգա" } },
  { key: "community-shield", name: "Community Shield", kind: "cup", country: ENGLAND, logo: "communityShield.png",
    searchNames: { am: "Անգլիայի սուպերգավաթ" } },
  { key: "fa-cup", name: "FA Cup", kind: "cup", country: ENGLAND, logo: "englandFaCup.png",
    searchNames: { am: "Անգլիայի գավաթ" } },

  { key: "ligue-1", name: "Ligue 1", kind: "league", country: FRANCE, logo: "frenchLigue1.png", hasStandings: true,
    searchNames: { am: "Լիգա 1" } },
  { key: "trophee-des-champions", name: "Trophée des Champions", kind: "cup", country: FRANCE, logo: "tropheeDesChampions.png",
    searchNames: { fr: "Trophée des champions", am: "Ֆրանսիայի սուպերգավաթ" } },
  { key: "coupe-de-france", name: "Coupe de France", kind: "cup", country: FRANCE, logo: "coupeDeFrance.png",
    searchNames: { am: "Ֆրանսիայի գավաթ" } },

  { key: "serie-a", name: "Serie A", kind: "league", country: ITALY, logo: "serieA.png", hasStandings: true,
    searchNames: { am: "Սերիա Ա" } },
  { key: "italian-super-cup", name: "Super Cup", kind: "cup", country: ITALY, logo: "italianSuperCup.png",
    searchNames: { en: "Italian Super Cup", fr: "Supercoupe d'Italie", am: "Իտալիայի սուպերգավաթ" } },
  { key: "coppa-italia", name: "Coppa Italia", kind: "cup", country: ITALY, logo: "coppaItalia.png",
    searchNames: { fr: "Coupe d'Italie", am: "Իտալիայի գավաթ" } },

  { key: "bundesliga", name: "Bundesliga", kind: "league", country: GERMANY, logo: "bundesliga.png", hasStandings: true,
    searchNames: { am: "Բունդեսլիգա" } },
  { key: "german-super-cup", name: "Super Cup", kind: "cup", country: GERMANY, logo: "germanySuperCup.png",
    searchNames: { en: "German Super Cup", fr: "Supercoupe d'Allemagne", am: "Գերմանիայի սուպերգավաթ" } },
  { key: "dfb-pokal", name: "DFB Pokal", kind: "cup", country: GERMANY, logo: "germanyDfbCup.png",
    searchNames: { fr: "Coupe d'Allemagne", am: "Գերմանիայի գավաթ" } },

  { key: "eredivisie", name: "Eredivisie", kind: "league", country: NETHERLANDS, logo: "eredivisie.png", hasStandings: true,
    searchNames: { am: "Էրեդիվիզիե" } },
  { key: "dutch-super-cup", name: "Super Cup", kind: "cup", country: NETHERLANDS, logo: "nethSuperCup.png",
    searchNames: { en: "Dutch Super Cup", fr: "Supercoupe des Pays-Bas", am: "Նիդեռլանդների սուպերգավաթ" } },
  { key: "knvb-beker", name: "KNVB Beker", kind: "cup", country: NETHERLANDS, logo: "knvbBeker.png",
    searchNames: { fr: "Coupe des Pays-Bas", am: "Նիդեռլանդների գավաթ" } },

  { key: "europa-league", name: "Europa League", kind: "cup", country: null, logo: "europaLeague.png", hasStandings: true,
    searchNames: { fr: "Ligue Europa", am: "Եվրոպայի լիգա" } },
  { key: "world-cup", name: "World Cup", kind: "national", country: null, logo: "worldCup.png", hasStandings: true,
    searchNames: { fr: "Coupe du monde", am: "Աշխարհի առաջնություն" } },
  { key: "euro", name: "EURO", kind: "national", country: null, logo: "euro.png", hasStandings: true,
    searchNames: { am: "ԵՎՐՈ" } },
  // No current data: the provider has no table for it and it is no longer played.
  { key: "confederations-cup", name: "Confederations Cup", kind: "national", country: null, logo: "confederationsCup.png", hasStandings: true,
    searchPages: false },
  { key: "nations-league", name: "Nations League", kind: "national", country: null, logo: "nationsLeague.png", hasStandings: true,
    searchNames: { fr: "Ligue des nations", am: "Ազգերի լիգա" } },
];
