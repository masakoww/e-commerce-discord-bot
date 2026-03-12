// ─────────────────────────────────────────────────────────────────
// src/index.js — Bot entry point (formal branding)
// ─────────────────────────────────────────────────────────────────

require('dotenv').config();
const {
  Client, GatewayIntentBits, Partials, Events, ActivityType, MessageFlags
} = require('discord.js');

const { decode } = require('./utils/customId');

const storeRepo = require('./db/repositories/storeRepo');
const settingsRepo = require('./db/repositories/settingsRepo');

const buyFlow = require('./interactions/buyFlow');
const userPanelInteractions = require('./interactions/userPanel');
const staffControls = require('./interactions/staffControls');
const reviewHandler = require('./interactions/reviewHandler');
const toolsPanel = require('./interactions/toolsPanel');
const requestFlow = require('./interactions/requestFlow');
const guaranteeFlow = require('./interactions/guaranteeFlow');

const adminPanel = require('./admin/adminPanel');
const setupWizard = require('./admin/setupWizard');
const slashHandlers = require('./admin/slashHandlers');
const kirimHandler = require('./admin/kirimHandler');
const broadcastHandler = require('./admin/broadcastHandler');
const importCatalog = require('./admin/importCatalog');
const reviewScheduler = require('./schedulers/reviewScheduler');
const dailySummaryScheduler = require('./schedulers/dailySummaryScheduler');
const commandPoller = require('./schedulers/commandPoller');
const sheetsPoller = require('./schedulers/sheetsPoller');
const copy = require('./copy/id-ID');
const bridgeServer = require('./webBridge/bridgeServer');

// Slash command handlers (Phase 2.9.5)
const categoryCommands = require('./interactions/slash/categoryCommands');
const productCommands  = require('./interactions/slash/productCommands');
const variantCommands  = require('./interactions/slash/variantCommands');
const storeCommands    = require('./interactions/slash/storeCommands');
const syncCommands     = require('./interactions/slash/syncCommands');

// ─── Defensive Startup Validation ────────────────────────────────
// Fail fast at boot if any repository is missing expected methods.

function validateRepoMethods(repoName, repo, methods) {
  const missing = methods.filter(m => typeof repo[m] !== 'function');
  if (missing.length > 0) {
    console.error(`[Boot] FATAL: ${repoName} is missing methods: ${missing.join(', ')}`);
    process.exit(1);
  }
}

const orderRepo = require('./db/repositories/orderRepo');
const orderItemRepo = require('./db/repositories/orderItemRepo');
const categoryRepo = require('./db/repositories/categoryRepo');
const productRepo = require('./db/repositories/productRepo');
const variantRepo = require('./db/repositories/variantRepo');

validateRepoMethods('orderRepo', orderRepo, [
  'create', 'getById', 'getByShortCode', 'getByTicketChannel',
  'getByUserId', 'getPendingByUserAndStore', 'updateStatus',
  'updateMessageIds', 'recalcTotal', 'existsByNonce', 'updateFinancials',
  'getCompletedBetween'
]);
validateRepoMethods('orderItemRepo', orderItemRepo, [
  'addItem', 'listByOrder', 'getById', 'updateQty', 'overridePrice', 'removeItem'
]);
validateRepoMethods('storeRepo', storeRepo, ['getOrCreateStore', 'getStoreByGuild']);
validateRepoMethods('settingsRepo', settingsRepo, ['getSettings', 'upsertSettings']);
validateRepoMethods('categoryRepo', categoryRepo, [
  'create', 'list', 'getById', 'update', 'updateChannelId',
  'updatePanelMessageId', 'toggleActive', 'softDelete', 'hardDelete', 'isUsedInOrders'
]);
validateRepoMethods('productRepo', productRepo, [
  'create', 'listByCategory', 'listByCategoryAll', 'getById',
  'update', 'toggleActive', 'softDelete', 'hardDelete', 'isUsedInOrders'
]);
validateRepoMethods('variantRepo', variantRepo, [
  'create', 'listByProduct', 'getById', 'update',
  'toggleAvailable', 'softDelete', 'hardDelete', 'countByProduct', 'isUsedInOrders'
]);
const reviewRequestRepo = require('./db/repositories/reviewRequestRepo');
validateRepoMethods('reviewRequestRepo', reviewRequestRepo, [
  'create', 'getByOrderId', 'getOverdue', 'markSubmitted', 'markAuto'
]);

console.log('[Boot] All repository methods validated.');


const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
  ],
  partials: [Partials.Channel],
});

let store = null;
let settings = null;

client.once(Events.ClientReady, async (readyClient) => {
  global.discordClient = readyClient;
  console.log(`[Bot] Ready: ${readyClient.user.tag}`);
  readyClient.user.setActivity('Jambi Store Customer', { type: ActivityType.Watching });

  const guildId = process.env.GUILD_ID;
  store = await storeRepo.getOrCreateStore(guildId, 'JambiStore');
  settings = await settingsRepo.getSettings(store.id);

  console.log(`[Bot] Store: ${store.id} | Guild: ${guildId}`);
  console.log(`[Bot] Settings: ${settings ? 'loaded' : 'defaults'}`);

  // Start schedulers
  reviewScheduler.start(readyClient);
  dailySummaryScheduler.start(readyClient);

  // Supabase command poller — handles rebuild requests queued by the web dashboard.
  // Works on Vercel (no open port needed). bridgeServer below handles local dev.
  commandPoller.start(readyClient, store.id);

  sheetsPoller.start(readyClient, store.id);

  // Start web bridge server (local dev only — localhost:3001, not reachable on Vercel)
  bridgeServer.start(readyClient, store.id);
});

async function reloadSettings() {
  if (store) settings = await settingsRepo.getSettings(store.id);
}

// ─── Interaction Router ──────────────────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  try {

    // ── Slash Commands ──
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === 'admin-setup') {
        if (!interaction.member.permissions.has('Administrator')) {
          return await interaction.reply({ content: copy.admin.noPermission, flags: MessageFlags.Ephemeral });
        }
        const embed = adminPanel.buildAdminPanelEmbed();
        const buttons = adminPanel.buildAdminPanelButtons();
        return await interaction.reply({ embeds: [embed], components: buttons });
      }

      // Nested slash commands (Phase 2.9.5 — admin-only)
      if (['category', 'product', 'variant', 'store', 'sync'].includes(interaction.commandName)) {
        if (!interaction.member.permissions.has('Administrator')) {
          return await interaction.reply({ content: copy.admin.noPermission, flags: MessageFlags.Ephemeral });
        }
        switch (interaction.commandName) {
          case 'category': return await categoryCommands.handle(interaction);
          case 'product':  return await productCommands.handle(interaction);
          case 'variant':  return await variantCommands.handle(interaction);
          case 'store':    return await storeCommands.handle(interaction);
          case 'sync':     return await syncCommands.handle(interaction);
        }
      }

      // /kirim — ticket-only product delivery
      if (interaction.commandName === 'kirim') {
        return await kirimHandler.handleKirim(interaction, store?.id, settings);
      }

      // /broadcast-dm — batch DM
      if (interaction.commandName === 'broadcast-dm') {
        return await broadcastHandler.handleBroadcast(interaction, store?.id, settings);
      }

      // /showqr — ticket-only QR display
      if (interaction.commandName === 'showqr') {
        const qrName = interaction.options.getString('name')?.trim().toLowerCase();
        if (!qrName) return await interaction.reply({ content: '❌ Nama QR wajib diisi.', flags: MessageFlags.Ephemeral });
        if (!settings) return await interaction.reply({ content: '❌ Store belum dikonfigurasi.', flags: MessageFlags.Ephemeral });
        const qrCodes = settings.qr_codes || {};
        const imageUrl = qrCodes[qrName];
        if (!imageUrl) {
          const available = Object.keys(qrCodes).map(n => n.toUpperCase()).join(', ') || 'Belum ada';
          return await interaction.reply({ content: `❌ QR **${qrName.toUpperCase()}** tidak ditemukan.\nTersedia: ${available}`, flags: MessageFlags.Ephemeral });
        }
        // Check if in a ticket channel (has an order linked)
        const { supabase: sb } = require('./db/supabase');
        const { data: linkedOrder } = await sb.from('orders').select('id, total_int, short_code').eq('ticket_channel_id', interaction.channelId).maybeSingle();
        const total = linkedOrder?.total_int || 0;
        const { EmbedBuilder } = require('discord.js');
        const { BRAND_COLOR: BC, FOOTER: FT } = require('./ui/theme');
        const { formatRp: fRp } = require('./utils/formatPrice');
        const qrEmbed = new EmbedBuilder()
          .setColor(BC)
          .setTitle(`📷 QR Code — ${qrName.toUpperCase()}`)
          .setDescription('Silakan scan QR Code di bawah dan **pastikan jumlah transfer sesuai**.')
          .setImage(imageUrl)
          .addFields({ name: '💰 Total Transfer', value: `**${fRp(total)}**` })
          .setFooter({ text: FT })
          .setTimestamp();
        return await interaction.reply({ embeds: [qrEmbed] });
      }

      if (['ann', 'ann-auto', 'testimonial', 'giveaway'].includes(interaction.commandName)) {
        if (!interaction.member.permissions.has('Administrator')) {
          return await interaction.reply({ content: '❌ Hanya Administrator yang dapat menggunakan command ini.', flags: MessageFlags.Ephemeral });
        }
        
        switch (interaction.commandName) {
          case 'ann': return await slashHandlers.handleAnn(interaction);
          case 'ann-auto': return await slashHandlers.handleAnnAuto(interaction);
          case 'testimonial': return await slashHandlers.handleTestimonial(interaction, settings);
          case 'giveaway': return await slashHandlers.handleGiveaway(interaction, store?.id);
        }
      }
      return;
    }

    if (!store) return;
    await reloadSettings();

    // ── Buttons ──
    if (interaction.isButton()) {
      const { customId } = interaction;

      // Giveaway enter (uses raw customId, not v1: prefixed)
      if (customId === 'giveaway_enter') {
        const { supabase } = require('./db/supabase');
        const { data: giveaway } = await supabase.from('giveaways')
          .select('*')
          .eq('message_id', interaction.message.id)
          .single();

        if (!giveaway || !giveaway.is_active) {
          return interaction.reply({ content: '❌ Giveaway ini sudah berakhir.', flags: MessageFlags.Ephemeral });
        }

        const entrants = giveaway.entrants || [];
        if (entrants.includes(interaction.user.id)) {
          return interaction.reply({ content: '⚠️ Kamu sudah terdaftar di giveaway ini.', flags: MessageFlags.Ephemeral });
        }

        entrants.push(interaction.user.id);
        await supabase.from('giveaways').update({ entrants }).eq('message_id', interaction.message.id);
        return interaction.reply({ content: `✅ Kamu berhasil ikut serta! Total peserta: ${entrants.length}`, flags: MessageFlags.Ephemeral });
      }

      if (!customId.startsWith('v1:')) return;
      const { action, params } = decode(customId);

      // Shop panel buttons (UI Spec §2)
      if (action === 'tos') {
        const categoryRepo = require('./db/repositories/categoryRepo');
        const ui = require('./utils/uiKit');
        const cat = params[0] ? await categoryRepo.getById(params[0]) : null;
        return await interaction.reply({ embeds: [ui.tosEmbed(cat?.tos_text)], flags: MessageFlags.Ephemeral });
      }
      if (action === 'shopinfo') {
        const categoryRepo = require('./db/repositories/categoryRepo');
        const ui = require('./utils/uiKit');
        const cat = await categoryRepo.getById(params[0]);
        return await interaction.reply({ embeds: [ui.shopInfoEmbed(cat?.name || 'Kategori', cat?.info_text)], flags: MessageFlags.Ephemeral });
      }
      if (action === 'buynow')   return await buyFlow.handleBuyNowButton(interaction);
      if (action === 'popular')    return await userPanelInteractions.handlePopular(interaction, store.id);
      if (action === 'history')    return await userPanelInteractions.handleHistory(interaction);
      if (action === 'stockcheck') return await userPanelInteractions.handleStockCheck(interaction, params[0]);
      if (action === 'warranty')   return await userPanelInteractions.handleWarranty(interaction);
      if (action === 'profile')    return await userPanelInteractions.handleProfile(interaction);
      if (action === 'faq')        return await userPanelInteractions.handleFaq(interaction);

      // Buy flow
      if (action === 'confirm')    return await buyFlow.handleConfirm(interaction, store.id, settings);
      if (action === 'cancel')     return await buyFlow.handleCancel(interaction);
      if (action === 'review_btn') return await reviewHandler.handleReviewButton(interaction);

      // User panel
      if (action === 'checkorder')    return await userPanelInteractions.handleCheckOrder(interaction);
      if (action === 'viewproducts')  return await userPanelInteractions.handleViewProducts(interaction, store.id);

      // Staff controls
      if (action === 'staff_add')        return await staffControls.handleAddItem(interaction, params[0], store.id, settings);
      if (action === 'staff_editqty')    return await staffControls.handleEditQty(interaction, params[0], settings);
      if (action === 'staff_override')   return await staffControls.handleOverridePrice(interaction, params[0], settings);
      if (action === 'staff_remove')     return await staffControls.handleRemoveItem(interaction, params[0], settings);
      if (action === 'staff_complete')   return await staffControls.handleMarkCompleted(interaction, params[0], settings);
      if (action === 'staff_cancel')     return await staffControls.handleCancelOrder(interaction, params[0], settings);
      if (action === 'staff_remconf')    return await staffControls.handleRemoveConfirm(interaction, params[0], params[1]);
      if (action === 'staff_remdeny')    return await staffControls.handleDismiss(interaction);
      if (action === 'staff_cancelconf') return await staffControls.handleCancelConfirm(interaction, params[0]);
      if (action === 'staff_canceldeny') return await staffControls.handleDismiss(interaction);

      // Admin — legacy entry points removed (Phase 2.9.5)
      // adm_operasional/katalog/settings buttons replaced by adm_mainsel dropdown

      // Request flow buttons
      if (action === 'req_create')     return await requestFlow.showRequestModal(interaction);
      if (action === 'req_setkatalog') return await requestFlow.handleRequestSetKatalog(interaction, params[0], store.id, settings);
      if (action === 'req_setcustom')  return await requestFlow.handleRequestSetCustom(interaction, params[0], settings);
      if (action === 'req_showqr')     return await requestFlow.handleRequestShowQr(interaction, params[0], settings);
      if (action === 'req_close')      return await requestFlow.handleRequestClose(interaction, params[0], settings);

      // Guarantee flow buttons
      if (action === 'guarantee_claim') return await guaranteeFlow.showGuaranteeModal(interaction);
      if (action === 'guarantee_close') {
        await interaction.reply({ content: '🔒 Klaim garansi ditutup. Channel akan dihapus dalam 30 detik.', flags: MessageFlags.Ephemeral });
        setTimeout(async () => {
          try { await interaction.channel.delete('Guarantee closed').catch(() => {}); } catch (_) {}
        }, 30_000);
        return;
      }

      // Broadcast confirm/cancel
      if (action === 'broadcast_confirm') return await broadcastHandler.handleBroadcastConfirm(interaction, settings);
      if (action === 'broadcast_cancel')  return await broadcastHandler.handleBroadcastCancel(interaction);

      // Import confirm/cancel
      if (action === 'import_confirm') return await importCatalog.handleImportConfirm(interaction, store.id, settings);
      if (action === 'import_cancel')  return await importCatalog.handleImportCancel(interaction);

      // Staff controls — single entry-point (M1)
      if (action === 'staff_kelola')  return await staffControls.handleKelolaMenu(interaction, params[0], settings);

      // Admin — delete confirmations
      if (action === 'adm_catdelconf')  return await adminPanel.handleCatDelConfirm(interaction, params[0], store.id);
      if (action === 'adm_proddelconf') return await adminPanel.handleProdDelConfirm(interaction, params[0], store.id);
      if (action === 'adm_vardelconf')  return await adminPanel.handleVarDelConfirm(interaction, params[0], store.id);
      if (action === 'adm_dismiss')     return await adminPanel.handleDismiss(interaction);
    }

    // ── String Select Menu ──
    if (interaction.isStringSelectMenu()) {
      const { customId } = interaction;
      if (!customId.startsWith('v1:')) return;
      const { action, params } = decode(customId);

      // Wizard
      if (action === 'wiz_pick') return await setupWizard.handleWizardPick(interaction, store.id);

      // Buy flow
      if (action === 'psel') return await buyFlow.handleProductSelect(interaction);
      if (action === 'vsel') return await buyFlow.handleVariantSelect(interaction);

      // Staff controls — new Kelola select (M1)
      if (action === 'staff_kelolasel') return await staffControls.handleKelolaSelect(interaction, params[0], store.id, settings);

      // Request flow selects
      if (action === 'req_catsel')  return await requestFlow.handleRequestCategorySelect(interaction, params[0]);
      if (action === 'req_prodsel') return await requestFlow.handleRequestProductSelect(interaction, params[0]);
      if (action === 'req_varsel')  return await requestFlow.handleRequestVariantSelect(interaction, params[0], params[1]);
      if (action === 'req_qrsel')   return await requestFlow.handleRequestQrSelect(interaction, params[0], settings);

      // Staff controls — legacy sub-selects (kept for open tickets)
      if (action === 'staff_addcat')    return await staffControls.handleAddCategorySelect(interaction, params[0]);
      if (action === 'staff_addprod')   return await staffControls.handleAddProductSelect(interaction, params[0]);
      if (action === 'staff_addvar')    return await staffControls.handleAddVariantSelect(interaction, params[0], params[1]);
      if (action === 'staff_editqtysel')return await staffControls.handleEditQtySelect(interaction, params[0]);
      if (action === 'staff_oversel')   return await staffControls.handleOverrideSelect(interaction, params[0]);
      if (action === 'staff_remsel')    return await staffControls.handleRemoveSelect(interaction, params[0]);

      // Tools panel selects (legacy — still needed for tool_summary flow)
      if (action === 'tool_summarysel')  return await toolsPanel.handleSummarySelect(interaction);
      if (action === 'tool_delqrsel')    return await toolsPanel.handleDeleteQrSelect(interaction, store.id);
      if (action === 'tool_showqrsel')   return await toolsPanel.handleShowQrSelect(interaction, params[0], settings);

      // Admin — main dropdown (Phase 2.9.5)
      if (action === 'adm_mainsel')    return await adminPanel.handleMainSelect(interaction, store.id);

      // Admin — top-level select menus
      if (action === 'adm_katalogsel')  return await adminPanel.handleKatalogSelect(interaction, store.id);

      // Admin — Operasional dispatch (Phase 2.9)
      if (action === 'adm_operasionalsel') {
        const val = interaction.values[0];
        if (val === 'summary')     return await toolsPanel.handleSummaryMenu(interaction, settings);
        if (val === 'ticketstats') return await toolsPanel.handleTicketStats(interaction, settings);
        if (val === 'salestop')    return await toolsPanel.handleSalesTop(interaction, settings);
        if (val === 'export')      return await toolsPanel.handleExportMenu(interaction, settings);
        if (val === 'import')      return await importCatalog.handleImportEntry(interaction, store.id, settings);
        if (val === 'rebuild')     return await adminPanel.handleRebuildPanels(interaction, store.id, settings);
        if (val === 'postrequest') {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const { postRequestPanel } = require('./panels/requestPanel');
          await postRequestPanel(interaction.client, interaction.channelId, store.id);
          return await interaction.editReply({ content: '✅ Panel Request berhasil diposting.' });
        }
        if (val === 'postguarantee') {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const { postGuaranteePanel } = require('./panels/guaranteePanel');
          await postGuaranteePanel(interaction.client, interaction.channelId, store.id);
          return await interaction.editReply({ content: '✅ Panel Garansi berhasil diposting.' });
        }
        if (val === 'setqr')       return await toolsPanel.handleSetQrModal(interaction, settings);
        if (val === 'listqr')      return await toolsPanel.handleListQr(interaction, settings);
        if (val === 'delqr')       return await toolsPanel.handleDeleteQrMenu(interaction, store.id, settings);
        return;
      }



      // Admin — Category CRUD
      if (action === 'adm_cataction')   return await adminPanel.handleCatActionSelect(interaction, store.id);
      if (action === 'adm_cateditsel')  return await adminPanel.handleCatEditSelect(interaction);
      if (action === 'adm_catdelsel')   return await adminPanel.handleCatDelSelect(interaction, store.id);

      // Admin — Product CRUD
      if (action === 'adm_prodaction')      return await adminPanel.handleProdActionSelect(interaction, store.id);
      if (action === 'adm_prodcatsel')      return await adminPanel.handleProductCategorySelect(interaction);
      if (action === 'adm_prodeditcatsel')  return await adminPanel.handleProdEditCatSelect(interaction);
      if (action === 'adm_prodeditsel')     return await adminPanel.handleProdEditSelect(interaction);
      if (action === 'adm_togprodcat')      return await adminPanel.handleToggleProductCatSelect(interaction);
      if (action === 'adm_togprodsel')      return await adminPanel.handleToggleProductSelect(interaction, store.id);
      if (action === 'adm_proddelcatsel')   return await adminPanel.handleProdDelCatSelect(interaction);
      if (action === 'adm_proddelsel')      return await adminPanel.handleProdDelSelect(interaction, store.id);

      // Admin — Variant CRUD
      if (action === 'adm_varaction')       return await adminPanel.handleVarActionSelect(interaction, store.id);
      if (action === 'adm_varcatsel')       return await adminPanel.handleVariantCategorySelect(interaction);
      if (action === 'adm_varprodsel')      return await adminPanel.handleVariantProductSelect(interaction);
      if (action === 'adm_vareditcatsel')   return await adminPanel.handleVarEditCatSelect(interaction);
      if (action === 'adm_vareditprodsel')  return await adminPanel.handleVarEditProdSelect(interaction);
      if (action === 'adm_vareditsel')      return await adminPanel.handleVarEditSelect(interaction);
      if (action === 'adm_togvarcat')       return await adminPanel.handleToggleVariantCatSelect(interaction);
      if (action === 'adm_togvarprod')      return await adminPanel.handleToggleVariantProdSelect(interaction);
      if (action === 'adm_togvarsel')       return await adminPanel.handleToggleVariantSelect(interaction, store.id);
      if (action === 'adm_vardelcatsel')    return await adminPanel.handleVarDelCatSelect(interaction);
      if (action === 'adm_vardelprodsel')   return await adminPanel.handleVarDelProdSelect(interaction);
      if (action === 'adm_vardelsel')       return await adminPanel.handleVarDelSelect(interaction, store.id);
    }

    // ── Channel Select Menu ──
    if (interaction.isChannelSelectMenu()) {
      const { customId } = interaction;
      if (!customId.startsWith('v1:')) return;
      const { action } = decode(customId);

      // Wizard
      if (action === 'wiz_chan') return await setupWizard.handleWizardChannelSelect(interaction, store.id);
    }

    // ── Role Select Menu (wizard) ──
    if (interaction.isRoleSelectMenu()) {
      const { customId } = interaction;
      if (!customId.startsWith('v1:')) return;
      const { action } = decode(customId);
      if (action === 'wiz_role') return await setupWizard.handleWizardRoleSelect(interaction, store.id);
    }

    // ── Modals ──
    if (interaction.isModalSubmit()) {
      const { customId } = interaction;
      if (!customId.startsWith('v1:')) return;
      const { action, params } = decode(customId);

      // Buy flow
      if (action === 'qty')             return await buyFlow.handleQuantityModal(interaction, store.id);
      if (action === 'ordermodal')      return await userPanelInteractions.handleOrderModal(interaction);
      if (action === 'warrantymod')     return await userPanelInteractions.handleWarrantyModal(interaction);

      // Staff
      if (action === 'staff_addqty')    return await staffControls.handleAddQtyModal(interaction, params[0], params[1], params[2], settings);
      if (action === 'staff_editqtymod')return await staffControls.handleEditQtyModal(interaction, params[0], params[1]);
      if (action === 'staff_overmod')   return await staffControls.handleOverrideModal(interaction, params[0], params[1]);
      if (action === 'staff_compmod')   return await staffControls.handleCompleteModal(interaction, params[0], settings);

      // Tools modals
      if (action === 'tool_summaryrange') return await toolsPanel.handleSummaryRangeModal(interaction);
      if (action === 'tool_exportmod')    return await toolsPanel.handleExportModal(interaction);
      if (action === 'tool_setqrmod')     return await toolsPanel.handleSetQrSubmit(interaction, store.id);

      // Review
      if (action === 'review_submit')   return await reviewHandler.handleReviewModal(interaction);

      // Request flow modals
      if (action === 'req_createmod')  return await requestFlow.handleRequestModal(interaction, store.id, settings);
      if (action === 'req_qtymod')     return await requestFlow.handleRequestQtyModal(interaction, params[0], params[1], params[2], settings);
      if (action === 'req_custommod')  return await requestFlow.handleRequestCustomModal(interaction, params[0]);

      // Guarantee modal
      if (action === 'guarantee_mod')  return await guaranteeFlow.handleGuaranteeModal(interaction, store.id, settings);

      // Admin — legacy settings modal
      if (action === 'adm_settingsmod') {
        await adminPanel.handleSettingsModal(interaction, store.id);
        await reloadSettings();
        return;
      }

      // Admin — Category
      if (action === 'adm_createcatmod') return await adminPanel.handleCreateCategoryModal(interaction, store.id, settings);
      if (action === 'adm_cateditmod')   return await adminPanel.handleCatEditModal(interaction, params[0], store.id);

      // Admin — Product
      if (action === 'adm_prodmod')      return await adminPanel.handleProductModal(interaction, params[0], store.id);
      if (action === 'adm_prodeditmod')  return await adminPanel.handleProdEditModal(interaction, params[0], store.id);

      // Admin — Variant
      if (action === 'adm_varmod')       return await adminPanel.handleVariantModal(interaction, params[0], store.id);
      if (action === 'adm_vareditmod')   return await adminPanel.handleVarEditModal(interaction, params[0], store.id);

      // Wizard
      if (action === 'wiz_owner') {
        await setupWizard.handleWizardOwnerModal(interaction, store.id);
        await reloadSettings();
        return;
      }
    }

  } catch (error) {
    if (error.code === 'InteractionAlreadyReplied' || error.code === 10062) {
      return;
    }
    console.error('[Bot] Interaction error:', error);
    try {
      const msg = { content: copy.err.generic, flags: MessageFlags.Ephemeral };
      if (interaction.replied || interaction.deferred) await interaction.followUp(msg);
      else await interaction.reply(msg);
    } catch (_) {}
  }
});

// ── Message listener (CSV import) ──────────────────────────────
client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;
  if (!message.attachments.size) return;
  if (!importCatalog.hasPendingImport(message.channel.id)) return;

  try {
    const store = await storeRepo.getStoreByGuild(message.guild?.id);
    if (!store) return;
    const settings = await settingsRepo.getSettings(store.id);
    await importCatalog.handleImportFile(message, store.id, settings);
  } catch (e) {
    console.error('[Bot] Import message error:', e);
  }
});

client.login(process.env.DISCORD_TOKEN).catch(error => {
  console.error('[Bot] FATAL: Login failed.', error);
  process.exit(1);
});
