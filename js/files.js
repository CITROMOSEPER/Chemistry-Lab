'use strict';
// The scene file format (.chemlb: readable JSON), in the shape the gallery and cloud sync expect
// (WB.parse / WB.serialize, as in Whiteboard), and the built-in stickers.
//
//   { "v": 1, "app": "chemistrylab", "title": "…", "board": {…}, "components": […], "pictures": […],
//     "settings": { "rate", "room", "table" }, "scope": {…}, "images": { key: dataURL } }
//
// A component: { "id", "type", "x", "y", "q": [[dx, dy], …], "rot", "props": {…}, "name" } — js/parts.js.

(function () {
  const WB = (window.WB = window.WB || {});
  WB.FORMAT = 1;
  WB.EXT = '.chemlb';

  WB.parse = function (text) {
    let d;
    try { d = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new Error('That file isn’t a scene this app can read'); }
    if (!d || (d.app && d.app !== 'chemistrylab') || !Array.isArray(d.components)) throw new Error('That file isn’t a scene this app can read');
    if (d.v > WB.FORMAT) throw new Error('eNewer');
    if (typeof d.title !== 'string' || !d.title.trim()) d.title = 'Untitled';
    if (!Array.isArray(d.pictures)) d.pictures = [];
    return d;
  };
  WB.serialize = (d) => JSON.stringify({ ...d, v: WB.FORMAT, app: 'chemistrylab' }, null, 1);

  /* Built-in stickers: set-ups to put on any board, under their headings (js/examples.js makes them). */
  const item = (key, title, parts) => ({ key, label: title, make: () => WB.serialize({ title, components: parts() }) });
  WB.builtins = {
    inkFor: () => '',
    tree: () => [
      { key: 'bBench', items: [item('titration', 'Titration', MADE.titration), item('heating', 'Heating', MADE.heating), item('filter', 'Filtering', MADE.filter)] },
      { key: 'bGas', items: [item('gas', 'Collecting gas', MADE.gas), item('distill', 'Distillation', MADE.distill)] },
      { key: 'bCurrent', items: [item('daniell', 'Daniell cell', MADE.daniell), item('electrolysis', 'Electrolysis', MADE.electrolysis)] },
    ],
  };
})();
