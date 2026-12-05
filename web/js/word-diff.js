// Word-level comparison of what was said against the expected sentence.
// A different but correct sentence also shows as different, which is
// why the final rating is always the user's choice.

export function words(text) {
  return text.toLowerCase()
    .replace(/’/g, "'")
    .split(/[^\p{L}\p{N}']+/u)
    .filter((w) => w !== '');
}

/**
 * Tokens in reading order: 'same' in both, 'missing' only in the
 * expected sentence, 'extra' only in what was said.
 */
export function compare(spoken, expected) {
  const said = words(spoken);
  const want = words(expected);
  const table = Array.from({ length: said.length + 1 },
    () => new Array(want.length + 1).fill(0));
  for (let i = said.length - 1; i >= 0; i -= 1) {
    for (let j = want.length - 1; j >= 0; j -= 1) {
      table[i][j] = said[i] === want[j]
        ? table[i + 1][j + 1] + 1
        : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const tokens = [];
  let i = 0;
  let j = 0;
  while (i < said.length || j < want.length) {
    if (i < said.length && j < want.length && said[i] === want[j]) {
      tokens.push({ word: want[j], kind: 'same' });
      i += 1;
      j += 1;
    } else if (j < want.length
        && (i === said.length || table[i][j + 1] >= table[i + 1][j])) {
      tokens.push({ word: want[j], kind: 'missing' });
      j += 1;
    } else {
      tokens.push({ word: said[i], kind: 'extra' });
      i += 1;
    }
  }
  return tokens;
}

/** Share of expected words said in order, penalised by extra words. */
export function score(tokens) {
  const count = (kind) => tokens.filter((t) => t.kind === kind).length;
  const extra = count('extra');
  const total = tokens.length - extra + Math.floor(extra / 2);
  return total === 0 ? 0 : count('same') / total;
}

/** The rating the app proposes; the user confirms or changes it. */
export function suggestedResult(value) {
  if (value >= 0.9) return 'CORRECT';
  if (value >= 0.6) return 'PARTIAL';
  return 'INCORRECT';
}
