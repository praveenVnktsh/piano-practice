// The piece page's facts (src/app/piece-page.js): what a piece is before you play it — key, time,
// bars, length at tempo, grade, which hands and each hand's range. Worked out from the loaded
// song (src/song.js: measures and events timed in quarter notes, `tempo` in quarter notes per
// minute) and the catalog entry (grade, difficulty, target tempo). Pure: no DOM.
import {handRanges, keyOf, meterText, noteName} from '../learn/first-look.mjs';

const DIFFICULTY = {beginner: 'Beginner', easy: 'Easy', intermediate: 'Intermediate', advanced: 'Advanced'};
const HANDS = {rl: 'Both hands', r: 'Right hand only', l: 'Left hand only'};

/** 'Grade 1', 'Beginner' (Grade 0), else the catalog's difficulty word ('Intermediate'), else null. */
export const gradeName = (entry = {}) => (Number.isInteger(entry.grade) ? (entry.grade === 0 ? 'Beginner' : `Grade ${entry.grade}`) : DIFFICULTY[entry.difficulty] || null);

/**
 * pieceFacts(song, entry) → {key: 'B minor', meter: '4/4', bars: 8, tempo: 66, minutes: 0.48,
 * grade: 'Grade 1', hands: 'Both hands', ranges: {r: 'B4–F♯5', l: 'B2–F♯3'}}.
 * `tempo` is the catalog's target, else the score's (null when neither has one; minutes too).
 */
export function pieceFacts({measures = [], events = [], tempo: scoreTempo = null} = {}, entry = {}) {
  const key = keyOf(measures, events);
  const flats = key.fifths < 0;
  const ranges = {};
  for (const [h, r] of Object.entries(handRanges(events))) {
    ranges[h] = r.low === r.high ? noteName(r.low, flats) : `${noteName(r.low, flats)}–${noteName(r.high, flats)}`;
  }
  const tempo = [entry.tempo, scoreTempo].map(Number).find(v => v > 0) || null;
  const quarters = measures.length ? measures.at(-1).end - measures[0].start : 0;
  return {
    key: key.name,
    meter: meterText(measures),
    bars: measures.length,
    tempo: tempo && Math.round(tempo),
    minutes: tempo && quarters > 0 ? quarters / tempo : null,
    grade: gradeName(entry),
    hands: HANDS[Object.keys(ranges).join('')] || null,
    ranges,
  };
}

/** 0.48 → "about 30 seconds"; 2.3 → "about 2½ minutes"; null → "". */
export function lengthText(minutes) {
  if (!(minutes > 0)) return '';
  const secs = Math.max(5, Math.round(minutes * 60 / 5) * 5);
  if (secs < 60) return `about ${secs} seconds`;
  const halves = Math.max(2, Math.round(minutes * 2));
  const whole = Math.floor(halves / 2), half = halves % 2 ? '½' : '';
  return `about ${whole}${half} minute${whole === 1 && !half ? '' : 's'}`;
}
