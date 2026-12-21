# Swimlane 0.1.0 — first public release

A team workboard — who is **Exploring**, **Building**, **Testing** or **Blocked** — that Claude
Code keeps up to date over MCP, built so engineers can use AI without being watched.

## What is in it

- **The board:** six stages, grouped by stage or by engineer, drag-and-drop (also into empty
  columns), live updates over Server-Sent Events, soft WIP limits, a staleness dot after 3 days.
- **Claude Code integration:** MCP endpoint `POST /mcp` (Streamable HTTP, stateless) with three
  tools — `board_get_my_active`, `board_sync_focus` (idempotent per `workstream_key`),
  `board_close_focus`. Personal access tokens, stored as SHA-256 hashes, each writing only to its
  owner's cards.
- **One-paste onboarding:** after creating a token, a ready block for macOS/Linux, Windows Git
  Bash, Windows PowerShell, VS Code or a per-project `.mcp.json` connects Claude Code, adds the
  CLAUDE.md note once and checks the connection.
- **Privacy by construction:** intent only (titles ≤ 80, summaries ≤ 200 characters); server-side
  redaction of code, keys, tokens, passwords, IP and email addresses; no tables for prompts,
  history, activity times or token use; hard deletes; Claude-synced cards expire 72 h after their
  last change unless pinned; a pause switch; an in-app privacy statement generated from the schema.
- **Sign-in:** OIDC authorization code + PKCE with any provider (Radish, Keycloak, Entra ID, Okta,
  Authentik…); optional break-glass administrator (scrypt hash, lockout); signing out ends a
  person's sessions everywhere.
- **Dark mode** per person (system, light, dark).
- **Runtime:** Node.js 24.24.0, `node:sqlite`, two runtime dependencies; `FROM scratch` image
  (no shell), multi-arch (amd64, arm64), runs under OpenShift `restricted-v2` with any UID.
- **Deployment:** manifests for plain Kubernetes and OpenShift; install and user guides.

## Image

```
ghcr.io/roobir/swimlane:0.1.0
```

## Security

Checked for this release: npm audit (server and UI) 0; Trivy filesystem (vulnerabilities, secrets,
misconfiguration HIGH/CRITICAL) 0; Semgrep (JavaScript, Node, TypeScript, React, secrets, OWASP
Top 10) 0; the runtime packages in the image (musl, libstdc++, libgcc, CA bundle) 0 known
vulnerabilities. The CI scans the built image with Trivy before publishing it. An independent
model review of the sign-in, session, OIDC and MCP code found seven issues, all fixed before release.
Report vulnerabilities privately: see [SECURITY.md](../SECURITY.md).
