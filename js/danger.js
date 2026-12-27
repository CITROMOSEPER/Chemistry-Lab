'use strict';
// What would be dangerous with real chemicals: found in a vessel before much of it has happened (dangersIn), and what is said about it (DANGERS).
// The window that shows it is in js/app.js (askDanger). None of it says how to bring a danger about, only what it is and what to do.
//
// acid: said instead of what, where an acid has got into bleach. sign: the picture on its sign (SIGNS); what: what happens here; risk: what it could lead to; act: what to do if it happens for real.

const ACT = {
  gas: 'Don’t breathe it in. Leave the room at once, take everyone with you and get into fresh air. Call emergency services or a poison center if anyone coughs, is short of breath or has burning eyes, even if it gets better: lung damage can show hours later.',
  fire: 'Get everyone away and call the fire department. Turn off flames and heaters only if you can do so safely. Cool burns under lukewarm running water for 20 minutes and get medical help.',
  metal: 'Never use water, foam or carbon dioxide on burning metal: they make it worse. Dry sand smothers a small fire. Otherwise get everyone away and call the fire department.',
  hot: 'Step back. Don’t lean over it, close it or try to move it. Rinse splashes on skin or in the eyes with plenty of running water for at least 15 minutes and get medical help.',
};
const DANGERS = {
  cl2: { sign: 'poison', name: 'Poisonous chlorine gas', what: 'This mixture gives off chlorine: a yellow-green gas with a sharp smell, heavier than air, so it gathers low down and stays in the room.', acid: 'Acid has got into bleach here, and that sets chlorine free: a yellow-green gas with a sharp smell, heavier than air. A little acid makes hardly any of it, more acid makes a lot.', risk: 'Chlorine turns into acid in the eyes, nose and lungs. A little burns and makes you cough. More fills the lungs with fluid, sometimes only hours later, and a few breaths of a high concentration can kill. In a small closed room, the amount in a cup is enough.', act: ACT.gas },
  nox: { sign: 'poison', name: 'Poisonous nitrogen oxides', what: 'Brown fumes form here: nitrogen dioxide. Often a colorless gas, nitrogen monoxide, comes first and turns brown in air.', risk: 'The fumes may irritate only a little at first, which makes them treacherous: the lungs can fill with fluid 5 to 72 hours later, when you already feel fine. That can kill. The acid that makes them also burns skin and eyes.', act: ACT.gas },
  so2: { sign: 'poison', name: 'Poisonous sulfur dioxide', what: 'Sulfur dioxide comes off here: a colorless gas with the choking smell of a struck match, heavier than air.', risk: 'It burns the eyes, nose and throat and narrows the airways. For someone with asthma, very little can bring on a severe attack. A lot of it damages the lungs and can suffocate.', act: ACT.gas },
  br2: { sign: 'poison', name: 'Poisonous bromine', what: 'Bromine forms here: a red-brown liquid that gives off heavy, choking vapor of the same color.', risk: 'The vapor burns the eyes and lungs, and a high concentration can kill. Bromine on the skin makes deep burns that hurt late and heal slowly.', act: ACT.gas },
  nh2cl: { sign: 'poison', name: 'Poisonous chloramine vapor', what: 'Bleach and ammonia react here to chloramine, which leaves the liquid as an irritating vapor.', risk: 'Chloramine makes the eyes water, the chest hurt and breathing hard, and can fill the lungs with fluid. It is a common cause of poisoning at home, because cleaning products can contain bleach or ammonia.', act: ACT.gas },
  nh3: { sign: 'poison', name: 'A lot of ammonia gas', what: 'Much ammonia leaves this vessel as gas. It is colorless, with a piercing smell.', risk: 'It dissolves in the moisture of the eyes, nose and lungs and burns them like lye. A high concentration can blind, close the airways or kill.', act: ACT.gas },
  hcl: { sign: 'corrosive', name: 'Corrosive hydrogen chloride gas', what: 'Heat drives hydrogen chloride out of this salt: a gas that turns to a mist of hydrochloric acid in moist air.', risk: 'The mist burns the eyes, nose, throat and lungs. A high concentration can make the throat swell shut or damage the lungs for good.', act: ACT.gas },
  co: { sign: 'poison', name: 'Poisonous carbon monoxide', what: 'Carbon monoxide comes off here. It has no color and no smell, so nobody notices it.', risk: 'It takes the place of oxygen in the blood. Headache and dizziness come first, then fainting and death, often without any warning. Those who survive can keep brain or heart damage.', act: ACT.gas },
  hcn: { sign: 'poison', name: 'Very poisonous gases', what: 'A strong oxidant in acid breaks thiocyanate apart. The app doesn’t model this, but in reality poisonous gases such as hydrogen cyanide can come off.', risk: 'Hydrogen cyanide stops the body from using oxygen. It can kill within minutes, and many people can’t smell it.', act: ACT.gas },
  h2: { sign: 'explosive', name: 'Explosive hydrogen gas', what: 'A lot of hydrogen comes off here, or there is a flame near it. Mixed with air, almost any amount of it from 4 to 75 % can explode.', risk: 'A spark, a flame or a hot surface is enough. The explosion shatters glass and throws splinters and acid or lye about, which can blind and burn.', act: ACT.fire },
  sodium: { sign: 'explosive', name: 'Sodium in water: fire and explosion', what: 'Sodium reacts violently with water. It melts, gives off hydrogen that catches fire, and leaves strong lye behind.', risk: 'A piece only a little too large explodes, and throws burning metal and hot lye around the room. That blinds, burns the skin deeply and starts fires.', act: ACT.metal },
  metal: { sign: 'fire', name: 'Burning metal', what: 'The metal burns here at 1000 to 3000 °C, magnesium with a blinding white light.', risk: 'Looking at it can damage the eyes for good. Burning pieces go through skin and tabletops. Water or a normal fire extinguisher makes the fire much worse.', act: ACT.metal },
  heat: { sign: 'hot', name: 'It heats itself up violently', what: 'What reacts here gives off so much heat that the liquid nears its boiling point by itself.', risk: 'It can suddenly boil over and spray hot, corrosive liquid into the face. Heat also makes the reaction faster, so it can get out of hand within seconds. Thick glass can crack.', act: ACT.hot },
  vapor: { sign: 'fire', name: 'Flammable vapor at an open flame', what: 'Alcohol vapor comes out of this vessel while there is an open flame near it.', risk: 'The vapor catches fire, often with a bang, and the flame runs back into the vessel. Burning alcohol is hard to see and spreads quickly over tables and clothes.', act: ACT.fire },
  pressure: { sign: 'pressure', name: 'Pressure in a closed vessel', what: 'Gas or steam builds up in a stoppered vessel and can’t get out.', risk: 'Glassware isn’t made for pressure. The stopper can shoot out, or the glass bursts and throws splinters and its contents around, which can blind and cut.', act: ACT.hot },
  oxidizer: { sign: 'oxidizer', name: 'Hot oxidizer with something that burns', what: 'A solid that gives off oxygen lies hot together with something that can burn. The app shows this far more calmly than it is.', risk: 'Such a mixture can flare up suddenly or explode, and doesn’t need air to burn. It can’t be smothered. Burns, injured eyes and fires follow.', act: ACT.fire },
};

/* What is drawn on a danger's sign, in a box of 24 × 24: black, and yellow (y) in it. */
const FLAME = 'M12.6 0c.7 4.4-6.4 7-6.4 13.6 0 4 2.8 6.9 6 6.9s6.2-2.7 6.2-6.7c0-3-1.6-4.6-2.4-6.4-.6 1-1 1.7-2 2.2.6-3.4.2-7-1.4-9.6z', SIGNS = {
  poison: '<path d="m2.5 16.2 19 6.6m0-6.6-19 6.6" stroke-width="3"/><path class="f" d="M12-.5C7-.5 3.6 2.8 3.6 7.2c0 2.7 1.3 4.7 3.2 5.9v2.7c0 .9.6 1.5 1.5 1.5h7.4c.9 0 1.5-.6 1.5-1.5v-2.7c1.9-1.2 3.2-3.2 3.2-5.9C20.4 2.8 17-.5 12-.5z"/><g class="y"><circle cx="8.5" cy="7.9" r="2.3"/><circle cx="15.5" cy="7.9" r="2.3"/><path d="m12 10.4 1.3 2.5h-2.6z"/></g>',
  corrosive: '<path class="f" d="M7.5 0c2 3 3.2 4.8 3.2 6.7a3.2 3.2 0 0 1-6.4 0C4.3 4.8 5.5 3 7.5 0zM16.5 4.5c2 3 3.2 4.8 3.2 6.7a3.2 3.2 0 0 1-6.4 0c0-1.9 1.2-3.7 3.2-6.7z"/><path class="f" d="M0 15.5h3.5c.8 3.3 2.3 4 4 4s3-1 4.2-2h1.6c1 1.7 1.9 2.5 3.2 2.5s2.6-1.4 3.5-4.5h4V23H0z"/>',
  explosive: '<path class="f" d="m12-1 2.4 6.2L20 1.5l-1.4 6.3 6.4.4-5.2 4 4.7 4.5-6.5-.5.6 6.5-4.4-4.7L12 24l-2.2-6-4.4 4.7.6-6.5-6.5.5 4.7-4.5-5.2-4 6.4-.4L4 1.5l5.6 3.7z"/>',
  fire: `<g transform="translate(-2.4 -4.2) scale(1.18)"><path class="f" d="${FLAME}"/><path class="y" d="M12.5 11.5c.2 2-2.7 3-2.7 5.4 0 1.5 1.1 2.6 2.5 2.6s2.5-1 2.5-2.6c0-2-1.5-3.2-2.3-5.4z"/></g><path d="M3 23.5h18" stroke-width="2.2"/>`,
  hot: '<path d="M5 16.5c-3-3.3 2.8-5.2 0-8.5s.5-5 1-6.5M12 16.5c-3-3.3 2.8-5.2 0-8.5s.5-5 1-6.5M19 16.5c-3-3.3 2.8-5.2 0-8.5s.5-5 1-6.5" stroke-width="2.7"/><path d="M1.5 21.7h21" stroke-width="3"/>',
  pressure: '<circle cx="12" cy="11.5" r="10.2" stroke-width="2.8"/><path d="m11.5 13.5 4.5-6" stroke-width="3"/><circle class="f" cx="11.5" cy="13.5" r="2.6"/><path d="M5.8 12h.6M8 7l.3.3" stroke-width="2.2"/>',
  oxidizer: `<circle cx="12" cy="17" r="6" stroke-width="2.6"/><path class="f" transform="translate(2.9 -2) scale(.74)" d="${FLAME}"/>`,
};
/** A danger's sign: a yellow triangle with what kind it is. */
const dangerSign = (k) => `<svg class="dsign" viewBox="0 0 64 64" aria-hidden="true"><path class="f" d="M32 14 12 48.5h40z" stroke-width="18"/><path class="y" d="M32 14 12 48.5h40z" stroke="#ffd60a" stroke-width="12.5"/><g transform="translate(19.5 23.5) scale(1.04)">${SIGNS[k]}</g></svg>`;

/* The gases that count, by what they are said to be; how much of one (mol) is worth a warning: a few milliliters of the most poisonous. */
const HARMFUL = { Cl2: ['cl2', 2e-4], NO2: ['nox', 2e-4], NO: ['nox', 2e-4], Br2: ['br2', 2e-4], NH2Cl: ['nh2cl', 2e-4], HCl: ['hcl', 5e-4], CO: ['co', 4e-4], NH3: ['nh3', 0.02], SO2: ['so2', 1e-3] };
const OXIDIZERS = ['KMnO4', 'KNO3', 'K2S2O8', 'AgNO3', 'PbNO', 'K2Cr2O7', 'Na2O2', 'KNO2'], FUELS = ['C_s', 'S_s', 'Sug', 'CitA', 'NaAc', 'Mg_s', 'Al_s', 'Zn_s', 'Na_s'];

/** What is dangerous in a vessel (ChemWorld's v), now or within the next minute: [{ key, eq: the reaction that does it }]. flames: burners that are on. */
function dangersIn(v, flames = []) {
  const m = v.mix, out = new Map(), say = (key, eq = '') => { if (!out.has(key) || (eq && !out.get(key))) out.set(key, eq); }, made = v.made || {}, V = m.V, g = (k) => (m.s[k] ? m.s[k].n * Chem.solids[k].M : 0), c = (k) => m.c[k] || 0;
  const near = flames.some((f) => Math.abs(f.c.x - v.c.x) < 40), soon = {};
  for (const [r, x, most] of m.ahead) for (const [n, k] of x > 0 ? r.Q : r.L) if (HARMFUL[k] || k === 'H2') { const a = n * Math.min(most, Math.abs(x) * 60); if (a > (soon[k]?.[0] || 0)) soon[k] = [a, x > 0 ? r.text : r.rev]; }
  // (sulfur dioxide and ammonia also stay in the water: what is made of them isn't all given off)
  for (const k in HARMFUL) { const [key, least] = HARMFUL[k]; if (made[k] > least) say(key); if (k === 'NH3' ? m.ahead.some(([r]) => r.dry && r.g.NH3) && soon[k]?.[0] > 2e-3 : soon[k]?.[0] > least) say(key, soon[k][1]); }
  if (m.wet && c('SO2') > 0.02 && c('SO2') * V > 1e-3) say('so2');
  // (bleach with an acid: also where hardly any chlorine is driven out yet, for nobody should mix these; what baking soda does to bleach is harmless)
  const acid = m.wet && c('HClO') > 5e-3 && c('Cl') > 1e-3 && (m.pH < 6.5 || !((m.n.CO3 || 0) > 0.01 * V)); if (acid) say('cl2');
  if (m.wet && c('NO3') > 2 && c('Cl') > 2 && c('H') > 3) say('cl2');
  if (m.wet && c('H') > 1e-3 && (m.n.SCN || 0) / V > 5e-3 && ['MnO4', 'CrO4', 'S2O8', 'Cl2', 'ClO', 'Br2', 'H2O2'].some((k) => (m.n[k] || 0) / V > (k === 'H2O2' ? 0.05 : 1e-3))) say('hcn');
  const h2 = Math.max(soon.H2?.[0] || 0, made.H2 || 0); if (h2 > (near ? 0.01 : 0.04)) say('h2', soon.H2?.[1]);
  if (g('Na_s') > 0.1 && (m.wet || m.s.Na_s.lit)) say(m.wet ? 'sodium' : 'metal'); if (m.s.Mg_s?.lit && m.s.Mg_s.n0 * 24.3 > 0.4) say('metal');
  if (m.wet && m.T > 75 && m.self > 35) say('heat');
  if (near && !v.tube && !v.c.props.cork && (m.n.EtOH || 0) > 0.02 && m.steam()[2] > 0.035) say('vapor');
  if (v.c.props.cork && !v.popped && !v.tube && v.P > 1.5) say('pressure');
  if (!m.wet && m.T > 110 && OXIDIZERS.some((k) => g(k) > 0.1) && FUELS.some((k) => g(k) > 0.05)) say('oxidizer');
  return [...out].map(([key, eq]) => ({ key, eq, id: v.c.id, acid: key === 'cl2' && acid }));
}
