// ─────────────────────────────────────────────────────────────────
// /variant create|edit|delete|toggle — Slash command handler
// ─────────────────────────────────────────────────────────────────

const { MessageFlags } = require('discord.js');
const variantRepo = require('../../db/repositories/variantRepo');
const productRepo = require('../../db/repositories/productRepo');
const categoryRepo = require('../../db/repositories/categoryRepo');
const storeRepo = require('../../db/repositories/storeRepo');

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
  const productName = interaction.options.getString('product');
  const name = interaction.options.getString('name');
  const priceInt = interaction.options.getInteger('price');

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const product = await findProductByName(storeId, productName);
  if (!product) return interaction.editReply({ content: `❌ Produk **${productName}** tidak ditemukan.` });

  try {
    await variantRepo.create({ productId: product.id, name, priceInt, isAvailable: true });
    const { formatRp } = require('../../utils/formatPrice');
    await interaction.editReply({ content: `✅ Varian **${name}** (${formatRp(priceInt)}) berhasil dibuat untuk **${product.name}**.` });
  } catch (err) {
    console.error('[/variant create]', err);
    await interaction.editReply({ content: `❌ Gagal: ${err.message}` });
  }
}

async function handleEdit(interaction, storeId) {
  const name = interaction.options.getString('name');
  const newName = interaction.options.getString('new_name');
  const priceInt = interaction.options.getInteger('price');

  if (!newName && priceInt === null) {
    return interaction.reply({ content: '❌ Setidaknya satu field (new_name atau price) harus diisi.', flags: MessageFlags.Ephemeral });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const variant = await findVariantByName(storeId, name);
  if (!variant) return interaction.editReply({ content: `❌ Varian **${name}** tidak ditemukan.` });

  const updates = {};
  if (newName) updates.name = newName;
  if (priceInt !== null) updates.price_int = priceInt;

  await variantRepo.update(variant.id, updates);
  await interaction.editReply({ content: `✅ Varian **${variant.name}** berhasil diupdate.` });
}

async function handleDelete(interaction, storeId) {
  const name = interaction.options.getString('name');

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const variant = await findVariantByName(storeId, name);
  if (!variant) return interaction.editReply({ content: `❌ Varian **${name}** tidak ditemukan.` });

  const isUsed = await variantRepo.isUsedInOrders(variant.id);
  if (isUsed) {
    await variantRepo.softDelete(variant.id);
    await interaction.editReply({ content: `⚠️ Varian **${variant.name}** di-soft-delete.` });
  } else {
    await variantRepo.hardDelete(variant.id);
    await interaction.editReply({ content: `✅ Varian **${variant.name}** dihapus permanen.` });
  }
}

async function handleToggle(interaction, storeId) {
  const name = interaction.options.getString('name');

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const variant = await findVariantByName(storeId, name);
  if (!variant) return interaction.editReply({ content: `❌ Varian **${name}** tidak ditemukan.` });

  const updated = await variantRepo.toggleAvailable(variant.id);
  const status = updated.is_available ? '✅ Tersedia' : '❌ Tidak Tersedia';
  await interaction.editReply({ content: `${status} — Varian **${variant.name}** berhasil diubah.` });
}

// Helper: find product by name across all categories
async function findProductByName(storeId, name) {
  const cats = await categoryRepo.list(storeId, false);
  for (const cat of cats) {
    const products = await productRepo.listByCategoryAll(cat.id);
    const match = products.find(p => p.name.toLowerCase() === name.toLowerCase());
    if (match) return match;
  }
  return null;
}

// Helper: find variant by name across all products in store
async function findVariantByName(storeId, name) {
  const cats = await categoryRepo.list(storeId, false);
  for (const cat of cats) {
    const products = await productRepo.listByCategoryAll(cat.id);
    for (const prod of products) {
      const variants = await variantRepo.listByProduct(prod.id);
      const match = variants.find(v => v.name.toLowerCase() === name.toLowerCase());
      if (match) return match;
    }
  }
  return null;
}

module.exports = { handle };
