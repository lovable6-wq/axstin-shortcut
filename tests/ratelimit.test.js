import test from 'node:test';
import assert from 'node:assert/strict';
import { rateLimit } from '../src/middleware/rateLimit.js';

test('status polling does not use up the rate limit', () => {
  let passed = 0, blocked = 0;
  const res = { status: () => ({ json: () => blocked++ }) };
  for (let i = 0; i < 100; i++) rateLimit({ method: 'GET', path: '/status/abc', ip: 'a' }, res, () => passed++);
  rateLimit({ method: 'POST', path: '/resolve', ip: 'a' }, res, () => passed++);
  assert.equal(passed, 101);
  assert.equal(blocked, 0);
});
