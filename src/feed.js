// Reads RSS and Atom. Keeps only what the page needs from each entry.
import { plain } from './text.js';

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<(?:[a-z]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[a-z]+:)?${name}>`, 'i'));
  return m ? m[1] : '';
};

const link = (xml) => {
  const inner = plain(tag(xml, 'link'));
  if (inner) return inner;
  const m = xml.match(/<link\b(?=[^>]*\bhref="([^"]+)")(?![^>]*\brel="(?!alternate))[^>]*>/i);
  return m ? plain(m[1]) : '';
};

export function cleanUrl(raw, hosts) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  const host = u.hostname.replace(/^www\./, '');
  if (!hosts.some((h) => host === h || host.endsWith('.' + h))) return null;
  u.protocol = 'https:';
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|icid|cmp|ref$|rss)/i.test(k)) u.searchParams.delete(k);
  return u.href;
}

// Clips, live pages and daily roundups aren't one story.
const SKIP = /^(watch|live|video|photos?|podcast|listen|quiz)\b\s*:|^headlines for \w+ \d|\blive updates\b/i;

export function parseFeed(xml, outlet, now = new Date()) {
  const out = [];
  for (const m of String(xml).matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const body = m[2];
    const title = plain(tag(body, 'title'));
    const url = cleanUrl(link(body), outlet.hosts);
    const stamp = plain(tag(body, 'pubDate') || tag(body, 'published') || tag(body, 'updated') || tag(body, 'date'));
    const at = new Date(stamp);
    if (!title || title.length > 300 || !url || Number.isNaN(+at)) continue;
    if (SKIP.test(title) || /\/video\//.test(url)) continue;
    // A clock ahead of ours would pin a headline to the top for days.
    const published = +at > +now ? now : at;
    out.push({ outlet: outlet.id, title, url, published: published.toISOString(), summary: plain(tag(body, 'description') || tag(body, 'summary')).slice(0, 300) });
  }
  return out;
}
