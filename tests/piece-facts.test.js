import {describe, expect, test} from 'vitest';

import {lengthText, pieceFacts} from '../src/app/piece-facts.mjs';

const bars = (n, {len = 4, meter = {count: 4, unit: 4}, key = {fifths: 2, mode: 'minor'}} = {}) =>
  Array.from({length: n}, (_, i) => ({index: i, label: String(i + 1), start: i * len, end: (i + 1) * len, meter, key}));
const ev = (n, t, hand = 'r') => ({n, t, d: 1, hand});
// Eight bars of B minor: the tune in the right hand (B4–F♯5), the bass in the left (B2–F♯3).
const swan = {
  tempo: 66,
  measures: bars(8),
  events: [ev(71, 0), ev(78, 1), ev(74, 2), ev(73, 31), ev(47, 0, 'l'), ev(54, 4, 'l'), ev(47, 28, 'l')],
};

describe('pieceFacts', () => {
  test('key, time, bars, length at tempo, grade, hands and ranges', () => {
    const f = pieceFacts(swan, {grade: 1, tempo: 66});
    expect(f.key).toBe('B minor');
    expect(f.meter).toBe('4/4');
    expect(f.bars).toBe(8);
    expect(f.minutes).toBeCloseTo(32 / 66, 6);
    expect(f.tempo).toBe(66);
    expect(f.grade).toBe('Grade 1');
    expect(f.hands).toBe('Both hands');
    expect(f.ranges).toEqual({r: 'B4–F♯5', l: 'B2–F♯3'});
  });

  test('the catalog’s tempo wins over the score’s; neither → no length', () => {
    expect(pieceFacts(swan, {tempo: 132}).minutes).toBeCloseTo(32 / 132, 6);
    expect(pieceFacts({...swan, tempo: 96}, {}).minutes).toBeCloseTo(32 / 96, 6);
    const none = pieceFacts({...swan, tempo: null}, {});
    expect(none.minutes).toBeNull();
    expect(none.tempo).toBeNull();
  });

  test('one hand only; flats in a flat key; a single note is not a range', () => {
    const f = pieceFacts({measures: bars(2, {key: {fifths: -3, mode: 'major'}}), events: [ev(70, 0), ev(70, 4)], tempo: 60}, {});
    expect(f.key).toBe('E♭ major');
    expect(f.hands).toBe('Right hand only');
    expect(f.ranges).toEqual({r: 'B♭4'});
    expect(pieceFacts({measures: bars(1), events: [ev(48, 0, 'l'), ev(55, 1, 'l')]}, {}).hands).toBe('Left hand only');
  });

  test('grade: Beginner for Grade 0, else the catalog’s difficulty word, else nothing', () => {
    expect(pieceFacts(swan, {grade: 0}).grade).toBe('Beginner');
    expect(pieceFacts(swan, {difficulty: 'intermediate'}).grade).toBe('Intermediate');
    expect(pieceFacts(swan, {}).grade).toBeNull();
    expect(pieceFacts(swan).grade).toBeNull();
  });

  test('a pickup bar counts as a bar; the length runs from the first bar’s start to the last’s end', () => {
    const measures = [{start: 0, end: 1, meter: {count: 3, unit: 4}}, ...bars(4, {len: 3, meter: {count: 3, unit: 4}}).map(m => ({...m, start: m.start + 1, end: m.end + 1}))];
    const f = pieceFacts({measures, events: [ev(60, 0)], tempo: 120}, {});
    expect(f.bars).toBe(5);
    expect(f.meter).toBe('3/4');
    expect(f.minutes).toBeCloseTo(13 / 120, 6);
  });
});

describe('lengthText', () => {
  test('seconds under a minute, rounded to five; minutes above, rounded to the half', () => {
    expect(lengthText(32 / 66)).toBe('about 30 seconds');
    expect(lengthText(0.05)).toBe('about 5 seconds');
    expect(lengthText(1)).toBe('about 1 minute');
    expect(lengthText(2.3)).toBe('about 2½ minutes');
    expect(lengthText(11.9)).toBe('about 12 minutes');
    expect(lengthText(null)).toBe('');
  });
});
