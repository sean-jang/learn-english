import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as diff from '../js/word-diff.js';

test('words ignore case, punctuation and curly apostrophes', () => {
  assert.deepEqual(diff.words('Let’s circle back, OK?'),
    ["let's", 'circle', 'back', 'ok']);
});

test('identical sentences score 1 and suggest CORRECT', () => {
  const tokens = diff.compare('We discussed the budget',
    'We discussed the budget.');
  assert.ok(tokens.every((t) => t.kind === 'same'));
  assert.equal(diff.score(tokens), 1);
  assert.equal(diff.suggestedResult(diff.score(tokens)), 'CORRECT');
});

test('missing and extra words are marked in reading order', () => {
  const tokens = diff.compare('We discussed about the budget',
    'We discussed the budget');
  assert.deepEqual(tokens.map((t) => `${t.kind}:${t.word}`), [
    'same:we', 'same:discussed', 'extra:about', 'same:the', 'same:budget',
  ]);
  // 4 same / (4 expected + floor(1 / 2)) = 1.
  assert.equal(diff.score(tokens), 1);
  const missing = diff.compare('We discussed', 'We discussed the budget');
  assert.equal(diff.score(missing), 0.5);
  assert.equal(diff.suggestedResult(0.5), 'INCORRECT');
  assert.equal(diff.suggestedResult(0.75), 'PARTIAL');
});

test('nothing said scores 0', () => {
  assert.equal(diff.score(diff.compare('', '')), 0);
});
