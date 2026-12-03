// The countries the API names in English ("Ukraine", "Korea Republic",
// "Côte d'Ivoire") and their two-letter region codes, so the page can show
// them in the visitor's language with the browser's own country names
// (Intl.DisplayNames, live/texts.js countryName), and the Live API can pick
// each country's flag. Shared by the website and the API Worker. Names in langMap (live_country_*)
// come first; this table covers every other country a player may be born in
// or a team may come from. Armenian names are ours (below). Pure data, no DOM.
//
// England, Scotland, Wales and Northern Ireland have no region code: their
// names are in langMap, and `homeNation` names them for the flags.

// The name as `regionCode` compares it: lower case, no accents, words only.
export function plainCountry(name) {
  return String(name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();
}

// "code: name | other name | ..." per line; the names in plainCountry form.
const TABLE = `
AF: afghanistan
AL: albania
DZ: algeria
AD: andorra
AO: angola
AG: antigua and barbuda
AR: argentina
AM: armenia
AW: aruba
AU: australia
AT: austria
AZ: azerbaijan
BS: bahamas
BH: bahrain
BD: bangladesh
BB: barbados
BY: belarus
BE: belgium
BZ: belize
BJ: benin
BM: bermuda
BT: bhutan
BO: bolivia
BA: bosnia and herzegovina | bosnia | bosnia herzegovina
BW: botswana
BR: brazil
BN: brunei
BG: bulgaria
BF: burkina faso
BI: burundi
CV: cape verde | cape verde islands | cabo verde
KH: cambodia
CM: cameroon
CA: canada
CF: central african republic
TD: chad
CL: chile
CN: china | china pr
CO: colombia
KM: comoros
CG: congo | congo republic
CD: congo dr | dr congo | democratic republic of the congo | congo democratic republic
CR: costa rica
CI: cote d ivoire | ivory coast | cote divoire
HR: croatia
CU: cuba
CW: curacao
CY: cyprus
CZ: czech republic | czechia | czech
DK: denmark
DJ: djibouti
DM: dominica
DO: dominican republic
EC: ecuador
EG: egypt
SV: el salvador
GQ: equatorial guinea
ER: eritrea
EE: estonia
SZ: eswatini | swaziland
ET: ethiopia
FO: faroe islands | faroe island
FJ: fiji
FI: finland
FR: france
GF: french guiana
PF: tahiti | french polynesia
GA: gabon
GM: gambia
GE: georgia
DE: germany
GH: ghana
GI: gibraltar
GR: greece
GD: grenada
GP: guadeloupe
GU: guam
GT: guatemala
GN: guinea
GW: guinea bissau
GY: guyana
HT: haiti
HN: honduras
HK: hong kong
HU: hungary
IS: iceland
IN: india
ID: indonesia
IR: iran
IQ: iraq
IE: ireland | republic of ireland | eire
IL: israel
IT: italy
JM: jamaica
JP: japan
JO: jordan
KZ: kazakhstan
KE: kenya
XK: kosovo
KW: kuwait
KG: kyrgyzstan
LA: laos
LV: latvia
LB: lebanon
LS: lesotho
LR: liberia
LY: libya
LI: liechtenstein
LT: lithuania
LU: luxembourg
MO: macao | macau
MG: madagascar
MW: malawi
MY: malaysia
MV: maldives
ML: mali
MT: malta
MQ: martinique
MR: mauritania
MU: mauritius
YT: mayotte
MX: mexico
MD: moldova
MC: monaco
MN: mongolia
ME: montenegro
MS: montserrat
MA: morocco
MZ: mozambique
MM: myanmar | burma
NA: namibia
NP: nepal
NL: netherlands | holland
NC: new caledonia
NZ: new zealand
NI: nicaragua
NE: niger
NG: nigeria
KP: north korea | korea dpr | dpr korea
MK: north macedonia | macedonia | fyr macedonia
NO: norway
OM: oman
PK: pakistan
PS: palestine
PA: panama
PG: papua new guinea
PY: paraguay
PE: peru
PH: philippines
PL: poland
PT: portugal
PR: puerto rico
QA: qatar
RE: reunion
RO: romania
RU: russia
RW: rwanda
KN: saint kitts and nevis | st kitts and nevis
LC: saint lucia | st lucia
VC: saint vincent and the grenadines | st vincent and the grenadines
SM: san marino
ST: sao tome and principe
SA: saudi arabia
SN: senegal
RS: serbia
SC: seychelles
SL: sierra leone
SG: singapore
SK: slovakia
SI: slovenia
SB: solomon islands
SO: somalia
ZA: south africa
KR: south korea | korea republic | korea
SS: south sudan
ES: spain
LK: sri lanka
SD: sudan
SR: suriname
SE: sweden
CH: switzerland
SY: syria
TW: taiwan | chinese taipei
TJ: tajikistan
TZ: tanzania
TH: thailand
TL: timor leste | east timor
TG: togo
TT: trinidad and tobago
TN: tunisia
TR: turkey | turkiye
TM: turkmenistan
UG: uganda
UA: ukraine
AE: united arab emirates | uae
GB: united kingdom | great britain
US: usa | united states | united states of america
UY: uruguay
UZ: uzbekistan
VU: vanuatu
VE: venezuela
VN: vietnam
YE: yemen
ZM: zambia
ZW: zimbabwe
`;

const CODES = new Map();
for (const line of TABLE.trim().split("\n")) {
  const [code, names] = line.split(": ");
  for (const name of names.split(" | ")) CODES.set(name, code);
}

// Armenian names, ours: many browsers (Chrome on Android and computers) have
// no Armenian country names of their own. The owner reviews them
// (docs/texts-to-review.md).
const ARMENIAN = `
AF Աֆղանստան
AL Ալբանիա
DZ Ալժիր
AD Անդորրա
AO Անգոլա
AG Անտիգուա և Բարբուդա
AR Արգենտինա
AM Հայաստան
AW Արուբա
AU Ավստրալիա
AT Ավստրիա
AZ Ադրբեջան
BS Բահամներ
BH Բահրեյն
BD Բանգլադեշ
BB Բարբադոս
BY Բելառուս
BE Բելգիա
BZ Բելիզ
BJ Բենին
BM Բերմուդներ
BT Բութան
BO Բոլիվիա
BA Բոսնիա և Հերցեգովինա
BW Բոտսվանա
BR Բրազիլիա
BN Բրունեյ
BG Բուլղարիա
BF Բուրկինա Ֆասո
BI Բուրունդի
CV Կաբո Վերդե
KH Կամբոջա
CM Կամերուն
CA Կանադա
CF Կենտրոնաֆրիկյան Հանրապետություն
TD Չադ
CL Չիլի
CN Չինաստան
CO Կոլումբիա
KM Կոմորներ
CG Կոնգո
CD ԿԴՀ
CR Կոստա Ռիկա
CI Կոտ դ'Իվուար
HR Խորվաթիա
CU Կուբա
CW Կյուրասաո
CY Կիպրոս
CZ Չեխիա
DK Դանիա
DJ Ջիբութի
DM Դոմինիկա
DO Դոմինիկյան Հանրապետություն
EC Էկվադոր
EG Եգիպտոս
SV Սալվադոր
GQ Հասարակածային Գվինեա
ER Էրիթրեա
EE Էստոնիա
SZ Էսվատինի
ET Եթովպիա
FO Ֆարերյան կղզիներ
FJ Ֆիջի
FI Ֆինլանդիա
FR Ֆրանսիա
GF Ֆրանսիական Գվիանա
PF Ֆրանսիական Պոլինեզիա
GA Գաբոն
GM Գամբիա
GE Վրաստան
DE Գերմանիա
GH Գանա
GI Ջիբրալթար
GR Հունաստան
GD Գրենադա
GP Գվադելուպա
GU Գուամ
GT Գվատեմալա
GN Գվինեա
GW Գվինեա-Բիսաու
GY Գայանա
HT Հայիթի
HN Հոնդուրաս
HK Հոնկոնգ
HU Հունգարիա
IS Իսլանդիա
IN Հնդկաստան
ID Ինդոնեզիա
IR Իրան
IQ Իրաք
IE Իռլանդիա
IL Իսրայել
IT Իտալիա
JM Ճամայկա
JP Ճապոնիա
JO Հորդանան
KZ Ղազախստան
KE Քենիա
XK Կոսովո
KW Քուվեյթ
KG Ղրղզստան
LA Լաոս
LV Լատվիա
LB Լիբանան
LS Լեսոտո
LR Լիբերիա
LY Լիբիա
LI Լիխտենշտեյն
LT Լիտվա
LU Լյուքսեմբուրգ
MO Մակաո
MG Մադագասկար
MW Մալավի
MY Մալայզիա
MV Մալդիվներ
ML Մալի
MT Մալթա
MQ Մարտինիկա
MR Մավրիտանիա
MU Մավրիկիոս
YT Մայոտ
MX Մեքսիկա
MD Մոլդովա
MC Մոնակո
MN Մոնղոլիա
ME Չեռնոգորիա
MS Մոնտսերատ
MA Մարոկկո
MZ Մոզամբիկ
MM Մյանմա
NA Նամիբիա
NP Նեպալ
NL Նիդեռլանդներ
NC Նոր Կալեդոնիա
NZ Նոր Զելանդիա
NI Նիկարագուա
NE Նիգեր
NG Նիգերիա
KP Հյուսիսային Կորեա
MK Հյուսիսային Մակեդոնիա
NO Նորվեգիա
OM Օման
PK Պակիստան
PS Պաղեստին
PA Պանամա
PG Պապուա Նոր Գվինեա
PY Պարագվայ
PE Պերու
PH Ֆիլիպիններ
PL Լեհաստան
PT Պորտուգալիա
PR Պուերտո Ռիկո
QA Կատար
RE Ռեյունիոն
RO Ռումինիա
RU Ռուսաստան
RW Ռուանդա
KN Սենթ Քիտս և Նևիս
LC Սենթ Լյուսիա
VC Սենթ Վինսենթ և Գրենադիններ
SM Սան Մարինո
ST Սան Տոմե և Պրինսիպի
SA Սաուդյան Արաբիա
SN Սենեգալ
RS Սերբիա
SC Սեյշելներ
SL Սիեռա Լեոնե
SG Սինգապուր
SK Սլովակիա
SI Սլովենիա
SB Սողոմոնյան կղզիներ
SO Սոմալի
ZA Հարավաֆրիկյան Հանրապետություն
KR Հարավային Կորեա
SS Հարավային Սուդան
ES Իսպանիա
LK Շրի Լանկա
SD Սուդան
SR Սուրինամ
SE Շվեդիա
CH Շվեյցարիա
SY Սիրիա
TW Թայվան
TJ Տաջիկստան
TZ Տանզանիա
TH Թայլանդ
TL Արևելյան Թիմոր
TG Տոգո
TT Տրինիդադ և Տոբագո
TN Թունիս
TR Թուրքիա
TM Թուրքմենստան
UG Ուգանդա
UA Ուկրաինա
AE Արաբական Միացյալ Էմիրություններ
GB Մեծ Բրիտանիա
US ԱՄՆ
UY Ուրուգվայ
UZ Ուզբեկստան
VU Վանուատու
VE Վենեսուելա
VN Վիետնամ
YE Եմեն
ZM Զամբիա
ZW Զիմբաբվե
`;

const OWN_NAMES = { am: new Map(ARMENIAN.trim().split("\n").map((line) => [line.slice(0, 2), line.slice(3)])) };

// Our own name of a region in one of the site's languages, or null.
export function ownRegionName(code, lang) {
  return OWN_NAMES[lang]?.get(code) || null;
}

// England, Scotland, Wales, Northern Ireland: their own subdivision codes.
const HOME_NATIONS = new Map([["england", "gb-eng"], ["scotland", "gb-sct"], ["wales", "gb-wls"], ["northern ireland", "gb-nir"]]);
export function homeNation(name) {
  return HOME_NATIONS.get(plainCountry(name)) || null;
}

// The two-letter region code of a country named in English, or null.
export function regionCode(name) {
  return CODES.get(plainCountry(name)) || null;
}
