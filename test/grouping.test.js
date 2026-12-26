import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SKIP } from '../src/feed.js';
import { add, empty, resort, RULES } from '../src/group.js';

const homes = new Map(JSON.parse(readFileSync(new URL('../config/outlets.json', import.meta.url), 'utf8')).map((o) => [o.id, o.home]));

export const fixture = (name = 'headlines') => readFileSync(new URL(`./fixtures/${name}.tsv`, import.meta.url), 'utf8')
  .split('\n').filter((l) => l && !l.startsWith('#'))
  .map((l) => { const [outlet, published, url, title, summary, label] = l.split('\t'); return { outlet, published: new Date(published).toISOString(), url, title, summary, label, home: homes.get(outlet) }; })
  .filter((i) => !SKIP.test(i.title));

export function measure(name, rules = RULES) {
  const items = fixture(name).sort((a, b) => a.published.localeCompare(b.published));
  const state = empty();
  // An hour at a time, the way they come in. Seeing them all at once would flatter the result.
  const hours = Map.groupBy(items, (i) => i.published.slice(0, 13));
  for (const [hour, list] of hours) add(state, list, new Date(`${hour}:59:59Z`), rules);
  const label = new Map(items.map((i, n) => [i.url, i.label === '-' ? `solo${n}` : i.label]));
  let right = 0; let wrong = 0; const bad = [];
  const story = new Map();
  for (const s of state.stories) {
    s.items.forEach((a, i) => { story.set(a.u, s.id); s.items.slice(i + 1).forEach((b) => {
      if (label.get(a.u) === label.get(b.u)) right++; else { wrong++; bad.push(`${a.t}  ><  ${b.t}`); }
    }); });
  }
  let missed = 0; const miss = [];
  items.forEach((a, i) => items.slice(i + 1).forEach((b) => {
    if (a.label !== '-' && a.label === b.label && story.get(a.url) !== story.get(b.url)) { missed++; miss.push(`${a.title}  <>  ${b.title}`); }
  }));
  return { precision: right / (right + wrong || 1), recall: right / (right + missed), right, wrong, missed, bad, miss, stories: state.stories.length };
}

test('groups real headlines the way a person did', () => {
  const m = measure('headlines');
  assert.ok(m.precision >= 0.9, `wrong pairs: ${m.bad.join('\n')}`);
  assert.ok(m.recall >= 0.5, `missed pairs: ${m.miss.join('\n')}`);
});

test('does the same on the first real run, with 40 state newsrooms in it', () => {
  const m = measure('first-run');
  assert.ok(m.precision >= 0.8, `wrong pairs: ${m.bad.join('\n')}`);
  assert.ok(m.recall >= 0.55, `missed pairs: ${m.miss.join('\n')}`);
});

test('two states with the same kind of news stay apart, unless it is one report', () => {
  const at = (h) => `2026-12-22T${h}:00:00.000Z`;
  const local = (home, title, h) => ({ outlet: home, home, title, url: `https://${home}.example/${h}`, published: at(h), summary: '' });
  const state = empty();
  add(state, [
    local('ohio', 'Governor names first cabinet picks for new administration', '01'),
    local('maine', 'Governor names first cabinet picks before inauguration', '02'),
    local('ohio', 'Insurance refused to pay for a toddler\u2019s $335,000 heart surgery', '03'),
    local('maine', 'Insurance refused to pay for toddler\u2019s $335,000 heart surgery', '04'),
  ], new Date(at('05')));
  assert.deepEqual(state.stories.map((s) => s.items.length).sort(), [1, 1, 2]);
});

test('sorting again keeps what was known about each headline', () => {
  const state = empty();
  const one = { outlet: 'a', title: 'Zebra escapes Springfield zoo', url: 'https://a.example/1', published: '2026-12-22T01:00:00.000Z', summary: 'It ran', tech: true };
  add(state, [one], new Date('2026-12-22T02:00:00Z'));
  add(state, [{ ...one, title: 'Zebra caught after escaping Springfield zoo' }], new Date('2026-12-22T03:00:00Z'));
  const before = structuredClone(state.stories[0].items[0]);
  state.version = 1; state.updated = '2026-12-22T03:00:00.000Z';
  resort(state, [{ id: 'a' }]);
  const seen = ({ id, o, u, t, p, s, tech, was }) => ({ id, o, u, t, p, s, tech, was });
  assert.deepEqual(seen(state.stories[0].items[0]), seen(before));
});

test('a headline that is too old is not counted as new on every run', () => {
  const state = empty();
  const old = { outlet: 'a', title: 'Zebra escapes Springfield zoo', url: 'https://a.example/1', published: '2026-12-10T01:00:00.000Z', summary: '' };
  assert.equal(add(state, [old], new Date('2026-12-22T02:00:00Z')).fresh, 0);
});
