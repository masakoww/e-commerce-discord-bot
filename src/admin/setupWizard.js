// ─────────────────────────────────────────────────────────────────
// setupWizard.js — Guided setup wizard (mention-reply flow)
// No manual ID input. Admin mentions #channel to configure.
// ─────────────────────────────────────────────────────────────────

const {
  ActionRowBuilder, StringSelectMenuBuilder,
  RoleSelectMenuBuilder, ChannelSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle,
  ChannelType, MessageFlags
} = require('discord.js');
const { encode, decode } = require('../utils/customId');
const { setupWizardEmbed } = require('../utils/uiKit');
const { isAdmin } = require('../utils/permissions');
const settingsRepo = require('../db/repositories/settingsRepo');
const { postOrUpdateUserPanel } = require('../panels/userPanel');
const copy = require('../copy/id-ID');
const { ICON } = require('../ui/theme');

// Settings that require a category-type channel
const CATEGORY_KEYS = new Set([
  'shop_parent_category_id',
  'ticket_parent_category_id',
  'request_parent_category_id',
  'guarantee_parent_category_id',
]);

// Settings that require a text channel
const TEXT_CHANNEL_KEYS = new Set([
  'user_panel_channel_id',
  'log_channel_id',
  'testimonial_channel_id',
  'alert_channel_id',
]);

// Active mention-reply sessions: guildId:userId → { key, interaction, storeId }
const pendingSessions = new Map();

// ── Show Setup Wizard ───────────────────────────────────────────

async function showSetupWizard(interaction, storeId) {
  if (!isAdmin(interaction.member)) {
    return interaction.reply({ content: copy.setup.errors.noPermission, flags: MessageFlags.Ephemeral });
  }

  const current = await settingsRepo.getSettings(storeId);
  const embed = setupWizardEmbed(current);

  const opts = copy.setup.options;
  const menu = new StringSelectMenuBuilder()
    .setCustomId(encode('wiz_pick'))
    .setPlaceholder(copy.setup.placeholder)
    .addOptions(Object.entries(opts).map(([key, o]) => ({
      label: o.label, description: o.description, value: key, emoji: o.emoji,
    })));

  await interaction.reply({
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(menu)],
    flags: MessageFlags.Ephemeral,
  });
}

// ── Wizard Pick Handler ─────────────────────────────────────────

async function handleWizardPick(interaction, storeId) {
  const key = interaction.values[0];

  // Channel settings → native channel select
  if (CATEGORY_KEYS.has(key) || TEXT_CHANNEL_KEYS.has(key)) {
    const isCategory = CATEGORY_KEYS.has(key);
    const channelTypes = isCategory ? [ChannelType.GuildCategory] : [ChannelType.GuildText];
    const optLabel = copy.setup.options[key]?.label || key;
    const prompt = isCategory
      ? copy.setup.guided.promptCategory(optLabel)
      : copy.setup.guided.promptChannel(optLabel);

    const csm = new ChannelSelectMenuBuilder()
      .setCustomId(encode('wiz_chan', key))
      .setPlaceholder(`Pilih ${isCategory ? 'Kategori' : 'Channel'}...`)
      .setChannelTypes(channelTypes)
      .setMaxValues(1);

    return interaction.update({
      content: prompt,
      embeds: [],
      components: [new ActionRowBuilder().addComponents(csm)],
    });
  }

  // Role settings → native role select
  if (key === 'staff_roles' || key === 'manager_roles' || key === 'admin_role_id') {
    const isSingle = key === 'admin_role_id';
    const rs = new RoleSelectMenuBuilder()
      .setCustomId(encode('wiz_role', key))
      .setPlaceholder(copy.setup.prompts.selectRole)
      .setMinValues(1).setMaxValues(isSingle ? 1 : 10);
    return interaction.update({
      content: copy.setup.prompts.selectRoleDesc,
      embeds: [],
      components: [new ActionRowBuilder().addComponents(rs)],
    });
  }

  // Owner IDs → modal input
  if (key === 'owner_ids') {
    const modal = new ModalBuilder().setCustomId(encode('wiz_owner')).setTitle(copy.setup.ownerModal.title);
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('owner_ids_input')
        .setLabel(copy.setup.ownerModal.label)
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setPlaceholder(copy.setup.ownerModal.placeholder)
    ));
    return interaction.showModal(modal);
  }
}

// ── Channel Select Handler ──────────────────────────────────────

async function handleWizardChannelSelect(interaction, storeId) {
  const { params } = decode(interaction.customId);
  const key = params[0];
  const channelId = interaction.values[0];

  try {
    const channel = await interaction.guild.channels.fetch(channelId).catch(() => null);
    if (!channel) {
      return interaction.update({ content: copy.setup.guided.channelNotFound, embeds: [], components: [] });
    }

    await settingsRepo.upsertSettings(storeId, { [key]: channelId });

    // Auto-deploy user panel when that channel is set
    if (key === 'user_panel_channel_id') {
      await postOrUpdateUserPanel(interaction.client, channelId, storeId);
    }

    const current = await settingsRepo.getSettings(storeId);
    const embed = setupWizardEmbed(current);
    const optLabel = copy.setup.options[key]?.label || key;

    await interaction.update({
      content: `${ICON.success} ${copy.setup.guided.saved(optLabel, channel)}`,
      embeds: [embed],
      components: [new ActionRowBuilder().addComponents(rebuildWizardMenu())],
    });
  } catch (e) {
    console.error('[SetupWizard] Channel save error:', e);
    await interaction.update({ content: copy.setup.errors.saveFailed, embeds: [], components: [] });
  }
}


// ── Rebuilt Wizard Menu ─────────────────────────────────────────

function rebuildWizardMenu() {
  const opts = copy.setup.options;
  return new StringSelectMenuBuilder()
    .setCustomId(encode('wiz_pick'))
    .setPlaceholder(copy.setup.placeholder)
    .addOptions(Object.entries(opts).map(([key, o]) => ({
      label: o.label, description: o.description, value: key, emoji: o.emoji,
    })));
}

// ── Role Select Handler ─────────────────────────────────────────

async function handleWizardRoleSelect(interaction, storeId) {
  const { params } = decode(interaction.customId);
  const key = params[0];
  const roleIds = [...interaction.values];

  try {
    let dbKey, value;
    if (key === 'admin_role_id') {
      dbKey = 'admin_role_id';
      value = roleIds[0]; // single role
    } else {
      dbKey = key === 'staff_roles' ? 'staff_role_ids' : 'manager_role_ids';
      value = roleIds;
    }
    await settingsRepo.upsertSettings(storeId, { [dbKey]: value });
    const current = await settingsRepo.getSettings(storeId);
    const embed = setupWizardEmbed(current);
    await interaction.update({
      content: `${ICON.success} ${copy.setup.success.roles(roleIds.length)}`,
      embeds: [embed],
      components: [new ActionRowBuilder().addComponents(rebuildWizardMenu())],
    });
  } catch (e) {
    console.error('[SetupWizard] Role save error:', e);
    await interaction.update({ content: copy.setup.errors.saveFailed, embeds: [], components: [] });
  }
}

// ── Owner Modal Handler ─────────────────────────────────────────

async function handleWizardOwnerModal(interaction, storeId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    const raw = interaction.fields.getTextInputValue('owner_ids_input').trim();
    const ownerIds = raw.split(',').map(s => s.trim()).filter(Boolean);
    if (ownerIds.length === 0) return interaction.editReply({ content: copy.setup.errors.invalidInput });

    await settingsRepo.upsertSettings(storeId, { owner_ids: ownerIds });
    const current = await settingsRepo.getSettings(storeId);
    const embed = setupWizardEmbed(current);
    await interaction.editReply({
      content: `${ICON.success} ${copy.setup.success.owners(ownerIds.length)}`,
      embeds: [embed],
      components: [new ActionRowBuilder().addComponents(rebuildWizardMenu())],
    });
  } catch (e) {
    console.error('[SetupWizard] Owner save error:', e);
    await interaction.editReply({ content: copy.setup.errors.saveFailed });
  }
}

module.exports = {
  showSetupWizard,
  handleWizardPick,
  handleWizardRoleSelect,
  handleWizardOwnerModal,
  handleWizardChannelSelect,
};
