#!/usr/bin/env bash
set -euo pipefail

SERVICE_NAME="manus-guard.service"
UNIT_FILE="$HOME/.config/systemd/user/$SERVICE_NAME"

systemctl --user disable --now "$SERVICE_NAME" 2>/dev/null || true

if [ -f "$UNIT_FILE" ]; then
  rm -f "$UNIT_FILE"
  echo "[OK] File unit $UNIT_FILE dihapus."
fi

systemctl --user daemon-reload
systemctl --user reset-failed 2>/dev/null || true

echo "[OK] $SERVICE_NAME berhasil di-uninstall dan dihentikan."
