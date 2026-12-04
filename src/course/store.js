// The course in the browser: load, save, plan, re-plan, and tick off steps
// (docs/superpowers/plans/2026-12-03-piece-first-course.md, Task 14).
//
// Where courses live:
//   on the Mac's dev server → /__course/courses/<pieceId> (.data/courses.json, course/plugin.js)
//   elsewhere (the public site, vite preview) → localStorage 'piano-practice.courses' {[pieceId]: course}
// Planning: on the Mac Claude plans it (POST /__course/plan, ~10–15 s); when Claude is missing, slow
// (60 s), or its course doesn't validate, the built-in rules plan it (./rules.mjs). Elsewhere: rules.
//
//   getCourse(pieceId) → Promise<course | null>
//   saveCourse(course) → Promise<course>            (a newer copy on the Mac wins: that one comes back)
//   deleteCourse(pieceId) → Promise<void>
//   planCourse({score, entry}) → Promise<course>    plans and saves a new course
//   replan(course, {score, entry}) → Promise<course> done steps stay; the rest is planned again; saved
//   markStep(course, stepId, result) → {course, step, done}   pure: a practice result for a step
//   recordStepResult(pieceId, stepId, result) → Promise<{course, step, done} | null>   load, mark, save
//   nextStep(course) → step | null                   the step "Continue" offers
//   scoreOf(song) → {measures, events}              the loaded song in the course's score shape
//   window event 'course:change' (detail: {pieceId, course | null}) after every save or delete
import {pieceSkills} from './skills.mjs';
import {skillEvidence} from './evidence.mjs';
import {noticed} from './profile.mjs';
import {getProfile} from './profile-store.js';
import {rulePlan} from './rules.mjs';
import {STAGES, validateCourse} from './steps.mjs';
import {keyOf} from '../learn/first-look.mjs';
import {getProgress} from '../progress/store.js';
import {onMac} from '../app/mac.js';

const BASE = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/');
const API = BASE + '__course/';
export const LOCAL_KEY = 'piano-practice.courses';
/** sessionStorage: the step the player was opened for, {pieceId, stepId, targetId, title}. */
export const STEP_KEY = 'piano-practice.course-step';
/** sessionStorage: the piece whose course should be re-planned when its page opens next. */
export const REPLAN_KEY = 'piano-practice.course-replan';
export const CHANGE_EVENT = 'course:change';
export const PASS = 90;
export const PLAN_TIMEOUT_MS = 60000;

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const readLocal = () => { try { const v = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null'); return isObj(v) ? v : {}; } catch { return {}; } };
const writeLocal = all => { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(all)); } catch {} };
const courseUrl = id => API + 'courses/' + encodeURIComponent(id);
const changed = (pieceId, course) => { try { window.dispatchEvent(new CustomEvent(CHANGE_EVENT, {detail: {pieceId, course}})); } catch { /* no window */ } };
const timeout = ms => AbortSignal.timeout?.(ms);

// A course from storage is checked again (an old or hand-edited file must not break the page).
function clean(course, measureCount) {
  if (!isObj(course)) return null;
  const v = validateCourse(course, {measureCount, pieceId: course.pieceId, now: course.updatedAt || Date.now()});
  return v.ok ? v.course : null;
}

/** The stored course for a piece, or null. */
export async function getCourse(pieceId) {
  if (onMac()) {
    try {
      const res = await fetch(courseUrl(pieceId), {cache: 'no-store', signal: timeout(6000)});
      if (!res.ok) throw Error(`The dev server answered ${res.status}`);
      return clean((await res.json())?.course);
    } catch (e) { console.warn('Course: using this browser’s copy —', e.message); }
  }
  return clean(readLocal()[pieceId]);
}

/** Saves a course (stamping updatedAt). On the Mac a newer copy there wins and is returned. */
export async function saveCourse(course, {touch = true} = {}) {
  const out = touch ? {...course, updatedAt: Math.max(Date.now(), (course.updatedAt || 0) + 1)} : course;
  if (onMac()) {
    try {
      const res = await fetch(courseUrl(out.pieceId), {method: 'PUT', headers: {'content-type': 'application/json'}, body: JSON.stringify(out), signal: timeout(8000)});
      const json = await res.json().catch(() => null);
      if (res.status === 409 && json?.course) { const theirs = clean(json.course) || out; changed(out.pieceId, theirs); return theirs; }
      if (!res.ok || !json?.ok) throw Error(json?.error || `The dev server answered ${res.status}`);
      changed(out.pieceId, out);
      return out;
    } catch (e) { console.warn('Course: keeping it in this browser —', e.message); }
  }
  const all = readLocal();
  all[out.pieceId] = out;
  writeLocal(all);
  changed(out.pieceId, out);
  return out;
}

export async function deleteCourse(pieceId) {
  if (onMac()) {
    try { await fetch(courseUrl(pieceId), {method: 'DELETE', signal: timeout(6000)}); }
    catch (e) { console.warn('Course: could not delete it on the Mac —', e.message); }
  }
  const all = readLocal();
  if (pieceId in all) { delete all[pieceId]; writeLocal(all); }
  changed(pieceId, null);
}

// ───── planning ─────

/** loadSong's song → the course's score shape (like window.pianoPlayer.score()). */
export function scoreOf(song) {
  return {measures: (song?.measures || []).map(m => ({start: m.start, end: m.end, key: m.key, meter: m.meter})),
    events: (song?.events || []).map(e => ({n: e.n, t: e.t, end: e.end ?? e.t + (e.d || 0), hand: e.hand, id: e.id})),
    tempo: song?.tempo ?? null};
}

function pieceInfo(score, entry) {
  const {fifths, mode} = keyOf(score.measures, score.events);
  const meter = score.measures.find(m => m.meter)?.meter;
  const tempo = [entry.tempo, score.tempo].map(Number).find(v => v > 0) || 80;
  return {id: entry.id, title: entry.title || '', composer: entry.composer || '', fifths, mode,
    time: meter ? [meter.count, meter.unit] : [4, 4], tempo: Math.round(tempo), measureCount: score.measures.length};
}

// Recent results the planner may use: this piece, exercises, sight-reading, course exercises.
function recentHistory(doc, pieceId, course) {
  const rows = (doc?.events || []).filter(e => e?.type === 'practice:result' && typeof e.songId === 'string'
    && (e.songId === pieceId || /^(ex|sr|cn):/.test(e.songId)))
    .slice(-30).map(e => ({songId: e.songId, title: e.title || '', accuracy: e.accuracy, mode: e.mode, tempo: e.tempo, section: e.section, at: e.at}));
  const steps = (course?.steps || []).filter(s => s.done || s.attempts?.length)
    .map(s => ({course: true, stage: s.stage, type: s.type, title: s.title, done: s.done, accuracy: s.result?.accuracy ?? s.attempts?.at(-1)?.accuracy ?? null}));
  return [...rows, ...steps];
}

/** Everything a planner needs about the piece and the student. */
export async function planInputs({score, entry, course = null}) {
  const piece = pieceInfo(score, entry);
  const skills = pieceSkills(score, entry);
  const [profile, doc] = await Promise.all([getProfile().catch(() => null), getProgress().catch(() => null)]);
  const evidence = skillEvidence(profile, skills, doc);
  return {piece, skills, evidence, noticed: profile ? noticed(profile) : {strengths: [], mistakes: []}, history: recentHistory(doc, entry.id, course)};
}

// Notes steps need the Mac to compile their .notes text; one that can't be compiled is left out.
async function compileNotesSteps(course) {
  const steps = [];
  for (const s of course.steps) {
    if (s.type !== 'notes' || s.params.id) { steps.push(s); continue; }
    try {
      const res = await fetch(API + 'notes', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({source: s.params.source}), signal: timeout(10000)});
      const json = await res.json();
      if (!res.ok || !json?.id) throw Error(json?.error || res.status);
      steps.push({...s, params: {...s.params, id: json.id}});
    } catch (e) { console.warn(`Course: left out “${s.title}” (its notes didn’t compile: ${e.message || e})`); }
  }
  return steps.length ? {...course, steps} : null;
}

// Claude's course (Mac only), or null.
async function claudePlan(inputs, remaining) {
  if (!onMac()) return null;
  try {
    const res = await fetch(API + 'plan', {method: 'POST', headers: {'content-type': 'application/json'},
      body: JSON.stringify(remaining ? {...inputs, remaining} : inputs), signal: timeout(PLAN_TIMEOUT_MS)});
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.course) { if (json?.reason) console.info('Course: planned without Claude —', json.reason); return null; }
    const v = validateCourse({...json.course, source: 'claude'}, {measureCount: inputs.piece.measureCount, pieceId: inputs.piece.id});
    if (!v.ok) { console.info('Course: Claude’s plan didn’t check out —', v.errors.slice(0, 3).join('; ')); return null; }
    return await compileNotesSteps(v.course);
  } catch (e) {
    console.info('Course: planned without Claude —', e?.name === 'TimeoutError' ? 'Claude took too long' : e.message || e);
    return null;
  }
}

function freshPlan(inputs, remaining) {
  return claudePlan(inputs, remaining).then(c => c || rulePlan({skills: inputs.skills, evidence: inputs.evidence, piece: inputs.piece}));
}

/** A new course for the piece, saved. */
export async function planCourse({score, entry}) {
  const inputs = await planInputs({score, entry});
  const course = await freshPlan(inputs);
  return saveCourse({...course, pieceId: entry.id});
}

const sameParams = (a, b) => a.type === b.type && JSON.stringify(a.params) === JSON.stringify(b.params);
const kept = s => s.done || (s.type === 'sightread' && s.attempts?.length > 0);

/**
 * Pure: done steps (and sight-reading already tried, which can't be read at first sight again)
 * stay as they are; the fresh plan's steps fill in after them, stage by stage, without repeating
 * a kept step (a repeated sight-reading passage gets a new seed). A finished sight-reading stage
 * gets no new passages.
 */
export function mergeReplan(course, fresh, {measureCount, now = Date.now()} = {}) {
  const keep = course.steps.filter(kept);
  const readDone = keep.some(s => s.stage === 'sightread' && s.done);
  const add = [];
  for (const s of fresh.steps) {
    if (s.done) continue;
    if (s.stage === 'sightread' && readDone) continue;
    let step = {...s, params: {...s.params}};
    if (keep.some(k => sameParams(k, step))) {
      if (step.type !== 'sightread') continue;
      for (let n = 1; keep.some(k => sameParams(k, step)) || add.some(k => sameParams(k, step)); n++) step.params = {...s.params, seed: (s.params.seed + n * 7919) % 2147483646 || 1};
    }
    const {id: _id, done: _d, doneAt: _a, result: _r, attempts: _t, ...rest} = step;
    add.push(rest);
  }
  const order = new Map(STAGES.map((st, i) => [st, i]));
  const steps = [...keep, ...add].map((s, i) => [s, i]).sort((a, b) => order.get(a[0].stage) - order.get(b[0].stage) || a[1] - b[1]).map(([s]) => s);
  const v = validateCourse({...course, source: fresh.source, note: fresh.note, steps, updatedAt: now}, {measureCount, pieceId: course.pieceId, now});
  if (!v.ok) throw Error('The re-planned course didn’t check out: ' + v.errors.join('; '));
  return v.course;
}

/** Plans the steps that aren't done again, with the newest evidence; saved. */
export async function replan(course, {score, entry}) {
  const inputs = await planInputs({score, entry, course});
  const remaining = course.steps.filter(s => !kept(s)).map(({stage, type, title, params}) => ({stage, type, title, params}));
  const fresh = await freshPlan(inputs, remaining);
  // Something else may have ticked a step meanwhile: merge into the latest copy.
  const latest = (await getCourse(course.pieceId)) || course;
  return saveCourse(mergeReplan(latest, fresh, {measureCount: inputs.piece.measureCount}));
}

// ───── steps ─────

/** The step "Continue" offers: the first not done (sight-reading already tried is passed over). */
export function nextStep(course) {
  return course?.steps.find(s => !kept(s)) || null;
}

/**
 * Pure: a practice result {accuracy, …} for a step. Done at ≥ 90 %; sight-reading counts only
 * its first attempt (a passage read twice isn't read at sight), and once one passage of the
 * sight-reading stage is done the stage's others go. Otherwise the attempt is recorded.
 * A done step stays done (its first result kept).
 */
export function markStep(course, stepId, result = {}, {now = Date.now()} = {}) {
  const step = course?.steps.find(s => s.id === stepId);
  if (!step) return {course, step: null, done: false};
  if (step.done) return {course, step, done: true, already: true};
  const accuracy = Number(result.accuracy);
  const firstTry = !(step.attempts?.length);
  const done = Number.isFinite(accuracy) && accuracy >= PASS && (step.type !== 'sightread' || firstTry) || result.complete === true;
  const at = Number.isFinite(result.at) ? result.at : now;
  const updated = done
    ? {...step, done: true, doneAt: at, result: {...result, at}}
    : {...step, attempts: [...(step.attempts || []), {accuracy: Number.isFinite(accuracy) ? Math.round(accuracy) : 0, at}].slice(-10)};
  let steps = course.steps.map(s => (s.id === stepId ? updated : s));
  if (done && step.stage === 'sightread' && step.type === 'sightread') steps = steps.filter(s => s.stage !== 'sightread' || s.done || s.attempts?.length);
  return {course: {...course, steps, updatedAt: Math.max(now, (course.updatedAt || 0) + 1)}, step: updated, done};
}

/** Loads the piece's course, marks the step, saves. null when there's no such course or step. */
export async function recordStepResult(pieceId, stepId, result) {
  const course = await getCourse(pieceId);
  if (!course) return null;
  const out = markStep(course, stepId, result);
  if (!out.step) return null;
  if (out.already) return out;
  const saved = await saveCourse(out.course, {touch: false});
  return {...out, course: saved};
}

/** How far along: {done, total}. */
export const courseProgress = course => ({done: course?.steps.filter(s => s.done).length ?? 0, total: course?.steps.length ?? 0});
