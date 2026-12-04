// The course on the piece page (src/app/piece-page.js): "Learn it with a course" plans one
// (./store.js: Claude on the Mac, else the built-in rules), then a checklist in four stages
// (Check · Skills · Sight-reading · The piece), each step with its title, why, and ✓ when done.
// "Start" / "Continue: <step>" opens the next step in the player; any step can be opened from
// its row. A small menu re-plans or deletes the course. The course never gates anything: Play
// stays the page's first button.
//
//   mountCourse({slot, button, entry, song}) → {destroy()}
//     slot: where the checklist goes; button: the page's "Learn it with a course" button;
//     song: a promise of the loaded song (loadSong), for the piece's skills.
import './course.css';
import {el} from '../app/dom.js';
import {navigate, playHref} from '../app/router.js';
import {onMac} from '../app/mac.js';
import {CHANGE_EVENT, REPLAN_KEY, courseProgress, deleteCourse, getCourse, nextStep, planCourse, replan, scoreOf} from './store.js';
import {stepTarget} from './steps.mjs';
import {beginStep} from './session.js';

const STAGE_INFO = {
  check: ['Check', 'About two minutes: the scale and a few bars at first sight.'],
  skills: ['Skills', 'Short steps for what this piece asks of you.'],
  sightread: ['Sight-reading', 'New passages in the piece’s style. Done when one goes cleanly at first sight.'],
  piece: ['The piece', 'The step-by-step plan: each hand, then together, then up to tempo.'],
};
const NOTHING = {
  check: 'Nothing to check: what you’ve played already shows it.',
  skills: 'Nothing needed here: what you’ve played already covers it.',
  sightread: 'Nothing here this time.',
  piece: '',
};

export function mountCourse({slot, button, entry, song}) {
  let destroyed = false, loaded = false, course = null, planning = false, updating = false, failed = '', menuOpen = false, confirmDelete = false;
  const pieceId = entry.id;

  const scoreAndEntry = async () => ({score: scoreOf(await song), entry});

  async function plan() {
    if (planning) return;
    planning = true; failed = '';
    render();
    try { course = await planCourse(await scoreAndEntry()); }
    catch (e) { console.warn('Course not planned:', e); failed = `Couldn’t plan a course: ${e?.message || e}`; }
    planning = false;
    if (!destroyed) render();
  }

  async function replanNow({quiet = false} = {}) {
    if (!course || updating || planning) return;
    updating = true; menuOpen = false;
    if (!quiet || onMac()) render();
    try { course = await replan(course, await scoreAndEntry()); }
    catch (e) { console.warn('Course not re-planned:', e); }
    updating = false;
    if (!destroyed) render();
  }

  async function remove() {
    menuOpen = false; confirmDelete = false;
    await deleteCourse(pieceId);
    course = null;
    if (!destroyed) render();
  }

  function start(step) {
    const {id: targetId, setup} = stepTarget(step, pieceId);
    if (!targetId) return;
    beginStep({pieceId, stepId: step.id, targetId, title: step.title, type: step.type, setup});
    navigate(playHref(targetId));
  }

  button.addEventListener('click', plan);

  // ───── the view ─────
  const stepRow = (step, next) => {
    const tried = !step.done && step.attempts?.length > 0;
    const side = step.done
      ? (Number.isFinite(step.result?.accuracy) ? `${Math.round(step.result.accuracy)} %` : 'done')
      : tried ? (step.type === 'sightread' ? `first try ${step.attempts[0].accuracy} %` : `best ${Math.max(...step.attempts.map(a => a.accuracy))} %`)
        : step === next ? 'Start' : '';
    const playable = !!stepTarget(step, pieceId).id;
    return el('li', {class: 'cc-step' + (step.done ? ' is-done' : '') + (tried ? ' is-tried' : '') + (step === next ? ' is-next' : ''), 'data-step': step.id},
      el('button', {type: 'button', class: 'cc-step-btn', disabled: !playable,
        'aria-label': `${step.done ? 'Done: ' : ''}${step.title}${step.why ? '. ' + step.why : ''}${step.done ? ' — play it again' : ''}`,
        onclick: () => start(step)},
      el('span', {class: 'cc-mark', 'aria-hidden': 'true', text: step.done ? '✓' : ''}),
      el('span', {class: 'cc-step-text'},
        el('span', {class: 'cc-step-title', text: step.title}),
        step.why ? el('span', {class: 'cc-step-why', text: step.why}) : null),
      side ? el('span', {class: 'cc-step-side', text: side}) : null));
  };

  function menu() {
    const items = el('div', {class: 'cc-menu', role: 'menu', hidden: !menuOpen},
      el('button', {type: 'button', role: 'menuitem', class: 'cc-menu-item', 'data-course-replan': '', disabled: updating,
        onclick: () => replanNow()}, 'Re-plan the rest'),
      el('button', {type: 'button', role: 'menuitem', class: 'cc-menu-item is-danger', 'data-course-delete': '',
        onclick: () => { if (confirmDelete) remove(); else { confirmDelete = true; render(); } }}, confirmDelete ? 'Delete it — sure?' : 'Delete course'));
    const toggle = el('button', {type: 'button', class: 'cc-more', 'aria-haspopup': 'menu', 'aria-expanded': String(menuOpen), 'aria-label': 'Course options',
      onclick: e => { e.stopPropagation(); menuOpen = !menuOpen; confirmDelete = false; render(); }}, el('span', {'aria-hidden': 'true', text: '⋯'}));
    return el('div', {class: 'cc-menu-wrap'}, toggle, items);
  }

  function render() {
    if (destroyed) return;
    button.hidden = !loaded || !!course || planning;
    if (planning) {
      slot.replaceChildren(el('section', {class: 'cc cc-planning', 'aria-label': 'Your course', 'aria-busy': 'true'},
        el('h2', {class: 'pp-section-h cc-h', text: 'Your course'}),
        el('p', {class: 'cc-planning-text', text: 'Planning your course…'}),
        el('p', {class: 'cc-planning-sub', text: onMac()
          ? 'Claude is reading the piece and what you’ve played. This takes about fifteen seconds; Play works meanwhile.'
          : 'Looking at what the piece needs and what you’ve played.'}),
        el('div', {class: 'cc-bar', 'aria-hidden': 'true'}, el('span'))));
      return;
    }
    if (!course) {
      slot.replaceChildren(...(failed ? [el('p', {class: 'cc-failed', role: 'status', text: failed})] : []));
      return;
    }
    const next = nextStep(course);
    const {done, total} = courseProgress(course);
    const started = course.steps.some(s => s.done || s.attempts?.length);
    const cta = next
      ? el('button', {type: 'button', class: 'cc-continue', 'data-course-continue': '', onclick: () => start(next)},
        el('span', {class: 'cc-continue-verb', text: started ? 'Continue' : 'Start'}), el('span', {class: 'cc-continue-what', text: next.title}))
      : el('p', {class: 'cc-complete', text: 'Course complete. The piece is yours to play.'});
    const meta = el('p', {class: 'cc-meta'},
      el('span', {text: `${done} of ${total} done`}),
      el('span', {class: 'cc-source', 'data-source': course.source, text: course.source === 'claude' ? 'Planned by Claude' : 'Planned without Claude'}),
      updating ? el('span', {class: 'cc-updating', text: onMac() ? 'Claude is updating the rest…' : 'Updating the rest…'}) : null);
    const stages = Object.keys(STAGE_INFO).map((stage, i) => {
      const steps = course.steps.filter(s => s.stage === stage);
      if (!steps.length && !NOTHING[stage]) return null;
      const [name, about] = STAGE_INFO[stage];
      const all = steps.length && steps.every(s => s.done || (s.type === 'sightread' && s.attempts?.length && stage !== 'sightread'));
      return el('li', {class: 'cc-stage' + (all ? ' is-done' : ''), 'data-stage': stage},
        el('h3', {class: 'cc-stage-h'}, el('span', {class: 'cc-stage-n', 'aria-hidden': 'true', text: String(i + 1)}), el('span', {class: 'cc-stage-name', text: name})),
        el('p', {class: 'cc-stage-about', text: about}),
        steps.length ? el('ol', {class: 'cc-steps'}, ...steps.map(s => stepRow(s, next))) : el('p', {class: 'cc-nothing', text: NOTHING[stage]}));
    });
    slot.replaceChildren(el('section', {class: 'cc', 'aria-label': 'Your course'},
      el('div', {class: 'cc-head'}, el('h2', {class: 'pp-section-h cc-h', text: 'Your course'}), menu()),
      el('div', {class: 'cc-lead'}, cta, meta),
      el('ol', {class: 'cc-stages'}, ...stages.filter(Boolean))));
  }

  const closeMenu = e => { if (menuOpen && !e.target.closest?.('.cc-menu-wrap')) { menuOpen = false; confirmDelete = false; render(); } };
  const onChange = e => {
    if (e.detail?.pieceId !== pieceId || planning) return;
    course = e.detail.course;
    render();
  };
  document.addEventListener('click', closeMenu);
  window.addEventListener(CHANGE_EVENT, onChange);

  // The stored course; after a session from it, the steps not done are planned again in the background.
  getCourse(pieceId).then(c => {
    loaded = true;
    if (destroyed || planning) return;
    course = c;
    render();
    let again = false;
    try { again = sessionStorage.getItem(REPLAN_KEY) === JSON.stringify(pieceId); if (again) sessionStorage.removeItem(REPLAN_KEY); } catch {}
    if (again && course) replanNow({quiet: true});
  }, e => { loaded = true; render(); console.warn('Course not loaded:', e); });
  render();

  return {
    destroy() {
      destroyed = true;
      button.removeEventListener('click', plan);
      document.removeEventListener('click', closeMenu);
      window.removeEventListener(CHANGE_EVENT, onChange);
    },
  };
}
