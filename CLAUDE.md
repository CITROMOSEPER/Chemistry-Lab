# Chemistry Lab

## Version stamp (bump it with every release)

The version is shown at the bottom of the Settings window, in `index.html`:

```html
<p id="app-version">version: 2026.12.24.01.</p>
```

Keep the text exactly in that shape: `version: YYYY.MM.DD.NN.` (lowercase "version:", one space, trailing dot): the date of the release, and that day's release
count, two digits, from `01`. Bump it every time changes are pushed to GitHub (each push to `main` is a release, since GitHub Pages deploys it): the same date as
today, add 1 to `NN`; an earlier date, today's date and `01`. In the same commit, raise the number in `sw.js`'s `CACHE` (`chemistrylab-vN`) and run
`python build.py`. A new script file also goes into `sw.js`'s `CORE` list. The line above the version reads "Nemes Dániel © 2026-now", literally. Don't change it.

## One look with Whiteboard, Circuit Lab and Physics Lab

Chemistry Lab is their sibling and must look and behave like them.
- `css/wb.css` is Whiteboard's own stylesheet: refresh it from there instead of editing it. Own styles go in `css/style.css`, with the same tokens and squircle corners.
- `js/gallery.js`, `sync.js`, `p2p.js`, `qr.js`, `pdf.js`, `picker.js`, `io.js`, `live.js` and `lang.js` came from Physics Lab with few changes. A bug found in one is
  probably in all of them.
- New windows, menus and controls reuse the existing markup and classes.

## Languages

The interface is written in English (US spelling); `js/lang.js` translates what the page shows, by the English text, using `js/lang-data.js` (`keys`, and one array per language
in the same order). A new or changed text gets its translations in all thirteen languages there. An example's note is translated line by line; lines with only an equation need none.

## Chemistry

- `js/data.js` holds the numbers, `js/chem.js` the laws, `js/world.js` the bench. A new substance, complex or solid goes into `data.js`, on the shelf (`SHELF`) if it can be chosen, and gets
  a line in `docs/data.md` if its source is another one than those there. `python tests/run.py chem` checks that every equation is balanced.
- `js/react.js` makes the redox reactions out of half reactions (`COUPLES`), and has what heat (`HEATED`) and burning do. A measured rate law goes into `REACT` in `data.js`, which always comes
  first. Never make up a substance or a constant: leave it out. An estimated speed is marked `est`. After a change there, look through all that is generated (`Chem.reacts.filter((r) => r.est)`):
  a pair that doesn't react in reality needs `only`, `not` or no readiness.
- `js/danger.js`: whatever is dangerous for real must be called out before much of it happens. A new product that is poisonous goes into `HARMFUL`; a new danger needs its texts (`DANGERS`), in all languages, and a picture for its sign (`SIGNS`).
  Texts say what it is and what to do, never how to bring it about. Cancel stays the default. Harmless things must not warn: `tests/bench.js` has both kinds.
- What is known to happen in reality but isn't modeled goes into `UNMODELED`, `ROUGH` or `UNHEATED` in `data.js`: the app then says so (`gaps` in `chem.js`). A new substance gets its
  lines there; a reaction that is added loses them.
- Write `H` on the left of a reaction only if it takes acid: such a reaction stops when the free acid is used up (`kinetics`).
- Not on the shelf, and no reaction for: explosives, chemical weapons, hydrogen cyanide, nitrogen trichloride, drugs.
- A mix counts components (`COMP`); what they make at once (`SPEC`) is solved, never stored. Mass is kept because every formation is balanced; heat, because temperature follows from the heats of
  formation (`warm`). Change what is in a mix only inside `warm`, `pour`, `part` or before `solve`.
- After a change to the chemistry, the bench or an example: `python tests/run.py`, and `python tests/rows.py` (the examples' measurements, `--check` only compares).
- An example with a `table` shows its measurements (`js/rows.js`) and gets a line of what comes of them (`res`).
- Things can be changed and moved while it runs: `copyState` keeps what was not changed in itself (`stateKey`).

## Nova

- `js/nova.js` (the panel and chats are Circuit Lab's, the rest is shared) is the same file in Physics Lab and Chemistry Lab: change both. What differs is in
  `js/novascene.js`. `js/ai.js` and `js/richtext.js` are Circuit Lab's.
- `NOVA_GUIDE` in `js/novascene.js` tells Nova how the app is used: when a button, menu item, shortcut or window changes, change it there too.
- What Nova wants to build is made on a copy of the scene (`novaTry`) and tried out (`NovaScene.tryOut`) before the board is touched. It says what stands on, in or over what; `NovaScene.put` finds the places. A new part needs its place there.
- After a change to any of it, or to the parts, run `python tests/nova.py`: no AI and no key are needed.
- The AI key stays in this browser (`localStorage`), never in scenes, files or links.

## Files

Scenes are `.chemlb` files: readable JSON (see `js/files.js`). Whatever a file or a link holds is checked in `accept` (`js/app.js`) before it is used.
What an older file does must not change without need.

## Cloud sync

`DROPBOX_KEY` and `GOOGLE_CLIENT` in `js/sync.js` are the app's own registrations. While they are empty, connecting says that sync isn't set up yet.
