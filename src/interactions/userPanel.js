// ─────────────────────────────────────────────────────────────────
// interactions/userPanel.js — User-facing interactions (formal)
// ─────────────────────────────────────────────────────────────────

const {
  ModalBuilder, TextInputBuilder, TextInputStyle,
  ActionRowBuilder, MessageFlags
} = require('discord.js');
const { encode } = require('../utils/customId');
const orderRepo = require('../db/repositories/orderRepo');
const categoryRepo = require('../db/repositories/categoryRepo');
const ui = require('../utils/uiKit');
const copy = require('../copy/id-ID');

// ── Check Order ─────────────────────────────────────────────────

async function handleCheckOrder(interaction) {
  const modal = new ModalBuilder()
    .setCustomId(encode('ordermodal'))
    .setTitle(copy.order.modalTitle);

  modal.addComponents(new ActionRowBuilder().addComponents(
    new TextInputBuilder()
      .setCustomId('order_code')
      .setLabel(copy.order.inputLabel)
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(20)
  ));
  await interaction.showModal(modal);
}

async function handleOrderModal(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const code = interaction.fields.getTextInputValue('order_code').trim().toUpperCase();
  const order = await orderRepo.getByShortCode(code);

  if (!order) {
    return interaction.editReply({ content: copy.order.notFound(code) });
  }

  await interaction.editReply({ embeds: [ui.orderDetailEmbed(order)] });
}

// ── View Products (categories list) ─────────────────────────────

async function handleViewProducts(interaction, storeId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const categories = await categoryRepo.list(storeId, true);

  if (categories.length === 0) {
    return interaction.editReply({ content: copy.productList.empty });
  }

  await interaction.editReply({ embeds: [ui.productListEmbed(categories)] });
}

// ── FAQ ─────────────────────────────────────────────────────────

async function handleFaq(interaction) {
  await interaction.reply({
    embeds: [ui.faqEmbed()],
    flags: MessageFlags.Ephemeral,
  });
}

// ── History (user's own orders) ─────────────────────────────────

async function handleHistory(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const orders = await orderRepo.getByUserId(interaction.user.id).catch(() => null);

  if (!orders || orders.length === 0) {
    return interaction.editReply({ content: 'Tidak ada riwayat transaksi.' });
  }

  const { formatRp } = require('../utils/formatPrice');
  const sl = copy.order.status;
  const si = copy.order.statusIcon;

  const list = orders.slice(0, 10).map((o, i) =>
    `**${i + 1}.** \`${o.short_code}\` — ${si[o.status] || '❓'} ${sl[o.status] || o.status} — ${formatRp(o.total_int)}`
  ).join('\n');

  const embed = ui.brandEmbed()
    .setTitle('Riwayat Transaksi')
    .setDescription(list)
    .setFooter({ text: `Menampilkan ${Math.min(orders.length, 10)} dari ${orders.length} pesanan.` });

  await interaction.editReply({ embeds: [embed] });
}

// ── Popular Products ────────────────────────────────────────────

async function handlePopular(interaction, storeId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // Fetch popular products (most ordered) — graceful fallback
  let products = [];
  try {
    const productRepo = require('../db/repositories/productRepo');
    products = await productRepo.getPopular(storeId).catch(() => []);
  } catch (_) {}

  await interaction.editReply({ embeds: [ui.popularEmbed(products)] });
}

// ── Stock Check ─────────────────────────────────────────────────

async function handleStockCheck(interaction, categoryId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const productRepo = require('../db/repositories/productRepo');
  const categoryRepo2 = require('../db/repositories/categoryRepo');

  const category = await categoryRepo2.getById(categoryId);
  const products = await productRepo.listByCategory(categoryId, false);

  await interaction.editReply({ embeds: [ui.stockEmbed(category?.name || 'Kategori', products)] });
}

// ── Warranty Check ──────────────────────────────────────────────

async function handleWarranty(interaction) {
  const modal = new ModalBuilder()
    .setCustomId(encode('warrantymod'))
    .setTitle(copy.warranty.title);

  modal.addComponents(new ActionRowBuilder().addComponents(
    new TextInputBuilder()
      .setCustomId('warranty_code')
      .setLabel(copy.warranty.inputLabel)
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(20)
  ));
  await interaction.showModal(modal);
}

async function handleWarrantyModal(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const code = interaction.fields.getTextInputValue('warranty_code').trim().toUpperCase();
  const order = await orderRepo.getByShortCode(code);

  if (!order) {
    return interaction.editReply({ content: copy.warranty.notFound });
  }

  await interaction.editReply({ embeds: [ui.warrantyEmbed(order, null)] });
}

// ── Profile ─────────────────────────────────────────────────────

async function handleProfile(interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const userId = interaction.user.id;
  let stats = { totalOrders: 0, totalSpent: 0, joined: '—' };

  try {
    const orders = await orderRepo.getByUserId(userId).catch(() => []);
    if (orders && orders.length > 0) {
      stats.totalOrders = orders.length;
      stats.totalSpent = orders.reduce((sum, o) => sum + (o.total_int || 0), 0);
      const oldest = orders.reduce((min, o) => new Date(o.created_at) < new Date(min.created_at) ? o : min);
      stats.joined = `<t:${Math.floor(new Date(oldest.created_at).getTime() / 1000)}:R>`;
    }
  } catch (_) {}

  await interaction.editReply({ embeds: [ui.profileEmbed(interaction.user, stats)] });
}

module.exports = {
  handleCheckOrder,
  handleOrderModal,
  handleViewProducts,
  handleFaq,
  handleHistory,
  handlePopular,
  handleStockCheck,
  handleWarranty,
  handleWarrantyModal,
  handleProfile,
};
