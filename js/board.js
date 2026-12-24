'use strict';
// Board sizes: an infinite board, or a sheet of a fixed paper size (either orientation), optionally
// with drawing allowed off the page. On paper one grid unit is 0.1 inch
// (2.54 mm), as in Circuit Lab, so a sheet exports at its true paper size. (In the mechanics it is 10 cm.)

const GRID_MM = 2.54;
const PAPER_UNITS = { mm: 1 / GRID_MM, in: 10, px: 10 / 96 };

/** Paper sizes, portrait (short side first), the same list as Whiteboard's "New sheet". */
const PAPER = [
  ['A sizes (ISO)', 'mm', [['A0', 841, 1189], ['A1', 594, 841], ['A2', 420, 594], ['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210], ['A6', 105, 148]]],
  ['B sizes (ISO)', 'mm', [['B0', 1000, 1414], ['B1', 707, 1000], ['B2', 500, 707], ['B3', 353, 500], ['B4', 250, 353], ['B5', 176, 250], ['B6', 125, 176]]],
  ['North American', 'in', [['Letter', 8.5, 11], ['Legal', 8.5, 14], ['Tabloid', 11, 17], ['Executive', 7.25, 10.5], ['Half Letter', 5.5, 8.5], ['Index card', 3, 5]]],
  ['Screens and slides', 'px', [['Slide 16:9', 1080, 1920], ['Slide 4:3', 768, 1024], ['Square', 1080, 1080]]],
];

const INFINITE = Object.freeze({ kind: 'infinite' });

/** A sheet board in grid units, centred on the origin (whole grid units, so terminals line up with its edge). */
function makeSheet(name, orient = 'landscape', offPage = false) {
  for (const [, unit, sizes] of PAPER) {
    for (const [n, a, b] of sizes) {
      if (n !== name) continue;
      const land = orient === 'landscape';
      const wv = land ? b : a, hv = land ? a : b;
      const w = Math.max(10, Math.round(wv * PAPER_UNITS[unit])), h = Math.max(10, Math.round(hv * PAPER_UNITS[unit]));
      return { kind: 'sheet', name, orient: land ? 'landscape' : 'portrait', w, h, x: -Math.round(w / 2), y: -Math.round(h / 2), offPage: !!offPage, unit, pw: wv, ph: hv };
    }
  }
  return { ...INFINITE };
}

/** A sheet of any size in mm (a traced PDF's page). */
function customSheet(wmm, hmm, offPage = false) {
  wmm = clamp(+wmm || 210, 20, 2000); hmm = clamp(+hmm || 297, 20, 2000);
  const w = Math.max(10, Math.round(wmm / GRID_MM)), h = Math.max(10, Math.round(hmm / GRID_MM));
  return { kind: 'sheet', name: 'Custom', orient: w >= h ? 'landscape' : 'portrait', w, h, x: -Math.round(w / 2), y: -Math.round(h / 2), offPage: !!offPage, unit: 'mm', pw: Math.round(wmm), ph: Math.round(hmm) };
}

/** Whatever a file or link says the board is -> a valid board. */
function normalizeBoard(b) {
  if (!b || b.kind !== 'sheet') return { ...INFINITE };
  if (b.name === 'Custom') return customSheet(b.pw, b.ph, b.offPage);
  const s = makeSheet(b.name, b.orient, b.offPage);
  return s.kind === 'sheet' ? s : { ...INFINITE };
}

const isSheet = (b) => b && b.kind === 'sheet';
/** The page rectangle (grid units) or null on an infinite board. */
const pageOf = (b) => (isSheet(b) ? { x: b.x, y: b.y, w: b.w, h: b.h } : null);
/** Whether parts must stay on the page. */
const confined = (b) => isSheet(b) && !b.offPage;

function boardLabel(b) {
  if (!isSheet(b)) return 'Infinite board';
  const dims = `${b.pw} × ${b.ph} ${b.unit}`;
  return b.name === 'Custom' ? `Sheet · ${dims}` : `${b.name} ${b.orient} · ${dims}`;
}

/**
 * Clamp a move (dx, dy) of something whose bounds are box [x1, y1, x2, y2] so it stays on the page.
 * Returns the adjusted [dx, dy] (whole grid units).
 */
function clampMove(board, box, dx, dy) {
  if (!confined(board) || !box) return [dx, dy];
  const p = pageOf(board);
  const minDx = Math.ceil(p.x - box[0]), maxDx = Math.floor(p.x + p.w - box[2]);
  const minDy = Math.ceil(p.y - box[1]), maxDy = Math.floor(p.y + p.h - box[3]);
  if (minDx <= maxDx) dx = clamp(dx, minDx, maxDx);
  if (minDy <= maxDy) dy = clamp(dy, minDy, maxDy);
  return [dx, dy];
}
function clampPoint(board, x, y) {
  if (!confined(board)) return [x, y];
  const p = pageOf(board);
  return [clamp(x, p.x, p.x + p.w), clamp(y, p.y, p.y + p.h)];
}
