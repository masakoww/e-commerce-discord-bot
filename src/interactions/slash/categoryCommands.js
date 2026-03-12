// ─────────────────────────────────────────────────────────────────
// /category create|edit|delete|toggle — Slash command handler
// Interactive flow: when name is not provided, show SelectMenu
// ─────────────────────────────────────────────────────────────────

const { MessageFlags, ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const categoryRepo = require('../../db/repositories/categoryRepo');
const storeRepo = require('../../db/repositories/storeRepo');
const settingsRepo = require('../../db/repositories/settingsRepo');
const { postOrUpdateShopPanel } = require('../../panels/shopPanel');
const { encode } = require('../../utils/customId');
const copy = require('../../copy/id-ID');

// Map subcommand to admin panel customId for category select step
const ACTION_MAP = {
  edit:   'adm_cateditsel',
  delete: 'adm_catdelsel',
};

async function handle(interaction) {
  const sub = interaction.options.getSubcommand();
  const store = await storeRepo.getStoreByGuild(interaction.guild.id);
  if (!store) return interaction.reply({ content: '❌ Store belum dikonfigurasi.', flags: MessageFlags.Ephemeral });

  switch (sub) {
    case 'create': return handleCreate(interaction, store.id);
    case 'edit':   return handleEdit(interaction, store.id);
    case 'delete': return handleDelete(interaction, store.id);
    case 'toggle': return handleToggle(interaction, store.id);
  }
}

async function handleCreate(interaction, storeId) {
  const name = interaction.options.getString('name');
  const bannerUrl = interaction.options.getString('banner_url') || null;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const settings = await settingsRepo.getSettings(storeId);
    const parentId = settings?.shop_parent_category_id || null;

    let discordChannelId = null;
    if (parentId) {
      const ch = await interaction.guild.channels.create({
        name: name.toLowerCase().replace(/\s+/g, '-'),
        parent: parentId,
      });
      discordChannelId = ch.id;
    }

    const cat = await categoryRepo.create({
      storeId, name, bannerUrl, discordChannelId, isActive: true,
    });

    if (discordChannelId) {
      await postOrUpdateShopPanel(interaction.client, { ...cat, discord_channel_id: discordChannelId, banner_url: bannerUrl }, storeId);
    }

    await interaction.editReply({ content: `✅ Kategori **${name}** berhasil dibuat.${discordChannelId ? ` Channel: <#${discordChannelId}>` : ''}` });
  } catch (err) {
    console.error('[/category create]', err);
    await interaction.editReply({ content: `❌ Gagal membuat kategori: ${err.message}` });
  }
}

async function handleEdit(interaction, storeId) {
  const name = interaction.options.getString('name');

  // Interactive mode: show category select → edit modal (same as admin panel)
  if (!name) return showCategorySelect(interaction, storeId, 'edit');

  const newName = interaction.options.getString('new_name');
  const bannerUrl = interaction.options.getString('banner_url');
  const tosText = interaction.options.getString('tos_text');
  const infoText = interaction.options.getString('info_text');
  const panelDesc = interaction.options.getString('panel_description');
  const panelEmoji = interaction.options.getString('panel_emoji');

  if (!newName && !bannerUrl && tosText === null && infoText === null && panelDesc === null && panelEmoji === null) {
    return interaction.reply({ content: '❌ Setidaknya satu field harus diisi.', flags: MessageFlags.Ephemeral });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const cats = await categoryRepo.list(storeId, false);
  const cat = cats.find(c => c.name.toLowerCase() === name.toLowerCase());
  if (!cat) return interaction.editReply({ content: `❌ Kategori **${name}** tidak ditemukan.` });

  const updates = {};
  if (newName) updates.name = newName;
  if (bannerUrl) updates.banner_url = bannerUrl;
  if (tosText !== null) updates.tos_text = tosText;
  if (infoText !== null) updates.info_text = infoText;
  if (panelDesc !== null) updates.panel_description = panelDesc;
  if (panelEmoji !== null) updates.panel_emoji = panelEmoji;

  await categoryRepo.update(cat.id, updates);
  await interaction.editReply({ content: `✅ Kategori **${cat.name}** berhasil diupdate.` });
}

async function handleDelete(interaction, storeId) {
  const name = interaction.options.getString('name');
  if (!name) return showCategorySelect(interaction, storeId, 'delete');

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const cats = await categoryRepo.list(storeId, false);
  const cat = cats.find(c => c.name.toLowerCase() === name.toLowerCase());
  if (!cat) return interaction.editReply({ content: `❌ Kategori **${name}** tidak ditemukan.` });

  const isUsed = await categoryRepo.isUsedInOrders(cat.id);
  if (isUsed) {
    await categoryRepo.softDelete(cat.id);
    await interaction.editReply({ content: `⚠️ Kategori **${cat.name}** di-soft-delete.` });
  } else {
    await categoryRepo.hardDelete(cat.id);
    await interaction.editReply({ content: `✅ Kategori **${cat.name}** dihapus permanen.` });
  }
}

async function handleToggle(interaction, storeId) {
  const name = interaction.options.getString('name');

  // Interactive mode: show category select for toggle
  if (!name) {
    const cats = await categoryRepo.list(storeId, false);
    if (cats.length === 0) return interaction.reply({ content: '❌ Belum ada kategori.', flags: MessageFlags.Ephemeral });

    const sm = new StringSelectMenuBuilder()
      .setCustomId(encode('adm_cattogsel'))
      .setPlaceholder('Pilih kategori')
      .addOptions(cats.slice(0, 25).map(c => ({
        label: `${c.is_active ? '✅' : '❌'} ${c.name}`.substring(0, 100),
        value: c.id,
      })));

    return interaction.reply({
      content: 'Pilih kategori untuk toggle:',
      components: [new ActionRowBuilder().addComponents(sm)],
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const cats = await categoryRepo.list(storeId, false);
  const cat = cats.find(c => c.name.toLowerCase() === name.toLowerCase());
  if (!cat) return interaction.editReply({ content: `❌ Kategori **${name}** tidak ditemukan.` });

  const updated = await categoryRepo.toggleActive(cat.id);
  const status = updated.is_active ? '✅ Aktif' : '❌ Nonaktif';
  await interaction.editReply({ content: `${status} — Kategori **${cat.name}** berhasil diubah.` });
}

// ── Interactive flow: show category select ──────────────────────
async function showCategorySelect(interaction, storeId, action) {
  const cats = await categoryRepo.list(storeId, false);
  if (cats.length === 0) {
    return interaction.reply({ content: '❌ Belum ada kategori.', flags: MessageFlags.Ephemeral });
  }

  const customIdKey = ACTION_MAP[action];
  const sm = new StringSelectMenuBuilder()
    .setCustomId(encode(customIdKey))
    .setPlaceholder('Pilih kategori')
    .addOptions(cats.slice(0, 25).map(c => ({ label: c.name.substring(0, 100), value: c.id })));

  await interaction.reply({
    content: 'Pilih kategori:',
    components: [new ActionRowBuilder().addComponents(sm)],
    flags: MessageFlags.Ephemeral,
  });
}

module.exports = { handle };
