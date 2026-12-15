#!/usr/bin/env bash
# wuse-cli installer — downloads a standalone static binary (no Node.js, no API key)
# from an immutable release asset and verifies its SHA-256 checksum.
#
# Usage:
#   curl -fsSL https://wuse.dev/install.sh | bash
#
# Environment variables:
#   WUSE_BIN_DIR   Override install directory (default: writable PATH bin or ~/.local/bin)
#   WUSE_BASE_URL  Override download host (default: https://wuse.dev)
set -euo pipefail

BASE_URL="${WUSE_BASE_URL:-https://wuse.dev}"
BASE_URL="${BASE_URL%/}"
TMP_DIR=""
trap 'if [ -n "${TMP_DIR:-}" ]; then rm -rf "$TMP_DIR"; fi' EXIT

if [ -t 1 ] || [ -t 2 ]; then
  BOLD='\033[1m'
  GREEN='\033[0;32m'
  YELLOW='\033[0;33m'
  RED='\033[0;31m'
  CYAN='\033[0;36m'
  RESET='\033[0m'
else
  BOLD='' GREEN='' YELLOW='' RED='' CYAN='' RESET=''
fi

info() { printf "${BOLD}${CYAN}==> %s${RESET}\n" "$*"; }
ok()   { printf "${BOLD}${GREEN}✓ %s${RESET}\n" "$*"; }
warn() { printf "${BOLD}${YELLOW}! %s${RESET}\n" "$*" >&2; }
fail() { printf "${BOLD}${RED}✗ %s${RESET}\n" "$*" >&2; exit 1; }

detect_platform() {
  case "$(uname -s)" in
    Darwin) OS="darwin" ;;
    Linux)  OS="linux" ;;
    *)      fail "Unsupported OS: $(uname -s). wuse-cli supports macOS and Linux." ;;
  esac

  case "$(uname -m)" in
    x86_64|amd64)  ARCH="amd64" ;;
    arm64|aarch64) ARCH="arm64" ;;
    *)             fail "Unsupported architecture: $(uname -m). Supported: arm64, amd64." ;;
  esac
}

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{ print $1 }'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{ print $1 }'
  else
    fail "Neither sha256sum nor shasum is available to verify download integrity."
  fi
}

in_path() {
  case ":$PATH:" in
    *":$1:"*) return 0 ;;
    *) return 1 ;;
  esac
}

choose_bin_dir() {
  if [ -n "${WUSE_BIN_DIR:-}" ]; then
    printf '%s' "$WUSE_BIN_DIR"
    return
  fi

  for candidate in /opt/homebrew/bin /usr/local/bin; do
    if [ -d "$candidate" ] && [ -w "$candidate" ] && in_path "$candidate"; then
      printf '%s' "$candidate"
      return
    fi
  done

  printf '%s' "$HOME/.local/bin"
}

main() {
  detect_platform
  TMP_DIR="$(mktemp -d)"

  info "Fetching release manifest from ${BASE_URL}/cli/checksums.txt..."
  curl -fsSL "${BASE_URL}/cli/checksums.txt" -o "${TMP_DIR}/checksums.txt" \
    || fail "Failed to download ${BASE_URL}/cli/checksums.txt"

  local suffix="-${OS}-${ARCH}.tar.gz"
  local line expected rel_path
  line="$(awk -v s="$suffix" 'length($2) >= length(s) && substr($2, length($2) - length(s) + 1) == s { print $1 " " $2; exit }' "${TMP_DIR}/checksums.txt")"
  if [ -z "$line" ]; then
    fail "No release artifact found for ${OS}/${ARCH} in checksums.txt"
  fi
  expected="${line%% *}"
  rel_path="${line#* }"

  # Restrict manifest path to safe relative asset paths.
  case "$rel_path" in
    assets/wuse-*.tar.gz) ;;
    *) fail "Unexpected artifact path in checksums.txt: ${rel_path}" ;;
  esac

  local archive_file="${TMP_DIR}/wuse.tar.gz"
  info "Downloading ${rel_path}..."
  curl -fsSL "${BASE_URL}/${rel_path}" -o "$archive_file" \
    || fail "Failed to download ${BASE_URL}/${rel_path}"

  info "Verifying SHA-256 checksum..."
  local actual
  actual="$(sha256_file "$archive_file")"
  if [ "$expected" != "$actual" ]; then
    fail "Checksum mismatch for ${rel_path} (expected ${expected}, got ${actual})"
  fi
  ok "SHA-256 verified"

  tar -xzf "$archive_file" -C "$TMP_DIR" wuse
  chmod +x "${TMP_DIR}/wuse"

  local bin_dir
  bin_dir="$(choose_bin_dir)"
  mkdir -p "$bin_dir"
  mv -f "${TMP_DIR}/wuse" "${bin_dir}/wuse"
  ok "Installed wuse to ${bin_dir}/wuse"

  "${bin_dir}/wuse" version

  if ! in_path "$bin_dir"; then
    warn "${bin_dir} is not in your PATH. Add it or run directly:"
    printf '  export PATH="%s:$PATH"\n' "$bin_dir"
    printf '  %s/wuse search BYOA\n' "$bin_dir"
  else
    printf '\nTry it now:\n'
    printf '  wuse runtime probe\n'
    printf '  wuse search BYOA\n'
  fi
}

main "$@"
