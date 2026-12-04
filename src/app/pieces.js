// Pieces (#/pieces): the home. One list, easiest → hardest (src/app/difficulty.mjs: grade, then
// length, then title), set like a concert programme. "Working on" — the student's one personal
// folder (src/collections/, stored as `favourites`) — comes first: compact rows in the student's
// own order (drag the grip, or ↑ ↓). Then every bundled and private piece, then "Your songs" (the
// scores the student imported), each with Remove. A search box narrows everything at once.
//
// Each row opens the piece's page (pieceHref; Stage 2 — until then the shell sends it on to the
// player) and has a ▶ that opens the whole piece in the player straight away, plus the ＋ / ✓
// Working on toggle. Repertoire status (learning / secure / polished / maintained,
// src/progress/mastery.js) is set in small caps beside each piece. At the foot: the "Piano & iPad"
// card on the Mac (src/app/ipad-link.js) and the Add-to-Home-Screen hint on an iPad.
// mountPieces(container, {library, head}) → {destroy()}.
import './pieces.css';
import {el, icon, fold, DIFFICULTY, ago} from './dom.js';
import {pieceHref, playHref} from './router.js';
import {sortByDifficulty, difficultyRank} from './difficulty.mjs';
import {mountIpadLink} from './ipad-link.js';
import {mountInstallHint} from '../pwa/install-hint.js';
import {CHANGE_EVENT, getProgress} from '../progress/store.js';
import {songStats} from '../progress/stats.js';
import {pieceMastery, STATUS_LABEL} from '../progress/mastery.js';
import {canWorkOn, composerKey, isWorkingOn, moveWorkingOn, setWorkingOn, workingOn} from '../collections/model.js';
import {collections, loadCollections, updateCollections, CHANGE_EVENT as COLLECTIONS_EVENT} from '../collections/store.js';

const SEARCH_KEY = 'piano-practice.pieces.search';
const GRADE_NAME = g => (g === 0 ? 'Beginner' : `Grade ${g}`);
const ssGet = k => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } };
const ssSet = (k, v) => { try { v ? sessionStorage.setItem(k, v) : sessionStorage.removeItem(k); } catch {} };

function fineprint(entry, where) {
  if (entry.kind === 'import') {
    const when = entry.added ? new Date(entry.added).toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'}) : '';
    const how = entry.omr ? 'Recognised from a PDF — notes may need checking'
      : entry.midi ? 'From a MIDI file — unverified' + (entry.view === 'falling' ? ', best in falling notes' : '')
      : 'Imported';
    return [how + (when ? ' ' + when : ''), where === 'mac' ? 'saved on your Mac' : 'saved in this browser'].join(' · ');
  }
  if (entry.kind === 'local') return 'Your private library';
  return '';
}

export function mountPieces(container, {library, head}) {
  let stats = new Map(), mastery = new Map(), doc = null, confirming = null, destroyed = false;
  const root = el('div', {class: 'pc'});
  const search = el('input', {type: 'search', class: 'pc-search-input', placeholder: 'Search by title or composer', 'aria-label': 'Search pieces', autocomplete: 'off', spellcheck: 'false'});
  search.value = ssGet(SEARCH_KEY);
  const searchBox = el('label', {class: 'pc-search'}, icon('search'), search);
  const list = el('div', {class: 'pc-list'});
  const foot = el('div', {class: 'pc-foot'});
  root.append(searchBox, list, foot);
  container.append(root);
  const ipad = mountIpadLink(foot);
  const hint = mountInstallHint(foot);

  head?.append(el('button', {type: 'button', class: 'text-btn pc-import', 'aria-haspopup': 'dialog', onclick: () => library.importScore()}, 'Import a score'));

  search.addEventListener('input', () => { ssSet(SEARCH_KEY, search.value.trim()); render(); });
  search.addEventListener('keydown', e => {
    if (e.key === 'Escape' && search.value) { search.value = ''; ssSet(SEARCH_KEY, ''); render(); e.stopPropagation(); }
    if (e.key === 'ArrowDown') { list.querySelector('.pc-row')?.focus(); e.preventDefault(); }
  });
  list.addEventListener('keydown', e => {
    if (e.key === 'Escape' && confirming) { confirming = null; render(); }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if (!e.target.classList?.contains('pc-row')) return;
    const rows = [...list.querySelectorAll('.pc-row')];
    const i = rows.indexOf(document.activeElement);
    if (i < 0) return;
    const next = rows[i + (e.key === 'ArrowDown' ? 1 : -1)];
    (next || (e.key === 'ArrowUp' ? search : null))?.focus();
    e.preventDefault();
  });

  const allEntries = () => { const {bundled, local, imports} = library.entries; return [...bundled, ...local, ...imports]; };
  const entryById = id => allEntries().find(e => e.id === id);
  const working = id => isWorkingOn(collections(), id);
  const gradeLabel = e => (Number.isInteger(e.grade) ? GRADE_NAME(e.grade) : DIFFICULTY[e.difficulty] || null);
  const playLink = (id, title) => el('a', {class: 'pc-play', href: playHref(id), 'aria-label': `Play ${title}`, title: 'Play the whole piece'}, el('span', {'aria-hidden': 'true', text: '▶'}));

  // ───── one piece in the list ─────
  function work(entry) {
    const where = library.entries.importsWhere;
    const title = entry.title || 'Untitled';
    if (confirming === entry.id) {
      return el('li', {class: 'pc-work confirming', 'data-id': entry.id},
        el('div', {class: 'pc-confirm', role: 'group', 'aria-label': 'Confirm removal'},
          el('span', {}, 'Remove ', el('em', {text: title}), '?'),
          el('button', {type: 'button', class: 'text-btn danger', onclick: async () => { confirming = null; await library.removeImport(entry); render(); }}, 'Remove'),
          el('button', {type: 'button', class: 'text-btn', onclick: () => { confirming = null; render(); focusRow(entry.id, '.pc-del'); }}, 'Keep')));
    }
    const st = stats.get(entry.id);
    const m = mastery.get(entry.id);
    const status = m?.status ? STATUS_LABEL[m.status] : st?.minutes > 0 ? 'Listened' : null;
    const due = m?.review?.isDue ? 'review due' : null;
    const tempo = m?.bestCleanTempo && m.target && m.status !== 'polished' && m.status !== 'maintained' ? `♩ = ${m.bestCleanTempo} of ${m.target}` : null;
    const quiet = st ? [st.lastAt ? `last practised ${ago(st.lastAt)}` : null, tempo || (st.best != null ? `best ${Math.round(st.best)}%` : null), due].filter(Boolean).join(' · ') : '';
    const grade = gradeLabel(entry);
    const fine = fineprint(entry, where);
    const on = working(entry.id);
    return el('li', {class: 'pc-work', 'data-id': entry.id, 'data-grade': String(Math.floor(difficultyRank(entry) / 100))},
      el('a', {class: 'pc-row', href: pieceHref(entry.id), title: entry.sourceUrl || null},
        el('span', {class: 'pc-line'},
          el('span', {class: 'pc-title'}, el('span', {class: 'pc-title-text', text: title}),
            entry.composer ? el('span', {class: 'pc-by', text: composerKey(entry.composer)}) : null),
          el('span', {class: 'pc-leader', 'aria-hidden': 'true'}),
          grade ? el('span', {class: 'pc-diff', text: grade}) : null),
        status || quiet ? el('span', {class: 'pc-status' + (status ? ' is-' + status.toLowerCase() : '')},
          status ? el('span', {class: 'pc-status-word', text: status}) : null,
          status && quiet ? ' · ' : null, quiet) : null,
        fine ? el('span', {class: 'pc-fine', text: fine}) : null),
      el('span', {class: 'pc-acts'},
        playLink(entry.id, title),
        canWorkOn(entry.id) ? el('button', {type: 'button', class: 'pc-wo' + (on ? ' is-on' : ''), 'aria-pressed': String(on), 'aria-label': `Working on ${title}`,
          title: on ? 'In Working on — tap to take it out' : 'Add to Working on',
          onclick: () => { updateCollections(d => setWorkingOn(d, entry.id, !on)); }}, on ? '✓' : '＋') : null,
        entry.kind === 'import' ? el('button', {type: 'button', class: 'pc-del', 'aria-label': `Remove ${title}`, onclick: () => { confirming = entry.id; render(); focusRow(entry.id, '.text-btn'); }}, 'Remove') : null));
  }
  const focusRow = (id, sel) => list.querySelector(`.pc-work[data-id="${CSS.escape(id)}"] ${sel}`)?.focus();

  // ───── Working on: the student's folder, first ─────
  function workingSection() {
    const all = workingOn(collections());
    const ids = all.filter(id => entryById(id));
    return el('section', {class: 'pc-section pc-working', 'aria-labelledby': 'pc-working-h'},
      el('div', {class: 'pc-working-head'},
        el('h2', {class: 'pc-working-h', id: 'pc-working-h', text: 'Working on'}),
        ids.length ? el('span', {class: 'pc-coll-n', text: `${ids.length} piece${ids.length === 1 ? '' : 's'}`}) : null),
      ids.length
        ? itemList(ids, {
          move: (from, to) => updateCollections(d => moveWorkingOn(d, all.indexOf(ids[from]), all.indexOf(ids[to]))),
          remove: id => updateCollections(d => setWorkingOn(d, id, false)),
        })
        : el('p', {class: 'pc-empty small pc-working-empty', text: 'Nothing here yet — tap ＋ beside a piece to start working on it.'}));
  }

  // The pieces in Working on, in the student's order: drag the grip (or use ↑ ↓) to reorder.
  function itemList(ids, opts) {
    const ol = el('ol', {class: 'pc-citems', role: 'list'});
    ids.forEach((id, i) => {
      const e = entryById(id);
      const title = e?.title || 'Untitled';
      const st = mastery.get(id)?.status;
      const li = el('li', {class: 'pc-citem', 'data-id': id},
        el('span', {class: 'pc-grip', 'aria-hidden': 'true', title: 'Drag to reorder'}),
        el('span', {class: 'pc-cnum', 'aria-hidden': 'true', text: String(i + 1)}),
        el('a', {class: 'pc-clink', href: pieceHref(id)}, el('span', {class: 'pc-ctitle', text: title}), e?.composer ? el('span', {class: 'pc-by', text: composerKey(e.composer)}) : null,
          st ? el('span', {class: 'pc-status is-' + st}, el('span', {class: 'pc-status-word', text: STATUS_LABEL[st]})) : null),
        el('span', {class: 'pc-cacts'},
          playLink(id, title),
          el('button', {type: 'button', class: 'pc-mv', 'aria-label': `Move ${title} up`, disabled: i === 0 ? true : null, onclick: () => { opts.move(i, i - 1); focusItem(id, 'up'); }}, '↑'),
          el('button', {type: 'button', class: 'pc-mv', 'aria-label': `Move ${title} down`, disabled: i === ids.length - 1 ? true : null, onclick: () => { opts.move(i, i + 1); focusItem(id, 'down'); }}, '↓'),
          el('button', {type: 'button', class: 'pc-mv pc-out', 'aria-label': `Take ${title} out of Working on`, title: 'Take out of Working on', onclick: () => opts.remove(id)}, '×')));
      dragToReorder(li, opts.move, ol);
      ol.append(li);
    });
    return ol;
  }
  const focusItem = (id, dir) => queueMicrotask(() => {
    const row = list.querySelector(`.pc-citem[data-id="${CSS.escape(id)}"]`);
    (row?.querySelector(`.pc-mv[aria-label^="Move"][aria-label*="${dir === 'up' ? ' up' : ' down'}"]:not(:disabled)`) || row?.querySelector('.pc-mv:not(:disabled)'))?.focus();
  });
  // Pointer drag on the grip: the row moves within its list; dropping saves the new order. The
  // listeners sit on the window: moving the row in the DOM drops any pointer capture.
  function dragToReorder(li, move, ol) {
    const grip = li.querySelector('.pc-grip');
    grip.addEventListener('pointerdown', e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      const from = [...ol.children].indexOf(li);
      li.classList.add('is-dragging');
      ol.classList.add('is-sorting');
      const onMove = ev => {
        if (ev.pointerId !== e.pointerId) return;
        ev.preventDefault();
        const rows = [...ol.children].filter(r => r !== li);
        const before = rows.find(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
        if (before) { if (li.nextElementSibling !== before) ol.insertBefore(li, before); }
        else if (ol.lastElementChild !== li) ol.append(li);
      };
      const end = ev => {
        if (ev.pointerId !== e.pointerId) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        li.classList.remove('is-dragging');
        ol.classList.remove('is-sorting');
        const to = [...ol.children].indexOf(li);
        if (ev.type === 'pointerup' && to !== from) move(from, to);
        else render();
      };
      window.addEventListener('pointermove', onMove, {passive: false});
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    });
  }

  const section = (cls, heading, ...body) => el('section', {class: 'pc-section ' + cls, 'aria-label': heading},
    el('h2', {class: 'pc-section-h', text: heading}), ...body);
  const works = entries => el('ol', {class: 'pc-works', role: 'list'}, entries.map(work));

  // ───── the list ─────
  function render() {
    if (destroyed) return;
    const {bundled, local, imports, importsWhere, loaded} = library.entries;
    const q = search.value.trim();
    const terms = fold(q).split(/\s+/).filter(Boolean);
    const match = e => terms.every(t => fold([e.title, e.composer].join(' ')).includes(t));
    const pieces = sortByDifficulty([...bundled, ...local].filter(match));
    const mine = imports.filter(match);
    const nodes = [];
    if (!loaded) nodes.push(el('p', {class: 'pc-empty', text: 'Setting out the music…'}));
    else {
      if (!q) nodes.push(workingSection());
      if (pieces.length) nodes.push(section('pc-all', 'All pieces · easiest first', works(pieces)));
      if (q && !pieces.length && !mine.length) nodes.push(el('p', {class: 'pc-empty'}, 'Nothing in the library matches ', el('em', {text: `“${q}”`}), '.'));
      if (mine.length) nodes.push(section('pc-mine', 'Your songs', works(mine)));
      else if (!q) {
        nodes.push(section('pc-mine', 'Your songs', el('p', {class: 'pc-empty'},
          'Nothing imported yet. ',
          el('button', {type: 'button', class: 'text-btn inline', onclick: () => library.importScore()}, 'Import a score'),
          importsWhere === 'mac' ? ' (MusicXML, MEI or MIDI) — it’s kept on your Mac, so your iPad sees it too.' : ' (MusicXML, MEI or MIDI) — it stays in this browser.')));
      }
    }
    const active = document.activeElement;
    const focusedId = list.contains(active) && active.classList.contains('pc-row') ? active.closest('.pc-work')?.dataset.id : null;
    const focusedToggle = list.contains(active) && active.classList.contains('pc-wo') ? active.closest('.pc-work')?.dataset.id : null;
    list.replaceChildren(...nodes);
    if (focusedId && !confirming) focusRow(focusedId, '.pc-row');
    if (focusedToggle) focusRow(focusedToggle, '.pc-wo');
  }

  function computeMastery() {
    if (!doc) return;
    const targets = Object.fromEntries(allEntries().filter(e => e.tempo).map(e => [e.id, e.tempo]));
    mastery = new Map([...stats.keys()].map(id => [id, pieceMastery(doc, id, {target: targets[id]})]));
  }

  async function loadStats() {
    try {
      doc = await getProgress();
      if (destroyed) return;
      stats = new Map(songStats(doc).map(s => [s.id, s]));
      computeMastery();
      render();
    } catch {}
  }

  const unsubscribe = library.subscribe(() => { computeMastery(); render(); });
  const onCollections = () => render();
  window.addEventListener(CHANGE_EVENT, loadStats);
  window.addEventListener(COLLECTIONS_EVENT, onCollections);
  render();
  loadStats();
  loadCollections().then(() => { if (!destroyed) render(); });

  return {
    destroy() {
      destroyed = true;
      unsubscribe();
      window.removeEventListener(CHANGE_EVENT, loadStats);
      window.removeEventListener(COLLECTIONS_EVENT, onCollections);
      ipad?.destroy?.();
      hint?.destroy?.();
      root.remove();
    },
  };
}
