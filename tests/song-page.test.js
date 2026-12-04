// @vitest-environment jsdom
// Upright iPad (page mode): the piece laid out as a page of music must draw the very notes the
// song's events name (same element ids), broken into several systems, and re-lay out on resize.
import {readFileSync} from 'node:fs';
import {expect, test} from 'vitest';
import {loadSong} from '../src/song.js';

const file = id => readFileSync('public/' + JSON.parse(readFileSync('public/songs/catalog.json', 'utf8')).songs.find(s => s.id === id).file, 'utf8');
const noteIds = svg => [...svg.matchAll(/<g [^>]*class="note"[^>]*>/g)].map(m => m[0].match(/id="([^"]+)"/)[1]);
const systems = svg => (svg.match(/class="system"/g) || []).length;

test('page layout: same note ids as the song, several systems, narrower → more systems', async () => {
  const song = await loadSong({data: file('fur-elise')});
  const full = noteIds(song.fullSvg());
  const wide = await song.pageSvg({width: 740, scale: 45});
  expect(noteIds(wide)).toEqual(full);
  expect(new Set(song.events.map(e => e.id)).size).toBeGreaterThan(0);
  for (const e of song.events) expect(full).toContain(e.id);
  expect(systems(wide)).toBeGreaterThan(8);
  const narrow = await song.pageSvg({width: 500, scale: 45});
  expect(noteIds(narrow)).toEqual(full);
  expect(systems(narrow)).toBeGreaterThan(systems(wide));
  // Another song loaded in between: the page toolkit reloads the right one.
  const other = await loadSong({data: file('ode-to-joy')});
  expect(noteIds(await other.pageSvg({width: 740, scale: 45}))).toEqual(noteIds(other.fullSvg()));
  expect(noteIds(await song.pageSvg({width: 740, scale: 45}))).toEqual(full);
}, 60000);
