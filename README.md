# Chemistry Lab

A chemistry bench in the browser: pour real substances together, heat, titrate, filter, distill and electrolyze them, and see what
becomes of their color, pH and temperature. Nothing is scripted: it is all worked out, from the substances' measured properties.
[Website](https://citromoseper.github.io/Chemistry-Lab-site/). A sibling of [Whiteboard](https://github.com/CITROMOSEPER/Whiteboard),
[Circuit Lab](https://github.com/CITROMOSEPER/Circuit-Lab) and [Physics Lab](https://github.com/CITROMOSEPER/Physics-Lab), in the same look. No build step
and nothing to install: plain scripts, so it opens straight from disk and can be served as it is.

## Features

- **84 substances** on the shelf: acids and bases, salts, metals, oxidants, indicators, a few carbon compounds. Choose what is in a vessel, how much, and at
  what temperature.
- **Chemistry that is worked out**, not looked up as scenes:
  - *Acids, bases and complexes* in balance at every moment, all together, with the ions' activities.
  - *Solids* that come out and dissolve, by their solubility products or their solubility at each temperature.
  - *Heat*: reactions, dissolving, melting and boiling warm or cool the vessel by the substances' heats of formation.
  - *Reactions that take time*: metals in acid, oxidants, catalysts, the iodine clock; faster when warmer, stronger or finer.
  - *Gases* that dissolve, bubble out, fill a syringe, press against a stopper or make limewater milky.
  - *Currents*: cells and electrolysis, with the electrodes' masses, voltages and Faraday's law.
  - *Colors* from absorption spectra: solutions, indicators, precipitates, flames.
- **Pour by hand**: while it runs, drag a vessel and hold the mouse (or your finger) on another one. A ring shows when it starts (how long that takes is in Settings); moving away or letting go stops it, and it stops by itself before the other vessel runs over. A pipette draws up a set amount in the same way, and lets it out into the next vessel. Burettes drip, filters filter, a condenser gives back what boiled off.
- **Glassware and tools**: beaker, conical and round flask, test tube, cylinder, dish, crucible, bottle, burette, pipette, funnel; hot plate with stirrer, gas
  burner, tripod, stand; gas tube, condenser, gas syringe, glowing splint; electrodes, salt bridge, power supply, meters, lamp.
- **Instruments**: pH meter, thermometer, balance, conductivity meter, spectrophotometer, indicator paper, flame test, and a close-up of the
  particles with the equations of what is happening.
- **Measurements**: a table written by hand, by itself while it runs, or by going through a whole range; with its curve, a straight line, CSV, and the
  steps to do it by hand.
- **65 examples**, those with measurements already done, from a titration to smelting copper; and set-ups as stickers.
- **Reactions that are worked out**, not looked up: redox from half reactions and their potentials, what heat does to solids, burning. Speeds without a measured value are
  estimates, and marked as such.
- **Dangers are called out**: when something begins that would be dangerous for real, a window stops the simulation and explains what happens, what it could lead to and what to do.
  Cancelling goes back to the start; going on leaves a sign for each kind of danger on the screen, and doesn't ask about it again in that scene.
- **What it can't do** it leaves out: only listed substances, and none are made up. Where a well-known reaction is missing, it tells you that it isn't modeled.
  See [docs/data.md](docs/data.md) for the sources and the limits.
- **Nova**, the AI that knows your scene (with your own key, Settings → AI): ask about the selected parts (Ask Nova in the
  selection bar) or the whole scene (menu → Nova, Ctrl B). It sees the scene and its live values, explains, reviews, and builds
  and changes things, as one undo step. You say what you want; the app itself works out where everything stands, dips or drips. What it wants to build is tried out
  off the board first, and goes back to it when it would not work. Its chats are kept in the scene's file.
- From Whiteboard and its siblings: gallery and stickers in a folder of yours, sync through your own Dropbox or Google Drive, share links and live
  boards, pictures and PDFs on the board, export to PNG, JPEG, WebP, BMP, SVG and PDF (every file opens again as the scene), paper sizes, groups, laser
  pointer, dark mode, touch and pen, fourteen languages.

It is a simulation for learning. It doesn't replace the safety rules of a real laboratory.

## Running it

`python serve.py` and open <http://localhost:8769>, or open `index.html` from disk. `python build.py` makes `dist/`: one self-contained HTML
file, and the app as an installable website. `python tests/run.py` checks the chemistry against textbook values, the bench, and every example.

## How it works

| File | What it does |
| --- | --- |
| `js/data.js` | The substances, equilibria, solids, reactions, electrodes and what is on the shelf |
| `js/react.js` | Half reactions, heating and burning, and the reactions that follow from them; more substances |
| `js/danger.js` | What would be dangerous for real: how it is noticed, and what is said about it |
| `js/chem.js` | What is in a vessel and what becomes of it: the solver, heat, solids, gases, boiling, color |
| `js/world.js` | The bench: what stands on, in and under what, heat, gas in tubes, dripping and pouring, currents |
| `js/parts.js` | Every part: its values, shape, drawing and what can be read off it |
| `js/bench.js` | Measurements: the table, sweeps, the fitted line |
| `js/examples.js`, `js/rows.js` | The examples, and their measurements (written by `python tests/rows.py`) |
| `js/editor.js`, `js/app.js`, `js/graph.js` | The board, the app around it, the graph |
| `js/nova.js` | Nova: the AI side panel, its chats, what it sees and the changes it makes (the same file in Physics Lab and Chemistry Lab) |
| `js/novascene.js` | What Nova knows of this app: its guide, how scenes are described and built, and trying them out |
| `js/ai.js`, `js/richtext.js` | From Circuit Lab: AI with your own key, and Nova's text with its maths |
| `js/files.js`, `js/share.js` | Scene files (`.chemlb`, readable JSON) and share links |
| `js/gallery.js`, `sync.js`, `p2p.js`, `live.js`, `picker.js`, `pdf.js`, `qr.js`, `io.js`, `lang.js` | From Whiteboard, Circuit Lab and Physics Lab |

## Licence

MIT, see `LICENSE`. pdf.js has its own: `THIRD-PARTY-NOTICES.md`.
