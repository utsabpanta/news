import test from 'node:test';
import assert from 'node:assert/strict';
import { due } from '../src/due.js';

const now = Date.parse('2026-12-27T12:00:00Z');
const ago = (min) => new Date(now - min * 60e3).toISOString();

test('a scheduled run waits until the last update is 45 minutes old', () => {
  assert.equal(due(ago(15), now, 'schedule'), false);
  assert.equal(due(ago(44), now, 'schedule'), false);
  assert.equal(due(ago(45), now, 'schedule'), true);
  assert.equal(due(ago(400), now, 'schedule'), true);
});

test('a run started by hand, or with nothing saved, goes ahead', () => {
  assert.equal(due(ago(1), now, 'workflow_dispatch'), true);
  assert.equal(due(undefined, now, 'schedule'), true);
  assert.equal(due('not a date', now, 'schedule'), true);
  assert.equal(due(new Date(now + 60e3).toISOString(), now, 'schedule'), true);
});
