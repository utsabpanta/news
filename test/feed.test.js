import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanUrl, parseFeed } from '../src/feed.js';
import { plain, words } from '../src/text.js';

const abc = { id: 'abc', hosts: ['abcnews.com'] };
const now = new Date('2026-12-26T12:00:00Z');
const rss = (items) => `<?xml version="1.0"?><rss><channel><title>Feed</title>${items}</channel></rss>`;
const item = (t, u, d = 'Fri, 25 Dec 2026 11:11:06 -0500', x = '') => `<item><title>${t}</title><link>${u}</link><pubDate>${d}</pubDate>${x}</item>`;

test('reads an RSS entry', () => {
  const [i] = parseFeed(rss(item('<![CDATA[Storm hits &amp; stays]]>', 'https://abcnews.com/a?id=1', undefined, '<description>&lt;p&gt;Rain&lt;/p&gt;</description>')), abc, now);
  assert.deepEqual(i, { outlet: 'abc', title: 'Storm hits & stays', url: 'https://abcnews.com/a?id=1', published: '2026-12-25T16:11:06.000Z', summary: 'Rain' });
});

test('reads an Atom entry', () => {
  const [i] = parseFeed('<feed><entry><title>One</title><link rel="self" href="https://abcnews.com/self"/><link rel="alternate" href="https://abcnews.com/one"/><updated>2026-12-25T10:00:00Z</updated></entry></feed>', abc, now);
  assert.equal(i.url, 'https://abcnews.com/one');
});

test('drops links that leave the outlet, clips and broken entries', () => {
  const xml = rss([
    item('Elsewhere', 'https://evil.example/abcnews.com'),
    item('Lookalike', 'https://notabcnews.com/a'),
    item('Script', 'javascript:alert(1)'),
    item('WATCH: A clip', 'https://abcnews.com/b'),
    item('A video', 'https://abcnews.com/video/1/'),
    item('Headlines for December 23, 2026', 'https://abcnews.com/h'),
    item('No date', 'https://abcnews.com/c', 'soon'),
    item('', 'https://abcnews.com/d'),
    item('Good', 'https://abcnews.com/e'),
  ].join(''));
  assert.deepEqual(parseFeed(xml, abc, now).map((i) => i.title), ['Good']);
});

test('a clock ahead of ours is pulled back to now', () => {
  assert.equal(parseFeed(rss(item('Soon', 'https://abcnews.com/a', 'Sun, 27 Dec 2026 00:00:00 GMT')), abc, now)[0].published, now.toISOString());
});

test('links are cleaned and always https', () => {
  assert.equal(cleanUrl('http://www.abcnews.com/a?id=5&utm_source=x&icid=rss#top', abc.hosts), 'https://www.abcnews.com/a?id=5');
  assert.equal(cleanUrl('https://user:pw@abcnews.com/', abc.hosts), null);
});

test('text comes out plain', () => {
  assert.equal(plain('Tom &amp;amp; Jo &#8217;s <b>day</b>\u202e'), 'Tom & Jo \u2019s day');
});

test('opinion and paid posts are left out, by the outlet\'s own labels', () => {
  const cat = (...c) => c.map((x) => `<category><![CDATA[${x}]]></category>`).join('');
  const xml = rss([
    item('Commentary: We should worry', 'https://abcnews.com/1'),
    item('Opinion | Why it matters', 'https://abcnews.com/2'),
    item('A quiet column', 'https://abcnews.com/opinion/3'),
    item('A view', 'https://abcnews.com/4', undefined, cat('Politics', 'Opinion')),
    item('A better laptop', 'https://abcnews.com/5', undefined, cat('Sponsored Content')),
    item('Court opinion on tariffs is due', 'https://abcnews.com/6', undefined, cat('Supreme Court opinions')),
  ].join(''));
  assert.deepEqual(parseFeed(xml, abc, now).map((i) => i.title), ['Court opinion on tariffs is due']);
});

test('an outlet can keep or drop its own sections', () => {
  const cat = (c) => `<category>${c}</category>`;
  const xml = rss(item('Hired', 'https://abcnews.com/1', undefined, cat('Careers')) + item('Breach at a bank', 'https://abcnews.com/2', undefined, cat('Policy &amp; Society')) + item('No label', 'https://abcnews.com/3'));
  assert.deepEqual(parseFeed(xml, { ...abc, skip: ['Careers'] }, now).map((i) => i.title), ['Breach at a bank', 'No label']);
  assert.deepEqual(parseFeed(xml, { ...abc, only: ['Policy & Society'] }, now, true).map((i) => [i.title, i.tech]), [['Breach at a bank', true]]);
});

test('every outlet meets the same accuracy bar', () => {
  const list = JSON.parse(readFileSync(new URL('../config/outlets.json', import.meta.url), 'utf8'));
  for (const o of list) {
    assert.ok(['Very High', 'High', 'Mostly Factual'].includes(o.rated?.factual), `${o.name} has no good rating`);
    assert.ok(o.rated.reliability === undefined || o.rated.reliability > 36, `${o.name} scores too low`);
    assert.ok(o.rule && o.source.startsWith('https://'), `${o.name} has no rule on record`);
    for (const f of o.techFeeds ?? []) assert.ok(o.feeds.includes(f), `${o.name}: tech feed is not read`);
  }
  assert.equal(new Set(list.map((o) => o.id)).size, list.length);
});

test('a word that only looks like a country is not one', () => {
  assert.ok(!words('Congress returns former Albuquerque Indian boarding school site to New Mexico pueblos').some((w) => ['india', 'mexico'].includes(w)));
  assert.ok(!words('Farm bill provisions on chile, SNAP and chicken').includes('chile'));
  assert.ok(words('A copper mine in Chile is closed').includes('chile'));
  assert.ok(words('Indian court rules on Mexico trade').includes('india'));
});

test('accented letters written as codes are read as letters', () => {
  assert.equal(plain('El Ni&ntilde;o hits S&atilde;o Paulo, Z&uuml;rich'), 'El Niño hits São Paulo, Zürich');
  assert.equal(plain('Black &amp; white &unknown;'), 'Black & white &unknown;');
});
