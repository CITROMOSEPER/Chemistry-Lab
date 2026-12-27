'use strict';
// Reactions that are worked out instead of listed: which oxidant takes electrons from which reductant follows from their half reactions (COUPLES)
// and what is in the vessel, and what heat does to a solid from HEATED. js/data.js has the substances; what is in REACT there, with measured
// speeds, always comes first. A speed that is worked out here is an estimate: only its size means something.

/* More substances: what the reactions below make, and precipitates and complexes that need nothing but their constants.
   A solid without a heat of formation (null) has the heat of its coming out (dh, kJ/mol) instead. made: never comes out of a solution by itself. */
Object.assign(COMP, {
  NO2i: ['NO2', -1, -104.6], NO: ['NO', 0, 79.3], NO2: ['NO2', 0, 13.2, { bands: [[400, 150, 130]] }], Br2: ['Br2', 0, -2.6, { bands: [[393, 170, 90], [460, 90, 90]] }], ClO: ['ClO', -1, -107.1], IO3: ['IO3', -1, -221.3],
  NH2Cl: ['NH2Cl', 0, 15], Gla: ['C6H11O7', -1, -1510],
});
Object.assign(SPEC, {
  HClO: ['HClO', 0, 'ClO + H', 7.53, -13.8], HNO2: ['HNO2', 0, 'NO2i + H', 3.15, -14.6], HGla: ['C6H12O7', 0, 'Gla + H', 3.7, 0],
  NiY: ['NiC10H12N2O8', -2, 'Ni + Y', 18.6, -31.6, { bands: [[590, 8, 120], [385, 13, 80]] }], CoY: ['CoC10H12N2O8', -2, 'Co + Y', 16.3, -17.6, { bands: [[490, 15, 90]] }], PbY: ['PbC10H12N2O8', -2, 'Pb + Y', 18, -55], MnY: ['MnC10H12N2O8', -2, 'Mn + Y', 13.9, -19],
  Fe2Y: ['FeC10H12N2O8', -2, 'Fe2 + Y', 14.3, -17], AlY: ['AlC10H12N2O8', -1, 'Al + Y', 16.3, 52], BaY: ['BaC10H12N2O8', -2, 'Ba + Y', 7.9, -20], SrY: ['SrC10H12N2O8', -2, 'Sr + Y', 8.7, -17],
  FeOx1: ['FeC2O4', 1, 'Fe3 + Ox', 7.53, 0], FeOx2: ['Fe(C2O4)2', -1, 'Fe3 + 2 Ox', 13.64, 0], FeOx3: ['Fe(C2O4)3', -3, 'Fe3 + 3 Ox', 18.49, 0, { bands: [[400, 60, 90], [670, 4, 90]] }], FeCit: ['FeC6H5O7', 0, 'Fe3 + Cit', 11.85, 0, { bands: [[380, 250, 110]] }],
  CuOx2: ['Cu(C2O4)2', -2, 'Cu + 2 Ox', 9.2, 0, { bands: [[700, 35, 160]] }], CuCl: ['CuCl', 1, 'Cu + Cl', 0.2, 8], CuCl4: ['CuCl4', -2, 'Cu + 4 Cl', -4.6, 32, { bands: [[850, 90, 250], [385, 900, 60]] }], CrO4H: ['Cr(OH)4', -1, 'Cr3 + 4 W - 4 H', -27.4, 180, { bands: [[590, 27, 110], [430, 26, 80]] }],
  CoA6: ['Co(NH3)6', 2, 'Co + 6 NH4 - 6 H', 5.1 + 6 * NH3, -60 + 6 * NH3h, { bands: [[500, 10, 90]] }],
});
Object.assign(SOLID, {
  Co_s: ['Co', null, 0, { col: '#8b8d92', rho: 8.9, metal: 'Co' }],
  // out of a solution
  AgSCN: ['AgSCN', 'Ag + SCN', 87.9, { log: -11.97, col: WHITE, rho: 3.8 }], Ag2SO4: ['Ag2SO4', '2 Ag + SO4', -715.9, { log: -4.82, col: WHITE, rho: 5.4 }], AgAc: ['CH3COOAg', 'Ag + Ac', null, { dh: -22, log: -2.71, col: WHITE, rho: 3.3 }], Ag2Ox: ['Ag2C2O4', '2 Ag + Ox', -673.2, { log: -11.27, col: WHITE, rho: 5 }], Ag2SO3: ['Ag2SO3', '2 Ag + SO3', -490.8, { log: -13.8, col: WHITE, rho: 5 }],
  CuOxa: ['CuC2O4', 'Cu + Ox', null, { dh: 0, log: -9.35, col: '#9cc9e6', rho: 3 }], PbOx: ['PbC2O4', 'Pb + Ox', -851.4, { log: -9.32, col: WHITE, rho: 5.3 }], ZnOx: ['ZnC2O4·2H2O', 'Zn + Ox + 2 W', null, { dh: -22, log: -8.86, col: WHITE, rho: 2.6 }], NiOx: ['NiC2O4·2H2O', 'Ni + Ox + 2 W', null, { dh: -15, log: -9.4, col: '#bfe3c4', rho: 2.2 }], CoOx: ['CoC2O4·2H2O', 'Co + Ox + 2 W', null, { dh: -15, log: -7.6, col: '#f0b7c0', rho: 2.3 }],
  SrOx: ['SrC2O4·H2O', 'Sr + Ox + W', null, { dh: -20, log: -6.8, col: WHITE, rho: 2.1 }], BaOx: ['BaC2O4·H2O', 'Ba + Ox + W', null, { dh: -25, log: -6.8, col: WHITE, rho: 2.7 }], MnOx: ['MnC2O4·2H2O', 'Mn + Ox + 2 W', null, { dh: -15, log: -6.77, col: '#f6e3e4', rho: 2.4 }], FeOx: ['FeC2O4·2H2O', 'Fe2 + Ox + 2 W', null, { dh: -20, log: -6.5, col: '#efd23c', rho: 2.3 }],
  ZnP: ['Zn3(PO4)2·4H2O', '3 Zn + 2 PO4 + 4 W', null, { dh: 0, log: -35.4, col: WHITE, rho: 3.1 }], CuP: ['Cu3(PO4)2·3H2O', '3 Cu + 2 PO4 + 3 W', null, { dh: 0, log: -35.1, col: '#79bfd9', rho: 3 }], MnP: ['Mn3(PO4)2', '3 Mn + 2 PO4', null, { dh: 9, log: -23.8, col: '#f3dcdc', rho: 3.1 }], NiP: ['Ni3(PO4)2', '3 Ni + 2 PO4', null, { dh: 0, log: -31.3, col: '#b9dda5', rho: 3.9 }], CoP: ['Co3(PO4)2', '3 Co + 2 PO4', null, { dh: 0, log: -34.7, col: '#b05aa0', rho: 3.8 }], FeP: ['Fe3(PO4)2·8H2O', '3 Fe2 + 2 PO4 + 8 W', null, { dh: 0, log: -36, col: '#cfdccf', rho: 2.6 }],
  MgHP: ['MgHPO4·3H2O', 'Mg + PO4 + H + 3 W', null, { dh: 0, log: -18.18, col: WHITE, rho: 2.1 }], Struv: ['MgNH4PO4·6H2O', 'Mg + NH4 + PO4 + 6 W', null, { dh: -25, log: -13.26, col: WHITE, rho: 1.7 }], BaHP: ['BaHPO4', 'Ba + PO4 + H', null, { dh: -10, log: -19.78, col: WHITE, rho: 4.2 }], SrHP: ['SrHPO4', 'Sr + PO4 + H', null, { dh: -10, log: -19.3, col: WHITE, rho: 3.5 }],
  FePO4: ['FePO4·2H2O', 'Fe3 + PO4 + 2 W', null, { dh: -9, log: -26.4, col: '#f1ead2', rho: 2.9 }], AlPO4: ['AlPO4·2H2O', 'Al + PO4 + 2 W', null, { dh: -9, log: -22.1, col: WHITE, rho: 2.5 }], PbP: ['Pb3(PO4)2', '3 Pb + 2 PO4', -2595, { log: -43.5, col: WHITE, rho: 7 }],
  NiCO3: ['NiCO3', 'Ni + CO3', null, { dh: -41, log: -6.87, col: '#a8dba0', rho: 4.4 }], CoCO3: ['CoCO3', 'Co + CO3', -713, { log: -9.98, col: '#d98ab0', rho: 4.1 }],
  BaSO3: ['BaSO3', 'Ba + SO3', -1179.5, { log: -9.3, col: WHITE, rho: 4.4 }], CaSO3: ['CaSO3', 'Ca + SO3', null, { dh: -15, log: -6.5, col: WHITE, rho: 2.6 }], SrSO3: ['SrSO3', 'Sr + SO3', null, { dh: -10, log: -7.4, col: WHITE, rho: 3.8 }], PbSO3: ['PbSO3', 'Pb + SO3', null, { dh: -30, log: -12.1, col: WHITE, rho: 6 }],
  PbS2O3: ['PbS2O3', 'Pb + S2O3', null, { dh: -20, log: -6.4, col: WHITE, rho: 5.2 }], BaS2O3: ['BaS2O3·H2O', 'Ba + S2O3 + W', null, { dh: -20, log: -4.8, col: WHITE, rho: 3.5 }], PbBr2: ['PbBr2', 'Pb + 2 Br', -278.7, { log: -5.18, col: WHITE, rho: 6.7 }], SrCrO4: ['SrCrO4', 'Sr + CrO4', null, { dh: -10, log: -4.65, col: '#f3d84a', rho: 3.9 }],
  // made by redox
  Cu2O: ['Cu2O', null, -168.6, { col: '#b8432a', rho: 6, fine: 1 }], CoOOH: ['CoOOH', null, -470, { col: '#3a2f2a', rho: 4.3, fine: 1 }],
  // left by heat
  PbO: ['PbO', 'Pb + W - 2 H', -219, { log: 12.9, made: 1, col: '#e8c04a', rho: 9.5 }], NiO: ['NiO', 'Ni + W - 2 H', -239.7, { log: 12.4, made: 1, col: '#4f6b4a', rho: 6.7 }], CoO: ['CoO', 'Co + W - 2 H', -237.9, { log: 13.6, made: 1, col: '#4a4d44', rho: 6.4 }], MnO: ['MnO', 'Mn + W - 2 H', -385.2, { log: 17.9, made: 1, col: '#6f8b63', rho: 5.4 }], SrO: ['SrO', 'Sr + W - 2 H', -592, { log: 42, made: 1, col: WHITE, rho: 4.7 }],
  Fe2O3: ['Fe2O3', '2 Fe3 + 3 W - 6 H', -824.2, { log: 0.5, made: 1, col: '#8e2f1c', rho: 5.2 }], Al2O3: ['Al2O3', '2 Al + 3 W - 6 H', -1675.7, { log: 18.3, made: 1, col: WHITE, rho: 3.95 }], Cr2O3: ['Cr2O3', null, -1139.7, { col: '#3f7a4c', rho: 5.2 }], Mn2O3: ['Mn2O3', null, -959, { col: '#2b2523', rho: 4.5 }], Fe3O4: ['Fe3O4', null, -1118.4, { col: '#2a2a2d', rho: 5.2 }],
  K2MnO4: ['K2MnO4', null, -1180, { col: '#16493a', rho: 2.8 }], K2S2O7: ['K2S2O7', null, -1986, { col: WHITE, rho: 2.3 }], Na2O2: ['Na2O2', null, -510.9, { col: '#f3efcf', rho: 2.8 }], KNO2: ['KNO2', 'K + NO2i', -369.8, { made: 1, sol: [[0, 281], [25, 312], [100, 413]], col: '#f6f3e4', rho: 1.9 }],
});
Object.assign(GAS, { NO: ['NO', 'NO', 1.9e-3, 91.3, -12], NO2: ['NO2', 'NO2', 0.012, 33.2, -20], Br2: ['Br2', 'Br2', 0.76, 30.9, -33.5], NH2Cl: ['NH2Cl', 'NH2Cl', 87, 55, -40] });
/* Gases that only heat makes here: they go through no liquid (HCl dissolves altogether). */
const FUMES = { HCl: ['HCl', -92.3, { H: 1, Cl: 1 }], CO: ['CO', -110.5], I2v: ['I2', 62.4] };
/* What tints the gas over something: [r, g, b], and how much of it in a liter (mol) looks half as deep as it can. */
const GAS_TINTS = { NO2: [176, 72, 24, 4e-3], Br2: [170, 58, 20, 4e-3], Cl2: [178, 200, 60, 0.02], I2v: [120, 40, 160, 1.5e-3] };

(() => {
/* Half reactions: "oxidized + n e = reduced", in acid or neutral water with H, in lye with OH; E° (V).
   o, r: how readily it takes or gives electrons in solution (log₁₀, added up: k in L/(mol·s)); without one it doesn't do that at a speed that could be seen.
   a, b: how fast it attacks a solid as an oxidant, a reductant; m: how readily the solid (of the couple) itself reacts.
   lye: the same half reaction written for lye is made from it. only / not: with which others (by their first substance). f, g: what else its speed as an oxidant (reductant) follows.
   back: 0: only from right to left. at: the H⁺ (mol/L) at which it gives way to what happens in lye. */
const strong = (c) => Math.min(c('H'), c.t('NO3')), brown = (c) => { const q = strong(c) ** 4; return q / (q + 1300); }, bite = (c) => strong(c) ** 3 / 14, METALS = ['Mg_s', 'Al_s', 'Zn_s', 'Fe_s', 'Co_s', 'Ni_s', 'Pb_s', 'Cu_s', 'Ag_s'];
const COUPLES = [
  { eq: 'MnO4 + 8 H + 5 e = Mn + 4 W', E: 1.507, o: 2.5, a: 0.3, f: (c) => Math.min(1, c('H') * 20), at: 1e-3 }, { eq: 'MnO4 + 2 W + 3 e = MnO2 + 4 OH', E: 0.595, o: 1, a: 0.1, at: 1e-3, not: ['Cl', ...METALS] },
  { eq: 'CrO4 + 8 H + 3 e = Cr3 + 4 W', E: 1.478, o: 0.5, a: 0.3, f: (c) => Math.min(1, c('H') * 10) }, { eq: 'S2O8 + 2 e = 2 SO4', E: 2.01, o: -2.5, a: 0.3, not: ['Cl', 'Mn'] },
  { eq: 'H2O2 + 2 H + 2 e = 2 W', E: 1.776, o: -1.5, a: 0.5, lye: 1, not: ['H2O2', 'Cl'] },
  { eq: 'NO3 + 4 H + 3 e = NO + 2 W', E: 0.957, o: -2, a: 0.5, f: (c) => bite(c) * (1 - brown(c)), only: ['Fe2', 'I', 'SO3', ...METALS] }, { eq: 'NO3 + 2 H + 1 e = NO2 + W', E: 0.8, o: -2, a: 0.5, f: (c) => 3 * bite(c) * brown(c), only: ['Fe2', 'I', 'SO3', ...METALS] },
  { eq: 'NO3 + 10 H + 8 e = NH4 + 3 W', E: 0.88, a: 0.5, f: (c) => strong(c) ** 2 / (1 + strong(c) ** 2) / (1 + strong(c) ** 2), only: ['Mg_s', 'Zn_s'] },
  { eq: 'NO2i + 2 H + 1 e = NO + W', E: 1.17, o: 1, f: (c) => Math.min(1, c('H') * 100), only: ['Fe2', 'I'] }, { eq: 'NO3 + 2 H + 2 e = NO2i + W', E: 0.841, r: 0 },
  { eq: 'Cl2 + 2 e = 2 Cl', E: 1.358, o: 3, r: -4, a: 3, b: 0.05, g: (c) => Math.min(1, (c('Cl') / 6) ** 2) }, { eq: 'ClO + 2 H + 2 e = Cl + W', E: 1.713, o: 1.5, a: 0.3, lye: 1, not: ['Cl'] },
  { eq: 'Br2 + 2 e = 2 Br', E: 1.087, o: 3, r: -1, a: 2, b: 0.3 }, { eq: 'I2 + 2 e = 2 I', E: 0.535, o: 2, r: 0.5, a: 1, b: 2, not: ['Cu_s'] }, { eq: 'IO3 + 6 H + 6 e = I + 3 W', E: 1.085, o: 0, f: (c) => Math.min(1, c('H') * 100), only: ['SO3', 'S2O3', 'Fe2', 'H2O2'] },
  { eq: 'Fe3 + 1 e = Fe2', E: 0.771, o: 1, r: 1.5, a: 0.3, b: 2 }, { eq: 'Ag + 1 e = Ag_s', E: 0.799, o: -1, m: 0.3, only: ['Fe2'] },
  { eq: 'O2 + 4 H + 4 e = 2 W', E: 1.229, o: -1.5, a: 2e-3, lye: 1, only: ['SO3', 'Fe_s', 'FeOH2', 'MnOH', 'CoOH'] }, { eq: 'O2 + 2 H + 2 e = H2O2', E: 0.695, r: -0.5, b: 1, lye: 1 },
  { eq: 'SO4 + 2 H + 2 e = SO3 + W', E: -0.11, r: 1.5, b: 2, lye: 1 }, { eq: 'S4O6 + 2 e = 2 S2O3', E: 0.08, r: 1, only: ['Fe3', 'I2', 'IO3'] }, { eq: '2 SO4 + 10 H + 8 e = S2O3 + 5 W', E: 0.29, r: 0.5, lye: 1, only: ['MnO4', 'CrO4', 'Cl2', 'ClO', 'Br2', 'H2O2'] },
  { eq: '2 CO2 + 2 e = Ox', E: -0.653, r: -2.5, b: 0.3, only: ['MnO4', 'CrO4', 'ClO', 'MnO2'] }, { eq: 'MnO2 + 4 H + 2 e = Mn + 2 W', E: 1.224, m: 1, not: ['Glu', 'Fru'] }, { eq: 'MnO2 + 2 W + 2 e = Mn + 4 OH', E: -0.432, r: 0, only: ['MnO4', 'ClO'] },
  { eq: 'HAc + 4 H + 4 e = EtOH + W', E: 0.058, r: -2.5, lye: 1, only: ['MnO4', 'CrO4'] }, { eq: '6 CO2 + 24 H + 24 e = Glu + 6 W', E: -0.014, r: -2.5, only: ['MnO4', 'CrO4'] }, { eq: '6 CO2 + 24 H + 24 e = Fru + 6 W', E: -0.014, r: -2.5, only: ['MnO4', 'CrO4'] }, { eq: '12 CO2 + 48 H + 48 e = Suc + 13 W', E: -0.014, r: -3, only: ['MnO4', 'CrO4'] },
  { eq: '6 CO2 + 18 H + 18 e = H3Cit + 5 W', E: 0, r: -3, only: ['MnO4'] }, { eq: 'Gla + 2 W + 2 e = Glu + 3 OH', E: -1.19, r: -1, b: 0.3, only: ['MnO4', 'CuOH2', 'AgA2', 'ClO'] }, { eq: 'Gla + 2 W + 2 e = Fru + 3 OH', E: -1.19, r: -1, b: 0.3, only: ['MnO4', 'CuOH2', 'AgA2', 'ClO'] },
  { eq: '2 CuOH2 + 2 e = Cu2O + W + 2 OH', E: -0.08, m: 0.03, Ea: 95, only: ['Glu', 'Fru'] }, { eq: 'AgA2 + 1 e = Ag_s + 2 NH3', E: 0.373, o: 0.5, Ea: 60, only: ['Glu', 'Fru'] },
  { eq: 'CrO4 + 4 W + 3 e = CrOH + 5 OH', E: -0.13, m: 0.5, only: ['H2O2', 'ClO', 'MnO4'] }, { eq: 'FeOH3 + 1 e = FeOH2 + OH', E: -0.56, m: 3, back: 0 }, { eq: 'MnO2 + 2 W + 2 e = MnOH + 2 OH', E: -0.05, m: 3, back: 0 }, { eq: 'CoOOH + W + 1 e = CoOH + OH', E: 0.17, m: 1, back: 0 }, { eq: 'CuI + 1 e = Cu_s + I', E: -0.185, m: 0.3, only: ['I2'] },
  ...[['Mg', 2, -2.37, 3], ['Al', 3, -1.66, 0.05], ['Zn', 2, -0.763, 1], ['Fe2', 2, -0.447, 0.6, 'Fe_s'], ['Co', 2, -0.28, 0.1], ['Ni', 2, -0.257, 0.05], ['Pb', 2, -0.126, 0.2], ['Cu', 2, 0.337, 0.5], ['Ag', 1, 0.799, 0.3]].map(([ion, n, E, m, s = ion + '_s']) =>
    ({ eq: `${ion} + ${n} e = ${s}`, E, m, metal: 1, ...(ion === 'Co' ? { a: 0.2 } : {}), g: s === 'Al_s' ? (c) => (strong(c) > 8 ? 0.01 : c('Cl') < 0.05 ? 0.02 : 1) : s === 'Fe_s' ? (c) => (strong(c) > 9 ? 0.003 : 1) : undefined })),
];

/* What heat does to solids: how fast at which temperature (°C). back: the other way too, when there is more of the gas than the balance has. */
const HEATED = [
  ['2 KMnO4 = K2MnO4 + MnO2 + O2_g', 260], ['2 KNO3 = 2 KNO2 + O2_g', 500], ['2 AgNO3 = 2 Ag_s + 2 NO2_g + O2_g', 480], ['2 PbNO = 2 PbO + 4 NO2_g + O2_g', 500], ['4 K2Cr2O7 = 4 K2CrO4 + 2 Cr2O3 + 3 O2_g', 580], ['K2S2O8 = K2S2O7 + 0.5 O2_g', 130], ['4 MnO2 = 2 Mn2O3 + O2_g', 600],
  ['NH4Cl = NH3_g + HCl_g', 340], ['I2_s = I2v_g', 115], ['OxA = CO2_g + CO_g + 3 W_g', 175], ['CaOx = CaCO3 + CO_g + W_g', 450], ['Sug = 12 C_s + 11 W_g', 230], ['CitA = 4.5 C_s + 1.5 CO2_g + 4 W_g', 230], ['CuSO4 = CuO + SO2_g + 0.5 O2_g', 700], ['2 FeSO4a = Fe2O3 + 2 SO2_g + 0.5 O2_g', 600],
  ['2 FeCl3 = Fe2O3 + 6 HCl_g + 9 W_g', 230], ['2 AlCl3 = Al2O3 + 6 HCl_g + 9 W_g', 230], ['ZnCO3 = ZnO + CO2_g', 320], ['PbCO3 = PbO + CO2_g', 340], ['MnCO = MnO + CO2_g', 400], ['2 FeCO3 + 0.5 O2_g = Fe2O3 + 2 CO2_g', 400], ['Ag2CO3 = Ag2O + CO2_g', 230], ['2 Ag2O = 4 Ag_s + O2_g', 330], ['SrCO3 = SrO + CO2_g', 1200], ['NiCO3 = NiO + CO2_g', 350], ['CoCO3 = CoO + CO2_g', 350],
  ['ZnOH2 = ZnO + W_g', 160], ['2 AlOH3 = Al2O3 + 3 W_g', 350], ['2 FeOH3 = Fe2O3 + 3 W_g', 300], ['2 FeOH2 + 0.5 O2_g = Fe2O3 + 2 W_g', 200], ['NiOH = NiO + W_g', 280], ['CoOH = CoO + W_g', 220], ['2 MnOH + 0.5 O2_g = Mn2O3 + 2 W_g', 200], ['2 CrOH = Cr2O3 + 3 W_g', 350], ['PbOH = PbO + W_g', 170],
].map(([eq, at]) => ({ eq, at }));
HEATED.push({ eq: 'CaO + CO2_g = CaCO3', at: 700, back: 178.3, k: 3e-3 });
/* Salts that lose the water of their crystals: [key, its heat of formation without it, its color then, from about so many °C]. */
for (const [k, h, col, at] of [['MgSO4', -1284.9, WHITE, 200], ['ZnSO4', -982.8, WHITE, 180], ['FeSO4', -928.4, '#dcdcc6', 200], ['NiSO4', -872.9, '#e0cf62', 220], ['MnSO4', -1065.3, WHITE, 280], ['CoCl2', -312.5, '#3f7fd0', 130], ['BaCl2', -858.6, WHITE, 130], ['SrCl2', -828.9, WHITE, 130], ['CaSO4', -1434.5, WHITE, 170], ['Na2S2O3', -1123, WHITE, 120]]) {
  const [f, from, , o] = SOLID[k], [base, w] = f.split('·'), n = +(w.match(/^\d+/) || [1])[0];
  SOLID[k + 'a'] = [base, from.replace(/ \+ (\d+ )?W$/, ''), h, o.log ? { log: o.log + 0.4, made: 1, col, rho: o.rho * 1.4 } : { sol: o.sol.map(([T, g]) => [T, g * 1.1]), made: 1, col, rho: o.rho * 1.5 }]; HEATED.push({ eq: `${k} = ${k}a + ${n} W_g`, at });
}
for (const { eq, at, back, k } of HEATED) { const L = eq.split(' = ')[0], main = L.match(/^(?:[\d.]+ )?(\w+)/)[1]; REACT.push({ eq, dry: main, at, k: k || 0.01, Ea: at < 250 ? 90 : at < 450 ? 140 : 190, est: 1, ...(back ? { back } : {}) }); }

/* Burning in air: worked out from the formula. [solid, from so many °C, how fast, bright?] */
{ const OX = { Zn: ['ZnO', 1, 1], Fe: ['Fe3O4', 3, 4], Pb: ['PbO', 1, 1], Ni: ['NiO', 1, 1], Al: ['Al2O3', 2, 3], Na: ['Na2O2', 2, 2], S: ['SO2_g', 1, 2] };
  for (const [k, from, q, light] of [['Zn_s', 700, 0.03], ['Fe_s', 550, 0.004], ['Pb_s', 450, 0.004], ['Ni_s', 650, 0.002], ['Al_s', 900, 0.003], ['Na_s', 130, 0.08, 1], ['S_s', 250, 0.05]]) { const [p, m, o] = OX[SOLID[k][0]]; REACT.push({ eq: `${m} ${k} + ${o / 2} O2_g = ${p}`, burn: k, from, k: q, ...(light ? { light } : {}) }); }
  REACT.push({ eq: '2 NaAc + 4 O2_g = Na2CO3 + 3 CO2_g + 3 W_g', burn: 'NaAc', from: 380, k: 0.01 }); }

REACT.push(
  // chlorine and bleach: acid drives it out of bleach, lye turns it into bleach. (towards a balance, as fast as they are mixed)
  { eq: 'Cl2 + W = Cl + ClO + 2 H', r: (c) => { const q = (c('Cl') * c('ClO') * c('H') ** 2) / 1.18e-11; return (3 * (c('Cl2') - q)) / (1 + q / Math.max(1e-9, Math.min(c('Cl'), c.t('ClO'), c('H') + c('HAc') + c('HSO4') + c('H3PO4') + c('H2PO4') + c('H3Cit')))); }, Ea: 30, both: 1 },
  { eq: 'ClO + NH3 = NH2Cl + OH', r: (c) => 50 * c.t('ClO') * c.t('NH4') * (c('H') < 1e-3 ? 1 : 0), Ea: 20 }, { eq: '2 NH2Cl + ClO = N2 + 3 Cl + W + 2 H', r: (c) => 0.05 * c('NH2Cl') * c.t('ClO'), Ea: 40 },
  { eq: '3 I2 + 6 OH = 5 I + IO3 + 3 W', r: (c) => 10 * c.t('I2') * Math.min(1, c('OH') * 20) * (c('OH') > 1e-4 ? 1 : 0), Ea: 30 }, { eq: 'IO3 + 5 I + 6 H = 3 I2 + 3 W', r: (c) => 1e4 * c('IO3') * c.t('I') * Math.min(1, c('H') * 50) * (c('H') > 1e-5 ? 1 : 0), Ea: 30 },
  // the oxides of nitrogen in water
  { eq: '3 NO2 + W = 2 NO3 + 2 H + NO', r: (c) => (2 * c('NO2')) / (1 + (c('H') * c.t('NO3')) / 4), Ea: 20 }, { eq: '2 NO2 + 2 OH = NO2i + NO3 + W', r: (c) => 20 * c('NO2') * Math.min(1, c('OH') * 50), Ea: 20 }, { eq: '3 HNO2 = H + NO3 + 2 NO + W', r: (c) => 0.01 * c('HNO2'), Ea: 70 },
  // metals in lye and acid, oxides in water, starch in acid
  { eq: 'Zn_s + 2 W + 2 OH = ZnO4 + H2', on: 'Zn_s', r: (c) => 1.5e-8 * c('OH'), Ea: 55 }, { eq: 'Ni_s + 2 H = Ni + H2', on: 'Ni_s', r: (c) => 3e-8 * c('H'), Ea: 55 }, { eq: 'Co_s + 2 H = Co + H2', on: 'Co_s', r: (c) => 6e-8 * c('H'), Ea: 55 },
  { eq: 'Na2O2 + 2 W = 2 Na + 2 OH + H2O2', on: 'Na2O2', r: () => 1e-4, Ea: 0 }, { eq: 'K2S2O7 + W = 2 K + 2 SO4 + 2 H', on: 'K2S2O7', r: () => 1e-5, Ea: 20 }, { eq: 'St + W = Glu', r: (c) => 3e-5 * c('H') * c.t('St'), Ea: 105 },
);

/* The reactions that follow from the half reactions: every oxidant with every reductant that may meet, balanced. Whether one runs, and how close to its
   balance, is decided in the vessel by `drive` (js/chem.js), from the voltage between the two. */
(() => {
  const read = (s) => s.split(' + ').map((t) => { const q = t.trim().split(' '); return q.length > 1 ? [+q[0], q[1]] : [1, q[0]]; }), water = (k) => k === 'H' || k === 'W' || k === 'OH', half = [];
  for (const q of COUPLES) {
    const [L, R] = q.eq.split(' = ').map(read), n = L.find(([, k]) => k === 'e')[0], h = {}; for (const [list, s] of [[L, -1], [R, 1]]) for (const [m, k] of list) if (k !== 'e') h[k] = (h[k] || 0) + s * m;
    const one = { ...q, n, h, ox: L[0][1], red: R[0][1], no: L[0][0], nr: R[0][0], med: h.H ? 'a' : h.OH ? 'b' : '' }; if (one.red === 'W' || one.red === 'OH') one.red = 'W'; half.push(one);
    if (q.lye) { const k = -h.H, g = { ...h, OH: k, W: (h.W || 0) - k }; delete g.H; if (!g.W) delete g.W; half.push({ ...one, h: g, E: q.E - (0.8277 * k) / n, med: 'b' }); }
  }
  // (what REACT already has: by what goes in, and whether it is written for acid or for lye)
  const had = new Set(); for (const r of REACT) { if (r.dry || r.burn) continue; const L = r.eq.split(' = ')[0], K = read(L).map(([, k]) => k), key = K.filter((k) => !water(k)).sort().join('+'); if (K.includes('H')) had.add(key + 'a'); else if (K.includes('OH')) had.add(key + 'b'); else { had.add(key + 'a'); had.add(key + 'b'); had.add(key); } }
  const gcd = (a, b) => (b ? gcd(b, a % b) : a), solid = (k) => !!SOLID[k];
  for (const A of half) for (const B of half) {
    if (A.eq === B.eq || (A.med && B.med && A.med !== B.med) || A.ox === B.red || A.red === B.ox && A.red !== 'W') continue;
    if ((A.only && !A.only.includes(B.red)) || (B.only && !B.only.includes(A.ox)) || A.not?.includes(B.red) || B.not?.includes(A.ox)) continue;
    const sa = solid(A.ox), sb = solid(B.red), med = A.med || B.med; if ((sa && sb) || (sa && A.back === 0) || A.E - B.E < -0.6) continue; if (B.metal && med === 'b' && A.ox !== 'O2') continue;
    const speed = sb ? 2e-6 * (A.a || 0) * (B.m || 0) : sa ? 2e-6 * (A.m || 0) * (B.b || 0) : A.o !== undefined && B.r !== undefined ? 10 ** (A.o + B.r) : 0; if (!(speed > 0)) continue;
    const key = [A.ox, B.red].sort().join('+'); if (had.has(key + med) || (!med && (had.has(key + 'a') || had.has(key + 'b')))) continue;
    const g = gcd(A.n, B.n), x = B.n / g, y = A.n / g, net = {}; for (const k in A.h) net[k] = (net[k] || 0) + x * A.h[k]; for (const k in B.h) net[k] = (net[k] || 0) - y * B.h[k];
    let d = 0; for (const k in net) if (net[k]) d = gcd(Math.abs(net[k]), d); const L = [], R = []; for (const k in net) { const n = net[k] / d; if (n < 0) L.push([-n, k]); else if (n > 0) R.push([n, k]); }
    if (!L.length || !R.length) continue; const order = (a) => (a[1] === A.ox ? 0 : a[1] === B.red ? 1 : water(a[1]) ? 3 : 2), text = (Q) => Q.sort((a, b) => order(a) - order(b)).map(([n, k]) => `${n} ${k}`).join(' + ');
    const per = (x * A.no) / d, at = Math.max(A.at || 0, B.at || 0) || 1e-7, takes = L.some((q) => q[1] === 'H'), dis = sb ? A.ox : B.red, amount = (k) => (c) => (COMP[k] ? c.t(k) : c(k)), one = amount(A.ox), two = amount(B.red), only = amount(dis);
    const f = A.f, gg = B.g, gate = med === 'a' ? (c) => c('H') / (c('H') + at) : med === 'b' ? (c) => at / (c('H') + at) : () => 1;
    REACT.push({ eq: `${text(L)} = ${text(R)}`, ...(sa || sb ? { on: sa ? A.ox : B.red } : {}), Ea: A.Ea || B.Ea || (sa || sb ? 40 : 50), volt: { A, B, n: (x * A.n) / d }, est: 1,
      r: (c) => { const v = sa || sb ? speed * only(c) : speed * one(c) * two(c); return (v * gate(c) * (f ? f(c) : takes ? Math.min(1, c('H') * 20) : 1) * (gg ? gg(c) : 1)) / per; } });
  }
})();
})();
