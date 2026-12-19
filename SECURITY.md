# Security

A terminal runs arbitrary commands by design; the security question is what it does with what comes
back.

| Risk | Handling |
|---|---|
| Escape sequences from a hostile program | the renderer parses only the sequences it implements and ignores the rest; no sequence can execute a command |
| A layout file from elsewhere | treated as untrusted JSON: version checked, tree validated, refused with a reason rather than partially applied |
| Clipboard | opt-in per paste, because a paste is how a terminal gets a command it did not type |
| The single-file promise | no installer means no elevated install step, and no service or scheduled task created behind the user |

Report an issue at github.com/drsamonline/Terminal. There is no bug bounty.
