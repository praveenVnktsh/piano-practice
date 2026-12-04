// Pieces (src/app/pieces.js): one list, easiest → hardest; ▶ opens the whole piece in the player;
// a row opens the piece's page (#/piece/<id>, sent on to the player until the page exists); the
// search narrows the list; "Import a score" is at hand.
import {VIEWPORTS, waitForRoute, waitForSong} from './helpers.mjs';

const SEARCH = 'piano-practice.pieces.search';
const fresh = async (page, base) => {
  await page.goto(base + '#/pieces', {settle: 100});
  await page.eval(`sessionStorage.removeItem('${SEARCH}'); 1`);
  await page.goto(base + `?pc=${Date.now()}#/pieces`);
  await waitForRoute(page, '#/pieces');
  await page.waitFor(`document.querySelector('.pc-all .pc-row')`, {what: 'the list'});
};

export const tests = [
  {
    name: 'Pieces: easiest first, grades never go down; ▶ plays, a row opens the piece',
    async run({base, page: open, assert}) {
      const page = await open(VIEWPORTS.desktop);
      await fresh(page, base);
      const grades = await page.eval(`[...document.querySelectorAll('.pc-all .pc-work')].map(w => +w.dataset.grade)`);
      assert.ok(grades.length > 20, 'the whole library is listed');
      assert.equal(grades[0], 0, 'the first piece is a Grade 0 piece');
      for (let i = 1; i < grades.length; i++) assert.ok(grades[i] >= grades[i - 1], `grades never decrease (row ${i}: ${grades[i - 1]} → ${grades[i]})`);
      assert.equal(await page.eval(`document.querySelector('.pc-all .pc-diff').textContent`), 'Beginner');
      assert.ok(await page.eval(`!!document.querySelector('.page-aside .pc-import')`), 'Import a score in the page head');
      assert.equal(await page.eval(`!!document.querySelector('.pc-filters, .pc-collections, .pc-composer')`), false, 'no filters, collections or composer groups');

      // ▶ opens the whole piece in the player.
      const id = await page.eval(`document.querySelector('.pc-all .pc-work').dataset.id`);
      assert.equal(await page.eval(`document.querySelector('.pc-all .pc-play').getAttribute('href')`), '#/play/' + encodeURIComponent(id));
      await page.click('.pc-all .pc-play');
      await waitForRoute(page, '#/play/');
      await waitForSong(page);
      assert.equal(await page.eval('window.pianoPlayer.getState().songId'), id);
      await page.click('#player-back');
      await waitForRoute(page, '#/pieces');

      // The row opens the piece's page (Stage 1: the player, via #/piece/<id>).
      const second = await page.eval(`document.querySelectorAll('.pc-all .pc-work')[1].dataset.id`);
      const row = `.pc-work[data-id="${second}"] .pc-row`;
      assert.equal(await page.eval(`document.querySelector('${row}').getAttribute('href')`), '#/piece/' + encodeURIComponent(second));
      await page.click(row);
      await page.waitFor(`location.hash === ${JSON.stringify('#/play/' + encodeURIComponent(second))}`, {what: 'the piece opened'});
      await waitForSong(page);
      assert.equal(await page.eval('window.pianoPlayer.getState().songId'), second);
    },
  },
  {
    name: 'Pieces: the search leaves only what matches, and is remembered for the session',
    async run({base, page: open, assert, sleep}) {
      const page = await open(VIEWPORTS.portrait);
      await fresh(page, base);
      await page.eval(`(() => { const i = document.querySelector('.pc-search-input'); i.value = 'swan'; i.dispatchEvent(new Event('input')); })(), 1`);
      await sleep(150);
      const titles = await page.eval(`[...document.querySelectorAll('.pc-work .pc-title-text')].map(t => t.textContent)`);
      assert.ok(titles.length >= 1, 'something matches');
      for (const t of titles) assert.match(t, /Swan Lake/);
      assert.equal(await page.eval(`!!document.querySelector('.pc-working')`), false, 'Working on steps aside while searching');
      // Back from a piece, the search is still there.
      await page.click('.pc-work .pc-play');
      await waitForSong(page);
      await page.click('#player-back');
      await waitForRoute(page, '#/pieces');
      assert.equal(await page.eval(`document.querySelector('.pc-search-input').value`), 'swan');
      await page.eval(`(() => { const i = document.querySelector('.pc-search-input'); i.value = 'no such piece at all'; i.dispatchEvent(new Event('input')); })(), 1`);
      await sleep(100);
      assert.match(await page.eval(`document.querySelector('.pc-list').textContent`), /Nothing in the library matches/);
      await page.eval(`sessionStorage.removeItem('${SEARCH}'); 1`);
    },
  },
];
