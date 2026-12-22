# Installing Swimlane

Swimlane is one container (or one Node.js 24 process) with a SQLite file. You need:

1. **A URL** people use, e.g. `https://swimlane.example.com` (HTTPS in production).
2. **An OIDC identity provider** for sign-in — Radish, Keycloak, Entra ID, Okta, Authentik,
   Dex… — with an application registered for Swimlane (below).
3. **A persistent volume** for `/data` (about 1 GiB is plenty).
4. Optional: a **break-glass administrator** for when the identity provider is down.

| Path | Use it when |
|---|---|
| [A. Try it locally](#a-try-it-locally) | evaluating, developing |
| [B. Container (Docker/Podman)](#b-container-dockerpodman) | a single host |
| [C. Kubernetes](#c-kubernetes) | k3s, kind, AKS/EKS/GKE |
| [D. OpenShift](#d-openshift) | OpenShift 4.x (`restricted-v2` SCC) |

Then: [register the OIDC application](#register-the-oidc-application),
[connect Claude Code](CLAUDE_SETUP.md), and read [operations](#operations).

## A. Try it locally

```bash
git clone https://github.com/roobir/swimlane && cd swimlane
npm ci && npm run build:web
npm run dev
```

Open http://localhost:8080 and sign in with any name (the development login is on in
`npm run dev` only). Data lives in `./data/workboard.db`.

## B. Container (Docker/Podman)

Use the published multi-arch image (amd64 and arm64) — `ghcr.io/roobir/swimlane:0.2.0` — or
build your own (the image runs the test suite while building):

```bash
docker buildx build --target app -t swimlane:0.2.0 -f Containerfile .
# multi-arch for a registry:
docker buildx build --platform linux/amd64,linux/arm64 --target app -t registry.example.com/swimlane:0.2.0 --push -f Containerfile .
```

Run it behind your TLS reverse proxy:

```bash
docker volume create swimlane-data
docker run -d --name swimlane -p 8080:8080 \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges \
  -v swimlane-data:/data \
  -e PUBLIC_URL=https://swimlane.example.com \
  -e OIDC_ISSUER=https://sso.example.com -e OIDC_CLIENT_ID=swimlane \
  --env-file swimlane.secrets.env \
  ghcr.io/roobir/swimlane:0.2.0
```

`swimlane.secrets.env` (mode 600, never in git):

```bash
SESSION_SECRET=<openssl rand -hex 32>
# OIDC_CLIENT_SECRET=<only for a confidential client>
# ADMIN_PASSWORD_HASH=<from scripts/hash-password.mjs, optional>
```

The reverse proxy must pass long-lived responses for `/api/events` (Server-Sent Events): give
it an idle/read timeout of at least a few minutes and do not buffer that path. nginx:

```nginx
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
location /api/events { proxy_pass http://127.0.0.1:8080; proxy_buffering off; proxy_read_timeout 1h; }
location /            { proxy_pass http://127.0.0.1:8080; }
```

The administrator sign-in limits attempts per client address, which it takes from the last
`X-Forwarded-For` entry: the one your proxy appends. Behind two proxies that both append, set
`TRUST_PROXY_HOPS=2`; without a proxy set it to `0`.

## C. Kubernetes

```bash
kubectl create namespace swimlane
kubectl -n swimlane create secret generic swimlane-secrets \
  --from-literal=SESSION_SECRET="$(openssl rand -hex 32)"
#   add --from-literal=OIDC_CLIENT_SECRET=… and/or ADMIN_PASSWORD_HASH=… when used
# edit deploy/kubernetes/deployment.yaml (image, PUBLIC_URL, OIDC_*) and ingress.yaml (host, class)
kubectl apply -k deploy/kubernetes
kubectl -n swimlane rollout status deploy/swimlane
```

One replica with `strategy: Recreate` — SQLite allows one writer. Set the ingress
controller's tunnel/read timeout for SSE (the comments in `ingress.yaml` show haproxy and
ingress-nginx annotations).

## D. OpenShift

```bash
oc new-project swimlane
oc create secret generic swimlane-secrets --from-literal=SESSION_SECRET="$(openssl rand -hex 32)"
# edit deploy/openshift/configmap.yaml (PUBLIC_URL, OIDC_ISSUER, OIDC_CLIENT_ID),
#      route.yaml (host) and deployment.yaml (image from your registry)
oc apply -k deploy/openshift
oc rollout status deploy/swimlane
```

The manifests fit the `restricted-v2` SCC: no fixed UID (OpenShift assigns one with GID 0),
`readOnlyRootFilesystem`, all capabilities dropped, `RuntimeDefault` seccomp, writes only to
`/data` (PVC) and `/tmp` (emptyDir). The Route terminates TLS at the edge and redirects HTTP.
The NetworkPolicy allows ingress only from the router and egress only to DNS and HTTPS (the
identity provider); narrow the HTTPS egress to the IdP if your platform allows it.

## Register the OIDC application

Swimlane is a standard OIDC relying party: authorization code flow with PKCE (S256), scopes
`openid profile`, ID token signed **RS256 or ES256**. It needs only `sub` (required) and a
display name (`name`, else `preferred_username`). It does not read emails, groups or roles.

| Setting | Value |
|---|---|
| Redirect URI | `https://<your-swimlane>/auth/callback` (exact) |
| Client type | public with PKCE (no secret) — or confidential: set `OIDC_CLIENT_SECRET` |
| Scopes | `openid profile` |
| Issuer | set `OIDC_ISSUER` to the issuer in the provider's `.well-known/openid-configuration` (with or without its trailing slash) |

**Common sign-in errors.** Swimlane's sign-in page shows a general message; the details are in
the server log (`sign-in failed`, `sign-in refused by the identity provider`, `identity provider
unreachable`):

| Message | Fix |
|---|---|
| `unknown or disabled client_id` (at the provider) | the client ID is not exactly `OIDC_CLIENT_ID` (case-sensitive), or the application is disabled |
| `invalid_client client authentication failed` | the provider expects a client secret: make the application public (PKCE), or set `OIDC_CLIENT_SECRET` and restart |
| `access_denied` | the provider's policy refused this person (e.g. not in the allowed group) |
| `identity provider unreachable` | Swimlane cannot reach `OIDC_ISSUER` (DNS, egress policy, proxy, TLS trust) |
| `The discovery document names issuer …` | `OIDC_ISSUER` differs from the provider's issuer (http vs https, wrong path or tenant) |

**Who may sign in** is decided by the identity provider: restrict the application to your
engineering group there. Everyone who signs in sees the shared board.

### Radish

Radish has a built-in **Swimlane** application type with a step-by-step guide
(*Device types › Swimlane › Guide*). In short: *Work Centers › Applications (OIDC) › New*,
type **Swimlane**, client ID `swimlane`, redirect URI `https://<your-swimlane>/auth/callback`,
keep "Require PKCE (S256)" on; create a policy that allows your engineers (*Device types ›
Swimlane › Policy*); set `OIDC_ISSUER` to Radish's issuer.

### Keycloak

*Clients › Create client*: OpenID Connect, client ID `swimlane`; *Capability config*: Standard
flow on, Client authentication off (public) or on (confidential); *Login settings*: Valid
redirect URIs `https://<your-swimlane>/auth/callback`; *Advanced › PKCE method* S256.
`OIDC_ISSUER=https://<keycloak>/realms/<realm>`.

### Microsoft Entra ID

*App registrations › New registration*: platform **Web**, redirect URI
`https://<your-swimlane>/auth/callback`; create a client secret (*Certificates & secrets*) and
set `OIDC_CLIENT_SECRET`. `OIDC_ISSUER=https://login.microsoftonline.com/<tenant-id>/v2.0`.
Limit access with *Enterprise applications › Swimlane › Assignment required* + groups.

### Okta / Authentik / others

Create an OIDC **web application** with the redirect URI above, authorization code + PKCE,
and assign it to your engineering group. Use the issuer from the provider's discovery
document.

## Break-glass administrator (optional)

For when single sign-on is down. Off unless `ADMIN_PASSWORD_HASH` is set.

```bash
node scripts/hash-password.mjs        # asks for the password without echo, prints scrypt$…
```

Put the printed value in the Secret as `ADMIN_PASSWORD_HASH` (and `ADMIN_USERNAME` if not
`admin`). The sign-in page then shows "Administrator sign-in" under the SSO button. The
administrator is a separate user with its own lane — it cannot act as anyone else. Five
failures from one client block that client for 15 minutes (one failure when there are many
attempts overall); other clients can still sign in. Sign-ins are logged. Store the password
in your vault and rotate it after use.

## Configuration reference

| Variable | Default | Notes |
|---|---|---|
| `PUBLIC_URL` | `http://localhost:8080` | external URL: OIDC redirect URI, same-origin checks, MCP URL shown in the UI |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID` | — | required for single sign-on |
| `OIDC_CLIENT_SECRET` | — | **secret**; omit for a public PKCE client |
| `OIDC_SCOPES` | `openid profile` | |
| `SESSION_SECRET` | random per start | **secret**, at least 32 characters; set it, or sessions end at every restart |
| `SESSION_HOURS` | `12` | session length; signing out ends all of a person's sessions |
| `ADMIN_PASSWORD_HASH` | — | **secret**; enables the break-glass administrator |
| `ADMIN_USERNAME` | `admin` | |
| `TRUST_PROXY_HOPS` | `1` | reverse proxies in front that append to `X-Forwarded-For`; `0` when there is none |
| `MAX_TOKEN_DAYS` | `365` | longest lifetime of an access token, also applied to tokens issued before |
| `DATA_DIR` | `/data` | SQLite file `workboard.db` |
| `REDACT_EMAILS` | `true` | remove email addresses from card text |
| `REDACT_DOMAINS` | — | comma list; host names under these domains are removed |
| `WIP_LIMITS` | `exploring=6,building=6,testing=4` | soft column highlights only |
| `AMBIENT_TTL_HOURS` | `72` | Claude-synced cards are deleted this long after their last change unless pinned |
| `STALE_DAYS` | `3` | amber dot on cards untouched this long |
| `SECURE_COOKIES` | `true` for an `https://` `PUBLIC_URL` | `false` only for plain-HTTP local runs |
| `DEV_LOGIN` | `false` | **development only**: name-only sign-in. The server refuses to start with it unless `PUBLIC_URL` is localhost |
| `PORT`, `HOST` | `8080`, `0.0.0.0` | |

## Operations

- **Health:** `GET /healthz` (liveness, version) and `GET /readyz` (database reachable).
- **Logs:** JSON lines on stdout — method, path, status, duration; sign-in failures and
  administrator sign-ins. Never tokens, cookies, request bodies or card text.
- **Backup:** snapshot the volume, or copy the database safely while running:
  `sqlite3 /data/workboard.db ".backup /backup/workboard.db"` (from a debug container with
  sqlite3; the app image has no shell).
- **Upgrade:** replace the image; the schema migrates itself on start. Single replica with
  `Recreate`, so expect a few seconds of downtime; browsers reconnect automatically. The server checks its
  configuration on start and, when a setting is unsafe, logs every problem and exits.
- **Shutdown:** SIGTERM drains open streams and closes the database within ~15 s.
- **Restore:** stop the pod, put `workboard.db` back on the volume, start it.
