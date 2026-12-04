// The built-in planner: a course from the piece's skills and the evidence, without Claude. Pure.
//
//   rulePlan({skills, evidence, piece: {id, measureCount, tempo, fifths, mode}, now?}) → course
//
// skills from ./skills.mjs, evidence from ./evidence.mjs (a skill without evidence counts as unknown).
//   check      the piece's scale (unless proven) + 4 bars of sight-reading in the piece's style
//   skills     one step per gap / unknown skill, in the order scale → arpeggio → read → rhythm → leap →
//              together → accidentals: a scale gap → its five-finger pattern (the scale itself is in the
//              check); arpeggio → the arpeggio; read → 4 bars of sight-reading in that hand's range;
//              rhythm, leap, accidentals → the bars of the piece that have them, in Wait mode;
//              together → the first two bars, hands together, in Wait mode
//   sightread  2 passages in the piece's style (different seeds)
//   piece      the step-by-step plan
// At most 12 skill steps.
// The result always passes ./steps.mjs validateCourse.

import {validateCourse} from './steps.mjs';
import {exerciseTitle} from '../exercises/generate.js';
import {noteName} from '../learn/first-look.mjs';

const ORDER = ['scale', 'arpeggio', 'read', 'rhythm', 'leap', 'together', 'accidental'];
const KEYS = {major: ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'],
  minor: ['A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯', 'G♯', 'D♯', 'A♯']};
const HAND_WORDS = {both: 'hands together', right: 'right hand', left: 'left hand'};

// A stable seed per piece and step.
function seedFor(pieceId, k) {
  let h = 2166136261;
  for (const c of `${pieceId}:${k}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 2147483646) + 1;
}

// A range for generated reading: at least a fifth wide, inside the piano.
function widen(low, high) {
  let lo = low, hi = high;
  while (hi - lo < 7) { if (lo > 21) lo--; if (hi - lo < 7 && hi < 108) hi++; }
  return [Math.max(21, lo), Math.min(108, hi)];
}

const barsText = (a, b) => (a === b ? `Bar ${a + 1}` : `Bars ${a + 1}–${b + 1}`);

/** The built-in course for a piece. */
export function rulePlan({skills = [], evidence = {}, piece = {}, now = Date.now()} = {}) {
  const measureCount = Math.max(1, piece.measureCount | 0 || 1);
  const fifths = Math.max(-7, Math.min(7, piece.fifths | 0));
  const mode = piece.mode === 'minor' ? 'minor' : 'major';
  const keyName = `${KEYS[mode][fifths + 7]} ${mode}`;
  const flats = fifths < 0;
  const state = s => evidence?.[s.id]?.state || 'unknown';
  const why = (s, fallback) => {
    const e = evidence?.[s.id];
    return e?.why && e.state !== 'unknown' ? e.why : fallback;
  };
  const of = kind => skills.filter(s => s.kind === kind);
  const scale = of('scale')[0];
  const reads = of('read');
  const right = reads.find(s => s.params.hand === 'right'), left = reads.find(s => s.params.hand === 'left');
  const pieceHands = scale?.params.hands || (right && left ? 'both' : left ? 'left' : 'right');

  // The piece's style for generated reading: its key, its melody's range, its rhythms.
  const values = new Set([1, 2]);
  for (const s of of('rhythm')) if (Number.isFinite(s.params.q)) values.add(s.params.q);
  if (values.has(1.5) || values.has(0.75)) values.add(0.5);
  if (values.has(0.75)) values.add(0.25);
  const melody = pieceHands === 'left' ? left : right;
  const [low, high] = melody ? widen(melody.params.low, melody.params.high) : pieceHands === 'left' ? [48, 60] : [60, 72];
  const style = k => ({fifths, mode, hands: pieceHands, low, high, values: [...values].sort((a, b) => a - b), bars: 4, seed: seedFor(piece.id, k)});

  const steps = [];
  const MAX_SKILL_STEPS = 12;
  const add = (stage, type, title, whyText, params) => {
    if (stage === 'skills' && steps.filter(x => x.stage === 'skills').length >= MAX_SKILL_STEPS) return;
    steps.push({stage, type, title, why: whyText, params});
  };

  // ───── check ─────
  if (scale && state(scale) !== 'proven')
    add('check', 'exercise', exerciseTitle(scale.params), why(scale, `The piece is in ${keyName}: a quick check of its scale.`), scale.params);
  add('check', 'sightread', `Sight-read 4 bars in ${keyName}`, 'Four new bars in the piece\'s key, range and rhythms, to see how reading goes.', style('check'));

  // ───── skills: gaps and unknowns ─────
  const passage = (s, first, last, hands, what, fallback = `${s.label.replace(/ \(.*\)$/, '')} first come up here. Slowly, in Wait mode.`) => {
    const a = Math.max(0, Math.min(measureCount - 1, first | 0)), b = Math.max(a, Math.min(measureCount - 1, last | 0));
    const h = ['right', 'left', 'both'].includes(hands) ? hands : 'both';
    add('skills', 'passage', what ? `${barsText(a, b)}, ${HAND_WORDS[h]}: ${what}` : `${barsText(a, b)}, ${HAND_WORDS[h]}`, why(s, fallback),
      {first: a, last: b, hands: h, mode: 'wait', tempo: null});
  };
  const todo = skills.filter(s => state(s) !== 'proven').sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  for (const s of todo) {
    const p = s.params || {};
    switch (s.kind) {
      case 'scale': {
        if (state(s) !== 'gap') break; // unknown: the check covers it
        const ff = {type: 'five-finger', key: p.key, quality: p.mode === 'major' ? 'major' : 'minor', hands: p.hands};
        add('skills', 'exercise', exerciseTitle(ff), why(s, `The ${keyName} scale needs work: start with its first five notes.`), ff);
        break;
      }
      case 'arpeggio':
        add('skills', 'exercise', exerciseTitle(p), why(s, `The piece has ${keyName} chords: their notes, one at a time.`), p);
        break;
      case 'read': {
        const [lo, hi] = widen(p.low, p.high);
        add('skills', 'sightread', `Read the ${p.clef} clef, ${noteName(p.low, flats)} to ${noteName(p.high, flats)}`,
          why(s, `The ${HAND_WORDS[p.hand]} reads ${noteName(p.low, flats)}–${noteName(p.high, flats)} in this piece.`),
          {fifths, mode, hands: p.hand, low: lo, high: hi, values: [1, 2], bars: 4, seed: seedFor(piece.id, s.id)});
        break;
      }
      case 'rhythm': passage(s, p.bar, (p.bar | 0) + 1, p.hand, s.label.toLowerCase()); break;
      case 'leap': passage(s, p.bar, p.bar, p.hand, s.label.replace(/ \(.*\)$/, '').toLowerCase()); break;
      case 'together': passage(s, 0, 1, 'both', '', 'Both hands play at once from the start. Slowly, in Wait mode.'); break;
      case 'accidental': passage(s, p.bar, p.bar, p.hand, 'sharps and flats outside the key'); break;
    }
  }

  // ───── sight-reading, then the piece ─────
  add('sightread', 'sightread', `Sight-read: ${keyName}, first try`, 'Done when one is played cleanly (90 %) on the first attempt.', style('sightread-1'));
  add('sightread', 'sightread', `Sight-read: ${keyName}, another one`, 'A different passage in the same style.', style('sightread-2'));
  add('piece', 'plan', 'Learn the piece, a section at a time', 'The step-by-step plan: each hand, then together, then up to tempo.', {});

  const course = {version: 1, pieceId: piece.id ?? null, createdAt: now, updatedAt: now, source: 'rules',
    note: 'Planned without Claude, from what the piece needs and what you have played.', steps};
  const v = validateCourse(course, {measureCount, now});
  if (!v.ok) throw Error('rulePlan made an invalid course: ' + v.errors.join('; '));
  return v.course;
}
