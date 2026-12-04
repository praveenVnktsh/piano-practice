// The course's dev-server endpoints (course/plugin.js): the skill profile in COURSE_DATA_DIR/skills.json.
import {createServer} from 'node:http';
import {existsSync, mkdtempSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, describe, expect, test} from 'vitest';
import {courseHandler} from '../course/plugin.js';
import {emptyProfile} from '../src/course/profile.mjs';

const T = Date.UTC(2026, 11, 1);
let server;
afterEach(() => server?.close());
async function serve(dir) {
  const handler = courseHandler(dir);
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
