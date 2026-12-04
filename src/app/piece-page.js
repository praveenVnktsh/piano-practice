// The piece page (#/piece/<id>): what a piece is before you play it, and the way in. The title
// (in the page head), composer and grade; Play — the primary action, the whole piece in the
// player; the ＋ / ✓ Working on toggle (src/collections/); the facts as a programme note (key,
// time, length at tempo, hands and ranges: src/app/piece-facts.mjs, from the score loaded
// off-screen with loadSong); how the practice is going, when there is any. The course is
// optional (docs/superpowers/plans/2026-12-03-piece-first-course.md, Stage 4): "Learn it with a
// course" plans one and `courseSlot` shows its checklist (src/course/checklist.js).
//
// mountPiecePage(node, {library, id, head}) → {destroy(), title, courseSlot, courseButton}, or
// null when the piece isn't in the library (a toast, and back to Pieces).
import './piece-page.css';
import {el, ago} from './dom.js';
import {navigate, playHref} from './router.js';
import {loadSong} from '../song.js';
import {songSource} from './catalog.js';
import {gradeName, lengthText, pieceFacts} from './piece-facts.mjs';
import {canWorkOn, isWorkingOn, setWorkingOn} from '../collections/model.js';
import {collections, loadCollections, updateCollections, CHANGE_EVENT as COLLECTIONS_EVENT} from '../collections/store.js';
import {CHANGE_EVENT, getProgress} from '../progress/store.js';
import {songStats} from '../progress/stats.js';
import {pieceMastery, STATUS_LABEL} from '../progress/mastery.js';
import {mountCourse} from '../course/checklist.js';

const HAND = {r: 'Right hand', l: 'Left hand'};

export async function mountPiecePage(container, {library, id}) {
  await library.ready;
  const entry = library.find(id);
  if (!entry) {
    // Generated pieces (exercises, sight-reading) have no page: they open in the player.
    if (/^(ex|sr|cn):/.test(id)) navigate(playHref(id), {replace: true});
    else {
      library.toast('That piece isn’t in your library — it may have been deleted or renamed.');
      navigate('#/pieces', {replace: true});
    }
    return null;
  }
  let destroyed = false;
  const title = entry.title || 'Untitled';
  const grade = gradeName(entry);

  const byline = el('p', {class: 'pp-byline'},
    entry.composer ? el('span', {class: 'pp-composer', text: entry.composer}) : null,
    grade ? el('span', {class: 'pp-grade', text: grade}) : null);
  const status = el('p', {class: 'pp-status', hidden: true});
  const play = el('a', {class: 'primary-btn pp-play', href: playHref(entry.id), 'aria-label': `Play ${title}`},
    el('span', {class: 'pp-play-icon', 'aria-hidden': 'true', text: '▶'}), el('span', {text: 'Play'}));
  const playNote = el('span', {class: 'pp-play-note', text: 'the whole piece'});
  const wo = canWorkOn(entry.id) ? el('button', {type: 'button', class: 'pp-wo', onclick: () => updateCollections(d => setWorkingOn(d, entry.id, !working()))}) : null;
  // The course (src/course/checklist.js) shows this button when the piece has no course yet.
  const courseButton = el('button', {type: 'button', class: 'pp-course', 'data-course-start': '', hidden: true}, 'Learn it with a course');
  const actions = el('div', {class: 'pp-actions'}, el('div', {class: 'pp-play-wrap'}, play, playNote), wo, courseButton);
  const courseSlot = el('div', {class: 'pp-course-slot'});
  const facts = el('dl', {class: 'pp-facts', 'aria-busy': 'true'});
  const factsNote = el('p', {class: 'pp-facts-note', text: 'Reading the score…'});
  const factsSection = el('section', {class: 'pp-about', 'aria-label': 'About the piece'},
    el('h2', {class: 'pp-section-h', text: 'The piece'}), facts, factsNote);
  const source = entry.kind === 'import' ? 'Imported' + (entry.omr ? ' from a PDF — notes may need checking' : entry.midi ? ' from a MIDI file — unverified' : '')
    : entry.kind === 'local' ? 'Your private library' : null;
  const root = el('article', {class: 'pp', 'data-id': entry.id},
    byline, status, actions, courseSlot, factsSection,
    source ? el('p', {class: 'pp-fine', text: source}) : null);
  container.replaceChildren(root); // (over the shell's "Loading…" card, if it had time to show)

  // ───── Working on ─────
  const working = () => isWorkingOn(collections(), entry.id);
  function renderWorkingOn() {
    if (!wo || destroyed) return;
    const on = working();
    wo.classList.toggle('is-on', on);
    wo.setAttribute('aria-pressed', String(on));
    wo.title = on ? 'In Working on — tap to take it out' : 'Add to Working on, at the top of Pieces';
    wo.replaceChildren(el('span', {class: 'pp-wo-mark', 'aria-hidden': 'true', text: on ? '✓' : '＋'}), el('span', {text: 'Working on'}));
  }
  renderWorkingOn();
  loadCollections().then(renderWorkingOn, () => {});
  window.addEventListener(COLLECTIONS_EVENT, renderWorkingOn);

  // ───── the facts, from the score ─────
  const row = (term, ...value) => el('div', {class: 'pp-fact'}, el('dt', {text: term}), el('dd', {}, ...value));
  const songLoad = Promise.resolve().then(() => loadSong(songSource(entry)));
  songLoad.catch(() => {});
  const course = mountCourse({slot: courseSlot, button: courseButton, entry, song: songLoad});
  songLoad.then(song => {
    if (destroyed) return;
    const f = pieceFacts(song, entry);
    const length = lengthText(f.minutes);
    facts.replaceChildren(
      row('Key', f.key),
      row('Time', f.meter),
      row('Length', el('span', {class: 'pp-bars', text: `${f.bars} bar${f.bars === 1 ? '' : 's'}`}),
        length ? el('span', {class: 'pp-sub', text: `${length} at ♩ = ${f.tempo}`}) : null),
      f.hands ? row('Hands', f.hands) : null,
      ...['r', 'l'].filter(h => f.ranges[h]).map(h => row(HAND[h], el('span', {class: 'pp-range', text: f.ranges[h]}))),
    );
    facts.removeAttribute('aria-busy');
    factsNote.remove();
  }).catch(e => {
    if (destroyed) return;
    facts.removeAttribute('aria-busy');
    factsNote.textContent = `Couldn’t read this score: ${e?.message || e}`;
    factsNote.classList.add('is-error');
  });

  // ───── how the practice is going ─────
  async function renderStatus() {
    try {
      const doc = await getProgress();
      if (destroyed) return;
      const st = songStats(doc).find(s => s.id === entry.id);
      const m = st ? pieceMastery(doc, entry.id, {target: entry.tempo}) : null;
      const word = m?.status ? STATUS_LABEL[m.status] : st?.minutes > 0 ? 'Listened' : null;
      const bits = st ? [st.lastAt ? `last practised ${ago(st.lastAt)}` : null, st.best != null ? `best ${Math.round(st.best)}%` : null,
        m?.review?.isDue ? 'review due' : null].filter(Boolean) : [];
      status.hidden = !word && !bits.length;
      status.className = 'pp-status' + (word ? ' is-' + word.toLowerCase() : '');
      status.replaceChildren(word ? el('span', {class: 'pp-status-word', text: word}) : '', word && bits.length ? ' · ' : '', bits.join(' · '));
    } catch {}
  }
  renderStatus();
  window.addEventListener(CHANGE_EVENT, renderStatus);

  return {
    title,
    courseSlot,
    courseButton,
    destroy() {
      destroyed = true;
      course.destroy();
      window.removeEventListener(COLLECTIONS_EVENT, renderWorkingOn);
      window.removeEventListener(CHANGE_EVENT, renderStatus);
      root.remove();
    },
  };
}
