// ─────────────────────────────────────────────────────────────────
// interactions/reviewHandler.js — Vouch Card review system
// User clicks "Beri Review" → Modal (rating + comment) → Post
// premium Vouch Card embed to testimonial channel.
// ─────────────────────────────────────────────────────────────────

const {
  ModalBuilder, ActionRowBuilder, TextInputBuilder,
  TextInputStyle, EmbedBuilder, MessageFlags
} = require('discord.js');
const { encode, decode } = require('../utils/customId');
const reviewRequestRepo = require('../db/repositories/reviewRequestRepo');
const reviewRepo = require('../db/repositories/reviewRepo');
const orderRepo = require('../db/repositories/orderRepo');
const orderItemRepo = require('../db/repositories/orderItemRepo');
const settingsRepo = require('../db/repositories/settingsRepo');
const { BRAND_COLOR, FOOTER } = require('../ui/theme');
const copy = require('../copy/id-ID');

const MAX_COMMENT_LENGTH = 300;

// ── Sanitize comment ────────────────────────────────────────────

function sanitizeComment(raw) {
  if (!raw) return null;
  let text = raw.trim().replace(/\s+/g, ' '); // collapse whitespace
  if (text.length > MAX_COMMENT_LENGTH) {
    text = text.substring(0, MAX_COMMENT_LENGTH - 1) + '…';
  }
  return text || null;
}

// ── Review button → modal ───────────────────────────────────────

async function handleReviewButton(interaction) {
  const { params } = decode(interaction.customId);
  const orderId = params[0];

  const existing = await reviewRequestRepo.getByOrderId(orderId);
  if (!existing || existing.status !== 'pending') {
    return interaction.reply({
      content: '⚠️ Review sudah dikirim atau tidak tersedia.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const modal = new ModalBuilder()
    .setCustomId(encode('review_submit', orderId))
    .setTitle('Beri Review');

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('rating')
        .setLabel('Rating (1-5)')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setPlaceholder('5')
        .setMaxLength(1)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('message')
        .setLabel('Pesan / Testimoni (maks 300 karakter)')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(false)
        .setMaxLength(MAX_COMMENT_LENGTH)
    )
  );

  await interaction.showModal(modal);
}

// ── Modal submit → insert review + post Vouch Card ──────────────

async function handleReviewModal(interaction) {
  const { params } = decode(interaction.customId);
  const orderId = params[0];

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const rating = parseInt(interaction.fields.getTextInputValue('rating'), 10);
  const rawMessage = interaction.fields.getTextInputValue('message');
  const comment = sanitizeComment(rawMessage);

  if (isNaN(rating) || rating < 1 || rating > 5) {
    return interaction.editReply({ content: '❌ Rating harus angka 1–5.' });
  }

  const existing = await reviewRequestRepo.getByOrderId(orderId);
  if (!existing || existing.status !== 'pending') {
    return interaction.editReply({ content: '⚠️ Review sudah dikirim.' });
  }

  // Mark review_request as submitted (lifecycle tracking)
  await reviewRequestRepo.markSubmitted(orderId, { rating, message: comment });

  // Fetch order + items for snapshot
  const order = await orderRepo.getById(orderId);
  const items = await orderItemRepo.listByOrder(orderId);
  const firstItem = items[0];

  // Insert into reviews table with vouch counter
  const { vouchNumber, duplicate } = await reviewRepo.insertReview({
    storeId: existing.store_id,
    orderId,
    buyerId: interaction.user.id,
    buyerUsername: interaction.user.username,
    staffId: order?.completed_by || null,
    productName: firstItem?.product_name || 'Produk',
    variantName: firstItem?.variant_name || null,
    qty: firstItem?.qty || null,
    rating,
    comment,
    isAuto: false,
  });

  if (!duplicate) {
    await postVouchCard(interaction.client, existing.store_id, {
      vouchNumber,
      buyerId: interaction.user.id,
      buyerUsername: interaction.user.username,
      staffId: order?.completed_by || null,
      productName: firstItem?.product_name || 'Produk',
      variantName: firstItem?.variant_name || null,
      qty: firstItem?.qty || null,
      rating,
      comment,
      isAuto: false,
    });
  }

  await interaction.editReply({
    content: `✅ Terima kasih! Review kamu (${'⭐'.repeat(rating)}) telah dikirim.`,
  });
}

// ── Post Vouch Card embed to testimonial channel ────────────────

async function postVouchCard(client, storeId, data) {
  try {
    const settings = await settingsRepo.getSettings(storeId);
    const channelId = settings?.testimonial_channel_id;
    if (!channelId) return;

    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel) return;

    const stars = '⭐'.repeat(data.rating);
    const commentText = data.comment || copy.templates.reviewDefaultComment;

    const embed = new EmbedBuilder()
      .setColor(BRAND_COLOR)
      .setAuthor({ name: 'Jambi Store' })
      .setTitle(`⭐ Vouch #${data.vouchNumber}`)
      .setDescription(commentText);

    // Thumbnail: buyer avatar for manual reviews only
    if (!data.isAuto && data.buyerId) {
      try {
        const buyer = await client.users.fetch(data.buyerId);
        if (buyer?.displayAvatarURL) {
          embed.setThumbnail(buyer.displayAvatarURL({ size: 128 }));
        }
      } catch (_) { /* avatar fetch failed, skip */ }
    }

    // Field 1: Buyer
    const buyerValue = data.isAuto
      ? `Buyer ID: ${data.buyerId}`
      : `<@${data.buyerId}>`;
    embed.addFields({ name: '👤 Buyer', value: buyerValue, inline: true });

    // Field 2: Rating
    embed.addFields({ name: '⭐ Rating', value: `${stars} (${data.rating}/5)`, inline: true });

    // Field 3: Staff
    const staffValue = data.staffId ? `<@${data.staffId}>` : '-';
    embed.addFields({ name: '🛡️ Staff', value: staffValue, inline: true });

    // Field 4: Product
    let productLine = data.productName;
    if (data.variantName) productLine += ` — ${data.variantName}`;
    if (data.qty) productLine += ` — ${data.qty}x`;
    embed.addFields({ name: '📦 Product', value: productLine });

    embed
      .setFooter({ text: FOOTER })
      .setTimestamp();

    await channel.send({ embeds: [embed] });
  } catch (e) {
    console.error('[Review] Failed to post Vouch Card:', e.message);
  }
}

module.exports = {
  handleReviewButton,
  handleReviewModal,
  postVouchCard,
};
