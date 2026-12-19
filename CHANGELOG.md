# Changelog

## 0.1.0 — 2026-12-19

**The workspace model and the keymap, with the binary still to come.**

- `workspace.js` — the pane tree (split, close with collapse, resize, focus by position and by
  direction), layout serialisation and restore, and the keymap (`Ctrl+Shift+P` grammar,
  order-independent normalisation, duplicate refusal at build time, event resolution).
- 48 assertions in `test-node.js`, including the five invariants the model holds.
- `docs/SPEC.md` — what the Rust binary must do, and the four things it must refuse.
- **Not in this version:** the terminal itself. Rust, and no Rust toolchain where this was written.
  Recorded here rather than implied by the repository's name.
