// What the student plays, in every mode (src/player.js `practice:notes`), and the skill profile
// it feeds (src/course/profile-store.js; localStorage on the static build).
import {VIEWPORTS, waitForSong} from './helpers.mjs';

const SONG = 'swan-lake-theme';

async function openSong(open, base) {
  const page = await open(VIEWPORTS.desktop);
  await page.goto(base + '#/pieces');
  await page.eval(`localStorage.setItem('piano-practice:settings', JSON.stringify({view: 'sheet'})); 1`);
  await page.goto(base + '#/play/' + SONG);
  await waitForSong(page);
  await page.eval(`(() => { document.querySelector('#player .first-look .fl-close')?.click();
    window.__notes = []; addEventListener('practice:notes', e => window.__notes.push(e.detail)); return 1; })()`);
  return page;
}

export const tests = [
  {
    name: 'notes log: playing along in Listen is recorded and learned from',
    async run({base, page: open, assert, sleep}) {
      const page = await open(VIEWPORTS.desktop);
      await page.goto(base + '#/pieces');
      await page.eval(`localStorage.removeItem('piano-practice.skills'); 1`);
      page.close();
      const p = await openSong(open, base);
      await p.eval(`window.pianoPlayer.setHands('both'); window.pianoPlayer.setSection(0, 1); 1`);
      // The first two right-hand onsets of the section.
      const targets = await p.eval(`(() => { const s = window.pianoPlayer.score(); const end = s.measures[1].end;
        const ts = [...new Set(s.events.filter(e => e.hand !== 'l' && e.t < end).map(e => e.t))].sort((a, b) => a - b).slice(0, 2);
        return ts.map(t => ({t, n: Math.max(...s.events.filter(e => e.hand !== 'l' && e.t === t).map(e => e.n))})); })()`);
      assert.equal(targets.length, 2, 'two right-hand notes to play');
      await p.eval(`window.pianoPlayer.listen(); 1`);
      await p.waitFor(`window.pianoPlayer.getState().playing`, {what: 'Listen started'});
      const tempo = await p.eval(`window.pianoPlayer.getState().tempo`);
      for (const {t, n} of targets) {
        for (;;) {
          const pos = await p.eval(`window.pianoPlayer.getState().position`);
          const ms = (t - pos) * 60000 / tempo;
          if (ms <= 25) break;
          await sleep(Math.min(ms - 20, 200));
        }
        await p.tap(`#player .pkey[data-note="${n}"]`, {hold: 60});
      }
      await sleep(300);
      await p.eval(`window.pianoPlayer.stop(); 1`);
      const d = await p.waitFor(`window.__notes.find(d => d.mode === 'listen')`, {what: 'a practice:notes event from Listen'});
      assert.equal(d.songId, SONG);
      assert.deepEqual(d.section, [0, 1]);
      assert.ok(d.played.length >= 2, `played notes recorded (${d.played.length})`);
      assert.equal(d.played[0].n, targets[0].n);
      assert.ok(Math.abs(d.played[0].t - targets[0].t) < 0.5, `played at the score time (${d.played[0].t} vs ${targets[0].t})`);
      assert.deepEqual(d.groups, []);
      // The static build keeps the profile in this browser.
      const prof = await p.waitFor(`(() => { const p = JSON.parse(localStorage.getItem('piano-practice.skills') || 'null'); return p && Object.keys(p.tags).length ? p : null; })()`,
        {what: 'the skill profile saved'});
      const name = await p.eval(`(() => { const N = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B']; const n = ${targets[0].n}; return N[n % 12] + (Math.floor(n / 12) - 1); })()`);
      assert.ok(prof.tags[`read:treble:${name}`]?.seen >= 1, `read:treble:${name} seen (${JSON.stringify(Object.keys(prof.tags).slice(0, 8))})`);
      assert.ok(prof.tags[`read:treble:${name}`]?.clean >= 1, 'played in time and in tune: clean');
      assert.ok(prof.updatedAt > 0);
      // Two notes are not enough to say anything yet: Settings → Your playing says so.
      assert.match(await p.eval(`document.querySelector('#settings .set-playing')?.textContent || ''`), /Your playing.*Play a few pieces and this fills in/);
    },
  },
  {
    name: 'notes log: Wait mode records each chord, with the wrong tries',
    async run({base, page: open, assert, sleep}) {
      const p = await openSong(open, base);
      await p.eval(`window.pianoPlayer.setMode('wait'); window.pianoPlayer.setHands('right'); window.pianoPlayer.setSection(0, 1); window.pianoPlayer.practice(); 1`);
      const attack = () => p.waitFor(`window.pianoPlayer.getState().practicing && (() => { const k = [...document.querySelectorAll('#player .pkey.attack')].map(k => +k.dataset.note); return k.length ? k : null; })()`,
        {what: 'keys to play', timeout: 20000});
      const first = await attack();
      for (const n of first) await p.tap(`#player .pkey[data-note="${n}"]`, {hold: 40});
      await p.waitFor(`window.pianoPlayer.getState().position > 0`, {what: 'the first chord accepted'});
      const second = await attack();
      const wrong = await p.eval(`[...document.querySelectorAll('#player .pkey')].map(k => +k.dataset.note)
        .filter(n => !${JSON.stringify(second)}.includes(n) && Math.abs(n - ${second[0]}) <= 5 && Math.abs(n - ${second[0]}) >= 1)[0]`);
      await p.tap(`#player .pkey[data-note="${wrong}"]`, {hold: 40});
      await sleep(100);
      for (const n of second) await p.tap(`#player .pkey[data-note="${n}"]`, {hold: 40});
      await sleep(200);
      await p.eval(`window.pianoPlayer.stop(); 1`);
      const d = await p.waitFor(`window.__notes.find(d => d.mode === 'wait')`, {what: 'a practice:notes event from Wait'});
      assert.ok(d.groups.length >= 2, `groups recorded (${d.groups.length})`);
      assert.equal(d.groups[0].ok, true, 'the first chord was clean');
      assert.deepEqual(d.groups[0].wrong, []);
      assert.equal(d.groups[1].ok, false, 'the second chord had a wrong try');
      assert.deepEqual(d.groups[1].wrong, [wrong]);
      assert.ok(d.played.length >= first.length + second.length + 1, 'every press is in played');
    },
  },
];
