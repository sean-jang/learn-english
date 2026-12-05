// Same cases as tests/test_learning_rules.py and the old Swift tests.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as rules from '../js/learning-rules.js';

const CORRECTIONS = [{
  correction_id: 'K1', canonical_pattern: 'discuss about',
  category: 'PREPOSITION', corrected_expression: 'discuss it',
  explanation_ko: 'discuss는 타동사',
}];
const EXPRESSIONS = [{
  expression_id: 'E1', expression: 'circle back',
  meaning_ko: '나중에 다시 논의하다', example_en: '',
  business_example_en: "Let's circle back on that next week.",
}];

function occurrence(oid, itemId, obs, extra = {}) {
  return {
    occurrence_id: oid, item_id: itemId, lesson_date: '2026-10-16',
    observation_type: obs, timestamp: '0', original_utterance: '',
    context: '', ...extra,
  };
}

const OCCURRENCES = [
  occurrence('O2', 'E1', 'NEW_EXPRESSION',
    { timestamp: '300', original_utterance: "Let's circle back." }),
  occurrence('O1', 'K1', 'ACTUAL_ERROR', {
    timestamp: '120',
    original_utterance: 'We discussed about the budget.',
    intended_korean: '우리는 예산에 대해 논의했어요.',
    corrected_utterance: 'We discussed the budget.',
  }),
  occurrence('O3', 'K1', 'ACTUAL_ERROR', { lesson_date: '2026-10-14' }),
];

test('lesson notes for one date', () => {
  const notes = rules.lessonNotes('2026-10-16', OCCURRENCES, CORRECTIONS,
    EXPRESSIONS);
  assert.deepEqual(notes.corrections, [{
    occurrence_id: 'O1',
    my_expression: 'We discussed about the budget.',
    intended_korean: '우리는 예산에 대해 논의했어요.',
    expected_english: 'We discussed the budget.',
    explanation_ko: 'discuss는 타동사',
    category: 'PREPOSITION',
  }]);
  assert.deepEqual(notes.new_expressions.map((e) => e.expression),
    ['circle back']);
});

test('bank fills gaps in sentence-level fields', () => {
  const occ = [occurrence('O9', 'K1', 'UNNATURAL')];
  const notes = rules.lessonNotes('2026-10-16', occ, CORRECTIONS, []);
  assert.equal(notes.corrections[0].expected_english, 'discuss it');
});

test('lesson dates newest first', () => {
  assert.deepEqual(rules.lessonDates(OCCURRENCES),
    [['2026-10-16', 1, 1], ['2026-10-14', 1, 0]]);
});

test('hidden occurrences are left out', () => {
  const hidden = OCCURRENCES.map((o) => (o.occurrence_id === 'O1'
    ? { ...o, is_hidden: 'TRUE' } : o));
  assert.deepEqual(rules.lessonDates(hidden),
    [['2026-10-16', 0, 1], ['2026-10-14', 1, 0]]);
});

test('correct climbs the ladder and caps', () => {
  const row = { interval_step: '0', success_count: '0' };
  const dues = [];
  for (let i = 0; i < 6; i += 1) {
    Object.assign(row, rules.applyReview(row, 'CORRECT', '2026-10-16'));
    dues.push(row.next_review_date);
  }
  assert.equal(dues[0], '2026-10-19');
  assert.equal(dues.at(-1), '2026-11-15');
  assert.equal(row.success_count, '6');
});

test('incorrect restarts and skipped waits a day', () => {
  const row = { interval_step: '3' };
  assert.equal(
    rules.applyReview(row, 'INCORRECT', '2026-10-16').interval_step, '0');
  const skipped = rules.applyReview(row, 'SKIPPED', '2026-10-16');
  assert.deepEqual([skipped.interval_step, skipped.next_review_date],
    ['3', '2026-10-17']);
  assert.equal(skipped.familiarity_status, undefined);
  assert.throws(() => rules.applyReview(row, 'MASTERED', '2026-10-16'));
});

test('due reviews by date, priority and type', () => {
  const queue = [
    { item_id: 'K1', item_type: 'CORRECTION',
      next_review_date: '2026-10-16', review_priority: '10' },
    { item_id: 'E1', item_type: 'EXPRESSION',
      next_review_date: '2026-10-16', review_priority: '90' },
    { item_id: 'E2', item_type: 'EXPRESSION',
      next_review_date: '2026-10-20' },
    { item_id: 'E3', item_type: 'EXPRESSION',
      next_review_date: '2026-10-01', review_status: 'RETIRED' },
  ];
  assert.deepEqual(
    rules.dueReviews(queue, '2026-10-16').map((r) => r.item_id),
    ['E1', 'K1']);
  assert.deepEqual(
    rules.dueReviews(queue, '2026-10-16', 'CORRECTION')
      .map((r) => r.item_id),
    ['K1']);
});

test('hiding the last visible occurrence retires the card', () => {
  const queue = [{ item_id: 'E1' }];
  assert.deepEqual(
    rules.hideOccurrence('O2', OCCURRENCES, queue, '2026-10-20'), {
      Occurrence_Log: { O2: { is_hidden: 'TRUE', hidden_at: '2026-10-20' } },
      Review_Queue: { E1: { review_status: 'RETIRED',
        modified_at: '2026-10-20' } },
    });
  const keep = rules.hideOccurrence('O1', OCCURRENCES, [{ item_id: 'K1' }],
    '2026-10-20');
  assert.equal(keep.Review_Queue, undefined);
});

test('last occurrence is the newest visible one', () => {
  assert.equal(rules.lastOccurrence('K1', OCCURRENCES).occurrence_id, 'O1');
});

test('dates are in Asia/Seoul', () => {
  // 2026-10-16 16:30 UTC is 2026-10-17 01:30 in Seoul.
  assert.equal(rules.today(new Date('2026-10-16T16:30:00Z')), '2026-10-17');
  assert.equal(rules.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(rules.addDays('2028-02-28', 1), '2028-02-29');
});
