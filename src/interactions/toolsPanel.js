// ─────────────────────────────────────────────────────────────────
// interactions/toolsPanel.js — Panel-driven legacy features
// Summary, TicketStats, SalesTop, Export, Help
// Replaces slash commands with button/select interactions.
// ─────────────────────────────────────────────────────────────────

const {
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle,
  ButtonBuilder, ButtonStyle, MessageFlags, AttachmentBuilder
} = require('discord.js');
const moment = require('moment-timezone');
const { encode, decode } = require('../utils/customId');
const { formatRp } = require('../utils/formatPrice');
const { isStaff, isAdmin, getRoleLevel, ROLE_LEVELS } = require('../utils/permissions');
const orderRepo = require('../db/repositories/orderRepo');
const orderItemRepo = require('../db/repositories/orderItemRepo');
const { BRAND_COLOR, COLOR, FOOTER, FOOTER_ADMIN, ICON } = require('../ui/theme');

const TZ = 'Asia/Jakarta';

// ═══════════════════════════════════════════════════════════════
//  SUMMARY — select period → generate embed
// ═══════════════════════════════════════════════════════════════

async function handleSummaryMenu(interaction, settings) {
  if (!isStaff(interaction.member, settings?.staff_role_ids)) {
    return interaction.reply({ content: '❌ Hanya staff yang dapat melihat summary.', flags: MessageFlags.Ephemeral });
  }

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId(encode('tool_summarysel'))
    .setPlaceholder('Pilih periode summary')
    .addOptions([
      { label: 'Hari Ini',     value: 'today',     emoji: '📅' },
      { label: 'Kemarin',      value: 'yesterday',  emoji: '📆' },
      { label: 'Minggu Ini',   value: 'thisweek',   emoji: '🗓️' },
      { label: 'Bulan Ini',    value: 'thismonth',  emoji: '📊' },
      { label: 'Custom Range', value: 'range',      emoji: '📐', description: 'Masukkan tanggal secara manual' },
    ]);

  await interaction.reply({
    content: '📊 **Ringkasan Penjualan** — Pilih periode:',
    components: [new ActionRowBuilder().addComponents(selectMenu)],
    flags: MessageFlags.Ephemeral,
  });
}

async function handleSummarySelect(interaction) {
  const period = interaction.values[0];

  if (period === 'range') {
    const modal = new ModalBuilder()
      .setCustomId(encode('tool_summaryrange'))
      .setTitle('Summary Custom Range');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('from_date')
          .setLabel('Tanggal Mulai (DD-MM-YYYY)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setPlaceholder('01-02-2026')
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('to_date')
          .setLabel('Tanggal Akhir (DD-MM-YYYY)')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setPlaceholder('28-02-2026')
      )
    );

    return interaction.showModal(modal);
  }

  await interaction.deferUpdate();

  const { startISO, endISO, label } = getDateRange(period);
  const embed = await buildSummaryEmbed(startISO, endISO, label);

  await interaction.editReply({ content: null, embeds: [embed], components: [] });
}

async function handleSummaryRangeModal(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const fromStr = interaction.fields.getTextInputValue('from_date');
  const toStr = interaction.fields.getTextInputValue('to_date');

  const fromMoment = moment.tz(fromStr, 'DD-MM-YYYY', TZ);
  const toMoment = moment.tz(toStr, 'DD-MM-YYYY', TZ);

  if (!fromMoment.isValid() || !toMoment.isValid()) {
    return interaction.editReply({ content: '❌ Format tanggal tidak valid. Gunakan DD-MM-YYYY.' });
  }
  if (fromMoment.isAfter(toMoment)) {
    return interaction.editReply({ content: '❌ Tanggal mulai harus sebelum tanggal akhir.' });
  }

  const startISO = fromMoment.startOf('day').toISOString();
  const endISO = toMoment.endOf('day').toISOString();
  const label = `${fromMoment.format('DD/MM/YYYY')} — ${toMoment.format('DD/MM/YYYY')}`;

  const embed = await buildSummaryEmbed(startISO, endISO, label);
  await interaction.editReply({ embeds: [embed] });
}

function getDateRange(period) {
  const now = moment.tz(TZ);
  let start, end, label;

  switch (period) {
    case 'today':
      start = now.clone().startOf('day');
      end = now.clone().endOf('day');
      label = `Hari Ini (${now.format('DD/MM/YYYY')})`;
      break;
    case 'yesterday':
      start = now.clone().subtract(1, 'day').startOf('day');
      end = now.clone().subtract(1, 'day').endOf('day');
      label = `Kemarin (${start.format('DD/MM/YYYY')})`;
      break;
    case 'thisweek':
      start = now.clone().startOf('isoWeek');
      end = now.clone().endOf('day');
      label = `Minggu Ini (${start.format('DD/MM')} — ${end.format('DD/MM/YYYY')})`;
      break;
    case 'thismonth':
      start = now.clone().startOf('month');
      end = now.clone().endOf('day');
      label = `Bulan Ini (${start.format('MMM YYYY')})`;
      break;
    default:
      start = now.clone().startOf('day');
      end = now.clone().endOf('day');
      label = 'Hari Ini';
  }

  return { startISO: start.toISOString(), endISO: end.toISOString(), label };
}

async function buildSummaryEmbed(startISO, endISO, label) {
  const orders = await orderRepo.getCompletedBetween(startISO, endISO);

  if (orders.length === 0) {
    return new EmbedBuilder()
      .setColor(COLOR.warning)
      .setTitle('📊 Ringkasan Penjualan')
      .setDescription(`Tidak ada pesanan selesai untuk periode **${label}**`)
      .setFooter({ text: FOOTER_ADMIN })
      .setTimestamp();
  }

  const totalCompleted = orders.length;
  const totalRevenue = orders.reduce((s, o) => s + (o.final_sell_int || o.total_int || 0), 0);
  const totalCost = orders.reduce((s, o) => s + (o.cost_int || 0), 0);
  const totalProfit = orders.reduce((s, o) => s + (o.profit_int || 0), 0);
  const avgPerOrder = Math.round(totalRevenue / totalCompleted);

  // Top 10 products
  const productMap = new Map();
  for (const order of orders) {
    const items = order.order_items || [];
    for (const item of items) {
      const key = item.product_name;
      const existing = productMap.get(key) || { name: key, qty: 0, revenue: 0 };
      const price = item.override_unit_price_int !== null ? item.override_unit_price_int : item.unit_price_int;
      existing.qty += item.qty;
      existing.revenue += price * item.qty;
      productMap.set(key, existing);
    }
  }

  const topProducts = [...productMap.values()].sort((a, b) => b.qty - a.qty).slice(0, 10);
  const topList = topProducts.length > 0
    ? topProducts.map((p, i) => `**${i + 1}.** ${p.name} — ${p.qty}x (${formatRp(p.revenue)})`).join('\n')
    : '_Tidak ada data_';

  // Top 5 customers
  const customerMap = new Map();
  for (const order of orders) {
    const key = order.discord_username || 'Unknown';
    const existing = customerMap.get(key) || { name: key, count: 0, spent: 0 };
    existing.count++;
    existing.spent += (order.final_sell_int || order.total_int || 0);
    customerMap.set(key, existing);
  }

  const topCustomers = [...customerMap.values()].sort((a, b) => b.spent - a.spent).slice(0, 5);
  const customerList = topCustomers.length > 0
    ? topCustomers.map((c, i) => `**${i + 1}.** ${c.name} — ${c.count}x (${formatRp(c.spent)})`).join('\n')
    : '_Tidak ada data_';

  return new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle(`📈 Ringkasan Penjualan — ${label}`)
    .addFields(
      { name: '✅ Total Transaksi',          value: `**${totalCompleted}** pesanan` },
      { name: '💰 Revenue',                  value: formatRp(totalRevenue),            inline: true },
      { name: '📈 Profit',                   value: `**${formatRp(totalProfit)}**`,    inline: true },
      { name: '💵 Modal',                    value: formatRp(totalCost),               inline: true },
      { name: '📊 Rata-rata / Pesanan',      value: formatRp(avgPerOrder) },
      { name: '🏆 Top 10 Produk',            value: topList },
      { name: '👥 Top 5 Pelanggan',          value: customerList },
    )
    .setFooter({ text: `${FOOTER_ADMIN} • WIB` })
    .setTimestamp();
}

// ═══════════════════════════════════════════════════════════════
//  TICKET STATS
// ═══════════════════════════════════════════════════════════════

async function handleTicketStats(interaction, settings) {
  if (!isStaff(interaction.member, settings?.staff_role_ids)) {
    return interaction.reply({ content: '❌ Hanya staff yang dapat melihat statistik.', flags: MessageFlags.Ephemeral });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const { supabase } = require('../db/supabase');

  const { count: completedCount } = await supabase
    .from('orders').select('*', { count: 'exact', head: true }).eq('status', 'completed');

  const { count: pendingCount } = await supabase
    .from('orders').select('*', { count: 'exact', head: true }).eq('status', 'pending');

  const { count: cancelledCount } = await supabase
    .from('orders').select('*', { count: 'exact', head: true }).eq('status', 'cancelled');

  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle('📊 Statistik Tiket & Pesanan')
    .addFields(
      { name: '✅ Selesai',     value: `**${completedCount || 0}** pesanan`, inline: true },
      { name: '⏳ Pending',     value: `**${pendingCount || 0}** tiket`,     inline: true },
      { name: '❌ Dibatalkan',  value: `**${cancelledCount || 0}** pesanan`, inline: true },
    )
    .setFooter({ text: FOOTER_ADMIN })
    .setTimestamp();

  await interaction.editReply({ embeds: [embed] });
}

// ═══════════════════════════════════════════════════════════════
//  SALES TOP — Top 10 best-selling products
// ═══════════════════════════════════════════════════════════════

async function handleSalesTop(interaction, settings) {
  if (!isStaff(interaction.member, settings?.staff_role_ids)) {
    return interaction.reply({ content: '❌ Hanya staff yang dapat melihat data ini.', flags: MessageFlags.Ephemeral });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const { supabase } = require('../db/supabase');

  const { data: items, error } = await supabase
    .from('order_items')
    .select('product_name, qty, orders!inner(status)')
    .eq('orders.status', 'completed');

  if (error) {
    console.error('[SalesTop]', error.message);
    return interaction.editReply({ content: '❌ Gagal mengambil data produk.' });
  }

  const productMap = new Map();
  for (const item of (items || [])) {
    const key = item.product_name;
    productMap.set(key, (productMap.get(key) || 0) + item.qty);
  }

  const sorted = [...productMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);

  if (sorted.length === 0) {
    return interaction.editReply({ content: 'Belum ada produk yang terjual.' });
  }

  const description = sorted.map(([name, qty], i) => `**${i + 1}.** ${name} — **${qty}x** terjual`).join('\n');

  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle('🔥 Produk Terlaris (All-Time)')
    .setDescription(description)
    .setFooter({ text: FOOTER_ADMIN })
    .setTimestamp();

  await interaction.editReply({ embeds: [embed] });
}

// ═══════════════════════════════════════════════════════════════
//  EXPORT — modal for date range → CSV attachment
// ═══════════════════════════════════════════════════════════════

async function handleExportMenu(interaction, settings) {
  if (!isAdmin(interaction.member)) {
    return interaction.reply({ content: '❌ Hanya admin yang dapat export data.', flags: MessageFlags.Ephemeral });
  }

  const modal = new ModalBuilder()
    .setCustomId(encode('tool_exportmod'))
    .setTitle('Export Data Pesanan');

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('from_date')
        .setLabel('Tanggal Mulai (DD-MM-YYYY, kosongkan = semua)')
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
        .setPlaceholder('01-01-2026')
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('to_date')
        .setLabel('Tanggal Akhir (DD-MM-YYYY, kosongkan = hari ini)')
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
        .setPlaceholder('28-02-2026')
    )
  );

  await interaction.showModal(modal);
}

async function handleExportModal(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const fromStr = interaction.fields.getTextInputValue('from_date')?.trim();
  const toStr = interaction.fields.getTextInputValue('to_date')?.trim();

  let startISO, endISO, rangeLabel;

  if (fromStr) {
    const fromMoment = moment.tz(fromStr, 'DD-MM-YYYY', TZ);
    if (!fromMoment.isValid()) {
      return interaction.editReply({ content: '❌ Format tanggal mulai tidak valid.' });
    }
    startISO = fromMoment.startOf('day').toISOString();
  } else {
    startISO = '2020-01-01T00:00:00.000Z'; // all-time
  }

  if (toStr) {
    const toMoment = moment.tz(toStr, 'DD-MM-YYYY', TZ);
    if (!toMoment.isValid()) {
      return interaction.editReply({ content: '❌ Format tanggal akhir tidak valid.' });
    }
    endISO = toMoment.endOf('day').toISOString();
  } else {
    endISO = moment.tz(TZ).endOf('day').toISOString();
  }

  rangeLabel = fromStr || toStr
    ? `${fromStr || 'awal'} s/d ${toStr || 'hari ini'}`
    : 'Semua Data';

  const orders = await orderRepo.getCompletedBetween(startISO, endISO);

  if (orders.length === 0) {
    return interaction.editReply({ content: `Tidak ada data pesanan selesai untuk: **${rangeLabel}**` });
  }

  // Build CSV
  const headerRow = ['Order ID', 'Tanggal Selesai', 'Pembeli', 'Produk', 'Qty', 'Modal', 'Harga Jual', 'Profit'].join(',');
  const dataRows = [];

  for (const order of orders) {
    const items = order.order_items || [];
    const productSummary = items.map(it => `${it.product_name} - ${it.variant_name}`).join(' | ');
    const totalQty = items.reduce((s, it) => s + it.qty, 0);
    const completedDate = moment(order.completed_at || order.updated_at).tz(TZ).format('DD/MM/YYYY HH:mm');

    dataRows.push([
      order.short_code,
      completedDate,
      `"${order.discord_username}"`,
      `"${productSummary}"`,
      totalQty,
      order.cost_int || 0,
      order.final_sell_int || order.total_int || 0,
      order.profit_int || 0,
    ].join(','));
  }

  // Totals row
  const totalCost = orders.reduce((s, o) => s + (o.cost_int || 0), 0);
  const totalSell = orders.reduce((s, o) => s + (o.final_sell_int || o.total_int || 0), 0);
  const totalProfit = orders.reduce((s, o) => s + (o.profit_int || 0), 0);
  dataRows.push('');
  dataRows.push(['TOTAL', '', '', '', '', totalCost, totalSell, totalProfit].join(','));

  const csv = [headerRow, ...dataRows].join('\n');
  const buffer = Buffer.from(csv, 'utf-8');
  const dateStr = moment.tz(TZ).format('YYYYMMDD_HHmm');
  const attachment = new AttachmentBuilder(buffer, { name: `JambiStore_Export_${dateStr}.csv` });

  await interaction.editReply({
    content: `✅ Export selesai — **${orders.length}** pesanan (${rangeLabel})`,
    files: [attachment],
  });
}

// ═══════════════════════════════════════════════════════════════
//  HELP — role-aware command list
// ═══════════════════════════════════════════════════════════════

async function handleHelp(interaction, settings) {
  const level = getRoleLevel(interaction.member, settings);

  const sections = [];

  // Everyone
  sections.push({
    title: '👤 Perintah Umum',
    commands: [
      { name: 'Beli Produk',      desc: 'Beli dari panel toko di channel kategori' },
      { name: 'Cek Pesanan',      desc: 'Ketik Order ID di panel user' },
      { name: 'Cek Stok',         desc: 'Lihat ketersediaan di panel toko' },
      { name: 'Cek Garansi',      desc: 'Masukkan Order ID untuk cek garansi' },
      { name: 'Profil',           desc: 'Lihat riwayat transaksi kamu' },
    ],
  });

  // Staff+
  if (level >= ROLE_LEVELS.STAFF) {
    sections.push({
      title: '🛡️ Perintah Staff',
      commands: [
        { name: 'Tiket Controls',    desc: 'Tambah/edit item, override harga, selesaikan pesanan (di tiket)' },
        { name: 'Summary',           desc: 'Ringkasan penjualan (hari ini, kemarin, minggu, bulan, custom)' },
        { name: 'Ticket Stats',      desc: 'Statistik tiket aktif dan selesai' },
        { name: 'Sales Top',         desc: 'Produk terlaris sepanjang masa' },
        { name: 'Show QR',           desc: 'Tampilkan QR pembayaran di tiket (tombol di panel tiket)' },
      ],
    });
  }

  // Manager+
  if (level >= ROLE_LEVELS.MANAGER) {
    sections.push({
      title: '📋 Perintah Manager',
      commands: [
        { name: 'Kelola Kategori',   desc: 'CRUD kategori dari admin panel' },
        { name: 'Kelola Produk',     desc: 'CRUD produk dari admin panel' },
        { name: 'Kelola Varian',     desc: 'CRUD varian dari admin panel' },
        { name: 'Rebuild Panel',     desc: 'Perbarui panel toko di semua channel' },
      ],
    });
  }

  // Owner/Admin
  if (level >= ROLE_LEVELS.OWNER) {
    sections.push({
      title: '👑 Perintah Owner / Admin',
      commands: [
        { name: 'Export',            desc: 'Export data pesanan ke CSV' },
        { name: 'Setup',            desc: 'Konfigurasi channel, role, dan pengaturan toko' },
        { name: 'Set QR',            desc: 'Tambah/update QR Code pembayaran' },
        { name: 'Hapus QR',          desc: 'Hapus QR Code yang tersimpan' },
        { name: '/ann',              desc: '(Slash) Kirim pengumuman' },
        { name: '/ann-auto',         desc: '(Slash) Jadwalkan pengumuman' },
        { name: '/testimonial',      desc: '(Slash) Post testimoni manual dengan screenshot' },
        { name: '/giveaway start',   desc: '(Slash) Mulai giveaway' },
        { name: '/giveaway reroll',  desc: '(Slash) Undi ulang pemenang giveaway' },
      ],
    });
  }

  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle('📖 Panduan Jambi Store')
    .setDescription('Berikut adalah fitur yang tersedia untuk role kamu.')
    .setFooter({ text: FOOTER })
    .setTimestamp();

  for (const section of sections) {
    const value = section.commands.map(c => `> **${c.name}** — ${c.desc}`).join('\n');
    embed.addFields({ name: section.title, value });
  }

  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

// ═══════════════════════════════════════════════════════════════
//  QR CODE — Set (admin), Show (staff in ticket), List, Delete
// ═══════════════════════════════════════════════════════════════

const settingsRepo = require('../db/repositories/settingsRepo');

// -- Set QR (admin panel → modal) --
async function handleSetQrModal(interaction, settings) {
  if (!isAdmin(interaction.member)) {
    return interaction.reply({ content: '❌ Hanya admin yang dapat mengatur QR.', flags: MessageFlags.Ephemeral });
  }

  const modal = new ModalBuilder()
    .setCustomId(encode('tool_setqrmod'))
    .setTitle('Tambah / Update QR Code');

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('qr_name')
        .setLabel('Nama QR (contoh: QRIS, Gopay, Dana)')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(30)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('qr_url')
        .setLabel('URL Gambar QR Code')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setPlaceholder('https://i.imgur.com/...')
    )
  );

  await interaction.showModal(modal);
}

async function handleSetQrSubmit(interaction, storeId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const name = interaction.fields.getTextInputValue('qr_name').trim().toLowerCase();
  const url = interaction.fields.getTextInputValue('qr_url').trim();

  if (!name || !url) {
    return interaction.editReply({ content: '❌ Nama dan URL harus diisi.' });
  }

  const currentSettings = await settingsRepo.getSettings(storeId);
  const qrCodes = currentSettings?.qr_codes || {};
  qrCodes[name] = url;

  await settingsRepo.upsertSettings(storeId, { qr_codes: qrCodes });

  await interaction.editReply({ content: `✅ QR Code **${name.toUpperCase()}** berhasil disimpan.` });
}

// -- Delete QR (admin panel → select) --
async function handleDeleteQrMenu(interaction, storeId, settings) {
  if (!isAdmin(interaction.member)) {
    return interaction.reply({ content: '❌ Hanya admin yang dapat menghapus QR.', flags: MessageFlags.Ephemeral });
  }

  const qrCodes = settings?.qr_codes || {};
  const names = Object.keys(qrCodes);

  if (names.length === 0) {
    return interaction.reply({ content: '❌ Belum ada QR Code yang tersimpan.', flags: MessageFlags.Ephemeral });
  }

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId(encode('tool_delqrsel', storeId))
    .setPlaceholder('Pilih QR Code untuk dihapus')
    .addOptions(names.slice(0, 25).map(n => ({
      label: n.toUpperCase(),
      value: n,
      description: qrCodes[n].substring(0, 80),
    })));

  await interaction.reply({
    content: '🗑️ Pilih QR Code yang ingin dihapus:',
    components: [new ActionRowBuilder().addComponents(selectMenu)],
    flags: MessageFlags.Ephemeral,
  });
}

async function handleDeleteQrSelect(interaction, storeId) {
  await interaction.deferUpdate();

  const name = interaction.values[0];
  const currentSettings = await settingsRepo.getSettings(storeId);
  const qrCodes = currentSettings?.qr_codes || {};

  if (!qrCodes[name]) {
    return interaction.editReply({ content: `❌ QR Code **${name}** tidak ditemukan.`, components: [] });
  }

  delete qrCodes[name];
  await settingsRepo.upsertSettings(storeId, { qr_codes: qrCodes });

  await interaction.editReply({ content: `✅ QR Code **${name.toUpperCase()}** berhasil dihapus.`, components: [] });
}

// -- List QR (admin/staff) --
async function handleListQr(interaction, settings) {
  if (!isStaff(interaction.member, settings?.staff_role_ids)) {
    return interaction.reply({ content: '❌ Hanya staff yang dapat melihat QR.', flags: MessageFlags.Ephemeral });
  }

  const qrCodes = settings?.qr_codes || {};
  const names = Object.keys(qrCodes);

  if (names.length === 0) {
    return interaction.reply({ content: 'Belum ada QR Code yang tersimpan.', flags: MessageFlags.Ephemeral });
  }

  const list = names.map(n => `• **${n.toUpperCase()}** — [Lihat](${qrCodes[n]})`).join('\n');

  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle('📷 Daftar QR Code Pembayaran')
    .setDescription(list)
    .setFooter({ text: FOOTER_ADMIN })
    .setTimestamp();

  await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

// -- Show QR in ticket (staff button → select QR → display embed) --
async function handleShowQrMenu(interaction, orderId, settings) {
  if (!isStaff(interaction.member, settings?.staff_role_ids)) {
    return interaction.reply({ content: '❌ Hanya staff yang dapat menampilkan QR.', flags: MessageFlags.Ephemeral });
  }

  const qrCodes = settings?.qr_codes || {};
  const names = Object.keys(qrCodes);

  if (names.length === 0) {
    return interaction.reply({ content: '❌ Belum ada QR Code. Admin harus menambahkan via panel terlebih dahulu.', flags: MessageFlags.Ephemeral });
  }

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId(encode('tool_showqrsel', orderId))
    .setPlaceholder('Pilih metode pembayaran')
    .addOptions(names.slice(0, 25).map(n => ({
      label: n.toUpperCase(),
      value: n,
    })));

  await interaction.reply({
    content: '📷 Pilih QR Code pembayaran untuk ditampilkan:',
    components: [new ActionRowBuilder().addComponents(selectMenu)],
    flags: MessageFlags.Ephemeral,
  });
}

async function handleShowQrSelect(interaction, orderId, settings) {
  const qrName = interaction.values[0];
  const qrCodes = settings?.qr_codes || {};
  const imageUrl = qrCodes[qrName];

  if (!imageUrl) {
    return interaction.update({ content: `❌ QR Code **${qrName}** tidak ditemukan.`, components: [] });
  }

  // Get the order total for display
  const order = await orderRepo.getById(orderId);
  const total = order?.total_int || 0;

  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle(`📷 QR Code Pembayaran — ${qrName.toUpperCase()}`)
    .setDescription('Silakan scan QR Code di bawah ini dan **pastikan jumlah transfer sesuai** dengan yang tertera.')
    .setImage(imageUrl)
    .addFields({ name: '💰 Total Transfer', value: `**${formatRp(total)}**` })
    .setFooter({ text: FOOTER })
    .setTimestamp();

  // Send the QR embed publicly in the ticket channel (not ephemeral)
  await interaction.update({ content: '✅ QR Code ditampilkan.', components: [] });
  await interaction.channel.send({ embeds: [embed] });
}

module.exports = {
  handleSummaryMenu, handleSummarySelect, handleSummaryRangeModal,
  handleTicketStats, handleSalesTop,
  handleExportMenu, handleExportModal,
  handleHelp,
  // QR
  handleSetQrModal, handleSetQrSubmit,
  handleDeleteQrMenu, handleDeleteQrSelect,
  handleListQr,
  handleShowQrMenu, handleShowQrSelect,
};
