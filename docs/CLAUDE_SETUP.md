# Connecting Claude Code to Swimlane (opt-in)

Swimlane lets Claude keep **your** card up to date with what you are working on — the
intent, never the details. It is opt-in, you can pause it at any time from the board, and
everything it stores is listed under "How this protects your privacy" in the top bar.

## The quick way

Board → **Tokens** → **Create token**. Swimlane then shows a one-paste setup for where you
use Claude Code — **macOS/Linux**, **Windows Git Bash**, **Windows PowerShell**, **VS Code**
(the Claude Code extension shares the CLI's settings), or **per project** (`.mcp.json`). The
paste connects Claude Code, adds the CLAUDE.md note below (once), and runs
`claude mcp list` to check. It is safe to paste again later, e.g. with a new token.

The rest of this page does the same by hand.

## 1. Create a token

Board → **Tokens** → label (e.g. `laptop`) → **Create token**. Copy it; it is shown once.

```bash
# in your shell profile (or a secrets manager), never in a repo
export WORKBOARD_TOKEN='swl_…'
```

## 2. Add the MCP server

Either for one project, in `.mcp.json` at the repo root (safe to commit — the token is
expanded from your environment by Claude Code):

```json
{
  "mcpServers": {
    "swimlane": {
      "type": "http",
      "url": "https://swimlane.example.com/mcp",
      "headers": { "Authorization": "Bearer ${WORKBOARD_TOKEN}" }
    }
  }
}
```

or for all your projects:

```bash
claude mcp add --transport http --scope user swimlane https://swimlane.example.com/mcp \
  --header 'Authorization: Bearer ${WORKBOARD_TOKEN}'
claude mcp list    # swimlane: ✓ Connected
```

Replace `swimlane.example.com` with your organisation's Swimlane address.

## 3. Tell Claude how to use it (CLAUDE.md snippet)

Add this to your user `~/.claude/CLAUDE.md` or a project `CLAUDE.md`:

```markdown
## Swimlane board
- Use the swimlane MCP tools only at meaningful stage changes: when I start exploring,
  start building, start testing, get blocked, or finish. Never per prompt.
- One stable workstream_key per piece of work: "<repo>:<branch>" or a short topic slug.
- Title and summary state the intent in plain words. Never include code, file paths,
  hostnames, IP addresses, ticket contents, customer data, credentials or prompt text.
- If I say "keep this off the board", do not call board_sync_focus for that work.
- When a throwaway spike is abandoned, close it with discard: true.
```

## The three tools

| Tool | What it does |
|---|---|
| `board_get_my_active` | lists your open cards and their workstream keys (read-only) |
| `board_sync_focus` | creates or updates your card for one `workstream_key`: stage (exploring, building, testing, blocked), title (≤ 80), summary (≤ 200), blocker, timebox |
| `board_close_focus` | marks it done with a one-line outcome, or deletes it (`discard: true`) |

Cards created this way are marked **ambient** and are deleted automatically 72 hours after
their last change, unless you pin them or turn them into a team card. The server removes
code, secrets, IPs and email addresses before saving and tells Claude which kinds it removed.

## Optional: a read-only reminder at session start

This hook only *reads* your active cards so Claude knows the workstream keys; it never writes.
Add to `~/.claude/settings.json` if you want it:

```json
{
  "hooks": {
    "SessionStart": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "curl -s -m 5 https://swimlane.example.com/mcp -H \"Authorization: Bearer $WORKBOARD_TOKEN\" -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"board_get_my_active\",\"arguments\":{}}}' | head -c 2000 || true"
          }
        ]
      }
    ]
  }
}
```

## Pausing and leaving

- **Pause MCP sync** (top bar): Claude's calls still succeed, nothing is stored.
- Revoke a token under **Tokens**; it stops working immediately.
- Delete any card from its editor; deletion is permanent.
