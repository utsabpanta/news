// Works out where the reader stopped. Kept apart from the page so it can be tested.
export const AWAY = 30 * 60e3;

/** Call once per page load. `saved` is what this returned last time, or null. */
export function visit(saved, updated, now) {
  const ok = saved && typeof saved.at === 'number' && !Number.isNaN(Date.parse(saved.shown ?? ''));
  if (!ok) return { mark: null, shown: updated, at: now };
  // A reload soon after is the same visit, so the line stays where it was.
  if (now - saved.at < AWAY) return { mark: saved.mark ?? null, shown: later(saved.shown, updated), at: now };
  return { mark: saved.shown, shown: later(saved.shown, updated), at: now };
}
const later = (a, b) => (Date.parse(a) > Date.parse(b) ? a : b);

// A headline can reach this page late. One that came out more than a day before the line isn't news any more.
const LATE = 24 * 3600e3;
export const isNew = (item, mark) => mark !== null && Date.parse(item.s) > Date.parse(mark) && !(Date.parse(item.p) < Date.parse(mark) - LATE);

/** Newest first, split at the line. */
export function split(items, mark) {
  const by = (a, b) => b.p.localeCompare(a.p);
  return { fresh: items.filter((i) => isNew(i, mark)).sort(by), seen: items.filter((i) => !isNew(i, mark)).sort(by) };
}
