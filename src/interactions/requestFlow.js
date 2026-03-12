// ─────────────────────────────────────────────────────────────────
// interactions/requestFlow.js — Custom ticket request flow
// Handles: modal submit, staff set item (from catalog or custom).
// Phase 2.9.1: action buttons after item add, correct ticket naming,
//              separate parent category for request tickets.
// ─────────────────────────────────────────────────────────────────

const {
  ModalBuilder, TextInputBuilder, TextInputStyle,
  ActionRowBuilder, StringSelectMenuBuilder, MessageFlags,
  ButtonBuilder, ButtonStyle, EmbedBuilder
} = require('discord.js');
const { ChannelType, PermissionsBitField } = require('discord.js');
const { encode } = require('../utils/customId');
const { formatRp } = require('../utils/formatPrice');
const { parsePlaceholders } = require('../utils/templateParser');
const { sendTicketAlert } = require('../core/alert.service');
const { hasMinLevel, ROLE_LEVELS } = require('../utils/permissions');
const copy = require('../copy/id-ID');
const orderRepo = require('../db/repositories/orderRepo');
const orderItemRepo = require('../db/repositories/orderItemRepo');
const categoryRepo = require('../db/repositories/categoryRepo');
const productRepo = require('../db/repositories/productRepo');
const variantRepo = require('../db/repositories/variantRepo');
const auditLogRepo = require('../db/repositories/auditLogRepo');
const ui = require('../utils/uiKit');
const { BRAND_COLOR, FOOTER } = require('../ui/theme');

// ── Build staff action buttons for request tickets ──────────────

function buildRequestActionButtons(orderId) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode('staff_kelola', orderId))
      .setLabel('Kelola Pesanan')
      .setStyle(ButtonStyle.Primary)
      .setEmoji('🛠️'),
    new ButtonBuilder()
      .setCustomId(encode('req_showqr', orderId))
      .setLabel('Tampilkan QR')
      .setStyle(ButtonStyle.Success)
      .setEmoji('📷'),
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode('staff_complete', orderId))
      .setLabel('Complete Order')
      .setStyle(ButtonStyle.Success)
      .setEmoji('✅'),
    new ButtonBuilder()
      .setCustomId(encode('staff_cancel', orderId))
      .setLabel('Cancel Order')
      .setStyle(ButtonStyle.Danger)
      .setEmoji('🚫'),
  );
  return [row1, row2];
}

// ── Build request summary embed ─────────────────────────────────

function buildRequestSummaryEmbed(order, items, buyer, requestDetail) {
  const itemList = items.length > 0
    ? items.map((item, i) => {
        const price = item.override_unit_price_int !== null ? item.override_unit_price_int : item.unit_price_int;
        return `**${i + 1}.** ${item.product_name} — ${item.variant_name}\n   ${item.qty}x @ ${formatRp(price)} = ${formatRp(price * item.qty)}`;
      }).join('\n')
    : '_Belum ada item_';

  const statusMap = {
    open:      '🟢 Menunggu Staff',
    pending:   '⏳ Menunggu Proses',
    completed: '✅ Selesai',
    cancelled: '❌ Dibatalkan',
  };

  const embed = new EmbedBuilder()
    .setColor(order.status === 'completed' ? '#43B581' : order.status === 'cancelled' ? '#F04747' : BRAND_COLOR)
    .setTitle(`📝 Request Pembelian — ${order.short_code}`)
    .setDescription(`**Pembeli:** ${buyer ? `<@${buyer.id || buyer}>` : order.discord_username}`);

  // Show request detail on initial creation (before any items are added)
  if (requestDetail && items.length === 0) {
    embed.addFields(
      { name: '📦 Produk Diminta', value: requestDetail.productName },
      { name: '📝 Keterangan', value: requestDetail.description },
      { name: '📊 Status', value: statusMap[order.status] || order.status, inline: true },
    );
  } else {
    embed.addFields(
      { name: '🛒 Item Pesanan', value: itemList },
      { name: '💰 Total', value: `**${formatRp(order.total_int || 0)}**`, inline: true },
      { name: '📊 Status', value: statusMap[order.status] || order.status, inline: true },
    );

    if (order.total_int > 0) {
      embed.addFields({ name: '💳 Pembayaran', value: 'Manual QRIS', inline: true });
    }
  }

  embed
    .setFooter({ text: `Order ID: ${order.short_code}` })
    .setTimestamp();

  return embed;
}

// ── Show Request Modal ──────────────────────────────────────────

function showRequestModal(interaction) {
  const modal = new ModalBuilder()
    .setCustomId(encode('req_createmod'))
    .setTitle('Buat Ticket Pembelian');
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('req_product')
        .setLabel('Nama Produk / Kota')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setPlaceholder('Contoh: Indopride')
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('req_desc')
        .setLabel('Deskripsi / Keterangan')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setPlaceholder('Jelaskan kebutuhan Anda secara singkat')
    )
  );
  return interaction.showModal(modal);
}

// ── Handle Request Modal Submit ─────────────────────────────────

async function handleRequestModal(interaction, storeId, settings) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const productName = interaction.fields.getTextInputValue('req_product').trim();
  const description = interaction.fields.getTextInputValue('req_desc').trim();
  if (!productName || !description) {
    return interaction.editReply({ content: '❌ Nama produk dan deskripsi wajib diisi.' });
  }

  const buyer = interaction.user;

  // 1. Create order row
  const order = await orderRepo.create({
    storeId,
    discordUserId: buyer.id,
    discordUsername: buyer.username,
    ticketChannelId: null,
    type: 'request',
    status: 'open',
    paymentMethod: 'manual_qris',
  });

  // 2. Create ticket channel — separate parent category for request tickets
  const guild = interaction.guild;
  const parentId = settings?.request_parent_category_id || settings?.ticket_parent_category_id;
  const staffRoleIds = settings?.staff_role_ids || [];

  // Naming: username-rmt-productname (e.g. standalone-rmt-indopride)
  const slugProduct = productName.replace(/[^a-zA-Z0-9]/g, '').substring(0, 15).toLowerCase();
  const channelName = `${buyer.username.substring(0, 12)}-rmt-${slugProduct || 'request'}`;

  const permissionOverwrites = [
    { id: guild.roles.everyone, deny: [PermissionsBitField.Flags.ViewChannel] },
    {
      id: buyer.id,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.AttachFiles,
      ],
      deny: [
        PermissionsBitField.Flags.ManageChannels,
        PermissionsBitField.Flags.ManageRoles,
      ],
    },
    {
      id: interaction.client.user.id,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.ManageMessages,
        PermissionsBitField.Flags.ManageChannels,
      ],
    },
  ];

  for (const roleId of staffRoleIds) {
    const role = guild.roles.cache.get(roleId);
    if (role) {
      permissionOverwrites.push({
        id: role,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.ManageMessages,
        ],
      });
    }
  }

  const ticketChannel = await guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: parentId || undefined,
    permissionOverwrites,
    topic: `Request: ${order.short_code} | Buyer: ${buyer.username} (${buyer.id})`,
  });

  // 3. Link ticket to order
  const { supabase } = require('../db/supabase');
  await supabase.from('orders').update({ ticket_channel_id: ticketChannel.id }).eq('id', order.id);

  // 4. Post summary embed with action buttons
  const items = await orderItemRepo.listByOrder(order.id);
  const requestDetail = { productName, description };
  const summaryEmbed = buildRequestSummaryEmbed(order, items, buyer, requestDetail);
  const actionButtons = buildRequestActionButtons(order.id);

  // Mention format: use admin role if set, otherwise staff roles
  const adminRoleId = settings?.admin_role_id;
  const mentionRole = adminRoleId ? `<@&${adminRoleId}>` : staffRoleIds.map(id => `<@&${id}>`).join(' ');
  const content = parsePlaceholders(copy.templates.ticketAlert, {
    role: mentionRole,
    title: productName,
    user: `<@${buyer.id}>`,
  }).trim();

  const allowedRoles = adminRoleId ? [adminRoleId, ...staffRoleIds] : [...staffRoleIds];

  const summaryMsg = await ticketChannel.send({
    content,
    embeds: [summaryEmbed],
    components: actionButtons,
    allowedMentions: { roles: allowedRoles },
  });
  await summaryMsg.pin().catch(() => {});

  // Save summary message ID
  await orderRepo.updateMessageIds(order.id, { summaryMessageId: summaryMsg.id });

  // Send alert to configured alert channel (non-blocking)
  sendTicketAlert(interaction.client, settings, {
    type: 'request',
    title: productName,
    userId: buyer.id,
    ticketChannelId: ticketChannel.id,
  }).catch(e => console.error('[RequestFlow] Alert failed:', e.message));

  // 5. Audit log
  await auditLogRepo.logAction(order.id, buyer.id, 'request_created', { product_name: productName, description });

  // 6. Reply
  await interaction.editReply({
    content: `✅ Ticket pembelian dibuat.\n\n**Order ID:** \`${order.short_code}\`\n**Tiket:** <#${ticketChannel.id}>`
  });
}

// ── Refresh request summary (after item add/edit) ───────────────

async function refreshRequestSummary(interaction, orderId) {
  const order = await orderRepo.getById(orderId);
  if (!order?.ticket_channel_id) return;

  try {
    const ch = await interaction.client.channels.fetch(order.ticket_channel_id);
    const items = await orderItemRepo.listByOrder(orderId);
    const embed = buildRequestSummaryEmbed(order, items, order.discord_user_id);

    // Keep action buttons visible (unless completed/cancelled)
    const buttons = (order.status === 'open' || order.status === 'pending')
      ? buildRequestActionButtons(orderId)
      : [];

    if (order.summary_message_id) {
      const msg = await ch.messages.fetch(order.summary_message_id);
      await msg.edit({ embeds: [embed], components: buttons });
    }
  } catch (e) {
    console.error('[RequestFlow] Failed to refresh summary:', e.message);
  }
}

// ── Show QR in request ticket ───────────────────────────────────

async function handleRequestShowQr(interaction, orderId, settings) {
  if (!hasMinLevel(interaction.member, settings, ROLE_LEVELS.STAFF)) {
    return interaction.reply({ content: '❌ Akses ditolak. Hanya staff.', flags: MessageFlags.Ephemeral });
  }

  const qrCodes = settings?.qr_codes || {};
  const names = Object.keys(qrCodes);

  if (names.length === 0) {
    return interaction.reply({ content: '❌ Belum ada QR Code. Admin harus menambahkan via panel.', flags: MessageFlags.Ephemeral });
  }

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('req_qrsel', orderId))
    .setPlaceholder('Pilih metode pembayaran')
    .addOptions(names.slice(0, 25).map(n => ({ label: n.toUpperCase(), value: n })));

  await interaction.reply({
    content: '📷 Pilih QR Code untuk ditampilkan:',
    components: [new ActionRowBuilder().addComponents(sm)],
    flags: MessageFlags.Ephemeral,
  });
}

async function handleRequestQrSelect(interaction, orderId, settings) {
  const qrName = interaction.values[0];
  const qrCodes = settings?.qr_codes || {};
  const imageUrl = qrCodes[qrName];

  if (!imageUrl) {
    return interaction.update({ content: `❌ QR Code **${qrName}** tidak ditemukan.`, components: [] });
  }

  const order = await orderRepo.getById(orderId);
  const total = order?.total_int || 0;

  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle(`📷 QR Code — ${qrName.toUpperCase()}`)
    .setDescription('Silakan scan QR Code di bawah dan **pastikan jumlah transfer sesuai**.')
    .setImage(imageUrl)
    .addFields({ name: '💰 Total Transfer', value: `**${formatRp(total)}**` })
    .setFooter({ text: FOOTER })
    .setTimestamp();

  await interaction.update({ content: '✅ QR Code ditampilkan.', components: [] });
  await interaction.channel.send({ embeds: [embed] });
}

// ── Close request ticket ────────────────────────────────────────

async function handleRequestClose(interaction, orderId, settings) {
  if (!hasMinLevel(interaction.member, settings, ROLE_LEVELS.STAFF)) {
    return interaction.reply({ content: '❌ Akses ditolak. Hanya staff.', flags: MessageFlags.Ephemeral });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const order = await orderRepo.getById(orderId);
  if (!order) {
    return interaction.editReply({ content: '❌ Order tidak ditemukan.' });
  }

  // Update status
  await orderRepo.updateStatus(orderId, 'cancelled');

  // Refresh summary (removes buttons)
  await refreshRequestSummary(interaction, orderId);

  // Audit
  await auditLogRepo.logAction(orderId, interaction.user.id, 'request_closed', {});

  await interaction.editReply({ content: '🔒 Tiket ditutup.' });

  // Schedule channel deletion after 30s
  setTimeout(async () => {
    try {
      const ch = await interaction.client.channels.fetch(order.ticket_channel_id);
      if (ch) await ch.delete('Request ticket closed').catch(() => {});
    } catch (_) {}
  }, 30_000);
}

// ── Staff: Set from Catalog ─────────────────────────────────────

async function handleRequestSetKatalog(interaction, orderId, storeId, settings) {
  if (!hasMinLevel(interaction.member, settings, ROLE_LEVELS.STAFF)) {
    return interaction.reply({ content: '❌ Akses ditolak. Hanya staff.', flags: MessageFlags.Ephemeral });
  }

  const cats = await categoryRepo.list(storeId, true);
  if (cats.length === 0) {
    return interaction.reply({ content: '❌ Tidak ada kategori tersedia.', flags: MessageFlags.Ephemeral });
  }

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('req_catsel', orderId))
    .setPlaceholder('Pilih kategori')
    .addOptions(cats.slice(0, 25).map(c => ({ label: c.name.substring(0, 100), value: c.id })));

  await interaction.reply({
    content: '📦 Pilih kategori produk untuk ditambahkan ke pesanan.',
    components: [new ActionRowBuilder().addComponents(sm)],
    flags: MessageFlags.Ephemeral,
  });
}

async function handleRequestCategorySelect(interaction, orderId) {
  const catId = interaction.values[0];
  const prods = await productRepo.listByCategory(catId, true);
  if (prods.length === 0) {
    return interaction.update({ content: '❌ Tidak ada produk di kategori ini.', components: [] });
  }

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('req_prodsel', orderId))
    .setPlaceholder('Pilih produk')
    .addOptions(prods.slice(0, 25).map(p => ({ label: p.name.substring(0, 100), value: p.id })));

  await interaction.update({
    content: 'Pilih produk.',
    components: [new ActionRowBuilder().addComponents(sm)],
  });
}

async function handleRequestProductSelect(interaction, orderId) {
  const prodId = interaction.values[0];
  const product = await productRepo.getById(prodId);
  if (!product) return interaction.update({ content: '❌ Produk tidak ditemukan.', components: [] });

  const vars = await variantRepo.listByProduct(prodId, true);
  if (vars.length === 0) {
    return interaction.update({ content: '❌ Tidak ada varian tersedia.', components: [] });
  }

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('req_varsel', orderId, prodId))
    .setPlaceholder('Pilih varian')
    .addOptions(vars.slice(0, 25).map(v => ({
      label: `${v.name} — ${formatRp(v.price_int)}`.substring(0, 100),
      value: v.id,
    })));

  await interaction.update({
    content: `Pilih varian dari **${product.name}**.`,
    components: [new ActionRowBuilder().addComponents(sm)],
  });
}

async function handleRequestVariantSelect(interaction, orderId, productId) {
  const variantId = interaction.values[0];
  const variant = await variantRepo.getById(variantId);
  if (!variant) return interaction.update({ content: '❌ Varian tidak ditemukan.', components: [] });

  const modal = new ModalBuilder()
    .setCustomId(encode('req_qtymod', orderId, productId, variantId))
    .setTitle('Jumlah Item');
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('req_qty')
        .setLabel('Jumlah')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setValue('1')
    )
  );
  await interaction.showModal(modal);
}

async function handleRequestQtyModal(interaction, orderId, productId, variantId, settings) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const qty = parseInt(interaction.fields.getTextInputValue('req_qty'), 10);
  if (isNaN(qty) || qty < 1 || qty > 999) {
    return interaction.editReply({ content: '❌ Jumlah harus 1–999.' });
  }

  const product = await productRepo.getById(productId);
  const variant = await variantRepo.getById(variantId);
  if (!product || !variant) {
    return interaction.editReply({ content: '❌ Produk atau varian tidak ditemukan.' });
  }

  await orderItemRepo.addItem({
    orderId,
    productId: product.id,
    variantId: variant.id,
    productName: product.name,
    variantName: variant.name,
    qty,
    unitPriceInt: variant.price_int,
  });

  await orderRepo.recalcTotal(orderId);

  // Refresh summary with buttons
  await refreshRequestSummary(interaction, orderId);

  await auditLogRepo.logAction(orderId, interaction.user.id, 'request_item_set', {
    product_name: product.name, variant_name: variant.name, qty, unit_price: variant.price_int,
  });

  const updatedOrder = await orderRepo.getById(orderId);
  await interaction.editReply({
    content:
      `✅ Item ditambahkan: **${product.name}** — ${variant.name} ×${qty}\n\n` +
      `💰 Total: **${formatRp(updatedOrder.total_int)}**`
  });
}

// ── Staff: Set Custom Item ──────────────────────────────────────

async function handleRequestSetCustom(interaction, orderId, settings) {
  if (settings && !hasMinLevel(interaction.member, settings, ROLE_LEVELS.STAFF)) {
    return interaction.reply({ content: '❌ Akses ditolak. Hanya staff.', flags: MessageFlags.Ephemeral });
  }

  const modal = new ModalBuilder()
    .setCustomId(encode('req_custommod', orderId))
    .setTitle('Custom Item');
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('custom_name')
        .setLabel('Nama Item')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('custom_qty')
        .setLabel('Jumlah')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setValue('1')
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('custom_price')
        .setLabel('Harga Satuan (angka)')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
    )
  );
  await interaction.showModal(modal);
}

async function handleRequestCustomModal(interaction, orderId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const name = interaction.fields.getTextInputValue('custom_name').trim();
  const qty = parseInt(interaction.fields.getTextInputValue('custom_qty'), 10);
  const price = parseInt(interaction.fields.getTextInputValue('custom_price'), 10);

  if (!name) return interaction.editReply({ content: '❌ Nama item tidak boleh kosong.' });
  if (isNaN(qty) || qty < 1) return interaction.editReply({ content: '❌ Jumlah tidak valid.' });
  if (isNaN(price) || price < 0) return interaction.editReply({ content: '❌ Harga tidak valid.' });

  await orderItemRepo.addItem({
    orderId,
    productId: null,
    variantId: null,
    productName: name,
    variantName: 'Custom',
    qty,
    unitPriceInt: price,
  });

  await orderRepo.recalcTotal(orderId);

  // Refresh summary with buttons
  await refreshRequestSummary(interaction, orderId);

  await auditLogRepo.logAction(orderId, interaction.user.id, 'request_custom_item_set', {
    item_name: name, qty, unit_price: price,
  });

  const updatedOrder = await orderRepo.getById(orderId);
  await interaction.editReply({
    content:
      `✅ Custom item ditambahkan: **${name}** ×${qty} @ ${formatRp(price)}\n\n` +
      `💰 Total: **${formatRp(updatedOrder.total_int)}**`
  });
}

module.exports = {
  showRequestModal,
  handleRequestModal,
  handleRequestSetKatalog,
  handleRequestCategorySelect,
  handleRequestProductSelect,
  handleRequestVariantSelect,
  handleRequestQtyModal,
  handleRequestSetCustom,
  handleRequestCustomModal,
  handleRequestShowQr,
  handleRequestQrSelect,
  handleRequestClose,
  // Helpers
  buildRequestActionButtons,
  buildRequestSummaryEmbed,
  refreshRequestSummary,
};
