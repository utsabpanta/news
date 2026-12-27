// Says whether it's time to read the feeds again. The schedule asks four times an hour, and outlets are read about once.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const WAIT = 45 * 60e3;

/** A run that a person starts always goes ahead. So does one with no readable last update. */
export function due(updated, now, event) {
  const age = now - Date.parse(updated);
  return event !== 'schedule' || !(age >= 0 && age < WAIT);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const state = await readFile(`${process.argv[2]}/state.json`, 'utf8').then(JSON.parse).catch(() => ({}));
  console.log(due(state.updated, Date.now(), process.argv[3]));
}
