// Learn a piece, guided (Phase 12): the first-look card before the first play, the step-by-step
// plan with its one "Next step" button, steps ticked off by practice:result, the step kept when
// the piece is reopened, and the fingering toggle.
import {VIEWPORTS, overflow, waitForRoute, waitForSong} from './helpers.mjs';

const state = page => page.eval('window.pianoPlayer.getState()');

export const tests = [
  {
    name: 'first look: shown before the first play, Listen first starts listening, never shown again',
    async run({base, page: open, assert, catalog}) {
      const page = await open(VIEWPORTS.desktop);
      const song = catalog.songs.find(s => s.id === 'ode-to-joy') || catalog.songs[0];
      await page.goto(base + '#/play/' + encodeURIComponent(song.id));
      await waitForSong(page);
      await page.waitFor(`document.querySelector('#player .first-look')`, {what: 'the first-look card'});
      const text = await page.eval(`document.querySelector('#player .first-look').textContent`);
      assert.match(text, /Key/);
      assert.match(text, /Time/);
      assert.match(text, /Right hand/);
      await page.click('#player .first-look .primary-btn');
      await page.waitFor(`window.pianoPlayer.getState().playing`, {what: 'listening'});
      assert.equal(await page.eval(`!!document.querySelector('#player .first-look')`), false);
      await page.click('#um-play');
      // Reopen the piece: no card.
      await page.goto(base + '#/pieces');
      await waitForRoute(page, '#/pieces');
      await page.goto(base + '#/play/' + encodeURIComponent(song.id));
      await waitForSong(page);
      await new Promise(r => setTimeout(r, 800));
      assert.equal(await page.eval(`!!document.querySelector('#player .first-look')`), false, 'first look only once');
    },
  },
  {
    name: 'learn step by step: Next step sets the step up, a good result ticks it off, the step is kept',
    async run({base, page: open, assert, catalog}) {
      const page = await open(VIEWPORTS.desktop);
      const song = catalog.songs.find(s => s.id === 'ode-to-joy') || catalog.songs[0];
      // The browser profile is shared between tests: start this piece afresh.
      await page.goto(base + '#/pieces');
      await waitForRoute(page, '#/pieces');
      await page.eval(`localStorage.removeItem('piano-practice:song:' + ${JSON.stringify(song.id)}); localStorage.removeItem('piano-practice.progress.local'); 1`);
      await page.goto(base + '#/play/' + encodeURIComponent(song.id));
      await waitForSong(page);
      await page.waitFor(`document.querySelector('#player .first-look .quiet-btn')`, {what: 'the first-look card'});
      await page.click('#player .first-look .quiet-btn'); // "Learn it step by step"
      await page.waitFor(`!document.getElementById('learn-next').hidden`, {what: 'the Next step button'});
      // Step 1 is the whole piece, heard once: set up, the button starts it.
      let s = await state(page);
      assert.equal(s.hands, 'both');
      assert.deepEqual(s.section, [0, s.measureCount - 1]);
      assert.match(await page.eval(`document.getElementById('learn-next').textContent`), /Step 1 of \d+.*Listen to the whole piece/);
      await page.eval(`window.pianoPlayer.setTempo(400); 1`);
      await page.click('#learn-next');
      // When it ends, the first passage's listen starts by itself.
      await page.waitFor(`(s => s.playing && s.section[1] < s.measureCount - 1)(window.pianoPlayer.getState())`, {what: 'the passage listen started by itself', timeout: 40000});
      await page.eval(`window.pianoPlayer.setTempo(400); 1`);
      const sec = (await state(page)).section;
      // When that ends: the right hand in Wait mode, already practising.
      await page.waitFor(`(s => s.practicing && s.hands === 'right' && s.mode === 'wait')(window.pianoPlayer.getState())`, {what: 'Wait mode started by itself', timeout: 40000});
      s = await state(page);
      assert.deepEqual(s.section, sec);
      assert.match(await page.eval(`document.getElementById('learn-next').textContent`), /Right hand/);
      // A clean right-hand result ticks it off.
      await page.eval(`dispatchEvent(new CustomEvent('practice:result', {detail: {songId: ${JSON.stringify(song.id)}, title: 'x', section: ${JSON.stringify(sec)}, mode: 'wait', hands: 'right', tempo: 60, right: 20, wrong: 0, accuracy: 100, timing: null, durationMs: 4000, at: Date.now()}})); 1`);
      await page.waitFor(`/Left hand/.test(document.getElementById('learn-next').textContent)`, {what: 'the left-hand step next'});
      assert.deepEqual(await page.eval(`JSON.parse(localStorage.getItem('piano-practice:song:' + ${JSON.stringify(song.id)})).learnDone.length`), 3);
      await page.eval(`window.pianoPlayer.stop(); 1`);
      // The left-hand step, played for real with Loop on: the pass that completes it ends, then
      // the player stops quietly (no results card) on the next step.
      await page.click('#learn-next');
      s = await state(page);
      assert.equal(s.hands, 'left');
      await page.eval(`window.pianoPlayer.setLoop(true); window.pianoPlayer.practice(); 1`);
      for (let i = 0; i < 200 && await page.eval(`window.pianoPlayer.getState().practicing`); i++) {
        const notes = await page.eval(`[...document.querySelectorAll('#player .pkey.attack')].map(k => k.dataset.note)`);
        for (const n of notes) await page.tap(`#player .pkey[data-note="${n}"]`, {hold: 40});
        await new Promise(r => setTimeout(r, 60));
      }
      s = await state(page);
      assert.equal(s.practicing, false, 'stopped after the pass that completed the step');
      assert.equal(s.loop, true, 'loop left as the student set it');
      assert.equal(await page.eval(`document.getElementById('um-complete').hidden`), true, 'no results card');
      assert.match(await page.eval(`document.getElementById('learn-next').textContent`), /Next step.*Hands together/);
      assert.match(await page.eval(`document.getElementById('um-practice-status').textContent`), /Step done/);
      await page.eval(`window.pianoPlayer.setLoop(false); 1`);
      // Back to Pieces and into the piece again: the plan is still on its current step.
      await page.goto(base + '#/pieces');
      await waitForRoute(page, '#/pieces');
      assert.deepEqual(await overflow(page), []);
      await page.goto(base + '#/play/' + encodeURIComponent(song.id));
      await waitForSong(page);
      await page.waitFor(`/Hands together/.test(document.getElementById('learn-next').textContent)`, {what: 'the plan step kept'});
      assert.deepEqual(await overflow(page), []);
    },
  },
  {
    name: 'fingering numbers toggle in Settings; hand-position preview at the section start',
    async run({base, page: open, assert}) {
      const page = await open(VIEWPORTS.desktop);
      await page.goto(base + '#/play/' + encodeURIComponent('ex:scale:C:major:both:2:up-down'));
      await waitForSong(page);
      await page.waitFor(`document.querySelector('#um-sheet g.fing')`, {what: 'fingering in the score'});
      assert.equal(await page.eval(`getComputedStyle(document.querySelector('#um-sheet g.fing')).display !== 'none'`), true);
      await page.eval(`document.getElementById('set-fing').click(); 1`);
      assert.equal(await page.eval(`getComputedStyle(document.querySelector('#um-sheet g.fing')).display`), 'none');
      await page.eval(`document.getElementById('set-fing').click(); 1`);
      // Stopped at the start: the starting keys are ghosted; an exercise has no plan or first look.
      assert.ok(await page.eval(`document.querySelectorAll('#player .pkey.ghost').length >= 2`), 'ghosted starting keys');
      assert.equal(await page.eval(`document.getElementById('learn-next').hidden && !document.querySelector('#player .first-look')`), true);
    },
  },
];
