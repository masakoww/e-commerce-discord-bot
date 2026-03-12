// ─────────────────────────────────────────────────────────────────
// /store settings|summary|ticketstats|salestop|export|help|setqr|listqr|deleteqr
// ─────────────────────────────────────────────────────────────────

const { MessageFlags } = require('discord.js');
const storeRepo = require('../../db/repositories/storeRepo');
const settingsRepo = require('../../db/repositories/settingsRepo');
const toolsPanel = require('../toolsPanel');
const setupWizard = require('../../admin/setupWizard');
const { supabase } = require('../../db/supabase');
const ui = require('../../utils/uiKit');

async function handle(interaction) {
  const sub = interaction.options.getSubcommand();
  const store = await storeRepo.getStoreByGuild(interaction.guild.id);
  if (!store) return interaction.reply({ content: '❌ Store belum dikonfigurasi.', flags: MessageFlags.Ephemeral });
  const settings = await settingsRepo.getSettings(store.id);

  switch (sub) {
    case 'settings':    return setupWizard.showSetupWizard(interaction, store.id);
    case 'summary':     return toolsPanel.handleSummaryMenu(interaction, settings);
    case 'ticketstats': return toolsPanel.handleTicketStats(interaction, settings);
    case 'salestop':    return toolsPanel.handleSalesTop(interaction, settings);
    case 'export':      return toolsPanel.handleExportMenu(interaction, settings);
    case 'help':        return toolsPanel.handleHelp(interaction, settings);
    case 'setqr':       return handleSetQr(interaction, store.id, settings);
    case 'listqr':      return toolsPanel.handleListQr(interaction, settings);
    case 'deleteqr':    return handleDeleteQr(interaction, store.id, settings);
    case 'setalertchannel': return handleSetAlertChannel(interaction, store.id);
    case 'setadminrole':    return handleSetAdminRole(interaction, store.id);
  }
}

// Direct QR set via slash (avoids modal)
async function handleSetQr(interaction, storeId, settings) {
  const name = interaction.options.getString('name').trim().toLowerCase();
  const url = interaction.options.getString('url').trim();

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const qrCodes = { ...(settings?.qr_codes || {}), [name]: url };
  await supabase.from('guild_settings').update({ qr_codes: qrCodes }).eq('store_id', storeId);

  await interaction.editReply({ content: `✅ QR **${name.toUpperCase()}** berhasil disimpan.` });
}

async function handleDeleteQr(interaction, storeId, settings) {
  const name = interaction.options.getString('name').trim().toLowerCase();

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const qrCodes = { ...(settings?.qr_codes || {}) };
  if (!qrCodes[name]) {
    return interaction.editReply({ content: `❌ QR **${name.toUpperCase()}** tidak ditemukan.` });
  }

  delete qrCodes[name];
  await supabase.from('guild_settings').update({ qr_codes: qrCodes }).eq('store_id', storeId);

  await interaction.editReply({ content: `✅ QR **${name.toUpperCase()}** berhasil dihapus.` });
}

async function handleSetAlertChannel(interaction, storeId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const channel = interaction.options.getChannel('channel');
  await settingsRepo.upsertSettings(storeId, { alert_channel_id: channel.id });
  await interaction.editReply({ content: `✅ Channel notifikasi admin diset ke ${channel}.` });
}

async function handleSetAdminRole(interaction, storeId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const role = interaction.options.getRole('role');
  await settingsRepo.upsertSettings(storeId, { admin_role_id: role.id });
  await interaction.editReply({ content: `✅ Role admin alert diset ke ${role}.` });
}

module.exports = { handle };
