// Reads cases as JSON on stdin, applies the web app's rules and prints
// the results as JSON. Used by tests/test_web_parity.py to compare the
// JavaScript port with english_learning/learning_rules.py.
import { readFileSync } from 'node:fs';

import * as rules from '../js/learning-rules.js';

const cases = JSON.parse(readFileSync(0, 'utf8'));
const results = cases.map((c) => ({
  lesson_dates: rules.lessonDates(c.occurrences),
  lesson_notes: rules.lessonNotes(c.lesson_date, c.occurrences,
    c.corrections, c.expressions),
  due_reviews: rules.dueReviews(c.review_queue, c.today)
    .map((r) => r.item_id),
  apply_review: c.review_queue.map((r) => rules.applyReview(r, c.result,
    c.today)),
  hide_occurrence: rules.hideOccurrence(c.hide_id, c.occurrences,
    c.review_queue, c.today),
}));
process.stdout.write(JSON.stringify(results));
