// Dev server only: the course endpoints (docs/superpowers/plans/2026-12-03-piece-first-course.md).
//
//   GET    /__course/skills            → the skill profile (src/course/profile.mjs; empty when none yet)
//   PUT    /__course/skills            ← profile → {ok: true, profile}; a profile older than the one on disk
//                                        gets {ok: false, stale: true, profile} (HTTP 409)
//   GET    /__course/courses/<pieceId> → {course} (null when the piece has none)
//   PUT    /__course/courses/<pieceId> ← course → {ok: true, course}; older updatedAt than on disk → 409
//                                        {ok: false, stale: true, course}
//   DELETE /__course/courses/<pieceId> → {ok: true}
//   POST   /__course/plan              ← {piece, skills, evidence, noticed, history, remaining?}
//                                      → {course, source: 'claude'} or {course: null, reason} (HTTP 200 both:
//                                        the client then plans with its built-in rules)
//   POST   /__course/notes             ← {source: '<.notes text>'} → {id} (compiled to MusicXML)
//   GET    /__course/notes/<id>.musicxml → the compiled MusicXML
//
// Files live in COURSE_DATA_DIR (default .data): skills.json, courses.json, course-notes/. See ./store.js.
// Planning runs the Claude Code CLI (./claude.js): COURSE_CLAUDE_BIN overrides the binary,
// COURSE_CLAUDE_TIMEOUT_MS the 45 s timeout. Claude's course is checked by validateCourse
// (src/course/steps.mjs) when that module is available.
import {planDetailed} from './claude.js';
import {
  HttpError, MAX_COURSE_BYTES, MAX_SKILLS_BYTES, compileNotes, dataDir, deleteCourse, getCourse, putCourse,
  putSkills, readNotes, readSkills,
} from './store.js';

const MAX_PLAN_BYTES = 512 * 1024;
const MAX_NOTES_BYTES = 64 * 1024;

const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
};

function readBody(req, limit) {
  return new Promise((done, fail) => {
    // Too large: read and drop the rest before answering 413, so the client sees the answer
    // instead of a connection reset mid-upload.
    const chunks = [];
    let size = 0, over = Number(req.headers['content-length']) > limit;
    req.on('data', chunk => {
      if (over) return;
      size += chunk.length;
      if (size > limit) { over = true; chunks.length = 0; }
      else chunks.push(chunk);
    });
    req.on('end', () => over ? fail(new HttpError(413, 'request too large')) : done(Buffer.concat(chunks).toString('utf8')));
    req.on('error', fail);
  });
}

async function readJson(req, limit) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'send JSON');
  try { return JSON.parse(await readBody(req, limit)); } catch (e) { throw e instanceof HttpError ? e : new HttpError(400, 'not JSON'); }
}

/** validateCourse + STEP_SCHEMA_DOC from src/course/steps.mjs, loaded on first use; {} until it exists. */
// A computed URL keeps Vite's config bundler (esbuild) from inlining it, or failing while it's missing.
const STEPS_MODULE = new URL('../src/course/steps.mjs', import.meta.url).href;
let steps = null;
async function loadSteps() {
  if (steps) return steps;
  try {
    const mod = await import(/* @vite-ignore */ STEPS_MODULE);
    steps = {validate: mod.validateCourse, schemaDoc: mod.STEP_SCHEMA_DOC};
    return steps;
  } catch (e) {
    console.warn('[course] src/course/steps.mjs not available; Claude\'s courses are not validated:', e.message);
    return {};
  }
}

async function plan(req, res, validateOpt) {
  const input = await readJson(req, MAX_PLAN_BYTES);
  if (!input || typeof input !== 'object' || Array.isArray(input) || !input.piece || typeof input.piece !== 'object' || typeof input.piece.id !== 'string') {
    throw new HttpError(400, 'send {piece: {id, …}, skills, evidence, noticed, history}');
  }
  const loaded = validateOpt === undefined ? await loadSteps() : {validate: validateOpt};
  const t0 = Date.now();
  const {course, reason} = await planDetailed(input, {validate: loaded.validate || null, schemaDoc: loaded.schemaDoc || null});
  if (!course) return send(res, 200, {course: null, reason});
  const now = Date.now();
  const out = {...course, version: 1, pieceId: input.piece.id, source: 'claude', createdAt: course.createdAt || now, updatedAt: now};
  console.info(`[course] Claude planned ${out.steps?.length ?? 0} steps for ${input.piece.id} in ${((now - t0) / 1000).toFixed(1)} s`);
  return send(res, 200, {course: out, source: 'claude'});
}

/**
 * Connect-style handler, mounted at /__course. `dir` defaults to COURSE_DATA_DIR / .data at request time.
 * `validate` (tests): the course validator for /plan; leave undefined to use src/course/steps.mjs, null for none.
 */
export function courseHandler(dir = null, {validate} = {}) {
  return async (req, res, next) => {
    const path = (req.url || '/').split('?')[0].replace(/\/+$/, '') || '/';
    const where = dir || dataDir();
    try {
      if (path === '/skills') {
        if (req.method === 'GET') return send(res, 200, readSkills(where));
        if (req.method === 'PUT' || req.method === 'POST') {
          const out = putSkills(where, await readJson(req, MAX_SKILLS_BYTES));
          return send(res, out.ok ? 200 : 409, out);
        }
        return next();
      }
      const courseMatch = path.match(/^\/courses\/([^/]+)$/);
      if (courseMatch) {
        let id;
        try { id = decodeURIComponent(courseMatch[1]); } catch { throw new HttpError(400, 'bad piece id'); }
        if (req.method === 'GET') return send(res, 200, {course: getCourse(where, id)});
        if (req.method === 'PUT') {
          const out = putCourse(where, id, await readJson(req, MAX_COURSE_BYTES));
          return send(res, out.ok ? 200 : 409, out);
        }
        if (req.method === 'DELETE') return send(res, 200, deleteCourse(where, id));
        return next();
      }
      if (path === '/plan' && req.method === 'POST') return await plan(req, res, validate);
      if (path === '/notes' && req.method === 'POST') {
        const body = await readJson(req, MAX_NOTES_BYTES);
        return send(res, 200, await compileNotes(where, body?.source));
      }
      const notesMatch = path.match(/^\/notes\/([^/]+)\.musicxml$/);
      if (notesMatch && (req.method === 'GET' || req.method === 'HEAD')) {
        const xml = readNotes(where, notesMatch[1]);
        if (xml == null) return send(res, 404, {error: 'no such exercise'});
        res.statusCode = 200;
        res.setHeader('content-type', 'application/vnd.recordare.musicxml+xml; charset=utf-8');
        res.setHeader('cache-control', 'no-store');
        return res.end(req.method === 'HEAD' ? undefined : xml);
      }
      return next();
    } catch (e) {
      if (!(e instanceof HttpError)) console.error('[course]', e);
      if (e.status === 413) res.setHeader('connection', 'close');
      send(res, e.status || 500, {error: e instanceof HttpError ? e.message : 'the course server failed; see the dev-server console'});
    }
  };
}

export function course({dir = null} = {}) {
  return {
    name: 'course',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__course', courseHandler(dir));
    },
  };
}
