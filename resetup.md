# JambiStore V3 — VPS Setup Guide

## Prasyarat

- VPS dengan Ubuntu 20.04+ (atau Debian-based)
- Node.js 18+ dan npm
- Akses SSH ke VPS sebagai root
- Supabase project sudah aktif

---

## Langkah 1 — Upload & Extract

Upload file `jambistore-bot.zip` ke VPS, lalu extract:

```bash
cd /root
unzip jambistore-bot.zip
cd jambistore-bot
```

---

## Langkah 2 — Edit .env

Buka file `.env` dan isi semua nilai yang masih placeholder:

```bash
nano .env
```

Yang WAJIB diisi:

- `DISCORD_TOKEN` — Token bot dari Discord Developer Portal
- `CLIENT_ID` — Application ID bot
- `GUILD_ID` — ID server Discord
- `SUPABASE_URL` — URL project Supabase (contoh: `https://xxx.supabase.co/`)
- `SUPABASE_SERVICE_KEY` — Service Role Key dari Supabase → Settings → API
- `BRIDGE_SECRET` — Secret key untuk web bridge (samakan dengan web dashboard)

Opsional:

- `GOOGLE_SHEETS_ENABLED` — `true` jika pakai Google Sheets sync
- `GOOGLE_SHEETS_ID` — ID spreadsheet
- `GOOGLE_APPLICATION_CREDENTIALS` — path ke service account JSON

Simpan: `Ctrl+O`, Enter, `Ctrl+X`

---

## Langkah 3 — Setup Database

1. Buka **Supabase Dashboard** → **SQL Editor**
2. Copy-paste seluruh isi file `schema.sql`
3. Klik **Run**
4. Pastikan tidak ada error

> ⚠️ `schema.sql` hanya untuk fresh install. Jika database sudah ada data, JANGAN jalankan ulang.

---

## Langkah 4 — Install Dependencies

```bash
cd /root/jambistore-bot
npm install
```

Tunggu sampai selesai, pastikan tidak ada error.

---

## Langkah 5 — Deploy Slash Commands

```bash
node src/admin/deployAdmin.js
```

Output yang benar: `✅ Successfully registered X application commands.`

---

## Langkah 6 — Test Run

```bash
node src/index.js
```

Cek output:

- `[Bot] Logged in as JambiStore#xxxx`
- `[ReviewScheduler] Started`
- Tidak ada error merah

Tekan `Ctrl+C` untuk stop setelah konfirmasi berjalan.

---

## Langkah 7 — Setup PM2 (Auto-restart)

```bash
# Install PM2 (jika belum)
npm install -g pm2

# Start bot
pm2 start src/index.js --name jambistore-bot

# Auto-start saat reboot
pm2 startup
pm2 save
```

### PM2 Commands Penting

| Command                      | Fungsi              |
| ---------------------------- | ------------------- |
| `pm2 logs jambistore-bot`    | Lihat log real-time |
| `pm2 restart jambistore-bot` | Restart bot         |
| `pm2 stop jambistore-bot`    | Stop bot            |
| `pm2 delete jambistore-bot`  | Hapus dari PM2      |
| `pm2 monit`                  | Monitor resource    |

---

## Langkah 8 — Setup Store

1. Di Discord, ketik `/store settings` → konfigurasi channel dan role
2. Buat kategori: `/category create`
3. Buat produk: `/product create`
4. Buat varian: `/variant create`
5. Rebuild panel: `/sync rebuild`

---

## Troubleshooting

### Bot tidak bisa login

- Cek `DISCORD_TOKEN` di `.env`
- Pastikan bot sudah di-invite ke server dengan permission admin

### Slash commands tidak muncul

- Jalankan ulang `node src/admin/deployAdmin.js`
- Tunggu 1–5 menit (Discord caching)

### Database error

- Cek `SUPABASE_URL` dan `SUPABASE_SERVICE_KEY`
- Pastikan `schema.sql` sudah dijalankan

### Bot crash loop di PM2

- `pm2 logs jambistore-bot --lines 50` untuk lihat error
- Fix error → `pm2 restart jambistore-bot`

---

## Struktur Folder

```
jambistore-bot/
├── .env                    ← Konfigurasi (WAJIB edit)
├── .env.example            ← Template referensi
├── schema.sql              ← Database schema (full)
├── package.json            ← Dependencies
├── src/
│   ├── index.js            ← Entry point
│   ├── admin/              ← Admin panel, deploy, setup wizard
│   ├── copy/               ← Indonesian copywriting (id-ID.js)
│   ├── core/               ← Alert & sync services
│   ├── db/                 ← Supabase client & repositories
│   ├── interactions/       ← Button/select/modal handlers
│   ├── panels/             ← Shop & user panel builders
│   ├── schedulers/         ← Review & giveaway schedulers
│   ├── services/           ← Google Sheets service
│   ├── tickets/            ← Ticket creation
│   ├── transcripts/        ← Order transcript generator
│   ├── ui/                 ← Theme colors & constants
│   ├── utils/              ← UI kit, formatting, permissions
│   └── webBridge/          ← Internal HTTP bridge
└── migrations/             ← Individual migration files (reference only)
```
