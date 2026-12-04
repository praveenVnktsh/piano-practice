// Two fingers on the sheet (iPad): moving them together pans (sideways scrubs the music) and must not
// zoom; spreading them apart zooms. Fingers drift a little while panning, the way real ones do.
import {VIEWPORTS, waitForSong} from './helpers.mjs';

const zoomOf = page => page.eval(`parseFloat(getComputedStyle(document.getElementById('player') || document.documentElement).getPropertyValue('--sheet-zoom')) || parseFloat(document.querySelector('#zoom-level')?.textContent) / 100`);

async function gesture(page, sheet, from, to, steps = 12) {
  const pts = (k) => from.map((p, i) => ({x: p.x + (to[i].x - p.x) * k + sheet.x, y: p.y + (to[i].y - p.y) * k + sheet.y, id: i}));
  await page.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: pts(0)});
  for (let s = 1; s <= steps; s++) await page.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: pts(s / steps)});
  await page.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
}

export const tests = [
  {
    name: 'touch: a two-finger pan on the sheet scrubs without zooming; a spread zooms',
    async run({base, page: open, assert, catalog, sleep}) {
      const page = await open({...VIEWPORTS.portrait, mobile: true});
      const song = catalog.songs.find(s => s.id === 'fur-elise') || catalog.songs[0];
      await page.goto(base + '#/pieces');
      await page.eval(`localStorage.setItem('piano-practice:settings', JSON.stringify({view: 'sheet', zoom: 1})); 1`);
      await page.goto(base + '#/play/' + encodeURIComponent(song.id));
      await waitForSong(page);
      await page.eval(`document.querySelector('#player .first-look .fl-close')?.click(); 1`);
      await sleep(300);
      const sheet = await page.eval(`(() => { const r = document.getElementById('um-sheet').getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2}; })()`);
      const zoom0 = await page.eval(`document.querySelector('#zoom-level').textContent`);
      const pos0 = await page.eval(`window.pianoPlayer.getState().position`);
      // Pan left with both fingers; their spread wobbles by ~15px on the way.
      await gesture(page, sheet, [{x: -60, y: 0}, {x: 60, y: 0}], [{x: -260, y: 4}, {x: -128, y: -3}]);
      await sleep(300);
      assert.equal(await page.eval(`document.querySelector('#zoom-level').textContent`), zoom0, 'a two-finger pan left the zoom alone');
      const pos1 = await page.eval(`window.pianoPlayer.getState().position`);
      assert.ok(pos1 > pos0, `panning left moved forward through the music (${pos0} → ${pos1})`);
      // Spread the fingers: zooms in.
      await gesture(page, sheet, [{x: -40, y: 0}, {x: 40, y: 0}], [{x: -160, y: 0}, {x: 160, y: 0}]);
      await sleep(300);
      const zoom1 = parseFloat(await page.eval(`document.querySelector('#zoom-level').textContent`));
      assert.ok(zoom1 > parseFloat(zoom0), `spreading two fingers zoomed in (${zoom0} → ${zoom1}%)`);
    },
  },
];
