# Using Swimlane

Swimlane answers one question for the team: **who is working on what right now?** It is not
a ticket system and not a time tracker. Cards say what you are doing in a sentence; Claude can
keep yours current while you work.

## Signing in

Use **Sign in with single sign-on**. If your organisation's identity provider is down, an
administrator can use the break-glass **Administrator sign-in** below it.

![Sign-in](media/sign-in.gif)

## The board

Six stages: **Backlog → Exploring → Building → Testing → Blocked → Done**. Toggle the grouping
in the top bar:

- **By stage** — one column per stage; drag your own cards between columns.
- **By engineer** — one column per person, cards coloured by stage; good for stand-ups.

![The board](media/board.gif)

What the marks on a card mean:

| Mark | Meaning |
|---|---|
| Initials | whose card it is |
| `ambient · 41h left` | synced by Claude; deleted 72 h after its last change unless pinned |
| `pinned` | an ambient card you chose to keep |
| `PoC` / `ADR` / `Spike` / `Feasibility` | the expected output of an exploration |
| `until 2027-01-15` / `timebox passed` | the exploration's timebox |
| red "Blocked: …" | what the card is waiting for |
| amber dot | no change for 3 days — a gentle nudge, nobody is notified |
| column `4 / 4` in amber | the team's soft work-in-progress limit is exceeded |

You can only change your own cards; everyone sees all cards.

## Working with cards

Click **+** on a column to add a card, or click one of your cards to edit it. Keep it to
intent: a title (≤ 80 characters) and an optional one-sentence summary (≤ 200). Swimlane
removes code, secrets, IP and email addresses before saving.

![Drag and drop and adding a card](media/drag-and-drop.gif)

For a card synced by Claude, the editor also offers **Pin** (keep it beyond 72 h) and
**Make team card** (turn it into a normal card). **Delete… → Delete permanently** removes a
card for good; there is no copy and no undo.

## Letting Claude keep your card current

1. **Tokens** → give it a label (e.g. `laptop`) → **Create token**.
   Every token expires, after a year at most.
2. Pick where you use Claude Code — **macOS / Linux**, **Windows · Git Bash**,
   **Windows · PowerShell**, **VS Code**, or **Per project (.mcp.json)** — and press **Copy**.
3. Paste it into that terminal. It connects Claude Code, adds a short note to your
   `~/.claude/CLAUDE.md` telling Claude how to use the board, and checks the connection
   (`swimlane … ✓ Connected`). It is safe to paste again later, for example with a new token.

The token is shown only on that screen. The manual steps are in [CLAUDE_SETUP.md](CLAUDE_SETUP.md).

![Tokens](media/tokens.gif)

From then on Claude updates **your** card when your work changes stage — started exploring,
building, testing, blocked, done — never per prompt. One `workstream_key` (for example
`payments-api:retry`) maps to one card, so a long session still updates a single card.

![Claude keeps cards up to date](media/claude-sync.gif)

Say "keep this off the board" and Claude will not sync that work.

## Dark mode

The theme button in the top bar (monitor, sun or moon icon) cycles **System → Light → Dark**.
System follows your computer's setting. The choice is saved with your account, so it follows
you to other devices.

![Dark mode](media/dark-mode.gif)

## Card style

The button next to the theme switches between **standard** cards and **compact** ones: one line
per card, so more of the board fits on a screen. Hover a compact card for its summary; blockers
stay visible. The choice is saved with your account and changes only what you see.

![Compact cards](media/compact-cards.gif)

## Pausing

**Pause MCP sync** in the top bar stops the board from storing anything from Claude. Claude's
calls still succeed (it is told sync is paused), so your session is never interrupted.
**Resume** when you like.

![Pause](media/pause.gif)

## Privacy

**How this protects your privacy** lists every field stored for a card, what is stored about
you, what is never collected, and what redaction removes. It is generated from the server's
own schema. The longer explanation is in [PRIVACY.md](PRIVACY.md).

![Privacy](media/privacy.gif)

## Signing out

**Sign out** ends your sessions on every device. Revoke Claude's access separately under
**Tokens**.
