// AI-generated with Claude Code, 2026-11-30, reviewed by Hyun Park
// The icon set, drawn once from shared parts. `npm run icons` writes app/src/iconPaths.ts from this file.
// Grammar: an 18 grid (1 unit = 1 px at 18 px), 1 px stroke, butt caps, mitre joins, one rectangle corner (outer radius 1).
// Pixel convention: a part takes pixel cells; a 1 px line in cell row r is drawn at y = r + .5.
const P = {}; // primitive usage log: icon -> [primitive names]
let cur = null; const use = (n) => (P[cur] ??= []).push(n);
const f = (n) => +n.toFixed(2);
// ---- primitives ----
/** rectangle by outer pixel cells [c0,c1) x [r0,r1); every rectangle in the set has the same corner: outer radius 1 */
export const RECT = (c0, r0, c1, r1) => { use(`rect ${c1 - c0}x${r1 - r0}`); const x0 = c0 + .5, y0 = r0 + .5, x1 = c1 - .5, y1 = r1 - .5, r = .5;
  return `M${x0 + r} ${y0}H${x1 - r}A${r} ${r} 0 0 1 ${x1} ${y0 + r}V${y1 - r}A${r} ${r} 0 0 1 ${x1 - r} ${y1}H${x0 + r}A${r} ${r} 0 0 1 ${x0} ${y1 - r}V${y0 + r}A${r} ${r} 0 0 1 ${x0 + r} ${y0}Z`; };
/** the sheet = a board: a rectangle whose header line sits 3 px below its top edge */
export const SHEET = (c0, r0, c1, r1) => { use("sheet"); return RECT(c0, r0, c1, r1) + `M${c0 + 1} ${r0 + 3.5}H${c1 - 1}`; };
export const H = (c0, c1, r) => `M${c0} ${r + .5}H${c1}`;
export const V = (c, r0, r1) => `M${c + .5} ${r0}V${r1}`;
/** view brackets: four corners of the 2..16 box, arms 4 px */
export const BRACKETS = () => { use("brackets"); return `M2.5 6V2.5H6M12 2.5H15.5V6M15.5 12V15.5H12M6 15.5H2.5V12`; };
/** arrowhead: two 3 px arms at 45 degrees; dir = the way it points */
export const HEAD = (x, y, dir) => { use("head"); const a = 3, m = { l: [a, -a, a, a], r: [-a, -a, -a, a], u: [-a, a, a, a], d: [-a, -a, a, -a] }[dir]; return `M${f(x + m[0])} ${f(y + m[1])}L${x} ${y}L${f(x + m[2])} ${f(y + m[3])}`; };
/** folded corner, 3 px, at the top-right or bottom-right of a paper outline */
export const FOLD = 3;
export const DOT = (c, r, s = 2) => { use("dot"); return { fill: `M${c} ${r}h${s}v${s}h-${s}z` }; };
// ---- icons ----
const I = {}; const def = (k, fn) => { cur = k; I[k] = fn(); cur = null; };
const p = (...parts) => { let d = "", fill = "", dash = ""; for (const x of parts) if (typeof x === "string") d += x; else if (x.dash) dash += x.dash; else fill += x.fill; return dash ? { d, fill, dash } : { d, fill }; };

/** behind: the other sheet's visible outline as whole pixel cells, 2 on / 1 off along the outline (crisp at 1x) */
export const BEHIND = (cells) => { use("behind-cells"); let out = ""; cells.forEach(([x, y], i) => { if (i % 3 !== 2) out += `M${x} ${y}h1v1h-1z`; }); return { dash: out }; };
const run = (x0, y0, x1, y1) => { const c = []; const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0); let x = x0, y = y0; for (;;) { c.push([x, y]); if (x === x1 && y === y1) break; x += dx; y += dy; } return c; };

// boards and views
def("board", () => p(SHEET(2, 4, 16, 14)));
def("compare", () => p(SHEET(2, 4, 8, 14), SHEET(10, 4, 16, 14)));
def("fit", () => p(BRACKETS()));
def("focus", () => p(BRACKETS(), RECT(5, 6, 13, 12)));
def("panel", () => p(RECT(2, 3, 16, 15), V(6, 3.5, 14.5)));
/** the right-hand panel: the same window with its divider on the right (the properties panel toggle) */
def("panelRight", () => p(RECT(2, 3, 16, 15), V(11, 3.5, 14.5)));
/** the canvas view: four boards in a grid (the view toggle's Canvas; Prototype is "focus", one board in view brackets) */
def("canvas", () => p(RECT(2, 2, 8, 8), RECT(10, 2, 16, 8), RECT(2, 10, 8, 16), RECT(10, 10, 16, 16)));
// stacks: copy = two equal squares; front/back = the moved square is the filled one
def("copy", () => (use("stack"), p(RECT(2, 2, 10, 10), RECT(8, 8, 16, 16))));
def("front", () => (use("stack"), p(BEHIND([...run(5, 10, 2, 10), ...run(2, 9, 2, 2), ...run(3, 2, 10, 2), ...run(10, 3, 10, 5)]), RECT(7, 7, 16, 16))));
def("back", () => (use("stack"), p(RECT(2, 2, 11, 11), BEHIND([...run(12, 7, 15, 7), ...run(15, 8, 15, 15), ...run(14, 15, 7, 15), ...run(7, 14, 7, 12)]))));
// paper
def("sticky", () => (use("fold"), p(`M3.5 3.5H14.5V${14.5 - FOLD}L${14.5 - FOLD} 14.5H3.5Z`, `M${14.5 - FOLD} 14.5V${14.5 - FOLD}H14.5`)));
def("file", () => (use("fold"), p(`M4.5 2.5H${13.5 - FOLD}L13.5 ${2.5 + FOLD}V15.5H4.5Z`, `M${13.5 - FOLD} 2.5V${2.5 + FOLD}H13.5`)));
def("pdf", () => (use("fold"), p(`M4.5 2.5H${13.5 - FOLD}L13.5 ${2.5 + FOLD}V15.5H4.5Z`, `M${13.5 - FOLD} 2.5V${2.5 + FOLD}H13.5`, H(7, 11, 9), H(7, 10, 12))));
def("folder", () => p(`M2.5 14.5V3.5H7.5V5.5H15.5V14.5Z`));
// drawing tools = the mark they draw
def("select", () => p(`M4.5 3V14L7.6 11.2L9.8 15L11.4 14.1L9.3 10.4H13Z`));
def("hand", () => p(`M6.5 10V4.5a1 1 0 0 1 2 0V9V3a1 1 0 0 1 2 0V9V4a1 1 0 0 1 2 0V9.5V6a1 1 0 0 1 2 0V11a4.5 4.5 0 0 1-4.5 4.5H9.5a4 4 0 0 1-3-1.4L3.5 10.5L5 9.5L6.5 11`));
def("title", () => p(H(3, 14, 3), V(8, 3.5, 15)));
// text style (the text popover): letterforms drawn on the grid, the weight told by the letter, not by a heavier stroke
/** bold: B, a stem with two bowls, the lower one wider */
def("bold", () => p(`M5.5 3.5H9.5a2.5 2.5 0 0 1 0 5H5.5Z`, `M5.5 8.5H10.5a3 3 0 0 1 0 6H5.5Z`));
/** italic: I with its serifs, the stem slanted */
def("italic", () => p(H(8, 14, 3), H(4, 10, 14), `M11.5 3.5L6.5 14.5`));
/** text alignment: three lines of text, unequal, flush left / centred / flush right (object alignment keeps alignLeft…, a rule with
 *  stubs) */
def("textLeft", () => p(H(3, 15, 5), H(3, 11, 9), H(3, 13, 13)));
def("textCenter", () => p(H(3, 15, 5), H(5, 13, 9), H(4, 14, 13)));
def("textRight", () => p(H(3, 15, 5), H(7, 15, 9), H(5, 15, 13)));
/** underline: U over a rule */
def("underline", () => p(`M5.5 2.5V8a3.5 3.5 0 0 0 7 0V2.5`, H(3, 15, 15)));
def("rect", () => p(RECT(2, 5, 16, 13)));
def("oval", () => p(`M9 4.5c3.6 0 6.5 2 6.5 4.5S12.6 13.5 9 13.5 2.5 11.5 2.5 9 5.4 4.5 9 4.5Z`));
def("line", () => p(`M3.5 14.5L14.5 3.5`));
def("arrow", () => (use("head"), p(`M3.5 14.5L14.5 3.5`, `M9.5 3.5H14.5V8.5`)));
def("pen", () => p(`M2.5 12.5C4.5 6.5 5.8 5 7 5c2 0 .5 7 3 7c1.6 0 2.8-2.2 5-6.5`));
def("image", () => p(RECT(2, 3, 16, 15), `M2.5 13.5L6.5 9.5L10 13L12 11L15.5 14.5`));
// who
def("person", () => p(`M9 8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z`, `M3.5 15.5c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5`));
def("ai", () => (use("head"), p(`M3.5 4.5L8 9L3.5 13.5`, H(9, 15, 13))));
def("comment", () => p(`M2.5 3.5H15.5V12.5H7.5L4.5 15.5V12.5H2.5Z`));
// arrows = movement
def("undo", () => p(HEAD(3.5, 6.5, "l"), `M3.5 6.5H11a3.5 3.5 0 0 1 0 7H7.5`));
def("redo", () => p(HEAD(14.5, 6.5, "r"), `M14.5 6.5H7a3.5 3.5 0 0 0 0 7h3.5`));
def("share", () => p(V(8, 3, 12), HEAD(8.5, 2.5, "u"), `M3.5 9.5V15.5H13.5V9.5`));
/** export (download): Share's tray with the arrow coming in */
def("download", () => p(V(8, 2.5, 11.5), HEAD(8.5, 11.5, "d"), `M3.5 9.5V15.5H13.5V9.5`));
/** open in full window: two corner arrows pulling apart */
def("expand", () => (use("head"), p(`M10.5 2.5H15.5V7.5`, `M15.5 2.5L10.5 7.5`, `M7.5 15.5H2.5V10.5`, `M2.5 15.5L7.5 10.5`)));
/** adjustable values (tweaks): two sliders, each a track with its knob */
def("sliders", () => p(H(2, 10, 5), H(13, 16, 5), RECT(10, 3, 13, 8), H(2, 5, 12), H(8, 16, 12), RECT(5, 10, 8, 15)));
def("restore", () => p(`M10.5 4.5A5 5 0 1 1 5.5 9.5V7.5`, HEAD(5.5, 7.5, "u")));
def("parent", () => p(`M13.5 14.5H7.5V3`, HEAD(7.5, 2.5, "u")));
def("link", () => p(`M7.5 11.5H5.5a3 3 0 0 1 0-6h2M10.5 5.5h2a3 3 0 0 1 0 6h-2`, H(6, 12, 8)));
def("chevronDown", () => p(`M5.5 7L9 10.5L12.5 7`));
def("chevronRight", () => p(`M7 5.5L10.5 9L7 12.5`));
def("chevronLeft", () => p(`M11 5.5L7.5 9L11 12.5`));
/** locked: a padlock, the shackle over the body */
def("lock", () => p(RECT(4, 8, 14, 16), `M6.5 8V5.5a2.5 2.5 0 0 1 5 0V8`));
// element properties
def("edit", () => p(`M3.5 14.5V11.5L11.5 3.5L14.5 6.5L6.5 14.5Z`, `M9.5 5.5L12.5 8.5`));
def("radius", () => p(`M3.5 15V9.5a6 6 0 0 1 6-6H15`));
def("spacing", () => p(V(2, 3, 15), V(15, 3, 15), H(5, 13, 8)));
def("alignLeft", () => p(V(2, 2, 16), H(5, 15, 5), H(5, 11, 11)));
def("alignHcenter", () => p(V(8, 2, 16), H(3, 15, 5), H(5, 13, 11)));
def("alignRight", () => p(V(15, 2, 16), H(3, 13, 5), H(7, 13, 11)));
def("alignTop", () => p(H(2, 16, 2), V(5, 5, 15), V(11, 5, 11)));
def("alignVcenter", () => p(H(2, 16, 8), V(5, 3, 15), V(11, 5, 13)));
def("alignBottom", () => p(H(2, 16, 15), V(5, 3, 13), V(11, 7, 13)));
// universal marks
def("search", () => p(`M8 13.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11Z`, `M12 12L15.5 15.5`));
def("plus", () => p(H(3, 15, 8), V(8, 3, 15)));
def("minus", () => p(H(3, 15, 8)));
def("close", () => p(`M4.5 4.5L13.5 13.5M13.5 4.5L4.5 13.5`));
def("check", () => p(`M3.5 9.5L7 13L14.5 5.5`));
def("warn", () => p(`M9 3.5L15 14.5H3Z`, V(8, 7, 11), DOT(8, 12, 1)));
def("info", () => p(`M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z`, V(8, 8, 13), DOT(8, 5, 1.5)));
def("more", () => (use("dot"), p({ fill: `M4 10a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM9 10a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM14 10a1 1 0 1 0 0-2 1 1 0 0 0 0 2z` })));
def("trash", () => p(H(2, 16, 4), `M6.5 4V2.5H11.5V4`, `M4.5 5V14.5A1 1 0 0 0 5.5 15.5H12.5A1 1 0 0 0 13.5 14.5V5`));
def("play", () => p(`M5.5 3.5V14.5L14.5 9Z`));
def("stop", () => p(RECT(4, 4, 14, 14)));
def("clock", () => p(`M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z`, `M8.5 5V9.5H12`));
def("eye", () => p(`M2.5 9c1.9-3.2 4-4.5 6.5-4.5s4.6 1.3 6.5 4.5c-1.9 3.2-4 4.5-6.5 4.5S4.4 12.2 2.5 9Z`, `M9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z`));
/** the cloud copy (Easel Cloud): three bumps over a flat base, the middle one the largest */
def("cloud", () => p(`M6 13.5A3 3 0 0 1 5.53 7.54A4 4 0 0 1 13.47 7.54A3 3 0 0 1 13 13.5Z`));
export const ICONS = I; export const PARTS = P;
