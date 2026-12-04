// Upright iPad: the score as a printed page (src/player.js, "page mode"). Pure layout helpers.
//
//   systemsOfPage(measureBoxes)   measure boxes on the rendered page → systems (lines of music)
//   pageStarts(systems, height)   which system each page starts on: as many systems as fit the
//                                 card; the next page starts at the previous page's last system
//                                 (a half turn, so the eyes never lose the place)
//   pageOfSystem(starts, i)       the page shown while the playhead is on system i
//   systemAt(ranges, v)           index of the [from, to) range holding v (sorted, contiguous)

/**
 * Groups measure boxes ({x0, x1, top, bottom} in px, or null when not drawn; index = measure)
 * into systems: a bar that starts left of the one before it, or lies wholly below the current
 * line, begins a new system.
 * → [{first, last, top, bottom, x0, x1}] (measure indexes, px).
 */
export function systemsOfPage(boxes) {
  const out = [];
  let cur = null, prev = null;
  boxes.forEach((b, i) => {
    if (!b) return;
    if (!cur || b.x0 < prev.x0 - 1 || b.top >= cur.bottom) {
      cur = {first: i, last: i, top: b.top, bottom: b.bottom, x0: b.x0, x1: b.x1};
      out.push(cur);
    } else {
      cur.last = i;
      cur.top = Math.min(cur.top, b.top);
      cur.bottom = Math.max(cur.bottom, b.bottom);
      cur.x1 = Math.max(cur.x1, b.x1);
    }
    prev = b;
  });
  return out;
}

/** The last system that fits on a page `height` px tall starting at system `start` (at least `start`). */
export function lastOnPage(systems, start, height) {
  let last = start;
  while (last + 1 < systems.length && systems[last + 1].bottom - systems[start].top <= height) last++;
  return last;
}

/**
 * The first system of each page. Page n starts at the last system of page n − 1 (`overlap` = 1),
 * always moving on by at least one system; no page is added once a page reaches the final system.
 */
export function pageStarts(systems, height, overlap = 1) {
  const starts = [0];
  if (!systems.length) return starts;
  for (;;) {
    const s = starts.at(-1), last = lastOnPage(systems, s, height);
    if (last >= systems.length - 1) return starts;
    starts.push(Math.max(s + 1, last + 1 - overlap));
  }
}

/** The page to show while the playhead is on system `i`: the last page starting at or before it. */
export function pageOfSystem(starts, i) {
  let k = 0;
  while (k + 1 < starts.length && starts[k + 1] <= i) k++;
  return k;
}

/** Index of the range [from, to) holding `v` in sorted, contiguous ranges (clamped); −1 when empty. */
export function systemAt(ranges, v) {
  if (!ranges.length) return -1;
  let lo = 0, hi = ranges.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ranges[mid][0] <= v) lo = mid; else hi = mid - 1; }
  return lo;
}
