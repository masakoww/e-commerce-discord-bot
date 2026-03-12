// ─────────────────────────────────────────────────────────────────
// panels/guaranteePanel.js — Claim Guarantee panel
// User provides order ID + description → creates guarantee ticket
// in a separate parent category.
// ─────────────────────────────────────────────────────────────────

const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder,
  ChannelType, PermissionsBitField
} = require('discord.js');
const { encode } = require('../utils/customId');
const panelRegistryRepo = require('../db/repositories/panelRegistryRepo');
const { BRAND_COLOR, FOOTER } = require('../ui/theme');
const ui = require('../utils/uiKit');

function buildGuaranteePanelEmbed() {
  return new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle('🛡️ Klaim Garansi')
    .setDescription(
      'Jika produk yang Anda beli bermasalah, klik tombol di bawah untuk mengajukan klaim garansi.\n\n' +
      '**Syarat klaim:**\n' +
      '• Order ID valid dan masih dalam periode garansi\n' +
      '• Jelaskan masalah yang dialami dengan lengkap'
    )
    .setFooter({ text: FOOTER })
    .setTimestamp();
}

function buildGuaranteePanelButton() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode('guarantee_claim'))
      .setLabel('🛡️ Klaim Garansi')
      .setStyle(ButtonStyle.Danger)
  );
  return [row];
}

async function postGuaranteePanel(client, channelId, storeId) {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel) throw new Error('Channel tidak ditemukan.');

  const embed = buildGuaranteePanelEmbed();
  const buttons = buildGuaranteePanelButton();

  // Check existing
  const existing = await panelRegistryRepo.getByRef(storeId, 'guarantee', null);
  if (existing) {
    try {
      const ch = await client.channels.fetch(existing.channel_id).catch(() => null);
      if (ch) {
        const oldMsg = await ch.messages.fetch(existing.message_id).catch(() => null);
        if (oldMsg) await oldMsg.delete().catch(() => {});
      }
    } catch (_) {}
  }

  const msg = await channel.send({ embeds: [embed], components: buttons });
  await msg.pin().catch(() => {});

  await panelRegistryRepo.upsert({
    storeId,
    panelType: 'guarantee',
    refId: null,
    channelId: channel.id,
    messageId: msg.id,
  });

  return msg;
}

module.exports = { buildGuaranteePanelEmbed, buildGuaranteePanelButton, postGuaranteePanel };
