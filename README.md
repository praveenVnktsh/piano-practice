# Piano Practice

A private piano studio in the browser: a calm practice room that runs on your Mac and on the
iPad on the music stand. It shows the score (or falling notes), plays it on a sampled grand
piano, listens to your MIDI piano, waits for the right notes, times your rhythm, remembers how
every bar went. You choose a piece from one list, easiest first, and learn it on the score.

No account, no server in the cloud, no tracking. Everything stays on your Mac and iPad.

<p align="center">
  <img src="docs/screenshots/pieces.png" width="880" alt="Pieces: Working on at the top, then every piece from the easiest up, each with its grade, a play button and a Working on toggle">
</p>
<p align="center">
  <img src="docs/screenshots/player.png" width="436" alt="The player on Für Elise: the score scrolls under a brass playhead above an on-screen keyboard">
  <img src="docs/screenshots/falling-notes-dark.png" width="436" alt="Falling notes in the dark Concert hall theme">
</p>
<p align="center"><sub><i>Pieces, in the Paper theme · a piece in notation · the same piece as falling notes.<br>Screenshots use made-up demo practice on bundled public-domain pieces; <a href="#screenshots">more below</a>.</i></sub></p>

The first part of this file is the **guide for the student**; the [developer section](#for-developers)
follows. Inside the app, press **?** at any time for help and keyboard shortcuts.

---

## Getting started

### On the Mac

You need [Node.js](https://nodejs.org) 20 or newer and Chrome (or Edge, Brave, Opera: any
Chromium browser, which is where Web MIDI works).

```sh
npm install      # once
npm run dev      # then open http://localhost:5173
```

1. Plug the piano in with USB.
2. Open any piece, then **⋯ → Connect piano** and allow MIDI. The ⋯ menu shows the piano's name
   once it is connected; with several inputs, pick one or keep "All inputs". Once allowed, the
   piano reconnects by itself whenever you open the app.
3. The first time you open the app a short introduction shows you around and asks for your level.
   Skip it if you like; **Settings → The introduction → Show again** brings it back.

Keep the terminal running while you practise: the dev server is what keeps your progress, journal,
recordings and imported scores on the Mac (see [Your data](#your-data-and-backup)).

### On the iPad (on the music stand)

The piano's USB cable goes to the Mac; the iPad shows the app. iPad Safari has no Web MIDI, so
the Mac relays your keyboard over Wi-Fi (the "bridge").

1. On the Mac: `npm run dev:ipad` (the dev server, reachable on your local network).
2. On the Mac, in Chrome: open `http://localhost:5173/`. At the foot of **Pieces**, the
   **Piano & iPad** card: press **Connect piano** and allow MIDI. It then reads *Relaying FP-30 ·
   42 notes*, lists every connected iPad with its delay (round trip; a sage dot under 30 ms feels
   instant, brass is fine, oxblood means the Wi-Fi is struggling), and shows the address for the
   iPad with a QR code to scan with its camera. The relay runs in the whole app, so it keeps
   going while you use the player on the Mac; once MIDI was allowed it reconnects by itself
   when the app is opened again. **Settings → This device** shows the same, compact.
3. On the iPad, in Safari: open that address, for example `http://192.168.1.20:5173/`.
4. To keep it as an app: **Share → Add to Home Screen → Add**. It opens full screen, on the paper
   background, without Safari's bars.

The stand-alone relay page `http://localhost:5173/bridge.html` still works, for a computer that
only relays. Only one relay sends at a time, so the iPad never hears a note twice: if the app
or `bridge.html` is already relaying, the other one says *Another tab is relaying · this one
stands by* and takes over by itself when that tab closes. The Mac's own player reads the piano
directly and ignores the relay when it carries the same keyboard.

*Untested alternative:* a Web MIDI browser app for iPad (for example "Web MIDI Browser" from the
App Store) can connect the piano straight to the iPad (USB through a camera adapter, or
Bluetooth MIDI) and should then work like Chrome on the Mac, without the relay. We haven't
tried it. On an iPad with neither, the player's ⋯ menu and Settings → This device show one
quiet *No piano?* line, until you press *Got it*.

<p align="center">
  <img src="docs/screenshots/ipad-portrait.png" width="300" alt="The player on an iPad in portrait">
  <img src="docs/screenshots/ipad-landscape.png" width="432" alt="The player on an iPad in landscape">
</p>
<p align="center"><sub><i>On the music stand: iPad portrait and landscape.</i></sub></p>

The bridge looks after itself: it sends a heartbeat every 3 seconds, the iPad tells *connected*
from *no signal* and *reconnecting…* (shown in the player's ⋯ menu), and when the Wi-Fi drops or the dev server restarts, both
pages reload once the Mac is reachable again and the piano reconnects by itself.

The screen stays awake while you listen or practise (and for 3 minutes after the last note) and
during the note-reading drill.

### Anywhere else: the public site

`npm run publish:site` publishes the built app (only the build: no source, no private songs) to
GitHub Pages at `https://<you>.github.io/piano-practice-site/`. It works on any device, offline after the
first visit, with on-screen keys, the microphone, or a USB piano in desktop Chrome. Progress is kept
in that browser. The iPad relay and your Mac's imports need the Mac's dev server, so the public
site leaves them out (one quiet line in Settings says where your data lives) and never asks for
them. In iPad Safari, Pieces suggests **Add to Home Screen** once.

**Bringing practice home.** On the public site, **Settings → Your data → Take this progress to your
Mac** downloads one file. On the Mac, **Settings → Your data → Import backup** and choose it, then
**Add to this progress**: its practice, journal entries and goals join the Mac's store
(`.data/progress.json`), each one once, however often you import the same file. (**Replace
everything** is still there for restoring a whole-Mac backup.) An https page can't reach the Mac's
http server, so this file is the bridge.

**Publishing on every merge (one-time setup).** `.github/workflows/publish-site.yml` builds and
publishes the site on every push to `main`, running the same checks as `npm run publish:site`
(`tools/site-guard.mjs`: nothing private in the build; the target is public and is not this source
repo). Until it has a token it skips, without failing:

1. Publish once by hand (`npm run publish:site`) so the public repo `<you>/piano-practice-site`
   exists with Pages on its `gh-pages` branch.
2. GitHub → Settings → Developer settings → Fine-grained tokens → *Generate new token*:
   repository access **Only select repositories → piano-practice-site**, permission
   **Contents: Read and write** (nothing else).
3. In this (private) repo: Settings → Secrets and variables → Actions → *New repository secret*
   `PAGES_DEPLOY_TOKEN` with that token. Optionally a variable `PAGES_REPO` (`owner/name`) to
   publish somewhere else.

### No piano nearby?

Tap the keys on screen, or in a piece choose **⋯ → Listen with microphone**: the microphone
follows one note at a time (melodies and single notes, not chords) on any acoustic piano.

---

## Pieces and Settings

The menu has two entries: **Pieces** and **Settings**. Everything else, the score and the player,
opens from Pieces and leads back with **←**.

| | What it is for |
| --- | --- |
| **Pieces** | Your home. **Working on**, at the top, is your folder of the pieces you are practising now, in your own order (drag the grip, or ↑ ↓); tap **＋** beside any piece, or ⋯ → *Working on* in the player, to add one. Then **every piece in one list, easiest first**: by grade (Beginner to Grade 8), then by length. Each row shows the grade and how far along you are (learning, secure, polished, maintained). Tap a row to open the **piece page** — composer, grade, key, time, bars, how long it lasts at its tempo, which hands and their ranges, **Play** (the whole piece; ← in the player comes back to it) and the *Working on* toggle; **▶** opens the whole piece in the player straight away. Your own imports come last, under **Your songs**, each with *Remove*. **Import a score** takes MusicXML (`.musicxml`, `.xml`, `.mxl`), MEI or a MIDI file (`.mid`), which is quantised into a two-staff score (marked *unverified*; a loosely timed file opens in falling notes). A search box narrows the list by title or composer. |
| **Settings** | The view, note names, fingering, key names, practice and sound, latency and the control key; **This device** (diagnostics, and on the Mac the piano relay and the iPad's address); **Help**; and **Your data** (backup). It opens from the menu, or from ⋯ in the player. |

<p align="center">
  <img src="docs/screenshots/phone-pieces.png" width="240" alt="Pieces on a phone, with Pieces and Settings in a tab bar">
</p>
<p align="center"><sub><i>On a phone (and an iPad held upright) the menu moves to a tab bar at the bottom.</i></sub></p>

### The piece first: Pieces → the piece page → Play (or a course)

Everything starts from a piece you want to play. Open it from **Pieces** and its page offers two
ways in: **Play** (the whole piece in the player, always) and, quieter, **Learn it with a course**.

### The course (optional)

A course belongs to one piece and is a checklist on its page, in four stages:

1. **Check** (about two minutes): the piece's scale, hands as the piece needs, then four bars of
   sight-reading generated in its style. Whatever your playing already proves is left out.
2. **Skills**: short steps for the gaps only: an arpeggio, reading a clef in the piece's range,
   the bars where a rhythm or a leap first comes up (in *Wait*), hands together.
3. **Sight-reading**: new passages in the piece's key, range and rhythms; done when one goes
   cleanly (90 %) at first sight.
4. **The piece**: the step-by-step plan (each hand, then together, then up to tempo).

**Start** (later **Continue: <step>**) opens the next step in the player, set up for you (the
exercise in *Wait*, or the right bars, hands, mode and tempo); any step opens from its row too.
Play it at 90 % or better and the step is ticked: a *Step done* note offers **Back to the course**,
and the player's **← Course** goes back too. When you come back from a session, the steps not
done yet are planned again with what you just showed; steps already done never change. The
**⋯** menu re-plans the rest or deletes the course.

The course never locks anything: Play opens the whole piece at any time, any section can be
practised as usual, and playing outside the course still counts.

### Your playing

Everything you play teaches the app something, Listen included: with the piano connected, each
note of the score is matched to what you played around it (silent bars, where you were just
listening, are ignored). Wait and Play along count too. From that the app keeps a small profile —
reading per clef and note, leaps, rhythms, hands together, the notes you often play instead of
the written ones — with recent playing counting most. **Settings → Your playing** lists, in plain
words, what it has noticed (strengths and recurring mistakes). It is what the course plans from.
It lives in `.data/skills.json` on the Mac (in the browser on the public site).

### How Claude is used

On the Mac, the course is planned by **Claude**: the dev server runs the Claude Code CLI
(`claude -p`, no tools, a short brief in `course/brief.md`) with the piece's skills, your
evidence, what the app has noticed and your recent results, and checks the course it returns
step by step (only step types the app can play, real bar numbers, sane tempi). Planning takes
10–15 seconds; the page says *Planning your course…* and Play keeps working meanwhile. When
`claude` isn't installed, takes longer than a minute, or returns something that doesn't check out,
the app's **built-in rules** plan the course instead, and the checklist says *Planned without
Claude*. On the public site (and in `vite preview`) there is no Claude: courses are always planned
by the rules and kept in that browser. Nothing is sent anywhere but your own Mac's `claude`.

### A practice session

1. Open **Pieces**, pick a piece near the top of the list (or the first one in Working on) and
   open it.
2. **Listen** to a section once, then **Practise** it: a few bars, hands separately, in *Wait*;
   then hands together; then *Play along* slowly; only then faster. Not sure where to start?
   **Learn it step by step** on the first-look card sets up one step at a time.
3. When a pass is clean, the results card says so. Loop until it is, then move to the next
   section (*Next section* on the card).

Fifteen minutes every day does more than an hour once a week.

## Practising a piece

The player has one main choice at the top, **Listen | Practise**, and a play button.

- **Listen** plays the section on the sampled grand (or a harpsichord for Bach and other Baroque
  pieces, when the instrument is *Auto*) with the score following.
- **Practise** hands the music to you. Two modes, in the section strip:
  - **Wait**: the music waits for each note or chord. Learn the notes this way, as slowly as you
    need. Stuck (three wrong notes on one chord, or a long pause after a wrong one)? The chord's
    letter names appear on its noteheads, its keys are outlined and named on the keyboard, and it
    sounds once softly. The hint goes as soon as you play it. It also offers, quietly, to
    **loop the bar slowly**: accept and the bar (and the next, if the chord was on its last beat)
    loops until you play it cleanly three times running; then the section, loop and tempo come
    back and practice carries on from the bar after. *End loop* on the stage stops it early.
  - **Play along**: a bar of count-in, then the music keeps time and marks each note early, late
    or on time.
- **Hands**: `L · Both · R` (or **H**). While you practise one hand the app plays the other.
- **Bars**: type the first and last bar, or tap *Bars* for presets: this phrase, the next
  phrase, **Practise my weak bars** (loops the bars where you make most mistakes), and
  **Chain from the start / from the end** (loop one bar, then add a bar after each clean pass).
  **Loop** (**L**) repeats the section.
- **Tempo**: tap `♩ = 72` to change it, turn on the metronome (**K**), or let it **speed up after
  clean passes** (+5 % after each pass at 95 % or better, up to the target tempo). The best clean
  tempo of every section is remembered.
- **Strategies** (⋯ → Strategy), one at a time: the slow-practice ladder, dotted and
  reversed-dotted rhythms, blocked chords from broken figures, and the memory check (the score
  hides while you play).
- **Control key**: with a MIDI piano, the top key (C8) drives the player instead of playing a
  note. It starts practising, restarts the pass from the top of the section or loop, and accepts
  the "loop this bar slowly?" offer. Choose another key in Settings → *Control key on your piano*.
  A piece that plays that key itself keeps it as a note (Settings says so).
- **View** (⋯): *Notation* (one long line that scrolls under the playhead), *Pages* (a page at
  a time, turned for you; arrow keys or a Bluetooth page-turner pedal turn it by hand) or
  *Falling notes*. Note names, zoom, theme and full screen are in ⋯ too.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/first-look.png" alt="The first-look card: key, time, tempo, each hand's range and the bars to watch"></td>
    <td width="50%"><img src="docs/screenshots/learn-step.png" alt="Learning a piece step by step: Step 1 of 42, passage 1 of 7, listen"></td>
  </tr>
  <tr>
    <td align="center"><sub>Before the first play, a <b>first look</b>: key, time, range of each hand, bars to watch</sub></td>
    <td align="center"><sub><b>Learn it step by step</b>: one <i>Next step</i> button through the passages</sub></td>
  </tr>
</table>

After each pass a **results card** gives your accuracy, the bars and notes that went wrong, and,
with a real piano, your evenness, dynamics against the score's marks, legato and pedalling. A
quiet heat strip above the score shows how each bar is going over the days.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/results.png" alt="Results card after a pass of Für Elise: 97 % accuracy and the phrasing contour"></td>
    <td width="50%"><img src="docs/screenshots/results-evenness.png" alt="Results card after a G major scale: 100 % and an evenness graph of timing and loudness"></td>
  </tr>
  <tr>
    <td align="center"><sub>A piece: accuracy, notes found, and the <b>phrasing</b> of the line</sub></td>
    <td align="center"><sub>A scale: <b>evenness</b> of timing and loudness, note by note</sub></td>
  </tr>
</table>

### Keyboard shortcuts

| Where | Keys |
| --- | --- |
| Anywhere | **?** help · **Tab** / **Shift+Tab** move · **Esc** closes a menu, card or dialog |
| Player | **Space** play/pause · **P** practise · **L** loop · **H** hands · **K** metronome · **M** sound · **N** note names · **R** record · **←/→** note · **Shift+←/→** bar · **+/−** zoom |
| Pages view | **→**, **↓**, **Page Down** next page · **←**, **↑**, **Page Up** previous page |
| Bar boxes | **↑/↓** one bar later/earlier · **Enter** apply · **Esc** cancel |
| Pieces | **↓** from the search into the list · **↑/↓** move · **Esc** clear the search |

## Recordings

Press **Rec** (**R**) in the player to record a take from your piano. **⋯ → Recordings…** lists
your takes per piece: play one back on the sampled piano with the score following, compare it with
the score (timing per beat, wrong and missed notes, dynamics), print the report or export MIDI.

<p align="center">
  <img src="docs/screenshots/recording-review.png" width="720" alt="A recorded take of Für Elise compared with the score: notes, tempo, timing, a beat-by-beat tempo graph and phrasing">
</p>
<p align="center"><sub><i>A take compared with the score: notes, tempo, timing beat by beat, phrasing.</i></sub></p>

## Your data and backup

- **With the dev server** (the normal way): progress in `.data/progress.json`, Working on in
  `.data/collections.json`, recordings in `.data/recordings/`, imported scores in
  `public/songs/local/imports/`. Every device using the server (the iPad too)
  shares them. All of these folders are git-ignored.
- **In a static build** (no dev server) everything stays in that browser's storage (local
  storage and IndexedDB); clearing the site's data clears it.
- **Per-browser settings**: each piece's section and tempo, the view, theme and sound settings.

**Backup**: **Settings → Your data → Export my data** downloads one JSON file with your progress,
journal, imported scores, recordings and settings. **Import backup**
shows what a file contains and asks before replacing anything; the previous state is kept in
`.data/backups/`.

## Troubleshooting

**The piano isn't heard.**
- Use Chrome or another Chromium browser on the Mac (Safari and Firefox have no Web MIDI).
- ⋯ → *Connect piano*, and allow MIDI when asked. If you blocked it once, allow it again in the
  site settings (the padlock in the address bar) and reload.
- Unplug and replug the USB cable; the ⋯ menu lists inputs as they come and go. Pick your piano
  instead of "All inputs" if another device sends notes.
- A key keeps sounding: ⋯ → *Release keys*.

**The iPad doesn't get the piano.**
- Was the dev server started with `npm run dev:ipad` (not `npm run dev`)? Only that one is
  reachable from the network.
- Keep the app open in Chrome on the Mac (or `bridge.html`), with the piano connected in
  **Pieces → Piano & iPad**. The player's ⋯ menu on the iPad shows the relay's state:
  *connected*, *no keyboard connected on the Mac*, *connect the piano on the Mac*, *no signal
  from the Mac* or *reconnecting…*.
- Mac and iPad must be on the same Wi-Fi. If the address changed (a new network), open the one
  the Piano & iPad card shows now.
- A long delay: check the delay the card lists for the iPad, and calibrate (below).

**Something else is wrong.** **Settings** (in the menu, or ⋯ → *Settings…* in a piece) holds the view, note names,
fingering, sound and input latency; **Diagnostics** in it lists the app version, MIDI inputs,
the Mac relay, audio, loaded samples and storage, with **Copy report** to paste into a bug report.

<p align="center">
  <img src="docs/screenshots/settings.png" width="436" alt="The player's Settings sheet: the stage (Notation, Falling notes, Pages), playhead, note names, fingering, key names, practice and sound">
  <img src="docs/screenshots/diagnostics.png" width="436" alt="The Diagnostics sheet: app, MIDI, Mac relay, audio and samples">
</p>

**Play along says I'm late (or early) when I'm not.** Open a piece's **⋯ → Settings… → Input
latency → Calibrate…** and tap with the clicks; the measured delay (Bluetooth headphones, the
relay) is taken off every note.

**No sound.**
- Browsers start audio only after a tap: press Listen or tap a key once. "Audio unavailable ·
  tap Listen to try again" means exactly that.
- Check ⋯ → *Sound* (**M**) and the system volume. On the iPad, the side switch or Control
  Centre's silent mode can mute web audio.
- The first time, the grand piano's samples (several MB) take a moment to download.

**The app looks out of date after an update.** Reload the page. A production build with the
offline cache fetches the new version in the background; reload once more if it still looks old.

---

## Screenshots

| | | |
| --- | --- | --- |
| [<img src="docs/screenshots/pieces.png" width="260" alt="Pieces">](docs/screenshots/pieces.png)<br><sub>Pieces</sub> | [<img src="docs/screenshots/player.png" width="260" alt="Player, notation">](docs/screenshots/player.png)<br><sub>Player, notation</sub> | [<img src="docs/screenshots/recording-review.png" width="260" alt="Recording review">](docs/screenshots/recording-review.png)<br><sub>Recording review</sub> |
| [<img src="docs/screenshots/player-dark.png" width="260" alt="Player, Concert hall">](docs/screenshots/player-dark.png)<br><sub>Player, Concert hall</sub> | [<img src="docs/screenshots/falling-notes.png" width="260" alt="Falling notes">](docs/screenshots/falling-notes.png)<br><sub>Falling notes</sub> | [<img src="docs/screenshots/first-look.png" width="260" alt="First look">](docs/screenshots/first-look.png)<br><sub>First look</sub> |
| [<img src="docs/screenshots/learn-step.png" width="260" alt="Learn step by step">](docs/screenshots/learn-step.png)<br><sub>Learn step by step</sub> | [<img src="docs/screenshots/results.png" width="260" alt="Results: phrasing">](docs/screenshots/results.png)<br><sub>Results: phrasing</sub> | [<img src="docs/screenshots/results-evenness.png" width="260" alt="Results: evenness">](docs/screenshots/results-evenness.png)<br><sub>Results: evenness</sub> |
| [<img src="docs/screenshots/settings.png" width="260" alt="Settings">](docs/screenshots/settings.png)<br><sub>Settings</sub> | [<img src="docs/screenshots/diagnostics.png" width="260" alt="Diagnostics">](docs/screenshots/diagnostics.png)<br><sub>Diagnostics</sub> | [<img src="docs/screenshots/phone-pieces.png" width="120" alt="Phone">](docs/screenshots/phone-pieces.png)<br><sub>Phone</sub> |
| [<img src="docs/screenshots/ipad-landscape.png" width="260" alt="iPad, landscape">](docs/screenshots/ipad-landscape.png)<br><sub>iPad, landscape</sub> | [<img src="docs/screenshots/ipad-portrait.png" width="150" alt="iPad, portrait">](docs/screenshots/ipad-portrait.png)<br><sub>iPad, portrait</sub> | |

All of these are regenerated by `npm run screenshots` (see [Scripts](#scripts)) from a production
build with made-up demo practice; none show real progress or private songs.

---

## For developers

A static web app (Vite, plain ES modules, no framework). Scores are rendered and timed by
[Verovio](https://www.verovio.org) (WebAssembly). The dev server adds small local stores
(progress, imports, recordings, Working on, backup) as Vite plugins; a production build runs
without them and keeps everything in the browser.

### Scripts

Requires Node.js 20 or newer (CI uses Node 22).

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server on http://localhost:5173 with hot reload and the local stores |
| `npm run dev:ipad` | The same, reachable from the network, with the annotate overlay |
| `npm run build` | Production build into `dist/` (static files, host anywhere; offline cache included) |
| `npm run preview` | Serve the built `dist/` locally |
| `npm run publish:site` | Build for a sub-path and publish it to the public GitHub Pages repo (`--dry-run` to check) |
| `npm test` | Unit tests (Vitest) |
| `npm run e2e` | Build, serve with `vite preview`, run `tests/e2e` in headless, muted Chrome |
| `npm run lint` | ESLint |
| `npm run format` | Prettier |
| `npm run songs` | Compile every `songs/*.notes` to `public/songs/*.musicxml` |
| `npm run screenshots` | Regenerate the README's `docs/screenshots/*.png`: a production build served by `vite preview`, headless muted Chrome at 2× scale, demo data seeded into a throwaway profile (`-- <name>` for some, `-- --list` lists them) |

### Architecture

[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) describes the modules and their contracts
(catalog entries, `loadSong`, `createPlayer`, routes, events, the progress store, the player's hooks,
recordings). [`docs/DESIGN.md`](docs/DESIGN.md) is the visual language ("The Practice Room") and
the menu (Pieces · Settings); [`docs/ROADMAP.md`](docs/ROADMAP.md) tracks the phases.

```
index.html                 app shell markup (player, dialogs); the shell adds the navigation
src/main.js                boot: shell, player, router
src/app/                   shell: router, navigation (Pieces · Settings), Pieces, catalog, imports, theme
src/progress/              the progress store (events, mastery, journal, goals)
src/exercises/ sightread/  exercise and sight-reading generators (the course's steps)
src/course/                the course: skill profile, piece skills, evidence, steps, rules, checklist
course/                    dev-server plugin: /__course/* (courses, skills, Claude planning via claude -p)
src/collections/           Working on (the student's folder)
src/curriculum/            the graded path (Beginner – Grade 5)
src/player.js              the player: listen / practise / MIDI / settings
src/song.js score-core.mjs practice-core.mjs   score loading and pure practice logic
src/highway.js piano.js audio/                 falling notes; the sampled instruments
src/record/                recordings and their reports
src/help/ onboarding/      the "?" help overlay and the first-launch introduction
src/pwa/                   home-screen app, wake lock, offline cache, backup
src/styles/                tokens.css (the only place colours/fonts live), app.css, shell.css
public/songs/              bundled songs + catalog.json (open licences only)
tools/                     ly2musicxml (Mutopia LilyPond → MusicXML), notes2musicxml, build-repertoire
tests/                     unit tests (Vitest) and e2e tests (tests/e2e, Chrome over CDP)
```

Accessibility and motion: every control is reachable with the keyboard and shows a brass focus
ring; dialogs close with Escape and return focus; token colour pairs meet WCAG AA; animations are
short (≤ 200 ms) and switch off with the system's *reduce motion* setting.

### Adding songs

See [`songs/README.md`](songs/README.md) for the full guide. In short:

- **Bundled songs** live in `public/songs/` and are listed in `public/songs/catalog.json`
  (format in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)). The graded repertoire is rebuilt
  from `songs/repertoire.json` by `tools/build-repertoire.mjs`.
- **Hand transcriptions** are written in the compact `.notes` format in `songs/` and compiled
  with `npm run songs`.
- **Mutopia Project scores** (LilyPond) can be converted with
  `node tools/ly2musicxml.mjs input.ly > public/songs/name.musicxml`.
- **Your own private songs** go in `public/songs/local/` with their own
  `public/songs/local/catalog.json`. That folder is git-ignored and left out of builds.
- Or use **Import a score** in the app (MusicXML, MXL, MEI or MIDI; see
  [songs/README.md](songs/README.md#importing-a-midi-file) for what a MIDI import can and can't do).

> **Licence rule.** Bundled songs must be public domain or openly licensed, with `license`,
> `source` and `sourceUrl` filled in in the catalog. The licence must cover the *file* (the
> edition or transcription), not just the composition. Copyrighted pieces go in
> `public/songs/local/` and are never committed.

### Annotate overlay (development)

`ANNOTATE=1 npm run dev` (or `npm run dev:ipad`) adds an overlay for leaving notes on the running
app: **Alt+A** to annotate, Cmd/Ctrl+Enter to save. Notes go to `.notes/` (git-ignored); work
through them with `node annotate/notes.js list [--open]` and
`node annotate/notes.js status <n> done "…"`. It is never part of a production build.

### Optional: PDF recognition

Importing a PDF needs a separate local Audiveris (optical music recognition) helper; see
`local-converter/README.md`. It is optional, not bundled, and its results are drafts to check
against the original.

### Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence and credits

The application code is released under the [MIT License](LICENSE).

Third-party components and content keep their own licences; see
[`public/THIRD-PARTY-NOTICES.txt`](public/THIRD-PARTY-NOTICES.txt) (also served with the app).
In particular:

- [Verovio](https://github.com/rism-digital/verovio): LGPL-3.0-or-later
- Salamander Grand Piano V3 samples by Alexander Holm: CC BY 3.0 (five velocity layers and the
  release noises, folded to mono and re-encoded as MP3)
- Harpsichord samples from the [Versilian Community Sample Library](https://github.com/sgossner/VCSL)
  ("Harpsichord, French", Versilian Studios): CC0 1.0
- The room's impulse response and the metronome sounds are generated in code (no recordings)
- Scores from the [Mutopia Project](https://www.mutopiaproject.org), each with its own licence and
  typesetter in `public/songs/catalog.json` (most are public domain; some, such as the Moonlight
  Sonata's first movement typeset by Stewart Holmes, are CC BY-SA, and the converted files keep
  that licence)
