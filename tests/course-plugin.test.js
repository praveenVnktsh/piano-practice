// The course's dev-server endpoints (course/plugin.js): the skill profile, courses, .notes
// exercises and planning with Claude, all in a temp COURSE_DATA_DIR (never the real .data/).
import {createServer} from 'node:http';
import {chmodSync, existsSync, mkdtempSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {afterEach, beforeAll, beforeEach, describe, expect, test, vi} from 'vitest';
import {courseHandler} from '../course/plugin.js';
import {emptyProfile} from '../src/course/profile.mjs';

const T = Date.UTC(2026, 11, 1);
let server;
afterEach(() => server?.close());
const serve = dir => serveHandler(courseHandler(dir));
async function serveHandler(handler) {
  server = createServer((req, res) => {
    const next = () => { res.statusCode = 404; res.end('next'); };
    if (req.url.startsWith('/__course')) { req.url = req.url.slice('/__course'.length) || '/'; return handler(req, res, next); }
    next();
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${server.address().port}/__course`;
}
const temp = () => mkdtempSync(join(tmpdir(), 'course-'));
const put = (url, body, type = 'application/json') => fetch(url, {method: 'PUT', headers: {'content-type': type}, body: typeof body === 'string' ? body : JSON.stringify(body)});
const profile = (updatedAt, seen = 3) => ({...emptyProfile(), updatedAt, tags: {'read:treble:E4': {seen, clean: 2}}});

describe('skill profile store (dev server)', () => {
  test('GET on a fresh install is an empty profile; nothing is written', async () => {
    const dir = temp(), url = await serve(dir);
    expect(await (await fetch(url + '/skills')).json()).toEqual(emptyProfile());
    expect(existsSync(join(dir, 'skills.json'))).toBe(false);
  });

  test('PUT stores a newer profile; an older one gets 409 and the stored profile back', async () => {
    const dir = temp(), url = await serve(dir);
    const res = await put(url + '/skills', profile(T));
    expect(res.status).toBe(200);
    expect((await res.json()).profile).toEqual(profile(T));
    expect(JSON.parse(readFileSync(join(dir, 'skills.json'), 'utf8'))).toEqual(profile(T));
    const stale = await put(url + '/skills', profile(T - 5, 9));
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ok: false, stale: true, profile: {updatedAt: T}});
    expect((await put(url + '/skills', profile(T + 5, 4))).status).toBe(200);
    expect((await (await fetch(url + '/skills')).json()).tags['read:treble:E4'].seen).toBe(4);
  });

  test('COURSE_DATA_DIR picks the folder when none is given', async () => {
    const dir = temp();
    const old = process.env.COURSE_DATA_DIR;
    process.env.COURSE_DATA_DIR = dir;
    try {
      const url = await serve(null);
      expect((await put(url + '/skills', profile(T))).status).toBe(200);
      expect(existsSync(join(dir, 'skills.json'))).toBe(true);
    } finally {
      if (old === undefined) delete process.env.COURSE_DATA_DIR; else process.env.COURSE_DATA_DIR = old;
    }
  });

  test('rejects what is not a profile', async () => {
    const dir = temp(), url = await serve(dir);
    expect((await put(url + '/skills', 'not json')).status).toBe(400);
    expect((await put(url + '/skills', [1, 2])).status).toBe(400);
    expect((await put(url + '/skills', {version: 7})).status).toBe(400);
    expect((await put(url + '/skills', {}, 'text/plain')).status).toBe(415);
    expect((await put(url + '/skills', 'x'.repeat(1100 * 1024))).status).toBe(413);
    expect(existsSync(join(dir, 'skills.json'))).toBe(false);
    expect((await fetch(url + '/other')).status).toBe(404); // not ours: next()
  });
});

// ───── courses, .notes exercises, planning with Claude ─────

const course = (updatedAt, extra = {}) => ({version: 1, pieceId: 'swan-lake-theme', createdAt: T, updatedAt, source: 'rules', steps: [], ...extra});
const post = (url, body) => fetch(url, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});

describe('courses store (dev server)', () => {
  test('GET before any course is {course: null}; PUT round-trips; older gets 409', async () => {
    const dir = temp(), url = await serve(dir);
    expect(await (await fetch(url + '/courses/swan-lake-theme')).json()).toEqual({course: null});
    const res = await put(url + '/courses/swan-lake-theme', course(T));
    expect(res.status).toBe(200);
    expect((await res.json()).course).toEqual(course(T));
    expect(JSON.parse(readFileSync(join(dir, 'courses.json'), 'utf8'))).toEqual({version: 1, courses: {'swan-lake-theme': course(T)}});
    expect((await (await fetch(url + '/courses/swan-lake-theme')).json()).course).toEqual(course(T));
    const stale = await put(url + '/courses/swan-lake-theme', course(T - 1, {note: 'old'}));
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ok: false, stale: true, course: {updatedAt: T}});
    expect((await put(url + '/courses/swan-lake-theme', course(T + 1, {note: 'new'}))).status).toBe(200);
    expect((await (await fetch(url + '/courses/swan-lake-theme')).json()).course.note).toBe('new');
  });

  test('ids with colons and slashes are keys, never paths; DELETE removes a course', async () => {
    const dir = temp(), url = await serve(dir);
    const id = 'local/my song:1';
    expect((await put(url + '/courses/' + encodeURIComponent(id), course(T, {pieceId: id}))).status).toBe(200);
    expect((await (await fetch(url + '/courses/' + encodeURIComponent(id))).json()).course.pieceId).toBe(id);
    expect((await fetch(url + '/courses/' + encodeURIComponent(id), {method: 'DELETE'})).status).toBe(200);
    expect(await (await fetch(url + '/courses/' + encodeURIComponent(id))).json()).toEqual({course: null});
  });

  test('rejects what is not a course', async () => {
    const dir = temp(), url = await serve(dir);
    expect((await put(url + '/courses/a', [1])).status).toBe(400);
    expect((await put(url + '/courses/a', {version: 1, pieceId: 'a', steps: []})).status).toBe(400); // no updatedAt
    expect((await put(url + '/courses/a', course(T))).status).toBe(400); // pieceId differs from the URL
    expect((await put(url + '/courses/__proto__', course(T, {pieceId: '__proto__'}))).status).toBe(400);
    expect((await put(url + '/courses/a', course(T, {pieceId: 'a'}), 'text/plain')).status).toBe(415);
    expect((await put(url + '/courses/a', course(T, {pieceId: 'a', big: 'x'.repeat(600 * 1024)}))).status).toBe(413);
    expect(existsSync(join(dir, 'courses.json'))).toBe(false);
  });
});

describe('.notes exercises (dev server)', () => {
  const SOURCE = 'title: Two notes\ntime: 4/4\nkey: 2\n---\nRH: f#5/2 b4 |\nLH: [b2 f#3]/1 |\n';

  test('POST compiles to MusicXML and returns an id; GET serves it', async () => {
    const dir = temp(), url = await serve(dir);
    const res = await post(url + '/notes', {source: SOURCE});
    expect(res.status).toBe(200);
    const {id} = await res.json();
    expect(id).toMatch(/^[0-9a-f]{12}$/);
    expect((await (await post(url + '/notes', {source: SOURCE})).json()).id).toBe(id); // same source, same id
    expect(existsSync(join(dir, 'course-notes', id + '.musicxml'))).toBe(true);
    const xml = await fetch(`${url}/notes/${id}.musicxml`);
    expect(xml.status).toBe(200);
    expect(xml.headers.get('content-type')).toMatch(/xml/);
    const text = await xml.text();
    expect(text).toContain('<score-partwise');
    expect(text).toContain('<fifths>2</fifths>');
  });

  test('bad source → 400 with the compiler message; unknown id → 404', async () => {
    const dir = temp(), url = await serve(dir);
    const bad = await post(url + '/notes', {source: 'RH: c4 d4'});
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toMatch(/---/);
    expect((await post(url + '/notes', {source: 'x'.repeat(4001)})).status).toBe(400);
    expect((await post(url + '/notes', {})).status).toBe(400);
    expect((await fetch(url + '/notes/0123456789ab.musicxml')).status).toBe(404);
    expect((await fetch(url + '/notes/..%2Fskills.musicxml')).status).toBe(404);
  });
});

describe('POST /plan with a fake claude binary', () => {
  const FAKE = fileURLToPath(new URL('./fixtures/fake-claude.mjs', import.meta.url));
  const INPUT = {piece: {id: 'swan-lake-theme', title: 'Swan Lake theme', measureCount: 8}, skills: [], evidence: {}, noticed: {strengths: [], mistakes: []}, history: []};
  const KEYS = ['COURSE_CLAUDE_BIN', 'COURSE_CLAUDE_TIMEOUT_MS', 'FAKE_CLAUDE'];
  let saved;
  beforeAll(() => chmodSync(FAKE, 0o755));
  beforeEach(() => {
    saved = Object.fromEntries(KEYS.map(k => [k, process.env[k]]));
    process.env.COURSE_CLAUDE_BIN = FAKE;
    process.env.COURSE_CLAUDE_TIMEOUT_MS = '10000';
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    vi.restoreAllMocks();
  });
  // The real validateCourse (src/course/steps.mjs) has its own tests; an injected one keeps this about the plumbing.
  const serveWith = (dir, validate) => serveHandler(courseHandler(dir, {validate}));

  test('good → {course, source: "claude"}, checked by the validator with the bar count', async () => {
    process.env.FAKE_CLAUDE = 'good';
    const validate = vi.fn(json => ({ok: true, course: json}));
    const url = await serveWith(temp(), validate);
    const res = await post(url + '/plan', INPUT);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toBe('claude');
    expect(body.course).toMatchObject({pieceId: 'swan-lake-theme', source: 'claude', version: 1});
    expect(body.course.steps).toHaveLength(3);
    expect(body.course.updatedAt).toBeGreaterThan(0);
    expect(validate).toHaveBeenCalledWith(expect.objectContaining({pieceId: 'swan-lake-theme'}), {measureCount: 8});
  });

  test('garbage → 200 {course: null, reason}', async () => {
    process.env.FAKE_CLAUDE = 'garbage';
    const url = await serveWith(temp(), json => ({ok: true, course: json}));
    const res = await post(url + '/plan', INPUT);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({course: null, reason: expect.any(String)});
  });

  test('validator rejects → {course: null}; a request without a piece → 400', async () => {
    process.env.FAKE_CLAUDE = 'good';
    const url = await serveWith(temp(), () => ({ok: false, errors: ['nope']}));
    expect((await (await post(url + '/plan', INPUT)).json()).course).toBe(null);
    expect((await post(url + '/plan', {skills: []})).status).toBe(400);
    expect((await fetch(url + '/plan')).status).toBe(404); // GET is not ours
  });
});
