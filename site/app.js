import { isNew, split, visit } from './look.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k !== null && k !== undefined && k !== false));
  return n;
};
const s = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const KEY = 'news-look';
const TOPIC = 'news-topic';
const DAY = 864e5;

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
const short = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const midnight = (t) => new Date(t).setHours(0, 0, 0, 0);
const dayName = (t, now) => {
  const n = Math.round((midnight(now) - midnight(t)) / DAY);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 7 ? day.format(t) : date.format(t);
};
const when = (t, now) => { const d = dayName(t, now); return d === 'today' ? clock.format(t) : `${d[0].toUpperCase()}${d.slice(1)}, ${clock.format(t)}`; };

const brief = (t, now) => {
  const n = Math.round((midnight(now) - midnight(t)) / DAY);
  return `${n <= 0 ? '' : n < 7 ? short.format(t) + ' ' : date.format(t) + ' '}${clock.format(t)}`;
};

const store = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
  topic() { try { return localStorage.getItem(TOPIC); } catch { return null; } },
  setTopic(v) { try { localStorage.setItem(TOPIC, v); } catch { /* same */ } },
  set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private window: the page still works */ } },
};

const get = async (f) => { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return r.json(); };

async function start() {
  let news;
  try { news = await get('news.json'); } catch {
    $('title').textContent = "The news didn't load";
    $('sub').textContent = 'Check your connection, then reload the page.';
    $('fresh').textContent = '';
    return;
  }
  const now = Date.now();
  document.title = news.name;
  $('name').textContent = news.name;
  const old = (now - Date.parse(news.updated)) / 36e5;
  $('fresh').textContent = old > 6 ? `Updates have stopped for now. This is the news as of ${when(Date.parse(news.updated), now)}` : `Updated ${when(Date.parse(news.updated), now)}`;

  const look = visit(store.get(), news.updated, now);
  store.set(look);
  const iso = (ms) => new Date(ms).toISOString();
  const choices = [
    look.mark && { id: 'look', label: 'Since my last look', mark: () => look.mark },
    { id: 'day', label: 'Past day', mark: () => iso(Date.parse(news.updated) - DAY), byPublished: true },
    { id: 'three', label: 'Past three days', mark: () => iso(Date.parse(news.updated) - 3 * DAY), byPublished: true },
  ].filter(Boolean);
  let pick = choices[0];
  const topics = [{ id: 'all', label: 'All news' }, { id: 'tech', label: 'Tech' }];
  let topic = topics.find((t) => t.id === store.topic()) ?? topics[0];
  const press = (list, on, choose) => list.map((c) => {
    const b = el('button', { type: 'button', textContent: c.label, onclick: () => { choose(c); draw(); b.isConnected || document.querySelector(`[data-id="${c.id}"]`)?.focus(); } });
    b.dataset.id = c.id;
    b.setAttribute('aria-pressed', String(c === on));
    return b;
  });

  const draw = () => {
    const mark = pick.mark();
    // "Past day" goes by when a headline came out, not by when this page first saw it.
    const shown = topic.id === 'tech' ? { ...news, stories: news.stories.filter((st) => st.tech), single: news.single.filter((i) => i.tech) } : news;
    const stories = shown.stories.map((st) => ({ ...st, items: st.items.map((i) => (pick.byPublished ? { ...i, s: i.p } : i)) }));
    render(shown, stories, mark, pick, now, topic);
    $('topic').replaceChildren(...press(topics, topic, (t) => { topic = t; store.setTopic(t.id); }));
    $('since').replaceChildren(...press(choices, pick, (c) => { pick = c; }));
  };
  draw();
  get('health.json').then((h) => health(h, now)).catch(() => { $('health').textContent = "The running record didn't load."; });
}

function render(news, stories, mark, pick, now, topic) {
  const kind = topic.id === 'tech' ? 'tech ' : '';
  const shaped = stories.map((st) => ({ st, ...split(st.items, mark) }))
    .sort((a, b) => (b.fresh.length > 0) - (a.fresh.length > 0));
  const active = shaped.filter((x) => x.fresh.length);
  const fresh = active.flatMap((x) => x.fresh);
  const places = new Set(fresh.flatMap(from)).size;
  const at = Date.parse(mark);
  const since = pick.id === 'look' ? `since ${when(at, now)}`.replace(/since (\d)/, 'since $1').replace('Yesterday', 'yesterday') : pick.id === 'day' ? 'in the past day' : 'in the past three days';
  $('title').textContent = active.length ? `${s(active.length, `${kind}story`, `${kind}stories`)} moved ${since}` : `${kind ? 'No tech story' : 'Nothing'} has moved ${since}`;
  $('sub').textContent = active.length
    ? `${s(fresh.length, 'new headline')} from ${s(places, 'outlet')}. The line shows where you stopped.`.replace('where you stopped', pick.id === 'look' ? 'where you stopped' : 'where that starts')
    : "You're caught up. The stories below are how you left them.";

  lanes(shaped.slice(0, 8), at, now, pick);
  $('stories').replaceChildren(...shaped.map((x) => story(news, x, mark, now, pick)));

  const singles = news.single.map((i) => (pick.byPublished ? { ...i, s: i.p } : i));
  const list = singles.map((i) => {
    const li = el('li', { className: isNew(i, mark) ? 'new' : '' }, out(i), el('small', { textContent: `${from(i).map((o) => news.outlets[o]).join(', ')}. ${when(Date.parse(i.p), now)}` }));
    return li;
  });
  const first = 16;
  list.slice(first).forEach((li) => { li.hidden = true; });
  $('single').replaceChildren(...list);
  $('more').hidden = list.length <= first;
  $('more').onclick = () => { list.forEach((li) => { li.hidden = false; }); $('more').hidden = true; list[first].querySelector('a').focus(); };
}

const from = (i) => [i.o, ...(i.also ?? []).map((a) => a.o)];
const out = (i) => el('a', { href: /^https:\/\//.test(i.u) ? i.u : '#', textContent: i.t, rel: 'noopener' });

function story(news, { st, fresh, seen }, mark, now, pick) {
  const lead = st.items.find((i) => i.id === st.lead) ?? st.items.at(-1);
  const all = [...st.items].sort((a, b) => a.p.localeCompare(b.p));
  const outlets = new Set(st.items.flatMap(from)).size;
  const left = el('div', {}, el('h2', { textContent: lead.t }));
  const meta = el('p', { className: 'meta' });
  if (fresh.length) meta.append(el('strong', { textContent: `${fresh.length} new. ` }));
  const first = `${news.outlets[all[0].o]}`;
  meta.append(outlets === 1 ? `Only ${first} has this so far.` : `${s(outlets, 'outlet')}. ${first} was first here, ${when(Date.parse(all[0].p), now).replace(/^Yesterday/, 'yesterday')}.`);
  if (st.tech) meta.append(el('span', { className: 'tag', textContent: 'Tech' }));
  left.append(meta);
  if (st.moved) {
    left.append(el('p', { className: 'count' }, 'In the headlines: ', el('del', { textContent: st.moved.from.toLocaleString() }), ` now ${st.moved.to.toLocaleString()} ${st.moved.unit}`));
  }
  const near = (st.near ?? []).map((n) => news.stories.find((o) => o.id === n.id)).filter(Boolean);
  if (near.length) {
    const place = st.near[0].place;
    left.append(el('p', { className: 'near' }, `Also about ${place[0].toUpperCase()}${place.slice(1)}`, ...near.map((o) => el('a', { href: `#s-${o.id}`, textContent: (o.items.find((i) => i.id === o.lead) ?? o.items[0]).t }))));
  }

  const row = (i, isFresh) => el('li', { className: isFresh ? 'new' : '' },
    el('time', { dateTime: i.p, textContent: brief(Date.parse(i.p), now) }),
    el('div', {}, out(i), el('small', { textContent: from(i).map((o) => news.outlets[o]).join(', ') + (i.was ? `. Reworded from: ${i.was}` : '') })));
  const list = el('ol', { className: 'time' }, ...fresh.map((i) => row(i, true)));
  if (fresh.length && seen.length) list.append(el('li', { className: 'stop' }, el('span', { textContent: pick.id === 'look' ? 'You stopped here' : 'Before that' })));
  const older = seen.map((i) => row(i, false));
  const keep = fresh.length ? 2 : 3;
  list.append(...older);
  const right = el('div', {}, list);
  if (older.length > keep + 1) {
    older.slice(keep).forEach((li) => { li.hidden = true; li.style.display = 'none'; });
    right.append(el('button', { type: 'button', textContent: `Show ${older.length - keep} earlier`, onclick(e) { older.forEach((li) => { li.hidden = false; li.style.display = ''; }); e.target.remove(); older[keep].querySelector('a').focus(); } }));
  }
  return el('article', { className: 'story', id: `s-${st.id}` }, left, right);
}

function lanes(rows, at, now, pick) {
  const box = $('lanes');
  if (!rows.length) { box.replaceChildren(); return; }
  const times = rows.flatMap((r) => r.st.items.map((i) => Date.parse(i.p)));
  const end = Math.max(...times);
  const from = Math.max(Math.min(...times, at), end - 5 * DAY);
  const pad = (end - from) * 0.03 || 1;
  const x = (t) => ((t - from + pad) / (end - from + 2 * pad)) * 100;
  const list = rows.map(({ st, fresh, seen }, n) => {
    const lead = st.items.find((i) => i.id === st.lead) ?? st.items[0];
    const track = el('span', { className: 'track' }, at > from && Object.assign(el('s'), { style: `left:${x(at)}%` }),
      ...[...seen.map((i) => [i, false]), ...fresh.map((i) => [i, true])].filter(([i]) => Date.parse(i.p) >= from).map(([i, f], k) => {
        const dot = el('i', { className: f ? 'new' : '', title: i.t });
        dot.style.left = `${x(Date.parse(i.p))}%`;
        dot.style.setProperty('--d', `${n * 40 + k * 15}ms`);
        return dot;
      }));
    const a = el('a', { className: 'lane', href: `#s-${st.id}` }, el('b', { textContent: lead.t }), track);
    a.setAttribute('aria-label', `${lead.t}: ${fresh.length} new, ${seen.length} earlier`);
    return a;
  });
  const ticks = [];
  for (let t = midnight(from) + DAY; t < end; t += DAY) if (x(t) < 88 && x(t) > 4) ticks.push(Object.assign(el('span', { textContent: Math.abs(t - end) < 7 * DAY ? short.format(t) : date.format(t) }), { style: `left:${x(t)}%` }));
  box.replaceChildren(...list,
    el('div', { className: 'axis', ariaHidden: 'true' }, el('span'), el('div', {}, ...ticks)),
    el('p', { className: 'key' }, el('span', {}, el('i', { className: 'new' }), 'New headline'), el('span', {}, el('i'), 'Earlier headline'), at > from && el('span', {}, el('s'), pick.id === 'look' ? 'Where you stopped' : 'Where this starts')));
}

function health(h, now) {
  const top = Math.max(1, ...h.runs.map((r) => r.fresh));
  const bars = el('div', { className: 'bars', role: 'img' }, ...h.runs.map((r) => { const i = el('i', { title: `${when(Date.parse(r.at), now)}: ${s(r.fresh, 'new headline')}` }); i.style.height = `${(r.fresh / top) * 100}%`; return i; }));
  bars.setAttribute('aria-label', `New headlines in each of the last ${h.runs.length} updates, at most ${top}`);
  const last = h.runs.at(-1);
  const facts = [['Last update', when(Date.parse(h.updated), now)], ['Outlets read', last ? `${last.read} of ${last.of}` : 'none'], ['Updates in the past day', h.day.runs], ['New headlines in the past day', h.day.fresh.toLocaleString()], ['Headlines reworded in the past day', h.day.reworded.toLocaleString()]];
  $('health').replaceChildren(el('p', { className: 'note', textContent: `New headlines in each of the last ${s(h.runs.length, 'update')}` }), bars, el('dl', {}, ...facts.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: String(v) })])));
  const words = { fine: 'Working', quiet: 'Nothing new this week', trouble: 'Having trouble', 'never read': 'Not read yet' };
  $('outlets').replaceChildren(...h.outlets.map((o) => el('tr', {}, el('td', { textContent: o.name }), el('td', { textContent: words[o.state] ?? o.state }), el('td', {}, el('a', { href: o.source, textContent: o.rule, rel: 'noopener' })), el('td', { textContent: o.rated ?? '' }))));
}

start();
