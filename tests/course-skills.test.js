import {describe, expect, test} from 'vitest';

import {pieceSkills} from '../src/course/skills.mjs';
import {exerciseId, parseExerciseId} from '../src/exercises/index.js';
import {swanLake, SWAN_ENTRY} from './course-fixtures.js';

const bars = (n, {key = {fifths: 0, mode: 'major'}, len = 4} = {}) =>
  Array.from({length: n}, (_, i) => ({start: i * len, end: (i + 1) * len, key, meter: {count: len, unit: 4}}));
let uid = 0;
const ev = (n, t, d = 1, hand = 'r') => ({n, t, end: t + d, hand, id: 'e' + uid++});

describe('pieceSkills: the Swan Lake theme', () => {
  const skills = pieceSkills(swanLake(), SWAN_ENTRY);
  const ids = skills.map(s => s.id);
  const byId = id => skills.find(s => s.id === id);

  test('what the piece needs', () => {
    for (const id of ['scale:Bm:both', 'arpeggio:Bm', 'read:treble:G4-F♯5', 'read:bass:F♯2-B3', 'rhythm:dotted-quarter', 'rhythm:eighth', 'together', 'leap:7', 'leap:9'])
      expect(ids, id).toContain(id);
    // Quarters, halves and wholes are not skills; there are no accidentals or rests to come in after.
    for (const id of ['rhythm:quarter', 'rhythm:half', 'rhythm:whole', 'accidental', 'after-rest']) expect(ids, id).not.toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of skills) {
      expect(s.label, s.id).toMatch(/\S/);
      expect(['scale', 'arpeggio', 'read', 'rhythm', 'leap', 'together', 'accidental']).toContain(s.kind);
    }
  });

  test('scale and arpeggio params are generateExercise params', () => {
    const scale = byId('scale:Bm:both');
    expect(scale.params).toEqual({type: 'scale', key: 'B', mode: 'harmonic-minor', hands: 'both', octaves: 1, direction: 'up-down'});
    expect(exerciseId(scale.params)).toBe('ex:scale:B:harmonic-minor:both:1:up-down');
    expect(parseExerciseId(exerciseId(scale.params)).mode).toBe('harmonic-minor');
    const arp = byId('arpeggio:Bm');
    expect(arp.params).toEqual({type: 'arpeggio', key: 'B', quality: 'minor', hands: 'both', octaves: 1});
    expect(exerciseId(arp.params)).toBe('ex:arpeggio:B:minor:both:1');
  });

  test('reading ranges, rhythms and leaps carry where they happen', () => {
    expect(byId('read:treble:G4-F♯5').params).toEqual({clef: 'treble', hand: 'right', low: 67, high: 78});
    expect(byId('read:bass:F♯2-B3').params).toEqual({clef: 'bass', hand: 'left', low: 42, high: 59});
    const dq = byId('rhythm:dotted-quarter');
    expect(dq.params).toMatchObject({value: 'dotted-quarter', q: 1.5, bar: 1, hand: 'right'});
    expect(byId('rhythm:eighth').params).toMatchObject({value: 'eighth', q: 0.5, bar: 0});
    expect(byId('leap:7').params).toMatchObject({interval: 7, hand: 'right', bar: 0});
    expect(byId('leap:9').params).toMatchObject({interval: 9, hand: 'left', bar: 2});
  });
});

describe('pieceSkills: other pieces', () => {
  test('one hand only: scale for that hand, no hands together', () => {
    const m = bars(2);
    const evs = [60, 62, 64, 65, 67, 65, 64, 62].map((n, i) => ev(n, i));
    const s = pieceSkills({measures: m, events: evs}, {});
    const ids = s.map(x => x.id);
    expect(ids).toContain('scale:C:right');
    expect(s.find(x => x.id === 'scale:C:right').params).toMatchObject({key: 'C', mode: 'major', hands: 'right'});
    expect(ids).not.toContain('together');
    expect(ids.filter(id => id.startsWith('arpeggio'))).toEqual([]);
    expect(ids.filter(id => id.startsWith('leap'))).toEqual([]);
  });

  test('broken chords → arpeggio; accidentals; after rests; off-beat; flats spelled as flats', () => {
    const m = bars(4, {key: {fifths: -1, mode: 'major'}});
    const evs = [
      // F major broken chord F A C in the left hand.
      ev(53, 0, 1, 'l'), ev(57, 1, 1, 'l'), ev(60, 2, 1, 'l'),
      // Right hand: off-beat notes after rests, with accidentals (B natural, F♯, C♯).
      ev(71, 0.5, 0.5), ev(66, 1.5, 0.5), ev(61, 2.5, 0.5), ev(70, 4.5, 0.5), ev(69, 8.5, 0.5),
    ];
    const ids = pieceSkills({measures: m, events: evs}, {}).map(x => x.id);
    expect(ids).toContain('arpeggio:F');
    expect(ids).toContain('accidental');
    expect(ids).toContain('after-rest');
    expect(ids).toContain('offbeat');
    expect(ids.find(id => id.startsWith('read:treble'))).toBe('read:treble:D♭4-B4');
  });

  test('empty score → no skills', () => {
    expect(pieceSkills({measures: [], events: []}, {})).toEqual([]);
    expect(pieceSkills(null, {})).toEqual([]);
  });
});
