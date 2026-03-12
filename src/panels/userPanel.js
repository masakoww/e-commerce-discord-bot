// ─────────────────────────────────────────────────────────────────
// panels/userPanel.js — Main store panel with formal branding
// ─────────────────────────────────────────────────────────────────

const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { encode } = require('../utils/customId');
const panelRegistryRepo = require('../db/repositories/panelRegistryRepo');
const ui = require('../utils/uiKit');
const { ICON } = require('../ui/theme');
const copy = require('../copy/id-ID');

function buildUserPanelEmbed() {
  return ui.userPanelEmbed();
}

function buildUserPanelButtons() {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode('checkorder'))
      .setLabel('Cek Pesanan')
      .setStyle(ButtonStyle.Primary)
      .setEmoji(ICON.order),
    new ButtonBuilder()
      .setCustomId(encode('viewproducts'))
      .setLabel('Daftar Kategori')
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(ICON.category),
    new ButtonBuilder()
      .setCustomId(encode('history'))
      .setLabel(copy.panel.btnHistory)
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(ICON.history),
    new ButtonBuilder()
      .setCustomId(encode('profile'))
      .setLabel(copy.panel.btnProfile)
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(ICON.profile)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode('faq'))
      .setLabel(copy.panel.btnHelp)
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(ICON.help)
  );

  return [row1, row2];
}

async function postOrUpdateUserPanel(client, channelId, storeId) {
  const embed = buildUserPanelEmbed();
  const buttons = buildUserPanelButtons();

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel) {
    console.error(`[UserPanel] Channel ${channelId} not found`);
    return null;
  }

  const existing = await panelRegistryRepo.getByRef(storeId, 'user', null);

  if (existing) {
    try {
      const ch = await client.channels.fetch(existing.channel_id);
      const msg = await ch.messages.fetch(existing.message_id);
      await msg.edit({ embeds: [embed], components: buttons });
      return msg;
    } catch (_) {
      // Message gone, post new
    }
  }

  const msg = await channel.send({ embeds: [embed], components: buttons });
  await msg.pin().catch(() => {});

  await panelRegistryRepo.upsert({
    storeId,
    panelType: 'user',
    refId: null,
    channelId: channel.id,
    messageId: msg.id,
  });

  return msg;
}

module.exports = { buildUserPanelEmbed, buildUserPanelButtons, postOrUpdateUserPanel };
