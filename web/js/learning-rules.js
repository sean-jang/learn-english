// Port of english_learning/learning_rules.py (the parts the app needs).
// Rows are objects keyed by sheet header, every cell a string. Output
// shapes and field names match the Python functions so the two can be
// compared directly (see tests/parity.test.mjs).

export const CORRECTION_OBSERVATIONS = new Set([
  'ACTUAL_ERROR', 'UNNATURAL', 'PROFESSIONAL_IMPROVEMENT',
]);
export const REVIEW_INTERVALS = [1, 3, 7, 14, 30];
export const REVIEW_RESULTS = ['CORRECT', 'PARTIAL', 'INCORRECT', 'SKIPPED'];
export const TIME_ZONE = 'Asia/Seoul';

const cell = (row, key) => (row[key] ?? '');

export function isVisible(occurrence) {
  return cell(occurrence, 'is_hidden').toUpperCase() !== 'TRUE';
}

/** [[lesson_date, corrections, new_expressions]], newest first. */
export function lessonDates(occurrences) {
  const counts = new Map();
  for (const occ of occurrences.filter(isVisible)) {
    const day = cell(occ, 'lesson_date');
    if (!day) continue;
    if (!counts.has(day)) counts.set(day, [0, new Set()]);
    const entry = counts.get(day);
    const kind = cell(occ, 'observation_type');
    if (CORRECTION_OBSERVATIONS.has(kind)) {
      entry[0] += 1;
    } else if (kind === 'NEW_EXPRESSION') {
      entry[1].add(cell(occ, 'item_id'));
    }
  }
  return [...counts.keys()].sort().reverse()
    .map((day) => [day, counts.get(day)[0], counts.get(day)[1].size]);
}

function seconds(row) {
  const value = Number(row.timestamp || 0);
  return Number.isFinite(value) ? value : 0;
}

function firstByKey(rows, key) {
  const map = new Map();
  for (const row of rows) {
    if (!map.has(cell(row, key))) map.set(cell(row, key), row);
  }
  return map;
}

/**
 * The "today's lesson" notes for one date, in the order said.
 * Sentence-level fields win; the Correction_Bank entry fills gaps.
 */
export function lessonNotes(lessonDate, occurrences, corrections,
  expressions) {
  const bank = firstByKey(corrections, 'correction_id');
  const phrases = firstByKey(expressions, 'expression_id');
  // Array.prototype.sort is stable, like Python's sorted().
  const day = occurrences
    .filter((o) => cell(o, 'lesson_date') === lessonDate && isVisible(o))
    .sort((a, b) => seconds(a) - seconds(b));
  const notes = { corrections: [], new_expressions: [] };
  const seen = new Set();
  for (const occ of day) {
    const kind = cell(occ, 'observation_type');
    const itemId = cell(occ, 'item_id');
    if (CORRECTION_OBSERVATIONS.has(kind)) {
      const item = bank.get(itemId) ?? {};
      notes.corrections.push({
        occurrence_id: cell(occ, 'occurrence_id'),
        my_expression: cell(occ, 'original_utterance'),
        intended_korean: cell(occ, 'intended_korean'),
        expected_english: cell(occ, 'corrected_utterance')
          || cell(item, 'corrected_expression'),
        explanation_ko: cell(occ, 'explanation_ko')
          || cell(item, 'explanation_ko'),
        category: cell(item, 'category'),
      });
    } else if (kind === 'NEW_EXPRESSION' && !seen.has(itemId)) {
      seen.add(itemId);
      const item = phrases.get(itemId) ?? {};
      notes.new_expressions.push({
        expression_id: itemId,
        expression: cell(item, 'expression'),
        meaning_ko: cell(item, 'meaning_ko'),
        example_en: cell(item, 'example_en'),
        business_example_en: cell(item, 'business_example_en'),
        context: cell(occ, 'context'),
      });
    }
  }
  return notes;
}

/** Scheduled Review_Queue rows due on or before `today`. */
export function dueReviews(queue, today, itemType = null) {
  return queue
    .filter((r) => (cell(r, 'review_status') || 'SCHEDULED') === 'SCHEDULED'
      && cell(r, 'item_id') !== ''
      && cell(r, 'next_review_date') <= today
      && (itemType === null || cell(r, 'item_type') === itemType))
    .sort((a, b) => {
      const da = cell(a, 'next_review_date');
      const db = cell(b, 'next_review_date');
      if (da !== db) return da < db ? -1 : 1;
      return (parseInt(b.review_priority || '0', 10) || 0)
        - (parseInt(a.review_priority || '0', 10) || 0);
    });
}

const WEAK_RESULTS = new Set(['INCORRECT', 'PARTIAL']);

export function isNewCard(row) {
  return cell(row, 'last_reviewed_at') === ''
    && cell(row, 'last_result') === '';
}

/**
 * The cards to show today, at most `limit` a day (0 = no limit):
 * 1. due cards last answered INCORRECT or PARTIAL,
 * 2. other reviewed cards, most overdue first, then by priority,
 * 3. never-reviewed cards, at most `newLimit` a day.
 * Cards reviewed today (last_reviewed_at === today) and new cards
 * already started today (`newDoneToday`) count toward the caps. The
 * rest stay due and, being older, come first on a later day.
 */
export function todaysReviews(queue, today, limit, newLimit = 5,
  newDoneToday = 0) {
  const due = dueReviews(queue, today);
  const weak = due.filter(
    (r) => !isNewCard(r) && WEAK_RESULTS.has(cell(r, 'last_result')));
  const others = due.filter(
    (r) => !isNewCard(r) && !WEAK_RESULTS.has(cell(r, 'last_result')));
  const fresh = due.filter(isNewCard);
  const newSlots = newLimit > 0
    ? Math.max(0, newLimit - newDoneToday) : fresh.length;
  if (!(limit > 0)) {
    return [...weak, ...others, ...fresh.slice(0, newSlots)];
  }
  const done = queue.filter(
    (r) => cell(r, 'last_reviewed_at') === today).length;
  const slots = Math.max(0, limit - done);
  const reviewed = [...weak, ...others];
  // Keep room for new cards so a backlog never blocks new lessons.
  const newCount = Math.min(fresh.length, newSlots, slots);
  const oldCount = Math.min(reviewed.length, slots - newCount);
  return [...reviewed.slice(0, oldCount), ...fresh.slice(0, newCount)];
}

/**
 * Review_Queue cell updates for one reported result. CORRECT moves one
 * step up, PARTIAL keeps it, INCORRECT restarts, SKIPPED comes back
 * tomorrow. Mastery is never set here.
 */
export function applyReview(row, result, reviewedOn,
  intervals = REVIEW_INTERVALS) {
  if (!REVIEW_RESULTS.includes(result)) {
    throw new Error(`Unknown review result: ${result}`);
  }
  let step = parseInt(row.interval_step || '0', 10) || 0;
  if (result === 'CORRECT') {
    step = Math.min(step + 1, intervals.length - 1);
  } else if (result === 'INCORRECT') {
    step = 0;
  }
  const days = result === 'SKIPPED' ? 1 : intervals[step];
  const success = (parseInt(row.success_count || '0', 10) || 0)
    + (result === 'CORRECT' ? 1 : 0);
  return {
    interval_step: String(step),
    next_review_date: addDays(reviewedOn, days),
    last_result: result,
    last_reviewed_at: reviewedOn,
    success_count: String(success),
    modified_at: reviewedOn,
  };
}

/**
 * Sheet updates for the "wrong correction" button, as
 * {sheet: {key: cells}}. The occurrence is flagged, never deleted.
 */
export function hideOccurrence(occurrenceId, occurrences, reviewQueue,
  today) {
  const target = occurrences.find(
    (o) => cell(o, 'occurrence_id') === occurrenceId);
  if (!target) return {};
  const updates = {
    Occurrence_Log: {
      [occurrenceId]: { is_hidden: 'TRUE', hidden_at: today },
    },
  };
  const itemId = cell(target, 'item_id');
  const remaining = occurrences.filter((o) => cell(o, 'item_id') === itemId
    && cell(o, 'occurrence_id') !== occurrenceId && isVisible(o));
  if (remaining.length === 0
      && reviewQueue.some((r) => cell(r, 'item_id') === itemId)) {
    updates.Review_Queue = {
      [itemId]: { review_status: 'RETIRED', modified_at: today },
    };
  }
  return updates;
}

/** The most recent visible occurrence of an item, for review context. */
export function lastOccurrence(itemId, occurrences) {
  let best = null;
  for (const occ of occurrences) {
    if (cell(occ, 'item_id') !== itemId || !isVisible(occ)) continue;
    if (!best || cell(occ, 'lesson_date') > cell(best, 'lesson_date')) {
      best = occ;
    }
  }
  return best;
}

// --- dates (YYYY-MM-DD strings in Asia/Seoul) ---

export function today(now = new Date()) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

export function addDays(day, days) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const date = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
