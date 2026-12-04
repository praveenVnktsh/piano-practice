// The course (src/course/): optional, from the piece page. On the static build it is planned by the
// built-in rules: four stages, "Planned without Claude". Start opens the first step in the player;
// playing it cleanly ticks it off ("Step done", back to the course) and the next step is offered.
// Play still opens the whole piece; Delete course takes it away.
import {VIEWPORTS, overflow, waitForRoute, waitForSong} from './helpers.mjs';

const ID = 'swan-lake-theme';
const PAGE = '#/piece/' + ID;
const COURSES = 'piano-practice.courses';
const checklist = page => page.waitFor(`document.querySelectorAll('.pp .cc .cc-stage').length > 0`, {what: 'the checklist', timeout: 30000});

// Plays the practice pass in Wait mode by tapping the highlighted keys until a result arrives.
async function playThrough(page, sleep) {
  await page.eval(`window.__results = []; window.addEventListener('practice:result', e => __results.push(e.detail)); 1`);
  await page.eval(`window.pianoPlayer.practice(); 1`);
  await page.waitFor(`window.pianoPlayer.getState().practicing && document.querySelector('#player .pkey.attack')`, {what: 'a key to play', timeout: 20000});
  for (let i = 0; i < 80; i++) {
    if (await page.eval(`__results.length > 0`)) break;
    const notes = await page.eval(`[...document.querySelectorAll('#player .pkey.attack')].map(k => +k.dataset.note)`);
    for (const n of notes) await page.tap(`#player .pkey[data-note="${n}"]`, {hold: 30});
    await sleep(160);
  }
  return page.eval(`__results[0]`);
}

export const tests = [
  {
    name: 'Course: plan (rules), four stages; Start → the first step; clean → ✓ and the next; Play anytime; Delete',
    async run({base, page: open, assert, sleep}) {
      const page = await open(VIEWPORTS.desktop);
      await page.goto(base + '#/pieces', {settle: 100});
      await page.eval(`localStorage.removeItem('${COURSES}'); 1`);
      await page.goto(base + `?c=${Date.now()}` + PAGE);
      await waitForRoute(page, PAGE);
      await page.waitFor(`!document.querySelector('.pp [data-course-start]').hidden`, {what: 'Learn it with a course'});
      assert.equal(await page.eval(`document.querySelector('.pp-course-slot').children.length`), 0, 'no course until asked for');

      await page.click('.pp [data-course-start]');
      await checklist(page);
      const stages = await page.eval(`[...document.querySelectorAll('.cc-stage .cc-stage-name')].map(h => h.textContent)`);
      assert.deepEqual(stages, ['Check', 'Skills', 'Sight-reading', 'The piece']);
      assert.equal(await page.eval(`document.querySelector('.cc-source').textContent`), 'Planned without Claude');
      assert.equal(await page.eval(`document.querySelector('.pp [data-course-start]').hidden`), true, 'the button gives way to the checklist');
      assert.equal(await page.eval(`document.querySelector('.cc-continue-verb').textContent`), 'Start');
      const course = await page.eval(`JSON.parse(localStorage.getItem('${COURSES}'))['${ID}']`);
      assert.equal(course.source, 'rules');
      const first = course.steps[0];
      assert.equal(first.type, 'exercise', 'the check starts with the scale');
      assert.equal(await page.eval(`document.querySelector('.cc-continue-what').textContent`), first.title);
      assert.deepEqual(await overflow(page), []);

      // Play: the whole piece, course or not.
      await page.click('.pp .pp-play');
      await waitForSong(page);
      let s = await page.eval('window.pianoPlayer.getState()');
      assert.equal(s.songId, ID);
      assert.deepEqual(s.section, [0, s.measureCount - 1]);
      assert.equal(await page.eval(`document.querySelector('#player-back .back-label').textContent`), 'Piece');
      await page.eval(`document.querySelector('#player .first-look .fl-close')?.click(); 1`);
      await page.click('#player-back');
      await waitForRoute(page, PAGE);
      await checklist(page);

      // Start: the scale in the player, in Wait mode, ← back says Course.
      await page.click('.cc-continue');
      await page.waitFor(`decodeURIComponent(location.hash).startsWith('#/play/ex:')`, {what: 'the exercise opened'});
      await page.waitFor(`String(window.pianoPlayer.getState().songId).startsWith('ex:')`, {what: 'the exercise loaded', timeout: 30000});
      await waitForSong(page);
      await page.eval(`document.querySelector('#player .first-look .fl-close')?.click(); 1`);
      s = await page.eval('window.pianoPlayer.getState()');
      assert.ok(s.songId.startsWith('ex:'), s.songId);
      assert.equal(s.mode, 'wait');
      assert.equal(await page.eval(`document.querySelector('#player-back .back-label').textContent`), 'Course');
      assert.deepEqual(JSON.parse(await page.eval(`sessionStorage.getItem('piano-practice.course-step')`)).stepId, first.id);

      const result = await playThrough(page, sleep);
      assert.ok(result && result.accuracy >= 90, `played cleanly: ${JSON.stringify(result && {accuracy: result.accuracy})}`);
      await page.waitFor(`/Step done/.test(document.querySelector('.toast:not([hidden])')?.textContent || '')`, {what: 'the Step done toast'});
      await page.click('.toast .toast-action');
      await waitForRoute(page, PAGE);
      await checklist(page);
      await page.waitFor(`document.querySelector('.cc-step[data-step="${first.id}"]')?.classList.contains('is-done')`, {what: 'the first step ✓'});
      assert.equal(await page.eval(`document.querySelector('.cc-step[data-step="${first.id}"] .cc-mark').textContent`), '✓');
      assert.equal(await page.eval(`document.querySelector('.cc-continue-verb').textContent`), 'Continue');
      const next = await page.eval(`document.querySelector('.cc-continue-what').textContent`);
      assert.notEqual(next, first.title, 'the next step is offered');
      assert.equal(await page.eval(`sessionStorage.getItem('piano-practice.course-step')`), null, 'the step ended on leaving the player');

      // Delete course: two taps, and the offer is back.
      await page.click('.cc-more');
      await page.click('[data-course-delete]');
      await page.click('[data-course-delete]');
      await page.waitFor(`!document.querySelector('.pp .cc') && !document.querySelector('.pp [data-course-start]').hidden`, {what: 'the course gone'});
      assert.equal(await page.eval(`JSON.parse(localStorage.getItem('${COURSES}') || '{}')['${ID}'] ?? null`), null);
    },
  },
  {
    name: 'Course: a passage step listens first (hands together), then switches to Wait mode and starts',
    async run({base, page: open, assert}) {
      const page = await open(VIEWPORTS.desktop);
      await page.goto(base + '#/pieces', {settle: 100});
      const rec = {pieceId: ID, stepId: 'e2e-passage', targetId: ID, title: 'Bars 1–2, right hand', type: 'passage',
        setup: {section: [0, 1], hands: 'right', mode: 'wait', tempo: null}};
      await page.eval(`sessionStorage.setItem('piano-practice.course-step', ${JSON.stringify(JSON.stringify(rec))}); localStorage.setItem('piano-practice:song:${ID}', JSON.stringify({firstLookSeen: true})); 1`);
      await page.goto(base + `?c=${Date.now()}#/play/${ID}`);
      await waitForSong(page);
      await page.waitFor(`(s => s.intent === 'listen' && s.hands === 'both' && s.section[0] === 0 && s.section[1] === 1)(window.pianoPlayer.getState())`, {what: 'set up to listen first', timeout: 20000});
      assert.equal((await page.eval('window.pianoPlayer.getState()')).mode, 'wait');
      await page.eval(`window.pianoPlayer.setTempo(300); window.pianoPlayer.listen(); 1`);
      await page.waitFor(`(s => s.practicing && s.hands === 'right' && s.mode === 'wait' && s.intent === 'practice')(window.pianoPlayer.getState())`, {what: 'Wait mode started after the listen', timeout: 30000});
      assert.deepEqual((await page.eval('window.pianoPlayer.getState()')).section, [0, 1]);
      await page.eval(`window.pianoPlayer.stop(); sessionStorage.removeItem('piano-practice.course-step'); 1`);
    },
  },
];
