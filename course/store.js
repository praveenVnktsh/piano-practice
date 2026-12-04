// Dev server only: the course's files in .data/ (gitignored; backups pick up .data/*.json).
//
//   dataDir()                 → COURSE_DATA_DIR or .data (tests point it at a temp dir)
//   readSkills(dir)           → the skill profile (src/course/profile.mjs), or an empty one
//   putSkills(dir, body)      → {ok: true, profile} | {ok: false, stale: true, profile} (the newer one wins)
//   readCourses(dir)          → courses.json {version: 1, courses: {[pieceId]: course}}
//   getCourse(dir, pieceId)   → the course or null
//   putCourse(dir, pieceId, course) → {ok: true, course} | {ok: false, stale: true, course} (newer updatedAt wins)
//   deleteCourse(dir, pieceId) → {ok: true}
//   compileNotes(dir, source) → Promise<{id}>: `.notes` text compiled to course-notes/<id>.musicxml (id = hash of source)
//   readNotes(dir, id)        → that MusicXML, or null
//
// Written atomically (temp file + rename). Nothing the client sends becomes a path.
import {createHash, randomBytes} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {emptyProfile, normalizeProfile} from '../src/course/profile.mjs';

export const SKILLS_FILE = 'skills.json';
export const MAX_SKILLS_BYTES = 1024 * 1024;

export const dataDir = () => resolve(process.env.COURSE_DATA_DIR || '.data');

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function readSkills(dir = dataDir()) {
  const path = join(dir, SKILLS_FILE);
  if (!existsSync(path)) return emptyProfile();
  try { return normalizeProfile(JSON.parse(readFileSync(path, 'utf8'))); }
  catch { throw new HttpError(500, `${SKILLS_FILE} is not valid JSON; fix or remove it`); }
}

function writeAtomic(dir, name, text) {
  mkdirSync(dir, {recursive: true});
  const tmp = join(dir, `.tmp-${process.pid}-${randomBytes(6).toString('hex')}`);
  try {
    writeFileSync(tmp, text);
    renameSync(tmp, join(dir, name));
  } catch (e) {
    rmSync(tmp, {force: true});
    throw e;
  }
}

/** Stores a profile unless the one on disk is newer. */
export function putSkills(dir, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'send a profile object');
  if (body.version !== 1) throw new HttpError(400, 'unknown profile version');
  const profile = normalizeProfile(body);
  const current = readSkills(dir);
  if ((current.updatedAt || 0) > (profile.updatedAt || 0)) return {ok: false, stale: true, profile: current};
  writeAtomic(dir, SKILLS_FILE, JSON.stringify(profile) + '\n');
  return {ok: true, profile};
}

// ───── courses: courses.json {version: 1, courses: {[pieceId]: course}} ─────

export const COURSES_FILE = 'courses.json';
export const MAX_COURSE_BYTES = 512 * 1024;
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** A piece id is a key in courses.json, never a path; it still has to be sane. */
export function checkPieceId(id) {
  if (typeof id !== 'string' || !id || id.length > 200 || BAD_KEYS.has(id) || [...id].some(c => c.charCodeAt(0) < 32)) throw new HttpError(400, 'bad piece id');
  return id;
}

export function readCourses(dir = dataDir()) {
  const path = join(dir, COURSES_FILE);
  if (!existsSync(path)) return {version: 1, courses: {}};
  let doc;
  try { doc = JSON.parse(readFileSync(path, 'utf8')); }
  catch { throw new HttpError(500, `${COURSES_FILE} is not valid JSON; fix or remove it`); }
  const courses = doc && typeof doc.courses === 'object' && !Array.isArray(doc.courses) ? doc.courses : {};
  return {version: 1, courses};
}

export function getCourse(dir, pieceId) {
  const {courses} = readCourses(dir);
  return Object.hasOwn(courses, checkPieceId(pieceId)) ? courses[pieceId] : null;
}

/** Stores a piece's course unless the one on disk is newer (then {ok: false, stale: true, course}). */
export function putCourse(dir, pieceId, body) {
  checkPieceId(pieceId);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'send a course object');
  if (body.version !== 1) throw new HttpError(400, 'unknown course version');
  if (!Number.isFinite(body.updatedAt)) throw new HttpError(400, 'a course needs updatedAt');
  if (body.pieceId !== pieceId) throw new HttpError(400, 'the course is for another piece');
  if (!Array.isArray(body.steps)) throw new HttpError(400, 'a course needs steps');
  const doc = readCourses(dir);
  const current = Object.hasOwn(doc.courses, pieceId) ? doc.courses[pieceId] : null;
  if (current && (current.updatedAt || 0) > body.updatedAt) return {ok: false, stale: true, course: current};
  doc.courses[pieceId] = body;
  writeAtomic(dir, COURSES_FILE, JSON.stringify(doc) + '\n');
  return {ok: true, course: body};
}

export function deleteCourse(dir, pieceId) {
  checkPieceId(pieceId);
  const doc = readCourses(dir);
  if (!Object.hasOwn(doc.courses, pieceId)) return {ok: true};
  delete doc.courses[pieceId];
  writeAtomic(dir, COURSES_FILE, JSON.stringify(doc) + '\n');
  return {ok: true};
}

// ───── .notes exercises a course asks for: course-notes/<id>.musicxml ─────

export const NOTES_DIR = 'course-notes';
export const MAX_NOTES_SOURCE = 4000;

// Loaded on first use, by a computed URL: vite.config.js imports this file and Vite bundles the
// config with esbuild, which can't take the compiler's #! line.
const NOTES_COMPILER = new URL('../tools/notes2musicxml.mjs', import.meta.url).href;

/** Compiles `.notes` text to MusicXML once; the id is a short hash of the source. */
export async function compileNotes(dir, source) {
  if (typeof source !== 'string' || !source.trim()) throw new HttpError(400, 'send {source: "<.notes text>"}');
  if (source.length > MAX_NOTES_SOURCE) throw new HttpError(400, `.notes source is longer than ${MAX_NOTES_SOURCE} characters`);
  const id = createHash('sha256').update(source).digest('hex').slice(0, 12);
  const folder = join(dir, NOTES_DIR);
  if (existsSync(join(folder, `${id}.musicxml`))) return {id};
  const {parseNotes, toMusicXML} = await import(/* @vite-ignore */ NOTES_COMPILER);
  let xml;
  try { xml = toMusicXML(parseNotes(source, 'exercise'), 'exercise'); }
  catch (e) { throw new HttpError(400, e.message); }
  writeAtomic(folder, `${id}.musicxml`, xml);
  return {id};
}

/** The compiled MusicXML for an id, or null. */
export function readNotes(dir, id) {
  if (!/^[0-9a-f]{12}$/.test(id)) return null;
  const path = join(dir, NOTES_DIR, `${id}.musicxml`);
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}
