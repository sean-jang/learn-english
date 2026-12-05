import assert from 'node:assert/strict';
import { test } from 'node:test';

import { columnLetter, toTab, updateRanges } from '../js/sheets.js';

test('column letters', () => {
  assert.deepEqual([0, 25, 26, 27, 701, 702].map(columnLetter),
    ['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
});

test('rows are keyed by header and short rows padded', () => {
  const tab = toTab([['item_id', 'is_hidden'], ['K1'], ['E1', 'TRUE']]);
  assert.deepEqual(tab.rows, [
    { item_id: 'K1', is_hidden: '' }, { item_id: 'E1', is_hidden: 'TRUE' },
  ]);
  assert.deepEqual(toTab(undefined), { headers: [], rows: [] });
});

test('updates find rows by key and type checkboxes', () => {
  const tab = toTab([['occurrence_id', 'is_hidden', 'hidden_at'],
    ['O1', 'FALSE', ''], ['O2', 'FALSE', '']]);
  assert.deepEqual(updateRanges('Occurrence_Log', tab, 'occurrence_id',
    { O2: { is_hidden: 'TRUE', hidden_at: '2026-10-20' } }), [
    { range: "'Occurrence_Log'!B3", values: [[true]] },
    { range: "'Occurrence_Log'!C3", values: [['2026-10-20']] },
  ]);
  assert.throws(() => updateRanges('Occurrence_Log', tab, 'occurrence_id',
    { O9: { is_hidden: 'TRUE' } }), /O9/);
  assert.throws(() => updateRanges('Occurrence_Log', tab, 'occurrence_id',
    { O1: { nope: 'x' } }), /nope/);
});
