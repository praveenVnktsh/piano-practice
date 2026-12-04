// "Working on": the student's one folder. First on Pieces and always open; a ＋ / ✓ toggle on each
// library row; a toggle in the player's ⋯ menu (not for exercises or sight-reading pieces).
// The browser profile is shared by every e2e test: this one resets the storage it relies on.
import {VIEWPORTS, waitForSong} from './helpers.mjs';

const KEY = 'piano-practice.collections';
const stored = page => page.eval(`(JSON.parse(localStorage.getItem('${KEY}') || 'null') || {favourites: []}).favourites`);
const fresh = async (page, base, hash) => {
  await page.goto(base + '#/pieces', {settle: 100});
  await page.eval(`['${KEY}', '${KEY}.pending', 'piano-practice.pieces.filters'].forEach(k => localStorage.removeItem(k)); 1`);
  await page.goto(base + `?wo=${Date.now()}` + hash); // a new document: the store reads the cleared copy
};

export const tests = [
  {
    name: 'Pieces: Working on comes first, starts empty, and fills from the ＋ toggle',
    async run({base, page: open, assert, sleep}) {
      const page = await open(VIEWPORTS.desktop);
      await fresh(page, base, '#/pieces');
      await page.waitFor(`document.querySelector('.pc-link')`, {what: 'the programme'});
      const first = await page.eval(`document.querySelector('.pc-list').firstElementChild.className`);
      assert.match(first, /pc-working/, 'the Working on folder is the first thing on the page');
      assert.match(await page.eval(`document.querySelector('.pc-working').textContent`), /Nothing here yet — tap ＋ beside a piece/);
      assert.equal(await page.eval(`document.querySelectorAll('.pc-star').length`), 0, 'no stars left');

      // Add two pieces; the newest goes on top.
      const ids = await page.eval(`[...document.querySelectorAll('.pc-composer .pc-work')].slice(0, 2).map(w => w.dataset.id)`);
      for (const id of ids) {
        const sel = `.pc-work[data-id="${id}"] .pc-wo`;
        assert.equal(await page.eval(`document.querySelector('${sel}').getAttribute('aria-pressed')`), 'false');
        await page.click(sel);
        await page.waitFor(`document.querySelector('.pc-working .pc-citem[data-id="${id}"]')`, {what: `${id} in Working on`});
        assert.equal(await page.eval(`document.querySelector('${sel}').getAttribute('aria-pressed')`), 'true');
        assert.equal(await page.eval(`document.querySelector('${sel}').textContent`), '✓ Working on');
      }
      assert.deepEqual(await page.eval(`[...document.querySelectorAll('.pc-working .pc-citem')].map(li => li.dataset.id)`), [ids[1], ids[0]]);
      assert.deepEqual(await stored(page), [ids[1], ids[0]], 'kept in the collections document (as favourites)');
      assert.ok(await page.eval(`!!document.querySelector('.pc-working .pc-play')`), 'two pieces can be played as a setlist');

      // Reorder with ↓, then take one out with ×.
      await page.click(`.pc-working .pc-citem[data-id="${ids[1]}"] .pc-mv[aria-label$=" down"]`);
      await page.waitFor(`document.querySelector('.pc-working .pc-citem').dataset.id === '${ids[0]}'`, {what: 'reordered'});
      assert.deepEqual(await stored(page), [ids[0], ids[1]]);
      await page.click(`.pc-working .pc-citem[data-id="${ids[0]}"] .pc-out`);
      await page.waitFor(`document.querySelectorAll('.pc-working .pc-citem').length === 1`, {what: 'one piece left'});
      assert.equal(await page.eval(`document.querySelector('.pc-work[data-id="${ids[0]}"] .pc-wo').getAttribute('aria-pressed')`), 'false');

      // The filter shows only those pieces.
      await page.click('.pc-fwork');
      await sleep(200);
      assert.deepEqual(await page.eval(`[...document.querySelectorAll('.pc-work')].map(w => w.dataset.id)`), [ids[1]]);
      await page.click('.pc-fwork');
      await page.eval(`['${KEY}', 'piano-practice.pieces.filters'].forEach(k => localStorage.removeItem(k)); 1`);
    },
  },
  {
    name: 'player: ⋯ → Working on adds and removes the piece; not offered for sight-reading',
    async run({base, page: open, assert, catalog}) {
      const page = await open(VIEWPORTS.desktop);
      const id = catalog.songs[0].id;
      await fresh(page, base, '#/play/' + encodeURIComponent(id));
      await waitForSong(page);
      await page.click('#more-btn');
      assert.equal(await page.eval(`document.getElementById('working-btn').getAttribute('aria-pressed')`), 'false');
      await page.click('#working-btn');
      await page.waitFor(`document.getElementById('working-btn').getAttribute('aria-pressed') === 'true'`, {what: 'toggle on'});
      assert.deepEqual(await stored(page), [id]);
      await page.click('#working-btn');
      await page.waitFor(`document.getElementById('working-btn').getAttribute('aria-pressed') === 'false'`, {what: 'toggle off'});
      assert.deepEqual(await stored(page), []);
      await page.eval(`location.hash = '#/play/' + encodeURIComponent('sr:grade-2:4821')`);
      await page.waitFor(`window.pianoPlayer.getState().songId === 'sr:grade-2:4821'`, {what: 'a sight-reading piece', timeout: 30000});
      assert.equal(await page.eval(`document.getElementById('collect-group').hidden`), true, 'not for generated pieces');
      await page.eval(`localStorage.removeItem('${KEY}'); 1`);
    },
  },
];
