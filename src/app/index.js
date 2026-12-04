// App shell: Pieces · Settings (the navigation rail / tab bar), the import dialog and the
// router, wired to the player (docs/DESIGN.md, "Information architecture"; the piece-first plan,
// docs/ROADMAP.md Phase 20).
import {createPlayer} from '../player.js';
import {loadSong} from '../song.js';
import * as catalog from './catalog.js';
import {listImports, deleteImport, migrateLegacy, migrateToServer, importStore} from './imports.js';
import {startRouter, navigate, playHref} from './router.js';
import {createNav, createToast} from './sidebar.js';
import {mountSettingsExtras} from './settings-extras.js';
import {createImportDialog} from './import-dialog.js';
import {mountPieces} from './pieces.js';
import {mountPiecePage} from './piece-page.js';
import {initTheme} from './theme.js';
import {el, icon} from './dom.js';
import {startProgressTracking, getProgress, CHANGE_EVENT} from '../progress/store.js';
import {startProfileTracking} from '../course/profile-store.js';
import {startCourseSession, pieceHref} from '../course/session.js';
import {installHelp} from '../help/index.js';
import {aidsFor, isBeginnerPiece, studentIsBeginner} from '../curriculum/aids.js';
import {startOnboarding} from '../onboarding/index.js';
import {startAppRelay} from '../relay/app-relay.js';

const {loadCatalogs, songSource} = catalog;

const LAST_KEY = 'piano-practice.last-song';
const RETURN_KEY = 'piano-practice.return-to';
const APP_NAME = 'Piano Practice';
const getLast = () => { try { return localStorage.getItem(LAST_KEY); } catch { return null; } };
const setLast = id => { try { id ? localStorage.setItem(LAST_KEY, id) : localStorage.removeItem(LAST_KEY); } catch {} };
const ssGet = k => { try { return sessionStorage.getItem(k); } catch { return null; } };
const ssSet = (k, v) => { try { sessionStorage.setItem(k, v); } catch {} };

export async function startApp() {
  initTheme();
  // On the Mac: relay the piano to the iPad app-wide (the "Piano & iPad" card at the foot of
  // Pieces shows it), so it keeps going in the player. Settings → This device shows it too.
  startAppRelay();
  const $ = id => document.getElementById(id);
  const shell = document.querySelector('.shell');
  const root = $('player');
  // The old library drawer is gone: the navigation rail takes its place.
  $('library')?.remove();
  $('library-scrim')?.remove();

  const player = createPlayer(root);
  startProgressTracking();
  startProfileTracking(); // the skill profile learns from every session (src/course/)
  const toast = createToast(shell);
  const nav = createNav(shell);
  installHelp({shell}); // "?" help overlay (before any view mounts: its key guard runs first)
  mountSettingsExtras($('settings')); // help, the introduction and backup, in Settings
  const back = createBackButton(root);
  // A course step opened in the player (src/course/session.js): its setup, its result, "Back to the course".
  const course = startCourseSession({
    toast,
    goBack: rec => {
      const btn = root.querySelector('#player-back, #open-library');
      if (btn && courseBack === rec.pieceId) btn.click(); else navigate(pieceHref(rec.pieceId));
    },
  });
  let courseBack = null; // the piece whose course the player's ← leads back to
  // Sight-reading: "Another one" is the results card's primary action (src/player.js).

  // ───── the library: catalogs + imports ─────
  const entries = {bundled: [], local: [], imports: [], importsWhere: 'browser', loaded: false};
  const listeners = new Set();
  const changed = () => listeners.forEach(fn => { try { fn(entries); } catch (e) { console.warn(e); } });
  const all = () => [...entries.bundled, ...entries.local, ...entries.imports];
  const find = id => all().find(e => e.id === id);
  const asEntry = rec => ({...rec, kind: 'import'});
  let currentId = null;

  const importDialog = createImportDialog({
    dialog: $('import-dialog'),
    async onImported(rec, warning, where) {
      await refreshImports();
      const done = rec.duplicate ? `“${rec.title}” is already in your library.`
        : `Imported “${rec.title}”${where === 'mac' ? ' — saved on your Mac' : ''}.`;
      toast(warning || done, warning ? 'warn' : 'ok');
      navigate(playHref(rec.id));
    },
  });

  // Imports can live on the Mac and be shared with the iPad, so this also runs when the window regains focus.
  // Fetches run one after another, so a refresh asked for mid-fetch still sees the latest list.
  let queue = Promise.resolve(), lastRefresh = 0;
  function refreshImports() {
    const run = queue.then(fetchImports);
    queue = run.catch(() => {});
    return run;
  }
  async function fetchImports() {
    const where = await importStore();
    try { entries.imports = (await listImports()).map(asEntry); }
    catch (e) {
      console.warn('Imported songs unavailable:', e);
      // A failed re-fetch from the Mac keeps the list we have rather than emptying it.
      if (where !== 'mac') entries.imports = [];
    }
    lastRefresh = Date.now();
    entries.importsWhere = where;
    changed();
  }
  const refetchOnReturn = () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastRefresh < 2000) return;
    importStore().then(where => { if (where === 'mac') refreshImports(); });
  };
  window.addEventListener('focus', refetchOnReturn);
  document.addEventListener('visibilitychange', refetchOnReturn);

  async function removeImport(entry) {
    try { await deleteImport(entry.id); }
    catch (e) {
      toast((await importStore()) === 'mac' ? `Could not delete from your Mac: ${e.message}` : 'Could not delete — browser storage is unavailable.');
      await refreshImports();
      return false;
    }
    if (getLast() === entry.id) setLast(null);
    if (currentId === entry.id) { player.stop(); currentId = null; }
    await refreshImports();
    toast(`Removed “${entry.title}”.`, 'ok');
    return true;
  }

  // Load catalogs and imports in parallel; migrate the old library first so its scores show up,
  // then move anything kept in this browser to the Mac when the dev server's song store is there.
  const ready = Promise.all([
    loadCatalogs(),
    migrateLegacy().catch(e => { console.warn('Old score library not migrated:', e); return 0; })
      .then(() => migrateToServer().catch(e => { console.warn('Imports not moved to the Mac:', e); return 0; }))
      .then(async moved => {
        await refreshImports();
        if (moved) toast(`Moved ${moved} imported song${moved === 1 ? '' : 's'} from this browser to your Mac.`, 'ok');
      }),
  ]).then(([cat]) => {
    entries.bundled = cat.bundled; entries.local = cat.local; entries.loaded = true;
    changed();
  });
  startOnboarding(); // the introduction, on first launch only

  const library = {
    ready: ready.then(() => entries),
    get entries() { return entries; },
    find,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    importScore: () => importDialog.open(),
    removeImport,
    toast,
  };

  // Beginner score aids (src/curriculum/aids.js): while the student is on the Beginner level, Grade 0
  // pieces open with note names. Worked out from the progress document in the background; opening a
  // beginner piece waits for it briefly (never more than a second).
  let beginner = true;
  const refreshLevel = () => Promise.all([getProgress(), import('../curriculum/levels.js')])
    .then(([doc, m]) => { beginner = studentIsBeginner(doc, all(), m.curriculum); }).catch(() => {});
  const levelKnown = ready.then(refreshLevel);
  window.addEventListener(CHANGE_EVENT, refreshLevel);

  function open(entry, source) {
    document.title = `${entry.title} · ${APP_NAME}`;
    const step = course.stepFor(entry.id);
    if (currentId === entry.id) { if (step) course.applySetup(step); return; }
    currentId = entry.id;
    setLast(entry.id);
    let songPromise;
    try { songPromise = Promise.resolve(loadSong(source || songSource(entry))); }
    catch (e) { songPromise = Promise.reject(e); }
    songPromise.catch(e => {
      if (currentId === entry.id) toast(`Couldn’t open “${entry.title}”: ${e?.message || e}`);
    });
    // The player applies the entry's own hints (sight-reading: `mode`, `intent`) for that piece only.
    const hint = aidsFor(entry, {beginner});
    const hinted = step ? {...entry, ...course.hints(step)} : entry;
    Promise.resolve(player.load(hint ? {...hinted, aids: hint} : hinted, songPromise))
      .then(s => { if (s && step && currentId === entry.id) course.applySetup(step); }).catch(() => {});
  }

  // Ids that aren't in a catalog ("ex:…" exercises are generated on demand): catalog.resolveEntry.
  async function resolveSpecial(id) {
    if (typeof catalog.resolveEntry !== 'function') return null;
    try {
      const r = await catalog.resolveEntry(id);
      return r?.entry ? {entry: {id, ...r.entry}, source: r.source} : null;
    } catch (e) {
      console.warn('Could not build exercise', id, e);
      return null;
    }
  }

  // ───── the views ─────
  const VIEWS = {
    pieces: {title: 'Pieces', place: 'pieces', eyebrow: 'Repertoire', mount: (m, node, head) => mountPieces(node, {library, head})},
    // One piece: its facts, Play, Working on (the player's ← back returns here when opened from it).
    piece: {title: 'Piece', place: 'pieces', parent: ['#/pieces', 'Pieces'], mount: (m, node, head, route) => mountPiecePage(node, {library, id: route.id, head})},
  };
  const host = createViewHost(root);

  // ───── routing: one of #player / a view in the main area ─────
  let routeToken = 0, prevHash = null;
  startRouter(async route => {
    const token = ++routeToken;
    // The old places (#/, #/today, #/exercises, …) are Pieces now: show the address that says so.
    if (route.name === 'pieces' && location.hash !== '#/pieces') { navigate('#/pieces', {replace: true}); return; }
    const cameFrom = prevHash;
    prevHash = location.hash || '#/';
    const view = VIEWS[route.name];
    if (view) {
      const arg = route.arg ?? route.id;
      const key = arg ? `${route.name}/${arg}` : route.name;
      if (host.showing !== key) player.stop();
      course.left();
      shell.dataset.route = 'place';
      document.documentElement.dataset.route = 'place';
      document.documentElement.dataset.view = route.name;
      nav.setActive(view.place);
      ssSet(RETURN_KEY, JSON.stringify({href: location.hash || '#/', label: view.title}));
      document.title = `${view.title} · ${APP_NAME}`;
      return host.show(key, view, () => token === routeToken, route);
    }
    // The player, full width, with "← back" to where you came from.
    shell.dataset.route = 'play';
    document.documentElement.dataset.route = 'play';
    document.documentElement.dataset.view = 'play';
    nav.setActive(null);
    let ret = null;
    try { ret = JSON.parse(ssGet(RETURN_KEY) || 'null'); } catch {}
    // A course step: ← goes back to its piece's page, the course.
    if (course.stepFor() && !course.stepFor(route.id)) course.left();
    const step = course.stepFor(route.id);
    courseBack = step?.pieceId ?? null;
    if (step) ret = {href: pieceHref(step.pieceId), label: 'Course'};
    back.set(ret?.href ? ret : {href: '#/pieces', label: 'Pieces'}, !!ret && cameFrom === ret.href);
    host.hide();
    await ready;
    if (token !== routeToken) return;
    const entry = find(route.id);
    if (entry && isBeginnerPiece(entry)) await Promise.race([levelKnown, new Promise(r => setTimeout(r, 1000))]);
    if (token !== routeToken) return;
    if (entry) return open(entry);
    const special = await resolveSpecial(route.id);
    if (token !== routeToken) return;
    if (special) return open(special.entry, special.source);
    const kind = route.id.startsWith('ex:') ? 'ex' : route.id.startsWith('sr:') ? 'sr' : 'piece';
    toast({ex: 'That exercise couldn’t be built.', sr: 'That sight-reading piece couldn’t be built.'}[kind]
      || 'That piece isn’t in your library — it may have been deleted or renamed.');
    navigate('#/pieces', {replace: true});
  });
}

// ───────── "← back" in the player's top bar ─────────

/**
 * The player keeps a button at the start of its top bar (#open-library, or #player-back);
 * the shell turns it into "← <place>" leading back to where the piece was opened from.
 */
function createBackButton(root) {
  let btn = root.querySelector('#player-back, #open-library');
  let target = {href: '#/pieces', label: 'Pieces'}, useHistory = false;
  if (btn) {
    btn.removeAttribute('aria-controls');
    btn.removeAttribute('aria-expanded');
    btn.classList.add('back-btn');
    btn.replaceChildren(icon('back', 'ln-icon back-icon'), el('span', {class: 'back-label'}));
    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (useHistory && history.length > 1) history.back();
      else navigate(target.href);
    });
  }
  return {
    set(t, viaHistory) {
      target = t; useHistory = viaHistory;
      if (!btn) return;
      btn.querySelector('.back-label').textContent = t.label;
      btn.setAttribute('aria-label', `Back to ${t.label}`);
      btn.title = `Back to ${t.label}`;
    },
  };
}

// ───────── main-area view host ─────────

/** A sibling of #player inside .shell that shows one lazily-loaded view at a time. */
function createViewHost(player) {
  const main = el('main', {id: 'view', class: 'view-host', hidden: true, tabindex: '-1'});
  const backLink = el('a', {class: 'page-back'}, icon('back', 'ln-icon'), el('span'));
  const eyebrow = el('p', {class: 'page-eyebrow'});
  const title = el('h1', {class: 'page-title'});
  const aside = el('div', {class: 'page-aside'});
  const head = el('header', {class: 'page-head'}, el('div', {class: 'page-head-text'}, backLink, eyebrow, title), aside);
  const body = el('div', {class: 'view-body'});
  main.append(el('div', {class: 'view-scroll'}, head, body));
  const scroller = main.firstChild;
  player.after(main);

  let current = null; // {name, handle, node}

  function destroyCurrent() {
    if (!current) return;
    try { current.handle?.destroy?.(); } catch (e) { console.warn('View cleanup failed:', e); }
    current.node.remove();
    current = null;
  }

  function card(kind, heading, text) {
    return el('div', {class: `view-card view-${kind}`},
      el('h2', {text: heading}),
      el('p', {text}),
      el('a', {href: '#/pieces', class: 'view-card-link', text: 'Back to Pieces'}));
  }

  return {
    get showing() { return current?.name || null; },
    async show(name, view, stillCurrent, route = {}) {
      if (!main.hidden && current?.name === name) return;
      destroyCurrent();
      player.hidden = true;
      main.hidden = false;
      main.dataset.view = name;
      main.classList.toggle('is-fill', !!view.fill);
      head.hidden = !!view.bare;
      title.textContent = view.title;
      eyebrow.textContent = view.eyebrow || '';
      eyebrow.hidden = !view.eyebrow || !!view.parent;
      backLink.hidden = !view.parent;
      if (view.parent) { backLink.href = view.parent[0]; backLink.lastChild.textContent = view.parent[1]; }
      aside.replaceChildren();
      const node = el('div', {class: 'view-root'});
      body.replaceChildren(node);
      scroller.scrollTop = 0;
      current = {name, handle: null, node};
      const mine = current;
      // A view may load its module lazily (view.load → a promise of the module, given to mount).
      const load = view.load || (() => Promise.resolve(null));
      const slow = setTimeout(() => { if (current === mine && !node.childNodes.length) node.append(card('loading', 'Loading…', '')); }, 150);
      try {
        const mod = await load();
        if (current !== mine || !stillCurrent()) return;
        node.replaceChildren();
        mine.handle = await view.mount(mod, node, aside, route);
        if (current !== mine) { try { mine.handle?.destroy?.(); } catch {} }
        // A view may name itself more precisely (a theory lesson's title).
        else if (mine.handle?.title) { title.textContent = mine.handle.title; document.title = `${mine.handle.title} · ${APP_NAME}`; }
      } catch (e) {
        console.error(`Could not open ${view.title}:`, e);
        if (current === mine) node.replaceChildren(card('error', `Couldn’t open ${view.title}`, String(e?.message || e)));
      } finally { clearTimeout(slow); }
    },
    hide() {
      if (main.hidden && !current) return;
      destroyCurrent();
      main.hidden = true;
      delete main.dataset.view;
      if (player.hidden) {
        player.hidden = false;
        // The player measures its canvases; let it re-layout now that it's visible again.
        requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
      }
    },
  };
}
