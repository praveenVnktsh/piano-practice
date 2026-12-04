// The routes at desktop, iPad portrait and phone sizes (src/app/router.js): the menu is Pieces ·
// Settings, every old place opens Pieces, #/piece/<id> opens the piece page, Settings opens over
// Pieces; no horizontal overflow, no console errors.
import {OLD_PLACES, VIEWPORTS, describeViewport, overflow, waitForRoute, waitForSong} from './helpers.mjs';

export const tests = Object.entries(VIEWPORTS).map(([label, viewport]) => ({
  name: `routes at ${label} ${describeViewport(viewport)}`,
  timeout: 150000,
  async run({base, page: open, assert, catalog}) {
    const page = await open(viewport);
    await page.goto(base + '#/pieces', {settle: 300});
    await waitForRoute(page, '#/pieces');
    const problems = [];
    const check = async hash => { const bad = await overflow(page); if (bad.length) problems.push(`${hash}: ${bad.join('; ')}`); };

    // The menu: Pieces and Settings, nothing more.
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('.nav .nav-link')].map(a => a.textContent.trim())`), ['Pieces', 'Settings']);
    await check('#/pieces');

    // Settings opens from the menu over Pieces, with its own rows and the shell's (help, backup).
    await page.click('.nav-settings');
    await page.waitFor(`!document.getElementById('settings').hidden`, {what: 'Settings open over Pieces'});
    await page.waitFor(`!!document.querySelector('#settings [data-sound]') && !!document.querySelector('#settings #diag-open') && !!document.querySelector('#settings .bk')`,
      {what: 'sound, diagnostics and backup rows in Settings'});
    await check('#/pieces + Settings');
    await page.click('#settings-close');
    await page.waitFor(`document.getElementById('settings').hidden`, {what: 'Settings closed'});

    // Every old place is Pieces now, with the address to match.
    for (const hash of OLD_PLACES) {
      await page.eval(`location.hash = ${JSON.stringify(hash)}`);
      await page.waitFor(`location.hash === '#/pieces'`, {what: `${hash} → #/pieces`});
      await waitForRoute(page, '#/pieces');
    }

    // The piece page, the player and a generated piece.
    const id = catalog.songs[0].id;
    await page.eval(`location.hash = ${JSON.stringify('#/piece/' + encodeURIComponent(id))}`);
    await page.waitFor(`!!document.querySelector('.pp .pp-fact') && document.querySelector('.view-host:not([hidden]) .page-title').textContent !== 'Piece'`, {what: 'the piece page with its facts'});
    await check('#/piece/<id>');
    await page.eval(`location.hash = ${JSON.stringify('#/play/' + encodeURIComponent(id))}`);
    await waitForRoute(page, '#/play/');
    await waitForSong(page);
    await check('#/play/<id>');
    for (const hash of ['#/play/' + encodeURIComponent('sr:grade-2:4821')]) {
      await page.eval(`location.hash = ${JSON.stringify(hash)}`);
      await waitForRoute(page, hash);
      await page.waitFor(`window.pianoPlayer.getState().songId === 'sr:grade-2:4821'`, {what: 'a sight-reading piece', timeout: 30000});
      await waitForSong(page);
      await new Promise(r => setTimeout(r, 400)); // let fonts and late layout settle
      await check(hash);
    }
    assert.deepEqual(problems, [], 'horizontal overflow');
  },
}));
