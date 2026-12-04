// @vitest-environment jsdom
// Sight-reading in a piece's style: generateSightReading with constraints, and 'sr:c:' ids.
import {beforeAll, describe, expect, test} from 'vitest';
import {generateSightReading} from '../src/sightread/generate.js';
import {constrainedSightReadingId, normalizeSightReadingConstraints, parseSightReadingId, resolveSightReading, sightReadingTitle, isSightReadingId} from '../src/sightread/index.js';
import {barLength} from '../src/rhythm/patterns.js';
import {midi, pitchClass, parseKey} from '../src/exercises/theory.js';
import {buildScore} from '../src/score-core.mjs';
import {createToolkit} from '../src/verovio.js';

const SWAN = {fifths: 2, mode: 'minor', hands: 'right', low: 71, high: 78, values: [1, 0.5], bars: 4, seed: 7};
const sum = evs => +evs.reduce((a, e) => a + e.dur, 0).toFixed(6);
const played = bars => bars.flat().filter(e => !e.rest);

describe('generateSightReading with constraints', () => {
  test('key, range, note values and bar count are respected', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const g = generateSightReading(null, seed, {...SWAN, seed});
      expect(g.fifths).toBe(2);
      expect(g.mode).toBe('minor');
      expect(pitchClass(parseKey(g.key))).toBe(11); // B
      expect(g.rh).toHaveLength(4);
      expect(g.lh).toHaveLength(4);
      const L = barLength(g.time);
      for (let b = 0; b < 4; b++) { expect(sum(g.rh[b])).toBe(L); expect(sum(g.lh[b])).toBe(L); }
      for (const e of played(g.rh)) {
        expect([1, 0.5], `value ${e.dur} (seed ${seed})`).toContain(e.dur);
        for (const p of e.pitches) { expect(midi(p)).toBeGreaterThanOrEqual(71); expect(midi(p)).toBeLessThanOrEqual(78); }
      }
      expect(played(g.lh), 'right hand only: the left hand rests').toEqual([]);
      expect(pitchClass(played(g.rh).at(-1).pitches[0]), 'ends on the tonic').toBe(11);
    }
  });

  test('other shapes: 8 bars both hands in 3/4 with dotted rhythms; left hand alone in the bass', () => {
    const both = generateSightReading(null, 3, {fifths: -1, mode: 'major', hands: 'both', low: 60, high: 74, values: [1, 2, 1.5, 0.5], bars: 8, seed: 3, time: [3, 4]});
    expect(both.rh).toHaveLength(8);
    expect(both.time).toEqual([3, 4]);
    expect(both.fifths).toBe(-1);
    expect(played(both.lh).length).toBeGreaterThan(0);
    for (const e of played(both.rh)) expect([1, 2, 1.5, 0.5]).toContain(e.dur);
    const left = generateSightReading(null, 5, {fifths: 0, mode: 'major', hands: 'left', low: 43, high: 55, values: [1, 2], bars: 4, seed: 5});
    expect(played(left.rh)).toEqual([]);
    for (const e of played(left.lh)) for (const p of e.pitches) { expect(midi(p)).toBeGreaterThanOrEqual(43); expect(midi(p)).toBeLessThanOrEqual(55); }
    expect(left.musicxml).toContain('<sign>F</sign>');
  });

  test('deterministic per constraints; a narrow range without the tonic still works', () => {
    expect(generateSightReading(null, 7, SWAN).musicxml).toBe(generateSightReading(null, 7, SWAN).musicxml);
    const narrow = generateSightReading(null, 2, {...SWAN, low: 72, high: 76});
    expect(played(narrow.rh).length).toBeGreaterThan(0);
  });
});

describe('sr:c: ids', () => {
  test('round trip and validation', () => {
    const id = constrainedSightReadingId(SWAN);
    expect(id).toMatch(/^sr:c:[A-Za-z0-9_-]+$/);
    expect(isSightReadingId(id)).toBe(true);
    expect(parseSightReadingId(id)).toEqual({constraints: normalizeSightReadingConstraints(SWAN)});
    expect(constrainedSightReadingId({...SWAN, values: [0.5, 1]})).toBe(id); // canonical order
    for (const bad of [{...SWAN, fifths: 9}, {...SWAN, mode: 'dorian'}, {...SWAN, hands: 'feet'}, {...SWAN, low: 80, high: 70}, {...SWAN, values: [0.3]},
      {...SWAN, values: []}, {...SWAN, bars: 40}, {...SWAN, seed: 0}, {...SWAN, time: [5, 4]}, null])
      expect(normalizeSightReadingConstraints(bad), JSON.stringify(bad)).toBeNull();
    expect(normalizeSightReadingConstraints({fifths: 0, mode: 'major', hands: 'both', low: 60, high: 72, values: [1]})).toMatchObject({bars: 4, seed: 1});
    for (const bad of ['sr:c:', 'sr:c:%%%', 'sr:c:' + btoa('{"fifths":99}')]) expect(parseSightReadingId(bad)).toBeNull();
    // Level ids still parse as before.
    expect(parseSightReadingId('sr:grade-3:1234')).toEqual({level: 'grade-3', seed: 1234});
  });

  test('resolves to a playable entry', () => {
    const id = constrainedSightReadingId(SWAN);
    const r = resolveSightReading(id);
    expect(r.entry).toMatchObject({id, mode: 'timed', intent: 'practice', view: 'sheet', kind: 'exercise', section: [0, 3]});
    expect(r.entry.title).toMatch(/B minor/);
    expect(r.source.data).toContain('<fifths>2</fifths>');
    expect(sightReadingTitle(id)).toBe(r.entry.title);
    expect(resolveSightReading('sr:c:bm9wZQ')).toBeNull();
  });
});

describe('constrained pieces through Verovio', () => {
  let tk;
  beforeAll(async () => { tk = await createToolkit(); tk.setOptions({breaks: 'none'}); }, 30_000);
  test('the Swan Lake-style passage loads with 4 bars, notes in range', () => {
    const g = generateSightReading(null, 7, SWAN);
    expect(tk.loadData(g.musicxml)).toBeTruthy();
    const score = buildScore(tk);
    expect(score.measures).toHaveLength(4);
    expect(score.events.length).toBe(played(g.rh).length);
    for (const e of score.events) { expect(e.n).toBeGreaterThanOrEqual(71); expect(e.n).toBeLessThanOrEqual(78); }
  });
});
