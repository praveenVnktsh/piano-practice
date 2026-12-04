// A course's sight-reading step: an 'sr:c:…' id (a passage generated in a piece's style, src/sightread/)
// opens in the player from its address with the bars and range it asked for.
import {constrainedSightReadingId} from '../../src/sightread/index.js';
import {VIEWPORTS, waitForRoute, waitForSong} from './helpers.mjs';

const PARAMS = {fifths: 2, mode: 'minor', hands: 'right', low: 71, high: 78, values: [1, 0.5], bars: 4, seed: 7};

export const tests = [
  {
    name: 'a course sight-reading passage (sr:c:…) opens in the player: 4 bars, notes in range',
    async run({base, page: open, assert}) {
      const id = constrainedSightReadingId(PARAMS);
      const page = await open(VIEWPORTS.desktop);
      await page.goto(base + '#/play/' + encodeURIComponent(id));
      await waitForRoute(page, '#/play/');
      await waitForSong(page);
      const s = await page.eval('window.pianoPlayer.getState()');
      assert.equal(s.songId, id);
      assert.equal(s.measureCount, 4);
      assert.match(s.title, /B minor/);
      const score = await page.eval('window.pianoPlayer.score()');
      assert.equal(score.measures.length, 4);
      assert.ok(score.events.length > 4, 'has notes');
      for (const e of score.events) assert.ok(e.n >= 71 && e.n <= 78, `note ${e.n} within 71..78`);
      assert.ok(score.events.every(e => e.hand === 'r'), 'right hand only');
    },
  },
];
