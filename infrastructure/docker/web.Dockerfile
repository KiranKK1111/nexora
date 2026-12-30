# syntax=docker/dockerfile:1
#
# Nexora web — Next.js static export served by unprivileged nginx.
#
# Build context is the REPOSITORY ROOT (the build needs the whole npm workspace
# plus curricula/):
#
#   docker build -f infrastructure/docker/web.Dockerfile -t nexora-web .
#
# Requires BuildKit (the default builder in Docker 23+, and what
# docker/build-push-action uses) for the cache mount below.

ARG NODE_VERSION=24
ARG NGINX_TAG=stable-alpine

# ------------------------------------------------------------------------------
# 1) manifests — only the package.json files, with their directory layout.
#
# `npm ci` in a workspace needs every workspace's package.json. Listing them one
# by one breaks the build each time a package is added, so this stage derives
# them. The stage itself re-runs when any source file changes, but its OUTPUT
# only changes when a manifest changes - and BuildKit keys the next stage's COPY
# on that output's content. Result: the expensive `npm ci` layer stays cached
# across ordinary code and lesson edits.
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
# 2) deps — install exactly what the lockfile says.
# ------------------------------------------------------------------------------
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /repo
COPY --from=manifests /out/ ./
# The cache mount keeps npm's download cache between builds without baking it
# into a layer.
RUN --mount=type=cache,target=/root/.npm,sharing=locked \
    npm ci --no-audit --no-fund

# ------------------------------------------------------------------------------
# 3) build — static export into apps/web/out, then pre-compress it.
# ------------------------------------------------------------------------------
FROM deps AS build

# GNU gzip: BusyBox gzip in Alpine does not reliably honour compression levels.
RUN apk add --no-cache gzip

COPY tsconfig.base.json ./
COPY packages ./packages
COPY curricula ./curricula
# The web build post-processes its export with scripts/flatten-segment-files.mjs.
COPY scripts ./scripts
COPY apps/web ./apps/web

# NEXT_PUBLIC_* values are compiled INTO the JavaScript bundle. Changing them
# means rebuilding the image; they cannot be changed at container start.
#   NEXT_PUBLIC_SANDBOX_URL  same-origin path the ingress routes to the gateway
#   NEXT_PUBLIC_SITE_URL     canonical public origin (metadata, sitemap, OG tags)
ARG NEXT_PUBLIC_SANDBOX_URL=/api/sandbox
ARG NEXT_PUBLIC_SITE_URL=http://localhost:8080
ENV NEXT_PUBLIC_SANDBOX_URL=${NEXT_PUBLIC_SANDBOX_URL} \
    NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXORA_BUILD_WORKERS=2 \
    NODE_OPTIONS=--max-old-space-size=1536 \
    NODE_ENV=production

RUN npm run build:web \
 && test -f apps/web/out/index.html \
 && test -f apps/web/out/404.html

# Pre-compress text assets once, at maximum level, so nginx (gzip_static) serves
# them with zero CPU per request. -k keeps the original for clients without
# gzip; -n omits the timestamp so identical input gives identical output.
# Files of 1 KiB or less are skipped: compressing them saves nothing.
RUN find apps/web/out -type f -size +1k \
      \( -name '*.html' -o -name '*.css' -o -name '*.js' -o -name '*.mjs' \
         -o -name '*.json' -o -name '*.svg' -o -name '*.txt' -o -name '*.xml' \
         -o -name '*.webmanifest' \) \
      -exec gzip -9 -k -n {} +

# ------------------------------------------------------------------------------
# 4) runtime — nginx, the static files, the config. Nothing else: no Node,
#    no package manager cache, no source code.
# ------------------------------------------------------------------------------
FROM nginxinc/nginx-unprivileged:${NGINX_TAG} AS runtime

# Re-declared: an ARG defined before the first FROM is only visible in FROM lines.
ARG NGINX_TAG
ARG VERSION=dev
ARG REVISION=unknown
ARG SOURCE_URL=https://github.com/OWNER/nexora
LABEL org.opencontainers.image.title="nexora-web" \
      org.opencontainers.image.description="Nexora learning platform - static site served by unprivileged nginx" \
      org.opencontainers.image.source="${SOURCE_URL}" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.base.name="docker.io/nginxinc/nginx-unprivileged:${NGINX_TAG}"

# Drop the base image's sample pages so nothing but the export is served.
USER root
RUN rm -rf /usr/share/nginx/html/*

# Files are owned by root and only readable by the nginx user (uid 101): a
# compromised worker process cannot rewrite the site or its own configuration.
COPY infrastructure/docker/nginx/nginx.conf            /etc/nginx/nginx.conf
COPY infrastructure/docker/nginx/default.conf          /etc/nginx/conf.d/default.conf
COPY infrastructure/docker/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /repo/apps/web/out/                  /usr/share/nginx/html/

# Numeric uid so Kubernetes can verify `runAsNonRoot` without trusting a name.
USER 101:101
EXPOSE 8080

# nginx treats SIGQUIT as "finish in-flight requests, then exit".
STOPSIGNAL SIGQUIT

# Used by `docker run` / docker compose. Kubernetes ignores HEALTHCHECK and uses
# the probes in the Deployment instead.
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1

# Start nginx directly instead of through the base image's entrypoint scripts:
# they try to edit files under /etc/nginx, which is pointless here and noisy on
# a read-only root filesystem.
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]
