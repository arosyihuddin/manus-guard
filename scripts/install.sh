#!/usr/bin/env bash
set -Eeuo pipefail

REPOSITORY="arosyihuddin/manus-guard"
BRANCH="main"
MARKER=".manus-guard-managed"
TEMP_DIR=""

log() {
  printf '[Manus Guard] %s\n' "$*"
}

fail() {
  printf '[Manus Guard] ERROR: %s\n' "$*" >&2
  exit 1
}

cleanup() {
  if [[ -n "$TEMP_DIR" && -d "$TEMP_DIR" ]]; then
    rm -rf -- "$TEMP_DIR"
  fi
}
trap cleanup EXIT

if [[ -z "${HOME:-}" || "$HOME" == "/" ]]; then
  fail "HOME tidak valid."
fi

INSTALL_DIR="$HOME/.local/share/manus-guard"

for command_name in curl tar bun; do
  command -v "$command_name" >/dev/null 2>&1 || fail "Perintah '$command_name' tidak ditemukan."
done

TEMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/manus-guard-install.XXXXXX")"
ARCHIVE="$TEMP_DIR/source.tar.gz"
SOURCE_DIR="$TEMP_DIR/source"
mkdir -p "$SOURCE_DIR"

ARCHIVE_URL="https://codeload.github.com/$REPOSITORY/tar.gz/refs/heads/$BRANCH"
log "Mengunduh source dari GitHub..."
curl --fail --silent --show-error --location --retry 3 "$ARCHIVE_URL" -o "$ARCHIVE"
tar -xzf "$ARCHIVE" --strip-components=1 -C "$SOURCE_DIR"

[[ -f "$SOURCE_DIR/install.sh" && -f "$SOURCE_DIR/src/index.ts" && -f "$SOURCE_DIR/.env.example" ]] ||
  fail "Arsip GitHub tidak berisi struktur project yang diharapkan."

if [[ -e "$INSTALL_DIR" || -L "$INSTALL_DIR" ]]; then
  [[ ! -L "$INSTALL_DIR" ]] || fail "Direktori instalasi tidak boleh berupa symbolic link: $INSTALL_DIR"
  [[ -d "$INSTALL_DIR" ]] || fail "Path instalasi sudah ada tetapi bukan direktori: $INSTALL_DIR"
  [[ -f "$INSTALL_DIR/$MARKER" ]] ||
    fail "Direktori $INSTALL_DIR sudah ada dan bukan instalasi yang dikelola installer ini. Pindahkan atau backup direktori tersebut terlebih dahulu."
else
  mkdir -p "$(dirname "$INSTALL_DIR")"
  mkdir -p "$INSTALL_DIR"
fi

log "Memasang atau memperbarui source di $INSTALL_DIR..."
cp -a "$SOURCE_DIR/." "$INSTALL_DIR/"
touch "$INSTALL_DIR/$MARKER"

CONFIG_CREATED=0
if [[ ! -f "$INSTALL_DIR/.env" ]]; then
  cp "$INSTALL_DIR/.env.example" "$INSTALL_DIR/.env"
  chmod 600 "$INSTALL_DIR/.env"
  CONFIG_CREATED=1
  log "Membuat .env dari template."
fi

if [[ ! -f "$INSTALL_DIR/sandboxes.json" ]]; then
  cat > "$INSTALL_DIR/sandboxes.json" <<'JSON'
[
  {
    "name": "sandbox-1",
    "sessionId": "YOUR_MANUS_SESSION_ID",
    "host": "YOUR_SANDBOX_HOST",
    "bearerToken": "YOUR_SANDBOX_BEARER_TOKEN",
    "enabled": true
  }
]
JSON
  chmod 600 "$INSTALL_DIR/sandboxes.json"
  CONFIG_CREATED=1
  log "Membuat template sandboxes.json."
fi

chmod 600 "$INSTALL_DIR/.env" "$INSTALL_DIR/sandboxes.json"

if [[ "$CONFIG_CREATED" -eq 1 ]]; then
  log "Source berhasil disiapkan. Lengkapi konfigurasi terlebih dahulu:"
  printf '\n  %s/.env\n  %s/sandboxes.json\n\n' "$INSTALL_DIR" "$INSTALL_DIR"
  log "Setelah konfigurasi valid, jalankan one-liner installer yang sama lagi."
  exit 0
fi

log "Memvalidasi konfigurasi sandbox..."
if ! SANDBOXES_FILE="$INSTALL_DIR/sandboxes.json" bun -e '
  const file = Bun.env.SANDBOXES_FILE;
  const sandboxes = await Bun.file(file).json();
  if (!Array.isArray(sandboxes) || sandboxes.length === 0) {
    throw new Error("sandboxes.json harus berupa array yang berisi minimal satu sandbox.");
  }
  const enabled = sandboxes.filter((sandbox) => sandbox?.enabled !== false);
  if (enabled.length === 0) throw new Error("Minimal satu sandbox harus aktif.");
  for (const [index, sandbox] of enabled.entries()) {
    for (const key of ["name", "sessionId", "host", "bearerToken"]) {
      const value = sandbox?.[key];
      if (typeof value !== "string" || !value.trim() || value.includes("YOUR_")) {
        throw new Error(`Konfigurasi sandbox aktif ke-${index + 1}: ${key} belum valid.`);
      }
    }
  }
'; then
  fail "Konfigurasi sandboxes.json belum valid. Periksa kembali nilainya."
fi

command -v systemctl >/dev/null 2>&1 || fail "systemctl tidak ditemukan; installer ini membutuhkan systemd."

log "Menjalankan setup systemd service..."
bash "$INSTALL_DIR/install.sh"
log "Instalasi/update selesai."
