// ─────────────────────────────────────────────────────────────────
// interactions/guaranteeFlow.js — Claim guarantee ticket flow
// User clicks "Klaim Garansi" → modal (order ID + description)
// → creates guarantee ticket in guarantee_parent_category_id
// ─────────────────────────────────────────────────────────────────

const {
  ModalBuilder, TextInputBuilder, TextInputStyle,
  ActionRowBuilder, MessageFlags, EmbedBuilder,
  ChannelType, PermissionsBitField
} = require('discord.js');
const { encode } = require('../utils/customId');
const orderRepo = require('../db/repositories/orderRepo');
const auditLogRepo = require('../db/repositories/auditLogRepo');
const { BRAND_COLOR, FOOTER } = require('../ui/theme');

// ── Show Guarantee Modal ────────────────────────────────────────

function showGuaranteeModal(interaction) {
  const modal = new ModalBuilder()
    .setCustomId(encode('guarantee_mod'))
    .setTitle('Klaim Garansi');
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('guarantee_orderid')
        .setLabel('Order ID')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setPlaceholder('Contoh: JMB-XXXXXX')
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('guarantee_desc')
        .setLabel('Deskripsi Masalah')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setPlaceholder('Jelaskan masalah yang Anda alami')
    )
  );
  return interaction.showModal(modal);
}

// ── Handle Guarantee Modal Submit ───────────────────────────────

async function handleGuaranteeModal(interaction, storeId, settings) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const shortCode = interaction.fields.getTextInputValue('guarantee_orderid').trim().toUpperCase();
  const description = interaction.fields.getTextInputValue('guarantee_desc').trim();

  if (!shortCode || !description) {
    return interaction.editReply({ content: '❌ Order ID dan deskripsi wajib diisi.' });
  }

  // Validate order existence
  const { supabase } = require('../db/supabase');
  const { data: order } = await supabase
    .from('orders')
    .select('*')
    .eq('short_code', shortCode)
    .eq('store_id', storeId)
    .maybeSingle();

  if (!order) {
    return interaction.editReply({ content: `❌ Order dengan ID **${shortCode}** tidak ditemukan.` });
  }

  if (order.status !== 'completed') {
    return interaction.editReply({ content: `❌ Order **${shortCode}** belum selesai (status: ${order.status}). Hanya order selesai yang bisa diklaim garansi.` });
  }

  const buyer = interaction.user;
  const guild = interaction.guild;
  const parentId = settings?.guarantee_parent_category_id || settings?.ticket_parent_category_id;
  const staffRoleIds = settings?.staff_role_ids || [];

  const channelName = `${buyer.username.substring(0, 12)}-garansi-${shortCode.replace(/[^a-zA-Z0-9]/g, '').substring(0, 10).toLowerCase()}`;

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
    topic: `Garansi: ${shortCode} | Buyer: ${buyer.username} (${buyer.id})`,
  });

  // Post guarantee info embed
  const staffMentions = staffRoleIds.map(id => `<@&${id}>`).join(' ');
  const embed = new EmbedBuilder()
    .setColor('#E53E3E')
    .setTitle(`🛡️ Klaim Garansi — ${shortCode}`)
    .setDescription(`**Pembeli:** <@${buyer.id}>`)
    .addFields(
      { name: '📋 Order ID', value: `\`${shortCode}\``, inline: true },
      { name: '📊 Status Order', value: '✅ Selesai', inline: true },
      { name: '📝 Deskripsi Masalah', value: description },
    )
    .setFooter({ text: `Klaim garansi oleh ${buyer.username}` })
    .setTimestamp();

const {
    ButtonBuilder, ButtonStyle
  } = require('discord.js');
  const closeBtn = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode('guarantee_close', order.id))
      .setLabel('Tutup Klaim')
      .setStyle(ButtonStyle.Danger)
      .setEmoji('🔒'),
  );

  await ticketChannel.send({
    content: staffMentions ? `${staffMentions} — Klaim garansi dari <@${buyer.id}>` : `Klaim garansi dari <@${buyer.id}>`,
    embeds: [embed],
    components: [closeBtn],
  });

  // Audit
  try {
    await auditLogRepo.logAction(order.id, buyer.id, 'guarantee_claimed', { short_code: shortCode, description });
  } catch (_) {}

  await interaction.editReply({
    content: `✅ Klaim garansi dibuat.\n\n**Order:** \`${shortCode}\`\n**Tiket:** <#${ticketChannel.id}>`
  });
}

module.exports = {
  showGuaranteeModal,
  handleGuaranteeModal,
};
