// Navigation: Pieces · Settings, as a slim rail on wide screens and a tab bar on iPad portrait
// and phones (one <nav>, laid out by src/styles/shell.css). Settings is the player's settings
// sheet (#settings), opened over whatever is showing. Also the shell's quiet toast.
import {el, icon} from './dom.js';
import {getTheme, setTheme, themeLabel, THEMES, THEME_EVENT} from './theme.js';

export const PLACES = [
  {id: 'pieces', href: '#/pieces', label: 'Pieces'},
];

export function createNav(shell) {
  const links = PLACES.map(p => el('a', {class: 'nav-link', href: p.href, 'data-place': p.id},
    icon(p.id, 'ln-icon nav-icon'), el('span', {class: 'nav-label', text: p.label})));
  const settingsBtn = el('button', {type: 'button', class: 'nav-link nav-settings', 'aria-haspopup': 'dialog',
    onclick: () => window.pianoPlayer?.openSettings?.()},
  icon('settings', 'ln-icon nav-icon'), el('span', {class: 'nav-label', text: 'Settings'}));

  const themeBtn = el('button', {type: 'button', class: 'nav-theme'}, icon('theme', 'ln-icon'), el('span', {class: 'nav-theme-label'}));
  const syncTheme = () => {
    const t = getTheme();
    themeBtn.lastChild.textContent = themeLabel(t);
    themeBtn.setAttribute('aria-label', `Theme: ${themeLabel(t)}. Change theme`);
    themeBtn.title = 'Theme: Auto · Paper · Concert hall';
  };
  themeBtn.addEventListener('click', () => {
    const i = THEMES.findIndex(t => t.id === getTheme());
    setTheme(THEMES[(i + 1) % THEMES.length].id);
  });
  window.addEventListener(THEME_EVENT, syncTheme);
  syncTheme();

  const nav = el('nav', {class: 'nav', 'aria-label': 'Main'},
    el('a', {class: 'nav-mark', href: '#/pieces', 'aria-label': 'Piano Practice — Pieces'},
      el('span', {class: 'nav-mark-a', text: 'Piano'}), el('span', {class: 'nav-mark-b', text: 'Practice'})),
    el('div', {class: 'nav-links'}, ...links, settingsBtn),
    el('div', {class: 'nav-foot'}, themeBtn));
  shell.prepend(nav);

  return {
    setActive(place) {
      for (const a of links) {
        if (a.dataset.place === place) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      }
    },
  };
}

/** A small paper slip at the bottom of the screen. toast(text, 'ok' | 'warn'). */
export function createToast(shell) {
  const box = el('div', {class: 'toast', role: 'status', 'aria-live': 'polite', hidden: true});
  shell.append(box);
  let timer = null;
  // toast(text, tone, {action: {label, onClick}, sticky}): an optional action button; a sticky
  // toast with an action stays for 20 s.
  return (text, tone = 'warn', {action = null, sticky = false} = {}) => {
    clearTimeout(timer);
    box.hidden = !text;
    box.dataset.tone = tone;
    const act = text && action ? el('button', {type: 'button', class: 'toast-action', onclick: () => { box.hidden = true; action.onClick(); }}, action.label) : null;
    box.replaceChildren(...(text ? [el('span', {text}), act, el('button', {type: 'button', class: 'toast-close', 'aria-label': 'Dismiss', onclick: () => { box.hidden = true; }}, icon('close'))].filter(Boolean) : []));
    if (text) timer = setTimeout(() => { box.hidden = true; }, action && sticky ? 20000 : tone === 'ok' ? 5000 : 9000);
  };
}
