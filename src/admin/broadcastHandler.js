// ─────────────────────────────────────────────────────────────────
// admin/broadcastHandler.js — /broadcast-dm slash command handler
// Owner/Manager only. Batch DM to customers or role members.
// ─────────────────────────────────────────────────────────────────

const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags
} = require('discord.js');
const { encode } = require('../utils/customId');
const { hasMinLevel, ROLE_LEVELS, getRoleLevelName, getRoleLevel } = require('../utils/permissions');
const { supabase } = require('../db/supabase');
const { BRAND_COLOR, FOOTER } = require('../ui/theme');

// Pending broadcasts (keyed by interaction user ID)
const pendingBroadcasts = new Map();

async function handleBroadcast(interaction, storeId, settings) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // Guard: manager+
  if (!hasMinLevel(interaction.member, settings, ROLE_LEVELS.MANAGER)) {
    return interaction.editReply({ content: '❌ Akses ditolak. Hanya manager atau owner.' });
  }

  const title = interaction.options.getString('title');
  const message = interaction.options.getString('message').replace(/\\n/g, '\n');
  const targetType = interaction.options.getString('target_type');
  const targetRole = interaction.options.getRole('target_role');

  if (targetType === 'role' && !targetRole) {
    return interaction.editReply({ content: '❌ Pilih role target jika target_type = role.' });
  }

  // Resolve targets
  let targetIds = [];
  let targetLabel = '';

  if (targetType === 'customers') {
    const { data, error } = await supabase
      .from('orders')
      .select('discord_user_id')
      .eq('store_id', storeId)
      .not('discord_user_id', 'is', null);
    if (error) {
      console.error('[Broadcast] Failed to fetch customers:', error.message);
      return interaction.editReply({ content: '❌ Gagal memuat data pelanggan.' });
    }
    targetIds = [...new Set((data || []).map(r => r.discord_user_id))];
    targetLabel = `Semua Pelanggan (${targetIds.length} user)`;
  } else {
    // Role members
    try {
      await interaction.guild.members.fetch();
      const members = interaction.guild.members.cache.filter(m => m.roles.cache.has(targetRole.id));
      targetIds = members.map(m => m.user.id);
      targetLabel = `Role: ${targetRole.name} (${targetIds.length} member)`;
    } catch (e) {
      console.error('[Broadcast] Failed to fetch role members:', e.message);
      return interaction.editReply({ content: '❌ Gagal memuat member role.' });
    }
  }

  if (targetIds.length === 0) {
    return interaction.editReply({ content: '❌ Tidak ada target yang ditemukan.' });
  }

  // Store pending broadcast
  pendingBroadcasts.set(interaction.user.id, {
    title,
    message,
    targetType,
    targetRoleId: targetRole?.id || null,
    targetRoleName: targetRole?.name || null,
    targetIds,
    storeId,
  });

  // Preview embed + confirm
  const previewEmbed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle(`📢 Preview Broadcast`)
    .addFields(
      { name: 'Judul', value: title },
      { name: 'Pesan', value: message.length > 1024 ? message.substring(0, 1021) + '...' : message },
      { name: 'Target', value: targetLabel },
    )
    .setFooter({ text: 'Konfirmasi broadcast sebelum mengirim.' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode('broadcast_confirm'))
      .setLabel(`Kirim ke ${targetIds.length} user`)
      .setStyle(ButtonStyle.Danger)
      .setEmoji('📢'),
    new ButtonBuilder()
      .setCustomId(encode('broadcast_cancel'))
      .setLabel('Batal')
      .setStyle(ButtonStyle.Secondary),
  );

  await interaction.editReply({
    embeds: [previewEmbed],
    components: [row],
  });
}

async function handleBroadcastConfirm(interaction, settings) {
  const data = pendingBroadcasts.get(interaction.user.id);
  if (!data) {
    return interaction.update({ content: '❌ Tidak ada broadcast yang menunggu konfirmasi.', embeds: [], components: [] });
  }
  pendingBroadcasts.delete(interaction.user.id);

  await interaction.update({
    content: `📢 Mengirim broadcast ke ${data.targetIds.length} user...`,
    embeds: [],
    components: [],
  });

  // Build DM embed
  const dmEmbed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle(data.title)
    .setDescription(data.message)
    .setFooter({ text: FOOTER })
    .setTimestamp();

  // Rate-limited batch send: 10 per 3 seconds
  let success = 0;
  let failed = 0;
  const BATCH_SIZE = 10;
  const BATCH_DELAY = 3000;

  for (let i = 0; i < data.targetIds.length; i += BATCH_SIZE) {
    const batch = data.targetIds.slice(i, i + BATCH_SIZE);

    const results = await Promise.allSettled(
      batch.map(async (userId) => {
        try {
          const user = await interaction.client.users.fetch(userId);
          await user.send({ embeds: [dmEmbed] });
          return true;
        } catch {
          return false;
        }
      })
    );

    for (const r of results) {
      if (r.status === 'fulfilled' && r.value) success++;
      else failed++;
    }

    // Wait between batches (except last)
    if (i + BATCH_SIZE < data.targetIds.length) {
      await new Promise(resolve => setTimeout(resolve, BATCH_DELAY));
    }
  }

  // Audit log (dashboard_audit_logs)
  try {
    const actorRole = getRoleLevelName(getRoleLevel(interaction.member, settings));
    await supabase.from('dashboard_audit_logs').insert({
      actor_id: interaction.user.id,
      actor_email: interaction.user.username,
      actor_role: actorRole,
      action: 'broadcast_dm',
      target_type: data.targetType,
      target_id: data.targetRoleId || null,
      after_json: {
        title: data.title,
        target_type: data.targetType,
        target_role_name: data.targetRoleName,
        target_count: data.targetIds.length,
        success,
        failed,
      },
      store_id: data.storeId,
    });
  } catch (e) {
    console.error('[Broadcast] Audit log error:', e.message);
  }

  // Summary (ephemeral via followUp since we already updated)
  await interaction.followUp({
    content:
      `📢 **Broadcast selesai.**\n\n` +
      `✅ Berhasil: **${success}**\n` +
      `❌ Gagal: **${failed}**\n` +
      `📊 Total target: **${data.targetIds.length}**`,
    flags: MessageFlags.Ephemeral,
  });
}

async function handleBroadcastCancel(interaction) {
  pendingBroadcasts.delete(interaction.user.id);
  await interaction.update({
    content: '❌ Broadcast dibatalkan.',
    embeds: [],
    components: [],
  });
}

module.exports = { handleBroadcast, handleBroadcastConfirm, handleBroadcastCancel };
