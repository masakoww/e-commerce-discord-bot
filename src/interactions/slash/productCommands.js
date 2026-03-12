// ─────────────────────────────────────────────────────────────────
// /product create|edit|delete|toggle — Slash command handler
// Interactive flow: when name is not provided, show category+product SelectMenu
// ─────────────────────────────────────────────────────────────────

const { MessageFlags, ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const productRepo = require('../../db/repositories/productRepo');
const categoryRepo = require('../../db/repositories/categoryRepo');
const storeRepo = require('../../db/repositories/storeRepo');
const { encode } = require('../../utils/customId');
const copy = require('../../copy/id-ID');

// Map subcommand to admin panel customId for category select step
const ACTION_MAP = {
  create: 'adm_prodcatsel',
  edit:   'adm_prodeditcatsel',
  toggle: 'adm_togprodcat',
  delete: 'adm_proddelcatsel',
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
  const categoryName = interaction.options.getString('category');
  const name = interaction.options.getString('name');
  const description = interaction.options.getString('description') || null;
  const emoji = interaction.options.getString('emoji') || null;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const cats = await categoryRepo.list(storeId, false);
  const cat = cats.find(c => c.name.toLowerCase() === categoryName.toLowerCase());
  if (!cat) return interaction.editReply({ content: `❌ Kategori **${categoryName}** tidak ditemukan.` });

  try {
    await productRepo.create({ categoryId: cat.id, name, description, emoji });
    await interaction.editReply({ content: `✅ Produk **${name}** berhasil dibuat di kategori **${cat.name}**.` });
  } catch (err) {
    console.error('[/product create]', err);
    await interaction.editReply({ content: `❌ Gagal: ${err.message}` });
  }
}

async function handleEdit(interaction, storeId) {
  const name = interaction.options.getString('name');

  // Interactive mode: show category select → product select → edit modal
  if (!name) return showCategorySelect(interaction, storeId, 'edit');

  const newName = interaction.options.getString('new_name');
  const description = interaction.options.getString('description');
  const emoji = interaction.options.getString('emoji');

  if (!newName && description === null && emoji === null) {
    return interaction.reply({ content: '❌ Setidaknya satu field harus diisi.', flags: MessageFlags.Ephemeral });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const product = await findProductByName(storeId, name);
  if (!product) return interaction.editReply({ content: `❌ Produk **${name}** tidak ditemukan.` });

  const updates = {};
  if (newName) updates.name = newName;
  if (description !== null) updates.description = description;
  if (emoji !== null) updates.emoji = emoji;

  await productRepo.update(product.id, updates);
  await interaction.editReply({ content: `✅ Produk **${product.name}** berhasil diupdate.` });
}

async function handleDelete(interaction, storeId) {
  const name = interaction.options.getString('name');
  if (!name) return showCategorySelect(interaction, storeId, 'delete');

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const product = await findProductByName(storeId, name);
  if (!product) return interaction.editReply({ content: `❌ Produk **${name}** tidak ditemukan.` });

  const isUsed = await productRepo.isUsedInOrders(product.id);
  if (isUsed) {
    await productRepo.softDelete(product.id);
    await interaction.editReply({ content: `⚠️ Produk **${product.name}** di-soft-delete.` });
  } else {
    await productRepo.hardDelete(product.id);
    await interaction.editReply({ content: `✅ Produk **${product.name}** dihapus permanen.` });
  }
}

async function handleToggle(interaction, storeId) {
  const name = interaction.options.getString('name');
  if (!name) return showCategorySelect(interaction, storeId, 'toggle');

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const product = await findProductByName(storeId, name);
  if (!product) return interaction.editReply({ content: `❌ Produk **${name}** tidak ditemukan.` });

  const updated = await productRepo.toggleActive(product.id);
  const status = updated.is_active ? '✅ Aktif' : '❌ Nonaktif';
  await interaction.editReply({ content: `${status} — Produk **${product.name}** berhasil diubah.` });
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
    content: copy.admin.product.selCat,
    components: [new ActionRowBuilder().addComponents(sm)],
    flags: MessageFlags.Ephemeral,
  });
}

// Helper: find product by name across all categories in a store
async function findProductByName(storeId, name) {
  const cats = await categoryRepo.list(storeId, false);
  for (const cat of cats) {
    const products = await productRepo.listByCategoryAll(cat.id);
    const match = products.find(p => p.name.toLowerCase() === name.toLowerCase());
    if (match) return match;
  }
  return null;
}

module.exports = { handle };
