// Hash routes (docs/ARCHITECTURE.md, "Views and routes"):
//   #/pieces           the repertoire, easiest → hardest   (src/app/pieces.js) — the home
//   #/piece/<id>       one piece's page (Stage 2 of the piece-first plan; until then the shell
//                      sends it on to the player)
//   #/play/<id>        the player; exercise ids start with "ex:", sight-reading pieces with "sr:"
// Every other path — #/, and the old places (#/today, #/exercises, #/progress, …) — is Pieces.
// Routes with an id come back as {name, id}.

export const VIEW_ROUTES = {
  '/pieces': 'pieces',
};

export function parseRoute(hash = location.hash) {
  const path = (hash.replace(/^#/, '') || '/').split('?')[0];
  const m = path.match(/^\/(play|piece)\/(.+)$/);
  if (m) {
    let id = m[2];
    try { id = decodeURIComponent(id); } catch {}
    return {name: m[1], id};
  }
  const clean = path.replace(/\/+$/, '');
  return {name: VIEW_ROUTES[clean] || 'pieces'};
}

export const playHref = id => '#/play/' + encodeURIComponent(id);
export const pieceHref = id => '#/piece/' + encodeURIComponent(id);

export function navigate(href, {replace = false} = {}) {
  if (location.hash === href) return false;
  if (replace) {
    history.replaceState(history.state, '', href);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else location.hash = href;
  return true;
}

/** Calls handler(route) now and on every hash change. */
export function startRouter(handler) {
  const run = () => handler(parseRoute());
  window.addEventListener('hashchange', run);
  run();
  return () => window.removeEventListener('hashchange', run);
}
