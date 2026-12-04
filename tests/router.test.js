// Hash routes (src/app/router.js): Pieces is home, the piece page and the player take an id, and
// every other path (the old places) falls back to Pieces.
import {describe, it, expect} from 'vitest';
import {parseRoute, pieceHref, playHref} from '../src/app/router.js';

describe('routes', () => {
  it('pieces is home; old places fall back to pieces', () => {
    for (const h of ['', '#/', '#/today', '#/exercises', '#/progress', '#/technique', '#/exercises/theory/intervals', '#/nope'])
      expect(parseRoute(h)).toEqual({name: 'pieces'});
    expect(parseRoute('#/pieces')).toEqual({name: 'pieces'});
  });
  it('piece page and player take an id', () => {
    expect(parseRoute(pieceHref('swan-lake-theme'))).toEqual({name: 'piece', id: 'swan-lake-theme'});
    expect(parseRoute(playHref('ex:scale:C'))).toEqual({name: 'play', id: 'ex:scale:C'});
    expect(parseRoute('#/piece/a%20b')).toEqual({name: 'piece', id: 'a b'});
  });
});
