# Piece-first: Pieces → piece page → course or play

Date: 2026-12-03 · Status: draft for review

## Why

The student uses the score sheet player almost exclusively; Today, Exercises, Progress, collections
and the Teacher panel made the app complicated without being used. Learning should start from a
piece the student wants to play: fill the skill gaps that piece needs (scales, reading, rhythms),
sight-read in its style, then learn the piece itself.

## The app after this change

- **Menu: Pieces · Settings.** Settings keeps sound, the piano/iPad connection (relay, LAN link)
  and backup.
- **Pieces** (`#/pieces`): one list, easiest → hardest (grade, then the analysed difficulty
  score within a grade). "Working on" pinned on top. Search box. Imported/your songs at the end.
  Tapping a row opens the piece page; each row also has a ▶ that opens the whole piece in the
  player straight away.
- **Piece page** (`#/piece/<id>`): title, composer, grade, key, time, bars, length at tempo;
  **Play** — the primary button: the whole piece in the player as it is today — and, secondary,
  **Learn it with a course** (or "Continue the course: <next step>"); the course checklist when a
  course exists.
- **Player**: unchanged except that the course's current step can be set up in it, and a
  "Back to the course" button appears when a step was opened from a course.

### Removed from the UI

Today, Exercises (as a place), Progress (as a place), collections/setlists UI, the Teacher panel
(conversation, letters, assignments, bar comments, "Ask about this bar", teacher exercises),
the `/__teacher` dev-server plugin and `teacher/` CLI. Exercise, sight-reading and lesson
*generators* and the progress store stay — the course uses them. Old routes (`#/today`,
`#/exercises`, …) redirect to `#/pieces`. Progress data (`.data/progress.json`) is untouched;
`.teacher/` is left on disk, unread.

### Upright iPad: a printed page

In portrait the score shows like printed sheet music: several systems stacked at printed size,
the playhead moving line by line, half-page turns (the last line of a page becomes the first of
the next). Landscape is unchanged. A setting can switch portrait back to one line.

## The course

The course is optional. It never locks or gates anything: the student can play the whole piece,
any section, at any time, with or without a course, and can leave, restart or delete a course.
Playing the piece outside the course still counts as evidence (the course just sees the results).

A course belongs to one piece and has four stages, shown as a checklist on the piece page:

1. **Check** (~2 min): the piece's scale (hands as the piece needs), then 4 bars of sight-reading
   generated in the piece's style. Skipped per skill when history already proves it.
2. **Skills**: short steps for the gaps only.
3. **Sight-read**: 2–3 generated passages in the piece's key, range and rhythms; done when one
   is played cleanly (≥ 90 %) on the first attempt.
4. **The piece**: the existing step-by-step plan (`src/learn/plan.mjs`).

Each step opens in the player; when its result arrives (`practice:result`) the step is marked
done (or not) and the next step is offered.

### Skill profile: learning from everything the student plays

Most playing happens in **Listen** with the piano connected (the progress file has 55 Listen
sessions and 4 graded results), and today Listen ignores the piano. From now on, every note the
student plays is used — without changing how any mode behaves:

- **Listen**: each score note is matched to piano input within ±250 ms of the moment it sounds
  (same pitch = clean, a different pitch at that moment = wrong with what was played, nothing =
  skipped). Bars where the student played nothing at all are ignored — they were just listening.
- **Wait**: wrong tries before the right note, and what was played instead.
- **Play along**: clean / wrong / missed, plus the timing error in ms.

`src/course/recorder.mjs` turns a session into per-note outcomes; `src/course/profile.mjs` (pure)
tags each score note and folds the outcomes into counters per tag, decayed so recent playing
counts most (half-life ~3 weeks):

- reading: pitch + clef (e.g. `read:bass:E3`), ledger lines, accidentals against the key
- confusions: what is played instead (`E4→A3` repeatedly = a bass/treble mix-up, a third off =
  misreading lines/spaces)
- intervals and leaps per hand; position shifts
- rhythm: note value and position (dotted, off-beat, sixteenths, triplets, after rests), timing
  bias (rushes / drags) in Play along
- hands together vs alone; chords (size); key of the piece; tempo

The profile is stored in `.data/skills.json` (localStorage on the public site), updated at the
end of each session, and is the main input to `evidence.mjs` and to Claude's plan. A short
**"What the app has noticed"** list (strengths and the top recurring mistakes, in plain words)
shows on the piece page and in Settings.

### Units

- `src/course/skills.mjs` (pure) — `pieceSkills(score)` → `[{id, label, detail}]`. Skill ids:
  `scale:<key>:<hands>`, `arpeggio:<key>`, `read:<clef>:<low>-<high>`, `rhythm:<pattern>`
  (dotted-quarter-eighth, eighths, sixteenths, triplets, syncopation, rests), `leap:<interval>`,
  `hands:together`, `accidentals`. Built on `first-look.mjs` (key, ranges, leaps).
- `src/course/evidence.mjs` (pure) — `skillEvidence(progressDoc, skills, checkResults)` →
  per skill `{state: 'proven' | 'gap' | 'unknown', why}` from exercise passes, reading-drill
  accuracy per note, sight-reading results and the check.
- `src/course/steps.mjs` (pure) — the step types the app can play, and `validateCourse(plan)`:
  - `exercise` {params} → `generateExercise` (scale / arpeggio / five-finger / progression)
  - `sightread` {key, clefs, low, high, rhythms, bars, seed} → generated passage
  - `passage` {bars:[a,b], hands, mode: wait|timed, tempo} → bars of the piece
  - `notes` {source} → a tiny custom exercise in the `.notes` format (existing compiler)
  - `plan` → the piece's step-by-step plan
  Anything else, or out-of-range values, is rejected.
- `src/course/rules.mjs` (pure) — `rulePlan(skills, evidence)` → a valid course; always works.
- `course/plugin.js` (dev server) — `POST /__course/plan {pieceId, skills, evidence, history}`
  runs `claude -p --output-format json` with `course/brief.md` + the JSON, 45 s timeout;
  validates; returns `{plan, source: 'claude' | 'rules', note}`. `GET/PUT /__course/<pieceId>`
  stores courses in `.data/courses.json` (newer `updatedAt` wins, like collections).
- `src/course/store.js` — loads/saves courses (dev server on the Mac, localStorage on the
  public site, where planning is always `rules`).
- `src/course/view.js` + `course.css` — piece page and checklist.

### Re-planning

After each finished session (leaving the player from a course step), the remaining steps are
re-planned with the new evidence (Claude when available, else rules). Done steps never change.

## Error handling

Claude missing, slow, or invalid → rules plan, with a quiet "planned without Claude" note.
A step whose generator throws is skipped with a note. Course JSON from disk is validated on load.

## Testing

Unit: recorder (Listen matching window, ignore silent bars), profile tagging/decay/confusions, skills for known pieces (Swan Lake theme: B minor, dotted rhythm, F♯–B range), evidence
from fixture progress docs, rules planner, `validateCourse` rejects bad plans, plugin with a fake
`claude` binary (good JSON, garbage, timeout). E2E: Pieces order, piece page, start a course
(rules), finish a check step, the next step is offered. Removed places: their tests go with them;
old routes redirect. Frame-time check on Für Elise before merging (player touched).

## Out of scope

Rewriting the player; mic input changes; syncing courses between the public site and the Mac.
