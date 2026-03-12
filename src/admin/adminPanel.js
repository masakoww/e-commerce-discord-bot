// ─────────────────────────────────────────────────────────────────
// adminPanel.js — Full management panel with CRUD
// Category, Product, Variant — create/edit/delete/toggle
// Auto-rebuilds category panel after every change.
// Phase 2.9: 3 top-level buttons (Operasional, Katalog, Pengaturan)
// ─────────────────────────────────────────────────────────────────

const {
  ActionRowBuilder, StringSelectMenuBuilder, ModalBuilder,
  TextInputBuilder, TextInputStyle, MessageFlags,
  ButtonBuilder, ButtonStyle
} = require('discord.js');
const { encode, decode } = require('../utils/customId');
const { isAdmin } = require('../utils/permissions');
const settingsRepo = require('../db/repositories/settingsRepo');
const categoryRepo = require('../db/repositories/categoryRepo');
const productRepo = require('../db/repositories/productRepo');
const variantRepo = require('../db/repositories/variantRepo');
const panelRegistryRepo = require('../db/repositories/panelRegistryRepo');
const { postOrUpdateShopPanel } = require('../panels/shopPanel');
const { postOrUpdateUserPanel } = require('../panels/userPanel');
const { postRequestPanel } = require('../panels/requestPanel');
const importCatalog = require('./importCatalog');
const { ChannelType } = require('discord.js');
const ui = require('../utils/uiKit');
const { ICON } = require('../ui/theme');
const copy = require('../copy/id-ID');
const { formatRp } = require('../utils/formatPrice');

const setupWizard = require('./setupWizard');

// ── Helpers ─────────────────────────────────────────────────────

function adminGuard(interaction) {
  if (!isAdmin(interaction.member)) {
    interaction.reply({ content: copy.admin.noPermission, flags: MessageFlags.Ephemeral });
    return false;
  }
  return true;
}

async function autoRebuildPanel(client, categoryId, storeId) {
  try {
    const cat = await categoryRepo.getById(categoryId);
    if (cat && cat.discord_channel_id) {
      await postOrUpdateShopPanel(client, cat, storeId);
    }
  } catch (e) {
    console.error('[Admin] Auto-rebuild failed for category:', categoryId, e.message);
  }
}

// ── Embed + Buttons ─────────────────────────────────────────────

function buildAdminPanelEmbed() {
  return ui.adminPanelEmbed();
}

function buildAdminPanelButtons() {
  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_mainsel'))
    .setPlaceholder(copy.admin.mainPlaceholder)
    .addOptions([
      { label: 'Operasional Order', value: 'operasional', emoji: '📋', description: 'Summary, statistik, ekspor, impor' },
      { label: 'Kelola Katalog',    value: 'katalog',     emoji: '🗂️', description: 'Kategori, produk, varian' },
      { label: 'Pengaturan',        value: 'settings',    emoji: '⚙️', description: 'Konfigurasi toko' },
    ]);
  return [new ActionRowBuilder().addComponents(sm)];
}

// ── Admin Main Select (Phase 2.9.5) ────────────────────────────

async function handleMainSelect(interaction, storeId) {
  const val = interaction.values[0];
  if (val === 'operasional') return handleOperasionalMenu(interaction);
  if (val === 'katalog')     return handleKatalogMenu(interaction);
  if (val === 'settings')    return handleSetupSettings(interaction, storeId);
}

// ── Operasional Menu (Phase 2.9) ───────────────────────────────

async function handleOperasionalMenu(interaction) {
  if (!adminGuard(interaction)) return;
  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_operasionalsel'))
    .setPlaceholder('Pilih aksi operasional')
    .addOptions([
      { label: 'Summary Penjualan',   value: 'summary',     emoji: '📊', description: 'Laporan penjualan harian/mingguan/bulanan' },
      { label: 'Statistik Tiket',     value: 'ticketstats', emoji: '📋', description: 'Total selesai, pending, dan dibatalkan' },
      { label: 'Produk Terlaris',     value: 'salestop',    emoji: '🔥', description: 'Top 10 produk berdasarkan transaksi' },
      { label: 'Export Data',         value: 'export',      emoji: '📥', description: 'Export pesanan selesai ke CSV' },
      { label: 'Import Katalog',      value: 'import',      emoji: '📤', description: 'Import katalog dari file CSV' },
      { label: 'Post Panel Request',  value: 'postrequest',   emoji: '📝', description: 'Post panel "Buat Ticket Pembelian"' },
      { label: 'Post Panel Garansi',  value: 'postguarantee', emoji: '🛡️', description: 'Post panel "Klaim Garansi"' },
      { label: 'Set QR Code',         value: 'setqr',         emoji: '📷', description: 'Atur gambar QRIS/Payment untuk tiket' },
      { label: 'List QR Code',        value: 'listqr',        emoji: '📋', description: 'Lihat daftar QR Code aktif' },
      { label: 'Hapus QR Code',       value: 'delqr',         emoji: '🗑️', description: 'Hapus QR Code dari sistem' },
      { label: 'Rebuild Semua Panel', value: 'rebuild',        emoji: '🔄', description: 'Perbarui panel toko di semua channel' },
    ]);
  await interaction.reply({
    content: '📋 **Operasional Order** — Pilih aksi.',
    components: [new ActionRowBuilder().addComponents(sm)],
    flags: MessageFlags.Ephemeral,
  });
}

// ── Katalog Menu (Kategori / Produk / Varian) ─────────────────────

async function handleKatalogMenu(interaction) {
  if (!adminGuard(interaction)) return;
  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_katalogsel'))
    .setPlaceholder('Pilih bagian katalog yang ingin dikelola')
    .addOptions([
      { label: 'Kelola Kategori', value: 'cat',  emoji: '📁', description: 'Buat, edit, toggle, atau hapus kategori' },
      { label: 'Kelola Produk',   value: 'prod', emoji: '📦', description: 'Buat, edit, toggle, atau hapus produk' },
      { label: 'Kelola Varian',   value: 'var',  emoji: '🏷️', description: 'Buat, edit, toggle, atau hapus varian' },
    ]);
  await interaction.reply({
    content: '🗂️ **Katalog** — Pilih bagian yang ingin dikelola.',
    components: [new ActionRowBuilder().addComponents(sm)],
    flags: MessageFlags.Ephemeral,
  });
}

async function handleKatalogSelect(interaction, storeId) {
  const val = interaction.values[0];

  if (val === 'cat') {
    const sm = new StringSelectMenuBuilder()
      .setCustomId(encode('adm_cataction'))
      .setPlaceholder(copy.admin.manage.selectAction)
      .addOptions([
        { label: 'Buat Kategori',    value: 'create', emoji: '➕' },
        { label: 'Edit Kategori',    value: 'edit',   emoji: '✏️' },
        { label: 'Hapus/Nonaktifkan',value: 'delete', emoji: '🗑️' },
      ]);
    return interaction.update({ content: copy.admin.manage.catTitle, components: [new ActionRowBuilder().addComponents(sm)] });
  }

  if (val === 'prod') {
    const sm = new StringSelectMenuBuilder()
      .setCustomId(encode('adm_prodaction'))
      .setPlaceholder(copy.admin.manage.selectAction)
      .addOptions([
        { label: 'Buat Produk',    value: 'create', emoji: '➕' },
        { label: 'Edit Produk',    value: 'edit',   emoji: '✏️' },
        { label: 'Toggle Aktif',   value: 'toggle', emoji: '🔄' },
        { label: 'Hapus Produk',   value: 'delete', emoji: '🗑️' },
      ]);
    return interaction.update({ content: copy.admin.manage.prodTitle, components: [new ActionRowBuilder().addComponents(sm)] });
  }

  if (val === 'var') {
    const sm = new StringSelectMenuBuilder()
      .setCustomId(encode('adm_varaction'))
      .setPlaceholder(copy.admin.manage.selectAction)
      .addOptions([
        { label: 'Buat Varian',    value: 'create', emoji: '➕' },
        { label: 'Edit Varian',    value: 'edit',   emoji: '✏️' },
        { label: 'Toggle Tersedia',value: 'toggle', emoji: '🔄' },
        { label: 'Hapus Varian',   value: 'delete', emoji: '🗑️' },
      ]);
    return interaction.update({ content: copy.admin.manage.varTitle, components: [new ActionRowBuilder().addComponents(sm)] });
  }
}

// ── Laporan Menu ─────────────────────────────────────────────────

async function handleLaporanMenu(interaction) {
  if (!adminGuard(interaction)) return;
  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_laporansel'))
    .setPlaceholder('Pilih jenis laporan')
    .addOptions([
      { label: 'Summary Penjualan',  value: 'summary',     emoji: '📊', description: 'Hari ini, kemarin, minggu, bulan, atau custom' },
      { label: 'Statistik Tiket',    value: 'ticketstats', emoji: '📋', description: 'Total selesai, pending, dan dibatalkan' },
      { label: 'Produk Terlaris',    value: 'salestop',    emoji: '🔥', description: 'Top 10 produk berdasarkan transaksi' },
    ]);
  await interaction.reply({
    content: '📊 **Laporan** — Pilih jenis laporan yang ingin dilihat.',
    components: [new ActionRowBuilder().addComponents(sm)],
    flags: MessageFlags.Ephemeral,
  });
}

// ── Utilitas Menu ─────────────────────────────────────────────────

async function handleUtilitasMenu(interaction) {
  if (!adminGuard(interaction)) return;
  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_utilitassel'))
    .setPlaceholder('Pilih utilitas')
    .addOptions([
      { label: 'Rebuild Semua Panel', value: 'rebuild', emoji: '🔄', description: 'Perbarui panel toko di semua channel aktif' },
      { label: 'Export Data',          value: 'export',  emoji: '📥', description: 'Export pesanan selesai ke CSV' },
      { label: 'Set QR Code',          value: 'setqr',   emoji: '📷', description: 'Tambah atau perbarui QR pembayaran' },
      { label: 'Lihat QR Code',        value: 'listqr',  emoji: '📋', description: 'Daftar QR Code yang tersimpan' },
      { label: 'Hapus QR Code',        value: 'delqr',   emoji: '🗑️', description: 'Hapus QR Code yang tidak digunakan' },
    ]);
  await interaction.reply({
    content: '🔧 **Utilitas** — Pilih aksi yang ingin dijalankan.',
    components: [new ActionRowBuilder().addComponents(sm)],
    flags: MessageFlags.Ephemeral,
  });
}

// ── Setup Settings ──────────────────────────────────────────────

async function handleSetupSettings(interaction, storeId) {
  return setupWizard.showSetupWizard(interaction, storeId);
}

async function handleSettingsModal(interaction, storeId) {
  console.warn('[Admin] Legacy settings modal triggered.');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await interaction.editReply({ content: 'Pengaturan sekarang menggunakan menu Pengaturan.' });
}

// ═══════════════════════════════════════════════════════════════
//  CATEGORY MANAGEMENT
// ═══════════════════════════════════════════════════════════════

async function handleManageCategory(interaction, storeId) {
  if (!adminGuard(interaction)) return;

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_cataction'))
    .setPlaceholder(copy.admin.manage.selectAction)
    .addOptions([
      { label: 'Buat Kategori',  value: 'create',  emoji: '➕' },
      { label: 'Edit Kategori',  value: 'edit',    emoji: '✏️' },
      { label: 'Hapus Kategori', value: 'delete',  emoji: '🗑️' },
    ]);

  await interaction.reply({
    content: copy.admin.manage.catTitle,
    components: [new ActionRowBuilder().addComponents(sm)],
    flags: MessageFlags.Ephemeral,
  });
}

async function handleCatActionSelect(interaction, storeId) {
  const action = interaction.values[0];

  if (action === 'create') {
    const modal = new ModalBuilder()
      .setCustomId(encode('adm_createcatmod'))
      .setTitle(copy.admin.category.modalTitle);
    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('cat_name').setLabel(copy.admin.category.nameLabel).setStyle(TextInputStyle.Short).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('cat_banner').setLabel(copy.admin.category.bannerLabel).setStyle(TextInputStyle.Short).setRequired(false).setPlaceholder('https://...')
      )
    );
    return interaction.showModal(modal);
  }

  const cats = await categoryRepo.list(storeId, false);
  if (cats.length === 0) return interaction.update({ content: copy.admin.category.noCats, components: [] });

  const customAction = action === 'edit' ? 'adm_cateditsel' : 'adm_catdelsel';
  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode(customAction))
    .setPlaceholder('Pilih kategori')
    .addOptions(cats.slice(0, 25).map(c => ({
      label: `${c.is_active ? '✅' : '❌'} ${c.name}`.substring(0, 100),
      value: c.id,
    })));

  await interaction.update({
    content: action === 'edit' ? copy.admin.manage.editCatSel : copy.admin.manage.delCatSel,
    components: [new ActionRowBuilder().addComponents(sm)],
  });
}

// Create Category
async function handleCreateCategoryModal(interaction, storeId, settings) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const name = interaction.fields.getTextInputValue('cat_name').trim();
  const banner = interaction.fields.getTextInputValue('cat_banner')?.trim() || null;
  if (!name) return interaction.editReply({ content: copy.admin.category.nameEmpty });

  const parentId = settings?.shop_parent_category_id;
  const ch = await interaction.guild.channels.create({
    name: name.toLowerCase().replace(/\s+/g, '-'),
    type: ChannelType.GuildText,
    parent: parentId || undefined,
    topic: `Kategori: ${name}`,
  });

  const category = await categoryRepo.create(storeId, name, ch.id, 0, banner);
  await postOrUpdateShopPanel(interaction.client, category, storeId);
  await interaction.editReply({ content: copy.admin.category.success(name, `${ch}`) });
}

// Edit Category — select → modal
async function handleCatEditSelect(interaction) {
  const catId = interaction.values[0];
  const cat = await categoryRepo.getById(catId);
  if (!cat) return interaction.update({ content: copy.admin.manage.notFound, components: [] });

  const modal = new ModalBuilder()
    .setCustomId(encode('adm_cateditmod', catId))
    .setTitle(copy.admin.category.editTitle);
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('cat_name').setLabel(copy.admin.category.nameLabel).setStyle(TextInputStyle.Short).setRequired(true).setValue(cat.name)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('cat_banner').setLabel(copy.admin.category.bannerLabel).setStyle(TextInputStyle.Short).setRequired(false).setValue(cat.banner_url || '')
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('cat_tos').setLabel('Ketentuan Layanan (kosongkan = default)').setStyle(TextInputStyle.Paragraph).setRequired(false).setValue(cat.tos_text || '')
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('cat_info').setLabel('Info Kategori (kosongkan = default)').setStyle(TextInputStyle.Paragraph).setRequired(false).setValue(cat.info_text || '')
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('cat_desc').setLabel('Deskripsi Panel (kosongkan = default)').setStyle(TextInputStyle.Short).setRequired(false).setValue(cat.panel_description || '')
    )
  );
  await interaction.showModal(modal);
}

async function handleCatEditModal(interaction, categoryId, storeId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const name = interaction.fields.getTextInputValue('cat_name').trim();
  const banner = interaction.fields.getTextInputValue('cat_banner')?.trim() || null;
  const tosText = interaction.fields.getTextInputValue('cat_tos')?.trim() || null;
  const infoText = interaction.fields.getTextInputValue('cat_info')?.trim() || null;
  const panelDesc = interaction.fields.getTextInputValue('cat_desc')?.trim() || null;
  if (!name) return interaction.editReply({ content: copy.admin.category.nameEmpty });

  await categoryRepo.update(categoryId, {
    name, banner_url: banner,
    tos_text: tosText, info_text: infoText,
    panel_description: panelDesc,
  });

  // Rename Discord channel if possible
  const cat = await categoryRepo.getById(categoryId);
  if (cat?.discord_channel_id) {
    try {
      const ch = await interaction.guild.channels.fetch(cat.discord_channel_id);
      if (ch) await ch.setName(name.toLowerCase().replace(/\s+/g, '-'));
    } catch (_) {}
  }

  await autoRebuildPanel(interaction.client, categoryId, storeId);
  await interaction.editReply({ content: copy.admin.category.editSuccess(name) });
}

// Delete Category — select → confirm
async function handleCatDelSelect(interaction, storeId) {
  const catId = interaction.values[0];
  const cat = await categoryRepo.getById(catId);
  if (!cat) return interaction.update({ content: copy.admin.manage.notFound, components: [] });

  const used = await categoryRepo.isUsedInOrders(catId);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(encode('adm_catdelconf', catId)).setLabel(used ? 'Nonaktifkan' : 'Hapus Permanen').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(encode('adm_dismiss')).setLabel('Batal').setStyle(ButtonStyle.Secondary)
  );

  const msg = used
    ? copy.admin.category.delUsed(cat.name)
    : copy.admin.category.delConfirm(cat.name);

  await interaction.update({ content: msg, components: [row] });
}

async function handleCatDelConfirm(interaction, categoryId, storeId) {
  await interaction.deferUpdate();
  const used = await categoryRepo.isUsedInOrders(categoryId);

  if (used) {
    // Soft-delete: mark inactive so it never appears in buy/rebuild flows
    await categoryRepo.softDelete(categoryId);
  } else {
    // Hard-delete: also remove Discord channel + panel_registry entry
    const cat = await categoryRepo.getById(categoryId);
    if (cat?.discord_channel_id) {
      try {
        const ch = await interaction.guild.channels.fetch(cat.discord_channel_id);
        if (ch) await ch.delete('Kategori dihapus via admin panel.');
      } catch (_) {}
    }
    // Remove stale panel_registry entry so rebuild never tries this category again
    try {
      await panelRegistryRepo.deleteByRef(storeId, 'shop', categoryId);
    } catch (_) {}
    await categoryRepo.hardDelete(categoryId);
  }

  await interaction.editReply({
    content: used ? copy.admin.category.softDeleted : copy.admin.category.hardDeleted,
    components: [],
  });
}

// ═══════════════════════════════════════════════════════════════
//  PRODUCT MANAGEMENT
// ═══════════════════════════════════════════════════════════════

async function handleManageProduct(interaction, storeId) {
  if (!adminGuard(interaction)) return;

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_prodaction'))
    .setPlaceholder(copy.admin.manage.selectAction)
    .addOptions([
      { label: 'Buat Produk',    value: 'create',  emoji: '➕' },
      { label: 'Edit Produk',    value: 'edit',    emoji: '✏️' },
      { label: 'Toggle Produk',  value: 'toggle',  emoji: '🔄' },
      { label: 'Hapus Produk',   value: 'delete',  emoji: '🗑️' },
    ]);

  await interaction.reply({
    content: copy.admin.manage.prodTitle,
    components: [new ActionRowBuilder().addComponents(sm)],
    flags: MessageFlags.Ephemeral,
  });
}

async function handleProdActionSelect(interaction, storeId) {
  const action = interaction.values[0];
  const cats = await categoryRepo.list(storeId, false);
  if (cats.length === 0) return interaction.update({ content: copy.admin.category.noCats, components: [] });

  const actionMap = {
    create: 'adm_prodcatsel',
    edit:   'adm_prodeditcatsel',
    toggle: 'adm_togprodcat',
    delete: 'adm_proddelcatsel',
  };

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode(actionMap[action]))
    .setPlaceholder('Pilih kategori')
    .addOptions(cats.slice(0, 25).map(c => ({ label: c.name.substring(0, 100), value: c.id })));

  await interaction.update({
    content: copy.admin.product.selCat,
    components: [new ActionRowBuilder().addComponents(sm)],
  });
}

// Create Product — catsel → modal
async function handleProductCategorySelect(interaction) {
  const catId = interaction.values[0];
  const modal = new ModalBuilder().setCustomId(encode('adm_prodmod', catId)).setTitle(copy.admin.product.modalTitle);
  modal.addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('prod_name').setLabel(copy.admin.product.nameLabel).setStyle(TextInputStyle.Short).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('prod_desc').setLabel(copy.admin.product.descLabel).setStyle(TextInputStyle.Paragraph).setRequired(false)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('prod_emoji').setLabel('Emoji (opsional, contoh: <:spotify:123>)').setStyle(TextInputStyle.Short).setRequired(false))
  );
  await interaction.showModal(modal);
}

async function handleProductModal(interaction, categoryId, storeId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const name = interaction.fields.getTextInputValue('prod_name').trim();
  const desc = interaction.fields.getTextInputValue('prod_desc').trim() || null;
  const emoji = interaction.fields.getTextInputValue('prod_emoji')?.trim() || null;
  if (!name) return interaction.editReply({ content: copy.admin.product.nameEmpty });

  await productRepo.create({ categoryId, name, description: desc, emoji });
  await autoRebuildPanel(interaction.client, categoryId, storeId);
  await interaction.editReply({ content: copy.admin.product.success(name) });
}

// Edit Product — catsel → prodsel → modal
async function handleProdEditCatSelect(interaction) {
  const catId = interaction.values[0];
  const prods = await productRepo.listByCategoryAll(catId);
  if (prods.length === 0) return interaction.update({ content: copy.admin.manage.noProds, components: [] });

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_prodeditsel'))
    .setPlaceholder('Pilih produk')
    .addOptions(prods.slice(0, 25).map(p => ({
      label: `${p.is_active ? '✅' : '❌'} ${p.name}`.substring(0, 100),
      value: p.id,
    })));

  await interaction.update({ content: copy.admin.manage.editProdSel, components: [new ActionRowBuilder().addComponents(sm)] });
}

async function handleProdEditSelect(interaction) {
  const prodId = interaction.values[0];
  const prod = await productRepo.getById(prodId);
  if (!prod) return interaction.update({ content: copy.admin.manage.notFound, components: [] });

  const modal = new ModalBuilder()
    .setCustomId(encode('adm_prodeditmod', prodId))
    .setTitle(copy.admin.product.editTitle);
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('prod_name').setLabel(copy.admin.product.nameLabel).setStyle(TextInputStyle.Short).setRequired(true).setValue(prod.name)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('prod_desc').setLabel(copy.admin.product.descLabel).setStyle(TextInputStyle.Paragraph).setRequired(false).setValue(prod.description || '')
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('prod_emoji').setLabel('Emoji (opsional, contoh: <:spotify:123>)').setStyle(TextInputStyle.Short).setRequired(false).setValue(prod.emoji || '')
    )
  );
  await interaction.showModal(modal);
}

async function handleProdEditModal(interaction, productId, storeId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const name = interaction.fields.getTextInputValue('prod_name').trim();
  const desc = interaction.fields.getTextInputValue('prod_desc').trim() || null;
  const emoji = interaction.fields.getTextInputValue('prod_emoji')?.trim() || null;
  if (!name) return interaction.editReply({ content: copy.admin.product.nameEmpty });

  const prod = await productRepo.getById(productId);
  await productRepo.update(productId, { name, description: desc, emoji });
  if (prod) await autoRebuildPanel(interaction.client, prod.category_id, storeId);
  await interaction.editReply({ content: copy.admin.product.editSuccess(name) });
}

// Toggle Product
async function handleToggleProduct(interaction, storeId) {
  if (!adminGuard(interaction)) return;
  const cats = await categoryRepo.list(storeId, false);
  if (cats.length === 0) return interaction.reply({ content: copy.admin.category.noCats, flags: MessageFlags.Ephemeral });

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_togprodcat'))
    .setPlaceholder('Pilih kategori')
    .addOptions(cats.slice(0, 25).map(c => ({ label: c.name.substring(0, 100), value: c.id })));

  await interaction.reply({ content: copy.admin.toggle.selCat, components: [new ActionRowBuilder().addComponents(sm)], flags: MessageFlags.Ephemeral });
}

async function handleToggleProductCatSelect(interaction) {
  const catId = interaction.values[0];
  const prods = await productRepo.listByCategoryAll(catId);
  if (prods.length === 0) return interaction.update({ content: copy.admin.toggle.noProds, components: [] });

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_togprodsel'))
    .setPlaceholder('Pilih produk')
    .addOptions(prods.slice(0, 25).map(p => ({
      label: `${p.is_active ? '✅' : '❌'} ${p.name}`.substring(0, 100),
      description: p.is_active ? 'Aktif' : 'Nonaktif',
      value: p.id,
    })));

  await interaction.update({ content: copy.admin.toggle.selProd, components: [new ActionRowBuilder().addComponents(sm)] });
}

async function handleToggleProductSelect(interaction, storeId) {
  await interaction.deferUpdate();
  const prodId = interaction.values[0];
  const prod = await productRepo.getById(prodId);
  const toggled = await productRepo.toggleActive(prodId);
  if (prod) await autoRebuildPanel(interaction.client, prod.category_id, storeId);
  await interaction.editReply({ content: copy.admin.toggle.prodDone(toggled.name, toggled.is_active), components: [] });
}

// Delete Product — catsel → prodsel → confirm
async function handleProdDelCatSelect(interaction) {
  const catId = interaction.values[0];
  const prods = await productRepo.listByCategoryAll(catId);
  if (prods.length === 0) return interaction.update({ content: copy.admin.manage.noProds, components: [] });

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_proddelsel'))
    .setPlaceholder('Pilih produk')
    .addOptions(prods.slice(0, 25).map(p => ({
      label: p.name.substring(0, 100),
      value: p.id,
    })));

  await interaction.update({ content: copy.admin.manage.delProdSel, components: [new ActionRowBuilder().addComponents(sm)] });
}

async function handleProdDelSelect(interaction, storeId) {
  const prodId = interaction.values[0];
  const prod = await productRepo.getById(prodId);
  if (!prod) return interaction.update({ content: copy.admin.manage.notFound, components: [] });

  const used = await productRepo.isUsedInOrders(prodId);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(encode('adm_proddelconf', prodId)).setLabel(used ? 'Nonaktifkan' : 'Hapus Permanen').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(encode('adm_dismiss')).setLabel('Batal').setStyle(ButtonStyle.Secondary)
  );

  const msg = used
    ? copy.admin.product.delUsed(prod.name)
    : copy.admin.product.delConfirm(prod.name);

  await interaction.update({ content: msg, components: [row] });
}

async function handleProdDelConfirm(interaction, productId, storeId) {
  await interaction.deferUpdate();
  const prod = await productRepo.getById(productId);
  const used = await productRepo.isUsedInOrders(productId);

  if (used) {
    await productRepo.softDelete(productId);
  } else {
    await productRepo.hardDelete(productId);
  }

  if (prod) await autoRebuildPanel(interaction.client, prod.category_id, storeId);
  await interaction.editReply({
    content: used ? copy.admin.product.softDeleted : copy.admin.product.hardDeleted,
    components: [],
  });
}

// ═══════════════════════════════════════════════════════════════
//  VARIANT MANAGEMENT
// ═══════════════════════════════════════════════════════════════

async function handleManageVariant(interaction, storeId) {
  if (!adminGuard(interaction)) return;

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_varaction'))
    .setPlaceholder(copy.admin.manage.selectAction)
    .addOptions([
      { label: 'Buat Varian',    value: 'create',  emoji: '➕' },
      { label: 'Edit Varian',    value: 'edit',    emoji: '✏️' },
      { label: 'Toggle Varian',  value: 'toggle',  emoji: '🔄' },
      { label: 'Hapus Varian',   value: 'delete',  emoji: '🗑️' },
    ]);

  await interaction.reply({
    content: copy.admin.manage.varTitle,
    components: [new ActionRowBuilder().addComponents(sm)],
    flags: MessageFlags.Ephemeral,
  });
}

async function handleVarActionSelect(interaction, storeId) {
  const action = interaction.values[0];
  const cats = await categoryRepo.list(storeId, false);
  if (cats.length === 0) return interaction.update({ content: copy.admin.category.noCats, components: [] });

  const actionMap = {
    create: 'adm_varcatsel',
    edit:   'adm_vareditcatsel',
    toggle: 'adm_togvarcat',
    delete: 'adm_vardelcatsel',
  };

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode(actionMap[action]))
    .setPlaceholder('Pilih kategori')
    .addOptions(cats.slice(0, 25).map(c => ({ label: c.name.substring(0, 100), value: c.id })));

  await interaction.update({
    content: copy.admin.variant.selCat,
    components: [new ActionRowBuilder().addComponents(sm)],
  });
}

// Create Variant — catsel → prodsel → modal
async function handleVariantCategorySelect(interaction) {
  const catId = interaction.values[0];
  const prods = await productRepo.listByCategoryAll(catId);
  if (prods.length === 0) return interaction.update({ content: copy.admin.variant.noProds, components: [] });

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_varprodsel'))
    .setPlaceholder('Pilih produk')
    .addOptions(prods.slice(0, 25).map(p => ({ label: p.name.substring(0, 100), value: p.id })));

  await interaction.update({ content: copy.admin.variant.selProd, components: [new ActionRowBuilder().addComponents(sm)] });
}

async function handleVariantProductSelect(interaction) {
  const prodId = interaction.values[0];

  // Max 10 variants per product
  const count = await variantRepo.countByProduct(prodId);
  if (count >= 10) {
    return interaction.update({ content: copy.admin.variant.maxReached, components: [] });
  }

  const modal = new ModalBuilder().setCustomId(encode('adm_varmod', prodId)).setTitle(copy.admin.variant.modalTitle);
  modal.addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('var_name').setLabel(copy.admin.variant.nameLabel).setStyle(TextInputStyle.Short).setRequired(true)),
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('var_price').setLabel(copy.admin.variant.priceLabel).setStyle(TextInputStyle.Short).setRequired(true))
  );
  await interaction.showModal(modal);
}

async function handleVariantModal(interaction, productId, storeId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const name  = interaction.fields.getTextInputValue('var_name').trim();
  const price = parseInt(interaction.fields.getTextInputValue('var_price'), 10);
  if (!name) return interaction.editReply({ content: copy.admin.variant.nameEmpty });
  if (isNaN(price) || price < 0) return interaction.editReply({ content: copy.admin.variant.badPrice });

  await variantRepo.create({ productId, name, priceInt: price });

  // Find category for auto-rebuild
  const prod = await productRepo.getById(productId);
  if (prod) await autoRebuildPanel(interaction.client, prod.category_id, storeId);
  await interaction.editReply({ content: copy.admin.variant.success(name, formatRp(price)) });
}

// Edit Variant — catsel → prodsel → varsel → modal
async function handleVarEditCatSelect(interaction) {
  const catId = interaction.values[0];
  const prods = await productRepo.listByCategoryAll(catId);
  if (prods.length === 0) return interaction.update({ content: copy.admin.manage.noProds, components: [] });

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_vareditprodsel'))
    .setPlaceholder('Pilih produk')
    .addOptions(prods.slice(0, 25).map(p => ({ label: p.name.substring(0, 100), value: p.id })));

  await interaction.update({ content: copy.admin.variant.selProd, components: [new ActionRowBuilder().addComponents(sm)] });
}

async function handleVarEditProdSelect(interaction) {
  const prodId = interaction.values[0];
  const vars = await variantRepo.listByProduct(prodId, false);
  if (vars.length === 0) return interaction.update({ content: copy.admin.toggle.noVars, components: [] });

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_vareditsel'))
    .setPlaceholder('Pilih varian')
    .addOptions(vars.slice(0, 25).map(v => ({
      label: `${v.name} — ${formatRp(v.price_int)}`.substring(0, 100),
      value: v.id,
    })));

  await interaction.update({ content: copy.admin.manage.editVarSel, components: [new ActionRowBuilder().addComponents(sm)] });
}

async function handleVarEditSelect(interaction) {
  const varId = interaction.values[0];
  const v = await variantRepo.getById(varId);
  if (!v) return interaction.update({ content: copy.admin.manage.notFound, components: [] });

  const modal = new ModalBuilder()
    .setCustomId(encode('adm_vareditmod', varId))
    .setTitle(copy.admin.variant.editTitle);
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('var_name').setLabel(copy.admin.variant.nameLabel).setStyle(TextInputStyle.Short).setRequired(true).setValue(v.name)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('var_price').setLabel(copy.admin.variant.priceLabel).setStyle(TextInputStyle.Short).setRequired(true).setValue(String(v.price_int))
    )
  );
  await interaction.showModal(modal);
}

async function handleVarEditModal(interaction, variantId, storeId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const name  = interaction.fields.getTextInputValue('var_name').trim();
  const price = parseInt(interaction.fields.getTextInputValue('var_price'), 10);
  if (!name) return interaction.editReply({ content: copy.admin.variant.nameEmpty });
  if (isNaN(price) || price < 0) return interaction.editReply({ content: copy.admin.variant.badPrice });

  const v = await variantRepo.getById(variantId);
  await variantRepo.update(variantId, { name, price_int: price });

  if (v) {
    const prod = await productRepo.getById(v.product_id);
    if (prod) await autoRebuildPanel(interaction.client, prod.category_id, storeId);
  }
  await interaction.editReply({ content: copy.admin.variant.editSuccess(name, formatRp(price)) });
}

// Toggle Variant
async function handleToggleVariant(interaction, storeId) {
  if (!adminGuard(interaction)) return;
  const cats = await categoryRepo.list(storeId, false);
  if (cats.length === 0) return interaction.reply({ content: copy.admin.category.noCats, flags: MessageFlags.Ephemeral });

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_togvarcat'))
    .setPlaceholder('Pilih kategori')
    .addOptions(cats.slice(0, 25).map(c => ({ label: c.name.substring(0, 100), value: c.id })));

  await interaction.reply({ content: copy.admin.toggle.selCat, components: [new ActionRowBuilder().addComponents(sm)], flags: MessageFlags.Ephemeral });
}

async function handleToggleVariantCatSelect(interaction) {
  const catId = interaction.values[0];
  const prods = await productRepo.listByCategoryAll(catId);
  if (prods.length === 0) return interaction.update({ content: copy.admin.toggle.noProds, components: [] });

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_togvarprod'))
    .setPlaceholder('Pilih produk')
    .addOptions(prods.slice(0, 25).map(p => ({ label: p.name.substring(0, 100), value: p.id })));

  await interaction.update({ content: copy.admin.toggle.selCat, components: [new ActionRowBuilder().addComponents(sm)] });
}

async function handleToggleVariantProdSelect(interaction) {
  const prodId = interaction.values[0];
  const vars = await variantRepo.listByProduct(prodId, false);
  if (vars.length === 0) return interaction.update({ content: copy.admin.toggle.noVars, components: [] });

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_togvarsel'))
    .setPlaceholder('Pilih varian')
    .addOptions(vars.slice(0, 25).map(v => ({
      label: `${v.is_available ? '✅' : '❌'} ${v.name}`.substring(0, 100),
      description: `${formatRp(v.price_int)} — ${v.is_available ? 'Tersedia' : 'Tidak Tersedia'}`,
      value: v.id,
    })));

  await interaction.update({ content: copy.admin.toggle.selVar, components: [new ActionRowBuilder().addComponents(sm)] });
}

async function handleToggleVariantSelect(interaction, storeId) {
  await interaction.deferUpdate();
  const varId = interaction.values[0];
  const v = await variantRepo.getById(varId);
  const toggled = await variantRepo.toggleAvailable(varId);

  if (v) {
    const prod = await productRepo.getById(v.product_id);
    if (prod) await autoRebuildPanel(interaction.client, prod.category_id, storeId);
  }
  await interaction.editReply({ content: copy.admin.toggle.varDone(toggled.name, toggled.is_available), components: [] });
}

// Delete Variant — catsel → prodsel → varsel → confirm
async function handleVarDelCatSelect(interaction) {
  const catId = interaction.values[0];
  const prods = await productRepo.listByCategoryAll(catId);
  if (prods.length === 0) return interaction.update({ content: copy.admin.manage.noProds, components: [] });

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_vardelprodsel'))
    .setPlaceholder('Pilih produk')
    .addOptions(prods.slice(0, 25).map(p => ({ label: p.name.substring(0, 100), value: p.id })));

  await interaction.update({ content: copy.admin.variant.selProd, components: [new ActionRowBuilder().addComponents(sm)] });
}

async function handleVarDelProdSelect(interaction) {
  const prodId = interaction.values[0];
  const vars = await variantRepo.listByProduct(prodId, false);
  if (vars.length === 0) return interaction.update({ content: copy.admin.toggle.noVars, components: [] });

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('adm_vardelsel'))
    .setPlaceholder('Pilih varian')
    .addOptions(vars.slice(0, 25).map(v => ({
      label: `${v.name} — ${formatRp(v.price_int)}`.substring(0, 100),
      value: v.id,
    })));

  await interaction.update({ content: copy.admin.manage.delVarSel, components: [new ActionRowBuilder().addComponents(sm)] });
}

async function handleVarDelSelect(interaction, storeId) {
  const varId = interaction.values[0];
  const v = await variantRepo.getById(varId);
  if (!v) return interaction.update({ content: copy.admin.manage.notFound, components: [] });

  const used = await variantRepo.isUsedInOrders(varId);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(encode('adm_vardelconf', varId)).setLabel(used ? 'Nonaktifkan' : 'Hapus Permanen').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(encode('adm_dismiss')).setLabel('Batal').setStyle(ButtonStyle.Secondary)
  );

  const msg = used
    ? copy.admin.variant.delUsed(v.name)
    : copy.admin.variant.delConfirm(v.name);

  await interaction.update({ content: msg, components: [row] });
}

async function handleVarDelConfirm(interaction, variantId, storeId) {
  await interaction.deferUpdate();
  const v = await variantRepo.getById(variantId);
  const used = await variantRepo.isUsedInOrders(variantId);

  if (used) {
    await variantRepo.softDelete(variantId);
  } else {
    await variantRepo.hardDelete(variantId);
  }

  if (v) {
    const prod = await productRepo.getById(v.product_id);
    if (prod) await autoRebuildPanel(interaction.client, prod.category_id, storeId);
  }

  await interaction.editReply({
    content: used ? copy.admin.variant.softDeleted : copy.admin.variant.hardDeleted,
    components: [],
  });
}

// ── Dismiss ─────────────────────────────────────────────────────

async function handleDismiss(interaction) {
  await interaction.update({ content: copy.admin.manage.cancelled, components: [] });
}

// ── Rebuild Panels ──────────────────────────────────────────────

async function handleRebuildPanels(interaction, storeId, settings) {
  if (!adminGuard(interaction)) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const { rebuildAllPanels } = require('../core/sync.service');
  const { ok, fail } = await rebuildAllPanels(interaction.client, storeId);

  await interaction.editReply({ content: copy.admin.rebuild.done(ok, fail) });
}

module.exports = {
  buildAdminPanelEmbed, buildAdminPanelButtons,
  handleMainSelect,
  // Phase 2.9: Operasional (replaces Laporan + Utilitas)
  handleOperasionalMenu,
  // Top-level menu handlers
  handleKatalogMenu, handleKatalogSelect,
  handleLaporanMenu,   // backward compat for old cached panels
  handleUtilitasMenu,  // backward compat for old cached panels
  // Settings / Wizard
  handleSetupSettings, handleSettingsModal,
  // Category CRUD
  handleManageCategory, handleCatActionSelect,
  handleCreateCategoryModal, handleCatEditSelect, handleCatEditModal,
  handleCatDelSelect, handleCatDelConfirm,
  // Product CRUD
  handleManageProduct, handleProdActionSelect,
  handleProductCategorySelect, handleProductModal,
  handleProdEditCatSelect, handleProdEditSelect, handleProdEditModal,
  handleToggleProduct, handleToggleProductCatSelect, handleToggleProductSelect,
  handleProdDelCatSelect, handleProdDelSelect, handleProdDelConfirm,
  // Variant CRUD
  handleManageVariant, handleVarActionSelect,
  handleVariantCategorySelect, handleVariantProductSelect, handleVariantModal,
  handleVarEditCatSelect, handleVarEditProdSelect, handleVarEditSelect, handleVarEditModal,
  handleToggleVariant, handleToggleVariantCatSelect, handleToggleVariantProdSelect, handleToggleVariantSelect,
  handleVarDelCatSelect, handleVarDelProdSelect, handleVarDelSelect, handleVarDelConfirm,
  // Misc
  handleDismiss, handleRebuildPanels,
};
