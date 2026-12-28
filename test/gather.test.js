import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { add, empty } from '../src/group.js';
import { gather } from '../src/gather.js';
import { report } from '../src/report.js';
import { close, health, rows, view } from '../src/view.js';

const outlets = [
  { id: 'a', name: 'A News', hosts: ['a.example'], feeds: ['https://a.example/f'], rule: '', source: '' },
  { id: 'b', name: 'B News', hosts: ['b.example'], feeds: ['https://b.example/f'], rule: '', source: '' },
  { id: 'c1', name: 'C One', group: 'c', hosts: ['c1.example'], feeds: ['https://c1.example/f'], rule: '', source: '' },
  { id: 'c2', name: 'C Two', group: 'c', hosts: ['c2.example'], feeds: ['https://c2.example/f'], rule: '', source: '' },
];
const answer = (body, extra = {}) => ({ ok: true, status: 200, url: '', headers: new Headers(extra), text: async () => body });
const feed = (...rows) => `<rss>${rows.map(([t, u, d]) => `<item><title>${t}</title><link>${u}</link><pubDate>${d}</pubDate></item>`).join('')}</rss>`;
const D = 'Fri, 25 Dec 2026 10:00:00 GMT';
const now = new Date('2026-12-25T12:00:00Z');
const from = (map) => async (url) => { const r = map[url]; if (r instanceof Error) throw r; return r ?? { ok: false, status: 500, url, headers: new Headers() }; };

test('one outlet failing does not stop the rest', async () => {
  const state = empty();
  const r = await gather(state, outlets, now, from({ 'https://a.example/f': answer(feed(['Zebra escapes Springfield zoo', 'https://a.example/1', D])), 'https://b.example/f': new Error('down') }));
  assert.equal(r.fresh, 1);
  assert.equal(r.errors.b, 'down');
  assert.equal(state.outlets.b.read, null);
  assert.equal(health(state, outlets).outlets[1].state, 'never read');
});

test('when every outlet fails, nothing is touched', async () => {
  const state = empty();
  await assert.rejects(gather(state, outlets, now, from({})));
  assert.equal(state.updated, null);
});

test('a feed that sends readers to another site is refused', async () => {
  const state = empty();
  const r = await gather(state, outlets, now, from({ 'https://a.example/f': { ...answer(feed()), url: 'https://parked.example/' }, 'https://b.example/f': answer(feed(['One', 'https://b.example/1', D])) }));
  assert.match(r.errors.a, /another site/);
});

test('the same headline is kept once, and a new wording is remembered', async () => {
  const state = empty();
  const go = (t, h) => gather(state, outlets, new Date(+now + h * 36e5), from({ 'https://a.example/f': answer(feed([t, 'https://a.example/1', D])) }));
  await go('Zebra escapes Springfield zoo', 0);
  assert.equal((await go('Zebra escapes Springfield zoo', 1)).fresh, 0);
  assert.equal((await go('Zebra caught after Springfield zoo escape', 2)).reworded, 1);
  const [i] = state.stories[0].items;
  assert.equal(i.t, 'Zebra caught after Springfield zoo escape');
  assert.equal(i.was[0].t, 'Zebra escapes Springfield zoo');
});

test('sister newsrooms count as one', async () => {
  const state = empty();
  const same = (h) => answer(feed(['Zebra escapes Springfield zoo', `https://${h}.example/1`, D]));
  await gather(state, outlets, now, from({ 'https://c1.example/f': same('c1'), 'https://c2.example/f': same('c2') }));
  assert.equal(state.stories.length, 1);
  assert.equal(view(state, outlets, { name: 'X' }).stories.length, 0);
  assert.equal(view(state, outlets, { name: 'X' }).single.length, 1);
});

test('old headlines and quiet stories are dropped, and word counts follow', () => {
  const state = empty();
  add(state, [{ outlet: 'a', title: 'Zebra escapes Springfield zoo', url: 'https://a.example/1', published: '2026-12-01T00:00:00.000Z', summary: '' }], new Date('2026-12-01T01:00:00Z'));
  add(state, [{ outlet: 'a', title: 'Glacier calves near Juneau', url: 'https://a.example/2', published: '2026-12-20T00:00:00.000Z', summary: '' }], new Date('2026-12-20T01:00:00Z'));
  assert.equal(state.stories.length, 1);
  assert.equal(state.docs, 1);
  assert.equal(state.df.zebra, undefined);
});

test('nothing from the summary reaches the page', async () => {
  const state = empty();
  add(state, [{ outlet: 'a', title: 'Zebra escapes Springfield zoo', url: 'https://a.example/1', published: now.toISOString(), summary: 'Quokka marmalade' }], now);
  assert.doesNotMatch(JSON.stringify(view(state, outlets, { name: 'X' })), /quokka|marmalade/i);
});

test('the weekly check counts only full days', () => {
  const state = empty();
  state.runs = [{ at: '2026-12-01T10:00:00Z' }, { at: '2026-12-01T18:00:00Z' }];
  state.updated = '2026-12-04T10:00:00Z';
  const r = report(state, outlets);
  assert.deepEqual(r.days.map((d) => d.day), ['2026-12-02', '2026-12-03']);
  assert.equal(r.gap, 8);
  assert.equal(r.enough, false);
});

test('two weeks of news is sorted quickly', () => {
  const state = empty();
  const w = (n) => 'abcdefghijklmnopqrstuvwxyz'[n % 26] + 'aeiou'[n % 5] + 'bcdfgklmnprst'[n % 13] + 'aeiou'[(n >> 3) % 5] + 'lmnrt'[(n >> 5) % 5] + 'xyzkv'[(n >> 2) % 5];
  const many = Array.from({ length: 4000 }, (_, n) => ({ outlet: 'a', title: [n, n * 7, n * 13, n * 29, n * 31, n * 3].map(w).join(' '), url: `https://a.example/${n}`, published: new Date(+now - (n % 300) * 36e5).toISOString(), summary: '' }));
  const t = performance.now();
  add(state, many, now);
  assert.ok(performance.now() - t < 60_000, `${Math.round(performance.now() - t)} ms`);
});

test('every outlet in the list is complete', () => {
  const list = JSON.parse(readFileSync(new URL('../config/outlets.json', import.meta.url), 'utf8'));
  assert.equal(new Set(list.map((o) => o.id)).size, list.length);
  for (const o of list) {
    assert.ok(o.name && o.rule && /^https:/.test(o.source) && o.hosts.length && o.feeds.length, o.id);
    for (const f of o.feeds) assert.match(f, /^https:\/\//);
  }
});

test('an agency report run by two outlets is one line, and not news twice', () => {
  const state = empty();
  const e = (outlet, title, h) => ({ outlet, title, url: `https://${outlet}.example/${h}`, published: new Date(+now + h * 36e5).toISOString(), summary: '' });
  add(state, [e('a', 'Zebra escapes Springfield zoo overnight', 0)], now);
  add(state, [e('b', 'Zebra escapes from Springfield zoo overnight', 5)], new Date(+now + 5 * 36e5));
  add(state, [e('b', 'Keepers tempt the zebra back to Springfield zoo with hay and carrots', 9)], new Date(+now + 9 * 36e5));
  state.updated = new Date(+now + 9 * 36e5).toISOString();
  const [s] = view(state, outlets, { name: 'X' }).stories;
  assert.equal(s.items.length, 2);
  assert.deepEqual(s.items[0].also.map((x) => x.o), ['b']);
  assert.equal(s.items[0].s, now.toISOString());
});

test('tech is marked, even when the general feed had the article first', async () => {
  const list = [{ ...outlets[0], feeds: ['https://a.example/f', 'https://a.example/tech'], techFeeds: ['https://a.example/tech'] }, outlets[1]];
  const state = empty();
  const chip = ['Zebra chip maker unveils quantum widget', 'https://a.example/1', D];
  await gather(state, list, now, from({ 'https://a.example/f': answer(feed(chip)), 'https://b.example/f': answer(feed(['Flood hits Ruritania coast', 'https://b.example/1', D])) }));
  await gather(state, list, new Date(+now + 36e5), from({ 'https://a.example/f': answer(feed(chip)), 'https://a.example/tech': answer(feed(chip)) }));
  const v = view(state, list, { name: 'X' });
  assert.deepEqual(v.single.map((i) => [i.u, Boolean(i.tech)]).sort(), [['https://a.example/1', true], ['https://b.example/1', false]]);
});

test('a headline on the removed list never shows', async () => {
  const state = empty();
  await gather(state, outlets, now, from({ 'https://a.example/f': answer(feed(['Zebra escapes Springfield zoo', 'https://a.example/1', D])) }));
  assert.equal(view(state, outlets, { name: 'X' }, ['https://a.example/1']).single.length, 0);
});

test('one report in two outlets is one line, unless the numbers differ', () => {
  const it = (o, t, k) => ({ id: o + t, o, u: o + t, t, p: D, k: k.split(' ') });
  const war = 'russia strike kill injure ukraine christmas';
  assert.equal(rows([it('a', 'Russian strikes kill 2 in Ukraine', war), it('b', 'Russian strikes kill 2 across Ukraine', war)]).length, 1);
  assert.equal(rows([it('a', 'Russian strikes kill 2 in Ukraine', war), it('b', 'Russian strikes kill at least 5 in Ukraine', war)]).length, 2);
});

test('only a story whose headlines match well can open the page', () => {
  const top = { id: 'a', k: ['ebola', 'congo', 'toll', 'case'] };
  assert.equal(close([top, { id: 'b', k: ['ebola', 'congo', 'toll'] }], top), true);
  assert.equal(close([top, { id: 'b', k: ['congo', 'party', 'city', 'music', 'food', 'dance'] }, { id: 'c', k: ['bridge', 'vote'] }], top), false);
  assert.equal(close([top], top), false);
});
