# syntax=docker/dockerfile:1.7
#
# VS Code workspace for the Coding Lab: VS Code itself, served to the browser
# (OpenVSCode Server), with the toolchains a learner needs already installed
# and every lesson's code waiting as folders.
#
# ┌──────────────────────────────────────────────────────────────────────────┐
# │ DEVELOPER MACHINES ONLY.                                                 │
# │ This is ONE shared workspace with a terminal, full network access and    │
# │ no login. That is right for a single developer on their own machine,     │
# │ bound to localhost. It is NOT a multi-user service: per-learner          │
# │ workspaces need accounts, isolation and quotas, and are not built.       │
# └──────────────────────────────────────────────────────────────────────────┘
#
# Build context is the repository root. Run `npm run workspace:export` first:
# it generates infrastructure/docker/workspace/lessons from the curriculum.
FROM gitpod/openvscode-server:latest

ARG JAVA_FEATURE=25

USER root
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git maven python3 python3-pip python3-venv nodejs npm unzip \
 && rm -rf /var/lib/apt/lists/*

# The same JDK line the sandbox runs, so lesson code behaves identically in both.
# (maven pulls in the distribution's own JDK; JAVA_HOME and PATH select this one.)
RUN arch="$(dpkg --print-architecture)" \
 && case "$arch" in amd64) jarch=x64 ;; arm64) jarch=aarch64 ;; *) echo "unsupported architecture: $arch" >&2; exit 1 ;; esac \
 && curl -fsSL -o /tmp/jdk.tar.gz "https://api.adoptium.net/v3/binary/latest/${JAVA_FEATURE}/ga/linux/${jarch}/jdk/hotspot/normal/eclipse" \
 && mkdir -p /opt/jdk \
 && tar -xzf /tmp/jdk.tar.gz -C /opt/jdk --strip-components=1 \
 && rm /tmp/jdk.tar.gz \
 && /opt/jdk/bin/java -version
ENV JAVA_HOME=/opt/jdk \
    PATH=/opt/jdk/bin:${PATH}

USER openvscode-server

# Java language support and debugger, from the Open VSX registry.
RUN ${OPENVSCODE_SERVER_ROOT}/bin/openvscode-server --install-extension redhat.java --install-extension vscjava.vscode-java-debug

COPY --chown=openvscode-server:openvscode-server infrastructure/docker/workspace/settings.json /home/workspace/.openvscode-server/data/Machine/settings.json
COPY --chown=openvscode-server:openvscode-server infrastructure/docker/workspace/lessons /home/workspace/lessons
# The learner's own projects live here, on a volume, so they survive rebuilds.
# The lesson folders above are a fresh copy from every image, so they always match the curriculum.
RUN mkdir -p /home/workspace/projects

EXPOSE 3000
# The image's entrypoint starts the server on 0.0.0.0:3000 without a connection token;
# these arguments put it under /workspace so it can share an origin with the site.
CMD ["--server-base-path", "/workspace"]
