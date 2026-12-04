// Recorder (src/course/recorder.mjs): a practice:notes session → per-note outcomes.
import {describe, expect, it} from 'vitest';
import {outcomes} from '../src/course/recorder.mjs';

const measures = [{start: 0, end: 4}, {start: 4, end: 8}];
const ev = (n, t, hand = 'r', d = 1) => ({n, t, end: t + d, hand});
const listen = (played, extra = {}) => ({songId: 's', at: 0, mode: 'listen', tempo: 60, hands: 'both', section: [0, 1], played, groups: [], ...extra});

describe('outcomes: Listen', () => {
  it('same pitch in the window is clean, another pitch nearby is wrong, nothing is missed', () => {
    const score = {measures, events: [ev(60, 0), ev(62, 1), ev(64, 2)]};
    const out = outcomes(listen([{t: 0.1, n: 60}, {t: 1.05, n: 65}]), score);
    expect(out).toEqual([
      {e: 0, result: 'clean', played: 60, errMs: null},
      {e: 1, result: 'wrong', played: 65, errMs: null},
      {e: 2, result: 'missed', played: null, errMs: null},
    ]);
  });
  it('a bar where nothing was played yields no outcomes (just listening)', () => {
    const score = {measures, events: [ev(60, 0), ev(62, 4), ev(64, 5)]};
    const out = outcomes(listen([{t: 4.02, n: 62}]), score);
    expect(out.map(o => [o.e, o.result])).toEqual([[1, 'clean'], [2, 'missed']]);
  });
  it('a played note is used once', () => {
    const score = {measures, events: [ev(60, 0, 'r', 0.2), ev(60, 0.2, 'r', 0.2)]};
    const out = outcomes(listen([{t: 0.05, n: 60}]), score);
    expect(out.map(o => o.result)).toEqual(['clean', 'missed']);
  });
  it('a note far away in pitch is not a wrong try for that note', () => {
    const score = {measures, events: [ev(60, 0), ev(84, 0.5)]};
    const out = outcomes(listen([{t: 0, n: 60}, {t: 0.45, n: 50}]), score);
    expect(out.map(o => o.result)).toEqual(['clean', 'missed']);
  });
  it('the window scales with the tempo, and events outside the section are ignored', () => {
    const score = {measures, events: [ev(60, 0), ev(62, 4)]};
    expect(outcomes(listen([{t: 0.4, n: 60}], {tempo: 120, section: [0, 0]}), score)).toEqual([{e: 0, result: 'clean', played: 60, errMs: null}]);
    expect(outcomes(listen([{t: 0.4, n: 60}], {tempo: 60, section: [0, 0]}), score)[0].result).toBe('missed');
  });
  it('a looped Listen session is matched pass by pass', () => {
    const score = {measures, events: [ev(60, 0), ev(62, 1)]};
    const out = outcomes(listen([{t: 0, n: 60}, {t: 1, n: 62}, {t: 0, n: 60}, {t: 1, n: 63}], {section: [0, 0]}), score);
    expect(out.map(o => o.result)).toEqual(['clean', 'clean', 'clean', 'wrong']);
  });
});

describe('outcomes: Wait and Play along', () => {
  it('maps groups to their events: ok → clean, a wrong try → wrong, nothing → missed', () => {
    const score = {measures, events: [ev(60, 0), ev(48, 0, 'l'), ev(62, 1), ev(64, 2)]};
    const detail = {songId: 's', at: 0, mode: 'wait', tempo: 60, hands: 'right', section: [0, 1], played: [{t: 0, n: 60}],
      groups: [
        {t: 0, notes: [60], hand: 'r', ok: true, wrong: [], errMs: null},
        {t: 1, notes: [62], hand: 'r', ok: false, wrong: [65, 66], errMs: null},
        {t: 2, notes: [64], hand: 'r', ok: false, wrong: [], errMs: null},
      ]};
    expect(outcomes(detail, score)).toEqual([
      {e: 0, result: 'clean', played: 60, errMs: null},
      {e: 2, result: 'wrong', played: 65, errMs: null},
      {e: 3, result: 'missed', played: null, errMs: null},
    ]);
  });
  it('Play along carries the timing error', () => {
    const score = {measures, events: [ev(60, 0), ev(64, 0)]};
    const detail = {mode: 'timed', tempo: 60, section: [0, 0], played: [{t: 0, n: 60}],
      groups: [{t: 0, notes: [60], hand: 'r', ok: true, wrong: [], errMs: -40}, {t: 0, notes: [64], hand: 'r', ok: false, wrong: [], errMs: null}]};
    expect(outcomes(detail, score)).toEqual([{e: 0, result: 'clean', played: 60, errMs: -40}, {e: 1, result: 'missed', played: null, errMs: null}]);
  });
  it('tolerates junk', () => {
    expect(outcomes(null, null)).toEqual([]);
    expect(outcomes({mode: 'listen', played: []}, {measures, events: [ev(60, 0)]})).toEqual([]);
  });
});
