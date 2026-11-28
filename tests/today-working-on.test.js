// Today's "your piece" (choosePiece, src/today/view.js) prefers the student's Working on folder,
// after an active learn plan and before the older "most recently practised" logic.
import {describe, expect, test} from 'vitest';
import {choosePiece} from '../src/today/view.js';
import {normalizeDoc} from '../src/progress/model.js';

const NOW = Date.UTC(2026, 10, 24, 12);
const LIB = [
  {id: 'minuet-in-g', title: 'Minuet in G', difficulty: 'beginner'},
  {id: 'fur-elise', title: 'Für Elise', difficulty: 'intermediate'},
  {id: 'swan-lake-theme', title: 'Swan Lake (theme)', difficulty: 'easy'},
  {id: 'ode-to-joy', title: 'Ode to Joy', difficulty: 'beginner'},
];
const byId = id => LIB.find(e => e.id === id) || null;
const pass = (songId, at, over = {}) => ({type: 'practice:result', songId, title: byId(songId)?.title, section: [0, 3], mode: 'wait', hands: 'both', tempo: 60, accuracy: 70, at, tz: 0, ...over});
const practised = normalizeDoc({events: [pass('fur-elise', NOW - 3600e3)]});
const pick = over => choosePiece({byId, all: LIB, ...over});

describe('Today: your piece', () => {
  test('with Working on empty, behaves as before (the most recent piece still being learnt)', () => {
    expect(pick({doc: practised, working: []})).toMatchObject({entry: {id: 'fur-elise'}});
    expect(pick({doc: practised, working: []}).working).toBeUndefined();
    expect(pick({doc: null, working: []})).toMatchObject({entry: {id: 'minuet-in-g'}, suggestion: true});
  });

  test('prefers the top of Working on over the most recently practised piece', () => {
    const p = pick({doc: practised, working: ['swan-lake-theme', 'fur-elise']});
    expect(p).toMatchObject({entry: {id: 'swan-lake-theme'}, working: true, stat: null});
    // The order is the student's: whatever is on top wins.
    expect(pick({doc: practised, working: ['fur-elise', 'swan-lake-theme']})).toMatchObject({entry: {id: 'fur-elise'}, working: true});
    expect(pick({doc: practised, working: ['fur-elise']}).mastery).toBeTruthy();
  });

  test('skips Working on ids that are not in the library, and exercises', () => {
    expect(pick({doc: practised, working: ['gone-piece', 'ex:scale:C:major:both:2:up-down', 'ode-to-joy']})).toMatchObject({entry: {id: 'ode-to-joy'}, working: true});
    expect(pick({doc: practised, working: ['gone-piece']})).toMatchObject({entry: {id: 'fur-elise'}});
  });

  test('an active learn plan still comes first', () => {
    const doc = normalizeDoc({events: [pass('fur-elise', NOW - 3600e3)]});
    doc.totals.learn = {'minuet-in-g': {active: true, next: {label: 'Right hand, bars 1–4'}, done: [], total: 6, lastAt: NOW - 600e3}};
    const p = pick({doc, working: ['swan-lake-theme']});
    expect(p).toMatchObject({entry: {id: 'minuet-in-g'}});
    expect(p.plan).toBeTruthy();
  });
});
