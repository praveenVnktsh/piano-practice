// Skill profile (src/course/profile.mjs): tags per score note, decayed counters, plain words.
import {describe, expect, it} from 'vitest';
import {emptyProfile, foldSession, noteTags, noticed, normalizeProfile} from '../src/course/profile.mjs';

const DAY = 86400000;
const T0 = Date.UTC(2026, 11, 1);
const ev = (n, t, d = 1, hand = 'r') => ({n, t, end: t + d, hand});
const measures = [{start: 0, end: 4}, {start: 4, end: 8}];

describe('noteTags', () => {
  // r: C4 (ledger) quarter; F♯4 dotted quarter at 1; C5 eighth at 2.5 (off the beat, leap 6);
  //    G5 at 4 after a rest (leap 7); l: C3+G3 chord at 0 with the right hand.
  const score = {measures, events: [ev(60, 0), ev(66, 1, 1.5), ev(72, 2.5, 0.5), ev(79, 4), ev(48, 0, 2, 'l'), ev(55, 0, 2, 'l')]};
  const tags = i => noteTags(score, i, {fifths: 0});

  it('reading, ledger lines, hand and key', () => {
    expect(tags(0)).toEqual(expect.arrayContaining(['read:treble:C4', 'ledger', 'ledger:treble:below', 'hand:r', 'key:0', 'rhythm:quarter', 'together']));
    expect(tags(4)).toEqual(expect.arrayContaining(['read:bass:C3', 'hand:l', 'chord:2', 'together', 'rhythm:half']));
    expect(tags(4)).not.toContain('ledger');
  });
  it('accidentals against the key, flats in flat keys', () => {
    expect(tags(1)).toContain('accidental');
    expect(tags(1)).toContain('read:treble:F♯4');
    expect(noteTags(score, 1, {fifths: 1})).not.toContain('accidental'); // F♯ is in G major
    expect(noteTags({measures, events: [ev(70, 0)]}, 0, {fifths: -1})).toContain('read:treble:B♭4');
  });
  it('rhythm values, off-beats, leaps and rests', () => {
    expect(tags(1)).toContain('rhythm:dotted-quarter');
    expect(tags(1)).toContain('leap:6');
    expect(tags(2)).toEqual(expect.arrayContaining(['rhythm:eighth', 'offbeat', 'leap:6']));
    expect(tags(2)).not.toContain('after-rest');
    expect(tags(3)).toEqual(expect.arrayContaining(['leap:7', 'after-rest']));
    expect(tags(3)).not.toContain('offbeat');
    expect(tags(0).some(t => t.startsWith('leap:'))).toBe(false);
  });
});

describe('foldSession', () => {
  const score = {measures, events: [ev(64, 0), ev(48, 0, 1, 'l')]};

  it('counts seen and clean per tag', () => {
    const p = foldSession(emptyProfile(), [{e: 0, result: 'clean', played: 64, errMs: null}, {e: 1, result: 'missed', played: null, errMs: null}], score, {at: T0});
    expect(p.tags['read:treble:E4']).toEqual({seen: 1, clean: 1});
    expect(p.tags['read:bass:C3']).toEqual({seen: 1, clean: 0});
    expect(p.tags.together).toEqual({seen: 2, clean: 1});
    expect(p.updatedAt).toBe(T0);
  });
  it('decays older sessions with a three-week half-life', () => {
    const once = foldSession(emptyProfile(), [{e: 0, result: 'clean'}], score, {at: T0});
    const twice = foldSession(once, [{e: 0, result: 'wrong', played: 57}], score, {at: T0 + 21 * DAY});
    expect(twice.tags['read:treble:E4']).toEqual({seen: 1.5, clean: 0.5});
    expect(once.tags['read:treble:E4']).toEqual({seen: 1, clean: 1}); // not mutated
  });
  it('counts confusions and the timing bias', () => {
    let p = foldSession(emptyProfile(), [{e: 0, result: 'wrong', played: 57}, {e: 0, result: 'wrong', played: 57}], score, {at: T0});
    expect(p.confusions).toEqual({'E4→A3': 2});
    p = foldSession(p, [{e: 0, result: 'clean', errMs: -40}, {e: 0, result: 'clean', errMs: -20}], score, {at: T0});
    expect(p.timing).toEqual({n: 2, meanMs: -30});
  });
  it('a malformed stored profile starts empty', () => {
    expect(normalizeProfile('junk')).toEqual(emptyProfile());
    expect(normalizeProfile({tags: {a: {seen: 'x'}}, confusions: {b: -1}})).toEqual(emptyProfile());
  });
});

describe('noticed', () => {
  const fixture = {
    version: 1, updatedAt: T0,
    tags: {
      'read:treble:E4': {seen: 30, clean: 29}, 'read:treble:G4': {seen: 20, clean: 19},
      'read:bass:E2': {seen: 18, clean: 11}, 'ledger:bass:below': {seen: 18, clean: 11}, ledger: {seen: 18, clean: 11},
      'rhythm:eighth': {seen: 40, clean: 38}, offbeat: {seen: 3, clean: 0},
    },
    confusions: {'E4→A3': 6, 'G4→B4': 1},
    timing: {n: 12, meanMs: -40},
  };
  it('names strengths and mistakes in plain words', () => {
    const {strengths, mistakes} = noticed(fixture);
    expect(strengths).toEqual(['Reading the treble clef (96 % clean)', 'Eighth notes (95 % clean)']);
    expect(mistakes).toEqual(['Bass clef notes below the staff (61 %)', 'You often play A3 where E4 is written', 'Rushing in Play along (−40 ms)']);
  });
  it('is empty for a new profile and ignores rarely seen tags', () => {
    expect(noticed(emptyProfile())).toEqual({strengths: [], mistakes: []});
    expect(noticed(fixture, {min: 100})).toEqual({strengths: [], mistakes: ['You often play A3 where E4 is written']}); // a confusion counts by itself
  });
});
