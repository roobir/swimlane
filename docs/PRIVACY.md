# Privacy design — what Swimlane is, and is not

Swimlane answers one question: **who is working on what right now**, so teams spot
overlapping work early. It is deliberately unable to answer "how much is someone working"
or "how are they using AI". Every rule below is enforced in code and covered by tests;
read the files named in brackets to check.

## Never collected

- Prompts, chat transcripts, Claude responses, code, diffs, file paths, terminal output.
- Counts or times of prompts, tool calls or logins; active time; keystrokes; heartbeats.
- Card history: an edit overwrites the card; there is no previous-version table.
- When access tokens are used (`access_tokens` has no last-used column).
- Leaderboards, productivity scores, manager-only views or AI-usage audit logs.

The full schema is in [`src/store/db.js`]; the privacy modal is generated from
[`src/domain/privacy.js`] and a test fails if it does not match the real `cards` columns
[`test/api.test.js`].

## What is stored

Per card: title (≤ 80), summary (≤ 200), stage, optional blocker note / timebox / expected
output / outcome, pinned flag, rank, last-changed time, created time, owner, origin
(team or ambient), and — for ambient cards — your workstream key (shown only to you). A
blocker note is removed when the card leaves Blocked, an outcome when it leaves Done.
Per person: display name (from the identity provider), an opaque identity-provider subject, the
pause switch, a colour theme, a card style, and hashes
of your tokens with label and expiry.

## Protections

1. **Redaction before storage** on every write path (web, REST, MCP): code blocks and inline
   code, private keys, Bearer/Basic credentials, JWTs, known token formats, `password=`-style
   assignments, URLs with credentials, IPv4/IPv6 addresses, IBANs, payment card numbers, long random strings, email
   addresses (default on) and optional internal domains [`src/domain/redact.js`].
2. **Your lane only.** MCP tokens resolve to exactly one person; tools have no user or
   assignee parameter, and every SQL write is scoped `WHERE owner_id = ?`
   [`src/store/cards-write.js`, `test/mcp.test.js`].
3. **Pause** returns a successful no-op to Claude and stores nothing [`src/domain/cards.js`].
4. **Hard delete.** Deleting a card runs `DELETE`; SQLite `secure_delete` overwrites the freed
   space [`src/store/db.js`, `test/api.test.js`].
5. **Ephemeral ambient cards.** Deleted 72 h after their last change unless pinned or promoted
   [`src/store/cards-read.js`].
6. **Quiet logs.** Logs contain method, path (no query string), status and duration — never
   tokens, cookies, request bodies or card text [`src/log.js`].
7. **Break-glass administrator** (optional, for identity-provider outages) is a separate
   account with its own lane; only its sign-ins are logged, as an operational event
   [`src/http/auth-admin.js`].
8. **No tracking in the UI.** All assets are bundled; no CDN, fonts or analytics; a strict
   Content-Security-Policy blocks third-party requests [`src/http/util.js`].

## Backups

The database file is part of normal platform volume backups. Deleted cards disappear from
backups as they rotate out under the platform's retention policy.
