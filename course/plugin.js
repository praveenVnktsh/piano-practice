// Dev server only: the course endpoints (docs/superpowers/plans/2026-12-03-piece-first-course.md).
//
//   GET /__course/skills   → the skill profile (src/course/profile.mjs; empty when none yet)
//   PUT /__course/skills   ← profile → {ok: true, profile}; a profile older than the one on disk
//                            gets {ok: false, stale: true, profile} (HTTP 409)
//
// Files live in COURSE_DATA_DIR (default .data): skills.json. See ./store.js.
import {HttpError, MAX_SKILLS_BYTES, dataDir, putSkills, readSkills} from './store.js';

const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
};

function readBody(req, limit) {
  return new Promise((done, fail) => {
    if (Number(req.headers['content-length']) > limit) return fail(new HttpError(413, 'request too large'));
    const chunks = [];
    let size = 0, over = false;
    req.on('data', chunk => {
      if (over) return;
      size += chunk.length;
      if (size > limit) { over = true; chunks.length = 0; fail(new HttpError(413, 'request too large')); }
      else chunks.push(chunk);
    });
    req.on('end', () => { if (!over) done(Buffer.concat(chunks).toString('utf8')); });
    req.on('error', fail);
  });
}

/** Connect-style handler, mounted at /__course. `dir` defaults to COURSE_DATA_DIR / .data at request time. */
export function courseHandler(dir = null) {
  return async (req, res, next) => {
    const path = (req.url || '/').split('?')[0].replace(/\/+$/, '') || '/';
    if (path !== '/skills') return next();
    const where = dir || dataDir();
    try {
      if (req.method === 'GET') return send(res, 200, readSkills(where));
      if (req.method === 'PUT' || req.method === 'POST') {
        if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'send JSON');
        let body;
        try { body = JSON.parse(await readBody(req, MAX_SKILLS_BYTES)); } catch (e) { throw e instanceof HttpError ? e : new HttpError(400, 'not JSON'); }
        const out = putSkills(where, body);
        return send(res, out.ok ? 200 : 409, out);
      }
      return next();
    } catch (e) {
      if (!(e instanceof HttpError)) console.error('[course]', e);
      if (e.status === 413) res.setHeader('connection', 'close');
      send(res, e.status || 500, {error: e instanceof HttpError ? e.message : 'could not save the skill profile'});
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
