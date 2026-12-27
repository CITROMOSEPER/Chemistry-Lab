'use strict';
// What would be dangerous with real chemicals: found in a vessel before much of it has happened (dangersIn), and what is said about it (DANGERS).
// The window that shows it is in js/app.js (askDanger). None of it says how to bring a danger about, only what it is and what to do.
//
// what: what happens here; risk: what it could lead to; act: what to do if it happens for real.

const ACT = {
  gas: 'Don’t breathe it in. Leave the room at once, take everyone with you and get into fresh air. Call emergency services or a poison center if anyone coughs, is short of breath or has burning eyes, even if it gets better: lung damage can show hours later.',
  fire: 'Get everyone away and call the fire department. Turn off flames and heaters only if you can do so safely. Cool burns under lukewarm running water for 20 minutes and get medical help.',
  metal: 'Never use water, foam or carbon dioxide on burning metal: they make it worse. Dry sand smothers a small fire. Otherwise get everyone away and call the fire department.',
  hot: 'Step back. Don’t lean over it, close it or try to move it. Rinse splashes on skin or in the eyes with plenty of running water for at least 15 minutes and get medical help.',
};
const DANGERS = {
  cl2: { name: 'Poisonous chlorine gas', what: 'This mixture gives off chlorine: a yellow-green gas with a sharp smell, heavier than air, so it gathers low down and stays in the room.', risk: 'Chlorine turns into acid in the eyes, nose and lungs. A little burns and makes you cough. More fills the lungs with fluid, sometimes only hours later, and a few breaths of a high concentration can kill. In a small closed room, the amount in a cup is enough.', act: ACT.gas },
  nox: { name: 'Poisonous nitrogen oxides', what: 'Brown fumes form here: nitrogen dioxide. Often a colorless gas, nitrogen monoxide, comes first and turns brown in air.', risk: 'The fumes may irritate only a little at first, which makes them treacherous: the lungs can fill with fluid 5 to 72 hours later, when you already feel fine. That can kill. The acid that makes them also burns skin and eyes.', act: ACT.gas },
  so2: { name: 'Poisonous sulfur dioxide', what: 'Sulfur dioxide comes off here: a colorless gas with the choking smell of a struck match, heavier than air.', risk: 'It burns the eyes, nose and throat and narrows the airways. For someone with asthma, very little can bring on a severe attack. A lot of it damages the lungs and can suffocate.', act: ACT.gas },
  br2: { name: 'Poisonous bromine', what: 'Bromine forms here: a red-brown liquid that gives off heavy, choking vapor of the same color.', risk: 'The vapor burns the eyes and lungs, and a high concentration can kill. Bromine on the skin makes deep burns that hurt late and heal slowly.', act: ACT.gas },
  nh2cl: { name: 'Poisonous chloramine vapor', what: 'Bleach and ammonia react here to chloramine, which leaves the liquid as an irritating vapor.', risk: 'Chloramine makes the eyes water, the chest hurt and breathing hard, and can fill the lungs with fluid. It is a common cause of poisoning at home, because cleaning products can contain bleach or ammonia.', act: ACT.gas },
  nh3: { name: 'A lot of ammonia gas', what: 'Much ammonia leaves this vessel as gas. It is colorless, with a piercing smell.', risk: 'It dissolves in the moisture of the eyes, nose and lungs and burns them like lye. A high concentration can blind, close the airways or kill.', act: ACT.gas },
  hcl: { name: 'Corrosive hydrogen chloride gas', what: 'Heat drives hydrogen chloride out of this salt: a gas that turns to a mist of hydrochloric acid in moist air.', risk: 'The mist burns the eyes, nose, throat and lungs. A high concentration can make the throat swell shut or damage the lungs for good.', act: ACT.gas },
  co: { name: 'Poisonous carbon monoxide', what: 'Carbon monoxide comes off here. It has no color and no smell, so nobody notices it.', risk: 'It takes the place of oxygen in the blood. Headache and dizziness come first, then fainting and death, often without any warning. Those who survive can keep brain or heart damage.', act: ACT.gas },
  hcn: { name: 'Very poisonous gases', what: 'A strong oxidant in acid breaks thiocyanate apart. The app doesn’t model this, but in reality poisonous gases such as hydrogen cyanide can come off.', risk: 'Hydrogen cyanide stops the body from using oxygen. It can kill within minutes, and many people can’t smell it.', act: ACT.gas },
  h2: { name: 'Explosive hydrogen gas', what: 'A lot of hydrogen comes off here, or there is a flame near it. Mixed with air, almost any amount of it from 4 to 75 % can explode.', risk: 'A spark, a flame or a hot surface is enough. The explosion shatters glass and throws splinters and acid or lye about, which can blind and burn.', act: ACT.fire },
  sodium: { name: 'Sodium in water: fire and explosion', what: 'Sodium reacts violently with water. It melts, gives off hydrogen that catches fire, and leaves strong lye behind.', risk: 'A piece only a little too large explodes, and throws burning metal and hot lye around the room. That blinds, burns the skin deeply and starts fires.', act: ACT.metal },
  metal: { name: 'Burning metal', what: 'The metal burns here at 1000 to 3000 °C, magnesium with a blinding white light.', risk: 'Looking at it can damage the eyes for good. Burning pieces go through skin and tabletops. Water or a normal fire extinguisher makes the fire much worse.', act: ACT.metal },
  heat: { name: 'It heats itself up violently', what: 'What reacts here gives off so much heat that the liquid nears its boiling point by itself.', risk: 'It can suddenly boil over and spray hot, corrosive liquid into the face. Heat also makes the reaction faster, so it can get out of hand within seconds. Thick glass can crack.', act: ACT.hot },
  vapor: { name: 'Flammable vapor at an open flame', what: 'Alcohol vapor comes out of this vessel while there is an open flame near it.', risk: 'The vapor catches fire, often with a bang, and the flame runs back into the vessel. Burning alcohol is hard to see and spreads quickly over tables and clothes.', act: ACT.fire },
  pressure: { name: 'Pressure in a closed vessel', what: 'Gas or steam builds up in a stoppered vessel and can’t get out.', risk: 'Glassware isn’t made for pressure. The stopper can shoot out, or the glass bursts and throws splinters and its contents around, which can blind and cut.', act: ACT.hot },
  oxidizer: { name: 'Hot oxidizer with something that burns', what: 'A solid that gives off oxygen lies hot together with something that can burn. The app shows this far more calmly than it is.', risk: 'Such a mixture can flare up suddenly or explode, and doesn’t need air to burn. It can’t be smothered. Burns, injured eyes and fires follow.', act: ACT.fire },
};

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
  if (m.wet && m.pH < 6.5 && c('HClO') > 5e-3 && c('Cl') > 1e-3) say('cl2');          // (also where only a little of it is driven out: nobody should mix these)
  if (m.wet && c('NO3') > 2 && c('Cl') > 2 && c('H') > 3) say('cl2');
  if (m.wet && c('H') > 1e-3 && (m.n.SCN || 0) / V > 5e-3 && ['MnO4', 'CrO4', 'S2O8', 'Cl2', 'ClO', 'Br2', 'H2O2'].some((k) => (m.n[k] || 0) / V > (k === 'H2O2' ? 0.05 : 1e-3))) say('hcn');
  const h2 = Math.max(soon.H2?.[0] || 0, made.H2 || 0); if (h2 > (near ? 0.01 : 0.04)) say('h2', soon.H2?.[1]);
  if (g('Na_s') > 0.1 && (m.wet || m.s.Na_s.lit)) say(m.wet ? 'sodium' : 'metal'); if (m.s.Mg_s?.lit && m.s.Mg_s.n0 * 24.3 > 0.4) say('metal');
  if (m.wet && m.T > 75 && m.self > 35) say('heat');
  if (near && !v.tube && !v.c.props.cork && (m.n.EtOH || 0) > 0.02 && m.steam()[2] > 0.035) say('vapor');
  if (v.c.props.cork && !v.popped && !v.tube && v.P > 1.5) say('pressure');
  if (!m.wet && m.T > 110 && OXIDIZERS.some((k) => g(k) > 0.1) && FUELS.some((k) => g(k) > 0.05)) say('oxidizer');
  return [...out].map(([key, eq]) => ({ key, eq, id: v.c.id }));
}
