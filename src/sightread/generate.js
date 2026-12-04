// Sight-reading pieces: a fresh, short two-hand piece at a level, generated from a seed.
//
//   generateSightReading('grade-2', 4821) → {title, musicxml, level, key, mode, time, tempo, bars, rh, lh, harmony}
//   generateSightReading(null, seed, constraints) → the same, in a piece's style (the course's sight-reading):
//     constraints = {fifths, mode: 'major' | 'minor', hands: 'right' | 'left' | 'both', low, high (MIDI range
//     of the melody), values: [note values in quarter notes], bars: 2–16, seed, time?: [3, 4]}; see
//     normalizeSightReadingConstraints. The melody keeps to the key, the range (widened only to reach
//     the nearest tonic when the range holds none) and the values; 'right' / 'left' put the melody in
//     that hand and rests in the other; 'both' adds a left hand under a right-hand melody.
//
// How a piece is made:
//   1. key, metre and a harmony plan (one chord a bar, ending V – I) from the level;
//   2. a rhythm for every right-hand bar from the level's figures (the last bar ends on a long note);
//   3. a melody walked through the scale: mostly steps, skips and leaps by the level's weights,
//      chord tones on strong beats, leaps recovered by step, no augmented 2nds in minor, never
//      outside the level's range; it starts on a tonic-chord note and ends 2–1 or 7–1;
//   4. a left hand in the level's style (long roots, held fifths, root–fifth, broken chords, Alberti);
//   5. MusicXML 4.0 (two staves, accidentals relative to the key signature, beams by beat, a
//      starting finger for each hand).
import {parseKey, keyFifths, keySignatureAlters, scaleRun, chordFromNumeral, midi, atMidi, pitchClass, pitchName} from '../exercises/theory.js';
import {fillBar, barLength} from '../rhythm/patterns.js';
import {noteValue, beatLength} from '../theory/engrave.js';
import {rng, pickOne, weighted} from '../theory/music.js';
import {srLevelById} from './levels.js';

const PLANS = {
  4: [['I', 'IV', 'V', 'I'], ['I', 'V', 'V', 'I'], ['I', 'I', 'V', 'I'], ['I', 'ii', 'V', 'I'], ['I', 'vi', 'V', 'I']],
  8: [['I', 'IV', 'V', 'I', 'I', 'IV', 'V', 'I'], ['I', 'V', 'I', 'V', 'I', 'IV', 'V', 'I'], ['I', 'vi', 'IV', 'V', 'I', 'IV', 'V', 'I'],
    ['I', 'IV', 'I', 'V', 'vi', 'IV', 'V', 'I'], ['I', 'I', 'IV', 'V', 'I', 'vi', 'V', 'I']],
};
const MINOR = {I: 'i', IV: 'iv', V: 'V', vi: 'VI', ii: 'iv'};
// Last bars: the final note is held.
const FINAL = {'4/4': [['w', 3], ['h h', 2], ['q q h', 2]], '3/4': [['dh', 3], ['q h', 2]], '2/4': [['h', 1]], '6/8': [['dh', 3], ['dq dq', 1]]};
const DIV = 12;

// ───── constraints (the course's sight-reading in a piece's style) ─────
const KEY_IDS = {major: ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'Fs', 'Cs'],
  minor: ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'Fs', 'Cs', 'Gs', 'Ds', 'As']};
/** Note values a constrained passage may use (quarter notes). */
export const SR_VALUES = [0.25, 1 / 3, 0.5, 0.75, 1, 1.5, 2, 3, 4];
export const SR_TIMES = [[2, 4], [3, 4], [4, 4], [6, 8]];
// Figures per metre kind: [tokens, the values they use, weight].
const CUSTOM_CELLS = {
  simple: [['q', [1], 5], ['h', [2], 2], ['dh', [3], 1], ['w', [4], .5], ['e e', [.5], 3], ['dq e', [1.5, .5], 2],
    ['s s s s', [.25], 1.2], ['e s s', [.5, .25], 1.2], ['s s e', [.25, .5], 1], ['de s', [.75, .25], 1.2], ['t t t', [1 / 3], 1.5]],
  compound: [['dq', [1.5], 3], ['q e', [1, .5], 4], ['e e e', [.5], 3], ['dh', [3], .5], ['e q', [.5, 1], 1]],
};
const sameValue = (a, b) => Math.abs(a - b) < 1e-3;
const intIn = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);

/** Clean constraints (canonical: values sorted, defaults filled), or null when any field is invalid. */
export function normalizeSightReadingConstraints(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  const fifths = intIn(c.fifths, -7, 7);
  const mode = c.mode === 'major' || c.mode === 'minor' ? c.mode : null;
  const hands = ['right', 'left', 'both'].includes(c.hands) ? c.hands : null;
  const low = intIn(c.low, 21, 108), high = intIn(c.high, 21, 108);
  const bars = c.bars == null ? 4 : intIn(c.bars, 2, 16);
  const seed = c.seed == null ? 1 : intIn(c.seed, 1, 2 ** 31 - 1);
  if (fifths == null || !mode || !hands || low == null || high == null || high - low < 4 || bars == null || seed == null) return null;
  if (!Array.isArray(c.values) || !c.values.length) return null;
  const values = [];
  for (const v of c.values) {
    const known = SR_VALUES.find(x => typeof v === 'number' && sameValue(x, v));
    if (known == null) return null;
    if (!values.includes(known)) values.push(known);
  }
  values.sort((a, b) => a - b);
  const out = {fifths, mode, hands, low, high, values, bars, seed};
  if (c.time != null) {
    const t = Array.isArray(c.time) && SR_TIMES.find(x => x[0] === c.time[0] && x[1] === c.time[1]);
    if (!t) return null;
    out.time = [...t];
  }
  return out;
}

// A level-shaped description of the constraints for the generator.
function constrainedLevel(c) {
  const time = c.time || [4, 4];
  const compound = time[1] === 8;
  const fits = vals => vals.every(v => c.values.some(x => sameValue(x, v)));
  let cells = CUSTOM_CELLS[compound ? 'compound' : 'simple'].filter(([, vals]) => fits(vals)).map(([t, , w]) => [t, w]);
  if (!cells.length) cells = compound ? [['dq', 1]] : [['q', 1]];
  // The left hand under a melody: as plain as the values allow.
  const L = barLength(time);
  const lh = c.hands !== 'both' ? 'none' : c.values.some(v => sameValue(v, L)) ? 'fifths'
    : !compound && c.values.some(v => sameValue(v, 2)) && c.values.some(v => sameValue(v, 1)) ? 'walk' : c.values.some(v => sameValue(v, 1)) ? 'broken' : 'fifths';
  return {id: 'custom', keys: [[KEY_IDS[c.mode][c.fifths + 7], c.mode]], times: [time], bars: c.bars, range: [c.low, c.high],
    steps: {0: .4, 1: 6, 2: 3, 3: 1, 4: .8}, cells: {simple: cells, compound: cells}, lh,
    tempo: c.values[0] <= .25 + 1e-6 ? 60 : 72, constraints: c};
}

// A harmony plan for any number of bars, ending V – I.
function planFor(bars, r) {
  if (PLANS[bars]) return pickOne(r, PLANS[bars]);
  const body = ['I', 'IV', 'V', 'I', 'vi', 'IV', 'ii', 'V', 'I', 'IV', 'I', 'V', 'vi', 'IV'];
  return [...body.slice(0, Math.max(0, bars - 2)), 'V', 'I'];
}

/** A deterministic random stream per (level, seed). */
function streamFor(levelId, seed) {
  let h = 2166136261;
  for (const c of String(levelId)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return rng((h ^ Math.imul(Number(seed) | 0, 2654435761)) >>> 0);
}

export function generateSightReading(levelId, seed = 1, constraints = null) {
  let level, c = null;
  if (constraints) {
    c = normalizeSightReadingConstraints({...constraints, seed: constraints.seed ?? seed});
    if (!c) throw Error('Invalid sight-reading constraints');
    level = constrainedLevel(c);
  } else level = srLevelById(levelId);
  if (!level) throw Error('Unknown sight-reading level ' + levelId);
  const r = c ? streamFor(`custom:${c.fifths}:${c.mode}:${c.hands}:${c.low}:${c.high}:${c.values.join(',')}:${c.bars}:${c.time || ''}`, c.seed) : streamFor(level.id, seed);
  const [keyId, mode] = pickOne(r, level.keys);
  const tonic = parseKey(keyId);
  const time = pickOne(r, level.times);
  const compound = time[1] === 8;
  const fifths = keyFifths(tonic, mode === 'minor' ? 'harmonic-minor' : 'major');
  const plan = planFor(level.bars, r).map(n => (mode === 'minor' ? MINOR[n] : n));
  const chords = plan.map(n => chordFromNumeral(tonic, mode, n));

  // ───── right-hand rhythm ─────
  const cells = {cells: compound ? level.cells.compound : level.cells.simple};
  const rhythm = [];
  for (let b = 0; b < level.bars; b++) {
    if (b === level.bars - 1) {
      let fin = FINAL[time.join('/')].filter(([t]) => level.id !== 'beginner' || t === 'w' || t === 'q q h');
      if (c) fin = fin.filter(([t]) => t.split(' ').every(tok => c.values.some(v => sameValue(v, TOKEN_VALUE[tok]))));
      if (c && !fin.length) rhythm.push(fillBar(cells, time, r, {last: true}));
      else rhythm.push(fillBar({cells: [[weighted(r, fin.map(f => [f[0], f[1]])), 1]]}, time, r));
    } else rhythm.push(fillBar(cells, time, r, {first: b === 0}));
  }

  // ───── melody ─────
  const scaleMode = mode === 'minor' ? 'harmonic-minor' : 'major';
  const all = scaleRun(tonic, scaleMode, 1, 50).map((p, i) => ({p, m: midi(p), deg: i % 7}));
  let [lowest, highest] = level.range;
  if (c) {
    // A range with no tonic in it reaches out to the nearest one (the tune ends there).
    const inRange = all.filter(x => x.m >= lowest && x.m <= highest);
    if (!inRange.some(x => x.deg === 0)) {
      const t = all.filter(x => x.deg === 0).reduce((a, x) => (Math.min(Math.abs(x.m - lowest), Math.abs(x.m - highest)) < Math.min(Math.abs(a.m - lowest), Math.abs(a.m - highest)) ? x : a));
      lowest = Math.min(lowest, t.m); highest = Math.max(highest, t.m);
    }
  }
  const pool = all.filter(x => x.m >= lowest && x.m <= highest);
  const chordDegs = chords.map(c => c.tones.map(t => pool.find(x => sameClass(x.p, t))?.deg).filter(d => d != null));
  const slots = [];
  rhythm.forEach((bar, b) => { let pos = 0; for (const e of bar) { if (!e.rest) slots.push({b, e, pos}); pos += e.dur; } });
  const beat = beatLength(time);
  const centre = (pool.length - 1) / 2;
  const tonicIdx = pool.map((x, i) => (x.deg === 0 ? i : -1)).filter(i => i >= 0);
  let idx = weighted(r, pool.map((x, i) => [i, chordDegs[0].includes(x.deg) ? (x.deg === 0 ? 3 : 2) / (1 + Math.abs(i - centre)) : 0]));
  let prevStep = 0;
  // Five-finger levels stay in one position: never more than four steps apart.
  const span = highest - lowest <= 7 ? 4 : 99;
  slots.forEach((slot, n) => {
    const left = slots.length - 1 - n;
    if (n === 0) { slot.idx = idx; return; }
    let options = [];
    const strong = Math.abs(slot.pos / beat - Math.round(slot.pos / beat)) < 1e-6;
    for (const [s, w0] of Object.entries(level.steps)) {
      for (const dir of +s === 0 ? [0] : [-1, 1]) {
        const j = idx + dir * +s;
        if (j < 0 || j >= pool.length) continue;
        let w = w0;
        const deg = pool[j].deg;
        if (strong) w *= chordDegs[slot.b].includes(deg) ? 3 : .35;
        if (Math.abs(prevStep) >= 3 && Math.sign(prevStep) === dir) w *= .15;       // recover from a leap
        if (+s === 0 && prevStep === 0) w *= .1;                                     // no long repeats
        if (mode === 'minor' && +s === 1 && [pool[idx].deg, deg].sort().join() === '5,6') w = 0; // augmented 2nd
        if (Math.abs(pool[j].m - pool[idx].m) === 6) w *= .1;                        // tritone leap
        if (mode === 'minor' && deg === 6 && !['V'].includes(plan[slot.b]) && left > 2) w *= .3; // raised 7th mostly over V
        w *= 1 / (1 + Math.max(0, Math.abs(j - centre) - pool.length / 3));        // stay near the middle
        options.push([j, w]);
      }
    }
    // Head for home in time: with `left` notes to go, stay within `left` steps of a tonic.
    const home = j => Math.min(...tonicIdx.map(t => Math.abs(t - j)));
    if (left >= 1 && left <= 4) {
      const near = options.filter(([j]) => home(j) <= left);
      options = near.length ? near : options.map(([j, w]) => [j, w / (1 + home(j))]);
    }
    // The end: 2–1 or 7–1 onto a tonic.
    if (left === 0) options = tonicIdx.filter(t => Math.abs(t - idx) <= 2).map(t => [t, 1]);
    else if (left === 1) {
      options = options.filter(([j]) => [1, 6].includes(pool[j].deg) && tonicIdx.some(t => Math.abs(t - j) === 1));
      if (!options.length) options = [1, 6].flatMap(d => pool.map((x, i) => [i, x.deg === d && Math.abs(i - idx) <= 3 && tonicIdx.some(t => Math.abs(t - i) === 1) ? 1 : 0]));
    }
    if (span < 99) options = options.filter(([j]) => {
      const all = [...slots.slice(0, n).map(s => s.idx), j];
      return Math.max(...all) - Math.min(...all) <= span;
    });
    options = options.filter(([, w]) => w > 0);
    if (!options.length) options = tonicIdx.map(t => [t, 1 / (1 + Math.abs(t - idx))]);
    const j = weighted(r, options);
    prevStep = j - idx;
    idx = j;
    slot.idx = j;
  });
  // A tidy ending: the last note is the tonic nearest the penultimate note.
  const lastSlot = slots.at(-1);
  if (pool[lastSlot.idx].deg !== 0) lastSlot.idx = tonicIdx.reduce((a, t) => (Math.abs(t - slots.at(-2).idx) < Math.abs(a - slots.at(-2).idx) ? t : a), tonicIdx[0]);
  for (const s of slots) s.e.pitches = [pool[s.idx].p];
  const rh = rhythm;

  // ───── left hand ─────
  const L = barLength(time);
  const low = level.id === 'beginner' ? 48 : 43;
  const lh = chords.map((c, b) => {
    let rm = low; while (((rm % 12) + 12) % 12 !== pitchClass(c.root)) rm++;
    const root = atMidi(c.root, rm);
    const above = (t, from) => { let m = from + 1; while (((m % 12) + 12) % 12 !== pitchClass(t)) m++; return atMidi(t, m); };
    const third = above(c.third, rm), fifth = above(c.fifth, rm);
    const N = (dur, ...ps) => ({dur, pitches: ps});
    if (level.lh === 'none') return [{dur: L, rest: true}];
    if (b === level.bars - 1) return level.lh === 'roots' ? [N(L, root)] : [N(L, root, fifth)];
    switch (level.lh) {
      case 'roots': return [N(L, root)];
      case 'fifths': return [N(L, root, fifth)];
      case 'walk': return compound ? [N(1.5, root), N(1.5, fifth)] : L === 4 ? [N(2, root), N(2, fifth)] : L === 3 ? [N(2, root), N(1, fifth)] : [N(1, root), N(1, fifth)];
      case 'broken': return compound ? [N(1, root), N(.5, fifth), N(1, third), N(.5, fifth)]
        : [root, fifth, third, fifth].slice(0, L).map(p => N(1, p));
      case 'alberti': {
        const fig = compound ? [root, fifth, third, fifth, third, fifth] : Array.from({length: L * 2}, (_, i) => [root, fifth, third, fifth][i % 4]);
        return fig.map(p => N(.5, p));
      }
    }
    return [N(L, root)];
  });

  // Starting fingers: RH from its lowest note when the tune fits under five fingers; LH 5 on the root.
  const idxs = slots.map(s => s.idx), lo = Math.min(...idxs), hi = Math.max(...idxs);
  let rhFinger = hi - lo <= 4 ? slots[0].idx - lo + 1 : null;
  const keyName = `${pitchName(tonic)} ${mode}`;
  const title = `Study in ${keyName} · ${time.join('/')}`;
  const tempo = compound ? Math.round(level.tempo * 1.25) : level.tempo;
  // The left hand alone: the melody moves to the bass staff (starting finger from its top note), the right hand rests.
  let [upper, lower, lhFinger] = [rh, lh, level.lh === 'none' ? null : 5];
  if (c?.hands === 'left') {
    upper = rh.map(() => [{dur: L, rest: true}]);
    lower = rh;
    lhFinger = hi - lo <= 4 ? hi - slots[0].idx + 1 : null;
    rhFinger = null;
  }
  const musicxml = toMusicXML({title, fifths, time, tempo, rh: upper, lh: lower, fingers: {rh: rhFinger, lh: lhFinger}});
  const out = {title, musicxml, level: level.id, key: keyId, mode, fifths, time, tempo, bars: level.bars, rh: upper, lh: lower, harmony: plan, seed: c ? c.seed : seed};
  if (c) out.constraints = c;
  return out;
}

const sameClass = (a, b) => a.step === b.step && a.alter === b.alter;
const TOKEN_VALUE = {w: 4, dh: 3, h: 2, dq: 1.5, q: 1, de: .75, e: .5, s: .25, t: 1 / 3};

// ───────── MusicXML ─────────
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ACC = {'-2': 'flat-flat', '-1': 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp'};

/** Beam values per event of one bar: 'begin' | 'continue' | 'end' | null, grouped by beat. */
export function beamBar(events, time) {
  const beat = beatLength(time), out = events.map(() => null);
  let pos = 0, run = [], win = null;
  const flush = () => { if (run.length > 1) run.forEach((i, k) => (out[i] = k === 0 ? 'begin' : k === run.length - 1 ? 'end' : 'continue')); run = []; };
  events.forEach((e, i) => {
    const v = noteValue(e.dur);
    const can = !e.rest && v && (v.type === 'eighth' || v.type === '16th');
    const w = Math.floor((pos + 1e-6) / beat);
    if (!can || w !== win) flush();
    if (can) { run.push(i); win = w; }
    pos += e.dur;
  });
  flush();
  return out;
}

function staffXml(events, {staff, voice, keyAlt, time, finger, placement}) {
  const shown = {};
  const bm = beamBar(events, time);
  let xml = '';
  events.forEach((e, i) => {
    const v = noteValue(e.dur);
    if (!v) throw Error(`Unsupported duration ${e.dur}`);
    const dur = Math.round(e.dur * DIV);
    const type = `<type>${v.type}</type>${'<dot/>'.repeat(v.dots)}`;
    if (e.rest) { xml += `   <note><rest/><duration>${dur}</duration><voice>${voice}</voice>${type}<staff>${staff}</staff></note>\n`; return; }
    // 16ths beside 16ths get a second beam; a lone one a hook.
    const sixteenth = v.type === '16th';
    let beam2 = null;
    if (sixteenth && bm[i]) {
      const prev = i > 0 && bm[i - 1] && bm[i] !== 'begin' && noteValue(events[i - 1].dur)?.type === '16th';
      const next = i + 1 < events.length && bm[i + 1] && bm[i] !== 'end' && noteValue(events[i + 1].dur)?.type === '16th';
      beam2 = prev && next ? 'continue' : prev ? 'end' : next ? 'begin' : (bm[i] === 'end' ? 'backward hook' : 'forward hook');
    }
    e.pitches.forEach((p, pi) => {
      let x = '   <note>' + (pi ? '<chord/>' : '');
      x += `<pitch><step>${p.step}</step>${p.alter ? `<alter>${p.alter}</alter>` : ''}<octave>${p.octave}</octave></pitch>`;
      x += `<duration>${dur}</duration>`;
      if (e.tie) x += '<tie type="start"/>';
      if (e.tieIn) x += '<tie type="stop"/>';
      x += `<voice>${voice}</voice>${type}`;
      const k = p.step + p.octave;
      if ((shown[k] ?? keyAlt[p.step] ?? 0) !== p.alter) x += `<accidental>${ACC[p.alter]}</accidental>`;
      shown[k] = p.alter;
      x += `<staff>${staff}</staff>`;
      if (pi === 0 && bm[i]) x += `<beam number="1">${bm[i]}</beam>${beam2 ? `<beam number="2">${beam2}</beam>` : ''}`;
      const fing = pi === 0 && i === 0 && finger ? `<technical><fingering placement="${placement}">${finger}</fingering></technical>` : '';
      if (fing) x += `<notations>${fing}</notations>`;
      xml += x + '</note>\n';
    });
  });
  return xml;
}

function toMusicXML({title, fifths, time, tempo, rh, lh, fingers}) {
  const keyAlt = keySignatureAlters(fifths);
  const L = Math.round(barLength(time) * DIV);
  let body = '';
  rh.forEach((bar, mi) => {
    let xml = `  <measure number="${mi + 1}">\n`;
    if (mi === 0) {
      xml += `   <attributes><divisions>${DIV}</divisions><key><fifths>${fifths}</fifths></key>` +
        `<time><beats>${time[0]}</beats><beat-type>${time[1]}</beat-type></time><staves>2</staves>` +
        '<clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>\n';
      xml += `   <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${tempo}</per-minute></metronome></direction-type><staff>1</staff><sound tempo="${tempo}"/></direction>\n`;
    }
    xml += staffXml(bar, {staff: 1, voice: 1, keyAlt, time, finger: mi === 0 ? fingers.rh : null, placement: 'above'});
    xml += `   <backup><duration>${L}</duration></backup>\n`;
    xml += staffXml(lh[mi], {staff: 2, voice: 5, keyAlt, time, finger: mi === 0 ? fingers.lh : null, placement: 'below'});
    if (mi === rh.length - 1) xml += '   <barline location="right"><bar-style>light-heavy</bar-style></barline>\n';
    body += xml + '  </measure>\n';
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
 <work><work-title>${esc(title)}</work-title></work>
 <identification><creator type="composer">Sight-reading</creator><rights>CC0-1.0</rights><encoding><software>piano-practice sight-reading</software></encoding></identification>
 <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
 <part id="P1">
${body} </part>
</score-partwise>
`;
}
