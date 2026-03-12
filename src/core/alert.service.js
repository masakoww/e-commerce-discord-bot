// ─────────────────────────────────────────────────────────────────
// core/alert.service.js — Admin ticket alert notifications
// Sends ONE plain-text alert per ticket creation to configured channel.
// ─────────────────────────────────────────────────────────────────

const { parsePlaceholders } = require('../utils/templateParser');
const copy = require('../copy/id-ID');

/**
 * Send a ticket alert notification to the configured alert channel.
 *
 * @param {Client} client   Discord client
 * @param {object} settings guild_settings row
 * @param {object} ctx      Alert context
 * @param {'order'|'request'} ctx.type  Ticket type
 * @param {string} ctx.title           Product name or request title
 * @param {string} ctx.userId          Discord user ID
 * @param {string} ctx.ticketChannelId Ticket channel ID
 */
async function sendTicketAlert(client, settings, ctx) {
  const alertChannelId = settings?.alert_channel_id;
  if (!alertChannelId) return; // silently skip if not configured

  try {
    const channel = await client.channels.fetch(alertChannelId).catch(() => null);
    if (!channel) {
      console.warn('[Alert] Alert channel not found:', alertChannelId);
      return;
    }

    const adminRoleId = settings?.admin_role_id;
    const roleMention = adminRoleId ? `<@&${adminRoleId}>` : '';

    const template = copy.templates.ticketAlert;
    const content = parsePlaceholders(template, {
      role: roleMention,
      title: ctx.title || 'Pesanan',
      user: `<@${ctx.userId}>`,
    }).trim();

    await channel.send({
      content,
      allowedMentions: { roles: adminRoleId ? [adminRoleId] : [] },
    });
  } catch (err) {
    console.error('[Alert] Failed to send ticket alert:', err.message);
    // Non-fatal: ticket creation continues even if alert fails
  }
}

module.exports = { sendTicketAlert };
