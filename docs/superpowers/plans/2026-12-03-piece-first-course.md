# Piece-first app and courses: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cut the app down to Pieces → piece page → Play (or an optional course), remove the
teacher, learn the student's skills from everything they play (Listen included), and let Claude
(via `claude -p` on the Mac) plan a course that fills the gaps a piece needs.

**Architecture:** Plain ES modules + Vite. Pure logic in `.mjs` files with vitest tests
(`src/course/*.mjs`); thin DOM views; a dev-server plugin (`course/plugin.js`) owns `.data/`
files and the `claude` subprocess. The player only gains one emitted event (`practice:notes`)
and a "Back to the course" hook; everything else consumes events.

**Tech stack:** Vite 6, vitest 4, jsdom, Verovio (existing), headless Chrome e2e over CDP
(`tests/e2e/`), Claude Code CLI (`claude -p --output-format json`).

**Spec:** `docs/superpowers/specs/2026-12-03-piece-first-course-design.md`

## Global constraints

- Menu: **Pieces · Settings** only. Old routes redirect to `#/pieces`; `#/play/<id>` unchanged.
- The course is optional and never gates Play or any section.
- Never write the real `.data/` or `.teacher/` in tests (use temp dirs / env overrides).
- Headless Chrome always `--mute-audio` (already in `tests/e2e/cdp.mjs`).
- Copyrighted songs (`public/songs/local/`) stay local; never commit `.data/`, `.teacher/`, `.env`, `.notes/`.
- Public site: no Mac endpoints; course planning there is always `rules`.
- Before merging anything touching the player or CSS: frame-time check on Für Elise, whole
  piece, sheet view (p50 ≈ 16.7 ms) — see memory `perf-check-long-piece`.
- Ship per stage: `npm test`, `npx eslint src tests`, `node tests/e2e/run.mjs`, push
  `practice-room`, PR → CI green → merge → `node tools/publish-site.mjs`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File map

| File | Stage | Responsibility |
|---|---|---|
| `src/app/sidebar.js` | 1 | PLACES = Pieces, Settings (settings opens the player's settings modal) |
| `src/app/router.js` | 1, 2 | routes `/pieces`, `/piece/<id>`, `/play/<id>`; everything else → `pieces` |
| `src/app/index.js` | 1, 2 | VIEWS reduced to pieces + piece; teacher/today/exercises/progress wiring removed |
| `src/main.js` | 1 | no teacher mount |
| `src/app/pieces.js`, `pieces.css` | 1 | one list sorted by difficulty, Working on on top, search, ▶ per row, row → piece page |
| `src/app/difficulty.mjs` | 1 | `difficultyRank(entry)` pure sort key |
| `src/player.js` | 1, 3 | drop `attachBarNotes`; Settings modal reachable when the player is hidden; emit `practice:notes`; course step hook |
| `index.html` | 1 | `#settings` modal moved out of `#player` so it can open from Pieces |
| `vite.config.js` | 1, 3 | drop `teacher()`; add `course()` |
| delete: `teacher/`, `src/teacher/`, `src/today/`, `src/record/send.js` "send to teacher" button, teacher tests | 1 | |
| `src/app/piece-page.js`, `piece-page.css` | 2 | piece page: facts, Play, Learn it, checklist slot |
| `src/course/recorder.mjs` | 3 | session → per-note outcomes (Listen matching) |
| `src/course/profile.mjs` | 3 | tags + decayed counters + confusions + `noticed()` summary |
| `src/course/profile-store.js` | 3 | load/save `.data/skills.json` (`/__course/skills`) or localStorage; listens for `practice:notes` |
| `src/course/skills.mjs` | 4 | `pieceSkills(score, entry)` |
| `src/course/evidence.mjs` | 4 | `skillEvidence(profile, skills, progressDoc)` |
| `src/course/steps.mjs` | 4 | step types, `validateCourse`, `stepEntry(step, piece)` → playable entry/source |
| `src/course/rules.mjs` | 4 | `rulePlan(skills, evidence, piece)` |
| `course/plugin.js`, `course/claude.js`, `course/brief.md`, `course/store.js` | 4 | `/__course/*`, `claude -p`, `.data/courses.json`, `.data/skills.json` |
| `src/course/store.js` | 4 | client: get/save course, request plan (Mac) or rules (static) |
| `src/course/checklist.js`, `course.css` | 4 | checklist UI on the piece page; step → player; results → done |

---

## Stage 0: upright iPad = a printed page (ships alone, first)

Today an upright iPad shows either one line blown up to fill the card (Sheet) or 3 bars per
"page" (Pages, 34 pages for Für Elise). Neither reads like printed music.

### Task 0: Portrait page view

**Files:** Modify `src/player.js` (layout + playhead for the page view), `src/styles/app.css`; Create `src/page-layout.mjs` (pure) + `tests/page-layout.test.js`; e2e `tests/e2e/portrait-page.test.mjs`

**Behaviour:**
- When the screen is upright (`innerHeight > innerWidth * 1.15`, width ≥ 560 px — iPad portrait) the score shows as a page of music: as many systems as fit the card height (typically 4–6), at printed size (staff space ≈ 1.6–1.9 mm at the iPad's density; Verovio `scale` chosen so a staff is ~7 mm tall; never larger than today's landscape system), bars per system decided by Verovio's normal line breaking for that width — like a printed page.
- This is the default in portrait for both the Sheet and Pages choices; landscape is unchanged. A setting "Upright iPad: page of music (default) / one line" in Settings → View lets the student go back.
- Playhead: the existing gliding playhead moves along the current system and drops to the next one; the current system gets a faint highlight. When the playhead reaches the last system, the page turns so that the last system of the old page becomes the top system of the new page (half-turn, so the eyes never lose the place). Listen, Wait and Play along all follow it; tapping/scrubbing still works per system.
- The keyboard shrinks to its compact height in portrait so the page gets the space.
- Implementation: Verovio `setOptions({pageWidth, pageHeight, scale, adjustPageHeight:false, breaks:'auto'})` from the card size (in Verovio units: px × 100 / scale); `renderToSVG(page)`; build per-system x/time anchors from the existing timemap + the SVG's `g.system` / `g.measure` boxes (same anchor machinery as the sheet: `anchorMap`/`monotoneMap`), one map per system; `src/page-layout.mjs` exports `systemsOfPage(measureBoxes) → [{first, last, top, bottom}]` and `pageStarts(systemsPerPage[], overlap = 1)` (page n starts at the last system of page n−1) — unit-tested.
- Re-layout on resize/orientation change (debounced 150 ms) and on zoom (zoom changes `scale`).

- [ ] Step 1: unit tests for `systemsOfPage` (group measure boxes by their system's y) and `pageStarts` (overlap one system; last page not empty).
- [ ] Step 2: implement `page-layout.mjs`; pass.
- [ ] Step 3: player: portrait page layout + per-system playhead + half page turn; settings toggle; compact keyboard in portrait.
- [ ] Step 4: e2e at 820×1180 (mobile): Für Elise shows ≥ 4 systems in the card (`#um-sheet svg g.system` count ≥ 4 visible); Listen for ~6 s moves the playhead down to system 2 (playhead's top increases); at 1180×820 landscape the old single-line sheet is shown.
- [ ] Step 5: frame-time check in portrait and landscape (p50 ≈ 16.7 ms); screenshots in the PR.
- [ ] Step 6: commit, PR, CI, merge, publish.

## Stage 1: the cut + Pieces by difficulty (ships alone)

### Task 1: Remove the teacher

**Files:**
- Delete: `teacher/` (all), `src/teacher/` (all), `tests/teacher-*.test.js`, `tests/e2e/teacher-comments.test.mjs`
- Modify: `vite.config.js` (remove `import {teacher}` and `teacher()` from plugins, and the comment lines about it), `src/main.js:13-20` (remove the lazy teacher mount), `src/player.js:16,262` and every `barNotes` use (remove), `src/record/send.js` (delete file) and its button/caller (grep `send.js`), `src/app/mac.js` (drop `/__teacher` from the comment and `MAC_ONLY` text → "This lives on your Mac — open the app there."), `src/backup` plugin if it exports `.teacher` (grep `.teacher` in `vite.config.js`/`tools/`; stop exporting it but keep restoring old backups tolerant).

- [ ] Step 1: `grep -rn "teacher" src vite.config.js index.html tools tests --include=*` and list every hit; each must be removed or reworded by the end of this task (README/docs wording is Task 6).
- [ ] Step 2: delete the files above; remove imports/uses listed.
- [ ] Step 3: Run `npm test` → expect failures only in tests that import removed modules; delete those tests if they only test the teacher, otherwise fix the import.
- [ ] Step 4: Run `npx eslint src tests` → 0 errors. Run `npx vite build` → builds.
- [ ] Step 5: Run `node tests/e2e/run.mjs player` → passes.
- [ ] Step 6: Commit `Remove the teacher (panel, bar comments, inbox, CLI)`.

### Task 2: Router and menu: Pieces · Settings

**Files:**
- Modify: `src/app/router.js`, `src/app/sidebar.js`, `src/app/index.js`, `index.html`, `src/player.js` (settings opener)
- Test: `tests/router.test.js` (new)

**Interfaces:**
- Produces: `parseRoute(hash)` → `{name: 'pieces'} | {name: 'piece', id} | {name: 'play', id}`; `pieceHref(id)` = `'#/piece/' + encodeURIComponent(id)`; `playHref(id)` unchanged.
- Produces: `window.pianoPlayer.openSettings()` works while `#player` is hidden.

- [ ] Step 1: Write the failing test

```js
// tests/router.test.js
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
```

- [ ] Step 2: `npx vitest run tests/router.test.js` → FAIL (`pieceHref` not exported).
- [ ] Step 3: Rewrite `router.js`: `VIEW_ROUTES = {'/pieces': 'pieces'}`; match `/^\/(play|piece)\/(.+)$/` → `{name, id: decodeURIComponent}`; default `{name: 'pieces'}`; export `pieceHref`. Update the header comment.
- [ ] Step 4: `sidebar.js`: `PLACES = [{id:'pieces', href:'#/pieces', label:'Pieces'}]` plus a Settings button in the nav (`class: 'nav-link nav-settings'`, `icon('settings')` — add the icon to `dom.js` if missing) whose click calls `window.pianoPlayer?.openSettings()`. Brand link → `#/pieces`. Remove `readRecent`/`rememberExercise` if nothing else uses them (grep).
- [ ] Step 5: `index.html`: move the `<div class="modal" id="settings">…</div>` block out of `#player` to just before `</body>` (keep ids; the player looks elements up with `q()` scoped to `root` — change the settings lookups in `player.js` to `document.getElementById` for elements inside `#settings`; grep `q('#settings` and every id inside the modal).
- [ ] Step 6: `index.js`: `VIEWS` = `{pieces}` only for now (piece page arrives in Task 7); remove `VIEW_MODULES` entries for today/exercises/progress/trainer/mutopia/sightread/rhythm/theory/ear/lessons, the `levelKnown`/curriculum beginner wiring stays (aids still apply). Player back fallback → `{href: '#/pieces', label: 'Pieces'}` for all ids. The "Piano & iPad" card (`mountIpadLink`) goes to the foot of Pieces (Task 4) and stays in Settings → Diagnostics.
- [ ] Step 7: `npx vitest run` → router test passes; fix tests that asserted old routes (`tests/e2e/routes.test.mjs`: rewrite to assert the redirects above and that the nav has exactly Pieces + Settings).
- [ ] Step 8: Commit `Menu: Pieces · Settings; old places redirect to Pieces`.

### Task 3: Delete the unused places

**Files:**
- Delete: `src/today/`, `src/progress/view.js` + `progress.css` (keep `store.js`, `model.js`, `mastery.js`, `stats.js`, `merge.js`, `learning.js` — used by the course and backup), `src/progress/journal-prompt.js` (+ its wiring), `src/exercises/view.js` + `exercises.css`, `src/trainer/view.js`, `src/sightread/view.js`, `src/rhythm/`, `src/theory/view.js`, `src/ear/`, `src/lessons/view.js`, `src/mutopia/view.js`, `src/collections/picker.js`, collections UI parts of `pieces.js`; their tests (`tests/today-*.test.js`, `exercise-views`, `trainer-view`, `ear`, `rhythm`, `theory-lessons`, e2e `exercises`, `lessons`, `reading`, `learn` parts that need Today, `working-on` if it targets Today, `help` if it lists removed places).
- Keep: generators (`src/exercises/index.js`, `generate.js`, `fingering.js`, `theory.js` only if imported by generators), `src/sightread/index.js`, `generate.js`, `levels.js`, `src/collections/model.js` + `store.js` (Working on), `src/onboarding` (update copy to Pieces), `src/help` (update shortcut list).

- [ ] Step 1: For each candidate, `grep -rn "<module path>" src tests` — delete only modules with no remaining importer outside the deleted set.
- [ ] Step 2: Delete; fix imports; update onboarding/help copy that names Today/Exercises/Progress/Teacher.
- [ ] Step 3: `npm test`, `npx eslint src tests`, `npx vite build` all clean. Note the new test count.
- [ ] Step 4: Commit `Remove Today, Exercises, Progress, collections UI (generators and progress data kept)`.

### Task 4: Pieces: one list, easiest → hardest, ▶ per row

**Files:**
- Create: `src/app/difficulty.mjs`; Test: `tests/difficulty.test.js`
- Modify: `src/app/pieces.js`, `src/app/pieces.css`; e2e `tests/e2e/pieces.test.mjs` (new)

**Interfaces:**
- Produces: `difficultyRank(entry) → number` (lower = easier): `grade` (0–8; missing → from `difficulty`: beginner 0, easy 1.5, intermediate 3.5, advanced 6; missing both → 9) × 100 + tie-breaker `measureCount ?? 0` capped at 99 when known, else 50; `sortByDifficulty(entries) → entries` stable, then by title.

- [ ] Step 1: Failing test

```js
// tests/difficulty.test.js
import {it, expect} from 'vitest';
import {difficultyRank, sortByDifficulty} from '../src/app/difficulty.mjs';

it('grades order first, then length, then title', () => {
  const list = [
    {id: 'c', title: 'C', grade: 3}, {id: 'a', title: 'A', grade: 0}, {id: 'x', title: 'X', difficulty: 'advanced'},
    {id: 'b2', title: 'B2', grade: 1, measureCount: 32}, {id: 'b1', title: 'B1', grade: 1, measureCount: 8}, {id: 'u', title: 'Unknown'},
  ];
  expect(sortByDifficulty(list).map(e => e.id)).toEqual(['a', 'b1', 'b2', 'c', 'x', 'u']);
  expect(difficultyRank({difficulty: 'easy'})).toBeLessThan(difficultyRank({grade: 2}));
});
```

- [ ] Step 2: run → FAIL; Step 3: implement `difficulty.mjs` as specified; run → PASS.
- [ ] Step 4: Rewrite `pieces.js` render (keep its file header updated): search input (`type=search`, filters title/composer, case-insensitive, remembered in sessionStorage); section "Working on" (from `workingOn(collections)`, its order, reorder grip kept) then "All pieces" = bundled + local sorted with `sortByDifficulty`, each row shows title, composer, grade chip (`Grade 2` / `Beginner`), status from `pieceMastery` (small caps, as today); then "Your songs" (imports) with delete. Row: `<a class="pc-row" href=pieceHref(id)>` + a `<a class="pc-play" href=playHref(id) aria-label="Play <title>">▶</a>` + Working on toggle. Remove the filter row, composer grouping, collections and setlists. Mount `mountIpadLink(container)` at the foot.
- [ ] Step 5: e2e `tests/e2e/pieces.test.mjs`: open `#/pieces`; assert first "All pieces" row is a Grade 0 piece and grades never decrease down the list (read `data-grade` on rows); ▶ on a row navigates to `#/play/<id>` and the sheet renders (`waitForSong`); clicking a row navigates to `#/piece/<id>` (until Task 7 this falls back to Pieces — assert only the hash for now); typing "swan" in search leaves only Swan Lake rows.
- [ ] Step 6: `node tests/e2e/run.mjs pieces` → PASS; full `node tests/e2e/run.mjs` → all pass (delete/repair e2e for removed places).
- [ ] Step 7: Commit `Pieces: one list easiest → hardest, search, ▶ to play`.

### Task 5: Ship stage 1

- [ ] `npm test`; `npx eslint src tests`; `node tests/e2e/run.mjs`; frame-time check (player touched by Task 1/2); `pkill -f e2e-chrome`.
- [ ] Update `README.md` (places, remove teacher sections and screenshots of removed places; regenerate screenshots with `npm run screenshots` if it still runs, else remove stale images), `docs/ROADMAP.md` (new Phase 20 "Piece-first" with these tasks), `docs/ARCHITECTURE.md` routes.
- [ ] Push, PR "Piece-first, stage 1: Pieces · Settings, teacher removed", CI green, merge, publish site.

## Stage 2: the piece page

### Task 6: Piece page

**Files:**
- Create: `src/app/piece-page.js`, `src/app/piece-page.css`, `src/app/piece-facts.mjs`; Test: `tests/piece-facts.test.js`, e2e `tests/e2e/piece-page.test.mjs`
- Modify: `src/app/index.js` (VIEWS.piece), `src/app/router.js` (done in Task 2)

**Interfaces:**
- Consumes: `parseRoute` → `{name:'piece', id}`; `library.find(id)`; `loadSong(songSource(entry))` (returns a song with `measures`, `events`, `tempo`).
- Produces: `pieceFacts(song, entry) → {key: 'B minor', meter: '4/4', bars: 8, minutes: 0.5, grade: 'Grade 1', hands: 'Both hands', ranges: {r:'B4–F♯5', l:'B2–F♯3'}}` (pure; uses `keyOf`, `meterText`, `handRanges`, `noteName` from `src/learn/first-look.mjs`; minutes = total quarters / tempo).
- Produces: `mountPiecePage(node, {library, id, head}) → {destroy(), title, courseSlot: HTMLElement}` — `courseSlot` is where Task 13 mounts the checklist.

- [ ] Step 1: failing unit test for `pieceFacts` with a hand-built song: measures `[{start:0,end:4,meter:{count:4,unit:4},key:{fifths:2,mode:'minor'}}]×8` (starts 0,4,…), events r: n 66 (F♯4)…, tempo 66 → expect `key 'B minor'`, `bars 8`, `minutes ≈ 32/66`.
- [ ] Step 2: run → FAIL; implement; → PASS.
- [ ] Step 3: `piece-page.js`: heading = title, composer, grade; facts as a `<dl>`; primary `<a class="primary-btn" href=playHref(id)>Play</a>`; secondary `<button class="quiet-btn" data-course-start>Learn it with a course</button>` (disabled with title "Coming in the next update" until Task 13 wires it); "Working on" toggle; `courseSlot` div. Loading state while the song loads; a toast + redirect to Pieces if the id is unknown.
- [ ] Step 4: `index.js`: `VIEWS.piece = {title: 'Piece', place: 'pieces', parent: ['#/pieces','Pieces'], mount: (m,node,head,route) => mountPiecePage(node, {library, id: route.id, head})}`; host key `piece/<id>` (route.arg → use `route.id`). Player back button returns to the piece page when opened from it (RETURN_KEY already does this).
- [ ] Step 5: e2e: open `#/piece/swan-lake-theme` → shows "B minor", "8 bars", Play; Play opens the player with the whole piece (`getState().section` = `[0, measureCount-1]`); ← back returns to the piece page; Pieces row click lands here.
- [ ] Step 6: frame check not needed (no player change); full e2e; commit `Piece page: facts, Play, Working on`.
- [ ] Step 7: ship stage 2 (PR, CI, merge, publish).

## Stage 3: learning from what you play

### Task 7: Player emits `practice:notes`

**Files:**
- Modify: `src/player.js`; Test: e2e `tests/e2e/notes-log.test.mjs`

**Interfaces:**
- Produces: window event `practice:notes`, `detail = {songId, at, mode: 'listen'|'wait'|'timed', tempo, hands, section: [first,last], played: [{t, n}], groups: [{t, notes: [n], hand: 'r'|'l'|'both', ok: bool, wrong: [n], errMs: number|null}]}`. `t` = score time in quarter notes (the player's `livePos()` at the attack). Listen: `played` filled, `groups` empty. Wait/timed: `groups` one per expected chord reached (from the existing grader/`follow` outcomes), `played` also filled. Emitted once when a session ends (same place `practice:session` is emitted, `src/player.js:666-680`), only if `played.length > 0`.

- [ ] Step 1: e2e test (fails first): open Swan Lake theme, `setSection(0,1)`, `listen()`, during playback tap the piano keys for the first two right-hand notes at the right moments via `page.tap('#player .pkey[data-note="78"]')` timed from `getState().position`, then `stop()`; capture `window.__notes` from an event listener → expect `mode:'listen'`, `played.length ≥ 2`, `played[0].n === 78`. Second case: Wait mode, play the first two chords correctly and one wrong note → `groups[0].ok === true`, some group has `wrong.length ≥ 1`.
- [ ] Step 2: implement: a `notesLog` array reset at session start; in `userAttack` push `{t: livePos(), n}` when a song is loaded and (playing || practicing); in the Wait/timed grading paths push group outcomes (find where `misses` are recorded and where a chord is accepted; record `wrong` from the presses between chords; `errMs` from the timed grader's delta). Emit in the session-end function.
- [ ] Step 3: e2e passes; frame-time check; commit `Player: practice:notes — what was played, in every mode`.

### Task 8: Recorder: per-note outcomes (pure)

**Files:** Create `src/course/recorder.mjs`; Test `tests/course-recorder.test.js`

**Interfaces:**
- Consumes: `practice:notes` detail; score `events` (`{n, t, end, hand}`) and `measures` (`{start, end}`).
- Produces: `outcomes(detail, score) → [{e: <event index>, result: 'clean'|'wrong'|'missed', played: n|null, errMs: number|null}]`.
  - Listen: window = `0.25 s × tempo/60` quarters. For each score event inside `section` bars: a played note with the same pitch within the window → `clean` (consumed once); else a played note within the window in the same hand's register (±12 semitones of the event, nearest) → `wrong` with `played`; else `missed`. Then drop every outcome in a bar where `played` has no note at all (just listening).
  - Wait/timed: map each group to its events by `t` (±1e-6); `ok` → clean (errMs carried); not ok → `wrong` with `played = wrong[0] ?? null`, or `missed` when no wrong note.

- [ ] Step 1: tests: (a) Listen, tempo 60 (window 0.25 q): events at t=0 (n60), t=1 (n62), t=2 (n64); played `[{t:0.1,n:60},{t:1.05,n:65}]`, bar 0 = [0,4) → `[clean, wrong(65), missed]`; (b) a bar with no played notes yields no outcomes; (c) a played note is used once (two events same pitch t=0 and t=0.2, one press → one clean, one missed); (d) Wait groups → clean/wrong/missed mapping.
- [ ] Step 2: run → FAIL; implement; → PASS. Commit `Recorder: per-note outcomes from every mode`.

### Task 9: Skill profile (pure) + store

**Files:** Create `src/course/profile.mjs`, `src/course/profile-store.js`, `course/plugin.js` (skills endpoints only for now), `course/store.js`; Test `tests/course-profile.test.js`, `tests/course-plugin.test.js`; Modify `vite.config.js` (add `course()`), `src/app/index.js` (start `startProfileTracking()`).

**Interfaces:**
- Produces: `noteTags(score, i, {fifths}) → string[]` for event i: `read:<clef>:<name>` (clef from hand: r→treble, l→bass; name via `noteName(n, fifths<0)`), `ledger` when n < 60 for treble or > 60 for bass beyond the staff (treble staff E4–F5 = 64–77, bass G2–A3 = 43–57), `accidental` when the pitch class is outside `scalePitchClasses(fifths)`, `leap:<semitones>` (≥ 5) from the previous onset in the same hand line, `rhythm:<value>` (`dur = end - t`: 0.25 sixteenth, 1/3 triplet, 0.5 eighth, 0.75 dotted-eighth, 1 quarter, 1.5 dotted-quarter, 2 half, 3 dotted-half, 4 whole), `offbeat` when `(t - measureStart) % 1` ≠ 0, `after-rest` when the hand's previous note ended before t, `chord:<k>` for k ≥ 2 simultaneous same-hand notes, `together` when the other hand has an onset at t, `hand:<r|l>`, `key:<fifths>`.
- Produces: `emptyProfile() → {version:1, updatedAt:0, tags:{}, confusions:{}, timing:{n:0, meanMs:0}}`; `foldSession(profile, outcomes, score, {at, fifths, halfLifeDays = 21}) → profile` — decays every counter by `0.5 ** ((at - updatedAt)/day/halfLifeDays)` then for each outcome adds to each tag `{seen += 1, clean += result==='clean'}`; confusions key `"<expectedName>→<playedName>"` count; timing running mean of `errMs` (sign: + late).
- Produces: `noticed(profile, {min = 8}) → {strengths: string[], mistakes: string[]}` plain words, e.g. strengths "Reading the treble clef (96 % clean)", mistakes "Bass clef notes below the staff (61 %)", "You often play A3 where E4 is written", "Rushing in Play along (−40 ms)". Only tags with `seen ≥ min`; top 3 each.
- Produces (store): `startProfileTracking()` listens for `practice:notes`, loads the score of `songId` via the loaded song in `window.pianoPlayer` (`getState().songId === detail.songId` → use the player's current song: add `window.pianoPlayer.score()` returning `{measures, events}`), computes `outcomes` + `foldSession`, saves. `getProfile() → Promise<profile>`.
- Server: `GET /__course/skills` → profile (or `emptyProfile()`); `PUT /__course/skills` body profile → 409 when `updatedAt` older than stored; file `.data/skills.json` (dir from `COURSE_DATA_DIR` env, default `.data`, so tests use a temp dir). Static site: localStorage key `piano-practice.skills`.

- [ ] Step 1: profile tests: tags for a tiny score (treble C4 → `ledger`; F♯ in C → `accidental`; dotted quarter; leap 7); fold twice with 21 days between → first session weighted 0.5; confusions counted; `noticed` wording for a fixture.
- [ ] Step 2: plugin test with a temp `COURSE_DATA_DIR`: GET empty → emptyProfile; PUT newer → 200; PUT older → 409 (mirror `tests/collections.test.js` style for the collections plugin).
- [ ] Step 3: implement; tests pass; e2e: play in Listen as in Task 7 → `GET /__course/skills` has `read:treble:F♯5` seen ≥ 1 (dev-server-only e2e is not available in preview; instead assert the localStorage profile in the static build).
- [ ] Step 4: Settings gets a "Your playing" block rendering `noticed()` ("Play a few pieces and this fills in" when empty). Commit `Skill profile: learned from every session, Listen included`.

### Task 10: Ship stage 3 (frame check, full suite, PR, merge, publish).

## Stage 4: the course

### Task 11: Piece skills + evidence (pure)

**Files:** Create `src/course/skills.mjs`, `src/course/evidence.mjs`; Test `tests/course-skills.test.js`, `tests/course-evidence.test.js`

**Interfaces:**
- Produces: `pieceSkills(score, entry) → [{id, label, kind, params}]`, kinds and ids:
  - `scale` `scale:<tonic><m?>:<hands>` (key from `keyOf`; hands from which hands play) params `{type:'scale', key, mode, hands, octaves: 1}` matching `generateExercise` params (check `normalizeParams` in `src/exercises/generate.js` for the exact field names and use them).
  - `arpeggio` `arpeggio:<tonic><m?>` when the piece has broken-chord figures (≥ 3 consecutive same-hand notes spelling a triad) or chords.
  - `read` `read:<clef>:<low>-<high>` per hand from `handRanges`.
  - `rhythm` `rhythm:<value>` per note value used ≥ 3 times besides quarters/halves; plus `offbeat`, `after-rest` when ≥ 3 occurrences.
  - `leap` `leap:<interval>` for the largest leap ≥ 7 semitones per hand.
  - `together` when both hands have notes in ≥ 30 % of onsets.
  - `accidental` when ≥ 3 notes outside the key.
- Produces: `skillEvidence(profile, skills, doc) → {[skillId]: {state:'proven'|'gap'|'unknown', score: 0-100|null, why}}`: maps each skill to profile tags (scale → exercise passes in `doc.events` with matching params at ≥ 90 % (reuse `parseExerciseId`), else `key:<fifths>` + `accidental` tags; read → mean clean% over `read:<clef>:<name>` tags within the range, weighted by seen; rhythm → `rhythm:<value>`; leap → `leap:<k>` for k within ±2; together → `together`). `proven` ≥ 90 % with seen ≥ 12; `gap` < 80 % with seen ≥ 8; else `unknown`.

- [ ] Steps: tests first using a hand-built Swan Lake-like score (B minor, RH F♯5 half, B4 eighths…, LH chords) → expect ids `scale:Bm:both`, `read:treble:B4-F♯5`, `rhythm:dotted-quarter`, `rhythm:eighth`, `together`; evidence fixtures for each state; implement; pass; commit `Course: what a piece needs, and what you've shown`.

### Task 12: Steps, validation, rules (pure)

**Files:** Create `src/course/steps.mjs`, `src/course/rules.mjs`; Test `tests/course-steps.test.js`, `tests/course-rules.test.js`

**Interfaces:**
- Produces: course JSON `{version:1, pieceId, createdAt, updatedAt, source:'claude'|'rules', note, steps:[step]}`; `step = {id, stage:'check'|'skills'|'sightread'|'piece', type, title, why, params, done:false, doneAt:null, result:null}`; types:
  - `exercise` params = `generateExercise` params; playable id `exerciseId(params)` (existing `ex:` route).
  - `sightread` params `{fifths, mode, hands, low, high, values:[...], bars: 4, seed}` → playable via a new `sr:` variant: `sightReadingId(level, seed)` doesn't take constraints, so add `constrainedSightReadingId(params)` = `'sr:c:' + base64url(JSON)` and teach `resolveSightReading` (src/sightread/index.js) to decode it and pass constraints into `generateSightReading` (extend generator to accept `{fifths, low, high, values, hands, bars}` overriding level defaults — test it).
  - `passage` params `{first, last, hands, mode:'wait'|'timed', tempo|null}` → the piece itself with section/hands/mode/tempo set via `window.pianoPlayer` after load.
  - `notes` params `{source}` (`.notes` text) → Mac only: `POST /__course/notes` compiles with `parseNotes`/`toMusicXML` (tools/notes2musicxml.mjs) and returns an id served at `/__course/notes/<id>.musicxml`; played as an entry `{id:'cn:<id>', file:…}` (add `cn:` resolution beside `ex:`/`sr:` in `catalog.resolveEntry`).
  - `plan` params `{}` → opens the piece with its step-by-step plan started (`src/learn/guide.js` `startPlan`).
- Produces: `validateCourse(json, {measureCount}) → {ok:true, course} | {ok:false, errors:[string]}` — rejects unknown types/stages, bad bars (outside 0..measureCount-1, first > last), hands not in right/left/both, tempo outside 20–240, notes source > 4000 chars, > 30 steps, missing title; fills ids (`s1…`) and `done:false`.
- Produces: `rulePlan({skills, evidence, piece:{id, measureCount, tempo, fifths, mode}}) → course` — check stage: scale (if not proven) + one `sightread` 4 bars from the piece's skills; skills stage: one step per `gap`/`unknown` skill in order scale → arpeggio → read → rhythm → leap → together (rhythm gap → `passage` of the first bars containing it in Wait mode, leap gap → `passage` of the bar with that leap); sightread stage: 2 `sightread` steps (seeds differ); piece stage: one `plan` step. Always passes `validateCourse`.

- [ ] Steps: tests first (validation table of good/bad inputs; rules for all-proven → check skipped except sightread, skills empty; all-unknown → full course; output validates); implement; pass; commit `Course: step types, validation, built-in planner`.

### Task 13: Claude planner (dev server)

**Files:** Create `course/claude.js`, `course/brief.md`; extend `course/plugin.js`, `course/store.js`; Test `tests/course-claude.test.js` (fake `claude` binary), `tests/course-plugin.test.js`

**Interfaces:**
- Produces: `planWithClaude({piece, skills, evidence, noticed, history, remaining}, {bin = process.env.COURSE_CLAUDE_BIN || 'claude', timeoutMs = 45000}) → Promise<course|null>`: spawns `bin -p --output-format json --no-session-persistence --model sonnet --allowedTools ""` with the brief + a JSON block on stdin; parses stdout JSON `.result`, extracts the first `{…}` JSON object, runs `validateCourse`; returns null on spawn error, non-zero exit, timeout (kill), parse or validation failure (log the reason to the dev-server console).
- `course/brief.md`: who the student is (adult self-learner, reads slowly, prefers the score sheet, practises mostly by playing along in Listen); the four stages; the exact step JSON schema with one example per type; rules: only gaps, ≤ 12 skill steps, each `why` one plain sentence naming the evidence ("you played A3 for E4 six times"), passages must reference real bars, keep steps short (≤ 2 minutes), never gate the piece; output only the JSON object.
- Endpoints: `POST /__course/plan {piece, skills, evidence, noticed, history, remaining?}` → `{course, source}` (Claude, else `null` → 200 `{course:null}` and the client falls back to rules — the server doesn't import client rules); `GET /__course/<pieceId>` / `PUT /__course/<pieceId>` (newer `updatedAt` wins, 409 otherwise), file `.data/courses.json` `{version:1, courses:{[pieceId]: course}}`; `POST /__course/notes` + `GET /__course/notes/<id>.musicxml` (files in `.data/course-notes/`).

- [ ] Steps: fake binary `tests/fixtures/fake-claude.mjs` (prints a canned JSON result chosen by env `FAKE_CLAUDE=good|garbage|slow|fail`); tests: good → valid course; garbage → null; slow with timeout 200 ms → null and process killed; fail → null; plugin round-trips courses with a temp `COURSE_DATA_DIR`; implement; pass; commit `Course: Claude plans it on the Mac (claude -p), validated`.

### Task 14: Client store + checklist on the piece page + player hook

**Files:** Create `src/course/store.js`, `src/course/checklist.js`, `src/course/course.css`; Modify `src/app/piece-page.js`, `src/player.js` (back-to-course), `src/app/catalog.js` (`cn:` ids); e2e `tests/e2e/course.test.mjs`

**Interfaces:**
- Produces: `getCourse(pieceId)`, `saveCourse(course)`, `planCourse({piece, score, entry}) → course` (computes skills + evidence + noticed; on the Mac POST `/__course/plan`, fallback `rulePlan`; on static always rules; saves); `replan(course, {piece, score, entry})` keeps done steps, replaces the rest; `markStep(course, stepId, result)`.
- Checklist: four stage headings with steps (title, why, ✓ when done); "Start" / "Continue: <next step>" button; "Planned by Claude" / "Planned without Claude" note; "Re-plan" and "Delete course" in a small menu. Starting a step: `sessionStorage['piano-practice.course-step'] = {pieceId, stepId}` then navigate to the step's playable id; for `passage`, after load call `pianoPlayer.setSection/setHands/setMode/setTempo`; for `plan`, start the learn plan.
- Player hook: when `course-step` is set and a `practice:result` arrives for that step's playable id (or a `practice:session` of kind listen for a listen-only step), mark the step done if accuracy ≥ 90 (sightread: first attempt ≥ 90), store `result`, show a toast "Step done — back to the course" with a "Back to the course" button (the player's back button label also becomes "Course"). Leaving the player from a course step triggers `replan` in the background.

- [ ] Steps: e2e on the static build (rules): open piece page for Swan Lake theme → "Learn it with a course" → checklist appears with 4 stages, note "Planned without Claude"; Start → player opens on the first step; finish it (play the generated scale correctly via `.pkey` taps in Wait mode) → returns/offers back → step shows ✓, next step offered; Play button still opens the whole piece at any time. Unit tests for `markStep`/`replan` keep done steps. Implement; full suites; frame check; commit `Course: checklist on the piece page, steps in the player`.

### Task 15: Ship stage 4

- [ ] README (piece-first flow + course + "What the app has noticed"; how Claude is used and that it falls back to rules), ROADMAP Phase 20 ticked, ARCHITECTURE (course modules, `/__course/*`).
- [ ] Real Claude smoke test on the Mac: `curl -s -X POST localhost:5173/__course/plan -d @fixture.json` returns a valid course within 45 s; note the time in the PR.
- [ ] PR, CI, merge, publish.
