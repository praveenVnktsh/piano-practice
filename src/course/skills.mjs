// What a piece needs: the skills its score asks for, for the course (docs/superpowers/specs/
// 2026-12-03-piece-first-course-design.md, "Units"). Pure logic, no DOM.
//
//   pieceSkills(score, entry) → [{id, label, kind, params}]
//
// score = {measures: [{start, end, key, meter}], events: [{n, t, end, hand: 'r' | 'l', id}]}, times in
// quarter notes (window.pianoPlayer.score(), or buildScore's shape). Skills, in this order:
//   scale       scale:<key>:<hands>          e.g. scale:Bm:both; params = generateExercise params
//   arpeggio    arpeggio:<key>               when the piece has chords or broken-chord figures
//   read        read:<clef>:<low>-<high>     one per hand: params {clef, hand, low, high} (MIDI)
//   rhythm      rhythm:<value>               note values used ≥ 3 times (not quarters, halves, wholes)
//               offbeat, after-rest          ≥ 3 notes off the beat / coming in after a rest
//   leap        leap:<semitones>             each hand's widest leap, when ≥ 7 semitones
//   together    together                     both hands sounding at ≥ 30 % of the onsets
//   accidental  accidental                   ≥ 3 notes outside the key
// Keys in ids use the exercise spelling (B, Fs, Bb; `m` for minor). Rhythm, leap and accidental
// skills carry `bar` (0-based, the first bar that shows it) and `hand` ('right' | 'left' | 'both'),
// so a course can point at the passage. Tags line up with ./profile.mjs (rhythm names, clefs,
// note names, leaps measured from the previous onset's outer note).

import {keyOf, handRanges, noteName, scalePitchClasses} from '../learn/first-look.mjs';
import {parseKey, keyId} from '../exercises/theory.js';

const EPS = 1e-6;
export const RHYTHM_VALUES = [[0.25, 'sixteenth'], [1 / 3, 'triplet'], [0.5, 'eighth'], [0.75, 'dotted-eighth'], [1, 'quarter'],
  [1.5, 'dotted-quarter'], [2, 'half'], [3, 'dotted-half'], [4, 'whole']];
const PLAIN = new Set(['quarter', 'half', 'whole']);
const RHYTHM_WORDS = {sixteenth: 'Sixteenth notes', triplet: 'Triplets', eighth: 'Eighth notes', 'dotted-eighth': 'Dotted eighth notes',
  'dotted-quarter': 'Dotted quarter notes', 'dotted-half': 'Dotted half notes'};
const LEAP_WORDS = {7: 'a fifth', 8: 'a sixth', 9: 'a sixth', 10: 'a seventh', 11: 'a seventh', 12: 'an octave'};
const HAND_WORDS = {both: 'hands together', right: 'right hand', left: 'left hand'};
const HANDS = {r: 'right', l: 'left'};
const near = (a, b) => Math.abs(a - b) < 1e-3;
const handOf = e => (e.hand === 'l' ? 'l' : 'r');
const MAJOR_TRIAD = [0, 4, 7], MINOR_TRIAD = [0, 3, 7];

/** Is this set of pitch classes exactly a major or minor triad? */
function isTriad(pcs) {
  if (pcs.size !== 3) return false;
  return [...pcs].some(root => [MAJOR_TRIAD, MINOR_TRIAD].some(sh => sh.every(s => pcs.has((root + s) % 12))));
}

// Onsets per hand: [{t, end, notes: [events]}] in time order.
function onsetsByHand(events) {
  const out = {r: [], l: []};
  const at = {r: new Map(), l: new Map()};
  for (const e of events) {
    const h = handOf(e), k = Math.round(e.t / EPS);
    let o = at[h].get(k);
    if (!o) { o = {t: e.t, end: e.end ?? e.t, notes: []}; at[h].set(k, o); out[h].push(o); }
    o.notes.push(e);
    o.end = Math.max(o.end, e.end ?? e.t);
  }
  for (const h of ['r', 'l']) out[h].sort((a, b) => a.t - b.t);
  return out;
}

const handsWord = set => (set.has('r') && set.has('l') ? 'both' : set.has('l') ? 'left' : 'right');

/** The skills a piece asks for. `entry` (the catalog entry) is accepted for future use (tempo, title). */
// eslint-disable-next-line no-unused-vars -- part of the interface
export function pieceSkills(score, entry = {}) {
  const measures = score?.measures || [], events = (score?.events || []).filter(e => Number.isFinite(e?.n) && Number.isFinite(e?.t));
  if (!events.length) return [];
  const barOf = t => { const i = measures.findIndex(m => t >= m.start - EPS && t < m.end - EPS); return i < 0 ? Math.max(0, measures.length - 1) : i; };
  const key = keyOf(measures, events);
  const flats = key.fifths < 0;
  const minor = key.mode === 'minor';
  const tonic = parseKey(key.name.split(' ')[0]);
  const kid = keyId(tonic);
  const onsets = onsetsByHand(events);
  const present = new Set(['r', 'l'].filter(h => onsets[h].length));
  const hands = handsWord(present);
  const skills = [];

  // ───── scale and arpeggio ─────
  skills.push({id: `scale:${kid}${minor ? 'm' : ''}:${hands}`, kind: 'scale', label: `${key.name} scale, ${HAND_WORDS[hands]}`,
    params: {type: 'scale', key: kid, mode: minor ? 'harmonic-minor' : 'major', hands, octaves: 1, direction: 'up-down'}});
  const chordal = ['r', 'l'].some(h => {
    const list = onsets[h];
    for (let i = 0; i < list.length; i++) for (const w of [1, 2, 3]) {
      const win = list.slice(i, i + w);
      if (win.length < w) continue;
      const notes = win.flatMap(o => o.notes);
      if (notes.length >= 3 && isTriad(new Set(notes.map(e => ((e.n % 12) + 12) % 12)))) return true;
    }
    return false;
  });
  if (chordal) skills.push({id: `arpeggio:${kid}${minor ? 'm' : ''}`, kind: 'arpeggio', label: `${key.name} arpeggio`,
    params: {type: 'arpeggio', key: kid, quality: minor ? 'minor' : 'major', hands, octaves: 1}});

  // ───── reading ─────
  const ranges = handRanges(events);
  for (const h of ['r', 'l']) {
    const r = ranges[h];
    if (!r) continue;
    const clef = h === 'l' ? 'bass' : 'treble';
    const lo = noteName(r.low, flats), hi = noteName(r.high, flats);
    skills.push({id: `read:${clef}:${lo}-${hi}`, kind: 'read', label: `Reading the ${clef} clef, ${lo} to ${hi}`,
      params: {clef, hand: HANDS[h], low: r.low, high: r.high}});
  }

  // ───── rhythm ─────
  const rhythm = new Map(); // value name → {q, count, bar, hands}
  const feature = {offbeat: {count: 0, bar: null, hands: new Set()}, 'after-rest': {count: 0, bar: null, hands: new Set()}};
  const mark = (f, o, h) => { f.count++; f.hands.add(h); const b = barOf(o.t); if (f.bar == null || b < f.bar) f.bar = b; };
  for (const h of ['r', 'l']) {
    let lastEnd = -Infinity;
    onsets[h].forEach((o, i) => {
      const dur = (o.notes[0].end ?? o.t) - o.t;
      const v = RHYTHM_VALUES.find(([q]) => near(q, dur));
      if (v && !PLAIN.has(v[1])) {
        const f = rhythm.get(v[1]) ?? {q: v[0], count: 0, bar: null, hands: new Set()};
        rhythm.set(v[1], f);
        mark(f, o, h);
      }
      const m = measures[barOf(o.t)];
      const pos = m ? (((o.t - m.start) % 1) + 1) % 1 : 0;
      if (m && !near(pos, 0) && !near(pos, 1)) mark(feature.offbeat, o, h);
      if (i > 0 && lastEnd < o.t - EPS) mark(feature['after-rest'], o, h);
      lastEnd = Math.max(lastEnd, o.end);
    });
  }
  for (const [, value] of RHYTHM_VALUES) {
    const f = rhythm.get(value);
    if (f && f.count >= 3) skills.push({id: `rhythm:${value}`, kind: 'rhythm', label: RHYTHM_WORDS[value],
      params: {value, q: f.q, bar: f.bar, hand: handsWord(f.hands), count: f.count}});
  }
  const FEATURE_WORDS = {offbeat: 'Notes off the beat', 'after-rest': 'Coming in after a rest'};
  for (const [id, f] of Object.entries(feature))
    if (f.count >= 3) skills.push({id, kind: 'rhythm', label: FEATURE_WORDS[id], params: {bar: f.bar, hand: handsWord(f.hands), count: f.count}});

  // ───── leaps: each hand's widest, from the previous onset's outer note ─────
  const leaps = new Map(); // interval → {bar, hands}
  for (const h of ['r', 'l']) {
    let best = null;
    const list = onsets[h];
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1].notes.map(e => e.n), cur = list[i].notes.map(e => e.n);
      const from = h === 'l' ? Math.min(...prev) : Math.max(...prev), to = h === 'l' ? Math.min(...cur) : Math.max(...cur);
      const size = Math.abs(to - from);
      if (!best || size > best.size) best = {size, bar: barOf(list[i].t)};
    }
    if (best && best.size >= 7) {
      const l = leaps.get(best.size) ?? {bar: best.bar, hands: new Set()};
      l.bar = Math.min(l.bar, best.bar);
      l.hands.add(h);
      leaps.set(best.size, l);
    }
  }
  for (const [interval, l] of [...leaps].sort((a, b) => a[0] - b[0]))
    skills.push({id: `leap:${interval}`, kind: 'leap', label: `Leaps of ${LEAP_WORDS[interval] || 'more than an octave'} (${interval} semitones)`,
      params: {interval, hand: handsWord(l.hands), bar: l.bar}});

  // ───── hands together: both hands sounding at an onset ─────
  if (present.size === 2) {
    const times = [...new Set(events.map(e => Math.round(e.t / EPS)))].map(k => k * EPS);
    const sounding = (h, t) => events.some(e => handOf(e) === h && e.t <= t + EPS && (e.end ?? e.t) > t + EPS);
    const both = times.filter(t => sounding('r', t) && sounding('l', t)).length;
    if (both / times.length >= 0.3) skills.push({id: 'together', kind: 'together', label: 'Hands together', params: {bar: 0, hand: 'both'}});
  }

  // ───── accidentals ─────
  const scale = scalePitchClasses(key.fifths);
  const acc = events.filter(e => !scale.has(((e.n % 12) + 12) % 12));
  if (acc.length >= 3) {
    const per = new Map();
    for (const e of acc) { const b = barOf(e.t); per.set(b, (per.get(b) || 0) + 1); }
    const bar = [...per].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    skills.push({id: 'accidental', kind: 'accidental', label: 'Sharps and flats outside the key',
      params: {bar, hand: handsWord(new Set(acc.map(handOf))), count: acc.length}});
  }
  return skills;
}
