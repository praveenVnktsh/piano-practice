// The shell's own rows in the Settings sheet (#settings, wired by src/player.js): help, the
// introduction, and backup of everything the app keeps (src/pwa/backup.js). Settings opens from
// the navigation, so these are reachable from Pieces as well as from the player. "Your playing"
// lists what the skill profile has noticed (src/course/profile.mjs).
//   mountSettingsExtras(settings) → {destroy()} | null
import {openHelp} from '../help/index.js';
import {openOnboarding} from '../onboarding/index.js';
import {progressWhere} from '../progress/store.js';
import {onMac} from './mac.js';
import {el} from './dom.js';
import {getProfile, CHANGE_EVENT as SKILLS_EVENT} from '../course/profile-store.js';
import {noticed} from '../course/profile.mjs';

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
  const playing = el('section', {class: 'set-group set-extras set-playing'},
    el('h3', {class: 'set-heading', text: 'Your playing'}));
  const playingBody = el('div', {class: 'set-noticed'});
  playing.append(playingBody);
  const renderNoticed = profile => {
    const {strengths, mistakes} = noticed(profile);
    const list = (title, items) => el('div', {class: 'set-noticed-list'}, el('p', {class: 'set-note', text: title}), el('ul', {}, ...items.map(t => el('li', {text: t}))));
    playingBody.replaceChildren(...(!strengths.length && !mistakes.length ? [el('p', {class: 'set-note', text: 'Play a few pieces and this fills in.'})]
      : [...(strengths.length ? [list('Going well', strengths)] : []), ...(mistakes.length ? [list('Keeps coming up', mistakes)] : [])]));
  };
  renderNoticed(null);
  getProfile().then(renderNoticed).catch(() => {});
  const onSkills = e => renderNoticed(e.detail);
  window.addEventListener(SKILLS_EVENT, onSkills);
  const data = el('section', {class: 'set-group set-extras set-data'},
    el('h3', {class: 'set-heading', text: 'Your data'}));
  // Loaded lazily, like window.pianoPWA.backup() (src/pwa/index.js).
  const bkHost = el('div', {class: 'set-backup'});
  data.append(bkHost);
  import('../pwa/backup.js').then(m => m.mountBackupControls(bkHost)).catch(e => console.warn('Backup unavailable:', e));
  data.append(where);
  const anchor = settings.querySelector('.shortcuts');
  const card = settings.querySelector('.settings-card') || settings;
  for (const g of [playing, help, data]) anchor ? anchor.before(g) : card.append(g);
  progressWhere().then(w => {
    where.textContent = w === 'disk' ? 'Your progress is kept on your Mac (.data/progress.json) and shared by every device using this dev server.'
      : onMac() ? 'Your progress is kept in this browser.' : 'Your progress is kept in this browser. On your Mac the app keeps it on disk: “Take this progress to your Mac” above carries it there.';
  }).catch(() => {});
  return {destroy() { window.removeEventListener(SKILLS_EVENT, onSkills); playing.remove(); help.remove(); data.remove(); }};
}
