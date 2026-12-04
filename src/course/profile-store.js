// The skill profile in the browser: learns from every session the player reports.
//
// The player emits `practice:notes` when a session ends (src/player.js: what was played, in
// every mode). For the song on screen, ./recorder.mjs turns it into per-note outcomes and
// ./profile.mjs folds them into the profile, which is saved:
//   on the Mac's dev server → /__course/skills (.data/skills.json, course/plugin.js)
//   elsewhere (the public site, vite preview) → localStorage 'piano-practice.skills'
//
//   startProfileTracking()  once, from the app shell (src/app/index.js)
//   getProfile() → Promise<profile>
//   window event 'skills:change' (detail: profile) after each saved session
import {outcomes} from './recorder.mjs';
import {emptyProfile, foldSession, normalizeProfile} from './profile.mjs';
import {keyOf} from '../learn/first-look.mjs';
import {onMac} from '../app/mac.js';

const BASE = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/');
const API = BASE + '__course/skills';
export const LOCAL_KEY = 'piano-practice.skills';
export const CHANGE_EVENT = 'skills:change';

const readLocal = () => { try { return normalizeProfile(JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null')); } catch { return emptyProfile(); } };
const writeLocal = p => { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(p)); } catch {} };

async function fetchServer() {
  const res = await fetch(API, {cache: 'no-store', signal: AbortSignal.timeout?.(6000)});
  if (!res.ok) throw Error(`The dev server answered ${res.status}`);
  return normalizeProfile(await res.json());
}
async function putServer(p) {
  const res = await fetch(API, {method: 'PUT', headers: {'content-type': 'application/json'}, body: JSON.stringify(p), signal: AbortSignal.timeout?.(8000)});
  const json = await res.json().catch(() => null);
  if (res.status === 409 && json?.profile) return {stale: true, profile: normalizeProfile(json.profile)};
  if (!res.ok || !json?.ok) throw Error(json?.error || `The dev server answered ${res.status}`);
  return {profile: normalizeProfile(json.profile)};
}

/** The stored profile (the Mac's when there is one, else this browser's). */
export async function getProfile() {
  if (onMac()) { try { return await fetchServer(); } catch { /* fall back to this browser */ } }
  return readLocal();
}

// Folds one session into the stored profile; on the Mac a newer profile from another device
// (409) gets this session folded in again.
async function record(fold) {
  if (onMac()) {
    try {
      let p = fold(await fetchServer());
      for (let tries = 0; tries < 2; tries++) {
        const r = await putServer(p);
        if (!r.stale) return r.profile;
        p = fold(r.profile);
      }
      return p;
    } catch (e) { console.warn('Skill profile: keeping it in this browser —', e.message); }
  }
  const p = fold(readLocal());
  writeLocal(p);
  return p;
}

let started = false, queue = Promise.resolve();

export function startProfileTracking() {
  if (started) return;
  started = true;
  window.addEventListener('practice:notes', e => {
    const detail = e.detail;
    const player = window.pianoPlayer;
    if (!detail || !player?.score || player.getState?.().songId !== detail.songId) return;
    const score = player.score();
    if (!score) return;
    const out = outcomes(detail, score);
    if (!out.length) return;
    const {fifths} = keyOf(score.measures, score.events);
    const fold = p => foldSession(p, out, score, {at: Number.isFinite(detail.at) ? detail.at : Date.now(), fifths});
    queue = queue.then(() => record(fold)).then(p => {
      try { window.dispatchEvent(new CustomEvent(CHANGE_EVENT, {detail: p})); } catch { /* no window */ }
    }, err => console.warn('Skill profile not saved:', err));
  });
}
