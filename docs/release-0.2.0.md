# Swimlane 0.2.0 — hardened sign-in, sessions and redaction; compact cards

This release fixes the findings of a full code and security review of 0.1.0 and adds a compact
card style. Upgrading is recommended for everyone.

## Before you upgrade

- **Unsafe settings stop the server.** It logs every problem and exits when `DEV_LOGIN` is on and
  `PUBLIC_URL` is not localhost, when `SESSION_SECRET` is set but shorter than 32 characters, or
  when `ADMIN_PASSWORD_HASH` is not a hash made by `scripts/hash-password.mjs`.
- **Every access token expires.** `MAX_TOKEN_DAYS` (default 365) counts from the day a token was
  created and also applies to tokens issued by 0.1.0 as "never expires".
- **Set `TRUST_PROXY_HOPS`** (default 1) if you run behind two or more proxies that append to
  `X-Forwarded-For`, or to `0` without a proxy. It decides which address the administrator
  sign-in limit counts.
- **Names come from the identity provider** and are updated at each sign-in; they can no longer be
  edited through the API.
- **Leftover notes are deleted.** On first start, blocker notes on cards that are not Blocked and
  outcomes on cards that are not Done are removed for good. The schema migrates itself; back up
  the database first, as for any upgrade.

## New

- **Compact cards:** each person can switch to one line per card, so more of the board fits on a
  screen. Blockers stay visible. Standard cards remain the default.

## Security

- **Administrator sign-in:** the attempt limit is checked after the request body has arrived, so
  parked requests cannot get past it. Many failures no longer lock out everyone. Only
  `X-Forwarded-For` entries added by your own proxies are believed.
- **Live updates** end with the session that opened them, at sign-out or expiry.
- **Redaction** also covers names such as `db_password`, more token formats (including GitLab and
  Vault), IBANs, payment card numbers, and an IP address at the end of a sentence.
- **Text length is limited before redaction**, because very long text could stall the server.
- **The sign-in page** shows only its own messages, never text taken from the link.

## Fixed

- OIDC issuers that end with a slash (Authentik, Auth0) work.
- Open boards hear about expired cards, reload after a reconnect, and undo a drag that was not
  saved. Expired cards cannot be revived.
- Blocker notes and outcomes are removed when the card leaves that stage.
- Malformed requests get a 4xx answer, and oversized bodies get their 413.

## Image

```
ghcr.io/roobir/swimlane:0.2.0
```

## Checks

82 automated tests, 30 more than 0.1.0. npm audit (server and UI), Trivy (vulnerabilities, secrets,
misconfiguration HIGH/CRITICAL) and Semgrep report no findings on the source. The CI also scans the
built image with Trivy before publishing it. Report vulnerabilities privately: see
[SECURITY.md](../SECURITY.md).
