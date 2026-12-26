// Writes the finished site: static files, and two small data files.
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { health, view } from './view.js';

const [data = 'data', out = '_site'] = process.argv.slice(2);
const read = async (p) => JSON.parse(await readFile(p, 'utf8'));
const state = await read(`${data}/state.json`);
const outlets = await read(new URL('../config/outlets.json', import.meta.url));
const site = await read(new URL('../config/site.json', import.meta.url));
const removed = await read(new URL('../config/removed.json', import.meta.url));

await mkdir(out, { recursive: true });
await cp(new URL('../site/', import.meta.url), out, { recursive: true });

// Browsers keep old files for a while. A new address for each version means the page never mixes old and new.
const files = ['style.css', 'app.js', 'look.js'];
const hash = createHash('sha256');
for (const f of files) hash.update(await readFile(`${out}/${f}`));
const v = hash.digest('hex').slice(0, 8);
const stamp = async (f, names) => {
  let text = await readFile(`${out}/${f}`, 'utf8');
  for (const n of names) text = text.replace(new RegExp(`(["'](?:\\./)?${n.replace('.', '\\.')})(?=["'])`, 'g'), `$1?v=${v}`);
  await writeFile(`${out}/${f}`, text);
};
await stamp('index.html', ['style.css', 'app.js']);
await stamp('app.js', ['look.js']);

const news = view(state, outlets, site, removed);
await writeFile(`${out}/news.json`, JSON.stringify(news));
await writeFile(`${out}/health.json`, JSON.stringify(health(state, outlets)));
console.log(`${news.stories.length} stories, ${news.single.length} single headlines.`);
