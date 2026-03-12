// ─────────────────────────────────────────────────────────────────
// core/sync.service.js — Unified panel rebuild logic
// Single source of truth for rebuilding shop + user panels.
// Used by: adminPanel, bridgeServer, /sync rebuild
// ─────────────────────────────────────────────────────────────────

const categoryRepo = require('../db/repositories/categoryRepo');
const settingsRepo = require('../db/repositories/settingsRepo');
const { postOrUpdateShopPanel } = require('../panels/shopPanel');
const { postOrUpdateUserPanel } = require('../panels/userPanel');

/**
 * Rebuild all active shop panels + user panel.
 * @param {Client} client  Discord client
 * @param {string} storeId Store UUID
 * @returns {{ ok: number, fail: number }}
 */
async function rebuildAllPanels(client, storeId) {
  const cats = await categoryRepo.list(storeId, true); // active only
  const settings = await settingsRepo.getSettings(storeId);
  let ok = 0, fail = 0;

  for (const cat of cats) {
    if (!cat.discord_channel_id) continue;
    try {
      await postOrUpdateShopPanel(client, cat, storeId);
      ok++;
      await new Promise(r => setTimeout(r, 1000)); // Discord rate-limit buffer
    } catch (e) {
      console.error(`[Sync] Rebuild failed: ${cat.name}`, e.message);
      fail++;
    }
  }

  // User panel
  if (settings?.user_panel_channel_id) {
    try {
      await postOrUpdateUserPanel(client, settings.user_panel_channel_id, storeId);
      ok++;
    } catch (e) {
      console.error('[Sync] User panel rebuild failed:', e.message);
      fail++;
    }
  }

  console.log(`[Sync] Rebuild complete: ${ok} ok, ${fail} fail`);
  return { ok, fail };
}

module.exports = { rebuildAllPanels };
