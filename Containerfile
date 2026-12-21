# syntax=docker/dockerfile:1
#
# swimlane: Node 24 LTS on a FROM-scratch distroless runtime.
#   docker buildx build --target test .   runs the test suite (CI builds this first)
#   docker buildx build --target app  .   the image (multi-arch: linux/amd64,linux/arm64)
#
# Stages: web (Vite builds the React UI to static files) → deps (pure-JS production
# dependencies) → test → app. The runtime is the node binary + the shared libraries it
# links + CA bundle + passwd/group, assembled by scripts/distroless-root.sh. No shell, no
# npm, no package manager. SQLite is Node's built-in node:sqlite (no native modules).
#
# OpenShift restricted-v2 runs the container as a random UID with GID 0: the app files are
# world-readable (root-owned, read-only root filesystem) and /data is group-0 writable;
# USER 65532 is only the default for plain Docker/Kubernetes.

# Node 24.24.0 is the 2026-12-07 security release (OpenSSL 3.5.10). Node is built from source in
# the official image, so package scanners cannot see its version: check nodejs.org when bumping.
ARG NODE_IMAGE=docker.io/library/node:24.24.0-alpine3.24

# ── distroless runtime root ──────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS runtime-root
COPY scripts/distroless-root.sh /usr/local/bin/distroless-root
RUN set -eux; \
    sh /usr/local/bin/distroless-root /rootfs /usr/local/bin/node; \
    mkdir -p /rootfs/app /rootfs/data; \
    chown 65532:0 /rootfs/data; chmod 0775 /rootfs/data

# ── web UI (build-time only; nothing from node_modules here ships) ────────────────────────
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run typecheck && npm run build

# ── production dependencies (pure JS) ───────────────────────────────────────────────────
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS deps
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

# ── tests (nothing from this stage ships) ───────────────────────────────────────────────
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS test
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY src ./src
COPY test ./test
RUN npm test

# ── the image ───────────────────────────────────────────────────────────────────────────
FROM scratch AS app
COPY --from=runtime-root /rootfs/ /
COPY --from=deps /src/node_modules /app/node_modules
COPY package.json /app/package.json
COPY src /app/src
COPY --from=web /web/dist /app/web/dist
WORKDIR /app
ENV NODE_ENV=production PORT=8080 HOME=/tmp DATA_DIR=/data WEB_DIR=/app/web/dist
# Smoke test without a shell: node:sqlite and the MCP SDK resolve in the final image.
RUN ["/usr/local/bin/node", "-e", "Promise.all([import('node:sqlite'), import('@modelcontextprotocol/sdk/server/mcp.js')]).then(() => console.log('node', process.version, 'ok'))"]
USER 65532:0
EXPOSE 8080
# For plain Docker/Podman (Kubernetes uses the probes in the manifests). No shell needed.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["/usr/local/bin/node", "-e", "fetch('http://127.0.0.1:8080/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
VOLUME ["/data"]
ENTRYPOINT ["/usr/local/bin/node", "src/server.js"]
