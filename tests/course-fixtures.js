// Shared fixtures for the course tests: the Swan Lake theme (songs/swan-lake-theme.notes) as a
// score in the shape window.pianoPlayer.score() gives ({measures, events}, times in quarter notes).

const STEPS = {c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11};
const midiOf = tok => {
  const m = /^([a-g])(#|b)?(\d)$/.exec(tok);
  return (+m[3] + 1) * 12 + STEPS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
};

/** One staff line of the .notes format ("f#5/2 b4/8 c#5 | [b2 f#3]/1 | …") → events. */
export function parseLine(text, hand, {bar = 4} = {}) {
  const out = [];
  let t = 0, dur = 1, b = 0;
  for (const tok of text.match(/\[[^\]]+\](\/\d+\.?)?|[^\s|]+|\|/g)) {
    if (tok === '|') { b++; t = b * bar; continue; }
    const m = /^(\[[^\]]+\]|[^/]+)(?:\/(\d+)(\.)?)?$/.exec(tok);
    if (m[2]) dur = (4 / +m[2]) * (m[3] ? 1.5 : 1);
    const notes = m[1].startsWith('[') ? m[1].slice(1, -1).trim().split(/\s+/) : [m[1]];
    for (const n of notes) out.push({n: midiOf(n), t, end: t + dur, hand});
    t += dur;
  }
  return out;
}

const RH = 'f#5/2 b4/8 c#5 d5 e5 | f#5/4. d5/8 f#5/4. d5/8 | f#5/4. b4/8 d5 b4 g4 d5 | b4/1 |';
const LH1 = '[b2 f#3]/1 | [d3 f#3]/1 | [g2 d3]/2 [e3 g3]/2 | [b2 f#3]/2 [f#2 c#3]/2 |';
const LH2 = '[b2 f#3]/1 | [d3 f#3]/1 | [g2 d3]/2 [e3 g3]/2 | [b2 f#3 b3]/1 |';

/** The Swan Lake theme: B minor (two sharps, mode inferred), 4/4, 8 bars. */
export function swanLake() {
  const shift = (evs, by) => evs.map(e => ({...e, t: e.t + by, end: e.end + by}));
  const events = [
    ...parseLine(RH, 'r'), ...shift(parseLine(RH, 'r'), 16),
    ...parseLine(LH1, 'l'), ...shift(parseLine(LH2, 'l'), 16),
  ].sort((a, b) => a.t - b.t || a.n - b.n).map((e, i) => ({...e, id: 'n' + i}));
  const measures = Array.from({length: 8}, (_, i) => ({start: i * 4, end: (i + 1) * 4, key: {fifths: 2, mode: null}, meter: {count: 4, unit: 4}}));
  return {measures, events};
}

export const SWAN_ENTRY = {id: 'swan-lake-theme', title: 'Swan Lake (Scene theme, easy)', tempo: 66};
