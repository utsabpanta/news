import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { add, empty, RULES } from '../src/group.js';

export const fixture = () => readFileSync(new URL('./fixtures/headlines.tsv', import.meta.url), 'utf8')
  .split('\n').filter((l) => l && !l.startsWith('#'))
  .map((l) => { const [outlet, published, url, title, summary, label] = l.split('\t'); return { outlet, published: new Date(published).toISOString(), url, title, summary, label }; });

export function measure(rules = RULES) {
  const items = fixture().sort((a, b) => a.published.localeCompare(b.published));
  const state = empty();
  // One at a time, the way they come in. Seeing them all at once would flatter the result.
  for (const i of items) add(state, [i], new Date(i.published), rules);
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
  const m = measure();
  assert.ok(m.precision >= 0.8, `wrong pairs: ${m.bad.join('\n')}`);
  assert.ok(m.recall >= 0.7, `missed pairs: ${m.miss.join('\n')}`);
});
