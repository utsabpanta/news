// Writes the finished site: static files, and two small data files.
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
const news = view(state, outlets, site, removed);
await writeFile(`${out}/news.json`, JSON.stringify(news));
await writeFile(`${out}/health.json`, JSON.stringify(health(state, outlets)));
console.log(`${news.stories.length} stories, ${news.single.length} single headlines.`);
