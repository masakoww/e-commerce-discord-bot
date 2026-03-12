// ─────────────────────────────────────────────────────────────────
// admin/kirimHandler.js — /kirim slash command handler
// Sends product delivery to buyer via DM. Ticket-only. Staff+.
// ─────────────────────────────────────────────────────────────────

const { EmbedBuilder, MessageFlags } = require('discord.js');
const { hasMinLevel, ROLE_LEVELS, getRoleLevelName, getRoleLevel } = require('../utils/permissions');
const orderRepo = require('../db/repositories/orderRepo');
const auditLogRepo = require('../db/repositories/auditLogRepo');
const { formatRp } = require('../utils/formatPrice');
const { BRAND_COLOR, FOOTER } = require('../ui/theme');

async function handleKirim(interaction, storeId, settings) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // Guard: staff+
  if (!hasMinLevel(interaction.member, settings, ROLE_LEVELS.STAFF)) {
    return interaction.editReply({ content: '❌ Akses ditolak. Hanya staff, manager, atau owner.' });
  }

  // Guard: ticket-only
  const order = await orderRepo.getByTicketChannel(interaction.channelId);
  if (!order) {
    return interaction.editReply({ content: '❌ Command ini hanya dapat digunakan di dalam channel tiket.' });
  }

  const productName = interaction.options.getString('nama_produk');
  const productContent = interaction.options.getString('isi_produk');
  const attachment = interaction.options.getAttachment('lampiran');

  // Resolve buyer
  const buyerId = order.discord_user_id;
  if (!buyerId) {
    return interaction.editReply({ content: '❌ Tidak dapat menemukan pembeli untuk pesanan ini.' });
  }

  // Build DM embed
  const dmEmbed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle('📦 Pengiriman Produk')
    .setDescription(`Pesanan **${order.short_code}** — produk Anda telah dikirim.`)
    .addFields(
      { name: '🛒 Produk', value: productName },
      { name: '📄 Isi Produk', value: `\`\`\`\n${productContent}\n\`\`\`` },
    )
    .setFooter({ text: FOOTER })
    .setTimestamp();

  if (order.total_int) {
    dmEmbed.addFields({ name: '💰 Total', value: formatRp(order.total_int), inline: true });
  }

  // Send DM
  let dmSuccess = false;
  try {
    const buyerUser = await interaction.client.users.fetch(buyerId);
    const dmPayload = { embeds: [dmEmbed] };

    if (attachment) {
      dmPayload.files = [{ attachment: attachment.url, name: attachment.name }];
    }

    await buyerUser.send(dmPayload);
    dmSuccess = true;
  } catch (e) {
    console.error(`[Kirim] Failed to DM buyer ${buyerId}:`, e.message);
  }

  // Post confirmation in ticket (1 short message)
  const confirmEmbed = new EmbedBuilder()
    .setColor(dmSuccess ? '#38A169' : '#E53E3E')
    .setDescription(
      dmSuccess
        ? `📦 **Produk dikirim** ke <@${buyerId}> via DM.\n**Produk:** ${productName}`
        : `⚠️ Gagal mengirim DM ke <@${buyerId}>. Pembeli mungkin menonaktifkan DM.\n**Produk:** ${productName}`
    )
    .setFooter({ text: `Dikirim oleh ${interaction.user.username}` })
    .setTimestamp();

  await interaction.channel.send({ embeds: [confirmEmbed] });

  // Audit log
  await auditLogRepo.logAction(order.id, interaction.user.id, 'kirim', {
    product_name: productName,
    buyer_id: buyerId,
    dm_success: dmSuccess,
    has_attachment: !!attachment,
  });

  await interaction.editReply({
    content: dmSuccess
      ? `✅ Produk **${productName}** berhasil dikirim ke <@${buyerId}> via DM.`
      : `⚠️ Gagal mengirim DM ke <@${buyerId}>. Pesan konfirmasi telah diposting di tiket.`,
  });
}

module.exports = { handleKirim };
