import { currentLang } from "./LanguageManager.js";
import { navigateTo } from "./router.js";
import { livePageHead } from "../shared/liveSeo.js";

const TAB_TO_ROUTE = { allGames: "livescores", standings: "standings", matches: "matches" };

let currentTab = "allGames";

// ---------- public API ----------
// The day view: our own screen for the first tab. Loaded only when Live is
// opened, so the home page does not carry it.
let dayViewModule = null;
let matchViewModule = null;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MATCH_RE = /^[A-Za-z0-9_-]{1,40}$/;
const TAB_RE = /^[a-z]{1,20}$/;

// The open match's tab follows in the address, in place (no new history
// entry): Back still closes the match in one step.
function showMatchTabInAddress(tab) {
   if (!openMatch || backPending) return;
   const path = `/${currentLang}/${liveAddress({ date: openMatch.date, match: openMatch.id, tab })}`;
   if (path !== location.pathname + location.search) history.replaceState(history.state, "", path);
}

// The match open on top of the day view, from the address (?match=).
let openMatch = null; // { id, date, fromList, preview }
// Where the day's list was scrolled to when a match was opened from it.
let listScrollY = 0;

function liveAddress({ date = null, match = null, tab = null, league = null } = {}) {
   const params = new URLSearchParams();
   if (date) params.set("date", date);
   if (match) params.set("match", match);
   // A competition's table opened from the list (?league=la-liga).
   else if (league) params.set("league", league);
   // The match's or the competition's open tab (?tab=table): a refresh
   // opens it again.
   if ((match || league) && tab) params.set("tab", tab);
   const query = params.toString();
   return query ? `livescores?${query}` : "livescores";
}

async function showDayView(date, matchId = null, matchTab = null, league = null) {
   const container = document.getElementById("leaguesWidgetContainer");
   if (!container) return;
   dayViewModule = dayViewModule || await import("../live/views/dayView.js");
   // The visitor may have moved to another tab while the module loaded.
   if (currentTab !== "allGames") return;
   const day = DATE_RE.test(date || "") ? date : null;
   dayViewModule.showDay(container, {
      date: day,
      // The chosen day goes into the address, so Back and shared links work.
      onPickDate: (pick) => navigateTo(liveAddress({ date: pick })),
      // So does an opened match; Back closes it again.
      matchLink: (id, onDate) => `/${currentLang}/${liveAddress({ date: onDate, match: id })}`,
      onOpenMatch: (id, onDate, preview) => {
         const open = () => {
            if (currentTab !== "allGames") return;
            listScrollY = currentScrollY();
            openMatch = { id, date: onDate, fromList: true, preview };
            navigateTo(liveAddress({ date: onDate, match: id }));
         };
         // A row tapped while the address is still going back from the last
         // match: pushed now, that Back would undo it, so it waits for it.
         if (backPending) backPending.then = open;
         else open();
      },
      // A competition's name opens its table over the list, as a match does.
      leagueLink: (key, onDate) => `/${currentLang}/${liveAddress({ date: onDate, league: key })}`,
      onOpenLeague: (key, onDate, competition) => {
         const open = () => {
            if (currentTab !== "allGames") return;
            listScrollY = currentScrollY();
            dayLeague = { key, date: onDate, fromList: true, competition };
            navigateTo(liveAddress({ date: onDate, league: key }));
         };
         if (backPending) backPending.then = open;
         else open();
      },
   });
   const matchKey = MATCH_RE.test(matchId || "") ? matchId : null;
   await showDayLeague(container, matchKey ? null : league, day, matchKey ? null : matchTab);
   await showMatchView(container, matchKey, day, matchTab);
   preloadMatchView();
}

// The match screen's code, loaded while the list is idle, so opening a match
// does not wait for it.
function preloadMatchView() {
   if (matchViewModule) return;
   const load = () => { import("../live/views/matchView.js").then((m) => { matchViewModule = matchViewModule || m; }).catch(() => {}); };
   if ("requestIdleCallback" in window) requestIdleCallback(load, { timeout: 3000 });
   else setTimeout(load, 1500);
}

async function showMatchView(container, matchId, date, matchTab = null) {
   if (!matchId) {
      if (matchViewModule && matchViewModule.isMatchOpen()) {
         if (openMatch && openMatch.fromList) showListAgain();
         else matchViewModule.hideMatch();
      }
      openMatch = null;
      // The Back from closeMatch() has landed: a row tapped meanwhile opens now.
      finishBack();
      return;
   }
   // Opened from a competition's tabs: the tab switch on the way here
   // forgot openMatch, so it is taken from what that tap left.
   if ((!openMatch || openMatch.id !== matchId) && fromCompetition && fromCompetition.id === matchId) openMatch = fromCompetition;
   fromCompetition = null;
   // Back from a match opened on a team's page: the match under that team.
   if ((!openMatch || openMatch.id !== matchId) && behindTeamMatch && behindTeamMatch.id === matchId) openMatch = behindTeamMatch;
   // Opened straight from an address (a shared link, a reload).
   if (!openMatch || openMatch.id !== matchId) openMatch = { id: matchId, date, fromList: false };
   matchViewModule = matchViewModule || await import("../live/views/matchView.js");
   if (currentTab !== "allGames" || !openMatch || openMatch.id !== matchId) return;
   // Shown again as it was (a team's page over it closed): where it was.
   const shownAlready = matchViewModule.isMatchOpen(matchId);
   matchViewModule.showMatch(container, {
      id: matchId,
      preview: openMatch.preview || null,
      tab: TAB_RE.test(matchTab || "") ? matchTab : null,
      onTab: showMatchTabInAddress,
      onOpenTeam: openTeamFromPage,
      rise: openMatch.fromList,
   });
   if (!shownAlready) scrollToY(0);
}

// ---------- a competition's table over the day's list (owner, 2026-11-30) ----------
let dayLeague = null; // { key, date, fromList, competition }

async function showDayLeague(container, league, date, tab = null) {
   const key = LEAGUE_RE.test(league || "") ? league : null;
   if (!key) {
      if (standingsModule && standingsModule.isLeagueSheetOpen()) {
         if (dayLeague && dayLeague.fromList) {
            const y = listScrollY;
            standingsModule.hideLeagueSheet();
            scrollToY(y);
            requestAnimationFrame(() => scrollToY(y));
         } else {
            standingsModule.hideLeagueSheet();
         }
      }
      dayLeague = null;
      finishBack();
      return;
   }
   // Opened straight from an address (a shared link, a reload).
   if (!dayLeague || dayLeague.key !== key) dayLeague = { key, date, fromList: false, competition: null };
   standingsModule = standingsModule || await import("../live/views/standingsView.js");
   if (currentTab !== "allGames" || !dayLeague || dayLeague.key !== key) return;
   const wasOpen = standingsModule.isLeagueSheetOpen();
   standingsModule.showLeagueSheet(container, {
      league: key,
      tab: TAB_RE.test(tab || "") ? tab : null,
      competition: dayLeague.competition,
      rise: dayLeague.fromList,
      onClose: closeDayLeague,
      // Its open tab in the address, without a new history entry.
      onTab: (word) => {
         if (!dayLeague || backPending) return;
         const path = `/${currentLang}/${liveAddress({ date: dayLeague.date, league: dayLeague.key, tab: word })}`;
         if (path !== location.pathname + location.search) history.replaceState(history.state, "", path);
      },
      ...COMPETITION_MATCHES,
      onOpenTeam: openTeamFromPage,
   });
   if (!wasOpen) scrollToY(0);
}

// Down from that table: to the list where it was left, or to its day.
function closeDayLeague() {
   if (!dayLeague || backPending) return;
   closedAt = performance.now();
   if (dayLeague.fromList) {
      const y = listScrollY;
      if (standingsModule && standingsModule.isLeagueSheetOpen()) {
         standingsModule.hideLeagueSheet();
         scrollToY(y);
         requestAnimationFrame(() => scrollToY(y));
      }
      backPending = { then: null, timer: setTimeout(finishBack, 1000) };
      history.back();
   } else {
      navigateTo(liveAddress({ date: dayLeague.date }), { replace: true });
   }
}

// Back on the day's list, where it was left.
function showListAgain() {
   const y = listScrollY;
   matchViewModule.hideMatch();
   scrollToY(y);
   requestAnimationFrame(() => scrollToY(y));
}

// Set while closeMatch() waits for the browser's Back (popstate) to land;
// `then` is a match tapped in the meantime, opened once it has.
let backPending = null;
function finishBack() {
   if (!backPending) return;
   const { then, timer } = backPending;
   backPending = null;
   clearTimeout(timer);
   // Each waiting tap checks it is still on its own tab.
   if (then && liveIsOpen) then();
}

// Back from a match: to the list it was opened from, or to its day.
let closedAt = -Infinity;
function closeMatch() {
   if (!openMatch || backPending) return;
   closedAt = performance.now();
   if (openMatch.fromList) {
      // The list shows at once; the address follows with Back, a moment later.
      if (matchViewModule && matchViewModule.isMatchOpen()) showListAgain();
      backPending = { then: null, timer: setTimeout(finishBack, 1000) };
      history.back();
   } else {
      navigateTo(liveAddress({ date: openMatch.date }), { replace: true });
   }
}

// While a match is open, the Live Back buttons (the page's own and the
// arrow in the phone tab bar, which clicks it) close the match instead of
// leaving Live. Escape does the same.
document.addEventListener("click", (e) => {
   if (!e.target.closest || !e.target.closest("#btnBackFromLive")) return;
   // The Back button is back where the match's chevron was the moment the
   // match closes: a second tap of a quick double tap must not leave Live.
   const justClosed = performance.now() - closedAt < 450;
   if (!openTeam && !openFavorites && !openMatch && !openLeague && !dayLeague && !justClosed) return;
   e.preventDefault();
   e.stopImmediatePropagation();
   if (justClosed) return;
   if (openTeam) closeTeam();
   else if (openFavorites) closeFavorites();
   else if (openMatch) closeMatch();
   else if (dayLeague) closeDayLeague();
   else closeLeague();
}, true);
document.addEventListener("keydown", (e) => {
   if (e.key !== "Escape" || (!openTeam && !openFavorites && !openMatch && !openLeague && !dayLeague) || e.defaultPrevented) return;
   // An open menu or sheet takes Escape first.
   if (document.querySelector(".lv-menu, .lv-sheet")) return;
   if (openTeam) closeTeam();
   else if (openFavorites) closeFavorites();
   else if (openMatch) closeMatch();
   else if (dayLeague) closeDayLeague();
   else closeLeague();
});

// ---------- a team's page (owner, 2026-12-03) ----------
// Opened by tapping a team (a match's crests and names, any table's rows, a
// competition's rankings) on any Live tab. It lies over what was open, and
// the address keeps both: ?team=t_541 (and ?teamtab=squad) are added to the
// current address, so Back takes the team away and shows what was under it
// where it was left (public/js/live/views/teamView.js).
let teamModule = null;
// { id, team, tab, fromList, underY, previous }: `team` what the tap knew
// (name, crest) for the header at once; `underY` where the page under it
// was scrolled; `previous` the team whose page it was opened from.
let openTeam = null;
// A match tapped on a team's page opens on its own and the team goes; Back
// brings the team (and the match under it) back as they were.
let behindTeam = null; // { team, y }
let behindTeamMatch = null;
const TEAM_RE = /^[A-Za-z0-9_-]{1,40}$/;

// The current address with the team (none: `id` null).
function teamAddress(id, tab = null) {
   const route = location.pathname.slice(`/${currentLang}/`.length) || TAB_TO_ROUTE[currentTab];
   const query = new URLSearchParams(location.search);
   query.delete("team");
   query.delete("teamtab");
   if (id) query.set("team", id);
   if (id && tab) query.set("teamtab", tab);
   const text = query.toString();
   return text ? `${route}?${text}` : route;
}

function openTeamFromPage(team) {
   if (!team || !TEAM_RE.test(team.id || "")) return;
   const open = () => {
      if (!liveIsOpen || (openTeam && openTeam.id === team.id)) return;
      openTeam = { id: team.id, team, tab: null, fromList: true, underY: currentScrollY(), previous: openTeam };
      navigateTo(teamAddress(team.id));
   };
   // A tap while the address still goes back from the last sheet waits.
   if (backPending) backPending.then = open;
   else open();
}

function scrollBackTo(y) {
   scrollToY(y);
   requestAnimationFrame(() => scrollToY(y));
}

async function showTeamView(id, tab = null) {
   const key = TEAM_RE.test(id || "") ? id : null;
   if (!key) {
      if (openTeam) {
         const y = openTeam.fromList ? openTeam.underY : null;
         openTeam = null;
         if (teamModule) teamModule.hideTeam();
         if (y !== null) scrollBackTo(y);
      } else if (teamModule) {
         // Gone for a match tapped on its page (behindTeam keeps it).
         teamModule.hideTeam();
      }
      finishBack();
      return;
   }
   let y = null;
   if (!openTeam || openTeam.id !== key) {
      if (openTeam && openTeam.previous && openTeam.previous.id === key) {
         // Back from a team opened on this one's page.
         y = openTeam.fromList ? openTeam.underY : null;
         openTeam = openTeam.previous;
      } else if (behindTeam && behindTeam.team.id === key) {
         // Back from a match opened on its page.
         y = behindTeam.y;
         openTeam = behindTeam.team;
      } else {
         // Opened straight from an address (a shared link, a reload).
         openTeam = { id: key, team: null, tab: null, fromList: false, underY: 0, previous: null };
      }
   }
   behindTeam = null;
   behindTeamMatch = null;
   const wanted = openTeam;
   wanted.tab = TAB_RE.test(tab || "") ? tab : null;
   teamModule = teamModule || await import("../live/views/teamView.js");
   if (openTeam !== wanted) return;
   const wasOpen = teamModule.isTeamOpen(key);
   mountTeam(wanted, !wasOpen && wanted.fromList && y === null);
   finishBack();
   if (y !== null) scrollBackTo(y);
   else if (!wasOpen) scrollToY(0);
}

function mountTeam(record, rise) {
   const container = document.getElementById("leaguesWidgetContainer");
   if (!container || !teamModule) return;
   teamModule.showTeam(container, {
      id: record.id,
      team: record.team,
      tab: record.tab,
      rise,
      onClose: closeTeam,
      onTab: (word) => {
         if (openTeam !== record || backPending) return;
         record.tab = word;
         const path = `/${currentLang}/${teamAddress(record.id, word)}`;
         if (path !== location.pathname + location.search) history.replaceState(history.state, "", path);
      },
      onOpenTeam: openTeamFromPage,
      matchLink: (matchId) => `/${currentLang}/${liveAddress({ match: matchId })}`,
      onOpenMatch: (match, competition) => {
         if (openTeam !== record || backPending) return;
         behindTeam = { team: record, y: currentScrollY() };
         behindTeamMatch = openMatch;
         openTeam = null;
         openMatchFromCompetition(match, competition);
      },
   });
}

// Down from a team's page: to what was under it (the team it was opened
// from, a match, a competition, a list), where it was left.
function closeTeam() {
   if (!openTeam || backPending) return;
   closedAt = performance.now();
   const closing = openTeam;
   if (closing.fromList) {
      // What was under it shows at once; the address follows with Back.
      openTeam = closing.previous;
      if (openTeam) mountTeam(openTeam, false);
      else if (teamModule) teamModule.hideTeam();
      scrollBackTo(closing.underY);
      backPending = { then: null, timer: setTimeout(finishBack, 1000) };
      history.back();
   } else {
      openTeam = null;
      if (teamModule) teamModule.hideTeam();
      navigateTo(teamAddress(null), { replace: true });
   }
}

// Leaving a Live tab. What a match opened on a team's page will come back
// to (behindTeam) is kept: that match is on the Live tab, the team maybe on
// another.
function hideTeamView() {
   openTeam = null;
   if (teamModule) teamModule.hideTeam();
}

// ---------- the Favorites screen (owner, 2026-12-03) ----------
// Opened from the Live menu on any Live tab: the starred teams, competitions
// and matches (public/js/live/views/favoritesView.js). It lies over the tab,
// and ?favorites=teams|competitions|matches is added to the address, so
// Back takes it away. A team opens its page over it; a competition or a
// match opens as from a list, and Back comes back here, where it was left.
let favoritesModule = null;
// { tab, fromMenu, underY }: `underY` where the tab under it was scrolled.
let openFavorites = null;
// Left for a match or a competition opened from it: { record, y }.
let behindFavorites = null;
const FAVORITES_RE = /^(teams|competitions|matches)$/;

// The current address with the Favorites screen on `tab` (none: null).
function favoritesAddress(tab) {
   const route = location.pathname.slice(`/${currentLang}/`.length) || TAB_TO_ROUTE[currentTab];
   const query = new URLSearchParams(location.search);
   query.delete("favorites");
   if (tab) query.set("favorites", tab);
   const text = query.toString();
   return text ? `${route}?${text}` : route;
}

// The Live menu's Favorites.
export function openFavoritesFromMenu() {
   const open = () => {
      if (!liveIsOpen || openFavorites) return;
      openFavorites = { tab: "teams", fromMenu: true, underY: currentScrollY() };
      navigateTo(favoritesAddress("teams"));
   };
   if (backPending) backPending.then = open;
   else open();
}

async function showFavoritesView(word) {
   const tab = FAVORITES_RE.test(word || "") ? word : null;
   if (!tab) {
      if (openFavorites) {
         const y = openFavorites.fromMenu ? openFavorites.underY : null;
         openFavorites = null;
         if (favoritesModule) favoritesModule.hideFavorites();
         if (y !== null) scrollBackTo(y);
      } else if (favoritesModule) {
         // Gone for a match or a competition opened from it.
         favoritesModule.hideFavorites();
      }
      return;
   }
   let y = null;
   if (!openFavorites) {
      if (behindFavorites) {
         // Back from a match or a competition opened from it.
         ({ record: openFavorites, y } = behindFavorites);
      } else {
         // Opened straight from an address (a shared link, a reload).
         openFavorites = { tab, fromMenu: false, underY: 0 };
      }
   }
   behindFavorites = null;
   const record = openFavorites;
   record.tab = tab;
   favoritesModule = favoritesModule || await import("../live/views/favoritesView.js");
   if (openFavorites !== record) return;
   const wasOpen = favoritesModule.isFavoritesOpen();
   const container = document.getElementById("leaguesWidgetContainer");
   if (!container) return;
   favoritesModule.showFavorites(container, {
      tab,
      rise: !wasOpen && record.fromMenu && y === null,
      onClose: closeFavorites,
      onTab: (next) => {
         if (openFavorites !== record || backPending) return;
         record.tab = next;
         const path = `/${currentLang}/${favoritesAddress(next)}`;
         if (path !== location.pathname + location.search) history.replaceState(history.state, "", path);
      },
      onOpenTeam: openTeamFromPage,
      onOpenCompetition: (key, competition) => leaveFavorites(record, () => openCompetitionFromFavorites(key, competition)),
      matchLink: (id) => `/${currentLang}/${liveAddress({ match: id })}`,
      onOpenMatch: (match, competition) => leaveFavorites(record, () => openMatchFromCompetition(match, competition)),
   });
   finishBack();
   if (y !== null) scrollBackTo(y);
   else if (!wasOpen) scrollToY(0);
}

// A match or a competition tapped on the Favorites screen: it opens on its
// own, and Back brings the screen back as it was.
function leaveFavorites(record, open) {
   if (openFavorites !== record || backPending) return;
   behindFavorites = { record, y: currentScrollY() };
   openFavorites = null;
   open();
}

// A competition opens as the tab under the screen opens one: over the
// day's list on Live, in the list's own sheet on Standings and Matches.
function openCompetitionFromFavorites(key, competition) {
   if (!LEAGUE_RE.test(key || "")) return;
   if (COMPETITION_TABS.has(currentTab)) {
      openLeagueFromList(key);
      return;
   }
   listScrollY = currentScrollY();
   dayLeague = { key, date: null, fromList: true, competition };
   navigateTo(liveAddress({ league: key }));
}

// Down from the Favorites screen: to the tab under it, where it was left.
function closeFavorites() {
   if (!openFavorites || backPending) return;
   closedAt = performance.now();
   const closing = openFavorites;
   openFavorites = null;
   if (favoritesModule) favoritesModule.hideFavorites();
   if (closing.fromMenu) {
      scrollBackTo(closing.underY);
      backPending = { then: null, timer: setTimeout(finishBack, 1000) };
      history.back();
   } else {
      navigateTo(favoritesAddress(null), { replace: true });
   }
}

function hideFavoritesView() {
   openFavorites = null;
   behindFavorites = null;
   if (favoritesModule) favoritesModule.hideFavorites();
}

// ---------- Standings tab (owner, 2026-11-30) ----------
// Our own list of competitions and, with ?league=, that competition's
// table in a sheet (public/js/live/views/standingsView.js).
let standingsModule = null;
let openLeague = null; // { key, fromList }
let leagueListY = 0;
const LEAGUE_RE = /^[A-Za-z0-9_-]{1,40}$/;
// The Live tabs that list competitions with one view (standingsView.js):
// Standings and Matches (owner, 2026-11-30). Each has its own address.
const COMPETITION_TABS = new Set(["standings", "matches"]);
const competitionsRoute = () => TAB_TO_ROUTE[currentTab] || "standings";

async function showStandingsView(league, tab = null) {
   const container = document.getElementById("leaguesWidgetContainer");
   if (!container) return;
   standingsModule = standingsModule || await import("../live/views/standingsView.js");
   if (!COMPETITION_TABS.has(currentTab)) return;
   const key = LEAGUE_RE.test(league || "") ? league : null;
   const wasOpen = standingsModule.isLeagueOpen();
   if (key && (!openLeague || openLeague.key !== key)) openLeague = { key, fromList: false };
   standingsModule.showStandings(container, { mode: currentTab, league: key, tab: TAB_RE.test(tab || "") ? tab : null, rise: Boolean(openLeague && openLeague.fromList), ...LEAGUE_HANDLERS });
   if (key && !wasOpen) scrollToY(0);
   if (!key) {
      if (wasOpen && openLeague && openLeague.fromList) {
         const y = leagueListY;
         scrollToY(y);
         requestAnimationFrame(() => scrollToY(y));
      }
      openLeague = null;
      finishBack();
   }
}

// Down from a league's table: to the list it was opened from.
function closeLeague() {
   if (!openLeague || backPending) return;
   closedAt = performance.now();
   if (openLeague.fromList) {
      const y = leagueListY;
      // The list shows at once; the address follows with Back.
      if (standingsModule) {
         const container = document.getElementById("leaguesWidgetContainer");
         standingsModule.showStandings(container, { mode: currentTab, league: null, ...LEAGUE_HANDLERS });
      }
      scrollToY(y);
      backPending = { then: null, timer: setTimeout(finishBack, 1000) };
      history.back();
   } else {
      openLeague = null;
      navigateTo(competitionsRoute(), { replace: true });
   }
}

// A league tapped in the list. One tapped while the address is still going
// back from the last one waits for it, as match rows do.
function openLeagueFromList(next) {
   if (backPending) {
      const tab = currentTab;
      backPending.then = () => { if (currentTab === tab) openLeagueFromList(next); };
      return;
   }
   leagueListY = currentScrollY();
   openLeague = { key: next, fromList: true };
   navigateTo(`${competitionsRoute()}?league=${encodeURIComponent(next)}`);
}

// A match tapped inside a competition (its Matches or Overview tab) opens
// on the Live tab like any match; Back and the chevron come back to the
// competition (owner, 2026-11-30).
let fromCompetition = null;
function openMatchFromCompetition(match, competition) {
   const open = () => {
      if (!liveIsOpen) return;
      // Back (or the chevron) returns to the competition: one history entry.
      openMatch = { id: match.id, date: null, fromList: true, preview: { match, competition } };
      fromCompetition = openMatch;
      navigateTo(liveAddress({ match: match.id }));
   };
   if (backPending) backPending.then = open;
   else open();
}

const COMPETITION_MATCHES = {
   matchLink: (id) => `/${currentLang}/${liveAddress({ match: id })}`,
   onOpenMatch: openMatchFromCompetition,
};

const LEAGUE_HANDLERS = {
   onOpenLeague: openLeagueFromList,
   onCloseLeague: closeLeague,
   onOpenTeam: (team) => openTeamFromPage(team),
   onTab: (word) => {
      if (!openLeague || backPending) return;
      const query = new URLSearchParams({ league: openLeague.key });
      if (word) query.set("tab", word);
      const path = `/${currentLang}/${competitionsRoute()}?${query}`;
      if (path !== location.pathname + location.search) history.replaceState(history.state, "", path);
   },
   ...COMPETITION_MATCHES,
};

function hideStandingsView() {
   openLeague = null;
   if (standingsModule) standingsModule.hideStandings();
}

function hideDayView() {
   if (matchViewModule) matchViewModule.hideMatch();
   openMatch = null;
   if (standingsModule) standingsModule.hideLeagueSheet();
   dayLeague = null;
   // Leaving the list: a row tapped just before stays closed.
   if (backPending) backPending.then = null;
   finishBack();
   if (dayViewModule) dayViewModule.hideDay();
}

// The whole site scrolls on one element (the body), so without care Live
// would open where the home page was scrolled to, and the home page would
// come back where Live was. Live starts at its own top, and leaving it puts
// the page you came from back where it was.
const currentScrollY = () => document.body.scrollTop || document.documentElement.scrollTop || window.scrollY || 0;
// Only the body is moved, and the window is kept at its top. iPhone Safari
// also carried out a window.scrollTo(y) given here while a match or a table
// went down over the list, and kept the window there: every tap then landed
// that far from the finger, so Live, the days, the tabs and the matches
// stopped answering (owner, 2026-12-01: open a match, close it, scroll
// down, open another, close it, tap Live).
function scrollToY(y) {
   document.body.scrollTo({ top: y, behavior: "instant" });
   if (window.scrollY || document.documentElement.scrollTop) window.scrollTo({ top: 0, behavior: "instant" });
}
// Where the last page outside Live was scrolled to. Kept up to date while
// that page is on screen, because by the time Live opens the page has
// already been swapped out.
let liveIsOpen = false;
let outside = { path: location.pathname, y: 0 };
let comeBackTo = null;
document.addEventListener("scroll", () => {
   if (!liveIsOpen) outside = { path: location.pathname, y: currentScrollY() };
}, { passive: true, capture: true });

function enterLiveScroll() {
   if (comeBackTo) return; // only moving between Live tabs
   comeBackTo = outside;
   scrollToY(0);
}

function leaveLiveScroll() {
   // Wait for the next page to be on screen. Moving to another Live tab
   // opens Live again before then, and nothing is restored.
   requestAnimationFrame(() => {
      if (liveIsOpen || !comeBackTo) return;
      const back = comeBackTo;
      comeBackTo = null;
      scrollToY(back.path === location.pathname ? back.y : 0);
   });
}

// The tabs mirrored in the site header once the page is scrolled
// (public/js/live/headerTabs.js). Loaded with Live, not with the home page.
let headerTabs = null;

async function enableHeaderTabs() {
   liveIsOpen = true;
   if (!headerTabs) {
      const page = document.getElementById("liveDataPage");
      const tabs = page && page.querySelector(".liveTabs");
      if (!tabs) return;
      const { mountHeaderTabs } = await import("../live/headerTabs.js");
      headerTabs = mountHeaderTabs({
         page,
         tabs,
         back: document.getElementById("btnBackFromLive"),
         content: document.getElementById("leaguesWidgetContainer"),
      });
   }
   // Live may have been closed again while the module was loading.
   if (headerTabs) headerTabs.setEnabled(liveIsOpen);
}

function disableHeaderTabs() {
   liveIsOpen = false;
   if (headerTabs) headerTabs.setEnabled(false);
}

export async function openLiveData(tab = "allGames", { date = null, match = null, matchTab = null, league = null, team = null, teamTab = null, favorites = null } = {}) {
   setLiveDataVisible(true);
   // The styles lay the page out a little differently for our own day view.
   const livePage = document.getElementById("liveDataPage");
   if (livePage) livePage.dataset.liveTab = tab;
   // The page's heading (the screen, or the competition opened on it), as
   // the server writes it on a fresh load.
   const heading = document.getElementById("liveScreenTitle");
   const head = livePageHead(TAB_TO_ROUTE[tab], currentLang, league);
   if (heading && head) heading.textContent = head.heading;
   enterLiveScroll();
   document.body.classList.add("live-open");
   enableHeaderTabs();
   // Opened on a match or a competition (a refresh, a shared link): its sheet
   // is what shows, so the tab bar, the Back button and the list under the
   // sheet stay hidden while its code loads (owner, 2026-12-02: they flashed
   // for a moment first).
   const sheetComing = MATCH_RE.test(match || "") || LEAGUE_RE.test(league || "") || TEAM_RE.test(team || "") || FAVORITES_RE.test(favorites || "");
   document.body.classList.toggle("live-sheet-coming", sheetComing);
   try {
      await showTab(tab, { date, match, matchTab, league });
      // The Favorites screen lies over the tab, and a team's page over
      // whatever the rest of the address opened.
      if (TAB_TO_ROUTE[currentTab] === TAB_TO_ROUTE[tab]) await showFavoritesView(favorites);
      if (TAB_TO_ROUTE[currentTab] === TAB_TO_ROUTE[tab]) await showTeamView(team, teamTab);
   } finally {
      document.body.classList.remove("live-sheet-coming");
   }
}

async function showTab(tab, { date, match, matchTab, league }) {
   if (tab === "allGames") {
      initLiveTabsOnce();
      currentTab = tab;
      document.querySelectorAll(".liveTabBtn").forEach((btn) => {
         btn.classList.toggle("active", btn.dataset.tab === tab);
      });
      hideStandingsView();
      await showDayView(date, match, matchTab, league);
      return;
   }

   hideDayView();

   // Standings and Matches (the router sends no other tab here).
   initLiveTabsOnce();
   // From Standings to Matches or back: a fresh list for the other tab.
   if (currentTab !== tab) hideStandingsView();
   currentTab = tab;
   document.querySelectorAll(".liveTabBtn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
   });
   await showStandingsView(league, matchTab);
}

export function closeLiveData() {
   hideTeamView();
   hideFavoritesView();
   setLiveDataVisible(false);
   disableHeaderTabs();
   document.body.classList.remove("live-open");
   leaveLiveScroll();
   hideDayView();
   hideStandingsView();
   clearLiveContent();
}

// ---------- visibility ----------
function setLiveDataVisible(isVisible) {
   const livePage = document.getElementById("liveDataPage");
   if (!livePage) return;
   livePage.style.display = isVisible ? "block" : "none";
}

// Nothing of the last visit is left for the next one.
function clearLiveContent() {
   const container = document.getElementById("leaguesWidgetContainer");
   if (container) container.innerHTML = "";
}

// ---------- tabs init ----------
function initLiveTabsOnce() {
   const livePage = document.getElementById("liveDataPage");
   if (!livePage) return;

   if (livePage.dataset.tabsBound === "1") return;
   livePage.dataset.tabsBound = "1";

   livePage.addEventListener("click", (e) => {
      const btn = e.target.closest(".liveTabBtn");
      if (!btn) return;
      navigateTo(TAB_TO_ROUTE[btn.dataset.tab] || "livescores");
   });
}
