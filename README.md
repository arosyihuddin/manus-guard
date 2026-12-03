# Manus Guard

Manus Guard menjaga koneksi sesi sandbox Manus melalui Socket.IO dan VNC, serta mencoba reconnect ketika koneksi terputus.

> **Catatan:** Proyek ini membutuhkan akun/sesi Manus yang valid. Bearer token disimpan lokal di `sandboxes.json`; jangan pernah commit atau membagikan file tersebut.

## Requirements

- Linux dengan systemd user services.
- [Bun](https://bun.sh/) versi 1.4 atau lebih baru.
- `curl` dan `tar`.

## Install (one-liner)

Jalankan perintah berikut di terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/arosyihuddin/manus-guard/main/scripts/install.sh | bash
```

Installer akan:

1. Mengunduh source dari GitHub tanpa melakukan `git clone`.
2. Memasang file aplikasi ke `~/.local/share/manus-guard`.
3. Membuat `.env` dan template `sandboxes.json` jika belum tersedia.
4. Mempertahankan `.env` dan `sandboxes.json` yang sudah ada saat update.
5. Jika konfigurasi sudah tersedia, memasang atau memperbarui systemd user service dan menjalankannya.

### Konfigurasi pertama kali

Pada instalasi pertama, installer hanya menyiapkan direktori dan file konfigurasi. Lengkapi file berikut:

- `~/.local/share/manus-guard/.env`
- `~/.local/share/manus-guard/sandboxes.json`

Contoh isi `sandboxes.json`:

```json
[
  {
    "name": "sandbox-1",
    "sessionId": "YOUR_MANUS_SESSION_ID",
    "host": "YOUR_SANDBOX_HOST",
    "bearerToken": "YOUR_SANDBOX_BEARER_TOKEN",
    "enabled": true
  }
]
```

Setiap sandbox harus memiliki `name`, `sessionId`, `host`, dan `bearerToken`. Properti `enabled` opsional; gunakan `false` untuk menonaktifkan sandbox tersebut.

Pastikan file konfigurasi token hanya dapat dibaca oleh user Anda:

```bash
chmod 600 ~/.local/share/manus-guard/sandboxes.json
chmod 600 ~/.local/share/manus-guard/.env
```

Setelah konfigurasi lengkap, jalankan one-liner installer yang sama sekali lagi. Installer akan memperbarui source tanpa menimpa kedua file konfigurasi, lalu memasang dan menjalankan service.

## Run manually

Untuk menjalankan langsung di terminal:

```bash
cd ~/.local/share/manus-guard
bun run start
```

Mode development dengan auto-reload:

```bash
bun run dev
```

## Service management

```bash
# Status
systemctl --user status manus-guard.service

# Follow logs
journalctl --user -u manus-guard.service -f

# Restart
systemctl --user restart manus-guard.service

# Stop
systemctl --user stop manus-guard.service

# Start
systemctl --user start manus-guard.service
```

## Configuration

Environment variables di `.env`:

| Variable | Default | Description |
| --- | ---: | --- |
| `SANDBOXES_FILE` | `sandboxes.json` | Path file konfigurasi sandbox |
| `KEEPALIVE_INTERVAL_SEC` | `25` | Interval keep-alive dalam detik |
| `RECONNECT_DELAY_SEC` | `5` | Jeda sebelum mencoba reconnect |
| `VNC_DEBUG` | `0` | Aktifkan log debug VNC |
| `MANUS_CHAT_WEBSOCKET_URL` | URL Manus | Endpoint Socket.IO Manus |
| `MANUS_JOIN_TIMEOUT_SEC` | `15` | Batas waktu proses join |
| `MANUS_SANDBOX_START_WAIT_SEC` | `5` | Jeda setelah meminta sandbox start |

## Update

Jalankan kembali perintah one-liner:

```bash
curl -fsSL https://raw.githubusercontent.com/arosyihuddin/manus-guard/main/scripts/install.sh | bash
```

Source akan diperbarui dan service akan di-restart. File `.env` dan `sandboxes.json` yang sudah ada tidak ditimpa.

> Update mengganti file aplikasi dengan versi dari branch `main`. Perubahan kode lokal di direktori instalasi dapat tertimpa. Backup perubahan lokal sebelum update.

## Uninstall

Hentikan dan hapus systemd user service:

```bash
bash ~/.local/share/manus-guard/uninstall.sh
```

Perintah tersebut tidak menghapus source maupun konfigurasi. Jika ingin menghapus semuanya setelah service dihentikan:

```bash
rm -rf ~/.local/share/manus-guard
```

## Security

- Jangan commit atau membagikan `.env` dan `sandboxes.json`.
- Installer mengunduh dan menjalankan script dari repository GitHub. Periksa script terlebih dahulu jika ingin meninjau isinya sebelum menjalankan.
- Jangan menaruh bearer token di command line, screenshot, log, atau issue publik.
- Jika token terlanjur terekspos, revoke/rotasi token tersebut.
