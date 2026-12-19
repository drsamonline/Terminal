# The binary — what it must do, and what it must refuse

**Status: not built.** `workspace.js` holds the model; this page holds the contract the Rust
binary will satisfy, so the port is a transcription rather than a redesign.

## Shape

One executable. No installer, no registry writes, no admin rights, no telemetry. Delete the file to
uninstall. The same promise `All4ONE` and `MyChrome` make, for the same reason: a clinic machine
that cannot be installed on is the machine this fleet is built for.

## Must do

| | |
|---|---|
| PTY | spawn a shell in a pseudo-terminal; `ConPTY` on Windows 10 1809+, a forkpty on Unix |
| Render | a cell grid with wide characters, combining marks and the Devanagari/Gujarati shaping the fleet's other tools already handle |
| Panes | the model in `workspace.js`, unchanged: split, close, resize, four-direction focus |
| Tabs | a list of workspace trees; the tab bar is a second tree of the same kind |
| Layout | `workspace.js`'s `serialise`/`restore` JSON, so a session survives a restart |
| Keys | `workspace.js`'s keymap, including the prefix mode a tmux user expects |
| Scrollback | bounded by memory, not by line count; a 10-million-line `cat` must not kill the process |

## Must refuse

1. **A layout it cannot restore** — a version it does not know, or a tree with no panes. Say so;
   do not open an empty window that looks like a crash.
2. **Two actions on one chord.** The keymap refuses it at build time, and so must the binary.
3. **Closing the last pane.** A workspace with nothing in it is a window the user cannot fix.
4. **Silently dropping a character it cannot render.** A box is a bug report; a missing letter is a
   lie about what the program printed.

## Done when

- The model's 48 assertions are ported as Rust tests and pass.
- A session of four panes, two tabs and a restored layout runs on Windows without an installer.
- A `cat` of a 10-million-line file leaves the UI responsive and the memory bounded.
- The four refusals are each covered by a test.
