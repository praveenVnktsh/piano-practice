import {describe, expect, test} from 'vitest';

import {skillEvidence} from '../src/course/evidence.mjs';
import {pieceSkills} from '../src/course/skills.mjs';
import {emptyProfile} from '../src/course/profile.mjs';
import {swanLake, SWAN_ENTRY} from './course-fixtures.js';

const skills = pieceSkills(swanLake(), SWAN_ENTRY);
const profile = tags => ({...emptyProfile(), updatedAt: 1, tags});
const result = (songId, accuracy, at = Date.UTC(2026, 10, 1)) => ({type: 'practice:result', songId, accuracy, at, tz: 0, mode: 'wait', hands: 'both'});
const doc = events => ({version: 1, events});

describe('skillEvidence', () => {
  test('nothing known → every skill unknown, with a reason', () => {
    const ev = skillEvidence(emptyProfile(), skills, doc([]));
    expect(Object.keys(ev).sort()).toEqual(skills.map(s => s.id).sort());
    for (const s of skills) {
      expect(ev[s.id].state, s.id).toBe('unknown');
      expect(ev[s.id].score).toBeNull();
      expect(ev[s.id].why).toMatch(/\S/);
    }
    // Missing inputs are fine too.
    expect(skillEvidence(null, skills, null)['together'].state).toBe('unknown');
  });

  test('scale: proven by a passed exercise in the same key (any minor form, more octaves, both hands)', () => {
    const passed = skillEvidence(emptyProfile(), skills, doc([
      result('ex:scale:B:harmonic-minor:both:1:up-down', 70),
      result('ex:scale:B:natural-minor:both:2:up-down', 94),
      result('ex:scale:E:harmonic-minor:both:1:up-down', 100),
    ]));
    expect(passed['scale:Bm:both']).toMatchObject({state: 'proven', score: 94});
    expect(passed['scale:Bm:both'].why).toMatch(/94/);
    // One hand alone doesn't prove both hands; a major scale on B isn't B minor.
    const partial = skillEvidence(emptyProfile(), skills, doc([result('ex:scale:B:harmonic-minor:right:1:up-down', 98), result('ex:scale:B:major:both:1:up-down', 98)]));
    expect(partial['scale:Bm:both'].state).toBe('unknown');
  });

  test('scale: a gap after repeated misses, or from playing in the key', () => {
    const missed = skillEvidence(emptyProfile(), skills, doc([result('ex:scale:B:harmonic-minor:both:1:up-down', 60), result('ex:scale:B:harmonic-minor:both:1:up-down', 72)]));
    expect(missed['scale:Bm:both']).toMatchObject({state: 'gap', score: 72});
    const key = skillEvidence(profile({'key:2': {seen: 20, clean: 12}}), skills, doc([]));
    expect(key['scale:Bm:both']).toMatchObject({state: 'gap', score: 60});
  });

  test('reading: notes within the range, weighted by how often they were seen', () => {
    const ev = skillEvidence(profile({
      'read:treble:G4': {seen: 10, clean: 10},
      'read:treble:G♭5': {seen: 4, clean: 4},    // F♯5 spelled as a flat: still in range
      'read:treble:C6': {seen: 100, clean: 0},   // above the piece's range: ignored
      'read:bass:F♯2': {seen: 6, clean: 2},
      'read:bass:B3': {seen: 6, clean: 3},
    }), skills, doc([]));
    expect(ev['read:treble:G4-F♯5']).toMatchObject({state: 'proven', score: 100});
    expect(ev['read:bass:F♯2-B3']).toMatchObject({state: 'gap', score: 42});
  });

  test('rhythm, off-beat, leaps (±2 semitones), together, arpeggio from chords', () => {
    const ev = skillEvidence(profile({
      'rhythm:eighth': {seen: 20, clean: 10},
      'rhythm:dotted-quarter': {seen: 5, clean: 5},
      offbeat: {seen: 30, clean: 29},
      'leap:5': {seen: 6, clean: 6}, 'leap:9': {seen: 6, clean: 6}, 'leap:12': {seen: 50, clean: 0},
      together: {seen: 10, clean: 7},
      'chord:2': {seen: 10, clean: 10}, 'chord:3': {seen: 4, clean: 4},
    }), skills, doc([]));
    expect(ev['rhythm:eighth']).toMatchObject({state: 'gap', score: 50});
    expect(ev['rhythm:dotted-quarter']).toMatchObject({state: 'unknown', score: 100});
    expect(ev.offbeat).toMatchObject({state: 'proven', score: 97});
    expect(ev['leap:7']).toMatchObject({state: 'proven', score: 100});
    expect(ev['together']).toMatchObject({state: 'gap', score: 70});
    expect(ev['arpeggio:Bm']).toMatchObject({state: 'proven', score: 100});
    for (const s of skills) expect(['proven', 'gap', 'unknown']).toContain(ev[s.id].state);
  });

  test('arpeggio: a passed arpeggio exercise wins over chord tags', () => {
    const ev = skillEvidence(profile({'chord:2': {seen: 20, clean: 2}}), skills, doc([result('ex:arpeggio:B:minor:both:2', 91)]));
    expect(ev['arpeggio:Bm']).toMatchObject({state: 'proven', score: 91});
  });
});
