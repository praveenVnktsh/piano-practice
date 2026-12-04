// Skill profile: what the student's playing shows, learned from every session (Listen included).
// Pure logic, no DOM; stored by ./profile-store.js.
//
//   noteTags(score, i, {fifths}) → ['read:treble:F♯5', 'ledger', 'rhythm:eighth', …] for event i
//   emptyProfile()               → {version: 1, updatedAt: 0, tags: {}, confusions: {}, timing: {n, meanMs}}
//   foldSession(profile, outcomes, score, {at, fifths, halfLifeDays = 21}) → a new profile
//   noticed(profile, {min = 8})  → {strengths: [string], mistakes: [string]} in plain words
//
// Every counter decays with a half-life of three weeks, so recent playing counts most. `tags`
// hold {seen, clean} per tag; `confusions` count "<written>→<played>" note names; `timing` is a
// running mean of the Play along timing error (ms, + = late).
//
// Score: buildScore's measures ({start, end}) and events ({n, t, end, hand: 'r' | 'l'}), times in
// quarter notes; outcomes from ./recorder.mjs.

import {noteName, scalePitchClasses} from '../learn/first-look.mjs';

const EPS = 1e-6;
const DAY = 86400000;
const RHYTHMS = [[0.25, 'sixteenth'], [1 / 3, 'triplet'], [0.5, 'eighth'], [0.75, 'dotted-eighth'], [1, 'quarter'],
  [1.5, 'dotted-quarter'], [2, 'half'], [3, 'dotted-half'], [4, 'whole']];
// Staff ranges (MIDI): treble E4–F5, bass G2–A3; the step just beyond the lines (D4/G5, F2/B3)
// needs no ledger line, so ledger notes are below / above these.
const LEDGER = {treble: [62, 80], bass: [41, 59]};

export const emptyProfile = () => ({version: 1, updatedAt: 0, tags: {}, confusions: {}, timing: {n: 0, meanMs: 0}});

const clefOf = e => (e.hand === 'l' ? 'bass' : 'treble');
const near = (a, b) => Math.abs(a - b) < 1e-3;

// Per-score lookups (onsets per hand, measure starts), built once per score object.
const cache = new WeakMap();
function indexOf(score) {
  let ix = cache.get(score);
  if (ix) return ix;
  const byHand = {r: new Map(), l: new Map()}; // t → [events]
  for (const e of score.events) {
    const h = e.hand === 'l' ? 'l' : 'r';
    const m = byHand[h];
    const key = Math.round(e.t / EPS);
    if (!m.has(key)) m.set(key, []);
    m.get(key).push(e);
  }
  const onsets = {};
  for (const h of ['r', 'l']) onsets[h] = [...byHand[h].entries()].sort((a, b) => a[0] - b[0]).map(([, evs]) => evs);
  ix = {byHand, onsets};
  cache.set(score, ix);
  return ix;
}

/** Tags for score event i. */
export function noteTags(score, i, {fifths = 0} = {}) {
  const e = score?.events?.[i];
  if (!e) return [];
  const {byHand, onsets} = indexOf(score);
  const h = e.hand === 'l' ? 'l' : 'r', other = h === 'l' ? 'r' : 'l';
  const clef = clefOf(e);
  const tags = [`read:${clef}:${noteName(e.n, fifths < 0)}`, `hand:${h}`, `key:${fifths}`];
  const [lo, hi] = LEDGER[clef];
  const ledger = e.n < lo ? 'below' : e.n > hi ? 'above' : null;
  if (ledger) tags.push('ledger', `ledger:${clef}:${ledger}`);
  if (!scalePitchClasses(fifths).has(((e.n % 12) + 12) % 12)) tags.push('accidental');
  const dur = (e.end ?? e.t) - e.t;
  const value = RHYTHMS.find(([q]) => near(q, dur));
  if (value) tags.push(`rhythm:${value[1]}`);
  const m = score.measures?.find(m => e.t >= m.start - EPS && e.t < m.end - EPS);
  if (m && !near(((e.t - m.start) % 1 + 1) % 1, 0) && !near(((e.t - m.start) % 1 + 1) % 1, 1)) tags.push('offbeat');
  const key = Math.round(e.t / EPS);
  const same = byHand[h].get(key) || [e];
  if (same.length >= 2) tags.push(`chord:${same.length}`);
  if (byHand[other].has(key)) tags.push('together');
  // The previous onset in this hand: leaps (from the line's outer note) and rests.
  const list = onsets[h];
  let lo2 = 0, hi2 = list.length - 1, at = -1;
  while (lo2 <= hi2) { const mid = (lo2 + hi2) >> 1; if (list[mid][0].t < e.t - EPS) { at = mid; lo2 = mid + 1; } else hi2 = mid - 1; }
  if (at >= 0) {
    const prev = list[at];
    const line = h === 'l' ? Math.min(...prev.map(x => x.n)) : Math.max(...prev.map(x => x.n));
    const leap = Math.abs(e.n - line);
    if (leap >= 5) tags.push(`leap:${leap}`);
    let lastEnd = -Infinity;
    for (let k = 0; k <= at; k++) for (const x of list[k]) lastEnd = Math.max(lastEnd, x.end ?? x.t);
    if (lastEnd < e.t - EPS) tags.push('after-rest');
  }
  return tags;
}

const round = v => Math.round(v * 1000) / 1000;

/** Folds one session's outcomes into a copy of the profile. */
export function foldSession(profile, outcomes, score, {at = Date.now(), fifths = 0, halfLifeDays = 21} = {}) {
  const p = normalizeProfile(profile);
  const f = p.updatedAt && at > p.updatedAt ? 0.5 ** ((at - p.updatedAt) / DAY / halfLifeDays) : 1;
  if (f !== 1) {
    for (const t of Object.values(p.tags)) { t.seen *= f; t.clean *= f; }
    for (const k of Object.keys(p.confusions)) p.confusions[k] *= f;
    p.timing.n *= f;
  }
  for (const o of Array.isArray(outcomes) ? outcomes : []) {
    const e = score?.events?.[o?.e];
    if (!e) continue;
    for (const tag of noteTags(score, o.e, {fifths})) {
      const c = p.tags[tag] ??= {seen: 0, clean: 0};
      c.seen += 1;
      if (o.result === 'clean') c.clean += 1;
    }
    if (o.result === 'wrong' && Number.isFinite(o.played) && o.played !== e.n) {
      const k = `${noteName(e.n, fifths < 0)}→${noteName(o.played, fifths < 0)}`;
      p.confusions[k] = (p.confusions[k] || 0) + 1;
    }
    if (o.result === 'clean' && Number.isFinite(o.errMs)) {
      p.timing.n += 1;
      p.timing.meanMs += (o.errMs - p.timing.meanMs) / p.timing.n;
    }
  }
  for (const [k, t] of Object.entries(p.tags)) {
    if (t.seen < 0.01) delete p.tags[k];
    else { t.seen = round(t.seen); t.clean = round(Math.min(t.clean, t.seen)); }
  }
  for (const [k, v] of Object.entries(p.confusions)) { if (v < 0.01) delete p.confusions[k]; else p.confusions[k] = round(v); }
  p.timing = {n: round(p.timing.n), meanMs: round(p.timing.meanMs)};
  p.updatedAt = Math.max(p.updatedAt || 0, at);
  return p;
}

/** A clean copy of a stored profile (anything malformed becomes empty). */
export function normalizeProfile(profile) {
  const p = emptyProfile();
  if (!profile || typeof profile !== 'object') return p;
  if (Number.isFinite(profile.updatedAt)) p.updatedAt = profile.updatedAt;
  for (const [k, t] of Object.entries(profile.tags || {}))
    if (t && Number.isFinite(t.seen) && Number.isFinite(t.clean) && t.seen > 0) p.tags[k] = {seen: t.seen, clean: Math.max(0, Math.min(t.clean, t.seen))};
  for (const [k, v] of Object.entries(profile.confusions || {})) if (Number.isFinite(v) && v > 0) p.confusions[k] = v;
  if (Number.isFinite(profile.timing?.n) && Number.isFinite(profile.timing?.meanMs)) p.timing = {n: profile.timing.n, meanMs: profile.timing.meanMs};
  return p;
}

// ───────── In plain words ─────────
const RHYTHM_WORDS = {sixteenth: 'Sixteenth notes', triplet: 'Triplets', eighth: 'Eighth notes', 'dotted-eighth': 'Dotted eighth notes',
  quarter: 'Quarter notes', 'dotted-quarter': 'Dotted quarter notes', half: 'Half notes', 'dotted-half': 'Dotted half notes', whole: 'Whole notes'};
const CHORDS = {2: 'Two-note chords', 3: 'Three-note chords'};
const clefWord = c => (c === 'bass' ? 'bass' : 'treble');

function label(tag) {
  const [kind, a, b] = tag.split(':');
  switch (kind) {
    case 'clef': return `Reading the ${clefWord(a)} clef`;
    case 'read': return `${b} in the ${clefWord(a)} clef`;
    case 'ledger': return a ? `${clefWord(a) === 'bass' ? 'Bass' : 'Treble'} clef notes ${b} the staff` : 'Notes on ledger lines';
    case 'accidental': return 'Sharps and flats outside the key';
    case 'leaps': return 'Leaps of a fifth or more';
    case 'rhythm': return RHYTHM_WORDS[a] || null;
    case 'offbeat': return 'Notes off the beat';
    case 'after-rest': return 'Coming in after a rest';
    case 'chord': return CHORDS[a] || 'Chords of four notes or more';
    case 'together': return 'Hands together';
    case 'hand': return a === 'l' ? 'The left hand' : 'The right hand';
    case 'key': {
      const f = +a;
      return f === 0 ? 'Pieces with no sharps or flats' : `Pieces with ${Math.abs(f)} ${f > 0 ? 'sharp' : 'flat'}${Math.abs(f) > 1 ? 's' : ''}`;
    }
    default: return null;
  }
}

/** Strengths and recurring mistakes, at most three each, from tags seen at least `min` times. */
export function noticed(profile, {min = 8} = {}) {
  const p = normalizeProfile(profile);
  // Broad groups: each clef's reading, leaps of a fifth or more, chords of 4+.
  const sums = {};
  const add = (k, t) => { const s = sums[k] ??= {seen: 0, clean: 0}; s.seen += t.seen; s.clean += t.clean; };
  for (const [k, t] of Object.entries(p.tags)) {
    const [kind, a, b] = k.split(':');
    if (kind === 'read') add(`clef:${a}`, t);
    else if (kind === 'leap') { if (+a >= 7) add('leaps', t); }
    else if (kind === 'chord' && +a >= 4) add('chord:4', t);
    else add(k, t);
    if (kind === 'read' && b) add(k, t);
  }
  const rows = Object.entries(sums).filter(([k, t]) => t.seen >= min && label(k)).map(([k, t]) => ({k, pct: Math.round(100 * t.clean / t.seen), seen: t.seen}));
  const broad = r => !r.k.startsWith('read:');
  const strengths = rows.filter(r => broad(r) && r.pct >= 90).sort((a, b) => b.pct - a.pct || b.seen - a.seen).slice(0, 3)
    .map(r => `${label(r.k)} (${r.pct} % clean)`);
  // Among equally weak tags the most specific says the most ("bass clef below the staff" over "bass clef").
  const specific = k => (/^ledger:/.test(k) ? 3 : /^read:/.test(k) ? 2 : /^(clef|ledger|hand|key)\b/.test(k) ? 0 : 1);
  const weak = rows.filter(r => r.pct < 80).sort((a, b) => a.pct - b.pct || specific(b.k) - specific(a.k) || b.seen - a.seen).map(r => `${label(r.k)} (${r.pct} %)`);
  const extra = [];
  const [conf, count] = Object.entries(p.confusions).sort((a, b) => b[1] - a[1])[0] || [];
  if (conf && count >= 3) { const [want, got] = conf.split('→'); extra.push(`You often play ${got} where ${want} is written`); }
  if (p.timing.n >= min && Math.abs(p.timing.meanMs) >= 30) {
    const ms = Math.round(p.timing.meanMs);
    extra.push(ms < 0 ? `Rushing in Play along (−${-ms} ms)` : `Dragging in Play along (+${ms} ms)`);
  }
  const mistakes = [...weak.slice(0, 1), ...extra, ...weak.slice(1)].slice(0, 3);
  return {strengths, mistakes};
}
