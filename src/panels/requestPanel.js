// ─────────────────────────────────────────────────────────────────
// panels/requestPanel.js — "Custom Ticket Pembelian" panel
// Single button: "📝 Buat Ticket Pembelian" → modal → creates request ticket.
// ─────────────────────────────────────────────────────────────────

const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { encode } = require('../utils/customId');
const panelRegistryRepo = require('../db/repositories/panelRegistryRepo');
const ui = require('../utils/uiKit');

function buildRequestPanelEmbed() {
  return ui.brandEmbed()
    .setTitle('📝 RMT Ticket')
    .setDescription(
      'Klik tombol di bawah untuk membuat tiket RMT.\n\n' +
      'Staff kami akan memproses pesanan Anda.'
    );
}

function buildRequestPanelButton() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode('req_create'))
      .setLabel('Buat Ticket Pembelian')
      .setStyle(ButtonStyle.Primary)
      .setEmoji('📝')
  );
  return [row];
}

async function postRequestPanel(client, channelId, storeId) {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel) {
    console.error(`[RequestPanel] Channel ${channelId} not found`);
    return null;
  }

  const embed = buildRequestPanelEmbed();
  const buttons = buildRequestPanelButton();

  // Check existing panel
  const existing = await panelRegistryRepo.getByRef(storeId, 'request', null);
  if (existing) {
    try {
      const ch = await client.channels.fetch(existing.channel_id).catch(() => null);
      if (ch) {
        const msg = await ch.messages.fetch(existing.message_id);
        await msg.edit({ embeds: [embed], components: buttons });
        return msg;
      }
    } catch (_) { /* message gone, post new */ }
  }

  const msg = await channel.send({ embeds: [embed], components: buttons });
  await msg.pin().catch(() => {});

  await panelRegistryRepo.upsert({
    storeId,
    panelType: 'request',
    refId: null,
    channelId: channel.id,
    messageId: msg.id,
  });

  return msg;
}

module.exports = { buildRequestPanelEmbed, buildRequestPanelButton, postRequestPanel };
