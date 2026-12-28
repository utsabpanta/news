// Puts headlines into stories by the words they share. Rare words count for more.
import { createHash } from 'node:crypto';
import { SKIP } from './feed.js';
import { EVERYDAY, PLACE_NAMES, names, pairs, plain, states, words } from './text.js';

export const RULES = {
  join: 0.16,        // how alike a headline and a story must be
  merge: 0.32,       // how alike two stories must be to become one
  strong: 3,         // how many telling words they must share
  phrase: 0.08,      // enough likeness when they share a rare pair of words, like "red cross"
  also: 2,           // and this many telling words
  place: 0.08,       // enough likeness when they share a place that is rarely in the news
  name: 0.12,        // enough likeness when they share the name of a person, company or thing
  apart: 0.35,       // how alike two headlines about different US states must be, such as one report run by both
  own: 0.22,         // how alike two headlines from one outlet must be, since its style repeats
  rare: 0.01,        // the share of stories that may use a word before it stops being telling
  openHours: 72,     // a story takes new headlines this long after its last one
  keepDays: 14,      // headlines older than this are dropped
  quietDays: 7,      // stories with nothing new for this long are dropped
};

const HOUR = 3600e3;
export const idOf = (s) => createHash('sha256').update(s).digest('hex').slice(0, 10);

// Raise this when the rules change, and the next run sorts everything again.
export const VERSION = 4;
export const empty = () => ({ version: VERSION, updated: null, docs: 0, df: {}, stories: [], outlets: {}, runs: [] });

const weight = (state, w) => Math.log((state.docs + 60) / ((state.df[w] ?? 0) + 1));

function vector(state, item) {
  const v = new Map();
  const title = new Set(item.k);
  for (const w of item.k) v.set(w, 2 * weight(state, w));
  for (const w of pairs(item.k)) v.set(w, 1.2 * weight(state, w));
  for (const w of item.x ?? []) if (!title.has(w)) v.set(w, 0.7 * weight(state, w));
  return v;
}
const size = (v) => Math.sqrt([...v.values()].reduce((a, b) => a + b * b, 0)) || 1;
const alike = (a, b) => {
  let d = 0;
  for (const [w, x] of a) if (b.has(w)) d += x * b.get(w);
  return d / (size(a) * size(b));
};

const count = (state, item, by) => {
  for (const w of new Set([...item.k, ...(item.x ?? []), ...pairs(item.k)])) state.df[w] = (state.df[w] ?? 0) + by;
  state.docs += by;
};
const lastOf = (st) => Math.max(...st.items.map((i) => +new Date(i.p)));
// A word is telling when few stories use it, however many headlines one big story has.
function spread(state, rules) {
  const by = new Map();
  const note = (st, it) => { for (const w of [...it.k, ...(it.x ?? []), ...pairs(it.k)]) (by.get(w) ?? by.set(w, new Set()).get(w)).add(st.id); };
  for (const st of state.stories) for (const it of st.items) note(st, it);
  const limit = () => Math.max(4, state.stories.length * rules.rare);
  return {
    note,
    // Only stories that share a telling word can match, which keeps a big day quick.
    near: (ws) => new Set(ws.flatMap((w) => [...(by.get(w) ?? [])])),
    each: () => by.entries(),
    rare: (w) => !EVERYDAY.has(w) && (by.get(w)?.size ?? 0) <= limit(),
    seldom: (w) => (by.get(w)?.size ?? 0) <= Math.max(4, state.stories.length * 0.01),
    unique: (w) => !w.split(' ').some((p) => EVERYDAY.has(p)) && (by.get(w)?.size ?? 0) <= 2,
  };
}

function middle(state, story) {
  const sum = new Map();
  const recent = story.items.slice(-12);
  for (const it of recent) for (const [w, x] of vector(state, it)) sum.set(w, (sum.get(w) ?? 0) + x / recent.length);
  return sum;
}

function score(state, story, v, telling) {
  let best = 0;
  let shared = 0;
  for (const it of story.items.slice(-12)) {
    const s = alike(v, vector(state, it));
    if (s > best) best = s;
    const n = telling.filter((w) => it.k.includes(w) || it.x?.includes(w)).length;
    if (n > shared) shared = n;
  }
  // Close to one headline is not enough: the story as a whole has to agree.
  return { s: 0.5 * best + 0.5 * alike(v, middle(state, story)), shared, best };
}

// "Marines sent to Cuba" and "Warship headed for Cuba": one rare place in a title, plus something else in common.
function samePlace(a, b, spots, telling) {
  const [all, other] = [[...a.k, ...(a.x ?? [])], new Set([...b.k, ...(b.x ?? [])])];
  const spot = spots.find((w) => other.has(w) && (a.k.includes(w) || b.k.includes(w)));
  if (!spot) return false;
  const both = all.filter((w) => other.has(w) && !PLACE_NAMES.has(w));
  return both.length >= 2 || both.some((w) => telling.includes(w));
}

// Local news from two states is rarely one story, however alike the words are.
const elsewhere = (g, story) => {
  if (!g?.length) return false;
  const theirs = story.items.flatMap((i) => i.g ?? []);
  return theirs.length > 0 && !theirs.some((w) => g.includes(w));
};

// "FTC sues Roblox" and "Roblox to pay": a name few stories use, plus something else in common.
function sameName(a, b, known) {
  const other = new Set(b.k);
  const both = a.k.filter((w) => other.has(w));
  const called = both.filter((w) => known.has(w));
  if (!called.length) return false;
  if (called.length > 1) return true;
  const rest = both.filter((w) => w !== called[0]);
  return rest.some((w) => !EVERYDAY.has(w) && !PLACE_NAMES.has(w)) || rest.length >= 2;
}

/** Sorts saved headlines again by today's rules, in the order they came in. Drops any that today's rules would skip. */
export function resort(state, outlets, rules = RULES) {
  const homes = new Map(outlets.map((o) => [o.id, o.home]));
  const old = state.stories.flatMap((st) => st.items).filter((i) => !SKIP.test(i.t)).sort((a, b) => a.s.localeCompare(b.s) || a.p.localeCompare(b.p));
  Object.assign(state, { version: VERSION, stories: [], docs: 0, df: {} });
  const now = new Date(state.updated);
  add(state, old.map((i) => ({ outlet: i.o, title: plain(i.t), url: i.u, published: i.p, summary: (i.x ?? []).join(' '), home: homes.get(i.o), ...(i.tech ? { tech: true } : {}) })), now, { ...rules, oldest: rules.keepDays });
  const was = new Map(old.map((i) => [i.u, i]));
  for (const st of state.stories) for (const i of st.items) { i.s = was.get(i.u).s; if (was.get(i.u).was) i.was = was.get(i.u).was; }
}

/** Adds headlines in the order they were first seen. Returns how many were new. */
export function add(state, entries, seenAt, rules = RULES) {
  const byUrl = new Map();
  for (const st of state.stories) for (const it of st.items) byUrl.set(it.u, it);
  let fresh = 0;
  let reworded = 0;
  const use = spread(state, rules);
  // A feed can list headlines for weeks. Old ones aren't news, so they must not come back as new.
  const cutoff = +seenAt - (rules.oldest ?? rules.quietDays) * 24 * HOUR;

  for (const e of [...entries].sort((a, b) => a.published.localeCompare(b.published))) {
    const old = byUrl.get(e.url);
    if (old) {
      if (old.t !== e.title && !(old.was ?? []).some((p) => p.t === e.title)) {
        (old.was ??= []).push({ t: old.t, until: seenAt.toISOString() });
        old.t = e.title;
        reworded++;
      }
      if (e.tech) old.tech = true; // the same article can sit in two feeds
      continue;
    }
    if (+new Date(e.published) < cutoff) continue;

    const k = words(e.title);
    const x = words(e.summary).filter((w) => !k.includes(w)).slice(0, 14);
    const item = { id: idOf(e.url), o: e.outlet, u: e.url, t: e.title, p: e.published, s: seenAt.toISOString(), k, x, g: states(e.title, e.home), ...(e.tech ? { tech: true } : {}) };
    const v = vector(state, item);
    const telling = [...k, ...x].filter((w) => use.rare(w));
    const phrases = pairs(k).filter((w) => use.unique(w));

    const spots = [...k, ...x].filter((w) => PLACE_NAMES.has(w) && !EVERYDAY.has(w) && use.seldom(w));

    const known = new Set([...names(e.title)].filter((w) => !EVERYDAY.has(w) && !PLACE_NAMES.has(w) && use.seldom(w)));

    let home = null;
    let top = 0;
    const near = use.near([...telling, ...phrases, ...spots, ...known]);
    for (const st of state.stories) {
      if (!near.has(st.id) && !st.items.some((i) => i.t === item.t)) continue;
      if (Math.abs(+new Date(e.published) - lastOf(st)) > rules.openHours * HOUR) continue;
      const { s, shared, best } = score(state, st, v, telling);
      if (elsewhere(item.g, st) && best < rules.apart) continue;
      if (st.items.every((i) => i.o === item.o) && s < rules.own) continue;
      const same = st.items.some((i) => i.t === item.t);
      const phrase = s >= rules.phrase && shared >= rules.also && phrases.some((w) => st.items.some((i) => pairs(i.k).includes(w)));
      const place = s >= rules.place && st.items.some((i) => samePlace(item, i, spots, telling));
      const name = s >= rules.name && st.items.some((i) => sameName(item, i, known));
      if (same || (((s >= rules.join && shared >= rules.strong) || phrase || place || name) && s > top)) { home = st; top = same ? 2 : s; }
      if (same) break;
    }
    if (home) home.items.push(item);
    else state.stories.push(home = { id: item.id, items: [item] });
    use.note(home, item);

    byUrl.set(e.url, item);
    count(state, item, 1);
    fresh++;
  }
  prune(state, seenAt, rules);
  if (fresh) join(state, rules);
  return { fresh, reworded };
}

export function prune(state, now, rules = RULES) {
  const old = +now - rules.keepDays * 24 * HOUR;
  const quiet = +now - rules.quietDays * 24 * HOUR;
  for (const st of state.stories) st.items = st.items.filter((i) => +new Date(i.p) >= old);
  state.stories = state.stories.filter((st) => st.items.length && lastOf(st) >= quiet);
  // Keep word counts in step with what's still here, so they can't grow for ever.
  state.docs = 0;
  state.df = {};
  for (const st of state.stories) for (const i of st.items) count(state, i, 1);
}

// Two stories can turn out to be one once more headlines are in. The older one keeps its name.
export function join(state, rules = RULES) {
  for (let again = true; again;) {
    again = false;
    const use = spread(state, rules);
    const byId = new Map(state.stories.map((st) => [st.id, st]));
    const shared = new Map();
    for (const [w, ids] of use.each()) {
      if (w.includes(' ') || ids.size < 2 || !use.rare(w)) continue;
      const list = [...ids];
      list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
        const key = a < b ? `${a} ${b}` : `${b} ${a}`;
        shared.set(key, (shared.get(key) ?? 0) + 1);
      }));
    }
    const mids = new Map();
    const mid = (st) => mids.get(st.id) ?? mids.set(st.id, middle(state, st)).get(st.id);
    const matches = [];
    for (const [key, n] of shared) {
      if (n < rules.strong) continue;
      const [a, b] = key.split(' ').map((id) => byId.get(id));
      if (Math.abs(lastOf(a) - lastOf(b)) > rules.openHours * HOUR * 1.5) continue;
      if (elsewhere(a.items.flatMap((i) => i.g ?? []), b)) continue;
      const s = alike(mid(a), mid(b));
      if (s >= rules.merge) matches.push({ s, a, b });
    }
    const used = new Set();
    for (const { a, b } of matches.sort((x, y) => y.s - x.s)) {
      if (used.has(a) || used.has(b)) continue;
      used.add(a); used.add(b);
      const [keep, gone] = state.stories.indexOf(a) < state.stories.indexOf(b) ? [a, b] : [b, a];
      keep.items = [...keep.items, ...gone.items].sort((x, y) => x.p.localeCompare(y.p));
      state.stories.splice(state.stories.indexOf(gone), 1);
      again = true;
    }
  }
}
