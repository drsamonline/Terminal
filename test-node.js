/* test-node.js — the workspace model: the pane tree and the keymap.
 *
 *   node test-node.js
 *
 * The five invariants in workspace.js each have a case here, because a multiplexer's bugs are
 * always one of them: a share that stops summing to 1, a split with three children, a closed pane
 * that leaves an empty hole, focus on a pane that no longer exists, a layout that does not restore.
 */
"use strict";

const W = require("./workspace.js");

let pass = 0;
const failures = [];
const ok = (c, n, d) => { if (c) { pass++; return; } failures.push(n); console.log("  FAIL  " + n + (d ? "  — " + d : "")); };
const eq = (a, b, n) => ok(JSON.stringify(a) === JSON.stringify(b), n + " (got " + JSON.stringify(a) + ")");
const throws = (fn, re, n) => {
  try { fn(); ok(false, n + " — did not throw"); }
  catch (e) { ok(re.test(e.message), n + " — wrong message: " + e.message); }
};
const sum = (a) => a.reduce((x, y) => x + y, 0);

/* ---------------------------------------------------------------------- splits */

let root = W.leaf("shell");
eq(root.type, "leaf", "a new workspace is one pane");

let r = W.splitPane(root, root.id, "row");
root = r.root;
eq(root.type, "split", "splitting the only pane makes the root a split");
eq(root.children.length, 2, "a split has exactly two children");
eq(sum(root.shares), 1, "the shares sum to 1");
eq(W.leaves(root).length, 2, "there are two panes");
eq(r.created.type, "leaf", "splitPane says what it created");

/* splitting a nested pane must not change the outer shares */
const first = W.leaves(root)[0];
const outerShares = root.shares.slice();
r = W.splitPane(root, first.id, "column", { share: 0.3 });
root = r.root;
eq(root.shares, outerShares, "splitting a nested pane leaves the outer shares alone");
eq(sum(W.leaves(root).length ? root.shares : []), 1, "…and they still sum to 1");
eq(W.leaves(root).length, 3, "three panes now");
const inner = W.find(root, r.created.id);
ok(!!inner, "the new pane is in the tree");
const innerParent = W.parentOf(root, r.created.id).parent;
eq(sum(innerParent.shares), 1, "the inner split's shares sum to 1 too");

/* ---------------------------------------------------------------- the refusals */

throws(() => W.splitPane(root, "nope", "row"), /no pane/, "splitting a pane that does not exist is refused");
const onePane = W.leaf();
throws(() => W.closePane(onePane, onePane.id), /last pane/, "closing the last pane is refused");
throws(() => W.splitPane(root, root.id, "row"), /is a split, not a pane/, "splitting a split is refused");

/* ----------------------------------------------------------------------- close */

let tree = W.split("row", W.leaf("a"), W.leaf("b"));
const bId = tree.children[1].id;
const closed = W.closePane(tree, bId);
eq(closed.root.type, "leaf", "closing one of two panes collapses the split");
eq(closed.root.title, "a", "…leaving the survivor");

/* closing deep keeps the closed pane's parent share */
let deep = W.split("row", W.leaf("left"), W.split("column", W.leaf("top"), W.leaf("bottom")), 0.4);
const bottomId = W.leaves(deep)[2].id;
const shareBefore = deep.shares[1];
const after = W.closePane(deep, bottomId);
eq(after.root.shares[1], shareBefore, "the survivor keeps the parent split's share in the root");
eq(W.leaves(after.root).length, 2, "one pane fewer");
eq(sum(after.root.shares), 1, "the root still sums to 1");

/* ---------------------------------------------------------------------- resize */

let pair = W.split("row", W.leaf("a"), W.leaf("b"));
const aId = pair.children[0].id;
W.resize(pair, aId, 0.2);
eq(pair.shares.map((v) => Number(v.toFixed(6))), [0.7, 0.3], "a resize moves both shares");
W.resize(pair, aId, 5);
eq(pair.shares[0], 0.95, "a resize clamps at 0.95");
eq(sum(pair.shares), 1, "…and the pair still sums to 1");
W.resize(pair, aId, -5);
eq(pair.shares[0], 0.05, "and at 0.05 the other way");

/* ----------------------------------------------------------------------- focus */

eq(W.focusNext(pair, aId, 1), pair.children[1].id, "focus moves to the next pane");
eq(W.focusNext(pair, pair.children[1].id, 1), aId, "…and wraps");

let grid = W.split("column",
  W.split("row", W.leaf("tl"), W.leaf("tr")),
  W.split("row", W.leaf("bl"), W.leaf("br")));
const ids = W.leaves(grid).map((l) => l.id);
eq(W.focusDirection(grid, ids[0], "right"), ids[1], "right from the top-left pane");
eq(W.focusDirection(grid, ids[0], "down"), ids[2], "down from the top-left pane");
eq(W.focusDirection(grid, ids[1], "down"), ids[3], "down from the top-right pane");
eq(W.focusDirection(grid, ids[3], "up"), ids[1], "up from the bottom-right pane");
eq(W.focusDirection(grid, ids[0], "left"), null, "left from the leftmost pane goes nowhere");

/* ------------------------------------------------------------------ serialise */

const saved = W.serialise(grid, ids[2]);
const restored = W.restore(saved);
eq(restored.root, grid, "a layout restores to the same tree");
eq(restored.focused, ids[2], "…with the same focus");
eq(W.restore(W.serialise(grid, "gone")).focused, ids[0], "a focus that no longer exists falls back to the first pane");
throws(() => W.restore('{"version":2,"tree":{}}'), /not a layout/, "a version this build cannot read is refused");
throws(() => W.restore('{"version":1,"tree":{"type":"split","children":[],"shares":[]}}'), /no panes/, "an empty layout is refused");

/* ----------------------------------------------------------------------- keys */

eq(W.parseChord("Ctrl+Shift+P"), { mods: { ctrl: true, shift: true }, key: "p" }, "a chord is parsed, key lowercased");
eq(W.chordKey(W.parseChord("shift+ctrl+p")), "ctrl+shift+p", "the chord key is order-independent");
eq(W.chordKey(W.parseChord("Ctrl+Enter")), "ctrl+Enter", "a named key keeps its case");
throws(() => W.parseChord("Hyper+P"), /unknown modifier/, "an unknown modifier is refused");
throws(() => W.parseChord(""), /empty/, "an empty chord is refused");

const km = W.keymap({ "Ctrl+Shift+P": "command-palette", "Ctrl+Enter": "run", "Alt+1": "pane-1" });
eq(km.resolve({ ctrlKey: true, shiftKey: true, key: "P" }), "command-palette", "the resolver matches regardless of the event's key case");
eq(km.resolve({ ctrlKey: true, key: "Enter" }), "run", "a named key resolves");
eq(km.resolve({ ctrlKey: true, key: "x" }), null, "an unbound chord resolves to null, not a guess");
eq(km.chords().length, 3, "every chord is listed for a help pane");
throws(() => W.keymap({ "Ctrl+P": "a", "ctrl+p": "b" }), /two actions on one chord/, "two actions on one chord is refused at build time");

/* ------------------------------------------------------------------- geometry */

const rect = W.rects(pair);
eq(Object.keys(rect).length, 2, "every pane has a rectangle");
eq(rect[aId].x, 0, "the left pane starts at 0");
ok(Math.abs(rect[pair.children[1].id].x - 0.05) < 1e-9, "the right pane starts after the left one", JSON.stringify(rect));

console.log("\n  " + pass + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);
