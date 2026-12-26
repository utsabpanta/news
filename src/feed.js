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
export const SKIP = /^(watch|live|video|photos?|podcast|listen|quiz)\b\s*:|^headlines for \w+ \d|\blive updates\b|^news wrap\b|\bnews roundup\b|\bphotos of 20\d\d|\bin photos$|^staff favorites|^the (?:top \d+|\d+ (?:top|best))\b|\bnews minute\b|^how major us stock indexes fared/i;

// Opinion and paid posts go by the outlet's own labels, so an unlabelled one can still get in.
const LABEL = /^(opinions?|commentary|editorials?|op-?eds?|columns?|columnists?|perspectives?|letters to the editor|political commentary & opinion|sponsored|sponsored (content|post)s?|partner content|paid (content|post)|advertorial|brand studio|press releases?|deals|brooks and capehart)$/i;
const PREFIX = /^(opinion|commentary|editorial|op-?ed|column|perspective|sponsored|advertisement|paid post|partner content)\s*[:|\u2013\u2014-]\s/i;
const PATH = /\/(opinions?|commentary|editorials?|perspectives?|the-home-forum|calmatters-en-espanol|sponsored|partner-content|brand-studio|advertorial)\//i;

export const labels = (body) => [...body.matchAll(/<category\b([^>]*?)(?:\/>|>([\s\S]*?)<\/category>)/gi)]
  .map((m) => plain(m[2] ?? (m[1].match(/\bterm="([^"]*)"/i)?.[1] ?? ''))).filter(Boolean);

export function unwanted(title, url, cats, outlet) {
  if (LABEL.test(title) || PREFIX.test(title) || PATH.test(new URL(url).pathname + '/')) return true;
  if (cats.some((c) => LABEL.test(c) || outlet.skip?.includes(c))) return true;
  return Boolean(outlet.only) && !cats.some((c) => outlet.only.includes(c));
}

export function parseFeed(xml, outlet, now = new Date(), tech = false) {
  const out = [];
  for (const m of String(xml).matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const body = m[2];
    const title = plain(tag(body, 'title'));
    const url = cleanUrl(link(body), outlet.hosts);
    const stamp = plain(tag(body, 'pubDate') || tag(body, 'published') || tag(body, 'updated') || tag(body, 'date'));
    const at = new Date(stamp);
    if (!title || title.length > 300 || !url || Number.isNaN(+at)) continue;
    if (SKIP.test(title) || /\/video\//.test(url)) continue;
    if (unwanted(title, url, labels(body), outlet)) continue;
    // A clock ahead of ours would pin a headline to the top for days.
    const published = +at > +now ? now : at;
    out.push({ outlet: outlet.id, title, url, published: published.toISOString(), summary: plain(tag(body, 'description') || tag(body, 'summary')).slice(0, 300), ...(tech ? { tech } : {}), ...(outlet.home ? { home: outlet.home } : {}) });
  }
  return out;
}
