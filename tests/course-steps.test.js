import {describe, expect, test} from 'vitest';

import {validateCourse, stepTarget, STAGES, STEP_TYPES, STEP_SCHEMA_DOC} from '../src/course/steps.mjs';
import {exerciseId} from '../src/exercises/index.js';
import {constrainedSightReadingId, parseSightReadingId} from '../src/sightread/index.js';

const SCALE = {type: 'scale', key: 'B', mode: 'harmonic-minor', hands: 'both', octaves: 1, direction: 'up-down'};
const SR = {fifths: 2, mode: 'minor', hands: 'right', low: 71, high: 78, values: [0.5, 1], bars: 4, seed: 7};
const step = (type, params, extra = {}) => ({stage: 'skills', type, title: 'A step', why: 'Because.', params, ...extra});
const course = (steps, extra = {}) => ({version: 1, pieceId: 'swan-lake-theme', createdAt: 1, updatedAt: 2, source: 'claude', note: '', steps, ...extra});
const check = (steps, opts = {measureCount: 8}) => validateCourse(course(steps), opts);

describe('validateCourse', () => {
  test('a good course: ids filled, done false, params cleaned', () => {
    const r = check([
      step('exercise', SCALE, {stage: 'check'}),
      step('sightread', SR, {stage: 'check'}),
      step('passage', {first: 1, last: 2, hands: 'right', mode: 'wait', tempo: null}),
      step('notes', {source: 'RH: c4 d4 e4 |'}),
      step('plan', {}, {stage: 'piece'}),
    ]);
    expect(r.ok, JSON.stringify(r.errors)).toBe(true);
    expect(r.course.steps.map(s => s.id)).toEqual(['s1', 's2', 's3', 's4', 's5']);
    for (const s of r.course.steps) expect(s).toMatchObject({done: false, doneAt: null, result: null});
    expect(r.course).toMatchObject({version: 1, pieceId: 'swan-lake-theme', source: 'claude'});
    expect(r.course.steps[0].params).toEqual(SCALE);
    expect(r.course.steps[1].params).toEqual(SR);
    expect(r.course.steps[2].params).toEqual({first: 1, last: 2, hands: 'right', mode: 'wait', tempo: null});
  });

  test('defaults: missing seed / bars / mode / tempo / why; existing ids and done steps kept', () => {
    const {seed: _seed, bars: _bars, ...noSeed} = SR;
    const r = check([
      step('sightread', noSeed, {id: 'warm'}),
      step('sightread', noSeed),
      step('passage', {first: 0, last: 0, hands: 'both'}, {why: undefined, done: true, doneAt: 5, result: {accuracy: 95}}),
      step('exercise', {type: 'arpeggio', key: 'B', quality: 'minor'}),
    ]);
    expect(r.ok, JSON.stringify(r.errors)).toBe(true);
    const [a, b, c, d] = r.course.steps;
    expect(a.id).toBe('warm');
    expect(b.id).toBe('s2');
    expect(a.params.bars).toBe(4);
    expect(a.params.seed).toBeGreaterThan(0);
    expect(b.params.seed).not.toBe(a.params.seed);
    expect(c.params).toEqual({first: 0, last: 0, hands: 'both', mode: 'wait', tempo: null});
    expect(c).toMatchObject({why: '', done: true, doneAt: 5, result: {accuracy: 95}});
    expect(d.params).toEqual({type: 'arpeggio', key: 'B', quality: 'minor', hands: 'both', octaves: 1});
  });

  const BAD = [
    ['unknown type', [step('dance', {})], /type/],
    ['unknown stage', [step('plan', {}, {stage: 'later'})], /stage/],
    ['missing title', [step('plan', {}, {title: ''})], /title/],
    ['bar past the end', [step('passage', {first: 0, last: 8, hands: 'both'})], /bar/],
    ['negative bar', [step('passage', {first: -1, last: 2, hands: 'both'})], /bar/],
    ['first after last', [step('passage', {first: 3, last: 2, hands: 'both'})], /first/],
    ['bad hands', [step('passage', {first: 0, last: 1, hands: 'feet'})], /hands/],
    ['bad mode', [step('passage', {first: 0, last: 1, hands: 'both', mode: 'listen'})], /mode/],
    ['tempo too slow', [step('passage', {first: 0, last: 1, hands: 'both', tempo: 10})], /tempo/],
    ['tempo too fast', [step('passage', {first: 0, last: 1, hands: 'both', tempo: 300})], /tempo/],
    ['bad exercise', [step('exercise', {type: 'scale', key: 'H'})], /exercise/],
    ['bad sight-reading', [step('sightread', {...SR, hands: 'feet'})], /sight-reading/],
    ['notes too long', [step('notes', {source: 'c4 '.repeat(1500)})], /4000/],
    ['notes empty', [step('notes', {source: ''})], /source/],
    ['notes bad id', [step('notes', {source: 'c4', id: '../x'})], /id/],
    ['too many steps', Array.from({length: 31}, () => step('plan', {})), /30/],
    ['no steps', [], /step/],
    ['duplicate ids', [step('plan', {}, {id: 'a'}), step('plan', {}, {id: 'a'})], /id/],
  ];
  for (const [what, steps, msg] of BAD) test(`rejects: ${what}`, () => {
    const r = check(steps);
    expect(r.ok).toBe(false);
    expect(r.errors.join('\n')).toMatch(msg);
  });

  test('rejects things that are not a course', () => {
    for (const bad of [null, 'text', [], {steps: 'no'}, {version: 2, steps: [step('plan', {})]}, course([step('plan', {})], {source: 'me'})])
      expect(validateCourse(bad, {measureCount: 8}).ok, JSON.stringify(bad)).toBe(false);
  });

  test('fills what Claude may leave out: version, timestamps, source, note', () => {
    const r = validateCourse({steps: [step('plan', {})]}, {measureCount: 8, now: 1234});
    expect(r.ok).toBe(true);
    expect(r.course).toMatchObject({version: 1, createdAt: 1234, updatedAt: 1234, source: 'rules', note: ''});
  });
});

describe('stepTarget', () => {
  const piece = {id: 'swan-lake-theme'};
  const one = s => validateCourse(course([s]), {measureCount: 8}).course.steps[0];
  test('each type opens something playable', () => {
    expect(stepTarget(one(step('exercise', SCALE)), piece)).toEqual({id: exerciseId(SCALE), setup: {}});
    const sr = stepTarget(one(step('sightread', SR)), piece);
    expect(sr).toEqual({id: constrainedSightReadingId(SR), setup: {}});
    expect(parseSightReadingId(sr.id).constraints).toEqual(SR);
    expect(stepTarget(one(step('passage', {first: 1, last: 3, hands: 'left', mode: 'timed', tempo: 50})), piece))
      .toEqual({id: 'swan-lake-theme', setup: {section: [1, 3], hands: 'left', mode: 'timed', tempo: 50}});
    expect(stepTarget(one(step('notes', {source: 'c4', id: 'abc123'})), piece)).toEqual({id: 'cn:abc123', setup: {}});
    expect(stepTarget(one(step('notes', {source: 'c4'})), piece)).toEqual({id: null, setup: {}});
    expect(stepTarget(one(step('plan', {})), piece)).toEqual({id: 'swan-lake-theme', setup: {plan: true}});
    expect(stepTarget(one(step('plan', {})), 'swan-lake-theme').id).toBe('swan-lake-theme');
  });
});

test('the schema doc names every stage and type', () => {
  expect(STAGES).toEqual(['check', 'skills', 'sightread', 'piece']);
  expect(STEP_TYPES).toEqual(['exercise', 'sightread', 'passage', 'notes', 'plan']);
  for (const w of [...STAGES, ...STEP_TYPES]) expect(STEP_SCHEMA_DOC).toContain(`"${w}"`);
  // Every example in the doc is a valid step.
  const examples = [...STEP_SCHEMA_DOC.matchAll(/^Example: (\{.*\})$/gm)].map(m => JSON.parse(m[1]));
  expect(examples).toHaveLength(STEP_TYPES.length);
  const r = validateCourse({steps: examples}, {measureCount: 8});
  expect(r.ok, JSON.stringify(r.errors)).toBe(true);
});
