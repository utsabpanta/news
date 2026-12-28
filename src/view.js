// Shapes the saved state into what the page shows.
import { moved } from './change.js';
import { PLACE_NAMES } from './text.js';

const HOUR = 3600e3;

export function groupsOf(story, outlets) {
  return new Set(story.items.map((i) => outlets.get(i.o)?.group ?? i.o));
}

const overlap = (a, b) => { const n = a.filter((w) => b.includes(w)).length; return n / (a.length + b.length - n || 1); };

const figures = (t) => [...new Set(t.match(/\d[\d,.]*\d|\d/g) ?? [])].sort().join(' ');
// "Kills 2" and "kills 5" are two reports, however alike the words are.
const clash = (a, b) => { const [x, y] = [figures(a), figures(b)]; return Boolean(x && y && x !== y); };

// Two outlets often run the same agency report. That is one headline, not news twice.
export function rows(items) {
  const out = [];
  for (const i of items) {
    const twin = out.find((r) => r.t === i.t || (overlap(r.k, i.k) >= 0.5 && !clash(r.t, i.t)));
    if (twin) { if (twin.o !== i.o && !twin.also.some((a) => a.o === i.o)) twin.also.push({ o: i.o, u: i.u }); } else out.push({ ...i, also: [] });
  }
  return out;
}

const ASIDE = /^(news wrap|opinion|commentary|editorial|review)\b|^[^:]{3,30}:\s.*\b(video|transcript)\b/i;
const lead = (items) => [...items].reverse().find((i) => !ASIDE.test(i.t)) ?? items.at(-1);

// Most of the headlines share words with the leading one, so it's surely one event. Only such a story opens the page.
export function close(items, top) {
  const rest = items.filter((i) => i.id !== top.id);
  return rest.length > 0 && rest.filter((i) => overlap(top.k, i.k) >= 0.12).length / rest.length >= 0.6;
}

export function view(state, outletList, site, removed = []) {
  const outlets = new Map(outletList.map((o) => [o.id, o]));
  const gone = new Set(removed);
  const now = +new Date(state.updated);
  const shaped = state.stories.map((st) => {
    const items = st.items.filter((i) => outlets.has(i.o) && !gone.has(i.u)).sort((a, b) => a.p.localeCompare(b.p));
    if (!items.length) return null;
    const story = { id: st.id, items };
    const lines = rows(items);
    const groups = groupsOf(story, outlets).size;
    const last = +new Date(items.at(-1).p);
    const rank = (groups + 2 * Math.min(lines.length, 8)) * Math.exp(-(now - last) / (48 * HOUR));
    return { story, lines, groups, last, rank, tech: items.some((i) => i.tech), places: new Set(items.flatMap((i) => i.k.filter((w) => PLACE_NAMES.has(w)))) };
  }).filter(Boolean);

  // Tech gets its own room, so a busy news day can't push it off the page.
  const best = (list, all, tech) => {
    const sorted = list.sort((a, b) => b.rank - a.rank);
    const keep = new Set([...sorted.slice(0, all), ...sorted.filter((s) => s.tech).slice(0, tech)]);
    return sorted.filter((s) => keep.has(s));
  };
  const big = best(shaped.filter((s) => s.lines.length >= 2), 40, 20);
  const small = best(shaped.filter((s) => s.lines.length < 2), 60, 30);
  const item = (i) => ({ id: i.id, o: i.o, t: i.t, u: i.u, p: i.p, s: i.s, ...(i.also?.length ? { also: i.also } : {}), ...(i.was?.length ? { was: i.was.at(-1).t } : {}) });

  const used = new Set([...big, ...small].flatMap((s) => s.story.items.map((i) => i.o)));
  return {
    name: site.name,
    updated: state.updated,
    stories: big.map((s) => ({
      id: s.story.id,
      lead: lead(s.lines).id,
      ...(s.tech ? { tech: true } : {}),
      ...(close(s.lines, lead(s.lines)) ? { close: true } : {}),
      items: s.lines.map(item),
      ...(moved(s.story.items) ? { moved: moved(s.story.items) } : {}),
      near: big.filter((o) => o !== s).map((o) => ({ id: o.story.id, place: [...o.places].find((p) => s.places.has(p)) }))
        .filter((o) => o.place).slice(0, 3),
    })),
    single: small.map((s) => ({ ...item(s.lines[0]), ...(s.tech ? { tech: true } : {}) })),
    outlets: Object.fromEntries(outletList.filter((o) => used.has(o.id)).map((o) => [o.id, o.name])),
  };
}

export function health(state, outletList) {
  const now = +new Date(state.updated);
  const day = state.runs.filter((r) => now - +new Date(r.at) < 24 * HOUR);
  return {
    updated: state.updated,
    runs: state.runs.slice(-72).map((r) => ({ at: r.at, read: r.read, of: r.of, fresh: r.fresh })),
    day: { runs: day.length, fresh: day.reduce((a, r) => a + r.fresh, 0), reworded: day.reduce((a, r) => a + r.reworded, 0) },
    outlets: outletList.map((o) => {
      const s = state.outlets[o.id] ?? {};
      const kept = state.stories.reduce((a, st) => a + st.items.filter((i) => i.o === o.id).length, 0);
      const quiet = s.newest ? (now - +new Date(s.newest)) / HOUR > 24 * 7 : true;
      return { id: o.id, name: o.name, group: o.group ?? null, rule: o.rule, source: o.source, rated: o.rated?.factual ?? null, tech: Boolean(o.tech || o.techFeeds), kept, newest: s.newest ?? null, state: !s.read ? 'never read' : s.error ? 'trouble' : quiet ? 'quiet' : 'fine', note: s.error ?? null };
    }),
  };
}
