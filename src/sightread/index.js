// Sight-reading ids ↔ generated pieces.
//
//   sr:<level>:<seed>     level = a src/sightread/levels.js id (beginner, grade-1 … grade-5),
//                         seed  = a positive integer; the same id always gives the same piece.
//   sr:c:<base64url JSON> a passage in a piece's style (the course): the JSON is the constraints of
//                         generate.js normalizeSightReadingConstraints ({fifths, mode, hands, low, high,
//                         values, bars, seed, time?}); constrainedSightReadingId(params) makes one.
//
// resolveSightReading(id) → {entry, source: {data}} for src/app/catalog.js resolveEntry. The entry
// carries `mode: 'timed'` and `intent: 'practice'`: sight-reading opens in Play along with a bar of count-in,
// and `view: 'sheet'`: it is read from the score, never from falling notes.
import {generateSightReading, normalizeSightReadingConstraints} from './generate.js';
import {SR_LEVELS, srLevelById} from './levels.js';
import {newSeed} from '../theory/music.js';

export {SR_LEVELS, srLevelById, generateSightReading, normalizeSightReadingConstraints};
export const isSightReadingId = id => typeof id === 'string' && id.startsWith('sr:');
const DIFFICULTY = {beginner: 'beginner', 'grade-1': 'beginner', 'grade-2': 'easy', 'grade-3': 'easy', 'grade-4': 'intermediate', 'grade-5': 'intermediate'};

const PREFIX = 'sr:c:';
const toBase64url = text => btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function fromBase64url(text) {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try { return atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)); } catch { return null; }
}

/** Constraints → 'sr:c:…' (canonical: the same constraints always give the same id). Throws when invalid. */
export function constrainedSightReadingId(params) {
  const c = normalizeSightReadingConstraints(params);
  if (!c) throw Error('Invalid sight-reading constraints');
  return PREFIX + toBase64url(JSON.stringify(c));
}

/** 'sr:<level>:<seed>' → {level, seed}; 'sr:c:…' → {constraints}; null for anything else. */
export function parseSightReadingId(id) {
  if (String(id || '').startsWith(PREFIX)) {
    const json = fromBase64url(String(id).slice(PREFIX.length));
    if (json == null) return null;
    let raw;
    try { raw = JSON.parse(json); } catch { return null; }
    const constraints = normalizeSightReadingConstraints(raw);
    return constraints ? {constraints} : null;
  }
  const m = /^sr:([a-z0-9-]+):(\d{1,10})$/.exec(String(id || ''));
  if (!m || !srLevelById(m[1])) return null;
  const seed = +m[2];
  return seed > 0 && seed < 2 ** 31 ? {level: m[1], seed} : null;
}
export const sightReadingId = (level, seed = newSeed()) => `sr:${level}:${seed}`;

/** 'sr:…' → {entry, source} or null for an invalid id. */
export function resolveSightReading(id) {
  const p = parseSightReadingId(id);
  if (!p) return null;
  if (p.constraints) {
    const g = generateSightReading(null, p.constraints.seed, p.constraints);
    return {
      entry: {id, title: g.title, composer: 'Sight-reading · Course', difficulty: 'easy', tempo: g.tempo, section: [0, g.bars - 1],
        mode: 'timed', intent: 'practice', view: 'sheet', kind: 'exercise'},
      source: {data: g.musicxml},
    };
  }
  const g = generateSightReading(p.level, p.seed);
  const level = srLevelById(p.level);
  return {
    entry: {id, title: g.title, composer: `Sight-reading · ${level.name}`, difficulty: DIFFICULTY[p.level], grade: level.grade,
      tempo: g.tempo, section: [0, g.bars - 1], mode: 'timed', intent: 'practice', view: 'sheet', kind: 'exercise'},
    source: {data: g.musicxml},
  };
}

/** Just the title (e.g. for a "recently read" list), or null for an invalid id. */
export function sightReadingTitle(id) {
  const p = parseSightReadingId(id);
  if (!p) return null;
  try { return (p.constraints ? generateSightReading(null, p.constraints.seed, p.constraints) : generateSightReading(p.level, p.seed)).title; } catch { return null; }
}
