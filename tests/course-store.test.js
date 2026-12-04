// @vitest-environment jsdom
// The course store in the browser (src/course/store.js): ticking steps off, re-planning that keeps
// what's done, the Mac (Claude, with the rules when it can't) and the static site (rules, localStorage).
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';
import {swanLake, SWAN_ENTRY} from './course-fixtures.js';

const where = vi.hoisted(() => ({mac: false}));
vi.mock('../src/app/mac.js', () => ({onMac: () => where.mac, isStaticOrigin: () => !where.mac}));
vi.mock('../src/course/profile-store.js', () => ({getProfile: async () => ({version: 1, updatedAt: 0, tags: {}, confusions: {}, timing: {n: 0, meanMs: 0}})}));
vi.mock('../src/progress/store.js', () => ({getProgress: async () => ({events: []})}));

const store = await import('../src/course/store.js');
const {rulePlan} = await import('../src/course/rules.mjs');
const {pieceSkills} = await import('../src/course/skills.mjs');

const score = swanLake();
const course = () => rulePlan({skills: pieceSkills(score, SWAN_ENTRY), evidence: {}, piece: {id: SWAN_ENTRY.id, measureCount: 8, tempo: 66, fifths: 2, mode: 'minor'}, now: 1000});

const mem = new Map();
const localStorage = {getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k)};
beforeEach(() => { mem.clear(); where.mac = false; vi.stubGlobal('localStorage', localStorage); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('markStep', () => {
  test('≥ 90 % ticks a step off; under 90 % records the attempt', () => {
    const c = course();
    const first = c.steps[0];
    const miss = store.markStep(c, first.id, {accuracy: 72, at: 5}, {now: 5});
    expect(miss.done).toBe(false);
    expect(miss.step.attempts).toEqual([{accuracy: 72, at: 5}]);
    const hit = store.markStep(miss.course, first.id, {accuracy: 96, at: 6}, {now: 6});
    expect(hit.done).toBe(true);
    expect(hit.step).toMatchObject({done: true, doneAt: 6, result: {accuracy: 96}});
    expect(hit.course.updatedAt).toBeGreaterThan(c.updatedAt);
    expect(store.nextStep(hit.course).id).toBe(c.steps[1].id);
    // Done stays done: a later, worse result doesn't undo it.
    const again = store.markStep(hit.course, first.id, {accuracy: 40});
    expect(again).toMatchObject({done: true, already: true});
    expect(again.course).toBe(hit.course);
  });

  test('sight-reading: only the first attempt can finish it; a clean one ends the stage', () => {
    const c = course();
    const [a, b] = c.steps.filter(s => s.stage === 'sightread');
    const missed = store.markStep(c, a.id, {accuracy: 70});
    const second = store.markStep(missed.course, a.id, {accuracy: 100});
    expect(second.done).toBe(false); // read twice isn't read at sight
    expect(store.nextStep(second.course)?.id).not.toBe(a.id); // tried: Continue moves on
    const clean = store.markStep(second.course, b.id, {accuracy: 92});
    expect(clean.done).toBe(true);
    expect(clean.course.steps.filter(s => s.stage === 'sightread').map(s => s.id)).toEqual([a.id, b.id]);
    const fresh = store.markStep(c, a.id, {accuracy: 95});
    expect(fresh.course.steps.filter(s => s.stage === 'sightread').map(s => s.id)).toEqual([a.id]); // the other passage goes
  });

  test('a plan step is done when its plan is complete; an unknown step changes nothing', () => {
    const c = course();
    const plan = c.steps.find(s => s.type === 'plan');
    expect(store.markStep(c, plan.id, {complete: true}).done).toBe(true);
    expect(store.markStep(c, 'nope', {accuracy: 100})).toMatchObject({step: null, done: false});
  });
});

describe('mergeReplan', () => {
  test('done steps stay exactly as they were; the rest comes from the fresh plan', () => {
    let c = course();
    c = store.markStep(c, c.steps[0].id, {accuracy: 95, at: 7}).course;
    const doneStep = c.steps[0];
    const fresh = {...course(), source: 'claude', note: 'n', steps: course().steps.slice(1, 3).concat(course().steps.at(-1))};
    const out = store.mergeReplan(c, fresh, {measureCount: 8});
    expect(out.steps[0]).toEqual(doneStep);
    expect(out.source).toBe('claude');
    expect(out.steps.filter(s => s.done)).toHaveLength(1);
    expect(new Set(out.steps.map(s => s.id)).size).toBe(out.steps.length);
    expect(out.steps.at(-1).type).toBe('plan');
  });

  test('a done step is not planned twice; a tried passage comes back with a new seed', () => {
    let c = course();
    const check = c.steps.find(s => s.stage === 'check' && s.type === 'sightread');
    c = store.markStep(c, c.steps[0].id, {accuracy: 99}).course;
    c = store.markStep(c, check.id, {accuracy: 60}).course;
    const out = store.mergeReplan(c, course(), {measureCount: 8});
    expect(out.steps.filter(s => s.type === 'exercise' && s.params.type === 'scale')).toHaveLength(1);
    const reads = out.steps.filter(s => s.stage === 'check' && s.type === 'sightread');
    expect(reads).toHaveLength(2);
    expect(reads[0]).toMatchObject({id: check.id, attempts: [{accuracy: 60}]});
    expect(reads[1].params.seed).not.toBe(reads[0].params.seed);
  });
});

describe('static site', () => {
  test('plans with the rules (no request) and keeps courses in localStorage', async () => {
    const fetch = vi.fn(() => Promise.reject(Error('no network')));
    vi.stubGlobal('fetch', fetch);
    const c = await store.planCourse({score, entry: SWAN_ENTRY});
    expect(c).toMatchObject({pieceId: SWAN_ENTRY.id, source: 'rules'});
    expect(fetch).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(store.LOCAL_KEY))[SWAN_ENTRY.id].steps).toHaveLength(c.steps.length);
    expect((await store.getCourse(SWAN_ENTRY.id)).steps.map(s => s.id)).toEqual(c.steps.map(s => s.id));

    const r = await store.recordStepResult(SWAN_ENTRY.id, c.steps[0].id, {accuracy: 93});
    expect(r.done).toBe(true);
    const re = await store.replan(r.course, {score, entry: SWAN_ENTRY});
    expect(re.steps[0]).toEqual(r.course.steps[0]);
    await store.deleteCourse(SWAN_ENTRY.id);
    expect(await store.getCourse(SWAN_ENTRY.id)).toBeNull();
  });
});

describe('on the Mac', () => {
  const json = (body, status = 200) => Promise.resolve(new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}}));

  test('Claude’s course is used and saved on the dev server', async () => {
    where.mac = true;
    const claude = {...course(), source: 'claude', note: 'From Claude', steps: course().steps.slice(0, 3).concat(course().steps.at(-1))};
    const calls = [];
    vi.stubGlobal('fetch', vi.fn((url, opts = {}) => {
      calls.push([opts.method || 'GET', String(url)]);
      if (String(url).endsWith('/__course/plan')) return json({course: claude, source: 'claude'});
      if (opts.method === 'PUT') return json({ok: true, course: JSON.parse(opts.body)});
      return json({course: null});
    }));
    const c = await store.planCourse({score, entry: SWAN_ENTRY});
    expect(c.source).toBe('claude');
    expect(c.steps).toHaveLength(4);
    expect(calls.map(c => c[0] + ' ' + c[1].replace(/^.*__course/, ''))).toEqual(['POST /plan', 'PUT /courses/swan-lake-theme']);
    expect(localStorage.getItem(store.LOCAL_KEY)).toBeNull();
  });

  test('no course from Claude (or an invalid one) → the rules', async () => {
    where.mac = true;
    for (const answer of [{course: null, reason: 'claude not found'}, {course: {steps: [{stage: 'nope'}]}}]) {
      vi.stubGlobal('fetch', vi.fn((url, opts = {}) => (String(url).endsWith('/plan') ? json(answer)
        : opts.method === 'PUT' ? json({ok: true, course: JSON.parse(opts.body)}) : json({course: null}))));
      expect((await store.planCourse({score, entry: SWAN_ENTRY})).source).toBe('rules');
    }
  });

  test('a newer copy on the Mac wins over a save (409)', async () => {
    where.mac = true;
    const theirs = {...course(), note: 'theirs', updatedAt: 9e12};
    vi.stubGlobal('fetch', vi.fn(() => json({ok: false, stale: true, course: theirs}, 409)));
    const out = await store.saveCourse(course());
    expect(out.note).toBe('theirs');
  });

  test('the dev server down: courses fall back to this browser', async () => {
    where.mac = true;
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(Error('offline'))));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const c = await store.planCourse({score, entry: SWAN_ENTRY});
    expect(c.source).toBe('rules');
    expect((await store.getCourse(SWAN_ENTRY.id)).steps).toHaveLength(c.steps.length);
  });
});
