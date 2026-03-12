// ─────────────────────────────────────────────────────────────────
// ticketManager.js — Single-message order summary + staff controls
// 1 order = 1 ticket. No spam messages.
// ─────────────────────────────────────────────────────────────────

const {
  ChannelType, PermissionsBitField, EmbedBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle
} = require('discord.js');
const { encode } = require('../utils/customId');
const { formatRp } = require('../utils/formatPrice');
const { parsePlaceholders } = require('../utils/templateParser');
const { sendTicketAlert } = require('../core/alert.service');
const copy = require('../copy/id-ID');
const orderRepo = require('../db/repositories/orderRepo');
const orderItemRepo = require('../db/repositories/orderItemRepo');

// ── Build the merged embed (summary + financials) ───────────────

function buildOrderSummaryEmbed(order, items, buyer) {
  const itemList = items.length > 0
    ? items.map((item, i) => {
        const price = item.override_unit_price_int !== null ? item.override_unit_price_int : item.unit_price_int;
        const overrideTag = item.override_unit_price_int !== null ? ' *(override)*' : '';
        return `**${i + 1}.** ${item.product_name} — ${item.variant_name}\n   ${item.qty}x @ ${formatRp(price)}${overrideTag} = ${formatRp(price * item.qty)}${item.note ? `\n   📝 ${item.note}` : ''}`;
      }).join('\n')
    : '_Belum ada item_';

  const statusMap = {
    pending:   '⏳ Menunggu',
    completed: '✅ Selesai',
    cancelled: '❌ Dibatalkan',
  };

  const embed = new EmbedBuilder()
    .setColor(order.status === 'completed' ? '#43B581' : order.status === 'cancelled' ? '#F04747' : '#FFA500')
    .setTitle(`📋 Ringkasan Pesanan — ${order.short_code}`)
    .setDescription(`**Pembeli:** ${buyer ? `<@${buyer.id || buyer}>` : order.discord_username}`)
    .addFields(
      { name: '🛒 Item Pesanan', value: itemList },
      { name: '💰 Total', value: `**${formatRp(order.total_int)}**`, inline: true },
      { name: '📊 Status', value: statusMap[order.status] || order.status, inline: true },
      { name: '💳 Pembayaran', value: 'Manual QRIS', inline: true }
    );

  // Financials (shown only after completion)
  if (order.status === 'completed' && order.cost_int != null) {
    embed.addFields(
      { name: '\u200B', value: '───── **Rincian Finansial** ─────' },
      { name: '💵 Modal',       value: formatRp(order.cost_int),       inline: true },
      { name: '💰 Harga Jual',  value: formatRp(order.final_sell_int), inline: true },
      { name: '📈 Profit',      value: `**${formatRp(order.profit_int)}**`, inline: true }
    );
  }

  embed
    .setFooter({ text: `Order ID: ${order.short_code}` })
    .setTimestamp();

  return embed;
}

// ── Build staff control buttons (inline below summary) ──────────
// M1: single "Kelola Pesanan" button — all staff actions behind select menu.
// Buyers see minimal UI; staff accesses full action menu via this one button.

function buildStaffControlRows(orderId, status) {
  if (status !== 'pending') return []; // no controls after completion/cancellation

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode('staff_kelola', orderId))
      .setLabel('🛠️ Kelola Pesanan')
      .setStyle(ButtonStyle.Primary)
  );

  return [row];
}

// ── Create Ticket ───────────────────────────────────────────────

async function createTicket(guild, buyer, order, itemData, settings, client) {
  const member = await guild.members.fetch(buyer.id).catch(() => null);
  if (!member) throw new Error('Gagal menemukan member di server.');

  const parentCategoryId = settings?.ticket_parent_category_id;
  const staffRoleIds = settings?.staff_role_ids || [];

  // Ticket name: username-product
  const productSlug = itemData.productName.replace(/[^a-zA-Z0-9]/g, '').substring(0, 15).toLowerCase();
  const channelName = `${buyer.username.substring(0, 12)}-${productSlug}`;

  const permissionOverwrites = [
    {
      id: guild.roles.everyone,
      deny: [PermissionsBitField.Flags.ViewChannel]
    },
    {
      id: member,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.AttachFiles
      ],
      deny: [
        PermissionsBitField.Flags.ManageChannels,
        PermissionsBitField.Flags.ManageRoles
      ]
    },
    {
      id: client.user.id,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.ManageMessages,
        PermissionsBitField.Flags.ManageChannels
      ]
    }
  ];

  for (const roleId of staffRoleIds) {
    const role = guild.roles.cache.get(roleId);
    if (role) {
      permissionOverwrites.push({
        id: role,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.ManageMessages
        ]
      });
    }
  }

  // ── Atomically: create channel → update order → post summary ──

  const ticketChannel = await guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: parentCategoryId || undefined,
    permissionOverwrites,
    topic: `Order: ${order.short_code} | Buyer: ${buyer.username} (${buyer.id})`
  });

  // Link ticket channel to order immediately
  const { supabase } = require('../db/supabase');
  await supabase
    .from('orders')
    .update({ ticket_channel_id: ticketChannel.id })
    .eq('id', order.id);

  // Post single merged message: Summary embed + Staff control buttons
  const items = await orderItemRepo.listByOrder(order.id);
  const updatedOrder = await orderRepo.getById(order.id);
  const embed = buildOrderSummaryEmbed(updatedOrder, items, buyer);
  const buttons = buildStaffControlRows(order.id, 'pending');

  // Mention format: use admin role if set, otherwise staff roles
  const adminRoleId = settings?.admin_role_id;
  const mentionRole = adminRoleId ? `<@&${adminRoleId}>` : staffRoleIds.map(id => `<@&${id}>`).join(' ');
  const content = parsePlaceholders(copy.templates.ticketAlert, {
    role: mentionRole,
    title: itemData.productName,
    user: `<@${buyer.id}>`,
  }).trim();

  const allowedRoles = adminRoleId ? [adminRoleId, ...staffRoleIds] : [...staffRoleIds];

  const summaryMsg = await ticketChannel.send({
    content,
    embeds: [embed],
    components: buttons,
    allowedMentions: { roles: allowedRoles },
  });
  await summaryMsg.pin().catch(() => {});

  // Save the single summary message ID (no separate control panel)
  await orderRepo.updateMessageIds(order.id, {
    summaryMessageId: summaryMsg.id,
  });

  // Send alert to configured alert channel (non-blocking)
  sendTicketAlert(client, settings, {
    type: 'order',
    title: itemData.productName,
    userId: buyer.id,
    ticketChannelId: ticketChannel.id,
  }).catch(e => console.error('[Ticket] Alert failed:', e.message));

  return ticketChannel;
}

// ── Refresh the single summary message after mutations ──────────

async function refreshOrderSummary(channel, order, summaryMessageId) {
  const items = await orderItemRepo.listByOrder(order.id);
  const updatedOrder = await orderRepo.getById(order.id);
  const embed = buildOrderSummaryEmbed(updatedOrder, items, updatedOrder.discord_user_id);
  const buttons = buildStaffControlRows(order.id, updatedOrder.status);

  try {
    const msg = await channel.messages.fetch(summaryMessageId);
    await msg.edit({ embeds: [embed], components: buttons });
  } catch (e) {
    console.error('[Ticket] Failed to refresh order summary:', e.message);
  }
}

module.exports = {
  createTicket,
  refreshOrderSummary,
  buildOrderSummaryEmbed,
  buildStaffControlRows,
};
