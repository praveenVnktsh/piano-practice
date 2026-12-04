// What the student has shown, per skill a piece needs (./skills.mjs). Pure logic, no DOM.
//
//   skillEvidence(profile, skills, doc) → {[skillId]: {state: 'proven' | 'gap' | 'unknown', score: 0–100 | null, why}}
//
// profile: ./profile.mjs ({tags: {[tag]: {seen, clean}}, …}); doc: the progress document
// (src/progress/model.js; exercise results are `practice:result` events with an 'ex:…' songId).
//   scale, arpeggio  a passed exercise (≥ 90 %) of the same type and key, hands covering the piece's;
//                    ≥ 2 tries all under 80 % is a gap; otherwise the profile (scale: `key:<fifths>`,
//                    arpeggio: `chord:<n>` tags pooled)
//   read             `read:<clef>:<note>` tags within the range, pooled (so weighted by seen)
//   rhythm           `rhythm:<value>`, `offbeat`, `after-rest`
//   leap             `leap:<k>` for k within ±2 semitones of the leap
//   together         `together`;  accidental  `accidental`
// From tags: proven at ≥ 90 % clean over ≥ 12 notes, a gap under 80 % over ≥ 8, else unknown.

import {parseExerciseId} from '../exercises/index.js';
import {normalizeParams} from '../exercises/generate.js';
import {keyFifths, pitchClass} from '../exercises/theory.js';

const NOTE = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
const ALTER = {'♯': 1, '#': 1, '♭': -1, b: -1, '': 0};

/** "F♯5" | "G♭5" → MIDI, or null. */
export function noteMidi(name) {
  const m = /^([A-G])(♯|#|♭|b)?(-?\d)$/.exec(String(name));
  return m ? (+m[3] + 1) * 12 + NOTE[m[1]] + ALTER[m[2] ?? ''] : null;
}

const pct = (clean, seen) => Math.round((100 * clean) / seen);
const pool = (tags, match) => {
  let seen = 0, clean = 0;
  for (const [k, t] of Object.entries(tags)) if (match(k) && t && Number.isFinite(t.seen) && Number.isFinite(t.clean)) { seen += t.seen; clean += Math.min(t.clean, t.seen); }
  return {seen, clean};
};
const fmt = v => (Math.round(v * 10) / 10).toString();

/** State from pooled tag counts. */
function fromTags({seen, clean}, what) {
  if (seen < 0.5) return {state: 'unknown', score: null, why: `Not played yet: ${what}.`};
  const score = pct(clean, seen);
  const notes = `${score} % clean over ${fmt(seen)} recent notes`;
  if (score >= 90 && seen >= 12) return {state: 'proven', score, why: `${what}: ${notes}.`};
  if (score < 80 && seen >= 8) return {state: 'gap', score, why: `${what}: only ${notes}.`};
  return {state: 'unknown', score, why: `${what}: ${notes}, not enough to be sure.`};
}

// Exercise results ('ex:…' practice:result events) that match a scale / arpeggio skill.
function exerciseResults(doc, params) {
  let want;
  try {
    const p = normalizeParams(params);
    want = {type: p.type, pc: pitchClass(p.tonic), minor: p.mode !== 'major', hands: p.hands};
  } catch { return []; }
  const out = [];
  for (const e of doc?.events || []) {
    if (e?.type !== 'practice:result' || typeof e.songId !== 'string' || !Number.isFinite(e.accuracy)) continue;
    const p = parseExerciseId(e.songId);
    if (!p || p.type !== want.type || pitchClass(p.tonic) !== want.pc) continue;
    if ((p.mode !== 'major') !== want.minor) continue;
    if (p.hands !== 'both' && p.hands !== want.hands) continue;
    out.push(e.accuracy);
  }
  return out;
}

function fromExercises(doc, params, what, fallback) {
  const tries = exerciseResults(doc, params);
  const best = tries.length ? Math.round(Math.max(...tries)) : null;
  if (best != null && best >= 90) return {state: 'proven', score: best, why: `You passed the ${what} exercise at ${best} %.`};
  if (tries.length >= 2 && best < 80) return {state: 'gap', score: best, why: `Your best ${what} exercise so far is ${best} % in ${tries.length} tries.`};
  const f = fallback();
  if (f.state === 'unknown' && best != null) return {state: 'unknown', score: best, why: `Your best ${what} exercise so far is ${best} %.`};
  return f;
}

/** Evidence for each skill, keyed by skill id. */
export function skillEvidence(profile, skills, doc) {
  const tags = profile?.tags && typeof profile.tags === 'object' ? profile.tags : {};
  const out = {};
  for (const s of skills || []) {
    const p = s.params || {};
    let ev;
    switch (s.kind) {
      case 'scale': {
        let fifths = null;
        try { const n = normalizeParams(p); fifths = keyFifths(n.tonic, n.mode); } catch { fifths = null; }
        ev = fromExercises(doc, p, s.label.replace(/,.*$/, ''), () => fromTags(fifths == null ? {seen: 0, clean: 0} : pool(tags, k => k === `key:${fifths}`), `Playing in this key`));
        break;
      }
      case 'arpeggio':
        ev = fromExercises(doc, p, s.label, () => fromTags(pool(tags, k => /^chord:\d+$/.test(k)), 'Chords'));
        break;
      case 'read':
        ev = fromTags(pool(tags, k => {
          const [kind, clef, name] = k.split(':');
          if (kind !== 'read' || clef !== p.clef) return false;
          const n = noteMidi(name);
          return n != null && n >= p.low && n <= p.high;
        }), s.label);
        break;
      case 'rhythm':
        ev = fromTags(pool(tags, k => k === (p.value ? `rhythm:${p.value}` : s.id)), s.label);
        break;
      case 'leap':
        ev = fromTags(pool(tags, k => { const m = /^leap:(\d+)$/.exec(k); return !!m && Math.abs(+m[1] - p.interval) <= 2; }), s.label);
        break;
      case 'together':
      case 'accidental':
        ev = fromTags(pool(tags, k => k === s.kind), s.label);
        break;
      default:
        ev = {state: 'unknown', score: null, why: 'Not something the app can measure yet.'};
    }
    out[s.id] = ev;
  }
  return out;
}
