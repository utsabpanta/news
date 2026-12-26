import test from 'node:test';
import assert from 'node:assert/strict';
import { counts, moved } from '../src/change.js';

test('reads counts the way headlines write them', () => {
  const cases = {
    'Stampede at Christmas charity event in Nigeria leaves at least 19 dead': { dead: 19 },
    'At least 115 people killed in Congo during days of flooding': { dead: 115 },
    'Russian attack kills 2 as Moscow, Kyiv trade accusations': { dead: 2 },
    'Death toll from suicide bombing at funeral in northwestern Pakistan rises to 27, official says': { dead: 27 },
    '3 killed, 3 injured in Texas after warehouse under construction collapses': { dead: 3, injured: 3 },
    'A lightning strike kills 6 and injures 11 at a soccer tournament': { dead: 6, injured: 11 },
    'Two dead after crash': { dead: 2 },
  };
  for (const [t, want] of Object.entries(cases)) assert.deepEqual(counts(t), want, t);
});

test('leaves other numbers alone', () => {
  for (const t of ['Japan approves a record $82.8 billion defense budget', 'UN fails for the first time since 1961', '70-year-old woman hurt', 'MLB says it lost money in 7 straight seasons', 'Man dies after 3 days in jail', 'Killing of 2022 deal feared']) {
    const c = counts(t);
    assert.ok(!Object.values(c).some((n) => [82, 8, 1961, 70, 7, 3].includes(n)), `${t} ${JSON.stringify(c)}`);
  }
});

test('reports the latest change only when a count moved', () => {
  const at = (t, id) => ({ t, id });
  assert.deepEqual(moved([at('19 dead', 'a'), at('Flood grows', 'b'), at('Death toll rises to 23', 'c')]), { unit: 'dead', from: 19, to: 23, id: 'c' });
  assert.equal(moved([at('19 dead', 'a'), at('19 killed', 'b')]), null);
});

test('two events with their own counts are not one count that changed', () => {
  const at = (t, id) => ({ t, id });
  assert.equal(moved([at('Russian attack kills 2 as Moscow, Kyiv trade accusations', 'a'), at('Russian strikes kill at least 5 in Ukraine', 'b')]), null);
  assert.equal(moved([at('Stampede in Nigeria leaves at least 19 dead', 'a'), at('20 women killed in second Nigeria stampede', 'b')]), null);
  assert.equal(moved([at('Death toll rises to 27', 'a'), at('Bomb kills 10 people', 'b')]), null);
});
