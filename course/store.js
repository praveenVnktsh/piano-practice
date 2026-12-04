// Dev server only: the course's files in .data/ (gitignored; backups pick up .data/*.json).
//
//   dataDir()                 → COURSE_DATA_DIR or .data (tests point it at a temp dir)
//   readSkills(dir)           → the skill profile (src/course/profile.mjs), or an empty one
//   putSkills(dir, body)      → {ok: true, profile} | {ok: false, stale: true, profile} (the newer one wins)
//
// Written atomically (temp file + rename). Nothing the client sends becomes a path.
import {randomBytes} from 'node:crypto';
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
