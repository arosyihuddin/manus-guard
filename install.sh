#!/usr/bin/env bash
set -euo pipefail

SERVICE_NAME="manus-guard.service"
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UNIT_DIR="$HOME/.config/systemd/user"
UNIT_FILE="$UNIT_DIR/$SERVICE_NAME"
BUN_BIN="$(command -v bun || true)"

if [ -z "$BUN_BIN" ]; then
  echo "[ERROR] bun tidak ditemukan di PATH. Pastikan bun sudah terinstall."
  exit 1
fi

if [ ! -f "$PROJECT_DIR/.env" ]; then
  echo "[WARN] File .env belum ada, menyalin dari .env.example..."
  cp "$PROJECT_DIR/.env.example" "$PROJECT_DIR/.env"
  echo "[INFO] Isi bearerToken masing-masing sandbox di $PROJECT_DIR/sandboxes.json lalu jalankan ulang ./install.sh"
  exit 1
fi

mkdir -p "$UNIT_DIR"

cat > "$UNIT_FILE" <<EOF
[Unit]
Description=Manus Sandbox VNC Keep-Alive & Auto-Wake Guard
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$PROJECT_DIR
EnvironmentFile=$PROJECT_DIR/.env
ExecStart=$BUN_BIN run src/index.ts
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now "$SERVICE_NAME"
loginctl enable-linger "$USER" 2>/dev/null || true

echo "[OK] $SERVICE_NAME berhasil di-install dan berjalan di background."
echo "     Pantau log : journalctl --user -u $SERVICE_NAME -f"
echo "     Cek status : systemctl --user status $SERVICE_NAME"
