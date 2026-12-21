# Terminal

<!-- visual:start -->
<p align="center">
  <img src="assets/readme/card.svg" alt="Terminal: A portable, single-file terminal with tabs and split panes - same promise as All4ONE and MyChrome: download one file, run it, delete it to uninstall. No installer, no registry, no admin rights." width="100%">
</p>
<!-- visual:end -->

**A portable, single-file terminal with tabs and split panes — same promise as All4ONE and
MyChrome: download one file, run it, delete it to uninstall. No installer, no registry, no admin
rights.**

## What is in this repository today

**The workspace model and the keymap, and not yet the terminal.** That is deliberate and it is the
first thing on this page because a repository called `Terminal` with no terminal in it has to say
so.

| Part | State |
|---|---|
| **Pane tree** — split, close with collapse, resize, focus in four directions, save and restore a layout | **built**, 48 assertions |
| **Keymap** — `Ctrl+Shift+P` grammar, normalisation, duplicate refusal, event resolution | **built** |
| **The binary** — a PTY, a renderer, a Windows ConPTY path, one file, no installer | **not built** — Rust, and no Rust toolchain was available where this was written |

The reason the model came first is not preference: the pane tree and the keymap are where a
multiplexer's bugs live — a share that stops summing to 1, a closed pane that leaves a hole, focus
on a pane that no longer exists, two actions on one chord — and every one of those is testable
without a compiler. The Rust port is then a transcription, not a redesign.

## The model, in five invariants

```
1. every leaf has a non-zero share; the shares of siblings always sum to 1
2. a split always has exactly two children
3. closing the last leaf of a split collapses the split into its survivor
4. focus is always on a leaf that exists
5. a serialised layout restores to the same tree, focus and shares
```

Each has a test in `test-node.js` that fails if it changes. The third one caught a real bug while
this was being written: closing a deep pane used to write the *closed pane's* share into the root,
shrinking the survivor to half and leaving the root summing to 0.9.

## Use it

```js
var W = require("./workspace.js");
var root = W.leaf("shell");
root = W.splitPane(root, root.id, "row").root;          // two panes side by side
root = W.splitPane(root, W.leaves(root)[0].id, "column").root;
W.resize(root, W.leaves(root)[0].id, 0.1);
W.focusDirection(root, W.leaves(root)[0].id, "down");
var saved = W.serialise(root, W.leaves(root)[1].id);    // JSON, restorable

var km = W.keymap({ "Ctrl+Shift+P": "palette", "Alt+1": "pane-1" });
km.resolve({ ctrlKey: true, shiftKey: true, key: "P" }); // "palette"
```

## Verified

```
node test-node.js
48 passed, 0 failed
```

## What the binary still has to do

See [`docs/SPEC.md`](docs/SPEC.md): the PTY, the renderer, the single-file packaging, the ConPTY
path on Windows, and the four things it must refuse.

## Licence

PolyForm Noncommercial 1.0.0. See `LICENSE`.