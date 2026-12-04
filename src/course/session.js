// A course step in the player, from the shell (src/app/index.js) — the player itself doesn't know
// about courses. Starting a step (./checklist.js) stores sessionStorage 'piano-practice.course-step'
// = {pieceId, stepId, targetId, title, type, setup} and opens the step's playable id; then:
//   - opening that id: the step's hints (Wait mode, Practise) go with the entry, and after the
//     score loads its setup (bars, hands, mode, tempo) is applied through window.pianoPlayer
//   - a practice:result for that id ticks the step off (./store.js markStep): "Step done", with
//     "Back to the course"; a plan step is done when the piece's step-by-step plan is finished
//   - leaving the player for a page: the step ends, and the piece's course is re-planned when its
//     page opens (sessionStorage 'piano-practice.course-replan').
//
//   startCourseSession({toast, back}) → {stepFor(id), hints(rec), applySetup(rec), left(), backTarget(id)}
import {REPLAN_KEY, STEP_KEY, recordStepResult} from './store.js';
import {APPLY_KEY} from '../learn/guide.js';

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
    /** Entry hints for the step's playable: exercises and passages open in Wait mode, ready to practise. */
    hints(rec) {
      if (rec.setup?.plan || rec.type === 'sightread') return {};
      const mode = rec.setup?.mode === 'timed' ? 'timed' : 'wait';
      return {mode, intent: 'practice'};
    },
    /** After the score loads (or when it's already open): bars, hands, mode, tempo. */
    applySetup(rec) {
      const pp = window.pianoPlayer, s = rec.setup || {};
      if (!pp || s.plan) return;
      if (Array.isArray(s.section)) pp.setSection(s.section[0], s.section[1]);
      if (s.hands && pp.getState().hands !== s.hands) pp.setHands(s.hands);
      if (s.mode && pp.getState().mode !== s.mode) pp.setMode(s.mode);
      if (Number.isFinite(s.tempo)) pp.setTempo(s.tempo);
    },
    /** The player was left for a page (or another piece): the step ends. */
    left() {
      const rec = courseStep();
      if (!rec) return;
      if (played) ssSet(REPLAN_KEY, rec.pieceId);
      ssSet(STEP_KEY, null);
      played = false;
    },
  };
}
