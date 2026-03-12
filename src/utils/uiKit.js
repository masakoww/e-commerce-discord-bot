// ─────────────────────────────────────────────────────────────────
// utils/uiKit.js — Embed & component factories
// All embeds use theme.js colors and copy/id-ID.js text.
// ─────────────────────────────────────────────────────────────────

const { EmbedBuilder } = require('discord.js');
const { BRAND_COLOR, LOGO_URL, COLOR, FOOTER, FOOTER_ADMIN, FOOTER_STAFF, FOOTER_TICKET } = require('../ui/theme');
const copy = require('../copy/id-ID');
const { formatRp } = require('./formatPrice');

// ── Base Factories ──────────────────────────────────────────────

/** Standard brand embed — consistent color + footer on every public embed. */
function brandEmbed() {
  const embed = new EmbedBuilder().setColor(BRAND_COLOR).setTimestamp();
  if (global.discordClient?.user) {
    embed.setFooter({ text: FOOTER, iconURL: global.discordClient.user.displayAvatarURL() });
  } else {
    embed.setFooter({ text: FOOTER });
  }
  return embed;
}

function adminEmbed() {
  const embed = new EmbedBuilder().setColor(BRAND_COLOR).setTimestamp();
  if (global.discordClient?.user) {
    embed.setFooter({ text: FOOTER_ADMIN, iconURL: global.discordClient.user.displayAvatarURL() });
  } else {
    embed.setFooter({ text: FOOTER_ADMIN });
  }
  return embed;
}

function staffEmbed() {
  const embed = new EmbedBuilder().setColor(BRAND_COLOR).setTimestamp();
  if (global.discordClient?.user) {
    embed.setFooter({ text: FOOTER_STAFF, iconURL: global.discordClient.user.displayAvatarURL() });
  } else {
    embed.setFooter({ text: FOOTER_STAFF });
  }
  return embed;
}

function ticketEmbed() {
  const embed = new EmbedBuilder().setColor(BRAND_COLOR).setTimestamp();
  if (global.discordClient?.user) {
    embed.setFooter({ text: FOOTER_TICKET, iconURL: global.discordClient.user.displayAvatarURL() });
  } else {
    embed.setFooter({ text: FOOTER_TICKET });
  }
  return embed;
}

function statusEmbed(type, message) {
  const colors = { success: COLOR.success, warning: COLOR.warning, danger: COLOR.danger, info: BRAND_COLOR };
  const icons  = { success: '✅', warning: '⚠️', danger: '⛔', info: 'ℹ️' };
  const embed = new EmbedBuilder()
    .setColor(colors[type] || BRAND_COLOR)
    .setDescription(`${icons[type] || ''} ${message}`)
    .setTimestamp();
  
  if (global.discordClient?.user) {
    embed.setFooter({ text: FOOTER, iconURL: global.discordClient.user.displayAvatarURL() });
  } else {
    embed.setFooter({ text: FOOTER });
  }
  return embed;
}

// ── Category Panel (stable — NO product listing) ────────────────

function categoryPanelEmbed(categoryName, opts = {}) {
  const emoji = opts.emoji || '📌';
  const desc = opts.description || copy.panel.desc;
  return brandEmbed()
    .setTitle(`${emoji} ${categoryName}`)
    .setDescription(desc)
    .setThumbnail(LOGO_URL);
}

// ── User Panel ──────────────────────────────────────────────────

function userPanelEmbed() {
  return brandEmbed()
    .setTitle(copy.user.title)
    .setDescription(copy.user.desc);
}

// ── Admin Console ───────────────────────────────────────────────

function adminPanelEmbed() {
  return adminEmbed()
    .setTitle(copy.admin.title)
    .setDescription(copy.admin.desc);
}

// ── Staff Control Panel ─────────────────────────────────────────

function staffControlEmbed(orderShortCode) {
  const text = `Order: ${orderShortCode} • ${FOOTER_STAFF}`;
  const embed = staffEmbed().setTitle(copy.staff.controlTitle).setDescription(copy.staff.controlDesc);
  if (global.discordClient?.user) {
    embed.setFooter({ text, iconURL: global.discordClient.user.displayAvatarURL() });
  } else {
    embed.setFooter({ text });
  }
  return embed;
}

// ── Order Summary ───────────────────────────────────────────────

function orderSummaryEmbed(order, items, buyer) {
  const sl = copy.order.status;
  const si = copy.order.statusIcon;

  const itemList = items.length > 0
    ? items.map((item, i) => {
        const price = item.override_unit_price_int !== null
          ? item.override_unit_price_int
          : item.unit_price_int;
        const tag = item.override_unit_price_int !== null ? ' *(override)*' : '';
        return `**${i + 1}.** ${item.product_name} — ${item.variant_name}\n` +
               `　${item.qty}× @ ${formatRp(price)}${tag} = ${formatRp(price * item.qty)}` +
               (item.note ? `\n　📝 ${item.note}` : '');
      }).join('\n')
    : copy.staff.orderSummary.noItems;

  const text = `Order ID: ${order.short_code} • ${FOOTER_TICKET}`;
  const embed = ticketEmbed()
    .setTitle(copy.staff.orderSummary.title(order.short_code))
    .setDescription(`**${copy.staff.orderSummary.buyer}:** ${buyer ? `<@${buyer.id || buyer}>` : order.discord_username}`)
    .addFields(
      { name: copy.staff.orderSummary.items,  value: itemList },
      { name: copy.staff.orderSummary.total,  value: `**${formatRp(order.total_int)}**`, inline: true },
      { name: copy.staff.orderSummary.status, value: `${si[order.status] || '❓'} ${sl[order.status] || order.status}`, inline: true }
    );
  if (global.discordClient?.user) {
    embed.setFooter({ text, iconURL: global.discordClient.user.displayAvatarURL() });
  } else {
    embed.setFooter({ text });
  }
  return embed;
}

// ── Buy Confirmation ────────────────────────────────────────────

function buyConfirmEmbed(product, variant, quantity, totalPrice, note) {
  const s = copy.buy.summary;
  const embed = brandEmbed()
    .setTitle(s.title)
    .addFields(
      { name: s.product, value: product.name,                inline: true },
      { name: s.variant, value: variant.name,                inline: true },
      { name: s.price,   value: formatRp(variant.price_int), inline: true },
      { name: s.qty,     value: `${quantity}`,               inline: true },
      { name: s.total,   value: `**${formatRp(totalPrice)}**`, inline: true }
    );
  if (note) embed.addFields({ name: s.note, value: note });
  return embed;
}

// ── Order Detail (user check-order) ─────────────────────────────

function orderDetailEmbed(order) {
  const sl = copy.order.status;
  const si = copy.order.statusIcon;

  const items = (order.order_items || []).map((item, i) => {
    const price = item.override_unit_price_int !== null
      ? item.override_unit_price_int
      : item.unit_price_int;
    return `${i + 1}. ${item.product_name} — ${item.variant_name} ×${item.qty} @ ${formatRp(price)}`;
  }).join('\n') || 'Tidak ada item';

  const embed = brandEmbed()
    .setTitle(copy.order.title(order.short_code))
    .addFields(
      { name: copy.order.fieldStatus, value: `${si[order.status] || '❓'} ${sl[order.status] || order.status}`, inline: true },
      { name: copy.order.fieldTotal,  value: formatRp(order.total_int), inline: true },
      { name: copy.order.fieldDate,   value: `<t:${Math.floor(new Date(order.created_at).getTime() / 1000)}:F>`, inline: true },
      { name: copy.order.fieldItems,  value: items }
    );

  if (order.ticket_channel_id) {
    embed.addFields({ name: copy.order.fieldTicket, value: `<#${order.ticket_channel_id}>`, inline: true });
  }
  return embed;
}

// ── FAQ ─────────────────────────────────────────────────────────

function faqEmbed() {
  const embed = brandEmbed().setTitle(copy.faq.title);
  for (const item of copy.faq.items) {
    embed.addFields({ name: item.q, value: item.a });
  }
  return embed;
}

// ── Product List (categories) ───────────────────────────────────

function productListEmbed(categories) {
  const list = categories.map(c =>
    c.discord_channel_id ? `📁 **${c.name}** — <#${c.discord_channel_id}>` : `📁 **${c.name}**`
  ).join('\n');

  const embed = brandEmbed()
    .setTitle(copy.productList.title)
    .setDescription(list || copy.productList.empty);
  if (global.discordClient?.user) {
    embed.setFooter({ text: copy.productList.footer, iconURL: global.discordClient.user.displayAvatarURL() });
  } else {
    embed.setFooter({ text: copy.productList.footer });
  }
  return embed;
}

// ── Popular Products ────────────────────────────────────────────

function popularEmbed(products) {
  const embed = brandEmbed().setTitle(copy.popular.title);
  if (!products || products.length === 0) {
    embed.setDescription(copy.popular.empty);
  } else {
    const list = products.map((p, i) =>
      `**${i + 1}.** ${p.name} — ${p.order_count || 0} transaksi`
    ).join('\n');
    embed.setDescription(list);
  }
  if (global.discordClient?.user) {
    embed.setFooter({ text: copy.popular.footer, iconURL: global.discordClient.user.displayAvatarURL() });
  } else {
    embed.setFooter({ text: copy.popular.footer });
  }
  return embed;
}

// ── Profile ─────────────────────────────────────────────────────

function profileEmbed(user, stats) {
  return brandEmbed()
    .setTitle(copy.profile.title(user.username || user.tag || 'User'))
    .addFields(
      { name: copy.profile.totalOrders, value: `${stats.totalOrders || 0}`, inline: true },
      { name: copy.profile.totalSpent,  value: formatRp(stats.totalSpent || 0), inline: true },
      { name: copy.profile.joined,      value: stats.joined || '—', inline: true }
    );
}

// ── Stock Check ─────────────────────────────────────────────────

function stockEmbed(categoryName, products) {
  const embed = brandEmbed().setTitle(copy.stockCheck.header(categoryName));
  if (!products || products.length === 0) {
    embed.setDescription(copy.stockCheck.empty);
  } else {
    const list = products.map(p => {
      const vars = (p.variants || []).filter(v => v.is_available);
      return `**${p.name}** — ${vars.length > 0 ? copy.stockCheck.available(vars.length) : 'habis'}`;
    }).join('\n');
    embed.setDescription(list);
  }
  return embed;
}

// ── Warranty ────────────────────────────────────────────────────

function warrantyEmbed(order, warrantyInfo) {
  const embed = brandEmbed().setTitle(copy.warranty.title);
  if (!warrantyInfo) {
    embed.setDescription(copy.warranty.noWarranty);
  } else if (warrantyInfo.expired) {
    embed.setDescription(copy.warranty.expired);
  } else {
    embed.setDescription(copy.warranty.active(warrantyInfo.until));
  }
  return embed;
}

// ── Setup Wizard ────────────────────────────────────────────────

function setupWizardEmbed(currentSettings) {
  const fmt  = (id) => id ? `<#${id}>` : '_Belum diatur_';
  const fmtR = (ids) => (ids && Array.isArray(ids) && ids.length > 0) ? ids.map(id => `<@&${id}>`).join(', ') : '_Belum diatur_';
  const fmtO = (ids) => (ids && Array.isArray(ids) && ids.length > 0) ? ids.map(id => `<@${id}>`).join(', ')  : '_Belum diatur_';

  const embed = adminEmbed()
    .setTitle(copy.setup.title)
    .setDescription(copy.setup.desc)
    .addFields(
      { name: '📁 Kategori Induk Toko',  value: fmt(currentSettings?.shop_parent_category_id),   inline: true },
      { name: '🎫 Kategori Induk Tiket', value: fmt(currentSettings?.ticket_parent_category_id), inline: true },
      { name: '\u200B', value: '\u200B', inline: true },
      { name: '📺 Channel Panel Utama',  value: fmt(currentSettings?.user_panel_channel_id),     inline: true },
      { name: '📋 Channel Log',          value: fmt(currentSettings?.log_channel_id),            inline: true },
      { name: '⭐ Channel Testimoni',    value: fmt(currentSettings?.testimonial_channel_id),    inline: true },
      { name: '👥 Role Staff',           value: fmtR(currentSettings?.staff_role_ids),           inline: true },
      { name: '🛡️ Role Manager',        value: fmtR(currentSettings?.manager_role_ids),         inline: true },
      { name: '👑 Owner',                value: fmtO(currentSettings?.owner_ids),                inline: true }
    );
  if (global.discordClient?.user) {
    embed.setFooter({ text: copy.setup.footer, iconURL: global.discordClient.user.displayAvatarURL() });
  } else {
    embed.setFooter({ text: copy.setup.footer });
  }
  return embed;
}

// ── Shop Info ───────────────────────────────────────────────────

function shopInfoEmbed(categoryName, customText) {
  return brandEmbed()
    .setTitle(`ℹ️ ${categoryName}`)
    .setDescription(
      customText ||
      '1. Pilih produk dari dropdown di panel kategori.\n' +
      '2. Lihat detail produk, lalu pilih varian.\n' +
      '3. Masukkan jumlah dan konfirmasi.\n' +
      '4. Tiket otomatis dibuat — staff akan memproses pesanan Anda.'
    );
}

// ── Product Detail (ephemeral after product selection) ──────────

function productDetailEmbed(product, variants) {
  const variantLines = variants.map(v =>
    `• **${v.name}** — ${formatRp(v.price_int)}`
  ).join('\n');

  const stockBadge = variants.length > 0 ? copy.buy.stockAvailable : copy.buy.stockEmpty;

  const embed = brandEmbed()
    .setTitle(product.name)
    .setDescription(copy.buy.productDetail(product.description));

  if (variantLines) {
    embed.addFields({ name: 'Varian', value: variantLines });
  }
  embed.addFields({ name: 'Status', value: stockBadge, inline: true });

  return embed;
}

// ── Terms of Service (ephemeral) ──────────────────────────────

function tosEmbed(customText) {
  return brandEmbed()
    .setTitle(copy.tos.title)
    .setDescription(customText || copy.tos.content);
}

// ── Settings View (legacy compat) ───────────────────────────────

function settingsViewEmbed(settings) {
  const fmt  = (id) => id ? `<#${id}>` : 'Belum diatur';
  const fmtR = (id) => id ? `<@&${id}>` : 'Belum diatur';
  const fmtRs= (ids) => (ids && Array.isArray(ids) && ids.length > 0) ? ids.map(id => `<@&${id}>`).join(', ') : 'Belum diatur';

  const embed = adminEmbed()
    .setTitle('Pengaturan Aktif')
    .addFields(
      { name: 'LOGGING', value: '─────', inline: false },
      { name: 'Log Order',       value: fmt(settings.orderLogChannelId || settings.log_channel_id), inline: true },
      { name: 'Log Publik',      value: fmt(settings.publicLogChannelId),     inline: true },
      { name: 'Log Feedback',    value: fmt(settings.feedbackLogChannelId),   inline: true },
      { name: 'Log Keamanan',    value: fmt(settings.securityLogChannelId),   inline: true },
      { name: 'Log Stok Rendah', value: fmt(settings.lowStockLogChannelId),   inline: true },
      { name: 'CHANNEL', value: '─────', inline: false },
      { name: 'Testimoni',       value: fmt(settings.testimonialChannelId),   inline: true },
      { name: 'Pengumuman',      value: fmt(settings.announcementChannelId),  inline: true },
      { name: 'KATEGORI', value: '─────', inline: false },
      { name: 'Tiket',           value: fmt(settings.ticketCategoryId || settings.ticket_parent_category_id), inline: true },
      { name: 'Support',         value: fmt(settings.supportCategoryId),      inline: true },
      { name: 'ROLE', value: '─────', inline: false },
      { name: 'Admin',           value: fmtR(settings.adminRoleId),           inline: true },
      { name: 'Staff',           value: fmtRs(settings.staff_role_ids),       inline: true },
      { name: 'Manager',         value: fmtRs(settings.manager_role_ids),     inline: true },
    );
  if (global.discordClient?.user) {
    embed.setFooter({ text: 'Gunakan /setting atau Pengaturan di panel admin.', iconURL: global.discordClient.user.displayAvatarURL() });
  } else {
    embed.setFooter({ text: 'Gunakan /setting atau Pengaturan di panel admin.' });
  }
  return embed;
}

module.exports = {
  brandEmbed,
  adminEmbed,
  staffEmbed,
  ticketEmbed,
  statusEmbed,
  categoryPanelEmbed,
  userPanelEmbed,
  adminPanelEmbed,
  staffControlEmbed,
  orderSummaryEmbed,
  buyConfirmEmbed,
  orderDetailEmbed,
  faqEmbed,
  productListEmbed,
  popularEmbed,
  profileEmbed,
  stockEmbed,
  warrantyEmbed,
  setupWizardEmbed,
  shopInfoEmbed,
  productDetailEmbed,
  tosEmbed,
  settingsViewEmbed,
  // Legacy compat aliases:
  shopPanelEmbed: categoryPanelEmbed,
};
