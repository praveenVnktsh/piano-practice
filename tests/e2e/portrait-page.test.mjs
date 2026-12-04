// Upright iPad: the score is a page of music (several systems at printed size); the playhead moves
// down the systems while listening; landscape keeps the single unrolled line; Settings can go back.
import {VIEWPORTS, waitForSong} from './helpers.mjs';

const visibleSystems = `(() => { const h = document.getElementById('um-sheet').getBoundingClientRect();
  return [...document.querySelectorAll('#um-sheet svg g.system')].map(g => g.getBoundingClientRect()).filter(r => r.height > 20 && r.top >= h.top - 4 && r.bottom <= h.bottom + 4).length; })()`;
const playheadTop = `(() => { const p = document.querySelector('#um-sheet .playhead'); return p ? p.getBoundingClientRect().top : null; })()`;

async function openFurElise(page, base, catalog, settings) {
  const song = catalog.songs.find(s => s.id === 'fur-elise') || catalog.songs[0];
  await page.goto(base + '#/pieces');
  await page.eval(`localStorage.setItem('piano-practice:settings', JSON.stringify(${JSON.stringify(settings)})); 1`);
  await page.goto(base + '#/play/' + encodeURIComponent(song.id));
  await waitForSong(page);
  await page.eval(`document.querySelector('#player .first-look .fl-close')?.click(); 1`);
}

export const tests = [
  {
    name: 'portrait: a page of music, the playhead drops to the next system while listening',
    async run({base, page: open, assert, catalog, sleep}) {
      const page = await open(VIEWPORTS.portrait);
      await openFurElise(page, base, catalog, {view: 'sheet', zoom: 1});
      await page.waitFor(`document.getElementById('player').classList.contains('page-mode') && ${visibleSystems} >= 4`, {what: 'four systems on the page', timeout: 20000});
      const n = await page.eval(`window.pianoPlayer.getState().measureCount`);
      await page.eval(`window.pianoPlayer.setSection(0, ${n - 1}); window.pianoPlayer.setTempo(160); 1`);
      await sleep(300);
      const top0 = await page.eval(playheadTop);
      await page.eval(`window.pianoPlayer.listen(); 1`);
      await page.waitFor(`${playheadTop} > ${top0} + 40`, {what: 'the playhead on the second system', timeout: 15000});
      assert.match(await page.eval(`document.getElementById('um-page').textContent`), /^Page 1 of \d+$/);
      await page.eval(`window.pianoPlayer.stop(); 1`);
      // Pages in portrait is the same page of music, not three bars a page.
      await page.eval(`document.querySelector('#player input[name="menu-view"][value="pages"]').click(); 1`);
      await sleep(600);
      assert.ok(await page.eval(`document.getElementById('player').classList.contains('page-mode')`), 'Pages upright is a page of music');
      assert.ok(await page.eval(visibleSystems) >= 4, 'Pages upright shows several systems');
      // Settings → Upright iPad: One line goes back to the single line.
      await page.eval(`(() => { const i = document.querySelector('#settings input[name="upright"][value="line"]'); i.checked = true; i.dispatchEvent(new Event('change')); })(); 1`);
      await page.waitFor(`!document.getElementById('player').classList.contains('page-mode')`, {what: 'one line again'});
      assert.equal(await page.eval(`JSON.parse(localStorage.getItem('piano-practice:settings')).upright`), 'line');
    },
  },
  {
    name: 'landscape: the single unrolled line, as before',
    async run({base, page: open, assert, catalog, sleep}) {
      const page = await open(VIEWPORTS.desktop);
      await openFurElise(page, base, catalog, {view: 'sheet', zoom: 1});
      await sleep(800);
      assert.ok(!(await page.eval(`document.getElementById('player').classList.contains('page-mode')`)), 'no page mode in landscape');
      assert.equal(await page.eval(`document.querySelectorAll('#um-sheet .sheet-track svg g.system').length`), 1, 'one long system');
    },
  },
];
