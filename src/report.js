// The week's check: is there enough news here, from enough places, sorted well enough?
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { groupsOf, rows } from './view.js';

const HOUR = 3600e3;
export const GATES = { stories: 10, tech: 1, gapHours: 6, right: 0.8 };

export function report(state, outletList) {
  const outlets = new Map(outletList.map((o) => [o.id, o]));
  const start = +new Date(state.runs[0]?.at ?? state.updated);
  const days = new Map();
  const techDays = new Map();
  for (const st of state.stories) {
    if (groupsOf(st, outlets).size < 2) continue;
    // A day counts for a story when something came out that wasn't there before.
    const [, ...later] = rows([...st.items].sort((a, b) => a.p.localeCompare(b.p)));
    for (const d of new Set(later.map((i) => i.p.slice(0, 10)))) {
      days.set(d, (days.get(d) ?? 0) + 1);
      if (st.items.some((i) => i.tech)) techDays.set(d, (techDays.get(d) ?? 0) + 1);
    }
  }
  // The first and last days are cut short, so they don't count.
  const full = [];
  for (let d = Math.ceil(start / (24 * HOUR)) * 24 * HOUR; d + 24 * HOUR <= +new Date(state.updated); d += 24 * HOUR) {
    const key = new Date(d).toISOString().slice(0, 10);
    full.push({ day: key, stories: days.get(key) ?? 0, tech: techDays.get(key) ?? 0 });
  }
  const typical = (list) => { const s = list.sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const median = typical(full.map((d) => d.stories));
  const tech = typical(full.map((d) => d.tech));
  let gap = 0;
  state.runs.slice(1).forEach((r, i) => { gap = Math.max(gap, (+new Date(r.at) - +new Date(state.runs[i].at)) / HOUR); });
  const silent = outletList.filter((o) => { const s = state.outlets[o.id]; return !s?.read || !s.newest || +new Date(state.updated) - +new Date(s.newest) > 7 * 24 * HOUR; });
  const pairs = state.stories.filter((s) => s.items.length > 1)
    .sort((a, b) => a.id.localeCompare(b.id)).slice(0, 30)
    .map((s) => [s.items[0], s.items.at(-1)]);
  return { days: full, median, tech, gap, silent, pairs, enough: full.length >= 7 };
}

export function print(r, outletList) {
  const ok = (b) => (b ? 'pass' : 'FAIL');
  const name = new Map(outletList.map((o) => [o.id, o.name]));
  return [
    '# News supply check', '',
    r.enough ? `${r.days.length} full days of news.` : `Only ${r.days.length} full days so far. The check needs 7.`, '',
    `- Stories that moved in a day, with two or more newsrooms on them: ${r.median} on a typical day (needs ${GATES.stories}): ${ok(r.median >= GATES.stories)}`,
    `- The same for tech: ${r.tech} on a typical day (needs ${GATES.tech}): ${ok(r.tech >= GATES.tech)}`,
    `- Longest gap between updates: ${r.gap.toFixed(1)} hours (limit ${GATES.gapHours}): ${ok(r.gap <= GATES.gapHours)}`,
    `- Grouping: check the pairs below by hand. At least ${GATES.right * 100}% should be the same story.`, '',
    '## By day', '', ...r.days.map((d) => `- ${d.day}: ${d.stories}, ${d.tech} of them tech`), '',
    '## Outlets with nothing in the past week', '', ...(r.silent.length ? r.silent.map((o) => `- ${o.name}`) : ['- none']), '',
    '## Pairs to check', '', ...r.pairs.map(([a, b], i) => `${i + 1}. ${name.get(a.o)}: ${a.t}\n   ${name.get(b.o)}: ${b.t}`), '',
  ].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const outlets = JSON.parse(await readFile(new URL('../config/outlets.json', import.meta.url), 'utf8'));
  const state = JSON.parse(await readFile(`${process.argv[2] ?? 'data'}/state.json`, 'utf8'));
  console.log(print(report(state, outlets), outlets));
}
