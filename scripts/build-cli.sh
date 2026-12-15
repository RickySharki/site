#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="${1:-$ROOT_DIR/dist}"
CLI_DIR="$DIST_DIR/cli"
ASSETS_DIR="$DIST_DIR/assets"
VERSION="${WUSE_VERSION:-0.3.0}"
COMMIT="${GITHUB_SHA:-$(git -C "$ROOT_DIR" rev-parse --short HEAD 2>/dev/null || echo dev)}"
COMMIT="${COMMIT:0:7}"
DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

TARGETS=(
  "darwin/arm64"
  "darwin/amd64"
  "linux/amd64"
  "linux/arm64"
)

rm -rf "$CLI_DIR"
mkdir -p "$CLI_DIR" "$ASSETS_DIR"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

checksum_cmd() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$@"
  else
    shasum -a 256 "$@"
  fi
}

: > "$CLI_DIR/checksums.txt"

for target in "${TARGETS[@]}"; do
  GOOS="${target%/*}"
  GOARCH="${target#*/}"
  stage="$TMP_DIR/${GOOS}-${GOARCH}"
  mkdir -p "$stage"

  echo "Building wuse ${VERSION} for ${GOOS}/${GOARCH}..."
  (
    cd "$ROOT_DIR/cli"
    CGO_ENABLED=0 GOOS="$GOOS" GOARCH="$GOARCH" go build \
      -trimpath \
      -ldflags="-s -w -X main.version=${VERSION} -X main.commit=${COMMIT} -X main.date=${DATE}" \
      -o "$stage/wuse" .
  )

  # Build content-addressed archive into assets/ (retained across deploys via shared/assets)
  # and hardlink a stable alias into cli/ for direct manual download links.
  tmp_archive="$TMP_DIR/wuse-${GOOS}-${GOARCH}.tar.gz"
  tar -czf "$tmp_archive" -C "$stage" wuse
  sha="$(checksum_cmd "$tmp_archive" | awk '{ print $1 }')"
  short_sha="${sha:0:10}"

  immutable_name="wuse-${VERSION}-${short_sha}-${GOOS}-${GOARCH}.tar.gz"
  stable_name="wuse-${GOOS}-${GOARCH}.tar.gz"

  mv "$tmp_archive" "$ASSETS_DIR/$immutable_name"
  ln -f "$ASSETS_DIR/$immutable_name" "$CLI_DIR/$stable_name"
  printf '%s  assets/%s\n' "$sha" "$immutable_name" >> "$CLI_DIR/checksums.txt"
done

echo "Built wuse-cli artifacts in $CLI_DIR (immutable archives in $ASSETS_DIR):"
ls -lh "$CLI_DIR"
cat "$CLI_DIR/checksums.txt"
