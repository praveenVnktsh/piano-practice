import {describe, expect, test} from 'vitest';

import {rulePlan} from '../src/course/rules.mjs';
import {validateCourse, stepTarget} from '../src/course/steps.mjs';
import {pieceSkills} from '../src/course/skills.mjs';
import {skillEvidence} from '../src/course/evidence.mjs';
import {emptyProfile} from '../src/course/profile.mjs';
import {parseSightReadingId} from '../src/sightread/index.js';
import {swanLake, SWAN_ENTRY} from './course-fixtures.js';

const skills = pieceSkills(swanLake(), SWAN_ENTRY);
const piece = {id: 'swan-lake-theme', measureCount: 8, tempo: 66, fifths: 2, mode: 'minor'};
const all = state => Object.fromEntries(skills.map(s => [s.id, {state, score: state === 'unknown' ? null : state === 'proven' ? 95 : 50, why: 'test'}]));
const stage = (c, st) => c.steps.filter(s => s.stage === st);

describe('rulePlan', () => {
  test('nothing known: the full course, in order', () => {
    const c = rulePlan({skills, evidence: all('unknown'), piece, now: 99});
    expect(c).toMatchObject({version: 1, pieceId: 'swan-lake-theme', source: 'rules', createdAt: 99, updatedAt: 99});
    expect(c.steps.map(s => s.stage)).toEqual([...c.steps.map(s => s.stage)].sort((a, b) => ['check', 'skills', 'sightread', 'piece'].indexOf(a) - ['check', 'skills', 'sightread', 'piece'].indexOf(b)));
    const check = stage(c, 'check');
    expect(check.map(s => s.type)).toEqual(['exercise', 'sightread']);
    expect(check[0].params).toEqual(skills.find(s => s.kind === 'scale').params);
    expect(check[1].params).toMatchObject({fifths: 2, mode: 'minor', hands: 'both', low: 67, high: 78, bars: 4});
    expect(check[1].params.values).toEqual([0.5, 1, 1.5, 2]);
    // Unknown skills get a step each (the scale is already checked).
    const sk = stage(c, 'skills');
    expect(sk.length).toBeGreaterThanOrEqual(6);
    expect(sk.map(s => s.type)).toContain('exercise'); // arpeggio
    expect(sk.find(s => s.type === 'exercise').params).toMatchObject({type: 'arpeggio', key: 'B', quality: 'minor'});
    const reads = sk.filter(s => s.type === 'sightread');
    expect(reads.map(s => s.params.hands).sort()).toEqual(['left', 'right']);
    expect(reads.find(s => s.params.hands === 'left').params).toMatchObject({low: 42, high: 59});
    const passages = sk.filter(s => s.type === 'passage');
    expect(passages.length).toBeGreaterThanOrEqual(3);
    for (const p of passages) {
      expect(p.params.mode).toBe('wait');
      expect(p.params.first).toBeGreaterThanOrEqual(0);
      expect(p.params.last).toBeLessThan(8);
    }
    const leap9 = passages.find(p => /sixth/.test(p.title));
    expect(leap9.params).toMatchObject({first: 2, last: 2, hands: 'left'});
    const sr = stage(c, 'sightread');
    expect(sr).toHaveLength(2);
    expect(sr[0].params.seed).not.toBe(sr[1].params.seed);
    expect(stage(c, 'piece').map(s => s.type)).toEqual(['plan']);
    for (const s of c.steps) { expect(s.title).toMatch(/\S/); expect(s.why).toMatch(/\S/); }
  });

  test('everything proven: the check keeps only the sight-reading, no skill steps', () => {
    const c = rulePlan({skills, evidence: all('proven'), piece});
    expect(stage(c, 'check').map(s => s.type)).toEqual(['sightread']);
    expect(stage(c, 'skills')).toEqual([]);
    expect(stage(c, 'sightread')).toHaveLength(2);
    expect(stage(c, 'piece')).toHaveLength(1);
  });

  test('gaps: a scale gap gets an easier step; rhythm gaps go to the bars that have them', () => {
    const ev = {...all('proven'), 'scale:Bm:both': {state: 'gap', score: 60, why: ''}, 'rhythm:dotted-quarter': {state: 'gap', score: 50, why: ''}};
    const c = rulePlan({skills, evidence: ev, piece});
    expect(stage(c, 'check')[0].params.type).toBe('scale');
    const sk = stage(c, 'skills');
    expect(sk).toHaveLength(2);
    expect(sk[0].params).toMatchObject({type: 'five-finger', key: 'B', quality: 'minor'});
    expect(sk[1]).toMatchObject({type: 'passage', params: {first: 1, last: 2, hands: 'right', mode: 'wait'}});
  });

  test('the output always validates and every step opens something', () => {
    const profiles = [emptyProfile(), {...emptyProfile(), tags: {'rhythm:eighth': {seen: 30, clean: 10}, 'read:treble:B4': {seen: 40, clean: 39}}}];
    for (const p of profiles) for (const ev of [skillEvidence(p, skills, {events: []}), all('gap'), all('unknown'), all('proven'), {}]) {
      const c = rulePlan({skills, evidence: ev, piece});
      const v = validateCourse(c, {measureCount: 8});
      expect(v.ok, JSON.stringify(v.errors)).toBe(true);
      for (const s of c.steps) {
        const t = stepTarget(s, piece);
        expect(t.id, s.title).toBeTruthy();
        if (s.type === 'sightread') expect(parseSightReadingId(t.id)).not.toBeNull();
      }
    }
  });

  test('a one-hand piece and a piece with no skills still plan', () => {
    const c = rulePlan({skills: [], evidence: {}, piece: {id: 'x', measureCount: 2, tempo: null, fifths: 0, mode: 'major'}});
    expect(validateCourse(c, {measureCount: 2}).ok).toBe(true);
    expect(stage(c, 'sightread')).toHaveLength(2);
    expect(stage(c, 'piece')).toHaveLength(1);
  });
});
