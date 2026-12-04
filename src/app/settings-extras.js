// The shell's own rows in the Settings sheet (#settings, wired by src/player.js): help, the
// introduction, and backup of everything the app keeps (src/pwa/backup.js). Settings opens from
// the navigation, so these are reachable from Pieces as well as from the player.
//   mountSettingsExtras(settings) → {destroy()} | null
import {openHelp} from '../help/index.js';
import {openOnboarding} from '../onboarding/index.js';
import {progressWhere} from '../progress/store.js';
import {onMac} from './mac.js';
import {el} from './dom.js';

export function mountSettingsExtras(settings) {
  if (!settings || settings.querySelector('.set-extras')) return null;
  const where = el('p', {class: 'set-note set-where'});
  const help = el('section', {class: 'set-group set-extras'},
    el('h3', {class: 'set-heading', text: 'Help'}),
    el('div', {class: 'set-row'},
      el('span', {}, 'Help & shortcuts ', el('small', {text: '?'})),
      el('button', {type: 'button', class: 'link-btn', 'aria-haspopup': 'dialog', text: 'Open…', onclick: () => openHelp()})),
    el('div', {class: 'set-row'},
      el('span', {text: 'The introduction'}),
      el('button', {type: 'button', class: 'link-btn', 'aria-haspopup': 'dialog', text: 'Show again…', onclick: () => openOnboarding()})));
  const data = el('section', {class: 'set-group set-extras set-data'},
    el('h3', {class: 'set-heading', text: 'Your data'}));
  // Loaded lazily, like window.pianoPWA.backup() (src/pwa/index.js).
  const bkHost = el('div', {class: 'set-backup'});
  data.append(bkHost);
  import('../pwa/backup.js').then(m => m.mountBackupControls(bkHost)).catch(e => console.warn('Backup unavailable:', e));
  data.append(where);
  const anchor = settings.querySelector('.shortcuts');
  const card = settings.querySelector('.settings-card') || settings;
  for (const g of [help, data]) anchor ? anchor.before(g) : card.append(g);
  progressWhere().then(w => {
    where.textContent = w === 'disk' ? 'Your progress is kept on your Mac (.data/progress.json) and shared by every device using this dev server.'
      : onMac() ? 'Your progress is kept in this browser.' : 'Your progress is kept in this browser. On your Mac the app keeps it on disk: “Take this progress to your Mac” above carries it there.';
  }).catch(() => {});
  return {destroy() { help.remove(); data.remove(); }};
}
