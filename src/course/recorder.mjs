// Recorder: one practice session (the player's `practice:notes` event, src/player.js) → what
// happened to each score note. Pure logic, no DOM.
//
//   outcomes(detail, score) → [{e: <index into score.events>, result: 'clean'|'wrong'|'missed',
//                               played: <MIDI note>|null, errMs: number|null}]
//
// Listen: the student plays along while the app plays. Each score note in the section is matched
// to a played note within ±250 ms (in quarter notes at the session's tempo): the same pitch is
// clean (each played note counts once), else the nearest other pitch within an octave is wrong,
// else the note was missed. Bars where nothing at all was played are dropped — the student was
// just listening. A looped session is matched pass by pass (score time jumps back).
// Wait / Play along: the player already graded each chord (`groups`); a group maps to the score
// notes at its time with its pitches. ok → clean (with the Play along timing error), a wrong try
// → wrong (the first wrong note), otherwise missed.

const EPS = 1e-6;
const WINDOW_S = 0.25;

const outcome = (e, result, played = null, errMs = null) => ({e, result, played, errMs});
const wantHand = hands => (hands === 'right' ? e => e.hand !== 'l' : hands === 'left' ? e => e.hand === 'l' : () => true);

export function outcomes(detail, score) {
  const events = score?.events, measures = score?.measures;
  if (!detail || !Array.isArray(events) || !Array.isArray(measures) || !measures.length) return [];
  const [first, last] = sectionOf(detail.section, measures.length);
  const start = measures[first].start, end = measures[last].end;
  const inSection = [];
  events.forEach((e, i) => { if (e && e.t >= start - EPS && e.t < end - EPS) inSection.push(i); });
  if (detail.mode === 'listen') return listenOutcomes(detail, events, measures, inSection, [first, last]);
  return gradedOutcomes(detail, events, inSection);
}

function sectionOf(section, count) {
  const clamp = v => Math.max(0, Math.min(count - 1, Math.round(+v) || 0));
  if (!Array.isArray(section)) return [0, count - 1];
  const a = clamp(section[0]), b = clamp(section[1] ?? section[0]);
  return a <= b ? [a, b] : [b, a];
}

function listenOutcomes(detail, events, measures, inSection, [first, last]) {
  const played = (Array.isArray(detail.played) ? detail.played : []).filter(p => p && Number.isFinite(p.t) && Number.isFinite(p.n));
  if (!played.length) return [];
  const tempo = Number.isFinite(+detail.tempo) && +detail.tempo > 0 ? +detail.tempo : 60;
  const win = WINDOW_S * tempo / 60;
  const want = wantHand(detail.hands);
  const idx = inSection.filter(i => want(events[i]));
  const barOf = t => {
    for (let m = first; m <= last; m++) if (t < measures[m].end - EPS) return m;
    return last;
  };
  // Split into passes where score time jumps back (a loop).
  const passes = [[]];
  for (let k = 0; k < played.length; k++) {
    if (k && played[k].t < played[k - 1].t - win) passes.push([]);
    passes.at(-1).push(played[k]);
  }
  const out = [];
  for (const pass of passes) {
    const used = new Array(pass.length).fill(false);
    const res = new Map();
    const nearest = (e, ok, byPitch = false) => {
      let best = -1, bestKey = Infinity;
      pass.forEach((p, k) => {
        if (used[k] || Math.abs(p.t - e.t) > win + EPS || !ok(p)) return;
        const key = (byPitch ? Math.abs(p.n - e.n) * 1000 : 0) + Math.abs(p.t - e.t);
        if (key < bestKey) { best = k; bestKey = key; }
      });
      return best;
    };
    for (const i of idx) {
      const e = events[i];
      const k = nearest(e, p => p.n === e.n);
      if (k >= 0) { used[k] = true; res.set(i, outcome(i, 'clean', e.n)); }
    }
    for (const i of idx) {
      if (res.has(i)) continue;
      const e = events[i];
      const k = nearest(e, p => Math.abs(p.n - e.n) <= 12, true);
      if (k >= 0) { used[k] = true; res.set(i, outcome(i, 'wrong', pass[k].n)); }
      else res.set(i, outcome(i, 'missed'));
    }
    const active = new Set(pass.map(p => barOf(p.t)));
    for (const i of idx) if (active.has(barOf(events[i].t))) out.push(res.get(i));
  }
  return out;
}

function gradedOutcomes(detail, events, inSection) {
  const out = [];
  for (const g of Array.isArray(detail.groups) ? detail.groups : []) {
    if (!g || !Number.isFinite(g.t) || !Array.isArray(g.notes)) continue;
    const wrong = Array.isArray(g.wrong) ? g.wrong : [];
    for (const i of inSection) {
      const e = events[i];
      if (Math.abs(e.t - g.t) > EPS || !g.notes.includes(e.n)) continue;
      if (g.ok) out.push(outcome(i, 'clean', e.n, Number.isFinite(g.errMs) ? g.errMs : null));
      else if (wrong.length) out.push(outcome(i, 'wrong', wrong[0]));
      else out.push(outcome(i, 'missed'));
    }
  }
  return out;
}
