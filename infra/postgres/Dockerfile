# PostGIS + pgvector for amd64 and arm64 (Apple Silicon).
#
# Build pgvector from source so the .so matches the image arch.
# Avoid apt postgresql-16-pgvector — it can break pg_trgm.
#
# Pin FROM to TARGETPLATFORM so Docker Desktop does not reuse a cached
# linux/amd64 postgis layer when building linux/arm64. Default so
# testcontainers (no BuildKit TARGETPLATFORM) still builds on CI.
ARG TARGETPLATFORM=linux/amd64
FROM --platform=$TARGETPLATFORM postgis/postgis:16-3.4

ARG PGVECTOR_REF=v0.8.0
# Pin Debian indexes. deb.debian.org/security regularly 404s mid-transition
# (libssl1.1_1.1.1w-0+deb11u8 vanished from Fastly while Packages still listed it).
ARG DEBIAN_SNAPSHOT=20260801T000000Z

RUN set -eux; \
  . /etc/os-release; \
  echo 'Acquire::Check-Valid-Until "false";' > /etc/apt/apt.conf.d/99snapshot; \
  echo 'Acquire::Retries "5";' > /etc/apt/apt.conf.d/80retries; \
  # Pin Debian + security only. PGDG archived bullseye on 2026-08-31, so the
  # live bullseye-pgdg suite 404s. postgresql-server-dev-16 stays on the archive.
  for f in /etc/apt/sources.list.d/*; do \
    [ -e "$f" ] || continue; \
    case "$f" in *pgdg*) ;; *) rm -f "$f" ;; esac; \
  done; \
  if [ -f /etc/apt/sources.list.d/pgdg.list ]; then \
    sed -i 's|https\?://apt.postgresql.org/pub/repos/apt|https://apt-archive.postgresql.org/pub/repos/apt|g; s|bullseye-pgdg|bullseye-pgdg|g' /etc/apt/sources.list.d/pgdg.list; \
  fi; \
  for f in /etc/apt/sources.list.d/*pgdg*; do \
    [ -e "$f" ] || continue; \
    sed -i 's|https\?://apt.postgresql.org/pub/repos/apt|https://apt-archive.postgresql.org/pub/repos/apt|g' "$f"; \
  done; \
  printf '%s\n' \
    "deb [check-valid-until=no] http://snapshot.debian.org/archive/debian/${DEBIAN_SNAPSHOT} ${VERSION_CODENAME} main" \
    "deb [check-valid-until=no] http://snapshot.debian.org/archive/debian-security/${DEBIAN_SNAPSHOT} ${VERSION_CODENAME}-security main" \
    > /etc/apt/sources.list; \
  apt_ok=0; \
  for i in 1 2 3 4 5; do \
    apt-get update; \
    if apt-get install -y --no-install-recommends --fix-missing \
        build-essential \
        ca-certificates \
        git \
        postgresql-server-dev-16; then \
      apt_ok=1; \
      break; \
    fi; \
    echo "apt install failed (attempt ${i}); retrying"; \
    sleep $((i * 4)); \
  done; \
  test "${apt_ok}" = 1; \
  git clone --depth 1 --branch "${PGVECTOR_REF}" https://github.com/pgvector/pgvector.git /tmp/pgvector; \
  make -C /tmp/pgvector OPTFLAGS="" with_llvm=no; \
  make -C /tmp/pgvector OPTFLAGS="" with_llvm=no install; \
  rm -rf /tmp/pgvector; \
  apt-get purge -y --auto-remove build-essential git postgresql-server-dev-16; \
  rm -rf /var/lib/apt/lists/*
