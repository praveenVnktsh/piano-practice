import {describe, expect, it} from 'vitest';
import {systemsOfPage, pageStarts, lastOnPage, pageOfSystem, systemAt} from '../src/page-layout.mjs';

// A measure box on the rendered page: {x0, x1, top, bottom} (px), or null when not drawn.
const box = (x0, x1, top, h = 100) => ({x0, x1, top, bottom: top + h});

describe('systemsOfPage', () => {
  it('groups measures into systems by their line on the page', () => {
    const boxes = [
      box(40, 200, 10), box(200, 380, 12, 96), box(380, 560, 8, 104), // system 1 (ledger lines vary the box)
      box(50, 260, 150), box(260, 560, 150), // system 2
      box(50, 560, 300), // system 3: one long bar
    ];
    expect(systemsOfPage(boxes)).toEqual([
      {first: 0, last: 2, top: 8, bottom: 112, x0: 40, x1: 560},
      {first: 3, last: 4, top: 150, bottom: 250, x0: 50, x1: 560},
      {first: 5, last: 5, top: 300, bottom: 400, x0: 50, x1: 560},
    ]);
  });
  it('one unbroken line is one system', () => {
    const boxes = Array.from({length: 40}, (_, i) => box(i * 100, i * 100 + 100, i % 3));
    const s = systemsOfPage(boxes);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({first: 0, last: 39, x0: 0, x1: 4000});
  });
  it('a bar that wraps to the left starts a new system even when its notes reach up into the line above', () => {
    const boxes = [box(40, 300, 100), box(300, 560, 100), box(40, 560, 180, 140)];
    expect(systemsOfPage(boxes).map(s => [s.first, s.last])).toEqual([[0, 1], [2, 2]]);
  });
  it('skips measures that were not drawn', () => {
    const boxes = [box(0, 100, 0), null, box(100, 200, 0), box(0, 200, 200)];
    expect(systemsOfPage(boxes).map(s => [s.first, s.last])).toEqual([[0, 2], [3, 3]]);
    expect(systemsOfPage([])).toEqual([]);
    expect(systemsOfPage([null, null])).toEqual([]);
  });
});

// Systems 150 px tall with 50 px between them.
const systems = n => Array.from({length: n}, (_, i) => ({first: i, last: i, top: i * 200, bottom: i * 200 + 150}));

describe('pageStarts', () => {
  it('a page holds the systems that fit; the next one starts at its last system (half-page turn)', () => {
    // 750 px: systems 0..3 fit (0 → 750).
    expect(lastOnPage(systems(10), 0, 750)).toBe(3);
    expect(pageStarts(systems(10), 750)).toEqual([0, 3, 6]);
  });
  it('no overlap: pages follow on', () => {
    expect(pageStarts(systems(10), 750, 0)).toEqual([0, 4, 8]);
  });
  it('the last page is never empty: no page starts at a system the previous page already ends on', () => {
    // 0..3, 3..6, and 6 is the final system: no third page.
    expect(pageStarts(systems(7), 750)).toEqual([0, 3]);
    expect(pageStarts(systems(8), 750)).toEqual([0, 3, 6]);
  });
  it('everything fits: one page', () => {
    expect(pageStarts(systems(3), 750)).toEqual([0]);
    expect(pageStarts([], 750)).toEqual([0]);
  });
  it('a system taller than the card still moves on, one system per page', () => {
    expect(pageStarts(systems(4), 100)).toEqual([0, 1, 2, 3]);
    expect(pageStarts(systems(4), 360)).toEqual([0, 1, 2]); // two fit, overlap one → advance one
  });
});

describe('pageOfSystem / systemAt', () => {
  it('the page turns when the playhead reaches the last system of the page', () => {
    const starts = [0, 3, 6];
    expect([0, 1, 2, 3, 4, 5, 6, 9].map(i => pageOfSystem(starts, i))).toEqual([0, 0, 0, 1, 1, 1, 2, 2]);
  });
  it('finds the system holding a value in sorted ranges', () => {
    const ranges = [[0, 4], [4, 9], [9, 12]];
    expect([-1, 0, 3.9, 4, 8, 9, 12, 20].map(v => systemAt(ranges, v))).toEqual([0, 0, 0, 1, 1, 2, 2, 2]);
    expect(systemAt([], 3)).toBe(-1);
  });
});
