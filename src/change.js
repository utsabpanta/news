// Finds a count that moved between two headlines of one story, like "19 dead" then "23 dead".
const UNITS = [
  ['dead', /\b(?:death toll|kill(?:s|ed|ing)?|dead|deaths?|die[sd]?)\b/i],
  ['injured', /\b(?:injur(?:es|ed|ing)|wound(?:s|ed)|hurt)\b/i],
  ['missing', /\bmissing\b/i],
  ['arrested', /\barrest(?:s|ed)\b/i],
];
const SMALL = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
const NUMBER = new RegExp(`(?<![\\d$€£-])\\b(\\d{1,3}(?:,\\d{3})+|\\d{1,6}|${SMALL.slice(1).join('|')})\\b(?![\\d%-]|\\.\\d|(?:\\s|-)(?:years?|days?|weeks?|months?|hours?|minutes?|million|billion)\\b)`, 'gi');

const value = (s) => { const n = SMALL.indexOf(s.toLowerCase()); return n > 0 ? n : Number(s.replace(/,/g, '')); };

export function counts(title) {
  const found = {};
  for (const [unit, re] of UNITS) {
    const u = re.exec(title);
    if (!u) continue;
    let best = null;
    for (const m of title.matchAll(NUMBER)) {
      const between = m.index < u.index ? title.slice(m.index + m[0].length, u.index) : title.slice(u.index + u[0].length, m.index);
      const gap = between.trim() ? between.trim().split(/\s+/).length : 0;
      // "3 killed, 3 injured": a comma or "and" ends the reach of a number.
      const limit = /toll/i.test(u[0]) ? 12 : 3;
      if (gap > limit || (/[,;:]|\band\b/.test(between) && !/toll/i.test(u[0]))) continue;
      if (!best || gap < best.gap) best = { gap, n: value(m[1]) };
    }
    if (best) found[unit] = best.n;
  }
  return found;
}

// Two attacks in one war each have their own count, so only a headline that says a total grew counts as a change.
const GREW = /\b(tolls?|rise[sn]?|rose|climb(s|ed)?|jump(s|ed)?|surpass(es|ed)?|tops|topped|grow[sn]?|grew|reach(es|ed)?|more bodies|now)\b/i;

/** The latest total that grew past an earlier one, or null. Items run oldest to newest. */
export function moved(items) {
  let out = null;
  const last = {};
  for (const i of items) {
    for (const [unit, n] of Object.entries(counts(i.t))) {
      if (last[unit] !== undefined && n > last[unit] && GREW.test(i.t)) out = { unit, from: last[unit], to: n, id: i.id };
      last[unit] = n;
    }
  }
  return out;
}
