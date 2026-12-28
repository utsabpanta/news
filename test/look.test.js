import test from 'node:test';
import assert from 'node:assert/strict';
import { isNew, split, visit } from '../site/look.js';

const T = (h) => new Date(Date.UTC(2026, 11, 25, h)).toISOString();
const H = 36e5;

test('first visit has no line', () => assert.equal(visit(null, T(5), 0).mark, null));

test('coming back later puts the line at the last news shown', () => {
  const a = visit(null, T(5), 0);
  const b = visit(a, T(9), 4 * H);
  assert.equal(b.mark, T(5));
  assert.equal(visit(b, T(12), 7 * H).mark, T(9));
});

test('a quick reload keeps the line where it was', () => {
  const b = visit(visit(null, T(5), 0), T(9), 4 * H);
  const c = visit(b, T(10), 4 * H + 60e3);
  assert.equal(c.mark, T(5));
  assert.equal(visit(c, T(12), 9 * H).mark, T(10));
});

test('damaged memory counts as a first visit', () => {
  for (const bad of [{}, { at: 'x' }, { at: 1, shown: 'nonsense' }, 7]) assert.equal(visit(bad, T(5), H).mark, null);
});

test('a late-arriving headline is new even if it was published before the line', () => {
  const r = split([{ p: T(1), s: T(8), id: 'late' }, { p: T(4), s: T(4), id: 'seen' }], T(5));
  assert.deepEqual([r.fresh.map((i) => i.id), r.seen.map((i) => i.id)], [['late'], ['seen']]);
});

test('a headline from days before the line is not new, however late it arrives', () => {
  const mark = '2026-12-26T19:00:00.000Z';
  assert.equal(isNew({ p: '2026-12-22T08:00:00.000Z', s: '2026-12-27T10:00:00.000Z' }, mark), false);
  assert.equal(isNew({ p: '2026-12-26T12:00:00.000Z', s: '2026-12-27T10:00:00.000Z' }, mark), true);
});
