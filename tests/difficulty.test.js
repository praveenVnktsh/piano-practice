// Pieces, easiest → hardest (src/app/difficulty.mjs): grade first, then length, then title.
import {it, expect} from 'vitest';
import {difficultyRank, sortByDifficulty} from '../src/app/difficulty.mjs';

it('grades order first, then length, then title', () => {
  const list = [
    {id: 'c', title: 'C', grade: 3}, {id: 'a', title: 'A', grade: 0}, {id: 'x', title: 'X', difficulty: 'advanced'},
    {id: 'b2', title: 'B2', grade: 1, measureCount: 32}, {id: 'b1', title: 'B1', grade: 1, measureCount: 8}, {id: 'u', title: 'Unknown'},
  ];
  expect(sortByDifficulty(list).map(e => e.id)).toEqual(['a', 'b1', 'b2', 'c', 'x', 'u']);
  expect(difficultyRank({difficulty: 'easy'})).toBeLessThan(difficultyRank({grade: 2}));
});
