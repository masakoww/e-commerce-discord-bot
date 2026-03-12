# JambiStore V3 Discord Bot

Bot Discord untuk menjalankan digital store end-to-end di server Discord: katalog produk, flow pembelian, manajemen tiket, pengiriman produk via DM, review/vouch otomatis, giveaway, pengumuman, sinkronisasi dashboard/web, dan integrasi Google Sheets.

## 1) Project Ini Untuk Apa?

JambiStore V3 dirancang untuk tim operasional toko digital yang ingin:
- Menjual produk digital via panel Discord.
- Memproses order di channel tiket secara terstruktur.
- Memberikan alat admin/staff untuk CRUD katalog + operasional.
- Menjaga data order & audit di Supabase.
- Menghubungkan dashboard web ke bot (queue command + internal bridge).

Use case utama:
- Toko akun, key, voucher, atau layanan digital lain.
- Operasional tim (owner/manager/staff) dengan kontrol akses role-level.
- Kebutuhan tracking transaksi, review, dan rekap harian.

---

## 2) Fitur Utama (Ringkas)

### Customer Flow
- Shop Panel per kategori.
- Select produk/varian + input qty.
- Ticket order otomatis.
- User Panel: cek order, history, FAQ, profile, stock check, warranty.

### Staff & Admin Flow
- `/kirim` kirim produk via DM (ticket-only, staff+).
- Kelola item order di tiket (add/edit qty/override/hapus/cancel/complete).
- QR payment management (`setqr`, `listqr`, `deleteqr`, `showqr`).
- CRUD kategori/produk/varian via nested slash command.
- Rebuild panel, import CSV, post panel request/garansi.

### Engagement & Marketing
- Announcement manual dan terjadwal (`/ann`, `/ann-auto`).
- Testimonial formatting (`/testimonial`).
- Giveaway start/reroll (`/giveaway`).
- Broadcast DM ke pelanggan atau role tertentu (`/broadcast-dm`, manager+).

### Automation
- Review scheduler (cek tiap jam, auto-review overdue 7 hari).
- Daily summary 23:59 WIB ke log channel.
- Dashboard command poller (rebuild/announcement/create-category dari tabel queue).
- Optional Google Sheets poller untuk sync katalog.

### Integrasi Dashboard/Web
- `dashboard_commands` queue dipoll bot setiap 15 detik.
- Internal bridge server lokal (HMAC + replay guard + cooldown).
- Audit log aksi penting ke `dashboard_audit_logs`.

---

## 3) Tech Stack

- Runtime: Node.js 18+
- Discord SDK: `discord.js` v14
- Database: Supabase (PostgreSQL)
- Auth/Data API: `@supabase/supabase-js`
- Scheduler waktu: `moment-timezone`
- Integrasi Sheets: `googleapis`
- CSV parser: `csv-parse`

---

## 4) Struktur Folder Penting

```text
bot/
├─ src/
│  ├─ index.js                    # Entry point dan interaction router
│  ├─ admin/                      # Admin panel, deploy command, setup wizard, import/broadcast
│  ├─ interactions/               # Handler slash/button/select/modal
│  ├─ interactions/slash/         # Nested command category/product/variant/store/sync
│  ├─ db/repositories/            # Data access layer (Supabase)
│  ├─ schedulers/                 # review, daily summary, command poller, sheets poller
│  ├─ panels/                     # Shop/User/Request/Guarantee panel builder
│  ├─ webBridge/                  # Internal bridge server (localhost)
│  ├─ services/                   # Service helper (termasuk Sheets)
│  ├─ utils/                      # customId, permission helper, formatting, UI kit
│  └─ copy/                       # Teks/copywriting
├─ schema.sql                     # Full schema untuk fresh install
├─ migrations/                    # Riwayat SQL per fase
├─ .env.example                   # Template env
└─ package.json                   # Script dan dependency
```

---

## 5) Prasyarat

- Node.js 18 atau lebih baru.
- Bot Discord sudah dibuat + diinvite ke server target.
- Project Supabase aktif.
- (Opsional) Google Cloud service account untuk Sheets sync.

Permission bot Discord minimal:
- Manage Channels (untuk ticket/panel opsional tertentu)
- Send Messages / Embed Links / Attach Files
- Read Message History
- Manage Roles (jika flow operasional butuh)

---

## 6) Setup Lengkap (Lokal / VPS)

## 6.1 Clone & Install
```bash
cd bot
npm install
```

## 6.2 Buat `.env`
```bash
cp .env.example .env
```
Isi semua variabel wajib (lihat bagian ENV di bawah).

## 6.3 Setup Database (Fresh Install)
1. Buka Supabase SQL Editor.
2. Jalankan seluruh isi `schema.sql` **sekali saja**.
3. Pastikan seluruh tabel terbentuk tanpa error.

> Catatan: untuk project existing dengan data production, gunakan folder `migrations/`, jangan menimpa dengan full schema sembarangan.

## 6.4 Deploy Slash Commands
```bash
npm run deploy
```

## 6.5 Jalankan Bot
```bash
npm start
```

Log sukses biasanya memuat:
- Bot ready/login.
- Scheduler mulai (`ReviewScheduler`, `DailySummary`).
- Poller aktif (`commandPoller`, `sheetsPoller` jika enabled).

## 6.6 Menjalankan di PM2 (Disarankan untuk VPS)
```bash
npm install -g pm2
pm2 start src/index.js --name jambistore-bot
pm2 save
pm2 startup
```

Command PM2 penting:
- `pm2 logs jambistore-bot`
- `pm2 restart jambistore-bot`
- `pm2 stop jambistore-bot`

---

## 7) ENV Reference

Contoh template tersedia di `.env.example`.

### Wajib
- `DISCORD_TOKEN` — token bot Discord.
- `CLIENT_ID` — application/client ID Discord.
- `GUILD_ID` — guild ID tempat command didaftarkan.
- `SUPABASE_URL` — URL project Supabase.
- `SUPABASE_SERVICE_KEY` — service role key (rahasia).
- `BRIDGE_SECRET` — shared secret untuk web bridge.

### Opsional / Kondisional
- `BRIDGE_PORT` — default bridge port.
- `GOOGLE_SHEETS_ENABLED` — `true`/`false`.
- `GOOGLE_SHEETS_ID` — spreadsheet ID.
- `GOOGLE_SHEETS_POLL_MINUTES` — interval polling (default 5).
- `GOOGLE_APPLICATION_CREDENTIALS` — path JSON service account.
- `GOOGLE_SERVICE_ACCOUNT_JSON` — JSON inline alternatif.

### Security Notes
- Jangan pernah commit `.env` dan key JSON kredensial.
- Gunakan key rotation jika token bocor.
- Service key Supabase memberi akses tinggi: simpan di secret manager/VPS env.

---

## 8) Daftar Slash Commands (Lengkap)

Semua command didaftarkan melalui `src/admin/deployAdmin.js`.
Mayoritas command di-guard admin permission; beberapa punya guard tambahan owner/manager/staff di handler.

### 8.1 Core Admin / Operasional
- `/admin-setup`
  - Post Admin Console panel.

- `/ann`
  - Kirim announcement teks ke channel.
  - Opsi: `channel`, `message`, `ping_everyone`.

- `/ann-auto`
  - Jadwalkan announcement one-time (format waktu WIB).
  - Opsi: `message`, `ping_everyone`, `time`, `channel`.

- `/testimonial`
  - Kirim testimonial terformat + lampiran screenshot.

- `/giveaway start`
  - Opsi: `duration`, `winners`, `prize`, `channel?`, `required_winner?`.

- `/giveaway reroll`
  - Opsi: `message_id`.

- `/kirim`
  - Staff+.
  - Ticket-only.
  - Kirim isi produk via DM ke buyer.

- `/broadcast-dm`
  - Manager+.
  - Broadcast DM ke semua customer atau member role tertentu.
  - Memakai preview + tombol konfirmasi.

- `/showqr`
  - Tampilkan QR pembayaran di ticket channel.

### 8.2 Nested CRUD Katalog
- `/category create|edit|delete|toggle`
- `/product create|edit|delete|toggle`
- `/variant create|edit|delete|toggle`

### 8.3 Store Command
- `/store settings`
- `/store summary`
- `/store ticketstats`
- `/store salestop`
- `/store export`
- `/store help`
- `/store setqr`
- `/store listqr`
- `/store deleteqr`
- `/store setalertchannel`
- `/store setadminrole`

### 8.4 Sync Command
- `/sync rebuild`
- `/sync import`
- `/sync postrequest`
- `/sync postguarantee`

---

## 9) Role & Access Model

Hierarki:
- Owner > Manager > Staff > Everyone

Sumber otorisasi:
- Discord Administrator permission (anggap tertinggi).
- `owner_ids` pada `guild_settings`.
- `manager_role_ids` pada `guild_settings`.
- `staff_role_ids` pada `guild_settings`.

Contoh kebijakan:
- `/kirim` membutuhkan minimal Staff.
- `/broadcast-dm` membutuhkan minimal Manager.
- Command nested admin (`category/product/variant/store/sync`) dicek Administrator di router utama.

---

## 10) Database Overview

Schema utama di `schema.sql` mencakup:
- Toko & konfigurasi: `stores`, `guild_settings`
- Katalog: `categories`, `products`, `variants`
- Order: `orders`, `order_items`, `order_audit_logs`
- Panel mapping: `panel_registry`
- Engagement: `reviews`, `review_requests`, `giveaways`, `announcements`
- Dashboard integration: `dashboard_commands`, `dashboard_audit_logs`, `dashboard_users`
- Counter/stat: `store_counters`, `store_stats`

Prinsip desain:
- Order memakai `short_code` unik.
- Soft-toggle pada katalog (`is_active`, `is_available`).
- Audit action untuk operasional penting.
- Indexes disiapkan untuk query umum (order, audit, review due).

---

## 11) Alur Event Utama di Bot

Di `src/index.js`, bot memproses:
- `InteractionCreate`
  - Slash command
  - Button
  - String/channel/role select
  - Modal submit
- `MessageCreate`
  - Menangani upload CSV saat import katalog menunggu file.

Startup sequence:
1. Validasi method repository (fail-fast).
2. Login bot.
3. Load store + settings.
4. Start scheduler/poller/bridge.

---

## 12) Integrasi Dashboard & Bridge

## 12.1 Dashboard Command Queue
- Bot mem-poll `dashboard_commands` tiap 15 detik.
- Command yang didukung: `rebuild_panels`, `publish_announcement`, `create_category`.
- Menggunakan status transisi `pending -> running -> done/error`.
- Ada nonce unik untuk idempotensi.

## 12.2 Bridge Server (local/internal)
- Endpoint lokal (bind ke `127.0.0.1`).
- HMAC SHA-256 + timestamp replay window.
- Cooldown request rebuild.
- Dipakai untuk jalur internal dev, bukan endpoint publik internet.

---

## 13) Google Sheets Sync (Opsional)

Jika `GOOGLE_SHEETS_ENABLED=true`:
- Poller membaca sheet `products` dan `variants` berkala.
- Bot melakukan validasi ID relasi category/product.
- Error row ditulis balik ke kolom error sheet.
- Jika ada perubahan, bot enqueue `rebuild_panels`.

Praktik baik:
- Gunakan UUID stabil pada kolom ID.
- Hindari mengubah struktur kolom tanpa update parser.

---

## 14) Operasional Harian yang Disarankan

1. Gunakan `/store settings` setelah install awal.
2. Kelola katalog dengan command nested (`/category`, `/product`, `/variant`).
3. Setelah perubahan besar, jalankan `/sync rebuild`.
4. Pantau log channel untuk rekap harian 23:59 WIB.
5. Cek audit log jika ada tindakan sensitif (broadcast, operasional).

---

## 15) Troubleshooting

### Bot tidak login
- Cek `DISCORD_TOKEN`.
- Pastikan token belum direvoke.

### Slash command tidak muncul
- Jalankan ulang `npm run deploy`.
- Pastikan `CLIENT_ID` dan `GUILD_ID` benar.

### Error database
- Verifikasi `SUPABASE_URL` dan `SUPABASE_SERVICE_KEY`.
- Pastikan schema/migration sesuai environment.

### Broadcast banyak gagal
- Banyak user menutup DM.
- Cek rate-limit dan status guild member cache.

### Sheets sync tidak jalan
- Pastikan `GOOGLE_SHEETS_ENABLED=true`.
- Cek kredensial service account + share spreadsheet ke email SA.

---

## 16) Panduan Pengembangan Lanjutan (Untuk Developer Baru)

## 16.1 Menambah Slash Command Baru
1. Tambahkan definisi command di `src/admin/deployAdmin.js`.
2. Tambahkan handler di router `src/index.js` atau folder `src/interactions/slash/`.
3. Terapkan guard permission sesuai level role.
4. Jalankan `npm run deploy`.

## 16.2 Menambah Flow Interaksi Baru (Button/Modal/Select)
1. Definisikan custom ID terstruktur via helper `customId`.
2. Tambah routing action di `InteractionCreate`.
3. Simpan state penting di database, bukan memory sementara.
4. Pastikan reply/defer benar untuk hindari `InteractionAlreadyReplied`.

## 16.3 Menambah Scheduler Baru
1. Buat modul scheduler di `src/schedulers/`.
2. `start()` dipanggil di event ready.
3. Pastikan interval aman dan idempotent.
4. Tambahkan logging jelas dan graceful error handling.

## 16.4 Menambah Tabel/Field Database
1. Buat file migration baru di `migrations/`.
2. Update repository layer terkait.
3. Uji backward compatibility untuk data lama.
4. Dokumentasikan perubahan schema di PR.

## 16.5 Best Practices di Project Ini
- Gunakan repository pattern (`src/db/repositories`) untuk query DB.
- Hindari query Supabase langsung di banyak tempat tanpa abstraction.
- Jaga UX ephemeral/public sesuai konteks (privasi/admin action).
- Gunakan audit log untuk aksi berisiko.
- Pastikan error message ramah user dan log cukup detail untuk debug.

---

## 17) Quality Checklist Sebelum Merge/Release

- [ ] `npm install` sukses.
- [ ] `npm run deploy` sukses (di guild staging).
- [ ] Bot startup tanpa fatal error.
- [ ] Command utama bisa dieksekusi.
- [ ] Tidak ada secret hardcoded.
- [ ] Perubahan schema disertai migration.
- [ ] README/changelog diupdate sesuai perubahan.

---

## 18) Lisensi

Lihat file `LICENSE` pada folder ini.

---

## 19) Quick Start (Singkat)

```bash
cd bot
npm install
cp .env.example .env
# isi .env
npm run deploy
npm start
```

Setelah bot online:
1. Jalankan `/store settings`.
2. Buat kategori/produk/varian.
3. Jalankan `/sync rebuild`.
4. Store siap dipakai.

---

Jika kamu mau, README ini bisa saya lanjutkan dengan tambahan:
- diagram arsitektur Mermaid,
- API contract internal dashboard ↔ bot,
- dan SOP incident response (token leak, rollback migration, dsb.).
