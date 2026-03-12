// ─────────────────────────────────────────────────────────────────
// interactions/buyFlow.js — Buy flow (UI Spec §3–4)
// Product selection now comes from panel SelectMenu (not a "Buy" button).
// Flow: Panel SelectMenu → ephemeral product detail → variant select
//       → qty modal → confirm → auto-create ticket.
// ─────────────────────────────────────────────────────────────────

const {
  ActionRowBuilder, StringSelectMenuBuilder, ModalBuilder,
  TextInputBuilder, TextInputStyle, ButtonBuilder,
  ButtonStyle, MessageFlags
} = require('discord.js');
const { encode, decode } = require('../utils/customId');
const { formatRp } = require('../utils/formatPrice');
const productRepo = require('../db/repositories/productRepo');
const variantRepo = require('../db/repositories/variantRepo');
const orderRepo = require('../db/repositories/orderRepo');
const orderItemRepo = require('../db/repositories/orderItemRepo');
const ticketManager = require('../tickets/ticketManager');
const ui = require('../utils/uiKit');
const copy = require('../copy/id-ID');
const { ICON } = require('../ui/theme');

const pendingConfirms = new Map();

// ── Product Select (from panel SelectMenu) ──────────────────────
// Shows ephemeral product detail with variants + variant select or Buy Now.

async function handleProductSelect(interaction) {
  const productId = interaction.values[0];
  const product = await productRepo.getById(productId);

  if (!product) {
    return interaction.reply({ content: copy.buy.unavailable, flags: MessageFlags.Ephemeral });
  }

  const variants = (product.variants || []).filter(v => v.is_available);
  if (variants.length === 0) {
    return interaction.reply({ content: copy.buy.noVariants, flags: MessageFlags.Ephemeral });
  }

  const embed = ui.productDetailEmbed(product, variants);
  const rows = [];

  if (variants.length === 1) {
    // Single variant — show "Beli Sekarang" button directly
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(encode('buynow', product.id, variants[0].id))
        .setLabel(copy.buy.btnBuyNow)
        .setStyle(ButtonStyle.Primary)
        .setEmoji(ICON.buy)
    ));
  } else {
    // Multiple variants — show variant SelectMenu
    const options = variants.slice(0, 25).map(v => ({
      label: v.name.substring(0, 100),
      description: formatRp(v.price_int).substring(0, 100),
      value: v.id,
    }));

    const sm = new StringSelectMenuBuilder()
      .setCustomId(encode('vsel', product.id))
      .setPlaceholder(copy.buy.variantPlaceholder)
      .addOptions(options);

    rows.push(new ActionRowBuilder().addComponents(sm));
  }

  await interaction.reply({
    embeds: [embed],
    components: rows,
    flags: MessageFlags.Ephemeral,
  });
}

// ── Buy Now Button (single-variant shortcut) ────────────────────

async function handleBuyNowButton(interaction) {
  const { params } = decode(interaction.customId);
  const productId = params[0];
  const variantId = params[1];

  const modal = new ModalBuilder()
    .setCustomId(encode('qty', productId, variantId))
    .setTitle(copy.buy.qtyModalTitle);

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('quantity').setLabel(copy.buy.qtyLabel).setStyle(TextInputStyle.Short).setRequired(true).setValue('1').setMaxLength(3)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('note').setLabel(copy.buy.noteLabel).setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500)
    )
  );

  await interaction.showModal(modal);
}

// ── Variant Select → Qty Modal ──────────────────────────────────

async function handleVariantSelect(interaction) {
  const { params } = decode(interaction.customId);
  const productId = params[0];
  const variantId = interaction.values[0];

  const modal = new ModalBuilder()
    .setCustomId(encode('qty', productId, variantId))
    .setTitle(copy.buy.qtyModalTitle);

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('quantity').setLabel(copy.buy.qtyLabel).setStyle(TextInputStyle.Short).setRequired(true).setValue('1').setMaxLength(3)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('note').setLabel(copy.buy.noteLabel).setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500)
    )
  );

  await interaction.showModal(modal);
}

// ── Quantity Modal → Confirmation ───────────────────────────────

async function handleQuantityModal(interaction, storeId) {
  const { params } = decode(interaction.customId);
  const productId = params[0];
  const variantId = params[1];

  const quantity = parseInt(interaction.fields.getTextInputValue('quantity'), 10);
  const note = interaction.fields.getTextInputValue('note') || '';

  if (isNaN(quantity) || quantity < 1 || quantity > 999) {
    return interaction.reply({ content: copy.buy.invalidQty, flags: MessageFlags.Ephemeral });
  }

  const product = await productRepo.getById(productId);
  const variant = await variantRepo.getById(variantId);

  if (!product || !variant || !variant.is_available) {
    return interaction.reply({ content: copy.buy.unavailable, flags: MessageFlags.Ephemeral });
  }

  const totalPrice = variant.price_int * quantity;
  const nonce = interaction.id;

  pendingConfirms.set(nonce, {
    storeId, productId: product.id, variantId: variant.id,
    productName: product.name, variantName: variant.name,
    unitPrice: variant.price_int, quantity, totalPrice, note,
    userId: interaction.user.id, username: interaction.user.username,
    createdAt: Date.now(),
  });

  setTimeout(() => pendingConfirms.delete(nonce), 5 * 60 * 1000);

  const embed = ui.buyConfirmEmbed(product, variant, quantity, totalPrice, note);

  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(encode('confirm', nonce)).setLabel(copy.buy.btnConfirm).setStyle(ButtonStyle.Success).setEmoji(ICON.confirm),
    new ButtonBuilder().setCustomId(encode('cancel', nonce)).setLabel(copy.buy.btnCancel).setStyle(ButtonStyle.Danger).setEmoji(ICON.cancel)
  );

  await interaction.reply({ embeds: [embed], components: [buttons], flags: MessageFlags.Ephemeral });
}

// ── Confirm ─────────────────────────────────────────────────────

async function handleConfirm(interaction, storeId, settings) {
  const { params } = decode(interaction.customId);
  const nonce = params[0];
  const pending = pendingConfirms.get(nonce);

  if (!pending) {
    return interaction.update({ content: copy.buy.expired, embeds: [], components: [] });
  }
  if (pending.userId !== interaction.user.id) {
    return interaction.reply({ content: copy.buy.notYours, flags: MessageFlags.Ephemeral });
  }

  pendingConfirms.delete(nonce);
  await interaction.update({ content: copy.buy.processing, embeds: [], components: [] });

  const storeRepo = require('../db/repositories/storeRepo');
  const settingsRepo = require('../db/repositories/settingsRepo');

  // ── Defensive: verify store is reachable ──
  const store = await storeRepo.getStoreByGuild(interaction.guild.id);
  if (!store) {
    console.error('[BuyFlow] CRITICAL: store not found for guild:', interaction.guild.id);
    return interaction.editReply({ content: copy.buy.failed });
  }

  const resolvedSettings = settings || await settingsRepo.getSettings(store.id);
  if (!resolvedSettings) {
    console.warn('[BuyFlow] Settings missing for store:', store.id, '— proceeding with defaults');
  }

  let order = null;
  let ticketChannel = null;

  try {
    // Step 1 — Create order row
    order = await orderRepo.create({
      storeId: pending.storeId,
      discordUserId: pending.userId,
      discordUsername: pending.username,
      ticketChannelId: null,
    });
    console.log(`[BuyFlow] Order created: ${order.short_code} | user: ${pending.username} (${pending.userId})`);

    // Step 2 — Add initial item + recalc total
    await orderItemRepo.addItem({
      orderId: order.id,
      productId: pending.productId,
      variantId: pending.variantId,
      productName: pending.productName,
      variantName: pending.variantName,
      qty: pending.quantity,
      unitPriceInt: pending.unitPrice,
      note: pending.note,
    });
    await orderRepo.recalcTotal(order.id);
    console.log(`[BuyFlow] Item added: ${pending.productName} × ${pending.quantity}`);

    // Step 3–4 — Create ticket channel + post pinned summary
    ticketChannel = await ticketManager.createTicket(
      interaction.guild, interaction.user, order, pending, resolvedSettings, interaction.client
    );
    console.log(`[BuyFlow] Ticket created: ${ticketChannel.id} for order ${order.short_code}`);

    await interaction.editReply({ content: copy.buy.success(order.short_code, ticketChannel) });

  } catch (err) {
    console.error('[BuyFlow] Order creation failed:', err.message || err);
    await _rollbackOrder(order, ticketChannel, pending, resolvedSettings, interaction, err);
    await interaction.editReply({ content: copy.buy.failed }).catch(() => {});
  }
}

// ── Rollback helper (compensating transaction) ───────────────────

async function _rollbackOrder(order, ticketChannel, pending, resolvedSettings, interaction, err) {
  if (order) {
    try {
      await orderRepo.updateStatus(order.id, 'cancelled');
      console.log(`[BuyFlow] Rollback: order ${order.short_code} cancelled`);
    } catch (rollbackErr) {
      console.error('[BuyFlow] Rollback failed (updateStatus):', rollbackErr.message);
    }
  }

  if (ticketChannel) {
    try {
      await ticketChannel.delete('Rollback: order creation failed.');
      console.log(`[BuyFlow] Rollback: ticket channel ${ticketChannel.id} deleted`);
    } catch (_) {}
  }

  const logChannelId = resolvedSettings?.log_channel_id;
  if (logChannelId) {
    try {
      const logChannel = await interaction.client.channels.fetch(logChannelId).catch(() => null);
      if (logChannel) {
        const { EmbedBuilder } = require('discord.js');
        const { COLOR, FOOTER_ADMIN } = require('../ui/theme');
        const errorEmbed = new EmbedBuilder()
          .setColor(COLOR.danger)
          .setTitle('⛔ Gagal Membuat Pesanan — Rollback Otomatis')
          .addFields(
            { name: 'Pembeli',  value: `<@${pending.userId}> (${pending.username})` },
            { name: 'Produk',   value: `${pending.productName} — ${pending.variantName} ×${pending.quantity}` },
            { name: 'Order ID', value: order ? `\`${order.short_code}\`` : '_Belum terbuat_' },
            { name: 'Status',   value: order ? 'Dibatalkan otomatis' : 'Tidak terbuat' },
            { name: 'Error',    value: `\`\`\`\n${(err?.message || String(err)).substring(0, 900)}\n\`\`\`` }
          )
          .setFooter({ text: FOOTER_ADMIN })
          .setTimestamp();
        await logChannel.send({ embeds: [errorEmbed] });
      }
    } catch (logErr) {
      console.error('[BuyFlow] Failed to post rollback log:', logErr.message);
    }
  }
}

// ── Cancel ──────────────────────────────────────────────────────

async function handleCancel(interaction) {
  const { params } = decode(interaction.customId);
  pendingConfirms.delete(params[0]);
  await interaction.update({ content: copy.buy.cancelled, embeds: [], components: [] });
}

module.exports = {
  handleProductSelect, handleVariantSelect, handleBuyNowButton,
  handleQuantityModal, handleConfirm, handleCancel,
};
