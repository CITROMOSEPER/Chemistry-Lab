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

## Reactions that are worked out

`js/react.js` holds half reactions with their standard potentials. Every oxidant is paired with every reductant, the equation is balanced, and in the vessel the voltage
between the two (Nernst, with what is really there, at its temperature) decides whether it runs and when it stops. Potentials are those of the usual electrochemical series,
rewritten for the ion the app counts in (CrO₄²⁻, SO₃²⁻, C₂O₄²⁻…) with its acid constants.

- **Speeds can't be worked out from energies.** Each half reaction has a rough readiness (`o`, `r` in solution, `a`, `b`, `m` at a surface), set so that the well-known cases come out at
  about their real speed: only the size means something. The app marks these with ≈. What has a measured rate law in `REACT` keeps it, and is never replaced.
- Pairs that could react by their potentials but in reality don't at any speed that could be seen (alcohol in air, sulfate as an oxidant…) have no readiness, and don't.
- Heating (`HEATED`): the temperature is where it goes on at a good speed in a crucible. Limestone is checked against its balance with the gas over it (entropy 160 J/K to the mole of gas).
- Burning: balanced from the formula. Gluconate's heat of formation, those of the oxalates, phosphates and sulfites without a book value (`dh`), and of CoOOH are estimates.

## Limits

- Activities after Davies, good to an ionic strength of about 0.5 mol/L. In stronger solutions pH and solubility are rough; ions of charge three are always
  rougher (a 0.1 mol/L aluminium chloride comes out about half a pH unit too high).
- Volumes, densities and heat capacities of solutions are approximate. Mixing concentrated sulfuric acid with water is left out, with its heat.
- A vessel is the same all through: no layers, no slow mixing. (The color round a falling drop and near an electrode is only drawn.)
- Only listed substances can come out of a reaction: no new compound is ever found.
- What heat does to a solid that is hot, but in a solution, is left out. A mixture of hot solids reacts far more calmly here than in reality.
- What is known to happen but isn't modeled is listed in `UNMODELED`, `ROUGH` and `UNHEATED`, and the app says "Not modeled" when one comes up. That list can't be complete.
- Left out on purpose: how to make explosives and chemical weapons, and products such as hydrogen cyanide or nitrogen trichloride. What is dangerous is called out before it happens (`js/danger.js`).
