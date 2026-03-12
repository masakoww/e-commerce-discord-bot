const { supabase } = require('../supabase');

async function logAction(orderId, staffDiscordUserId, action, payload = {}) {
  const { data, error } = await supabase
    .from('order_audit_logs')
    .insert({
      order_id: orderId,
      staff_discord_user_id: staffDiscordUserId,
      action,
      payload
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function getByOrder(orderId) {
  const { data, error } = await supabase
    .from('order_audit_logs')
    .select('*')
    .eq('order_id', orderId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data || [];
}

async function logBotAction({ actorDiscordId, actorUsername, actorRole, action, targetType, targetId, payload, storeId }) {
  const { data, error } = await supabase
    .from('dashboard_audit_logs')
    .insert({
      actor_id: actorDiscordId,
      actor_email: actorUsername,
      actor_role: actorRole || 'staff',
      action,
      target_type: targetType || null,
      target_id: targetId || null,
      after_json: payload || null,
      store_id: storeId,
    })
    .select()
    .single();
  if (error) console.error('[AuditLog] Failed to write bot action:', error.message);
  return data;
}

module.exports = { logAction, getByOrder, logBotAction };
