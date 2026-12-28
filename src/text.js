// Turns a headline into the words that say what it is about.

const COMMON = new Set(`a an the and or but nor so yet of in on at to for from by with without within into onto over under
about after before during since until amid among against between through across around near off out up down as is are was
were be been being am do does did doing done has have had having will would can could should may might must shall not no
it its he his him she her hers they them their theirs we us our you your i my me this that these those there here who whom
whose which what when where why how than then also just only even still more most less least much many few some any all each
every both either other another such own same very too again ever never now new old first last next year month week day today
tomorrow yesterday ago per via vs say says said saying tell tells told know knows call calls called want wants get gets got
make makes made take takes took taken put see look looks come comes go goes going back way thing things people man woman men
women official officials report reports reported watch live video news wrap update updates analysis opinion commentary
despite plan plans top part big part he's it's here's what's one two three let lets like likes use used using because if
while against amid mr mrs ms dr according inside`.split(/\s+/));

// One place, several words. "Finnish" and "Finland" should meet.
export const PLACES = Object.fromEntries(`finnish finland|russian russia|russians russia|moscow russia|kremlin russia|ukrainian ukraine|ukrainians ukraine
kyiv ukraine|chinese china|beijing china|cuban cuba|cubans cuba|havana cuba|israeli israel|israelis israel|iranian iran|iranians iran|tehran iran
japanese japan|tokyo japan|korean korea|koreans korea|somali somalia|somalis somalia|congolese congo|kinshasa congo|pakistani pakistan|afghan afghanistan
taliban afghanistan|brazilian brazil|brazilians brazil|mexican mexico|mexicans mexico|canadian canada|canadians canada|british britain|uk britain|french france
german germany|germans germany|italian italy|spanish spain|polish poland|turkish turkey|syrian syria|syrians syria|iraqi iraq|lebanese lebanon|beirut lebanon
palestinian palestinians|venezuelan venezuela|venezuelans venezuela|colombian colombia|haitian haiti|haitians haiti|nigerian nigeria|kenyan kenya|sudanese sudan
ethiopian ethiopia|egyptian egypt|cairo egypt|saudi saudi|indian india|indians india|thai thailand|philippine philippines|filipino philippines|indonesian indonesia
australian australia|serbian serbia|serbias serbia|belarusian belarus|hungarian hungary|greek greece|swedish sweden|norwegian norway|danish denmark|dutch netherlands
headquarters hq|probe investigation|childcare child|children child|refugee refugees|experimental experiment|computing computer`
  .split(/[|\n]/).map((p) => p.split(' ')));

const strip = (w) => {
  if (w.length > 5 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 6 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 5 && w.endsWith('eed')) return w.slice(0, -1);
  if (w.length > 5 && w.endsWith('ed')) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith('es') && /(s|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
};

export function words(text) {
  const seen = new Set();
  const clean = String(text ?? '')
    .replace(/[\u2018\u2019\u201b]/g, "'")
    .replace(/\bU\.?S\.?(?=[\s,:;.'-]|$)/g, ' ')
    .replace(/\bU\.N\./g, 'UN')
    // Not the countries: the US state, Native Americans, and food in lower case.
    .replace(/\bnew mexic(o|ans?)\b/gi, 'newmexico')
    .replace(/\bindian (?=boarding|health|country|child|tribe|tribal|reservation|affairs|gaming|education|arts|land)|(?<=\bamerican )indians?\b/gi, 'native ')
    .replace(/\b(chile|turkey)s?\b/g, 'food')
    .toLowerCase()
    .replace(/'s\b/g, '')
    .replace(/'/g, '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const raw of clean.split(/[^a-z0-9]+/)) {
    if (raw.length < 2 || /^\d+$/.test(raw) || COMMON.has(raw)) continue;
    const w = PLACES[raw] ?? strip(raw);
    if (w.length > 1 && !COMMON.has(w)) seen.add(PLACES[w] ?? w);
  }
  return [...seen];
}

// Names of people, companies and things. A headline in Title Case hides them, so it gives none.
export function names(title) {
  const list = String(title ?? '').replace(/[\u2018\u2019]/g, "'").split(/[^\p{L}\p{N}'&-]+/u).filter(Boolean);
  const long = list.filter((w) => w.length > 3);
  const loud = long.filter((w) => /^\p{Lu}/u.test(w)).length > long.length * 0.65 && long.length > 5;
  const camel = (w) => /\p{Ll}\p{Lu}/u.test(w);
  return new Set(list.filter((w, i) => camel(w) || (!loud && i > 0 && /^\p{Lu}/u.test(w))).flatMap(words));
}

// Two telling words side by side ("red cross") say more than either alone.
export const pairs = (k) => k.slice(1).map((w, i) => `${k[i]} ${w}`);

const STATES = `alabama alaska arizona arkansas california colorado connecticut delaware florida georgia hawaii idaho illinois indiana iowa kansas kentucky
louisiana maine maryland massachusetts michigan minnesota mississippi missouri montana nebraska nevada new_hampshire new_jersey new_mexico new_york north_carolina
north_dakota ohio oklahoma oregon pennsylvania rhode_island south_carolina south_dakota tennessee texas utah vermont virginia washington west_virginia wisconsin wyoming`
  .split(/\s+/).map((s) => s.replace('_', ' '));

// In the news every day, so sharing one of these says little.
export const EVERYDAY = new Set(`trump administration admin judge rule court supreme federal state house white senate congress
congressional president presidential vice governor mayor lawmaker lawmakers government republican democrat democratic gop dem election vote
voter bill law legislative police officer ice immigration agent arrest charge shot shoot shooting kill death dead die injure attack military
defense minister department agency leader party war court lawsuit investigation company chief general christmas holiday public national country
city county school family group world american americans north south east west season home work support push halt challenge right office
million billion agree deal announce appeal plead guilty release fire ai tech china russia ukraine israel iran
harris vance newsom biden safety launch model user online app data
gov elect ag attorney sen rep staff cabinet name pick hire join director secretary board commission council legislature legislative session lawmaker
tax credit cut break budget fund funding revenue money cost price rate raise question health care insurance medicaid education student college
economic development program plan project service community local resident farm land water energy power electric center site photo favorite story
strike attack hit bomb air civilian rise toll injured study research survey poll find show need seek ask face sue challenge
delay block ban approve reject pass expand end start open close join lead move set keep hold help work job worker pay paid free
role step high low record long time early late full small large least top best good free fresh final amid nearly under`.split(/\s+/).map(strip).concat(STATES.flatMap((s) => s.split(' ')).map(strip), 'newmexico', 'food'));

/** The US states a headline is about: the ones it names, or else the outlet's own. */
export function states(title, home) {
  const t = String(title ?? '').toLowerCase().replace(/west virginia/g, 'west_virginia');
  const found = STATES.filter((s) => new RegExp(`\\b${s === 'west virginia' ? 'west_virginia' : s}`).test(t));
  // "Washington" is mostly the capital, unless the outlet is from the state.
  const named = found.filter((s) => s !== 'washington' || home === 'washington');
  return named.length ? named : home ? [home] : [];
}

const MARKS = { grave: '\u0300', acute: '\u0301', circ: '\u0302', tilde: '\u0303', uml: '\u0308', ring: '\u030a', cedil: '\u0327', caron: '\u030c' };
// "&ntilde;" is an n with a tilde. The mark is added to the letter, then the two become one character.
const accent = (e) => { const m = /^([a-z])(grave|acute|circ|tilde|uml|ring|cedil|caron)$/i.exec(e); return m ? (m[1] + MARKS[m[2].toLowerCase()]).normalize('NFC') : null; };

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '\u2014', ndash: '\u2013', lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d', hellip: '\u2026', szlig: '\u00df', oslash: '\u00f8', aelig: '\u00e6', euro: '\u20ac', pound: '\u00a3', copy: '\u00a9', reg: '\u00ae', trade: '\u2122', bull: '\u2022' };

// Feeds escape their text once or twice. The result is plain text, never markup.
export function plain(s) {
  let t = String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  for (let i = 0; i < 2; i++) {
    t = t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] !== '#') return accent(e) ?? ENTITIES[e.toLowerCase()] ?? m;
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    });
  }
  return t.replace(/<[a-z/!][^>]*>/gi, ' ').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
}

export const PLACE_NAMES = new Set([...Object.values(PLACES).filter((p) => !['ceasefire', 'hq', 'investigation', 'child', 'refugee', 'refugees', 'palestinians'].includes(p)), 'gaza', 'greenland', 'taiwan', 'yemen', 'jordan', 'libya', 'myanmar', 'nepal', 'peru', 'chile', 'argentina', 'ecuador']);
