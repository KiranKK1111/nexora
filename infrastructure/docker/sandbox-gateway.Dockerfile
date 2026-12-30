# syntax=docker/dockerfile:1
#
# Nexora sandbox gateway — stateless Node.js HTTP service.
#
# Build context is the REPOSITORY ROOT:
#
#   docker build -f infrastructure/docker/sandbox-gateway.Dockerfile \
#     -t nexora-sandbox-gateway .
#
# Targets:
#   production    (default, last stage) what runs in Kubernetes: Node + one file.
#   local-docker  developer machines only; adds the Docker CLI for RUNNER=docker
#                 (see infrastructure/docker/docker-compose.yml).

ARG NODE_VERSION=24

# ------------------------------------------------------------------------------
# 1) manifests — only the package.json files (see web.Dockerfile for why).
# ------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS manifests
WORKDIR /src
COPY package.json package-lock.json ./
COPY apps ./apps
COPY packages ./packages
RUN mkdir /out \
 && cp package.json package-lock.json /out/ \
 && find apps packages -mindepth 2 -maxdepth 2 -name package.json \
      -exec sh -c 'mkdir -p "/out/$(dirname "$1")" && cp "$1" "/out/$1"' _ {} \;

# ------------------------------------------------------------------------------
# 2) deps — identical to the web image's deps stage, so both builds share it.
# ------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /repo
COPY --from=manifests /out/ ./
RUN --mount=type=cache,target=/root/.npm,sharing=locked \
    npm ci --no-audit --no-fund

# ------------------------------------------------------------------------------
# 3) build — esbuild bundles the service and its dependencies into one file.
# ------------------------------------------------------------------------------
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages ./packages
COPY apps/sandbox-gateway ./apps/sandbox-gateway
RUN npm run build -w @nexora/sandbox-gateway \
 && test -s apps/sandbox-gateway/dist/server.mjs

# ------------------------------------------------------------------------------
# 4) runtime-base — shared by both runtime targets.
#    The bundle is self-contained: no node_modules, no package.json, no source.
# ------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS runtime-base
ENV NODE_ENV=production \
    PORT=8787
WORKDIR /app
# Owned by root, read-only for the service user: the process cannot modify
# its own code.
COPY --from=build /repo/apps/sandbox-gateway/dist/server.mjs ./dist/server.mjs
EXPOSE 8787

# Node itself performs the check, so no curl/wget has to be installed.
# Kubernetes ignores HEALTHCHECK and uses the Deployment's probes.
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+(process.env.BASE_PATH||'')+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

# ------------------------------------------------------------------------------
# 5a) local-docker — DEVELOPER MACHINES ONLY. Never deploy this target.
#     RUNNER=docker starts sandbox containers through the host's Docker daemon.
#     The CLI is included in case the gateway shells out to `docker`; if it
#     speaks to the socket directly, the CLI is simply unused.
# ------------------------------------------------------------------------------
FROM runtime-base AS local-docker
RUN apk add --no-cache docker-cli
ENTRYPOINT ["node", "dist/server.mjs"]

# ------------------------------------------------------------------------------
# 5b) production — the default target (last stage in the file).
# ------------------------------------------------------------------------------
FROM runtime-base AS production

ARG VERSION=dev
ARG REVISION=unknown
ARG SOURCE_URL=https://github.com/OWNER/nexora
LABEL org.opencontainers.image.title="nexora-sandbox-gateway" \
      org.opencontainers.image.description="Nexora sandbox gateway - runs learner code as isolated Kubernetes Jobs" \
      org.opencontainers.image.source="${SOURCE_URL}" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.base.name="docker.io/library/node:24-alpine"

# The `node` user that ships with the image, by number, so Kubernetes can verify
# `runAsNonRoot` without having to trust a user name.
USER 1000:1000

# Exec form: node is PID 1 and receives SIGTERM directly, which is what lets
# the service drain in-flight executions before it exits.
ENTRYPOINT ["node", "dist/server.mjs"]
