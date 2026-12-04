// The piece page (src/app/piece-page.js, #/piece/<id>): title, composer, grade, the facts from the
// score (key, time, bars, length), Play first — the whole piece in the player, whose ← back comes
// back here — and the Working on toggle. A row on Pieces lands here; an unknown id goes to Pieces.
import {VIEWPORTS, overflow, waitForRoute, waitForSong} from './helpers.mjs';

const ID = 'swan-lake-theme';
const PAGE = '#/piece/' + ID;
const KEY = 'piano-practice.collections';
const factsShown = page => page.waitFor(`document.querySelectorAll('.pp[data-id="${ID}"] .pp-fact').length >= 4`, {what: 'the facts', timeout: 30000});

export const tests = [
  {
    name: 'Piece page: facts and Play; Play opens the whole piece; ← back returns here',
    async run({base, page: open, assert}) {
      const page = await open(VIEWPORTS.desktop);
      await page.goto(base + `?pp=${Date.now()}` + PAGE);
      await waitForRoute(page, PAGE);
      await factsShown(page);
      assert.equal(await page.eval(`document.querySelector('.view-host:not([hidden]) .page-title').textContent`), 'Swan Lake (Scene theme, easy)');
      assert.equal(await page.eval(`document.title`), 'Swan Lake (Scene theme, easy) · Piano Practice');
      assert.equal(await page.eval(`document.querySelector('.view-host:not([hidden]) .page-back').getAttribute('href')`), '#/pieces');
      const text = await page.eval(`document.querySelector('.pp').textContent`);
      for (const want of ['Pyotr Ilyich Tchaikovsky', 'Grade 1', 'B minor', '4/4', '8 bars', '♩ = 66', 'Both hands']) assert.ok(text.includes(want), `shows “${want}”: ${text}`);
      assert.equal(await page.eval(`document.querySelector('.pp .pp-play').textContent.trim()`), '▶Play');
      assert.equal(await page.eval(`document.querySelector('.pp .pp-play').getAttribute('href')`), '#/play/' + ID);
      await page.waitFor(`!document.querySelector('.pp [data-course-start]').hidden`, {what: 'the optional course offered'});
      assert.equal(await page.eval(`document.querySelector('.pp [data-course-start]').textContent`), 'Learn it with a course');
      assert.deepEqual(await overflow(page), []);

      // Play: the whole piece in the player.
      await page.click('.pp .pp-play');
      await waitForRoute(page, '#/play/');
      await waitForSong(page);
      const s = await page.eval('window.pianoPlayer.getState()');
      assert.equal(s.songId, ID);
      assert.deepEqual(s.section, [0, s.measureCount - 1], 'the whole piece');
      assert.equal(await page.eval(`document.querySelector('#player-back .back-label').textContent`), 'Piece');

      // ← back: the piece page again.
      await page.eval(`document.querySelector('#player .first-look .fl-close')?.click(); 1`);
      await page.click('#player-back');
      await page.waitFor(`location.hash === ${JSON.stringify(PAGE)}`, {what: 'back on the piece page'});
      await waitForRoute(page, PAGE);
      await factsShown(page);
    },
  },
  {
    name: 'Piece page: Working on toggles from here; a Pieces row lands here; an unknown id goes to Pieces',
    async run({base, page: open, assert}) {
      const page = await open(VIEWPORTS.phone);
      await page.goto(base + '#/pieces', {settle: 100});
      await page.eval(`['${KEY}', '${KEY}.pending'].forEach(k => localStorage.removeItem(k)); sessionStorage.removeItem('piano-practice.pieces.search'); 1`);
      await page.goto(base + `?pp=${Date.now()}#/pieces`);
      await page.waitFor(`document.querySelector('.pc-work[data-id="${ID}"] .pc-row')`, {what: 'the list'});
      await page.click(`.pc-work[data-id="${ID}"] .pc-row`);
      await page.waitFor(`location.hash === ${JSON.stringify(PAGE)}`, {what: 'the piece page'});
      await factsShown(page);
      assert.deepEqual(await overflow(page), []);

      const wo = '.pp .pp-wo';
      assert.equal(await page.eval(`document.querySelector('${wo}').getAttribute('aria-pressed')`), 'false');
      await page.click(wo);
      await page.waitFor(`document.querySelector('${wo}').getAttribute('aria-pressed') === 'true'`, {what: 'Working on, on'});
      assert.deepEqual(await page.eval(`JSON.parse(localStorage.getItem('${KEY}')).favourites`), [ID]);
      // Back on Pieces it is in the folder.
      await page.click('.view-host:not([hidden]) .page-back');
      await waitForRoute(page, '#/pieces');
      await page.waitFor(`document.querySelector('.pc-working .pc-citem[data-id="${ID}"]')`, {what: 'in Working on on Pieces'});
      await page.eval(`['${KEY}', '${KEY}.pending'].forEach(k => localStorage.removeItem(k)); 1`);

      // An id that isn't in the library: a toast, and Pieces.
      await page.eval(`location.hash = '#/piece/no-such-piece'`);
      await page.waitFor(`location.hash === '#/pieces'`, {what: 'unknown id → Pieces'});
      await page.waitFor(`/isn’t in your library/.test(document.body.textContent)`, {what: 'the toast'});
    },
  },
];
