# Manus Guard

Manus Guard menjaga service tetap aktif dan mengelola koneksi Socket.IO/VNC untuk setiap sandbox. Jika koneksi VNC terputus, Guard mempertahankan status disconnected dan menunggu perintah reconnect manual.

> **Catatan:** Proyek ini membutuhkan akun/sesi Manus yang valid. Bearer token disimpan lokal di sandboxes.json; jangan pernah commit atau membagikan file tersebut.

## Requirements

- Linux dengan systemd user services.
- [Bun](https://bun.sh/) versi 1.4 atau lebih baru.
- curl dan tar.

## Install (one-liner)

Jalankan perintah berikut di terminal:

    curl -fsSL https://raw.githubusercontent.com/arosyihuddin/manus-guard/main/scripts/install.sh | bash

Installer mengunduh source tanpa git clone, memasangnya ke ~/.local/share/manus-guard, serta mempertahankan .env dan sandboxes.json saat update.

## Konfigurasi pertama kali

Lengkapi file berikut:

- ~/.local/share/manus-guard/.env
- ~/.local/share/manus-guard/sandboxes.json

Contoh sandboxes.json:

    [
      {
        "name": "sandbox-1",
        "sessionId": "YOUR_MANUS_SESSION_ID",
        "host": "YOUR_SANDBOX_HOST",
        "bearerToken": "YOUR_SANDBOX_BEARER_TOKEN",
        "enabled": true
      }
    ]

Setiap sandbox harus memiliki name, sessionId, host, dan bearerToken. Properti enabled opsional; gunakan false untuk menonaktifkan sandbox tersebut.

Pastikan file konfigurasi hanya dapat dibaca oleh user Anda:

    chmod 600 ~/.local/share/manus-guard/sandboxes.json
    chmod 600 ~/.local/share/manus-guard/.env

Setelah konfigurasi lengkap, jalankan one-liner installer sekali lagi.

## Cara kerja

1. Saat service dimulai, Guard mencoba menghubungkan setiap sandbox yang enabled.
2. Jika sandbox masih running, Guard tidak memanggil startSandbox lagi.
3. Jika sandbox tidak running, Guard meminta aktivasi lalu menunggu statusnya.
4. Jika VNC terputus, status berubah menjadi disconnected; Guard tidak melakukan reconnect otomatis.
5. Guard tetap berjalan dan menerima perintah reconnect kapan saja.

## Perintah

Jalankan dari direktori instalasi ~/.local/share/manus-guard:

    # Lihat status koneksi seluruh sandbox
    bun run src/index.ts status

    # Reconnect satu sandbox
    bun run src/index.ts reconnect sandbox-1

    # Reconnect semua sandbox yang enabled
    bun run src/index.ts reconnect --all

Perintah reconnect hanya mengirim instruksi ke Guard yang sedang berjalan. Jika Guard belum aktif, jalankan service terlebih dahulu.

Alternatif melalui helper:

    ./guard.sh start
    ./guard.sh sandboxes
    ./guard.sh reconnect sandbox-1
    ./guard.sh reconnect --all
    ./guard.sh logs
    ./guard.sh stop

## Service management

    ./guard.sh install
    ./guard.sh start
    ./guard.sh status
    ./guard.sh restart
    ./guard.sh stop
    ./guard.sh logs
    ./guard.sh uninstall

install mengaktifkan auto-start systemd user service dan linger. status memeriksa service systemd, sedangkan sandboxes memeriksa status koneksi sandbox.

## Environment variables

| Variable | Default | Description |
| --- | ---: | --- |
| SANDBOXES_FILE | sandboxes.json | Path file konfigurasi sandbox |
| CONTROL_PORT | 47831 | Port control API lokal (loopback saja) |
| KEEPALIVE_INTERVAL_SEC | 25 | Interval FramebufferUpdateRequest VNC |
| VNC_DEBUG | 0 | Aktifkan log debug VNC |
| MANUS_CHAT_WEBSOCKET_URL | URL Manus | Endpoint Socket.IO Manus |
| MANUS_JOIN_TIMEOUT_SEC | 15 | Batas waktu proses join |
| MANUS_SANDBOX_START_WAIT_SEC | 5 | Jeda setelah meminta sandbox start |

## Update

Jalankan kembali installer one-liner. Source diperbarui tanpa menimpa .env dan sandboxes.json. Perubahan kode lokal di direktori instalasi dapat tertimpa.

## Uninstall

    bash ~/.local/share/manus-guard/uninstall.sh

Perintah tersebut tidak menghapus source maupun konfigurasi.

## Security

- Control API hanya bind ke 127.0.0.1, bukan interface jaringan publik.
- Jangan commit atau membagikan .env dan sandboxes.json.
- Jangan menaruh bearer token di command line, screenshot, log, atau issue publik.
- Jika token terlanjur terekspos, revoke/rotasi token tersebut.
