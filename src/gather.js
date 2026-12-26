// Reads every outlet's feed, sorts new headlines into stories and saves the result.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { add, empty, resort, VERSION } from './group.js';
import { parseFeed } from './feed.js';

const LIMIT = 5e6;

export async function readFeed(url, outlet, memo = {}, fetcher = fetch) {
  const headers = { 'user-agent': 'news-catch-up-reader/1.0', accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.5' };
  if (memo.etag) headers['if-none-match'] = memo.etag;
  if (memo.modified) headers['if-modified-since'] = memo.modified;
  const res = await fetcher(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
  if (res.status === 304) return { same: true, memo };
  if (!res.ok) throw new Error(`answered ${res.status}`);
  const host = new URL(res.url || url).hostname.replace(/^www\./, '');
  if (!outlet.hosts.some((h) => host === h || host.endsWith('.' + h))) throw new Error(`moved to another site (${host})`);
  const text = await res.text();
  if (text.length > LIMIT) throw new Error('too large');
  const items = parseFeed(text, outlet, new Date(), Boolean(outlet.tech || outlet.techFeeds?.includes(url)));
  if (!items.length && !/<(rss|feed|rdf:RDF)\b/i.test(text)) throw new Error('not a feed');
  return { items, memo: { etag: res.headers.get('etag') ?? undefined, modified: res.headers.get('last-modified') ?? undefined } };
}

export async function gather(state, outlets, now = new Date(), fetcher = fetch) {
  const jobs = outlets.flatMap((o) => o.feeds.map((url) => ({ o, url })));
  const found = [];
  const errors = {};
  const good = {};
  state.feeds ??= {};
  const work = async () => {
    for (let j; (j = jobs.shift());) {
      try {
        const r = await readFeed(j.url, j.o, state.feeds[j.url], fetcher);
        state.feeds[j.url] = r.memo;
        good[j.o.id] = (good[j.o.id] ?? 0) + 1;
        if (r.items) found.push(...r.items);
      } catch (e) {
        errors[j.o.id] = e.name === 'TimeoutError' ? 'no answer in time' : (e.cause?.code ?? e.message);
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, work));
  if (!Object.keys(good).length) throw new Error('No outlet could be read, so nothing was changed.');

  if (state.version !== VERSION && state.stories.length) resort(state, outlets);
  const { fresh, reworded } = add(state, found, now);
  const at = now.toISOString();
  for (const o of outlets) {
    const was = state.outlets[o.id] ?? {};
    const newest = found.filter((f) => f.outlet === o.id).map((f) => f.published).sort().at(-1);
    state.outlets[o.id] = {
      read: good[o.id] ? at : was.read ?? null,
      error: good[o.id] === o.feeds.length ? null : errors[o.id] ?? null,
      newest: [newest, was.newest].filter(Boolean).sort().at(-1) ?? null,
    };
  }
  state.updated = at;
  state.runs = [...state.runs, { at, read: Object.keys(good).length, of: outlets.length, fresh, reworded }].slice(-24 * 14);
  return { fresh, reworded, errors, read: Object.keys(good).length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? 'data';
  const outlets = JSON.parse(await readFile(new URL('../config/outlets.json', import.meta.url), 'utf8'));
  await mkdir(dir, { recursive: true });
  let state;
  try { state = JSON.parse(await readFile(`${dir}/state.json`, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; state = empty(); }
  const r = await gather(state, outlets);
  await writeFile(`${dir}/state.tmp`, JSON.stringify(state));
  await rename(`${dir}/state.tmp`, `${dir}/state.json`);
  console.log(`${r.read} of ${outlets.length} outlets read, ${r.fresh} new headlines, ${r.reworded} reworded, ${state.stories.length} stories.`);
  for (const [id, e] of Object.entries(r.errors)) console.log(`  ${id}: ${e}`);
}
