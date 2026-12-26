import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanUrl, parseFeed } from '../src/feed.js';
import { plain } from '../src/text.js';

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
