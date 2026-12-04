// The introduction's dialog (loaded by src/onboarding/index.js): welcome → your piano →
// Pieces and Settings → your level → done (Pieces).
import {el} from '../app/dom.js';
import {LEVELS} from '../curriculum/data.js';
import './onboarding.css';

const isIPad = () => /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Shows the introduction → a promise of how it ended ('done' | 'skip'). markSeen() runs on close. */
export function showOnboarding({markSeen}) {
  const returnTo = document.activeElement;
  let step = 0, closed = false, settle;
  const done = new Promise(r => { settle = r; });
  const choice = {level: 'beginner', touched: false};
  // Start from what the student already chose (re-opened from Settings).
  import('../progress/store.js').then(s => s.getProgress()).then(doc => {
    if (choice.touched || closed) return;
    if (doc?.settings?.pathStart) choice.level = doc.settings.pathStart;
    if (STEPS[step].id === 'level') render(false);
  }).catch(() => {});

  const dialog = el('dialog', {class: 'ob', 'aria-labelledby': 'ob-title', 'aria-describedby': 'ob-lead'});
  const count = el('p', {class: 'ob-count', 'aria-hidden': 'true'});
  const skip = el('button', {type: 'button', class: 'ob-skip', onclick: () => close('skip')}, 'Skip the introduction');
  const body = el('div', {class: 'ob-body'});
  const back = el('button', {type: 'button', class: 'text-btn ob-back', onclick: () => go(step - 1)}, 'Back');
  const dots = el('ol', {class: 'ob-dots', 'aria-hidden': 'true'});
  const next = el('button', {type: 'button', class: 'btn-primary ob-next', onclick: () => advance()});
  dialog.append(el('div', {class: 'ob-card'},
    el('header', {class: 'ob-head'}, count, skip),
    body,
    el('footer', {class: 'ob-foot'}, back, dots, next)));

  const STEPS = [
    {id: 'welcome', next: 'Begin', render: () => [
      el('p', {class: 'ob-kicker', text: 'Welcome'}),
      el('h2', {id: 'ob-title', tabindex: '-1', text: 'The practice room'}),
      el('p', {id: 'ob-lead', class: 'ob-lead', text: 'A quiet place to learn the piano properly: choose a piece you want to play, and learn it on the score, a few bars at a time.'}),
      el('p', {class: 'ob-text', text: 'This short introduction shows you around. It takes a minute, and you can skip it now or read it again later from Settings.'}),
    ]},
    {id: 'piano', next: 'Continue', render: () => [
      el('p', {class: 'ob-kicker', text: 'Your piano'}),
      el('h2', {id: 'ob-title', tabindex: '-1', text: 'Connect your piano'}),
      el('p', {id: 'ob-lead', class: 'ob-lead', text: 'The app listens to what you play: it waits for the right notes, times your rhythm and remembers how each bar went.'}),
      el('dl', {class: 'ob-list'},
        el('dt', {text: 'On the Mac'}),
        el('dd', {text: 'Plug the piano in with USB and open the app in Chrome or Edge. Open any piece, then ⋯ → Connect piano, and allow MIDI.'}),
        el('dt', {text: 'On the iPad'}),
        el('dd', {}, 'Safari has no MIDI, so the Mac relays your piano over Wi-Fi: run the dev server for the iPad on the Mac, open the bridge page there, then open the address it shows on the iPad. ',
          el('button', {type: 'button', class: 'text-btn inline', onclick: () => openHelpAt('ipad')}, 'The steps, in full')),
        el('dt', {text: 'No piano nearby?'}),
        el('dd', {text: 'Tap the keys on screen, or in a piece choose ⋯ → Listen with microphone: it follows single notes and melodies (not chords) on any piano.'})),
      isIPad() ? el('p', {class: 'ob-note', text: 'You are on an iPad: start the bridge on your Mac first.'}) : null,
    ]},
    {id: 'places', next: 'Continue', render: () => [
      el('p', {class: 'ob-kicker', text: 'Finding your way'}),
      el('h2', {id: 'ob-title', tabindex: '-1', text: 'Pieces, and the score'}),
      el('p', {id: 'ob-lead', class: 'ob-lead', text: 'The menu has two entries: down the left on a wide screen, along the bottom on an iPad held upright or a phone.'}),
      el('ol', {class: 'ob-places'},
        place('Pieces', 'Every piece, from the easiest to the hardest, with the ones you are working on at the top. ▶ opens a piece on the score straight away; your own imports come at the end.'),
        place('Settings', 'Sound, the view, your piano and iPad, help, and a backup of everything the app keeps.')),
      el('p', {class: 'ob-text'}, 'Press ', el('kbd', {text: '?'}), ' at any time for help and shortcuts.'),
    ]},
    {id: 'level', next: 'Continue', render: () => [
      el('p', {class: 'ob-kicker', text: 'About you'}),
      el('h2', {id: 'ob-title', tabindex: '-1', text: 'Where shall we begin?'}),
      el('p', {id: 'ob-lead', class: 'ob-lead', text: 'Choose the level that feels comfortable today. While you are a Beginner, the easiest pieces show note names and larger notes; you can change it whenever you like (Settings → The introduction).'}),
      el('fieldset', {class: 'ob-levels'},
        el('legend', {class: 'ob-legend', text: 'Your level'}),
        ...LEVELS.map(l => el('label', {class: 'ob-level'},
          el('input', {type: 'radio', name: 'ob-level', value: l.id, checked: l.id === choice.level || null,
            onchange: () => { choice.level = l.id; choice.touched = true; }}),
          el('span', {class: 'ob-level-text'}, el('span', {class: 'ob-level-name', text: l.name}), el('span', {class: 'ob-level-blurb', text: l.blurb}))))),
    ]},
    {id: 'done', next: 'Start practising', render: () => [
      el('p', {class: 'ob-kicker', text: 'Ready'}),
      el('h2', {id: 'ob-title', tabindex: '-1', text: 'Well, then: to the piano.'}),
      el('p', {id: 'ob-lead', class: 'ob-lead', text: 'Pick a piece near the top of Pieces and open it: the app waits for each note until you are ready to play along in time.'}),
      el('ul', {class: 'ob-tips'},
        el('li', {}, el('strong', {text: 'Listen'}), ' first, then ', el('strong', {text: 'Practise'}), ': small sections, slowly, hands separately when it is hard.'),
        el('li', {}, 'Press ', el('kbd', {text: '?'}), ' for help and shortcuts; Settings shows this introduction again.')),
    ]},
  ];

  function place(name, text) {
    return el('li', {}, el('span', {class: 'ob-place-name', text: name}), el('span', {class: 'ob-place-text', text}));
  }

  function render(focus = true) {
    const s = STEPS[step];
    count.textContent = `Introduction · ${step + 1} of ${STEPS.length}`;
    dots.replaceChildren(...STEPS.map((_, i) => el('li', {class: i === step ? 'is-on' : i < step ? 'is-past' : ''})));
    back.hidden = step === 0;
    skip.hidden = step === STEPS.length - 1;
    next.textContent = s.next;
    body.dataset.step = s.id;
    const page = el('section', {class: 'ob-page'}, ...s.render().filter(Boolean));
    body.replaceChildren(page);
    if (focus) {
      // A new page: give it to screen readers by focusing its heading (and keep the page turn quiet).
      page.querySelector('h2')?.focus({preventScroll: true});
    }
  }

  async function advance() {
    if (STEPS[step].id === 'level') {
      saveChoice();
    }
    if (step === STEPS.length - 1) return close('done');
    go(step + 1);
  }
  function saveChoice() {
    import('../progress/store.js').then(s => s.saveSettings({pathStart: choice.level})).catch(e => console.warn('Settings not saved:', e));
  }

  function go(i) {
    if (i < 0 || i >= STEPS.length || i === step) return;
    step = i;
    render();
  }

  function openHelpAt(section) {
    import('../help/index.js').then(m => m.openHelp(section)).catch(() => {});
  }

  function close(how) {
    if (closed) return;
    closed = true;
    markSeen();
    if (dialog.open) dialog.close();
    dialog.remove();
    if (how === 'done') {
      if (location.hash !== '#/pieces') location.hash = '#/pieces';
      requestAnimationFrame(() => document.getElementById('view')?.focus?.({preventScroll: true}));
    } else {
      // The page may have redrawn while the dialog was open: then the same button, newly drawn.
      let back = returnTo;
      if (back && !back.isConnected && back.matches?.('button, a')) back = [...document.querySelectorAll(back.tagName)].find(e => e.className === back.className && e.textContent === back.textContent);
      try { back?.focus?.({preventScroll: true}); } catch {}
    }
    settle(how);
  }

  // Escape = skip (the dialog's cancel). Keys typed inside never reach the shortcuts of the page
  // behind (src/help/index.js guards every open modal dialog).
  dialog.addEventListener('cancel', e => { e.preventDefault(); close('skip'); });
  dialog.addEventListener('close', () => close('skip'));

  document.body.append(dialog);
  render(false);
  dialog.showModal();
  dialog.querySelector('h2')?.focus({preventScroll: true});
  return done;
}
