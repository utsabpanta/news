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

const ago = (t, now) => {
  const m = Math.max(0, Math.round((now - t) / 6e4));
  return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : m < 36 * 60 ? `${s(Math.round(m / 60), 'hour')} ago` : `on ${when(t, now)}`;
};

async function start() {
  let news;
  try { news = await get('news.json'); } catch {
    $('title').textContent = "The news didn't load";
    $('fresh').textContent = 'Check your connection, then reload the page.';
    return;
  }
  const now = Date.now();
  const updated = Date.parse(news.updated);
  document.title = news.name;
  $('name').textContent = news.name;
  $('fresh').textContent = `${now - updated > DAY ? 'Updates have stopped for now. The last one was' : 'Updated'} ${ago(updated, now)}`;

  const look = visit(store.get(), news.updated, now);
  store.set(look);
  const iso = (ms) => new Date(ms).toISOString();
  const choices = [
    look.mark && { id: 'look', label: `my last look, ${brief(Date.parse(look.mark), now)}`, line: 'You stopped here', mark: look.mark },
    { id: 'day', label: 'the past day', line: 'The past day starts here', mark: iso(updated - DAY), byPublished: true },
    { id: 'three', label: 'the past three days', line: 'The past three days start here', mark: iso(updated - 3 * DAY), byPublished: true },
  ].filter(Boolean);
  let pick = choices[0];
  const topics = [{ id: 'all', label: 'All news' }, { id: 'tech', label: 'Tech' }];
  let topic = topics.find((t) => t.id === store.topic()) ?? topics[0];

  const draw = () => {
    // "The past day" goes by when a headline came out, not by when this page first saw it.
    const timed = (i) => (pick.byPublished ? { ...i, s: i.p } : i);
    const tech = topic.id === 'tech';
    render({
      ...news, now, updated, pick, tech, at: Date.parse(pick.mark), all: news.stories,
      stories: news.stories.filter((st) => !tech || st.tech).map((st) => ({ ...st, ...split(st.items.map(timed), pick.mark) })),
      single: news.single.filter((i) => !tech || i.tech).map(timed),
    });
  };
  const buttons = topics.map((t) => el('button', { type: 'button', textContent: t.label, onclick() { topic = t; store.setTopic(t.id); press(); draw(); scrollTo({ top: 0 }); } }));
  const press = () => buttons.forEach((b, n) => b.setAttribute('aria-pressed', String(topics[n] === topic)));
  press();
  $('topic').replaceChildren(...buttons);
  $('since').replaceChildren(...choices.map((c) => el('option', { value: c.id, textContent: c.label })));
  $('since').onchange = (e) => { pick = choices.find((c) => c.id === e.target.value); draw(); };
  $('pick').hidden = false;
  draw();
  get('health.json').then((h) => health(h, now)).catch(() => { $('health').textContent = "The running record didn't load."; });
}

const from = (i) => [i.o, ...(i.also ?? []).map((a) => a.o)];
const link = (i, props) => el('a', { href: /^https:\/\//.test(i.u) ? i.u : '#', textContent: i.t, rel: 'noopener', ...props });
const time = (i, now) => el('time', { dateTime: i.p, textContent: brief(Date.parse(i.p), now) });
const names = (i, news) => from(i).map((o) => news.outlets[o]).join(', ');
const leadOf = (st) => st.items.find((i) => i.id === st.lead) ?? st.items.at(-1);
const byTime = (a, b) => a.p.localeCompare(b.p);

function render(news) {
  const { stories, now, pick, tech } = news;
  const active = stories.filter((st) => st.fresh.length);
  const still = stories.filter((st) => !st.fresh.length);
  // Open on a big story that you were already following, since that's where the line means the most.
  const first = active.find((st) => st.close && st.seen.length > 1) ?? active.find((st) => st.close) ?? active[0];
  const rest = active.filter((st) => st !== first);
  const kind = tech ? 'tech ' : '';

  $('title').textContent = active.length
    ? `${s(active.length, `${kind}story`, `${kind}stories`)} ${active.length === 1 ? 'has' : 'have'} something new`
    : `Nothing new${tech ? ' in tech' : ''} yet`;
  $('lead').replaceChildren(...(first ? lead(first, news) : [el('h2', { textContent: "You're caught up" })]));
  $('thread').replaceChildren(...(first ? thread(first, news) : []));

  $('more').hidden = !rest.length;
  $('key').replaceChildren(el('i', { className: 'new' }), 'is a new headline, ', el('i'), 'is an earlier one, and ', el('s'), pick.id === 'look' ? 'is where you stopped.' : `is ${pick.id === 'day' ? 'a day' : 'three days'} before the last update.`);
  $('stories').replaceChildren(...rest.map((st) => card(st, news)));

  $('same').hidden = !still.length;
  $('same-h').textContent = active.length ? "You're caught up" : 'The stories so far';
  $('same-note').textContent = !active.length ? 'Open one to see how it went.' : `Nothing new in ${still.length === 1 ? 'this story' : `these ${still.length} stories`} ${pick.id === 'look' ? 'since your last look' : `in ${pick.label}`}. Open one to see how it went.`;
  some($('old'), $('old-more'), still.map((st) => row(st, news)), 8, 'stories');

  some($('single'), $('single-more'), news.single.map((i) => el('li', {}, isNew(i, pick.mark) && el('mark', { textContent: 'New' }), link(i), el('small', { textContent: `${names(i, news)}, ${brief(Date.parse(i.p), now)}` }))), 12, 'reports');
}

// Shows the first few, and a button for the rest.
function some(box, button, list, count, what) {
  const hide = list.slice(count);
  hide.forEach((n) => { n.hidden = true; });
  box.replaceChildren(...list);
  button.hidden = !hide.length;
  button.textContent = `Show ${hide.length} more ${what}`;
  button.onclick = () => { hide.forEach((n) => { n.hidden = false; }); button.hidden = true; hide[0].querySelector('a, summary').focus(); };
}

function tags(st, news) {
  const outlets = new Set(st.items.flatMap(from)).size;
  return el('p', { className: 'tags' }, st.fresh.length > 0 && el('mark', { textContent: `${st.fresh.length} new` }), el('span', { textContent: outlets === 1 ? 'One outlet so far' : `${outlets} outlets` }), st.tech && !news.tech && el('span', { textContent: 'Tech' }));
}
const by = (i, news) => el('p', { className: 'by', textContent: `${names(i, news)}, ${brief(Date.parse(i.p), news.now)}` });
const count = (st) => st.moved && el('p', { className: 'count' }, 'In the headlines: ', el('del', { textContent: st.moved.from.toLocaleString() }), ` now ${st.moved.to.toLocaleString()} ${st.moved.unit}`);

function lead(st, news) {
  const top = leadOf(st);
  return [tags(st, news), el('h2', { id: `s-${st.id}` }, link(top)), by(top, news), count(st)].filter(Boolean);
}

// Two earlier headlines, the line, then what's new, left to right. On a phone it runs down the page.
function thread(st, news) {
  const top = leadOf(st);
  const seen = [...st.seen].sort(byTime);
  const fresh = [...st.fresh].sort(byTime);
  const late = fresh.filter((i) => i.id !== top.id).slice(-2);
  const shown = fresh.filter((i) => i.id === top.id || late.includes(i));
  const node = (i, className) => el('li', { className }, time(i, news.now), i.id === top.id ? 'The headline above' : link(i), el('small', { textContent: names(i, news) }));
  const list = el('ol', { className: 'thread' }, ...seen.slice(-2).map((i) => node(i, '')),
    seen.length > 0 && el('li', { className: 'stop' }, el('time', { textContent: brief(news.at, news.now) }), news.pick.line), ...shown.map((i) => node(i, 'new')));
  const left = st.items.length - Math.min(2, seen.length) - shown.length;
  return [st.items.length > 1 && list, (left > 0 || st.near?.length > 0) && every(st, news, `All ${st.items.length} headlines in this story`)].filter(Boolean);
}

// The whole story, newest first.
function every(st, news, label, list = [...st.items].sort(byTime).reverse()) {
  const isFresh = new Set(st.fresh.map((i) => i.id));
  const items = list.map((i) => {
    const t = time(i, news.now);
    if (isFresh.has(i.id)) t.append(el('mark', { textContent: 'New' }));
    return el('li', {}, t, link(i), el('small', { textContent: names(i, news) + (i.was ? `. Reworded from: ${i.was}` : '') }));
  });
  return el('details', {}, el('summary', {}, el('span', { textContent: label })), el('ol', { className: 'all' }, ...items), near(st, news));
}

function near(st, news) {
  const list = (st.near ?? []).map((n) => news.all.find((o) => o.id === n.id)).filter((o) => o && (!news.tech || o.tech));
  if (!list.length) return null;
  const place = st.near[0].place;
  return el('p', { className: 'near' }, `Also about ${place[0].toUpperCase()}${place.slice(1)}`, ...list.map((o) => el('a', { href: `#s-${o.id}`, textContent: leadOf(o).t, onclick: () => open(o.id) })));
}

// A linked story can sit in the hidden part of the list, or be closed.
function open(id) {
  const box = $(`s-${id}`);
  if (!box) return;
  if (box.hidden) $('old-more').onclick();
  if (box.tagName === 'DETAILS') box.open = true;
}

function card(st, news) {
  const top = leadOf(st);
  const also = [...st.fresh].sort(byTime).reverse().filter((i) => i.id !== top.id);
  const past = [...st.seen].filter((i) => i.id !== top.id).sort(byTime).reverse();
  return el('article', { className: 'card', id: `s-${st.id}` }, tags(st, news), el('h3', {}, link(top)), by(top, news), count(st), strip(st, news),
    also.length > 0 && el('ul', { className: 'also' }, ...also.slice(0, 2).map((i) => el('li', {}, el('mark', { textContent: 'New' }), ' ', link(i), el('small', { textContent: `${names(i, news)}, ${brief(Date.parse(i.p), news.now)}` })))),
    (past.length > 0 || also.length > 2) && every(st, news, also.length > 2 ? `All ${st.items.length} headlines` : s(past.length, 'earlier headline'), also.length > 2 ? undefined : past));
}

function row(st, news) {
  const outlets = new Set(st.items.flatMap(from)).size;
  const box = every(st, news, '');
  box.className = 'old';
  box.id = `s-${st.id}`;
  box.querySelector('summary').replaceChildren(el('span', { className: 't', textContent: leadOf(st).t }), el('span', { className: 'last', textContent: `${brief(Date.parse([...st.items].sort(byTime).at(-1).p), news.now)}, ${s(outlets, 'outlet')}` }), strip(st, news));
  return box;
}

// Every strip covers the same days, so stories can be compared.
function strip(st, news) {
  const start = Math.min(news.updated - 6 * DAY, news.at - DAY / 2);
  const x = (t) => `${(1 + 98 * Math.min(1, (t - start) / (news.updated - start))).toFixed(1)}%`;
  const put = (n, t) => { n.style.left = x(t); return n; };
  const dots = [...st.seen.map((i) => [i, '']), ...st.fresh.map((i) => [i, 'new'])].filter(([i]) => Date.parse(i.p) > start);
  return el('span', { className: 'strip', ariaHidden: 'true' }, put(el('s'), news.at), ...dots.map(([i, className]) => put(el('i', { className }), Date.parse(i.p))));
}

function health(h, now) {
  // The gaps show how steady the updates are.
  const end = Date.parse(h.updated);
  const start = Math.max(end - 3 * DAY, Math.min(end - DAY, Date.parse(h.runs[0]?.at)));
  const runs = h.runs.filter((r) => Date.parse(r.at) >= start);
  const line = el('div', { className: 'runs', role: 'img' }, ...runs.map((r) => {
    const i = el('i', { title: `${when(Date.parse(r.at), now)}: ${s(r.fresh, 'new headline')}` });
    i.style.left = `${1 + (98 * (Date.parse(r.at) - start)) / (end - start || 1)}%`;
    return i;
  }));
  line.setAttribute('aria-label', `${s(runs.length, 'update')} since ${when(start, now)}`);
  const last = h.runs.at(-1);
  const facts = [['Last update', when(end, now)], ['Outlets read', last ? `${last.read} of ${last.of}` : 'none'], ['Updates in the past day', h.day.runs], ['New headlines in the past day', h.day.fresh.toLocaleString()], ['Headlines reworded in the past day', h.day.reworded.toLocaleString()]];
  $('health').replaceChildren(el('p', { className: 'note', textContent: 'Each mark is one update. Wide gaps mean GitHub started the job late.' }), line, el('p', {}, el('span', { textContent: brief(start, now) }), el('span', { textContent: brief(end, now) })), el('dl', {}, ...facts.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: String(v) })])));
  const words = { fine: 'Working', quiet: 'Nothing new this week', trouble: 'Having trouble', 'never read': 'Not read yet' };
  $('outlets').replaceChildren(...h.outlets.map((o) => el('tr', {}, el('td', { textContent: o.name }), el('td', { textContent: words[o.state] ?? o.state }), el('td', {}, el('a', { href: o.source, textContent: o.rule, rel: 'noopener' })), el('td', { textContent: o.rated ?? '' }))));
}

start();
