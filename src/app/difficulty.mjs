// Easiest → hardest: the order of Pieces (src/app/pieces.js). Pure; tested in tests/difficulty.test.js.
//
//   difficultyRank(entry) → number (lower = easier): grade (0–8) × 100, plus the length as a
//     tie-breaker within a grade (measureCount, capped at 99; 50 when unknown). Without a grade the
//     catalog's difficulty word stands in (beginner 0, easy 1.5, intermediate 3.5, advanced 6);
//     with neither, 9 — after everything graded.
//   sortByDifficulty(entries) → a new array, by rank, then by title (stable).

const BY_WORD = {beginner: 0, easy: 1.5, intermediate: 3.5, advanced: 6};
const UNKNOWN = 9;

export function difficultyRank(entry) {
  const grade = Number.isInteger(entry?.grade) && entry.grade >= 0 ? Math.min(entry.grade, 8)
    : BY_WORD[entry?.difficulty] ?? UNKNOWN;
  const bars = Number.isFinite(entry?.measureCount) && entry.measureCount >= 0 ? Math.min(Math.round(entry.measureCount), 99) : 50;
  return grade * 100 + bars;
}

const titleOf = e => String(e?.title || '');

export function sortByDifficulty(entries) {
  return entries
    .map((entry, i) => ({entry, i, rank: difficultyRank(entry)}))
    .sort((a, b) => a.rank - b.rank || titleOf(a.entry).localeCompare(titleOf(b.entry)) || a.i - b.i)
    .map(x => x.entry);
}
