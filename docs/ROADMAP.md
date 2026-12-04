# Roadmap to "feature complete"

Goal: a private piano studio you use every day to learn piano properly, from first
notes to performing real repertoire. It runs on the Mac and on the iPad on the music
stand, with a teacher that knows your playing.

**How work proceeds.** Phases run roughly in order, and items inside a phase can run
in parallel. P0 = core to the experience, P1 = makes it excellent, P2 = nice to have.
Every phase ends with tests, lint and build passing, a muted headless-Chrome check at
desktop / iPad (1180×820, 820×1180) / phone sizes, and a PR merged to main.
Status is updated in place: ⏳ planned · 🔨 in progress · ✅ done.

---

## Phase 1: Land the v2 workstreams ✅
- [x] P0 Practice engine: hands separately (by staff), play-along timing mode, metronome + count-in, speed trainer, sheet zoom, events, `window.pianoPlayer`, misses in results
- [x] P0 Progress store + dashboard + routing for every view
- [x] P0 Technique generator: scales / arpeggios / five-finger / chromatic / progressions in all keys with fingering
- [x] P0 Note-reading trainer (10 levels, engraved SVG, weighted toward missed notes)
- [x] P0 Teacher inbox: in-app chat answered by a Claude Code teacher subagent
- [x] P0 Integration pass: everything works together, every route, no console errors

## Phase 2: "The Practice Room" redesign + simplification ✅ (docs/DESIGN.md)
- [x] P0 Information architecture: exactly four places (Today · Pieces · Exercises · Progress); player opens from them with ← back; teacher as a companion button; advanced options behind ⋯
- [x] P0 Tokens everywhere; light "Paper" and dark "Concert hall"; theme switch in ⋯
- [x] P0 One-line top bar, ⋯ menu, section strip, segmented Listen | Practise, ♩ = tempo
- [x] P0 Score stage, falling-notes roll in ink/brass, realistic ivory/ebony keyboard
- [x] P0 Sidebar as a concert programme (composer headings, serif titles)
- [x] P1 Progress / technique / trainer / teacher in the same language
- [x] P1 Motion and micro-interactions (page turns, playhead, results) restrained and smooth
- [x] P1 Before/after screenshots and a design QA pass on every screen

## Phase 3: Teacher online ✅
- [x] P0 Teacher brief (persona, CLI, data sources, student.md) + watcher on .teacher/
- [x] P0 First meeting: goals, level, available time, repertoire wishes → student.md
- [x] P0 Feedback on attempts using misses and timing data; concrete next steps as action buttons
- [x] P1 Weekly review letter (what improved, what to focus on), written to the Progress page
- [x] P1 Assignments ("homework") that appear on the Today screen with due dates
- [x] P1 Plateau detection: the teacher notices a section stuck below target for days and suggests a different practice strategy
- [x] P2 Teacher reviews a recorded performance (Phase 9) bar by bar

## Phase 4: Today + learning path ✅
- [x] P0 "Today" home screen: warm-up (technique key of the day), current pieces, reading drill, assignments, daily-goal ring, streak
- [x] P0 Repertoire status per piece: learning → secure → polished → maintained
- [x] P0 Section mastery per bar range from results (accuracy and tempo vs target), shown as a quiet strip above the score
- [x] P1 Graded curriculum (Beginner, then Grade 1–5 equivalents): each level mixes repertoire, technique, reading, theory and ear; completion criteria; next-step suggestions
- [x] P1 Spaced-repetition review: polished pieces come back for maintenance at growing intervals
- [x] P1 Practice journal: a short note per session (what went well, what to fix), visible to the teacher
- [x] P2 Goals with dates ("Für Elise at 72 BPM by 1 March") and progress toward them

## Phase 5: Smarter practising ✅
- [x] P0 Trouble spots: per-bar accuracy heat strip on the score; "Practise my weak bars" loops the worst bars automatically
- [x] P0 A–B looping with gradual expansion (add one bar each clean pass, the "chaining" method)
- [x] P1 Practice strategies as modes: slow practice ladder, rhythm variations (dotted / reversed dotted), blocked chords from broken figures, start from the end (backward chaining), eyes-closed (hide score) memory check
- [x] P1 Phrase detection: split pieces into phrases (rests, cadences, slurs) for chunked practice
- [x] P1 Tempo ladder per piece: record the highest clean tempo per section and suggest the next step
- [x] P2 "Performance run": the whole piece once, no stops, scored

## Phase 6: Touch, dynamics and evenness feedback ✅
- [x] P1 Evenness analysis for scales/arpeggios: timing and velocity deviation per note, drawn as a fine-line graph with an evenness score
- [x] P1 Dynamics: compare played velocity with the score's dynamics (p / f / hairpins) and show when you're too loud or soft
- [x] P1 Articulation: legato vs staccato from note-off timing; overlap check for legato
- [x] P1 Pedal: read CC64 from MIDI and compare with the score's pedal marks
- [x] P2 Hand balance: melody vs accompaniment loudness

## Phase 7: Repertoire ✅
- [x] P0 15–25 verified public-domain pieces across levels from Mutopia (Anna Magdalena Notebook, Burgmüller Op. 100, Czerny, Clementi sonatinas Op. 36, Schumann Album for the Young, Chopin Preludes, Tchaikovsky Album for the Young, Satie if available, Bach Inventions), each checked bar by bar and graded
- [x] P1 Browse Mutopia (experimental tier): piano catalogue with search and filters, on-demand conversion with clear "unverified" labelling
- [x] P1 Collections and setlists ("Grade 2 recital", "Bach"), Working on (was favourites), period/composer/difficulty filters
- [x] P1 Converter coverage: key/time changes mid-piece, grace notes, ornaments, tremolos
- [x] P2 MuseScore import guide + better handling of user MusicXML (repeats, voltas, multiple parts)

## Phase 8: Reading, theory and ear ✅
- [x] P0 Sight-reading generator: fresh short pieces at your level (melody + simple LH), played in play-along mode
- [x] P1 Rhythm trainer: read and tap rhythms (any key), from crotchets to syncopation and triplets
- [x] P1 Theory lessons with interactive checks: note values, time signatures, key signatures, intervals, triads, inversions, cadences, circle of fifths explorer
- [x] P1 Ear training: intervals, chord qualities, cadences, melodic dictation (play back what you hear)
- [x] P2 Score study mode: harmonic analysis overlay (Roman numerals) for bundled pieces

## Phase 9: Record, review, perform ✅
- [x] P1 Record a performance from MIDI; play it back on the sampled piano with the score following
- [x] P1 Compare a recording with the score: timing deviations per beat, wrong/missed notes, a printable report
- [x] P1 Export recordings as MIDI; keep a history per piece
- [x] P2 "Mock exam": a set list performed in order, with a results sheet

## Phase 10: iPad, devices, sound ✅
- [x] P0 Home-screen app (manifest, icons), screen stays awake while practising (Wake Lock), safe-area aware
- [x] P0 Landscape and portrait layouts tuned for the music stand; touch targets ≥ 44 px
- [x] P1 Page-turn mode (paged score with automatic turns) as an alternative to scrolling; Bluetooth page-turner pedal support (arrow keys / space)
- [x] P1 MIDI relay robustness: auto-reconnect, relay status on the iPad, latency calibration
- [x] P1 Audio latency calibration for play-along grading
- [x] P1 Better piano: velocity layers, sympathetic pedal resonance; harpsichord voice for Baroque pieces; metronome sounds
- [x] P2 Microphone input (monophonic pitch detection) for practising away from the MIDI piano
- [x] P2 Offline cache (service worker) for engine, samples and songs

## Phase 11: Quality and docs ✅
- [x] P0 End-to-end test scripts (headless Chrome over CDP) checked into the repo and run in CI
- [x] P1 Accessibility pass (keyboard navigation, focus, contrast, reduced motion)
- [x] P1 Performance pass (long scores, many events, iPad memory)
- [x] P1 Data backup/export (progress, journal, imports) and restore
- [x] P1 User guide (README + in-app "?" overlay with shortcuts) and an onboarding tour on first launch

---

# v2 roadmap: from "complete" to "the place you learn piano"

Same rules: four top-level places stay four (Today · Pieces · Exercises · Progress).
New capability arrives inside an existing place or behind progressive disclosure.

## Phase 12: Learn a piece, guided 🔨
- [x] P0 "Learn this piece" plan per piece: phrases become steps (listen → right hand → left hand → hands together slowly → up to tempo → join to the previous phrase); one "Next step" button in the player; progress saved per piece and shown on Today
- [x] P0 First look card before the first play: key, time signature, tempo, hand range, tricky bars (wide leaps, accidentals, fast runs), a 30-second listen
- [ ] P1 Fingering: show printed fingerings (MusicXML `<fingering>` / MEI `<fing>`) with a toggle; suggest fingering for runs without any, marked as suggested (printed fingerings + Settings toggle done; suggested fingering still to do)
- [x] P1 Hand-position preview: at the start of a section, ghost the starting keys on the keyboard
- [ ] P2 Memorisation ladder: fade the score bar by bar as a phrase becomes secure

## Phase 13: The absolute beginner ✅
- [x] P0 First lessons (Beginner, before Grade 1): keyboard geography (find C, groups of two and three black keys), posture and finger numbers, middle-C position, first five-finger tunes. Each lesson is short, playable and checked
- [x] P0 10+ more beginner and Grade 0 pieces (public-domain folk tunes and easy classics, arranged for five-finger positions, both hands by the end)
- [x] P1 Beginner score aids: larger noteheads, optional letter names, coloured hands, which start on and fade out by level — letter names start on for Grade 0 pieces while the path is at Beginner and stop at Grade 1 (the student can turn them off); hand colours were already on by default. Larger noteheads not done (zoom covers it)
- [x] P1 Curriculum: Beginner level gets lessons, pieces and a reading track sized for the first month

## Phase 14: Teacher, closer to the music ✅
- [x] P0 Bar comments: the teacher can pin a comment to a bar range of a piece ("lift the wrist here"). It shows as a quiet marker in the player, and a tap reads it
- [x] P1 The teacher sees the heat strip, the tempo ladder and plan progress in `teacher/cli.js progress`, and suggests the next plan step
- [x] P1 "Ask about this bar": from the player, send a message to the teacher with the piece, bars and last attempt attached
- [x] P2 The teacher composes a short custom exercise (MusicXML via notes2musicxml) for a weak spot, and it lands in Exercises

## Phase 15: Musicality ✅
- [x] P1 Phrase shaping: velocity contour per phrase against a simple model (rise to the peak, taper at the cadence), with a gentle hint
- [x] P1 Rubato and timing feel: in Performance runs, show tempo flex as a curve so steady and expressive are visible separately
- [x] P1 Voicing: melody-over-accompaniment check within one hand (top voice louder)
- [x] P2 Listen and compare: play the reference, then your recording, aligned bar by bar

## Phase 16: Real hardware confidence ✅
- [x] P0 Diagnostics sheet (Settings → This device → Diagnostics): Web MIDI and inputs, Mac relay state + measured round trip, AudioContext state / sample rate / latencies, grand layers loaded, decoded sample memory, storage estimate, version + commit, user agent; "Copy report" (clipboard, or a text box to copy by hand)
- [x] P1 iPad memory budget: decoded sample memory measured and shown; "Lighter piano" (Auto · On · Off) keeps 3 of the 5 grand layers, loaded nearest-to-mezzo-forte first, the rest in the background; Auto turns it on for navigator.deviceMemory ≤ 4 or iPad / iPhone; desktop unchanged
- [x] P1 Client error log: window error / unhandledrejection → `/__errors` (dev server) → `.data/errors.log`, deduped and rate-limited; `node tools/errors.mjs` lists / follows them
- [ ] P2 Sustained-use e2e (long play under virtual time)

## Phase 17: Library breadth ⏳
- [x] P1 MIDI file import: a .mid becomes a playable piece (quantised, hands split by pitch or track) for falling notes; the sheet is engraved when quantisation is clean
- [x] P1 Repertoire to 50+ verified pieces, filling Grades 1–3 especially: 85 bundled pieces (39 new from Mutopia: Anna Magdalena notebook, Mozart K. 2, Schumann Op. 68, Burgmüller Op. 100, Czerny Op. 840/821, Handel, Pleyel, Wanhal, André, Müller, Streabbog, Kuhlau, Beethoven), each compared note by note with LilyPond's own MIDI file (`tools/compare-mutopia-midi.mjs`) and checked by `tests/repertoire.test.js`. Türk and Gurlitt are not on Mutopia, Diabelli's Op. 149/163 there are duets, Kabalevsky is not public domain
- [ ] P2 Duets: teacher/primo part plays from the sampler while you play secondo (and vice versa)

## Phase 18: Practice anywhere ✅
- [x] P0 Public site: `npm run publish:site` publishes only the build (no source, no private songs) to GitHub Pages; sub-path builds and a scope-relative service worker
- [x] P0 "Open on your iPad": on the Mac, Today and Settings show the LAN address with a QR code
- [x] P1 Sync between the public site and the Mac: a one-tap file (Progress → Backup → Take this progress to your Mac; on the Mac, Import → Add to this progress merges without duplicates). Live sync is not possible: an https page can't call the Mac's http server
- [x] P1 Public-site-aware UI: hide what needs the Mac (teacher, imports to the Mac, relay) with one quiet line explaining where it lives, instead of failing requests
- [x] P1 Auto-publish: a GitHub Action in the private repo builds and publishes the site on every merge to main (needs a deploy token secret; document the one-time setup)
- [x] P2 Install prompt on the public site (Add to Home Screen hint on iPad Safari)

## Phase 19: Polish from real use ⏳
- [ ] P0 Work through the student's annotate notes and teacher conversations as they arrive; every fix gets a test
- [x] P1 Suggested fingering for runs and scales without printed fingering (Phase 12 leftover), marked as suggested
- [ ] P1 Calibrate musicality thresholds (phrase shape, tempo flex, voicing) against real recordings once there are some
- [x] P1 Larger noteheads option for beginners (Phase 13 leftover)
- [ ] P2 Memorisation ladder (Phase 12 P2), sustained-use e2e (Phase 16 P2), duets (Phase 17 P2)

## Phase 20: Piece-first ⏳
The student uses the score player almost only: the app becomes Pieces → piece page → Play (or an
optional course). Plan: `docs/superpowers/plans/2026-12-03-piece-first-course.md`; spec:
`docs/superpowers/specs/2026-12-03-piece-first-course-design.md`.

**Stage 0: upright iPad = a printed page**
- [ ] P0 Portrait page view: several systems at printed size, the playhead line by line, half-page turns; landscape unchanged; a setting for one line

**Stage 1: the cut + Pieces by difficulty**
- [x] P0 Remove the teacher: panel, bar comments, "Send to teacher", composed exercises, `teacher/` CLI and the `/__teacher` plugin; backups no longer carry `.teacher/` (old backups still restore; `.teacher/` stays on disk, unread)
- [x] P0 Menu: Pieces · Settings. Old routes (`#/`, `#/today`, `#/exercises`, `#/progress`, …) redirect to `#/pieces`; `#/play/<id>` unchanged; `#/piece/<id>` (`pieceHref`) for the piece page. Settings (moved out of `#player`) opens from the menu anywhere and gains Help, the introduction and backup
- [x] P0 Delete Today, Exercises, Progress and the collections/setlists UI, and the trainer, sight-reading, rhythm, theory, ear, lessons and Mutopia views. Kept for the course: the exercise and sight-reading generators, the progress store/model/mastery/stats/merge, curriculum and lesson data, Working on
- [x] P0 Pieces: one list easiest → hardest (`src/app/difficulty.mjs`), Working on first (reorder kept), search, ▶ per row to the player, the row to the piece page, Your songs (imports) last with Remove, Piano & iPad card at the foot

**Stage 2: the piece page**
- [x] P0 `#/piece/<id>` (`src/app/piece-page.js`, facts from `src/app/piece-facts.mjs`): title, composer, grade, key, time, bars, length at tempo, hands and ranges; Play (primary, the whole piece; the player's ← comes back here); Working on toggle. "Learn it with a course" (Stage 4) offers the optional course

**Stage 3: learning from what you play**
- [x] P0 The player emits `practice:notes` in every mode (Listen included); `pianoPlayer.score()` gives the loaded score
- [x] P0 Recorder: per-note outcomes (`src/course/recorder.mjs`); skill profile (tags, decayed counters, confusions; `src/course/profile.mjs`) in `.data/skills.json` via `/__course/skills` (localStorage `piano-practice.skills` on the public site); Settings → "Your playing" lists what the app has noticed

**Stage 4: the course**
- [x] P0 Piece skills + evidence (`src/course/skills.mjs`, `evidence.mjs`); course steps, validation and a rules planner (`steps.mjs`, `rules.mjs`); constrained sight-reading (`sr:c:…`)
- [x] P1 Claude planner on the Mac (`course/claude.js`, `claude -p`, validated; falls back to rules); `/__course/*` endpoints and `.data/courses.json`
- [x] P1 Checklist on the piece page (`src/course/checklist.js`, `store.js`): four stages, Start / Continue, "Planned by Claude" / "Planned without Claude", Re-plan and Delete; a step opens set up in the player (`src/course/session.js`, from the shell: no player changes), ticks off at ≥ 90 % (sight-reading: first attempt), "Step done" → Back to the course, ← Course; re-plans the steps not done after a session
