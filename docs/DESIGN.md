# Swimlane Engineering Workboard — design proposal (for review, no code yet)

Status: **approved 2026-12-21, v0.1 implemented** (see §10 for the decisions; code follows this document). Step 1 of the brief: folder structure, data model,
API/MCP contracts and redaction rules. Implementation starts only after approval.

Targets: a home k3s cluster (GitOps/ArgoCD) and an enterprise OpenShift (restricted-v2 SCC). A low-friction, Planner-style board of who is
**Exploring / Building / Testing / Blocked**, updated from Claude sessions over MCP, with
anti-surveillance guarantees that engineers can verify in the source.

## 1. Deviations from the original brief (decided or proposed)

| Brief said | Proposal | Why |
|---|---|---|
| Go static binary + `embed.FS` | **Node.js 24 LTS**, ES modules, `FROM scratch` distroless image | decided 2026-12-21: house standard is Node-first; Node 24 is easier to get approved in regulated environments than an extra Go toolchain; same image pattern already passes Trivy |
| `pgx` / `modernc.org/sqlite` | **`node:sqlite`** (built in, zero native modules) for single-pod/dev; **`pg`** (pure JS) for PostgreSQL | one repository interface, two adapters |
| React + TS + Tailwind + `@dnd-kit` | **keep** — but as **build-time only** dependencies: Vite bundles to static files served by the Node server; no runtime CDN, fonts and icons bundled | the brief's UX quality (smooth DnD incl. empty columns) is worth it; nothing extra ships in the runtime image |
| Go `time/tzdata` | timestamps stored as UTC ISO-8601; the browser renders local time | no tz database needed server-side |
| UI login unspecified | **OIDC** (Authorization Code + PKCE): Radish (or any OIDC IdP) at home, the enterprise IdP at work; optional "trusted header" mode behind OpenShift oauth-proxy | the UI must know who the engineer is to scope PATs and "my cards" |

Runtime dependencies would be: `@modelcontextprotocol/sdk`, `zod` (its peer), `pg`. Everything
else uses Node built-ins (`node:http`, `node:crypto`, `node:sqlite`, `node:test`).

## 2. Trust and anti-surveillance invariants (enforced in code, tested)

1. **Intent only.** Stored text is limited to `title` (≤ 80 chars), `summary` (≤ 200),
   `blocker_note` (≤ 200), `outcome` (≤ 120). Every write — UI, REST and MCP — goes through
   the same redaction + length pipeline (§6) **before** validation and storage.
2. **No surveillance data exists in the schema.** No prompt/request counters, no per-call
   history, no activity timelines, no "hours", no leaderboards, no AI-usage audit log. The MCP
   endpoint does not log tool arguments; access logs contain method, path, status, duration
   only (never tokens, titles or summaries).
3. **Developer sovereignty.** Each engineer can: pause MCP sync (tools return a successful
   no-op, so Claude never errors), edit, pin/promote an ambient card to a regular card, and
   **hard-delete** (`DELETE FROM cards WHERE id = $1 AND owner_id = $2`; no soft-delete column,
   no shadow table, no trigger copies). PostgreSQL backups are the platform's normal
   point-in-time backups; the privacy modal says so honestly.
4. **Ephemeral by default.** MCP-created cards are `origin = 'ambient'` and are hard-deleted
   72 h after their last change unless pinned (sweeper every 10 min; also checked on read).
5. **Transparency modal** ("How this protects your privacy") generated from the same field
   allow-list the server uses, so the UI cannot drift from the code.
6. **Token isolation.** The MCP caller's user is resolved only from the Bearer token; tools have
   no `assignee`/`user` parameter. Tokens are stored as SHA-256 hashes, shown once, revocable.

## 3. Folder structure (each source file ≤ 150 lines, house standard)

```
swimlane/
├── README.md                       # what/run/test/deploy (local, k3s, OpenShift)
├── Containerfile                   # multi-stage: web build → deps → test → FROM scratch
├── package.json / package-lock.json
├── scripts/distroless-root.sh      # builds the distroless root (node + libs + CA + passwd)
├── src/
│   ├── server.js                   # boot, config, graceful SIGTERM (drain SSE, close DB)
│   ├── config.js                   # env parsing + validation
│   ├── http/
│   │   ├── router.js               # tiny method+path router (no framework)
│   │   ├── static.js               # serves web/dist with cache headers, CSP
│   │   ├── auth-oidc.js            # OIDC code+PKCE login, session cookie
│   │   ├── auth-header.js          # optional trusted-header mode (oauth-proxy)
│   │   ├── api-board.js            # GET board, card CRUD, move
│   │   ├── api-me.js               # me, settings (pause), tokens
│   │   ├── sse.js                  # /api/events stream + heartbeat
│   │   └── health.js               # /healthz, /readyz
│   ├── mcp/
│   │   ├── endpoint.js             # POST /mcp: Origin check, Bearer → user, stateless transport
│   │   └── tools.js                # the three tools (zod schemas)
│   ├── domain/
│   │   ├── cards.js                # rules: stages, limits, upsert by workstream_key, ranks
│   │   ├── rank.js                 # fractional indexing (base-62 keys between a and b)
│   │   ├── redact.js               # redaction pipeline (§6)
│   │   ├── expiry.js               # 72 h ambient sweeper
│   │   └── privacy.js              # field allow-list → transparency modal + API
│   ├── store/
│   │   ├── index.js                # picks adapter from DATABASE_URL
│   │   ├── sqlite.js               # node:sqlite adapter (/data/workboard.db)
│   │   ├── postgres.js             # pg adapter + LISTEN/NOTIFY fan-out for multi-replica SSE
│   │   └── migrations/*.sql        # same schema for both (portable SQL)
│   └── log.js                      # structured JSON logs, scrubbed fields
├── web/                            # React + TS + Tailwind + @dnd-kit (build-time only)
│   ├── src/…                       # Board, Column, Card, GroupToggle, PrivacyModal, TokenPage
│   └── vite.config.ts
├── test/                           # node:test — redaction, isolation, pause, hard delete, upsert, expiry, API
├── deploy/
│   ├── openshift/                  # Deployment, Service, Route (edge+Redirect), ConfigMap, Secret.example, PVC, NetworkPolicy
│   └── kubernetes/                      # plain Kubernetes (any cluster)
└── docs/
    ├── DESIGN.md                   # this file
    ├── CLAUDE_SETUP.md             # .mcp.json, CLAUDE.md snippet, optional hook
    └── PRIVACY.md                  # the invariants in plain language
```

## 4. Data model (portable SQL; SQLite and PostgreSQL)

```sql
CREATE TABLE users (
  id           TEXT PRIMARY KEY,           -- UUID
  subject      TEXT NOT NULL UNIQUE,       -- OIDC sub (or trusted-header username)
  display_name TEXT NOT NULL,              -- from IdP claim, updated at sign-in
  sync_paused  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TEXT NOT NULL               -- UTC ISO-8601
);

CREATE TABLE cards (
  id              TEXT PRIMARY KEY,        -- UUID
  owner_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  origin          TEXT NOT NULL CHECK (origin IN ('team','ambient')),
  workstream_key  TEXT,                    -- ≤ 120, e.g. "repo:branch" or topic slug; ambient only
  stage           TEXT NOT NULL CHECK (stage IN ('backlog','exploring','building','testing','blocked','done')),
  title           TEXT NOT NULL,           -- ≤ 80 after redaction
  summary         TEXT NOT NULL DEFAULT '',-- ≤ 200 after redaction
  blocker_note    TEXT,                    -- ≤ 200, only meaningful when stage = blocked
  timebox_date    TEXT,                    -- YYYY-MM-DD, exploring only
  expected_output TEXT CHECK (expected_output IN ('poc','adr','spike','feasibility')),
  outcome         TEXT,                    -- ≤ 120, set on close
  pinned          BOOLEAN NOT NULL DEFAULT FALSE,
  rank            TEXT NOT NULL,           -- fractional index within (stage) ordering
  updated_at      TEXT NOT NULL,           -- staleness dot (3 days) and ambient expiry (72 h)
  created_at      TEXT NOT NULL,
  UNIQUE (owner_id, workstream_key)        -- idempotent MCP upsert; NULLs allowed for team cards
);
CREATE INDEX cards_stage_rank ON cards (stage, rank);

CREATE TABLE access_tokens (
  id           TEXT PRIMARY KEY,
  owner_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label        TEXT NOT NULL,              -- ≤ 40, e.g. "laptop"
  token_hash   TEXT NOT NULL UNIQUE,       -- SHA-256 hex of the secret
  prefix       TEXT NOT NULL,              -- first 8 chars, to recognise it in the UI
  created_at   TEXT NOT NULL,
  expires_at   TEXT                        -- capped by MAX_TOKEN_DAYS
  -- deliberately NO last_used_at: it would be an activity signal
);

-- (no settings table: WIP limits come from the WIP_LIMITS environment variable)
```

What is **not** there, on purpose: request/prompt logs, per-card history, token usage
timestamps, time-in-stage metrics, per-user counters.

`updated_at` is the only time signal on a card; it exists for the staleness dot and the 72 h
expiry, is visible to the owner in the privacy modal, and is overwritten (never appended).

## 5. Contracts

### 5.1 REST (UI; session cookie, `SameSite=Strict`, CSRF header on writes)

| Method & path | Body / query | Notes |
|---|---|---|
| `GET /api/me` | | user, `sync_paused`, privacy field list |
| `PATCH /api/me` | `{sync_paused?, theme?, density?}` | pause toggle, appearance |
| `GET /api/board` | `?group=stage\|engineer` | all non-expired cards (team-visible), WIP limits |
| `POST /api/cards` | `{title, summary?, stage, timebox_date?, expected_output?, blocker_note?}` | team card owned by caller |
| `PATCH /api/cards/:id` | any editable field | owner only |
| `POST /api/cards/:id/move` | `{stage, before_id?, after_id?}` | owner only; server computes `rank` between neighbours |
| `POST /api/cards/:id/pin` | `{pinned: true\|false}` | ambient → kept past 72 h |
| `POST /api/cards/:id/promote` | | ambient → team (`workstream_key` cleared) |
| `DELETE /api/cards/:id` | | owner only, hard delete |
| `GET /api/tokens` / `POST /api/tokens` / `DELETE /api/tokens/:id` | `{label, expires_in_days?}` | secret returned once on POST |
| `GET /api/events` | | SSE: `card.upsert`, `card.delete`, `settings` (ids + public fields only) + 25 s heartbeat |
| `GET /healthz` / `GET /readyz` | | liveness / DB reachable + migrations applied |

Moving or editing someone else's card is rejected (403). Team visibility: everyone signed in
sees the board; only owners change their cards (an admin role can be added later if wanted).

### 5.2 MCP (`POST /mcp`, Streamable HTTP, stateless, JSON responses)

- Auth: `Authorization: Bearer swl_<32 random bytes base62>`; resolved to one user. Missing or
  invalid → 401 with `WWW-Authenticate: Bearer`.
- **Origin check:** if an `Origin` header is present it must be Swimlane's own origin (DNS-rebinding
  protection per the MCP transport spec); CLI clients send none.
- Paused user → every tool returns success with text `"Board sync is paused by its owner; nothing
  was stored."` and no write happens.

| Tool | Input (zod) | Behaviour |
|---|---|---|
| `board_get_my_active` | `{}` | caller's cards with `stage != done`: `workstream_key`, stage, title, summary, pinned, expires_in_hours |
| `board_sync_focus` | `{workstream_key (1–120, [a-z0-9:/._-]), stage (exploring\|building\|testing\|blocked), title, summary?, blocker?, timebox_date?, expected_output?}` | **upsert on `(caller, workstream_key)`**: creates an ambient card or updates the existing one (stage, text, `updated_at`); response says what was redacted |
| `board_close_focus` | `{workstream_key, outcome (≤120), discard?: boolean}` | `discard: true` → hard delete; else stage `done` + outcome |

No tool accepts a user, assignee, card id of another user, or free-form "notes". Tool
descriptions tell the model to send intent only and to honour "keep this off the board".

### 5.3 `docs/CLAUDE_SETUP.md` (outline)

- `.mcp.json` with `"headers": {"Authorization": "Bearer ${WORKBOARD_TOKEN}"}`.
- CLAUDE.md snippet: sync only at stage transitions (start exploring, start building, start
  testing, blocked, done); one short intent sentence; never code, paths, hostnames, IPs, tickets
  with customer data, or prompts; respect "keep this off the board" and pause.
- Optional, opt-in `SessionStart` hook example that calls `board_get_my_active` (read-only), no
  automatic writes.

## 6. Redaction pipeline (server-side, every write path)

Order: normalise (NFKC, strip control chars) → **redact** → collapse whitespace → enforce
length (truncate with "…" for summary/notes; reject over-long titles with a clear error so the
model rephrases) → validate enums.

| Rule | Pattern (sketch) | Replacement |
|---|---|---|
| Code fences / inline code | ```` ```…``` ````, `` `…` `` | `[code removed]` |
| PEM blocks / private keys | `-----BEGIN [A-Z ]+-----…-----END …-----` | `[key removed]` |
| Bearer / Basic auth | `(?i)\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}` | `[credential removed]` |
| JWT | `\beyJ[\w-]+\.[\w-]+\.[\w-]+` | `[token removed]` |
| Well-known token formats | AWS `AKIA[0-9A-Z]{16}`, GitHub `gh[pousr]_\w{30,}`, Slack `xox[baprs]-…`, our own `swl_…`, generic high-entropy strings ≥ 32 chars | `[secret removed]` |
| key=value secrets | `(?i)(password|passwd|pwd|secret|token|api[_-]?key|private[_-]?key)\s*[:=]\s*\S+` | `$1=[removed]` |
| URLs with credentials | `\w+://[^/\s:@]+:[^/\s@]+@` | `[url removed]` |
| IPv4 / IPv6 | strict IPv4 (with optional /cidr) and IPv6 forms | `[ip removed]` |
| Email addresses | RFC-ish | `[email removed]` (optional, default on) |
| Internal hostnames (configurable) | `REDACT_DOMAINS=corp.example,internal.example` → `\b[\w.-]+\.(corp\.example|internal\.example)\b` | `[host removed]` |

The tool response lists **which rule types fired** (not the removed text) so the model learns
to stop sending them. Redaction is unit-tested with a fixture table of positives and
false-positive guards. Proposed: any dotted quad that is a valid IPv4 address is treated as an IP
(so a version string like `10.2.1.4` is also removed); short versions like `11.2.3` stay.

## 7. Board behaviour

- Group toggle: by stage (6 columns) or by engineer (one column per user; card colour = stage).
- Drag-and-drop into empty columns; ranks are fractional strings so a move updates one row.
- Exploring: optional timebox date and expected output chip; past timebox → muted badge.
- Blocked: blocker note shown on the card.
- Staleness: muted amber dot after 3 days without change; soft WIP highlight when a column
  exceeds its limit. No pop-ups, no notifications, no manager alerts.
- Live updates: SSE; with PostgreSQL every replica `LISTEN`s on `swimlane_events` and a write
  `NOTIFY`s it, so multiple OpenShift replicas stay in sync without sticky sessions.

## 8. Image and platform hardening

- `Containerfile`: stage 1 builds `web/` (Node + Vite); stage 2 `npm ci --omit=dev`; stage 3
  runs `npm test`; final `FROM scratch` with node binary + its shared libraries + CA bundle +
  passwd/group, `/app`, `/data`. No shell, no package manager.
- Runs under any UID: files group-0 readable, `/data` group-0 writable (OpenShift assigns a
  random UID with GID 0). `readOnlyRootFilesystem: true`, `allowPrivilegeEscalation: false`,
  `runAsNonRoot: true`, `capabilities.drop: [ALL]`, `seccompProfile: RuntimeDefault`; writes only
  to `/data` (SQLite) and `/tmp` (emptyDir).
- Graceful SIGTERM: stop accepting, end SSE streams with a retry hint, finish in-flight requests,
  close DB (≤ 20 s, under the default 30 s grace period).
- Logs: JSON lines to stdout; a scrubber drops `authorization`, `cookie`, request bodies.
- NetworkPolicy: ingress only from the router/ingress namespace on 8080; egress only to DNS,
  the OIDC issuer and PostgreSQL.
- Multi-arch (amd64 + arm64) for the home k3s cluster.

## 9. Tests (node:test)

1. Redaction: every rule's positives and guarded negatives; applied on REST and MCP writes.
2. Token isolation: user A's token cannot read or change user B's cards (no parameter can
   name B; crafted `workstream_key` collisions stay per-user).
3. Pause: tools return success, nothing is written; unpause resumes.
4. Hard delete: row gone from `cards` (direct SQL check), nothing left in any table.
5. Idempotent upsert: 50 `board_sync_focus` calls with one key → one card, latest stage/text.
6. Expiry: ambient unpinned card older than 72 h is deleted; pinned and team cards stay.
7. Origin check, 401 paths, length limits, WIP/staleness computed server-side.

## 10. Decisions (2026-12-21)

| Question | Decision | Effect on the design |
|---|---|---|
| UI identity | **OIDC (code + PKCE) in both environments** — Radish (or any OIDC IdP) at home, the enterprise IdP at work | build `auth-oidc.js` only; drop the trusted-header mode |
| Visibility | **One shared board**; only owners change their cards | no teams table |
| Enterprise database | **SQLite on a PVC first** (single replica) | v1 ships the `node:sqlite` adapter behind the storage interface; Deployment `replicas: 1`, `strategy: Recreate`, RWO PVC; the PostgreSQL adapter + LISTEN/NOTIFY fan-out moves to a later version (no `pg` dependency in v1) |
| Extra redaction | **Email addresses** on by default | internal-domain list stays available as an opt-in setting (`REDACT_DOMAINS`, empty by default); ticket numbers not redacted |
| Repo | public GitHub repository, MIT licence | |
| UI stack | **React + TypeScript + Tailwind + @dnd-kit**, build-time only | as in §1 |

| Fallback sign-in | **Break-glass administrator**: off unless `ADMIN_PASSWORD_HASH` (scrypt) is set; a separate user with its own lane; 5 failures per client per 15 min (1 while there are many overall), never a lock for everyone; sign-ins logged | `src/http/auth-admin.js`, `scripts/hash-password.mjs` |
| Sessions | Stateless signed cookies plus a per-user **session epoch**: signing out ends every session of that person; no session table | from the second-model review |
| Publishing | Generic docs and manifests (example hosts); container image on GHCR | |

Runtime dependencies for v1 are therefore only `@modelcontextprotocol/sdk` and `zod`.
