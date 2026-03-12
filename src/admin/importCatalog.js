// ─────────────────────────────────────────────────────────────────
// admin/importCatalog.js — CSV catalog import via bot
// Phase 2.9.1: Simplified flat CSV format
//   category,product_name,variant,price
// Creates import ticket → accepts CSV → preview → confirm → execute.
// ─────────────────────────────────────────────────────────────────

const {
  ChannelType, PermissionsBitField, EmbedBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags
} = require('discord.js');
const { parse } = require('csv-parse/sync');
const { encode } = require('../utils/customId');
const { hasMinLevel, ROLE_LEVELS, getRoleLevelName, getRoleLevel } = require('../utils/permissions');
const categoryRepo = require('../db/repositories/categoryRepo');
const productRepo = require('../db/repositories/productRepo');
const variantRepo = require('../db/repositories/variantRepo');
const { supabase } = require('../db/supabase');
const { BRAND_COLOR } = require('../ui/theme');
const { formatRp } = require('../utils/formatPrice');

// Pending imports keyed by channel ID
const pendingImports = new Map();

// ── Entry: "Import Katalog" from admin panel ────────────────────

async function handleImportEntry(interaction, storeId, settings) {
  if (!hasMinLevel(interaction.member, settings, ROLE_LEVELS.MANAGER)) {
    return interaction.reply({ content: '❌ Akses ditolak. Hanya manager atau owner.', flags: MessageFlags.Ephemeral });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const guild = interaction.guild;
  const staffRoleIds = settings?.staff_role_ids || [];

  // Create import ticket (staff-only)
  const permissionOverwrites = [
    { id: guild.roles.everyone, deny: [PermissionsBitField.Flags.ViewChannel] },
    {
      id: interaction.client.user.id,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.ManageMessages,
        PermissionsBitField.Flags.ManageChannels,
      ],
    },
    {
      id: interaction.user.id,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.AttachFiles,
      ],
    },
  ];
  for (const roleId of staffRoleIds) {
    const role = guild.roles.cache.get(roleId);
    if (role) {
      permissionOverwrites.push({
        id: role,
        allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages],
      });
    }
  }

  const ticketParent = settings?.ticket_parent_category_id;
  const importChannel = await guild.channels.create({
    name: `import-katalog-${Date.now().toString(36)}`,
    type: ChannelType.GuildText,
    parent: ticketParent || undefined,
    permissionOverwrites,
    topic: `Import Katalog oleh ${interaction.user.username}`,
  });

  // Post instructions with the simple CSV format
  const instructEmbed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle('📥 Import Katalog')
    .setDescription(
      'Upload file **.csv** dengan format sederhana:\n\n' +
      '```\ncategory,product_name,variant,price\n' +
      'Premium Apps,Netflix Premium,1 bulan,25000\n' +
      'Premium Apps,Netflix Premium,3 bulan,65000\n' +
      'Premium Apps,Spotify Premium,1 bulan,15000\n' +
      'Akun Game,Mobile Legends 86 DM,86 Diamonds,18000\n```\n\n' +
      '**Kolom (4 kolom, wajib semua):**\n' +
      '• `category` — Nama kategori (auto-create jika belum ada)\n' +
      '• `product_name` — Nama produk\n' +
      '• `variant` — Nama varian (paket/durasi)\n' +
      '• `price` — Harga (angka, tanpa titik/koma)\n\n' +
      '> 💡 **Tip:** Produk dengan nama sama dalam 1 kategori otomatis digabung.\n' +
      '> Kategori baru akan dibuatkan channel Discord otomatis.\n\n' +
      '_Upload file .csv sebagai attachment di channel ini._'
    )
    .setFooter({ text: 'Jambi Store • Import Katalog' });

  await importChannel.send({ embeds: [instructEmbed] });

  // Store import context
  pendingImports.set(importChannel.id, {
    storeId,
    userId: interaction.user.id,
    settings,
    parsed: null,
  });

  await interaction.editReply({
    content: `✅ Channel import dibuat: <#${importChannel.id}>\nUpload file catalog.csv di channel tersebut.`,
  });
}

// ── Handle CSV upload (called from message listener) ────────────

async function handleImportFile(message, storeId, settings) {
  const ctx = pendingImports.get(message.channel.id);
  if (!ctx) return;
  if (message.author.id !== ctx.userId) return;

  const csvAttachment = message.attachments.find(a =>
    a.name.endsWith('.csv') || a.contentType?.includes('csv') || a.contentType?.includes('text/plain')
  );
  if (!csvAttachment) return;

  await message.react('⏳');

  try {
    // Download CSV
    const response = await fetch(csvAttachment.url);
    const csvText = await response.text();

    // Parse CSV — simple 4-column format
    let records;
    try {
      records = parse(csvText, {
        columns: ['category', 'product_name', 'variant', 'price'],
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true,
        from_line: 1, // auto-detect if first row is header
      });
    } catch (e) {
      await message.reply({ content: `❌ Gagal parsing CSV: ${e.message}` });
      return;
    }

    // Filter out header row if present
    records = records.filter(r => {
      const cat = (r.category || '').toLowerCase();
      return cat !== 'category' && cat !== '' && r.product_name;
    });

    if (records.length === 0) {
      await message.reply({ content: '❌ CSV kosong atau format tidak valid. Gunakan: `category,product_name,variant,price`' });
      return;
    }

    // Validate & build structure
    const grouped = new Map(); // category -> Map(product -> [{ variant, price }])
    const invalid = [];

    for (let i = 0; i < records.length; i++) {
      const row = records[i];
      const rowNum = i + 1;

      const category = (row.category || '').trim();
      const productName = (row.product_name || '').trim();
      const variantName = (row.variant || '').trim();
      const price = parseInt((row.price || '').replace(/[.,\s]/g, ''), 10);

      if (!category) { invalid.push(`Row ${rowNum}: Kategori kosong`); continue; }
      if (!productName) { invalid.push(`Row ${rowNum}: Nama produk kosong`); continue; }
      if (!variantName) { invalid.push(`Row ${rowNum}: Nama varian kosong`); continue; }
      if (isNaN(price) || price < 0) { invalid.push(`Row ${rowNum}: Harga tidak valid "${row.price}"`); continue; }

      if (!grouped.has(category)) grouped.set(category, new Map());
      const prodMap = grouped.get(category);
      if (!prodMap.has(productName)) prodMap.set(productName, []);
      prodMap.get(productName).push({ variant: variantName, price, row: rowNum });
    }

    // Store parsed data
    ctx.parsed = { grouped, invalid, totalRows: records.length };
    pendingImports.set(message.channel.id, ctx);

    // Build preview
    let totalCategories = grouped.size;
    let totalProducts = 0;
    let totalVariants = 0;
    for (const [_, prodMap] of grouped) {
      totalProducts += prodMap.size;
      for (const [__, vars] of prodMap) totalVariants += vars.length;
    }

    const previewEmbed = new EmbedBuilder()
      .setColor(BRAND_COLOR)
      .setTitle('📊 Preview Import')
      .addFields(
        { name: '📁 Kategori', value: `${totalCategories} kategori`, inline: true },
        { name: '📦 Produk', value: `${totalProducts} produk`, inline: true },
        { name: '🏷️ Varian', value: `${totalVariants} varian`, inline: true },
      );

    // Sample
    const samples = [];
    let sampleCount = 0;
    for (const [cat, prodMap] of grouped) {
      for (const [prod, vars] of prodMap) {
        for (const v of vars) {
          if (sampleCount >= 8) break;
          samples.push(`[${cat}] ${prod} — ${v.variant} @ ${formatRp(v.price)}`);
          sampleCount++;
        }
        if (sampleCount >= 8) break;
      }
      if (sampleCount >= 8) break;
    }
    previewEmbed.addFields({ name: '📝 Sample', value: samples.join('\n') || '_Kosong_' });

    if (invalid.length > 0) {
      previewEmbed.addFields({
        name: `❌ Invalid (${invalid.length})`,
        value: invalid.slice(0, 5).join('\n') + (invalid.length > 5 ? `\n... +${invalid.length - 5} lainnya` : ''),
      });
    }

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(encode('import_confirm'))
        .setLabel(`Import ${totalVariants} varian`)
        .setStyle(ButtonStyle.Danger)
        .setEmoji('✅'),
      new ButtonBuilder()
        .setCustomId(encode('import_cancel'))
        .setLabel('Batal')
        .setStyle(ButtonStyle.Secondary),
    );

    await message.reply({ embeds: [previewEmbed], components: [row] });
    await message.reactions.removeAll().catch(() => {});

  } catch (e) {
    console.error('[ImportCatalog] Error processing CSV:', e);
    await message.reply({ content: `❌ Error: ${e.message}` });
  }
}

// ── Confirm Import ──────────────────────────────────────────────

async function handleImportConfirm(interaction, storeId, settings) {
  const ctx = pendingImports.get(interaction.channelId);
  if (!ctx || !ctx.parsed) {
    return interaction.update({ content: '❌ Tidak ada import menunggu konfirmasi.', embeds: [], components: [] });
  }

  const { grouped, invalid, totalRows } = ctx.parsed;
  pendingImports.delete(interaction.channelId);

  await interaction.update({
    content: '⏳ Mengeksekusi import...',
    embeds: [],
    components: [],
  });

  const guild = interaction.guild;
  const parentCategoryId = settings?.shop_parent_category_id;
  let created = { category: 0, product: 0, variant: 0 };
  let updated = { category: 0, product: 0, variant: 0 };
  let errors = [];

  // Load existing categories
  const existingCats = await categoryRepo.list(storeId, false);
  const catNameToId = new Map();
  for (const c of existingCats) catNameToId.set(c.name.toLowerCase(), c.id);

  // ── Process each category ─────────────────────────────────────
  for (const [catName, prodMap] of grouped) {
    let catId = catNameToId.get(catName.toLowerCase());

    // Create category if not exists
    if (!catId) {
      try {
        let channelId = null;
        if (parentCategoryId) {
          try {
            const ch = await guild.channels.create({
              name: catName.toLowerCase().replace(/\s+/g, '-'),
              type: ChannelType.GuildText,
              parent: parentCategoryId,
              topic: `Kategori: ${catName}`,
            });
            channelId = ch.id;
          } catch (e) {
            errors.push(`Category "${catName}": channel failed: ${e.message}`);
          }
        }

        const cat = await categoryRepo.create(storeId, catName, channelId, 0, null);
        catId = cat.id;
        catNameToId.set(catName.toLowerCase(), catId);
        created.category++;
      } catch (e) {
        errors.push(`Category "${catName}": ${e.message}`);
        continue;
      }
    }

    // ── Products under this category ────────────────────────────
    const existingProds = await productRepo.listByCategoryAll(catId);
    const prodNameToId = new Map();
    for (const p of existingProds) prodNameToId.set(p.name.toLowerCase(), p.id);

    for (const [prodName, variants] of prodMap) {
      let prodId = prodNameToId.get(prodName.toLowerCase());

      if (!prodId) {
        try {
          const prod = await productRepo.create({ categoryId: catId, name: prodName });
          prodId = prod.id;
          prodNameToId.set(prodName.toLowerCase(), prodId);
          created.product++;
        } catch (e) {
          errors.push(`Product "${prodName}": ${e.message}`);
          continue;
        }
      }

      // ── Variants under this product ───────────────────────────
      const existingVars = await variantRepo.listByProduct(prodId, false);
      const varNameToObj = new Map();
      for (const v of existingVars) varNameToObj.set(v.name.toLowerCase(), v);

      for (const vEntry of variants) {
        const existingVar = varNameToObj.get(vEntry.variant.toLowerCase());
        try {
          if (existingVar) {
            if (existingVar.price_int !== vEntry.price) {
              await variantRepo.update(existingVar.id, { price_int: vEntry.price });
              updated.variant++;
            }
          } else {
            await variantRepo.create({ productId: prodId, name: vEntry.variant, priceInt: vEntry.price });
            created.variant++;
          }
        } catch (e) {
          errors.push(`Variant "${vEntry.variant}" (row ${vEntry.row}): ${e.message}`);
        }
      }
    }
  }

  // Update progress
  try {
    await interaction.editReply({
      content: `⏳ Import selesai. Menyiapkan summary...`,
    });
  } catch (_) {}

  // ── Audit log ─────────────────────────────────────────────────
  try {
    const actorRole = getRoleLevelName(getRoleLevel(interaction.member, settings));
    await supabase.from('dashboard_audit_logs').insert({
      actor_id: interaction.user.id,
      actor_email: interaction.user.username,
      actor_role: actorRole,
      action: 'catalog_import',
      target_type: 'catalog',
      after_json: { created, updated, errors: errors.length, totalRows },
      store_id: storeId,
    });
  } catch (e) {
    console.error('[ImportCatalog] Audit log error:', e.message);
  }

  // ── Trigger ONE rebuild ───────────────────────────────────────
  try {
    await supabase.from('dashboard_commands').insert({
      store_id: storeId,
      command: 'rebuild_panels',
      requested_by: interaction.user.username,
      nonce: require('crypto').randomUUID(),
      status: 'pending',
    });
  } catch (e) {
    console.error('[ImportCatalog] Failed to queue rebuild:', e.message);
  }

  // ── Final summary ─────────────────────────────────────────────
  const summaryEmbed = new EmbedBuilder()
    .setColor(errors.length > 0 ? '#D69E2E' : '#38A169')
    .setTitle('✅ Import Selesai')
    .addFields(
      { name: '📁 Kategori', value: `${created.category} baru`, inline: true },
      { name: '📦 Produk', value: `${created.product} baru`, inline: true },
      { name: '🏷️ Varian', value: `${created.variant} baru | ${updated.variant} update`, inline: true },
    );

  if (errors.length > 0) {
    summaryEmbed.addFields({
      name: `⚠️ Errors (${errors.length})`,
      value: errors.slice(0, 5).join('\n') + (errors.length > 5 ? `\n... +${errors.length - 5} lainnya` : ''),
    });
  }

  summaryEmbed.addFields({ name: '🔄 Rebuild', value: 'Panel rebuild telah dijadwalkan.' });

  await interaction.editReply({ content: null, embeds: [summaryEmbed] });
}

async function handleImportCancel(interaction) {
  pendingImports.delete(interaction.channelId);
  await interaction.update({ content: '❌ Import dibatalkan.', embeds: [], components: [] });
}

function hasPendingImport(channelId) {
  return pendingImports.has(channelId);
}

module.exports = {
  handleImportEntry,
  handleImportFile,
  handleImportConfirm,
  handleImportCancel,
  hasPendingImport,
};
