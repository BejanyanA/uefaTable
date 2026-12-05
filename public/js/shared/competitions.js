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
// app shows ("Ligue des champions", "Չեմպիոնների լիգա", "Лига чемпионов").
// `name` is used when a language has none. `searchPages: false` keeps a
// competition out of search engines (no current data).

const SPAIN = { name: "Spain" };
const ENGLAND = { name: "England" };
const FRANCE = { name: "France" };
const ITALY = { name: "Italy" };
const GERMANY = { name: "Germany" };
const NETHERLANDS = { name: "Netherlands" };

export const COMPETITIONS = [
  { key: "champions-league", name: "Champions League", kind: "cup", country: null, logo: "championsLeague.png", hasStandings: true,
    searchNames: { fr: "Ligue des champions", am: "Չեմպիոնների լիգա", ru: "Лига чемпионов" } },

  { key: "la-liga", name: "La Liga", kind: "league", country: SPAIN, logo: "laliga.png", hasStandings: true,
    searchNames: { fr: "Liga", am: "Լա Լիգա", ru: "Ла Лига" } },
  { key: "spanish-super-cup", name: "Super Cup", kind: "cup", country: SPAIN, logo: "spanishSuperCup.png",
    searchNames: { en: "Spanish Super Cup", fr: "Supercoupe d'Espagne", am: "Իսպանիայի սուպերգավաթ", ru: "Суперкубок Испании" } },
  { key: "copa-del-rey", name: "Copa del Rey", kind: "cup", country: SPAIN, logo: "copaDelRey.png",
    searchNames: { fr: "Coupe du Roi", am: "Իսպանիայի գավաթ", ru: "Кубок Испании" } },

  { key: "premier-league", name: "Premier League", kind: "league", country: ENGLAND, logo: "premierLeague.png", hasStandings: true,
    searchNames: { am: "Պրեմիեր լիգա", ru: "Премьер-лига" } },
  { key: "community-shield", name: "Community Shield", kind: "cup", country: ENGLAND, logo: "communityShield.png",
    searchNames: { am: "Անգլիայի սուպերգավաթ", ru: "Суперкубок Англии" } },
  { key: "fa-cup", name: "FA Cup", kind: "cup", country: ENGLAND, logo: "englandFaCup.png",
    searchNames: { am: "Անգլիայի գավաթ", ru: "Кубок Англии" } },

  { key: "ligue-1", name: "Ligue 1", kind: "league", country: FRANCE, logo: "frenchLigue1.png", hasStandings: true,
    searchNames: { am: "Լիգա 1", ru: "Лига 1" } },
  { key: "trophee-des-champions", name: "Trophée des Champions", kind: "cup", country: FRANCE, logo: "tropheeDesChampions.png",
    searchNames: { fr: "Trophée des champions", am: "Ֆրանսիայի սուպերգավաթ", ru: "Суперкубок Франции" } },
  { key: "coupe-de-france", name: "Coupe de France", kind: "cup", country: FRANCE, logo: "coupeDeFrance.png",
    searchNames: { am: "Ֆրանսիայի գավաթ", ru: "Кубок Франции" } },

  { key: "serie-a", name: "Serie A", kind: "league", country: ITALY, logo: "serieA.png", hasStandings: true,
    searchNames: { am: "Սերիա Ա", ru: "Серия А" } },
  { key: "italian-super-cup", name: "Super Cup", kind: "cup", country: ITALY, logo: "italianSuperCup.png",
    searchNames: { en: "Italian Super Cup", fr: "Supercoupe d'Italie", am: "Իտալիայի սուպերգավաթ", ru: "Суперкубок Италии" } },
  { key: "coppa-italia", name: "Coppa Italia", kind: "cup", country: ITALY, logo: "coppaItalia.png",
    searchNames: { fr: "Coupe d'Italie", am: "Իտալիայի գավաթ", ru: "Кубок Италии" } },

  { key: "bundesliga", name: "Bundesliga", kind: "league", country: GERMANY, logo: "bundesliga.png", hasStandings: true,
    searchNames: { am: "Բունդեսլիգա", ru: "Бундеслига" } },
  { key: "german-super-cup", name: "Super Cup", kind: "cup", country: GERMANY, logo: "germanySuperCup.png",
    searchNames: { en: "German Super Cup", fr: "Supercoupe d'Allemagne", am: "Գերմանիայի սուպերգավաթ", ru: "Суперкубок Германии" } },
  { key: "dfb-pokal", name: "DFB Pokal", kind: "cup", country: GERMANY, logo: "germanyDfbCup.png",
    searchNames: { fr: "Coupe d'Allemagne", am: "Գերմանիայի գավաթ", ru: "Кубок Германии" } },

  { key: "eredivisie", name: "Eredivisie", kind: "league", country: NETHERLANDS, logo: "eredivisie.png", hasStandings: true,
    searchNames: { am: "Էրեդիվիզիե", ru: "Эредивизи" } },
  { key: "dutch-super-cup", name: "Super Cup", kind: "cup", country: NETHERLANDS, logo: "nethSuperCup.png",
    searchNames: { en: "Dutch Super Cup", fr: "Supercoupe des Pays-Bas", am: "Նիդեռլանդների սուպերգավաթ", ru: "Суперкубок Нидерландов" } },
  { key: "knvb-beker", name: "KNVB Beker", kind: "cup", country: NETHERLANDS, logo: "knvbBeker.png",
    searchNames: { fr: "Coupe des Pays-Bas", am: "Նիդեռլանդների գավաթ", ru: "Кубок Нидерландов" } },

  { key: "europa-league", name: "Europa League", kind: "cup", country: null, logo: "europaLeague.png", hasStandings: true,
    searchNames: { fr: "Ligue Europa", am: "Եվրոպայի լիգա", ru: "Лига Европы" } },
  { key: "world-cup", name: "World Cup", kind: "national", country: null, logo: "worldCup.png", hasStandings: true,
    searchNames: { fr: "Coupe du monde", am: "Աշխարհի առաջնություն", ru: "Чемпионат мира" } },
  { key: "euro", name: "EURO", kind: "national", country: null, logo: "euro.png", hasStandings: true,
    searchNames: { am: "ԵՎՐՈ", ru: "Евро" } },
  // No current data: the provider has no table for it and it is no longer played.
  { key: "confederations-cup", name: "Confederations Cup", kind: "national", country: null, logo: "confederationsCup.png", hasStandings: true,
    searchPages: false },
  { key: "nations-league", name: "Nations League", kind: "national", country: null, logo: "nationsLeague.png", hasStandings: true,
    searchNames: { fr: "Ligue des nations", am: "Ազգերի լիգա", ru: "Лига наций" } },
];
