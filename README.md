# Swimlane

**A team workboard that Claude Code keeps up to date — without watching anyone.**

Swimlane shows who is **Exploring**, **Building**, **Testing** or **Blocked**, so teams
spot overlapping work early. Engineers' Claude Code sessions update their own cards over MCP
at meaningful moments ("started building the retry logic", "blocked on the change window").
It stores **intent only**: no prompts, no code, no counters, no timelines — and engineers can
read the source to check.

![The board, grouped by stage and by engineer](docs/media/board.gif)

## Why it is safe to use

- **Intent only.** Titles ≤ 80 and summaries ≤ 200 characters. Server-side redaction removes
  code, keys, tokens, passwords, IBANs, card numbers, IP and email addresses before anything
  is saved.
- **No surveillance data exists.** There are no tables for prompts, history, activity times
  or token use. The "How this protects your privacy" modal is generated from the schema, and a
  test fails if they ever differ.
- **Your lane, your rules.** Tokens write only to their owner's cards. Pause sync at any time
  (Claude's calls still succeed, nothing is stored). Edit, pin, promote or permanently delete
  your cards. Claude-synced cards vanish 72 h after their last change unless pinned.

Details: [docs/PRIVACY.md](docs/PRIVACY.md).

## Tour

**Claude updates cards live** — new work appears, moves through stages and closes with an outcome.

![Claude keeps cards up to date](docs/media/claude-sync.gif)

**Drag and drop** your own cards between stages, or add one by hand.

![Drag and drop](docs/media/drag-and-drop.gif)

**One paste to connect Claude Code** — after creating a token, pick macOS/Linux, Git Bash,
PowerShell, VS Code or a per-project `.mcp.json` and copy one block.

![Token setup](docs/media/tokens.gif)

**Privacy, in the app** — exactly what is stored, and what never is.

![Privacy modal](docs/media/privacy.gif)

**Dark mode**, per person (system, light or dark).

![Dark mode](docs/media/dark-mode.gif)

**Compact cards**, per person — one line per card, so more of the board fits on a screen.

![Compact cards](docs/media/compact-cards.gif)

More — pausing sync, sign-in, what every badge means — in the [user guide](docs/USAGE.md).

## Get started

Try it in one command (development login, data in a Docker volume):

```bash
docker run --rm -p 8080:8080 -v swimlane-data:/data \
  -e PUBLIC_URL=http://localhost:8080 -e DEV_LOGIN=true -e SECURE_COOKIES=false \
  ghcr.io/roobir/swimlane:0.2.0
# open http://localhost:8080 and sign in with any name
```

Or from source:

```bash
git clone https://github.com/roobir/swimlane && cd swimlane
npm ci && npm run build:web
npm run dev            # http://localhost:8080 — development login, data in ./data
```

Then connect Claude Code: [docs/CLAUDE_SETUP.md](docs/CLAUDE_SETUP.md). For a real deployment
— container image, Kubernetes, OpenShift, OIDC with Radish, Keycloak, Entra ID or Okta, the
break-glass administrator, backups — see the [install guide](docs/INSTALL.md).

## How it works

- **One Node.js 24 process** serves the web UI, a REST API, live updates (Server-Sent Events)
  and the MCP endpoint `POST /mcp` (Streamable HTTP, stateless).
- **Three MCP tools:** `board_get_my_active`, `board_sync_focus` (idempotent upsert per
  `workstream_key`, so 50 prompts on one branch update one card), `board_close_focus`.
- **SQLite** via Node's built-in `node:sqlite`. Two runtime dependencies
  (`@modelcontextprotocol/sdk`, `zod`). The React + Tailwind + dnd-kit UI is built at image
  build time and served as static files — no CDN, no web fonts, a strict CSP.
- **`FROM scratch` container** (node binary, its libraries and the CA bundle; no shell),
  multi-arch, runs under OpenShift `restricted-v2` with any UID and a read-only root filesystem.
- **Sign-in:** OIDC authorization code + PKCE with any provider, plus an optional break-glass
  administrator. MCP uses personal access tokens, stored as SHA-256 hashes.

Design notes: [docs/DESIGN.md](docs/DESIGN.md).

## Develop

```bash
npm test                          # redaction, isolation, pause, hard delete, upsert, expiry, OIDC, admin
npm --prefix web run typecheck
cd web && npm run dev             # Vite dev server with hot reload (proxies to :8080)
cd demo && npm install && npm run record   # re-record docs/media/*.gif (needs Chrome and ffmpeg)
```

Layout: `src/` server (`domain/` rules and redaction, `store/` SQLite, `http/` routes, OIDC
and SSE, `mcp/` endpoint and tools) · `web/` UI · `test/` · `deploy/` · `docs/` · `demo/`.

## Licence

MIT — see [LICENSE](LICENSE). Security reports: [SECURITY.md](SECURITY.md). Release notes:
[0.2.0](docs/release-0.2.0.md) · [0.1.0](docs/release-0.1.0.md).
