// The course: its JSON shape, the step types the app can play, validation, and where a step opens.
// Pure logic, no DOM. Courses come from Claude (course/claude.js, on the Mac) or ./rules.mjs.
//
//   validateCourse(json, {measureCount, now?}) → {ok: true, course} | {ok: false, errors: [string]}
//   stepTarget(step, piece)                    → {id, setup}: the playable id and what to set after loading
//   STEP_SCHEMA_DOC                            → the shape in plain words, one example per type (for the brief)
//
// course = {version: 1, pieceId, createdAt, updatedAt, source: 'claude' | 'rules', note, steps: [step]}
// step   = {id, stage, type, title, why, params, done, doneAt, result, attempts?}
//   attempts: [{accuracy, at}] results that didn't finish the step (kept, at most 10; src/course/store.js)
//   stage: 'check' | 'skills' | 'sightread' | 'piece'
//   type:  'exercise'  params = generateExercise params (src/exercises/generate.js) → exerciseId(params)
//          'sightread' params = {fifths, mode, hands, low, high, values, bars, seed, time?} → 'sr:c:…'
//          'passage'   params = {first, last, hands, mode: 'wait' | 'timed', tempo | null} → bars of the piece
//          'notes'     params = {source (.notes text, ≤ 4000 chars), id?} → 'cn:<id>' (id from the Mac's server)
//          'plan'      params = {} → the piece with its step-by-step plan started

import {exerciseId} from '../exercises/index.js';
import {normalizeParams} from '../exercises/generate.js';
import {keyId} from '../exercises/theory.js';
import {constrainedSightReadingId, normalizeSightReadingConstraints} from '../sightread/index.js';

export const STAGES = ['check', 'skills', 'sightread', 'piece'];
export const STEP_TYPES = ['exercise', 'sightread', 'passage', 'notes', 'plan'];
export const HANDS = ['right', 'left', 'both'];
export const MAX_STEPS = 30;
export const MAX_NOTES_SOURCE = 4000;
export const TEMPO_RANGE = [20, 240];
const ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const NOTES_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_TITLE = 120, MAX_WHY = 300, MAX_NOTE = 500;

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** generateExercise params → their canonical, JSON-friendly form (key as an id: 'B', 'Fs', 'Bb'). */
function cleanExercise(params) {
  const p = normalizeParams(params);
  exerciseId(p); // throws when unplayable
  const key = keyId(p.tonic);
  switch (p.type) {
    case 'scale': return {type: p.type, key, mode: p.mode, hands: p.hands, octaves: p.octaves, direction: p.direction};
    case 'arpeggio': return {type: p.type, key, quality: p.quality, hands: p.hands, octaves: p.octaves};
    case 'five-finger': return {type: p.type, key, quality: p.quality, hands: p.hands};
    case 'progression': return {type: p.type, key, mode: p.mode, progression: p.progression};
    case 'chromatic': return {type: p.type, key, hands: p.hands, octaves: p.octaves};
  }
  throw Error('Unknown exercise type');
}

// Clean params for one step, or throw Error(message).
function cleanParams(type, raw, {measureCount, index}) {
  const p = isObj(raw) ? raw : {};
  switch (type) {
    case 'exercise':
      try { return cleanExercise(p); } catch (e) { throw Error(`not a valid exercise (${e.message})`, {cause: e}); }
    case 'sightread': {
      const c = normalizeSightReadingConstraints({...p, bars: p.bars ?? 4, seed: p.seed ?? 1 + ((index + 1) * 7919) % 99991});
      if (!c) throw Error('not a valid sight-reading passage (fifths −7…7, mode major/minor, hands, low/high MIDI at least 4 apart, values, bars 2–16)');
      return c;
    }
    case 'passage': {
      const {first, last} = p;
      const hi = Number.isInteger(measureCount) && measureCount > 0 ? measureCount - 1 : Infinity;
      if (!Number.isInteger(first) || !Number.isInteger(last) || first < 0 || last < 0 || first > hi || last > hi)
        throw Error(`bars must be whole numbers within 0–${hi} (0-based)`);
      if (first > last) throw Error('the first bar is after the last');
      if (!HANDS.includes(p.hands)) throw Error('hands must be right, left or both');
      const mode = p.mode ?? 'wait';
      if (mode !== 'wait' && mode !== 'timed') throw Error('mode must be wait or timed');
      const tempo = p.tempo ?? null;
      if (tempo != null && !(typeof tempo === 'number' && tempo >= TEMPO_RANGE[0] && tempo <= TEMPO_RANGE[1]))
        throw Error(`tempo must be ${TEMPO_RANGE[0]}–${TEMPO_RANGE[1]} or null`);
      return {first, last, hands: p.hands, mode, tempo: tempo == null ? null : Math.round(tempo)};
    }
    case 'notes': {
      if (typeof p.source !== 'string' || !p.source.trim() || p.source.length > MAX_NOTES_SOURCE)
        throw Error(`notes source must be 1–${MAX_NOTES_SOURCE} characters`);
      const out = {source: p.source};
      if (p.id != null) {
        if (typeof p.id !== 'string' || !NOTES_ID_RE.test(p.id)) throw Error('notes id must be letters, digits, - or _');
        out.id = p.id;
      }
      return out;
    }
    case 'plan': return {};
  }
  throw Error('unknown type');
}

const attemptsOf = list => (Array.isArray(list) ? list : [])
  .filter(a => isObj(a) && Number.isFinite(a.accuracy) && Number.isFinite(a.at))
  .slice(-10).map(a => ({accuracy: Math.max(0, Math.min(100, Math.round(a.accuracy))), at: a.at}));

/** Checks and cleans a course (from Claude, the rules or storage). */
export function validateCourse(json, {measureCount, now = Date.now(), pieceId} = {}) {
  if (!isObj(json)) return {ok: false, errors: ['a course must be a JSON object']};
  const errors = [];
  if (json.version != null && json.version !== 1) errors.push('version must be 1');
  if (json.source != null && json.source !== 'claude' && json.source !== 'rules') errors.push('source must be claude or rules');
  const steps = json.steps;
  if (!Array.isArray(steps)) return {ok: false, errors: [...errors, 'steps must be a list']};
  if (!steps.length) errors.push('a course needs at least one step');
  if (steps.length > MAX_STEPS) errors.push(`at most ${MAX_STEPS} steps (got ${steps.length})`);
  const out = [];
  const taken = new Set(steps.map(s => (isObj(s) && typeof s.id === 'string' && ID_RE.test(s.id) ? s.id : null)).filter(Boolean));
  const seen = new Set();
  steps.slice(0, MAX_STEPS).forEach((s, i) => {
    const at = `step ${i + 1}`;
    if (!isObj(s)) { errors.push(`${at}: must be an object`); return; }
    const problems = [];
    if (!STAGES.includes(s.stage)) problems.push(`stage must be one of ${STAGES.join(', ')}`);
    if (!STEP_TYPES.includes(s.type)) problems.push(`type must be one of ${STEP_TYPES.join(', ')}`);
    const title = str(s.title, MAX_TITLE);
    if (!title) problems.push('a title is needed');
    let id = typeof s.id === 'string' && ID_RE.test(s.id) ? s.id : null;
    if (id && seen.has(id)) problems.push(`duplicate step id ${id}`);
    if (!id) {
      // s<position> when free, else the next free s<n>.
      let n = i + 1;
      while (taken.has(`s${n}`) || seen.has(`s${n}`)) n++;
      id = `s${n}`;
    }
    seen.add(id);
    let params = null;
    if (STEP_TYPES.includes(s.type)) {
      try { params = cleanParams(s.type, s.params, {measureCount, index: i}); } catch (e) { problems.push(e.message); }
    }
    if (problems.length) { errors.push(...problems.map(p => `${at}: ${p}`)); return; }
    out.push({id, stage: s.stage, type: s.type, title, why: str(s.why, MAX_WHY), params,
      done: s.done === true, doneAt: s.done === true && Number.isFinite(s.doneAt) ? s.doneAt : null,
      result: s.done === true && isObj(s.result) ? s.result : null,
      ...(attemptsOf(s.attempts).length ? {attempts: attemptsOf(s.attempts)} : {})});
  });
  if (errors.length) return {ok: false, errors};
  const order = new Map(STAGES.map((st, i) => [st, i]));
  const course = {
    version: 1,
    pieceId: typeof pieceId === 'string' ? pieceId : typeof json.pieceId === 'string' ? json.pieceId.slice(0, 200) : null,
    createdAt: Number.isFinite(json.createdAt) ? json.createdAt : now,
    updatedAt: Number.isFinite(json.updatedAt) ? json.updatedAt : now,
    source: json.source === 'claude' ? 'claude' : 'rules',
    note: str(json.note, MAX_NOTE),
    // Stages in order; within a stage, as written.
    steps: out.map((s, i) => [s, i]).sort((a, b) => order.get(a[0].stage) - order.get(b[0].stage) || a[1] - b[1]).map(([s]) => s),
  };
  return {ok: true, course};
}

/** Where a step opens: {id: playable id (null for a notes step not compiled yet), setup}. */
export function stepTarget(step, piece) {
  const pieceId = typeof piece === 'string' ? piece : piece?.id ?? null;
  const p = step?.params || {};
  switch (step?.type) {
    case 'exercise': return {id: exerciseId(p), setup: {}};
    case 'sightread': return {id: constrainedSightReadingId(p), setup: {}};
    case 'passage': return {id: pieceId, setup: {section: [p.first, p.last], hands: p.hands, mode: p.mode, tempo: p.tempo ?? null}};
    case 'notes': return {id: p.id ? `cn:${p.id}` : null, setup: {}};
    case 'plan': return {id: pieceId, setup: {plan: true}};
  }
  return {id: null, setup: {}};
}

/** The course JSON in plain words, for Claude's brief (course/brief.md). Each "Example:" line is a valid step. */
export const STEP_SCHEMA_DOC = `Course JSON:
{"version": 1, "pieceId": "<piece id>", "source": "claude", "note": "<one sentence for the student>", "steps": [step, …]}
At most ${MAX_STEPS} steps. Ids ("s1", "s2", …), "done": false, timestamps are filled in by the app.

step = {"stage", "type", "title", "why", "params"}
  "stage": "check" (the piece's scale + 4 bars of sight-reading) | "skills" (one short step per gap) |
           "sightread" (2–3 generated passages in the piece's style) | "piece" (the step-by-step plan)
  "title": short, plain (≤ ${MAX_TITLE} chars). "why": one plain sentence naming the evidence (≤ ${MAX_WHY} chars).
Bars are 0-based: bar 0 is the first bar; the last is measureCount − 1. Hands: "right" | "left" | "both".

"exercise": a generated technique exercise. params = {"type": "scale" | "arpeggio" | "five-finger" | "progression" | "chromatic",
  "key": "C" | "G" | "Fs" | "Bb" … (s = sharp, b = flat), "hands", "octaves": 1–4 (chromatic 1–2),
  scale "mode": "major" | "natural-minor" | "harmonic-minor" | "melodic-minor"; arpeggio / five-finger "quality": "major" | "minor";
  progression "mode": "major" | "minor", "progression": numerals joined by "-" (e.g. "i-iv-V-i")}
Example: {"stage": "check", "type": "exercise", "title": "B minor scale, hands together", "why": "The piece is in B minor.", "params": {"type": "scale", "key": "B", "mode": "harmonic-minor", "hands": "both", "octaves": 1}}

"sightread": a fresh passage generated in the piece's style, read from the score. params = {"fifths": −7…7 (sharps > 0, flats < 0),
  "mode": "major" | "minor", "hands", "low", "high" (MIDI range of the melody, at least 4 apart; 60 = middle C),
  "values": note values in quarter notes from [0.25, 0.333, 0.5, 0.75, 1, 1.5, 2, 3, 4], "bars": 2–16 (default 4),
  "seed": a positive whole number (a different seed gives a different passage), "time"?: [2,4] | [3,4] | [4,4] | [6,8]}
Example: {"stage": "sightread", "type": "sightread", "title": "Sight-read 4 bars in B minor", "why": "Reading new music in the piece's key and rhythms.", "params": {"fifths": 2, "mode": "minor", "hands": "right", "low": 67, "high": 78, "values": [0.5, 1, 1.5, 2], "bars": 4, "seed": 11}}

"passage": bars of the piece itself. params = {"first", "last" (0-based bars, first ≤ last), "hands",
  "mode": "wait" (the piece waits for each right note) | "timed" (play along), "tempo": 20–240 quarter-note BPM or null (the piece's)}
Example: {"stage": "skills", "type": "passage", "title": "Bars 2–3, right hand: the dotted rhythm", "why": "You played the dotted quarter notes 55 % clean.", "params": {"first": 1, "last": 2, "hands": "right", "mode": "wait", "tempo": null}}

"notes": a tiny custom exercise in the .notes text format (Mac only). params = {"source": ".notes text, ≤ ${MAX_NOTES_SOURCE} characters"}
Example: {"stage": "skills", "type": "notes", "title": "Treble and bass: E4 against A3", "why": "You played A3 for E4 six times.", "params": {"source": "time: 4/4\\nkey: 0\\n---\\nRH: e4/4 e4 e4 e4 |\\nLH: a3/4 a3 a3 a3 |"}}

"plan": the piece with its step-by-step plan started. params = {}
Example: {"stage": "piece", "type": "plan", "title": "Learn the piece, a section at a time", "why": "Everything it needs is in place.", "params": {}}`;
