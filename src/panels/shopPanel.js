// ─────────────────────────────────────────────────────────────────
// shopPanel.js — Category panel (UI Spec §2)
// Row 1: Product SelectMenu (live from DB)
// Row 2: ToS + Info buttons
// ─────────────────────────────────────────────────────────────────

const { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require('discord.js');
const { encode } = require('../utils/customId');
const categoryRepo = require('../db/repositories/categoryRepo');
const productRepo = require('../db/repositories/productRepo');
const panelRegistryRepo = require('../db/repositories/panelRegistryRepo');
const ui = require('../utils/uiKit');
const { ICON } = require('../ui/theme');
const copy = require('../copy/id-ID');
const { formatRp } = require('../utils/formatPrice');

function buildPanelEmbed(category) {
  const catObj = typeof category === 'string' ? { name: category } : category;
  const emoji = catObj.panel_emoji || '📌';
  const desc = catObj.panel_description || copy.panel.desc;

  const embed = ui.categoryPanelEmbed(catObj.name, { emoji, description: desc });
  if (catObj.banner_url) embed.setImage(catObj.banner_url);
  return embed;
}

function buildPanelComponents(categoryId, products) {
  const rows = [];

  // Row 1: Product SelectMenu (only if products exist)
  if (products && products.length > 0) {
    const options = products.slice(0, 25).map(p => {
      const opt = {
        label: p.name.substring(0, 100),
        description: `Klik disini untuk melihat harga ${p.name}!`.substring(0, 100),
        value: p.id,
      };
      // Add emoji if product has one (Discord custom emoji or unicode)
      if (p.emoji) {
        // Check for custom emoji format <:name:id> or <a:name:id>
        const customMatch = p.emoji.match(/<a?:\w+:(\d+)>/);
        if (customMatch) {
          opt.emoji = { id: customMatch[1] };
        } else {
          opt.emoji = p.emoji;
        }
      }
      return opt;
    });

    const sm = new StringSelectMenuBuilder()
      .setCustomId(encode('psel', categoryId))
      .setPlaceholder(copy.panel.selectProduct)
      .addOptions(options);

    rows.push(new ActionRowBuilder().addComponents(sm));
  }

  // Row 2: ToS + Info buttons
  const buttonRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode('tos', categoryId))
      .setLabel(copy.panel.btnToS)
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(ICON.tos),
    new ButtonBuilder()
      .setCustomId(encode('shopinfo', categoryId))
      .setLabel(copy.panel.btnInfo)
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(ICON.shopinfo),
  );
  rows.push(buttonRow);

  return rows;
}

async function postOrUpdateShopPanel(client, category, storeId) {
  const embed = buildPanelEmbed(category);

  // Fetch live products for the SelectMenu
  const products = await productRepo.listByCategory(category.id, true);
  const components = buildPanelComponents(category.id, products);

  const channel = await client.channels.fetch(category.discord_channel_id).catch(() => null);
  if (!channel) {
    console.error(`[ShopPanel] Channel ${category.discord_channel_id} not found`);
    return null;
  }

  if (category.panel_message_id) {
    try {
      const existing = await channel.messages.fetch(category.panel_message_id);
      await existing.edit({ embeds: [embed], components });
      return existing;
    } catch (_) {
      // Message gone, post new
    }
  }

  const msg = await channel.send({ embeds: [embed], components });
  await msg.pin().catch(() => {});
  await categoryRepo.updatePanelMessageId(category.id, msg.id);

  await panelRegistryRepo.upsert({
    storeId,
    panelType: 'shop',
    refId: category.id,
    channelId: channel.id,
    messageId: msg.id,
  });

  return msg;
}

module.exports = { buildPanelEmbed, buildPanelComponents, postOrUpdateShopPanel };
