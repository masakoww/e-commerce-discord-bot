// bot/src/schedulers/commandPoller.js
// Polls the Supabase `dashboard_commands` table every 15 seconds.
// Picks up 'pending' commands for this store, executes them, and writes results back.
//
// Current supported commands:
//   rebuild_panels — rebuilds all Discord shop panels + user panel
//
// Idempotency:
//   Each command row has a UUID `nonce`. The bot marks the row 'running' before
//   executing. If the bot crashes and restarts, it will see the row as 'running'
//   (not 'pending') and skip it — preventing double execution.
//
// The bridge server (bridgeServer.js) is kept running for local development.
// This poller handles the Vercel-deployed production path.

const { createClient } = require('@supabase/supabase-js');

const POLL_INTERVAL_MS  = 15_000;  // 15 seconds
const REBUILD_COOLDOWN_MS = 12_000; // must match dashboard server-side cooldown

let discordClient  = null;
let storeId        = null;
let supabaseClient = null;
let lastRebuildAt  = 0;
let pollTimer      = null;

function getSupabase() {
  if (!supabaseClient) {
    supabaseClient = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_KEY,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );
  }
  return supabaseClient;
}

// ── Claim a pending command atomically ───────────────────────────────────────
// Update status to 'running' only if still 'pending' — prevents race conditions
// if multiple bot instances are running (shouldn't happen, but safe anyway).
async function claimCommand(sb, commandId) {
  const { data, error } = await sb
    .from('dashboard_commands')
    .update({ status: 'running', started_at: new Date().toISOString() })
    .eq('id', commandId)
    .eq('status', 'pending')         // atomic conditional update
    .select('id')
    .maybeSingle();

  if (error) {
    console.error('[CommandPoller] Failed to claim command:', error.message);
    return false;
  }
  return !!data; // null = someone else claimed it first
}

// ── Write result back ────────────────────────────────────────────────────────
async function completeCommand(sb, commandId, result, isError = false) {
  const { error } = await sb
    .from('dashboard_commands')
    .update({
      status:       isError ? 'error' : 'done',
      result,
      completed_at: new Date().toISOString(),
    })
    .eq('id', commandId);

  if (error) {
    console.error('[CommandPoller] Failed to write result:', error.message);
  }
}

// ── Rebuild handler (mirrors bridgeServer.js logic) ──────────────────────────
async function executeRebuild(commandId, requestedBy) {
  const now = Date.now();
  if (now - lastRebuildAt < REBUILD_COOLDOWN_MS) {
    const wait = Math.ceil((REBUILD_COOLDOWN_MS - (now - lastRebuildAt)) / 1000);
    console.warn(`[CommandPoller] Rebuild skipped (cooldown ${wait}s): ${commandId}`);
    // Don't mark as error — just requeue by resetting to pending so it runs next cycle
    const sb = getSupabase();
    await sb
      .from('dashboard_commands')
      .update({ status: 'pending', started_at: null })
      .eq('id', commandId);
    return;
  }
  lastRebuildAt = now;

  console.log(`[CommandPoller] Rebuilding panels (requested by: ${requestedBy ?? 'unknown'})`);

  const categoryRepo = require('../db/repositories/categoryRepo');
  const settingsRepo = require('../db/repositories/settingsRepo');
  const { postOrUpdateShopPanel } = require('../panels/shopPanel');
  const { postOrUpdateUserPanel } = require('../panels/userPanel');

  let rebuilt = 0;
  let failed  = 0;
  const errors = [];

  try {
    const cats     = await categoryRepo.list(storeId, true); // active only
    const settings = await settingsRepo.getSettings(storeId);

    for (const cat of cats) {
      if (!cat.discord_channel_id) continue;
      try {
        await postOrUpdateShopPanel(discordClient, cat, storeId);
        rebuilt++;
        await new Promise(r => setTimeout(r, 1000)); // Discord rate-limit buffer
      } catch (e) {
        console.error(`[CommandPoller] Panel failed: ${cat.name}`, e.message);
        errors.push(`${cat.name}: ${e.message}`);
        failed++;
      }
    }

    // -- Clean up inactive/deleted categories --
    const panelRegistryRepo = require('../db/repositories/panelRegistryRepo');
    const allShopPanels = await panelRegistryRepo.getByType(storeId, 'shop');
    const activeIds = new Set(cats.map(c => c.id));
    for (const panel of allShopPanels) {
      if (!activeIds.has(panel.ref_id)) {
        try {
          const chan = await discordClient.channels.fetch(panel.channel_id).catch(() => null);
          if (chan) await chan.delete('Panel cleanup: category inactive');
        } catch (e) {
          // Ignore delete errors
        }
        await panelRegistryRepo.deleteByRef(storeId, 'shop', panel.ref_id);
        console.log(`[CommandPoller] Cleaned up stale panel for category ${panel.ref_id}`);
      }
    }

    if (settings?.user_panel_channel_id) {
      try {
        await postOrUpdateUserPanel(discordClient, settings.user_panel_channel_id, storeId);
        rebuilt++;
      } catch (e) {
        errors.push(`UserPanel: ${e.message}`);
        failed++;
      }
    }

    const sb = getSupabase();
    await completeCommand(sb, commandId, { rebuilt, failed, errors }, false);
    console.log(`[CommandPoller] Rebuild done: ${rebuilt} ok, ${failed} fail`);
  } catch (err) {
    console.error('[CommandPoller] Rebuild error:', err.message);
    const sb = getSupabase();
    await completeCommand(sb, commandId, { error: err.message, rebuilt, failed }, true);
  }
}

// ── Announcement handler ─────────────────────────────────────────────────────
async function executeAnnouncement(commandId, requestedBy, commandPayload) {
  const sb = getSupabase();
  const annId = commandPayload.announcement_id;
  if (!annId) {
    return completeCommand(sb, commandId, { error: 'No announcement_id in payload' }, true);
  }

  const { data: ann, error } = await sb.from('announcements').select('*').eq('id', annId).single();
  if (error || !ann) {
    return completeCommand(sb, commandId, { error: 'Announcement not found' }, true);
  }

  try {
    const channel = await discordClient.channels.fetch(ann.target_channel_id);
    if (!channel) throw new Error('Channel not found');

    const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
    
    const embed = new EmbedBuilder().setDescription(ann.description);
    if (ann.color) embed.setColor(ann.color);
    if (ann.title) embed.setTitle(ann.title);
    if (ann.image_url) embed.setImage(ann.image_url);
    if (ann.thumbnail_url) embed.setThumbnail(ann.thumbnail_url);
    if (ann.footer) embed.setFooter({ text: ann.footer, iconURL: discordClient.user.displayAvatarURL() });

    const components = [];
    if (ann.payload && ann.payload.buttons && ann.payload.buttons.length > 0) {
      const row = new ActionRowBuilder();
      for (const btn of ann.payload.buttons.slice(0, 2)) {
        if (btn.label && btn.url) {
          row.addComponents(new ButtonBuilder().setLabel(btn.label).setURL(btn.url).setStyle(ButtonStyle.Link));
        }
      }
      if (row.components.length > 0) components.push(row);
    }

    let content = '';
    if (ann.mention_mode === '@everyone') content = '@everyone';
    else if (ann.mention_mode === '@here') content = '@here';

    const msg = await channel.send({ content: content || null, embeds: [embed], components: components.length > 0 ? components : undefined });

    // Update announcement record
    await sb.from('announcements').update({ status: 'published', message_id: msg.id, message_link: msg.url }).eq('id', annId);
    
    await completeCommand(sb, commandId, { published: true, message_id: msg.id, message_link: msg.url }, false);
    console.log(`[CommandPoller] Announcement published (${annId})`);
  } catch (err) {
    console.error('[CommandPoller] Publish announcement error:', err.message);
    await sb.from('announcements').update({ status: 'failed' }).eq('id', annId);
    await completeCommand(sb, commandId, { error: err.message }, true);
  }
}

// ── Create Category handler ──────────────────────────────────────────────────
async function executeCreateCategory(commandId, requestedBy, commandPayload) {
  const sb = getSupabase();
  const categoryId = commandPayload.category_id;
  const TAG = `[CreateCategory][cmd=${commandId}][cat=${categoryId}]`;

  console.log(`${TAG} START requested_by=${requestedBy} payload=${JSON.stringify(commandPayload)}`);

  if (!categoryId) {
    console.error(`${TAG} ABORT: No category_id in payload`);
    return completeCommand(sb, commandId, { error: 'No category_id in payload' }, true);
  }

  const categoryRepo = require('../db/repositories/categoryRepo');
  const settingsRepo = require('../db/repositories/settingsRepo');
  const { postOrUpdateShopPanel } = require('../panels/shopPanel');
  const { ChannelType } = require('discord.js');

  try {
    // Step 1: Fetch category
    console.log(`${TAG} Step 1: Fetching category from DB`);
    const cat = await categoryRepo.getById(categoryId);
    if (!cat) {
      console.error(`${TAG} ABORT: Category not found in DB`);
      return completeCommand(sb, commandId, { error: 'Category not found' }, true);
    }
    if (cat.store_id !== storeId) {
      console.error(`${TAG} ABORT: store_id mismatch (cat=${cat.store_id}, bot=${storeId})`);
      return completeCommand(sb, commandId, { error: 'Category store_id mismatch' }, true);
    }
    console.log(`${TAG} Category loaded: name="${cat.name}", discord_channel_id=${cat.discord_channel_id}, panel_message_id=${cat.panel_message_id}`);

    // Step 2: Skip if channel already exists
    if (cat.discord_channel_id) {
      console.log(`${TAG} Step 2: Channel already exists (${cat.discord_channel_id}), rebuilding panel only`);
      await postOrUpdateShopPanel(discordClient, cat, storeId);
      return completeCommand(sb, commandId, { ok: true, channel_id: cat.discord_channel_id, skipped: 'already_has_channel' }, false);
    }

    // Step 3: Resolve shop parent category
    console.log(`${TAG} Step 3: Resolving shop_parent_category_id from guild_settings`);
    const settings = await settingsRepo.getSettings(storeId);
    const parentId = settings?.shop_parent_category_id;
    if (!parentId) {
      console.error(`${TAG} ABORT: shop_parent_category_id not configured in guild_settings`);
      return completeCommand(sb, commandId, { error: 'shop_parent_category_id not configured in guild settings' }, true);
    }
    console.log(`${TAG} Parent category ID: ${parentId}`);

    // Step 4: Resolve guild
    const guild = discordClient.guilds.cache.first();
    if (!guild) {
      console.error(`${TAG} ABORT: Bot is not in any guild`);
      return completeCommand(sb, commandId, { error: 'Bot is not in any guild' }, true);
    }
    console.log(`${TAG} Step 4: Guild resolved: ${guild.name} (${guild.id})`);

    // Step 5: Create Discord channel
    console.log(`${TAG} Step 5: Creating Discord text channel under parent ${parentId}`);
    let channel;
    try {
      channel = await guild.channels.create({
        name: cat.name.toLowerCase().replace(/\s+/g, '-'),
        type: ChannelType.GuildText,
        parent: parentId,
        topic: `Kategori: ${cat.name}`,
      });
    } catch (discordErr) {
      const msg = discordErr.message || String(discordErr);
      console.error(`${TAG} ABORT: Discord channel create failed: ${msg}`);
      return completeCommand(sb, commandId, { error: `Discord API: ${msg}` }, true);
    }
    console.log(`${TAG} Discord channel created: #${channel.name} (${channel.id})`);

    // Step 6: Update category row with new channel ID (scoped by store_id)
    console.log(`${TAG} Step 6: Updating categories.discord_channel_id=${channel.id} WHERE id=${categoryId} AND store_id=${storeId}`);
    const updatedRow = await categoryRepo.updateChannelId(categoryId, channel.id, storeId);
    if (!updatedRow) {
      console.error(`${TAG} ABORT: UPDATE categories returned 0 rows — category may have been deleted mid-flight`);
      // Attempt to clean up the orphan Discord channel
      try { await channel.delete('Rollback: category row not found after channel create'); } catch (_) {}
      return completeCommand(sb, commandId, { error: 'Failed to update category: 0 rows affected (category deleted?)' }, true);
    }
    console.log(`${TAG} Category row updated successfully, discord_channel_id=${updatedRow.discord_channel_id}`);

    // Step 7: Rebuild the shop panel in the new channel
    console.log(`${TAG} Step 7: Posting shop panel in new channel`);
    const updatedCat = await categoryRepo.getById(categoryId);
    await postOrUpdateShopPanel(discordClient, updatedCat, storeId);
    console.log(`${TAG} Panel posted, panel_message_id=${updatedCat.panel_message_id || '(set by postOrUpdateShopPanel)'}`);

    // Step 8: Verify final state
    const finalCat = await categoryRepo.getById(categoryId);
    console.log(`${TAG} Step 8: Final verify — discord_channel_id=${finalCat?.discord_channel_id}, panel_message_id=${finalCat?.panel_message_id}`);

    // --> Sheets Write-Back <--
    const sheetsClient = require('../integrations/googleSheetsClient');
    if (sheetsClient.getClient()) {
      try {
        const rows = await sheetsClient.readSheet('categories!A2:A');
        let rowIndex = -1;
        for (let i = 0; i < rows.length; i++) {
          if (rows[i] && rows[i][0] === finalCat.id) {
            rowIndex = i + 2;
            break;
          }
        }
        
        const writeRow = rowIndex !== -1 ? rowIndex : (rows.length + 2);
        const values = [
          [finalCat.id, finalCat.name, finalCat.is_active ? 'TRUE' : 'FALSE', finalCat.discord_channel_id || '', new Date().toISOString()]
        ];
        await sheetsClient.batchUpdate([{ range: `categories!A${writeRow}:E${writeRow}`, values }]);
        console.log(`${TAG} Wrote category to Google Sheets (row ${writeRow})`);
      } catch (err) {
        console.error(`${TAG} WARNING: Failed to write back to sheets: ` + err.message);
      }
    }

    if (!finalCat?.discord_channel_id) {
      console.error(`${TAG} WARNING: discord_channel_id is still NULL after update!`);
    }
    if (!finalCat?.panel_message_id) {
      console.warn(`${TAG} WARNING: panel_message_id is still NULL — panel post may have failed silently`);
    }

    console.log(`${TAG} DONE: Created channel #${channel.name} for category "${cat.name}"`);
    await completeCommand(sb, commandId, {
      ok: true,
      channel_id: channel.id,
      panel_message_id: finalCat?.panel_message_id || null,
    }, false);
  } catch (err) {
    console.error(`${TAG} UNHANDLED ERROR: ${err.message}`, err.stack);
    await completeCommand(sb, commandId, { error: err.message }, true);
  }
}

// ── Main poll loop ───────────────────────────────────────────────────────────
async function poll() {
  const sb = getSupabase();

  // Fetch oldest pending command for this store
  const { data: commands, error } = await sb
    .from('dashboard_commands')
    .select('id, command, requested_by, nonce, created_at, payload')
    .eq('store_id', storeId)
    .eq('status', 'pending')
    .order('created_at', { ascending: true })
    .limit(1);

  if (error) {
    console.error('[CommandPoller] Poll error:', error.message);
    return;
  }

  if (!commands || commands.length === 0) return; // nothing to do

  const cmd = commands[0];

  // Attempt to claim — if claim fails, another instance got it first
  const claimed = await claimCommand(sb, cmd.id);
  if (!claimed) {
    console.log(`[CommandPoller] Command ${cmd.id} already claimed by another instance`);
    return;
  }

  console.log(`[CommandPoller] Claimed command: ${cmd.command} (${cmd.id})`);

  if (cmd.command === 'rebuild_panels') {
    await executeRebuild(cmd.id, cmd.requested_by);
  } else if (cmd.command === 'publish_announcement') {
    await executeAnnouncement(cmd.id, cmd.requested_by, cmd.payload);
  } else if (cmd.command === 'create_category') {
    await executeCreateCategory(cmd.id, cmd.requested_by, cmd.payload);
  } else {
    // Unknown command — mark as error
    await completeCommand(sb, cmd.id, { error: `Unknown command: ${cmd.command}` }, true);
  }
}

// ── Public API ───────────────────────────────────────────────────────────────
function start(client, resolvedStoreId) {
  discordClient = client;
  storeId       = resolvedStoreId;

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    console.error('[CommandPoller] FATAL: SUPABASE_URL or SUPABASE_SERVICE_KEY is missing/empty. Bot cannot operate without service role access. Exiting.');
    process.exit(1);
  }

  console.log(`[CommandPoller] Started (poll every ${POLL_INTERVAL_MS / 1000}s)`);
  pollTimer = setInterval(async () => {
    try {
      await poll();
    } catch (err) {
      console.error('[CommandPoller] Uncaught poll error:', err.message);
    }
  }, POLL_INTERVAL_MS);

  // Run once immediately at startup to catch any commands enqueued while bot was offline
  poll().catch(err => console.error('[CommandPoller] Initial poll error:', err.message));
}

function stop() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

module.exports = { start, stop };
