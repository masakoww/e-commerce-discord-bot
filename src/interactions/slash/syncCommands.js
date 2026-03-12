// ─────────────────────────────────────────────────────────────────
// /sync rebuild|import|postrequest|postguarantee
// ─────────────────────────────────────────────────────────────────

const { MessageFlags } = require('discord.js');
const storeRepo = require('../../db/repositories/storeRepo');
const settingsRepo = require('../../db/repositories/settingsRepo');
const adminPanel = require('../../admin/adminPanel');
const importCatalog = require('../../admin/importCatalog');

async function handle(interaction) {
  const sub = interaction.options.getSubcommand();
  const store = await storeRepo.getStoreByGuild(interaction.guild.id);
  if (!store) return interaction.reply({ content: '❌ Store belum dikonfigurasi.', flags: MessageFlags.Ephemeral });
  const settings = await settingsRepo.getSettings(store.id);

  switch (sub) {
    case 'rebuild':       return adminPanel.handleRebuildPanels(interaction, store.id, settings);
    case 'import':        return importCatalog.handleImportEntry(interaction, store.id, settings);
    case 'postrequest':   return handlePostRequest(interaction, store.id);
    case 'postguarantee': return handlePostGuarantee(interaction, store.id);
  }
}

async function handlePostRequest(interaction, storeId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const { postRequestPanel } = require('../../panels/requestPanel');
  await postRequestPanel(interaction.client, interaction.channelId, storeId);
  await interaction.editReply({ content: '✅ Panel Request berhasil diposting.' });
}

async function handlePostGuarantee(interaction, storeId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const { postGuaranteePanel } = require('../../panels/guaranteePanel');
  await postGuaranteePanel(interaction.client, interaction.channelId, storeId);
  await interaction.editReply({ content: '✅ Panel Garansi berhasil diposting.' });
}

module.exports = { handle };
