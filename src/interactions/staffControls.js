// ─────────────────────────────────────────────────────────────────
// staffControls.js — Staff ticket actions
// All responses are ephemeral except summary refresh.
// Mark Completed requires cost + final_sell via modal.
// ─────────────────────────────────────────────────────────────────

const {
  ActionRowBuilder, StringSelectMenuBuilder, ModalBuilder,
  TextInputBuilder, TextInputStyle, EmbedBuilder, MessageFlags,
  ButtonBuilder, ButtonStyle
} = require('discord.js');
const { encode, decode } = require('../utils/customId');
const { formatRp } = require('../utils/formatPrice');
const { isStaff } = require('../utils/permissions');
const orderRepo = require('../db/repositories/orderRepo');
const orderItemRepo = require('../db/repositories/orderItemRepo');
const auditLogRepo = require('../db/repositories/auditLogRepo');
const productRepo = require('../db/repositories/productRepo');
const variantRepo = require('../db/repositories/variantRepo');
const categoryRepo = require('../db/repositories/categoryRepo');
const ticketManager = require('../tickets/ticketManager');
const transcriptGenerator = require('../transcripts/transcriptGenerator');

function staffGuard(interaction, staffRoleIds) {
  if (!isStaff(interaction.member, staffRoleIds)) {
    interaction.reply({ content: '❌ Hanya staff yang dapat menggunakan ini.', flags: MessageFlags.Ephemeral });
    return false;
  }
  return true;
}

// ========== KELOLA PESANAN — single entry-point button (M1) ==========

async function handleKelolaMenu(interaction, orderId, settings) {
  if (!staffGuard(interaction, settings?.staff_role_ids)) return;

  const order = await orderRepo.getById(orderId);
  if (!order || !['pending', 'open'].includes(order.status)) {
    return interaction.reply({
      content: '⚠️ Pesanan tidak ditemukan atau sudah tidak aktif.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode('staff_kelolasel', orderId))
    .setPlaceholder('Pilih aksi untuk pesanan ini')
    .addOptions([
      { label: 'Tambah Item',      value: 'add',      emoji: '➕', description: 'Tambah produk/varian ke pesanan' },
      { label: 'Edit Jumlah',      value: 'editqty',  emoji: '✏️', description: 'Ubah jumlah item yang ada' },
      { label: 'Override Harga',   value: 'override', emoji: '💰', description: 'Sesuaikan harga salah satu item' },
      { label: 'Hapus Item',       value: 'remove',   emoji: '🗑️', description: 'Hapus item dari pesanan' },
      { label: 'Selesaikan Pesanan',value: 'complete', emoji: '✅', description: 'Tandai pesanan sebagai selesai' },
      { label: 'Tampilkan QR',     value: 'showqr',   emoji: '📷', description: 'Kirim QR pembayaran ke tiket' },
      { label: 'Batalkan Pesanan', value: 'cancel',   emoji: '🚫', description: 'Batalkan pesanan ini' },
    ]);

  await interaction.reply({
    content: `🛠️ **Kelola Pesanan** \`${order.short_code}\` — Pilih aksi:`,
    components: [new ActionRowBuilder().addComponents(sm)],
    flags: MessageFlags.Ephemeral,
  });
}

async function handleKelolaSelect(interaction, orderId, storeId, settings) {
  const val = interaction.values[0];

  switch (val) {
    case 'add':      return handleAddItem(interaction, orderId, storeId, settings);
    case 'editqty':  return handleEditQty(interaction, orderId, settings);
    case 'override': return handleOverridePrice(interaction, orderId, settings);
    case 'remove':   return handleRemoveItem(interaction, orderId, settings);
    case 'complete': return handleMarkCompleted(interaction, orderId, settings);
    case 'cancel':   return handleCancelOrder(interaction, orderId, settings);
    case 'showqr': {
      // Lazy require to avoid circular dependency
      const toolsPanel = require('./toolsPanel');
      return toolsPanel.handleShowQrMenu(interaction, orderId, settings);
    }
    default:
      return interaction.reply({ content: '❌ Aksi tidak dikenal.', flags: MessageFlags.Ephemeral });
  }
}

// ========== ADD ITEM ==========
async function handleAddItem(interaction, orderId, storeId, settings) {
  if (!staffGuard(interaction, settings.staff_role_ids)) return;

  const categories = await categoryRepo.list(storeId, true);
  if (categories.length === 0) {
    return interaction.reply({ content: '❌ Tidak ada kategori tersedia.', flags: MessageFlags.Ephemeral });
  }

  const options = categories.slice(0, 25).map(c => ({
    label: c.name.substring(0, 100),
    value: c.id
  }));

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId(encode('staff_addcat', orderId))
    .setPlaceholder('Pilih kategori produk')
    .addOptions(options);

  await interaction.reply({
    content: '➕ Pilih kategori untuk menambah item:',
    components: [new ActionRowBuilder().addComponents(selectMenu)],
    flags: MessageFlags.Ephemeral
  });
}

async function handleAddCategorySelect(interaction, orderId) {
  const categoryId = interaction.values[0];
  const products = await productRepo.listByCategory(categoryId, true);

  if (products.length === 0) {
    return interaction.update({ content: '❌ Tidak ada produk tersedia di kategori ini.', components: [] });
  }

  const options = products.slice(0, 25).map(p => ({
    label: p.name.substring(0, 100),
    value: p.id
  }));

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId(encode('staff_addprod', orderId))
    .setPlaceholder('Pilih produk')
    .addOptions(options);

  await interaction.update({
    content: '➕ Pilih produk:',
    components: [new ActionRowBuilder().addComponents(selectMenu)]
  });
}

async function handleAddProductSelect(interaction, orderId) {
  const productId = interaction.values[0];
  const product = await productRepo.getById(productId);
  const variants = (product.variants || []).filter(v => v.is_available);

  if (variants.length === 0) {
    return interaction.update({ content: '❌ Tidak ada varian tersedia.', components: [] });
  }

  const options = variants.slice(0, 10).map(v => ({
    label: v.name.substring(0, 100),
    description: formatRp(v.price_int),
    value: v.id
  }));

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId(encode('staff_addvar', orderId, productId))
    .setPlaceholder('Pilih varian')
    .addOptions(options);

  await interaction.update({
    content: `➕ Pilih varian dari **${product.name}**:`,
    components: [new ActionRowBuilder().addComponents(selectMenu)]
  });
}

async function handleAddVariantSelect(interaction, orderId, productId) {
  const variantId = interaction.values[0];

  const modal = new ModalBuilder()
    .setCustomId(encode('staff_addqty', orderId, productId, variantId))
    .setTitle('Jumlah Item');

  const qtyInput = new TextInputBuilder()
    .setCustomId('quantity')
    .setLabel('Jumlah')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue('1');

  const noteInput = new TextInputBuilder()
    .setCustomId('note')
    .setLabel('Catatan (opsional)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false);

  modal.addComponents(
    new ActionRowBuilder().addComponents(qtyInput),
    new ActionRowBuilder().addComponents(noteInput)
  );

  await interaction.showModal(modal);
}

async function handleAddQtyModal(interaction, orderId, productId, variantId, settings) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const qty = parseInt(interaction.fields.getTextInputValue('quantity'), 10);
  const note = interaction.fields.getTextInputValue('note') || '';

  if (isNaN(qty) || qty < 1) {
    return interaction.editReply({ content: '❌ Jumlah tidak valid.' });
  }

  const product = await productRepo.getById(productId);
  const variant = await variantRepo.getById(variantId);

  await orderItemRepo.addItem({
    orderId, productId, variantId,
    productName: product.name,
    variantName: variant.name,
    qty,
    unitPriceInt: variant.price_int,
    note
  });

  await orderRepo.recalcTotal(orderId);
  await auditLogRepo.logAction(orderId, interaction.user.id, 'add_item', {
    product: product.name, variant: variant.name, qty, note
  });

  const order = await orderRepo.getById(orderId);
  await ticketManager.refreshOrderSummary(interaction.channel, order, order.summary_message_id);

  await interaction.editReply({ content: `✅ Item ditambahkan: ${product.name} — ${variant.name} x${qty}` });
}

// ========== EDIT QTY ==========
async function handleEditQty(interaction, orderId, settings) {
  if (!staffGuard(interaction, settings.staff_role_ids)) return;

  const items = await orderItemRepo.listByOrder(orderId);
  if (items.length === 0) {
    return interaction.reply({ content: '❌ Tidak ada item dalam pesanan.', flags: MessageFlags.Ephemeral });
  }

  const options = items.slice(0, 25).map(item => ({
    label: `${item.product_name} — ${item.variant_name}`.substring(0, 100),
    description: `Qty: ${item.qty} | ${formatRp(item.unit_price_int)}`,
    value: item.id
  }));

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId(encode('staff_editqtysel', orderId))
    .setPlaceholder('Pilih item untuk edit jumlah')
    .addOptions(options);

  await interaction.reply({
    content: '✏️ Pilih item yang ingin diubah jumlahnya:',
    components: [new ActionRowBuilder().addComponents(selectMenu)],
    flags: MessageFlags.Ephemeral
  });
}

async function handleEditQtySelect(interaction, orderId) {
  const itemId = interaction.values[0];

  const modal = new ModalBuilder()
    .setCustomId(encode('staff_editqtymod', orderId, itemId))
    .setTitle('Edit Jumlah');

  const qtyInput = new TextInputBuilder()
    .setCustomId('new_qty')
    .setLabel('Jumlah Baru')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  modal.addComponents(new ActionRowBuilder().addComponents(qtyInput));
  await interaction.showModal(modal);
}

async function handleEditQtyModal(interaction, orderId, itemId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const newQty = parseInt(interaction.fields.getTextInputValue('new_qty'), 10);
  if (isNaN(newQty) || newQty < 1) {
    return interaction.editReply({ content: '❌ Jumlah tidak valid.' });
  }

  const item = await orderItemRepo.getById(itemId);
  const oldQty = item.qty;
  await orderItemRepo.updateQty(itemId, newQty);
  await orderRepo.recalcTotal(orderId);
  await auditLogRepo.logAction(orderId, interaction.user.id, 'edit_qty', {
    item: `${item.product_name} — ${item.variant_name}`, oldQty, newQty
  });

  const order = await orderRepo.getById(orderId);
  await ticketManager.refreshOrderSummary(interaction.channel, order, order.summary_message_id);

  await interaction.editReply({ content: `✅ Jumlah diubah: ${item.product_name} — ${oldQty} → ${newQty}` });
}

// ========== OVERRIDE PRICE ==========
async function handleOverridePrice(interaction, orderId, settings) {
  if (!staffGuard(interaction, settings.staff_role_ids)) return;

  const items = await orderItemRepo.listByOrder(orderId);
  if (items.length === 0) {
    return interaction.reply({ content: '❌ Tidak ada item dalam pesanan.', flags: MessageFlags.Ephemeral });
  }

  const options = items.slice(0, 25).map(item => ({
    label: `${item.product_name} — ${item.variant_name}`.substring(0, 100),
    description: `Harga: ${formatRp(item.override_unit_price_int ?? item.unit_price_int)}`,
    value: item.id
  }));

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId(encode('staff_oversel', orderId))
    .setPlaceholder('Pilih item untuk override harga')
    .addOptions(options);

  await interaction.reply({
    content: '💰 Pilih item yang ingin di-override harganya:',
    components: [new ActionRowBuilder().addComponents(selectMenu)],
    flags: MessageFlags.Ephemeral
  });
}

async function handleOverrideSelect(interaction, orderId) {
  const itemId = interaction.values[0];

  const modal = new ModalBuilder()
    .setCustomId(encode('staff_overmod', orderId, itemId))
    .setTitle('Override Harga');

  const priceInput = new TextInputBuilder()
    .setCustomId('new_price')
    .setLabel('Harga Baru (angka, tanpa titik/koma)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  const reasonInput = new TextInputBuilder()
    .setCustomId('reason')
    .setLabel('Alasan Override (wajib)')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true);

  modal.addComponents(
    new ActionRowBuilder().addComponents(priceInput),
    new ActionRowBuilder().addComponents(reasonInput)
  );

  await interaction.showModal(modal);
}

async function handleOverrideModal(interaction, orderId, itemId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const newPrice = parseInt(interaction.fields.getTextInputValue('new_price'), 10);
  const reason = interaction.fields.getTextInputValue('reason');

  if (isNaN(newPrice) || newPrice < 0) {
    return interaction.editReply({ content: '❌ Harga tidak valid.' });
  }

  const item = await orderItemRepo.getById(itemId);
  const oldPrice = item.override_unit_price_int ?? item.unit_price_int;

  await orderItemRepo.overridePrice(itemId, newPrice);
  await orderRepo.recalcTotal(orderId);
  await auditLogRepo.logAction(orderId, interaction.user.id, 'override_price', {
    item: `${item.product_name} — ${item.variant_name}`,
    oldPrice, newPrice, reason,
    staffId: interaction.user.id,
    staffTag: interaction.user.tag
  });

  const order = await orderRepo.getById(orderId);
  await ticketManager.refreshOrderSummary(interaction.channel, order, order.summary_message_id);

  await interaction.editReply({
    content: `✅ Harga di-override: ${item.product_name}\n${formatRp(oldPrice)} → ${formatRp(newPrice)}\nAlasan: ${reason}`
  });
}

// ========== REMOVE ITEM ==========
async function handleRemoveItem(interaction, orderId, settings) {
  if (!staffGuard(interaction, settings.staff_role_ids)) return;

  const items = await orderItemRepo.listByOrder(orderId);
  if (items.length === 0) {
    return interaction.reply({ content: '❌ Tidak ada item dalam pesanan.', flags: MessageFlags.Ephemeral });
  }

  const options = items.slice(0, 25).map(item => ({
    label: `${item.product_name} — ${item.variant_name}`.substring(0, 100),
    description: `Qty: ${item.qty} | ${formatRp(item.unit_price_int)}`,
    value: item.id
  }));

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId(encode('staff_remsel', orderId))
    .setPlaceholder('Pilih item untuk dihapus')
    .addOptions(options);

  await interaction.reply({
    content: '🗑️ Pilih item yang ingin dihapus:',
    components: [new ActionRowBuilder().addComponents(selectMenu)],
    flags: MessageFlags.Ephemeral
  });
}

async function handleRemoveSelect(interaction, orderId) {
  const itemId = interaction.values[0];
  const item = await orderItemRepo.getById(itemId);

  const confirmRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode('staff_remconf', orderId, itemId))
      .setLabel(`Hapus: ${item.product_name}`)
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(encode('staff_remdeny', orderId))
      .setLabel('Batal')
      .setStyle(ButtonStyle.Secondary)
  );

  await interaction.update({
    content: `⚠️ Yakin hapus **${item.product_name} — ${item.variant_name}** (${item.qty}x)?`,
    components: [confirmRow]
  });
}

async function handleRemoveConfirm(interaction, orderId, itemId) {
  await interaction.deferUpdate();

  const item = await orderItemRepo.getById(itemId);
  await orderItemRepo.removeItem(itemId);
  await orderRepo.recalcTotal(orderId);
  await auditLogRepo.logAction(orderId, interaction.user.id, 'remove_item', {
    item: `${item.product_name} — ${item.variant_name}`, qty: item.qty
  });

  const order = await orderRepo.getById(orderId);
  await ticketManager.refreshOrderSummary(interaction.channel, order, order.summary_message_id);

  await interaction.editReply({
    content: `✅ Item dihapus: ${item.product_name} — ${item.variant_name}`,
    components: []
  });
}

// ========== MARK COMPLETED (modal with cost + final_sell) ==========
async function handleMarkCompleted(interaction, orderId, settings) {
  if (!staffGuard(interaction, settings.staff_role_ids)) return;

  const order = await orderRepo.getById(orderId);
  if (order.status === 'completed') {
    return interaction.reply({ content: '⚠️ Pesanan sudah selesai.', flags: MessageFlags.Ephemeral });
  }

  const modal = new ModalBuilder()
    .setCustomId(encode('staff_compmod', orderId))
    .setTitle('Selesaikan Pesanan');

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('modal_cost_int')
        .setLabel('Modal / HPP (angka, tanpa titik/koma)')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setPlaceholder('Contoh: 50000')
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('final_sell_int')
        .setLabel('Harga Jual Final (angka, tanpa titik/koma)')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setValue(String(order.total_int || 0))
    )
  );

  await interaction.showModal(modal);
}

async function handleCompleteModal(interaction, orderId, settings) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // ── Field extraction ──────────────────────────────────────────
  const rawCost     = interaction.fields.getTextInputValue('modal_cost_int').trim();
  const rawSell     = interaction.fields.getTextInputValue('final_sell_int').trim();
  const costInt     = parseInt(rawCost, 10);
  const finalSellInt= parseInt(rawSell, 10);

  // ── Validation ────────────────────────────────────────────────
  // Rule 1: both fields must be present and numeric
  if (!rawCost || isNaN(costInt)) {
    return interaction.editReply({ content: '❌ **Modal (HPP)** wajib diisi dengan angka bulat ≥ 0.' });
  }
  if (!rawSell || isNaN(finalSellInt)) {
    return interaction.editReply({ content: '❌ **Harga Jual Final** wajib diisi dengan angka bulat ≥ 0.' });
  }

  // Rule 2: both values must be non-negative
  if (costInt < 0) {
    return interaction.editReply({ content: '❌ Modal tidak boleh negatif.' });
  }
  if (finalSellInt < 0) {
    return interaction.editReply({ content: '❌ Harga Jual Final tidak boleh negatif.' });
  }

  // Rule 3: defensive order fetch + status guard
  const order = await orderRepo.getById(orderId);
  if (!order) {
    return interaction.editReply({ content: '❌ Pesanan tidak ditemukan.' });
  }
  if (order.status !== 'pending') {
    return interaction.editReply({
      content: `⚠️ Pesanan sudah berstatus **${order.status}** — tidak dapat diselesaikan lagi.`
    });
  }

  const profitInt     = finalSellInt - costInt;
  const isNegProfit   = profitInt < 0;
  // Margin % relative to HPP (undefined if cost = 0)
  const marginPct     = costInt > 0 ? ((profitInt / costInt) * 100).toFixed(1) : '∞';

  // ── Persist financials + mark completed ───────────────────────
  await orderRepo.updateFinancials(orderId, { costInt, finalSellInt });
  await orderRepo.updateStatus(orderId, 'completed');
  await auditLogRepo.logAction(orderId, interaction.user.id, 'mark_completed', {
    cost: costInt,
    finalSell: finalSellInt,
    profit: profitInt,
    marginPct,
    negativeProfit: isNegProfit,
  });

  console.log(
    `[Completion] Order completed: ${order.short_code} | ` +
    `cost=${costInt} finalSell=${finalSellInt} profit=${profitInt} margin=${marginPct}% | ` +
    `staff=${interaction.user.username} (${interaction.user.id})` +
    (isNegProfit ? ' [NEGATIVE PROFIT]' : '')
  );

  // ── Refresh pinned ticket summary (removes buttons, shows financials) ──
  const completedOrder = await orderRepo.getById(orderId);
  await ticketManager.refreshOrderSummary(interaction.channel, completedOrder, completedOrder.summary_message_id);

  const items = await orderItemRepo.listByOrder(orderId);

  // ── Google Sheets append (fire-and-forget) ────────────────────
  // profitInt is recalculated here — do NOT trust a stale local variable
  // in case any concurrent mutation changed the order between steps.
  try {
    const googleSheets = require('../services/googleSheets');
    await googleSheets.appendCompletedOrder({
      order: completedOrder,
      items,
      costInt,
      finalSellInt,
      profitInt: completedOrder.profit_int ?? profitInt, // prefer DB value
      staffUsername: interaction.user.username,
      staffId: interaction.user.id,
    });
  } catch (sheetErr) {
    console.error('[GoogleSheets] Error appending order:', sheetErr.message);
  }

  // ── Transcript + log channel + DM ────────────────────────────
  try {
    const { BRAND_COLOR, COLOR, FOOTER_ADMIN, FOOTER } = require('../ui/theme');
    const transcript = await transcriptGenerator.generateTranscript(interaction.channel, completedOrder, items);
    const buyer = await interaction.client.users.fetch(order.discord_user_id).catch(() => null);

    if (settings?.log_channel_id) {
      const logChannel = await interaction.client.channels.fetch(settings.log_channel_id).catch(() => null);
      if (logChannel) {
        const itemLines = items.map(item => {
          const price = item.override_unit_price_int !== null
            ? item.override_unit_price_int
            : item.unit_price_int;
          return `${item.product_name} — ${item.variant_name} (${item.qty}× @ ${formatRp(price)})`;
        }).join('\n');

        const ticketLink = completedOrder.ticket_channel_id
          ? `<#${completedOrder.ticket_channel_id}>`
          : '_Tidak tersedia_';

        // Discrepancy warning: if final_sell != order total_int, log both
        const totalDiscrepancy = completedOrder.total_int !== finalSellInt
          ? `\n⚠️ _Total tiket (${formatRp(completedOrder.total_int)}) berbeda dengan Harga Jual Final_`
          : '';

        const logEmbed = new EmbedBuilder()
          .setColor(isNegProfit ? COLOR.danger : COLOR.success)
          .setTitle(
            isNegProfit
              ? '⚠️ Log Transaksi Selesai — PROFIT NEGATIF'
              : '✅ Log Transaksi Selesai'
          )
          .addFields(
            { name: '📦 Item Dibeli',
              value: `\`\`\`\n${itemLines || 'Tidak ada item'}\n\`\`\`` },
            { name: '🔖 Order ID',
              value: `\`${completedOrder.short_code}\``,            inline: true },
            { name: '🎫 Tiket',
              value: ticketLink,                                      inline: true },
            { name: '👤 Pembeli',
              value: `<@${order.discord_user_id}>`,                   inline: true },
            { name: '🛡️ Staff',
              value: `<@${interaction.user.id}>`,                     inline: true },
            { name: '💵 Modal (HPP)',
              value: formatRp(costInt),                               inline: true },
            { name: '💰 Harga Jual Final',
              value: formatRp(finalSellInt) + totalDiscrepancy,       inline: true },
            { name: isNegProfit ? '🔴 Profit (RUGI)' : '📈 Profit',
              value: `**${formatRp(profitInt)}** (${marginPct}%)`,    inline: true },
          )
          .setFooter({ text: FOOTER_ADMIN })
          .setTimestamp();

        await logChannel.send({ embeds: [logEmbed], files: [transcript] });
      }
    }

    // Create review request (due in 7 days)
    const reviewRequestRepo = require('../db/repositories/reviewRequestRepo');
    const dueAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    try {
      await reviewRequestRepo.create({
        orderId,
        userId: order.discord_user_id,
        storeId: completedOrder.store_id,
        dueAt,
      });
    } catch (rrErr) {
      console.error('[Review] Failed to create review request:', rrErr.message);
    }

    // DM buyer: order embed + transcript + review button
    if (buyer) {
      try {
        const dmItemList = items.map(item => {
          const price = item.override_unit_price_int !== null
            ? item.override_unit_price_int
            : item.unit_price_int;
          return `• ${item.product_name} — ${item.variant_name} (${item.qty}× @ ${formatRp(price)})`;
        }).join('\n');

        const { FOOTER } = require('../ui/theme');
        const dmEmbed = new EmbedBuilder()
          .setColor(COLOR.success)
          .setTitle(`✅ Pesanan Selesai — ${completedOrder.short_code}`)
          .addFields(
            { name: '🛒 Item Dibeli', value: dmItemList || '_Tidak ada item_' },
            { name: '💰 Total Pembayaran',
              value: `**${formatRp(completedOrder.final_sell_int ?? completedOrder.total_int)}**`,
              inline: true },
            { name: '📋 Order ID',
              value: `\`${completedOrder.short_code}\``,
              inline: true },
          )
          .setFooter({ text: FOOTER })
          .setTimestamp();

        const reviewRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(encode('review_btn', orderId))
            .setLabel('⭐ Beri Review')
            .setStyle(ButtonStyle.Primary)
        );

        await buyer.send({ embeds: [dmEmbed], files: [transcript], components: [reviewRow] });
      } catch (dmErr) {
        await interaction.channel.send({
          content: `⚠️ Gagal mengirim DM ke <@${order.discord_user_id}>. DM mungkin tertutup.`
        });
      }
    }
  } catch (transcriptErr) {
    console.error('[Transcript] Error generating transcript:', transcriptErr);
    await interaction.channel.send({
      content: '⚠️ Gagal membuat transcript, tapi pesanan sudah ditandai selesai.'
    });
  }

  // ── Staff ephemeral reply ─────────────────────────────────────
  const profitLine = isNegProfit
    ? `\n⚠️ **PERINGATAN: Profit negatif** (rugi ${formatRp(Math.abs(profitInt))})`
    : '';

  await interaction.editReply({
    content:
      `✅ Pesanan **${completedOrder.short_code}** selesai.\n` +
      `Modal: ${formatRp(costInt)} | Harga Jual: ${formatRp(finalSellInt)} | ` +
      `Profit: **${formatRp(profitInt)}** (${marginPct}%)` +
      profitLine
  });
}

// ========== CANCEL ORDER ==========
async function handleCancelOrder(interaction, orderId, settings) {
  if (!staffGuard(interaction, settings.staff_role_ids)) return;

  const confirmRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode('staff_cancelconf', orderId))
      .setLabel('Ya, Batalkan')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(encode('staff_canceldeny', orderId))
      .setLabel('Tidak')
      .setStyle(ButtonStyle.Secondary)
  );

  await interaction.reply({
    content: '🚫 Yakin ingin membatalkan pesanan ini?',
    components: [confirmRow],
    flags: MessageFlags.Ephemeral
  });
}

async function handleCancelConfirm(interaction, orderId) {
  await interaction.deferUpdate();

  const order = await orderRepo.getById(orderId);
  if (!['pending', 'open'].includes(order.status)) {
    return interaction.editReply({ content: '⚠️ Hanya pesanan aktif yang bisa dibatalkan.', components: [] });
  }

  // Silent cancel: update status, audit, delete channel
  await orderRepo.updateStatus(orderId, 'cancelled');
  await auditLogRepo.logAction(orderId, interaction.user.id, 'cancel_order', {});

  // Delete channel silently (no transcript, no log, no DM)
  await interaction.channel.delete('Pesanan dibatalkan.').catch(err => {
    console.error('[Ticket] Failed to delete channel after cancel:', err);
  });
}

// Generic dismiss handler
async function handleDismiss(interaction) {
  await interaction.update({ content: 'Dibatalkan.', components: [] });
}

module.exports = {
  // M1: new single-entry menu
  handleKelolaMenu, handleKelolaSelect,
  // Existing granular handlers (kept for backward compat with old open tickets)
  handleAddItem, handleAddCategorySelect, handleAddProductSelect,
  handleAddVariantSelect, handleAddQtyModal,
  handleEditQty, handleEditQtySelect, handleEditQtyModal,
  handleOverridePrice, handleOverrideSelect, handleOverrideModal,
  handleRemoveItem, handleRemoveSelect, handleRemoveConfirm,
  handleMarkCompleted, handleCompleteModal,
  handleCancelOrder, handleCancelConfirm,
  handleDismiss
};
