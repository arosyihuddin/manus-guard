#!/usr/bin/env bash
set -euo pipefail

SERVICE_NAME="manus-guard.service"
PROJECT_DIR="/home/era/Documents/Rosik/manus-guard"

cd "$PROJECT_DIR"

cmd="${1:-help}"

case "$cmd" in
  install)
    systemctl --user daemon-reload
    systemctl --user enable --now "$SERVICE_NAME"
    loginctl enable-linger "$USER" 2>/dev/null || true
    echo "[OK] $SERVICE_NAME diaktifkan dan dijalankan di background."
    systemctl --user status "$SERVICE_NAME" --no-pager
    ;;
  start)
    systemctl --user start "$SERVICE_NAME"
    echo "[OK] $SERVICE_NAME dijalankan."
    ;;
  stop)
    systemctl --user stop "$SERVICE_NAME"
    echo "[OK] $SERVICE_NAME dihentikan."
    ;;
  restart)
    systemctl --user restart "$SERVICE_NAME"
    echo "[OK] $SERVICE_NAME di-restart."
    ;;
  status)
    systemctl --user status "$SERVICE_NAME" --no-pager
    ;;
  logs)
    journalctl --user -u "$SERVICE_NAME" -f -n 50
    ;;
  dev)
    echo "[DEV] Menghentikan service background (jika aktif) dan menjalankan mode dev..."
    systemctl --user stop "$SERVICE_NAME" 2>/dev/null || true
    exec bun --watch run src/index.ts
    ;;
  uninstall)
    systemctl --user disable --now "$SERVICE_NAME" 2>/dev/null || true
    echo "[OK] $SERVICE_NAME dimatikan dan dihapus dari startup."
    ;;
  *)
    cat <<EOF
Penggunaan: ./guard.sh <perintah>

Perintah yang tersedia:
  install    Aktifkan auto-start systemd + linger & jalankan di background
  start      Jalankan service background
  stop       Hentikan service background
  restart    Restart service (misal setelah edit sandboxes.json / .env)
  status     Cek status service
  logs       Pantau log real-time (journalctl)
  dev        Stop service sementara & jalankan mode dev (bun --watch)
  uninstall  Matikan service & hapus dari auto-start
EOF
    ;;
esac
