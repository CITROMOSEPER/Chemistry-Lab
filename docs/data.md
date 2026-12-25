# Where the numbers come from, and how far they go

All numbers are in `js/data.js`. They are the usual textbook values at 25 °C, rounded, written down from general knowledge of the standard tables named
here rather than copied from one of them; `tests/chem.js` compares what follows from them with known results.

| What | As in |
| --- | --- |
| Heats of formation (kJ/mol) | the NBS tables of chemical thermodynamic properties, CODATA key values |
| Constants of acids, bases, complexes and solubility products | the critical stability constants of Martell and Smith; the databases of PHREEQC and MINTEQ (USGS, US EPA) |
| Solubility of salts at different temperatures | the solubility tables of the usual handbooks |
| Henry's constants of gases | Sander's compilation |
| Standard potentials | the usual electrochemical series |
| Absorption bands | published spectra, as sums of Gaussians; indicators by their pK and the color of each form |
| Rates | rate laws and constants where they are well known: iodide with peroxide and with persulfate, thiosulfate in acid, inversion of sugar, crystal violet and ethyl acetate with lye. For metals in acid, dissolving solids, heating and burning: sizes that make the experiment take about as long as it does in a lab |

## Fitted by hand

- The cobalt chloride complex (its constant depends on activities far beyond what the model holds for): set so that the change of color falls where it is seen.
- Red cabbage: a mixture of many dyes, here one with five forms.
- The exchange currents at electrodes: sizes, not measured values.

## Limits

- Activities after Davies, good to an ionic strength of about 0.5 mol/L. In stronger solutions pH and solubility are rough; ions of charge three are always
  rougher (a 0.1 mol/L aluminium chloride comes out about half a pH unit too high).
- Volumes, densities and heat capacities of solutions are approximate. Mixing concentrated sulfuric acid with water is left out, with its heat.
- A vessel is the same all through: no layers, no slow mixing. (The color round a falling drop and near an electrode is only drawn.)
- Only what is listed reacts. Two substances that would do something else in reality do nothing here. The well-known cases (copper in nitric acid, what heat does to
  permanganate…) are listed in `UNMODELED`, `ROUGH` and `UNHEATED`, and the app says "Not modeled" when one comes up. That list can't be complete: without a message, a reaction may still be missing.
- Left out on purpose: how to make explosives, chemical weapons or poisonous gases. Chlorine appears only at an electrode in salt water, as in every textbook.
