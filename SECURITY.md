# Security policy

Swimlane's purpose is to show what people work on without collecting how they work, so
privacy bugs are security bugs here. Please report both — for example a way to store text
the redaction should remove, to read or change another person's cards, or to learn when
someone uses their token.

**Reporting:** open a private security advisory on GitHub (Security → Report a
vulnerability) rather than a public issue. Include the version (`GET /healthz`), steps to
reproduce and the impact. You will get an answer within a week.

**Scope:** the server (`src/`), the web UI (`web/`), the container image and the deployment
examples. Hardening notes are in [docs/PRIVACY.md](docs/PRIVACY.md) and the install guide.
