// A course step in the player, from the shell (src/app/index.js) — the player itself doesn't know
// about courses. Starting a step (./checklist.js) stores sessionStorage 'piano-practice.course-step'
// = {pieceId, stepId, targetId, title, type, setup} and opens the step's playable id; then:
//   - opening that id: the step's hints (Wait mode, Practise) go with the entry, and after the
//     score loads its setup (bars, hands, mode, tempo) is applied through window.pianoPlayer
//   - a passage step listens first (hands together, Listen chosen, the student presses ▶); when
//     the listen ends ('listen:end') its hands and mode are set and practice starts by itself
//   - a practice:result for that id ticks the step off (./store.js markStep): "Step done", with
//     "Back to the course"; a plan step is done when the piece's step-by-step plan is finished
//   - leaving the player for a page: the step ends, and the piece's course is re-planned when its
//     page opens (sessionStorage 'piano-practice.course-replan').
//
//   startCourseSession({toast, back}) → {stepFor(id), hints(rec), applySetup(rec), left(), backTarget(id)}
import {REPLAN_KEY, STEP_KEY, recordStepResult} from './store.js';
import {APPLY_KEY} from '../learn/guide.js';

// Passage steps (bars of the piece) are heard once, hands together, before they're practised.
const listensFirst = rec => rec?.type === 'passage' && !rec.setup?.plan;

const ssGet = k => { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch { return null; } };
const ssSet = (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, JSON.stringify(v)); } catch {} };

/** The step being played, when it's for this playable id. */
export const courseStep = (id = null) => {
  const rec = ssGet(STEP_KEY);
  return rec && rec.pieceId && rec.stepId && rec.targetId && (id == null || rec.targetId === id) ? rec : null;
};

/** Remembers a step before the player opens it (and the plan to start, for a plan step). */
export function beginStep(rec) {
  ssSet(STEP_KEY, rec);
  if (rec.setup?.plan) { try { sessionStorage.setItem(APPLY_KEY, rec.targetId); } catch {} }
}

export {pieceHref} from '../app/router.js';

export function startCourseSession({toast, goBack}) {
  let played = false; // a result arrived during this step
  let pending = null;  // the passage step whose listen is still to come (its stepId)

  // A passage step's listen ended: its hands and mode, and practice starts (Wait waits for the first note).
  window.addEventListener('listen:end', e => {
    const d = e.detail;
    const rec = courseStep(d?.songId);
    if (!rec || rec.stepId !== pending) return;
    const sec = rec.setup?.section;
    if (sec && Array.isArray(d.section) && !(d.section[0] <= sec[0] && d.section[1] >= sec[1])) return;
    pending = null;
    const pp = window.pianoPlayer, s = rec.setup || {};
    if (!pp) return;
    if (s.hands && pp.getState().hands !== s.hands) pp.setHands(s.hands);
    if (s.mode && pp.getState().mode !== s.mode) pp.setMode(s.mode);
    if (s.mode === 'timed') { pp.setIntent?.('practice'); toast('Your turn: press ▶ to play along.', 'ok'); return; }
    toast('Your turn, in Wait mode.', 'ok');
    setTimeout(() => {
      const st = pp.getState();
      if (courseStep(d.songId)?.stepId === rec.stepId && !st.playing && !st.practicing) pp.practice();
    }, 900);
  });

  const finishWith = (rec, out) => {
    if (!out) return;
    played = true;
    const action = {label: 'Back to the course', onClick: () => goBack(rec)};
    if (out.done && !out.already) toast(`Step done: ${out.step.title}`, 'ok', {action, sticky: true});
    else if (!out.done && out.step?.type === 'sightread' && out.step.attempts?.length === 1)
      toast(`Read at first sight: ${out.step.attempts[0].accuracy} %. The course has another passage for you.`, 'ok', {action});
  };

  window.addEventListener('practice:result', e => {
    const d = e.detail;
    const rec = courseStep(d?.songId);
    if (!rec || rec.setup?.plan) return;
    // A passage counts when the bars played cover it.
    const sec = rec.setup?.section;
    if (sec && Array.isArray(d.section) && !(d.section[0] <= sec[0] && d.section[1] >= sec[1])) return;
    const result = {accuracy: d.accuracy, mode: d.mode, hands: d.hands, tempo: d.tempo, section: d.section, at: d.at};
    recordStepResult(rec.pieceId, rec.stepId, result).then(out => finishWith(rec, out), err => console.warn('Course step not saved:', err));
  });
  // A plan step: done when the piece's step-by-step plan has no step left.
  window.addEventListener('learn:step', e => {
    const d = e.detail;
    const rec = courseStep(d?.songId);
    if (!rec?.setup?.plan) return;
    if (d.action === 'done') played = true;
    if (d.action !== 'done' || d.next) return;
    recordStepResult(rec.pieceId, rec.stepId, {complete: true, at: d.at}).then(out => finishWith(rec, out), err => console.warn('Course step not saved:', err));
  });

  return {
    stepFor: courseStep,
    /** Entry hints for the step's playable: exercises open in Wait mode, ready to practise; passages listen first. */
    hints(rec) {
      if (rec.setup?.plan || rec.type === 'sightread') return {};
      const mode = rec.setup?.mode === 'timed' ? 'timed' : 'wait';
      return {mode, intent: listensFirst(rec) ? 'listen' : 'practice'};
    },
    /** After the score loads (or when it's already open): bars, hands, mode, tempo. */
    applySetup(rec) {
      const pp = window.pianoPlayer, s = rec.setup || {};
      if (!pp || s.plan) return;
      const first = listensFirst(rec);
      if (Array.isArray(s.section)) pp.setSection(s.section[0], s.section[1]);
      const hands = first ? 'both' : s.hands; // listen to all of it; then the step's hands
      if (hands && pp.getState().hands !== hands) pp.setHands(hands);
      if (s.mode && pp.getState().mode !== s.mode) pp.setMode(s.mode);
      if (Number.isFinite(s.tempo)) pp.setTempo(s.tempo);
      if (first) {
        pending = rec.stepId;
        pp.setIntent?.('listen');
        toast(`Listen first: press ▶. When it ends, it's your turn${s.mode === 'timed' ? '' : ', in Wait mode'}.`, 'ok');
      }
    },
    /** The player was left for a page (or another piece): the step ends. */
    left() {
      const rec = courseStep();
      if (!rec) return;
      if (played) ssSet(REPLAN_KEY, rec.pieceId);
      ssSet(STEP_KEY, null);
      played = false; pending = null;
    },
  };
}
