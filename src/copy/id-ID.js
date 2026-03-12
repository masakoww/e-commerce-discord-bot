// ─────────────────────────────────────────────────────────────────
// copy/id-ID.js — Formal Indonesian copywriting
// Tone: singkat, lugas, profesional. Maks 2 kalimat per deskripsi.
// ─────────────────────────────────────────────────────────────────

module.exports = {

  // ── Category / Shop Panel ─────────────────────────────────────
  panel: {
    title: (name) => `📌 ${name}`,
    desc: '1. Pilih produk dari dropdown di bawah\n2. Pilih varian & tentukan jumlah\n3. Tiket pesanan dibuat otomatis',
    selectProduct:'🔥 Pilih Produk 🔥',
    btnToS:       'Ketentuan Layanan',
    btnInfo:      'Info',
    noProducts:   'Belum ada produk tersedia di kategori ini.',
    // Legacy (used by user panel)
    btnBuy:       'Beli Produk',
    btnPopular:   'Produk Populer',
    btnHistory:   'Riwayat Transaksi',
    btnStock:     'Cek Stok',
    btnWarranty:  'Cek Garansi',
    btnProfile:   'Profil',
    btnHelp:      'Bantuan',
  },

  // ── User Panel ────────────────────────────────────────────────
  user: {
    title: 'Jambi Store',
    desc: 'Pilih menu di bawah untuk memulai.',
  },

  // ── Buy Flow ──────────────────────────────────────────────────
  buy: {
    selectProduct:    'Pilih produk yang ingin dibeli.',
    selectPlaceholder:'Pilih produk',
    selectVariant:    (name) => `**${name}** — Pilih varian yang tersedia.`,
    variantPlaceholder:'Pilih varian',
    qtyModalTitle:    'Detail Pembelian',
    qtyLabel:         'Jumlah',
    noteLabel:        'Catatan (opsional)',
    invalidQty:       'Jumlah harus antara 1–999.',
    unavailable:      'Produk atau varian tidak tersedia.',
    noProducts:       'Tidak ada produk tersedia di kategori ini.',
    noVariants:       'Tidak ada varian tersedia untuk produk ini.',
    btnBuyNow:        'Beli Sekarang',
    stockAvailable:   '✅ Tersedia',
    stockEmpty:       '❌ Habis',
    productDetail:    (desc) => desc || 'Pilih varian untuk melanjutkan pembelian.',

    summary: {
      title:    'Konfirmasi Pesanan',
      product:  'Produk',
      variant:  'Varian',
      price:    'Harga Satuan',
      qty:      'Jumlah',
      total:    'Total',
      note:     'Catatan',
    },
    btnConfirm: 'Konfirmasi',
    btnCancel:  'Batal',

    expired:    'Pesanan telah kedaluwarsa. Silakan ulangi pembelian.',
    notYours:   'Pesanan ini bukan milik Anda.',
    processing: 'Memproses pesanan…',
    success:    (code, ch) => `Pesanan berhasil dibuat.\n\n**Order ID:** \`${code}\`\n**Tiket:** ${ch}`,
    failed:     'Gagal membuat pesanan. Silakan coba lagi.',
    cancelled:  'Pesanan dibatalkan.',
  },

  // ── Order Detail (check order) ────────────────────────────────
  order: {
    title:      (code) => `Detail Pesanan — ${code}`,
    modalTitle: 'Cek Pesanan',
    inputLabel: 'Masukkan Order ID (contoh: JMB-7K2P9A)',
    notFound:   (code) => `Pesanan \`${code}\` tidak ditemukan.`,
    status: {
      pending:   'Menunggu Proses',
      completed: 'Selesai',
      cancelled: 'Dibatalkan',
      open:      'Menunggu Staff',
    },
    statusIcon: { pending: '⏳', completed: '✅', cancelled: '✖️', open: '🔵' },
    fieldStatus: 'Status',
    fieldTotal:  'Total',
    fieldDate:   'Tanggal',
    fieldItems:  'Item',
    fieldTicket: 'Tiket',
  },

  // ── Product List ──────────────────────────────────────────────
  productList: {
    title: 'Daftar Kategori',
    empty: 'Belum ada kategori terdaftar.',
    footer: 'Buka channel kategori untuk melihat produk.',
  },

  // ── FAQ / Help ────────────────────────────────────────────────
  faq: {
    title: 'Bantuan',
    items: [
      { q: 'Cara melakukan pembelian',       a: 'Buka channel kategori, tekan **Beli Produk**, pilih varian, lalu konfirmasi.' },
      { q: 'Cara mengecek status pesanan',   a: 'Tekan **Riwayat Transaksi** atau gunakan tombol **Cek Pesanan** dan masukkan Order ID.' },
      { q: 'Proses setelah konfirmasi',       a: 'Tiket privat dibuat otomatis. Staff akan membantu proses pembayaran dan pengiriman.' },
      { q: 'Metode pembayaran',               a: 'Informasi metode pembayaran disampaikan oleh staff di dalam tiket.' },
      { q: 'Kendala pada pesanan',            a: 'Hubungi staff melalui tiket atau DM administrator.' },
    ],
  },

  // ── Popular Products ──────────────────────────────────────────
  popular: {
    title: 'Produk Populer',
    empty: 'Belum ada data produk populer.',
    footer: 'Berdasarkan jumlah transaksi.',
  },

  // ── Stock Check ───────────────────────────────────────────────
  stockCheck: {
    title:   'Ketersediaan Stok',
    header:  (catName) => `Stok — ${catName}`,
    available: (n) => `${n} tersedia`,
    empty:   'Tidak ada data stok.',
  },

  // ── Warranty Check ────────────────────────────────────────────
  warranty: {
    title: 'Cek Garansi',
    inputLabel: 'Masukkan Order ID',
    notFound: 'Order tidak ditemukan atau tidak memiliki garansi.',
    active: (until) => `Garansi aktif hingga ${until}.`,
    expired: 'Masa garansi telah berakhir.',
    noWarranty: 'Produk ini tidak memiliki garansi.',
  },

  // ── Profile ───────────────────────────────────────────────────
  profile: {
    title: (tag) => `Profil — ${tag}`,
    totalOrders: 'Total Pesanan',
    totalSpent: 'Total Belanja',
    joined: 'Bergabung',
    empty: 'Belum ada riwayat transaksi.',
  },

  // ── Staff / Ticket ────────────────────────────────────────────
  staff: {
    noPermission: 'Akses ditolak. Fitur ini hanya untuk staff.',
    controlTitle: 'Panel Kontrol Staff',
    controlDesc:  'Kelola pesanan menggunakan tombol di bawah.',

    orderSummary: {
      title:   (code) => `Pesanan — ${code}`,
      buyer:   'Pembeli',
      items:   'Item Pesanan',
      noItems: '_Belum ada item._',
      total:   'Total',
      status:  'Status',
    },

    btnAdd:       'Tambah Item',
    btnEditQty:   'Ubah Jumlah',
    btnOverride:  'Ubah Harga',
    btnRemove:    'Hapus Item',
    btnComplete:  'Selesaikan',
    btnCancel:    'Batalkan',

    add: {
      selCat:  'Pilih kategori produk.',
      selProd: 'Pilih produk.',
      selVar:  (name) => `Pilih varian dari **${name}**.`,
      qtyTitle:    'Jumlah Item',
      invalidQty:  'Jumlah tidak valid.',
      success:     (p, v, q) => `Item ditambahkan: ${p} — ${v} ×${q}`,
    },
    edit: {
      selItem:  'Pilih item untuk diubah jumlahnya.',
      qtyTitle: 'Ubah Jumlah',
      qtyLabel: 'Jumlah Baru',
      success:  (name, o, n) => `Jumlah diubah: ${name} — ${o} → ${n}`,
    },
    override: {
      selItem:    'Pilih item untuk diubah harganya.',
      priceTitle: 'Ubah Harga',
      priceLabel: 'Harga Baru (angka)',
      reasonLabel:'Alasan (wajib)',
      invalid:    'Harga tidak valid.',
      success:    (name, o, n, r) => `Harga diubah: ${name}\n${o} → ${n}\nAlasan: ${r}`,
    },
    remove: {
      selItem:   'Pilih item untuk dihapus.',
      confirm:   (name, v, q) => `Hapus **${name} — ${v}** (${q}×)?`,
      btnYes:    (name) => `Hapus: ${name}`,
      btnNo:     'Batal',
      success:   (name, v) => `Item dihapus: ${name} — ${v}`,
    },
    complete: {
      confirm:    'Selesaikan pesanan ini? Transkrip akan dibuat otomatis.',
      btnYes:     'Selesaikan',
      btnNo:      'Batal',
      alreadyDone:'Pesanan telah diselesaikan sebelumnya.',
      success:    'Pesanan berhasil diselesaikan.',
      txFailed:   'Gagal membuat transkrip. Pesanan tetap tercatat selesai.',
      dmFailed:   (id) => `Gagal mengirim transkrip ke <@${id}>.`,
      logMsg:     (code, staff) => `Pesanan **${code}** diselesaikan oleh <@${staff}>.`,
      dmMsg:      (code) => `Pesanan **${code}** telah selesai. Terlampir transkrip.`,
    },
    cancel: {
      confirm:   'Batalkan pesanan ini?',
      btnYes:    'Batalkan',
      btnNo:     'Tidak',
      onlyPending:'Hanya pesanan berstatus menunggu yang dapat dibatalkan.',
      success:   'Pesanan dibatalkan.',
    },
    dismissed: 'Dibatalkan.',
    noItems:   'Tidak ada item dalam pesanan.',
    noCats:    'Tidak ada kategori tersedia.',
    noProds:   'Tidak ada produk tersedia.',
    noVars:    'Tidak ada varian tersedia.',
  },

  // ── Request Flow ───────────────────────────────────────────────
  request: {
    panelTitle:  '📝 Pembelian Custom',
    panelDesc:   'Butuh produk yang tidak tersedia di katalog?\nKlik tombol di bawah untuk membuat tiket pembelian khusus.',
    btnCreate:   'Buat Ticket Pembelian',
    modalTitle:  'Buat Ticket Pembelian',
    productLabel:'Nama Produk',
    descLabel:   'Deskripsi / Keterangan',
    created:     (code, ch) => `Ticket pembelian dibuat.\n\n**Order ID:** \`${code}\`\n**Tiket:** ${ch}`,
    setKatalog:  '📦 Pilih kategori produk untuk ditambahkan ke pesanan.',
    setCustom:   '✏️ Isi detail item custom.',
    itemAdded:   (name, qty, price) => `Item ditambahkan: **${name}** ×${qty} @ ${price}`,
  },

  // ── Ticket Welcome ────────────────────────────────────────────
  ticket: {
    welcome: (buyer, staff, code) =>
      `${buyer}, tiket pesanan Anda telah dibuat. ${staff} akan segera memproses.\n\n**Order ID:** \`${code}\``,
  },

  // ── Admin Console ─────────────────────────────────────────────
  // ── Terms of Service ──────────────────────────────────────────
  tos: {
    title: 'Ketentuan Layanan',
    content:
      '**1. Pembelian**\n' +
      'Semua pembelian bersifat final. Pastikan produk dan varian sudah benar sebelum konfirmasi.\n\n' +
      '**2. Garansi**\n' +
      'Garansi berlaku sesuai ketentuan produk. Klaim garansi melalui panel yang tersedia.\n\n' +
      '**3. Pembayaran**\n' +
      'Pembayaran dilakukan melalui metode yang disediakan oleh staff di dalam tiket.\n\n' +
      '**4. Pembatalan**\n' +
      'Pembatalan hanya dapat dilakukan sebelum pesanan diproses.',
  },

  // ── Admin Console ─────────────────────────────────────────────
  admin: {
    title: 'Panel Administrasi',
    desc:
      'Kelola toko dari panel ini.\n' +
      'Pilih aksi yang diperlukan melalui menu di bawah.',
    noPermission: 'Akses ditolak. Hanya administrator.',
    mainPlaceholder: 'Pilih menu administrasi',

    btnSetup:      'Pengaturan',
    btnManageCat:  'Kategori',
    btnManageProd: 'Produk',
    btnManageVar:  'Varian',
    btnRebuild:    'Rebuild Panel',

    manage: {
      selectAction: 'Pilih aksi',
      catTitle:     'Manajemen Kategori — Pilih aksi.',
      prodTitle:    'Manajemen Produk — Pilih aksi.',
      varTitle:     'Manajemen Varian — Pilih aksi.',
      editCatSel:   'Pilih kategori yang ingin diedit.',
      delCatSel:    'Pilih kategori yang ingin dihapus.',
      editProdSel:  'Pilih produk yang ingin diedit.',
      delProdSel:   'Pilih produk yang ingin dihapus.',
      editVarSel:   'Pilih varian yang ingin diedit.',
      delVarSel:    'Pilih varian yang ingin dihapus.',
      noProds:      'Tidak ada produk di kategori ini.',
      notFound:     'Data tidak ditemukan.',
      cancelled:    'Dibatalkan.',
    },

    category: {
      modalTitle:   'Buat Kategori',
      editTitle:    'Edit Kategori',
      nameLabel:    'Nama Kategori',
      bannerLabel:  'URL Banner (opsional)',
      success:      (name, ch) => `Kategori **${name}** berhasil dibuat.\nChannel: ${ch}`,
      editSuccess:  (name) => `Kategori **${name}** berhasil diperbarui.`,
      noCats:       'Buat kategori terlebih dahulu.',
      nameEmpty:    'Nama kategori tidak boleh kosong.',
      delConfirm:   (name) => `Hapus kategori **${name}** secara permanen? Channel Discord juga akan dihapus.`,
      delUsed:      (name) => `Kategori **${name}** digunakan dalam pesanan. Akan dinonaktifkan (soft delete).`,
      softDeleted:  'Kategori dinonaktifkan.',
      hardDeleted:  'Kategori dan channel dihapus permanen.',
    },
    product: {
      modalTitle:   'Buat Produk',
      editTitle:    'Edit Produk',
      nameLabel:    'Nama Produk',
      descLabel:    'Deskripsi (opsional)',
      selCat:       'Pilih kategori.',
      success:      (name) => `Produk **${name}** berhasil dibuat. Tambahkan varian melalui menu **Varian**.`,
      editSuccess:  (name) => `Produk **${name}** berhasil diperbarui.`,
      nameEmpty:    'Nama produk tidak boleh kosong.',
      delConfirm:   (name) => `Hapus produk **${name}** secara permanen?`,
      delUsed:      (name) => `Produk **${name}** digunakan dalam pesanan. Akan dinonaktifkan (soft delete).`,
      softDeleted:  'Produk dinonaktifkan.',
      hardDeleted:  'Produk dihapus permanen.',
    },
    variant: {
      modalTitle:   'Buat Varian',
      editTitle:    'Edit Varian',
      nameLabel:    'Nama Varian',
      priceLabel:   'Harga (angka, tanpa pemisah)',
      selCat:       'Pilih kategori produk.',
      selProd:      'Pilih produk.',
      success:      (name, price) => `Varian **${name}** (${price}) berhasil dibuat.`,
      editSuccess:  (name, price) => `Varian **${name}** (${price}) berhasil diperbarui.`,
      nameEmpty:    'Nama varian tidak boleh kosong.',
      badPrice:     'Harga tidak valid.',
      noProds:      'Tidak ada produk di kategori ini.',
      maxReached:   'Produk ini sudah memiliki 10 varian (maksimum).',
      delConfirm:   (name) => `Hapus varian **${name}** secara permanen?`,
      delUsed:      (name) => `Varian **${name}** digunakan dalam pesanan. Akan dinonaktifkan (soft delete).`,
      softDeleted:  'Varian dinonaktifkan.',
      hardDeleted:  'Varian dihapus permanen.',
    },
    toggle: {
      selCat:     'Pilih kategori.',
      selProd:    'Pilih produk.',
      selVar:     'Pilih varian.',
      prodDone:   (name, on) => `Produk **${name}**: ${on ? 'AKTIF' : 'NONAKTIF'}.`,
      varDone:    (name, on) => `Varian **${name}**: ${on ? 'TERSEDIA' : 'TIDAK TERSEDIA'}.`,
      noProds:    'Tidak ada produk.',
      noVars:     'Tidak ada varian.',
    },
    rebuild: {
      done: (ok, fail) => `Rebuild selesai. Berhasil: ${ok}${fail > 0 ? ` | Gagal: ${fail}` : ''}.`,
    },
  },

  // ── Setup Wizard ──────────────────────────────────────────────
  setup: {
    title: 'Pengaturan Toko',
    desc:  'Pilih pengaturan yang ingin dikonfigurasi dari menu di bawah.',
    footer:'Perubahan tersimpan otomatis.',
    placeholder: 'Pilih pengaturan',

    options: {
      shop_parent_category_id:   { label: 'Kategori Induk Toko',   description: 'Kategori Discord untuk channel toko',      emoji: '📁' },
      ticket_parent_category_id: { label: 'Kategori Induk Tiket',  description: 'Kategori Discord untuk tiket transaksi',   emoji: '🎫' },
      request_parent_category_id:   { label: 'Kategori Induk Request', description: 'Kategori Discord untuk tiket request custom', emoji: '📝' },
      guarantee_parent_category_id: { label: 'Kategori Induk Garansi', description: 'Kategori Discord untuk klaim garansi',      emoji: '🛡️' },
      user_panel_channel_id:     { label: 'Channel Panel Utama',   description: 'Channel untuk panel pembeli',              emoji: '📺' },
      log_channel_id:            { label: 'Channel Log Transaksi', description: 'Channel untuk log order & transkrip',      emoji: '📋' },
      testimonial_channel_id:    { label: 'Channel Testimoni',     description: 'Channel untuk testimoni pelanggan',        emoji: '⭐' },
      alert_channel_id:          { label: 'Channel Notifikasi',    description: 'Channel alert tiket baru ke admin',        emoji: '🔔' },
      staff_roles:               { label: 'Role Staff',            description: 'Role yang mengelola tiket pesanan',        emoji: '👥' },
      admin_role_id:             { label: 'Role Admin Alert',      description: 'Role yang di-mention saat tiket dibuat',   emoji: '📢' },
      manager_roles:             { label: 'Role Manager',          description: 'Role yang mengelola produk & kategori',    emoji: '🛡️' },
      owner_ids:                 { label: 'Owner ID',              description: 'User ID pemilik toko (pisah koma)',        emoji: '👑' },
    },

    prompts: {
      selectRole:     'Pilih role',
      selectRoleDesc: 'Pilih **role** dari menu di bawah.',
    },
    ownerModal: {
      title:       'Owner IDs',
      label:       'User ID Discord (pisah koma)',
      placeholder: '123456789012345678',
    },
    guided: {
      promptCategory: (name) => `⚙️ **${name}**\n\nBalas pesan ini dengan mention **kategori Discord**, contoh:\n> #nama-kategori\n\n_Timeout 30 detik._`,
      promptChannel:  (name) => `⚙️ **${name}**\n\nBalas pesan ini dengan mention **channel**, contoh:\n> #nama-channel\n\n_Timeout 30 detik._`,
      invalidMention: '⚠️ Format tidak valid. Balas dengan mention channel, contoh: `#nama-channel`.',
      channelNotFound:'⚠️ Channel tidak ditemukan di server ini.',
      wrongTypeCategory: '⚠️ Channel yang dipilih bukan **kategori**. Pilih kategori Discord.',
      wrongTypeText:  '⚠️ Channel yang dipilih bukan **text channel**. Pilih text channel.',
      saved:          (name, ch) => `**${name}** disimpan ke ${ch}.`,
      timeout:        '⏰ Waktu habis. Silakan ulangi dari menu pengaturan.',
    },
    success: {
      saved: (s) => `**${s}** tersimpan.`,
      roles: (n) => `**${n} role** tersimpan.`,
      owners:(n) => `**${n} owner** terdaftar.`,
    },
    errors: {
      noPermission: 'Akses ditolak. Hanya administrator.',
      saveFailed:   'Gagal menyimpan pengaturan.',
      invalidInput: 'Input tidak valid.',
    },
  },

  // ── Templates (placeholder-based) ──────────────────────────────
  templates: {
    ticketAlert:   '{role} — request {title} dari {user}',
    orderIntro:    'Pesanan telah dibuat dan menunggu pembayaran.',
    requestIntro:  'Permintaan pembelian telah dibuat.',
    reviewDefaultComment: 'JAMBISTORE ON TOP YES',
    reviewDmPrompt: 'Pesanan Anda telah selesai. Silakan beri review!',
  },

  // ── Generic ───────────────────────────────────────────────────
  err: {
    generic:   'Terjadi kesalahan. Silakan coba lagi.',
    notAdmin:  'Akses ditolak. Hanya administrator.',
    notStaff:  'Akses ditolak. Hanya staff.',
    notManager:'Akses ditolak. Hanya manager atau owner.',
    notOwner:  'Akses ditolak. Hanya owner.',
  },

  // ── Help (role-filtered) ──────────────────────────────────────
  help: {
    title: 'Panduan Perintah',
    desc:  'Daftar perintah sesuai tingkat akses Anda.',
    roles: {
      everyone: 'Umum',
      staff:    'Staff',
      manager:  'Manager',
      owner:    'Owner',
    },
  },
};
