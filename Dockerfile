# syntax=docker/dockerfile:1
# Lumen Run. Aura is the prebuilt nightly tarball ./run.sh already
# downloads (sha256-checked). Node is the official linux tarball, not an
# npm install. CA certificates are installed because Aura's OpenSSL reads
# /usr/lib/ssl/certs. linux/amd64 and linux/arm64.

ARG BUILDPLATFORM
ARG TARGETARCH
ARG NODE_VERSION=22.23.5

# curl is its own layer, so a later nightly checksum does not reinstall it.
# The tarballs live in a cache mount and are fetched again only when the
# published checksum changes.
FROM --platform=$BUILDPLATFORM debian:bookworm-slim AS fetch-tools
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*

FROM fetch-tools AS fetch-amd64
ARG AURA_SHA_AMD64=
ARG NODE_VERSION
RUN --mount=type=cache,target=/dl,sharing=locked \
    set -eu; \
    aura=aura-nightly-linux-x86_64.tar.gz; \
    node=node-v${NODE_VERSION}-linux-x64.tar.gz; \
    base=https://github.com/cybrid-systems/aura/releases/download/nightly; \
    curl -fsSL --retry 5 --max-time 60 -o /tmp/aura.sha256 "$base/$aura.sha256"; \
    want="$(awk 'NF { print $1; exit }' /tmp/aura.sha256)"; \
    test -n "$want"; \
    if [ -n "$AURA_SHA_AMD64" ] && [ "$AURA_SHA_AMD64" != "$want" ]; then \
      echo "warning: the pinned Aura $AURA_SHA_AMD64 is no longer published; the release now publishes $want" >&2; \
      echo "warning: the image holds the published build; the pin moves in the nightly job" >&2; \
    fi; \
    got=""; \
    if [ -f "/dl/$aura" ]; then got="$(sha256sum "/dl/$aura" | awk '{print $1}')"; fi; \
    if [ "$got" != "$want" ]; then \
      curl -fL --retry 5 --retry-delay 2 --max-time 300 -o "/dl/$aura.partial" "$base/$aura"; \
      mv "/dl/$aura.partial" "/dl/$aura"; \
      got="$(sha256sum "/dl/$aura" | awk '{print $1}')"; \
      test "$got" = "$want"; \
    fi; \
    if [ ! -s "/dl/$node" ]; then \
      curl -fL --retry 5 --retry-delay 2 --max-time 300 -o "/dl/$node.partial" "https://nodejs.org/dist/v${NODE_VERSION}/$node"; \
      mv "/dl/$node.partial" "/dl/$node"; \
    fi; \
    mkdir -p /opt/aura /out; \
    tar -xzf "/dl/$aura" -C /opt/aura --strip-components=1; \
    tar -xzf "/dl/$node" -C /out --strip-components=1 "node-v${NODE_VERSION}-linux-x64/bin/node"; \
    test -x /opt/aura/bin/aura; \
    test -x /opt/aura/rt/ld.so; \
    test -x /out/bin/node

FROM fetch-tools AS fetch-arm64
ARG AURA_SHA_ARM64=
ARG NODE_VERSION
RUN --mount=type=cache,target=/dl,sharing=locked \
    set -eu; \
    aura=aura-nightly-linux-arm64.tar.gz; \
    node=node-v${NODE_VERSION}-linux-arm64.tar.gz; \
    base=https://github.com/cybrid-systems/aura/releases/download/nightly; \
    curl -fsSL --retry 5 --max-time 60 -o /tmp/aura.sha256 "$base/$aura.sha256"; \
    want="$(awk 'NF { print $1; exit }' /tmp/aura.sha256)"; \
    test -n "$want"; \
    if [ -n "$AURA_SHA_ARM64" ] && [ "$AURA_SHA_ARM64" != "$want" ]; then \
      echo "warning: the pinned Aura $AURA_SHA_ARM64 is no longer published; the release now publishes $want" >&2; \
      echo "warning: the image holds the published build; the pin moves in the nightly job" >&2; \
    fi; \
    got=""; \
    if [ -f "/dl/$aura" ]; then got="$(sha256sum "/dl/$aura" | awk '{print $1}')"; fi; \
    if [ "$got" != "$want" ]; then \
      curl -fL --retry 5 --retry-delay 2 --max-time 300 -o "/dl/$aura.partial" "$base/$aura"; \
      mv "/dl/$aura.partial" "/dl/$aura"; \
      got="$(sha256sum "/dl/$aura" | awk '{print $1}')"; \
      test "$got" = "$want"; \
    fi; \
    if [ ! -s "/dl/$node" ]; then \
      curl -fL --retry 5 --retry-delay 2 --max-time 300 -o "/dl/$node.partial" "https://nodejs.org/dist/v${NODE_VERSION}/$node"; \
      mv "/dl/$node.partial" "/dl/$node"; \
    fi; \
    mkdir -p /opt/aura /out; \
    tar -xzf "/dl/$aura" -C /opt/aura --strip-components=1; \
    tar -xzf "/dl/$node" -C /out --strip-components=1 "node-v${NODE_VERSION}-linux-arm64/bin/node"; \
    test -x /opt/aura/bin/aura; \
    test -x /opt/aura/rt/ld.so; \
    test -x /out/bin/node

FROM fetch-${TARGETARCH} AS fetched

FROM debian:bookworm-slim AS kernel-build
RUN apt-get update \
 && apt-get install -y --no-install-recommends gcc libc6-dev \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY kernel ./kernel
COPY scripts/build-kernel.sh ./scripts/build-kernel.sh
RUN bash scripts/build-kernel.sh

FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=fetched /out/bin/node /usr/local/bin/node
COPY --from=fetched /opt/aura /opt/aura
COPY --from=kernel-build /src/out/kernel /opt/lumen-run/out/kernel
ENV PATH="/opt/aura/bin:/usr/local/bin:${PATH}" \
    AURA_SANDBOX=off \
    AURA_RUNNER_BIND=0.0.0.0 \
    AURA_RUNNER_WEB=8080 \
    AURA_RUNNER_PORT=8765 \
    SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
LABEL org.opencontainers.image.title="Lumen Run" \
      org.opencontainers.image.source="https://github.com/cybrid-systems/aura-runner" \
      org.opencontainers.image.description="Lumen Run, using the prebuilt Aura nightly."
WORKDIR /opt/lumen-run
COPY docker/entrypoint.sh /usr/local/bin/lumen-entrypoint
COPY aura.toml ./aura.toml
COPY core ./core
COPY lib ./lib
COPY web ./web
COPY bridge ./bridge
RUN chmod 755 /usr/local/bin/lumen-entrypoint /usr/local/bin/node
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/lumen-entrypoint"]
